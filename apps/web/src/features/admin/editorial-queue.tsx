'use client';

import { ChevronRight, Inbox } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { Category, EditorialQueueMeta, EditorialQueueRow, PageMeta, QueueStatusFilter } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FilterDate } from '@/components/ui/filter-date';
import { FilterSelect } from '@/components/ui/filter-select';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { SubmissionStatusBadge } from '@/features/editorial/status-badges';

const TABS: QueueStatusFilter[] = [
  'active',
  'IN_REVIEW',
  'APPROVED',
  'CHANGES_REQUESTED',
  'REJECTED',
  'PUBLISHED',
  'WITHDRAWN',
  'all',
];
const PAGE_SIZE = 20;

type Filters = { q: string; categoryId: string; from: string; to: string; sort: 'oldest' | 'newest' };
const EMPTY: Filters = { q: '', categoryId: '', from: '', to: '', sort: 'oldest' };

export function EditorialQueue() {
  const t = useTranslations('adminEditorial');
  const editorial = useTranslations('editorial');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const { user } = useAuth();
  const [status, setStatus] = useState<QueueStatusFilter>('active');
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: EditorialQueueRow[]; meta: EditorialQueueMeta } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const canFilterCategory = hasPermission(user, 'category.manage');

  const load = useCallback(async () => {
    setError(null);
    const query = new URLSearchParams({ status, page: String(page), pageSize: String(PAGE_SIZE), sort: filters.sort });
    for (const key of ['q', 'categoryId', 'from', 'to'] as const) {
      if (filters[key].trim()) {
        query.set(key, filters[key].trim());
      }
    }
    try {
      setResult(
        await apiRequest<{ data: EditorialQueueRow[]; meta: EditorialQueueMeta }>(`/admin/editorial/submissions?${query}`, {
          raw: true,
        }),
      );
    } catch (err) {
      setError(err);
    }
  }, [status, filters, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when filters or page change
    void load();
  }, [load]);

  useEffect(() => {
    if (!canFilterCategory) {
      return;
    }
    apiRequest<{ data: Category[]; meta: PageMeta }>('/admin/categories?pageSize=99', { raw: true })
      .then((response) => setCategories(response.data))
      .catch(() => setCategories([]));
  }, [canFilterCategory]);

  const filtered = filters.q.trim() !== '' || filters.categoryId !== '' || filters.from !== '' || filters.to !== '';
  const pages = result ? Math.max(1, Math.ceil(result.meta.total / result.meta.pageSize)) : 1;
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={t('statusFilter')}>
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={status === value}
            className={cn(
              'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors',
              status === value
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-border bg-surface text-muted hover:text-foreground',
            )}
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
          >
            {t(`statuses.${value}`)}
            {result ? <span className="tabular-nums text-xs">{result.meta.counts[value] ?? 0}</span> : null}
          </button>
        ))}
      </div>

      <form
        className="mb-6 grid gap-4 rounded-lg border border-border bg-surface p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto] lg:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setFilters(draft);
        }}
      >
        <FormField id="queue-search" label={t('search')}>
          <Input
            id="queue-search"
            type="search"
            maxLength={80}
            value={draft.q}
            onChange={(event) => setDraft({ ...draft, q: event.target.value })}
          />
        </FormField>
        {canFilterCategory ? (
          <FormField id="queue-category" label={t('category')}>
            <FilterSelect
              id="queue-category"
              value={draft.categoryId}
              onValueChange={(categoryId) => setDraft({ ...draft, categoryId })}
              placeholder={t('allCategories')}
              options={categories.map((category) => ({ value: category.id, label: category.name }))}
            />
          </FormField>
        ) : null}
        <FormField id="queue-from" label={t('from')}>
          <FilterDate
            id="queue-from"
            value={draft.from}
            onChange={(from) => setDraft({ ...draft, from })}
            min="2018-01-01"
            max={new Date().toISOString().slice(0, 10)}
          />
        </FormField>
        <FormField id="queue-to" label={t('to')}>
          <FilterDate
            id="queue-to"
            value={draft.to}
            onChange={(to) => setDraft({ ...draft, to })}
            min="2018-01-01"
            max={new Date().toISOString().slice(0, 10)}
          />
        </FormField>
        <FormField id="queue-sort" label={t('sort')}>
          <FilterSelect
            id="queue-sort"
            value={draft.sort}
            onValueChange={(sort) => setDraft({ ...draft, sort: sort as Filters['sort'] })}
            placeholder={t('oldest')}
            showAllOption={false}
            options={[
              { value: 'oldest', label: t('oldest') },
              { value: 'newest', label: t('newest') },
            ]}
          />
        </FormField>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit" className="flex-1 lg:flex-none">
            {t('apply')}
          </Button>
          {filtered || filters.sort !== 'oldest' ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft(EMPTY);
                setFilters(EMPTY);
                setPage(1);
              }}
            >
              {t('clear')}
            </Button>
          ) : null}
        </div>
      </form>

      {error ? (
        <ErrorState message={messageFor(error)} onRetry={() => void load()} />
      ) : result === null ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : result.data.length === 0 ? (
        <EmptyState icon={Inbox} title={!filtered && status === 'active' ? t('emptyActive') : t('empty')} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{t('results', { total: result.meta.total })}</p>
          <ul className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
            {result.data.map((row) => (
              <li key={row.id} className="border-b border-border last:border-b-0">
                <Link
                  href={`/admin/editorial/${row.id}`}
                  className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-surface-muted/50"
                >
                  <Avatar name={row.author.displayName} src={row.author.avatarUrl} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-serif text-[1.0625rem] font-medium text-foreground">
                      {row.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[0.8125rem] text-muted">
                      {t('byAuthor', { name: row.author.displayName })} · @{row.author.username}
                      {row.category ? ` · ${row.category}` : ''}
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5">
                      <SubmissionStatusBadge status={row.status} />
                      {row.publication !== 'NOT_PUBLISHED' ? (
                        <Badge tone={row.publication === 'PUBLISHED' ? 'success' : 'neutral'} dot>
                          {editorial(`publication.${row.publication}`)}
                        </Badge>
                      ) : null}
                      <span className="text-xs text-muted">
                        {t('submissionN', { number: row.number })} · {t('version', { version: row.version })} ·{' '}
                        {t('words', { count: row.wordCount })} · {t('submitted', { date: date(row.submittedAt) })}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="mt-1 hidden size-4 shrink-0 text-subtle sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav className="mt-4 flex items-center justify-between gap-3" aria-label={t('pageOf', { page, pages })}>
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t('previous')}
              </Button>
              <span className="text-sm text-muted">{t('pageOf', { page, pages })}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                {t('next')}
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
