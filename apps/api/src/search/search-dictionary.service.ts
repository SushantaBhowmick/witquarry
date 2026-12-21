import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { PrismaService } from '../database/prisma.service.js';
import { ResponseEnvelope } from '../common/response.js';
import { ARTICLE_LOCALE } from '../articles/article-access.js';
import {
  expandSearchAliases,
  isValidAliasTerm,
  normalizeAliasTerm,
  termsShareComponent,
  type SearchAliasTerm,
} from '../public/search-aliases.js';
import { seededSearchAliases } from '../public/search-alias-seed.js';
import type { SearchAliasListQueryDto, SearchAliasWriteDto } from './dto.js';

export type SearchAliasView = {
  id: string;
  alias: string;
  canonicalTerm: string;
  locale: string;
  isActive: boolean;
  seeded: boolean;
  updatedAt: Date;
};

export type SearchAliasHistory = {
  id: string;
  action: string;
  createdAt: Date;
  actorName: string | null;
  fields: string | null;
};

const HISTORY_LIMIT = 40;
const PAGE_SIZE_MAX = 50;

function pairKey(alias: string, canonical: string): string {
  return [normalizeAliasTerm(alias), normalizeAliasTerm(canonical)].sort().join('\0');
}

function readFields(metadata: Prisma.JsonValue | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }
  const fields = (metadata as { fields?: unknown }).fields;
  return typeof fields === 'string' ? fields : null;
}

