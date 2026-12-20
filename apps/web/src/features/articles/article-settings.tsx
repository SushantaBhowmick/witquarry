'use client';

import { AlertTriangle, Plus, Trash2, Wand2 } from 'lucide-react';
import { useCallback, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { ARTICLE_CONTENT_TYPES, type ArticleContentType, type TaxonomyOption } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PhotoUploader } from '@/features/media/photo-uploader';
import { ARTICLE_IMAGE_MAX_BYTES, ARTICLE_TEXT_LIMITS, slugify, type ArticleForm, type formIssues } from './article-form';
import { TaxonomyMultiSelect } from './taxonomy-multiselect';

const NO_CATEGORY = 'none';

export type TaxonomyOptions = { categories: TaxonomyOption[]; topics: TaxonomyOption[] };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-b border-border px-5 py-5 last:border-b-0">
      <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  const length = value.trim().length;
  return (
    <span className={cn('text-xs tabular-nums', length > max ? 'text-error' : 'text-muted')}>
      {length}/{max}
    </span>
  );
}

export function ArticleSettings({
  form,
  options,
  issues,
  disabled,
  slugLocked = false,
  onChange,
}: {
  form: ArticleForm;
  options: TaxonomyOptions | null;
  issues: ReturnType<typeof formIssues>;
  disabled?: boolean;
  /** The public URL is permanent once an article has been published. */
  slugLocked?: boolean;
  onChange: (patch: Partial<ArticleForm>) => void;
}) {
  const t = useTranslations('articleEditor');
  const editorial = useTranslations('editorial');
  const searchTags = useCallback(
    (q: string) => apiRequest<TaxonomyOption[]>(`/creator/tags${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    [],
  );

  const categoryOptions = options?.categories ?? [];
  const staleCategory =
    form.category && !categoryOptions.some((option) => option.id === form.category?.id) ? form.category : null;
  const previewTitle = form.seoTitle.trim() || form.title.trim() || t('untitled');
  const previewDescription = form.seoDescription.trim() || form.subtitle.trim() || t('previewDescriptionEmpty');
  const suggestedSlug = slugify(form.title);

  function updateSource(key: string, patch: Partial<ArticleForm['sources'][number]>) {
    onChange({ sources: form.sources.map((source) => (source.key === key ? { ...source, ...patch } : source)) });
  }

  return (
    <div>
      <Section title={t('coverTitle')}>
        <PhotoUploader
          name={form.title || t('untitled')}
          currentUrl={form.coverUrl}
          purpose="ARTICLE_COVER"
          maxBytes={ARTICLE_IMAGE_MAX_BYTES}
          variant="banner"
          disabled={disabled}
          removeBody={t('coverRemoveBody')}
          onUploaded={(media) => onChange({ coverAssetId: media.id, coverUrl: media.url, coverAlt: '', coverCredit: '' })}
          onRemove={() => onChange({ coverAssetId: null, coverUrl: null, coverAlt: '', coverCredit: '' })}
        />
        {form.coverAssetId ? (
          <>
            <FormField id="cover-alt" label={t('imageAlt')} hint={t('imageAltHint')}>
              <Input
                id="cover-alt"
                maxLength={ARTICLE_TEXT_LIMITS.coverAlt}
                disabled={disabled}
                value={form.coverAlt}
                onChange={(event) => onChange({ coverAlt: event.target.value })}
              />
            </FormField>
            <FormField id="cover-credit" label={t('imageCredit')}>
              <Input
                id="cover-credit"
                maxLength={ARTICLE_TEXT_LIMITS.coverCredit}
                disabled={disabled}
                value={form.coverCredit}
                onChange={(event) => onChange({ coverCredit: event.target.value })}
              />
            </FormField>
          </>
        ) : null}
      </Section>

      <Section title={t('classificationTitle')}>
        <FormField id="content-type" label={t('contentType')}>
          <Select
            value={form.contentType}
            disabled={disabled}
            onValueChange={(value) => onChange({ contentType: value as ArticleContentType })}
          >
            <SelectTrigger id="content-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ARTICLE_CONTENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`contentTypes.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField id="category" label={t('category')}>
          <Select
            value={form.category?.id ?? NO_CATEGORY}
            disabled={disabled || !options}
            onValueChange={(value) => {
              const option = categoryOptions.find((item) => item.id === value);
              onChange({ category: option ? { ...option, isActive: true } : null });
            }}
          >
            <SelectTrigger id="category">
              <SelectValue placeholder={t('categoryNone')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CATEGORY}>{t('categoryNone')}</SelectItem>
              {staleCategory ? (
                <SelectItem value={staleCategory.id} disabled>
                  {staleCategory.name}
                </SelectItem>
              ) : null}
              {categoryOptions.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {staleCategory ? (
          <p className="flex items-start gap-1.5 text-[0.8125rem] text-warning">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {t('categoryDisabled')}
          </p>
        ) : null}

        <TaxonomyMultiSelect
          label={t('topics')}
          placeholder={t('topicsPlaceholder')}
          selected={form.topics}
          max={ARTICLE_TEXT_LIMITS.topics}
          options={options?.topics ?? []}
          disabled={disabled || !options}
          onChange={(topics) => onChange({ topics })}
        />
        <TaxonomyMultiSelect
          label={t('tags')}
          placeholder={t('tagsPlaceholder')}
          selected={form.tags}
          max={ARTICLE_TEXT_LIMITS.tags}
          search={searchTags}
          disabled={disabled}
          onChange={(tags) => onChange({ tags })}
        />
        {[...form.topics, ...form.tags].some((item) => !item.isActive) ? (
          <Alert tone="warning">{t('taxonomyDisabled')}</Alert>
        ) : null}
      </Section>

      <Section title={t('seoTitle')}>
        <FormField
          id="seo-title"
          label={t('seoTitleLabel')}
          action={<Counter value={form.seoTitle} max={ARTICLE_TEXT_LIMITS.seoTitle} />}
          hint={t('seoTitleHint')}
        >
          <Input
            id="seo-title"
            maxLength={ARTICLE_TEXT_LIMITS.seoTitle}
            disabled={disabled}
            value={form.seoTitle}
            onChange={(event) => onChange({ seoTitle: event.target.value })}
          />
        </FormField>
        <FormField
          id="seo-description"
          label={t('seoDescription')}
          action={<Counter value={form.seoDescription} max={ARTICLE_TEXT_LIMITS.seoDescription} />}
          hint={t('seoDescriptionHint')}
        >
          <Textarea
            id="seo-description"
            rows={3}
            className="min-h-20"
            maxLength={ARTICLE_TEXT_LIMITS.seoDescription}
            disabled={disabled}
            value={form.seoDescription}
            onChange={(event) => onChange({ seoDescription: event.target.value })}
          />
        </FormField>
        <FormField
          id="slug"
          label={t('slug')}
          action={<Counter value={form.slug} max={ARTICLE_TEXT_LIMITS.slug} />}
          hint={slugLocked ? editorial('slugLocked') : t('slugHint')}
          error={issues.slug ? t('slugInvalid') : undefined}
        >
          <Input
            id="slug"
            maxLength={ARTICLE_TEXT_LIMITS.slug}
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            readOnly={slugLocked}
            value={form.slug}
            onChange={(event) => onChange({ slug: event.target.value })}
            onBlur={() => {
              const normalized = slugify(form.slug);
              if (normalized && normalized !== form.slug) {
                onChange({ slug: normalized });
              }
            }}
          />
        </FormField>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || slugLocked || !suggestedSlug || suggestedSlug === form.slug}
          onClick={() => onChange({ slug: suggestedSlug })}
        >
          <Wand2 aria-hidden />
          {t('suggestSlug')}
        </Button>
        <p className="text-[0.8125rem] text-muted">{t('excerptNote')}</p>
        <div className="rounded-md border border-border bg-surface-muted/40 p-4" aria-label={t('searchPreview')}>
          <p className="text-xs font-medium text-muted">{t('searchPreview')}</p>
          <p className="mt-2 truncate text-xs text-success">
            {window.location.host} › {form.slug.trim() ? slugify(form.slug) || '…' : t('slugPending')}
          </p>
          <p className="mt-0.5 line-clamp-1 text-[1.0625rem] text-[#1a0dab]">{previewTitle}</p>
          <p className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-5 text-muted">{previewDescription}</p>
        </div>
      </Section>

      <Section title={t('sourcesTitle')}>
        <p className="text-[0.8125rem] text-muted">{t('sourcesHint')}</p>
        {form.sources.length === 0 ? <p className="text-sm text-subtle">{t('sourcesEmpty')}</p> : null}
        <ol className="space-y-4">
          {form.sources.map((source, index) => {
            const problems = issues.sources[source.key] ?? [];
            return (
              <li key={source.key} className="space-y-3 rounded-md border border-border p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted">{t('sourceNumber', { number: index + 1 })}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted hover:text-error"
                    aria-label={t('removeSource', { number: index + 1 })}
                    disabled={disabled}
                    onClick={() => onChange({ sources: form.sources.filter((other) => other.key !== source.key) })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <FormField
                  id={`source-title-${source.key}`}
                  label={t('sourceTitle')}
                  error={problems.includes('title') ? t('sourceTitleRequired') : undefined}
                >
                  <Input
                    id={`source-title-${source.key}`}
                    className="h-10"
                    maxLength={ARTICLE_TEXT_LIMITS.sourceTitle}
                    disabled={disabled}
                    value={source.title}
                    onChange={(event) => updateSource(source.key, { title: event.target.value })}
                  />
                </FormField>
                <FormField
                  id={`source-url-${source.key}`}
                  label={t('sourceUrl')}
                  error={problems.includes('url') ? t('sourceUrlInvalid') : undefined}
                >
                  <Input
                    id={`source-url-${source.key}`}
                    className="h-10"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    maxLength={ARTICLE_TEXT_LIMITS.sourceUrl}
                    disabled={disabled}
                    value={source.url}
                    onChange={(event) => updateSource(source.key, { url: event.target.value })}
                  />
                </FormField>
                <FormField id={`source-notes-${source.key}`} label={t('sourceNotes')} hint={t('sourceNotesHint')}>
                  <Textarea
                    id={`source-notes-${source.key}`}
                    rows={2}
                    className="min-h-16"
                    maxLength={ARTICLE_TEXT_LIMITS.sourceNotes}
                    disabled={disabled}
                    value={source.notes}
                    onChange={(event) => updateSource(source.key, { notes: event.target.value })}
                  />
                </FormField>
              </li>
            );
          })}
        </ol>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || form.sources.length >= ARTICLE_TEXT_LIMITS.sources}
          onClick={() =>
            onChange({ sources: [...form.sources, { key: crypto.randomUUID(), title: '', url: '', notes: '' }] })
          }
        >
          <Plus aria-hidden />
          {t('addSource')}
        </Button>
      </Section>
    </div>
  );
}
