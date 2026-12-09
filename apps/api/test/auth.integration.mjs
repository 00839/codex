import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
const db=new PrismaClient();
const base='http://localhost:4000/api';
async function call(path,body,token,tenant){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(tenant?{'x-tenant-id':tenant}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:res.status,data:await res.json()};}
try {
 const password='Test-password-'+randomUUID();
 const accounts=[];
 for(let i=0;i<2;i++){const email=i===0?'platform-admin@example.test':randomUUID()+'@example.test';const reg=await call('/auth/register',{email,password,tenantName:'Test '+i});assert.equal(reg.status,201);assert.equal(reg.data.role,'OWNER');const login=await call('/auth/login',{email,password});assert.equal(login.status,201);const token=login.data.accessToken;assert.equal((await call('/tenants/summary',undefined,token,reg.data.tenantId)).status,403);await db.user.update({where:{email},data:{emailVerifiedAt:new Date()}});accounts.push({token,tenant:reg.data.tenantId,id:reg.data.id,email});}
 const [a,b]=accounts;
 assert.equal((await call('/tenants/summary',undefined,a.token,a.tenant)).status,200);
 assert.equal((await call('/tenants/summary',undefined,a.token,b.tenant)).status,403);
 assert.equal((await call('/tenants/members',undefined,a.token,b.tenant)).status,403);
 assert.equal((await call('/tenants/members/role',{userId:a.id,role:'MEMBER'},a.token,a.tenant)).status,400);
 assert.equal((await call('/platform/tenants',undefined,b.token)).status,403);
 const directory = await call('/platform/tenants',undefined,a.token);
 assert.equal(directory.status,200);
 assert.ok(directory.data.items.some(tenant => tenant.id===b.tenant));
 const shop = await call('/tenants/shops',{name:'First shop'},a.token,a.tenant);
 assert.equal(shop.status,201);
 assert.equal((await call('/tenants/shops',{name:'Second shop'},a.token,a.tenant)).status,201);
 assert.equal((await call('/tenants/shops',undefined,a.token,a.tenant)).data.length,2);
 assert.equal((await call('/tenants/shops',undefined,b.token,b.tenant)).data.length,0);
 const shopPath = '/tenants/shops/'+shop.data.id;
 assert.equal((await call(shopPath+'/rename',{name:'Other tenant'},b.token,b.tenant)).status,404);
 assert.equal((await call(shopPath+'/rename',{name:'Renamed'},a.token,a.tenant)).status,201);
 assert.equal((await call(shopPath+'/browser',{},b.token,b.tenant)).status,404);
 assert.equal((await call(shopPath+'/browser',{},a.token,a.tenant)).status,503);
 assert.equal((await call(shopPath+'/archive',{},b.token,b.tenant)).status,404);
 assert.equal((await call(shopPath+'/archive',{},a.token,a.tenant)).status,201);
 assert.equal((await call(shopPath+'/rename',{name:'Archived'},a.token,a.tenant)).status,404);
 const enroll = await call('/tenants/devices',{name:'Windows workstation'},a.token,a.tenant);
 assert.equal(enroll.status,201);
 assert.equal((await call('/agent/heartbeat',{},enroll.data.credential)).status,201);
 const devices = await call('/tenants/devices',undefined,a.token,a.tenant);
 assert.equal(devices.data[0].status,'ACTIVE');
 assert.equal(devices.data[0].credentialHash,undefined);
 const revoke = '/tenants/devices/'+enroll.data.id+'/revoke';
 assert.equal((await call(revoke,{},b.token,b.tenant)).status,404);
 assert.equal((await call(revoke,{},a.token,a.tenant)).status,201);
 assert.equal((await call('/agent/heartbeat',{},enroll.data.credential)).status,403);
 const issue = await call('/tenants/invitations', {email:b.email,role:'MANAGER'}, a.token, a.tenant);
 assert.equal(issue.status,201);
 const list = await call('/tenants/invitations',undefined,a.token,a.tenant);
 assert.equal(list.status,200);
 assert.equal(list.data[0].email,b.email);
 assert.equal(list.data[0].token,undefined);
 assert.equal(list.data[0].tokenHash,undefined);
 assert.equal((await call('/tenants/invitations/revoke',{id:issue.data.id},b.token,b.tenant)).status,400);
 assert.equal((await call('/auth/accept-invitation',{token:issue.data.token},a.token)).status,403);
 const results = await Promise.all([
   call('/auth/accept-invitation',{token:issue.data.token},b.token),
   call('/auth/accept-invitation',{token:issue.data.token},b.token),
 ]);
 assert.equal(results.filter(result => result.status===201).length,1);
 assert.ok(results.every(result => [201,400,403].includes(result.status)));
 assert.equal((await call('/tenants/summary',undefined,b.token,a.tenant)).data.role,'MANAGER');
 assert.equal((await call('/tenants/members',undefined,b.token,a.tenant)).status,403);
 assert.equal((await call('/tenants/members/role',{userId:b.id,role:'ADMIN'},a.token,a.tenant)).status,201);
 assert.equal((await call('/tenants/members',undefined,b.token,a.tenant)).status,200);
 assert.equal((await call('/tenants/invitations',{email:'third@example.test',role:'ADMIN'},b.token,a.tenant)).status,400);
 assert.equal((await call('/tenants/members/remove',{userId:b.id},a.token,a.tenant)).status,201);
 assert.equal((await call('/tenants/summary',undefined,b.token,a.tenant)).status,403);
 const revoked = await call('/tenants/invitations',{email:b.email,role:'MEMBER'},a.token,a.tenant);
 assert.equal(revoked.status,201);
 assert.equal((await call('/tenants/invitations/revoke',{id:revoked.data.id},a.token,a.tenant)).status,201);
 assert.equal((await call('/auth/accept-invitation',{token:revoked.data.token},b.token)).status,403);
 console.log('Authentication and tenant isolation checks passed');
}finally{await db.$disconnect();}
