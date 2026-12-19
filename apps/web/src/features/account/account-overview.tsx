'use client';

import { ChevronRight, KeyRound, MonitorSmartphone, Settings } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName } from '@/lib/auth/types';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { OverviewCallouts } from './overview-callouts';

const STATUS_TONE = {
  ACTIVE: 'success',
  PENDING: 'warning',
  SUSPENDED: 'error',
  DELETED: 'error',
} as const;

export function AccountOverview() {
  const t = useTranslations('account');
  const nav = useTranslations('nav');
  const format = useFormatter();
  const auth = useAuth();
  const user = auth.user;

  if (!user) {
    return null;
  }

  const statusKey = (user.status in STATUS_TONE ? user.status : 'ACTIVE') as keyof typeof STATUS_TONE;
  const roleLabel = (role: string) =>
    t.has(`roleLabels.${role}`) ? t(`roleLabels.${role}`) : role;

  return (
    <div className="space-y-6">
      <PageHeader title={t('overviewTitle')} description={t('overviewSubtitle')} />

      {user.fullName ? null : (
        <Alert tone="warning" title={t('nameMissingTitle')}>
          <p>{t('nameMissingBody')}</p>
          <Link
            href="/me/settings#profile"
            className="mt-2 inline-flex font-medium text-primary hover:underline"
          >
            {t('addName')}
          </Link>
        </Alert>
      )}

      <section className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center md:p-6">
        <Avatar name={displayName(user)} src={user.avatarUrl} size="xl" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-serif text-[1.625rem] leading-tight text-foreground">
            {displayName(user)}
          </h2>
          <p className="truncate text-[0.9375rem] text-muted">{user.email}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone={STATUS_TONE[statusKey]} dot>
              {t(`statusLabels.${statusKey}`)}
            </Badge>
            <Badge tone={user.emailVerifiedAt ? 'success' : 'warning'} dot>
              {user.emailVerifiedAt ? t('verified') : t('unverified')}
            </Badge>
            {user.roles.map((role) => (
              <Badge key={role} tone="primary">
                {roleLabel(role)}
              </Badge>
            ))}
          </div>
        </div>
        <Button asChild variant="secondary" size="sm" className="self-start sm:self-center">
          <Link href="/me/settings#profile">
            <Settings aria-hidden />
            {t('manage')}
          </Link>
        </Button>
      </section>

      <OverviewCallouts />

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title={t('detailsTitle')} description={t('detailsSubtitle')}>
          <dl className="divide-y divide-border">
            <DetailRow label={t('fullName')}>
              {user.fullName ?? <span className="text-muted">{t('notSet')}</span>}
            </DetailRow>
            <DetailRow label={t('email')}>
              <span className="break-all">{user.email}</span>
              {user.emailVerifiedAt ? (
                <span className="mt-0.5 block text-xs text-muted">
                  {t('verifiedOn', {
                    date: format.dateTime(new Date(user.emailVerifiedAt), { dateStyle: 'medium' }),
                  })}
                </span>
              ) : null}
            </DetailRow>
            <DetailRow label={t('accountStatus')}>{t(`statusLabels.${statusKey}`)}</DetailRow>
            <DetailRow label={t('roles')}>{user.roles.map(roleLabel).join(', ')}</DetailRow>
          </dl>
        </SectionCard>

        <SectionCard title={t('securityTitle')} description={t('securitySubtitle')}>
          <ul className="-my-3.5 divide-y divide-border">
            <ActionRow
              href="/me/settings"
              icon={<KeyRound />}
              title={t('changePassword')}
              description={t('passwordSubtitle')}
            />
            <ActionRow
              href="/me/sessions"
              icon={<MonitorSmartphone />}
              title={nav('sessions')}
              description={t('sessionsSubtitle')}
            />
            <li className="flex items-center justify-between gap-4 py-3.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{t('mfa')}</p>
                <p className="mt-0.5 text-sm text-muted">
                  {user.mfaEnrolled
                    ? user.mfaVerified
                      ? t('mfaVerifiedSession')
                      : t('mfaOn')
                    : t('mfaOff')}
                </p>
              </div>
              {user.mfaEnrolled ? (
                <Badge tone="success" dot>
                  {t('mfaOn')}
                </Badge>
              ) : (
                <Button asChild size="sm">
                  <Link href="/mfa/enroll">{t('enrollMfa')}</Link>
                </Button>
              )}
            </li>
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

function ActionRow({
  href,
  icon,
  title,
  description,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group -mx-2 flex items-center gap-3 rounded-md px-2 py-3.5 transition-colors hover:bg-surface-muted/70"
      >
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-soft text-primary [&_svg]:size-4"
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground">{title}</span>
          <span className="block text-sm text-muted">{description}</span>
        </span>
        <ChevronRight
          className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </Link>
    </li>
  );
}
