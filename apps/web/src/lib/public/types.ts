import type { ArticleContentType, PageMeta, RichTextNode } from '@/lib/api/types';

/** Mirrors apps/api/src/public/public-views.ts; dates arrive as ISO strings. */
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
  firstPublishedAt: string;
  publishedAt: string;
};

export type PublicArticle = Omit<PublicArticleCard, 'author'> & {
  publishedRevisionId: string;
  content: RichTextNode;
  images: Record<string, { width: number; height: number }>;
  topics: PublicTerm[];
  tags: PublicTerm[];
  sources: Array<{ title: string; url: string }>;
  wordCount: number;
  seo: { title: string; description: string };
  reactions: { likes: number; dislikes: number };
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
  articles: Array<{ slug: string; updatedAt: string }>;
  authors: Array<{ username: string; updatedAt: string }>;
  categories: Array<{ slug: string; updatedAt: string }>;
  topics: Array<{ slug: string; updatedAt: string }>;
};

export type PublicSearch = {
  query: string;
  articles: PublicArticleCard[];
  authors: PublicAuthorSummary[];
};

export type PublicCommentAuthor = {
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  isArticleAuthor: boolean;
};

export type PublicCommentItem = {
  id: string;
  parentId: string | null;
  status: 'VISIBLE' | 'HIDDEN' | 'DELETED';
  body: string | null;
  createdAt: string;
  editedAt: string | null;
  replyCount: number;
  author: PublicCommentAuthor | null;
};

export type PublicArticleComments = {
  commentsEnabled: boolean;
  visibleCount: number;
  items: PublicCommentItem[];
};

export type Paged<T> = { items: T; meta: PageMeta };
