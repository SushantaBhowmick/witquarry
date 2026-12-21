'use client';

import { BookOpen, Compass, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { useViewer } from '@/features/public/viewer';
import type {
  ContinueReadingItem,
  FollowingFeedData,
  ForYouArticleCard,
  ForYouFeedData,
} from '@/lib/discovery/types';
import type { PublicArticleCard } from '@/lib/public/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

function DiscoveryArticleRow({ article }: { article: PublicArticleCard }) {
  const format = useFormatter();
  const dateLabel = format.dateTime(new Date(article.publishedAt), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <article className="border-b border-border py-5 last:border-b-0">
      <div className="flex flex-col gap-1.5">
        {article.category ? (
          <Link
            href={`/categories/${article.category.slug}`}
            className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase no-underline hover:text-primary"
          >
            {article.category.name}
          </Link>
        ) : null}
        <h3 className="font-serif text-[1.375rem] leading-snug text-foreground">
          <Link href={`/articles/${article.slug}`} className="no-underline hover:text-primary">
            {article.title}
          </Link>
        </h3>
        {article.subtitle ? (
          <p className="text-sm leading-relaxed text-muted">{article.subtitle}</p>
        ) : null}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <Link
            href={`/authors/${article.author.username}`}
            className="font-medium text-foreground no-underline hover:text-primary"
          >
            {article.author.displayName}
          </Link>
          <span aria-hidden>·</span>
          <time dateTime={article.publishedAt}>{dateLabel}</time>
          <span aria-hidden>·</span>
          <span>{article.readingMinutes} min read</span>
        </p>
      </div>
    </article>
  );
}

type FeedTab = 'for-you' | 'following' | 'latest';

type Props = {
  initialLatest: PublicArticleCard[];
  latestHeading: string;
  allArticlesLabel: string;
};

export function HomeDiscovery(props: Props) {
  const viewer = useViewer();
  const userId = viewer?.status === 'authenticated' ? viewer.user?.id : undefined;
  if (!userId) {
    return <GuestLatest {...props} />;
  }
  return <AuthenticatedHomeDiscovery key={userId} {...props} />;
}

function GuestLatest({ initialLatest, latestHeading, allArticlesLabel }: Props) {
  if (initialLatest.length === 0) return <div />;
  return (
    <section aria-labelledby="latest-heading">
      <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-border pb-3">
        <h2 id="latest-heading" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
          {latestHeading}
        </h2>
        <Link href="/articles" className="text-sm font-medium text-primary no-underline hover:underline">
          {allArticlesLabel}
        </Link>
      </div>
      <div>
        {initialLatest.map((article) => (
          <DiscoveryArticleRow key={article.id} article={article} />
        ))}
      </div>
    </section>
  );
}

function AuthenticatedHomeDiscovery({ initialLatest, allArticlesLabel }: Props) {
  const t = useTranslations('discovery');

  const [activeTab, setActiveTab] = useState<FeedTab>('for-you');
  const [continueItems, setContinueItems] = useState<ContinueReadingItem[]>([]);

  const [forYouItems, setForYouItems] = useState<ForYouArticleCard[]>([]);
  const [forYouPage, setForYouPage] = useState(1);
  const [forYouHasMore, setForYouHasMore] = useState(false);
  const [forYouPersonalized, setForYouPersonalized] = useState(true);
  const [forYouLoading, setForYouLoading] = useState(false);
  const [forYouLoaded, setForYouLoaded] = useState(false);
  const [forYouError, setForYouError] = useState<string | null>(null);

  const [followingItems, setFollowingItems] = useState<PublicArticleCard[]>([]);
  const [followingPage, setFollowingPage] = useState(1);
  const [followingHasMore, setFollowingHasMore] = useState(false);
  const [followingCount, setFollowingCount] = useState(0);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [followingLoaded, setFollowingLoaded] = useState(false);
  const [followingError, setFollowingError] = useState<string | null>(null);

  const loadForYou = useCallback(async (page: number, append: boolean) => {
    setForYouLoading(true);
    setForYouError(null);
    try {
      const data = await apiRequest<ForYouFeedData>(`/me/feed/for-you?page=${page}&pageSize=10`);
      setForYouItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setForYouPersonalized(data.personalized);
      setForYouHasMore(data.items.length === 10);
      setForYouPage(page);
      setForYouLoaded(true);
    } catch {
      setForYouError(t('feedLoadError'));
    } finally {
      setForYouLoading(false);
    }
  }, [t]);

  const loadFollowing = useCallback(async (page: number, append: boolean) => {
    setFollowingLoading(true);
    setFollowingError(null);
    try {
      const data = await apiRequest<FollowingFeedData>(
        `/me/feed/following?page=${page}&pageSize=10`,
      );
      setFollowingItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setFollowingCount(data.followingCount);
      setFollowingHasMore(data.items.length === 10);
      setFollowingPage(page);
      setFollowingLoaded(true);
    } catch {
      setFollowingError(t('feedLoadError'));
    } finally {
      setFollowingLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      apiRequest<ContinueReadingItem[]>('/me/reading-progress?limit=6').catch(() => []),
      apiRequest<ForYouFeedData>('/me/feed/for-you?page=1&pageSize=10'),
    ])
      .then(([cont, data]) => {
        if (cancelled) return;
        setContinueItems(cont);
        setForYouItems(data.items);
        setForYouPersonalized(data.personalized);
        setForYouHasMore(data.items.length === 10);
        setForYouPage(1);
        setForYouError(null);
        setForYouLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setForYouError(t('feedLoadError'));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const handleSelectTab = (tab: FeedTab) => {
    setActiveTab(tab);
    if (tab === 'following' && !followingLoaded && !followingLoading) {
      void loadFollowing(1, false);
    }
  };

  return (
    <div className="space-y-10">
      {continueItems.length > 0 ? (
        <section aria-labelledby="continue-reading-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-3">
            <h2
              id="continue-reading-heading"
              className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase"
            >
              {t('continueReadingHeading')}
            </h2>
            <Link href="/me/history" className="text-sm font-medium text-primary no-underline hover:underline">
              {t('viewHistory')}
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {continueItems.map((item) => (
              <article
                key={item.articleId}
                className="flex flex-col justify-between rounded-lg border border-border bg-surface p-4"
              >
                <div className="space-y-3">
                  {item.article.cover ? (
                    <Link href={`/articles/${item.article.slug}`} className="block overflow-hidden rounded-md">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.article.cover.url}
                        alt={item.article.cover.alt}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    </Link>
                  ) : null}
                  <div>
                    <h3 className="font-serif text-lg leading-snug text-foreground">
                      <Link
                        href={`/articles/${item.article.slug}`}
                        className="no-underline hover:text-primary"
                      >
                        {item.article.title}
                      </Link>
                    </h3>
                    <p className="mt-1 text-xs text-muted">{item.article.author.displayName}</p>
                  </div>
                </div>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>
                      {item.revisionUpdated
                        ? t('articleUpdated')
                        : t('percentRead', { percent: item.progressPercent })}
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full bg-border"
                    role="progressbar"
                    aria-valuenow={item.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium">
                    <Link
                      href={`/articles/${item.article.slug}`}
                      className="text-primary no-underline hover:underline"
                    >
                      {t('continueReadingCta')}
                    </Link>
                    <Link
                      href={`/articles/${item.article.slug}?fromStart=1`}
                      className="text-muted no-underline hover:text-foreground hover:underline"
                    >
                      {t('startFromBeginning')}
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="discovery-feeds-heading">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-3">
          <div role="tablist" aria-label={t('feedsLabel')} className="flex items-center gap-1">
            {(
              [
                { id: 'for-you', label: t('tabForYou') },
                { id: 'following', label: t('tabFollowing') },
                { id: 'latest', label: t('tabLatest') },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    selected
                      ? 'bg-primary text-white'
                      : 'text-muted hover:bg-surface-muted hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <Link href="/articles" className="text-sm font-medium text-primary no-underline hover:underline">
            {allArticlesLabel}
          </Link>
        </div>

        <h2 id="discovery-feeds-heading" className="sr-only">
          {t('feedsLabel')}
        </h2>

        {activeTab === 'for-you' ? (
          <div role="tabpanel" className="mt-2">
            {!forYouPersonalized && forYouLoaded ? (
              <p className="mt-3 text-xs text-muted">
                {t('personalizationOffNotice')}{' '}
                <Link href="/me/settings" className="text-primary underline-offset-4 hover:underline">
                  {t('managePreferences')}
                </Link>
              </p>
            ) : null}
            {forYouError ? <Alert tone="error" className="my-4">{forYouError}</Alert> : null}
            {!forYouLoaded && !forYouError ? (
              <p className="py-8 text-sm text-muted">{t('loadingFeed')}</p>
            ) : forYouItems.length > 0 ? (
              <>
                <div>
                  {forYouItems.map((article) => (
                    <DiscoveryArticleRow key={article.id} article={article} />
                  ))}
                </div>
                {forYouHasMore ? (
                  <div className="mt-6">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={forYouLoading}
                      onClick={() => void loadForYou(forYouPage + 1, true)}
                    >
                      {forYouLoading ? t('loadingFeed') : t('loadMore')}
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <EmptyState
                icon={Compass}
                title={t('forYouEmptyTitle')}
                description={t('forYouEmptyBody')}
                className="my-8"
              />
            )}
          </div>
        ) : null}

        {activeTab === 'following' ? (
          <div role="tabpanel" className="mt-2">
            {followingError ? <Alert tone="error" className="my-4">{followingError}</Alert> : null}
            {!followingLoaded && !followingError ? (
              <p className="py-8 text-sm text-muted">{t('loadingFeed')}</p>
            ) : followingItems.length > 0 ? (
              <>
                <div>
                  {followingItems.map((article) => (
                    <DiscoveryArticleRow key={article.id} article={article} />
                  ))}
                </div>
                {followingHasMore ? (
                  <div className="mt-6">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={followingLoading}
                      onClick={() => void loadFollowing(followingPage + 1, true)}
                    >
                      {followingLoading ? t('loadingFeed') : t('loadMore')}
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <EmptyState
                icon={Users}
                title={
                  followingCount === 0 ? t('followingEmptyNoAuthorsTitle') : t('followingEmptyTitle')
                }
                description={
                  followingCount === 0 ? t('followingEmptyNoAuthorsBody') : t('followingEmptyBody')
                }
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href={followingCount === 0 ? '/authors' : '/articles'}>
                      {followingCount === 0 ? t('discoverAuthors') : t('browseArticles')}
                    </Link>
                  </Button>
                }
                className="my-8"
              />
            )}
          </div>
        ) : null}

        {activeTab === 'latest' ? (
          <div role="tabpanel" className="mt-2">
            {initialLatest.length > 0 ? (
              <div>
                {initialLatest.map((article) => (
                  <DiscoveryArticleRow key={article.id} article={article} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={BookOpen}
                title={t('latestEmptyTitle')}
                description={t('latestEmptyBody')}
                className="my-8"
              />
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
