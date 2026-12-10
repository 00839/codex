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
 const raceToken='fixture-race-'+randomUUID();
 const racingInvitation=await db.tenantInvitation.create({data:{
   tenantId:a.tenant,email:newMemberEmail,role:'MEMBER',createdBy:a.id,expiresAt:new Date(Date.now()+3600000),
   tokenHash:(await import('node:crypto')).createHash('sha256').update(raceToken).digest('hex'),
 }});
 const [raceAccept,raceRevoke]=await Promise.all([
   call('/auth/accept-invitation',{token:raceToken},newToken),
   call('/tenants/invitations/revoke',{id:racingInvitation.id},a.token,a.tenant),
 ]);
 assert.equal([raceAccept,raceRevoke].filter(result=>result.status===201).length,1);
 const settledInvitation=await db.tenantInvitation.findUniqueOrThrow({where:{id:racingInvitation.id}});
 assert.equal(Boolean(settledInvitation.acceptedAt),raceAccept.status===201);
 assert.equal(Boolean(settledInvitation.revokedAt),raceRevoke.status===201);
 if (settledInvitation.acceptedAt) {
   await db.membership.delete({where:{tenantId_userId:{tenantId:a.tenant,userId:newMember.data.id}}});
 }
 const scriptDraft=await call('/tenants/scripts',{title:'合作邀请',body:'您好，想了解您的合作计划。'},a.token,a.tenant);
 assert.equal(scriptDraft.status,201);
 assert.equal(scriptDraft.data.status,'DRAFT');
 const approvePath='/tenants/scripts/'+scriptDraft.data.id+'/approve';
 assert.equal((await call(approvePath,{},b.token,b.tenant)).status,404);
 assert.equal((await call(approvePath,{},b.token,a.tenant)).status,403);
 assert.equal((await call(approvePath,{},a.token,a.tenant)).data.status,'APPROVED');
 assert.equal((await call(approvePath,{},a.token,a.tenant)).data.status,'APPROVED');
 assert.equal(await db.auditLog.count({where:{entityId:scriptDraft.data.id,action:'SCRIPT_APPROVED'}}),1);
 const creator={nickname:'达人样例',platformUserId:randomUUID(),followers:'9007199254740993'};
 const createdCreator=await call('/tenants/creators',creator,a.token,a.tenant);
 assert.equal(createdCreator.status,201);
 assert.equal(createdCreator.data.followers,creator.followers);
 assert.equal((await call('/tenants/creators',creator,a.token,a.tenant)).status,409);
 assert.equal((await call('/tenants/creators',{...creator,followers:'9223372036854775808'},a.token,a.tenant)).status,400);
 assert.equal((await call('/tenants/creators',undefined,b.token,b.tenant)).data.items.length,0);
 assert.equal((await call('/tenants/creators',creator,b.token,a.tenant)).status,403);
 assert.equal((await call('/tenants/creators',creator,b.token,b.tenant)).status,201);
 const reviewBase='/tenants/review-tasks';
 const review={creatorId:createdCreator.data.id,scheduledAt:new Date(Date.now()+3600000).toISOString()};
 assert.equal((await call(reviewBase,review,b.token,b.tenant)).status,404);
 const scheduled=await call(reviewBase,review,a.token,a.tenant);
 assert.equal(scheduled.status,201);
 const completeReview=reviewBase+'/'+scheduled.data.id+'/complete';
 assert.equal((await call(completeReview,{qualified:true},a.token,a.tenant)).status,409);
 assert.equal((await call(completeReview,{qualified:true},b.token,b.tenant)).status,404);
 await db.workTask.update({where:{id:scheduled.data.id},data:{scheduledAt:new Date(0)}});
 const completedReview=await call(completeReview,{qualified:true,notes:'已复核'},a.token,a.tenant);
 assert.equal(completedReview.status,201);
 assert.deepEqual(completedReview.data.result,{qualified:true,notes:'已复核'});
 assert.equal((await call(completeReview,{qualified:false},a.token,a.tenant)).status,409);
 const enrollment=await call('/devices',{name:'Windows fixture'},a.token,a.tenant);
 assert.equal(enrollment.status,201);
 const devicePath='/devices/'+enrollment.data.id;
 assert.equal((await call(devicePath+'/heartbeat',{},a.token)).status,401);
 assert.equal((await call(devicePath+'/heartbeat',{},enrollment.data.token)).status,201);
 assert.equal((await call(devicePath+'/revoke',{},b.token,b.tenant)).status,404);
 assert.equal((await call(devicePath+'/revoke',{},a.token,a.tenant)).status,201);
 assert.equal((await call(devicePath+'/heartbeat',{},enrollment.data.token)).status,401);
 const keyword={term:'  美妆  ',category:'护肤'};
 const savedKeyword=await call('/tenants/keywords',keyword,a.token,a.tenant);
 assert.equal(savedKeyword.status,201);
 assert.equal(savedKeyword.data.term,'美妆');
 const disabledKeyword=await call('/tenants/keywords',{term:'美妆',enabled:false},a.token,a.tenant);
 assert.equal(disabledKeyword.data.id,savedKeyword.data.id);
 assert.equal(disabledKeyword.data.category,'护肤');
 assert.equal(disabledKeyword.data.enabled,false);
 assert.equal((await call('/tenants/keywords',undefined,b.token,b.tenant)).data.items.length,0);
 assert.equal((await call('/tenants/keywords',keyword,b.token,a.tenant)).status,403);
 assert.equal((await call('/tenants/keywords',keyword,newToken,a.tenant)).status,403);
 const shopName='Primary shop '+randomUUID();
 assert.equal((await call('/tenants/shops',{name:'  '},a.token,a.tenant)).status,400);
 assert.equal((await call('/tenants/shops',{name:shopName},a.token,a.tenant)).status,201);
 assert.equal((await call('/tenants/shops',{name:'Second shop'},a.token,a.tenant)).status,201);
 assert.equal((await call('/tenants/shops',{name:shopName},a.token,a.tenant)).status,409);
 assert.equal((await call('/tenants/shops',undefined,a.token,a.tenant)).data.length,2);
 assert.equal((await call('/tenants/shops',undefined,b.token,b.tenant)).data.length,0);
 assert.equal((await call('/tenants/shops',undefined,b.token,a.tenant)).status,403);
 assert.equal((await call('/tenants/shops',{name:'Other shop'},b.token,a.tenant)).status,403);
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
