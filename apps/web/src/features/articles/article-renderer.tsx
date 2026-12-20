import type { ReactNode } from 'react';
import type { RichTextNode } from '@/lib/api/types';
import { cn } from '@/lib/utils';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only absolute http(s) and mailto links are rendered as links; anything else becomes plain text. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:' ? url.href : null;
  } catch {
    return null;
  }
}

export function articleImageUrl(assetId: unknown): string | null {
  return typeof assetId === 'string' && UUID.test(assetId) ? `/api/v1/media/${assetId}` : null;
}

/** Anonymous image route; it only serves images that live content uses. */
export function publicImageUrl(assetId: unknown): string | null {
  return typeof assetId === 'string' && UUID.test(assetId) ? `/api/v1/public/media/${assetId}` : null;
}

export type OutlineEntry = { id: string; text: string; level: 2 | 3 | 4 };

function nodeText(node: RichTextNode): string {
  return node.type === 'text' ? (node.text ?? '') : (node.content ?? []).map(nodeText).join('');
}

/** Headings in reading order with stable, unique anchors; the renderer assigns the same IDs. */
export function articleOutline(doc: RichTextNode): OutlineEntry[] {
  const used = new Map<string, number>();
  const out: OutlineEntry[] = [];
  const visit = (node: RichTextNode) => {
    if (node.type === 'heading') {
      const level = node.attrs?.level === 3 ? 3 : node.attrs?.level === 4 ? 4 : 2;
      const text = nodeText(node).trim();
      const base =
        text
          .toLowerCase()
          .normalize('NFKD')
          .replace(/\p{M}+/gu, '')
          .replace(/[^\p{L}\p{N}]+/gu, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60) || 'section';
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      out.push({ id: seen ? `${base}-${seen + 1}` : base, text, level });
      return;
    }
    node.content?.forEach(visit);
  };
  visit(doc);
  return out;
}

type RenderOptions = {
  imageUrl: (assetId: unknown) => string | null;
  images?: Record<string, { width: number; height: number }>;
  anchors: string[] | null;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function renderText(node: RichTextNode, key: number): ReactNode {
  let out: ReactNode = node.text ?? '';
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
      case 'bold':
        out = <strong>{out}</strong>;
        break;
      case 'italic':
        out = <em>{out}</em>;
        break;
      case 'underline':
        out = <u>{out}</u>;
        break;
      case 'strike':
        out = <s>{out}</s>;
        break;
      case 'code':
        out = <code>{out}</code>;
        break;
      case 'link': {
        const href = safeHref(mark.attrs?.href);
        if (href) {
          out = (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
              {out}
            </a>
          );
        }
        break;
      }
      default:
        break;
    }
  }
  return <span key={key}>{out}</span>;
}

function children(node: RichTextNode, options: RenderOptions): ReactNode[] {
  return (node.content ?? []).map((child, key) => renderNode(child, key, options));
}

function renderNode(node: RichTextNode, key: number, options: RenderOptions): ReactNode {
  switch (node.type) {
    case 'text':
      return renderText(node, key);
    case 'paragraph':
      return <p key={key}>{children(node, options)}</p>;
    case 'heading': {
      const level = node.attrs?.level;
      const Tag = level === 3 ? 'h3' : level === 4 ? 'h4' : 'h2';
      return (
        <Tag key={key} id={options.anchors?.shift()}>
          {children(node, options)}
        </Tag>
      );
    }
    case 'blockquote':
      return <blockquote key={key}>{children(node, options)}</blockquote>;
    case 'bulletList':
      return <ul key={key}>{children(node, options)}</ul>;
    case 'orderedList': {
      const start = typeof node.attrs?.start === 'number' ? node.attrs.start : undefined;
      return (
        <ol key={key} start={start}>
          {children(node, options)}
        </ol>
      );
    }
    case 'listItem':
      return <li key={key}>{children(node, options)}</li>;
    case 'codeBlock':
      return (
        <pre key={key} data-language={text(node.attrs?.language) || undefined} tabIndex={0}>
          <code>{(node.content ?? []).map((child) => child.text ?? '').join('')}</code>
        </pre>
      );
    case 'horizontalRule':
      return <hr key={key} />;
    case 'hardBreak':
      return <br key={key} />;
    case 'image': {
      const src = options.imageUrl(node.attrs?.assetId);
      if (!src) {
        return null;
      }
      const caption = text(node.attrs?.caption);
      const credit = text(node.attrs?.credit);
      const size = options.images?.[text(node.attrs?.assetId)];
      return (
        <figure key={key}>
          {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API; the image optimizer would cache it beyond an unpublish */}
          <img
            src={src}
            alt={text(node.attrs?.alt)}
            width={size?.width}
            height={size?.height}
            loading="lazy"
            decoding="async"
          />
          {caption || credit ? (
            <figcaption>
              {caption}
              {credit ? <span className="article-credit">{credit}</span> : null}
            </figcaption>
          ) : null}
        </figure>
      );
    }
    default:
      return null;
  }
}

/**
 * Renders validated article JSON as React elements. Never uses raw HTML, so stored content
 * can't inject markup or scripts even if validation were bypassed. Private views keep the
 * session-checked image route; public reading passes `publicImageUrl` and heading anchors.
 */
export function ArticleRenderer({
  doc,
  className,
  imageUrl = articleImageUrl,
  images,
  outline,
}: {
  doc: RichTextNode;
  className?: string;
  imageUrl?: (assetId: unknown) => string | null;
  images?: Record<string, { width: number; height: number }>;
  outline?: OutlineEntry[];
}) {
  const options: RenderOptions = { imageUrl, images, anchors: outline ? outline.map((entry) => entry.id) : null };
  return <div className={cn('article-prose', className)}>{doc.type === 'doc' ? children(doc, options) : null}</div>;
}
