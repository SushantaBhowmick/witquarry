import type { PublicUser } from '../api/types';

export type AuthStatus =
  | 'loading'
  | 'anonymous'
  | 'authenticated'
  | 'mfa_required'
  | 'mfa_enrollment_required'
  | 'expired';

export type AuthState = {
  status: AuthStatus;
  user: PublicUser | null;
  challengeId: string | null;
  errorCode: string | null;
};

export const STAFF_ROLES = new Set([
  'EDITOR',
  'PUBLISHER',
  'TRANSLATOR',
  'MARKETING',
  'FINANCE',
  'MODERATOR',
  'SUPPORT',
  'OWNER',
]);

export function isStaff(roles: readonly string[]): boolean {
  return roles.some((role) => STAFF_ROLES.has(role));
}

export function isAuthor(roles: readonly string[]): boolean {
  return roles.includes('AUTHOR') || roles.includes('OWNER');
}

/** The user's name, falling back to the email's local part for unnamed accounts. */
export function displayName(user: PublicUser): string {
  return user.fullName?.trim() || user.email.split('@')[0] || user.email;
}

export function hasPermission(
  user: PublicUser | null,
  permission: string,
): boolean {
  return Boolean(user?.permissions.includes(permission));
}
