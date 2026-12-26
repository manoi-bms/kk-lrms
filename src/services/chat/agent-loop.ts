// The chatbot's "think, look it up, answer" cycle.
//
// pi (@earendil-works/pi-agent-core) runs the cycle: it asks the model, runs
// the tools the model names, and asks again. Tools exist so that the model
// fetches REAL numbers for a given question instead of inventing plausible
// ones; codemode lets it combine several lookups and do sums in a script.
//
// pi sets no limits of its own. These are ours, each pinned by a test:
//   - the final round offers NO tools, so the turn always ends in prose rather
//     than another lookup;
//   - an identical repeated call is served from this turn's cache — small models
//     re-ask the same question forever otherwise;
//   - a failing tool becomes an in-band error the model can react to, never an
//     exception that turns into a 502 for the nurse;
//   - a failing MODEL is an exception: pi reports it as an ordinary reply, and
//     an empty answer must not be shown as one.
import {
  Agent,
  type AgentMessage,
  type AgentTool,
  type AgentToolResult,
} from '@earendil-works/pi-agent-core';
import type { AssistantMessage, JsonValue } from '@earendil-works/pi-ai';
import type { ChatLlmSettings, ClinicalChatCodemode } from '@/config/clinical-chat-config';
import { logger } from '@/lib/logger';
import { CODEMODE_TOOL, createCodemodeTool } from './codemode';
import { CHAT_IDENTITY, chatModel, chatModelRequests } from './pi-model';
import type { ChatCompletionTool } from './tools';

export interface ToolExecutionResult {
  ok: boolean;
  /** JSON (or text) handed back to the model as the tool message content. */
  content: string;
}

/** A tool as offered to the model, plus what it returns, which scripts need. */
export interface ChatToolDeclaration extends ChatCompletionTool {
  /** JSON Schema of the data in a successful result. */
  output?: Record<string, unknown>;
}

export interface ChatTurnMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ToolTraceEntry {
  name: string;
  ok: boolean;
  /** True when this call was answered from the per-turn cache. */
  cached?: boolean;
  /** True when a codemode script made the call. */
  viaScript?: boolean;
}

export interface RunChatTurnOptions {
  /** System prompt, earlier turns, and the question last. */
  messages: ChatTurnMessage[];
  tools: ChatToolDeclaration[];
  /** The single door every tool call goes through, from the model or a script. */
  executeTool: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<ToolExecutionResult> | ToolExecutionResult;
  /** Total completions allowed, including the forced final answer. */
  maxRounds: number;
  llm: ChatLlmSettings;
  /** Omit to leave scripts out. */
  codemode?: ClinicalChatCodemode;
  /** Aborted when nobody is waiting for the answer any more. */
  signal?: AbortSignal;
  /** Time limit for the whole question: every request, lookup and script. */
  turnTimeoutMs?: number;
}

/** The question was given up on; nothing is broken. */
export class ChatTurnStopped extends Error {
  constructor(readonly reason: 'abandoned' | 'timeout') {
    super(`chat turn stopped: ${reason}`);
  }
}

export interface ChatTurnResult {
  answer: string;
  /** Every tool call, in the order they finished. */
  toolTrace: ToolTraceEntry[];
  rounds: number;
}

/** Thai nudge for the forced final round. Withholding the tools alone tends to
 *  produce "next I will call…" narration instead of an answer. */
const FINAL_ROUND_NUDGE =
  'สรุปคำตอบจากข้อมูลที่ได้มาแล้วเท่านั้น ห้ามเรียกเครื่องมือเพิ่ม ' +
  'ถ้าข้อมูลที่มีไม่พอ ให้บอกตรง ๆ ว่ายังไม่มีข้อมูลส่วนไหน';

const DUPLICATE_NOTICE =
  'เรียกเครื่องมือนี้ด้วยพารามิเตอร์เดิมไปแล้ว — ใช้ผลลัพธ์เดิมและสรุปเป็นคำตอบ';

const NO_ANSWER = 'ยังสรุปคำตอบไม่ได้ ลองถามใหม่อีกครั้ง';

const CUT_OFF_NOTICE = '\n\n(คำตอบนี้ยังไม่ครบ เพราะยาวเกินกำหนด — ลองถามให้แคบลง)';

/** The longest a timer can run; used when no limit is given. */
const NO_TIME_LIMIT_MS = 2 ** 31 - 1;

/** Stable signature so {a:1,b:2} and {b:2,a:1} are one call. */
function callSignature(name: string, args: Record<string, unknown>): string {
  return `${name}::${JSON.stringify(args, Object.keys(args).sort())}`;
}

const systemMessage = (content: string): AgentMessage => ({
  role: 'system',
  content,
  timestamp: Date.now(),
});

function toAgentMessage(
  { role, content }: ChatTurnMessage,
  model: ReturnType<typeof chatModel>,
): AgentMessage {
  if (role === 'system') return systemMessage(content);
  if (role === 'user') return { role, content, timestamp: Date.now() };
  return {
    role,
    content: [{ type: 'text', text: content }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    stopReason: 'stop',
    timestamp: Date.now(),
  };
}

function parseJson(text: string): JsonValue {
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return text;
  }
}

/** The Thai reason inside a refusal, for a script's `catch`. */
function refusalMessage(content: string): string {
  const parsed = parseJson(content);
  const isRecord = parsed !== null && typeof parsed === 'object' && 'error' in parsed;
  return isRecord && typeof parsed.error === 'string' ? parsed.error : content;
}

/** Wraps the chat tools for pi, once for the model and once for scripts, with
 *  one cache and one trace between them. */
