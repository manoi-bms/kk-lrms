// @vitest-environment node
//
// The chatbot's bounded tool loop, which runs on pi (@earendil-works/pi-agent-core).
//
// pi owns "ask the model, run its tools, ask again". These tests pin what KK-LRMS
// adds on top, because pi has none of it:
//   1. a tool-call reply is executed and fed back as role:'tool'
//   2. the LAST round offers NO tools (the model must answer, not keep calling)
//   3. a repeated identical call is answered from cache, never re-executed
//   4. malformed tool arguments are never run and never echoed as arguments
//   5. a tool that throws becomes an in-band error message, never a 502
//   6. a model or network failure is a rejection, since pi itself never throws
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  runChatTurn,
  type ChatToolDeclaration,
  type RunChatTurnOptions,
} from '@/services/chat/agent-loop';
import { offeredTools, stubLlm, toolMessages } from '../../helpers/llm-stream';

const TOOL: ChatToolDeclaration = {
  type: 'function',
  function: {
    name: 'get_stage_kpis',
    description: 'ตัวเลขรวมทั้งจังหวัด',
    parameters: { type: 'object', properties: { ward: { type: 'string' } } },
  },
};

const BASE: Omit<RunChatTurnOptions, 'executeTool'> = {
  messages: [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'ถาม' },
  ],
  tools: [TOOL],
  maxRounds: 3,
  llm: {
    baseUrl: 'http://llm.test/v1',
    model: 'test-model',
    maxTokens: 8000,
    timeoutMs: 5000,
    temperature: 0.9,
    topP: 0.8,
    topK: -1,
    enableThinking: true,
  },
};

const call = (id: string, args = '{}', name = 'get_stage_kpis') => ({
  toolCalls: [{ id, name, args }],
});
const nine = async () => ({ ok: true, content: '{"inLabor":9}' });

