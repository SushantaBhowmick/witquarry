import { setRequestLocale } from 'next-intl/server';
import { SessionsPanel } from '@/features/account/sessions-panel';

export const instant = false;

export default async function SessionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SessionsPanel />;
}
