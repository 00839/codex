import { BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { membership } from './auth';

const db = new PrismaClient();
const operators = ['OWNER', 'ADMIN', 'MANAGER'];
const select = { id: true, title: true, body: true, status: true, version: true, updatedAt: true } as const;

@Controller('tenants/scripts')
export class ScriptsController {
  @Get()
  async list(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(authorization, tenantId, operators);
    return db.script.findMany({
      where: { tenantId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 100, select,
    });
  }

  @Post()
  async create(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Body() input: { title?: unknown; body?: unknown } | undefined) {
    await membership(authorization, tenantId, operators);
    const title = typeof input?.title === 'string' ? input.title.trim() : '';
    const body = typeof input?.body === 'string' ? input.body.trim() : '';
    if (!title || title.length > 100 || !body || body.length > 4000) {
      throw new BadRequestException('Invalid template');
    }
    return db.script.create({ data: { tenantId, title, body }, select });
  }

  @Post(':id/approve')
  async approve(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string,
    @Param('id') id: string) {
    const actor = await membership(authorization, tenantId, ['OWNER', 'ADMIN']);
    return db.$transaction(async tx => {
      const updated = await tx.script.updateMany({
        where: { id, tenantId, status: 'DRAFT' },
        data: { status: 'APPROVED' },
      });
      const script = await tx.script.findFirst({ where: { id, tenantId }, select });
      if (!script) throw new NotFoundException();
      if (updated.count === 0) {
        if (script.status === 'APPROVED') return script;
        throw new ConflictException('Template cannot be approved');
      }
      await tx.auditLog.create({
        data: { tenantId, userId: actor.userId, action: 'SCRIPT_APPROVED', entity: 'Script', entityId: id },
      });
      return script;
    });
  }
}
