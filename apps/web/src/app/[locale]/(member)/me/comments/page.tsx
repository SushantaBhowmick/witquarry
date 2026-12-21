import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { MyCommentsView } from '@/features/comments/my-comments';

export const instant = false;

export const metadata: Metadata = {
  title: 'Your comments · Witquarry',
  robots: { index: false, follow: false },
};

export default async function MyCommentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <MyCommentsView />;
}
