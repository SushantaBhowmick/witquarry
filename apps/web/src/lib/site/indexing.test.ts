import { describe, expect, it } from 'vitest';
import { LEGAL_DRAFT_PATHS, PUBLIC_INFO_PATHS } from './brand';
import { SITEMAP_STATIC_PATHS, isLegalDraftPath, legalDraftHeaderSources, robotsPolicy } from './indexing';

describe('public indexing rules', () => {
  it('includes information pages in the sitemap and keeps legal drafts out', () => {
    expect(SITEMAP_STATIC_PATHS).toEqual(expect.arrayContaining([...PUBLIC_INFO_PATHS]));
    for (const path of LEGAL_DRAFT_PATHS) {
      expect(SITEMAP_STATIC_PATHS).not.toContain(path);
      expect(isLegalDraftPath(path)).toBe(true);
    }
    expect(isLegalDraftPath('/about')).toBe(false);
  });

  it('keeps development fully closed to crawlers', () => {
    expect(robotsPolicy(false, 'http://localhost:3000/sitemap.xml')).toEqual({
      rules: { userAgent: '*', disallow: '/' },
    });
  });

  it('keeps search, private surfaces and legal drafts noindex when indexing is on', () => {
    const policy = robotsPolicy(true, 'https://witquarry.com/sitemap.xml');
    expect(policy.sitemap).toBe('https://witquarry.com/sitemap.xml');
    expect(policy.rules).toMatchObject({ userAgent: '*', allow: '/' });
    const disallow = Array.isArray(policy.rules) ? [] : policy.rules.disallow;
    expect(disallow).toEqual(
      expect.arrayContaining(['/*/search', '/*/me', '/*/privacy', '/*/terms', '/*/cookies']),
    );
    expect(disallow).not.toEqual(expect.arrayContaining(['/*/about', '/*/help']));
  });

  it('always sends noindex headers for unapproved legal drafts', () => {
    expect(legalDraftHeaderSources()).toEqual([
      '/en/privacy',
      '/en/terms',
      '/en/cookies',
      '/en/community-guidelines',
      '/en/editorial-guidelines',
      '/en/content-policy',
    ]);
  });
});
