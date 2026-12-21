import { setRequestLocale } from 'next-intl/server';
import { AdminAnalyticsDashboard } from '@/features/analytics/admin-analytics-dashboard';

export const instant = false;

export default async function AdminAnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminAnalyticsDashboard />;
}
