import { describe, expect, it } from 'vitest';
import { SITE_ORIGIN } from '@/lib/site/site';
import { pageMetadata, withSiteName } from './metadata';

describe('page metadata', () => {
  it('builds locale-aware canonical URLs from the configured origin', () => {
    const metadata = pageMetadata({
      title: withSiteName('About Witquarry'),
      description: 'About the platform',
      path: '/about',
    });
    expect(metadata.alternates?.canonical).toBe(new URL('/en/about', SITE_ORIGIN).toString());
    expect(metadata.robots).toBeUndefined();
    expect(String(metadata.alternates?.canonical)).not.toMatch(/admin@|noreply@/i);
  });

  it('marks legal drafts and search as noindex', () => {
    expect(pageMetadata({ title: 'Privacy', description: 'Draft', path: '/privacy', noindex: true }).robots).toEqual({
      index: false,
      follow: true,
    });
    expect(pageMetadata({ title: 'Search', description: 'Search', path: '/search', noindex: true }).robots).toEqual({
      index: false,
      follow: true,
    });
  });
});
