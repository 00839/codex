import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { db, membership } from './auth';

const readers = ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER'];
const managers = ['OWNER', 'ADMIN'];
const shopFields = { id: true, name: true, createdAt: true, archivedAt: true } as const;

function shopName(body: { name?: unknown } | undefined) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100) throw new BadRequestException('Invalid shop name');
  return name;
}

@Controller('tenants/shops')
export class ShopController {
  @Get()
  async list(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(auth, tenantId, readers);
    return db.shop.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, select: shopFields });
  }

  @Post()
  async create(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { name?: unknown }) {
    const actor = await membership(auth, tenantId, managers);
    const name = shopName(body);
    return db.$transaction(async tx => {
      const shop = await tx.shop.create({ data: { tenantId, name }, select: shopFields });
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, entity: 'Shop', entityId: shop.id, action: 'SHOP_CREATED' } });
      return shop;
    });
  }

  @Post(':id/rename')
  async rename(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string, @Body() body: { name?: unknown }) {
    const actor = await membership(auth, tenantId, managers);
    const name = shopName(body);
    return db.$transaction(async tx => {
      const updated = await tx.shop.updateMany({ where: { id, tenantId, archivedAt: null }, data: { name } });
      if (updated.count !== 1) throw new NotFoundException('Shop unavailable');
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, entity: 'Shop', entityId: id, action: 'SHOP_RENAMED' } });
      return { updated: true };
    });
  }

  @Post(':id/archive')
  async archive(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string) {
    const actor = await membership(auth, tenantId, managers);
    return db.$transaction(async tx => {
      const updated = await tx.shop.updateMany({ where: { id, tenantId, archivedAt: null }, data: { archivedAt: new Date() } });
      if (updated.count !== 1) throw new NotFoundException('Shop unavailable');
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, entity: 'Shop', entityId: id, action: 'SHOP_ARCHIVED' } });
      return { archived: true };
    });
  }
}
