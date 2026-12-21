import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { helpSections } from '@/content/en/info';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { InfoLink, InfoPage } from '@/features/public/info-page';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('info');
  return pageMetadata({
    title: withSiteName(t('helpTitle')),
    description: t('helpDescription'),
    path: '/help',
  });
}

export default async function HelpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');

  return (
    <InfoPage
      eyebrow={t('eyebrow')}
      title={t('helpTitle')}
      description={t('helpDescription')}
      toc={helpSections.map((section) => ({ id: section.id, label: section.title }))}
      tocLabel={t('toc')}
    >
      {helpSections.map((section) => (
        <details key={section.id} id={section.id} className="scroll-mt-24 rounded-md border border-border bg-surface px-4 py-3">
          <summary className="cursor-pointer font-medium text-foreground">{section.title}</summary>
          <p className="mt-3 text-[1.0625rem] leading-8 text-muted">{section.body}</p>
        </details>
      ))}
      <p className="text-[1.0625rem] leading-8 text-muted">
        {t('helpContact')} <InfoLink href="/contact">{t('contactTitle')}</InfoLink>.
      </p>
    </InfoPage>
  );
}
