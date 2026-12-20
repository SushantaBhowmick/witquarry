import { createHash } from 'node:crypto';
import { authError } from '../auth/http.js';
import { cleanText } from '../common/text.js';
import { slugify } from '../taxonomy/slug.js';
import { ARTICLE_LIMITS, type ArticleContentType, type ArticleDraftDto } from './dto.js';
import { RichTextError, normalizeDocument, safeUrl, type RichTextDoc } from './rich-text.js';

export type DraftSource = { title: string; url: string; notes: string };

/** Everything a revision snapshots. */
export type DraftSnapshot = {
  contentType: ArticleContentType;
  title: string;
  subtitle: string;
  slug: string | null;
  content: RichTextDoc;
  coverAssetId: string | null;
  coverAlt: string;
  coverCredit: string;
  categoryId: string | null;
  topicIds: string[];
  tagIds: string[];
  seoTitle: string;
  seoDescription: string;
  sources: DraftSource[];
};

export type NormalizedDraft = DraftSnapshot & {
  imageIds: string[];
  wordCount: number;
};

/** What decides whether a draft and a stored version are the same. */
export type SnapshotFingerprint = { contentHash: string; coverAlt: string; coverCredit: string };

/** Validates and normalizes a draft. Incomplete drafts are fine; malformed ones are not. */
export function normalizeDraft(input: ArticleDraftDto): NormalizedDraft {
  const title = line(input.title, ARTICLE_LIMITS.title);
  const subtitle = line(input.subtitle, ARTICLE_LIMITS.subtitle);
  const seoTitle = line(input.seoTitle, ARTICLE_LIMITS.seoTitle);
  const seoDescription = line(input.seoDescription, ARTICLE_LIMITS.seoDescription);
  const coverAlt = line(input.coverAlt, ARTICLE_LIMITS.coverAlt);
  const coverCredit = line(input.coverCredit, ARTICLE_LIMITS.coverCredit);

  let slug: string | null = null;
  if (input.slug?.trim()) {
    slug = slugify(input.slug, ARTICLE_LIMITS.slug);
    if (!slug) {
      throw authError(400, 'ARTICLE_SLUG_INVALID', 'Use letters or numbers in the URL slug');
    }
  }

  const topicIds = unique(input.topicIds);
  if (topicIds.length > ARTICLE_LIMITS.topics) {
    throw authError(400, 'TOO_MANY_TOPICS', `Choose at most ${ARTICLE_LIMITS.topics} topics`);
  }
  const tagIds = unique(input.tagIds);
  if (tagIds.length > ARTICLE_LIMITS.tags) {
    throw authError(400, 'TOO_MANY_TAGS', `Choose at most ${ARTICLE_LIMITS.tags} tags`);
  }

  const sources = input.sources.map((source): DraftSource => {
    const url = safeUrl(source.url);
    if (!url) {
      throw authError(400, 'SOURCE_URL_INVALID', 'Source links must start with http:// or https://');
    }
    const sourceTitle = cleanText(source.title, ARTICLE_LIMITS.sourceTitle, 1);
    const notes = cleanText(source.notes ?? '', ARTICLE_LIMITS.sourceNotes, 0);
    if (sourceTitle === null || notes === null) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }
    return { title: sourceTitle, url, notes };
  });

  let document;
  try {
    document = normalizeDocument(input.content);
  } catch (error) {
    if (error instanceof RichTextError) {
      throw authError(400, 'ARTICLE_CONTENT_INVALID', 'The article content contains unsupported formatting');
    }
    throw error;
  }

  return {
    contentType: input.contentType,
    title,
    subtitle,
    slug,
    content: document.doc,
    coverAssetId: input.coverAssetId?.toLowerCase() ?? null,
    // Text about a cover means nothing without one.
    coverAlt: input.coverAssetId ? coverAlt : '',
    coverCredit: input.coverAssetId ? coverCredit : '',
    categoryId: input.categoryId?.toLowerCase() ?? null,
    topicIds,
    tagIds,
    seoTitle,
    seoDescription,
    sources,
    imageIds: document.imageIds,
    wordCount: document.wordCount,
  };
}

export function snapshotFingerprint(snapshot: DraftSnapshot): SnapshotFingerprint {
  return { contentHash: snapshotHash(snapshot), coverAlt: snapshot.coverAlt, coverCredit: snapshot.coverCredit };
}

export function sameSnapshot(a: SnapshotFingerprint, b: SnapshotFingerprint): boolean {
  return a.contentHash === b.contentHash && a.coverAlt === b.coverAlt && a.coverCredit === b.coverCredit;
}

/**
 * Stable hash of a snapshot, independent of key order and selection order. Cover text is
 * left out (see SnapshotFingerprint) so hashes stored before it was snapshotted stay valid.
 */
export function snapshotHash(snapshot: DraftSnapshot): string {
  const canonical: Omit<DraftSnapshot, 'coverAlt' | 'coverCredit'> = {
    contentType: snapshot.contentType,
    title: snapshot.title,
    subtitle: snapshot.subtitle,
    slug: snapshot.slug,
    content: snapshot.content,
    coverAssetId: snapshot.coverAssetId,
    categoryId: snapshot.categoryId,
    topicIds: [...snapshot.topicIds].sort(),
    tagIds: [...snapshot.tagIds].sort(),
    seoTitle: snapshot.seoTitle,
    seoDescription: snapshot.seoDescription,
    sources: snapshot.sources.map(({ title, url, notes }) => ({ title, url, notes })),
  };
  return createHash('sha256').update(canonicalJson(canonical)).digest('hex');
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function line(value: string, max: number): string {
  const text = cleanText(value, max, 0);
  if (text === null) {
    throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
  }
  return text;
}

function unique(ids: string[]): string[] {
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}
