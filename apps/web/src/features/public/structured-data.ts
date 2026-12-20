import type { PublicArticle, PublicAuthor } from '@/lib/public/types';
import { absoluteUrl } from '@/lib/site/site';
import { ORGANIZATION } from './metadata';

/** Built only from public API fields, so structured data can never carry more than the page shows. */
export function articleStructuredData(article: PublicArticle) {
  const url = absoluteUrl(`/en/articles/${article.slug}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': url,
    mainEntityOfPage: url,
    url,
    headline: article.title,
    description: article.seo.description || article.subtitle,
    image: article.cover ? [absoluteUrl(article.cover.url)] : undefined,
    datePublished: article.firstPublishedAt,
    dateModified: article.publishedAt,
    wordCount: article.wordCount,
    articleSection: article.category?.name,
    keywords: article.tags.map((tag) => tag.name),
    inLanguage: 'en',
    author: {
      '@type': 'Person',
      name: article.author.displayName,
      url: absoluteUrl(`/en/authors/${article.author.username}`),
      image: article.author.avatarUrl ? absoluteUrl(article.author.avatarUrl) : undefined,
    },
    publisher: ORGANIZATION,
  };
}

export function authorStructuredData(author: PublicAuthor) {
  const url = absoluteUrl(`/en/authors/${author.username}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    mainEntity: {
      '@type': 'Person',
      name: author.displayName,
      alternateName: `@${author.username}`,
      description: author.bio || undefined,
      image: author.avatarUrl ? absoluteUrl(author.avatarUrl) : undefined,
      url,
    },
  };
}
