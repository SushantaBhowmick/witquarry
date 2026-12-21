import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { editorialSections } from '@/content/en/legal';
import { LegalDocument, legalMetadata } from '@/features/public/legal-document';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('editorialTitle', 'editorialDescription', '/editorial-guidelines');
}

export default async function EditorialGuidelinesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');
  return <LegalDocument title={t('editorialTitle')} description={t('editorialDescription')} sections={editorialSections} />;
}
