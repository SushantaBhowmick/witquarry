/**
 * Server-side contract for the editor's structured JSON. Documents are rebuilt from an
 * allowlist of nodes, marks and attributes; anything else is rejected, never passed through.
 */
import { cleanText } from '../common/text.js';

export type RichTextMark = { type: string; attrs?: Record<string, string> };

export type RichTextNode = {
  type: string;
  attrs?: Record<string, string | number>;
  content?: RichTextNode[];
  text?: string;
  marks?: RichTextMark[];
};

export type RichTextDoc = { type: 'doc'; content: RichTextNode[] };

export const RICH_TEXT_LIMITS = {
  maxDepth: 12,
  maxNodes: 10_000,
  maxTextLength: 150_000,
  maxTextNodeLength: 20_000,
  maxImages: 40,
  maxUrlLength: 2048,
} as const;

export const IMAGE_ALT_MAX = 200;
export const IMAGE_CAPTION_MAX = 300;
export const IMAGE_CREDIT_MAX = 200;

export class RichTextError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'RichTextError';
  }
}

const BLOCKS = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'bulletList',
  'orderedList',
  'horizontalRule',
  'image',
]);
const INLINE = new Set(['text', 'hardBreak']);
const TEXT_ONLY = new Set(['text']);
const LIST_ITEMS = new Set(['listItem']);

/** Allowed children per node type; `null` marks leaf nodes. */
const CHILDREN: Record<string, ReadonlySet<string> | null> = {
  doc: BLOCKS,
  paragraph: INLINE,
  heading: INLINE,
  blockquote: BLOCKS,
  codeBlock: TEXT_ONLY,
  bulletList: LIST_ITEMS,
  orderedList: LIST_ITEMS,
  listItem: BLOCKS,
  horizontalRule: null,
  hardBreak: null,
  image: null,
  text: null,
};

