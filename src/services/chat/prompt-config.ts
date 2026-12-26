// Clinical-chat prompt templates + PDPA-safe context rendering.
//
// Constitution: no hardcoded conditions for LLM prompts — the system template
// and the patient-context block are centralized here, versioned, and (Phase 2+)
// override-able from config. Everything rendered into a prompt is allow-listed
// and already redacted by context-builder; renderContextBlock only formats.
import type { ChatContext } from './context-builder';
import { renderPlaybookIndex } from '@/config/chat-playbooks';
import { MISSING } from './missing-data';

/** Chat mode: maternity-ward = per-patient clinical RAG; statistics = dashboard
 *  aggregate counts (deterministic injection, no PHI lists). */
export type ClinicalChatMode = 'clinical' | 'statistics';

// Shared by both modes: nurses read the answer, not the tools behind it.
const PLAIN_WORDS_RULE =
  'เขียนคำตอบด้วยคำที่พยาบาลอ่านเข้าใจทันที ห้ามแสดงชื่อเครื่องมือ ชื่อช่องข้อมูล ' +
  'หรือรหัสภายในระบบ (เช่น null, not_found, labor_status, ACTIVE) ' +
  'ให้เขียนเป็นคำไทยแทน เช่น "ไม่มีข้อมูล" "ไม่พบ" "รอคลอด"';

const SYSTEM_PROMPT =
  'คุณคือผู้ช่วยทางการแพทย์ด้านสูติกรรมของระบบ KK-LRMS ต่อคำถามของพยาบาล/แพทย์ ' +
  'ตอบเป็นภาษาไทย สั้น ตรงประเด็น ให้คำแนะนำที่ปลอดภัย และบอกเมื่อไม่แน่ใจ';

const STATISTICS_SYSTEM_PROMPT =
  'คุณคือผู้ช่วยวิเคราะห์สถิติด้านสูติกรรมของระบบ KK-LRMS ประจำหน่วยงาน ' +
  'ตอบเป็นภาษาไทย ใช้ตัวเลขจากบริบทสถิติที่ให้มาหรือผลจากเครื่องมือเท่านั้น ถ้าไม่มีตัวเลข ให้ตอบว่าไม่มีข้อมูล ' +
  'ห้ามเดาตัวเลขเอง และบอกช่วงเวลา/ขอบเขตของตัวเลขอย่างชัดเจน';

/**
 * The mode prompt plus the playbook INDEX (one line per playbook). Only the
 * index rides on every turn; a body is pulled on demand via `load_playbook`, so
 * adding playbooks costs the per-turn prompt almost nothing.
 */
export function clinicalSystemPrompt(): string {
  return `${SYSTEM_PROMPT}\n${PLAIN_WORDS_RULE}\n\n${renderPlaybookIndex()}`;
}

export function statisticsSystemPrompt(): string {
  return `${STATISTICS_SYSTEM_PROMPT}\n${PLAIN_WORDS_RULE}\n\n${renderPlaybookIndex()}`;
}

/**
 * What the model is told about codemode. `declarations` are the chat tools of
 * this mode written as TypeScript, so a script knows what each one returns.
 */
export function codemodeDescription(declarations: string): string {
  return (
    'เขียนสคริปต์ JavaScript สั้น ๆ ที่เรียกเครื่องมือด้านล่างด้วย `await tools.<ชื่อ>({...})` แล้ว `return` ผลลัพธ์ — ' +
    '**ใช้เมื่อ** ต้องคำนวณ (ร้อยละ ค่าเฉลี่ย ผลต่าง จัดอันดับ) หรือต้องเรียกหลายครั้งในคำถามเดียว เช่น ผู้ป่วยหลายราย ' +
    'ห้ามคิดเลขเองในคำตอบ **อย่าใช้เมื่อ** เรียกเครื่องมือครั้งเดียวก็ตอบได้\n' +
    '- ใช้ตัวเลขจากผลของเครื่องมือเท่านั้น ห้ามพิมพ์ข้อมูลผู้ป่วยหรือสถิติลงในสคริปต์เอง\n' +
    `- ค่าที่ระบบไม่มีจะเป็นข้อความ "${MISSING}" ไม่ใช่ตัวเลข ให้กรองด้วย ` +
    '`typeof x === "number"` ก่อนคำนวณ ห้ามนับเป็น 0 และต้องบอกในคำตอบว่าขาดของใคร\n' +
    '- เครื่องมือที่ทำไม่ได้จะ throw ให้ใช้ try/catch เมื่อเรียกหลายรายการ\n\n' +
    declarations
  );
}

/**
 * Renders the PDPA-redacted patient context into a prompt block. The input is
 * ALREADY safe (maskName/maskCid by context-builder); this function must not
 * re-introduce identifiers — if a field is added here it must come from the
 * allow-list in context-builder. NEVER log the raw prompt body with patient
 * PHI (see risk register in the plan).
 */
export function renderContextBlock(ctx: ChatContext | null): string {
  if (!ctx || ctx.patients.length === 0) return '';
  const lines = ctx.patients.map((p) => {
    const ga = p.gaWeeks != null ? `${p.gaWeeks} สัปดาห์` : 'ไม่ทราบ';
    const g = p.gravida != null ? String(p.gravida) : '?';
    const pa = p.para != null ? String(p.para) : '?';
    // Pseudonymous case label + masked identifiers only (allow-list).
    return (
      `- ผู้ป่วย ${p.name} (HN ${p.hn}${p.an ? `, AN ${p.an}` : ''}) ` +
      `อายุ ${p.age} ปี · GA ${ga} · G${g}P${pa}`
    );
  });
  return `ผู้ป่วยในความดูแลของโรงพยาบาลนี้ (รหัส ${ctx.hospitalCode}):\n${lines.join('\n')}`;
}
