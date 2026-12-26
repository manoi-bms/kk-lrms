// @vitest-environment node
//
// Answers are read by nurses. The model sees tool names, field names and codes,
// and used to repeat them ("not_found", "labor_status = ACTIVE").
import { describe, it, expect } from 'vitest';
import { clinicalSystemPrompt, statisticsSystemPrompt } from '@/services/chat/prompt-config';

describe.each([
  ['clinical', clinicalSystemPrompt],
  ['statistics', statisticsSystemPrompt],
])('the %s instructions', (_mode, prompt) => {
  it('ask for plain words instead of names and codes from inside the system', () => {
    expect(prompt()).toContain('ห้ามแสดงชื่อเครื่องมือ ชื่อช่องข้อมูล หรือรหัสภายในระบบ');
  });
});
