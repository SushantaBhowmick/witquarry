'use client';

import { FileText, PenLine, Settings } from 'lucide-react';
import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { AuthorProfile } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { TopicIcon } from '@/features/topics/topic-icon';
import { AUTHOR_STATUS_TONE } from './author-status';
import { useAuthorProfile } from './use-author-profile';

export function CreatorDashboard() {
  const t = useTranslations('creator');
  const account = useTranslations('account');
  const format = useFormatter();
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const { author, setAuthor, error, reload } = useAuthorProfile();
  const [pending, setPending] = useState(false);

  async function reactivate() {
    setPending(true);
    try {
      setAuthor(
        await apiRequest<AuthorProfile>('/authors/me/reactivate', {
          method: 'POST',
          body: {},
          csrf: true,
        }),
      );
      await session.refresh();
      toast.success(t('reactivated'));
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  if (error) {
    return <ErrorState message={messageFor(null)} onRetry={() => void reload()} />;
  }
  if (author === undefined) {
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (author === null) {
    return (
      <div>
        <PageHeader title={t('title')} description={t('subtitle')} />
        <EmptyState
          icon={PenLine}
          title={t('noProfileTitle')}
          description={t('noProfileBody')}
          action={
            <Button asChild>
              <Link href="/me/become-author">{t('becomeAuthor')}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const usable = author.status === 'DRAFT_ONLY' || author.status === 'ACTIVE';
  const user = session.user;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          usable ? (
            <Button asChild variant="secondary" size="sm">
              <Link href="/creator/profile">
                <Settings aria-hidden />
                {t('editProfile')}
              </Link>
            </Button>
          ) : undefined
        }
      />

      {author.status === 'SUSPENDED' ? (
        <Alert tone="error" title={t('suspendedTitle')}>
          <p>{t('suspendedBody')}</p>
        </Alert>
      ) : null}
      {author.status === 'INACTIVE' ? (
        <Alert tone="warning" title={t('inactiveTitle')}>
          <p>{t('inactiveBody')}</p>
          <Button className="mt-3" size="sm" loading={pending} onClick={() => void reactivate()}>
            {t('reactivate')}
          </Button>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center md:p-6">
        <Avatar name={author.displayName} src={author.avatarUrl} size="xl" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-serif text-[1.625rem] leading-tight text-foreground">
            {author.displayName}
          </h2>
          <p className="truncate text-[0.9375rem] text-muted">@{author.username}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone={AUTHOR_STATUS_TONE[author.status]} dot>
              {t(`statusLabels.${author.status}`)}
            </Badge>
            <span className="text-[0.8125rem] text-muted">
              {t('joined', { date: format.dateTime(new Date(author.onboardedAt), { dateStyle: 'medium' }) })}
            </span>
          </div>
          {author.bio ? <p className="mt-3 max-w-prose text-sm leading-6 text-foreground/85">{author.bio}</p> : null}
        </div>
      </section>

      <p className="text-sm text-muted">{t(`statusHint.${author.status}`)}</p>

      <SectionCard title={t('articlesTitle')}>
        <EmptyState
          icon={FileText}
          title={t('articlesEmptyTitle')}
          description={t('articlesEmptyBody')}
          className="border-0 py-8"
        />
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          title={t('topicsTitle')}
          footer={
            usable ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/creator/profile#topics">{t('manageTopics')}</Link>
              </Button>
            ) : undefined
          }
        >
          {author.interests.length === 0 ? (
            <p className="text-sm text-muted">{t('topicsEmpty')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {author.interests.map((topic) => (
                <li
                  key={topic.id}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-muted/60 py-1 pr-3 pl-2 text-sm text-foreground"
                >
                  <TopicIcon icon={topic.icon} className="size-4 text-primary" />
                  {topic.name}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('accountTitle')}>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{account('email')}</dt>
              <dd className="truncate font-medium text-foreground">{user?.email}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{account('accountStatus')}</dt>
              <dd className="font-medium text-foreground">
                {user && account.has(`statusLabels.${user.status}`)
                  ? account(`statusLabels.${user.status}`)
                  : user?.status}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted">{account('roles')}</dt>
              <dd className="text-right font-medium text-foreground">
                {user?.roles
                  .map((role) => (account.has(`roleLabels.${role}`) ? account(`roleLabels.${role}`) : role))
                  .join(', ')}
              </dd>
            </div>
          </dl>
        </SectionCard>
      </div>
    </div>
  );
}
