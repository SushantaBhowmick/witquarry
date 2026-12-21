import { setRequestLocale } from 'next-intl/server';
import { SessionsPanel } from '@/features/account/sessions-panel';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Active sessions');

export default async function SessionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SessionsPanel />;
}
