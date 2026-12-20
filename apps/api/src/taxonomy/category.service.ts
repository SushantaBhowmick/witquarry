import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { cleanText } from '../common/text.js';
import { ResponseEnvelope } from '../common/response.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { MediaService } from '../media/media.service.js';
import { mediaUrl } from '../media/media-url.js';
import { DEFAULT_CONTENT_LOCALE } from '../topics/catalog.js';
import { CATEGORY_DESCRIPTION_MAX, CATEGORY_NAME_MAX } from './dto.js';
import { isSlug, slugify } from './slug.js';
import { listPage, type TaxonomyListQuery } from './taxonomy-query.js';

export type CategoryView = {
  id: string;
  slug: string;
  name: string;
  description: string;
  isActive: boolean;
  displayOrder: number;
  imageUrl: string | null;
  updatedAt: Date;
};

export type CategoryDetail = {
  category: CategoryView;
  history: Array<{ id: string; action: string; createdAt: Date; actorName: string | null; fields: string | null }>;
};

export type CategoryInput = {
  name?: string;
  slug?: string;
  description?: string;
  isActive?: boolean;
  displayOrder?: number;
  imageAssetId?: string | null;
};

const WITH_TRANSLATIONS = {
  translations: { where: { locale: DEFAULT_CONTENT_LOCALE } },
} as const satisfies Prisma.CategoryInclude;

type CategoryRow = Prisma.CategoryGetPayload<{ include: typeof WITH_TRANSLATIONS }>;

const HISTORY_LIMIT = 50;

