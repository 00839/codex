import { Controller, ForbiddenException, Get, Headers, Query, BadRequestException } from '@nestjs/common';
import { db, identity } from './auth';

@Controller('platform')
export class PlatformController {
  @Get('tenants')
  async tenants(@Headers('authorization') authorization: string, @Query('after') after?: string) {
    const id = await identity(authorization);
    const accounts = (process.env.PLATFORM_ADMIN_EMAILS ?? '').split(',').map(email => email.trim().toLowerCase());
    const user = await db.user.findUnique({
      where: { id },
      select: { email: true, emailVerifiedAt: true },
    });
    if (!user?.emailVerifiedAt || !accounts.includes(user.email)) throw new ForbiddenException();
    if (after !== undefined && (typeof after !== 'string' || after.length > 100)) {
      throw new BadRequestException('Invalid cursor');
    }

    const tenants = await db.tenant.findMany({
      where: after ? { id: { gt: after } } : undefined,
      select: { id: true, name: true, createdAt: true, _count: { select: { members: true } } },
      orderBy: { id: 'asc' },
      take: 51,
    });
    const items = tenants.slice(0, 50);
    return { items, next: tenants.length > 50 ? items[49].id : null };
  }
}
