import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  LEGAL_DRAFT_PATHS,
  PRODUCTION_ORIGIN,
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_INFO_PATHS,
  PUBLIC_SUPPORT_EMAIL,
  SITE_NAME,
  SITE_TAGLINE,
  SOCIAL_LINKS,
} from './brand';

describe('public brand configuration', () => {
  it('centralizes the official name, tagline, locale and production origin', () => {
    expect(SITE_NAME).toBe('Witquarry');
    expect(SITE_TAGLINE).toBe('Discover. Learn. Share.');
    expect(DEFAULT_LOCALE).toBe('en');
    expect(PRODUCTION_ORIGIN).toBe('https://witquarry.com');
  });

  it('exposes only public contact addresses', () => {
    expect(PUBLIC_CONTACT_EMAIL).toBe('contact@witquarry.com');
    expect(PUBLIC_SUPPORT_EMAIL).toBe('support@witquarry.com');
    expect([PUBLIC_CONTACT_EMAIL, PUBLIC_SUPPORT_EMAIL].join(' ')).not.toMatch(/admin@|noreply@/i);
  });

  it('does not invent social profiles', () => {
    expect(SOCIAL_LINKS).toEqual([]);
  });

  it('keeps information pages and legal drafts on distinct path lists', () => {
    expect(PUBLIC_INFO_PATHS).toEqual(['/about', '/contact', '/help', '/write-for-us']);
    expect(LEGAL_DRAFT_PATHS).toContain('/privacy');
    expect(LEGAL_DRAFT_PATHS.some((path) => (PUBLIC_INFO_PATHS as readonly string[]).includes(path))).toBe(false);
  });
});
