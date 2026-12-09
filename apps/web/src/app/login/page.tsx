'use client';
import {useEffect,useState,FormEvent} from 'react';
import { PlatformDirectory } from './platform';
import { Reviews } from './reviews';
import { Catalog } from './catalog';
import { Shops } from './shops';
import { Team } from './team';
const base=process.env.NEXT_PUBLIC_API_URL||'http://localhost:4000/api';
export default function Login(){const [token,setToken]=useState('');const [status,setStatus]=useState('');const [profile,setProfile]=useState<any>(null);
const [shopTenant,setShopTenant]=useState('');
const [catalog,setCatalog]=useState('');
const [reviews,setReviews]=useState('');
const [team,setTeam]=useState('');
const [invite,setInvite]=useState('');
useEffect(()=>{setInvite(new URLSearchParams(window.location.hash.slice(1)).get('invite')??'');},[]);
async function accept(){try{await call('/auth/accept-invitation',{token:invite});setInvite('');window.history.replaceState(null,'',window.location.pathname);setProfile(await call('/auth/me'));setStatus('已加入企业');}catch{setStatus('邀请无法接受，请检查受邀邮箱及邀请有效期');}}
async function call(path:string,body?:any,auth=token,tenant?:string){const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(tenant?{'x-tenant-id':tenant}:{}),...(auth?{Authorization:'Bearer '+auth}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});if(!res.ok)throw new Error('请求失败：'+res.status);return res.json();}async function login(e:FormEvent<HTMLFormElement>){e.preventDefault();try{const result=await call('/auth/login',Object.fromEntries(new FormData(e.currentTarget)));setToken(result.accessToken);setProfile(await call('/auth/me',undefined,result.accessToken));setStatus('登录成功');}catch{setStatus('登录失败');}}async function verify(e:FormEvent<HTMLFormElement>){e.preventDefault();try{await call('/auth/verify-email',Object.fromEntries(new FormData(e.currentTarget)));setProfile(await call('/auth/me'));setStatus('验证请求完成');}catch{setStatus('验证失败');}}return <main className="shell"><article className="card" style={{maxWidth:480,margin:'60px auto'}}><h1>企业工作台登录</h1>{!token?<form onSubmit={login} style={{display:'grid',gap:12}}><label>邮箱<input name="email" type="email" required autoComplete="email"/></label><label>密码<input name="password" type="password" required autoComplete="current-password"/></label><button className="btn">登录</button></form>:<><p>{profile?.email}</p>{invite&&profile?.emailVerifiedAt&&<button onClick={accept}>接受企业邀请</button>}{profile?.memberships?.map((m:any)=><div key={m.tenantId}><p>{m.tenant.name} · {m.role}</p>
{profile.emailVerifiedAt&&<button onClick={()=>setShopTenant(shopTenant===m.tenantId?'':m.tenantId)}>{shopTenant===m.tenantId?'收起店铺':'查看店铺'}</button>}
{profile.emailVerifiedAt&&<button onClick={()=>setCatalog(catalog===m.tenantId?'':m.tenantId)}>{catalog===m.tenantId?'收起达人库':'查看达人库'}</button>}
{catalog===m.tenantId&&profile.emailVerifiedAt&&<Catalog key={m.tenantId} tenant={m.tenantId} role={m.role} call={call}/>}
{shopTenant===m.tenantId&&profile.emailVerifiedAt&&<Shops tenant={m.tenantId} role={m.role} call={call}/>}
{profile.emailVerifiedAt&&['OWNER','ADMIN'].includes(m.role)&&<button onClick={()=>setTeam(team===m.tenantId?'':m.tenantId)}>{team===m.tenantId?'收起成员管理':'管理成员'}</button>}
{profile.emailVerifiedAt&&m.role!=='MEMBER'&&<button onClick={()=>setReviews(reviews===m.tenantId?'':m.tenantId)}>{reviews===m.tenantId?'收起审核任务':'管理话术与审核任务'}</button>}
{reviews===m.tenantId&&profile.emailVerifiedAt&&m.role!=='MEMBER'&&<Reviews key={m.tenantId} tenant={m.tenantId} role={m.role} call={call}/>}
{team===m.tenantId&&profile.emailVerifiedAt&&['OWNER','ADMIN'].includes(m.role)&&<Team tenant={m.tenantId} role={m.role} call={call}/>}</div>)}{!profile?.emailVerifiedAt&&<><button onClick={async()=>{try{await call('/auth/request-verification',{});setStatus('验证邮件已请求发送');}catch{setStatus('邮件服务不可用');}}}>发送验证邮件</button><form onSubmit={verify}><input name="token" placeholder="邮件验证令牌" required/><button>验证</button></form></>}{profile?.platformAdmin&&<PlatformDirectory call={call}/>}<button onClick={()=>{setToken('');setProfile(null);setStatus('已退出本页面');}}>退出</button></>}<p role="status">{status}</p><a href={invite?"/register#invite="+encodeURIComponent(invite):"/register"}>注册企业</a></article></main>}
