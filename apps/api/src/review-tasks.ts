import { BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { membership } from './auth';

const db = new PrismaClient();
const roles = ['OWNER', 'ADMIN', 'MANAGER'];
const kind = 'CREATOR_REVIEW';
const select = { id: true, payload: true, status: true, scheduledAt: true, result: true } as const;

@Controller('tenants/review-tasks')
export class ReviewTasksController {
  @Get()
  async list(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(authorization, tenantId, roles);
    return db.workTask.findMany({
      where: { tenantId, kind },
      orderBy: [{ scheduledAt: 'desc' }, { id: 'desc' }],
      take: 100,
      select,
    });
  }

  @Post()
  async schedule(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Body() body: { creatorId?: unknown; scheduledAt?: unknown } | undefined) {
    await membership(authorization, tenantId, roles);
    const creatorId = body?.creatorId;
    const start = body?.scheduledAt;
    if (typeof creatorId !== 'string' || !/^[a-z0-9]{1,64}$/.test(creatorId)) {
      throw new BadRequestException('Invalid creator ID');
    }
    if (start !== undefined && (typeof start !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(start))) {
      throw new BadRequestException('Use a UTC scheduled time');
    }
    const scheduledAt = start === undefined ? new Date() : new Date(start);
    if (!Number.isFinite(scheduledAt.getTime())) throw new BadRequestException('Invalid scheduled time');

    const creator = await db.creator.findFirst({ where: { id: creatorId, tenantId }, select: { id: true } });
    if (!creator) throw new NotFoundException();
    return db.workTask.create({ data: { tenantId, kind, scheduledAt, payload: { creatorId } }, select });
  }

  @Post(':id/complete')
  async complete(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Param('id') id: string, @Body() body: { qualified?: unknown; notes?: unknown } | undefined) {
    const actor = await membership(authorization, tenantId, roles);
    const qualified = body?.qualified;
    const notes = body?.notes;
    if (typeof qualified !== 'boolean' || (notes !== undefined && (typeof notes !== 'string' || notes.length > 1000))) {
      throw new BadRequestException('Invalid review result');
    }

    return db.$transaction(async tx => {
      const updated = await tx.workTask.updateMany({
        where: { id, tenantId, kind, status: 'QUEUED', scheduledAt: { lte: new Date() } },
        data: { status: 'SUCCEEDED', result: { qualified, notes: notes?.trim() ?? '' } },
      });
      const task = await tx.workTask.findFirst({ where: { id, tenantId, kind }, select });
      if (!task) throw new NotFoundException();
      if (!updated.count) throw new ConflictException('Review is already completed or not yet due');
      await tx.auditLog.create({
        data: { tenantId, userId: actor.userId, action: 'CREATOR_REVIEW_COMPLETED', entity: 'WorkTask', entityId: id },
      });
      return task;
    });
  }
}
