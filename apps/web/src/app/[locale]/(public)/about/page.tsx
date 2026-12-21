import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SITE_NAME, SITE_TAGLINE } from '@/lib/site/brand';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { InfoLink, InfoPage, InfoSection } from '@/features/public/info-page';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('info');
  return pageMetadata({
    title: withSiteName(t('aboutTitle')),
    description: t('aboutDescription'),
    path: '/about',
  });
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');

  return (
    <InfoPage eyebrow={t('eyebrow')} title={t('aboutTitle')} description={t('aboutDescription')}>
      <InfoSection id="what" title={t('aboutWhatTitle')}>
        <p>
          {SITE_NAME} is an independent editorial publishing and discovery platform. {SITE_TAGLINE} Readers can
          browse published guides, search the catalog, and follow the authors they want to keep reading.
        </p>
      </InfoSection>
      <InfoSection id="mission" title={t('aboutMissionTitle')}>
        <p>
          The purpose is careful public writing: articles that are reviewed before publication, attributed to a
          named author, and sourced when they make factual claims.
        </p>
      </InfoSection>
      <InfoSection id="discover" title={t('aboutDiscoverTitle')}>
        <p>
          Readers discover work through the homepage, article listings, categories, topics, author profiles and
          search. Optional reading interests can change order. They never hide published articles.
        </p>
      </InfoSection>
      <InfoSection id="authors" title={t('aboutAuthorsTitle')}>
        <p>
          Independent authors draft in a private workspace, cite sources, and submit for editorial review.
          Publication happens only after approval. See <InfoLink href="/write-for-us">{t('writeTitle')}</InfoLink>.
        </p>
      </InfoSection>
      <InfoSection id="standards" title={t('aboutStandardsTitle')}>
        <p>
          Witquarry aims for original work, readable structure, accessible image descriptions, and responsible
          corrections. It does not invent audience numbers, testimonials or partnerships.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
