// PIH, PPH, shock index and MEOWS for one woman, and the counts for many. Pure
// and client-safe; thresholds and sources are in config/maternal-watch.ts.
//
// The rule behind every function: a score is only "clear" when the readings it
// needs were really taken, recently, and could be real. Anything else is
// "unknown", which the screens count separately and never draw as normal.
import { ANC_CLASSIFYING_CANON } from '@/config/anc-classifying-canon';
import {
  ANC_ITEM_FACTOR,
  MEOWS_BANDS,
  MEOWS_YELLOWS_NEEDED,
  PIH_BP,
  PIH_FACTORS,
  PIH_MODERATE_FACTORS_NEEDED,
  PPH_BLOOD_LOSS_ML,
  PPH_FACTORS,
  PPH_FACTORS_FOR_HIGH,
  SHOCK_INDEX,
  WATCH_FACTOR_TH,
  WATCH_LEVELS,
  WATCH_READING_MAX_AGE_HOURS,
  type MeowsKey,
  type WatchFactor,
  type WatchKey,
  type WatchLevel,
} from '@/config/maternal-watch';
import { plausibleBp, plausibleVital } from '@/config/vital-plausibility';
import { normalizeProteinuriaGrade } from '@/services/maternal-screening';
import type { ProteinuriaGrade } from '@/types/maternal-screening';

export interface WatchReading {
  at: string;
  pulse: number | null;
  sbp: number | null;
  dbp: number | null;
  respiratoryRate: number | null;
  temperature: number | null;
  spo2: number | null;
  bloodLossMl: number | null;
  /** As the hospital wrote it. */
  urineProtein: string | null;
}

export interface WatchInput {
  readings: readonly WatchReading[];
  deliveredAt: string | null;
  factors: readonly WatchFactor[];
  /** False when no risk history ever arrived for her. */
  factorsKnown: boolean;
}

export interface WatchItem {
  level: WatchLevel;
  /** What to show in a few words; empty when there is nothing to say. */
  label: string;
  reasons: string[];
  /** What was not recorded, in Thai. */
  missing: string[];
  at: string | null;
}

export interface ShockWatch extends WatchItem {
  value: number | null;
  /** The value exists but is too old to judge. */
  stale: boolean;
}

export interface MaternalWatch {
  shock: ShockWatch;
  pih: WatchItem;
  pph: WatchItem;
  meows: WatchItem;
}

const HOUR = 3600_000;
const item = (level: WatchLevel, over: Partial<WatchItem> = {}): WatchItem => ({
  level,
  label: '',
  reasons: [],
  missing: [],
  at: null,
  ...over,
});
const unknown = (...missing: string[]) => item('unknown', { missing });

const time = (r: Pick<WatchReading, 'at'>) => Date.parse(r.at);

/** Newest first, impossible values removed, future times dropped. */
function clean(readings: readonly WatchReading[], now: Date): WatchReading[] {
  return readings
    .filter((r) => time(r) <= now.getTime())
    .map((r) => ({
      ...r,
      ...plausibleBp(r.sbp, r.dbp),
      pulse: plausibleVital('pulse', r.pulse),
      respiratoryRate: plausibleVital('respiratoryRate', r.respiratoryRate),
      temperature: plausibleVital('temperature', r.temperature),
      spo2: plausibleVital('spo2', r.spo2),
      bloodLossMl: plausibleVital('bloodLossMl', r.bloodLossMl),
    }))
    .sort((a, b) => time(b) - time(a));
}

const isRecent = (r: Pick<WatchReading, 'at'>, now: Date) =>
  now.getTime() - time(r) <= WATCH_READING_MAX_AGE_HOURS * HOUR;

// --------------------------------------------------------------- shock index

/** Pulse over systolic pressure, rounded to what the screen shows. */
export function shockIndex(pulse: number | null, sbp: number | null): number | null {
  const p = plausibleVital('pulse', pulse);
  const s = plausibleVital('sbp', sbp);
  return p === null || s === null ? null : Math.round((p / s) * 100) / 100;
}

export function shockLevel(value: number): WatchLevel {
  if (value >= SHOCK_INDEX.urgent) return 'danger';
  return value >= SHOCK_INDEX.watch ? 'warn' : 'clear';
}

export function shockWatch(readings: readonly WatchReading[], now: Date = new Date()): ShockWatch {
  const last = clean(readings, now).find((r) => r.pulse !== null && r.sbp !== null);
  const value = last ? shockIndex(last.pulse, last.sbp) : null;
  if (!last || value === null) {
    return { ...unknown('ชีพจรและความดัน'), value: null, stale: false };
  }
  const label = `Shock index ${value.toFixed(2)}`;
  const reasons = [`ชีพจร ${last.pulse} ความดันตัวบน ${last.sbp}`];
  if (!isRecent(last, now)) {
    return { ...unknown('ค่าใหม่ใน 24 ชม.'), label, reasons, at: last.at, value, stale: true };
  }
  return { ...item(shockLevel(value), { label, reasons, at: last.at }), value, stale: false };
}

// ---------------------------------------------------------------------- PIH

