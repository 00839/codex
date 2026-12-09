import { Body, Controller, ForbiddenException, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from "@nestjs/throttler";
import { randomUUID } from 'node:crypto';
import { db, membership } from './auth';
import { providerCreators, providerSession } from './browser-provider';

@Controller('tenants/shops')
export class BrowserController {
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post(':id/browser')
  async open(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string, @Param('id') shopId: string) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    const shop = await db.shop.findFirst({ where: { id: shopId, tenantId, archivedAt: null }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop unavailable');
    const session = { id: randomUUID(), tenantId, shopId, expiresAt: new Date(Date.now() + 15 * 60_000) };

    const launchUrl = await providerSession(session);
    await db.auditLog.create({
      data: { tenantId, userId: actor.userId, action: 'BROWSER_AUTHORIZATION_OPENED', entity: 'Shop', entityId: shopId, metadata: { sessionId: session.id, expiresAt: session.expiresAt.toISOString() } },
    });
    return { launchUrl, sessionId: session.id, expiresAt: session.expiresAt };
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post(':id/browser/sync')
  async sync(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string, @Param('id') shopId: string, @Body() body: { sessionId?: unknown }) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    const id = body?.sessionId;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new ForbiddenException('Invalid browser session');
    const event = await db.auditLog.findFirst({
      where: { tenantId, userId: actor.userId, action: 'BROWSER_AUTHORIZATION_OPENED', entity: 'Shop', entityId: shopId, metadata: { path: ['sessionId'], equals: id } },
      select: { metadata: true },
    });
    const metadata = event?.metadata;
    const expiresAt = new Date(metadata && typeof metadata === 'object' && 'expiresAt' in metadata && typeof metadata.expiresAt === 'string' ? metadata.expiresAt : '');
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenException('Browser session expired or unavailable');
    }
    const shop = await db.shop.findFirst({ where: { id: shopId, tenantId, archivedAt: null }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop unavailable');
    const creators = await providerCreators({ id, tenantId, shopId, expiresAt });

    return db.$transaction(async tx => {
      const [active] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Shop" WHERE id = ${shopId} AND "tenantId" = ${tenantId} AND "archivedAt" IS NULL FOR UPDATE
      `;
      if (!active) throw new NotFoundException('Shop unavailable');
      if (expiresAt.getTime() <= Date.now()) throw new ForbiddenException('Browser session expired');
      const result = creators.length ? await tx.creator.createMany({
        data: creators.map(creator => ({ ...creator, tenantId, platform: 'douyin' })),
        skipDuplicates: true,
      }) : { count: 0 };
      await tx.auditLog.create({
        data: { tenantId, userId: actor.userId, action: 'BROWSER_CREATORS_IMPORTED', entity: 'Shop', entityId: shopId, metadata: { sessionId: id, imported: result.count } },
      });
      return { imported: result.count };
    });
  }
}
