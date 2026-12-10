import {
  BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Req,
} from "@nestjs/common";
import { MemberRole, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { currentUser, setActor } from "./auth.controller";
import { browserProvider } from "./browser-provider";
import { Database } from "./database";
import { localOwnerEmail } from "./local-workspace";
import { parseProductImport } from "./product-import";
import { digest, email, sendLink, text, token } from "./security";

const managers: MemberRole[] = ["OWNER", "ADMIN"];
const operators: MemberRole[] = [...managers, "OPERATOR"];
const allRoles: MemberRole[] = Object.values(MemberRole);

async function lockShop(tx: Prisma.TransactionClient, tenantId: string, shopId: string) {
  const [shop] = await tx.$queryRaw<{ id: string; status: string }[]>`
    SELECT id, status FROM "Shop" WHERE "tenantId" = ${tenantId} AND id = ${shopId} FOR UPDATE
  `;
  if (!shop) throw new NotFoundException("找不到店铺");
  return shop;
}

@Controller("workspaces")
export class WorkspaceController {
  constructor(private readonly db: Database) {}

  private async scoped<T>(
    req: Request, id: string, roles: MemberRole[],
    action: (tx: Prisma.TransactionClient, role: MemberRole) => Promise<T>,
  ) {
    const user = await currentUser(this.db, req);
    return this.db.$transaction(async tx => {
      await setActor(tx, user.id, id);
      const member = await tx.tenantMember.findUnique({
        where: { tenantId_userId: { tenantId: id, userId: user.id } },
      });
      if (!member || !roles.includes(member.role)) throw new ForbiddenException("无权操作此工作空间");
      return action(tx, member.role);
    }, { timeout: 12000 });
  }

  @Post()
  async create(@Req() req: Request, @Body() body: Record<string, unknown>) {
    const user = await currentUser(this.db, req);
    const id = randomUUID();
    return this.db.$transaction(async tx => {
      await setActor(tx, user.id, id);
      const tenant = await tx.tenant.create({ data: { id, slug: id, name: text(body?.name) } });
      await tx.tenantMember.create({ data: { tenantId: id, userId: user.id, role: "OWNER" } });
      return tenant;
    });
  }

  @Get(":id")
  details(@Req() req: Request, @Param("id") id: string) {
    return this.scoped(req, id, allRoles, async (tx, role) => ({
      role,
      shops: await tx.shop.findMany({
        where: { tenantId: id }, orderBy: { createdAt: "desc" },
        include: { _count: { select: { products: true } }, sessions: {
          where: { status: "PENDING", expiresAt: { gt: new Date() } },
          select: { id: true, expiresAt: true }, take: 1, orderBy: { createdAt: "desc" },
        } },
      }),
      tasks: await tx.syncTask.findMany({ where: { tenantId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
      members: managers.includes(role) ? await tx.tenantMember.findMany({
        where: { tenantId: id },
        select: { role: true, user: { select: { email: true } } },
      }) : [],
    }));
  }

  @Post(":id/invitations")
  async invite(@Req() req: Request, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const address = email(body?.email);
    const role = text(body?.role) as MemberRole;
    const raw = token();
    await this.scoped(req, id, managers, async (tx, actorRole) => {
      if (!allRoles.includes(role) || role === "OWNER" || (role === "ADMIN" && actorRole !== "OWNER")) {
        throw new ForbiddenException("无法邀请此角色");
      }
      await tx.invitation.create({ data: {
        digest: digest(raw), tenantId: id, email: address, role, expiresAt: new Date(Date.now() + 72 * 3600_000),
      } });
    });
    await sendLink(address, "/workspace", "你收到一封抖店工作台邀请", { invite: raw, tenant: id });
    return { message: "邀请已发送" };
  }

  @Post(":id/invitations/accept")
  async accept(@Req() req: Request, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    const user = await currentUser(this.db, req);
    const code = digest(text(body?.token, 100));
    await this.db.$transaction(async tx => {
      await setActor(tx, user.id, id);
      const where = { digest: code, tenantId: id, email: user.email, expiresAt: { gt: new Date() } };
      const invitation = await tx.invitation.findFirst({ where });
      if (!invitation || !(await tx.invitation.deleteMany({ where })).count) {
        throw new ForbiddenException("邀请已失效或邮箱不匹配");
      }
      await tx.tenantMember.createMany({
        data: [{ tenantId: id, userId: user.id, role: invitation.role }], skipDuplicates: true,
      });
    });
    return { message: "已加入工作空间" };
  }

  @Post(":id/shops")
  addShop(@Req() req: Request, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.scoped(req, id, managers, tx => tx.shop.create({ data: { tenantId: id, name: text(body?.name) } }));
  }

  @Post(":id/shops/:shopId/browser")
  async openBrowser(@Req() req: Request, @Param("id") id: string, @Param("shopId") shopId: string) {
    const scope = { tenantId: id, shopId, status: "PENDING" as const };
    const { lease, provider } = await this.scoped(req, id, managers, async tx => {
      await lockShop(tx, id, shopId);
      const provider = browserProvider();
      const now = new Date();
      await tx.browserSession.updateMany({ where: { ...scope, expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
      const lease = await tx.browserSession.findFirst({ where: { ...scope, expiresAt: { gt: now } } })
        ?? await tx.browserSession.create({ data: { ...scope, expiresAt: new Date(Date.now() + 15 * 60_000) } });
      return { lease, provider };
    });

    return this.scoped(req, id, managers, async tx => {
      await lockShop(tx, id, shopId);
      const session = await tx.browserSession.findFirst({
        where: { ...scope, id: lease.id, expiresAt: { gt: new Date() } },
      });
      if (!session) throw new NotFoundException("授权会话已失效");
      const launchUrl = await provider("open", session);
      await tx.shop.update({ where: { tenantId_id: { tenantId: id, id: shopId } }, data: { status: "PENDING" } });
      return { launchUrl, expiresAt: session.expiresAt };
    });
  }

  @Post(":id/shops/:shopId/revoke")
  revoke(@Req() req: Request, @Param("id") id: string, @Param("shopId") shopId: string) {
    return this.scoped(req, id, managers, async tx => {
      await lockShop(tx, id, shopId);
      const where = { tenantId: id, shopId, status: { in: ["PENDING", "CONNECTED"] as ("PENDING" | "CONNECTED")[] } };
      const sessions = await tx.browserSession.findMany({ where });
      for (const session of sessions) {
        if (session.expiresAt && session.expiresAt > new Date()) await browserProvider()("close", session);
      }
      await tx.browserSession.updateMany({ where, data: { status: "REVOKED" } });
      return tx.shop.update({ where: { tenantId_id: { tenantId: id, id: shopId } }, data: { status: "REVOKED" } });
    });
  }

  @Get(":id/shops/:shopId/products")
  products(@Req() req: Request, @Param("id") id: string, @Param("shopId") shopId: string) {
    return this.scoped(req, id, allRoles, async tx => {
      const shop = await tx.shop.findUnique({ where: { tenantId_id: { tenantId: id, id: shopId } } });
      if (!shop) throw new NotFoundException("找不到店铺");
      return tx.product.findMany({
        where: { tenantId: id, shopId },
        select: { externalId: true, title: true, status: true, browserSnapshot: true },
        orderBy: { externalId: "desc" },
        take: 100,
      });
    });
  }

  @Post(":id/shops/:shopId/products/import")
  importProducts(@Req() req: Request, @Param("id") id: string, @Param("shopId") shopId: string, @Body() body: unknown) {
    return this.scoped(req, id, operators, tx => this.saveProducts(tx, id, shopId, body, "MANUAL"));
  }

  @Post(":id/shops/:shopId/products/browser-import")
  importBrowserProducts(
    @Req() req: Request, @Param("id") id: string, @Param("shopId") shopId: string,
    @Body() body: { manifest?: unknown; failed?: unknown },
  ) {
    if (!localOwnerEmail) throw new NotFoundException();
    return this.scoped(req, id, operators, async tx => {
      if (body?.failed === true && body.manifest === undefined) {
        await lockShop(tx, id, shopId);
        await tx.syncTask.create({ data: {
          tenantId: id, shopId, entityType: "PRODUCT", source: "BROWSER", status: "FAILED",
          error: "浏览器采集或入库失败，请查看本机执行日志",
        } });
        return { imported: 0 };
      }
      if (body?.failed !== undefined) throw new BadRequestException("导入请求格式无效");
      return this.saveProducts(tx, id, shopId, body?.manifest, "BROWSER");
    });
  }

  private async saveProducts(
    tx: Prisma.TransactionClient, tenantId: string, shopId: string, body: unknown,
    source: "MANUAL" | "BROWSER",
  ) {
    const products = parseProductImport(body);
    const shop = await lockShop(tx, tenantId, shopId);
    if (source === "BROWSER" && shop.status === "REVOKED") throw new ForbiddenException("店铺已解除");
    for (const product of products) {
      await tx.product.upsert({
        where: { shopId_externalId: { shopId, externalId: product.externalId } },
        create: { ...product, shopId, tenantId },
        update: { title: product.title, status: product.status, browserSnapshot: product.browserSnapshot },
      });
    }
    await tx.syncTask.create({ data: {
      tenantId, shopId, entityType: "PRODUCT", source, status: "SUCCEEDED",
    } });
    return { imported: products.length };
  }

  @Post(":id/shops/:shopId/sync")
  sync(@Req() req: Request, @Param("id") id: string, @Param("shopId") shopId: string, @Body() body: Record<string, unknown>) {
    return this.scoped(req, id, operators, async tx => {
      await lockShop(tx, id, shopId);
      const entityType = text(body?.entityType);
      if (!["PRODUCT", "ORDER"].includes(entityType)) throw new ForbiddenException("不支持此同步类型");
      const where = { tenantId: id, shopId, entityType, status: "PAUSED" as const };
      return await tx.syncTask.findFirst({ where }) ?? tx.syncTask.create({
        data: { ...where, source: "BROWSER", error: "等待平台授权及已审核的同步连接器" },
      });
    });
  }
}
