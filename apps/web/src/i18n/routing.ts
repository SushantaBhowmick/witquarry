import { defineRouting } from 'next-intl/routing';
import { DEFAULT_LOCALE } from '../lib/site/brand';

export const routing = defineRouting({
  locales: [DEFAULT_LOCALE],
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
});

export type AppLocale = (typeof routing.locales)[number];
