'use client';

import { ArrowLeft, Compass, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useViewer } from '@/features/public/viewer';
import { StrataArt } from '@/components/brand/strata-art';
import { Button } from '@/components/ui/button';

export function NotFoundView() {
  const t = useTranslations('notFound');
  const viewer = useViewer();

  return (
    <section className="relative isolate flex flex-1 items-center overflow-hidden">
      <StrataArt
        tone="light"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[30%] max-h-64 w-full"
      />
      <div className="page-shell animate-rise-in py-20 md:py-28">
        <div className="max-w-xl">
          <span
            aria-hidden
            className="grid size-12 place-items-center rounded-lg bg-primary-soft text-primary"
          >
            <Compass className="size-6" />
          </span>
          <p className="eyebrow mt-6">{t('eyebrow')}</p>
          <h1 className="mt-3 font-serif text-[2.5rem] leading-[1.1] tracking-tight text-foreground md:text-[3.25rem]">
            {t('title')}
          </h1>
          <p className="mt-5 text-[1.0625rem] leading-8 text-muted">{t('body')}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/">
                <ArrowLeft aria-hidden />
                {t('home')}
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/articles">{t('browse')}</Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/search">
                <Search aria-hidden />
                {t('search')}
              </Link>
            </Button>
            {viewer?.status === 'authenticated' ? (
              <Button asChild size="lg" variant="ghost">
                <Link href="/me">{t('account')}</Link>
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
