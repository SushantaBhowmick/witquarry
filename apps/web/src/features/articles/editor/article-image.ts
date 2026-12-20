import { Node, mergeAttributes } from '@tiptap/core';
import { articleImageUrl } from '../article-renderer';

export type ArticleImageAttrs = { assetId: string; alt: string; caption: string; credit: string };

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    articleImage: {
      insertArticleImage: (attrs: ArticleImageAttrs) => ReturnType;
    };
  }
}

/**
 * Inline article image. It stores only an uploaded asset ID plus text, never a URL, so
 * pasted or external images can't enter a document; only `figure[data-asset-id]` parses.
 */
export const ArticleImage = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    const text = (name: string) => ({
      default: '',
      rendered: false,
      parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`) ?? '',
    });
    return {
      assetId: { default: null, rendered: false, parseHTML: (element: HTMLElement) => element.getAttribute('data-asset-id') },
      alt: text('alt'),
      caption: text('caption'),
      credit: text('credit'),
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-asset-id]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { assetId, alt, caption, credit } = node.attrs as ArticleImageAttrs;
    const figcaption = [caption, credit].filter(Boolean).join(' · ');
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-asset-id': assetId,
        'data-alt': alt,
        'data-caption': caption,
        'data-credit': credit,
      }),
      ['img', { src: articleImageUrl(assetId) ?? '', alt, draggable: 'false' }],
      ...(figcaption ? [['figcaption', {}, figcaption]] : []),
    ];
  },

  addCommands() {
    return {
      insertArticleImage:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});
