import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { contentPolicySections } from '@/content/en/legal';
import { LegalDocument, legalMetadata } from '@/features/public/legal-document';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('contentPolicyTitle', 'contentPolicyDescription', '/content-policy');
}

export default async function ContentPolicyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');
  return (
    <LegalDocument title={t('contentPolicyTitle')} description={t('contentPolicyDescription')} sections={contentPolicySections} />
  );
}
