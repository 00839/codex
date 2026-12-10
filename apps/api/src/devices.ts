import { BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Post, UnauthorizedException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { membership } from './auth';

const db = new PrismaClient();
const browserKind = 'LOCAL_BROWSER_SNAPSHOT';
const dayMs = 24 * 60 * 60 * 1000;
const taskSelect = { id: true, deviceId: true, scheduledAt: true, status: true, result: true } as const;

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

@Controller('devices')
export class DevicesController {
  @Post()
  async enroll(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Body() body: { name?: unknown } | undefined) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) throw new BadRequestException('Invalid device name');

    const token = randomBytes(32).toString('base64url');
    const device = await db.$transaction(async tx => {
      const created = await tx.device.create({
        data: { tenantId, name, credentialHash: hash(token), status: 'ACTIVE' },
        select: { id: true, name: true },
      });
      await tx.auditLog.create({
        data: { tenantId, userId: actor.userId, action: 'DEVICE_ENROLLED', entity: 'Device', entityId: created.id },
      });
      return created;
    });
    return { ...device, token };
  }

  @Post(':id/heartbeat')
  async heartbeat(@Headers('authorization') authorization: string, @Param('id') id: string) {
    if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(authorization ?? '')) throw new UnauthorizedException();
    const receivedAt = new Date();
    const updated = await db.device.updateMany({
      where: { id, status: 'ACTIVE', platform: 'windows', credentialHash: hash(authorization.slice(7)) },
      data: { lastSeenAt: receivedAt },
    });
    if (updated.count !== 1) throw new UnauthorizedException();
    return { receivedAt };
  }

  @Get('browser-tasks')
  async browserTasks(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(auth, tenantId, ['OWNER', 'ADMIN', 'MANAGER']);
    const [devices, tasks] = await Promise.all([
      db.device.findMany({ where: { tenantId, status: 'ACTIVE', platform: 'windows' }, select: { id: true, name: true, lastSeenAt: true } }),
      db.workTask.findMany({ where: { tenantId, kind: browserKind }, orderBy: { createdAt: 'desc' }, take: 50, select: taskSelect }),
    ]);
    return { devices, tasks };
  }

  @Post('browser-tasks')
  async schedule(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string,
    @Body() body: { deviceId?: unknown; scheduledAt?: unknown; repeatDaily?: unknown } | undefined) {
    await membership(auth, tenantId, ['OWNER', 'ADMIN', 'MANAGER']);
    const deviceId = body?.deviceId;
    const raw = body?.scheduledAt;
    const repeatDaily = body?.repeatDaily;
    if (repeatDaily !== undefined && typeof repeatDaily !== 'boolean') throw new BadRequestException('Invalid recurrence');
    if (typeof deviceId !== 'string' || !deviceId || deviceId.length > 64 ||
        (raw !== undefined && (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(raw)))) {
      throw new BadRequestException('Invalid device or schedule');
    }
    const scheduledAt = raw === undefined ? new Date() : new Date(raw);
    if (!Number.isFinite(scheduledAt.getTime()) || (raw !== undefined && scheduledAt.toISOString() !== raw)) {
      throw new BadRequestException('Invalid scheduled time');
    }
    const device = await db.device.findFirst({ where: { id: deviceId, tenantId, status: 'ACTIVE', platform: 'windows' }, select: { id: true } });
    if (!device) throw new NotFoundException();
    return db.workTask.create({ data: { tenantId, deviceId, kind: browserKind, scheduledAt, payload: { repeatDaily: repeatDaily === true } }, select: taskSelect });
  }

  @Post('browser-tasks/:taskId/cancel')
  async cancel(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string,
    @Param('taskId') taskId: string) {
    await membership(auth, tenantId, ['OWNER', 'ADMIN', 'MANAGER']);
    const where = { id: taskId, tenantId, kind: browserKind };
    const updated = await db.workTask.updateMany({ where: { ...where, status: 'QUEUED' }, data: { status: 'CANCELLED' } });
    if (updated.count) return { cancelled: true };
    if (!await db.workTask.count({ where })) throw new NotFoundException();
    throw new ConflictException('Only queued tasks can be cancelled');
  }

  @Post(':id/browser-tasks/claim')
  async claim(@Headers('authorization') auth: string, @Param('id') id: string) {
    const credentialHash = this.deviceHash(auth);
    return db.$transaction(async tx => {
      const now = new Date();
      const active = await tx.device.updateMany({ where: { id, credentialHash, status: 'ACTIVE', platform: 'windows' }, data: { lastSeenAt: now } });
      if (!active.count) throw new UnauthorizedException();
      const where = {
        deviceId: id, kind: browserKind, scheduledAt: { lte: now },
        OR: [{ status: 'QUEUED' as const }, { status: 'RUNNING' as const, leaseUntil: { lte: now } }],
      };
      const task = await tx.workTask.findFirst({ where, orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }], select: { id: true } });
      if (!task) return { task: null };
      const leaseUntil = new Date(now.getTime() + 120000);
      const updated = await tx.workTask.updateMany({
        where: { ...where, id: task.id }, data: { status: 'RUNNING', leaseUntil },
      });
      return { task: updated.count ? { id: task.id, leaseUntil } : null };
    });
  }

  @Post(':id/browser-tasks/:taskId/finish')
  async finish(@Headers('authorization') auth: string, @Param('id') id: string, @Param('taskId') taskId: string,
    @Body() body: { leaseUntil?: unknown; title?: unknown; profile?: { nickname?: unknown; region?: unknown; followers?: unknown }; error?: unknown } | undefined) {
    const credentialHash = this.deviceHash(auth);
    const lease = typeof body?.leaseUntil === 'string' ? new Date(body.leaseUntil) : new Date(NaN);
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const input = body?.profile;
    const nickname = typeof input?.nickname === 'string' ? input.nickname.trim() : '';
    const region = input?.region;
    const followers = input?.followers;
    const profileValid = !!nickname && nickname.length <= 100 &&
      (region === null || (typeof region === 'string' && region.trim().length > 0 && region.length <= 40)) &&
      (followers === null || (typeof followers === 'string' && /^\d[\d,，]*(?:\.\d+)?(?:\s*[万亿])?\+?$/.test(followers) && followers.length <= 30));
    const error = body?.error;
    const failed = error === 'PAGE_UNAVAILABLE' || error === 'BROWSER_UNAVAILABLE';
    if (!Number.isFinite(lease.getTime()) || (failed ? body?.title !== undefined || input !== undefined :
      error !== undefined || (input !== undefined ? !profileValid || body?.title !== undefined : !title || title.length > 300))) {
      throw new BadRequestException('Invalid browser result');
    }
    return db.$transaction(async tx => {
      const now = new Date();
      const active = await tx.device.updateMany({ where: { id, credentialHash, status: 'ACTIVE', platform: 'windows' }, data: { lastSeenAt: now } });
      if (!active.count) throw new UnauthorizedException();
      const task = await tx.workTask.findFirst({ where: { id: taskId, deviceId: id, kind: browserKind } });
      if (!task) throw new NotFoundException();
      const result = failed ? { error: String(error) } : input !== undefined
        ? { profile: { nickname, region: typeof region === 'string' ? region.trim() : null, followers: typeof followers === 'string' ? followers : null } }
        : { title };
      const updated = await tx.workTask.updateMany({
        where: { id: taskId, deviceId: id, kind: browserKind, status: 'RUNNING', leaseUntil: { equals: lease, gt: now } },
        data: { status: failed ? 'FAILED' : 'SUCCEEDED', result, leaseUntil: null },
      });
      if (!updated.count) throw new ConflictException('Task lease expired or already completed');
      const payload = task.payload;
      if (payload && typeof payload === 'object' && !Array.isArray(payload) && payload.repeatDaily === true) {
        const elapsed = now.getTime() - task.scheduledAt.getTime();
        const next = task.scheduledAt.getTime() + (Math.floor(elapsed / dayMs) + 1) * dayMs;
        await tx.workTask.create({
          data: { tenantId: task.tenantId, deviceId: id, kind: browserKind,
            scheduledAt: new Date(next), payload: { repeatDaily: true } },
        });
      }
      return { saved: true };
    });
  }

  private deviceHash(auth: string) {
    if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth ?? '')) throw new UnauthorizedException();
    return hash(auth.slice(7));
  }

  @Post(':id/revoke')
  async revoke(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Param('id') id: string) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    return db.$transaction(async tx => {
      const updated = await tx.device.updateMany({
        where: { id, tenantId, status: { not: 'REVOKED' }, platform: 'windows' },
        data: { status: 'REVOKED', credentialHash: null },
      });
      if (!updated.count) {
        if (!await tx.device.count({ where: { id, tenantId, platform: 'windows' } })) throw new NotFoundException();
        throw new ConflictException('Device already revoked');
      }
      await tx.auditLog.create({
        data: { tenantId, userId: actor.userId, action: 'DEVICE_REVOKED', entity: 'Device', entityId: id },
      });
      return { revoked: true };
    });
  }
}
