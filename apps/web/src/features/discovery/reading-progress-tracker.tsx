'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { useViewer } from '@/features/public/viewer';
import type { ContinueReadingItem, DiscoveryPreferences } from '@/lib/discovery/types';
import {
  computeArticleProgress,
  computeResumeScrollY,
  isDeliberateRead,
  shouldSendProgress,
} from './reading-progress-logic';

type Props = {
  articleId: string;
  publishedRevisionId: string;
  targetId: string;
};

export function ReadingProgressTracker({ articleId, publishedRevisionId, targetId }: Props) {
  const status = useViewer()?.status;
  const searchParams = useSearchParams();
  const t = useTranslations('discovery');
  const fromStart = searchParams.get('fromStart') === '1';

  const [resumedPercent, setResumedPercent] = useState<number | null>(null);
  const sessionStartedAtRef = useRef<string>('');
  const mountedAtRef = useRef<number>(0);
  const lastSentPercentRef = useRef<number>(0);
  const lastSentAtRef = useRef<number>(0);
  const highestPercentRef = useRef<number>(0);
  const enabledRef = useRef<boolean>(false);

  useEffect(() => {
    if (status !== 'authenticated') {
      enabledRef.current = false;
      return;
    }

    let cancelled = false;
    sessionStartedAtRef.current = new Date().toISOString();
    mountedAtRef.current = Date.now();
    lastSentPercentRef.current = 0;
    lastSentAtRef.current = 0;
    highestPercentRef.current = 0;

    async function init() {
      try {
        const prefs = await apiRequest<DiscoveryPreferences>('/me/preferences');
        if (cancelled) return;
        enabledRef.current = Boolean(prefs.readingHistoryEnabled);
        if (!enabledRef.current) return;

        // Check if we have a saved incomplete position to resume once.
        if (!fromStart) {
          const items = await apiRequest<ContinueReadingItem[]>('/me/reading-progress?limit=12');
          if (cancelled) return;
          const match = items.find((item) => item.articleId === articleId);
          if (match && !match.revisionUpdated && match.progressPercent >= 5 && match.progressPercent < 95) {
            const el = document.getElementById(targetId);
            if (el) {
              const rect = el.getBoundingClientRect();
              const bodyTopDocY = rect.top + window.scrollY;
              const y = computeResumeScrollY(
                bodyTopDocY,
                rect.height,
                window.innerHeight,
                match.progressPercent,
              );
              window.scrollTo({ top: y, behavior: 'smooth' });
              lastSentPercentRef.current = match.progressPercent;
              highestPercentRef.current = match.progressPercent;
              setResumedPercent(match.progressPercent);
            }
          }
        }
      } catch {
        enabledRef.current = false;
      }
    }

    const flush = (force = false) => {
      if (!enabledRef.current) return;
      if (document.visibilityState === 'hidden' && !force) return;
      const el = document.getElementById(targetId);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pct = computeArticleProgress(rect.top, rect.height, window.innerHeight);
      if (pct > highestPercentRef.current) {
        highestPercentRef.current = pct;
      }
      const elapsed = Date.now() - mountedAtRef.current;
      if (!isDeliberateRead(elapsed, highestPercentRef.current)) return;

      const now = Date.now();
      if (
        !shouldSendProgress({
          nextPercent: highestPercentRef.current,
          lastSentPercent: lastSentPercentRef.current,
          nowMs: now,
          lastSentAtMs: lastSentAtRef.current,
          force,
        })
      ) {
        return;
      }

      const percentToSend = highestPercentRef.current;
      lastSentPercentRef.current = percentToSend;
      lastSentAtRef.current = now;

      void apiRequest(`/me/articles/${articleId}/reading-progress`, {
        method: 'PUT',
        csrf: true,
        body: {
          publishedRevisionId,
          progressPercent: percentToSend,
          sessionStartedAt: sessionStartedAtRef.current,
        },
      }).catch(() => {
        // Non-blocking background progress save.
      });
    };

    void init().then(() => {
      if (!cancelled) flush(true);
    });

    const onScroll = () => flush(false);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush(true);
      }
    };
    const onPageHide = () => flush(true);

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      cancelled = true;
      flush(true);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [articleId, fromStart, publishedRevisionId, status, targetId]);

  if (resumedPercent === null) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-4 z-30 flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm text-foreground shadow-md"
    >
      <span>{t('resumedAt', { percent: resumedPercent })}</span>
      <button
        type="button"
        onClick={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          setResumedPercent(null);
        }}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {t('startFromBeginning')}
      </button>
      <button
        type="button"
        onClick={() => setResumedPercent(null)}
        className="text-muted hover:text-foreground"
        aria-label={t('dismiss')}
      >
        ×
      </button>
    </div>
  );
}
