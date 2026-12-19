import { setRequestLocale } from 'next-intl/server';
import { TagManager } from '@/features/admin/tag-manager';

export const instant = false;

export default async function AdminTagsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <TagManager />;
}
