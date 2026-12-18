import { setRequestLocale } from 'next-intl/server';
import { TopicManager } from '@/features/admin/topic-manager';

export const instant = false;

export default async function AdminTopicsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <TopicManager />;
}
