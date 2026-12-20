import { describe, expect, it } from 'vitest';
import { publicDetailPage } from './exists';

describe('publicDetailPage', () => {
  it.each([
    ['/en/articles/how-tides-work', { locale: 'en', kind: 'articles', key: 'how-tides-work' }],
    ['/en/authors/mira-stone/', { locale: 'en', kind: 'authors', key: 'mira-stone' }],
    ['/en/categories/science', { locale: 'en', kind: 'categories', key: 'science' }],
    ['/en/topics/oceans', { locale: 'en', kind: 'topics', key: 'oceans' }],
    ['/en/articles/bad%E0%A4%A', { locale: 'en', kind: 'articles', key: '' }],
  ])('checks the detail page %s', (path, expected) => {
    expect(publicDetailPage(path)).toEqual(expected);
  });

  it.each(['/en', '/en/articles', '/en/search', '/en/articles/a/b', '/en/creator/articles/x', '/en/tags/x'])(
    'leaves %s to the page itself',
    (path) => {
      expect(publicDetailPage(path)).toBeNull();
    },
  );
});
