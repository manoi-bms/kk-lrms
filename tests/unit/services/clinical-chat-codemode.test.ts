// @vitest-environment node
//
// Codemode: the model writes a short script that calls the chat tools and does
// the arithmetic, instead of asking for one lookup at a time and adding up
// numbers in its head. The sandbox is the real one (a worker thread running
// QuickJS); only the model's replies are scripted.
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  runChatTurn,
  type ChatToolDeclaration,
  type RunChatTurnOptions,
} from '@/services/chat/agent-loop';
import type { ClinicalChatCodemode } from '@/config/clinical-chat-config';
import { offeredTools, stubLlm, toolMessages } from '../../helpers/llm-stream';

const PATIENT: ChatToolDeclaration = {
  type: 'function',
  function: {
    name: 'get_patient_context',
    description: 'ข้อมูลผู้ป่วยตาม HN',
    parameters: {
      type: 'object',
      properties: { hn: { type: 'string' } },
      required: ['hn'],
      additionalProperties: false,
    },
  },
  output: {
    type: 'object',
    properties: { hn: { type: 'string' }, age: { type: 'number' } },
    required: ['hn', 'age'],
  },
};

const CODEMODE: ClinicalChatCodemode = {
  enabled: true,
  timeoutMs: 5000,
  memoryLimitBytes: 32 * 1024 * 1024,
  maxOutputChars: 2000,
  maxWorkers: 2,
  maxCallsPerRun: 12,
  maxRunsPerTurn: 2,
};

const AGES: Record<string, number> = { '001': 24, '002': 38, '003': 41, '004': 19 };
const lookup = async (_name: string, args: Record<string, unknown>) => {
  const age = AGES[String(args.hn)];
  return age === undefined
    ? { ok: false, content: JSON.stringify({ error: 'ไม่พบผู้ป่วยนี้', reason: 'not_found' }) }
    : { ok: true, content: JSON.stringify({ hn: args.hn, age }) };
};

const BASE: RunChatTurnOptions = {
  messages: [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'อายุเฉลี่ยเท่าไร' },
  ],
  tools: [PATIENT],
  maxRounds: 4,
  executeTool: lookup,
  codemode: CODEMODE,
  llm: {
    baseUrl: 'http://llm.test/v1',
    model: 'test-model',
    maxTokens: 8000,
    timeoutMs: 5000,
    temperature: 1,
    topP: 1,
    topK: -1,
    enableThinking: true,
  },
};

const script = (code: string, id = 's1') => ({
  toolCalls: [{ id, name: 'codemode', args: JSON.stringify({ code }) }],
});
const DONE = { content: 'ตอบแล้ว' };

/** Runs one script and returns what the model was told about it. */
async function runScript(code: string, opts: Partial<RunChatTurnOptions> = {}) {
  const stub = stubLlm([script(code), DONE]);
  const result = await runChatTurn({ ...BASE, ...opts });
  return { told: toolMessages(stub.bodies[1])[0], result, stub };
}

