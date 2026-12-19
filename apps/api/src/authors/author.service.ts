import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { cleanText } from '../common/text.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { CatalogService } from '../auth/catalog.service.js';
import { authError } from '../auth/http.js';
import { MailerService } from '../auth/mailer.service.js';
import { MediaService } from '../media/media.service.js';
import { resolveContentLocale } from '../topics/catalog.js';
import { TopicService } from '../topics/topic.service.js';
import {
  AUTHOR_WITH_INTERESTS,
  grantAuthorRole,
  lockAuthor,
  replaceAuthorInterests,
  revokeAuthorRole,
  toAuthorView,
  type AuthorView,
} from './author-access.js';
import { parseDateOfBirth } from './date-of-birth.js';
import { CREATOR_TERMS_VERSION } from './terms.js';
import {
  normalizeUsername,
  usernameBase,
  usernameProblem,
  type UsernameProblem,
} from './username.js';

export const DISPLAY_NAME_MAX = 80;
export const BIO_MAX = 280;

export type OnboardingInput = {
  displayName: string;
  username: string;
  dateOfBirth: string;
  bio?: string | null;
  topicIds: string[];
  termsVersion: string;
  acceptTerms: boolean;
  avatarAssetId?: string;
  useAccountPhoto?: boolean;
};

export type AuthorAvatarChoice = { assetId?: string; useAccountPhoto?: boolean };

const AUTHOR_PHOTO_PURPOSES = ['AUTHOR_AVATAR'] as const;

export type UsernameCheck = {
  username: string;
  available: boolean;
  reason: UsernameProblem | 'taken' | null;
};

const EDITABLE = new Set(['DRAFT_ONLY', 'ACTIVE']);

