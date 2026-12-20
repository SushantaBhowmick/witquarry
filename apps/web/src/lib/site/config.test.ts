import { describe, expect, it } from 'vitest';
import { resolveSiteConfig } from './config';

describe('resolveSiteConfig', () => {
  it('defaults to a local, non-indexable site', () => {
    expect(resolveSiteConfig({})).toEqual({ origin: 'http://localhost:3000', indexing: false });
  });

  it('normalizes a configured origin', () => {
    expect(resolveSiteConfig({ WEB_ORIGIN: 'https://witquarry.com/' }).origin).toBe('https://witquarry.com');
  });

  it.each([
    [{ NODE_ENV: 'development', PUBLIC_INDEXING_ENABLED: 'true', WEB_ORIGIN: 'https://witquarry.com' }],
    [{ NODE_ENV: 'test', PUBLIC_INDEXING_ENABLED: 'true', WEB_ORIGIN: 'https://witquarry.com' }],
    [{ NODE_ENV: 'production', PUBLIC_INDEXING_ENABLED: 'false', WEB_ORIGIN: 'https://witquarry.com' }],
    [{ NODE_ENV: 'production', WEB_ORIGIN: 'https://witquarry.com' }],
  ])('keeps indexing off unless production explicitly opts in: %o', (env) => {
    expect(resolveSiteConfig(env).indexing).toBe(false);
  });

  it('indexes only a production build with the flag and an https origin', () => {
    expect(
      resolveSiteConfig({ NODE_ENV: 'production', PUBLIC_INDEXING_ENABLED: 'true', WEB_ORIGIN: 'https://witquarry.com' }),
    ).toEqual({ origin: 'https://witquarry.com', indexing: true });
    expect(() =>
      resolveSiteConfig({ NODE_ENV: 'production', PUBLIC_INDEXING_ENABLED: 'true', WEB_ORIGIN: 'http://witquarry.com' }),
    ).toThrow(/https/);
  });

  it.each(['yes', '1', 'TRUE'])('rejects an ambiguous indexing flag %s', (flag) => {
    expect(() => resolveSiteConfig({ PUBLIC_INDEXING_ENABLED: flag })).toThrow(/true or false/);
  });

  it.each([
    'witquarry.com',
    'ftp://witquarry.com',
    'https://witquarry.com/en',
    'https://user:secret@witquarry.com',
    'https://a.com,https://b.com',
  ])('rejects %s as the canonical origin', (origin) => {
    expect(() => resolveSiteConfig({ WEB_ORIGIN: origin })).toThrow(/WEB_ORIGIN/);
  });
});
