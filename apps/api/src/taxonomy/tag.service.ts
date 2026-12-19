import { Injectable } from '@nestjs/common';
import { Prisma } from '@witquarry/database';
import { cleanText } from '../common/text.js';
import { ResponseEnvelope } from '../common/response.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditService } from '../auth/audit.service.js';
import type { AuthState } from '../auth/auth-state.js';
import { authError } from '../auth/http.js';
import { TAG_NAME_MAX } from './dto.js';
import { isSlug, slugify } from './slug.js';
import { listPage, type TaxonomyListQuery } from './taxonomy-query.js';

export type TagView = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  updatedAt: Date;
};

const SELECT = { id: true, name: true, slug: true, isActive: true, updatedAt: true } as const;

@Injectable()
export class TagService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: TaxonomyListQuery): Promise<ResponseEnvelope<TagView[]>> {
    const { page, pageSize, search } = listPage(query);
    const where: Prisma.TagWhereInput = {
      ...(query.status ? { isActive: query.status === 'active' } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.client.tag.count({ where }),
      this.prisma.client.tag.findMany({
        where,
        select: SELECT,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return new ResponseEnvelope(rows, { page, pageSize, total });
  }

  async create(
    actor: AuthState,
    input: { name: string; isActive?: boolean },
    requestId?: string | null,
  ): Promise<TagView> {
    const { name, slug } = normalizeTag(input.name);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const tag = await tx.tag.create({
          data: { name, slug, isActive: input.isActive ?? true },
          select: SELECT,
        });
        await this.audit.record(
          {
            action: 'tag.created',
            targetType: 'tag',
            actorId: actor.userId,
            targetId: tag.id,
            requestId,
            metadata: { slug },
          },
          tx,
        );
        return tag;
      });
    } catch (error) {
      throw mapConflict(error);
    }
  }

  /** Renaming recomputes the slug, so case-insensitive uniqueness always holds. */
  async update(
    actor: AuthState,
    id: string,
    input: { name?: string; isActive?: boolean },
    requestId?: string | null,
  ): Promise<TagView> {
    const renamed = input.name === undefined ? null : normalizeTag(input.name);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const existing = await tx.tag.findUnique({ where: { id }, select: { slug: true } });
        if (!existing) {
          throw authError(404, 'NOT_FOUND', 'The requested resource was not found');
        }
        const tag = await tx.tag.update({
          where: { id },
          data: { ...renamed, isActive: input.isActive },
          select: SELECT,
        });
        const fields = [renamed && 'name', input.isActive !== undefined && 'isActive']
          .filter(Boolean)
          .join(',');
        await this.audit.record(
          {
            action: 'tag.updated',
            targetType: 'tag',
            actorId: actor.userId,
            targetId: id,
            requestId,
            metadata: { slug: tag.slug, previousSlug: existing.slug, fields },
          },
          tx,
        );
        return tag;
      });
    } catch (error) {
      throw mapConflict(error);
    }
  }
}

function normalizeTag(raw: string): { name: string; slug: string } {
  const name = cleanText(raw, TAG_NAME_MAX, 2);
  const slug = slugify(name ?? '');
  if (!name || !isSlug(slug)) {
    throw authError(400, 'TAG_NAME_INVALID', 'Use letters or numbers in the tag name');
  }
  return { name, slug };
}

function mapConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return authError(409, 'TAG_TAKEN', 'A tag with this name already exists');
  }
  return error;
}
