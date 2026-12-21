import type { PageMeta } from '@/lib/api/types';
import type { PublicArticleCard } from '@/lib/public/types';

export type RecommendationReason = 'interest' | 'following' | 'engagement' | 'recent';

export type ForYouArticleCard = PublicArticleCard & {
  publishedRevisionId: string;
  reason: RecommendationReason;
};

export type ForYouFeedData = {
  items: ForYouArticleCard[];
  personalized: boolean;
  usingDefaults: boolean;
};

export type FollowingFeedData = {
  items: PublicArticleCard[];
  followingCount: number;
};

export type ReadingHistoryItem = {
  articleId: string;
  progressPercent: number;
  firstReadAt: string;
  lastReadAt: string;
  completedAt: string | null;
  revisionUpdated: boolean;
  unavailable: boolean;
  article: PublicArticleCard | null;
};

export type ContinueReadingItem = {
  articleId: string;
  publishedRevisionId: string;
  progressPercent: number;
  lastReadAt: string;
  revisionUpdated: boolean;
  article: PublicArticleCard;
};

export type DiscoveryPreferences = {
  personalizationEnabled: boolean;
  readingHistoryEnabled: boolean;
  historyPersonalizationEnabled: boolean;
};

export type PagedResult<T> = {
  data: T;
  meta: PageMeta;
};