const HEAVY_PROTEIN: readonly ProteinuriaGrade[] = ['TWO_PLUS', 'THREE_PLUS', 'FOUR_PLUS'];
const PROTEIN_TH: Partial<Record<ProteinuriaGrade, string>> = {
  ONE_PLUS: 'โปรตีนในปัสสาวะ +1',
  TWO_PLUS: 'โปรตีนในปัสสาวะ +2',
  THREE_PLUS: 'โปรตีนในปัสสาวะ +3',
  FOUR_PLUS: 'โปรตีนในปัสสาวะ +4',
};

const reaches = (
  r: Pick<WatchReading, 'sbp' | 'dbp'>,
  limit: { sbp: number; dbp: number },
): boolean => (r.sbp ?? 0) >= limit.sbp || (r.dbp ?? 0) >= limit.dbp;

const bpRank = (r: WatchReading) =>
  reaches(r, PIH_BP.severe) ? 2 : reaches(r, PIH_BP.high) ? 1 : 0;

const pihFactorsMet = (factors: readonly WatchFactor[]): WatchFactor[] => {
  const known = factors.filter((f) => PIH_FACTORS[f]);
  const high = known.some((f) => PIH_FACTORS[f] === 'high');
  return high || known.length >= PIH_MODERATE_FACTORS_NEEDED ? known : [];
};

export function pihWatch(input: WatchInput, now: Date = new Date()): WatchItem {
  const recent = clean(input.readings, now).filter((r) => isRecent(r, now));
  // The worst pressure of the day: one that settled after treatment still counts.
  const worst = recent
    .filter((r) => r.sbp !== null || r.dbp !== null)
    .reduce<WatchReading | null>(
      (a, b) =>
        a === null ||
        bpRank(b) > bpRank(a) ||
        (bpRank(b) === bpRank(a) && (b.sbp ?? 0) > (a.sbp ?? 0))
          ? b
          : a,
      null,
    );
  const protein = recent
    .map((r) => normalizeProteinuriaGrade(r.urineProtein))
    .find((g) => g !== 'UNKNOWN');
  const met = pihFactorsMet(input.factors);
  const factorWords = met.map((f) => WATCH_FACTOR_TH[f]);
  const proteinWords = protein && PROTEIN_TH[protein] ? [PROTEIN_TH[protein]!] : [];
  const rank = worst ? bpRank(worst) : 0;

  if (worst && rank > 0) {
    const bp = `${worst.sbp ?? '—'}/${worst.dbp ?? '—'}`;
    const heavy = protein !== undefined && HEAVY_PROTEIN.includes(protein);
    return item(rank === 2 || heavy ? 'danger' : 'warn', {
      label: `ความดันสูง${rank === 2 ? 'มาก' : ''} ${bp}`,
      reasons: [...proteinWords, ...factorWords],
      missing: protein === undefined ? ['โปรตีนในปัสสาวะ'] : [],
      at: worst.at,
    });
  }
  // Half a pressure can raise an alarm above, but it cannot clear her.
  const measured = recent.some((r) => r.sbp !== null && r.dbp !== null);
  const missing = measured ? [] : ['ความดันโลหิต'];
  if (met.length > 0) {
    return item('risk', {
      label: 'เสี่ยงความดันสูง',
      reasons: factorWords,
      missing,
      at: worst?.at ?? null,
    });
  }
  return worst && measured
    ? item('clear', { reasons: proteinWords, at: worst.at })
    : unknown(...missing);
}

// ---------------------------------------------------------------------- PPH

export function pphWatch(input: WatchInput, now: Date = new Date()): WatchItem {
  const most = clean(input.readings, now)
    .filter((r) => r.bloodLossMl !== null)
    .reduce<WatchReading | null>(
      (a, b) => (a === null || b.bloodLossMl! > a.bloodLossMl! ? b : a),
      null,
    );
  const reasons = PPH_FACTORS.filter((f) => input.factors.includes(f)).map(
    (f) => WATCH_FACTOR_TH[f],
  );
  const loss = most?.bloodLossMl ?? null;
  if (most && loss !== null && loss >= PPH_BLOOD_LOSS_ML.high) {
    return item(loss >= PPH_BLOOD_LOSS_ML.severe ? 'danger' : 'warn', {
      label: `เสียเลือด ${loss.toLocaleString('en-US')} มล.`,
      reasons,
      at: most.at,
    });
  }
  const missing = input.deliveredAt && loss === null ? ['ปริมาณเลือดที่เสีย'] : [];
  if (reasons.length > 0) {
    const high = reasons.length >= PPH_FACTORS_FOR_HIGH;
    return item(high ? 'risk_high' : 'risk', {
      label: high ? 'เสี่ยงตกเลือดสูง' : 'เสี่ยงตกเลือด',
      reasons,
      missing,
    });
  }
  if (missing.length > 0) return unknown(...missing);
  if (!input.factorsKnown) return unknown('ประวัติความเสี่ยงจากฝากครรภ์');
  return item('clear', { at: most?.at ?? null });
}

// -------------------------------------------------------------------- MEOWS

const MEOWS_KEYS = Object.keys(MEOWS_BANDS) as MeowsKey[];

