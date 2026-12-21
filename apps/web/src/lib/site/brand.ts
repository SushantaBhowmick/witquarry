/** Public brand and contact details. Runtime URLs still come from WEB_ORIGIN. */
export const SITE_NAME = 'Witquarry';
export const SITE_TAGLINE = 'Discover. Learn. Share.';
export const PRODUCTION_ORIGIN = 'https://witquarry.com';
export const PUBLIC_CONTACT_EMAIL = 'contact@witquarry.com';
export const PUBLIC_SUPPORT_EMAIL = 'support@witquarry.com';
export const DEFAULT_LOCALE = 'en';

/** Official profiles are unpublished until the founder provides real URLs. */
export const SOCIAL_LINKS: readonly { label: string; href: string }[] = [];

export const PUBLIC_INFO_PATHS = ['/about', '/contact', '/help', '/write-for-us'] as const;
export const LEGAL_DRAFT_PATHS = [
  '/privacy',
  '/terms',
  '/cookies',
  '/community-guidelines',
  '/editorial-guidelines',
  '/content-policy',
] as const;
