import { Suspense } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { ReaderOnboarding } from '@/features/preferences/reader-onboarding';

export const instant = false;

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
