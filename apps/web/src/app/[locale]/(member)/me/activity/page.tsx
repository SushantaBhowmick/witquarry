import { setRequestLocale } from 'next-intl/server';
import { ActivityPanel } from '@/features/engagement/member-panels';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Your engagement');

export default async function ActivityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ActivityPanel />;
}
