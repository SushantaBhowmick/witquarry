import { PenLine } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';

export const instant = false;

export default async function CreatorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('creator');

  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <EmptyState icon={PenLine} title={t('empty')} />
    </div>
  );
}
