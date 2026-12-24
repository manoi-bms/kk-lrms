// src/components/about/AboutHeader.tsx
// The shared scene header with the product name above it. The picture shows an
// imagined care team; it is decoration and is never captioned.
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/shared/BrandMark';
import { SceneHeader } from '@/components/shared/SceneHeader';

export function AboutHeader() {
  return (
    <header data-testid="about-header">
      <div className="flex items-center justify-between gap-4 border-b border-border bg-surface-card px-4 py-2.5 md:px-8">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <div>
            <p className="font-heading text-body-lg font-semibold text-ink">KK-LRMS</p>
            <p className="hidden text-caption text-ink-muted sm:block">
              Khon Kaen Labor Room Monitoring System
            </p>
          </div>
        </div>
        <Link
          href="/login"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-label text-brand hover:bg-brand-soft"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          กลับหน้าเข้าสู่ระบบ
        </Link>
      </div>
      <SceneHeader
        scene="team"
        title="ระบบติดตามการคลอดแบบรวมศูนย์ จังหวัดขอนแก่น"
        subtitle="สูติแพทย์และพยาบาลห้องคลอดใช้ติดตามและประเมินความเสี่ยงผู้คลอดในโรงพยาบาลชุมชนทั่วจังหวัดแบบ Real-time จากศูนย์กลางที่ รพ.ขอนแก่น"
      />
    </header>
  );
}
