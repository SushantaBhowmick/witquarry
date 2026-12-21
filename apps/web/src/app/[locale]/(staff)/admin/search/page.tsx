import { setRequestLocale } from 'next-intl/server';
import { AdminSearchWorkspace } from '@/features/admin/admin-search-workspace';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Search');

export default async function AdminSearchPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AdminSearchWorkspace />;
}
