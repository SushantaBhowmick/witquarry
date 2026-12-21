import { setRequestLocale } from 'next-intl/server';
import { CreatorDashboard } from '@/features/authors/creator-dashboard';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Creator workspace');

export default async function CreatorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorDashboard />;
}
