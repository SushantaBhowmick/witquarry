import { apiRequest } from '@/lib/api/client';
import type { ReaderPreferences } from '@/lib/api/types';
import { sanitizeReturnTo } from './return-to';

/**
 * Where to go after sign-in: the one-time interest onboarding while it is
 * pending (carrying any return-to along), otherwise the sanitized return-to.
 */
export async function landingPath(returnTo: string | null, locale: string): Promise<string> {
  const target = sanitizeReturnTo(returnTo, locale);
  try {
    const preferences = await apiRequest<ReaderPreferences>('/me/preferences');
    if (preferences.onboardingStatus === 'PENDING') {
      const query = returnTo ? `?returnTo=${encodeURIComponent(target)}` : '';
      return `/${locale}/onboarding/interests${query}`;
    }
  } catch {
    // Onboarding is optional; never block sign-in on it.
  }
  return target;
}

/** Splits a locale-prefixed path for the next-intl router, keeping query and hash. */
export function splitLocalePath(path: string): { pathname: string; locale: string } {
  const hashIndex = path.indexOf('#');
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const [pathname, query = ''] = withoutHash.split('?');
  const [, locale = 'en', ...rest] = (pathname ?? '').split('/');
  return {
    pathname: `/${rest.join('/')}${query ? `?${query}` : ''}${hash}`,
    locale,
  };
}
