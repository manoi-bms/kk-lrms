// Stands in for the OpenAI-compatible model server: answers each request with
// the next scripted reply, as the server-sent-event stream pi reads.
import { vi } from 'vitest';

export interface ScriptedReply {
  content?: string | null;
  toolCalls?: Array<{ id: string; name: string; args: string }>;
  finishReason?: 'stop' | 'tool_calls' | 'length';
  /** Answer with this HTTP status and body instead of a completion. */
  error?: { status: number; body: string };
  /** Never answer; the request ends only when the caller gives up. */
  hang?: true;
}

export interface LlmStub {
  bodies: Array<Record<string, unknown>>;
  headers: Array<Record<string, string>>;
  urls: string[];
}

function sse(reply: ScriptedReply): string {
  const base = { id: 'c', object: 'chat.completion.chunk', created: 1, model: 'test-model' };
  const chunk = (delta: object, finish_reason: string | null) => {
    const choices = [{ index: 0, delta, finish_reason }];
    return `data: ${JSON.stringify({ ...base, choices })}\n\n`;
  };
  const finish = reply.finishReason ?? (reply.toolCalls?.length ? 'tool_calls' : 'stop');
  return [
    chunk({ role: 'assistant', content: reply.content ?? null }, null),
    ...(reply.toolCalls ?? []).map((call, index) =>
      chunk(
        {
          tool_calls: [
            {
              index,
              id: call.id,
              type: 'function',
              function: { name: call.name, arguments: call.args },
            },
          ],
        },
        null,
      ),
    ),
    chunk({}, finish),
    'data: [DONE]\n\n',
  ].join('');
}

/** Replaces `fetch`. Requests to other hosts go to `otherwise`, if given. */
export function stubLlm(
  script: ScriptedReply[],
  otherwise?: (url: string, init?: RequestInit) => Promise<Response>,
): LlmStub {
  const stub: LlmStub = { bodies: [], headers: [], urls: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith('/chat/completions')) {
        if (otherwise) return otherwise(url, init);
        throw new Error(`unexpected request to ${url}`);
      }
      stub.urls.push(url);
      stub.bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      stub.headers.push(Object.fromEntries(new Headers(init?.headers).entries()));
      const reply = script.shift();
      if (!reply) throw new Error('LLM called more times than scripted');
      if (reply.hang) {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
        });
      }
      if (reply.error) {
        return new Response(reply.error.body, { status: reply.error.status });
      }
      return new Response(sse(reply), { headers: { 'content-type': 'text/event-stream' } });
    }),
  );
  return stub;
}

/** The tool messages of a request, i.e. what the model was told. */
export function toolMessages(body: Record<string, unknown>): string[] {
  return (body.messages as Array<{ role: string; content: unknown }>)
    .filter((m) => m.role === 'tool')
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
}

/** Names of the tools a request offered. */
export function offeredTools(body: Record<string, unknown>): string[] {
  return ((body.tools ?? []) as Array<{ function: { name: string } }>).map((t) => t.function.name);
}
