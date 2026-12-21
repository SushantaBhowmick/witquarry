import { setRequestLocale } from 'next-intl/server';
import { CreatorProfile } from '@/features/authors/creator-profile';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Author profile');

export default async function CreatorProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorProfile />;
}
