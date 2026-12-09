import 'reflect-metadata';
import { Controller, Get, Post, Body, Req, Res, Module, HttpCode, HttpException, HttpStatus } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { hash, compare } from 'bcryptjs';
import { sign, verify } from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import type { Request, Response } from 'express';

const prisma = new PrismaClient();
const cookieName = 'workbench_session';
function secret() { const value = process.env.JWT_SECRET; if (!value || value.length < 32) throw new Error('JWT_SECRET must be at least 32 characters'); return value; }
function session(req: Request): { userId: string; tenantId: string } { try { const token = req.cookies?.[cookieName]; if (!token) throw new Error(); const payload = verify(token, secret()); if (typeof payload === 'string' || typeof payload.userId !== 'string' || typeof payload.tenantId !== 'string') throw new Error(); return {userId:payload.userId,tenantId:payload.tenantId}; } catch { throw new HttpException('请先登录', HttpStatus.UNAUTHORIZED); } }
async function member(req: Request) { const identity = session(req); const found = await prisma.tenantMember.findUnique({where:{tenantId_userId:{tenantId:identity.tenantId,userId:identity.userId}}}); if (!found) throw new HttpException('无权访问此工作空间',HttpStatus.FORBIDDEN); return identity; }
function setCookie(res: Response, userId: string, tenantId: string) { res.cookie(cookieName,sign({userId,tenantId},secret(),{expiresIn:'7d'}),{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',maxAge:604800000}); }

@Controller()
class ApiController {
  @Get('health') health() { return {status:'ok'}; }
  @Post('auth/register') async register(@Body() input: {email?:string;password?:string;tenantName?:string}, @Res() res: Response) { const email=input.email?.trim().toLowerCase(); const tenantName=input.tenantName?.trim(); if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !input.password || input.password.length<12 || !tenantName || tenantName.length<2) throw new HttpException('请填写有效邮箱、至少 12 位密码和商家名称',400); try { const result=await prisma.$transaction(async tx => { const user=await tx.user.create({data:{id:randomUUID(),email,passwordHash:await hash(input.password!,12)}}); const tenant=await tx.tenant.create({data:{id:randomUUID(),name:tenantName}}); await tx.tenantMember.create({data:{tenantId:tenant.id,userId:user.id,role:'OWNER'}}); return {user,tenant}; }); setCookie(res,result.user.id,result.tenant.id); return res.status(201).json({userId:result.user.id,tenantId:result.tenant.id,tenantName:result.tenant.name}); } catch (error) { if (typeof error==='object' && error && 'code' in error && error.code==='P2002') throw new HttpException('邮箱已注册',409); throw error; } }
  @Post('auth/login') @HttpCode(200) async login(@Body() input:{email?:string;password?:string},@Res() res:Response) { const user=await prisma.user.findUnique({where:{email:input.email?.trim().toLowerCase()||''}}); if (!user || !input.password || !(await compare(input.password,user.passwordHash))) throw new HttpException('邮箱或密码错误',401); const membership=await prisma.tenantMember.findFirst({where:{userId:user.id},include:{tenant:true}}); if (!membership) throw new HttpException('工作空间不存在',403); setCookie(res,user.id,membership.tenantId); return res.json({userId:user.id,tenantId:membership.tenantId,tenantName:membership.tenant.name}); }
  @Post('auth/logout') @HttpCode(200) logout(@Res() res:Response) { res.clearCookie(cookieName); return res.json({ok:true}); }
  @Get('me') async me(@Req() req:Request) { const identity=await member(req); const tenant=await prisma.tenant.findUnique({where:{id:identity.tenantId}}); return {userId:identity.userId,tenantId:identity.tenantId,tenantName:tenant?.name}; }
  @Get('shops') async shops(@Req() req:Request) { const identity=await member(req); return prisma.shop.findMany({where:{tenantId:identity.tenantId}}); }
  @Post('shops') async createShop(@Req() req:Request,@Body() input:{name?:string}) { const identity=await member(req); const name=input.name?.trim(); if (!name || name.length<2) throw new HttpException('店铺名称至少 2 个字符',400); return prisma.shop.create({data:{id:randomUUID(),tenantId:identity.tenantId,name}}); }
  @Get('sync/tasks') async tasks(@Req() req:Request) { const identity=await member(req); return prisma.syncTask.findMany({where:{tenantId:identity.tenantId},orderBy:{createdAt:'desc'}}); }
  @Post('sync/tasks') async createTask(@Req() req:Request,@Body() input:{shopId?:string;kind?:string}) { const identity=await member(req); if (!input.shopId || !['PRODUCTS','ORDERS'].includes(input.kind||'')) throw new HttpException('无效同步任务',400); const shop=await prisma.shop.findFirst({where:{id:input.shopId,tenantId:identity.tenantId}}); if (!shop) throw new HttpException('店铺不存在',404); return prisma.syncTask.create({data:{id:randomUUID(),tenantId:identity.tenantId,shopId:shop.id,kind:input.kind!,status:'AWAITING_AUTHORIZATION'}}); }
}
@Module({controllers:[ApiController],providers:[]}) class AppModule {}
async function bootstrap() { secret(); const app=await NestFactory.create(AppModule); app.use(cookieParser()); app.enableCors({origin:process.env.WEB_ORIGIN || 'http://localhost:3000',credentials:true}); await app.listen(Number(process.env.PORT)||3001); }
bootstrap();

