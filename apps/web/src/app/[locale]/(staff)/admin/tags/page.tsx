import { setRequestLocale } from 'next-intl/server';
import { TagManager } from '@/features/admin/tag-manager';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Tags');

export default async function AdminTagsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <TagManager />;
}
