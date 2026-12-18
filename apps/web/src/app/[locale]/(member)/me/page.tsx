import { setRequestLocale } from 'next-intl/server';
import { AccountOverview } from '@/features/account/account-overview';

export const instant = false;

export default async function MePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AccountOverview />;
}
