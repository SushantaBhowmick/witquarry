'use client';

import { Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { PageMeta } from '@/lib/api/types';
import type { DateRangePreset } from '@/lib/analytics/types';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FilterDate } from '@/components/ui/filter-date';
import { FilterSelect } from '@/components/ui/filter-select';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { MiniBarChart } from '@/features/analytics/mini-bar-chart';

type Tab = 'insights' | 'dictionary';
type StatusFilter = '' | 'active' | 'inactive';

type SearchInsights = {
  range: { preset: DateRangePreset; from: string; to: string; timezone: 'UTC' };
  measured: {
    totalSearches: number;
    searchesWithResults: number;
    zeroResultSearches: number;
    successRate: number | null;
    zeroResultRate: number | null;
    successRateLabel: string;
  };
  activeAliasCount: number;
  series: Array<{ bucket: string; searches: number; withResults: number; zeroResults: number }>;
  topTerms: TermRow[];
  zeroResultTerms: TermRow[];
  opportunities: Array<{ term: string; searchCount: number; zeroResultCount: number; zeroResultRate: number | null }>;
  opportunityMinSearches: number;
};

type TermRow = {
  term: string;
  searchCount: number;
  resultCount: number;
  zeroResultCount: number;
  zeroResultRate: number | null;
};

type AliasRow = {
  id: string;
  alias: string;
  canonicalTerm: string;
  locale: string;
  isActive: boolean;
  seeded: boolean;
  updatedAt: string;
};

type AliasDetail = {
  alias: AliasRow;
  history: Array<{ id: string; action: string; createdAt: string; actorName: string | null; fields: string | null }>;
};

const PRESETS: DateRangePreset[] = ['today', '7d', '30d', 'month', 'quarter', 'year', 'custom'];

function formatRate(value: number | null, empty: string): string {
  return value === null ? empty : `${value}%`;
}

