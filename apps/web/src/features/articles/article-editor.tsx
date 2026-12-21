'use client';

import type { JSONContent } from '@tiptap/react';
import {
  ArrowLeft,
  CloudOff,
  Eye,
  History,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  RotateCw,
  Save,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { ArticleDetail, EditorialSummary, RevisionCheckpoint, RevisionSummary } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { useAuthorProfile } from '@/features/authors/use-author-profile';
import {
  ARTICLE_TEXT_LIMITS,
  countWords,
  draftPayload,
  emptyForm,
  formFromDetail,
  formIssues,
  hasIssues,
  readingMinutes,
  type ArticleForm,
} from './article-form';
import { ArticleSettings, type TaxonomyOptions } from './article-settings';
import { RichTextEditor } from './editor/rich-text-editor';
import { canSubmit, EditorialNotice, SubmitButton, SubmitDialog } from './editorial-panel';
import { RevisionHistory } from './revision-history';
import { useDraftAutosave, type SaveStatus } from './use-draft-autosave';

type Loaded = { detail: ArticleDetail | null };

const NEW_ARTICLE_EDITORIAL: EditorialSummary = {
  state: 'DRAFT',
  submission: null,
  publication: {
    status: 'NOT_PUBLISHED',
    firstPublishedAt: null,
    publishedAt: null,
    publishedVersion: null,
    slugLocked: false,
    hasUnpublishedChanges: false,
  },
};

/** Loads the author and (for existing articles) the draft, then hands off to the workspace. */
export function ArticleEditor({ articleId }: { articleId?: string }) {
  const t = useTranslations('articleEditor');
  const creator = useTranslations('creator');
  const messageFor = useApiErrorMessage();
  const { author, error: authorError, reload } = useAuthorProfile();
  const [loaded, setLoaded] = useState<Loaded | null>(articleId ? null : { detail: null });
  const [loadError, setLoadError] = useState<unknown>(null);

  const load = useCallback(async () => {
    if (!articleId) {
      return;
    }
    setLoadError(null);
    try {
      setLoaded({ detail: await apiRequest<ArticleDetail>(`/creator/articles/${articleId}`) });
    } catch (err) {
      setLoadError(err);
    }
  }, [articleId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  if (authorError) {
    return <StudioMessage><ErrorState message={messageFor(null)} onRetry={() => void reload()} /></StudioMessage>;
  }
  if (author === null) {
    return (
      <StudioMessage>
        <EmptyState
          icon={PenLine}
          title={creator('noProfileTitle')}
          description={creator('noProfileBody')}
          action={
            <Button asChild>
              <Link href="/me/become-author">{creator('becomeAuthor')}</Link>
            </Button>
          }
        />
      </StudioMessage>
    );
  }
  if (author && (author.status === 'SUSPENDED' || author.status === 'INACTIVE')) {
    return (
      <StudioMessage>
        <Alert tone={author.status === 'SUSPENDED' ? 'error' : 'warning'} title={t('unavailableTitle')}>
          <p>{creator(`statusHint.${author.status}`)}</p>
        </Alert>
      </StudioMessage>
    );
  }
  if (loadError) {
    return (
      <StudioMessage>
        <ErrorState message={messageFor(loadError)} onRetry={() => void load()} />
      </StudioMessage>
    );
  }
  if (author === undefined || loaded === null) {
    return (
      <div className="mx-auto max-w-[var(--prose-max)] space-y-4 px-4 py-12" aria-busy>
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  return <ArticleWorkspace detail={loaded.detail} />;
}

function StudioMessage({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-2xl px-4 py-12">{children}</div>;
}

function ArticleWorkspace({ detail }: { detail: ArticleDetail | null }) {
  const t = useTranslations('articleEditor');
  const format = useFormatter();
  const locale = useLocale();
  const messageFor = useApiErrorMessage();

  const [form, setForm] = useState<ArticleForm>(() => (detail ? formFromDetail(detail) : emptyForm()));
  const formRef = useRef(form);
  const textRef = useRef('');
  const [editorKey, setEditorKey] = useState(0);
  const [articleId, setArticleId] = useState<string | null>(detail?.id ?? null);
  const [archived, setArchived] = useState(Boolean(detail?.archivedAt));
  const [wordCount, setWordCount] = useState(detail?.draft.wordCount ?? 0);
  const [latestVersion, setLatestVersion] = useState<number | null>(detail?.latestRevision?.version ?? null);
  const [changedSinceRevision, setChangedSinceRevision] = useState(detail?.changedSinceRevision ?? false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [options, setOptions] = useState<TaxonomyOptions | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [busy, setBusy] = useState<'save' | 'reload' | 'overwrite' | 'unarchive' | null>(null);
  const [editorial, setEditorial] = useState<EditorialSummary>(detail?.editorial ?? NEW_ARTICLE_EDITORIAL);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [pendingLeaveHref, setPendingLeaveHref] = useState<string | null>(null);
  const editorialRef = useRef(editorial);
  useEffect(() => {
    editorialRef.current = editorial;
  }, [editorial]);

  const refreshEditorial = useCallback(async () => {
    if (!articleId) {
      return;
    }
    try {
      setEditorial((await apiRequest<ArticleDetail>(`/creator/articles/${articleId}`)).editorial);
    } catch {
      // The notice catches up on the next load.
    }
  }, [articleId]);

  const issues = formIssues(form);
  const autosave = useDraftAutosave(
    {
      articleId: detail?.id ?? null,
      lockVersion: detail?.draft.lockVersion ?? 0,
      savedAt: detail?.draft.updatedAt ?? null,
    },
    {
      build: () => (hasIssues(formIssues(formRef.current)) ? null : draftPayload(formRef.current)),
      onCreated: (created) => {
        setArticleId(created.id);
        setLatestVersion(null);
        setChangedSinceRevision(created.changedSinceRevision);
        window.history.replaceState(null, '', `/${locale}/creator/articles/${created.id}`);
      },
      onSaved: (result) => {
        setChangedSinceRevision(result.changedSinceRevision);
        // The first edit after approval withdraws it on the server; show that straight away.
        if (editorialRef.current.state === 'APPROVED' || editorialRef.current.publication.status === 'PUBLISHED') {
          void refreshEditorial();
        }
      },
    },
  );
  const { status, markChanged, isDirty } = autosave;

  // A save refused because the article went into review elsewhere: show why editing stopped.
  const saveErrorCode = isApiError(autosave.error) ? autosave.error.code : null;
  useEffect(() => {
    if (saveErrorCode === 'ARTICLE_IN_REVIEW') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- server state changed outside this tab
      void refreshEditorial();
    }
  }, [saveErrorCode, refreshEditorial]);

  const loadOptions = useCallback(async () => {
    setOptionsFailed(false);
    try {
      setOptions(await apiRequest<TaxonomyOptions>('/creator/taxonomy'));
    } catch {
      setOptionsFailed(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load and layout preference
    void loadOptions();
    setSettingsOpen(window.matchMedia('(min-width: 1280px)').matches);
  }, [loadOptions]);

  useEffect(() => {
    if (status === 'conflict') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- surface the conflict as soon as it's detected
      setConflictOpen(true);
    }
  }, [status]);

  const update = useCallback(
    (patch: Partial<ArticleForm>) => {
      const next = { ...formRef.current, ...patch };
      formRef.current = next;
      setForm(next);
      markChanged();
    },
    [markChanged],
  );

  const onContent = useCallback(
    (content: JSONContent, text: string) => {
      textRef.current = text;
      setWordCount(countWords(text));
      update({ content });
    },
    [update],
  );

  function adopt(next: ArticleDetail) {
    autosave.adopt(next);
    const nextForm = formFromDetail(next);
    formRef.current = nextForm;
    setForm(nextForm);
    setEditorKey((key) => key + 1);
    setWordCount(next.draft.wordCount);
    setLatestVersion(next.latestRevision?.version ?? null);
    setChangedSinceRevision(next.changedSinceRevision);
    setArchived(Boolean(next.archivedAt));
    setEditorial(next.editorial);
  }

  async function saveVersion() {
    setBusy('save');
    try {
      const result = await autosave.runVersioned((id, lockVersion) =>
        apiRequest<RevisionCheckpoint>(`/creator/articles/${id}/revisions`, {
          method: 'POST',
          body: { lockVersion },
          csrf: true,
        }),
      );
      if (result) {
        setLatestVersion(result.revision.version);
        setChangedSinceRevision(false);
        const version = result.revision.version;
        toast.success(
          !result.created
            ? t('versionUnchanged', { version })
            : result.pruned.length > 0
              ? t('versionSavedPruned', { version, pruned: result.pruned.join(', '), limit: result.limit })
              : t('versionSaved', { version }),
        );
      }
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  async function restoreRevision(revision: RevisionSummary): Promise<boolean> {
    try {
      const restored = await autosave.runVersioned((id, lockVersion) =>
        apiRequest<ArticleDetail>(`/creator/articles/${id}/revisions/${revision.id}/restore`, {
          method: 'POST',
          body: { lockVersion },
          csrf: true,
        }),
      );
      if (!restored) {
        return false;
      }
      adopt(restored);
      toast.success(t('restored', { version: revision.version }));
      return true;
    } catch (err) {
      toast.error(messageFor(err));
      return false;
    }
  }

  async function loadLatest() {
    if (!articleId) {
      return;
    }
    setBusy('reload');
    try {
      adopt(await apiRequest<ArticleDetail>(`/creator/articles/${articleId}`));
      setConflictOpen(false);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  async function keepMine() {
    setBusy('overwrite');
    const ok = await autosave.overwrite();
    setBusy(null);
    if (ok) {
      setConflictOpen(false);
      toast.success(t('conflictKept'));
    } else if (autosave.isConflicted()) {
      toast.error(t('conflictAgain'));
    }
  }

  async function copyMine() {
    try {
      await navigator.clipboard.writeText([formRef.current.title, formRef.current.subtitle, textRef.current].filter(Boolean).join('\n\n'));
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyFailed'));
    }
  }

  async function unarchive() {
    if (!articleId) {
      return;
    }
    setBusy('unarchive');
    try {
      await apiRequest(`/creator/articles/${articleId}/restore`, { method: 'POST', body: {}, csrf: true });
      adopt(await apiRequest<ArticleDetail>(`/creator/articles/${articleId}`));
      toast.success(t('unarchived'));
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  const saveVersionRef = useRef(saveVersion);
  useEffect(() => {
    saveVersionRef.current = saveVersion;
  });

  // Manual save shortcut and a guard for in-app links while work is unsaved.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!archived && editorial.state !== 'IN_REVIEW') {
          void saveVersionRef.current();
        }
      }
    };
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.target === '_blank' ||
        anchor.closest('.ProseMirror') ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        !isDirty()
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingLeaveHref(anchor.href);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick, true);
    };
  }, [archived, editorial.state, isDirty]);

  const disabled = archived || editorial.state === 'IN_REVIEW';
  const minutes = readingMinutes(wordCount);

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-surface/95 px-3 backdrop-blur-sm md:px-5">
        <Button asChild variant="ghost" size="sm" className="shrink-0 px-2">
          <Link href="/creator/articles">
            <ArrowLeft aria-hidden />
            <span className="hidden sm:inline">{t('backToArticles')}</span>
          </Link>
        </Button>
        <SaveIndicator
          status={status}
          savedAt={autosave.savedAt}
          message={autosave.error ? messageFor(autosave.error) : null}
          onRetry={() => void autosave.flush()}
          onResolve={() => setConflictOpen(true)}
          onFix={() => setSettingsOpen(true)}
          formatTime={(value) => format.dateTime(new Date(value), { timeStyle: 'short' })}
        />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {articleId ? (
            <>
              <Button asChild variant="ghost" size="sm" className="px-2">
                <Link href={`/creator/articles/${articleId}/preview`} target="_blank" rel="noopener">
                  <Eye aria-hidden />
                  <span className="hidden md:inline">{t('preview')}</span>
                </Link>
              </Button>
              <Button type="button" variant="ghost" size="sm" className="px-2" onClick={() => setHistoryOpen(true)}>
                <History aria-hidden />
                <span className="hidden md:inline">{t('history')}</span>
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            size="sm"
            loading={busy === 'save'}
            disabled={disabled || status === 'idle' || status === 'conflict'}
            title={t('saveVersionHint')}
            onClick={() => void saveVersion()}
          >
            <Save aria-hidden />
            <span className="hidden sm:inline">{t('saveVersion')}</span>
          </Button>
          {articleId && !archived && canSubmit(editorial) ? (
            <SubmitButton
              disabled={status === 'conflict' || status === 'invalid'}
              onClick={() => setSubmitOpen(true)}
            />
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={settingsOpen ? t('hideSettings') : t('showSettings')}
            aria-expanded={settingsOpen}
            aria-controls="article-settings"
            onClick={() => setSettingsOpen((open) => !open)}
          >
            {settingsOpen ? <PanelRightClose aria-hidden /> : <PanelRightOpen aria-hidden />}
          </Button>
        </div>
      </header>

      <div className="flex">
        <main id="main" className="min-w-0 flex-1 px-4 pt-8 pb-24 md:px-8">
          <div className="mx-auto max-w-[var(--prose-max)]">
            {archived ? (
              <Alert tone="warning" title={t('archivedTitle')} className="mb-6">
                <p>{t('archivedBody')}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  loading={busy === 'unarchive'}
                  onClick={() => void unarchive()}
                >
                  {t('unarchive')}
                </Button>
              </Alert>
            ) : null}
            {articleId ? (
              <EditorialNotice articleId={articleId} editorial={editorial} archived={archived} onChange={setEditorial} />
            ) : null}
            <AutoTextarea
              aria-label={t('titleLabel')}
              placeholder={t('titlePlaceholder')}
              className="font-serif text-[2.125rem] leading-tight font-medium tracking-tight md:text-[2.625rem]"
              maxLength={ARTICLE_TEXT_LIMITS.title}
              disabled={disabled}
              value={form.title}
              onChange={(title) => update({ title })}
            />
            <AutoTextarea
              aria-label={t('subtitleLabel')}
              placeholder={t('subtitlePlaceholder')}
              className="mt-3 text-[1.1875rem] leading-relaxed text-muted"
              maxLength={ARTICLE_TEXT_LIMITS.subtitle}
              disabled={disabled}
              value={form.subtitle}
              onChange={(subtitle) => update({ subtitle })}
            />
            <p className="mt-4 text-[0.8125rem] text-muted" aria-live="polite">
              {t('words', { count: wordCount })} · {t('readingTime', { minutes })}
              {latestVersion ? ` · ${t('versionLabel', { version: latestVersion })}` : ''}
              {latestVersion && changedSinceRevision ? ` ${t('changedSinceVersion')}` : ''}
            </p>
            <div className="mt-6">
              <RichTextEditor key={editorKey} initialContent={form.content} disabled={disabled} onChange={onContent} />
            </div>
          </div>
        </main>

        {settingsOpen ? (
          <aside
            id="article-settings"
            aria-label={t('settings')}
            className="fixed inset-x-0 top-14 bottom-0 z-20 overflow-y-auto border-l border-border bg-surface shadow-lg sm:left-auto sm:w-[24rem] xl:sticky xl:bottom-auto xl:z-0 xl:shrink-0 xl:h-[calc(100dvh-3.5rem)] xl:shadow-none"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h2 className="text-sm font-semibold text-foreground">{t('settings')}</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('hideSettings')}
                onClick={() => setSettingsOpen(false)}
              >
                <PanelRightClose aria-hidden />
              </Button>
            </div>
            {optionsFailed ? (
              <div className="px-5 pt-4">
                <Alert tone="error">
                  <p>{t('optionsFailed')}</p>
                  <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => void loadOptions()}>
                    {t('retry')}
                  </Button>
                </Alert>
              </div>
            ) : null}
            <ArticleSettings
              form={form}
              options={options}
              issues={issues}
              disabled={disabled}
              slugLocked={editorial.publication.slugLocked}
              onChange={update}
            />
          </aside>
        ) : null}
      </div>

      {articleId ? (
        <RevisionHistory
          articleId={articleId}
          open={historyOpen}
          disabled={disabled}
          onOpenChange={setHistoryOpen}
          onRestore={restoreRevision}
        />
      ) : null}

      <SubmitDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        runVersioned={autosave.runVersioned}
        onSubmitted={(next) => {
          setEditorial(next.editorial);
          setLatestVersion(next.latestRevision?.version ?? null);
          setChangedSinceRevision(next.changedSinceRevision);
        }}
      />

      <Dialog
        open={conflictOpen}
        onOpenChange={(open) => busy === null && setConflictOpen(open)}
        title={t('conflictTitle')}
        description={t('conflictBody')}
        cancelLabel={t('decideLater')}
      >
        <div className="mt-5 space-y-2">
          <Button type="button" className="w-full" loading={busy === 'overwrite'} disabled={busy !== null} onClick={() => void keepMine()}>
            {t('keepMine')}
          </Button>
          <Button type="button" variant="secondary" className="w-full" loading={busy === 'reload'} disabled={busy !== null} onClick={() => void loadLatest()}>
            {t('loadLatest')}
          </Button>
          <Button type="button" variant="ghost" className="w-full" disabled={busy !== null} onClick={() => void copyMine()}>
            {t('copyMine')}
          </Button>
          <p className="pt-1 text-[0.8125rem] text-muted">{t('conflictHint')}</p>
        </div>
      </Dialog>

      <Dialog
        open={pendingLeaveHref !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLeaveHref(null);
        }}
        title={t('leaveTitle')}
        description={t('leaveConfirm')}
        cancelLabel={t('cancel')}
        confirmLabel={t('leaveAction')}
        danger
        onConfirm={() => {
          if (pendingLeaveHref) {
            window.location.assign(pendingLeaveHref);
          }
        }}
      />
    </div>
  );
}

function SaveIndicator({
  status,
  savedAt,
  message,
  onRetry,
  onResolve,
  onFix,
  formatTime,
}: {
  status: SaveStatus;
  savedAt: string | null;
  message: string | null;
  onRetry: () => void;
  onResolve: () => void;
  onFix: () => void;
  formatTime: (value: string) => string;
}) {
  const t = useTranslations('articleEditor');
  const savedLabel = savedAt ? t('lastSaved', { time: formatTime(savedAt) }) : null;
  const tone: Record<SaveStatus, string> = {
    idle: 'text-subtle',
    unsaved: 'text-muted',
    saving: 'text-muted',
    saved: 'text-success',
    offline: 'text-warning',
    failed: 'text-error',
    conflict: 'text-error',
    invalid: 'text-warning',
  };
  return (
    <div className="flex min-w-0 items-center gap-2 text-[0.8125rem]" role="status" aria-live="polite">
      <span className={cn('flex min-w-0 items-center gap-1.5 truncate', tone[status])}>
        {status === 'offline' ? <CloudOff className="size-3.5 shrink-0" aria-hidden /> : null}
        {status === 'failed' || status === 'conflict' || status === 'invalid' ? (
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
        ) : null}
        <span className="truncate" title={message ?? undefined}>
          {t(`status.${status}`)}
          {status === 'failed' && message ? `: ${message}` : ''}
        </span>
      </span>
      {savedLabel && status !== 'saved' && status !== 'idle' ? (
        <span className="hidden truncate text-subtle lg:inline">· {savedLabel}</span>
      ) : null}
      {status === 'saved' && savedLabel ? <span className="hidden truncate text-subtle sm:inline">{savedLabel}</span> : null}
      {status === 'failed' || status === 'offline' ? (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={onRetry}>
          <RotateCw aria-hidden />
          {t('retry')}
        </Button>
      ) : null}
      {status === 'conflict' ? (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={onResolve}>
          {t('resolve')}
        </Button>
      ) : null}
      {status === 'invalid' ? (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={onFix}>
          {t('review')}
        </Button>
      ) : null}
    </div>
  );
}

/** Borderless, auto-growing single-paragraph field for the title and subtitle. */
function AutoTextarea({
  value,
  onChange,
  className,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const fit = () => {
      element.style.height = 'auto';
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    // Line wrapping changes once the serif web font loads and whenever the column resizes.
    void document.fonts?.ready.then(fit);
    const observer = new ResizeObserver(fit);
    observer.observe(element.parentElement ?? element);
    return () => observer.disconnect();
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={cn(
        'block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-foreground outline-none placeholder:text-subtle/80 disabled:opacity-70',
        className,
      )}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, ' '))}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
        }
      }}
      {...props}
    />
  );
}
