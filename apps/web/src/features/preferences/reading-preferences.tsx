'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { ReaderPreferences, Topic } from '@/lib/api/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { TopicPicker } from '@/features/topics/topic-picker';

export function ReadingPreferences() {
  const t = useTranslations('preferences');
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [preferences, setPreferences] = useState<ReaderPreferences | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [pending, setPending] = useState<'save' | 'reset' | 'toggle' | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const apply = useCallback((next: ReaderPreferences) => {
    setPreferences(next);
    setSelected(next.interests.map((topic) => topic.id));
  }, []);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const [catalog, current] = await Promise.all([
        apiRequest<Topic[]>('/topics'),
        apiRequest<ReaderPreferences>('/me/preferences'),
      ]);
      setTopics(catalog);
      apply(current);
    } catch {
      setLoadError(true);
    }
  }, [apply]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  async function run(
    kind: 'save' | 'reset' | 'toggle',
    request: () => Promise<ReaderPreferences>,
    message: string,
  ) {
    setPending(kind);
    try {
      apply(await request());
      toast.success(message);
    } catch (error) {
      toast.error(messageFor(error));
    } finally {
      setPending(null);
    }
  }

  const saved = preferences?.interests.map((topic) => topic.id).sort().join() ?? '';
  const dirty = [...selected].sort().join() !== saved;

  return (
    <>
      <SectionCard
        id="interests"
        title={t('title')}
        description={t('subtitle', { max: preferences?.maxInterests ?? 5 })}
        footer={
          preferences ? (
            <>
              <Button
                variant="ghost"
                disabled={preferences.interests.length === 0 || pending !== null}
                onClick={() => setResetOpen(true)}
              >
                {t('reset')}
              </Button>
              <Button
                disabled={!dirty || (pending !== null && pending !== 'save')}
                loading={pending === 'save'}
                onClick={() =>
                  void run(
                    'save',
                    () =>
                      apiRequest<ReaderPreferences>('/me/preferences/interests', {
                        method: 'PUT',
                        body: { topicIds: selected },
                        csrf: true,
                      }),
                    t('saved'),
                  )
                }
              >
                {t('save')}
              </Button>
            </>
          ) : undefined
        }
      >
        {loadError ? (
          <ErrorState message={messageFor(null)} onRetry={() => void load()} />
        ) : !topics || !preferences ? (
          <div className="space-y-3" aria-busy>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-6 rounded-md border border-border bg-surface-muted/50 px-4 py-3.5">
              <div className="min-w-0">
                <Label htmlFor="personalization">{t('personalization')}</Label>
                <p id="personalization-hint" className="mt-0.5 text-[0.8125rem] leading-5 text-muted">
                  {t('personalizationHint')}
                </p>
              </div>
              <Switch
                id="personalization"
                aria-describedby="personalization-hint"
                checked={preferences.personalizationEnabled}
                disabled={pending !== null}
                onCheckedChange={(enabled) =>
                  void run(
                    'toggle',
                    () =>
                      apiRequest<ReaderPreferences>('/me/preferences', {
                        method: 'PATCH',
                        body: { personalizationEnabled: enabled },
                        csrf: true,
                      }),
                    enabled ? t('personalizationOn') : t('personalizationOff'),
                  )
                }
              />
            </div>

            {preferences.usingDefaults ? (
              <Alert tone="info">
                {t('usingDefaults', {
                  topics: preferences.effectiveTopics.map((topic) => topic.name).join(', '),
                })}
              </Alert>
            ) : null}

            <TopicPicker
              topics={topics}
              selected={selected}
              onChange={setSelected}
              max={preferences.maxInterests}
              label={t('title')}
              disabled={pending !== null}
              compact
            />
          </div>
        )}
      </SectionCard>

      <Dialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={t('resetConfirm')}
        description={t('resetConfirmBody')}
        confirmLabel={t('reset')}
        cancelLabel={common('cancel')}
        onConfirm={() =>
          void run(
            'reset',
            () =>
              apiRequest<ReaderPreferences>('/me/preferences/interests', {
                method: 'DELETE',
                csrf: true,
              }),
            t('resetDone'),
          )
        }
      />
    </>
  );
}
