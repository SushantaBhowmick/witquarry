import { setRequestLocale } from 'next-intl/server';
import { TopicManager } from '@/features/admin/topic-manager';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Topics');

export default async function AdminTopicsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <TopicManager />;
}
