import {
  Body, ConflictException, Controller, ForbiddenException, Get, Post, Req, Res, UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { Database } from "./database";
import { localOwnerEmail } from "./local-workspace";
import { digest, email, hashPassword, matchesPassword, password, sendLink, text, token } from "./security";

const cookieName = "shop_session";
const sessionOptions = { httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/api" };
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;

function sessionDigest(req: Request) {
  const raw = req.headers.cookie?.split(";").map(item => item.trim()).find(item => item.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  return raw && /^[\w-]{43}$/.test(raw) ? digest(raw) : "";
}

export async function currentUser(db: Database, req: Request) {
  if (localOwnerEmail) {
    const owner = await db.user.findUnique({
      where: { email: localOwnerEmail },
      select: { id: true, email: true, verifiedAt: true },
    });
    if (!owner?.verifiedAt) throw new UnauthorizedException("本机工作空间身份未配置");
    return owner;
  }
  const session = await db.accountToken.findFirst({
    where: { digest: sessionDigest(req), purpose: "SESSION", expiresAt: { gt: new Date() } },
    select: { user: { select: { id: true, email: true, verifiedAt: true } } },
  });
  if (!session?.user.verifiedAt) throw new UnauthorizedException("请先登录");
  return session.user;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly db: Database) {}

  @Post("register")
  async register(@Body() body: Record<string, unknown>) {
    const address = email(body?.email);
    const raw = token();
    const account = await this.db.user.upsert({
      where: { email: address }, update: {}, create: { email: address, passwordHash: "" },
      select: { id: true, verifiedAt: true },
    });
    if (!account.verifiedAt) {
      await this.db.accountToken.create({ data: {
        digest: digest(raw), userId: account.id, purpose: "VERIFY_EMAIL", expiresAt: new Date(Date.now() + 30 * 60_000),
      } });
      await sendLink(address, "/workspace", "验证你的抖店工作台邮箱", { verify: raw });
    }
    return { message: "若此邮箱可以注册，请查收验证邮件。" };
  }

  @Post("verify")
  async verify(@Body() body: Record<string, unknown>) {
    const code = digest(text(body?.token, 100));
    const passwordHash = await hashPassword(password(body?.password, 12));
    await this.db.$transaction(async tx => {
      const record = await tx.accountToken.findFirst({
        where: { digest: code, purpose: "VERIFY_EMAIL", expiresAt: { gt: new Date() } },
      });
      if (!record) throw new ForbiddenException("验证链接已失效");
      const verifiedAt = new Date();
      const result = await tx.user.updateMany({
        where: { id: record.userId, verifiedAt: null }, data: { verifiedAt, passwordHash },
      });
      if (!result.count) throw new ConflictException("邮箱已验证");
      await tx.accountToken.deleteMany({ where: { userId: record.userId, purpose: "VERIFY_EMAIL" } });
    });
    return { message: "邮箱已验证，可以登录。" };
  }

  @Post("login")
  async login(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    const account = await this.db.user.findUnique({ where: { email: email(body?.email) } });
    const valid = await matchesPassword(password(body?.password), account?.passwordHash);
    if (!valid || !account?.verifiedAt) throw new UnauthorizedException("邮箱或密码有误，或邮箱尚未验证");
    const raw = token();
    await this.db.accountToken.create({ data: {
      digest: digest(raw), userId: account.id, purpose: "SESSION", expiresAt: new Date(Date.now() + sessionLifetime),
    } });
    res.cookie(cookieName, raw, { ...sessionOptions, maxAge: sessionLifetime });
    return { email: account.email };
  }

  @Post("logout")
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.db.accountToken.deleteMany({ where: { digest: sessionDigest(req), purpose: "SESSION" } });
    res.clearCookie(cookieName, sessionOptions);
    return { ok: true };
  }

  @Get("me")
  async me(@Req() req: Request) {
    const user = await currentUser(this.db, req);
    const memberships = await this.db.$transaction(async tx => {
      await setActor(tx, user.id);
      return tx.tenantMember.findMany({
        where: { userId: user.id },
        select: { role: true, tenant: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      });
    });
    return { email: user.email, memberships, local: Boolean(localOwnerEmail) };
  }
}

export async function setActor(tx: Prisma.TransactionClient, userId: string, tenantId = "") {
  await tx.$queryRaw`SELECT set_config('app.user_id', ${userId}, true), set_config('app.tenant_id', ${tenantId}, true)`;
}
