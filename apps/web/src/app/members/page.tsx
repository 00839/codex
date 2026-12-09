'use client';
import { FormEvent, useState } from 'react';

type Member = {id:string;role:string;user:{id:string;email:string;name:string|null}};
type Invitation = {id:string;email:string;role:string;expiresAt:string;acceptedAt:string|null;revokedAt:string|null};
const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
export default function MembersPage(){
 const [token,setToken]=useState('');
 const [tenantId,setTenantId]=useState('');
 const [members,setMembers]=useState<Member[]>([]);
 const [invitations,setInvitations]=useState<Invitation[]>([]);
 const [notice,setNotice]=useState('');
 const [working,setWorking]=useState(false);
 const [role,setRole]=useState('MEMBER');
 async function request(path:string,body?:unknown){
  const res=await fetch(api+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,'x-tenant-id':tenantId},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const result=await res.json().catch(()=>null);
  if(!res.ok)throw new Error(result?.message||'HTTP '+res.status);
  return result;
 }
 async function load(){if(!token||!tenantId){setNotice('请填写登录令牌和企业 ID');return;}setWorking(true);try{const [m,i]=await Promise.all([request('/tenants/members'),request('/tenants/invitations')]);setMembers(m);setInvitations(i);setNotice('已加载企业成员');}catch(e){setNotice(e instanceof Error?e.message:'加载失败');}finally{setWorking(false);}}
 async function invite(e:FormEvent<HTMLFormElement>){e.preventDefault();const fd=new FormData(e.currentTarget);setWorking(true);try{await request('/tenants/invitations',{email:fd.get('email'),role});setNotice('邀请邮件已发送');await load();}catch(e){setNotice(e instanceof Error?e.message:'邀请失败');}finally{setWorking(false);}}
 async function act(path:string,body:unknown){setWorking(true);try{await request(path,body);await load();setNotice('操作成功');}catch(e){setNotice(e instanceof Error?e.message:'操作失败');}finally{setWorking(false);}}
 return <main className="shell"><header className="top"><div><h1>企业成员管理</h1><p className="muted">后端强制校验租户和角色。OWNER 管理权限，ADMIN 可以邀请普通成员。</p></div><a href="/login">返回登录</a></header>
 <section className="card" style={{display:'grid',gap:12,marginBottom:16}}><h2>连接企业</h2><label>访问令牌（仅保存在当前页面内存）<input type="password" value={token} onChange={e=>setToken(e.target.value)} autoComplete="off" style={{width:'100%'}}/></label><label>企业 ID<input value={tenantId} onChange={e=>setTenantId(e.target.value)} style={{width:'100%'}}/></label><button type="button" className="btn" onClick={load} disabled={working}>加载成员</button></section>
 <div className="layout"><section className="card"><h2>成员列表</h2>{members.length===0?<p className="muted">尚未加载成员。</p>:<div style={{display:'grid',gap:12}}>{members.map(m=><div key={m.id} style={{borderBottom:'1px solid #eee',paddingBottom:12}}><strong>{m.user.email}</strong> · {m.role}<div style={{display:'flex',gap:8,marginTop:8}}>{m.role!=='OWNER'&&<><select aria-label={'设置 '+m.user.email+' 角色'} defaultValue={m.role} onChange={e=>act('/tenants/members/role',{userId:m.user.id,role:e.target.value})}><option value="ADMIN">ADMIN</option><option value="MANAGER">MANAGER</option><option value="MEMBER">MEMBER</option></select><button type="button" disabled={working} onClick={()=>{if(window.confirm('确认移除成员？'))act('/tenants/members/remove',{userId:m.user.id});}}>移除</button></>}</div></div>)}</div>}</section>
 <aside className="card"><h2>邀请成员</h2><form onSubmit={invite} style={{display:'grid',gap:12}}><label>成员邮箱<input name="email" type="email" required style={{width:'100%'}}/></label><label>角色<select value={role} onChange={e=>setRole(e.target.value)} style={{width:'100%'}}><option value="MEMBER">普通成员</option><option value="MANAGER">运营主管</option><option value="ADMIN">管理员（仅所有者可邀请）</option></select></label><button className="btn" disabled={working}>发送邀请</button></form><p className="muted">邀请有效期 48 小时，必须由已注册且验证邮箱的指定收件人接受。</p></aside></div>
 <section className="card" style={{marginTop:16}}><h2>待处理邀请</h2>{invitations.map(i=><p key={i.id}>{i.email} · {i.role} · {i.acceptedAt?'已接受':i.revokedAt?'已撤销':'待接受'} {!i.acceptedAt&&!i.revokedAt&&<button disabled={working} onClick={()=>act('/tenants/invitations/revoke',{id:i.id})}>撤销</button>}</p>)}</section><p role="status">{notice}</p>
 </main>;
}
