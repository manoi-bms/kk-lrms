// Thai names for what an answer was based on, keyed by the tool names the chat
// API reports as `sources`. A lookup, so a tool without a label shows its raw
// name rather than nothing; a test requires one for every tool there is.
export const CHAT_SOURCE_LABELS: Record<string, string> = {
  get_stage_kpis: 'สถิติรายระยะ',
  get_province_overview: 'ภาพรวมทั้งจังหวัด',
  get_trends: 'แนวโน้มย้อนหลัง',
  get_alerts: 'งานค้าง/แจ้งเตือน',
  get_current_datetime: 'วันเวลาปัจจุบัน',
  get_patient_context: 'ข้อมูลผู้ป่วย',
  load_playbook: 'เกณฑ์ของระบบ',
  ask_medical_ebook: 'ตำราแพทย์',
  codemode: 'ใช้สคริปต์คำนวณ',
};
