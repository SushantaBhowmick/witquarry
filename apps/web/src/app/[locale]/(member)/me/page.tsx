import { setRequestLocale } from 'next-intl/server';
import { AccountOverview } from '@/features/account/account-overview';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Your account');

export default async function MePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AccountOverview />;
}