@Injectable()
export class AuthorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly catalog: CatalogService,
    private readonly mailer: MailerService,
    private readonly topics: TopicService,
    private readonly media: MediaService,
  ) {}

  async me(auth: AuthState): Promise<AuthorView | null> {
    const author = await this.prisma.client.authorProfile.findUnique({
      where: { userId: auth.userId },
      include: AUTHOR_WITH_INTERESTS,
    });
    return author ? toAuthorView(author, resolveContentLocale(auth.locale)) : null;
  }

  async onboardingContext(auth: AuthState) {
    const locale = resolveContentLocale(auth.locale);
    const [existing, reading] = await Promise.all([
      this.prisma.client.authorProfile.findUnique({
        where: { userId: auth.userId },
        select: { id: true },
      }),
      this.prisma.client.readingInterest.findMany({
        where: { userId: auth.userId, topic: { isActive: true } },
        select: { topicId: true },
        orderBy: { topic: { displayOrder: 'asc' } },
      }),
    ]);
    const fromReading = reading.length > 0;
    const suggested = fromReading
      ? reading.map((item) => item.topicId)
      : (await this.topics.defaults(locale)).map((topic) => topic.id);
    return {
      hasProfile: existing !== null,
      termsVersion: CREATOR_TERMS_VERSION,
      displayName: auth.fullName ?? '',
      username: await this.suggestUsername(auth),
      suggestedTopicIds: suggested.slice(0, 5),
      suggestionSource: fromReading ? ('reading' as const) : ('default' as const),
    };
  }

  async checkUsername(raw: string): Promise<UsernameCheck> {
    const username = normalizeUsername(raw);
    const problem = usernameProblem(username);
    if (problem) {
      return { username, available: false, reason: problem };
    }
    const taken = await this.prisma.client.authorProfile.findUnique({
      where: { username },
      select: { id: true },
    });
    return { username, available: !taken, reason: taken ? 'taken' : null };
  }

  async onboard(
    auth: AuthState,
    input: OnboardingInput,
    requestId?: string | null,
  ): Promise<AuthorView> {
    const displayName = cleanText(input.displayName, DISPLAY_NAME_MAX, 2);
    const bio = input.bio?.trim() ? cleanText(input.bio, BIO_MAX) : undefined;
    const username = normalizeUsername(input.username);
    const dateOfBirth = parseDateOfBirth(input.dateOfBirth);
    if (!displayName || bio === null) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }
    const problem = usernameProblem(username);
    if (problem) {
      throw authError(
        400,
        problem === 'reserved' ? 'USERNAME_RESERVED' : 'USERNAME_INVALID',
        'This username cannot be used',
      );
    }
    if (!dateOfBirth) {
      throw authError(400, 'DATE_OF_BIRTH_INVALID', 'Enter a valid date of birth');
    }
    if (!input.acceptTerms) {
      throw authError(400, 'TERMS_NOT_ACCEPTED', 'Accept the creator guidelines to continue');
    }
    if (input.termsVersion !== CREATOR_TERMS_VERSION) {
      throw authError(409, 'TERMS_OUTDATED', 'The creator guidelines changed. Review them again.');
    }
    await this.catalog.ensureReady();

    let author;
    try {
      author = await this.prisma.client.$transaction(async (tx) => {
        await lockAuthor(tx, auth.userId);
        const user = await tx.user.findUnique({ where: { id: auth.userId } });
        if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
          throw authError(403, 'ACCOUNT_UNAVAILABLE', 'This account is not available');
        }
        // Covers suspended and inactive profiles too: onboarding cannot reset status.
        const existing = await tx.authorProfile.findUnique({ where: { userId: auth.userId } });
        if (existing) {
          throw authError(409, 'AUTHOR_PROFILE_EXISTS', 'An author profile already exists');
        }
        const topicIds = await this.topics.requireSelectable(tx, input.topicIds);
        const taken = await tx.authorProfile.findUnique({ where: { username } });
        if (taken) {
          throw authError(409, 'USERNAME_TAKEN', 'This username is already taken');
        }
        const avatarAssetId =
          input.avatarAssetId || input.useAccountPhoto
            ? await this.resolveAvatar(tx, auth.userId, {
                assetId: input.avatarAssetId,
                useAccountPhoto: input.useAccountPhoto,
              })
            : null;

        const now = new Date();
        const created = await tx.authorProfile.create({
          data: {
            userId: auth.userId,
            displayName,
            username,
            bio: bio ?? null,
            avatarAssetId,
            status: 'DRAFT_ONLY',
            onboardedAt: now,
            interests: { create: topicIds.map((topicId) => ({ topicId })) },
          },
          include: AUTHOR_WITH_INTERESTS,
        });
        await tx.user.update({ where: { id: auth.userId }, data: { dateOfBirth } });
        await tx.creatorTermsAcceptance.upsert({
          where: { userId_version: { userId: auth.userId, version: CREATOR_TERMS_VERSION } },
          update: {},
          create: { userId: auth.userId, version: CREATOR_TERMS_VERSION, acceptedAt: now },
        });
        await grantAuthorRole(tx, auth.userId, null);
        await this.audit.record(
          {
            action: 'author.onboarded',
            targetType: 'author',
            actorId: auth.userId,
            targetId: created.id,
            requestId,
            metadata: {
              termsVersion: CREATOR_TERMS_VERSION,
              topics: topicIds.length,
              photo: avatarAssetId !== null,
            },
          },
          tx,
        );
        return { created, user };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = JSON.stringify(error.meta ?? {});
        throw target.includes('username')
          ? authError(409, 'USERNAME_TAKEN', 'This username is already taken')
          : authError(409, 'AUTHOR_PROFILE_EXISTS', 'An author profile already exists');
      }
      throw error;
    }

    await this.mailer.send(author.user, {
      kind: 'author-onboarded',
      displayName: author.created.displayName,
      username: author.created.username,
      link: this.mailer.url(author.user.locale, '/creator'),
    });
    return toAuthorView(author.created, resolveContentLocale(auth.locale));
  }

  async update(
    auth: AuthState,
    input: { displayName?: string; bio?: string | null },
    requestId?: string | null,
  ): Promise<AuthorView> {
    const displayName =
      input.displayName === undefined ? undefined : cleanText(input.displayName, DISPLAY_NAME_MAX, 2);
    const bio =
      input.bio === undefined ? undefined : input.bio?.trim() ? cleanText(input.bio, BIO_MAX) : '';
    if (displayName === null || bio === null) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }

    return this.mutateOwn(auth, async (tx, author) => {
      await tx.authorProfile.update({
        where: { id: author.id },
        data: { displayName, bio: bio === '' ? null : bio },
      });
      const fields = [displayName !== undefined && 'displayName', bio !== undefined && 'bio']
        .filter(Boolean)
        .join(',');
      await this.audit.record(
        {
          action: 'author.profile.updated',
          targetType: 'author',
          actorId: auth.userId,
          targetId: author.id,
          requestId,
          metadata: { fields },
        },
        tx,
      );
    });
  }

  async setInterests(
    auth: AuthState,
    topicIds: string[],
    requestId?: string | null,
  ): Promise<AuthorView> {
    return this.mutateOwn(auth, async (tx, author) => {
      const ids = await this.topics.requireSelectable(tx, topicIds);
      await replaceAuthorInterests(tx, author.id, ids);
      await this.audit.record(
        {
          action: 'author.interests.updated',
          targetType: 'author',
          actorId: auth.userId,
          targetId: author.id,
          requestId,
          metadata: { topics: ids.length },
        },
        tx,
      );
    });
  }

  /** Sets, replaces or (with null) removes the author photo. */
  async setAvatar(
    auth: AuthState,
    choice: AuthorAvatarChoice | null,
    requestId?: string | null,
  ): Promise<AuthorView> {
    let previous: string | null = null;
    const view = await this.mutateOwn(auth, async (tx, author) => {
      const next = choice ? await this.resolveAvatar(tx, auth.userId, choice) : null;
      const current = await tx.authorProfile.findUniqueOrThrow({
        where: { id: author.id },
        select: { avatarAssetId: true },
      });
      if (current.avatarAssetId === next) {
        return;
      }
      await tx.authorProfile.update({ where: { id: author.id }, data: { avatarAssetId: next } });
      await this.audit.record(
        {
          action: next ? 'author.avatar.updated' : 'author.avatar.removed',
          targetType: 'author',
          actorId: auth.userId,
          targetId: author.id,
          requestId,
          metadata: next ? { source: choice?.useAccountPhoto ? 'account' : 'upload' } : undefined,
        },
        tx,
      );
      previous = current.avatarAssetId;
    });
    await this.media.discard(previous);
    return view;
  }

  async deactivate(auth: AuthState, requestId?: string | null): Promise<AuthorView> {
    return this.mutateOwn(auth, async (tx, author) => {
      await tx.authorProfile.update({ where: { id: author.id }, data: { status: 'INACTIVE' } });
      await revokeAuthorRole(tx, auth.userId);
      await this.audit.record(
        {
          action: 'author.deactivated',
          targetType: 'author',
          actorId: auth.userId,
          targetId: author.id,
          requestId,
        },
        tx,
      );
    });
  }

  /** Undoes a voluntary deactivation only; suspensions need an administrator. */
  async reactivate(auth: AuthState, requestId?: string | null): Promise<AuthorView> {
    await this.catalog.ensureReady();
    return this.mutateOwn(
      auth,
      async (tx, author) => {
        await tx.authorProfile.update({ where: { id: author.id }, data: { status: 'DRAFT_ONLY' } });
        await grantAuthorRole(tx, auth.userId, null);
        await this.audit.record(
          {
            action: 'author.reactivated',
            targetType: 'author',
            actorId: auth.userId,
            targetId: author.id,
            requestId,
          },
          tx,
        );
      },
      new Set(['INACTIVE']),
    );
  }

  private async mutateOwn(
    auth: AuthState,
    change: (
      tx: Prisma.TransactionClient,
      author: { id: string; status: string },
    ) => Promise<void>,
    allowed: ReadonlySet<string> = EDITABLE,
  ): Promise<AuthorView> {
    const author = await this.prisma.client.$transaction(async (tx) => {
      await lockAuthor(tx, auth.userId);
      const existing = await tx.authorProfile.findUnique({ where: { userId: auth.userId } });
      if (!existing) {
        throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
      }
      if (!allowed.has(existing.status)) {
        throw authError(
          409,
          existing.status === 'SUSPENDED' ? 'AUTHOR_SUSPENDED' : 'AUTHOR_NOT_EDITABLE',
          'This author profile cannot be changed in its current state',
        );
      }
      await change(tx, existing);
      return tx.authorProfile.findUniqueOrThrow({
        where: { id: existing.id },
        include: AUTHOR_WITH_INTERESTS,
      });
    });
    return toAuthorView(author, resolveContentLocale(auth.locale));
  }

  /**
   * An uploaded author photo, or the account photo only when explicitly chosen,
   * so a private account photo is never shown on the author profile by default.
   */
  private async resolveAvatar(
    tx: Prisma.TransactionClient,
    userId: string,
    choice: AuthorAvatarChoice,
  ): Promise<string> {
    if (Boolean(choice.useAccountPhoto) === Boolean(choice.assetId)) {
      throw authError(400, 'VALIDATION_ERROR', 'Choose one photo source');
    }
    if (choice.assetId) {
      await this.media.requireAttachable(tx, choice.assetId, AUTHOR_PHOTO_PURPOSES, userId);
      return choice.assetId;
    }
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { avatarAssetId: true },
    });
    if (!user.avatarAssetId) {
      throw authError(400, 'NO_ACCOUNT_PHOTO', 'Add an account photo first');
    }
    await this.media.requireAttachable(tx, user.avatarAssetId, ['USER_AVATAR'], userId);
    return user.avatarAssetId;
  }

  private async suggestUsername(auth: AuthState): Promise<string> {
    const base = usernameBase(auth.fullName, auth.email);
    const candidates = [base, ...Array.from({ length: 8 }, (_, i) => `${base}-${i + 2}`)];
    const taken = await this.prisma.client.authorProfile.findMany({
      where: { username: { in: candidates } },
      select: { username: true },
    });
    const used = new Set(taken.map((row) => row.username));
    return (
      candidates.find((candidate) => !used.has(candidate)) ??
      `${base}-${Math.floor(1000 + Math.random() * 9000)}`
    );
  }
}
