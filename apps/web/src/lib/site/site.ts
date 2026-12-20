/** Server-side values resolved and validated in next.config.ts. */
export const SITE_ORIGIN = process.env.WITQUARRY_SITE_ORIGIN ?? 'http://localhost:3000';
export const SITE_INDEXING = process.env.WITQUARRY_INDEXING === 'true';

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_ORIGIN).toString();
}

/** JSON for a <script type="application/ld+json"> body; `<` is escaped so content can't close the tag. */
export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
