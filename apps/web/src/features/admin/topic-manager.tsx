'use client';

import { Pencil, Plus, Search, Shapes } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { AdminTopic } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { FilterSelect } from '@/components/ui/filter-select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { TOPIC_ICONS, TopicIcon } from '@/features/topics/topic-icon';

type Draft = {
  slug: string;
  name: string;
  description: string;
  icon: string;
  displayOrder: string;
  isActive: boolean;
  showInOnboarding: boolean;
  isDefault: boolean;
};

const NEW_TOPIC: Draft = {
  slug: '',
  name: '',
  description: '',
  icon: 'hash',
  displayOrder: '0',
  isActive: true,
  showInOnboarding: true,
  isDefault: false,
};

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type VisibilityFilter = '' | 'active' | 'inactive';

export function TopicManager() {
  const t = useTranslations('adminTopics');
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const [topics, setTopics] = useState<AdminTopic[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState<VisibilityFilter>('');

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      setTopics(await apiRequest<AdminTopic[]>('/admin/topics'));
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  function open(topic: AdminTopic | null) {
    setFormError(null);
    setEditing({
      id: topic?.id ?? null,
      draft: topic
        ? {
            slug: topic.slug,
            name: topic.name,
            description: topic.description,
            icon: topic.icon,
            displayOrder: String(topic.displayOrder),
            isActive: topic.isActive,
            showInOnboarding: topic.showInOnboarding,
            isDefault: topic.isDefault,
          }
        : {
            ...NEW_TOPIC,
            displayOrder: String(Math.max(0, ...(topics ?? []).map((item) => item.displayOrder)) + 10),
          },
    });
  }

  async function save() {
    if (!editing) {
      return;
    }
    const { id, draft } = editing;
    const body = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      icon: draft.icon,
      displayOrder: Number(draft.displayOrder),
      isActive: draft.isActive,
      showInOnboarding: draft.showInOnboarding,
      isDefault: draft.isDefault,
      ...(id ? {} : { slug: draft.slug.trim() }),
    };
    setPending('form');
    setFormError(null);
    try {
      await apiRequest(id ? `/admin/topics/${id}` : '/admin/topics', {
        method: id ? 'PATCH' : 'POST',
        body,
        csrf: true,
      });
      toast.success(id ? t('saved') : t('created'));
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  async function toggleActive(topic: AdminTopic) {
    setPending(topic.id);
    try {
      await apiRequest(`/admin/topics/${topic.id}`, {
        method: 'PATCH',
        body: { isActive: !topic.isActive },
        csrf: true,
      });
      toast.success(t('saved'));
      await load();
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  const draft = editing?.draft;
  const order = Number(draft?.displayOrder);
  const draftValid =
    !!draft &&
    draft.name.trim().length >= 2 &&
    Number.isInteger(order) &&
    order >= 0 &&
    order <= 9999 &&
    (editing?.id !== null || SLUG_PATTERN.test(draft.slug.trim()));
  const update = (patch: Partial<Draft>) =>
    setEditing((current) => (current ? { ...current, draft: { ...current.draft, ...patch } } : current));

  const filteredTopics = useMemo(() => {
    if (!topics) {
      return null;
    }
    const needle = search.trim().toLowerCase();
    return topics.filter((topic) => {
      if (visibility === 'active' && !topic.isActive) {
        return false;
      }
      if (visibility === 'inactive' && topic.isActive) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return topic.name.toLowerCase().includes(needle) || topic.slug.toLowerCase().includes(needle);
    });
  }, [topics, search, visibility]);

  const filtersActive = search.trim() !== '' || visibility !== '';

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button size="sm" onClick={() => open(null)} disabled={!topics}>
            <Plus aria-hidden />
            {t('create')}
          </Button>
        }
      />

      {loadError ? (
        <ErrorState message={messageFor(null)} onRetry={() => void load()} />
      ) : topics === null ? (
        <div className="space-y-2" aria-busy>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : topics.length === 0 ? (
        <EmptyState icon={Shapes} title={t('empty')} />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle"
                aria-hidden
              />
              <Input
                id="topic-search"
                type="search"
                aria-label={t('search')}
                placeholder={t('searchPlaceholder')}
                maxLength={80}
                className="pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <FilterSelect
              id="topic-visibility"
              value={visibility}
              onValueChange={(next) => setVisibility(next as VisibilityFilter)}
              placeholder={t('anyVisibility')}
              aria-label={t('visibility')}
              className="sm:w-48"
              options={[
                { value: 'active', label: t('active') },
                { value: 'inactive', label: t('disabled') },
              ]}
            />
            {filtersActive ? (
              <Button
                type="button"
                variant="ghost"
                className="sm:shrink-0"
                onClick={() => {
                  setSearch('');
                  setVisibility('');
                }}
              >
                {t('clear')}
              </Button>
            ) : null}
          </div>
          {filteredTopics?.length === 0 ? (
            <EmptyState icon={Shapes} title={t('emptyFiltered')} />
          ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
          <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_4rem_9rem_10rem] gap-4 border-b border-border bg-surface-muted/60 px-5 py-2.5 text-xs font-medium tracking-wide text-muted uppercase lg:grid">
            <span>{t('colTopic')}</span>
            <span>{t('colFlags')}</span>
            <span>{t('colOrder')}</span>
            <span>{t('colUsage')}</span>
            <span />
          </div>
          <ul>
            {(filteredTopics ?? topics).map((topic) => (
              <li
                key={topic.id}
                className={cn(
                  'grid gap-x-4 gap-y-3 border-b border-border px-5 py-3.5 last:border-b-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_4rem_9rem_10rem] lg:items-center',
                  !topic.isActive && 'bg-surface-muted/40',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-md',
                      topic.isActive ? 'bg-primary-soft text-primary' : 'bg-surface-muted text-subtle',
                    )}
                  >
                    <TopicIcon icon={topic.icon} className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{topic.name}</p>
                    <p className="truncate font-mono text-xs text-muted">{topic.slug}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={topic.isActive ? 'success' : 'neutral'} dot>
                    {topic.isActive ? t('active') : t('disabled')}
                  </Badge>
                  {topic.showInOnboarding ? <Badge tone="primary">{t('onboarding')}</Badge> : null}
                  {topic.isDefault ? <Badge tone="warning">{t('default')}</Badge> : null}
                </div>
                <p className="text-sm text-foreground">
                  <span className="text-muted lg:hidden">{t('colOrder')}: </span>
                  {topic.displayOrder}
                </p>
                <p className="text-sm text-muted">
                  {t('usage', { readers: topic.usage.readers, authors: topic.usage.authors })}
                </p>
                <div className="flex gap-2 lg:justify-end">
                  <Button variant="ghost" size="sm" onClick={() => open(topic)}>
                    <Pencil aria-hidden />
                    {t('edit')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={pending === topic.id}
                    disabled={pending !== null && pending !== topic.id}
                    onClick={() => void toggleActive(topic)}
                  >
                    {topic.isActive ? t('disable') : t('enable')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
          )}
        </>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        title={editing?.id ? t('editTitle') : t('createTitle')}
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
            {editing?.id ? null : (
              <FormField id="topic-slug" label={t('slug')} hint={t('slugHint')}>
                <Input
                  id="topic-slug"
                  maxLength={64}
                  className="font-mono"
                  value={draft.slug}
                  onChange={(event) => update({ slug: event.target.value.toLowerCase() })}
                />
              </FormField>
            )}
            <FormField id="topic-name" label={t('name')}>
              <Input id="topic-name" maxLength={80} value={draft.name} onChange={(event) => update({ name: event.target.value })} />
            </FormField>
            <FormField id="topic-description" label={t('description')}>
              <Textarea
                id="topic-description"
                rows={2}
                maxLength={280}
                value={draft.description}
                onChange={(event) => update({ description: event.target.value })}
              />
            </FormField>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-foreground">{t('icon')}</legend>
              <div className="flex flex-wrap gap-1.5">
                {Object.keys(TOPIC_ICONS).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={key}
                    aria-pressed={draft.icon === key}
                    onClick={() => update({ icon: key })}
                    className={cn(
                      'grid size-9 place-items-center rounded-md border transition-colors focus-visible:shadow-[var(--focus)] focus-visible:outline-none',
                      draft.icon === key
                        ? 'border-primary bg-primary text-white'
                        : 'border-border text-muted hover:border-border-strong hover:text-foreground',
                    )}
                  >
                    <TopicIcon icon={key} className="size-4" />
                  </button>
                ))}
              </div>
            </fieldset>
            <FormField id="topic-order" label={t('order')} hint={t('orderHint')}>
              <Input
                id="topic-order"
                type="number"
                min={0}
                max={9999}
                className="max-w-32"
                value={draft.displayOrder}
                onChange={(event) => update({ displayOrder: event.target.value })}
              />
            </FormField>
            <div className="divide-y divide-border rounded-md border border-border">
              {(
                [
                  ['isActive', t('isActive'), t('isActiveHint')],
                  ['showInOnboarding', t('showInOnboarding'), undefined],
                  ['isDefault', t('isDefault'), t('isDefaultHint')],
                ] as const
              ).map(([key, label, hint]) => (
                <div key={key} className="flex items-start justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <Label htmlFor={`topic-${key}`}>{label}</Label>
                    {hint ? (
                      <p id={`topic-${key}-hint`} className="mt-0.5 text-[0.8125rem] text-muted">
                        {hint}
                      </p>
                    ) : null}
                  </div>
                  <Switch
                    id={`topic-${key}`}
                    aria-describedby={hint ? `topic-${key}-hint` : undefined}
                    checked={draft[key]}
                    onCheckedChange={(checked) => update({ [key]: checked })}
                  />
                </div>
              ))}
            </div>
            {formError ? <Alert tone="error">{formError}</Alert> : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
