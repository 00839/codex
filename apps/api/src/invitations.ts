import { Body, Controller, Get, Headers, Post, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaClient, TenantRole } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { Throttle } from '@nestjs/throttler';
import { identity } from './auth';

const db = new PrismaClient();
const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function actorFor(auth: string, tenantId: string, allowed: TenantRole[]) {
  const userId = await identity(auth);
  if (!tenantId) throw new BadRequestException('Tenant required');
  const actor = await db.membership.findUnique({ where: { tenantId_userId: { tenantId, userId } }, include: { user: true } });
  if (!actor?.user.emailVerifiedAt || !allowed.includes(actor.role)) throw new ForbiddenException();
  return actor;
}
@Controller('tenants')
export class InvitationController {
  @Get('invitations')
  async list(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string) {
    await actorFor(auth, tenantId, ['OWNER', 'ADMIN']);
    return db.tenantInvitation.findMany({ where: { tenantId }, select: { id: true, email: true, role: true, createdAt: true, expiresAt: true, acceptedAt: true, revokedAt: true }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('invitations')
  async invite(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: any) {
    const actor = await actorFor(auth, tenantId, ['OWNER', 'ADMIN']);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body?.role;
    if (email.length > 254 || !emailPattern.test(email) || !['ADMIN', 'MANAGER', 'MEMBER'].includes(role) || (actor.role !== 'OWNER' && role === 'ADMIN')) {
      throw new BadRequestException('Invalid invitation');
    }
    if (await db.membership.findFirst({ where: { tenantId, user: { email } } })) throw new BadRequestException('Already a member');
    const token = randomBytes(32).toString('base64url');
    const invitation = await db.tenantInvitation.create({ data: { tenantId, email, role, createdBy: actor.userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 48 * 3600_000) } });
    const endpoint = process.env.VERIFICATION_MAIL_WEBHOOK;
    const key = process.env.VERIFICATION_MAIL_KEY;
    const origin = process.env.APP_URL ?? 'http://localhost:3000';
    if (!endpoint || !key) {
      await db.tenantInvitation.delete({ where: { id: invitation.id } });
      throw new ForbiddenException('Invitation email not configured');
    }
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ type: 'tenant-invitation', email, invitationUrl: origin + '/invite?token=' + encodeURIComponent(token), expiresAt: invitation.expiresAt.toISOString() }) });
      if (!response.ok) throw new Error('Mail delivery failed');
    } catch {
      await db.tenantInvitation.delete({ where: { id: invitation.id } });
      throw new ForbiddenException('Invitation email delivery failed');
    }
    await db.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'INVITATION_CREATED', entity: 'TenantInvitation', entityId: invitation.id, metadata: { email, role } } });
    return { id: invitation.id, expiresAt: invitation.expiresAt, sent: true };
  }

  @Post('invitations/revoke')
  async revoke(@Headers('authorization') auth: string, @Headers('x-tenant-id') tenantId: string, @Body() body: any) {
    const actor = await actorFor(auth, tenantId, ['OWNER', 'ADMIN']);
    if (typeof body?.id !== 'string') throw new BadRequestException('Invitation ID required');
    return db.$transaction(async tx => {
      const invitation = await tx.tenantInvitation.findFirst({ where: { id: body.id, tenantId, acceptedAt: null, revokedAt: null } });
      if (!invitation) throw new BadRequestException('Invitation unavailable');
      if (actor.role !== 'OWNER' && invitation.role === 'ADMIN') throw new ForbiddenException();
      const revoked = await tx.tenantInvitation.updateMany({
        where: { id: invitation.id, tenantId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) throw new BadRequestException('Invitation unavailable');
      await tx.auditLog.create({ data: { tenantId, userId: actor.userId, action: 'INVITATION_REVOKED', entity: 'TenantInvitation', entityId: invitation.id } });
      return { revoked: true };
    });
  }
}

@Controller('auth')
export class AcceptInvitationController {
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('accept-invitation')
  async accept(@Headers('authorization') authorization: string, @Body() body: any) {
    const userId = await identity(authorization);
    const token = typeof body?.token === 'string' ? body.token : '';
    if (token.length < 32 || token.length > 256) throw new BadRequestException('Invalid invitation');
    return db.$transaction(async tx => {
      const invitation = await tx.tenantInvitation.findUnique({ where: { tokenHash: hashToken(token) } });
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!invitation || !user?.emailVerifiedAt || user.email !== invitation.email || invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt <= new Date()) throw new ForbiddenException('Invitation unavailable');
      const existing = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: invitation.tenantId, userId } } });
      if (existing) throw new BadRequestException('Already a member');
      const consumed = await tx.tenantInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
      if (consumed.count !== 1) throw new ForbiddenException('Invitation unavailable');
      await tx.membership.create({ data: { tenantId: invitation.tenantId, userId, role: invitation.role } });
      await tx.auditLog.create({ data: { tenantId: invitation.tenantId, userId, action: 'INVITATION_ACCEPTED', entity: 'TenantInvitation', entityId: invitation.id } });
      return { tenantId: invitation.tenantId, role: invitation.role };
    });
  }
}