describe('runChatTurn — bounded tool loop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('executes a tool call and feeds the result back as a tool message', async () => {
    const { bodies } = stubLlm([call('c1'), { content: 'ตอนนี้มีคนรอคลอด 9 คน' }]);
    const executeTool = vi.fn(nine);

    const result = await runChatTurn({ ...BASE, executeTool });

    expect(result.answer).toBe('ตอนนี้มีคนรอคลอด 9 คน');
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(bodies).toHaveLength(2);
    const second = bodies[1].messages as Array<Record<string, unknown>>;
    expect(second.find((m) => m.role === 'tool')?.tool_call_id).toBe('c1');
    expect(toolMessages(bodies[1])[0]).toContain('9');
    // The assistant turn carrying tool_calls must be replayed too, or the
    // server rejects the orphaned tool message.
    expect(second.some((m) => m.role === 'assistant' && Array.isArray(m.tool_calls))).toBe(true);
    expect(result.toolTrace.map((t) => t.name)).toEqual(['get_stage_kpis']);
  });

  it('answers directly when the model calls no tool (single round)', async () => {
    const { bodies } = stubLlm([{ content: 'สวัสดีค่ะ' }]);
    const result = await runChatTurn({ ...BASE, executeTool: vi.fn() });
    expect(result.answer).toBe('สวัสดีค่ะ');
    expect(bodies).toHaveLength(1);
  });

  it('sends the earlier conversation in order, with the question last', async () => {
    const { bodies } = stubLlm([{ content: 'ok' }]);
    await runChatTurn({
      ...BASE,
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'ถามก่อนหน้า' },
        { role: 'assistant', content: 'ตอบก่อนหน้า' },
        { role: 'user', content: 'ถามใหม่' },
      ],
      executeTool: vi.fn(),
    });
    const sent = bodies[0].messages as Array<{ role: string; content: unknown }>;
    expect(sent.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(JSON.stringify(sent.map((m) => m.content))).toMatch(
      /sys.*ถามก่อนหน้า.*ตอบก่อนหน้า.*ถามใหม่/,
    );
  });

  it('forces an answer on the final round: no tools offered, told to answer last', async () => {
    const { bodies } = stubLlm([call('a'), call('b', '{"ward":"1"}'), { content: 'สรุป: 9 คน' }]);

    const result = await runChatTurn({ ...BASE, maxRounds: 3, executeTool: vi.fn(nine) });

    expect(result.answer).toBe('สรุป: 9 คน');
    expect(offeredTools(bodies[1])).toEqual(['get_stage_kpis']);
    expect(bodies[2].tools).toBeUndefined();
    const last = (bodies[2].messages as Array<{ role: string; content: unknown }>).at(-1);
    expect(last?.role).toBe('system');
    expect(JSON.stringify(last?.content)).toContain('ห้ามเรียกเครื่องมือเพิ่ม');
  });

  it('offers no tools at all when only one round is allowed', async () => {
    const { bodies } = stubLlm([{ content: 'ok' }]);
    await runChatTurn({ ...BASE, maxRounds: 1, executeTool: vi.fn() });
    expect(bodies[0].tools).toBeUndefined();
  });

  it('stops a model that keeps calling tools it is no longer offered', async () => {
    const { bodies } = stubLlm([call('a'), call('b'), call('c')]);
    const executeTool = vi.fn(nine);

    const result = await runChatTurn({ ...BASE, maxRounds: 2, executeTool });

    expect(bodies).toHaveLength(3); // two rounds plus the one forced summary
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(result.answer).toContain('ลองถามใหม่อีกครั้ง');
  });

  it('never re-executes an identical call — it replays the cached result', async () => {
    const { bodies } = stubLlm([
      call('1', '{"ward":"1"}'),
      call('2', '{"ward":"1"}'),
      { content: 'ok' },
    ]);
    const executeTool = vi.fn(nine);

    const result = await runChatTurn({ ...BASE, maxRounds: 3, executeTool });

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(toolMessages(bodies[2])[1]).toMatch(/เดิมไปแล้ว[\s\S]*9/);
    expect(result.toolTrace[1].cached).toBe(true);
  });

  it('never runs a call with malformed arguments, nor sends them back as arguments', async () => {
    const { bodies } = stubLlm([
      call('bad', '{"ward":"12'),
      { content: 'ขออภัย ขอข้อมูลอีกครั้ง' },
    ]);
    const executeTool = vi.fn(nine);

    const result = await runChatTurn({ ...BASE, executeTool });

    expect(executeTool).not.toHaveBeenCalled();
    expect(result.answer).toContain('ขออภัย');
    const replayed = (bodies[1].messages as Array<Record<string, unknown>>).flatMap(
      (m) => (m.tool_calls ?? []) as Array<{ function: { arguments: string } }>,
    );
    expect(() => replayed.map((c) => JSON.parse(c.function.arguments))).not.toThrow();
  });

  it('tells the model which tools exist when it names one that does not', async () => {
    const { bodies } = stubLlm([call('x', '{}', 'delete_patient'), { content: 'ทำไม่ได้ค่ะ' }]);
    const executeTool = vi.fn(nine);

    await runChatTurn({ ...BASE, executeTool });

    expect(executeTool).not.toHaveBeenCalled();
    expect(toolMessages(bodies[1])[0]).toMatch(/delete_patient[\s\S]*get_stage_kpis/);
  });

  it('turns a throwing tool into an in-band error message, never a rejection', async () => {
    const { bodies } = stubLlm([call('x'), { content: 'ยังดึงข้อมูลไม่ได้' }]);
    const executeTool = vi.fn(async () => {
      throw new Error('db exploded');
    });

    const result = await runChatTurn({ ...BASE, executeTool });

    expect(result.answer).toBe('ยังดึงข้อมูลไม่ได้');
    expect(result.toolTrace[0].ok).toBe(false);
    expect(toolMessages(bodies[1])[0]).toContain('tool_failed');
  });

  it('synthesizes an answer when the loop ends with tool results but no text', async () => {
    stubLlm([call('q'), { content: null }, { content: 'สรุปสุดท้าย' }]);
    const result = await runChatTurn({ ...BASE, maxRounds: 2, executeTool: vi.fn(nine) });
    expect(result.answer).toBe('สรุปสุดท้าย');
  });

  it('gives up on a silent model after telling it to answer twice', async () => {
    const silent = { content: null };
    const { bodies } = stubLlm([silent, silent, silent, silent, silent]);
    const result = await runChatTurn({ ...BASE, maxRounds: 5, executeTool: vi.fn() });
    expect(bodies).toHaveLength(3);
    expect(result.answer).toContain('ลองถามใหม่อีกครั้ง');
  });

  it('says so when the answer was cut off by the length limit', async () => {
    stubLlm([{ content: 'ให้ยาขนาด', finishReason: 'length' }]);
    const result = await runChatTurn({ ...BASE, executeTool: vi.fn() });
    expect(result.answer).toMatch(/^ให้ยาขนาด[\s\S]*ยังไม่ครบ/);
  });
});

