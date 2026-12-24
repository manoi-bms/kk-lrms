import { auth } from '@/lib/auth';
import { maskName, maskCid } from '@/lib/pii-mask';
import { FactGrid } from '@/components/shared/FactGrid';
import { SceneHeader } from '@/components/shared/SceneHeader';
import { SectionCard } from '@/components/shared/SectionCard';
import { NotificationPreferenceCard } from '@/components/profile/NotificationPreferenceCard';

export async function ProfilePage() {
  const session = await auth();
  const user = session?.user;
  const displayName = maskName(user?.name);
  const displayCid = maskCid(user?.userCid);
  return (
    // AppShell already renders <main>; this page is a plain container.
    <>
      <SceneHeader
        scene="desk"
        compact
        title="โปรไฟล์และการแจ้งเตือน"
        subtitle="เลือกเรื่องที่ต้องการให้แจ้งทาง LINE"
      />
      <div className="max-w-4xl space-y-5 px-4 pb-8 md:px-8">
        <SectionCard title="ข้อมูลผู้ใช้" description="แสดงแบบปิดบังบางส่วนตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล">
          <FactGrid
            facts={[
              { label: 'โรงพยาบาล', value: user?.hospitalName },
              { label: 'ชื่อ', value: displayName },
              { label: 'เลขบัตรประชาชน', value: displayCid },
            ]}
            className="grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]"
          />
        </SectionCard>
        <NotificationPreferenceCard />
      </div>
    </>
  );
}

export default ProfilePage;
