import { setRequestLocale } from 'next-intl/server';
import { CreatorAnalyticsDashboard } from '@/features/analytics/creator-analytics-dashboard';

export const instant = false;

export default async function CreatorAnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorAnalyticsDashboard />;
}
