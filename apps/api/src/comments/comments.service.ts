import { Injectable } from '@nestjs/common';
import type { Prisma } from '@witquarry/database';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import { AuditService } from '../auth/audit.service.js';
import { authError } from '../auth/http.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Paging } from '../public/public-content.service.js';
import { LIVE_ARTICLE } from '../public/public-eligibility.js';
import {
  COMMENT_DISPLAY_NAME_MAX,
  COMMENT_DISPLAY_NAME_MIN,
  COMMENT_MAX_LENGTH,
  type AdminModerationQueryDto,
  type CreateCommentDto,
  type ReportCommentDto,
  type UpdateCommentDto,
} from './dto.js';

const COMMENT_CREATE_LIMIT = 10;
const COMMENT_EDIT_LIMIT = 20;
const COMMENT_REPORT_LIMIT = 10;
const DUPLICATE_WINDOW_MS = 60_000;

export function normalizeCommentBody(raw: string): string {
  const normalized = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cc}\p{Cf}]/gu, (char) => (char === '\n' || char === '\t' ? char : ''))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!normalized) {
    throw authError(400, 'COMMENT_EMPTY', 'Comment cannot be empty');
  }
  if (normalized.length > COMMENT_MAX_LENGTH) {
    throw authError(400, 'COMMENT_TOO_LONG', `Comment must be ${COMMENT_MAX_LENGTH} characters or fewer`);
  }
  return normalized;
}

export function normalizeDisplayName(raw: string): string {
  const normalized = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized.length < COMMENT_DISPLAY_NAME_MIN || normalized.length > COMMENT_DISPLAY_NAME_MAX) {
    throw authError(
      400,
      'COMMENT_DISPLAY_NAME_INVALID',
      `Display name must be between ${COMMENT_DISPLAY_NAME_MIN} and ${COMMENT_DISPLAY_NAME_MAX} characters`,
    );
  }
  return normalized;
}

export type PublicCommentAuthor = {
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  isArticleAuthor: boolean;
};

export type PublicCommentItem = {
  id: string;
  parentId: string | null;
  status: 'VISIBLE' | 'HIDDEN' | 'DELETED';
  body: string | null;
  createdAt: string;
  editedAt: string | null;
  replyCount: number;
  author: PublicCommentAuthor | null;
};

const PUBLIC_COMMENT_USER_SELECT = {
  status: true,
  commentDisplayName: true,
  authorProfile: {
    select: {
      id: true,
      status: true,
      displayName: true,
      username: true,
      avatar: { select: { id: true, status: true } },
    },
  },
} as const satisfies Prisma.UserSelect;

type CommentWithUser = {
  id: string;
  parentId: string | null;
  body: string;
  status: 'VISIBLE' | 'HIDDEN' | 'DELETED';
  createdAt: Date;
  editedAt: Date | null;
  user: {
    status: string;
    commentDisplayName: string | null;
    authorProfile: {
      id: string;
      status: string;
      displayName: string;
      username: string;
      avatar: { id: string; status: string } | null;
    } | null;
  };
};

