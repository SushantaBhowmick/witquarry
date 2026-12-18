'use client';

import { useEffect, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { isAuthor, isStaff } from '@/lib/auth/types';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';

export function RequireAuth({
  children,
  staff,
  creator,
}: {
  children: ReactNode;
  staff?: boolean;
  creator?: boolean;
}) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations('access');
  const errors = useTranslations('errors');

  useEffect(() => {
    if (auth.status === 'loading') {
      return;
    }
    if (auth.status === 'anonymous' || auth.status === 'expired') {
      router.replace(`/login?returnTo=${encodeURIComponent(`/${locale}${pathname}`)}`);
      return;
    }
    if (auth.status === 'mfa_required') {
      router.replace('/mfa/verify');
      return;
    }
    if (auth.status === 'mfa_enrollment_required') {
      router.replace('/mfa/enroll');
    }
  }, [auth.status, locale, pathname, router]);

  if (auth.status === 'loading') {
    return (
      <div className="page-shell space-y-3 py-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (
    auth.status === 'anonymous' ||
    auth.status === 'expired' ||
    auth.status === 'mfa_required' ||
    auth.status === 'mfa_enrollment_required'
  ) {
    return null;
  }

  if (staff && (!auth.user || !isStaff(auth.user.roles) || !auth.user.mfaVerified)) {
    return (
      <div className="page-shell py-10">
        <ErrorState message={t('deniedBody')} />
      </div>
    );
  }

  if (creator && (!auth.user || !isAuthor(auth.user.roles))) {
    return (
      <div className="page-shell py-10">
        <ErrorState message={t('deniedBody')} />
      </div>
    );
  }

  if (!auth.user) {
    return (
      <div className="page-shell py-10">
        <ErrorState message={errors('UNAUTHORIZED')} />
      </div>
    );
  }

  return children;
}
