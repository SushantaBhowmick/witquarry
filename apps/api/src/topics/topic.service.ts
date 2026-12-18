import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { AppLogger } from '../common/logging.js';
import { cleanText } from '../common/text.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import type { DbClient } from '../auth/catalog.js';
import { authError } from '../auth/http.js';
import {
  DEFAULT_CONTENT_LOCALE,
  MAX_SELECTED_TOPICS,
  TOPIC_SEED,
  TOPIC_SLUG_PATTERN,
  type TopicIcon,
} from './catalog.js';

export type TopicView = {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  isActive: boolean;
  showInOnboarding: boolean;
  isDefault: boolean;
  displayOrder: number;
};

export type AdminTopicView = TopicView & {
  usage: { readers: number; authors: number };
  createdAt: Date;
  updatedAt: Date;
};

export type TopicInput = {
  slug?: string;
  name?: string;
  description?: string;
  icon?: TopicIcon;
  isActive?: boolean;
  showInOnboarding?: boolean;
  isDefault?: boolean;
  displayOrder?: number;
};

const WITH_TRANSLATIONS = { translations: true } as const;
const ORDER: Prisma.TopicOrderByWithRelationInput[] = [
  { displayOrder: 'asc' },
  { slug: 'asc' },
];

type TopicRow = Prisma.TopicGetPayload<{ include: typeof WITH_TRANSLATIONS }>;

export function toTopicView(topic: TopicRow, locale: string): TopicView {
  const translation =
    topic.translations.find((item) => item.locale === locale) ??
    topic.translations.find((item) => item.locale === DEFAULT_CONTENT_LOCALE) ??
    topic.translations[0];
  return {
    id: topic.id,
    slug: topic.slug,
    name: translation?.name ?? topic.slug,
    description: translation?.description ?? '',
    icon: topic.icon,
    isActive: topic.isActive,
    showInOnboarding: topic.showInOnboarding,
    isDefault: topic.isDefault,
    displayOrder: topic.displayOrder,
  };
}