describe('codemode — scripts that call the chat tools', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('looks up several patients and does the arithmetic in one round', async () => {
    const { told, result, stub } = await runScript(`
      const hns = ['001', '002', '003', '004'];
      const rows = await Promise.all(hns.map((hn) => tools.get_patient_context({ hn })));
      return { average: rows.reduce((sum, r) => sum + r.age, 0) / rows.length };
    `);
    expect(JSON.parse(told)).toEqual({ average: 30.5 });
    expect(stub.bodies).toHaveLength(2);
    expect(result.toolTrace.filter((t) => t.viaScript)).toHaveLength(4);
    expect(result.toolTrace.at(-1)).toMatchObject({ name: 'codemode', ok: true });
  });

  it('gives a refused lookup to the script as an error, with the reason', async () => {
    const { told } = await runScript(`
      try { await tools.get_patient_context({ hn: '999' }); return 'found'; }
      catch (e) { return 'refused: ' + e.message; }
    `);
    expect(told).toContain('refused: ไม่พบผู้ป่วยนี้');
  });

  it('checks the arguments a script passes, as for a direct call', async () => {
    const executeTool = vi.fn(lookup);
    const { told } = await runScript(`return await tools.get_patient_context({ name: 'x' });`, {
      executeTool,
    });
    expect(executeTool).not.toHaveBeenCalled();
    expect(told).toMatch(/hn/);
  });

  it('shares the turn cache with direct calls', async () => {
    const executeTool = vi.fn(lookup);
    stubLlm([
      { toolCalls: [{ id: 'd', name: 'get_patient_context', args: '{"hn":"001"}' }] },
      script(`return (await tools.get_patient_context({ hn: '001' })).age;`),
      DONE,
    ]);
    await runChatTurn({ ...BASE, executeTool });
    expect(executeTool).toHaveBeenCalledTimes(1);
  });

  it('gives a script no way out: no network, files, process or modules', async () => {
    const { told } = await runScript(`
      const seen = {};
      for (const name of ['fetch', 'process', 'require', 'WebSocket', 'setTimeout', 'Bun']) {
        seen[name] = typeof globalThis[name];
      }
      let imported = 'yes';
      try { await import('node:fs'); } catch { imported = 'no'; }
      return { kinds: [...new Set(Object.values(seen))], imported };
    `);
    expect(JSON.parse(told)).toEqual({ kinds: ['undefined'], imported: 'no' });
  });

  it('tells the model about a script error, so it can correct it', async () => {
    const { told, result } = await runScript(`return nope.length;`);
    expect(told).toMatch(/nope/);
    expect(result.answer).toBe('ตอบแล้ว');
    expect(result.toolTrace.at(-1)).toMatchObject({ name: 'codemode', ok: false });
  });

  it('says that nothing was returned rather than passing on an empty result', async () => {
    const { told } = await runScript(`await tools.get_patient_context({ hn: '001' });`);
    expect(told).toContain('return');
  });
});

describe('codemode — limits', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ends a script that never finishes, and still answers', async () => {
    const { told, result } = await runScript(`while (true) {}`, {
      codemode: { ...CODEMODE, timeoutMs: 300 },
    });
    expect(told).toContain('นานเกินไป');
    expect(result.answer).toBe('ตอบแล้ว');
  });

  it('does not let a script extend its own time limit', async () => {
    const { told } = await runScript(`// @options: {"timeout_ms": 600000}\nwhile (true) {}`, {
      codemode: { ...CODEMODE, timeoutMs: 300 },
    });
    expect(told).toContain('นานเกินไป');
  });

  it('ends a script that keeps calling tools', async () => {
    const executeTool = vi.fn(lookup);
    const { told } = await runScript(
      `for (let i = 0; ; i++) {
        try { await tools.get_patient_context({ hn: 'x' + i }); } catch {}
      }`,
      { executeTool },
    );
    expect(executeTool.mock.calls.length).toBeLessThanOrEqual(CODEMODE.maxCallsPerRun);
    expect(told).toContain(`${CODEMODE.maxCallsPerRun} ครั้ง`);
  });

  it('cuts a long result and says that it did', async () => {
    const { told } = await runScript(`return 'ก'.repeat(50000);`);
    expect(told.length).toBeLessThan(CODEMODE.maxOutputChars + 200);
    expect(told).toContain('ถูกตัด');
  });

  it('refuses a script beyond the number allowed per question', async () => {
    const { bodies } = stubLlm([
      script(`return 1;`, 'a'),
      script(`return 2;`, 'b'),
      script(`return 3;`, 'c'),
      DONE,
    ]);
    await runChatTurn(BASE);
    expect(toolMessages(bodies[3])[2]).toContain('ครบจำนวน');
  });

  it('refuses a script when too many are running, and names the way round it', async () => {
    const slow = `await tools.get_patient_context({ hn: '001' }); return 1;`;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const executeTool = vi.fn(async (name: string, args: Record<string, unknown>) => {
      await held;
      return lookup(name, args);
    });
    const codemode = { ...CODEMODE, maxWorkers: 1 };
    const { bodies } = stubLlm([script(slow), script(slow), DONE, DONE]);
    const first = runChatTurn({ ...BASE, executeTool, codemode });
    await vi.waitFor(() => expect(executeTool).toHaveBeenCalled());
    await runChatTurn({ ...BASE, executeTool, codemode });
    release();
    await first;
    const refused = bodies.flatMap(toolMessages).filter((t) => t.includes('เรียกเครื่องมือโดยตรง'));
    expect(refused).toHaveLength(1);
  });
});

