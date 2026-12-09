import { BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { db, membership } from './auth';

const read = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER'];
const write = ['OWNER', 'ADMIN', 'MANAGER'];

function text(value: unknown, max: number) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > max) throw new BadRequestException('Invalid text');
  return result;
}

function duplicate(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new ConflictException('This record already exists in the workspace');
  }
  throw error;
}

@Controller('tenants')
export class CreatorController {
  @Get('creators')
  async creators(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Query('q') query?: string) {
    await membership(auth, tenantId, read);
    const nickname = query === undefined ? undefined : { contains: text(query, 100), mode: 'insensitive' as const };
    return db.creator.findMany({
      where: { tenantId, nickname },
      select: { id: true, nickname: true, platformUserId: true, status: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  }

  @Post('creators')
  async addCreator(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { nickname?: unknown; platformUserId?: unknown }) {
    await membership(auth, tenantId, write);
    const nickname = text(body?.nickname, 100);
    const platformUserId = text(body?.platformUserId, 100);
    return db.creator.create({
      data: { tenantId, nickname, platformUserId },
      select: { id: true, nickname: true, platformUserId: true, status: true },
    }).catch(duplicate);
  }

  @Get('keywords')
  async keywords(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(auth, tenantId, read);
    return db.keyword.findMany({
      where: { tenantId },
      select: { id: true, term: true, enabled: true },
      orderBy: { term: 'asc' },
      take: 100,
    });
  }

  @Post('keywords')
  async addKeyword(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { term?: unknown }) {
    await membership(auth, tenantId, write);
    const term = text(body?.term, 100);
    return db.keyword.create({ data: { tenantId, term }, select: { id: true, term: true, enabled: true } }).catch(duplicate);
  }

  @Post('keywords/:id/status')
  async status(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string, @Body() body: { enabled?: unknown }) {
    await membership(auth, tenantId, write);
    if (typeof body?.enabled !== 'boolean') throw new BadRequestException('Invalid keyword status');
    const result = await db.keyword.updateMany({ where: { tenantId, id }, data: { enabled: body.enabled } });
    if (result.count !== 1) throw new NotFoundException('Keyword unavailable');
    return { updated: true };
  }
}
