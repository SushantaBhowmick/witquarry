import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { RequireAuth } from '@/components/shared/require-auth';

export const instant = false;

/** Private writing studio: full-width, distraction-free, never indexed. */
export const metadata: Metadata = {
  title: 'Article editor · Witquarry',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function StudioLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <RequireAuth>{children}</RequireAuth>;
}
