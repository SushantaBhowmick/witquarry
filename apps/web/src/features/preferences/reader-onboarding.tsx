'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { ReaderPreferences, Topic } from '@/lib/api/types';
import { splitLocalePath } from '@/lib/auth/landing';
import { sanitizeReturnTo } from '@/lib/auth/return-to';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { TopicPicker } from '@/features/topics/topic-picker';

const RECOMMENDED_MIN = 3;

export function ReaderOnboarding() {
  const t = useTranslations('onboarding');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const messageFor = useApiErrorMessage();
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [max, setMax] = useState(5);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'save' | 'skip' | null>(null);

  const leave = useCallback(() => {
    const target = splitLocalePath(sanitizeReturnTo(params.get('returnTo'), locale));
    router.replace(target.pathname, { locale: target.locale });
  }, [locale, params, router]);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const [catalog, preferences] = await Promise.all([
        apiRequest<Topic[]>('/topics?onboarding=true'),
        apiRequest<ReaderPreferences>('/me/preferences'),
      ]);
      if (preferences.onboardingStatus !== 'PENDING') {
        leave();
        return;
      }
      setMax(preferences.maxInterests);
      setTopics(catalog);
    } catch {
      setLoadError(true);
    }
  }, [leave]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  async function finish(topicIds: string[], mode: 'save' | 'skip') {
    setPending(mode);
    setError(null);
    try {
      await apiRequest('/me/preferences/onboarding', {
        method: 'POST',
        body: { topicIds },
        csrf: true,
      });
      if (mode === 'save') {
        toast.success(t('saved'));
      }
      leave();
    } catch (err) {
      setError(messageFor(err));
      setPending(null);
    }
  }

  return (
    <div className="page-shell py-10 md:py-14">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs font-semibold tracking-[0.12em] text-accent uppercase">{t('eyebrow')}</p>
        <h1 className="mt-2 font-serif text-[2rem] leading-tight text-foreground md:text-[2.5rem]">
          {t('title')}
        </h1>
        <p className="mt-3 max-w-2xl text-[0.9375rem] leading-7 text-muted">{t('body', { max })}</p>

        <div className="mt-8">
          {loadError ? (
            <ErrorState message={t('loadError')} onRetry={() => void load()} />
          ) : topics === null ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
              {Array.from({ length: 9 }, (_, index) => (
                <Skeleton key={index} className="h-[104px] w-full" />
              ))}
            </div>
          ) : (
            <TopicPicker
              topics={topics}
              selected={selected}
              onChange={(next) => {
                setSelected(next);
                setError(null);
              }}
              max={max}
              label={t('title')}
              disabled={pending !== null}
            />
          )}
        </div>

        {error ? (
          <Alert tone="error" className="mt-6">
            {error}
          </Alert>
        ) : null}

        <div className="sticky bottom-0 -mx-4 mt-8 border-t border-border bg-canvas/95 px-4 py-4 backdrop-blur-sm sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[0.8125rem] text-muted">
              {selected.length > 0 && selected.length < RECOMMENDED_MIN
                ? t('recommend')
                : t('changeLater')}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="ghost"
                disabled={topics === null || pending === 'save'}
                loading={pending === 'skip'}
                onClick={() => void finish([], 'skip')}
              >
                {t('skip')}
              </Button>
              <Button
                disabled={selected.length === 0 || pending === 'skip'}
                loading={pending === 'save'}
                onClick={() => void finish(selected, 'save')}
              >
                {t('continue')}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
