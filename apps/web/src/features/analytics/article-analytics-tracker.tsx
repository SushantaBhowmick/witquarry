'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { computeArticleProgress } from '@/features/discovery/reading-progress-logic';
import {
  createEventId,
  readAnalyticsConsent,
  sendAnalyticsEvent,
  subscribeAnalyticsConsent,
} from './consent';

const QUALIFIED_MIN_SECONDS = 30;
const QUALIFIED_MIN_PROGRESS = 50;

let lastArticleViewKey: string | null = null;

type Props = {
  articleId: string;
  publishedRevisionId: string;
  targetId: string;
};

export function ArticleAnalyticsTracker({ articleId, publishedRevisionId, targetId }: Props) {
  const pathname = usePathname();
  const sentViewRef = useRef(false);
  const sentQualifiedRef = useRef(false);

  useEffect(() => {
    sentViewRef.current = false;
    sentQualifiedRef.current = false;

    let consent = readAnalyticsConsent();
    let activeMs = 0;
    let lastTick = Date.now();
    let maxProgress = 0;

    const sendArticleViewIfNeeded = () => {
      if (consent !== 'granted' || sentViewRef.current || !pathname) return;
      const viewKey = `${articleId}:${pathname}`;
      if (lastArticleViewKey === viewKey) {
        sentViewRef.current = true;
        return;
      }
      lastArticleViewKey = viewKey;
      sentViewRef.current = true;
      void sendAnalyticsEvent({
        eventId: createEventId(),
        eventType: 'ARTICLE_VIEW',
        routePath: pathname,
        articleId,
        publishedRevisionId,
      });
    };

    sendArticleViewIfNeeded();

    const updateProgress = () => {
      const el = document.getElementById(targetId);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pct = computeArticleProgress(rect.top, rect.height, window.innerHeight);
      if (pct > maxProgress) maxProgress = pct;
    };

    const tick = () => {
      const now = Date.now();
      if (document.visibilityState === 'visible') {
        activeMs += Math.min(now - lastTick, 5000);
      }
      lastTick = now;
      updateProgress();

      const activeSeconds = Math.floor(activeMs / 1000);
      if (
        consent === 'granted' &&
        !sentQualifiedRef.current &&
        activeSeconds >= QUALIFIED_MIN_SECONDS &&
        maxProgress >= QUALIFIED_MIN_PROGRESS &&
        pathname
      ) {
        sentQualifiedRef.current = true;
        void sendAnalyticsEvent({
          eventId: createEventId(),
          eventType: 'QUALIFIED_READ',
          routePath: pathname,
          articleId,
          publishedRevisionId,
          activeSeconds,
          progressPercent: maxProgress,
        });
      }
    };

    const unsubscribe = subscribeAnalyticsConsent((next) => {
      consent = next;
      sendArticleViewIfNeeded();
    });

    const interval = window.setInterval(tick, 2000);
    const onScroll = () => updateProgress();
    const onVisibility = () => {
      lastTick = Date.now();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [articleId, pathname, publishedRevisionId, targetId]);

  return null;
}
