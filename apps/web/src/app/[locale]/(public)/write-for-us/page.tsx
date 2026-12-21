import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { InfoLink, InfoPage, InfoSection } from '@/features/public/info-page';
import { WriteForUsActions } from '@/features/public/write-for-us-actions';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('info');
  return pageMetadata({
    title: withSiteName(t('writeTitle')),
    description: t('writeDescription'),
    path: '/write-for-us',
  });
}

export default async function WriteForUsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');

  return (
    <InfoPage eyebrow={t('eyebrow')} title={t('writeTitle')} description={t('writeDescription')}>
      <WriteForUsActions />
      <InfoSection id="why" title={t('writeWhyTitle')}>
        <p>{t('writeWhyBody')}</p>
      </InfoSection>
      <InfoSection id="types" title={t('writeTypesTitle')}>
        <p>{t('writeTypesBody')}</p>
      </InfoSection>
      <InfoSection id="quality" title={t('writeQualityTitle')}>
        <p>
          {t('writeQualityBody')} <InfoLink href="/editorial-guidelines">{t('editorialTitle')}</InfoLink>.
        </p>
      </InfoSection>
      <InfoSection id="onboarding" title={t('writeOnboardingTitle')}>
        <p>{t('writeOnboardingBody')}</p>
      </InfoSection>
      <InfoSection id="drafts" title={t('writeDraftsTitle')}>
        <p>{t('writeDraftsBody')}</p>
      </InfoSection>
      <InfoSection id="review" title={t('writeReviewTitle')}>
        <p>{t('writeReviewBody')}</p>
      </InfoSection>
      <InfoSection id="profile" title={t('writeProfileTitle')}>
        <p>{t('writeProfileBody')}</p>
      </InfoSection>
      <InfoSection id="analytics" title={t('writeAnalyticsTitle')}>
        <p>{t('writeAnalyticsBody')}</p>
      </InfoSection>
    </InfoPage>
  );
}
