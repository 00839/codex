import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { createHash, randomBytes } from 'node:crypto';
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
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'DEVICE_REVOKED', entity: 'Device', entityId: id } });
      return { revoked: true };
    });
  }
}

@Controller('agent')
export class AgentController {
  @Post('heartbeat')
  async heartbeat(@Headers('authorization') authorization: string) {
    const parts = /^Bearer ([a-zA-Z0-9_-]{1,100})\.([a-zA-Z0-9_-]{43})$/.exec(authorization ?? '');
    if (!parts) throw new ForbiddenException();
    const [, id, secret] = parts;
    const result = await db.device.updateMany({
      where: { id, credentialHash: digest(secret), status: { in: ['PENDING', 'ACTIVE'] } },
      data: { status: 'ACTIVE', lastSeenAt: new Date() },
    });
    if (result.count !== 1) throw new ForbiddenException();
    return { active: true };
  }
}
