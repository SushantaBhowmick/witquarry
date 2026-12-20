import { setRequestLocale } from 'next-intl/server';
import { FollowingPanel } from '@/features/engagement/member-panels';

export const instant = false;

export default async function FollowingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <FollowingPanel />;
}
