'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { WriteLink, useViewer } from './viewer';

const linkClass = 'text-muted no-underline hover:text-foreground';

/** Account entries depend on the session, so they resolve in the browser, never in shared HTML. */
export function FooterAccountLinks() {
  const t = useTranslations('nav');
  const p = useTranslations('public');
  const status = useViewer()?.status;
  const signedIn = status === 'authenticated' || status === 'mfa_enrollment_required';
  const guest = status === 'anonymous' || status === 'expired';

  return (
    <ul className="mt-4 space-y-2.5">
      <li>
        <WriteLink className={linkClass}>{p('write')}</WriteLink>
      </li>
      {signedIn ? (
        <li>
          <Link href="/me" className={linkClass}>
            {t('account')}
          </Link>
        </li>
      ) : null}
      {guest ? (
        <>
          <li>
            <Link href="/register" className={linkClass}>
              {t('register')}
            </Link>
          </li>
          <li>
            <Link href="/login" className={linkClass}>
              {t('login')}
            </Link>
          </li>
        </>
      ) : null}
    </ul>
  );
}
