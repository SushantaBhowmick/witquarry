import { setRequestLocale } from 'next-intl/server';
import { BookmarksPanel } from '@/features/engagement/member-panels';

export const instant = false;

export default async function BookmarksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <BookmarksPanel />;
}
