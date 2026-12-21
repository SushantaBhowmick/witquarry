import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BrandLogo } from '@/components/brand/logo';
import { StrataArt } from '@/components/brand/strata-art';

export const instant = false;

export const metadata: Metadata = {
  title: 'Witquarry',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function AuthLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <div className="grid min-h-full flex-1 bg-surface lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-surface-inverse text-on-inverse lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        <StrataArt className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] w-full" />
        <BrandLogo
          className="relative text-on-inverse"
          markClassName="bg-white/10 ring-1 ring-white/15 group-hover:bg-white/15"
          wordmarkClassName="text-[1.625rem]"
        />
        <div className="relative max-w-md">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#9fd1cb] uppercase">
            {t('brandEyebrow')}
          </p>
          <p className="mt-5 font-serif text-[2.5rem] leading-[1.12] tracking-tight xl:text-[2.875rem]">
            {t('brandStatement')}
          </p>
          <p className="mt-5 text-[0.9375rem] leading-7 text-on-inverse/70">{t('brandBody')}</p>
        </div>
        <p className="relative text-sm text-on-inverse/55">{t('brandFooter')}</p>
      </aside>

      <div className="flex min-h-full flex-col">
        <header className="flex h-16 items-center border-b border-border px-5 sm:px-8 lg:hidden">
          <BrandLogo wordmarkClassName="text-xl" markClassName="size-8" />
        </header>
        <main
          id="main"
          className="flex flex-1 items-start justify-center px-5 py-10 sm:items-center sm:px-8 sm:py-14 lg:px-12"
        >
          <div className="animate-rise-in w-full max-w-[var(--form-max)]">{children}</div>
        </main>
      </div>
    </div>
  );
}
