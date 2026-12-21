import { setRequestLocale } from 'next-intl/server';
import { FollowingPanel } from '@/features/engagement/member-panels';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Following');

export default async function FollowingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <FollowingPanel />;
}
