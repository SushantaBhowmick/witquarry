'use client';

import { Check, PenLine, UserRound } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link, useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { AuthorOnboardingContext, Topic, UsernameCheck } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DateSelect } from '@/components/ui/date-select';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { AVATAR_MAX_BYTES, PhotoUploader, discardUpload } from '@/features/media/photo-uploader';
import { TopicPicker } from '@/features/topics/topic-picker';

const MAX_TOPICS = 5;
const BIO_MAX = 280;
const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type UsernameState = { status: 'idle' | 'checking' } | { status: 'done'; check: UsernameCheck };

/** An uploaded photo stays staged (unattached) until onboarding succeeds. */
type PhotoChoice = { kind: 'none' } | { kind: 'account' } | { kind: 'upload'; assetId: string; url: string };

function normalizeUsername(value: string): string {
  return value.normalize('NFKC').trim().replace(/^@/, '').toLowerCase();
}

function localToday(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function isValidBirthDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    year >= 1900 &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    value <= localToday()
  );
}

export function BecomeAuthor() {
  const t = useTranslations('becomeAuthor');
  const terms = useTranslations('creatorTerms');
  const session = useAuth();
  const router = useRouter();
  const messageFor = useApiErrorMessage();

  const [context, setContext] = useState<AuthorOnboardingContext | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  // Held in component state only; never written to browser storage.
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [bio, setBio] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [photo, setPhoto] = useState<PhotoChoice>({ kind: 'none' });
  const [usernameState, setUsernameState] = useState<UsernameState>({ status: 'idle' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const choosePhoto = (next: PhotoChoice) => {
    if (photo.kind === 'upload' && !(next.kind === 'upload' && next.assetId === photo.assetId)) {
      discardUpload(photo.assetId);
    }
    setPhoto(next);
  };
  const clearError = (field: string) =>
    setErrors((current) => (current[field] ? { ...current, [field]: '' } : current));

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const [ctx, catalog] = await Promise.all([
        apiRequest<AuthorOnboardingContext>('/authors/onboarding'),
        apiRequest<Topic[]>('/topics'),
      ]);
      setContext(ctx);
      setTopics(catalog);
      setDisplayName((value) => value || ctx.displayName);
      setUsername((value) => value || ctx.username);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  const normalized = normalizeUsername(username);
  const formatOk =
    normalized.length >= 3 && normalized.length <= 30 && USERNAME_PATTERN.test(normalized);

  useEffect(() => {
    if (!formatOk) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the handle is not checkable
      setUsernameState({ status: 'idle' });
      return;
    }
    setUsernameState({ status: 'checking' });
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiRequest<UsernameCheck>(
        `/authors/username-availability?username=${encodeURIComponent(normalized)}`,
        { signal: controller.signal },
      )
        .then((check) => setUsernameState({ status: 'done', check }))
        .catch(() => setUsernameState({ status: 'idle' }));
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [formatOk, normalized]);

  const accountPhotoUrl = session.user?.avatarUrl ?? null;
  const photoUrl =
    photo.kind === 'upload' ? photo.url : photo.kind === 'account' ? accountPhotoUrl : null;
  const suggested = useMemo(() => new Set(context?.suggestedTopicIds ?? []), [context]);
  const usernameMessage = (() => {
    if (!username.trim()) {
      return undefined;
    }
    if (!formatOk) {
      return { tone: 'error' as const, text: t('usernameInvalid') };
    }
    if (usernameState.status === 'checking') {
      return { tone: 'muted' as const, text: t('usernameChecking') };
    }
    if (usernameState.status === 'done') {
      const { check } = usernameState;
      if (check.available) {
        return { tone: 'success' as const, text: t('usernameAvailable', { username: check.username }) };
      }
      const key =
        check.reason === 'reserved'
          ? 'usernameReserved'
          : check.reason === 'taken'
            ? 'usernameTaken'
            : 'usernameInvalid';
      return { tone: 'error' as const, text: t(key, { username: check.username }) };
    }
    return undefined;
  })();

  function validateStepOne(): boolean {
    const next: Record<string, string> = {};
    const name = displayName.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 80) {
      next.displayName = t('displayNameInvalid');
    }
    if (!formatOk || (usernameState.status === 'done' && !usernameState.check.available)) {
      next.username = usernameMessage?.text ?? t('usernameInvalid');
    }
    if (!isValidBirthDate(dateOfBirth)) {
      next.dateOfBirth = t('dateOfBirthInvalid');
    }
    if (bio.trim().length > BIO_MAX) {
      next.bio = t('bioTooLong', { max: BIO_MAX });
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit() {
    if (!context) {
      return;
    }
    if (!accepted) {
      setErrors({ accept: t('acceptRequired') });
      return;
    }
    setPending(true);
    setFormError(null);
    try {
      await apiRequest('/authors/onboarding', {
        method: 'POST',
        body: {
          displayName: displayName.trim(),
          username: normalized,
          dateOfBirth,
          ...(bio.trim() ? { bio: bio.trim() } : {}),
          topicIds,
          ...(photo.kind === 'upload' ? { avatarAssetId: photo.assetId } : {}),
          ...(photo.kind === 'account' ? { useAccountPhoto: true } : {}),
          termsVersion: context.termsVersion,
          acceptTerms: true,
        },
        csrf: true,
      });
      setDateOfBirth('');
      await session.refresh();
      toast.success(t('success'));
      router.replace('/creator');
    } catch (error) {
      const code = isApiError(error) ? error.code : '';
      if (code.startsWith('USERNAME_')) {
        setStep(1);
        setErrors({ username: messageFor(error) });
      } else if (code === 'DATE_OF_BIRTH_INVALID') {
        setStep(1);
        setErrors({ dateOfBirth: t('dateOfBirthInvalid') });
      } else if (code === 'MEDIA_UNAVAILABLE' || code === 'NO_ACCOUNT_PHOTO') {
        setStep(1);
        choosePhoto({ kind: 'none' });
        setErrors({ photo: messageFor(error) });
      } else if (code === 'AUTHOR_PROFILE_EXISTS') {
        setContext({ ...context, hasProfile: true });
      } else {
        setFormError(messageFor(error));
      }
    } finally {
      setPending(false);
    }
  }

  if (loadError) {
    return <ErrorState message={messageFor(null)} onRetry={() => void load()} />;
  }
  if (!context) {
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }
  if (context.hasProfile) {
    return (
      <EmptyState
        icon={PenLine}
        title={t('existingTitle')}
        description={t('existingBody')}
        action={
          <Button asChild>
            <Link href="/creator">{t('openWorkspace')}</Link>
          </Button>
        }
      />
    );
  }

  const sections = terms.raw('sections') as Array<{ title: string; body: string }>;

  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <ol className="mb-6 flex items-center gap-3" aria-label={t('stepLabel', { current: step, total: 2 })}>
        {[t('stepProfile'), t('stepTopics')].map((label, index) => {
          const number = index + 1;
          const current = number === step;
          const done = number < step;
          return (
            <li key={label} className="flex items-center gap-3" aria-current={current ? 'step' : undefined}>
              {index > 0 ? <span aria-hidden className="h-px w-8 bg-border-strong sm:w-14" /> : null}
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-full text-xs font-semibold',
                  current && 'bg-primary text-white',
                  done && 'bg-primary-soft text-primary',
                  !current && !done && 'border border-border-strong text-muted',
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : number}
              </span>
              <span className={cn('text-sm', current ? 'font-medium text-foreground' : 'text-muted')}>
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="rounded-lg border border-border bg-surface shadow-xs">
        {step === 1 ? (
          <form
            className="grid gap-8 p-5 md:p-6 lg:grid-cols-[minmax(0,1fr)_15rem]"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (validateStepOne()) {
                setStep(2);
              }
            }}
          >
            <div className="max-w-xl space-y-5">
              <FormField id="displayName" label={t('displayName')} hint={t('displayNameHint')} error={errors.displayName}>
                <Input
                  id="displayName"
                  autoComplete="name"
                  maxLength={80}
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    clearError('displayName');
                  }}
                />
              </FormField>
              <div>
                <FormField id="username" label={t('username')} hint={t('usernameHint')} error={errors.username}>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-subtle">@</span>
                    <Input
                      id="username"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={31}
                      className="pl-8"
                      value={username}
                      onChange={(event) => {
                        setUsername(event.target.value);
                        clearError('username');
                      }}
                    />
                  </div>
                </FormField>
                {usernameMessage && !errors.username ? (
                  <p
                    className={cn(
                      'mt-1.5 text-[0.8125rem]',
                      usernameMessage.tone === 'success' && 'text-success',
                      usernameMessage.tone === 'error' && 'text-error',
                      usernameMessage.tone === 'muted' && 'text-muted',
                    )}
                    aria-live="polite"
                  >
                    {usernameMessage.text}
                  </p>
                ) : null}
              </div>
              <FormField id="dateOfBirth" label={t('dateOfBirth')} hint={t('dateOfBirthHint')} error={errors.dateOfBirth}>
                <DateSelect
                  id="dateOfBirth"
                  value={dateOfBirth}
                  minYear={1900}
                  maxYear={Number(localToday().slice(0, 4))}
                  labels={{ day: t('dobDay'), month: t('dobMonth'), year: t('dobYear') }}
                  onChange={(value) => {
                    setDateOfBirth(value);
                    clearError('dateOfBirth');
                  }}
                />
              </FormField>
              <FormField
                id="bio"
                label={`${t('bio')} (${t('bioOptional')})`}
                hint={t('bioHint', { count: bio.trim().length, max: BIO_MAX })}
                error={errors.bio}
              >
                <Textarea
                  id="bio"
                  rows={3}
                  maxLength={BIO_MAX + 20}
                  value={bio}
                  onChange={(event) => {
                    setBio(event.target.value);
                    clearError('bio');
                  }}
                />
              </FormField>
              <section aria-labelledby="author-photo-title" className="space-y-2">
                <div>
                  <h2 id="author-photo-title" className="text-sm font-medium text-foreground">
                    {t('photoTitle')} <span className="font-normal text-muted">({t('bioOptional')})</span>
                  </h2>
                  <p className="mt-0.5 text-[0.8125rem] text-muted">{t('photoHint')}</p>
                </div>
                <PhotoUploader
                  name={displayName.trim() || '?'}
                  currentUrl={photoUrl}
                  purpose="AUTHOR_AVATAR"
                  maxBytes={AVATAR_MAX_BYTES}
                  onUploaded={(media) => {
                    choosePhoto({ kind: 'upload', assetId: media.id, url: media.url });
                    clearError('photo');
                  }}
                  onRemove={() => choosePhoto({ kind: 'none' })}
                  extra={
                    accountPhotoUrl && photo.kind !== 'account' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          choosePhoto({ kind: 'account' });
                          clearError('photo');
                        }}
                      >
                        <UserRound aria-hidden />
                        {t('useAccountPhoto')}
                      </Button>
                    ) : null
                  }
                />
                {errors.photo ? (
                  <p role="alert" className="text-[0.8125rem] text-error">
                    {errors.photo}
                  </p>
                ) : null}
              </section>
            </div>
            <aside className="flex flex-col items-center gap-3 rounded-md border border-border bg-surface-muted/50 p-5 text-center lg:self-start">
              <Avatar name={displayName.trim() || '?'} src={photoUrl} size="xl" />
              <div className="min-w-0">
                <p className="truncate font-serif text-lg text-foreground">{displayName.trim() || t('displayName')}</p>
                <p className="truncate text-sm text-muted">@{normalized || 'username'}</p>
              </div>
            </aside>
            <div className="flex justify-end border-t border-border pt-5 lg:col-span-2">
              <Button type="submit">{t('continue')}</Button>
            </div>
          </form>
        ) : (
          <div className="space-y-8 p-5 md:p-6">
            <section>
              <h2 className="text-base font-semibold text-foreground">{t('topicsTitle')}</h2>
              <p className="mt-0.5 text-sm text-muted">{t('topicsBody', { max: MAX_TOPICS })}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-[0.8125rem] text-muted">
                  {context.suggestionSource === 'reading' ? t('suggestionsReading') : t('suggestionsDefault')}
                </p>
                {suggested.size > 0 ? (
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => setTopicIds(context.suggestedTopicIds.slice(0, MAX_TOPICS))}
                  >
                    {t('useSuggestions')}
                  </Button>
                ) : null}
              </div>
              <div className="mt-4">
                <TopicPicker
                  topics={topics}
                  selected={topicIds}
                  onChange={setTopicIds}
                  max={MAX_TOPICS}
                  suggested={suggested}
                  label={t('topicsTitle')}
                  disabled={pending}
                  compact
                />
              </div>
            </section>

            <section aria-labelledby="guidelines-title">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="guidelines-title" className="text-base font-semibold text-foreground">
                  {t('guidelinesTitle')}
                </h2>
                <span className="text-xs text-muted">{t('guidelinesVersion', { version: context.termsVersion })}</span>
              </div>
              <div
                tabIndex={0}
                className="mt-3 max-h-72 space-y-4 overflow-y-auto rounded-md border border-border bg-surface-muted/40 p-4 focus-visible:shadow-[var(--focus)] focus-visible:outline-none"
              >
                {sections.map((section, index) => (
                  <div key={section.title}>
                    <h3 className="text-sm font-semibold text-foreground">
                      {index + 1}. {section.title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-muted">{section.body}</p>
                  </div>
                ))}
              </div>
              <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
                  checked={accepted}
                  aria-describedby={errors.accept ? 'accept-error' : undefined}
                  onChange={(event) => {
                    setAccepted(event.target.checked);
                    setErrors({});
                  }}
                />
                <span>{t('accept', { version: context.termsVersion })}</span>
              </label>
              {errors.accept ? (
                <p id="accept-error" role="alert" className="mt-1.5 text-[0.8125rem] text-error">
                  {errors.accept}
                </p>
              ) : null}
              <p className="mt-3 text-[0.8125rem] text-muted">{t('draftOnlyNote')}</p>
            </section>

            {formError ? <Alert tone="error">{formError}</Alert> : null}

            <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
              <Button variant="secondary" disabled={pending} onClick={() => setStep(1)}>
                {t('back')}
              </Button>
              <Button loading={pending} onClick={() => void submit()}>
                {t('submit')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