function buildTools({ tools, executeTool, codemode }: RunChatTurnOptions, stop: AbortSignal) {
  const trace: ToolTraceEntry[] = [];
  const cache = new Map<string, Promise<ToolExecutionResult>>();
  // A lookup may never finish, and its promise is cached; nothing waits for it
  // longer than the question is worth.
  const stopped = new Promise<never>((_, reject) => {
    stop.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
  });
  stopped.catch(() => {});

  const execute = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<ToolExecutionResult> => {
    try {
      return await executeTool(name, args);
    } catch (error) {
      // A tool failure is DATA for the model ("ยังดึงข้อมูลไม่ได้"), not a
      // turn-ending exception. It can then answer honestly or try elsewhere.
      const detail = error instanceof Error ? error.message : String(error);
      logger.warn('chat_tool_failed', { tool: name, error: detail });
      return { ok: false, content: JSON.stringify({ error: 'tool_failed', tool: name, detail }) };
    }
  };

  const wrap = (
    { function: spec, output }: ChatToolDeclaration,
    viaScript: boolean,
  ): AgentTool => ({
    name: spec.name,
    label: spec.name,
    description: spec.description ?? spec.name,
    parameters: spec.parameters ?? { type: 'object', properties: {} },
    outputSchema: output,
    execute: async (_id, params): Promise<AgentToolResult> => {
      const args = params as Record<string, unknown>;
      const signature = callSignature(spec.name, args);
      const earlier = cache.get(signature);
      const pending = earlier ?? execute(spec.name, args);
      // The promise is cached, not the result: a script can ask twice at once.
      cache.set(signature, pending);
      const { ok, content } = await Promise.race([pending, stopped]);
      trace.push({
        name: spec.name,
        ok,
        ...(earlier ? { cached: true } : {}),
        ...(viaScript ? { viaScript } : {}),
      });
      if (viaScript && !ok) throw new Error(refusalMessage(content));
      const text = earlier && !viaScript ? `${DUPLICATE_NOTICE}\n${content}` : content;
      return {
        content: [{ type: 'text', text }],
        structuredContent: parseJson(content),
        details: undefined,
        isError: !ok,
      };
    },
  });

  const offered = tools.map((tool) => wrap(tool, false));
  if (codemode?.enabled && tools.length > 0) {
    offered.push(
      createCodemodeTool({
        tools: tools.map((tool) => wrap(tool, true)),
        limits: codemode,
        onRun: (ok) => trace.push({ name: CODEMODE_TOOL, ok }),
      }),
    );
  }
  return { offered, trace };
}

/** The answer in a reply, or null. Text beside a tool call is narration ("let me
 *  look that up"), not an answer. */
function answerIn(reply: AssistantMessage | undefined): string | null {
  if (!reply || reply.content.some((part) => part.type === 'toolCall')) return null;
  const text = reply.content.map((part) => (part.type === 'text' ? part.text : '')).join('');
  if (!text.trim()) return null;
  return reply.stopReason === 'length' ? text + CUT_OFF_NOTICE : text;
}

export async function runChatTurn(opts: RunChatTurnOptions): Promise<ChatTurnResult> {
  const maxRounds = Math.max(1, opts.maxRounds);
  const model = chatModel(opts.llm);
  const requests = chatModelRequests(opts.llm);
  const deadline = AbortSignal.timeout(opts.turnTimeoutMs ?? NO_TIME_LIMIT_MS);
  const stop = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
  const { offered, trace } = buildTools(opts, stop);
  const toolNames = offered.map((tool) => tool.name).join(', ');

  const messages = opts.messages.map((message) => toAgentMessage(message, model));
  const question = messages.pop();
  if (!question) throw new Error('runChatTurn needs at least one message');

  let rounds = 0;
  let reply: AssistantMessage | undefined;
  /** Set once the model has been told to answer; from then on it has no tools. */
  let closing = maxRounds === 1;
  let toldToAnswer = 0;

  const agent = new Agent({
    initialState: { model, tools: closing ? [] : offered, messages },
    streamFn: requests.stream,
    identity: CHAT_IDENTITY,
    missingToolError: ({ name }) =>
      `ไม่มีเครื่องมือ "${name}" ในโหมดนี้ — ที่ใช้ได้คือ: ${toolNames}`,
    finishTurn: ({ message }) => {
      if (message.role !== 'assistant') return undefined;
      rounds += 1;
      reply = message;
      if (message.stopReason === 'error' || message.stopReason === 'aborted') return undefined;
      if (answerIn(message) !== null) return { action: 'end' };
      // Told twice and still no answer: a third time would not help. This also
      // bounds the turn, at one request past maxRounds.
      if (closing) toldToAnswer += 1;
      return { action: toldToAnswer < 2 ? 'continue' : 'end' };
    },
    prepareNextTurnWithContext: ({ context, message }) => {
      const calledTools =
        message.role === 'assistant' && message.content.some((part) => part.type === 'toolCall');
      // Empty reply, or the last round: asking again unchanged would only repeat it.
      if (closing || (calledTools && rounds < maxRounds - 1)) return undefined;
      closing = true;
      return { context: { ...context, tools: [] }, messages: [systemMessage(FINAL_ROUND_NUDGE)] };
    },
  });

  if (opts.signal?.aborted) throw new ChatTurnStopped('abandoned');
  stop.addEventListener('abort', () => agent.abort(), { once: true });
  await agent.prompt(closing ? [question, systemMessage(FINAL_ROUND_NUDGE)] : question);

  if (stop.aborted) throw new ChatTurnStopped(opts.signal?.aborted ? 'abandoned' : 'timeout');
  // `errorMessage` also covers a fault inside pi, which leaves `reply` at an
  // earlier message.
  if (!reply || agent.state.errorMessage !== undefined || reply.stopReason === 'error') {
    throw requests.failure(reply);
  }
  return { answer: answerIn(reply) ?? NO_ANSWER, toolTrace: trace, rounds };
}
