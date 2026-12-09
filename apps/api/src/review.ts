import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { db, membership } from './auth';

const operators = ['OWNER', 'ADMIN', 'MANAGER'];
const reviewers = ['OWNER', 'ADMIN'];
const kind = 'CREATOR_MANUAL_REVIEW';

function text(value: unknown, max: number) {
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
    return db.script.create({ data: { tenantId, title: text(body?.title, 100), body: text(body?.body, 4000) } });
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
    return db.workTask.findMany({ where: { tenantId, kind }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Post('reviews')
  async schedule(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { creatorId?: unknown; scriptId?: unknown; dueAt?: unknown }) {
    const actor = await membership(auth, tenantId, operators);
    const creatorId = text(body?.creatorId, 100);
    const scriptId = text(body?.scriptId, 100);
    const dueAt = new Date(text(body?.dueAt, 40));
    if (!Number.isFinite(dueAt.getTime())) throw new BadRequestException('Invalid review deadline');

    return db.$transaction(async tx => {
      const [creator, script] = await Promise.all([
        tx.creator.findFirst({ where: { id: creatorId, tenantId }, select: { id: true } }),
        tx.script.findFirst({ where: { id: scriptId, tenantId, status: 'APPROVED' }, select: { id: true, version: true } }),
      ]);
      if (!creator || !script) throw new NotFoundException('Creator or approved script unavailable');
      const task = await tx.workTask.create({
        data: { tenantId, kind, payload: { creatorId, scriptId, scriptVersion: script.version, dueAt: dueAt.toISOString() } },
      });
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'REVIEW_SCHEDULED', entity: 'WorkTask', entityId: task.id } });
      return task;
    });
  }

  @Post('reviews/:id/complete')
  async complete(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string, @Body() body: { note?: unknown }) {
    const actor = await membership(auth, tenantId, operators);
    const note = text(body?.note, 2000);
    return db.$transaction(async tx => {
      const result = await tx.workTask.updateMany({
        where: { id, tenantId, kind, status: 'QUEUED' },
        data: { status: 'SUCCEEDED', result: { note, reviewedBy: actor.userId } },
      });
      if (result.count !== 1) throw new NotFoundException('Queued review unavailable');
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'REVIEW_COMPLETED', entity: 'WorkTask', entityId: id } });
      return { completed: true };
    });
  }
}
