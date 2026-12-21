export type DateRangePreset = 'today' | '7d' | '30d' | 'month' | 'quarter' | 'year' | 'custom';
export type DateGroupBy = 'day' | 'week' | 'month';

export type AdminAnalyticsOverview = {
  range: {
    preset: DateRangePreset;
    from: string;
    to: string;
    groupBy: DateGroupBy;
    timezone: 'UTC';
  };
  measured: {
    uniqueVisitors: number | null;
    uniqueVisitorsAvailable: boolean;
    returningVisitors: number | null;
    sessions: number;
    pageViews: number;
    articleViews: number;
    qualifiedReads: number;
    authenticatedViews: number;
    anonymousViews: number;
  };
  platform: {
    newRegistrations: number;
    newAuthors: number;
    publishedArticles: number;
    totalActiveUsers: number;
    totalActiveAuthors: number;
    totalPublishedArticles: number;
  };
  series: Array<{
    bucket: string;
    pageViews: number;
    articleViews: number;
    qualifiedReads: number;
    sessions: number;
    registrations: number;
  }>;
};

export type AdminContentAnalytics = {
  range: { from: string; to: string; timezone: 'UTC' };
  items: Array<{
    articleId: string;
    slug: string | null;
    title: string;
    categoryName: string | null;
    authorName: string;
    articleViews: number;
    qualifiedReads: number;
    lifetimeLikes: number;
    lifetimeDislikes: number;
  }>;
  total: number;
  page: number;
  pageSize: number;
};

export type AdminAuthorAnalytics = {
  range: { from: string; to: string; timezone: 'UTC' };
  items: Array<{
    authorId: string;
    displayName: string;
    username: string;
    status: string;
    publishedArticles: number;
    articleViews: number;
    qualifiedReads: number;
    lifetimeLikes: number;
    followers: number;
  }>;
  total: number;
  page: number;
  pageSize: number;
};

export type AdminAcquisitionAnalytics = {
  range: { from: string; to: string; timezone: 'UTC' };
  sources: Array<{ source: string; sessions: number }>;
  referrers: Array<{ domain: string; sessions: number }>;
  campaigns: Array<{
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
    sessions: number;
  }>;
  countries: Array<{ countryCode: string; sessions: number }>;
  geoAvailable: boolean;
};

export type CreatorAnalyticsOverview = {
  range: {
    preset: DateRangePreset;
    from: string;
    to: string;
    groupBy: DateGroupBy;
    timezone: 'UTC';
  };
  period: {
    articleViews: number;
    qualifiedReads: number;
  };
  lifetime: {
    publishedArticles: number;
    likes: number;
    dislikes: number;
    comments: number;
    followers: number;
  };
  series: Array<{
    bucket: string;
    articleViews: number;
    qualifiedReads: number;
  }>;
};

export type CreatorArticleAnalytics = {
  range: { from: string; to: string; timezone: 'UTC' };
  items: Array<{
    articleId: string;
    slug: string;
    title: string;
    firstPublishedAt: string | null;
    articleViews: number;
    qualifiedReads: number;
    lifetimeLikes: number;
    lifetimeDislikes: number;
    lifetimeComments: number;
  }>;
  total: number;
  page: number;
  pageSize: number;
};
