import { BadRequestException, Body, ConflictException, Controller, Get, Headers, Post, Query } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { membership } from './auth';

const db = new PrismaClient();
const roles = ['OWNER', 'ADMIN', 'MANAGER'];
const select = {
  id: true, platform: true, platformUserId: true, nickname: true, followers: true,
  region: true, category: true, status: true, createdAt: true,
} as const;

function serialize(creator: Prisma.CreatorGetPayload<{ select: typeof select }>) {
  return { ...creator, followers: creator.followers?.toString() ?? null };
}

@Controller('tenants/creators')
export class CreatorsController {
  @Get()
  async list(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Query('after') after?: string) {
    await membership(authorization, tenantId, roles);
    if (after !== undefined && (typeof after !== 'string' || !/^[a-z0-9]{1,64}$/.test(after))) {
      throw new BadRequestException('Invalid cursor');
    }
    const pageSize = 50;
    const rows = await db.creator.findMany({
      where: { tenantId, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      take: pageSize + 1,
      select,
    });
    return { items: rows.slice(0, pageSize).map(serialize), next: rows.length > pageSize ? rows[pageSize - 1].id : null };
  }

  @Post()
  async create(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Body() body: { nickname?: unknown; platformUserId?: unknown; followers?: unknown } | undefined) {
    await membership(authorization, tenantId, roles);
    const nickname = typeof body?.nickname === 'string' ? body.nickname.trim() : '';
    const platformUserId = typeof body?.platformUserId === 'string' ? body.platformUserId.trim() : '';
    if (!nickname || nickname.length > 100 || !platformUserId || platformUserId.length > 128) {
      throw new BadRequestException('Invalid creator');
    }
    let followers: bigint | undefined;
    if (body?.followers !== undefined) {
      if (typeof body.followers !== 'string' || !/^\d{1,19}$/.test(body.followers)) {
        throw new BadRequestException('Invalid follower count');
      }
      followers = BigInt(body.followers);
      if (followers > 9223372036854775807n) throw new BadRequestException('Invalid follower count');
    }
    try {
      const creator = await db.creator.create({
        data: { tenantId, nickname, platformUserId, followers },
        select,
      });
      return serialize(creator);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Creator already exists');
      }
      throw error;
    }
  }
}
