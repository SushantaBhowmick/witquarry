import { setRequestLocale } from 'next-intl/server';
import { EditorialQueue } from '@/features/admin/editorial-queue';

export const instant = false;

export default async function AdminEditorialPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <EditorialQueue />;
}
