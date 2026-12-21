import type { Prisma, PrismaClient } from '@witquarry/database';
import { authError } from './http.js';

export const PERMISSIONS = [
  { key: 'article.create', description: 'Create an article' },
  { key: 'article.update.own', description: 'Update an article the user owns' },
  { key: 'article.update.assigned', description: 'Update an assigned article' },
  { key: 'article.submit.own', description: 'Submit or withdraw the user own article for review' },
  { key: 'editorial.queue.read', description: 'View the editorial queue' },
  { key: 'article.review', description: 'Open and preview submitted articles' },
  { key: 'article.changes.request', description: 'Request changes on a submitted article' },
  { key: 'article.approve', description: 'Approve or reject a submitted article' },
  { key: 'article.publish', description: 'Publish an approved article' },
  { key: 'article.unpublish', description: 'Unpublish an article' },
  { key: 'editorial.history.read', description: 'View editorial and publication history' },
  { key: 'author.read', description: 'View the author directory' },
  { key: 'author.suspend', description: 'Suspend or restore an author' },
  { key: 'topic.manage', description: 'Manage the topic catalog' },
  { key: 'category.manage', description: 'Manage editorial categories and their images' },
  { key: 'tag.manage', description: 'Manage content tags' },
  { key: 'media.upload.own', description: 'Upload the user own media' },
  { key: 'analytics.read.own', description: 'Read the user own analytics' },
  { key: 'analytics.read.aggregate', description: 'Read aggregate analytics' },
  { key: 'search.dictionary.manage', description: 'Manage the search alias dictionary' },
  { key: 'ai.generate', description: 'Generate internal AI proposals' },
  { key: 'ai.config.manage', description: 'Manage AI configuration' },
  { key: 'social.account.manage', description: 'Manage official social accounts' },
  { key: 'social.variant.approve', description: 'Approve a social variant' },
  { key: 'social.publish', description: 'Publish an approved social variant' },
  { key: 'jobs.retry', description: 'Retry a failed background job' },
  { key: 'user.suspend', description: 'Suspend or restore a user' },
  { key: 'moderation.review', description: 'Review moderation reports' },
  { key: 'comment.moderation.queue.read', description: 'View the comment moderation queue' },
  { key: 'comment.report.read', description: 'Review comment reports and details' },
  { key: 'comment.hide', description: 'Hide inappropriate comments' },
  { key: 'comment.restore', description: 'Restore hidden comments' },
  { key: 'comment.report.resolve', description: 'Resolve or dismiss comment reports' },
  { key: 'article.comments.manage', description: 'Enable or disable comments on an article' },
  { key: 'comment.moderation.history.read', description: 'View comment moderation audit history' },
  { key: 'finance.period.close', description: 'Close an earning period' },
  { key: 'finance.payout.approve', description: 'Approve a payout' },
  { key: 'finance.payout.reconcile', description: 'Reconcile a payout' },
  { key: 'finance.policy.manage', description: 'Manage finance policy' },
  { key: 'role.assign', description: 'Grant or revoke roles' },
  { key: 'audit.read', description: 'Read security audit events' },
] as const;

export const ROLE_KEYS = [
  'MEMBER',
  'AUTHOR',
  'EDITOR',
  'PUBLISHER',
  'TRANSLATOR',
  'MARKETING',
  'FINANCE',
  'MODERATOR',
  'SUPPORT',
  'OWNER',
] as const;

export type RoleKey = (typeof ROLE_KEYS)[number];
export type PermissionKey = (typeof PERMISSIONS)[number]['key'];

const ALL_PERMISSIONS = PERMISSIONS.map((permission) => permission.key);

export const ROLE_DEFINITIONS: Record<
  RoleKey,
  { description: string; permissions: readonly PermissionKey[] }
