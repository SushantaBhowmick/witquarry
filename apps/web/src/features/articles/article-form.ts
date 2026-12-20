import type { JSONContent } from '@tiptap/react';
import type { ArticleContentType, ArticleDetail, TaxonomyRef } from '@/lib/api/types';
import { safeHref } from './article-renderer';

const MB = 1024 * 1024;
export const ARTICLE_IMAGE_MAX_BYTES = 5 * MB;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Mirrors the API draft limits. */
export const ARTICLE_TEXT_LIMITS = {
  title: 160,
  subtitle: 300,
  slug: 96,
  seoTitle: 70,
  seoDescription: 160,
  topics: 5,
  tags: 10,
  sources: 20,
  sourceTitle: 200,
  sourceUrl: 2048,
  sourceNotes: 1000,
  coverAlt: 200,
  coverCredit: 200,
  imageAlt: 200,
  imageCaption: 300,
  imageCredit: 200,
} as const;

const WORDS_PER_MINUTE = 225;

export type SourceRow = { key: string; title: string; url: string; notes: string };

export type ArticleForm = {
  contentType: ArticleContentType;
  title: string;
  subtitle: string;
  slug: string;
  content: JSONContent;
  coverAssetId: string | null;
  coverUrl: string | null;
  coverAlt: string;
  coverCredit: string;
  category: TaxonomyRef | null;
  topics: TaxonomyRef[];
  tags: TaxonomyRef[];
  seoTitle: string;
  seoDescription: string;
  sources: SourceRow[];
};

export const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export function emptyForm(): ArticleForm {
  return {
    contentType: 'ARTICLE',
    title: '',
    subtitle: '',
    slug: '',
    content: EMPTY_DOC,
    coverAssetId: null,
    coverUrl: null,
    coverAlt: '',
    coverCredit: '',
    category: null,
    topics: [],
    tags: [],
    seoTitle: '',
    seoDescription: '',
    sources: [],
  };
}

export function formFromDetail(detail: ArticleDetail): ArticleForm {
  const { draft, taxonomy } = detail;
  return {
    contentType: detail.contentType,
    title: draft.title,
    subtitle: draft.subtitle,
    slug: draft.slug ?? '',
    content: draft.content as JSONContent,
    coverAssetId: draft.coverAssetId,
    coverUrl: draft.coverUrl,
    coverAlt: draft.coverAlt,
    coverCredit: draft.coverCredit,
    category: taxonomy.category,
    topics: taxonomy.topics,
    tags: taxonomy.tags,
    seoTitle: draft.seoTitle,
    seoDescription: draft.seoDescription,
    sources: draft.sources.map((source) => ({ ...source, key: crypto.randomUUID() })),
  };
}

export function draftPayload(form: ArticleForm) {
  return {
    contentType: form.contentType,
    title: form.title,
    subtitle: form.subtitle,
    slug: form.slug.trim() ? form.slug : null,
    content: form.content,
    coverAssetId: form.coverAssetId,
    coverAlt: form.coverAlt,
    coverCredit: form.coverCredit,
    categoryId: form.category?.id ?? null,
    topicIds: form.topics.map((topic) => topic.id),
    tagIds: form.tags.map((tag) => tag.id),
    seoTitle: form.seoTitle,
    seoDescription: form.seoDescription,
    sources: form.sources
      .filter((source) => !isBlankSource(source))
      .map(({ title, url, notes }) => ({ title, url, notes })),
  };
}

/** A row the author just added and hasn't filled in yet. */
function isBlankSource(source: SourceRow): boolean {
  return !source.title.trim() && !source.url.trim() && !source.notes.trim();
}

/** Problems the server would reject; saving waits until they're fixed. */
export function formIssues(form: ArticleForm): { slug: boolean; sources: Record<string, Array<'title' | 'url'>> } {
  const sources: Record<string, Array<'title' | 'url'>> = {};
  for (const source of form.sources) {
    if (isBlankSource(source)) {
      continue;
    }
    const problems: Array<'title' | 'url'> = [];
    if (!source.title.trim()) {
      problems.push('title');
    }
    if (!isSourceUrl(source.url)) {
      problems.push('url');
    }
    if (problems.length > 0) {
      sources[source.key] = problems;
    }
  }
  return { slug: form.slug.trim() !== '' && slugify(form.slug) === '', sources };
}

export function hasIssues(issues: ReturnType<typeof formIssues>): boolean {
  return issues.slug || Object.keys(issues.sources).length > 0;
}

export function isSourceUrl(value: string): boolean {
  const href = safeHref(value.trim());
  return href !== null && !href.startsWith('mailto:');
}

/** Same rules as the API: lowercase ASCII words joined by single hyphens. */
export function slugify(value: string, max: number = ARTICLE_TEXT_LIMITS.slug): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

const wordSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;

export function countWords(text: string): number {
  if (!wordSegmenter) {
    return text.split(/\s+/).filter(Boolean).length;
  }
  let count = 0;
  for (const segment of wordSegmenter.segment(text)) {
    if (segment.isWordLike) {
      count += 1;
    }
  }
  return count;
}

export function readingMinutes(wordCount: number): number {
  return wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE));
}
