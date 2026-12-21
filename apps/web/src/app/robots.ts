import type { MetadataRoute } from 'next';
import { robotsPolicy } from '@/lib/site/indexing';
import { SITE_INDEXING, absoluteUrl } from '@/lib/site/site';

/** Disallow everything unless this is a production build that explicitly enabled indexing. */
export default function robots(): MetadataRoute.Robots {
  return robotsPolicy(SITE_INDEXING, absoluteUrl('/sitemap.xml'));
}
