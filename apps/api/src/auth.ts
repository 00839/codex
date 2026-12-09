import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Post, Get, Headers, UnauthorizedException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import { randomBytes, scrypt, timingSafeEqual, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
const derive=promisify(scrypt);
const db=new PrismaClient();
function jwt(){const secret=process.env.JWT_ACCESS_SECRET;if(!secret || secret.length<32 || secret.startsWith('replace-'))throw new Error('Configure JWT_ACCESS_SECRET');return new JwtService({secret});}
async function hash(password:string,salt:string){return (await derive(password,salt,64) as Buffer).toString('hex');}
function credentials(body:any){if(typeof body?.email!=='string'||typeof body?.password!=='string'||body.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())||body.password.length<12||body.password.length>128)throw new BadRequestException('Invalid credentials');return {email:body.email.trim().toLowerCase(),password:body.password};}
@Controller('auth')
export class AuthController {
 @Throttle({default:{limit:3,ttl:60000}})
 @Post('register') async register(@Body() body:any){
 const {email,password}=credentials(body);
 if(typeof body.tenantName!=='string'||!body.tenantName.trim()||body.tenantName.length>100)throw new BadRequestException('Invalid workspace name');
 const salt=randomBytes(16).toString('hex');const passwordHash=salt+':'+await hash(password,salt);
 try {return await db.$transaction(async tx=>{const user=await tx.user.create({data:{email,passwordHash}});const tenant=await tx.tenant.create({data:{name:body.tenantName.trim(),slug:randomUUID()}});await tx.membership.create({data:{userId:user.id,tenantId:tenant.id,role:'OWNER'}});return {id:user.id,tenantId:tenant.id,role:'OWNER',emailVerified:false};});}catch(e:any){if(e.code==='P2002')throw new ConflictException('Registration unavailable');throw e;}
 }
 @Throttle({default:{limit:5,ttl:60000}})
 @Post('login') async login(@Body() body:any){const {email,password}=credentials(body);const user=await db.user.findUnique({where:{email}});const [salt,expected]=(user?.passwordHash??'00000000000000000000000000000000:'+ '0'.repeat(128)).split(':');const actual=await hash(password,salt);if(!user||!timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(expected,'hex')))throw new UnauthorizedException('Invalid credentials');return {accessToken:await jwt().signAsync({sub:user.id},{expiresIn:900,algorithm:'HS256'})};}
 @Get('me') async me(@Headers('authorization') authorization:string){const userId=await identity(authorization);return db.user.findUnique({where:{id:userId},select:{id:true,email:true,emailVerifiedAt:true,memberships:{select:{tenantId:true,role:true,tenant:{select:{name:true}}}}}});}
}
async function identity(header:string){try{if(!header?.startsWith('Bearer '))throw new Error();const payload=await jwt().verifyAsync(header.slice(7),{algorithms:['HS256']});if(typeof payload.sub!=='string')throw new Error();return payload.sub as string;}catch{throw new UnauthorizedException();}}
@Controller('tenants')
export class TenantController {
 @Get('summary') async summary(@Headers('authorization') authorization:string,@Headers('x-tenant-id') tenantId:string){const userId=await identity(authorization);if(!tenantId)throw new BadRequestException('Tenant required');const member=await db.membership.findUnique({where:{tenantId_userId:{tenantId,userId}},include:{user:true}});if(!member)throw new ForbiddenException();if(!member.user.emailVerifiedAt)throw new ForbiddenException('Email verification required');const [creators,devices]=await Promise.all([db.creator.count({where:{tenantId}}),db.device.count({where:{tenantId}})]);return {role:member.role,creators,devices};}
}
