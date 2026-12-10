import { BadRequestException, Body, Controller, Get, Headers, Post, Query } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { membership } from './auth';

const db = new PrismaClient();
const roles = ['OWNER', 'ADMIN', 'MANAGER'];
const select = { id: true, term: true, category: true, enabled: true, createdAt: true } as const;

@Controller('tenants/keywords')
export class KeywordsController {
  @Get()
  async list(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Query('after') after?: string) {
    await membership(authorization, tenantId, roles);
    if (after !== undefined && (typeof after !== 'string' || !/^[a-z0-9]{1,64}$/.test(after))) {
      throw new BadRequestException('Invalid cursor');
    }
    const pageSize = 50;
    const rows = await db.keyword.findMany({
      where: { tenantId, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      take: pageSize + 1,
      select,
    });
    const items = rows.slice(0, pageSize);
    return { items, next: rows.length > pageSize ? items[pageSize - 1].id : null };
  }

  @Post()
  async save(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Body() body: { term?: unknown; category?: unknown; enabled?: unknown } | undefined) {
    await membership(authorization, tenantId, roles);
    const term = typeof body?.term === 'string' ? body.term.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() || null : body?.category;
    const enabled = body?.enabled;
    if (!term || term.length > 100 ||
        (category != null && (typeof category !== 'string' || category.length > 80)) ||
        (enabled !== undefined && typeof enabled !== 'boolean')) {
      throw new BadRequestException('Invalid keyword');
    }
    return db.keyword.upsert({
      where: { tenantId_term: { tenantId, term } },
      create: { tenantId, term, category, enabled },
      update: { category, enabled },
      select,
    });
  }
}
