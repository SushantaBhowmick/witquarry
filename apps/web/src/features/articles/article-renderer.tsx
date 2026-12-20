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

function children(node: RichTextNode): ReactNode[] {
  return (node.content ?? []).map(renderNode);
}

function renderNode(node: RichTextNode, key: number): ReactNode {
  switch (node.type) {
    case 'text':
      return renderText(node, key);
    case 'paragraph':
      return <p key={key}>{children(node)}</p>;
    case 'heading': {
      const level = node.attrs?.level;
      const Tag = level === 3 ? 'h3' : level === 4 ? 'h4' : 'h2';
      return <Tag key={key}>{children(node)}</Tag>;
    }
    case 'blockquote':
      return <blockquote key={key}>{children(node)}</blockquote>;
    case 'bulletList':
      return <ul key={key}>{children(node)}</ul>;
    case 'orderedList': {
      const start = typeof node.attrs?.start === 'number' ? node.attrs.start : undefined;
      return (
        <ol key={key} start={start}>
          {children(node)}
        </ol>
      );
    }
    case 'listItem':
      return <li key={key}>{children(node)}</li>;
    case 'codeBlock':
      return (
        <pre key={key} data-language={text(node.attrs?.language) || undefined}>
          <code>{(node.content ?? []).map((child) => child.text ?? '').join('')}</code>
        </pre>
      );
    case 'horizontalRule':
      return <hr key={key} />;
    case 'hardBreak':
      return <br key={key} />;
    case 'image': {
      const src = articleImageUrl(node.attrs?.assetId);
      if (!src) {
        return null;
      }
      const caption = text(node.attrs?.caption);
      const credit = text(node.attrs?.credit);
      return (
        <figure key={key}>
          {/* eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies */}
          <img src={src} alt={text(node.attrs?.alt)} loading="lazy" />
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
 * can't inject markup or scripts even if validation were bypassed.
 */
export function ArticleRenderer({ doc, className }: { doc: RichTextNode; className?: string }) {
  return <div className={cn('article-prose', className)}>{doc.type === 'doc' ? children(doc) : null}</div>;
}
