import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { privacySections } from '@/content/en/legal';
import { LegalDocument, legalMetadata } from '@/features/public/legal-document';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('privacyTitle', 'privacyDescription', '/privacy');
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');
  return <LegalDocument title={t('privacyTitle')} description={t('privacyDescription')} sections={privacySections} />;
}