export function AdminSearchWorkspace() {
  const t = useTranslations('adminSearch');
  const analytics = useTranslations('analytics');
  const { user } = useAuth();
  const canInsights = hasPermission(user, 'analytics.read.aggregate');
  const canDictionary = hasPermission(user, 'search.dictionary.manage');
  const [tab, setTab] = useState<Tab>(canInsights ? 'insights' : 'dictionary');

  if (!canInsights && !canDictionary) {
    return <EmptyState icon={Search} title={t('forbidden')} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('subtitle')} />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('tabsLabel')}>
        {canInsights ? (
          <TabButton active={tab === 'insights'} onClick={() => setTab('insights')}>
            {t('insightsTab')}
          </TabButton>
        ) : null}
        {canDictionary ? (
          <TabButton active={tab === 'dictionary'} onClick={() => setTab('dictionary')}>
            {t('dictionaryTab')}
          </TabButton>
        ) : null}
      </div>
      {tab === 'insights' && canInsights ? <InsightsPanel t={t} analytics={analytics} /> : null}
      {tab === 'dictionary' && canDictionary ? <DictionaryPanel t={t} /> : null}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${
        active ? 'bg-primary text-white' : 'border border-border bg-surface text-foreground hover:bg-surface-muted'
      }`}
    >
      {children}
    </button>
  );
}

function InsightsPanel({
  t,
  analytics,
}: {
  t: ReturnType<typeof useTranslations>;
  analytics: ReturnType<typeof useTranslations>;
}) {
  const [preset, setPreset] = useState<DateRangePreset>('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<SearchInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    const params = new URLSearchParams({ preset });
    if (preset === 'custom' && from && to) {
      params.set('from', from);
      params.set('to', to);
    }
    try {
      setData(await apiRequest<SearchInsights>(`/admin/search/insights?${params}`));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [from, preset, to]);

  useEffect(() => {
    if (preset === 'custom' && (!from || !to)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- range-driven reload
    void load();
  }, [from, load, preset, to]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-2">
        {PRESETS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setPreset(item)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              preset === item ? 'bg-primary text-white' : 'border border-border bg-surface text-foreground'
            }`}
          >
            {item === 'custom' ? t('presetCustom') : analytics(`preset_${item}`)}
          </button>
        ))}
        {preset === 'custom' ? (
          <>
            <FilterDate id="search-from" value={from} onChange={setFrom} />
            <FilterDate id="search-to" value={to} onChange={setTo} />
          </>
        ) : null}
        <span className="text-xs text-subtle">UTC</span>
      </div>

      {error ? <ErrorState message={t('loadError')} onRetry={() => void load()} /> : null}
      {loading && !data ? <Skeleton className="h-40 w-full" /> : null}
      {data ? (
        <>
          <p className="text-sm text-muted">{t('privacyNote')}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Metric label={t('metricTotal')} value={data.measured.totalSearches} />
            <Metric label={t('metricWithResults')} value={data.measured.searchesWithResults} />
            <Metric label={t('metricZero')} value={data.measured.zeroResultSearches} />
            <Metric
              label={t('metricSuccess')}
              value={formatRate(data.measured.successRate, t('unavailable'))}
              hint={t('successHint')}
            />
            <Metric
              label={t('metricZeroRate')}
              value={formatRate(data.measured.zeroResultRate, t('unavailable'))}
            />
            <Metric label={t('metricAliases')} value={data.activeAliasCount} />
          </div>
          <Card className="p-4">
            <h2 className="text-sm font-medium text-foreground">{t('trendHeading')}</h2>
            <MiniBarChart
              points={data.series.map((point) => ({ label: point.bucket, value: point.searches }))}
              ariaLabel={t('trendHeading')}
              emptyLabel={t('emptyInsights')}
            />
          </Card>
          <TermTable title={t('topTerms')} rows={data.topTerms} empty={t('emptyInsights')} t={t} />
          <TermTable title={t('zeroTerms')} rows={data.zeroResultTerms} empty={t('emptyInsights')} t={t} />
          <section className="space-y-3">
            <h2 className="text-sm font-medium text-foreground">{t('opportunities')}</h2>
            <p className="text-sm text-muted">{t('opportunityNote', { count: data.opportunityMinSearches })}</p>
            {data.opportunities.length === 0 ? (
              <EmptyState icon={Search} title={t('emptyOpportunities')} />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-border bg-surface-muted/60 text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">{t('colTerm')}</th>
                      <th className="px-4 py-2 font-medium">{t('colSearches')}</th>
                      <th className="px-4 py-2 font-medium">{t('colZero')}</th>
                      <th className="px-4 py-2 font-medium">{t('colZeroRate')}</th>
                      <th className="px-4 py-2 font-medium">{t('colInspect')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.opportunities.map((row) => (
                      <tr key={row.term} className="border-b border-border last:border-0">
                        <td className="px-4 py-2">{row.term}</td>
                        <td className="px-4 py-2">{row.searchCount}</td>
                        <td className="px-4 py-2">{row.zeroResultCount}</td>
                        <td className="px-4 py-2">{formatRate(row.zeroResultRate, t('unavailable'))}</td>
                        <td className="px-4 py-2">
                          <Link href={`/search?q=${encodeURIComponent(row.term)}`} className="text-primary">
                            {t('inspect')}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 font-serif text-2xl text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-subtle">{hint}</p> : null}
    </Card>
  );
}

function TermTable({
  title,
  rows,
  empty,
  t,
}: {
  title: string;
  rows: TermRow[];
  empty: string;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-muted/60 text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">{t('colTerm')}</th>
                <th className="px-4 py-2 font-medium">{t('colSearches')}</th>
                <th className="px-4 py-2 font-medium">{t('colZero')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.term} className="border-b border-border last:border-0">
                  <td className="px-4 py-2">{row.term}</td>
                  <td className="px-4 py-2">{row.searchCount}</td>
                  <td className="px-4 py-2">{row.zeroResultCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DictionaryPanel({ t }: { t: ReturnType<typeof useTranslations> }) {
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const [rows, setRows] = useState<AliasRow[] | null>(null);
  const [meta, setMeta] = useState<PageMeta>({ page: 1, pageSize: 20, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('');
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<{ id: string | null; alias: string; canonicalTerm: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [history, setHistory] = useState<AliasDetail | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    const params = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (search.trim()) params.set('q', search.trim());
    if (status) params.set('status', status);
    try {
      const result = await apiRequest<{ data: AliasRow[]; meta: PageMeta }>(`/admin/search/aliases?${params}`, {
        raw: true,
      });
      setRows(result.data);
      setMeta(result.meta);
    } catch {
      setLoadError(true);
    }
  }, [page, search, status]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- filter-driven reload
    void load();
  }, [load]);

  async function save() {
    if (!editing) return;
    setPending(true);
    setFormError(null);
    try {
      await apiRequest(editing.id ? `/admin/search/aliases/${editing.id}` : '/admin/search/aliases', {
        method: editing.id ? 'PATCH' : 'POST',
        csrf: true,
        body: { alias: editing.alias, canonicalTerm: editing.canonicalTerm },
      });
      toast.success(editing.id ? t('updated') : t('created'));
      setEditing(null);
      await load();
    } catch (error) {
      setFormError(messageFor(error));
    } finally {
      setPending(false);
    }
  }

  async function toggle(row: AliasRow) {
    try {
      await apiRequest(`/admin/search/aliases/${row.id}/status`, {
        method: 'POST',
        csrf: true,
        body: { isActive: !row.isActive },
      });
      toast.success(row.isActive ? t('disabled') : t('enabled'));
      await load();
    } catch (error) {
      toast.error(messageFor(error));
    }
  }

  async function openHistory(id: string) {
    try {
      setHistory(await apiRequest<AliasDetail>(`/admin/search/aliases/${id}`));
    } catch (error) {
      toast.error(messageFor(error));
    }
  }

  return (
    <div className="space-y-4">
      <Alert>{t('dictionaryHelp')}</Alert>
      <div className="flex flex-wrap gap-3 text-sm text-muted">
        <span>{t('activeCount', { count: meta.activeCount ?? 0 })}</span>
        <span>{t('inactiveCount', { count: meta.inactiveCount ?? 0 })}</span>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          value={search}
          onChange={(event) => {
            setPage(1);
            setSearch(event.target.value);
          }}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
        />
        <FilterSelect
          id="alias-status"
          value={status}
          onValueChange={(value) => {
            setPage(1);
            setStatus(value as StatusFilter);
          }}
          placeholder={t('anyStatus')}
          aria-label={t('status')}
          options={[
            { value: 'active', label: t('active') },
            { value: 'inactive', label: t('inactive') },
          ]}
        />
        <Button type="button" onClick={() => setEditing({ id: null, alias: '', canonicalTerm: '' })}>
          {t('add')}
        </Button>
      </div>
      {loadError ? <ErrorState message={t('loadError')} onRetry={() => void load()} /> : null}
      {!rows ? (
        <Skeleton className="h-40 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState icon={Search} title={t('emptyDictionary')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-muted/60 text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">{t('colAlias')}</th>
                <th className="px-4 py-2 font-medium">{t('colCanonical')}</th>
                <th className="px-4 py-2 font-medium">{t('colStatus')}</th>
                <th className="px-4 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-2">{row.alias}</td>
                  <td className="px-4 py-2">{row.canonicalTerm}</td>
                  <td className="px-4 py-2">
                    <Badge>{row.isActive ? t('active') : t('inactive')}</Badge>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button type="button" variant="secondary" size="sm" onClick={() => setEditing({ id: row.id, alias: row.alias, canonicalTerm: row.canonicalTerm })}>
                        {t('edit')}
                      </Button>
                      <Button type="button" variant="secondary" size="sm" onClick={() => void toggle(row)}>
                        {row.isActive ? t('disable') : t('enable')}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void openHistory(row.id)}>
                        {t('history')}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {meta.total > meta.pageSize ? (
        <div className="flex gap-2">
          <Button type="button" variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
            {t('previous')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={page * meta.pageSize >= meta.total}
            onClick={() => setPage((value) => value + 1)}
          >
            {t('next')}
          </Button>
        </div>
      ) : null}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing?.id ? t('editTitle') : t('addTitle')}
        description={t('dialogHelp')}
        cancelLabel={common('cancel')}
        confirmLabel={common('save')}
        onConfirm={() => void save()}
        keepOpen
        loading={pending}
      >
        {editing ? (
          <div className="space-y-3">
            {formError ? <Alert tone="error">{formError}</Alert> : null}
            <FormField id="alias-value" label={t('colAlias')}>
              <Input
                id="alias-value"
                value={editing.alias}
                maxLength={80}
                onChange={(event) => setEditing({ ...editing, alias: event.target.value })}
              />
            </FormField>
            <FormField id="canonical-value" label={t('colCanonical')}>
              <Input
                id="canonical-value"
                value={editing.canonicalTerm}
                maxLength={80}
                onChange={(event) => setEditing({ ...editing, canonicalTerm: event.target.value })}
              />
            </FormField>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(history)}
        onOpenChange={(open) => {
          if (!open) setHistory(null);
        }}
        title={t('historyTitle')}
        cancelLabel={common('close')}
      >
        {history?.history.length ? (
          <ul className="space-y-2 text-sm">
            {history.history.map((event) => (
              <li key={event.id}>
                <span className="font-medium">{event.action}</span>
                {event.fields ? ` · ${event.fields}` : ''}
                {event.actorName ? ` · ${event.actorName}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t('emptyHistory')}</p>
        )}
      </Dialog>
    </div>
  );
}
