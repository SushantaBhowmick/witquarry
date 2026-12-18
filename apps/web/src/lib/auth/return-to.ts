const SAFE_PREFIX = /^\/[a-z]{2}(\/|$)/;

export function sanitizeReturnTo(
  value: string | null | undefined,
  locale: string,
): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return `/${locale}/me`;
  }
  if (value.includes('://') || value.includes('\\')) {
    return `/${locale}/me`;
  }
  if (!SAFE_PREFIX.test(value)) {
    return `/${locale}/me`;
  }
  if (
    value.includes('/login') ||
    value.includes('/register') ||
    value.includes('/mfa/') ||
    value.includes('/onboarding/')
  ) {
    return `/${locale}/me`;
  }
  return value;
}
