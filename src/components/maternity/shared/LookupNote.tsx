/** Under a search box. Only a picked row is saved, so words that were typed and
 *  not picked must not look as if they will be. */
export function LookupNote({
  typed,
  picked,
  failed,
}: {
  typed: string;
  /** The words of the row that will be saved; empty when there is none. */
  picked: string;
  /** The last search did not get an answer. */
  failed: boolean;
}) {
  if (typed.trim() === picked.trim()) return null;
  return (
    <p role="status" className="text-caption text-warn-text">
      {failed && 'ค้นหาไม่ได้ ตรวจการเชื่อมต่อแล้วพิมพ์อีกครั้ง '}
      {picked
        ? `ยังไม่ได้เลือกจากรายการ ถ้าบันทึกจะยังเป็น "${picked}"`
        : 'ยังไม่ได้เลือกจากรายการ ข้อความนี้จะไม่ถูกบันทึก'}
    </p>
  );
}