function toPublicComment(
  comment: CommentWithUser,
  articleAuthorId: string,
  replyCount: number,
): PublicCommentItem {
  const userActive = comment.user.status === 'ACTIVE';
  if (comment.status !== 'VISIBLE' || !userActive) {
    return {
      id: comment.id,
      parentId: comment.parentId,
      status: comment.status === 'DELETED' ? 'DELETED' : 'HIDDEN',
      body: null,
      createdAt: comment.createdAt.toISOString(),
      editedAt: null,
      replyCount,
      author: null,
    };
  }

  const profile = comment.user.authorProfile?.status === 'ACTIVE' ? comment.user.authorProfile : null;
  const author: PublicCommentAuthor = profile
    ? {
        displayName: profile.displayName,
        username: profile.username,
        avatarUrl: profile.avatar?.status === 'READY' ? `/api/v1/public/media/${profile.avatar.id}` : null,
        isArticleAuthor: profile.id === articleAuthorId,
      }
    : {
        displayName: comment.user.commentDisplayName ?? 'Member',
        username: null,
        avatarUrl: null,
        isArticleAuthor: false,
      };

  return {
    id: comment.id,
    parentId: comment.parentId,
    status: 'VISIBLE',
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
    editedAt: comment.editedAt ? comment.editedAt.toISOString() : null,
    replyCount,
    author,
  };
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  private async findLiveArticleBySlug(slug: string) {
    const locale = await this.prisma.client.articleLocale.findFirst({
      where: { ...LIVE_ARTICLE, locale: ARTICLE_LOCALE, slug },
      select: {
        articleId: true,
        slug: true,
        article: { select: { id: true, authorId: true, commentsEnabled: true } },
      },
    });
    if (!locale) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'The requested article was not found');
    }
    return locale.article;
  }

  private async findLiveArticleById(articleId: string) {
    const locale = await this.prisma.client.articleLocale.findFirst({
      where: { ...LIVE_ARTICLE, locale: ARTICLE_LOCALE, articleId },
      select: {
        articleId: true,
        article: { select: { id: true, authorId: true, commentsEnabled: true } },
      },
    });
    if (!locale) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'The requested article was not found');
    }
    return locale.article;
  }

  async listArticleComments(slug: string, paging: Paging) {
    const article = await this.findLiveArticleBySlug(slug);
    const activeVisibleReplyFilter: Prisma.CommentWhereInput = {
      status: 'VISIBLE',
      user: { status: 'ACTIVE' },
    };
    const rootWhere: Prisma.CommentWhereInput = {
      articleId: article.id,
      parentId: null,
      OR: [
        { status: 'VISIBLE', user: { status: 'ACTIVE' } },
        { replies: { some: activeVisibleReplyFilter } },
      ],
    };

    const [roots, total, visibleCount] = await Promise.all([
      this.prisma.client.comment.findMany({
        where: rootWhere,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: {
          id: true,
          parentId: true,
          body: true,
          status: true,
          createdAt: true,
          editedAt: true,
          user: { select: PUBLIC_COMMENT_USER_SELECT },
        },
      }),
      this.prisma.client.comment.count({ where: rootWhere }),
      this.prisma.client.comment.count({
        where: { articleId: article.id, status: 'VISIBLE', user: { status: 'ACTIVE' } },
      }),
    ]);

    const rootIds = roots.map((r) => r.id);
    const replyCounts =
      rootIds.length > 0
        ? await this.prisma.client.comment.groupBy({
            by: ['parentId'],
            where: {
              parentId: { in: rootIds },
              status: 'VISIBLE',
              user: { status: 'ACTIVE' },
            },
            _count: { _all: true },
          })
        : [];
    const countMap = new Map<string, number>(
      replyCounts.filter((r) => r.parentId !== null).map((r) => [r.parentId!, r._count._all]),
    );

    const items = roots.map((root) => toPublicComment(root, article.authorId, countMap.get(root.id) ?? 0));
    return {
      commentsEnabled: article.commentsEnabled,
      visibleCount,
      items,
      total,
    };
  }

  async listCommentReplies(slug: string, parentId: string, paging: Paging) {
    const article = await this.findLiveArticleBySlug(slug);
    const parent = await this.prisma.client.comment.findFirst({
      where: { id: parentId, articleId: article.id, parentId: null },
      select: { id: true },
    });
    if (!parent) {
      throw authError(404, 'COMMENT_NOT_FOUND', 'The requested comment thread was not found');
    }

    const where: Prisma.CommentWhereInput = {
      articleId: article.id,
      parentId: parent.id,
      status: 'VISIBLE',
      user: { status: 'ACTIVE' },
    };

    const [replies, total] = await Promise.all([
      this.prisma.client.comment.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: {
          id: true,
          parentId: true,
          body: true,
          status: true,
          createdAt: true,
          editedAt: true,
          user: { select: PUBLIC_COMMENT_USER_SELECT },
        },
      }),
      this.prisma.client.comment.count({ where }),
    ]);

    return {
      items: replies.map((reply) => toPublicComment(reply, article.authorId, 0)),
      total,
    };
  }

  async viewerArticleState(userId: string, articleId: string) {
    const [user, owned, reported] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: userId },
        select: {
          commentDisplayName: true,
          authorProfile: { select: { status: true, displayName: true } },
        },
      }),
      this.prisma.client.comment.findMany({
        where: { articleId, userId, status: { not: 'DELETED' } },
        select: { id: true },
      }),
      this.prisma.client.commentReport.findMany({
        where: { reporterUserId: userId, status: 'OPEN', comment: { articleId } },
        select: { commentId: true },
      }),
    ]);

    const activeAuthor = user?.authorProfile?.status === 'ACTIVE' ? user.authorProfile : null;
    const displayName = activeAuthor ? activeAuthor.displayName : (user?.commentDisplayName ?? null);

    return {
      identity: {
        displayName,
        isAuthor: Boolean(activeAuthor),
        needsDisplayName: !displayName,
      },
      ownedCommentIds: owned.map((c) => c.id),
      reportedCommentIds: reported.map((r) => r.commentId),
    };
  }

  async createComment(userId: string, articleId: string, dto: CreateCommentDto) {
    this.rateLimit.consume('comment-create', userId, COMMENT_CREATE_LIMIT, 60);
    const body = normalizeCommentBody(dto.body);
    const article = await this.findLiveArticleById(articleId);

    if (!article.commentsEnabled) {
      throw authError(403, 'COMMENTS_DISABLED', 'Comments are closed on this article');
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        commentDisplayName: true,
        authorProfile: { select: { id: true, status: true, displayName: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw authError(403, 'ACCOUNT_INACTIVE', 'Your account cannot post comments');
    }

    const hasPublicAuthor = user.authorProfile?.status === 'ACTIVE';
    if (!hasPublicAuthor && !user.commentDisplayName) {
      if (!dto.displayName) {
        throw authError(
          400,
          'COMMENT_DISPLAY_NAME_REQUIRED',
          'Choose a public display name before posting your first comment',
        );
      }
      const chosenName = normalizeDisplayName(dto.displayName);
      await this.prisma.client.user.update({
        where: { id: userId },
        data: { commentDisplayName: chosenName },
      });
    }

    if (dto.parentId) {
      const parent = await this.prisma.client.comment.findUnique({
        where: { id: dto.parentId },
        select: { id: true, articleId: true, parentId: true, status: true, user: { select: { status: true } } },
      });
      if (!parent || parent.articleId !== article.id) {
        throw authError(400, 'INVALID_PARENT_COMMENT', 'Parent comment does not belong to this article');
      }
      if (parent.parentId !== null) {
        throw authError(400, 'MAX_NESTING_EXCEEDED', 'Replies can only be added to top-level comments');
      }
      if (parent.status !== 'VISIBLE' || parent.user.status !== 'ACTIVE') {
        throw authError(400, 'PARENT_COMMENT_UNAVAILABLE', 'Cannot reply to an unavailable comment');
      }
    }

    const recentDuplicate = await this.prisma.client.comment.findFirst({
      where: {
        userId,
        articleId: article.id,
        parentId: dto.parentId ?? null,
        body,
        status: 'VISIBLE',
        createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
      },
      select: { id: true },
    });
    if (recentDuplicate) {
      throw authError(409, 'DUPLICATE_COMMENT', 'This comment was already posted');
    }

    const created = await this.prisma.client.comment.create({
      data: {
        articleId: article.id,
        userId,
        parentId: dto.parentId ?? null,
        body,
      },
      select: {
        id: true,
        parentId: true,
        body: true,
        status: true,
        createdAt: true,
        editedAt: true,
        user: { select: PUBLIC_COMMENT_USER_SELECT },
      },
    });

    return toPublicComment(created, article.authorId, 0);
  }

  async updateComment(userId: string, commentId: string, dto: UpdateCommentDto) {
    this.rateLimit.consume('comment-edit', userId, COMMENT_EDIT_LIMIT, 60);
    const body = normalizeCommentBody(dto.body);

    const existing = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        userId: true,
        articleId: true,
        status: true,
        body: true,
      },
    });
    if (!existing) {
      throw authError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    }
    if (existing.userId !== userId) {
      throw authError(403, 'FORBIDDEN', 'You can only edit your own comments');
    }
    if (existing.status !== 'VISIBLE') {
      throw authError(400, 'COMMENT_NOT_EDITABLE', 'This comment can no longer be edited');
    }

    const article = await this.findLiveArticleById(existing.articleId);
    const updated = await this.prisma.client.comment.update({
      where: { id: existing.id },
      data: { body, editedAt: new Date() },
      select: {
        id: true,
        parentId: true,
        body: true,
        status: true,
        createdAt: true,
        editedAt: true,
        user: { select: PUBLIC_COMMENT_USER_SELECT },
      },
    });

    const replyCount =
      updated.parentId === null
        ? await this.prisma.client.comment.count({
            where: { parentId: updated.id, status: 'VISIBLE', user: { status: 'ACTIVE' } },
          })
        : 0;

    return toPublicComment(updated, article.authorId, replyCount);
  }

  async deleteComment(userId: string, commentId: string) {
    const existing = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      select: { id: true, userId: true, status: true },
    });
    if (!existing) {
      throw authError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    }
    if (existing.userId !== userId) {
      throw authError(403, 'FORBIDDEN', 'You can only delete your own comments');
    }
    if (existing.status === 'DELETED') {
      return { id: existing.id, status: 'DELETED' as const };
    }

    // Users can always delete their own comments, even if the article is unpublished/archived or closed.
    await this.prisma.client.comment.update({
      where: { id: existing.id },
      data: {
        status: 'DELETED',
        deletedAt: new Date(),
        body: '',
      },
    });

    return { id: existing.id, status: 'DELETED' as const };
  }

  async reportComment(
    userId: string,
    commentId: string,
    dto: ReportCommentDto,
  ): Promise<{ id: string; status: string; reason: string; createdAt: string }> {
    this.rateLimit.consume('comment-report', userId, COMMENT_REPORT_LIMIT, 60);

    const comment = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        articleId: true,
        userId: true,
        body: true,
        status: true,
        user: { select: { status: true } },
      },
    });
    if (!comment || comment.status !== 'VISIBLE' || comment.user.status !== 'ACTIVE') {
      throw authError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    }
    if (comment.userId === userId) {
      throw authError(400, 'CANNOT_REPORT_OWN_COMMENT', 'You cannot report your own comment');
    }

    // Ensure the comment belongs to a currently live public article.
    await this.findLiveArticleById(comment.articleId);

    const existingOpen = await this.prisma.client.commentReport.findFirst({
      where: { commentId: comment.id, reporterUserId: userId, status: 'OPEN' },
      select: { id: true },
    });
    if (existingOpen) {
      throw authError(409, 'REPORT_ALREADY_OPEN', 'You have already reported this comment');
    }

    const description = dto.description?.trim() ? dto.description.trim() : null;
    const report = await this.prisma.client.commentReport.create({
      data: {
        commentId: comment.id,
        reporterUserId: userId,
        reason: dto.reason,
        description,
        reportedBody: comment.body,
      },
      select: { id: true, status: true, reason: true, createdAt: true },
    });

    return {
      id: report.id,
      status: report.status,
      reason: report.reason,
      createdAt: report.createdAt.toISOString(),
    };
  }

  async myComments(
    userId: string,
    paging: Paging,
  ): Promise<{
    items: Array<{
      id: string;
      parentId: string | null;
      body: string | null;
      status: string;
      createdAt: string;
      editedAt: string | null;
      article: { slug: string; title: string } | null;
    }>;
    total: number;
  }> {
    const where: Prisma.CommentWhereInput = { userId };
    const [comments, total] = await Promise.all([
      this.prisma.client.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: {
          id: true,
          articleId: true,
          parentId: true,
          body: true,
          status: true,
          createdAt: true,
          editedAt: true,
          deletedAt: true,
          article: {
            select: {
              archivedAt: true,
              author: { select: { status: true, user: { select: { status: true } } } },
              locales: {
                where: { locale: ARTICLE_LOCALE },
                select: {
                  slug: true,
                  publishedRevisionId: true,
                  firstPublishedAt: true,
                  publishedAt: true,
                  publishedRevision: { select: { title: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.client.comment.count({ where }),
    ]);

    const items = comments.map((comment) => {
      const locale = comment.article.locales[0];
      const articleLive =
        comment.article.archivedAt === null &&
        comment.article.author.status === 'ACTIVE' &&
        comment.article.author.user.status === 'ACTIVE' &&
        Boolean(locale?.slug && locale.publishedRevisionId && locale.firstPublishedAt && locale.publishedAt);

      return {
        id: comment.id,
        parentId: comment.parentId,
        body: comment.status === 'DELETED' ? null : comment.body,
        status: comment.status,
        createdAt: comment.createdAt.toISOString(),
        editedAt: comment.editedAt ? comment.editedAt.toISOString() : null,
        article: articleLive && locale?.slug
          ? { slug: locale.slug, title: locale.publishedRevision?.title ?? 'Article' }
          : null,
      };
    });

    return { items, total };
  }

  // --- Admin moderation operations ---

  async listReports(
    query: AdminModerationQueryDto,
    paging: Paging,
  ): Promise<{
    openCount: number;
    items: Array<{
      id: string;
      reason: string;
      description: string | null;
      reportedBody: string;
      status: string;
      resolutionNote: string | null;
      resolvedAt: string | null;
      createdAt: string;
      comment: {
        id: string;
        parentId: string | null;
        body: string;
        status: string;
        hiddenReason: string | null;
        createdAt: string;
        editedAt: string | null;
        author: {
          userId: string;
          email: string;
          status: string;
          displayName: string;
          username: string | null;
        };
      };
      article: {
        id: string;
        slug: string | null;
        title: string;
        commentsEnabled: boolean;
      };
    }>;
    total: number;
  }> {
    const statusFilter =
      query.status && query.status !== 'ALL'
        ? (query.status as 'OPEN' | 'RESOLVED' | 'DISMISSED')
        : undefined;
    const search = query.q?.trim();

    const where: Prisma.CommentReportWhereInput = {
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(search
        ? {
            OR: [
              { reportedBody: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
              { comment: { body: { contains: search, mode: 'insensitive' } } },
              { comment: { user: { email: { contains: search, mode: 'insensitive' } } } },
              { comment: { user: { commentDisplayName: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [reports, total, openCount] = await Promise.all([
      this.prisma.client.commentReport.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (paging.page - 1) * paging.pageSize,
        take: paging.pageSize,
        select: {
          id: true,
          reason: true,
          description: true,
          reportedBody: true,
          status: true,
          resolutionNote: true,
          resolvedAt: true,
          createdAt: true,
          comment: {
            select: {
              id: true,
              articleId: true,
              parentId: true,
              body: true,
              status: true,
              hiddenReason: true,
              createdAt: true,
              editedAt: true,
              user: {
                select: {
                  id: true,
                  email: true,
                  status: true,
                  commentDisplayName: true,
                  authorProfile: { select: { displayName: true, username: true } },
                },
              },
              article: {
                select: {
                  id: true,
                  commentsEnabled: true,
                  locales: {
                    where: { locale: ARTICLE_LOCALE },
                    select: { slug: true, publishedRevision: { select: { title: true } } },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.client.commentReport.count({ where }),
      this.prisma.client.commentReport.count({ where: { status: 'OPEN' } }),
    ]);

    const items = reports.map((report) => {
      const locale = report.comment.article.locales[0];
      return {
        id: report.id,
        reason: report.reason,
        description: report.description,
        reportedBody: report.reportedBody,
        status: report.status,
        resolutionNote: report.resolutionNote,
        resolvedAt: report.resolvedAt ? report.resolvedAt.toISOString() : null,
        createdAt: report.createdAt.toISOString(),
        comment: {
          id: report.comment.id,
          parentId: report.comment.parentId,
          body: report.comment.body,
          status: report.comment.status,
          hiddenReason: report.comment.hiddenReason,
          createdAt: report.comment.createdAt.toISOString(),
          editedAt: report.comment.editedAt ? report.comment.editedAt.toISOString() : null,
          author: {
            userId: report.comment.user.id,
            email: report.comment.user.email,
            status: report.comment.user.status,
            displayName:
              report.comment.user.authorProfile?.displayName ??
              report.comment.user.commentDisplayName ??
              report.comment.user.email,
            username: report.comment.user.authorProfile?.username ?? null,
          },
        },
        article: {
          id: report.comment.article.id,
          slug: locale?.slug ?? null,
          title: locale?.publishedRevision?.title ?? 'Unpublished article',
          commentsEnabled: report.comment.article.commentsEnabled,
        },
      };
    });

    return { openCount, items, total };
  }

  async getReportDetail(reportId: string): Promise<{
    id: string;
    reason: string;
    description: string | null;
    reportedBody: string;
    status: string;
    resolutionNote: string | null;
    resolvedAt: string | null;
    createdAt: string;
    commentId: string;
    history: Array<{
      id: string;
      action: string;
      actorId: string | null;
      metadata: Prisma.JsonValue;
      createdAt: string;
    }>;
  }> {
    const report = await this.prisma.client.commentReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        reason: true,
        description: true,
        reportedBody: true,
        status: true,
        resolutionNote: true,
        resolvedAt: true,
        createdAt: true,
        commentId: true,
      },
    });
    if (!report) {
      throw authError(404, 'REPORT_NOT_FOUND', 'Comment report not found');
    }

    const history = await this.prisma.client.auditEvent.findMany({
      where: {
        OR: [
          { targetType: 'comment', targetId: report.commentId },
          { targetType: 'comment_report', targetId: report.id },
        ],
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 20,
      select: {
        id: true,
        action: true,
        actorId: true,
        metadata: true,
        createdAt: true,
      },
    });

    return {
      ...report,
      resolvedAt: report.resolvedAt ? report.resolvedAt.toISOString() : null,
      createdAt: report.createdAt.toISOString(),
      history: history.map((entry) => ({
        id: entry.id,
        action: entry.action,
        actorId: entry.actorId,
        metadata: entry.metadata,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  async hideComment(actorId: string, commentId: string, reason: string) {
    const trimmed = reason.trim();
    const comment = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      select: { id: true, status: true },
    });
    if (!comment) {
      throw authError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    }
    if (comment.status === 'DELETED') {
      throw authError(409, 'COMMENT_DELETED_PERMANENTLY', 'User-deleted comments cannot be hidden');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await tx.comment.update({
        where: { id: comment.id },
        data: { status: 'HIDDEN', hiddenAt: new Date(), hiddenReason: trimmed },
      });
      await this.audit.record(
        {
          action: 'comment.hidden',
          targetType: 'comment',
          targetId: comment.id,
          actorId,
          metadata: { reason: trimmed },
        },
        tx,
      );
    });

    return { id: comment.id, status: 'HIDDEN' as const };
  }

  async restoreComment(actorId: string, commentId: string, reason: string) {
    const trimmed = reason.trim();
    const comment = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      select: { id: true, status: true },
    });
    if (!comment) {
      throw authError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    }
    if (comment.status === 'DELETED') {
      throw authError(409, 'COMMENT_DELETED_PERMANENTLY', 'User-deleted comments cannot be restored');
    }
    if (comment.status !== 'HIDDEN') {
      throw authError(409, 'COMMENT_NOT_HIDDEN', 'Only hidden comments can be restored');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await tx.comment.update({
        where: { id: comment.id },
        data: { status: 'VISIBLE', hiddenAt: null, hiddenReason: null },
      });
      await this.audit.record(
        {
          action: 'comment.restored',
          targetType: 'comment',
          targetId: comment.id,
          actorId,
          metadata: { reason: trimmed },
        },
        tx,
      );
    });

    return { id: comment.id, status: 'VISIBLE' as const };
  }

  async resolveReport(
    actorId: string,
    reportId: string,
    status: 'RESOLVED' | 'DISMISSED',
    note: string,
  ) {
    const trimmed = note.trim();
    const report = await this.prisma.client.commentReport.findUnique({
      where: { id: reportId },
      select: { id: true, commentId: true, status: true },
    });
    if (!report) {
      throw authError(404, 'REPORT_NOT_FOUND', 'Comment report not found');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await tx.commentReport.update({
        where: { id: report.id },
        data: {
          status,
          resolvedById: actorId,
          resolvedAt: new Date(),
          resolutionNote: trimmed,
        },
      });
      await this.audit.record(
        {
          action: status === 'RESOLVED' ? 'comment.report.resolved' : 'comment.report.dismissed',
          targetType: 'comment_report',
          targetId: report.id,
          actorId,
          metadata: { commentId: report.commentId, note: trimmed },
        },
        tx,
      );
    });

    return { id: report.id, status };
  }

  async listManagedArticles(q?: string) {
    const trimmed = q?.trim();
    const locales = await this.prisma.client.articleLocale.findMany({
      where: {
        ...LIVE_ARTICLE,
        locale: ARTICLE_LOCALE,
        ...(trimmed
          ? {
              OR: [
                { slug: { contains: trimmed, mode: 'insensitive' } },
                { publishedRevision: { title: { contains: trimmed, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: [{ publishedAt: 'desc' }, { articleId: 'desc' }],
      take: 50,
      select: {
        articleId: true,
        slug: true,
        publishedRevision: { select: { title: true } },
        article: {
          select: {
            commentsEnabled: true,
            _count: {
              select: {
                comments: { where: { status: 'VISIBLE', user: { status: 'ACTIVE' } } },
              },
            },
          },
        },
      },
    });

    return locales.map((row) => ({
      id: row.articleId,
      slug: row.slug,
      title: row.publishedRevision?.title ?? row.slug,
      commentsEnabled: row.article.commentsEnabled,
      visibleCommentCount: row.article._count.comments,
    }));
  }

  async setArticleCommentsEnabled(actorId: string, articleId: string, enabled: boolean, reason: string) {
    const trimmed = reason.trim();
    const article = await this.prisma.client.article.findUnique({
      where: { id: articleId },
      select: { id: true, commentsEnabled: true },
    });
    if (!article) {
      throw authError(404, 'ARTICLE_NOT_FOUND', 'Article not found');
    }

    await this.prisma.client.$transaction(async (tx) => {
      await tx.article.update({
        where: { id: article.id },
        data: { commentsEnabled: enabled },
      });
      await this.audit.record(
        {
          action: enabled ? 'article.comments.enabled' : 'article.comments.disabled',
          targetType: 'article',
          targetId: article.id,
          actorId,
          metadata: { enabled, reason: trimmed },
        },
        tx,
      );
    });

    return { id: article.id, commentsEnabled: enabled };
  }
}
