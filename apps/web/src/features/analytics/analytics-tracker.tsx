'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { useHydrated, useViewer } from '@/features/public/viewer';
import { Button } from '@/components/ui/button';
import {
  createEventId,
  readAnalyticsConsent,
  sendAnalyticsEvent,
  subscribeAnalyticsConsent,
  writeAnalyticsConsent,
  type AnalyticsConsentState,
} from './consent';

function useAnalyticsConsent(): AnalyticsConsentState {
  return useSyncExternalStore(
    subscribeAnalyticsConsent,
    readAnalyticsConsent,
    (): AnalyticsConsentState => 'denied',
  );
}

export function PublicAnalyticsTracker() {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const viewer = useViewer();
  const status = viewer?.status;
  const t = useTranslations('analytics');

  const consent = useAnalyticsConsent();
  const lastTrackedPathRef = useRef<string | null>(null);

  // Sync account-level preference when signed in
  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    void apiRequest<{ analyticsEnabled: boolean }>('/me/analytics-preference')
      .then((res) => {
        if (cancelled) return;
        writeAnalyticsConsent(res.analyticsEnabled ? 'granted' : 'denied');
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  // Track genuine public route navigations without duplicating repeated renders
  useEffect(() => {
    if (!hydrated || consent !== 'granted' || !pathname) return;
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;

    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    void sendAnalyticsEvent({
      eventId: createEventId(),
      eventType: 'PAGE_VIEW',
      routePath: pathname,
      referrer: typeof document !== 'undefined' ? document.referrer || undefined : undefined,
      utmSource: params?.get('utm_source') ?? undefined,
      utmMedium: params?.get('utm_medium') ?? undefined,
      utmCampaign: params?.get('utm_campaign') ?? undefined,
    });
  }, [consent, hydrated, pathname]);

  async function handleChoice(choice: 'granted' | 'denied') {
    writeAnalyticsConsent(choice);
    if (status === 'authenticated') {
      await apiRequest('/me/analytics-preference', {
        method: 'PATCH',
        csrf: true,
        body: { analyticsEnabled: choice === 'granted' },
      }).catch(() => {});
    }
  }

  if (!hydrated || consent !== 'unset') return null;

  return (
    <aside
      aria-label={t('consentBannerLabel')}
      className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-2xl rounded-lg border border-border bg-surface p-4 shadow-lg"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{t('consentTitle')}</p>
          <p className="text-xs leading-relaxed text-muted">{t('consentDescription')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void handleChoice('denied')}>
            {t('consentDecline')}
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleChoice('granted')}>
            {t('consentAllow')}
          </Button>
        </div>
      </div>
    </aside>
  );
}
