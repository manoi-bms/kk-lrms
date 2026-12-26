// Clinical-chatbot configuration.
//
// Single source of truth for the chatbot's tunables and the DeepSeek-V4-Flash
// inference endpoint (the on-prem SGLang/vLLM server at CLINICAL_CHAT_BASE_URL
// serves model "deepseek-v4-flash"). The chatbot is ENABLED BY DEFAULT; set
// CLINICAL_CHAT_ENABLED="false" to disable (explicit opt-out, mirroring the
// MOPH_ALERTS_ENABLED pattern). Sampling defaults follow the DeepSeek V4 spec
// (constitution: no hardcoded conditions/URLs).

/** Master switch. When "false" the chat UI and /api/chat routes short-circuit
 *  503 and NEVER call the LLM (no fetch — a misconfigured deploy cannot burn
 *  compute). Any other value (or unset) = enabled. */
export function clinicalChatEnabled(): boolean {
  return process.env.CLINICAL_CHAT_ENABLED !== 'false';
}

/** DeepSeek-V4-Flash inference endpoint (SGLang/vLLM, OpenAI-compatible). */
export function clinicalChatBaseUrl(): string {
  return process.env.CLINICAL_CHAT_BASE_URL?.trim() || 'https://sglang-glm.bmscloud.in.th/v1';
}

/** Model served by clinicalChatBaseUrl() — the on-prem server exposes
 *  "deepseek-v4-flash". */
export function clinicalChatModel(): string {
  return process.env.CLINICAL_CHAT_MODEL?.trim() || 'deepseek-v4-flash';
}

export interface ClinicalChatLimits {
  /** Hard ceiling on completion tokens per request — cost lever #1 alongside
   *  enable_thinking:false (reasoning tokens are billed and can eat the whole
   *  budget if left unbounded). */
  maxTokensPerRequest: number;
  /** Per-request HTTP timeout (ms). vLLM can be slow under load. */
  timeoutMs: number;
  /** DeepSeek V4 spec sampling. */
  temperature: number;
  topP: number;
  /** Non-restrictive default (<=0 = disabled); DeepSeek guidance: "you usually
   *  only need to use temperature". */
  topK: number;
  /** Reasoning (thinking) for answer quality. DeepSeek sampling params only
   *  take effect while thinking is ON, and the 8k token cap covers reasoning
   *  tokens. Default true; set CLINICAL_CHAT_ENABLE_THINKING=false to disable. */
  enableThinking: boolean;
  /** Completions allowed per turn, including the forced final answer. 1 = the
   *  old single-shot behaviour (tools effectively off); 4 leaves room for two
   *  lookups plus a synthesis round. */
  maxToolRounds: number;
  /** Limit for a whole question (ms). Kept under the 90 s after which a typical
   *  proxy drops the request, so the nurse gets our message, not its error page. */
  turnTimeoutMs: number;
}

export function clinicalChatLimits(): ClinicalChatLimits {
  return {
    maxTokensPerRequest: numEnv('CLINICAL_CHAT_MAX_TOKENS', 8000),
    timeoutMs: numEnv('CLINICAL_CHAT_TIMEOUT_MS', 120_000),
    temperature: numEnv('CLINICAL_CHAT_TEMPERATURE', 1.0),
    topP: numEnv('CLINICAL_CHAT_TOP_P', 1.0),
    topK: numEnv('CLINICAL_CHAT_TOP_K', -1),
    enableThinking: boolEnv('CLINICAL_CHAT_ENABLE_THINKING', true),
    maxToolRounds: numEnv('CLINICAL_CHAT_MAX_TOOL_ROUNDS', 4),
    turnTimeoutMs: numEnv('CLINICAL_CHAT_TURN_TIMEOUT_MS', 85_000),
  };
}

/** Everything one request to the model needs. */
export interface ChatLlmSettings extends Pick<
  ClinicalChatLimits,
  'timeoutMs' | 'temperature' | 'topP' | 'topK' | 'enableThinking'
