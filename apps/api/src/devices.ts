import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { reviewKind, reviewText } from './review';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { db, membership } from './auth';

const administrators = ['OWNER', 'ADMIN'];
const fields = { id: true, name: true, platform: true, status: true, createdAt: true, lastSeenAt: true } as const;

function digest(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

@Controller('tenants/devices')
export class DeviceController {
  @Get()
  async list(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(auth, tenantId, administrators);
    return db.device.findMany({ where: { tenantId }, select: fields, orderBy: { createdAt: 'desc' } });
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post()
  async enroll(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: { name?: unknown }) {
    const actor = await membership(auth, tenantId, administrators);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) throw new BadRequestException('Invalid device name');
    const secret = randomBytes(32).toString('base64url');
    const device = await db.$transaction(async tx => {
      const row = await tx.device.create({
        data: { tenantId, name, credentialHash: digest(secret) },
        select: fields,
      });
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'DEVICE_ENROLLED', entity: 'Device', entityId: row.id } });
      return row;
    });
    return { ...device, credential: device.id + '.' + secret };
  }

  @Post(':id/revoke')
  async revoke(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Param('id') id: string) {
    const actor = await membership(auth, tenantId, administrators);
    return db.$transaction(async tx => {
      const result = await tx.device.updateMany({
        where: { id, tenantId, status: { not: 'REVOKED' } },
        data: { status: 'REVOKED', credentialHash: null },
      });
      if (result.count !== 1) throw new NotFoundException('Device unavailable');
      await tx.workTask.updateMany({
        where: { tenantId, deviceId: id, kind: reviewKind, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { deviceId: null, status: 'QUEUED', leaseUntil: null, leaseToken: null },
      });
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'DEVICE_REVOKED', entity: 'Device', entityId: id } });
      return { revoked: true };
    });
  }
}

// The update locks this device until the request transaction commits. Revocation
// and task operations acquire the device and task locks in the same order.
async function touchDevice(tx: Prisma.TransactionClient, authorization: string) {
  const parts = /^Bearer ([a-zA-Z0-9_-]{1,100})\.([a-zA-Z0-9_-]{43})$/.exec(authorization ?? '');
  if (!parts) throw new ForbiddenException();
  const [, id, secret] = parts;
  const [device] = await tx.device.updateManyAndReturn({
    where: { id, credentialHash: digest(secret), status: { in: ['PENDING', 'ACTIVE'] } },
    data: { status: 'ACTIVE', lastSeenAt: new Date() },
    select: { id: true, tenantId: true },
  });
  if (!device) throw new ForbiddenException();
  return device;
}

@Controller('agent')
export class AgentController {
  @Post('heartbeat')
  async heartbeat(@Headers('authorization') authorization: string) {
    await db.$transaction(tx => touchDevice(tx, authorization));
    return { active: true };
  }

  @Post('reviews/claim')
  async claim(@Headers('authorization') authorization: string) {
    return db.$transaction(async tx => {
      const device = await touchDevice(tx, authorization);
      const now = new Date();
      const scope = { tenantId: device.tenantId, deviceId: device.id, kind: reviewKind };
      const active = await tx.workTask.findFirst({ where: { ...scope, status: 'RUNNING', leaseUntil: { gt: now } }, select: { id: true } });
      if (active) return { task: null };
      const queued = await tx.workTask.findMany({
        where: { ...scope, OR: [{ status: 'QUEUED' }, { status: 'RUNNING', leaseUntil: { lte: now } }] },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, payload: true },
        take: 10,
      });
      for (const task of queued) {
        const payload = task.payload as { creatorId: string; scriptId: string; shopId: string; accountLabel: string; dueAt: string };
        const shop = payload?.shopId && await tx.shop.findFirst({
          where: { id: payload.shopId, tenantId: device.tenantId, archivedAt: null }, select: { name: true },
        });
        const creator = payload?.creatorId && await tx.creator.findFirst({
          where: { id: payload.creatorId, tenantId: device.tenantId }, select: { nickname: true, platformUserId: true },
        });
        const script = payload?.scriptId && await tx.script.findFirst({
          where: { id: payload.scriptId, tenantId: device.tenantId, status: 'APPROVED' }, select: { title: true, body: true },
        });
        if (!shop || !creator || !script) {
          await tx.workTask.update({ where: { id: task.id }, data: { status: 'CANCELLED', leaseUntil: null, leaseToken: null } });
          continue;
        }
        const leaseToken = randomUUID();
        const leaseUntil = new Date(Date.now() + 30 * 60_000);
        await tx.workTask.update({ where: { id: task.id }, data: { status: 'RUNNING', leaseToken, leaseUntil } });
        return { task: { id: task.id, leaseToken, leaseUntil, shop, creator, script, accountLabel: payload.accountLabel, dueAt: payload.dueAt } };
      }
      return { task: null };
    });
  }

  @Post('reviews/:id/complete')
  async complete(@Headers('authorization') authorization: string, @Param('id') id: string, @Body() body: { leaseToken?: unknown; note?: unknown }) {
    return db.$transaction(async tx => {
      const device = await touchDevice(tx, authorization);
      const leaseToken = reviewText(body?.leaseToken, 36);
      const note = reviewText(body?.note, 2000);
      const where = { id, tenantId: device.tenantId, deviceId: device.id, kind: reviewKind, leaseToken };
      const result = await tx.workTask.updateMany({
        where: { ...where, status: 'RUNNING', leaseUntil: { gt: new Date() } },
        data: { status: 'SUCCEEDED', leaseUntil: null, result: { note, reviewedByDevice: device.id } },
      });
      if (!result.count) {
        const prior = await tx.workTask.findFirst({ where: { ...where, status: 'SUCCEEDED' }, select: { result: true } });
        if (prior?.result && typeof prior.result === 'object' && 'note' in prior.result && prior.result.note === note) {
          return { completed: true };
        }
        throw new NotFoundException('Active task lease unavailable');
      }
      await tx.auditLog.create({
        data: { tenantId: device.tenantId, action: 'REVIEW_COMPLETED', entity: 'WorkTask', entityId: id, metadata: { deviceId: device.id } },
      });
      return { completed: true };
    });
  }
}