describe('runChatTurn — the request to the model server', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the configured model settings', async () => {
    const { bodies } = stubLlm([{ content: 'ok' }]);
    await runChatTurn({ ...BASE, executeTool: vi.fn() });
    expect(bodies[0]).toMatchObject({
      model: 'test-model',
      max_tokens: 8000,
      temperature: 0.9,
      top_p: 0.8,
      top_k: -1,
      chat_template_kwargs: { enable_thinking: true },
    });
  });

  it('does not name this project or advertise pi in its headers', async () => {
    const { headers } = stubLlm([{ content: 'ok' }]);
    await runChatTurn({ ...BASE, executeTool: vi.fn() });
    expect(JSON.stringify(headers)).not.toMatch(/lrms|bms|pi\.dev|referer|x-title/i);
    expect(headers[0]['user-agent']).toBe('pi');
  });

  it('rejects when the server fails, without repeating what the server said', async () => {
    // A validation error from the server can quote the prompt, which holds patients.
    stubLlm([{ error: { status: 500, body: '{"error":{"message":"input: HN 12345"}}' } }]);
    const turn = runChatTurn({ ...BASE, executeTool: vi.fn() });
    await expect(turn).rejects.toThrow(/HTTP 500/);
    await turn.catch((e: Error) => expect(e.message).not.toContain('12345'));
  });

  it('rejects when the server does not answer in time', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      ),
    );
    await expect(
      runChatTurn({ ...BASE, llm: { ...BASE.llm, timeoutMs: 40 }, executeTool: vi.fn() }),
    ).rejects.toThrow(/40 ms/);
  });
});

describe('runChatTurn — stopping early', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stops asking the model once the nurse has left', async () => {
    const { bodies } = stubLlm([{ hang: true }, { content: 'too late' }]);
    const left = new AbortController();
    const turn = runChatTurn({ ...BASE, executeTool: nine, signal: left.signal });
    setTimeout(() => left.abort(), 30);
    await expect(turn).rejects.toMatchObject({ reason: 'abandoned' });
    expect(bodies).toHaveLength(1);
  });

  it('does not start when the nurse has left already', async () => {
    const { bodies } = stubLlm([]);
    const turn = runChatTurn({ ...BASE, executeTool: nine, signal: AbortSignal.abort() });
    await expect(turn).rejects.toMatchObject({ reason: 'abandoned' });
    expect(bodies).toHaveLength(0);
  });

  it('gives the whole question one time limit, however many requests it takes', async () => {
    stubLlm([call('c1'), { hang: true }]);
    const turn = runChatTurn({ ...BASE, executeTool: nine, turnTimeoutMs: 60 });
    await expect(turn).rejects.toMatchObject({ reason: 'timeout' });
  });

  it('does not wait for a lookup that never finishes', async () => {
    stubLlm([call('c1'), { content: 'too late' }]);
    const never = () => new Promise<never>(() => {});
    const turn = runChatTurn({ ...BASE, executeTool: never, turnTimeoutMs: 60 });
    await expect(turn).rejects.toMatchObject({ reason: 'timeout' });
  }, 2000);

  it('says when a question was too long for the model, without quoting the server', async () => {
    const body = JSON.stringify({
      error: { message: "This model's maximum context length is 65536 tokens. HN 101 สมหญิง" },
    });
    stubLlm([{ error: { status: 400, body } }]);
    const failure = await runChatTurn({ ...BASE, executeTool: nine }).catch((e: Error) => e);
    expect((failure as Error).message).toMatch(/too long for the model/);
    expect((failure as Error).message).not.toMatch(/สมหญิง|101/);
  });
});
