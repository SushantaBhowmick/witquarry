import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { ModerationQueue } from '@/features/admin/moderation-queue';

export const instant = false;

export const metadata: Metadata = {
  title: 'Comment moderation · Witquarry',
  robots: { index: false, follow: false },
};

export default async function AdminModerationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ModerationQueue />;
}
