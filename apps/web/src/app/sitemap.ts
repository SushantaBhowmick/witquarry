import type { MetadataRoute } from 'next';
import { getSitemap } from '@/lib/public/api';
import { absoluteUrl } from '@/lib/site/site';

/**
 * Built on every request from live content only: the homepage and listings, published
 * articles, authors with published writing, and active categories and topics that have some.
 * Drafts, unpublished work, empty or inactive pages and anything private never appear.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getSitemap();
  const url = (path: string) => absoluteUrl(`/en${path}`);
  return [
    { url: url(''), changeFrequency: 'daily', priority: 1 },
    { url: url('/articles'), changeFrequency: 'daily', priority: 0.8 },
    { url: url('/categories'), changeFrequency: 'weekly', priority: 0.5 },
    { url: url('/authors'), changeFrequency: 'weekly', priority: 0.5 },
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
