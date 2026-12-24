// Shared relative-time formatter. Used by the provincial dashboard's
// hospital list and the hospital console roster.
//
// `lang: 'short'`  → ASCII ("5m" / "2h" / "3d"), best for narrow columns.
// `lang: 'th'`     → Thai ("5 นาที" / "2 ชม." / "3 วัน"), human-facing copy.
export function formatRelativeAge(
  iso: string | null,
  lang: 'short' | 'th' = 'th',
): string {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (lang === 'short') {
    if (mins < 60) return `${Math.max(1, mins)}m`;
    if (hrs < 24) return `${hrs}h`;
    return `${days}d`;
  }
  if (mins < 60) return `${Math.max(1, mins)} นาที`;
  if (hrs < 24) return `${hrs} ชม.`;
  return `${days} วัน`;
}

/**
 * How long something has lasted, in Thai: "45 นาที", "5 ชม. 20 นาที",
 * "3 วัน 4 ชม.". Keeps counting past a day on purpose: a woman on the labour
 * board for three days is the thing to notice, and a calendar date hides it.
 * A start a few minutes ahead (hospital clock running fast) reads as just now;
 * `justNow` words that for things other than an admission.
 */
export function formatDurationTh(
  iso: string | null | undefined,
  now: number = Date.now(),
  justNow = 'เพิ่งรับ',
): string | null {
  const start = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(start)) return null;
  const mins = Math.floor((now - start) / 60_000);
  if (mins < 1) return justNow;
  if (mins < 60) return `${mins} นาที`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return mins % 60 === 0 ? `${hours} ชม.` : `${hours} ชม. ${mins % 60} นาที`;
  const days = Math.floor(hours / 24);
  return hours % 24 === 0 ? `${days} วัน` : `${days} วัน ${hours % 24} ชม.`;
}
