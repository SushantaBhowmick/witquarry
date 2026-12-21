export type TrafficSource =
  | 'DIRECT'
  | 'ORGANIC_SEARCH'
  | 'SOCIAL'
  | 'REFERRAL'
  | 'CAMPAIGN'
  | 'UNKNOWN';

export const ANALYTICS_SESSION_TIMEOUT_MINUTES = 30;
export const ANALYTICS_RAW_RETENTION_DAYS = 90;
export const QUALIFIED_READ_MIN_SECONDS = 30;
export const QUALIFIED_READ_MAX_SECONDS = 86_400;
export const QUALIFIED_READ_MIN_PROGRESS = 50;
export const MAX_CUSTOM_RANGE_DAYS = 366;

const SEARCH_DOMAINS = [
  'google.',
  'bing.com',
  'duckduckgo.com',
  'search.yahoo.com',
  'yahoo.com',
  'baidu.com',
  'yandex.',
  'ecosia.org',
  'search.brave.com',
  'kagi.com',
  'startpage.com',
];

const SOCIAL_DOMAINS = [
  'x.com',
  'twitter.com',
  't.co',
  'linkedin.com',
  'lnkd.in',
  'facebook.com',
  'fb.com',
  'm.facebook.com',
  'reddit.com',
  'old.reddit.com',
  'youtube.com',
  'youtu.be',
  'instagram.com',
  'threads.net',
  'bsky.app',
  'mastodon.social',
  'news.ycombinator.com',
];

const BOT_PATTERN =
  /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|go-http-client|scrapy|bytespider|gptbot|claudebot|ahrefs|semrush|mj12bot|dotbot|petalbot/i;

const PRIVATE_ROUTE_PREFIXES = ['/admin', '/creator', '/me', '/api', '/login', '/register', '/mfa'];

export function isKnownBot(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  return BOT_PATTERN.test(userAgent);
}

/**
 * Strips query string and hash, normalizes slashes, and rejects private/non-public routes.
 * Returns null if the route is ineligible for public analytics.
 */