function meowsColour(key: MeowsKey, value: number): 'red' | 'yellow' | null {
  const band = MEOWS_BANDS[key];
  if (value < (band.redBelow ?? -Infinity) || value > (band.redAbove ?? Infinity)) return 'red';
  return band.yellow.some(([low, high]) => value >= low && value <= high) ? 'yellow' : null;
}

/** One time point, the newest: values taken hours apart are not one picture. */
export function meows(readings: readonly WatchReading[], now: Date = new Date()): WatchItem {
  const last = clean(readings, now).find((r) => MEOWS_KEYS.some((k) => r[k] !== null));
  if (!last || !isRecent(last, now)) {
    return { ...unknown('สัญญาณชีพใน 24 ชม.'), at: last?.at ?? null };
  }
  const seen = MEOWS_KEYS.flatMap((key) => {
    const value = last[key];
    const colour = value === null ? null : meowsColour(key, value);
    return colour ? [{ colour, words: `${MEOWS_BANDS[key].labelTh} ${value}` }] : [];
  });
  const missing = MEOWS_KEYS.filter((k) => last[k] === null && !MEOWS_BANDS[k].optional).map(
    (k) => MEOWS_BANDS[k].labelTh,
  );
  const red = seen.filter((s) => s.colour === 'red');
  const reasons = [...red, ...seen.filter((s) => s.colour === 'yellow')].map((s) => s.words);
  const found = { reasons, missing, at: last.at };
  if (red.length > 0) return item('danger', { label: 'MEOWS แดง', ...found });
  if (seen.length >= MEOWS_YELLOWS_NEEDED) return item('warn', { label: 'MEOWS เหลือง', ...found });
  return item(missing.length > 0 ? 'unknown' : 'clear', found);
}

// ------------------------------------------------------------------ factors

const FACTOR_BY_ANC_LABEL = new Map(
  ANC_CLASSIFYING_CANON.flatMap(({ id, labelTh }) =>
    ANC_ITEM_FACTOR[id] ? [[labelTh, ANC_ITEM_FACTOR[id]] as const] : [],
  ),
);

/** The stored ANC risk labels that matter here, matched whole, never in part. */
export function factorsFromAncRules(labels: readonly string[]): WatchFactor[] {
  return [...new Set(labels.flatMap((l) => FACTOR_BY_ANC_LABEL.get(l) ?? []))];
}

// ----------------------------------------------------------------- together

export function evaluateWatch(input: WatchInput, now: Date = new Date()): MaternalWatch {
  return {
    shock: shockWatch(input.readings, now),
    pih: pihWatch(input, now),
    pph: pphWatch(input, now),
    meows: meows(input.readings, now),
  };
}

export function worstWatchLevel(watch: Partial<MaternalWatch>): WatchLevel {
  const levels = Object.values(watch).map((w) => WATCH_LEVELS.indexOf(w.level));
  return levels.length > 0 ? WATCH_LEVELS[Math.min(...levels)] : 'unknown';
}

/** The conditions worth a chip on her row, worst first. The shock index is
 *  left out while it is normal: its number is shown on its own. */
export function watchFindings(
  watch: Partial<MaternalWatch>,
): Array<{ key: WatchKey; item: WatchItem }> {
  return (Object.entries(watch) as Array<[WatchKey, WatchItem]>)
    .filter(([, w]) => w.level !== 'clear' && w.level !== 'unknown')
    .map(([key, item]) => ({ key, item }))
    .sort((a, b) => WATCH_LEVELS.indexOf(a.item.level) - WATCH_LEVELS.indexOf(b.item.level));
}

/** Someone should look at her now: a reading is off, not only a risk factor. */
export function isAlerting(watch: Partial<MaternalWatch>): boolean {
  return ['danger', 'warn'].includes(worstWatchLevel(watch));
}

/** The labour list: a danger reading first, then the highest CPD score. */
export function byUrgency(
  a: { watch?: MaternalWatch; cpdScore: number },
  b: { watch?: MaternalWatch; cpdScore: number },
): number {
  const danger = (p: { watch?: MaternalWatch }) =>
    p.watch && worstWatchLevel(p.watch) === 'danger' ? 1 : 0;
  return danger(b) - danger(a) || b.cpdScore - a.cpdScore;
}

export type WatchLevelCounts = Record<WatchLevel, number>;

const noCounts = () =>
  Object.fromEntries(WATCH_LEVELS.map((l) => [l, 0])) as unknown as WatchLevelCounts;

/** How many women are at each level, per condition. Each woman counts once. */
export function countWatch<K extends WatchKey = WatchKey>(
  watches: ReadonlyArray<Pick<MaternalWatch, K>>,
  keys: readonly K[] = ['shock', 'pih', 'pph', 'meows'] as unknown as K[],
): { total: number } & Record<K, WatchLevelCounts> {
  const counts = Object.fromEntries(keys.map((k) => [k, noCounts()])) as Record<
    K,
    WatchLevelCounts
  >;
  for (const w of watches) for (const k of keys) counts[k][w[k].level]++;
  return { total: watches.length, ...counts };
}
