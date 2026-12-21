import { describe, expect, it } from 'vitest';
import type { PublicArticle, PublicAuthor } from '@/lib/public/types';
import { jsonLd } from '@/lib/site/site';
import { articleStructuredData, authorStructuredData } from './structured-data';

const PRIVATE = /@example\.com|1990-02-28|storage|objectKey|notes|lockVersion|revision|draft/i;

/** Extra keys stand in for anything a future API change might add by mistake. */
const article = {
  id: '6f1c6a2e-0d55-4f0c-9b7e-2d0f6f2f0a11',
  publishedRevisionId: 'rev-1',
  slug: 'how-tides-work',
  contentType: 'ARTICLE',
  title: 'How tides work',
  subtitle: 'The moon, the sun and the oceans.',
  cover: { url: '/api/v1/public/media/cover-id', width: 1600, height: 900, alt: 'Waves', credit: 'NOAA' },
  category: { slug: 'science', name: 'Science' },
  author: {
    id: '0b6f2d47-58a4-4c7e-9f3e-6a1d2c3b4e5f',
    username: 'mira-stone',
    displayName: 'Mira Stone',
    avatarUrl: '/api/v1/public/media/avatar-id',
    bio: 'Writes about the sea.',
    followerCount: 12,
  },
  reactions: { likes: 7, dislikes: 1 },
  readingMinutes: 4,
  firstPublishedAt: '2026-12-01T10:00:00.000Z',
  publishedAt: '2026-12-05T10:00:00.000Z',
  content: { type: 'doc', content: [] },
  images: {},
  topics: [{ slug: 'oceans', name: 'Oceans' }],
  tags: [{ slug: 'moon', name: 'Moon' }],
  sources: [{ title: 'NOAA', url: 'https://oceanservice.noaa.gov/' }],
  wordCount: 900,
  seo: { title: '', description: 'Why the sea rises twice a day.' },
} satisfies PublicArticle;

const leaky = {
  ...article,
  email: 'mira@example.com',
  author: { ...article.author, email: 'mira@example.com', dateOfBirth: '1990-02-28' },
  sources: [{ ...article.sources[0], notes: 'private notes' }],
  storageKey: 'media/private/objectKey',
} as unknown as PublicArticle;

describe('articleStructuredData', () => {
  it('describes the published article with absolute URLs', () => {
    expect(articleStructuredData(article)).toMatchObject({
      '@type': 'BlogPosting',
      url: 'http://localhost:3000/en/articles/how-tides-work',
      headline: 'How tides work',
      description: 'Why the sea rises twice a day.',
      image: ['http://localhost:3000/api/v1/public/media/cover-id'],
      datePublished: article.firstPublishedAt,
      dateModified: article.publishedAt,
      articleSection: 'Science',
      keywords: ['Moon'],
      author: {
        '@type': 'Person',
        name: 'Mira Stone',
        url: 'http://localhost:3000/en/authors/mira-stone',
        image: 'http://localhost:3000/api/v1/public/media/avatar-id',
      },
      publisher: { '@type': 'Organization', name: 'Witquarry' },
    });
  });

  it('never copies fields it was not built from', () => {
    expect(jsonLd(articleStructuredData(leaky))).not.toMatch(PRIVATE);
  });
});

describe('authorStructuredData', () => {
  it('describes the public profile only', () => {
    const author = {
      id: '0b6f2d47-58a4-4c7e-9f3e-6a1d2c3b4e5f',
      followerCount: 12,
      username: 'mira-stone',
      displayName: 'Mira Stone',
      avatarUrl: null,
      bio: '',
      articleCount: 2,
      interests: [],
      email: 'mira@example.com',
      dateOfBirth: '1990-02-28',
    } as PublicAuthor;
    const data = authorStructuredData(author);
    expect(data).toMatchObject({
      '@type': 'ProfilePage',
      mainEntity: { '@type': 'Person', name: 'Mira Stone', alternateName: '@mira-stone' },
    });
    expect(data.mainEntity.image).toBeUndefined();
    expect(jsonLd(data)).not.toMatch(PRIVATE);
  });
});

describe('jsonLd', () => {
  it('cannot close its script tag', () => {
    expect(jsonLd({ headline: '</script><script>alert(1)</script>' })).not.toContain('<');
  });
});
