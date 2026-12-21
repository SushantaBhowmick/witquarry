'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import type {
  AdminAcquisitionAnalytics,
  AdminAnalyticsOverview,
  AdminAuthorAnalytics,
  AdminContentAnalytics,
  DateGroupBy,
  DateRangePreset,
} from '@/lib/analytics/types';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { MiniBarChart } from './mini-bar-chart';

const PRESETS: DateRangePreset[] = ['today', '7d', '30d', 'month', 'quarter', 'year'];
const GROUPS: DateGroupBy[] = ['day', 'week', 'month'];

function MetricCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 font-serif text-2xl text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-subtle">{hint}</p> : null}
    </Card>
  );
}

export function AdminAnalyticsDashboard() {
  const t = useTranslations('analytics');
  const [preset, setPreset] = useState<DateRangePreset>('30d');
  const [groupBy, setGroupBy] = useState<DateGroupBy>('day');
  const [overview, setOverview] = useState<AdminAnalyticsOverview | null>(null);
  const [content, setContent] = useState<AdminContentAnalytics | null>(null);
  const [authors, setAuthors] = useState<AdminAuthorAnalytics | null>(null);
  const [acquisition, setAcquisition] = useState<AdminAcquisitionAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const qs = `preset=${preset}&groupBy=${groupBy}`;
    void Promise.all([
      apiRequest<AdminAnalyticsOverview>(`/admin/analytics/overview?${qs}`),
      apiRequest<AdminContentAnalytics>(`/admin/analytics/content?preset=${preset}&page=1&pageSize=10`),
      apiRequest<AdminAuthorAnalytics>(`/admin/analytics/authors?preset=${preset}&page=1&pageSize=10`),
      apiRequest<AdminAcquisitionAnalytics>(`/admin/analytics/acquisition?preset=${preset}`),
    ])
      .then(([ov, ct, au, acq]) => {
        if (cancelled) return;
        setOverview(ov);
        setContent(ct);
        setAuthors(au);
        setAcquisition(acq);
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
      <PageHeader
        title={t('adminTitle')}
        description={t('adminDescription')}
      />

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
              {t('measuredTrafficHeading')}
            </h2>
            <p className="text-xs text-muted">{t('measuredDisclaimer')}</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label={t('metricVisitors')}
                value={
                  overview.measured.uniqueVisitorsAvailable && overview.measured.uniqueVisitors !== null
                    ? overview.measured.uniqueVisitors
                    : t('unavailable')
                }
                hint={
                  overview.measured.returningVisitors !== null
                    ? t('returningHint', { count: overview.measured.returningVisitors })
                    : undefined
                }
              />
              <MetricCard label={t('metricSessions')} value={overview.measured.sessions} />
              <MetricCard
                label={t('metricPageViews')}
                value={overview.measured.pageViews}
                hint={t('authSplitHint', {
                  anon: overview.measured.anonymousViews,
                  auth: overview.measured.authenticatedViews,
                })}
              />
              <MetricCard
                label={t('metricQualifiedReads')}
                value={overview.measured.qualifiedReads}
                hint={t('articleViewsHint', { count: overview.measured.articleViews })}
              />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
              {t('platformGrowthHeading')}
            </h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <MetricCard
                label={t('metricNewRegistrations')}
                value={overview.platform.newRegistrations}
                hint={t('totalUsersHint', { count: overview.platform.totalActiveUsers })}
              />
              <MetricCard
                label={t('metricNewAuthors')}
                value={overview.platform.newAuthors}
                hint={t('totalAuthorsHint', { count: overview.platform.totalActiveAuthors })}
              />
              <MetricCard
                label={t('metricPublishedArticles')}
                value={overview.platform.publishedArticles}
                hint={t('totalPublishedHint', { count: overview.platform.totalPublishedArticles })}
              />
            </div>
          </section>

          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold text-foreground">{t('trafficTrendHeading')}</h2>
            <MiniBarChart
              points={overview.series.map((s) => ({ label: s.bucket, value: s.pageViews }))}
              ariaLabel={t('trafficTrendHeading')}
              emptyLabel={t('noData')}
            />
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="space-y-3 p-5">
              <h2 className="text-sm font-semibold text-foreground">{t('contentPerformanceHeading')}</h2>
              {content && content.items.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-subtle">
                        <th className="py-2 pr-3 font-medium">{t('colArticle')}</th>
                        <th className="py-2 px-2 text-right font-medium">{t('colViews')}</th>
                        <th className="py-2 px-2 text-right font-medium">{t('colQualifiedReads')}</th>
                        <th className="py-2 pl-2 text-right font-medium">{t('colLikes')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {content.items.map((item) => (
                        <tr key={item.articleId}>
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-foreground">{item.title}</p>
                            <p className="text-muted">{item.authorName}</p>
                          </td>
                          <td className="py-2.5 px-2 text-right">{item.articleViews}</td>
                          <td className="py-2.5 px-2 text-right font-medium text-primary">
                            {item.qualifiedReads}
                          </td>
                          <td className="py-2.5 pl-2 text-right text-muted">{item.lifetimeLikes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-muted">{t('noData')}</p>
              )}
            </Card>

            <Card className="space-y-3 p-5">
              <h2 className="text-sm font-semibold text-foreground">{t('authorPerformanceHeading')}</h2>
              {authors && authors.items.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-subtle">
                        <th className="py-2 pr-3 font-medium">{t('colAuthor')}</th>
                        <th className="py-2 px-2 text-right font-medium">{t('colArticles')}</th>
                        <th className="py-2 px-2 text-right font-medium">{t('colViews')}</th>
                        <th className="py-2 pl-2 text-right font-medium">{t('colQualifiedReads')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {authors.items.map((a) => (
                        <tr key={a.authorId}>
                          <td className="py-2.5 pr-3 font-medium text-foreground">{a.displayName}</td>
                          <td className="py-2.5 px-2 text-right">{a.publishedArticles}</td>
                          <td className="py-2.5 px-2 text-right">{a.articleViews}</td>
                          <td className="py-2.5 pl-2 text-right font-medium text-primary">
                            {a.qualifiedReads}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-muted">{t('noData')}</p>
              )}
            </Card>
          </div>

          <Card className="space-y-4 p-5">
            <h2 className="text-sm font-semibold text-foreground">{t('acquisitionHeading')}</h2>
            {acquisition ? (
              <div className="grid gap-6 md:grid-cols-3">
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-subtle uppercase">{t('sourcesHeading')}</h3>
                  {acquisition.sources.length > 0 ? (
                    <ul className="space-y-1.5 text-xs">
                      {acquisition.sources.map((s) => (
                        <li key={s.source} className="flex justify-between">
                          <span className="text-foreground">{s.source}</span>
                          <span className="font-medium text-muted">{s.sessions}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted">{t('noData')}</p>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold text-subtle uppercase">{t('referrersHeading')}</h3>
                  {acquisition.referrers.length > 0 ? (
                    <ul className="space-y-1.5 text-xs">
                      {acquisition.referrers.map((r) => (
                        <li key={r.domain} className="flex justify-between">
                          <span className="text-foreground">{r.domain}</span>
                          <span className="font-medium text-muted">{r.sessions}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted">{t('noData')}</p>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold text-subtle uppercase">{t('geographyHeading')}</h3>
                  {acquisition.geoAvailable ? (
                    <ul className="space-y-1.5 text-xs">
                      {acquisition.countries.map((c) => (
                        <li key={c.countryCode} className="flex justify-between">
                          <span className="text-foreground">{c.countryCode}</span>
                          <span className="font-medium text-muted">{c.sessions}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted">{t('geoUnavailable')}</p>
                  )}
                </div>
              </div>
            ) : null}
          </Card>
        </>
      ) : null}
    </div>
  );
}
