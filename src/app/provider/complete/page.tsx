'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SceneHeader } from '@/components/shared/SceneHeader';
import { mapProviderError } from '@/lib/provider-login';
import { removeMarketplaceToken, removeSessionCookie } from '@/utils/bms-session-storage';
import { sanitizeCallbackUrl } from '@/lib/safe-callback-url';

interface ProviderOrgSummary {
  index: number;
  hcode: string;
  hnameTh: string;
  hnameEng: string;
  position: string;
  affiliation: string;
  province?: string;
  district?: string;
  isDirector: boolean;
  isHrAdmin: boolean;
}

interface ProviderPendingSummary {
  user: {
    nameTh: string;
    titleTh: string;
    providerId: string;
  };
  organizations: ProviderOrgSummary[];
}

function ProviderCompleteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const callbackUrl = sanitizeCallbackUrl(searchParams.get('callbackUrl'));
  const [summary, setSummary] = useState<ProviderPendingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoSignInRef = useRef(false);

  const title = useMemo(() => {
    const user = summary?.user;
    if (!user) return '';
    return `${user.titleTh ?? ''}${user.nameTh ?? ''}`.trim();
  }, [summary]);

  const completeSignIn = useCallback(
    async (organizationIndex: number) => {
      if (!token || signingIn) return;
      setSigningIn(true);
      setError(null);
      removeSessionCookie();
      removeMarketplaceToken();
      window.localStorage.setItem('kk-lrms:auth-provider', 'provider-id');

      // Keep the spinner up during the success navigation; only the failure
      // paths below unwind `signingIn` (via the finally block).
      let navigating = false;
      try {
        const result = await signIn('provider-id', {
          token,
          organizationIndex: String(organizationIndex),
          redirect: false,
        });

        if (result?.error) {
          // Preflight already validated the token, so this is rare. The page
          // shows Thai words first and the NextAuth code small, for support.
          setError(result.error);
          return;
        }

        navigating = true;
        router.replace(callbackUrl);
      } catch (err) {
        // A thrown network/CSRF error previously left signingIn=true forever
        // (stuck spinner). Log it and show an actionable Thai message.
        console.error('[provider-complete] signIn failed', err);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!navigating) setSigningIn(false);
      }
    },
    [callbackUrl, router, signingIn, token],
  );

  useEffect(() => {
    if (!token) {
      router.replace('/login?providerError=missing_provider_token');
      return;
    }

    let cancelled = false;
    async function loadSummary() {
      try {
        const response = await fetch(
          `/api/auth/provider/pending?token=${encodeURIComponent(token)}`,
        );
        if (!response.ok) {
          throw new Error('ProviderID session expired');
        }
        const payload = (await response.json()) as ProviderPendingSummary;
        if (!cancelled) setSummary(payload);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'ProviderID session expired');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [router, token]);

  useEffect(() => {
    if (!summary || loading || autoSignInRef.current) return;
    if (summary.organizations.length === 1) {
      autoSignInRef.current = true;
      void completeSignIn(summary.organizations[0].index);
    }
  }, [completeSignIn, loading, summary]);

  if (loading || signingIn || (summary?.organizations.length === 1 && !error)) {
    return (
      <div className="grid min-h-screen place-items-center bg-surface-page px-6">
        <div role="status" className="flex flex-col items-center gap-4 text-center">
          <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-brand" />
          <h1 className="text-title text-ink">กำลังเข้าสู่ระบบด้วย ProviderID</h1>
          <p className="text-body text-ink-muted">ดูข้อมูลได้อย่างเดียว แก้ไขไม่ได้</p>
        </div>
      </div>
    );
  }

  if (error || !summary) {
    const { message, detail } = mapProviderError(error ?? 'missing_provider_token');
    return (
      <div className="grid min-h-screen place-items-center bg-surface-page px-6">
        <div role="alert" className="w-full max-w-md rounded-2xl bg-surface-card p-6 shadow-soft">
          <h1 className="text-title text-ink">เข้าสู่ระบบด้วย ProviderID ไม่สำเร็จ</h1>
          <p className="mt-2 text-body text-danger-text">{message}</p>
          {detail && <p className="mt-1 text-caption break-words text-ink-muted">{detail}</p>}
          <Button onClick={() => router.replace('/login')} className="mt-5">
            กลับหน้าเข้าสู่ระบบ
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-page">
      <SceneHeader
        scene="hospital"
        compact
        title="เลือกโรงพยาบาลที่จะเข้าใช้งาน"
        subtitle={`${title || 'ผู้ใช้ ProviderID'} ดูข้อมูลได้อย่างเดียว แก้ไขไม่ได้`}
      />
      <ul className="mx-4 max-w-3xl divide-y divide-border overflow-hidden rounded-2xl bg-surface-card shadow-soft md:mx-8">
        {summary.organizations.map((org) => (
          <li key={`${org.hcode}:${org.index}`}>
            <button
              type="button"
              onClick={() => void completeSignIn(org.index)}
              disabled={signingIn}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors outline-none hover:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset disabled:opacity-60"
            >
              <span className="min-w-0">
                <span className="block text-body-lg text-ink">{org.hnameTh || org.hnameEng}</span>
                <span className="block text-label font-normal text-ink-muted">
                  {org.position || 'ไม่ระบุตำแหน่ง'}
                </span>
                <span className="block text-caption text-ink-muted">
                  {[`รหัส ${org.hcode}`, org.affiliation, org.district, org.province]
                    .filter(Boolean)
                    .join(' ')}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-muted" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProviderCompletePage() {
  return (
    <Suspense>
      <ProviderCompleteContent />
    </Suspense>
  );
}