describe('codemode — when it is offered', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is offered beside the tools, describing only the tools of this chat', async () => {
    const { bodies } = stubLlm([DONE]);
    await runChatTurn(BASE);
    expect(offeredTools(bodies[0])).toEqual(['get_patient_context', 'codemode']);
    const offered = JSON.stringify(bodies[0].tools);
    expect(offered).toContain('get_patient_context(args');
    expect(offered).not.toContain('get_province_overview');
  });

  it.each([
    ['switched off', { codemode: { ...CODEMODE, enabled: false } }],
    ['given no tools to call', { tools: [] }],
  ])('is not offered when %s', async (_name, opts) => {
    const { bodies } = stubLlm([DONE]);
    await runChatTurn({ ...BASE, ...opts });
    expect(offeredTools(bodies[0])).not.toContain('codemode');
  });
});

describe('codemode — data the hospital does not have', () => {
  afterEach(() => vi.unstubAllGlobals());

  const WEEKS: Record<string, number | null> = { '101': 36, '102': 39, '104': null };
  const withWeeks: RunChatTurnOptions = {
    ...BASE,
    tools: [
      {
        ...PATIENT,
        output: {
          type: 'object',
          properties: { hn: { type: 'string' }, gaWeeks: { type: ['number', 'null'] } },
          required: ['hn', 'gaWeeks'],
        },
      },
    ],
    executeTool: async (_name, { hn }) => ({
      ok: true,
      content: JSON.stringify({ hn, gaWeeks: WEEKS[String(hn)] }),
    }),
  };
  const ALL = `const women = await Promise.all(
    ['101', '102', '104'].map((hn) => tools.get_patient_context({ hn })));`;
  const run = async (code: string, codemode = CODEMODE) => {
    const { bodies } = stubLlm([script(code), { content: 'ok' }]);
    await runChatTurn({ ...withWeeks, codemode });
    return { told: toolMessages(bodies[1])[0], bodies };
  };

  it('is never taken for a small number: null < 37 is true in JavaScript', async () => {
    const { told } = await run(`${ALL} return { preterm: women.filter((w) => w.gaWeeks < 37)
      .map((w) => w.hn) };`);
    expect(told).toContain('{"preterm":["101"]}');
  });

  it('is never averaged in as zero', async () => {
    const { told } = await run(
      `${ALL} return { mean: women.reduce((sum, w) => sum + (w.gaWeeks ?? 0), 0) / 3 };`,
    );
    expect(told).not.toContain('{"mean":25}');
  });

  it('is named beside the result, even one that is cut short', async () => {
    const { told } = await run(`${ALL} return 'x'.repeat(5000);`, {
      ...CODEMODE,
      maxOutputChars: 100,
    });
    expect(told).toContain('get_patient_context({"hn":"104"}): gaWeeks');
    expect(told).not.toContain('"101"}');
  });

  it('says nothing about missing data when all of it is there', async () => {
    const { told } = await run(`return await tools.get_patient_context({ hn: '101' });`);
    expect(told).toBe('{"hn":"101","gaWeeks":36}');
  });

  it('is declared to the model as text, not null', async () => {
    const { bodies } = await run('return 1;');
    const tools = bodies[0].tools as Array<{ function: { name: string; description: string } }>;
    const { description } = tools.find((t) => t.function.name === 'codemode')!.function;
    expect(description).toContain('gaWeeks: number | "ไม่มีข้อมูล"');
    expect(description).not.toContain('null');
  });
});
