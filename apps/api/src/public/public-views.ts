import type { ArticleContentType } from '../articles/dto.js';
import type { RichTextDoc } from '../articles/rich-text.js';

/**
 * Explicit public contracts. Nothing here comes from a draft, and none of them carries emails,
 * birth dates, account photos, storage keys, source notes, editorial notes or revision history.
 */
export type PublicImage = { url: string; width: number; height: number };
export type PublicCover = PublicImage & { alt: string; credit: string };
export type PublicTerm = { slug: string; name: string };
export type PublicAuthorRef = { username: string; displayName: string; avatarUrl: string | null };

export type PublicArticleCard = {
  id: string;
  slug: string;
  contentType: ArticleContentType;
  title: string;
  subtitle: string;
  cover: PublicCover | null;
  category: PublicTerm | null;
  author: PublicAuthorRef;
  readingMinutes: number;
  firstPublishedAt: Date;
  publishedAt: Date;
};

export type PublicArticle = Omit<PublicArticleCard, 'author'> & {
  publishedRevisionId: string;
  content: RichTextDoc;
  /** Intrinsic sizes of inline images by asset ID, so readers can reserve their space. */
  images: Record<string, { width: number; height: number }>;
  topics: PublicTerm[];
  tags: PublicTerm[];
  sources: Array<{ title: string; url: string }>;
  wordCount: number;
  seo: { title: string; description: string };
  /** Aggregates only; who reacted is never public. */
  reactions: { likes: number; dislikes: number };
  /** `id` is the stable author profile ID used to follow; navigation uses the username. */
  author: PublicAuthorRef & { id: string; bio: string; followerCount: number };
};

export type PublicAuthorSummary = PublicAuthorRef & {
  id: string;
  bio: string;
  articleCount: number;
  followerCount: number;
};
export type PublicAuthor = PublicAuthorSummary & { interests: PublicTerm[] };

export type PublicCategory = PublicTerm & {
  description: string;
  image: PublicImage | null;
  articleCount: number;
};

export type PublicTopic = PublicTerm & { description: string; articleCount: number };

export type PublicHome = {
  lead: PublicArticleCard | null;
  latest: PublicArticleCard[];
  more: PublicArticleCard[];
  categories: PublicCategory[];
  topics: PublicTopic[];
  authors: PublicAuthorSummary[];
};

export type PublicSitemap = {
  articles: Array<{ slug: string; updatedAt: Date }>;
  authors: Array<{ username: string; updatedAt: Date }>;
  categories: Array<{ slug: string; updatedAt: Date }>;
  topics: Array<{ slug: string; updatedAt: Date }>;
};

export type PublicSearch = {
  query: string;
  articles: PublicArticleCard[];
  authors: PublicAuthorSummary[];
};
