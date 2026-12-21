'use client';

import { apiRequest, refreshClientSession } from '@/lib/api/client';

const CONSENT_STORAGE_KEY = 'wq_analytics_consent';
const CONSENT_EVENT = 'wq:analytics-consent-changed';

export type AnalyticsConsentState = 'granted' | 'denied' | 'unset';

let ingestChain: Promise<void> = Promise.resolve();
let ingestAbort = new AbortController();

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

function publishConsent(state: AnalyticsConsentState): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: state }));
}

export function writeAnalyticsConsent(state: 'granted' | 'denied'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, state);
  } catch {
    // Ignore storage access errors
  }
  if (state === 'denied') {
    abortPendingAnalytics();
  }
  publishConsent(state);
}

export function clearAnalyticsConsent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  abortPendingAnalytics();
  publishConsent('unset');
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

export function abortPendingAnalytics(): void {
  ingestAbort.abort();
  ingestAbort = new AbortController();
}

async function persistBrowserConsent(granted: boolean): Promise<void> {
  await fetch('/api/v1/analytics/consent', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ granted }),
  }).catch(() => undefined);
}

/** Apply a choice on this device and, when signed in, on the account. */
export async function applyAnalyticsChoice(
  choice: 'granted' | 'denied',
  authenticated: boolean,
): Promise<void> {
  writeAnalyticsConsent(choice);
  await persistBrowserConsent(choice === 'granted');
  if (!authenticated) return;
  await apiRequest('/me/analytics-preference', {
    method: 'PATCH',
    csrf: true,
    body: { analyticsEnabled: choice === 'granted' },
  });
}

/** Account preference wins. A stale local Allow must never re-enable a disabled account. */
export async function syncAuthenticatedAnalyticsPreference(): Promise<void> {
  const res = await apiRequest<{ analyticsEnabled: boolean }>('/me/analytics-preference');
  const next = res.analyticsEnabled ? 'granted' : 'denied';
  writeAnalyticsConsent(next);
  await persistBrowserConsent(res.analyticsEnabled);
}

export async function resetAnalyticsAfterLogout(): Promise<void> {
  clearAnalyticsConsent();
  await persistBrowserConsent(false);
}

export function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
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

async function postAnalyticsEvent(payload: AnalyticsEventPayload, signal: AbortSignal): Promise<Response> {
  return fetch('/api/v1/analytics/events', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, consentGranted: true }),
    signal,
  });
}

export async function sendSearchDemand(receipt: string): Promise<void> {
  if (readAnalyticsConsent() !== 'granted' || !receipt) return;
  const signal = ingestAbort.signal;
  const run = async () => {
    if (readAnalyticsConsent() !== 'granted' || signal.aborted) return;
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
          signal,
        });
      let response = await post();
      if (response.status === 401 && (await refreshClientSession())) {
        if (readAnalyticsConsent() !== 'granted' || signal.aborted) return;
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
  const signal = ingestAbort.signal;
  const run = async () => {
    if (readAnalyticsConsent() !== 'granted' || signal.aborted) return;
    try {
      let response = await postAnalyticsEvent(payload, signal);
      if (response.status === 401 && (await refreshClientSession())) {
        if (readAnalyticsConsent() !== 'granted' || signal.aborted) return;
        response = await postAnalyticsEvent(payload, signal);
      }
      await response.arrayBuffer().catch(() => undefined);
    } catch {
      // Analytics must never obstruct reading.
    }
  };
  ingestChain = ingestChain.then(run, run);
  await ingestChain;
}
