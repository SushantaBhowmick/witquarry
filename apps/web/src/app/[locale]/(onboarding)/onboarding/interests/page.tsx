import { Suspense } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { ReaderOnboarding } from '@/features/preferences/reader-onboarding';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Reading preferences');

export default async function InterestsOnboardingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense>
      <ReaderOnboarding />
    </Suspense>
  );
}
