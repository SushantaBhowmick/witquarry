'use client';

import { useEffect, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { splitLocalePath } from '@/lib/auth/landing';
import { sanitizeReturnTo } from '@/lib/auth/return-to';

/** Sends signed-in users away from sign-in, sign-up and password recovery pages. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const locale = useLocale();
  const signedIn = auth.status === 'authenticated';

  useEffect(() => {
    if (!signedIn) {
      return;
    }
    const returnTo = sanitizeReturnTo(
      new URLSearchParams(window.location.search).get('returnTo'),
      locale,
    );
    const target = splitLocalePath(returnTo);
    router.replace(target.pathname, { locale: target.locale });
  }, [signedIn, locale, router]);

  return signedIn ? null : children;
}
