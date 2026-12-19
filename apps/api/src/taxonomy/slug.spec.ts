import { isSlug, slugify } from './slug.js';

describe('slugify', () => {
  it.each([
    ['AI Tools', 'ai-tools'],
    ['  ai   TOOLS ', 'ai-tools'],
    ['Café & Culture', 'cafe-and-culture'],
    ['C++ / Rust', 'c-rust'],
    ['---', ''],
    ['日本語', ''],
  ])('normalizes %j to %j', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('treats case and spacing variants as the same identity', () => {
    expect(slugify('Machine Learning')).toBe(slugify('machine-learning'));
  });

  it('caps the length without a trailing dash', () => {
    const slug = slugify(`${'word '.repeat(30)}`);
    expect(slug.length).toBeLessThanOrEqual(64);
    expect(isSlug(slug)).toBe(true);
  });

  it('validates explicit slugs', () => {
    expect(isSlug('editors-picks')).toBe(true);
    expect(isSlug('Editors')).toBe(false);
    expect(isSlug('a--b')).toBe(false);
    expect(isSlug('-a')).toBe(false);
  });
});
