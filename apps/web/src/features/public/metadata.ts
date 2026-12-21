import type { Metadata } from 'next';
import { SITE_NAME } from '@/lib/site/brand';
import { SITE_ORIGIN, absoluteUrl } from '@/lib/site/site';

export { SITE_NAME };

type PageSeo = {
  title: string;
  description: string;
  /** Locale-less path, e.g. /articles/my-slug. */
  path: string;
  image?: { url: string; alt: string; width?: number; height?: number } | null;
  type?: 'website' | 'article' | 'profile';
  noindex?: boolean;
  article?: { publishedTime: string; modifiedTime: string; authorPath: string; section?: string; tags: string[] };
};

/** Canonical URL, Open Graph and social card from the same published values. */
export function pageMetadata(seo: PageSeo): Metadata {
  const url = absoluteUrl(`/en${seo.path === '/' ? '' : seo.path}`);
  const images = seo.image
    ? [{ url: absoluteUrl(seo.image.url), alt: seo.image.alt, width: seo.image.width, height: seo.image.height }]
    : undefined;
  return {
    metadataBase: new URL(SITE_ORIGIN),
    title: seo.title,
    description: seo.description,
    alternates: { canonical: url },
    robots: seo.noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: seo.type ?? 'website',
      siteName: SITE_NAME,
      locale: 'en_US',
      url,
      title: seo.title,
      description: seo.description,
      images,
      ...(seo.article
        ? {
            publishedTime: seo.article.publishedTime,
            modifiedTime: seo.article.modifiedTime,
            authors: [absoluteUrl(`/en${seo.article.authorPath}`)],
            section: seo.article.section,
            tags: seo.article.tags,
          }
        : {}),
    },
    twitter: {
      card: images ? 'summary_large_image' : 'summary',
      title: seo.title,
      description: seo.description,
      images: images?.map((image) => image.url),
    },
  };
}

export function withSiteName(title: string): string {
  return `${title} · ${SITE_NAME}`;
}

/** Private, auth, and staff pages: a document title plus noindex. */
export function privatePageMetadata(title: string): Metadata {
  return {
    title: withSiteName(title),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export const ORGANIZATION = {
  '@type': 'Organization',
  name: SITE_NAME,
  url: absoluteUrl('/en'),
  logo: absoluteUrl('/icon.svg'),
} as const;
