import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { DocumentShell } from '@/components/layouts/document-shell';
import { PublicFooter } from '@/components/layouts/public-footer';
import { PublicHeader } from '@/components/layouts/public-header';
import { NotFoundView } from '@/components/shared/not-found-view';
import { routing } from '@/i18n/routing';

// Reached only outside the [locale] tree (unknown locale, or paths the proxy skips), where
// the root layout provides no document, so this page renders its own.
export default async function RootNotFound() {
  const locale = routing.defaultLocale;
  setRequestLocale(locale);
  const [messages, t] = await Promise.all([
    getMessages({ locale }),
    getTranslations({ locale, namespace: 'nav' }),
  ]);

  return (
    <DocumentShell locale={locale} messages={messages} skipLabel={t('skip')}>
      <PublicHeader />
      <main id="main" className="flex flex-1 flex-col">
        <NotFoundView />
      </main>
      <PublicFooter />
    </DocumentShell>
  );
}
