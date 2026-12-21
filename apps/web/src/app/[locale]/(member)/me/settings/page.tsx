import { setRequestLocale } from 'next-intl/server';
import { SecuritySettings } from '@/features/account/security-settings';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Account settings');

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SecuritySettings />;
}
