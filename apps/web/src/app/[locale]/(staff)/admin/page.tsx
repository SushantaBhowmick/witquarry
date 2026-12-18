import { setRequestLocale } from 'next-intl/server';
import { StaffOverview } from '@/features/admin/staff-overview';

export const instant = false;

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <StaffOverview />;
}
