import type { MetadataRoute } from 'next';
import { SITE_INDEXING, absoluteUrl } from '@/lib/site/site';

/** Disallow everything unless this is a production build that explicitly enabled indexing. */
export default function robots(): MetadataRoute.Robots {
  if (!SITE_INDEXING) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/*/me', '/*/creator', '/*/admin', '/*/onboarding', '/*/search', '/*/login', '/*/register', '/*/mfa'],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
