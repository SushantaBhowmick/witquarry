import { setRequestLocale } from 'next-intl/server';
import { ModerationQueue } from '@/features/admin/moderation-queue';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Comment moderation');

export default async function AdminModerationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ModerationQueue />;
}
