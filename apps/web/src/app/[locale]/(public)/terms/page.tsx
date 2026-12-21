import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { termsSections } from '@/content/en/legal';
import { LegalDocument, legalMetadata } from '@/features/public/legal-document';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('termsTitle', 'termsDescription', '/terms');
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');
  return <LegalDocument title={t('termsTitle')} description={t('termsDescription')} sections={termsSections} />;
}
