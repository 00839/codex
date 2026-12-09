import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { db, membership } from './auth';

const operators = ['OWNER', 'ADMIN', 'MANAGER'];
const reviewers = ['OWNER', 'ADMIN'];
export const reviewKind = 'CREATOR_MANUAL_REVIEW';

export function reviewText(value: unknown, max: number) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > max) throw new BadRequestException('Invalid text');
  return result;
}

@Controller('tenants')
export class ReviewController {
  @Get('scripts')
  async scripts(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(auth, tenantId, operators);
    return db.script.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Post('scripts')
  async createScript(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { title?: unknown; body?: unknown }) {
    await membership(auth, tenantId, operators);
    return db.script.create({ data: { tenantId, title: reviewText(body?.title, 100), body: reviewText(body?.body, 4000) } });
  }

  @Post('scripts/:id/approve')
  async approve(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string) {
    const actor = await membership(auth, tenantId, reviewers);
    return db.$transaction(async tx => {
      const result = await tx.script.updateMany({ where: { tenantId, id, status: 'DRAFT' }, data: { status: 'APPROVED' } });
      if (result.count !== 1) throw new NotFoundException('Draft unavailable');
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'SCRIPT_APPROVED', entity: 'Script', entityId: id } });
      return { approved: true };
    });
  }

  @Get('reviews')
  async list(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(auth, tenantId, operators);
    return db.workTask.findMany({ where: { tenantId, kind: reviewKind }, orderBy: { createdAt: 'desc' }, omit: { leaseToken: true }, take: 100 });
  }

  @Post('reviews')
  async schedule(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { creatorId?: unknown; scriptId?: unknown; dueAt?: unknown; deviceId?: unknown; shopId?: unknown; accountLabel?: unknown }) {
    const actor = await membership(auth, tenantId, operators);
    const creatorId = reviewText(body?.creatorId, 100);
    const scriptId = reviewText(body?.scriptId, 100);
    const dueAt = new Date(reviewText(body?.dueAt, 40));
    if (!Number.isFinite(dueAt.getTime())) throw new BadRequestException('Invalid review deadline');

    const assignment = body?.deviceId ? {
      deviceId: reviewText(body.deviceId, 100),
      shopId: reviewText(body.shopId, 100),
      accountLabel: reviewText(body.accountLabel, 100),
    } : undefined;
    if (assignment && !reviewers.includes(actor.role)) throw new ForbiddenException();

    return db.$transaction(async tx => {
      if (assignment) {
        const device = await tx.device.updateMany({
          where: { id: assignment.deviceId, tenantId, platform: 'windows', status: { in: ['PENDING', 'ACTIVE'] } },
          data: { platform: 'windows' },
        });
        const shop = await tx.shop.findFirst({ where: { id: assignment.shopId, tenantId, archivedAt: null }, select: { id: true, name: true } });
        if (!device.count || !shop) throw new NotFoundException('Device or shop unavailable');
      }
      const [creator, script] = await Promise.all([
        tx.creator.findFirst({ where: { id: creatorId, tenantId }, select: { id: true } }),
        tx.script.findFirst({ where: { id: scriptId, tenantId, status: 'APPROVED' }, select: { id: true, version: true } }),
      ]);
      if (!creator || !script) throw new NotFoundException('Creator or approved script unavailable');
      const task = await tx.workTask.create({
        data: {
          tenantId, kind: reviewKind, deviceId: assignment?.deviceId,
          payload: { creatorId, scriptId, scriptVersion: script.version, dueAt: dueAt.toISOString(), ...(assignment && { shopId: assignment.shopId, accountLabel: assignment.accountLabel }) },
        },
      });
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'REVIEW_SCHEDULED', entity: 'WorkTask', entityId: task.id } });
      return task;
    });
  }

  @Post('reviews/:id/complete')
  async complete(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string, @Body() body: { note?: unknown }) {
    const actor = await membership(auth, tenantId, operators);
    const note = reviewText(body?.note, 2000);
    return db.$transaction(async tx => {
      const result = await tx.workTask.updateMany({
        where: { id, tenantId, kind: reviewKind, status: 'QUEUED', deviceId: null },
        data: { status: 'SUCCEEDED', result: { note, reviewedBy: actor.userId } },
      });
      if (result.count !== 1) throw new NotFoundException('Queued review unavailable');
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'REVIEW_COMPLETED', entity: 'WorkTask', entityId: id } });
      return { completed: true };
    });
  }
}
