import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PUBLIC_CONTACT_EMAIL, PUBLIC_SUPPORT_EMAIL } from '@/lib/site/brand';
import { EmailContact } from '@/features/public/email-contact';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { InfoPage, InfoSection } from '@/features/public/info-page';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('info');
  return pageMetadata({
    title: withSiteName(t('contactTitle')),
    description: t('contactDescription'),
    path: '/contact',
  });
}

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');

  return (
    <InfoPage eyebrow={t('eyebrow')} title={t('contactTitle')} description={t('contactDescription')}>
      <InfoSection id="general" title={t('contactGeneralTitle')}>
        <p>{t('contactGeneralBody')}</p>
        <EmailContact email={PUBLIC_CONTACT_EMAIL} label={t('contactGeneralTitle')} />
      </InfoSection>
      <InfoSection id="support" title={t('contactSupportTitle')}>
        <p>{t('contactSupportBody')}</p>
        <EmailContact email={PUBLIC_SUPPORT_EMAIL} label={t('contactSupportTitle')} />
      </InfoSection>
      <InfoSection id="safety" title={t('contactSafetyTitle')}>
        <p>{t('contactSafetyBody')}</p>
        <EmailContact email={PUBLIC_SUPPORT_EMAIL} label={t('contactSafetyTitle')} />
      </InfoSection>
    </InfoPage>
  );
}
