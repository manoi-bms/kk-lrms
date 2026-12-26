// The chatbot's model server, as pi sees it: one self-hosted OpenAI-compatible
// endpoint (vLLM/SGLang).
import type { StreamFn } from '@earendil-works/pi-agent-core';
import {
  isContextOverflow,
  type AssistantMessage,
  type ClientIdentity,
  type Model,
} from '@earendil-works/pi-ai';
import { streamSimple } from '@earendil-works/pi-ai/api/openai-completions';
import type { ChatLlmSettings } from '@/config/clinical-chat-config';

type ChatModel = Model<'openai-completions'>;

/** pi refuses to send a request without a key; a server that asks for none
 *  ignores this one. */
const NO_KEY = 'none';

/** Sent as `User-Agent: pi`: no version, platform, project or referring site. */
export const CHAT_IDENTITY: ClientIdentity = { userAgent: 'short', attribution: null };

export function chatModel(llm: ChatLlmSettings): ChatModel {
  return {
    id: llm.model,
    name: llm.model,
    api: 'openai-completions',
    provider: 'self-hosted',
    baseUrl: llm.baseUrl.replace(/\/+$/, ''),
    // Thinking is switched by the server's chat template (below), not by the
    // `reasoning_effort` field pi would send for a reasoning model.
    reasoning: false,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 0, // unknown: pi must not shorten answers to fit a guess
    maxTokens: llm.maxTokens,
    samplingParams: {
      top_p: llm.topP,
      top_k: llm.topK,
      chat_template_kwargs: { enable_thinking: llm.enableThinking },
    },
    compat: {
      maxTokensField: 'max_tokens',
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsStore: false,
      supportsStrictMode: false,
      // Keeps "answer now" at the end of the conversation, where it works best;
      // pi would otherwise move it up into the first system message.
      supportsMidConvoSystemMessages: true,
    },
  };
}

export interface ChatModelRequests {
  stream: StreamFn;
  /** Why the latest request failed, in words that are safe to log. The server's
   *  own message can quote the prompt, which holds patients. */
  failure: (reply?: AssistantMessage) => Error;
}

/** pi reports failures in the reply instead of throwing, and has no limit on
 *  how long a reply may take. This supplies both. */
export function chatModelRequests(llm: ChatLlmSettings): ChatModelRequests {
  let status: number | undefined;
  let deadline: AbortSignal | undefined;
  return {
    stream: (model, context, options) => {
      status = undefined;
      deadline = AbortSignal.timeout(llm.timeoutMs);
      return streamSimple(model as ChatModel, context, {
        ...options,
        apiKey: llm.apiKey ?? NO_KEY,
        maxTokens: llm.maxTokens,
        temperature: llm.temperature,
        signal: options?.signal ? AbortSignal.any([options.signal, deadline]) : deadline,
        onResponse: (response) => {
          status = response.status;
        },
      });
    },
    failure: (reply) => {
      const stopReason = reply?.stopReason ?? 'no reply';
      if (deadline?.aborted) {
        return new Error(`chat model did not finish answering within ${llm.timeoutMs} ms`);
      }
      if (reply && isContextOverflow(reply)) {
        return new Error(`chat question is too long for the model: HTTP ${status ?? 'unknown'}`);
      }
      if (status !== undefined) {
        return new Error(`chat model request failed: HTTP ${status} (${stopReason})`);
      }
      const detail = reply?.errorMessage ?? stopReason;
      return new Error(`chat model could not be reached: ${detail}`);
    },
  };
}
