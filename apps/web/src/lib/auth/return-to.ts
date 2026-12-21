import { routing } from '@/i18n/routing';

const MAX_LENGTH = 512;
// Auth steps never make sense as a destination and would loop back into sign-in.
const AUTH_STEPS = /^\/[a-z]{2}\/(login|register|mfa|onboarding|verify-email|reset-password|forgot-password)(\/|\?|#|$)/;
// Control characters, whitespace and backslashes have no place in an internal path.
const UNSAFE_CHARACTERS = /[\p{Cc}\s\\]/u;

/**
 * Accepts only an internal, locale-prefixed app path (with optional query) and otherwise
 * falls back to the account page. Encoded tricks are judged on their decoded form too.
 */
export function sanitizeReturnTo(value: string | null | undefined, locale: string): string {
  const fallback = `/${locale}/me`;
  if (!value || value.length > MAX_LENGTH) {
    return fallback;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return fallback;
  }
  for (const candidate of [value, decoded]) {
    if (
      !candidate.startsWith('/') ||
      candidate.includes('//') ||
      UNSAFE_CHARACTERS.test(candidate)
    ) {
      return fallback;
    }
  }
  // Resolve against a throwaway origin, then judge the normalized path (dot segments removed).
  const resolved = new URL(value, 'http://internal.invalid');
  const [, pathLocale] = resolved.pathname.split('/');
  if (
    resolved.origin !== 'http://internal.invalid' ||
    !(routing.locales as readonly string[]).includes(pathLocale ?? '') ||
    AUTH_STEPS.test(resolved.pathname)
  ) {
    return fallback;
  }
  const safeHash = /^#[a-zA-Z0-9_-]+$/.test(resolved.hash) ? resolved.hash : '';
  return `${resolved.pathname}${resolved.search}${safeHash}`;
}

/** Appends a still-unvalidated return path to an auth step; the next step re-sanitizes it. */
export function withReturnTo(step: string, returnTo: string | null | undefined): string {
  return returnTo ? `${step}?returnTo=${encodeURIComponent(returnTo)}` : step;
}