> = {
  MEMBER: { description: 'Verified reader', permissions: [] },
  AUTHOR: {
    description: 'Self-onboarded author',
    permissions: [
      'article.create',
      'article.update.own',
      'article.submit.own',
      'media.upload.own',
      'analytics.read.own',
    ],
  },
  EDITOR: {
    description: 'Reviews submissions; cannot publish or unpublish',
    permissions: [
      'article.update.assigned',
      'editorial.queue.read',
      'article.review',
      'article.changes.request',
      'article.approve',
      'editorial.history.read',
    ],
  },
  PUBLISHER: {
    description: 'Publishes approved articles; cannot review or approve',
    permissions: [
      'editorial.queue.read',
      'article.review',
      'article.publish',
      'article.unpublish',
      'editorial.history.read',
    ],
  },
  TRANSLATOR: {
    description: 'Translation staff',
    permissions: ['article.update.assigned'],
  },
  MARKETING: {
    description: 'Marketing staff',
    permissions: [
      'social.variant.approve',
      'social.publish',
      'analytics.read.aggregate',
    ],
  },
  FINANCE: {
    description: 'Finance staff',
    permissions: [
      'finance.period.close',
      'finance.payout.approve',
      'finance.payout.reconcile',
      'finance.policy.manage',
      'analytics.read.aggregate',
    ],
  },
  MODERATOR: {
    description: 'Moderation staff',
    permissions: [
      'moderation.review',
      'user.suspend',
      'comment.moderation.queue.read',
      'comment.report.read',
      'comment.hide',
      'comment.restore',
      'comment.report.resolve',
      'article.comments.manage',
      'comment.moderation.history.read',
    ],
  },
  SUPPORT: { description: 'Support staff', permissions: [] },
  OWNER: { description: 'Platform owner', permissions: ALL_PERMISSIONS },
};

const STAFF_ROLES = new Set<string>([
  'EDITOR',
  'PUBLISHER',
  'TRANSLATOR',
  'MARKETING',
  'FINANCE',
  'MODERATOR',
  'SUPPORT',
  'OWNER',
]);

export const SENSITIVE_PERMISSIONS = new Set<string>([
  'role.assign',
  'user.suspend',
  'author.suspend',
]);

/** Granted only by the author onboarding flow, never by the generic role API. */
export const ONBOARDING_ROLES = new Set<string>(['AUTHOR']);

export const REAUTH_WINDOW_MS = 10 * 60 * 1000;

export type DbClient = PrismaClient | Prisma.TransactionClient;

export function isRoleKey(value: string): value is RoleKey {
  return (ROLE_KEYS as readonly string[]).includes(value);
}

export function isPrivileged(roles: readonly string[]): boolean {
  return roles.some((role) => STAFF_ROLES.has(role));
}

export function permissionsCover(
  actor: ReadonlySet<string>,
  required: readonly string[],
): boolean {
  return required.every((permission) => actor.has(permission));
}

export function hasRecentReauth(at: Date | null, now = Date.now()): boolean {
  return at !== null && now - at.getTime() <= REAUTH_WINDOW_MS;
}

export function assertUnscoped(
  scopeType?: string | null,
  scopeId?: string | null,
): void {
  if (scopeType || scopeId) {
    throw authError(
      400,
      'UNSUPPORTED_SCOPE',
      'Scoped role delegation is not available',
    );
  }
}

export type AccessProfile = {
  roles: string[];
  permissions: Set<string>;
  privileged: boolean;
};

export async function loadAccessProfile(
  db: DbClient,
  userId: string,
): Promise<AccessProfile> {
  const grants = await db.userRole.findMany({
    where: { userId, revokedAt: null, scopeType: null, scopeId: null },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
    },
  });

  const roles = grants.map((grant) => grant.role.key).sort();
  const permissions = new Set<string>();
  for (const grant of grants) {
    for (const link of grant.role.permissions) {
      permissions.add(link.permission.key);
    }
  }

  return { roles, permissions, privileged: isPrivileged(roles) };
}

const CATALOG_KEYS = new Set<string>(ALL_PERMISSIONS);

/**
 * Brings system roles to their default catalog permissions. Links to permissions outside the
 * catalog were added by hand and are left alone.
 */
export async function seedAccessCatalog(db: PrismaClient): Promise<void> {
  for (const permission of PERMISSIONS) {
    await db.permission.upsert({
      where: { key: permission.key },
      update: { description: permission.description },
      create: permission,
    });
  }

  for (const key of ROLE_KEYS) {
    const definition = ROLE_DEFINITIONS[key];
    const role = await db.role.upsert({
      where: { key },
      update: { description: definition.description },
      create: { key, description: definition.description },
    });
    const desired = new Set<string>(definition.permissions);
    const current = await db.rolePermission.findMany({
      where: { roleId: role.id },
      include: { permission: true },
    });

    for (const link of current) {
      if (CATALOG_KEYS.has(link.permission.key) && !desired.has(link.permission.key)) {
        await db.rolePermission.delete({
          where: {
            roleId_permissionId: {
              roleId: role.id,
              permissionId: link.permissionId,
            },
          },
        });
      }
    }

    for (const permissionKey of desired) {
      const permission = await db.permission.findUniqueOrThrow({
        where: { key: permissionKey },
      });
      await db.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
}
