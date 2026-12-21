import type { MetadataRoute } from 'next';
import { DEFAULT_LOCALE, LEGAL_DRAFT_PATHS, PUBLIC_INFO_PATHS } from './brand';

const PRIVATE_DISALLOW = [
  '/api/',
  '/*/me',
  '/*/creator',
  '/*/admin',
  '/*/onboarding',
  '/*/search',
  '/*/login',
  '/*/register',
  '/*/mfa',
] as const;

/** Listing and information pages that may enter the sitemap after indexing is enabled. */
export const SITEMAP_STATIC_PATHS = ['', '/articles', '/categories', '/authors', ...PUBLIC_INFO_PATHS] as const;

export function isLegalDraftPath(path: string): boolean {
  return (LEGAL_DRAFT_PATHS as readonly string[]).includes(path);
}

export function legalDraftHeaderSources(): string[] {
  return LEGAL_DRAFT_PATHS.map((path) => `/${DEFAULT_LOCALE}${path}`);
}

/** Development stays fully closed. Approved information pages can be indexed later; legal drafts cannot. */
export function robotsPolicy(indexing: boolean, sitemapUrl: string): MetadataRoute.Robots {
  if (!indexing) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [...PRIVATE_DISALLOW, ...LEGAL_DRAFT_PATHS.map((path) => `/*${path}`)],
    },
    sitemap: sitemapUrl,
  };
}
