import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { cookieRows, cookieSections } from '@/content/en/legal';
import { PrivacyPreferencesAction } from '@/features/analytics/privacy-preferences';
import { LegalDocument, legalMetadata } from '@/features/public/legal-document';
import { InfoSection } from '@/features/public/info-page';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('cookiesTitle', 'cookiesDescription', '/cookies');
}

export default async function CookiesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('info');

  return (
    <LegalDocument
      title={t('cookiesTitle')}
      description={t('cookiesDescription')}
      sections={cookieSections}
      extraToc={[
        { id: 'cookies', label: t('cookiesTableTitle') },
        { id: 'preferences', label: t('cookiesPreferencesTitle') },
      ]}
      extra={
        <>
          <InfoSection id="cookies" title={t('cookiesTableTitle')}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
                <caption className="sr-only">{t('cookiesTableTitle')}</caption>
                <thead>
                  <tr className="border-b border-border text-foreground">
                    <th className="py-2 pr-4 font-medium">{t('cookieName')}</th>
                    <th className="py-2 pr-4 font-medium">{t('cookiePurpose')}</th>
                    <th className="py-2 pr-4 font-medium">{t('cookieLifetime')}</th>
                    <th className="py-2 font-medium">{t('cookieKind')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cookieRows.map((row) => (
                    <tr key={row.name} className="border-b border-border align-top">
                      <td className="py-2 pr-4 font-medium text-foreground">{row.name}</td>
                      <td className="py-2 pr-4">{row.purpose}</td>
                      <td className="py-2 pr-4">{row.lifetime}</td>
                      <td className="py-2">{row.kind}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </InfoSection>
          <InfoSection id="preferences" title={t('cookiesPreferencesTitle')}>
            <p>{t('cookiesPreferencesBody')}</p>
            <PrivacyPreferencesAction
              className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover"
              label={t('cookiesPreferencesAction')}
            />
          </InfoSection>
        </>
      }
    />
  );
}
