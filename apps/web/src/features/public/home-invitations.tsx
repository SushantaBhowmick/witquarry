'use client';

import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { isAuthor } from '@/lib/auth/types';
import { ForGuests, WriteLink, useViewer } from './viewer';

const actionClass = 'mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-primary no-underline hover:underline';

/** Two quiet invitations at the end of the page; the account one is for guests only. */
export function HomeInvitations() {
  const t = useTranslations('home');
  const user = useViewer()?.user;
  return (
    <section className="mt-16 grid gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-2">
      <ForGuests>
        <div className="bg-surface p-7 md:p-9">
          <h2 className="font-serif text-[1.5rem] leading-snug tracking-tight">{t('readerTitle')}</h2>
          <p className="mt-2 max-w-md text-[0.9375rem] leading-7 text-muted">{t('readerBody')}</p>
          <Link href="/register" className={actionClass}>
            {t('readerAction')}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      </ForGuests>
      <div className="bg-surface p-7 md:p-9 md:[&:only-child]:col-span-2">
        <h2 className="font-serif text-[1.5rem] leading-snug tracking-tight">{t('creatorTitle')}</h2>
        <p className="mt-2 max-w-md text-[0.9375rem] leading-7 text-muted">{t('creatorBody')}</p>
        <WriteLink className={actionClass}>
          {user && isAuthor(user.roles) ? t('creatorActionAuthor') : t('creatorAction')}
          <ArrowRight aria-hidden className="size-4" />
        </WriteLink>
      </div>
    </section>
  );
}
