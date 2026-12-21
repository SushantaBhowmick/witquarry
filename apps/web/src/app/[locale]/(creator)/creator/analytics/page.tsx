import { setRequestLocale } from 'next-intl/server';
import { CreatorAnalyticsDashboard } from '@/features/analytics/creator-analytics-dashboard';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Author analytics');

export default async function CreatorAnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorAnalyticsDashboard />;
}
