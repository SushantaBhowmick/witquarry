'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName } from '@/lib/auth/types';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';

export function AccountOverview() {
  const t = useTranslations('account');
  const nav = useTranslations('nav');
  const auth = useAuth();
  const user = auth.user;

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('overviewTitle')} description={t('overviewSubtitle')} />
      {user.fullName ? null : (
        <Card className="flex flex-col gap-3 border-primary/30 bg-primary/5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl">{t('nameMissingTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('nameMissingBody')}</p>
          </div>
          <Button asChild>
            <Link href="/me/settings#profile">{t('addName')}</Link>
          </Button>
        </Card>
      )}
      <Card className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar name={displayName(user)} className="size-14 text-lg" />
          <div className="min-w-0">
            <p className="truncate font-serif text-2xl">{displayName(user)}</p>
            <p className="truncate text-muted">{user.email}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>{user.status}</Badge>
          <Badge>
            {user.emailVerifiedAt ? t('verified') : t('unverified')}
          </Badge>
          <Badge>{user.mfaEnrolled ? t('mfaOn') : t('mfaOff')}</Badge>
          {user.mfaVerified ? <Badge>{t('mfaVerifiedSession')}</Badge> : null}
        </div>
        <div>
          <p className="text-sm text-muted">{t('roles')}</p>
          <p>{user.roles.join(', ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary">
            <Link href="/me/settings">{nav('settings')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/me/sessions">{nav('sessions')}</Link>
          </Button>
          {!user.mfaEnrolled ? (
            <Button asChild>
              <Link href="/mfa/enroll">{t('enrollMfa')}</Link>
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => void auth.logout()}>
            {nav('logout')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
