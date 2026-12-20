import { setRequestLocale } from 'next-intl/server';
import { ActivityPanel } from '@/features/engagement/member-panels';

export const instant = false;

export default async function ActivityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ActivityPanel />;
}
