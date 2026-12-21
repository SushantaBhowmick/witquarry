import { HttpException } from '@nestjs/common';
import { ARTICLE_MEDIA_PURPOSES } from '../articles/article-access.js';
import { normalizeDocument, RichTextError, type RichTextDoc, type RichTextNode } from '../articles/rich-text.js';
import type { DbClient } from '../auth/catalog.js';
import type { FieldError } from '../common/validation.js';

/** What a draft needs before an editor sees it. Drafts themselves may stay incomplete. */
export const SUBMISSION_RULES = {
  titleMin: 10,
  subtitleMin: 30,
  minWords: 200,
  minTopics: 1,
  minSources: 1,
} as const;

/** The parts of a draft or revision that decide whether it can be reviewed or published. */
export type ReadinessInput = {
  title: string;
  subtitle: string;
  slug: string | null;
  content: RichTextDoc;
  coverAssetId: string | null;
  coverAlt: string;
  categoryId: string | null;
  topicIds: string[];
  tagIds: string[];
  sources: Array<{ title: string; url: string }>;
  wordCount: number;
  mediaIds: string[];
};

/**
 * Every problem at once, keyed by field, so the author can fix them in one pass. Media must
 * still belong to the author, be ready and be an article image; taxonomy must still be enabled.
 */
export async function readinessProblems(
  db: DbClient,
  input: ReadinessInput,
  authorUserId: string,
): Promise<FieldError[]> {
  const problems = new Map<string, Set<string>>();
  const add = (field: string, code: string) => {
    const codes = problems.get(field) ?? new Set<string>();
    codes.add(code);
    problems.set(field, codes);
  };

  if (!input.title) {
    add('title', 'REQUIRED');
  } else if (Array.from(input.title).length < SUBMISSION_RULES.titleMin) {
    add('title', 'TOO_SHORT');
  }
  if (!input.subtitle) {
    add('subtitle', 'REQUIRED');
  } else if (Array.from(input.subtitle).length < SUBMISSION_RULES.subtitleMin) {
    add('subtitle', 'TOO_SHORT');
  }
  if (!input.slug) {
    add('slug', 'REQUIRED');
  }
  try {
    normalizeDocument(input.content);
  } catch (error) {
    if (!(error instanceof RichTextError)) {
      throw error;
    }
    add('content', 'INVALID');
  }
  if (input.wordCount < SUBMISSION_RULES.minWords) {
    add('content', 'TOO_SHORT');
  }
  if (imagesWithoutAlt(input.content) > 0) {
    add('content', 'IMAGE_ALT_MISSING');
  }
  if (input.sources.length < SUBMISSION_RULES.minSources) {
    add('sources', 'REQUIRED');
  }
  if (input.topicIds.length < SUBMISSION_RULES.minTopics) {
    add('topicIds', 'REQUIRED');
  }

  // Sequential queries: submit/publish pass a transaction client, which cannot run overlapping statements.
  const category = input.categoryId
    ? await db.category.findUnique({ where: { id: input.categoryId }, select: { isActive: true } })
    : null;
  const topics = await db.topic.count({ where: { id: { in: input.topicIds }, isActive: true } });
  const tags = await db.tag.count({ where: { id: { in: input.tagIds }, isActive: true } });
  const media = await db.mediaAsset.findMany({
    where: { id: { in: input.mediaIds } },
    select: { id: true, ownerId: true, status: true, purpose: true },
  });
  if (!input.categoryId) {
    add('categoryId', 'REQUIRED');
  } else if (!category?.isActive) {
    add('categoryId', 'UNAVAILABLE');
  }
  if (topics !== input.topicIds.length) {
    add('topicIds', 'UNAVAILABLE');
  }
  if (tags !== input.tagIds.length) {
    add('tagIds', 'UNAVAILABLE');
  }

  const usable = new Set(
    media
      .filter(
        (asset) =>
          asset.ownerId === authorUserId &&
          asset.status === 'READY' &&
          (ARTICLE_MEDIA_PURPOSES as readonly string[]).includes(asset.purpose),
      )
      .map((asset) => asset.id),
  );
  if (!input.coverAssetId) {
    add('coverAssetId', 'REQUIRED');
  } else if (!usable.has(input.coverAssetId)) {
    add('coverAssetId', 'UNAVAILABLE');
  } else if (!input.coverAlt.trim()) {
    add('coverAlt', 'REQUIRED');
  }
  if (input.mediaIds.some((id) => id !== input.coverAssetId && !usable.has(id))) {
    add('content', 'IMAGE_UNAVAILABLE');
  }

  return [...problems].map(([field, codes]) => ({ field, codes: [...codes].sort() }));
}

export function notReady(fields: FieldError[]) {
  return new HttpException(
    { code: 'ARTICLE_NOT_READY', message: 'This article is not ready for review yet', fields },
    422,
  );
}

function imagesWithoutAlt(doc: RichTextDoc): number {
  let missing = 0;
  const walk = (nodes: RichTextNode[] | undefined) => {
    for (const node of nodes ?? []) {
      if (node.type === 'image' && !String(node.attrs?.alt ?? '').trim()) {
        missing += 1;
      }
      walk(node.content);
    }
  };
  walk(doc.content);
  return missing;
}
