import { BadRequestException, Body, ConflictException, Controller, Get, Header, Headers, NotFoundException, Param, Post, Query, UnauthorizedException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { platformAdmin } from './platform';
import { browserKinds, candidates, contactKind, devicePlatforms, employeeKinds, field, keyword, profile, profileId, profileKind, schedule, searchKind } from './employee-policy';

const db = new PrismaClient();
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const id = (value: unknown) => field(value, 64, /^[a-z0-9-]+$/i);
type Tx = Prisma.TransactionClient;

function audit(tx: Tx, tenantId: string, action: string, entityId: string, userId?: string, deviceId?: string) {
  return tx.auditLog.create({ data: { tenantId, action: 'EMPLOYEE_' + action, entity: action.startsWith('DEVICE_') ? 'Device' : 'WorkTask', entityId, userId, metadata: deviceId ? { deviceId } : undefined } });
}

@Controller('platform/employees')
export class EmployeesController {
  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Headers('authorization') auth: string, @Query('tenantId') input: string) {
    await platformAdmin(auth);
    const tenantId = id(input);
    const [tasks, devices, audit] = await Promise.all([
      db.workTask.findMany({ where: { tenantId, kind: { in: employeeKinds } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50 }),
      db.device.findMany({ where: { tenantId, platform: { in: devicePlatforms }, status: 'ACTIVE' },
        select: { id: true, name: true, platform: true, lastSeenAt: true } }),
      db.auditLog.findMany({ where: { tenantId, action: { startsWith: 'EMPLOYEE_' } }, orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);
    return { tasks, devices, audit };
  }

  @Post('devices')
  @Header('Cache-Control', 'no-store')
  async enroll(@Headers('authorization') auth: string, @Body() body?: Record<string, unknown>) {
    const userId = await platformAdmin(auth);
    const tenantId = id(body?.tenantId);
    const name = field(body?.name, 100);
    const platform = field(body?.platform, 24);
    if (!devicePlatforms.includes(platform)) throw new BadRequestException('Invalid execution target');
    const token = randomBytes(32).toString('base64url');
    return db.$transaction(async tx => {
      if (!await tx.tenant.count({ where: { id: tenantId } })) throw new NotFoundException();
      const { id } = await tx.device.create({ data: { tenantId, name, platform, status: 'ACTIVE', credentialHash: hash(token) } });
      await audit(tx, tenantId, 'DEVICE_ENROLLED', id, userId);
      return { id, token };
    });
  }

  @Post('devices/:id/revoke')
  async revoke(@Headers('authorization') auth: string, @Param('id') deviceId: string) {
    const userId = await platformAdmin(auth);
    return db.$transaction(async tx => {
      const device = await tx.device.findFirst({ where: { id: deviceId, platform: { in: devicePlatforms } } });
      if (!device) throw new NotFoundException();
      const changed = await tx.device.updateMany({
        where: { id: deviceId, status: 'ACTIVE' }, data: { status: 'REVOKED', credentialHash: null },
      });
      if (!changed.count) throw new ConflictException('Device is inactive');
      await tx.workTask.updateMany({ where: { deviceId, kind: { in: browserKinds }, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'CANCELLED', leaseUntil: null } });
      await audit(tx, device.tenantId, 'DEVICE_REVOKED', deviceId, userId);
      return { revoked: true };
    });
  }

  @Post('tasks')
  async create(@Headers('authorization') auth: string, @Body() body?: Record<string, unknown>) {
    const userId = await platformAdmin(auth);
    const tenantId = id(body?.tenantId);
    const kind = field(body?.kind, 32);
    const scheduledAt = schedule(body?.scheduledAt);
    if (!employeeKinds.includes(kind)) throw new BadRequestException('Invalid task type');

    return db.$transaction(async tx => {
      if (!await tx.tenant.count({ where: { id: tenantId } })) throw new NotFoundException();
      let deviceId: string | undefined;
      let payload: Prisma.InputJsonObject;
      if (kind === contactKind) {
        const contactRef = id(body?.contactRef);
        const operation = field(body?.operation, 16, /^(FRIEND|MESSAGE)$/);
        const consentRef = id(body?.consentRef);
        const draft = field(body?.draft, 500);
        await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${contactKind + contactRef}))`;
        const duplicate = await tx.workTask.findFirst({
          where: { tenantId, kind, AND: [
            { payload: { path: ['contactRef'], equals: contactRef } },
            { OR: [{ status: { in: ['QUEUED', 'RUNNING'] } }, { result: { path: ['optedOut'], equals: true } },
              operation === 'FRIEND'
                ? { status: 'SUCCEEDED', payload: { path: ['operation'], equals: 'FRIEND' } }
                : { status: 'SUCCEEDED', updatedAt: { gt: new Date(Date.now() - 86400000) } }] },
          ] },
        });
        if (duplicate) throw new ConflictException('Contact task already exists or is within the follow-up interval');
        payload = { operation, contactRef, consentRef, draft };
      } else {
        deviceId = id(body?.deviceId);
        if (body?.authorized !== true) throw new BadRequestException('Confirm scope of collection');
        const device = await tx.device.updateMany({
          where: { id: deviceId, tenantId, platform: { in: devicePlatforms }, status: 'ACTIVE' },
          data: { status: 'ACTIVE' },
        });
        if (!device.count) throw new NotFoundException();
        if (kind === searchKind) {
          payload = { keyword: keyword(body?.keyword), autoProfile: body?.autoProfile === true };
        } else {
          const sourceId = id(body?.sourceId);
          const target = profileId(body?.profileId);
          const source = await tx.workTask.findFirst({ where: { id: sourceId, tenantId, kind: searchKind, status: 'SUCCEEDED' } });
          const result = source?.result as { candidates?: string[] } | null;
          if (!result?.candidates?.includes(target)) throw new BadRequestException('Profile must come from a completed search');
          if (await profileExists(tx, tenantId, target)) throw new ConflictException('Profile already scheduled or recorded');
          payload = { profileId: target, sourceId };
        }
      }
      const task = await tx.workTask.create({ data: { tenantId, kind, payload, deviceId, scheduledAt } });
      await audit(tx, tenantId, 'QUEUED', task.id, userId);
      return task;
    });
  }

  @Post('tasks/:id/decision')
  async decision(@Headers('authorization') auth: string, @Param('id') taskId: string, @Body() body?: Record<string, unknown>) {
    const userId = await platformAdmin(auth);
    const decision = field(body?.decision, 16, /^(APPROVE|DECLINE|DONE|ABANDON|OPT_OUT)$/);
    return db.$transaction(async tx => {
      const task = await tx.workTask.findFirst({ where: { id: taskId, kind: contactKind } });
      if (!task) throw new NotFoundException();
      const now = new Date();
      const approving = decision === 'APPROVE';
      const reporting = decision === 'DONE' || decision === 'ABANDON';
      if (approving && (body?.consentVerified !== true || task.scheduledAt > now)) {
        throw new BadRequestException('Confirm current consent and wait until the task is due');
      }
      const status = approving ? 'RUNNING' : decision === 'DONE' ? 'SUCCEEDED' : 'CANCELLED';
      const result = decision === 'DONE' ? {
        completedManually: true, nextFollowUpAt: new Date(now.getTime() + 86400000).toISOString(),
      } : decision === 'OPT_OUT' ? { optedOut: true } : undefined;
      const updated = await tx.workTask.updateMany({
        where: { id: taskId, status: decision === 'OPT_OUT' ? { in: ['QUEUED', 'RUNNING'] } : reporting ? 'RUNNING' : 'QUEUED' },
        data: { status, result, leaseUntil: null },
      });
      if (!updated.count) throw new ConflictException('Task state has changed');
      await audit(tx, task.tenantId, decision, taskId, userId);
      return { status, result };
    });
  }
}

async function profileExists(tx: Tx, tenantId: string, target: string) {
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${profileKind + target}))`;
  return tx.workTask.count({ where: { tenantId, kind: profileKind, status: { in: ['QUEUED', 'RUNNING', 'SUCCEEDED'] },
    payload: { path: ['profileId'], equals: target } } });
}

async function activeDevice(tx: Tx, auth: string, id: string, now: Date) {
  if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth ?? '')) throw new UnauthorizedException();
  const active = await tx.device.updateMany({
    where: { id, status: 'ACTIVE', platform: { in: devicePlatforms }, credentialHash: hash(auth.slice(7)) },
    data: { lastSeenAt: now },
  });
  if (!active.count) throw new UnauthorizedException();
}

@Controller('employee-workers/:device')
export class EmployeeWorkersController {
  @Post('claim')
  async claim(@Headers('authorization') auth: string, @Param('device') deviceId: string) {
    return db.$transaction(async tx => {
      const now = new Date();
      await activeDevice(tx, auth, deviceId, now);
      const task = await tx.workTask.findFirst({
        where: { deviceId, kind: { in: browserKinds }, scheduledAt: { lte: now },
          OR: [{ status: 'QUEUED' }, { status: 'RUNNING', leaseUntil: { lte: now } }] },
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      });
      if (!task) return { task: null };
      const leaseUntil = new Date(now.getTime() + 120000);
      await tx.workTask.update({ where: { id: task.id }, data: { status: 'RUNNING', leaseUntil } });
      await audit(tx, task.tenantId, 'CLAIMED', task.id, undefined, deviceId);
      return { task: { id: task.id, kind: task.kind, payload: task.payload, leaseUntil } };
    });
  }

  @Post(':id/finish')
  async finish(@Headers('authorization') auth: string, @Param('device') deviceId: string,
    @Param('id') taskId: string, @Body() body?: Record<string, unknown>) {
    const lease = schedule(field(body?.leaseUntil, 24));
    return db.$transaction(async tx => {
      const now = new Date();
      await activeDevice(tx, auth, deviceId, now);
      const task = await tx.workTask.findFirst({ where: { id: taskId, deviceId, kind: { in: browserKinds } } });
      if (!task) throw new NotFoundException();
      if (task.status !== 'RUNNING' || task.leaseUntil?.getTime() !== lease.getTime() || lease <= now) {
        throw new ConflictException('Task lease expired or already completed');
      }
      const failed = body?.error !== undefined;
      const result = failed ? { error: field(body?.error, 24, /^(PAGE_UNAVAILABLE|BROWSER_UNAVAILABLE)$/) }
        : task.kind === searchKind ? { candidates: candidates(body?.candidates) } : { profile: profile(body?.profile) };
      await tx.workTask.update({ where: { id: taskId }, data: { result, leaseUntil: null, status: failed ? 'FAILED' : 'SUCCEEDED' } });
      await audit(tx, task.tenantId, failed ? 'FAILED' : 'SUCCEEDED', taskId, undefined, deviceId);
      const input = task.payload as { autoProfile?: boolean };
      if (result.candidates && input.autoProfile) {
        for (const target of result.candidates.slice(0, 3).sort()) {
          if (await profileExists(tx, task.tenantId, target)) continue;
          const child = await tx.workTask.create({ data: {
            tenantId: task.tenantId, kind: profileKind, deviceId, payload: { sourceId: taskId, profileId: target },
          } });
          await audit(tx, task.tenantId, 'QUEUED', child.id, undefined, deviceId);
        }
      }
      return { saved: true };
    });
  }
}
