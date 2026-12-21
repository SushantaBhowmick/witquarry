import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { communitySections } from '@/content/en/legal';
import { LegalDocument, legalMetadata } from '@/features/public/legal-document';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('communityTitle', 'communityDescription', '/community-guidelines');
}

export default async function CommunityGuidelinesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');
  return <LegalDocument title={t('communityTitle')} description={t('communityDescription')} sections={communitySections} />;
}
