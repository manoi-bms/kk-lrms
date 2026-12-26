// A page left open keeps the code it was loaded with, on some wards for days.
// This says so. It never reloads by itself: someone may be filling in a form.
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BUILD_ID, isOtherBuild } from '@/config/build';

export function UpdateNotice({
  servedBuild,
  onReload = () => window.location.reload(),
}: {
  /** The build the server runs now; null until it has said. */
  servedBuild: string | null;
  onReload?: () => void;
}) {
  if (!isOtherBuild(servedBuild, BUILD_ID)) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-brand-soft px-4 py-1.5 text-label text-ink md:px-8"
    >
      <p>
        <b className="font-semibold">มีเวอร์ชันใหม่</b> กรุณาบันทึกงานที่ค้างไว้ก่อน แล้วโหลดหน้าใหม่
      </p>
      <Button type="button" size="sm" onClick={onReload}>
        <RefreshCw aria-hidden="true" />
        โหลดหน้าใหม่
      </Button>
    </div>
  );
}