> {
  baseUrl: string;
  model: string;
  /** Unset for the self-hosted server, which asks for none. */
  apiKey?: string;
  maxTokens: number;
}

export function clinicalChatLlm(): ChatLlmSettings {
  const { timeoutMs, temperature, topP, topK, enableThinking, maxTokensPerRequest } =
    clinicalChatLimits();
  return {
    baseUrl: clinicalChatBaseUrl(),
    model: clinicalChatModel(),
    apiKey: process.env.LLM_API_KEY?.trim() || undefined,
    maxTokens: maxTokensPerRequest,
    timeoutMs,
    temperature,
    topP,
    topK,
    enableThinking,
  };
}

/** Limits of codemode, the scripts the model writes to combine tools and do
 *  arithmetic. A script can only call the chat tools, so these bound time and
 *  load, not access: what it may read is decided by the tools themselves. */
export interface ClinicalChatCodemode {
  enabled: boolean;
  /** Per script, including the tools it waits for. One textbook lookup may take
   *  up to 60 s, and the browser's connection is cut at about 100 s. */
  timeoutMs: number;
  memoryLimitBytes: number;
  /** Longest result handed back to the model. */
  maxOutputChars: number;
  /** Scripts running at once in this server; each one is a thread. */
  maxWorkers: number;
  /** Tool calls one script may make, refused ones included. Every call is work
   *  for the server's single main thread, so a runaway loop must end early. */
  maxCallsPerRun: number;
  /** Scripts per question: one attempt and a correction or two. */
  maxRunsPerTurn: number;
}

export function clinicalChatCodemode(): ClinicalChatCodemode {
  return {
    enabled: boolEnv('CLINICAL_CHAT_CODEMODE', true),
    timeoutMs: numEnv('CLINICAL_CHAT_CODEMODE_TIMEOUT_MS', 60_000),
    memoryLimitBytes: numEnv('CLINICAL_CHAT_CODEMODE_MEMORY_MB', 32) * 1024 * 1024,
    maxOutputChars: numEnv('CLINICAL_CHAT_CODEMODE_MAX_OUTPUT_CHARS', 20_000),
    maxWorkers: numEnv('CLINICAL_CHAT_CODEMODE_MAX_WORKERS', 4),
    maxCallsPerRun: numEnv('CLINICAL_CHAT_CODEMODE_MAX_CALLS', 40),
    maxRunsPerTurn: numEnv('CLINICAL_CHAT_CODEMODE_MAX_RUNS', 3),
  };
}

export interface ClinicalChatRateLimit {
  /** Turns allowed per user per window. The chat route is the only unmetered
   *  LLM surface in the app and a tool loop multiplies its cost per turn, so
   *  one user must not be able to pin the shared GPU. */
  limit: number;
  windowSeconds: number;
}

export function clinicalChatRateLimit(): ClinicalChatRateLimit {
  return {
    limit: numEnv('CLINICAL_CHAT_RATE_LIMIT', 20),
    windowSeconds: numEnv('CLINICAL_CHAT_RATE_WINDOW_SECONDS', 60),
  };
}

export interface ClinicalChatStatsLimits {
  /** Max hospitals listed in the statistics-mode per-hospital breakdown. Caps
   *  prompt size on a 100-hospital province; the province TOTAL is always
   *  rendered in full so a truncated list can never be mistaken for the whole
   *  (see the "no silent caps" note in stats-context-builder). */
  hospitalBreakdownLimit: number;
}

export function clinicalChatStatsLimits(): ClinicalChatStatsLimits {
  return {
    hospitalBreakdownLimit: numEnv('CLINICAL_CHAT_STATS_HOSPITAL_LIMIT', 25),
  };
}

function boolEnv(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  return raw !== 'false';
}

function numEnv(key: string, fallback: number): number {
  const raw = Number(process.env[key]);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}
