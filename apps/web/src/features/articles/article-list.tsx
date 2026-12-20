'use client';

import { Archive, ArchiveRestore, Eye, FileText, ImageIcon, Pencil, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { ARTICLE_BUCKETS, type ArticleBucket, type ArticleListMeta, type ArticleSummary } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { ArticleStatusBadges } from '@/features/editorial/status-badges';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FilterSelect } from '@/components/ui/filter-select';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { useAuthorProfile } from '@/features/authors/use-author-profile';
import { Pager } from '@/features/admin/taxonomy-controls';

const PAGE_SIZE = 12;

type Sort = 'updated' | 'created' | 'title';

/** Archiving is refused while an article is in review, approved or live. */
function canArchive(article: ArticleSummary): boolean {
  return (
    article.publication !== 'PUBLISHED' &&
    article.workflowState !== 'IN_REVIEW' &&
    article.workflowState !== 'APPROVED'
  );
}

export function ArticleList() {
  const t = useTranslations('articles');
  const editor = useTranslations('articleEditor');
  const common = useTranslations('common');
  const errors = useTranslations('errors');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const { author } = useAuthorProfile();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ArticleBucket>('all');
  const [sort, setSort] = useState<Sort>('updated');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: ArticleSummary[]; meta: ArticleListMeta } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [archiving, setArchiving] = useState<ArticleSummary | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const latestRequest = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoadError(false);
    const query = new URLSearchParams({ status, sort, page: String(page), pageSize: String(PAGE_SIZE) });
    if (q) {
      query.set('q', q);
    }
    try {
      const next = await apiRequest<{ data: ArticleSummary[]; meta: ArticleListMeta }>(`/creator/articles?${query}`, {
        raw: true,
      });
      if (request === latestRequest.current) {
        setResult(next);
      }
    } catch {
      if (request === latestRequest.current) {
        setLoadError(true);
      }
    }
  }, [q, status, sort, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when filters or page change
    void load();
  }, [load]);

  async function setArchived(article: ArticleSummary, archived: boolean) {
    setPending(article.id);
    try {
      await apiRequest(`/creator/articles/${article.id}/${archived ? 'archive' : 'restore'}`, {
        method: 'POST',
        body: {},
        csrf: true,
      });
      toast.success(archived ? t('archived') : t('restored'));
      setArchiving(null);
      await load();
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  const canWrite = author?.status === 'DRAFT_ONLY' || author?.status === 'ACTIVE';
  const pages = result ? Math.max(1, Math.ceil(result.meta.total / result.meta.pageSize)) : 1;
  const filtered = Boolean(q);

  if (author !== undefined && !canWrite) {
    const code =
      author === null ? 'AUTHOR_PROFILE_REQUIRED' : author.status === 'SUSPENDED' ? 'AUTHOR_SUSPENDED' : 'AUTHOR_NOT_EDITABLE';
    return (
      <div>
        <PageHeader title={t('title')} />
        <ErrorState message={errors(code)} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button asChild size="sm">
            <Link href="/creator/articles/new">
              <Plus aria-hidden />
              {t('create')}
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={t('statusFilter')}>
        {ARTICLE_BUCKETS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={status === value}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors',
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
            {result ? (
              <span className="tabular-nums text-xs">{result.meta.counts[value]}</span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input
            type="search"
            aria-label={t('search')}
            placeholder={t('search')}
            maxLength={80}
            className="pl-10"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <FilterSelect
          aria-label={t('sortLabel')}
          className="sm:w-48"
          value={sort}
          onValueChange={(next) => {
            setSort(next as Sort);
            setPage(1);
          }}
          placeholder={t('sort.updated')}
          showAllOption={false}
          options={[
            { value: 'updated', label: t('sort.updated') },
            { value: 'created', label: t('sort.created') },
            { value: 'title', label: t('sort.title') },
          ]}
        />
      </div>

      {loadError ? (
        <ErrorState message={messageFor(null)} onRetry={() => void load()} />
      ) : result === null ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : result.data.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={
            filtered
              ? t('emptyFiltered')
              : status === 'archived'
                ? t('emptyArchived')
                : status === 'all'
                  ? t('emptyTitle')
                  : t('emptyBucket')
          }
          description={filtered || status !== 'all' ? undefined : t('emptyBody')}
          action={
            filtered || status !== 'all' ? undefined : (
              <Button asChild>
                <Link href="/creator/articles/new">
                  <Plus aria-hidden />
                  {t('create')}
                </Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {t('results', { total: result.meta.total })}
          </p>
          <ul className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
            {result.data.map((article) => (
              <li
                key={article.id}
                className="flex flex-col gap-3 border-b border-border p-4 last:border-b-0 sm:flex-row sm:items-center"
              >
                <div className="grid aspect-[16/9] w-full shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-muted sm:w-32">
                  {article.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies
                    <img src={article.coverUrl} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <ImageIcon className="size-5 text-subtle" aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-lg leading-snug text-foreground">
                    {article.title || editor('untitled')}
                  </p>
                  {article.subtitle ? <p className="truncate text-sm text-muted">{article.subtitle}</p> : null}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <ArticleStatusBadges
                      state={article.workflowState}
                      publication={article.publication}
                      hasUnpublishedChanges={article.hasUnpublishedChanges}
                      archived={article.archivedAt !== null}
                    />
                    <span>{editor(`contentTypes.${article.contentType}`)}</span>
                    <span>{editor('words', { count: article.wordCount })}</span>
                    <span>
                      {t('updated', {
                        date: format.dateTime(new Date(article.updatedAt), { dateStyle: 'medium', timeStyle: 'short' }),
                      })}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {article.archivedAt ? null : (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={`/creator/articles/${article.id}`}>
                        <Pencil aria-hidden />
                        {t('edit')}
                      </Link>
                    </Button>
                  )}
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/creator/articles/${article.id}/preview`}>
                      <Eye aria-hidden />
                      {t('preview')}
                    </Link>
                  </Button>
                  {article.archivedAt ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={pending === article.id}
                      disabled={pending !== null && pending !== article.id}
                      onClick={() => void setArchived(article, false)}
                    >
                      <ArchiveRestore aria-hidden />
                      {t('restore')}
                    </Button>
                  ) : canArchive(article) ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pending !== null}
                      onClick={() => setArchiving(article)}
                    >
                      <Archive aria-hidden />
                      {t('archive')}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            pages={pages}
            onPage={setPage}
            labels={{ pageOf: t('pageOf', { page, pages }), previous: t('previous'), next: t('next') }}
          />
        </>
      )}

      <Dialog
        open={archiving !== null}
        onOpenChange={(open) => !open && pending === null && setArchiving(null)}
        title={t('archiveTitle')}
        description={t('archiveBody')}
        confirmLabel={t('archive')}
        cancelLabel={common('cancel')}
        keepOpen
        loading={archiving !== null && pending === archiving.id}
        onConfirm={() => archiving && void setArchived(archiving, true)}
      />
    </div>
  );
}