@Injectable()
export class SearchDictionaryService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seedMissingAliases().catch(() => undefined);
  }

  /** Inserts original pairs that are still missing. Existing administrator rows stay untouched. */
  async seedMissingAliases(): Promise<void> {
    for (const row of seededSearchAliases()) {
      const existing = await this.prisma.client.searchAlias.findUnique({
        where: { seedKey: row.seedKey },
        select: { id: true },
      });
      if (existing) continue;
      try {
        await this.prisma.client.searchAlias.create({
          data: {
            seedKey: row.seedKey,
            alias: row.alias,
            canonicalTerm: row.canonicalTerm,
            normalizedAlias: normalizeAliasTerm(row.alias),
            normalizedCanonicalTerm: normalizeAliasTerm(row.canonicalTerm),
            locale: ARTICLE_LOCALE,
            isActive: true,
          },
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
          throw error;
        }
      }
    }
  }

  async expand(query: string, locale = ARTICLE_LOCALE): Promise<string[]> {
    const rows = await this.activeTerms(locale);
    return expandSearchAliases(query, rows);
  }

  async activeCount(locale = ARTICLE_LOCALE): Promise<number> {
    return this.prisma.client.searchAlias.count({ where: { locale, isActive: true } });
  }

  async list(query: SearchAliasListQueryDto): Promise<ResponseEnvelope<SearchAliasView[]>> {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, Number(query.pageSize ?? 20)));
    const search = query.q?.trim() ?? '';
    const where: Prisma.SearchAliasWhereInput = {
      locale: ARTICLE_LOCALE,
      ...(query.status ? { isActive: query.status === 'active' } : {}),
      ...(search
        ? {
            OR: [
              { alias: { contains: search, mode: 'insensitive' } },
              { canonicalTerm: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total, active, inactive, all] = await Promise.all([
      this.prisma.client.searchAlias.findMany({
        where,
        orderBy: [{ isActive: 'desc' }, { canonicalTerm: 'asc' }, { alias: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.searchAlias.count({ where }),
      this.prisma.client.searchAlias.count({ where: { locale: ARTICLE_LOCALE, isActive: true } }),
      this.prisma.client.searchAlias.count({ where: { locale: ARTICLE_LOCALE, isActive: false } }),
      this.prisma.client.searchAlias.count({ where: { locale: ARTICLE_LOCALE } }),
    ]);

    return new ResponseEnvelope(rows.map(toView), {
      page,
      pageSize,
      total,
      activeCount: active,
      inactiveCount: inactive,
      dictionaryTotal: all,
    });
  }

  async detail(id: string): Promise<{ alias: SearchAliasView; history: SearchAliasHistory[] }> {
    const row = await this.prisma.client.searchAlias.findUnique({ where: { id } });
    if (!row) {
      throw authError(404, 'NOT_FOUND', 'The requested page was not found');
    }
    const events = await this.prisma.client.auditEvent.findMany({
      where: { targetType: 'search_alias', targetId: id },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
      select: {
        id: true,
        action: true,
        createdAt: true,
        metadata: true,
        actor: { select: { fullName: true } },
      },
    });
    return {
      alias: toView(row),
      history: events.map((event) => ({
        id: event.id,
        action: event.action,
        createdAt: event.createdAt,
        actorName: event.actor?.fullName ?? null,
        fields: readFields(event.metadata),
      })),
    };
  }

  async create(actor: AuthState, input: SearchAliasWriteDto, requestId?: string | null): Promise<SearchAliasView> {
    const pair = this.requirePair(input.alias, input.canonicalTerm);
    await this.assertPairAvailable(pair, null);
    const row = await this.prisma.client.searchAlias.create({
      data: {
        alias: pair.alias,
        canonicalTerm: pair.canonicalTerm,
        normalizedAlias: pair.normalizedAlias,
        normalizedCanonicalTerm: pair.normalizedCanonicalTerm,
        locale: ARTICLE_LOCALE,
        isActive: input.isActive ?? true,
      },
    });
    await this.audit.record(
      {
        action: 'search.alias.create',
        targetType: 'search_alias',
        actorId: actor.userId,
        targetId: row.id,
        requestId,
        metadata: { fields: `${row.alias} → ${row.canonicalTerm}` },
      },
    );
    return toView(row);
  }

  async update(
    actor: AuthState,
    id: string,
    input: SearchAliasWriteDto,
    requestId?: string | null,
  ): Promise<SearchAliasView> {
    const current = await this.prisma.client.searchAlias.findUnique({ where: { id } });
    if (!current) {
      throw authError(404, 'NOT_FOUND', 'The requested page was not found');
    }
    const pair = this.requirePair(input.alias ?? current.alias, input.canonicalTerm ?? current.canonicalTerm);
    await this.assertPairAvailable(pair, id);
    const row = await this.prisma.client.searchAlias.update({
      where: { id },
      data: {
        alias: pair.alias,
        canonicalTerm: pair.canonicalTerm,
        normalizedAlias: pair.normalizedAlias,
        normalizedCanonicalTerm: pair.normalizedCanonicalTerm,
        ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
      },
    });
    await this.audit.record({
      action: 'search.alias.update',
      targetType: 'search_alias',
      actorId: actor.userId,
      targetId: row.id,
      requestId,
      metadata: { fields: `${row.alias} → ${row.canonicalTerm}` },
    });
    return toView(row);
  }

  async setActive(
    actor: AuthState,
    id: string,
    isActive: boolean,
    requestId?: string | null,
  ): Promise<SearchAliasView> {
    const current = await this.prisma.client.searchAlias.findUnique({ where: { id } });
    if (!current) {
      throw authError(404, 'NOT_FOUND', 'The requested page was not found');
    }
    const row = await this.prisma.client.searchAlias.update({
      where: { id },
      data: { isActive },
    });
    await this.audit.record({
      action: isActive ? 'search.alias.enable' : 'search.alias.disable',
      targetType: 'search_alias',
      actorId: actor.userId,
      targetId: row.id,
      requestId,
      metadata: { fields: `${row.alias} → ${row.canonicalTerm}` },
    });
    return toView(row);
  }

  private async activeTerms(locale: string): Promise<SearchAliasTerm[]> {
    return this.prisma.client.searchAlias.findMany({
      where: { locale, isActive: true },
      select: { alias: true, canonicalTerm: true },
    });
  }

  private requirePair(aliasRaw: string | undefined, canonicalRaw: string | undefined) {
    const alias = aliasRaw?.normalize('NFKC').trim().replace(/\s+/g, ' ') ?? '';
    const canonicalTerm = canonicalRaw?.normalize('NFKC').trim().replace(/\s+/g, ' ') ?? '';
    if (!isValidAliasTerm(alias) || !isValidAliasTerm(canonicalTerm)) {
      throw authError(400, 'VALIDATION_ERROR', 'Enter an alias and canonical term of 2 to 80 letters, numbers or simple punctuation');
    }
    const normalizedAlias = normalizeAliasTerm(alias);
    const normalizedCanonicalTerm = normalizeAliasTerm(canonicalTerm);
    if (normalizedAlias === normalizedCanonicalTerm) {
      throw authError(400, 'ALIAS_SAME_AS_CANONICAL', 'The alias and canonical term must be different');
    }
    return { alias, canonicalTerm, normalizedAlias, normalizedCanonicalTerm };
  }

  private async assertPairAvailable(
    pair: { normalizedAlias: string; normalizedCanonicalTerm: string },
    excludeId: string | null,
  ): Promise<void> {
    const rows = await this.prisma.client.searchAlias.findMany({
      where: { locale: ARTICLE_LOCALE, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true, normalizedAlias: true, normalizedCanonicalTerm: true },
    });
    const incoming = pairKey(pair.normalizedAlias, pair.normalizedCanonicalTerm);
    if (rows.some((row) => pairKey(row.normalizedAlias, row.normalizedCanonicalTerm) === incoming)) {
      throw authError(409, 'ALIAS_DUPLICATE', 'That alias pair already exists');
    }

    const graphRows = rows.map((row) => ({
      alias: row.normalizedAlias,
      canonicalTerm: row.normalizedCanonicalTerm,
    }));
    const aliasKnown = graphRows.some(
      (row) => row.alias === pair.normalizedAlias || row.canonicalTerm === pair.normalizedAlias,
    );
    const canonicalKnown = graphRows.some(
      (row) => row.alias === pair.normalizedCanonicalTerm || row.canonicalTerm === pair.normalizedCanonicalTerm,
    );
    if (aliasKnown && canonicalKnown && !termsShareComponent(graphRows, pair.normalizedAlias, pair.normalizedCanonicalTerm)) {
      throw authError(409, 'ALIAS_CONFLICT', 'Those terms already belong to different equivalent groups');
    }
  }
}

function toView(row: {
  id: string;
  alias: string;
  canonicalTerm: string;
  locale: string;
  isActive: boolean;
  seedKey: string | null;
  updatedAt: Date;
}): SearchAliasView {
  return {
    id: row.id,
    alias: row.alias,
    canonicalTerm: row.canonicalTerm,
    locale: row.locale,
    isActive: row.isActive,
    seeded: Boolean(row.seedKey),
    updatedAt: row.updatedAt,
  };
}
