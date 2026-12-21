'use client';

import { refreshClientSession } from '@/lib/api/client';

const CONSENT_STORAGE_KEY = 'wq_analytics_consent';
const CONSENT_EVENT = 'wq:analytics-consent-changed';

export type AnalyticsConsentState = 'granted' | 'denied' | 'unset';

export function readAnalyticsConsent(): AnalyticsConsentState {
  if (typeof window === 'undefined') return 'unset';
  try {
    const val = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'denied') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'unset';
}

export function writeAnalyticsConsent(state: 'granted' | 'denied'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, state);
  } catch {
    // Ignore storage access errors
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: state }));
}

export function clearAnalyticsConsent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: 'unset' }));
}

export function subscribeAnalyticsConsent(cb: (state: AnalyticsConsentState) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(readAnalyticsConsent());
  window.addEventListener(CONSENT_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(CONSENT_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 UUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export type AnalyticsEventPayload = {
  eventId: string;
  eventType: 'PAGE_VIEW' | 'ARTICLE_VIEW' | 'QUALIFIED_READ';
  routePath: string;
  articleId?: string;
  publishedRevisionId?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  activeSeconds?: number;
  progressPercent?: number;
};

let ingestChain: Promise<void> = Promise.resolve();

async function postAnalyticsEvent(payload: AnalyticsEventPayload): Promise<Response> {
  return fetch('/api/v1/analytics/events', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, consentGranted: true }),
    keepalive: true,
  });
}

export async function sendSearchDemand(receipt: string): Promise<void> {
  if (readAnalyticsConsent() !== 'granted' || !receipt) return;
  const run = async () => {
    if (readAnalyticsConsent() !== 'granted') return;
    try {
      const post = () =>
        fetch('/api/v1/analytics/search', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            eventId: createEventId(),
            receipt,
            consentGranted: true,
          }),
          keepalive: true,
        });
      let response = await post();
      if (response.status === 401 && (await refreshClientSession())) {
        if (readAnalyticsConsent() !== 'granted') return;
        response = await post();
      }
      await response.arrayBuffer().catch(() => undefined);
    } catch {
      // Search must keep working if demand analytics fails.
    }
  };
  ingestChain = ingestChain.then(run, run);
  await ingestChain;
}

export async function sendAnalyticsEvent(payload: AnalyticsEventPayload): Promise<void> {
  if (readAnalyticsConsent() !== 'granted') return;
  const run = async () => {
    if (readAnalyticsConsent() !== 'granted') return;
    try {
      let response = await postAnalyticsEvent(payload);
      if (response.status === 401 && (await refreshClientSession())) {
        if (readAnalyticsConsent() !== 'granted') return;
        response = await postAnalyticsEvent(payload);
      }
      // Consume the body so the browser can reuse the connection.
      await response.arrayBuffer().catch(() => undefined);
    } catch {
      // Analytics must never obstruct reading.
    }
  };
  ingestChain = ingestChain.then(run, run);
  await ingestChain;
}
