import { BadRequestException, Body, ConflictException, Controller, Headers, NotFoundException, Param, Post, UnauthorizedException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { membership } from './auth';

const db = new PrismaClient();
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
      where: { id, status: 'ACTIVE', credentialHash: hash(authorization.slice(7)) },
      data: { lastSeenAt: receivedAt },
    });
    if (updated.count !== 1) throw new UnauthorizedException();
    return { receivedAt };
  }

  @Post(':id/revoke')
  async revoke(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Param('id') id: string) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    return db.$transaction(async tx => {
      const updated = await tx.device.updateMany({
        where: { id, tenantId, status: { not: 'REVOKED' } },
        data: { status: 'REVOKED', credentialHash: null },
      });
      if (!updated.count) {
        if (!await tx.device.count({ where: { id, tenantId } })) throw new NotFoundException();
        throw new ConflictException('Device already revoked');
      }
      await tx.auditLog.create({
        data: { tenantId, userId: actor.userId, action: 'DEVICE_REVOKED', entity: 'Device', entityId: id },
      });
      return { revoked: true };
    });
  }
}
