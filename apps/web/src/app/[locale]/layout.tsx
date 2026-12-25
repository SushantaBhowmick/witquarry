import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DocumentShell } from '@/components/layouts/document-shell';
import { SITE_NAME } from '@/features/public/metadata';
import { routing } from '@/i18n/routing';

export const instant = false;

export const metadata: Metadata = {
  title: SITE_NAME,
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
console.log('routing.locales', routing.locales);
export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const [messages, t] = await Promise.all([getMessages(), getTranslations('nav')]);

  return (
    <DocumentShell locale={locale} messages={messages} skipLabel={t('skip')}>
      {children}
    </DocumentShell>
  );
}
