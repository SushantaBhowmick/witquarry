export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;

const USERNAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Route segments and identities a public author handle must never claim. */
export const RESERVED_USERNAMES = new Set([
  'about', 'account', 'admin', 'administrator', 'api', 'app', 'article', 'articles',
  'auth', 'author', 'authors', 'become-author', 'blog', 'contact', 'creator', 'creators',
  'dashboard', 'docs', 'edit', 'editor', 'en', 'explore', 'feed', 'forgot-password',
  'help', 'home', 'login', 'logout', 'me', 'mfa', 'moderator', 'new', 'null', 'official',
  'onboarding', 'owner', 'privacy', 'profile', 'register', 'reset-password', 'root',
  'search', 'security', 'sessions', 'settings', 'signin', 'signup', 'staff', 'support',
  'system', 'team', 'terms', 'topic', 'topics', 'undefined', 'verify-email', 'witquarry',
]);

export type UsernameProblem = 'invalid' | 'reserved';

/** One normalization for checks, storage and lookups. */
export function normalizeUsername(value: string): string {
  return value.normalize('NFKC').trim().replace(/^@/, '').toLowerCase();
}

export function usernameProblem(normalized: string): UsernameProblem | null {
  if (
    normalized.length < USERNAME_MIN_LENGTH ||
    normalized.length > USERNAME_MAX_LENGTH ||
    !USERNAME_PATTERN.test(normalized)
  ) {
    return 'invalid';
  }
  return RESERVED_USERNAMES.has(normalized) ? 'reserved' : null;
}

/** ASCII handle derived from a name or email; availability is checked separately. */
export function usernameBase(fullName: string | null, email: string): string {
  const slug = (value: string) =>
    value
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, USERNAME_MAX_LENGTH - 5)
      .replace(/-+$/g, '');
  for (const candidate of [slug(fullName ?? ''), slug(email.split('@')[0] ?? '')]) {
    if (candidate.length >= USERNAME_MIN_LENGTH && !RESERVED_USERNAMES.has(candidate)) {
      return candidate;
    }
  }
  return 'author';
}
