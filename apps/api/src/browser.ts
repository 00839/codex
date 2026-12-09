import { Controller, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from "@nestjs/throttler";
import { randomUUID } from 'node:crypto';
import { db, membership } from './auth';
import { providerSession } from './browser-provider';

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
      data: { tenantId, userId: actor.userId, action: 'BROWSER_AUTHORIZATION_OPENED', entity: 'Shop', entityId: shopId, metadata: { sessionId: session.id } },
    });
    return { launchUrl, expiresAt: session.expiresAt };
  }
}
