// Clinical-chatbot service: one question in, one answer out (business logic
// lives in services, never in route handlers: constitution IV). It gathers the
// context, the conversation so far and the tools; agent-loop runs the turn.
import { logger } from '@/lib/logger';
import { runChatTurn, type ChatTurnMessage } from './agent-loop';
import { CODEMODE_TOOL } from './codemode';
import { chatToolsForMode, runChatTool, type ChatToolContext } from './tool-registry';
import {
  clinicalChatCodemode,
  clinicalChatLimits,
  clinicalChatLlm,
} from '@/config/clinical-chat-config';
import { buildChatContext } from './context-builder';
import {
  clinicalSystemPrompt,
  statisticsSystemPrompt,
  renderContextBlock,
  type ClinicalChatMode,
} from './prompt-config';
import { buildStatisticsContext } from './stats-context-builder';
import { getChatHistory, appendChatTurn, type ChatMemoryScope } from './memory-store';
import type { DatabaseAdapter } from '@/db/adapter';

export interface ChatReply {
  answer: string;
  /** Tools that returned real data for this answer, in call order. Surfaced in
   *  the UI as provenance: "did this number come from anywhere?". Empty means
   *  the model answered from the injected context or its own weights. */
  sources: string[];
}

export interface ChatServiceDeps {
  db: DatabaseAdapter;
  /** Session hospital code — RAG scope. Null skips patient context (header-only chat). */
  hospitalCode?: string;
  /** Session user id — enables bounded multi-turn memory (Redis TTL). */
  userId?: string;
  /** Chat mode: 'clinical' (maternity ward, per-patient RAG) is the default;
   *  'statistics' (dashboard) injects deterministic aggregate counts. */
  mode?: ClinicalChatMode;
  /** BMS session id forwarded from the browser — bearer for the hosted medical
   *  knowledge base (ask_medical_ebook). Absent ⇒ that tool refuses in-band. */
  bmsSessionId?: string | null;
  /** Aborted when the person asking has gone; the turn stops there. */
  signal?: AbortSignal;
}

/**
 * Sends a single-turn Thai clinical question to the self-hosted
 * DeepSeek-V4-Flash endpoint with reasoning (thinking) ENABLED by default
 * (extra_body.chat_template_kwargs.enable_thinking from config — DeepSeek
 * sampling params only take effect while thinking is on) and a hard max_tokens
 * cap (cost lever #1; 8k covers reasoning tokens). The endpoint/model/limits
 * all come from config, never literals.
 *
 * Phase 1: when a hospitalCode is provided, a PDPA-redacted patient context
 * block (masked name/CID, clinical fields only) is built and injected into the
 * user turn so the model answers with the hospital's own patients in scope.
 */
export async function askClinicalQuestion(
  question: string,
  deps: ChatServiceDeps,
): Promise<ChatReply> {
  const isStats = deps.mode === 'statistics';
  // Statistics mode: deterministic aggregate counts (no PHI lists). Clinical
  // (default): hospital-scoped PDPA-redacted patient RAG.
  // NOTE: deps.hospitalCode is the session HCODE. Both builders take an hcode —
  // passing hospitals.id here is the 2026-08-06 regression (empty context →
  // "ไม่มีข้อมูล"). Statistics mode is province-wide, so it is built even when
  // the session has no hospital scope; clinical mode needs a hospital.
  const contextBlock = isStats
    ? (await buildStatisticsContext(deps.db, deps.hospitalCode)).context
    : deps.hospitalCode
      ? renderContextBlock(await buildChatContext(deps.db, deps.hospitalCode))
      : '';
  const userTurn = contextBlock ? `${contextBlock}\n\nคำถาม: ${question}` : question;

  // Multi-turn: pull bounded masked history (Redis TTL) and append this turn.
  // The bucket is scoped by mode + hospital so a ward conversation and a
  // dashboard conversation never share a transcript.
  const scope: ChatMemoryScope | null = deps.userId
    ? {
        userId: deps.userId,
        mode: isStats ? 'statistics' : 'clinical',
        hospitalCode: deps.hospitalCode,
      }
    : null;
  const history = scope ? await getChatHistory(scope) : [];
  const messages: ChatTurnMessage[] = [
    { role: 'system', content: isStats ? statisticsSystemPrompt() : clinicalSystemPrompt() },
    ...history,
    { role: 'user', content: userTurn },
  ];

  // The turn runs as a bounded tool loop: the injected block answers the common
  // questions in round 0 with zero extra latency, and anything it doesn't cover
  // (trends, per-hospital comparisons, "what's overdue", a specific HN) is
  // FETCHED instead of guessed. Tool surface is per-mode and config-driven.
  const toolContext: ChatToolContext = {
    db: deps.db,
    hospitalCode: deps.hospitalCode,
    mode: isStats ? 'statistics' : 'clinical',
    bmsSessionId: deps.bmsSessionId,
    budget: new Map(),
    ledger: [],
  };
  const limits = clinicalChatLimits();
  const { answer, toolTrace } = await runChatTurn({
    messages,
    tools: chatToolsForMode(toolContext.mode),
    maxRounds: limits.maxToolRounds,
    turnTimeoutMs: limits.turnTimeoutMs,
    signal: deps.signal,
    executeTool: (name, args) => runChatTool(toolContext, name, args),
    llm: clinicalChatLlm(),
    codemode: clinicalChatCodemode(),
  });
  if (toolTrace.length > 0) {
    // Observability for the "did it look anything up?" question — names and
    // outcomes only, never payloads or scripts (both can carry patient data).
    logger.info('clinical_chat_tools_used', {
      mode: toolContext.mode,
      tools: toolTrace.map(({ name, ok, cached, viaScript }) =>
        [name, ok ? 'ok' : 'fail', cached && 'cached', viaScript && 'script']
          .filter(Boolean)
          .join(':'),
      ),
    });
  }
  // Worth mentioning only when the script worked on data it fetched.
  const calculated =
    toolTrace.some((t) => t.name === CODEMODE_TOOL && t.ok) &&
    toolTrace.some((t) => t.viaScript && t.ok);

  // Persist the turn pair (masked transcript only) so context stays bounded.
  // Store the QUESTION, not `userTurn` — userTurn carries the freshly rendered
  // context block, and replaying up to 10 stale province snapshots per request
  // both burned the token budget and let the model answer from an old census.
  // The live block is rebuilt every turn above, so history never needs it.
  if (scope) {
    await appendChatTurn(scope, { role: 'user', content: question });
    await appendChatTurn(scope, { role: 'assistant', content: answer });
  }
  return { answer, sources: [...toolContext.ledger, ...(calculated ? [CODEMODE_TOOL] : [])] };
}
