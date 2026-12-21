'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { isAuthor } from '@/lib/auth/types';
import { Button } from '@/components/ui/button';
import { useViewer } from './viewer';

export function WriteForUsActions() {
  const t = useTranslations('info');
  const viewer = useViewer();
  if (!viewer) return null;

  const signedIn = viewer.status === 'authenticated' || viewer.status === 'mfa_enrollment_required';
  const author = Boolean(viewer.user && isAuthor(viewer.user.roles));

  return (
    <div className="flex flex-wrap gap-3">
      {!signedIn ? (
        <>
          <Button asChild>
            <Link href="/register">{t('writeRegister')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/login">{t('writeSignIn')}</Link>
          </Button>
        </>
      ) : null}
      {signedIn && !author ? (
        <Button asChild>
          <Link href="/me/become-author">{t('writeOnboard')}</Link>
        </Button>
      ) : null}
      {author ? (
        <Button asChild>
          <Link href="/creator">{t('writeWorkspace')}</Link>
        </Button>
      ) : null}
    </div>
  );
}
