import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { PageMeta } from '@/lib/api/types';
import type {
  Paged,
  PublicArticle,
  PublicArticleCard,
  PublicArticleComments,
  PublicAuthor,
  PublicAuthorSummary,
  PublicCategory,
  PublicHome,
  PublicSearch,
  PublicSitemap,
  PublicTopic,
} from './types';

/**
 * Server-only reads of the public API. Never cached across requests: publication changes must
 * show on the next request, and no per-user data ever passes through here. React's `cache`
 * shares one response between metadata and page within a single render.
 */
const API_ORIGIN = process.env.WITQUARRY_API_ORIGIN ?? 'http://127.0.0.1:4000';

type Envelope<T> = { data: T; meta?: PageMeta };

async function read<T>(path: string): Promise<Envelope<T>> {
  const response = await fetch(`${API_ORIGIN}/api/v1/public${path}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Public content is unavailable (${response.status})`);
  }
  return (await response.json()) as Envelope<T>;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function paged<T>(envelope: Envelope<T>): Paged<T> {
  return { items: envelope.data, meta: envelope.meta ?? { page: 1, pageSize: 0, total: 0 } };
}

const segment = encodeURIComponent;

export const getHome = cache(async () => (await read<PublicHome>('/home')).data);

export type ArticleListFilter = { category?: string; topic?: string; tag?: string; author?: string; page?: number };

export const getArticles = cache(
  async (category?: string, topic?: string, tag?: string, author?: string, page = 1) =>
    paged(await read<PublicArticleCard[]>(`/articles${query({ category, topic, tag, author, page })}`)),
);

export function listArticles(filter: ArticleListFilter): Promise<Paged<PublicArticleCard[]>> {
  return getArticles(filter.category, filter.topic, filter.tag, filter.author, filter.page ?? 1);
}

export const getArticle = cache(async (slug: string) => (await read<PublicArticle>(`/articles/${segment(slug)}`)).data);

export const getRelated = cache(
  async (slug: string) => (await read<PublicArticleCard[]>(`/articles/${segment(slug)}/related`)).data,
);

export const getArticleComments = cache(
  async (slug: string, page = 1) =>
    paged(await read<PublicArticleComments>(`/articles/${segment(slug)}/comments${query({ page })}`)),
);

export const getAuthors = cache(async (page = 1) => paged(await read<PublicAuthorSummary[]>(`/authors${query({ page })}`)));

export const getAuthor = cache(async (username: string) => (await read<PublicAuthor>(`/authors/${segment(username)}`)).data);

export const getCategories = cache(async () => (await read<PublicCategory[]>('/categories')).data);

export const getCategory = cache(async (slug: string) => (await read<PublicCategory>(`/categories/${segment(slug)}`)).data);

export const getTopics = cache(async () => (await read<PublicTopic[]>('/topics')).data);

export const getTopic = cache(async (slug: string) => (await read<PublicTopic>(`/topics/${segment(slug)}`)).data);

export const searchContent = cache(
  async (q: string, page = 1) => paged(await read<PublicSearch>(`/search${query({ q, page })}`)),
);

export async function getSitemap(): Promise<PublicSitemap> {
  return (await read<PublicSitemap>('/sitemap')).data;
}

/** Page numbers come from the URL; anything else falls back to the first page. */
export function pageParam(value: string | string[] | undefined): number {
  const text = Array.isArray(value) ? value[0] : value;
  return text && /^[1-9]\d{0,3}$/.test(text) ? Number(text) : 1;
}