/** Containers that would be meaningless (or invalid for the editor) when empty. */
const NON_EMPTY = new Set(['blockquote', 'bulletList', 'orderedList', 'listItem']);
const MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);
/** Editor-generated link attributes that are recomputed at render time. */
const LINK_RENDER_ATTRS = new Set(['target', 'rel', 'class', 'title']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_LANGUAGE = /^[a-z0-9#+.-]{1,32}$/i;
// Control characters except tab and newline, plus noncharacters.
const FORBIDDEN_TEXT = /(?![\t\n])\p{Cc}|[\uFFFE\uFFFF]/u;

export const EMPTY_DOC: RichTextDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Absolute http(s) URL (or mailto when allowed) without embedded credentials, or null. */
export function safeUrl(value: unknown, allowMailto = false): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  if (!text || text.length > RICH_TEXT_LIMITS.maxUrlLength || /[\s<>"]/.test(text)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol === 'mailto:') {
    return allowMailto && url.pathname.includes('@') ? url.href : null;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) {
    return null;
  }
  return url.username || url.password ? null : url.href;
}

export type NormalizedDocument = {
  doc: RichTextDoc;
  /** Asset IDs of inline images, in document order, without duplicates. */
  imageIds: string[];
  wordCount: number;
};

export function normalizeDocument(input: unknown): NormalizedDocument {
  const state = { nodes: 0, textLength: 0, images: [] as string[] };
  if (!isRecord(input) || input.type !== 'doc') {
    throw new RichTextError('root');
  }
  const doc = normalizeNode(input, 0, state) as RichTextDoc;
  if (doc.content.length === 0) {
    doc.content = [{ type: 'paragraph' }];
  }
  if (state.images.length > RICH_TEXT_LIMITS.maxImages) {
    throw new RichTextError('images');
  }
  return { doc, imageIds: [...new Set(state.images)], wordCount: countWords(plainText(doc)) };
}

type WalkState = { nodes: number; textLength: number; images: string[] };

function normalizeNode(input: unknown, depth: number, state: WalkState): RichTextNode {
  if (!isRecord(input) || typeof input.type !== 'string' || !(input.type in CHILDREN)) {
    throw new RichTextError('node');
  }
  if (depth > RICH_TEXT_LIMITS.maxDepth) {
    throw new RichTextError('depth');
  }
  state.nodes += 1;
  if (state.nodes > RICH_TEXT_LIMITS.maxNodes) {
    throw new RichTextError('size');
  }
  assertKeys(input, ['type', 'attrs', 'content', 'text', 'marks']);
  const type = input.type;

  if (type === 'text') {
    return normalizeText(input, state);
  }
  if (input.text !== undefined || input.marks !== undefined) {
    throw new RichTextError('node');
  }

  const node: RichTextNode = { type };
  const attrs = normalizeAttrs(type, input.attrs, state);
  if (attrs) {
    node.attrs = attrs;
  }

  const allowed = CHILDREN[type];
  if (input.content !== undefined) {
    if (!Array.isArray(input.content) || (allowed === null && input.content.length > 0)) {
      throw new RichTextError('content');
    }
    if (allowed && input.content.length > 0) {
      node.content = input.content.map((child) => {
        const normalized = normalizeNode(child, depth + 1, state);
        if (!allowed.has(normalized.type)) {
          throw new RichTextError('structure');
        }
        return normalized;
      });
    }
  }
  if (NON_EMPTY.has(type) && !node.content?.length) {
    throw new RichTextError('structure');
  }
  if (type === 'doc') {
    node.content ??= [];
  }
  return node;
}

function normalizeText(input: Record<string, unknown>, state: WalkState): RichTextNode {
  const text = input.text;
  if (
    typeof text !== 'string' ||
    text.length === 0 ||
    text.length > RICH_TEXT_LIMITS.maxTextNodeLength ||
    FORBIDDEN_TEXT.test(text) ||
    input.content !== undefined ||
    (input.attrs !== undefined && !isEmptyAttrs(input.attrs))
  ) {
    throw new RichTextError('text');
  }
  state.textLength += text.length;
  if (state.textLength > RICH_TEXT_LIMITS.maxTextLength) {
    throw new RichTextError('size');
  }
  const node: RichTextNode = { type: 'text', text };
  if (input.marks !== undefined) {
    if (!Array.isArray(input.marks)) {
      throw new RichTextError('mark');
    }
    const marks = new Map<string, RichTextMark>();
    for (const mark of input.marks) {
      const normalized = normalizeMark(mark);
      marks.set(normalized.type, normalized);
    }
    if (marks.size > 0) {
      node.marks = [...marks.values()];
    }
  }
  return node;
}

function normalizeMark(input: unknown): RichTextMark {
  if (!isRecord(input) || typeof input.type !== 'string' || !MARKS.has(input.type)) {
    throw new RichTextError('mark');
  }
  assertKeys(input, ['type', 'attrs']);
  if (input.type !== 'link') {
    if (input.attrs !== undefined && !isEmptyAttrs(input.attrs)) {
      throw new RichTextError('mark');
    }
    return { type: input.type };
  }
  const attrs = isRecord(input.attrs) ? input.attrs : null;
  const href = safeUrl(attrs?.href, true);
  if (!attrs || !href) {
    throw new RichTextError('link');
  }
  for (const [key, value] of Object.entries(attrs)) {
    if (key !== 'href' && !(LINK_RENDER_ATTRS.has(key) && (value === null || typeof value === 'string'))) {
      throw new RichTextError('link');
    }
  }
  return { type: 'link', attrs: { href } };
}

function normalizeAttrs(
  type: string,
  input: unknown,
  state: WalkState,
): Record<string, string | number> | undefined {
  const attrs = input === undefined ? {} : input;
  if (!isRecord(attrs)) {
    throw new RichTextError('attrs');
  }
  switch (type) {
    case 'heading': {
      assertKeys(attrs, ['level']);
      if (attrs.level !== 2 && attrs.level !== 3 && attrs.level !== 4) {
        throw new RichTextError('attrs');
      }
      return { level: attrs.level };
    }
    case 'orderedList': {
      assertKeys(attrs, ['start', 'type']);
      const start = attrs.start ?? 1;
      if (
        typeof start !== 'number' ||
        !Number.isInteger(start) ||
        start < 1 ||
        start > 100_000 ||
        (attrs.type !== undefined && attrs.type !== null)
      ) {
        throw new RichTextError('attrs');
      }
      return start === 1 ? undefined : { start };
    }
    case 'codeBlock': {
      assertKeys(attrs, ['language']);
      const language = attrs.language;
      if (language === undefined || language === null || language === '') {
        return undefined;
      }
      if (typeof language !== 'string' || !CODE_LANGUAGE.test(language)) {
        throw new RichTextError('attrs');
      }
      return { language: language.toLowerCase() };
    }
    case 'image': {
      assertKeys(attrs, ['assetId', 'alt', 'caption', 'credit']);
      if (typeof attrs.assetId !== 'string' || !UUID.test(attrs.assetId)) {
        throw new RichTextError('image');
      }
      const assetId = attrs.assetId.toLowerCase();
      state.images.push(assetId);
      const result: Record<string, string> = { assetId };
      for (const [key, max] of [
        ['alt', IMAGE_ALT_MAX],
        ['caption', IMAGE_CAPTION_MAX],
        ['credit', IMAGE_CREDIT_MAX],
      ] as const) {
        const value = optionalLine(attrs[key], max);
        if (value === null) {
          throw new RichTextError('image');
        }
        if (value) {
          result[key] = value;
        }
      }
      return result;
    }
    default:
      if (!isEmptyAttrs(attrs)) {
        throw new RichTextError('attrs');
      }
      return undefined;
  }
}

const CONTAINERS = new Set(['doc', 'blockquote', 'bulletList', 'orderedList', 'listItem']);

/** Text of a document with blocks separated by newlines. */
export function plainText(node: RichTextNode): string {
  if (node.type === 'text') {
    return node.text ?? '';
  }
  if (node.type === 'hardBreak') {
    return '\n';
  }
  return (node.content ?? []).map(plainText).join(CONTAINERS.has(node.type) ? '\n' : '');
}

const WORDS = new Intl.Segmenter('en', { granularity: 'word' });

export function countWords(text: string): number {
  let count = 0;
  for (const segment of WORDS.segment(text)) {
    if (segment.isWordLike) {
      count += 1;
    }
  }
  return count;
}

const WORDS_PER_MINUTE = 225;

export function readingMinutes(wordCount: number): number {
  return wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE));
}

/** Trimmed single-line text up to `max` characters; '' when absent, null when invalid. */
function optionalLine(value: unknown, max: number): string | null {
  if (value === undefined || value === null) {
    return '';
  }
  return cleanText(value, max, 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Editors sometimes emit attributes with null values; those carry no data and are dropped. */
function isEmptyAttrs(value: unknown): boolean {
  return isRecord(value) && Object.values(value).every((item) => item === null);
}

function assertKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new RichTextError('attrs');
    }
  }
}
