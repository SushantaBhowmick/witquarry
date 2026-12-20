import { apiRequest } from '@/lib/api/client';
import type { PageMeta } from '@/lib/api/types';
import type { PublicArticleCard, PublicAuthorSummary } from '@/lib/public/types';

/** Mirrors apps/api/src/engagement; dates arrive as ISO strings. */
export type ReactionType = 'LIKE' | 'DISLIKE';
export type ReactionCounts = { likes: number; dislikes: number };
export type ReactionState = ReactionCounts & { articleId: string; reaction: ReactionType | null };
export type BookmarkState = { articleId: string; bookmarked: boolean };
export type FollowState = { authorId: string; following: boolean; followerCount: number };
export type ViewerState = {
  articles: Record<string, { reaction: ReactionType | null; bookmarked: boolean; own: boolean }>;
  authors: Record<string, { following: boolean; self: boolean }>;
};
/** `article` is null while the article is unavailable; the entry can still be removed. */
export type SavedArticle = { articleId: string; at: string; article: PublicArticleCard | null };
export type FollowedAuthor = { authorId: string; followedAt: string; author: PublicAuthorSummary | null };
export type Section<T> = { items: T[]; total: number };
export type Activity = {
  liked: Section<SavedArticle>;
  disliked: Section<SavedArticle>;
  saved: Section<SavedArticle>;
  following: Section<FollowedAuthor>;
};
export type PagedList<T> = { data: T[]; meta: PageMeta };

const segment = encodeURIComponent;

export const setReaction = (articleId: string, type: ReactionType | null) =>
  type
    ? apiRequest<ReactionState>(`/articles/${segment(articleId)}/reaction`, { method: 'PUT', body: { type }, csrf: true })
    : apiRequest<ReactionState>(`/articles/${segment(articleId)}/reaction`, { method: 'DELETE', csrf: true });

export const setBookmark = (articleId: string, bookmarked: boolean) =>
  apiRequest<BookmarkState>(`/articles/${segment(articleId)}/bookmark`, {
    method: bookmarked ? 'PUT' : 'DELETE',
    body: bookmarked ? {} : undefined,
    csrf: true,
  });

export const setFollow = (authorId: string, following: boolean) =>
  apiRequest<FollowState>(`/authors/${segment(authorId)}/follow`, {
    method: following ? 'PUT' : 'DELETE',
    body: following ? {} : undefined,
    csrf: true,
  });

export function fetchViewerState(articleIds: string[], authorIds: string[]): Promise<ViewerState> {
  const query = new URLSearchParams();
  if (articleIds.length > 0) query.set('articles', articleIds.join(','));
  if (authorIds.length > 0) query.set('authors', authorIds.join(','));
  return apiRequest<ViewerState>(`/me/engagement?${query.toString()}`);
}

export const fetchBookmarks = (page: number) => apiRequest<PagedList<SavedArticle>>(`/me/bookmarks?page=${page}`, { raw: true });
export const fetchFollowing = (page: number) => apiRequest<PagedList<FollowedAuthor>>(`/me/following?page=${page}`, { raw: true });
export const fetchReactions = (type: ReactionType, page: number, pageSize: number) =>
  apiRequest<PagedList<SavedArticle>>(`/me/reactions?type=${type}&page=${page}&pageSize=${pageSize}`, { raw: true });
export const fetchActivity = () => apiRequest<Activity>('/me/activity');
