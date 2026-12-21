import { describe, expect, it } from 'vitest';
import {
  bucketKeyForUtcDate,
  classifyPageType,
  classifyTrafficSource,
  isKnownBot,
  resolveCountryCode,
  resolveUtcDateRange,
  sanitizeRoutePath,
  sanitizeUtm,
} from './analytics-utils.js';

describe('analytics-utils', () => {
  it('sanitizes public routes and rejects private/admin/creator/preview routes', () => {
    expect(sanitizeRoutePath('/en/articles/my-post?utm_source=x#top')).toBe('/en/articles/my-post');
    expect(sanitizeRoutePath('/en')).toBe('/en');
    expect(sanitizeRoutePath('/en/admin/analytics')).toBeNull();
    expect(sanitizeRoutePath('/en/creator/articles/123')).toBeNull();
    expect(sanitizeRoutePath('/en/me/history')).toBeNull();
    expect(sanitizeRoutePath('/api/v1/public/home')).toBeNull();
    expect(sanitizeRoutePath('/en/articles/draft/preview')).toBeNull();
  });

  it('classifies page types accurately', () => {
    expect(classifyPageType('/en')).toBe('home');
    expect(classifyPageType('/en/articles/hello-world')).toBe('article');
    expect(classifyPageType('/en/categories/technology')).toBe('category');
    expect(classifyPageType('/en/topics/ai')).toBe('topic');
    expect(classifyPageType('/en/authors/mira-stone')).toBe('author');
    expect(classifyPageType('/en/search')).toBe('search');
  });

  it('classifies traffic sources and strips referrer paths and PII UTMs', () => {
    expect(
      classifyTrafficSource({
        referrer: 'https://www.google.com/search?q=secret+query',
        ownHost: 'witquarry.com',
      }),
    ).toMatchObject({
      trafficSource: 'ORGANIC_SEARCH',
      referrerDomain: 'google.com',
    });

    expect(
      classifyTrafficSource({
        referrer: 'https://x.com/someuser/status/12345',
        ownHost: 'witquarry.com',
      }),
    ).toMatchObject({
      trafficSource: 'SOCIAL',
      referrerDomain: 'x.com',
    });

    expect(
      classifyTrafficSource({
        referrer: 'https://newsletter.example.org/issue-5?email=user@test.com',
        utmSource: 'weekly',
        utmMedium: 'email',
        utmCampaign: 'launch-2026',
        ownHost: 'witquarry.com',
      }),
    ).toMatchObject({
      trafficSource: 'CAMPAIGN',
      referrerDomain: 'newsletter.example.org',
      utmSource: 'weekly',
      utmMedium: 'email',
      utmCampaign: 'launch-2026',
    });

    expect(
      classifyTrafficSource({
        referrer: 'https://witquarry.com/en/articles',
        ownHost: 'witquarry.com',
      }),
    ).toMatchObject({
      trafficSource: 'DIRECT',
      referrerDomain: null,
    });

    expect(sanitizeUtm('user@example.com')).toBeNull();
    expect(sanitizeUtm('https://evil.test')).toBeNull();
  });

  it('detects common bots', () => {
    expect(isKnownBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isKnownBot('curl/8.4.0')).toBe(true);
    expect(isKnownBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0')).toBe(false);
  });

  it('ignores proxy geo headers unless trusted proxy geo is enabled', () => {
    expect(resolveCountryCode({ 'cf-ipcountry': 'IN' }, false)).toBe('UNKNOWN');
    expect(resolveCountryCode({ 'cf-ipcountry': 'IN' }, true)).toBe('IN');
    expect(resolveCountryCode({ 'cf-ipcountry': 'XX' }, true)).toBe('UNKNOWN');
    expect(resolveCountryCode({}, true)).toBe('UNKNOWN');
  });

  it('resolves UTC date ranges and buckets deterministically', () => {
    const now = new Date('2026-12-21T15:30:00.000Z');
    const r7 = resolveUtcDateRange('7d', undefined, undefined, now);
    expect(r7.from.toISOString()).toBe('2026-12-15T00:00:00.000Z');
    expect(r7.to.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(r7.days).toBe(7);

    const custom = resolveUtcDateRange('custom', '2026-01-01', '2026-01-10', now);
    expect(custom.days).toBe(10);

    expect(bucketKeyForUtcDate(new Date('2026-12-21T00:00:00.000Z'), 'day')).toBe('2026-12-21');
    expect(bucketKeyForUtcDate(new Date('2026-12-23T00:00:00.000Z'), 'week')).toBe('2026-12-21');
    expect(bucketKeyForUtcDate(new Date('2026-12-21T00:00:00.000Z'), 'month')).toBe('2026-12');
  });
});
