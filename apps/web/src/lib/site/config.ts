export type SiteConfig = {
  /** Canonical public origin for metadata, sitemap and structured data. */
  origin: string;
  /** True only for a production build that explicitly opts in. */
  indexing: boolean;
};

const DEFAULT_ORIGIN = 'http://localhost:3000';

/**
 * Resolves the canonical origin (WEB_ORIGIN, shared with the API) and whether search engines may
 * index the site. Indexing needs NODE_ENV=production and PUBLIC_INDEXING_ENABLED=true, so local,
 * preview and staging builds stay out of search results by default. Invalid values fail the build.
 */
export function resolveSiteConfig(env: Record<string, string | undefined>): SiteConfig {
  const origin = parseOrigin(env.WEB_ORIGIN);
  const flag = (env.PUBLIC_INDEXING_ENABLED ?? '').trim();
  if (flag !== '' && flag !== 'true' && flag !== 'false') {
    throw new Error('PUBLIC_INDEXING_ENABLED must be true or false');
  }
  const indexing = env.NODE_ENV === 'production' && flag === 'true';
  if (indexing && !origin.startsWith('https://')) {
    throw new Error('PUBLIC_INDEXING_ENABLED=true requires an https WEB_ORIGIN');
  }
  return { origin, indexing };
}

function parseOrigin(value: string | undefined): string {
  if (!value?.trim()) {
    return DEFAULT_ORIGIN;
  }
  try {
    const url = new URL(value.trim());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && url.origin === value.trim().replace(/\/$/, '')) {
      return url.origin;
    }
  } catch {
    // Reported below.
  }
  throw new Error('WEB_ORIGIN must be one explicit http(s) origin');
}
