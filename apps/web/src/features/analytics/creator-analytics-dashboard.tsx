'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type {
  CreatorAnalyticsOverview,
  CreatorArticleAnalytics,
  DateGroupBy,
  DateRangePreset,
} from '@/lib/analytics/types';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { MiniBarChart } from './mini-bar-chart';

const PRESETS: DateRangePreset[] = ['today', '7d', '30d', 'month', 'quarter', 'year'];
const GROUPS: DateGroupBy[] = ['day', 'week', 'month'];

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 font-serif text-2xl text-foreground">{value}</p>
    </Card>
  );
}

export function CreatorAnalyticsDashboard() {
  const t = useTranslations('analytics');
  const [preset, setPreset] = useState<DateRangePreset>('30d');
  const [groupBy, setGroupBy] = useState<DateGroupBy>('day');
  const [overview, setOverview] = useState<CreatorAnalyticsOverview | null>(null);
  const [articles, setArticles] = useState<CreatorArticleAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const qs = `preset=${preset}&groupBy=${groupBy}`;
    void Promise.all([
      apiRequest<CreatorAnalyticsOverview>(`/creator/analytics/overview?${qs}`),
      apiRequest<CreatorArticleAnalytics>(`/creator/analytics/articles?preset=${preset}&page=1&pageSize=20`),
    ])
      .then(([ov, arts]) => {
        if (cancelled) return;
        setOverview(ov);
        setArticles(arts);
        setError(null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(t('loadError'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [groupBy, preset, t]);

  return (
    <div className="space-y-8">
      <PageHeader title={t('creatorTitle')} description={t('creatorDescription')} />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('dateRangeLabel')}>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setLoading(true);
                setPreset(p);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                preset === p
                  ? 'bg-primary text-white'
                  : 'border border-border bg-surface text-foreground hover:bg-surface-muted'
              }`}
            >
              {t(`preset_${p}`)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label={t('groupByLabel')}>
          {GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                setLoading(true);
                setGroupBy(g);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                groupBy === g
                  ? 'bg-foreground text-surface'
                  : 'border border-border bg-surface text-muted hover:text-foreground'
              }`}
            >
              {t(`group_${g}`)}
            </button>
          ))}
          <span className="ml-2 text-xs text-subtle">UTC</span>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {loading && !overview ? (
        <p className="text-sm text-muted">{t('loading')}</p>
      ) : overview ? (
        <>
          <section className="space-y-3">
            <h2 className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
              {t('periodPerformanceHeading')}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard label={t('metricArticleViews')} value={overview.period.articleViews} />
              <StatCard label={t('metricQualifiedReads')} value={overview.period.qualifiedReads} />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
              {t('lifetimeEngagementHeading')}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard label={t('metricPublishedArticles')} value={overview.lifetime.publishedArticles} />
              <StatCard label={t('colLikes')} value={overview.lifetime.likes} />
              <StatCard label={t('colDislikes')} value={overview.lifetime.dislikes} />
              <StatCard label={t('colComments')} value={overview.lifetime.comments} />
              <StatCard label={t('colFollowers')} value={overview.lifetime.followers} />
            </div>
          </section>

          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold text-foreground">{t('articleViewsTrendHeading')}</h2>
            <MiniBarChart
              points={overview.series.map((s) => ({ label: s.bucket, value: s.articleViews }))}
              ariaLabel={t('articleViewsTrendHeading')}
              emptyLabel={t('noData')}
            />
          </Card>

          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold text-foreground">{t('yourArticlesHeading')}</h2>
            {articles && articles.items.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-subtle">
                      <th className="py-2 pr-3 font-medium">{t('colArticle')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('colViews')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('colQualifiedReads')}</th>
                      <th className="py-2 px-2 text-right font-medium">{t('colLikes')}</th>
                      <th className="py-2 pl-2 text-right font-medium">{t('colComments')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {articles.items.map((item) => (
                      <tr key={item.articleId}>
                        <td className="py-2.5 pr-3">
                          <Link
                            href={`/articles/${item.slug}`}
                            className="font-medium text-foreground no-underline hover:text-primary"
                          >
                            {item.title}
                          </Link>
                        </td>
                        <td className="py-2.5 px-2 text-right">{item.articleViews}</td>
                        <td className="py-2.5 px-2 text-right font-medium text-primary">
                          {item.qualifiedReads}
                        </td>
                        <td className="py-2.5 px-2 text-right text-muted">{item.lifetimeLikes}</td>
                        <td className="py-2.5 pl-2 text-right text-muted">{item.lifetimeComments}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-muted">{t('noData')}</p>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
