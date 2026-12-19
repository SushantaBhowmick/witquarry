'use client';

import { Pencil, Plus, Tags } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { PageMeta, Tag } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { Pager, TaxonomyToolbar, useTaxonomyQuery } from './taxonomy-controls';

const PAGE_SIZE = 25;
const NAME_MAX = 60;

type Editing = { tag: Tag | null; name: string; isActive: boolean };

export function TagManager() {
  const t = useTranslations('adminTags');
  const common = useTranslations('common');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const query = useTaxonomyQuery(PAGE_SIZE);
  const [result, setResult] = useState<{ data: Tag[]; meta: PageMeta } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const { queryString } = query;

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      setResult(await apiRequest<{ data: Tag[]; meta: PageMeta }>(`/admin/tags?${queryString}`, { raw: true }));
    } catch {
      setLoadError(true);
    }
  }, [queryString]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when filters or page change
    void load();
  }, [load]);

  function open(tag: Tag | null) {
    setFormError(null);
    setEditing({ tag, name: tag?.name ?? '', isActive: tag?.isActive ?? true });
  }

  async function save() {
    if (!editing) {
      return;
    }
    const { tag, name, isActive } = editing;
    setPending('form');
    setFormError(null);
    try {
      await apiRequest(tag ? `/admin/tags/${tag.id}` : '/admin/tags', {
        method: tag ? 'PATCH' : 'POST',
        body: { name: name.trim().replace(/\s+/g, ' '), isActive },
        csrf: true,
      });
      toast.success(tag ? t('saved') : t('created'));
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  async function setActive(tag: Tag, isActive: boolean) {
    setPending(tag.id);
    try {
      await apiRequest(`/admin/tags/${tag.id}`, { method: 'PATCH', body: { isActive }, csrf: true });
      toast.success(isActive ? t('enabled') : t('disabledToast'));
      await load();
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  const nameLength = editing?.name.trim().length ?? 0;
  const draftValid = nameLength >= 2 && nameLength <= NAME_MAX;
  const pages = result ? Math.max(1, Math.ceil(result.meta.total / result.meta.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button size="sm" onClick={() => open(null)} disabled={!result}>
            <Plus aria-hidden />
            {t('create')}
          </Button>
        }
      />

      <TaxonomyToolbar
        idPrefix="tag"
        search={query.search}
        onSearch={query.setSearch}
        status={query.status}
        onStatus={query.setStatus}
        labels={{ search: t('searchPlaceholder'), anyStatus: t('anyStatus'), active: t('active'), disabled: t('disabled') }}
      />

      {loadError ? (
        <ErrorState message={messageFor(null)} onRetry={() => void load()} />
      ) : result === null ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : result.data.length === 0 ? (
        <EmptyState
          icon={Tags}
          title={query.filtered ? t('empty') : t('emptyAll')}
          action={
            query.filtered ? undefined : (
              <Button onClick={() => open(null)}>
                <Plus aria-hidden />
                {t('create')}
              </Button>
            )
          }
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {t('results', { total: result.meta.total })}
          </p>
          <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
            <div className="hidden grid-cols-[minmax(0,2fr)_7rem_8rem_12rem] gap-4 border-b border-border bg-surface-muted/60 px-5 py-2.5 text-xs font-medium tracking-wide text-muted uppercase md:grid">
              <span>{t('colTag')}</span>
              <span>{t('colStatus')}</span>
              <span>{t('colUpdated')}</span>
              <span />
            </div>
            <ul>
              {result.data.map((tag) => (
                <li
                  key={tag.id}
                  className={cn(
                    'grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-b border-border px-5 py-3 last:border-b-0 md:grid-cols-[minmax(0,2fr)_7rem_8rem_12rem] md:items-center',
                    !tag.isActive && 'bg-surface-muted/40',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{tag.name}</p>
                    <p className="truncate font-mono text-xs text-muted">{tag.slug}</p>
                  </div>
                  <div className="justify-self-end md:justify-self-start">
                    <Badge tone={tag.isActive ? 'success' : 'neutral'} dot>
                      {tag.isActive ? t('active') : t('disabled')}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted">{format.dateTime(new Date(tag.updatedAt), { dateStyle: 'medium' })}</p>
                  <div className="col-span-2 flex gap-2 md:col-span-1 md:justify-end">
                    <Button variant="ghost" size="sm" onClick={() => open(tag)}>
                      <Pencil aria-hidden />
                      {t('edit')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={pending === tag.id}
                      disabled={pending !== null && pending !== tag.id}
                      onClick={() => void setActive(tag, !tag.isActive)}
                    >
                      {tag.isActive ? t('disable') : t('enable')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <Pager
            page={query.page}
            pages={pages}
            onPage={query.setPage}
            labels={{ pageOf: t('pageOf', { page: query.page, pages }), previous: t('previous'), next: t('next') }}
          />
        </>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(next) => !next && pending !== 'form' && setEditing(null)}
        title={editing?.tag ? t('editTitle') : t('createTitle')}
        confirmLabel={t('save')}
        cancelLabel={common('cancel')}
        keepOpen
        loading={pending === 'form'}
        confirmDisabled={!draftValid}
        onConfirm={() => void save()}
      >
        {editing ? (
          <form
            className="mt-5 space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (draftValid && pending === null) {
                void save();
              }
            }}
          >
            <FormField id="tag-name" label={t('name')} hint={t('nameHint')}>
              <Input
                id="tag-name"
                maxLength={NAME_MAX + 10}
                autoComplete="off"
                value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })}
              />
            </FormField>
            <div className="flex items-start justify-between gap-4 rounded-md border border-border px-4 py-3">
              <div className="min-w-0">
                <Label htmlFor="tag-active">{t('isActive')}</Label>
                <p id="tag-active-hint" className="mt-0.5 text-[0.8125rem] text-muted">
                  {t('isActiveHint')}
                </p>
              </div>
              <Switch
                id="tag-active"
                aria-describedby="tag-active-hint"
                checked={editing.isActive}
                onCheckedChange={(checked) => setEditing({ ...editing, isActive: checked })}
              />
            </div>
            {formError ? <Alert tone="error">{formError}</Alert> : null}
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
