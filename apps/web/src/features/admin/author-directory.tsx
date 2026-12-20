'use client';

import { ChevronRight, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { AdminAuthorRow, AuthorStatus, PageMeta } from '@/lib/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { FilterDate } from '@/components/ui/filter-date';
import { FilterSelect } from '@/components/ui/filter-select';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { AUTHOR_STATUS_TONE } from '@/features/authors/author-status';

const STATUSES: AuthorStatus[] = ['DRAFT_ONLY', 'ACTIVE', 'SUSPENDED', 'INACTIVE'];
const PAGE_SIZE = 20;

type Filters = { q: string; status: string; joinedFrom: string; joinedTo: string };
const EMPTY: Filters = { q: '', status: '', joinedFrom: '', joinedTo: '' };

export function AuthorDirectory() {
  const t = useTranslations('adminAuthors');
  const creator = useTranslations('creator');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: AdminAuthorRow[]; meta: PageMeta } | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    for (const [key, value] of Object.entries(filters)) {
      if (value.trim()) {
        query.set(key, value.trim());
      }
    }
    try {
      setResult(
        await apiRequest<{ data: AdminAuthorRow[]; meta: PageMeta }>(`/admin/authors?${query}`, {
          raw: true,
        }),
      );
    } catch {
      setError(true);
    }
  }, [filters, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when filters or page change
    void load();
  }, [load]);

  const filtered = Object.values(filters).some((value) => value.trim());
  const pages = result ? Math.max(1, Math.ceil(result.meta.total / result.meta.pageSize)) : 1;

  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <form
        className="mb-6 grid gap-4 rounded-lg border border-border bg-surface p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setFilters(draft);
        }}
      >
        <FormField id="author-search" label={t('search')}>
          <Input
            id="author-search"
            type="search"
            placeholder={t('searchPlaceholder')}
            maxLength={80}
            value={draft.q}
            onChange={(event) => setDraft({ ...draft, q: event.target.value })}
          />
        </FormField>
        <FormField id="author-status" label={t('status')}>
          <FilterSelect
            id="author-status"
            value={draft.status}
            onValueChange={(status) => setDraft({ ...draft, status })}
            placeholder={t('anyStatus')}
            options={STATUSES.map((status) => ({
              value: status,
              label: creator(`statusLabels.${status}`),
            }))}
          />
        </FormField>
        <FormField id="joined-from" label={t('joinedFrom')}>
          <FilterDate
            id="joined-from"
            value={draft.joinedFrom}
            onChange={(joinedFrom) => setDraft({ ...draft, joinedFrom })}
            min="2018-01-01"
            max={new Date().toISOString().slice(0, 10)}
          />
        </FormField>
        <FormField id="joined-to" label={t('joinedTo')}>
          <FilterDate
            id="joined-to"
            value={draft.joinedTo}
            onChange={(joinedTo) => setDraft({ ...draft, joinedTo })}
            min="2018-01-01"
            max={new Date().toISOString().slice(0, 10)}
          />
        </FormField>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit" className="flex-1 lg:flex-none">
            {t('apply')}
          </Button>
          {filtered ? (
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
        <ErrorState message={messageFor(null)} onRetry={() => void load()} />
      ) : result === null ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : result.data.length === 0 ? (
        <EmptyState icon={UsersRound} title={filtered ? t('empty') : t('emptyAll')} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{t('results', { total: result.meta.total })}</p>
          <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
            <div className="hidden grid-cols-[minmax(0,2fr)_9rem_9rem_5rem_1.5rem] gap-4 border-b border-border bg-surface-muted/60 px-5 py-2.5 text-xs font-medium tracking-wide text-muted uppercase md:grid">
              <span>{t('colAuthor')}</span>
              <span>{t('colStatus')}</span>
              <span>{t('colJoined')}</span>
              <span>{t('colTopics')}</span>
              <span />
            </div>
            <ul>
              {result.data.map((row) => (
                <li key={row.id} className="border-b border-border last:border-b-0">
                  <Link
                    href={`/admin/authors/${row.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-surface-muted/50 md:grid-cols-[minmax(0,2fr)_9rem_9rem_5rem_1.5rem]"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar name={row.displayName} src={row.avatarUrl} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">{row.displayName}</span>
                        <span className="block truncate text-[0.8125rem] text-muted">@{row.username}</span>
                      </span>
                    </span>
                    <span className="justify-self-end md:justify-self-start">
                      <Badge tone={AUTHOR_STATUS_TONE[row.status]} dot>
                        {creator(`statusLabels.${row.status}`)}
                      </Badge>
                    </span>
                    <span className="text-[0.8125rem] text-muted md:text-sm md:text-foreground">
                      {format.dateTime(new Date(row.onboardedAt), { dateStyle: 'medium' })}
                    </span>
                    <span className="hidden text-sm text-foreground md:block">{row.topicCount}</span>
                    <ChevronRight className="hidden size-4 text-subtle md:block" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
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
