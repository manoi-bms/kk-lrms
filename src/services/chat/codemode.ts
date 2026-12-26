// Codemode: a tool that runs a short JavaScript program written by the model.
//
// The program runs in QuickJS inside a worker thread. It has no network, files,
// process or timers; the only thing it can do is call the chat tools, and those
// calls go through the same door as the model's own (runChatTool), so scope,
// masking, mode and budget all apply unchanged. What this file adds is limits.
import { validateToolArguments, type JsonValue } from '@earendil-works/pi-ai';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import {
  CodemodeSandbox,
  parseCodemodeSource,
  renderDeclarations,
  type CodemodeError,
  type CodemodeTool,
} from '@earendil-works/pi-codemode';
import type { ClinicalChatCodemode } from '@/config/clinical-chat-config';
import { logger } from '@/lib/logger';
import { declareMissing, markMissing } from './missing-data';
import { codemodeDescription } from './prompt-config';

export const CODEMODE_TOOL = 'codemode';

const PARAMETERS = {
  type: 'object',
  properties: {
    code: {
      type: 'string',
      description: 'เนื้อหาของ async function ใน JavaScript ต้อง `return` ผลลัพธ์',
    },
  },
  required: ['code'],
  additionalProperties: false,
};

/** Scripts running now, across every conversation on this server. */
let running = 0;

/** What the model is told when the fault is ours: no free worker, or a broken
 *  sandbox. It can still answer with single calls. */
function unavailable(reason: string): Error {
  logger.warn('chat_codemode_unavailable', { error: reason });
  return new Error('ตอนนี้รันสคริปต์ไม่ได้ — ให้เรียกเครื่องมือโดยตรงแทน');
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const notice = `[ผลลัพธ์ยาวเกินไปจึงถูกตัด เหลือ ${max} จาก ${text.length} ตัวอักษร`;
  return `${text.slice(0, max)}\n${notice} — ให้สคริปต์สรุปให้สั้นลง]`;
}

const MAX_MISSING_LISTED = 20;

/** Added to every result that rests on incomplete data, whether or not the
 *  script noticed, so the answer cannot pass over it. */
function missingNotice(lookups: Set<string>): string {
  if (lookups.size === 0) return '';
  const listed = [...lookups].slice(0, MAX_MISSING_LISTED);
  const more = lookups.size - listed.length;
  return (
    '\n[ข้อมูลที่ไม่มีในระบบ ต้องบอกในคำตอบถ้าเกี่ยวข้อง — ' +
    `${listed.join(' · ')}${more > 0 ? ` · และอีก ${more} รายการ` : ''}]`
  );
}

export interface CodemodeOptions {
  /** The chat tools, as a script may call them. */
  tools: AgentTool[];
  limits: ClinicalChatCodemode;
  /** Told how each script ended. */
  onRun: (ok: boolean) => void;
}

export function createCodemodeTool({ tools, limits, onRun }: CodemodeOptions): AgentTool {
  let runs = 0;

  const run = async (
    source: string,
    signal?: AbortSignal,
  ): Promise<{ output: string; incomplete: Set<string> }> => {
    if (runs >= limits.maxRunsPerTurn) {
      throw new Error(
        `ใช้สคริปต์ครบจำนวนที่อนุญาตแล้ว (${limits.maxRunsPerTurn} ครั้ง) — ให้สรุปจากข้อมูลที่มี`,
      );
    }
    runs += 1;
    if (running >= limits.maxWorkers) throw unavailable('every script worker is busy');

    const { code } = parseCodemodeSource(source);
    const tooManyCalls = new AbortController();
    let calls = 0;
    const incomplete = new Set<string>();
    const sandbox = new CodemodeSandbox({
      timeoutMs: limits.timeoutMs,
      memoryLimitBytes: limits.memoryLimitBytes,
      tools: tools.map(
        (tool): CodemodeTool => ({
          name: tool.name,
          execute: async (args, context) => {
            calls += 1;
            if (calls > limits.maxCallsPerRun) {
              tooManyCalls.abort();
              throw new Error('too many tool calls');
            }
            const id = `${CODEMODE_TOOL}-${runs}-${calls}`;
            const checked = validateToolArguments(tool, {
              type: 'toolCall',
              id,
              name: tool.name,
              arguments: (args ?? {}) as Record<string, never>,
            });
            const result = await tool.execute(id, checked, context.signal);
            const { data, missing } = markMissing(result.structuredContent as JsonValue);
            if (missing.length > 0) {
              incomplete.add(`${tool.name}(${JSON.stringify(checked)}): ${missing.join(', ')}`);
            }
            return data;
          },
        }),
      ),
    });

    running += 1;
    try {
      const result = await sandbox.execute(code, {
        signal: signal ? AbortSignal.any([signal, tooManyCalls.signal]) : tooManyCalls.signal,
      });
      if (!result.ok) {
        throw explain(result.error, tooManyCalls.signal.aborted, limits);
      }
      const printed = result.output.map((item) => (item.type === 'text' ? item.text : ''));
      const returned = result.value === undefined ? [] : [JSON.stringify(result.value)];
      const output = [...printed, ...returned].join('\n').trim();
      return {
        output: output || 'สคริปต์ทำงานจบแต่ไม่ได้ส่งผลลัพธ์กลับมา ต้อง `return` ค่าที่ต้องการ',
        incomplete,
      };
    } finally {
      running -= 1;
      await sandbox.close();
    }
  };

  return {
    name: CODEMODE_TOOL,
    label: CODEMODE_TOOL,
    description: codemodeDescription(
      renderDeclarations({
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.parameters as CodemodeTool['inputSchema'],
          outputSchema:
            tool.outputSchema && declareMissing(tool.outputSchema as Record<string, unknown>),
          execute: () => undefined,
        })),
      }),
    ),
    parameters: PARAMETERS,
    // Scripts of one reply run one after another, so a single question cannot
    // take every worker.
    executionMode: 'sequential',
    execute: async (_id, params, signal) => {
      const { code } = params as { code: string };
      try {
        const { output, incomplete } = await run(code, signal);
        const text = clip(output, limits.maxOutputChars) + missingNotice(incomplete);
        onRun(true);
        return { content: [{ type: 'text', text }], details: undefined };
      } catch (error) {
        onRun(false);
        const message = error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: 'text', text: clip(message, limits.maxOutputChars) }],
          details: undefined,
          isError: true,
        };
      }
    },
  };
}

/** What the model should do about a script that failed. */
function explain(
  error: CodemodeError,
  tooManyCalls: boolean,
  { maxCallsPerRun, timeoutMs }: ClinicalChatCodemode,
): Error {
  if (tooManyCalls) {
    return new Error(
      `สคริปต์เรียกเครื่องมือเกิน ${maxCallsPerRun} ครั้งจึงถูกหยุด — ให้เรียกเฉพาะที่จำเป็น`,
    );
  }
  if (error.kind === 'timeout') {
    return new Error(
      `สคริปต์ใช้เวลานานเกินไป (เกิน ${timeoutMs / 1000} วินาที) จึงถูกหยุด — ` +
        'ให้ลดงานลงหรือเรียกเครื่องมือโดยตรง',
    );
  }
  if (error.kind === 'sandbox') return unavailable(error.message);
  return new Error(`สคริปต์ผิดพลาด: ${error.stack ?? error.message}`);
}
