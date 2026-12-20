import {
  RICH_TEXT_LIMITS,
  RichTextError,
  normalizeDocument,
  readingMinutes,
  safeUrl,
} from './rich-text.js';

const ASSET = '6f1c2f4e-8a7b-4c3d-9e2f-1a2b3c4d5e6f';

function doc(...content: unknown[]) {
  return { type: 'doc', content };
}

function paragraph(...content: unknown[]) {
  return { type: 'paragraph', content };
}

function text(value: string, marks?: unknown[]) {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function rejects(input: unknown) {
  expect(() => normalizeDocument(input)).toThrow(RichTextError);
}

describe('normalizeDocument', () => {
  it('keeps every supported block, mark and attribute', () => {
    const input = doc(
      { type: 'heading', attrs: { level: 2 }, content: [text('Intro')] },
      paragraph(
        text('Bold', [{ type: 'bold' }]),
        text(' and '),
        text('link', [{ type: 'link', attrs: { href: 'https://example.com/a', target: '_blank', rel: null, class: null } }]),
        { type: 'hardBreak' },
        text('code', [{ type: 'code' }, { type: 'underline' }, { type: 'strike' }, { type: 'italic' }]),
      ),
      { type: 'blockquote', content: [paragraph(text('Quoted'))] },
      { type: 'codeBlock', attrs: { language: 'TypeScript' }, content: [text('const a = 1;\nconst b = 2;')] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('One'))] }] },
      { type: 'orderedList', attrs: { start: 3, type: null }, content: [{ type: 'listItem', content: [paragraph(text('Three'))] }] },
      { type: 'horizontalRule' },
      { type: 'image', attrs: { assetId: ASSET.toUpperCase(), alt: ' A chart ', caption: 'Figure 1', credit: null } },
    );

    const { doc: result, imageIds, wordCount } = normalizeDocument(input);

    expect(imageIds).toEqual([ASSET]);
    expect(result.content[1].content?.[2].marks).toEqual([{ type: 'link', attrs: { href: 'https://example.com/a' } }]);
    expect(result.content[3].attrs).toEqual({ language: 'typescript' });
    expect(result.content[5].attrs).toEqual({ start: 3 });
    expect(result.content[7].attrs).toEqual({ assetId: ASSET, alt: 'A chart', caption: 'Figure 1' });
    expect(wordCount).toBeGreaterThan(10);
  });

  it('turns an empty document into one empty paragraph', () => {
    expect(normalizeDocument(doc()).doc).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });

  it('counts a word split across marks once', () => {
    expect(normalizeDocument(doc(paragraph(text('hel'), text('lo', [{ type: 'bold' }]), text(' world')))).wordCount).toBe(2);
  });

  it('rejects unknown nodes, marks and attributes', () => {
    rejects({ type: 'paragraph' });
    rejects(doc({ type: 'iframe', attrs: { src: 'https://example.com' } }));
    rejects(doc({ type: 'html', content: [text('<script>alert(1)</script>')] }));
    rejects(doc(paragraph(text('x', [{ type: 'highlight' }]))));
    rejects(doc({ type: 'paragraph', attrs: { style: 'color:red' }, content: [text('x')] }));
    rejects(doc(paragraph(text('x')), { type: 'heading', attrs: { level: 1 }, content: [text('H1')] }));
    rejects(doc({ type: 'image', attrs: { assetId: ASSET, src: 'https://evil.test/a.png' } }));
    rejects(doc({ type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } }));
  });

  it('rejects unsafe links', () => {
    for (const href of ['javascript:alert(1)', 'data:text/html,hi', 'vbscript:x', '//evil.test', '/relative', 'https://user:pw@example.com']) {
      rejects(doc(paragraph(text('x', [{ type: 'link', attrs: { href } }]))));
    }
    expect(() =>
      normalizeDocument(doc(paragraph(text('mail', [{ type: 'link', attrs: { href: 'mailto:a@example.com' } }])))),
    ).not.toThrow();
  });

  it('rejects invalid structure', () => {
    rejects(doc(text('loose text')));
    rejects(doc({ type: 'bulletList', content: [paragraph(text('not an item'))] }));
    rejects(doc({ type: 'bulletList', content: [] }));
    rejects(doc(paragraph({ type: 'heading', attrs: { level: 2 }, content: [text('x')] })));
    rejects(doc({ type: 'codeBlock', content: [text('x', [{ type: 'bold' }]), { type: 'hardBreak' }] }));
    rejects(doc(paragraph(text(''))));
    rejects(doc(paragraph(text('null\u0000byte'))));
  });

  it('enforces depth, size and image limits', () => {
    let nested: unknown = paragraph(text('deep'));
    for (let i = 0; i < RICH_TEXT_LIMITS.maxDepth; i += 1) {
      nested = { type: 'blockquote', content: [nested] };
    }
    rejects(doc(nested));
    rejects(doc(paragraph(text('a'.repeat(RICH_TEXT_LIMITS.maxTextNodeLength + 1)))));
    rejects(doc(...Array.from({ length: RICH_TEXT_LIMITS.maxImages + 1 }, () => ({ type: 'image', attrs: { assetId: ASSET } }))));
  });
});

describe('safeUrl', () => {
  it('accepts http(s) and normalizes', () => {
    expect(safeUrl(' https://Example.com/path?q=1 ')).toBe('https://example.com/path?q=1');
    expect(safeUrl('mailto:a@example.com')).toBeNull();
    expect(safeUrl('ftp://example.com')).toBeNull();
    expect(safeUrl('https://exa mple.com')).toBeNull();
  });
});

describe('readingMinutes', () => {
  it('rounds up with a one-minute floor', () => {
    expect(readingMinutes(0)).toBe(0);
    expect(readingMinutes(1)).toBe(1);
    expect(readingMinutes(450)).toBe(2);
    expect(readingMinutes(451)).toBe(3);
  });
});
