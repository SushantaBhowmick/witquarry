import { setRequestLocale } from 'next-intl/server';
import { ReadingHistoryView } from '@/features/discovery/reading-history-view';

export default async function ReadingHistoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ReadingHistoryView />;
}