export function sanitizeRoutePath(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;

  const withoutHash = trimmed.split('#')[0] ?? '';
  const pathname = (withoutHash.split('?')[0] ?? '').replace(/\/{2,}/g, '/');
  if (!pathname || pathname.length > 200) return null;

  // Strip leading locale prefix (/en, /hi, etc.) for eligibility check
  const withoutLocale = pathname.replace(/^\/[a-z]{2}(-[A-Z]{2})?(?=\/|$)/, '') || '/';
  const lower = withoutLocale.toLowerCase();

  for (const prefix of PRIVATE_ROUTE_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`)) {
      return null;
    }
  }
  if (lower.includes('/preview')) return null;

  return pathname;
}

export function classifyPageType(routePath: string): string {
  const withoutLocale = routePath.replace(/^\/[a-z]{2}(-[A-Z]{2})?(?=\/|$)/, '') || '/';
  if (withoutLocale === '/' || withoutLocale === '') return 'home';
  if (withoutLocale === '/articles') return 'articles';
  if (withoutLocale.startsWith('/articles/')) return 'article';
  if (withoutLocale === '/categories') return 'categories';
  if (withoutLocale.startsWith('/categories/')) return 'category';
  if (withoutLocale.startsWith('/topics/')) return 'topic';
  if (withoutLocale === '/authors') return 'authors';
  if (withoutLocale.startsWith('/authors/')) return 'author';
  if (withoutLocale === '/search') return 'search';
  return 'other';
}

export function sanitizeUtm(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/[\r\n\t\0]/g, '')
    .slice(0, 64);
  if (!cleaned) return null;
  // Reject email addresses or tokens that look like PII
  if (cleaned.includes('@') || /https?:\/\//i.test(cleaned)) return null;
  return cleaned;
}

export function extractReferrerDomain(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host.length > 120) return null;
    return host;
  } catch {
    return null;
  }
}

export function classifyTrafficSource(input: {
  referrer?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  ownHost?: string | null;
}): {
  trafficSource: TrafficSource;
  referrerDomain: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
} {
  const utmSource = sanitizeUtm(input.utmSource);
  const utmMedium = sanitizeUtm(input.utmMedium);
  const utmCampaign = sanitizeUtm(input.utmCampaign);
  const referrerDomain = extractReferrerDomain(input.referrer);
  const own = input.ownHost?.toLowerCase().replace(/^www\./, '') ?? null;

  if (utmSource || utmMedium || utmCampaign) {
    return {
      trafficSource: 'CAMPAIGN',
      referrerDomain: referrerDomain && referrerDomain !== own ? referrerDomain : null,
      utmSource,
      utmMedium,
      utmCampaign,
    };
  }

  if (!referrerDomain || (own && referrerDomain === own)) {
    return {
      trafficSource: 'DIRECT',
      referrerDomain: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
    };
  }

  if (
    SEARCH_DOMAINS.some((d) =>
      d.endsWith('.') ? referrerDomain.startsWith(d) || referrerDomain.includes(`.${d}`) : referrerDomain === d || referrerDomain.endsWith(`.${d}`),
    )
  ) {
    return {
      trafficSource: 'ORGANIC_SEARCH',
      referrerDomain,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
    };
  }

  if (
    SOCIAL_DOMAINS.some(
      (d) => referrerDomain === d || referrerDomain.endsWith(`.${d}`),
    )
  ) {
    return {
      trafficSource: 'SOCIAL',
      referrerDomain,
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
    };
  }

  return {
    trafficSource: 'REFERRAL',
    referrerDomain,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
  };
}

/**
 * Resolves country code ONLY when trusted proxy geo headers are explicitly enabled.
 * Never trusts arbitrary visitor-supplied headers.
 */
export function resolveCountryCode(
  headers: Record<string, string | string[] | undefined>,
  trustProxyGeo: boolean,
): string {
  if (!trustProxyGeo) return 'UNKNOWN';
  const raw = headers['cf-ipcountry'] ?? headers['x-vercel-ip-country'];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || typeof val !== 'string') return 'UNKNOWN';
  const code = val.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') {
    return code;
  }
  return 'UNKNOWN';
}

export function toUtcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export type DateRangePreset = 'today' | '7d' | '30d' | 'month' | 'quarter' | 'year' | 'custom';
export type DateGroupBy = 'day' | 'week' | 'month';

export type ResolvedDateRange = {
  preset: DateRangePreset;
  from: Date; // UTC 00:00:00.000
  to: Date; // UTC 00:00:00.000 inclusive date
  toExclusive: Date; // UTC 00:00:00.000 next day
  days: number;
};

function parseIsoDate(raw?: string): Date | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (formatUtcDate(parsed) !== raw) return null;
  return parsed;
}

export function resolveUtcDateRange(
  preset: DateRangePreset = '30d',
  fromStr?: string,
  toStr?: string,
  now: Date = new Date(),
): ResolvedDateRange {
  const today = toUtcDateOnly(now);
  let from: Date;
  let to: Date = today;

  switch (preset) {
    case 'today':
      from = today;
      break;
    case '7d':
      from = new Date(today.getTime() - 6 * 86_400_000);
      break;
    case '30d':
      from = new Date(today.getTime() - 29 * 86_400_000);
      break;
    case 'month':
      from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      break;
    case 'quarter': {
      const qMonth = Math.floor(today.getUTCMonth() / 3) * 3;
      from = new Date(Date.UTC(today.getUTCFullYear(), qMonth, 1));
      break;
    }
    case 'year':
      from = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
      break;
    case 'custom': {
      const parsedFrom = parseIsoDate(fromStr);
      const parsedTo = parseIsoDate(toStr);
      if (parsedFrom && parsedTo && parsedFrom <= parsedTo) {
        from = parsedFrom;
        to = parsedTo > today ? today : parsedTo;
      } else {
        from = new Date(today.getTime() - 29 * 86_400_000);
      }
      break;
    }
  }

  let days = Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1;
  if (days > MAX_CUSTOM_RANGE_DAYS) {
    from = new Date(to.getTime() - (MAX_CUSTOM_RANGE_DAYS - 1) * 86_400_000);
    days = MAX_CUSTOM_RANGE_DAYS;
  }

  const toExclusive = new Date(to.getTime() + 86_400_000);
  return { preset, from, to, toExclusive, days };
}

export function bucketKeyForUtcDate(date: Date, groupBy: DateGroupBy): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  if (groupBy === 'month') {
    return `${y}-${String(m + 1).padStart(2, '0')}`;
  }
  if (groupBy === 'week') {
    // ISO-like Monday start of week in UTC
    const dow = date.getUTCDay(); // 0=Sun..6=Sat
    const diff = dow === 0 ? -6 : 1 - dow;
    const monday = new Date(Date.UTC(y, m, d + diff));
    return formatUtcDate(monday);
  }
  return formatUtcDate(date);
}
