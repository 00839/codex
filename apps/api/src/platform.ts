import { Controller, ForbiddenException, Get, Headers, Query, BadRequestException, Body, NotFoundException, Param, Post } from '@nestjs/common';
import { db, identity, isPlatformAdmin, membership } from './auth';

async function platformActor(authorization: string) {
  const id = await identity(authorization);
  const user = await db.user.findUnique({
    where: { id },
    select: { email: true, emailVerifiedAt: true },
  });
  if (!isPlatformAdmin(user)) throw new ForbiddenException();
  return id;
}

function currentPlan(tenant: { plan: 'FREE' | 'PRO'; planExpiresAt: Date | null }) {
  return tenant.plan === 'PRO' && tenant.planExpiresAt && tenant.planExpiresAt.getTime() > Date.now() ? 'PRO' : 'FREE';
}

@Controller('platform')
export class PlatformController {
  @Get('tenants')
  async tenants(@Headers('authorization') authorization: string, @Query('after') after?: string) {
    await platformActor(authorization);
    if (after !== undefined && (typeof after !== 'string' || after.length > 100)) {
      throw new BadRequestException('Invalid cursor');
    }

    const tenants = await db.tenant.findMany({
      where: after ? { id: { gt: after } } : undefined,
      select: { id: true, name: true, createdAt: true, plan: true, planExpiresAt: true, _count: { select: { members: true } } },
      orderBy: { id: 'asc' },
      take: 51,
    });
    const items = tenants.slice(0, 50);
    return { items: items.map(tenant => ({ ...tenant, effectivePlan: currentPlan(tenant) })), next: tenants.length > 50 ? items[49].id : null };
  }

  @Post('tenants/:id/plan')
  async setPlan(@Headers('authorization') authorization: string, @Param('id') id: string, @Body() body: { plan?: unknown; expiresAt?: unknown }) {
    const userId = await platformActor(authorization);
    const plan = body?.plan;
    if (plan !== 'FREE' && plan !== 'PRO') throw new BadRequestException('Invalid plan');
    let planExpiresAt: Date | null = null;
    if (plan === 'PRO') {
      if (typeof body.expiresAt !== 'string' || body.expiresAt.length > 40) throw new BadRequestException('Expiration required');
      planExpiresAt = new Date(body.expiresAt);
      if (!Number.isFinite(planExpiresAt.getTime()) || planExpiresAt.getTime() <= Date.now()) {
        throw new BadRequestException('Expiration must be in the future');
      }
    }
    return db.$transaction(async tx => {
      const update = await tx.tenant.updateMany({ where: { id }, data: { plan, planExpiresAt } });
      if (update.count !== 1) throw new NotFoundException('Merchant unavailable');
      await tx.auditLog.create({
        data: { tenantId: id, userId, action: 'MERCHANT_PLAN_CHANGED', entity: 'Tenant', entityId: id, metadata: { plan, expiresAt: planExpiresAt?.toISOString() ?? null } },
      });
      return { plan, planExpiresAt };
    });
  }
}

@Controller('tenants')
export class MerchantPlanController {
  @Get('plan')
  async plan(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(authorization, tenantId, ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER']);
    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { plan: true, planExpiresAt: true } });
    return { ...tenant, effectivePlan: currentPlan(tenant) };
  }
}
