import { setRequestLocale } from 'next-intl/server';
import { ReadingHistoryView } from '@/features/discovery/reading-history-view';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Reading history');

export default async function ReadingHistoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ReadingHistoryView />;
}
