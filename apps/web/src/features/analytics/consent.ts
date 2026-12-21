'use client';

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

export async function sendAnalyticsEvent(payload: AnalyticsEventPayload): Promise<void> {
  if (readAnalyticsConsent() !== 'granted') return;
  try {
    await fetch('/api/v1/analytics/events', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...payload, consentGranted: true }),
      keepalive: true,
    });
  } catch {
    // Analytics must never obstruct reading.
  }
}