function toView(row: CategoryRow): CategoryView {
  const translation = row.translations[0];
  return {
    id: row.id,
    slug: row.slug,
    name: translation?.name ?? row.slug,
    description: translation?.description ?? '',
    isActive: row.isActive,
    displayOrder: row.displayOrder,
    imageUrl: mediaUrl(row.imageAssetId),
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class CategoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
  ) {}

  async list(query: TaxonomyListQuery): Promise<ResponseEnvelope<CategoryView[]>> {
    const { page, pageSize, search } = listPage(query);
    const where: Prisma.CategoryWhereInput = {
      ...(query.status ? { isActive: query.status === 'active' } : {}),
      ...(search
        ? {
            OR: [
              { slug: { contains: slugify(search) || search.toLowerCase() } },
              {
                translations: {
                  some: {
                    locale: DEFAULT_CONTENT_LOCALE,
                    name: { contains: search, mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.client.category.count({ where }),
      this.prisma.client.category.findMany({
        where,
        include: WITH_TRANSLATIONS,
        orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return new ResponseEnvelope(rows.map(toView), { page, pageSize, total });
  }

  /** Every enabled category, for pickers. The catalog is small and editorially curated. */
  async listActive(): Promise<CategoryView[]> {
    const rows = await this.prisma.client.category.findMany({
      where: { isActive: true },
      include: WITH_TRANSLATIONS,
      orderBy: [{ displayOrder: 'asc' }, { slug: 'asc' }],
    });
    return rows.map(toView);
  }

  async detail(id: string): Promise<CategoryDetail> {
    const row = await this.prisma.client.category.findUnique({
      where: { id },
      include: WITH_TRANSLATIONS,
    });
    if (!row) {
      throw notFound();
    }
    const events = await this.prisma.client.auditEvent.findMany({
      where: { targetType: 'category', targetId: id },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
      select: { id: true, action: true, createdAt: true, metadata: true, actor: { select: { fullName: true } } },
    });
    return {
      category: toView(row),
      history: events.map((event) => ({
        id: event.id,
        action: event.action,
        createdAt: event.createdAt,
        actorName: event.actor?.fullName ?? null,
        fields: readFields(event.metadata),
      })),
    };
  }

  async create(actor: AuthState, input: CategoryInput, requestId?: string | null): Promise<CategoryView> {
    const name = cleanText(input.name, CATEGORY_NAME_MAX, 2);
    const description = cleanText(input.description ?? '', CATEGORY_DESCRIPTION_MAX, 0);
    const slug = input.slug?.trim() || slugify(name ?? '');
    if (!name || description === null) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }
    if (!isSlug(slug)) {
      throw authError(400, 'CATEGORY_SLUG_INVALID', 'Enter a slug with lowercase letters, numbers and dashes');
    }

    try {
      const row = await this.prisma.client.$transaction(async (tx) => {
        await assertNameFree(tx, name, null);
        if (input.imageAssetId) {
          await this.media.requireAttachable(tx, input.imageAssetId, ['CATEGORY_IMAGE'], null);
        }
        const created = await tx.category.create({
          data: {
            slug,
            isActive: input.isActive ?? true,
            displayOrder: input.displayOrder ?? 0,
            imageAssetId: input.imageAssetId ?? null,
            translations: { create: { locale: DEFAULT_CONTENT_LOCALE, name, description } },
          },
          include: WITH_TRANSLATIONS,
        });
        await this.audit.record(
          {
            action: 'category.created',
            targetType: 'category',
            actorId: actor.userId,
            targetId: created.id,
            requestId,
            metadata: { slug },
          },
          tx,
        );
        return created;
      });
      return toView(row);
    } catch (error) {
      throw mapConflict(error);
    }
  }

  async update(
    actor: AuthState,
    id: string,
    input: CategoryInput,
    requestId?: string | null,
  ): Promise<CategoryView> {
    const name = input.name === undefined ? undefined : cleanText(input.name, CATEGORY_NAME_MAX, 2);
    const description =
      input.description === undefined
        ? undefined
        : cleanText(input.description, CATEGORY_DESCRIPTION_MAX, 0);
    if (name === null || description === null) {
      throw authError(400, 'VALIDATION_ERROR', 'Request validation failed');
    }

    let previousImage: string | null = null;
    try {
      const row = await this.prisma.client.$transaction(async (tx) => {
        const existing = await tx.category.findUnique({ where: { id }, include: WITH_TRANSLATIONS });
        if (!existing) {
          throw notFound();
        }
        if (name !== undefined) {
          await assertNameFree(tx, name, id);
        }
        if (input.imageAssetId && input.imageAssetId !== existing.imageAssetId) {
          await this.media.requireAttachable(tx, input.imageAssetId, ['CATEGORY_IMAGE'], null);
        }
        const imageChanged =
          input.imageAssetId !== undefined && input.imageAssetId !== existing.imageAssetId;
        const current = toView(existing);
        const changed: Record<string, boolean> = {
          name: name !== undefined && name !== current.name,
          description: description !== undefined && description !== current.description,
          isActive: input.isActive !== undefined && input.isActive !== existing.isActive,
          displayOrder: input.displayOrder !== undefined && input.displayOrder !== existing.displayOrder,
          imageAssetId: imageChanged,
        };

        await tx.category.update({
          where: { id },
          data: {
            isActive: input.isActive,
            displayOrder: input.displayOrder,
            ...(imageChanged ? { imageAssetId: input.imageAssetId } : {}),
          },
        });
        if (name !== undefined || description !== undefined) {
          await tx.categoryTranslation.upsert({
            where: { categoryId_locale: { categoryId: id, locale: DEFAULT_CONTENT_LOCALE } },
            update: { name, description },
            create: {
              categoryId: id,
              locale: DEFAULT_CONTENT_LOCALE,
              name: name ?? current.name,
              description: description ?? current.description,
            },
          });
        }

        const fields =
          Object.keys(changed)
            .filter((key) => changed[key])
            .sort()
            .join(',') || null;
        await this.audit.record(
          {
            action: 'category.updated',
            targetType: 'category',
            actorId: actor.userId,
            targetId: id,
            requestId,
            metadata: { slug: existing.slug, fields },
          },
          tx,
        );
        if (imageChanged) {
          previousImage = existing.imageAssetId;
        }
        return tx.category.findUniqueOrThrow({ where: { id }, include: WITH_TRANSLATIONS });
      });
      await this.media.discard(previousImage);
      return toView(row);
    } catch (error) {
      throw mapConflict(error);
    }
  }
}

/** Serializes category writes so the case-insensitive name check cannot race. */
async function assertNameFree(
  tx: Prisma.TransactionClient,
  name: string,
  exceptId: string | null,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(18420013)`;
  const clash = await tx.categoryTranslation.findFirst({
    where: {
      locale: DEFAULT_CONTENT_LOCALE,
      name: { equals: name, mode: 'insensitive' },
      ...(exceptId ? { categoryId: { not: exceptId } } : {}),
    },
    select: { categoryId: true },
  });
  if (clash) {
    throw authError(409, 'CATEGORY_NAME_TAKEN', 'A category with this name already exists');
  }
}

function mapConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return authError(409, 'CATEGORY_SLUG_TAKEN', 'A category with this slug already exists');
  }
  return error;
}

function readFields(metadata: Prisma.JsonValue): string | null {
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    return typeof metadata.fields === 'string' ? metadata.fields : null;
  }
  return null;
}

function notFound() {
  return authError(404, 'NOT_FOUND', 'The requested resource was not found');
}
