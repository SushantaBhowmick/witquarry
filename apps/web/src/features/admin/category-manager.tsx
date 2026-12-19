'use client';

import { FolderTree, ImageIcon, Pencil, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { Category, CategoryDetail, PageMeta } from '@/lib/api/types';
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
import { Textarea } from '@/components/ui/textarea';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { CATEGORY_IMAGE_MAX_BYTES, PhotoUploader } from '@/features/media/photo-uploader';
import { Pager, TaxonomyToolbar, useTaxonomyQuery } from './taxonomy-controls';

const PAGE_SIZE = 20;
const DESCRIPTION_MAX = 500;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Draft = {
  name: string;
  slug: string;
  description: string;
  displayOrder: string;
  isActive: boolean;
  /** undefined = unchanged, null = remove, string = newly uploaded asset. */
  imageAssetId: string | null | undefined;
  imageUrl: string | null;
};

type Editing = { category: Category | null; draft: Draft };

function slugPreview(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
}

export function CategoryManager() {
  const t = useTranslations('adminCategories');
  const common = useTranslations('common');
  const media = useTranslations('media');
  const errors = useTranslations('errors');
  const format = useFormatter();
  const messageFor = useApiErrorMessage();
  const query = useTaxonomyQuery(PAGE_SIZE);
  const [result, setResult] = useState<{ data: Category[]; meta: PageMeta } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [history, setHistory] = useState<CategoryDetail['history'] | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [confirmDisable, setConfirmDisable] = useState<Category | null>(null);
  const { queryString } = query;

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      setResult(
        await apiRequest<{ data: Category[]; meta: PageMeta }>(`/admin/categories?${queryString}`, { raw: true }),
      );
    } catch {
      setLoadError(true);
    }
  }, [queryString]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when filters or page change
    void load();
  }, [load]);

  function open(category: Category | null) {
    setFormError(null);
    setHistory(null);
    const nextOrder = Math.max(0, ...(result?.data ?? []).map((item) => item.displayOrder)) + 10;
    setEditing({
      category,
      draft: {
        name: category?.name ?? '',
        slug: category?.slug ?? '',
        description: category?.description ?? '',
        displayOrder: String(category?.displayOrder ?? Math.min(nextOrder, 9999)),
        isActive: category?.isActive ?? true,
        imageAssetId: undefined,
        imageUrl: category?.imageUrl ?? null,
      },
    });
    if (category) {
      apiRequest<CategoryDetail>(`/admin/categories/${category.id}`)
        .then((detail) => setHistory(detail.history))
        .catch(() => setHistory([]));
    }
  }

  const update = (patch: Partial<Draft>) =>
    setEditing((current) => (current ? { ...current, draft: { ...current.draft, ...patch } } : current));

  async function save() {
    if (!editing) {
      return;
    }
    const { category, draft } = editing;
    const imageChanged = category ? draft.imageAssetId !== undefined : Boolean(draft.imageAssetId);
    const body = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      displayOrder: Number(draft.displayOrder),
      isActive: draft.isActive,
      ...(imageChanged ? { imageAssetId: draft.imageAssetId } : {}),
      ...(!category && draft.slug.trim() ? { slug: draft.slug.trim() } : {}),
    };
    setPending('form');
    setFormError(null);
    try {
      await apiRequest(category ? `/admin/categories/${category.id}` : '/admin/categories', {
        method: category ? 'PATCH' : 'POST',
        body,
        csrf: true,
      });
      toast.success(category ? t('saved') : t('created'));
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  async function setActive(category: Category, isActive: boolean) {
    setPending(category.id);
    try {
      await apiRequest(`/admin/categories/${category.id}`, { method: 'PATCH', body: { isActive }, csrf: true });
      toast.success(isActive ? t('enabled') : t('disabledToast'));
      setConfirmDisable(null);
      await load();
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  const draft = editing?.draft;
  const order = Number(draft?.displayOrder);
  const slug = draft ? draft.slug.trim() || slugPreview(draft.name) : '';
  const draftValid =
    !!draft &&
    draft.name.trim().length >= 2 &&
    draft.description.trim().length <= DESCRIPTION_MAX &&
    Number.isInteger(order) &&
    order >= 0 &&
    order <= 9999 &&
    (editing?.category !== null || SLUG_PATTERN.test(slug));
  const pages = result ? Math.max(1, Math.ceil(result.meta.total / result.meta.pageSize)) : 1;
  const actionLabel = (action: string) => {
    const key = `actions.${action.replaceAll('.', '_')}`;
    return t.has(key) ? t(key) : action;
  };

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
        idPrefix="category"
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
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : result.data.length === 0 ? (
        <EmptyState
          icon={FolderTree}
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
            <div className="hidden grid-cols-[minmax(0,2fr)_7rem_4rem_8rem_12rem] gap-4 border-b border-border bg-surface-muted/60 px-5 py-2.5 text-xs font-medium tracking-wide text-muted uppercase lg:grid">
              <span>{t('colCategory')}</span>
              <span>{t('colStatus')}</span>
              <span>{t('colOrder')}</span>
              <span>{t('colUpdated')}</span>
              <span />
            </div>
            <ul>
              {result.data.map((category) => (
                <li
                  key={category.id}
                  className={cn(
                    'grid gap-x-4 gap-y-3 border-b border-border px-5 py-3.5 last:border-b-0 lg:grid-cols-[minmax(0,2fr)_7rem_4rem_8rem_12rem] lg:items-center',
                    !category.isActive && 'bg-surface-muted/40',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-muted text-subtle">
                      {category.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies, which the image optimizer can't forward
                        <img src={category.imageUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <ImageIcon className="size-4" aria-hidden />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{category.name}</p>
                      <p className="truncate font-mono text-xs text-muted">{category.slug}</p>
                    </div>
                  </div>
                  <div>
                    <Badge tone={category.isActive ? 'success' : 'neutral'} dot>
                      {category.isActive ? t('active') : t('disabled')}
                    </Badge>
                  </div>
                  <p className="text-sm text-foreground">
                    <span className="text-muted lg:hidden">{t('colOrder')}: </span>
                    {category.displayOrder}
                  </p>
                  <p className="text-sm text-muted">
                    {format.dateTime(new Date(category.updatedAt), { dateStyle: 'medium' })}
                  </p>
                  <div className="flex gap-2 lg:justify-end">
                    <Button variant="ghost" size="sm" onClick={() => open(category)}>
                      <Pencil aria-hidden />
                      {t('edit')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={pending === category.id}
                      disabled={pending !== null && pending !== category.id}
                      onClick={() =>
                        category.isActive ? setConfirmDisable(category) : void setActive(category, true)
                      }
                    >
                      {category.isActive ? t('disable') : t('enable')}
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
        open={confirmDisable !== null}
        onOpenChange={(next) => !next && pending === null && setConfirmDisable(null)}
        title={t('disableTitle')}
        description={t('disableBody')}
        confirmLabel={t('disable')}
        cancelLabel={common('cancel')}
        danger
        keepOpen
        loading={confirmDisable !== null && pending === confirmDisable.id}
        onConfirm={() => confirmDisable && void setActive(confirmDisable, false)}
      />

      <Dialog
        open={editing !== null}
        onOpenChange={(next) => !next && pending !== 'form' && setEditing(null)}
        title={editing?.category ? t('editTitle') : t('createTitle')}
        confirmLabel={t('save')}
        cancelLabel={common('cancel')}
        keepOpen
        size="lg"
        loading={pending === 'form'}
        confirmDisabled={!draftValid}
        onConfirm={() => void save()}
      >
        {draft ? (
          <div className="mt-5 space-y-4">
            <FormField id="category-name" label={t('name')}>
              <Input
                id="category-name"
                maxLength={80}
                value={draft.name}
                onChange={(event) => update({ name: event.target.value })}
              />
            </FormField>
            {editing?.category ? (
              <FormField id="category-slug" label={t('slug')} hint={t('slugLocked')}>
                <Input id="category-slug" className="font-mono" value={editing.category.slug} disabled readOnly />
              </FormField>
            ) : (
              <FormField
                id="category-slug"
                label={t('slug')}
                hint={t('slugHint')}
                error={draft.slug.trim() && !SLUG_PATTERN.test(draft.slug.trim()) ? errors('CATEGORY_SLUG_INVALID') : undefined}
              >
                <Input
                  id="category-slug"
                  maxLength={64}
                  className="font-mono"
                  placeholder={slugPreview(draft.name) || 'category-slug'}
                  value={draft.slug}
                  onChange={(event) => update({ slug: event.target.value.toLowerCase() })}
                />
              </FormField>
            )}
            <FormField
              id="category-description"
              label={t('description')}
              hint={t('descriptionHint', { count: draft.description.trim().length, max: DESCRIPTION_MAX })}
            >
              <Textarea
                id="category-description"
                rows={3}
                maxLength={DESCRIPTION_MAX + 20}
                value={draft.description}
                onChange={(event) => update({ description: event.target.value })}
              />
            </FormField>
            <FormField id="category-order" label={t('order')} hint={t('orderHint')}>
              <Input
                id="category-order"
                type="number"
                min={0}
                max={9999}
                className="max-w-32"
                value={draft.displayOrder}
                onChange={(event) => update({ displayOrder: event.target.value })}
              />
            </FormField>
            <div className="flex items-start justify-between gap-4 rounded-md border border-border px-4 py-3">
              <div className="min-w-0">
                <Label htmlFor="category-active">{t('isActive')}</Label>
                <p id="category-active-hint" className="mt-0.5 text-[0.8125rem] text-muted">
                  {t('isActiveHint')}
                </p>
              </div>
              <Switch
                id="category-active"
                aria-describedby="category-active-hint"
                checked={draft.isActive}
                onCheckedChange={(checked) => update({ isActive: checked })}
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">{t('image')}</p>
              <p className="text-[0.8125rem] text-muted">{t('imageHint')}</p>
              <PhotoUploader
                name={draft.name || '?'}
                currentUrl={draft.imageUrl}
                purpose="CATEGORY_IMAGE"
                maxBytes={CATEGORY_IMAGE_MAX_BYTES}
                variant="banner"
                disabled={pending === 'form'}
                removeBody={media('imageRemoveBody')}
                onUploaded={(media) => update({ imageAssetId: media.id, imageUrl: media.url })}
                onRemove={() => update({ imageAssetId: null, imageUrl: null })}
              />
            </div>
            {formError ? <Alert tone="error">{formError}</Alert> : null}
            {editing?.category ? (
              <section aria-labelledby="category-history" className="border-t border-border pt-4">
                <h3 id="category-history" className="text-sm font-semibold text-foreground">
                  {t('historyTitle')}
                </h3>
                {history === null ? (
                  <p className="mt-2 text-sm text-muted">{t('historyLoading')}</p>
                ) : history.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">{t('historyEmpty')}</p>
                ) : (
                  <ol className="mt-2 space-y-2">
                    {history.map((event) => (
                      <li key={event.id} className="text-sm">
                        <span className="font-medium text-foreground">{actionLabel(event.action)}</span>
                        <span className="text-muted">
                          {' · '}
                          {format.dateTime(new Date(event.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
                          {event.actorName ? ` · ${event.actorName}` : ''}
                        </span>
                        {event.fields ? (
                          <span className="block text-[0.8125rem] text-muted">
                            {t('fields', { fields: event.fields.split(',').join(', ') })}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
