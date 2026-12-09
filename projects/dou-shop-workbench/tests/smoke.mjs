import assert from 'node:assert/strict';

const api = process.env.API_URL || 'http://localhost:3001';
async function request(path, {method='GET', body, cookie}={}) {
  const response = await fetch(`${api}${path}`, {method,headers:{'Content-Type':'application/json',...(cookie ? {Cookie:cookie} : {})},body:body ? JSON.stringify(body) : undefined});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}

const suffix=Date.now();
const password='test-password-at-least-12';
const first=await request('/auth/register',{method:'POST',body:{email:`a-${suffix}@example.test`,password,tenantName:'商家 A'}});
assert.equal(first.status,201);
assert.ok(first.cookie);
const second=await request('/auth/register',{method:'POST',body:{email:`b-${suffix}@example.test`,password,tenantName:'商家 B'}});
assert.equal(second.status,201);
assert.notEqual(first.data.tenantId,second.data.tenantId);
const shop=await request('/shops',{method:'POST',cookie:first.cookie,body:{name:'测试店铺'}});
assert.equal(shop.status,201);
assert.equal(shop.data.tenantId,first.data.tenantId);
const own=await request('/shops',{cookie:first.cookie});
assert.equal(own.data.length,1);
const other=await request('/shops',{cookie:second.cookie});
assert.equal(other.data.length,0);
const crossTask=await request('/sync/tasks',{method:'POST',cookie:second.cookie,body:{shopId:shop.data.id,kind:'PRODUCTS'}});
assert.equal(crossTask.status,404);
const task=await request('/sync/tasks',{method:'POST',cookie:first.cookie,body:{shopId:shop.data.id,kind:'PRODUCTS'}});
assert.equal(task.status,201);
assert.equal(task.data.status,'AWAITING_AUTHORIZATION');
const login=await request('/auth/login',{method:'POST',body:{email:`a-${suffix}@example.test`,password}});
assert.equal(login.status,200);
const me=await request('/me',{cookie:login.cookie});
assert.equal(me.data.tenantId,first.data.tenantId);
console.log('Registration, login, shop scope and sync authorization checks passed');
