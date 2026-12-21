import { setRequestLocale } from 'next-intl/server';
import { StaffOverview } from '@/features/admin/staff-overview';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Staff');

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <StaffOverview />;
}
