import { setRequestLocale } from 'next-intl/server';
import { CreatorProfile } from '@/features/authors/creator-profile';

export const instant = false;

export default async function CreatorProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CreatorProfile />;
}
