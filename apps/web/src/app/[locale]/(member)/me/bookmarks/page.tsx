import { setRequestLocale } from 'next-intl/server';
import { BookmarksPanel } from '@/features/engagement/member-panels';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Reading list');

export default async function BookmarksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <BookmarksPanel />;
}
