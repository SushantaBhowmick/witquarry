import { setRequestLocale } from 'next-intl/server';
import { AdminAnalyticsDashboard } from '@/features/analytics/admin-analytics-dashboard';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Platform analytics');

export default async function AdminAnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminAnalyticsDashboard />;
}
