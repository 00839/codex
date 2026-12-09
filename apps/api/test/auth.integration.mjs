import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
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
 console.log('Authentication and tenant isolation checks passed');
}finally{await db.$disconnect();}
