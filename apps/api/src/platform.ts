import { BadRequestException, Controller, ForbiddenException, Get, Headers, Query } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { identity } from './auth';

const db = new PrismaClient();

export async function platformAdmin(authorization: string) {
  const userId = await identity(authorization);
  if (userId !== process.env.PLATFORM_ADMIN_USER_ID) throw new ForbiddenException();
  const user = await db.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  if (!user?.emailVerifiedAt) throw new ForbiddenException();
  return userId;
}

@Controller('platform')
export class PlatformController {
  @Get('tenants')
  async tenants(@Headers('authorization') authorization: string, @Query('after') after?: string) {
    await platformAdmin(authorization);
    if (after !== undefined && (typeof after !== 'string' || !/^[a-z0-9]{1,64}$/.test(after))) {
      throw new BadRequestException('Invalid cursor');
    }

    const pageSize = 25;
    const tenants = await db.tenant.findMany({
      where: after ? { id: { gt: after } } : undefined,
      orderBy: { id: 'asc' },
      take: pageSize + 1,
      select: { id: true, name: true, createdAt: true, _count: { select: { members: true } } },
    });
    const items = tenants.slice(0, pageSize);
    return { items, next: tenants.length > pageSize ? items[pageSize - 1].id : null };
  }
}
