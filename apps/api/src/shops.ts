import { Body, ConflictException, Controller, Get, Headers, Post, BadRequestException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { membership } from './auth';

const db = new PrismaClient();

@Controller('tenants/shops')
export class ShopsController {
  @Get()
  async list(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(authorization, tenantId, ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER']);
    return db.shop.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, createdAt: true },
    });
  }

  @Post()
  async create(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Body() body: { name?: unknown } | undefined) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) throw new BadRequestException('Invalid shop name');

    try {
      return await db.$transaction(async tx => {
        const shop = await tx.shop.create({
          data: { tenantId, name },
          select: { id: true, name: true, createdAt: true },
        });
        await tx.auditLog.create({
          data: { tenantId, userId: actor.userId, action: 'SHOP_CREATED', entity: 'Shop', entityId: shop.id },
        });
        return shop;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Shop name already exists');
      }
      throw error;
    }
  }
}
