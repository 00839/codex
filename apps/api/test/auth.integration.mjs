import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { createHmac, randomUUID } from 'node:crypto';
const db=new PrismaClient();
const base='http://localhost:4000/api';
async function call(path,body,token,tenant){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(tenant?{'x-tenant-id':tenant}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:res.status,data:await res.json()};}
try {
 const password='Test-password-'+randomUUID();
 const accounts=[];
 for(let i=0;i<2;i++){const email=randomUUID()+'@example.test';const reg=await call('/auth/register',{email,password,tenantName:'Test '+i});assert.equal(reg.status,201);assert.equal(reg.data.role,'OWNER');const login=await call('/auth/login',{email,password});assert.equal(login.status,201);const token=login.data.accessToken;assert.equal((await call('/tenants/summary',undefined,token,reg.data.tenantId)).status,403);await db.user.update({where:{email},data:{emailVerifiedAt:new Date()}});accounts.push({token,tenant:reg.data.tenantId,id:reg.data.id});}
 const [a,b]=accounts;
 assert.equal((await call('/tenants/summary',undefined,a.token,a.tenant)).status,200);
 assert.equal((await call('/tenants/summary',undefined,a.token,b.tenant)).status,403);
 assert.equal((await call('/tenants/members',undefined,a.token,b.tenant)).status,403);
 assert.equal((await call('/tenants/members/role',{userId:a.id,role:'MEMBER'},a.token,a.tenant)).status,400);
 const newMemberEmail=randomUUID()+'@example.test';
 const newMember=await call('/auth/register',{email:newMemberEmail,password,tenantName:'Test new member'});
 assert.equal(newMember.status,201);
 await db.user.update({where:{email:newMemberEmail},data:{emailVerifiedAt:new Date()}});
 const newLogin=await call('/auth/login',{email:newMemberEmail,password});
 assert.equal(newLogin.status,201);
 const newToken=newLogin.data.accessToken;
 assert.equal((await call('/tenants/members',undefined,newToken,a.tenant)).status,403);
 assert.equal((await call('/tenants/invitations',undefined,a.token,a.tenant)).status,200);
 assert.equal((await call('/tenants/invitations',{email:newMemberEmail,role:'OWNER'},a.token,a.tenant)).status,400);
 const invitationToken='fixture-token-'+randomUUID();
 const invitation=await db.tenantInvitation.create({data:{tenantId:a.tenant,email:newMemberEmail,role:'MANAGER',createdBy:a.id,expiresAt:new Date(Date.now()+3600000),tokenHash:(await import('node:crypto')).createHash('sha256').update(invitationToken).digest('hex')}});
 assert.equal((await call('/auth/accept-invitation',{token:invitationToken},b.token)).status,403);
 const accepted=await call('/auth/accept-invitation',{token:invitationToken},newToken);
 assert.equal(accepted.status,201);
 assert.equal(accepted.data.role,'MANAGER');
 assert.equal((await call('/auth/accept-invitation',{token:invitationToken},newToken)).status,403);
 assert.equal((await call('/tenants/operations',undefined,newToken,a.tenant)).status,200);
 assert.equal((await call('/tenants/members',undefined,newToken,a.tenant)).status,403);
 assert.equal((await call('/tenants/members/role',{userId:a.id,role:'MEMBER'},newToken,a.tenant)).status,403);
 const role=await call('/tenants/members/role',{userId:newMember.data.id,role:'MEMBER'},a.token,a.tenant);
 assert.equal(role.status,201);
 assert.equal((await call('/tenants/operations',undefined,newToken,a.tenant)).status,403);
 assert.equal((await call('/tenants/members/remove',{userId:newMember.data.id},b.token,a.tenant)).status,403);
 assert.equal((await call('/tenants/members/remove',{userId:newMember.data.id},a.token,a.tenant)).status,201);
 assert.equal((await call('/tenants/summary',undefined,newToken,a.tenant)).status,403);
 assert.ok((await db.auditLog.findMany({where:{tenantId:a.tenant,action:{in:['INVITATION_ACCEPTED','MEMBER_ROLE_CHANGED','MEMBER_REMOVED']}}})).length>=3);
 assert.equal((await call('/platform/tenants')).status,401);
 assert.equal((await call('/platform/tenants',undefined,a.token,a.tenant)).status,403);
 const adminId=process.env.PLATFORM_ADMIN_USER_ID;
 assert.ok(adminId);
 const admin=await db.user.create({data:{id:adminId,email:randomUUID()+'@example.test',passwordHash:'fixture'}});
 try {
   const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
   const unsigned=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:adminId,exp:Math.floor(Date.now()/1000)+60});
   const adminToken=unsigned+'.'+createHmac('sha256',process.env.JWT_ACCESS_SECRET).update(unsigned).digest('base64url');
   assert.equal((await call('/platform/tenants',undefined,adminToken)).status,403);
   await db.user.update({where:{id:adminId},data:{emailVerifiedAt:new Date()}});
   const overview=await call('/platform/tenants',undefined,adminToken);
   assert.equal(overview.status,200);
   assert.ok(overview.data.items.some(tenant=>tenant.id===a.tenant && tenant._count.members===1));
   assert.ok(overview.data.items.some(tenant=>tenant.id===b.tenant));
   assert.equal((await call('/platform/tenants?after=%2F',undefined,adminToken)).status,400);
 } finally { await db.user.delete({where:{id:admin.id}}); }
 console.log('Platform admin authorization checks passed');
 console.log('Authentication, invitation, role and tenant isolation checks passed');
}finally{await db.$disconnect();}
