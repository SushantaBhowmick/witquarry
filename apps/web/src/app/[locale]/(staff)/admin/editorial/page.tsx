import { setRequestLocale } from 'next-intl/server';
import { EditorialQueue } from '@/features/admin/editorial-queue';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Editorial review');

export default async function AdminEditorialPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <EditorialQueue />;
}
