'use client';

import { ArrowRight, PenLine } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { AuthorProfile, ReaderPreferences } from '@/lib/api/types';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AUTHOR_STATUS_TONE } from '@/features/authors/author-status';

type State = { preferences: ReaderPreferences | null; author: AuthorProfile | null };

export function OverviewCallouts() {
  const t = useTranslations('account');
  const prefs = useTranslations('preferences');
  const creator = useTranslations('creator');
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<ReaderPreferences>('/me/preferences').catch(() => null),
      apiRequest<AuthorProfile | null>('/authors/me').catch(() => null),
    ]).then(([preferences, author]) => {
      if (active) {
        setState({ preferences, author });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (!state) {
    return null;
  }

  const { preferences, author } = state;
  return (
    <>
      {preferences?.onboardingStatus === 'PENDING' ? (
        <Alert tone="info" title={prefs('promptTitle')}>
          <p>{prefs('promptBody')}</p>
          <Link
            href="/onboarding/interests"
            className="mt-2 inline-flex font-medium text-primary hover:underline"
          >
            {prefs('promptAction')}
          </Link>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center md:p-6">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-md bg-accent/10 text-accent"
        >
          <PenLine className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">
            {author ? t('creatorCardAuthor') : t('creatorCardTitle')}
            {author ? (
              <Badge tone={AUTHOR_STATUS_TONE[author.status]} dot>
                {creator(`statusLabels.${author.status}`)}
              </Badge>
            ) : null}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {author ? t('creatorCardAuthorBody') : t('creatorCardBody')}
          </p>
        </div>
        <Button asChild variant={author ? 'secondary' : 'primary'} size="sm" className="self-start sm:self-center">
          <Link href={author ? '/creator' : '/me/become-author'}>
            {author ? t('creatorCardOpen') : t('creatorCardAction')}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </section>
    </>
  );
}
