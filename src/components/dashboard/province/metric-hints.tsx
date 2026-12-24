// Tooltip copy for the labour figures. VITALS_HINTS / admissionsHint belong to
// the kiosk ProvinceVitalsStrip (its "+N" deltas and colour bar);
// LABOR_ROSTER_HINT / laborAdmissionsHint describe what `/` shows. Both follow
// the SQL in services/dashboard.ts (getDashboardSummary / getDashboardTrends).
import type { ReactNode } from 'react';
import { RISK_LEVELS } from '@/config/risk-levels';
import { RiskLevel } from '@/types/domain';

export interface MetricHint {
  title: string;
  body: ReactNode;
}

export const VITALS_HINTS = {
  active: {
    title: 'ผู้ป่วยในห้องคลอดทั้งจังหวัด',
    body: (
      <>
        จำนวนผู้ป่วยที่ยังอยู่ในห้องคลอด (<strong>labor_status = ACTIVE</strong>) รวมทุก รพ.
        ใน จ.ขอนแก่นที่เปิดใช้งานในระบบ KK-LRMS. ตัวเลข <strong>+N ราย/24h</strong> =
        จำนวนรับใหม่ในรอบ 24 ชม.ที่ผ่านมา. แถบสีด้านล่างเป็นสัดส่วนตามระดับความเสี่ยง CPD ของ
        score ล่าสุด — LOW (เขียว) / MED (ส้ม) / HIGH (แดง). คะแนน CPD คำนวณจาก
        src/services/cpd-score.ts.
      </>
    ),
  },
  high: {
    title: 'ผู้ป่วยเสี่ยงสูง (CPD HIGH)',
    body: (
      <>
        ผู้ป่วย <strong>labor_status = ACTIVE</strong> ที่ <strong>CPD score ล่าสุด</strong>{' '}
        อยู่ในเกณฑ์ HIGH ตาม src/config/risk-levels.ts. ▲ <strong>+N</strong> = รับใหม่ใน 24
        ชม.ล่าสุดที่ปัจจุบันอยู่ในระดับนี้. ปฏิบัติ: เฝ้าระวังใกล้ชิด พร้อมส่งต่อ รพ.ที่มี
        ศักยภาพสูงกว่าถ้าจำเป็น.
      </>
    ),
  },
  medium: {
    title: 'ผู้ป่วยเสี่ยงปานกลาง (CPD MEDIUM)',
    body: (
      <>
        ผู้ป่วย <strong>labor_status = ACTIVE</strong> ที่ CPD score ล่าสุดอยู่ในเกณฑ์ MEDIUM.
        ▲ <strong>+N</strong> = รับใหม่ใน 24 ชม.ล่าสุดที่ปัจจุบันอยู่ในระดับนี้. ปฏิบัติ:
        ติดตามดูแลตามแนวทาง, ทบทวนคะแนน CPD ถ้าอาการเปลี่ยน.
      </>
    ),
  },
  low: {
    title: 'ผู้ป่วยเสี่ยงต่ำ (CPD LOW)',
    body: (
      <>
        ผู้ป่วย <strong>labor_status = ACTIVE</strong> ที่ CPD score ล่าสุดอยู่ในเกณฑ์ LOW
        (ปกติ). ▲ <strong>+N</strong> = รับใหม่ใน 24 ชม.ล่าสุดที่ปัจจุบันอยู่ในระดับนี้.
      </>
    ),
  },
} satisfies Record<string, MetricHint>;

export function admissionsHint(today: number, avg7d: number): MetricHint {
  return {
    title: 'รับเข้าห้องคลอดในรอบ 24 ชั่วโมง',
    body: (
      <>
        กราฟแท่งแสดงจำนวนผู้ป่วยรับเข้าใหม่ <strong>ทุกชั่วโมงตลอด 24 ชม.ล่าสุด</strong>{' '}
        (เวลาประเทศไทย, Asia/Bangkok). <strong>{today} today</strong> =
        รับเข้าตั้งแต่ 00:00 ของวันนี้.{' '}
        <strong>avg {avg7d.toFixed(1)}</strong> = ค่าเฉลี่ยรับเข้าต่อวันใน 7
        วันที่ผ่านมา. ถ้า today สูงกว่า avg อย่างเห็นได้ชัด แสดงว่ามีการรับเข้าผิดปกติ
        ควรตรวจสอบสาเหตุ.
      </>
    ),
  };
}

/** "สูง ≥ 10, ปานกลาง ≥ 5" — read from RISK_LEVELS so the copy follows the config. */
const CPD_THRESHOLD_TEXT = `เกณฑ์ CPD ของระบบ (สูง ≥ ${RISK_LEVELS[RiskLevel.HIGH].minScore}, ปานกลาง ≥ ${RISK_LEVELS[RiskLevel.MEDIUM].minScore})`;

/** What the labour roster on `/` lists and how its levels are set. */
export const LABOR_ROSTER_HINT: MetricHint = {
  title: 'ผู้คลอดในห้องคลอดทั้งจังหวัด',
  body: (
    <>
      ผู้ป่วยที่<strong>ยังไม่จำหน่ายจากห้องคลอด</strong> รวมทุก รพ. ที่เปิดใช้งานในระบบ KK-LRMS
      รวมรายที่คลอดแล้วแต่ยังไม่จำหน่าย. ระดับความเสี่ยงมาจาก<strong>คะแนน CPD ล่าสุด</strong> ตาม
      {CPD_THRESHOLD_TEXT}. รายที่ยังไม่มีคะแนนนับอยู่ใน &quot;ทั้งหมด&quot; เท่านั้น.
    </>
  ),
};

export function laborAdmissionsHint(today: number, avg7d: number): MetricHint {
  return {
    title: 'รับเข้าห้องคลอดในรอบ 24 ชั่วโมง',
    body: (
      <>
        กราฟแท่งแสดงจำนวนผู้ป่วยรับเข้าใหม่ <strong>ทุกชั่วโมงตลอด 24 ชม.ล่าสุด</strong>{' '}
        (เวลาประเทศไทย, Asia/Bangkok) แท่งขวาสุดคือชั่วโมงปัจจุบัน.{' '}
        <strong>วันนี้ {today} ราย</strong> = รับเข้าตั้งแต่ 00:00 ของวันนี้.{' '}
        <strong>เฉลี่ย 7 วัน {avg7d.toFixed(1)} ราย/วัน</strong> = ค่าเฉลี่ยรับเข้าต่อวันใน 7
        วันที่ผ่านมา. ถ้าวันนี้สูงกว่าค่าเฉลี่ยอย่างเห็นได้ชัด แสดงว่ามีการรับเข้าผิดปกติ
        ควรตรวจสอบสาเหตุ.
      </>
    ),
  };
}
