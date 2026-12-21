import type { MetadataRoute } from 'next';
import { getSitemap } from '@/lib/public/api';
import { SITEMAP_STATIC_PATHS } from '@/lib/site/indexing';
import { absoluteUrl } from '@/lib/site/site';

/**
 * Built on every request from live content only: the homepage, listings, approved public
 * information pages, published articles, authors with published writing, and active
 * categories and topics that have some. Legal drafts, unpublished work, empty pages and
 * anything private never appear.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getSitemap();
  const url = (path: string) => absoluteUrl(`/en${path}`);
  const staticPriority = (path: string) => {
    if (path === '') return 1;
    if (path === '/articles') return 0.8;
    if (path === '/about' || path === '/write-for-us') return 0.6;
    return 0.5;
  };

  return [
    ...SITEMAP_STATIC_PATHS.map((path) => ({
      url: url(path),
      changeFrequency: path === '' || path === '/articles' ? ('daily' as const) : ('weekly' as const),
      priority: staticPriority(path),
    })),
    ...data.articles.map((item) => ({
      url: url(`/articles/${item.slug}`),
      lastModified: item.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.9,
    })),
    ...data.categories.map((item) => ({ url: url(`/categories/${item.slug}`), lastModified: item.updatedAt, priority: 0.6 })),
    ...data.topics.map((item) => ({ url: url(`/topics/${item.slug}`), lastModified: item.updatedAt, priority: 0.5 })),
    ...data.authors.map((item) => ({ url: url(`/authors/${item.username}`), lastModified: item.updatedAt, priority: 0.5 })),
  ];
}
