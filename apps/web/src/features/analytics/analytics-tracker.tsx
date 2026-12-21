'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { useHydrated, useViewer } from '@/features/public/viewer';
import { Button } from '@/components/ui/button';
import {
  clearAnalyticsConsent,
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

/** Survives remounts of this tracker within one page load, not a full reload. */
let lastTrackedPath: string | null = null;

export function PublicAnalyticsTracker() {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const viewer = useViewer();
  const status = viewer?.status;
  const userId = viewer?.user?.id;
  const t = useTranslations('analytics');

  const consent = useAnalyticsConsent();
  const choiceEpochRef = useRef(0);
  const lastUserIdRef = useRef<string | undefined>(undefined);

  // Sync account-level preference when signed in. Default-off is not a device decline.
  useEffect(() => {
    if (status !== 'authenticated' || !userId) return;
    const switched = lastUserIdRef.current !== undefined && lastUserIdRef.current !== userId;
    lastUserIdRef.current = userId;
    if (switched) {
      clearAnalyticsConsent();
    }
    let cancelled = false;
    const epoch = choiceEpochRef.current;
    void apiRequest<{ analyticsEnabled: boolean }>('/me/analytics-preference')
      .then((res) => {
        if (cancelled || epoch !== choiceEpochRef.current) return;
        if (res.analyticsEnabled) {
          writeAnalyticsConsent('granted');
          return;
        }
        // A guest Allow is stored only on this device until sign-in persists it.
        if (!switched && readAnalyticsConsent() === 'granted') {
          void apiRequest('/me/analytics-preference', {
            method: 'PATCH',
            csrf: true,
            body: { analyticsEnabled: true },
          }).catch(() => undefined);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  // Track genuine public route navigations without duplicating remounts
  useEffect(() => {
    if (!hydrated || consent !== 'granted' || !pathname) return;
    if (lastTrackedPath === pathname) return;
    lastTrackedPath = pathname;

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
    choiceEpochRef.current += 1;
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
