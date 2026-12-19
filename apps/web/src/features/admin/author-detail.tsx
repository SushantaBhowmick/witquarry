'use client';

import { ArrowLeft, History } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { AdminAuthorDetail } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { AUTHOR_STATUS_TONE } from '@/features/authors/author-status';
import { TopicIcon } from '@/features/topics/topic-icon';
import { ReauthDialog } from './reauth-dialog';

const REASON_MAX = 500;

export function AuthorDetail({ id }: { id: string }) {
  const t = useTranslations('adminAuthors');
  const creator = useTranslations('creator');
  const account = useTranslations('account');
  const common = useTranslations('common');
  const actionLabel = (action: string) => {
    const key = `actions.${action.replaceAll('.', '_')}`;
    return t.has(key) ? t(key) : action;
  };
  const format = useFormatter();
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const [detail, setDetail] = useState<AdminAuthorDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDetail(await apiRequest<AdminAuthorDetail>(`/admin/authors/${id}`));
    } catch (err) {
      setError(messageFor(err));
    }
  }, [id, messageFor]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  if (error) {
    return <ErrorState message={error} onRetry={() => void load()} />;
  }
  if (!detail) {
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  const { author, account: owner, history } = detail;
  const suspended = author.status === 'SUSPENDED';
  const isSelf = owner.id === session.user?.id;
  const canSuspend = hasPermission(session.user, 'author.suspend') && !isSelf;
  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= REASON_MAX;
  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });

  async function submit() {
    setPending(true);
    setActionError(null);
    try {
      await apiRequest(`/admin/authors/${id}/suspension`, {
        method: 'POST',
        body: { suspended: !suspended, reason: reason.trim() },
        csrf: true,
      });
      toast.success(suspended ? t('restored') : t('suspended'));
      setDialogOpen(false);
      setReason('');
      await load();
    } catch (err) {
      if (isApiError(err) && err.code === 'REAUTHENTICATION_REQUIRED') {
        setReauthOpen(true);
      } else {
        setActionError(messageFor(err));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/authors" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden />
        {t('back')}
      </Link>

      <section className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center md:p-6">
        <Avatar name={author.displayName} src={author.avatarUrl} size="xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-[1.75rem] leading-tight text-foreground">{author.displayName}</h1>
          <p className="truncate text-[0.9375rem] text-muted">@{author.username}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone={AUTHOR_STATUS_TONE[author.status]} dot>
              {creator(`statusLabels.${author.status}`)}
            </Badge>
            <span className="text-[0.8125rem] text-muted">
              {t('joinedOn', { date: format.dateTime(new Date(author.onboardedAt), { dateStyle: 'medium' }) })}
            </span>
          </div>
        </div>
        {canSuspend ? (
          <Button
            variant={suspended ? 'primary' : 'danger-outline'}
            className="self-start sm:self-center"
            onClick={() => {
              setActionError(null);
              setDialogOpen(true);
            }}
          >
            {suspended ? t('restore') : t('suspend')}
          </Button>
        ) : null}
      </section>

      {isSelf ? <Alert tone="info">{t('selfNote')}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title={t('profileTitle')}>
          <dl className="space-y-3 text-sm">
            <Row label={t('bio')}>{author.bio ?? <span className="text-muted">{t('noBio')}</span>}</Row>
            <Row label={t('topicsTitle')}>
              {author.interests.length === 0 ? (
                <span className="text-muted">{t('noTopics')}</span>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {author.interests.map((topic) => (
                    <li key={topic.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-0.5 text-[0.8125rem]">
                      <TopicIcon icon={topic.icon} className="size-3.5 text-primary" />
                      {topic.name}
                    </li>
                  ))}
                </ul>
              )}
            </Row>
          </dl>
        </SectionCard>
        <SectionCard title={t('accountTitle')}>
          <dl className="space-y-3 text-sm">
            <Row label={account('fullName')}>{owner.fullName ?? <span className="text-muted">{account('notSet')}</span>}</Row>
            <Row label={account('email')}>
              <span className="break-all">{owner.email}</span>
            </Row>
            <Row label={account('accountStatus')}>
              {account.has(`statusLabels.${owner.status}`) ? account(`statusLabels.${owner.status}`) : owner.status}
            </Row>
            <Row label={account('roles')}>
              {owner.roles.map((role) => (account.has(`roleLabels.${role}`) ? account(`roleLabels.${role}`) : role)).join(', ')}
            </Row>
          </dl>
        </SectionCard>
      </div>

      <SectionCard title={t('historyTitle')}>
        {history.length === 0 ? (
          <p className="text-sm text-muted">{t('historyEmpty')}</p>
        ) : (
          <ol className="relative space-y-5 border-l border-border pl-5">
            {history.map((event) => (
              <li key={event.id} className="relative">
                <span aria-hidden className="absolute top-1 -left-[1.6rem] grid size-3 place-items-center rounded-full border-2 border-surface bg-primary" />
                <p className="text-sm font-medium text-foreground">
                  {actionLabel(event.action)}
                </p>
                <p className="mt-0.5 text-[0.8125rem] text-muted">
                  {when(event.createdAt)} ·{' '}
                  {event.bySelf ? t('bySelf') : event.actorName ? t('byAdmin', { name: event.actorName }) : t('byUnknown')}
                </p>
                {event.reason ? (
                  <p className="mt-1.5 rounded-md bg-surface-muted/70 px-3 py-2 text-sm text-foreground/85">{event.reason}</p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-5 flex items-center gap-1.5 text-xs text-subtle">
          <History className="size-3.5" aria-hidden />
          {t('historyNote')}
        </p>
      </SectionCard>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setReason('');
          }
        }}
        title={suspended ? t('restoreTitle') : t('suspendTitle')}
        description={suspended ? t('restoreBody') : t('suspendBody')}
        confirmLabel={suspended ? t('restore') : t('suspend')}
        cancelLabel={common('cancel')}
        danger={!suspended}
        keepOpen
        loading={pending}
        confirmDisabled={!reasonValid}
        onConfirm={() => void submit()}
      >
        <div className="mt-5 space-y-3">
          <FormField id="reason" label={t('reason')} hint={t('reasonHint')}>
            <Textarea id="reason" rows={3} maxLength={REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} />
          </FormField>
          {actionError ? <Alert tone="error">{actionError}</Alert> : null}
        </div>
      </Dialog>

      <ReauthDialog open={reauthOpen} onOpenChange={setReauthOpen} onConfirmed={() => void submit()} />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium text-foreground">{children}</dd>
    </div>
  );
}