@Injectable()
export class TopicService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    private readonly logger: AppLogger,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.seed();
    } catch (error) {
      this.logger.error('Topic catalog was not seeded', {
        errorName: error instanceof Error ? error.name : 'Error',
        context: 'TopicService',
      });
      if (this.config.nodeEnv === 'test') {
        throw error;
      }
    }
  }

  /** Creates missing seed topics only; never overwrites admin changes. */
  async seed(): Promise<void> {
    for (const [index, topic] of TOPIC_SEED.entries()) {
      await this.prisma.client.topic.upsert({
        where: { slug: topic.slug },
        update: {},
        create: {
          slug: topic.slug,
          icon: topic.icon,
          isDefault: topic.isDefault,
          displayOrder: (index + 1) * 10,
          translations: {
            create: {
              locale: DEFAULT_CONTENT_LOCALE,
              name: topic.name,
              description: topic.description,
            },
          },
        },
      });
    }
  }

  async listActive(locale: string, onboardingOnly = false): Promise<TopicView[]> {
    const topics = await this.prisma.client.topic.findMany({
      where: { isActive: true, ...(onboardingOnly ? { showInOnboarding: true } : {}) },
      include: WITH_TRANSLATIONS,
      orderBy: ORDER,
    });
    return topics.map((topic) => toTopicView(topic, locale));
  }

  async defaults(locale: string, db: DbClient = this.prisma.client): Promise<TopicView[]> {
    const topics = await db.topic.findMany({
      where: { isActive: true, isDefault: true },
      include: WITH_TRANSLATIONS,
      orderBy: ORDER,
    });
    return topics.map((topic) => toTopicView(topic, locale));
  }

  /** Validates a user selection: unique, at most five, all active. */
  async requireSelectable(db: DbClient, ids: readonly string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (unique.length > MAX_SELECTED_TOPICS) {
      throw authError(400, 'TOO_MANY_TOPICS', `Choose at most ${MAX_SELECTED_TOPICS} topics`);
    }
    if (unique.length === 0) {
      return unique;
    }

    const found = await db.topic.count({
      where: { id: { in: unique }, isActive: true },
    });
    if (found !== unique.length) {
      throw authError(400, 'TOPIC_UNAVAILABLE', 'One or more topics are not available');
    }
    return unique;
  }

  async adminList(locale: string): Promise<AdminTopicView[]> {
    const topics = await this.prisma.client.topic.findMany({
      include: {
        ...WITH_TRANSLATIONS,
        _count: { select: { readingInterests: true, authorInterests: true } },
      },
      orderBy: ORDER,
    });
    return topics.map((topic) => ({
      ...toTopicView(topic, locale),
      usage: {
        readers: topic._count.readingInterests,
        authors: topic._count.authorInterests,
      },
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
    }));
  }

  async create(
    actor: AuthState,
    input: TopicInput,
    requestId?: string | null,
  ): Promise<TopicView> {
    const slug = (input.slug ?? '').trim().toLowerCase();
    const name = cleanText(input.name, 80, 2);
    const description = cleanText(input.description ?? '', 280, 0);
    if (!TOPIC_SLUG_PATTERN.test(slug) || !name || description === null || !input.icon) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }

    try {
      const topic = await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.topic.create({
          data: {
            slug,
            icon: input.icon as TopicIcon,
            isActive: input.isActive ?? true,
            showInOnboarding: input.showInOnboarding ?? true,
            isDefault: input.isDefault ?? false,
            displayOrder: input.displayOrder ?? 0,
            translations: {
              create: { locale: DEFAULT_CONTENT_LOCALE, name, description },
            },
          },
          include: WITH_TRANSLATIONS,
        });
        await this.audit.record(
          {
            action: 'topic.created',
            targetType: 'topic',
            actorId: actor.userId,
            targetId: created.id,
            requestId,
            metadata: { slug },
          },
          tx,
        );
        return created;
      });
      return toTopicView(topic, DEFAULT_CONTENT_LOCALE);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw authError(409, 'TOPIC_SLUG_TAKEN', 'A topic with this slug already exists');
      }
      throw error;
    }
  }

  async update(
    actor: AuthState,
    id: string,
    input: TopicInput,
    requestId?: string | null,
  ): Promise<TopicView> {
    const name = input.name === undefined ? undefined : cleanText(input.name, 80, 2);
    const description =
      input.description === undefined ? undefined : cleanText(input.description, 280, 0);
    if (name === null || description === null) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }

    const topic = await this.prisma.client.$transaction(async (tx) => {
      const existing = await tx.topic.findUnique({
        where: { id },
        include: WITH_TRANSLATIONS,
      });
      if (!existing) {
        throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
      }

      const current = toTopicView(existing, DEFAULT_CONTENT_LOCALE);
      await tx.topic.update({
        where: { id },
        data: {
          icon: input.icon,
          isActive: input.isActive,
          showInOnboarding: input.showInOnboarding,
          isDefault: input.isDefault,
          displayOrder: input.displayOrder,
        },
      });
      if (name !== undefined || description !== undefined) {
        await tx.topicTranslation.upsert({
          where: { topicId_locale: { topicId: id, locale: DEFAULT_CONTENT_LOCALE } },
          update: { name, description },
          create: {
            topicId: id,
            locale: DEFAULT_CONTENT_LOCALE,
            name: name ?? current.name,
            description: description ?? current.description,
          },
        });
      }

      const changed = Object.entries(input)
        .filter(([key, value]) => key !== 'slug' && value !== undefined)
        .map(([key]) => key)
        .sort()
        .join(',');
      await this.audit.record(
        {
          action: 'topic.updated',
          targetType: 'topic',
          actorId: actor.userId,
          targetId: id,
          requestId,
          metadata: { slug: existing.slug, fields: changed },
        },
        tx,
      );
      return tx.topic.findUniqueOrThrow({ where: { id }, include: WITH_TRANSLATIONS });
    });
    return toTopicView(topic, DEFAULT_CONTENT_LOCALE);
  }
}
