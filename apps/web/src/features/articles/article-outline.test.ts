import { describe, expect, it } from 'vitest';
import type { RichTextNode } from '@/lib/api/types';
import { articleOutline, publicImageUrl } from './article-renderer';

const heading = (level: number, text: string): RichTextNode => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});

describe('articleOutline', () => {
  it('lists headings in order with stable, unique anchors', () => {
    const doc: RichTextNode = {
      type: 'doc',
      content: [
        heading(2, 'Why tides happen'),
        { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] },
        heading(3, 'The moon’s pull'),
        heading(2, 'Why tides happen'),
        heading(2, '!!!'),
        { type: 'blockquote', content: [heading(4, 'Nested Ünïcode')] },
      ],
    };
    expect(articleOutline(doc)).toEqual([
      { id: 'why-tides-happen', text: 'Why tides happen', level: 2 },
      { id: 'the-moon-s-pull', text: 'The moon’s pull', level: 3 },
      { id: 'why-tides-happen-2', text: 'Why tides happen', level: 2 },
      { id: 'section', text: '!!!', level: 2 },
      { id: 'nested-unicode', text: 'Nested Ünïcode', level: 4 },
    ]);
  });

  it('returns nothing for an article without headings', () => {
    expect(articleOutline({ type: 'doc', content: [{ type: 'paragraph' }] })).toEqual([]);
  });
});

describe('publicImageUrl', () => {
  it('points only valid asset IDs at the public media route', () => {
    const id = '0b8e2a54-3c1f-4c55-9f43-6a4d9a1f2b7e';
    expect(publicImageUrl(id)).toBe(`/api/v1/public/media/${id}`);
    expect(publicImageUrl('../../media/secret')).toBeNull();
    expect(publicImageUrl(42)).toBeNull();
  });
});
