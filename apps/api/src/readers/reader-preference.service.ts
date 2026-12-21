import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { DbClient } from '../auth/catalog.js';
import { MAX_SELECTED_TOPICS, resolveContentLocale } from '../topics/catalog.js';
import { TopicService, toTopicView, type TopicView } from '../topics/topic.service.js';

export type ReaderPreferencesView = {
  onboardingStatus: 'PENDING' | 'COMPLETED' | 'SKIPPED';
  personalizationEnabled: boolean;
  readingHistoryEnabled: boolean;
  historyPersonalizationEnabled: boolean;
  interests: TopicView[];
  /** True when the reader has no active selections and defaults apply. */
  usingDefaults: boolean;
  effectiveTopics: TopicView[];
  maxInterests: number;
};

@Injectable()
export class ReaderPreferenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly topics: TopicService,
  ) {}

  async get(userId: string, locale: string): Promise<ReaderPreferencesView> {
    const contentLocale = resolveContentLocale(locale);
    const [preference, interests] = await Promise.all([
      this.prisma.client.readerPreference.findUnique({ where: { userId } }),
      this.prisma.client.readingInterest.findMany({
        where: { userId, topic: { isActive: true } },
        include: { topic: { include: { translations: true } } },
        orderBy: [{ topic: { displayOrder: 'asc' } }, { topic: { slug: 'asc' } }],
      }),
    ]);
    const selected = interests.map((item) => toTopicView(item.topic, contentLocale));
    const usingDefaults = selected.length === 0;
    return {
      onboardingStatus: preference?.onboardingStatus ?? 'PENDING',
      personalizationEnabled: preference?.personalizationEnabled ?? true,
      readingHistoryEnabled: preference?.readingHistoryEnabled ?? false,
      historyPersonalizationEnabled: preference?.historyPersonalizationEnabled ?? false,
      interests: selected,
      usingDefaults,
      effectiveTopics: usingDefaults ? await this.topics.defaults(contentLocale) : selected,
      maxInterests: MAX_SELECTED_TOPICS,
    };
  }

  /** Finishes the one-time onboarding. No selection records SKIPPED and keeps defaults. */
  async completeOnboarding(
    userId: string,
    locale: string,
    topicIds: readonly string[],
  ): Promise<ReaderPreferencesView> {
    await this.prisma.client.$transaction(async (tx) => {
      const ids = await this.topics.requireSelectable(tx, topicIds);
      if (ids.length > 0) {
        await this.replaceInterests(tx, userId, ids);
      }
      const status = ids.length > 0 ? 'COMPLETED' : 'SKIPPED';
      await tx.readerPreference.upsert({
        where: { userId },
        update: { onboardingStatus: status, onboardingAt: new Date() },
        create: { userId, onboardingStatus: status, onboardingAt: new Date() },
      });
    });
    return this.get(userId, locale);
  }

  async setInterests(
    userId: string,
    locale: string,
    topicIds: readonly string[],
  ): Promise<ReaderPreferencesView> {
    await this.prisma.client.$transaction(async (tx) => {
      const ids = await this.topics.requireSelectable(tx, topicIds);
      await this.replaceInterests(tx, userId, ids);
      await this.markOnboarded(tx, userId);
    });
    return this.get(userId, locale);
  }

  async resetInterests(userId: string, locale: string): Promise<ReaderPreferencesView> {
    await this.prisma.client.$transaction(async (tx) => {
      await tx.readingInterest.deleteMany({ where: { userId } });
      await this.markOnboarded(tx, userId);
    });
    return this.get(userId, locale);
  }

  async updatePreferences(
    userId: string,
    locale: string,
    patch: {
      personalizationEnabled?: boolean;
      readingHistoryEnabled?: boolean;
      historyPersonalizationEnabled?: boolean;
    },
  ): Promise<ReaderPreferencesView> {
    const data: {
      personalizationEnabled?: boolean;
      readingHistoryEnabled?: boolean;
      historyPersonalizationEnabled?: boolean;
    } = {};
    if (patch.personalizationEnabled !== undefined) {
      data.personalizationEnabled = patch.personalizationEnabled;
    }
    if (patch.readingHistoryEnabled !== undefined) {
      data.readingHistoryEnabled = patch.readingHistoryEnabled;
    }
    if (patch.historyPersonalizationEnabled !== undefined) {
      data.historyPersonalizationEnabled = patch.historyPersonalizationEnabled;
    }
    await this.prisma.client.readerPreference.upsert({
      where: { userId },
      update: data,
      create: { userId, ...data },
    });
    return this.get(userId, locale);
  }

  async setPersonalization(
    userId: string,
    locale: string,
    enabled: boolean,
  ): Promise<ReaderPreferencesView> {
    return this.updatePreferences(userId, locale, { personalizationEnabled: enabled });
  }

  /** Replaces active selections; references to disabled topics are preserved. */
  private async replaceInterests(db: DbClient, userId: string, ids: string[]): Promise<void> {
    await db.readingInterest.deleteMany({
      where: { userId, topicId: { notIn: ids }, topic: { isActive: true } },
    });
    await db.readingInterest.createMany({
      data: ids.map((topicId) => ({ userId, topicId })),
      skipDuplicates: true,
    });
  }

  /** Managing interests in settings also settles the one-time onboarding prompt. */
  private async markOnboarded(db: DbClient, userId: string): Promise<void> {
    const existing = await db.readerPreference.findUnique({ where: { userId } });
    if (existing?.onboardingStatus) {
      return;
    }
    await db.readerPreference.upsert({
      where: { userId },
      update: { onboardingStatus: 'COMPLETED', onboardingAt: new Date() },
      create: { userId, onboardingStatus: 'COMPLETED', onboardingAt: new Date() },
    });
  }
}
