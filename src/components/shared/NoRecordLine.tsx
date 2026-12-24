// What the system has no record of, in one quiet line. It never says "not done":
// the hospital may have done it and not sent it.
export function NoRecordLine({ what, names }: { what: string; names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="text-label font-normal text-ink-muted">
      ยังไม่มี{what}ในระบบ: {names.join(', ')}
    </p>
  );
}
