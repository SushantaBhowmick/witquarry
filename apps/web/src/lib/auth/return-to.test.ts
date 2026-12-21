import { describe, expect, it } from 'vitest';
import { sanitizeReturnTo, withReturnTo } from './return-to';

describe('sanitizeReturnTo', () => {
  it.each([
    ['/en/admin/editorial', '/en/admin/editorial'],
    ['/en/admin/editorial?status=APPROVED&page=2', '/en/admin/editorial?status=APPROVED&page=2'],
    ['/en/articles/how-llms-work#discussion', '/en/articles/how-llms-work#discussion'],
    ['/en/articles/how-llms-work?page=2#discussion', '/en/articles/how-llms-work?page=2#discussion'],
    ['/en/creator/articles/1d0c', '/en/creator/articles/1d0c'],
    ['/en', '/en'],
  ])('keeps internal path %s', (input, expected) => {
    expect(sanitizeReturnTo(input, 'en')).toBe(expected);
  });

  it.each([
    null,
    '',
    'https://evil.example/',
    '//evil.example/x',
    '/\\evil.example',
    '/%2F%2Fevil.example',
    '/%2fevil.example',
    '/en/%2F%2Fevil.example',
    '/%5Cevil.example',
    '/en/\u0000x',
    '/en/x%0Ay',
    '/en/%E0%A4%A',
    'javascript:alert(1)',
    '/fr/admin',
    '/en/login',
    '/en/login?returnTo=/en/login',
    '/en/mfa/verify',
    '/en/mfa',
    '/en/register',
    '/en/onboarding/interests',
    '/en/../../evil',
    '/' + 'a'.repeat(600),
  ])('falls back for %s', (input) => {
    expect(sanitizeReturnTo(input as string | null, 'en')).toBe('/en/me');
  });

  it('normalizes dot segments without leaving the app', () => {
    expect(sanitizeReturnTo('/en/creator/../admin/editorial', 'en')).toBe('/en/admin/editorial');
  });

  it('rejects unlocalized article paths and strips unsafe hashes', () => {
    expect(sanitizeReturnTo('/articles/how-llms-work#discussion', 'en')).toBe('/en/me');
    expect(sanitizeReturnTo('/en/articles/how-llms-work#bad/hash', 'en')).toBe('/en/articles/how-llms-work');
  });

  it('carries the destination through auth steps', () => {
    expect(withReturnTo('/mfa/verify', '/en/admin/editorial?status=all')).toBe(
      '/mfa/verify?returnTo=%2Fen%2Fadmin%2Feditorial%3Fstatus%3Dall',
    );
    expect(withReturnTo('/mfa/verify', null)).toBe('/mfa/verify');
  });
});
