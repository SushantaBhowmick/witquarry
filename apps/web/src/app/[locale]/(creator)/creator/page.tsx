import { setRequestLocale } from 'next-intl/server';
import { CreatorDashboard } from '@/features/authors/creator-dashboard';

export const instant = false;

export default async function CreatorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorDashboard />;
}
