'use client';

import { type FormEvent, useState } from 'react';
import { Employees } from './employees';

type Tenant = { id: string; name: string; createdAt: string; _count: { members: number } };
const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function PlatformPage() {
  const [token, setToken] = useState('');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [tenantId, setTenantId] = useState('');

  async function load(after?: string, accessToken = token) {
    setBusy(true);
    setNotice('');
    try {
      const query = after ? '?after=' + encodeURIComponent(after) : '';
      const response = await fetch(api + '/platform/tenants' + query, {
        headers: { Authorization: 'Bearer ' + accessToken },
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error(response.status === 401 || response.status === 403 ? '当前账号无平台管理权限，或登录已过期。' : '商户列表加载失败。');
      }
      const page = await response.json() as { items: Tenant[]; next: string | null };
      setTenants(page.items);
      setNext(page.next);
      if (page.items.length === 0) setNotice('暂无商户。');
    } catch (error) {
      setTenants([]);
      setTenantId('');
      setNext(null);
      setNotice(error instanceof Error ? error.message : '商户列表加载失败。');
    } finally {
      setBusy(false);
    }
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(api + '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      if (!response.ok) throw new Error('登录失败，请检查邮箱和密码。');
      const session = await response.json() as { accessToken: string };
      setToken(session.accessToken);
      await load(undefined, session.accessToken);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '登录失败。');
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    setToken('');
    setTenantId('');
    setTenants([]);
    setNext(null);
    setNotice('');
  }

  return <main className="shell">
    <header className="top"><h1>平台管理</h1><a href="/">返回首页</a></header>
    <section className="card">
      {token ? <>
        <button type="button" className="btn" disabled={busy} onClick={() => void load()}>刷新商户列表</button>
        <button type="button" disabled={busy} onClick={signOut}>退出</button>
      </> : <form onSubmit={signIn}>
        <label>邮箱 <input name="email" type="email" autoComplete="username" required disabled={busy} /></label>
        <label>密码 <input name="password" type="password" autoComplete="current-password" required disabled={busy} /></label>
        <button className="btn" disabled={busy}>登录平台管理</button>
      </form>}
      <p role="status">{busy ? '正在加载商户。' : notice}</p>
      {tenants.length > 0 && <table>
        <caption>商户列表</caption>
        <thead><tr><th scope="col">名称</th><th scope="col">商户 ID</th><th scope="col">成员数</th><th scope="col">创建日期</th></tr></thead>
        <tbody>{tenants.map(tenant => <tr key={tenant.id}><td><button type="button" onClick={() => setTenantId(tenant.id)}>{tenant.name}</button></td><td>{tenant.id}</td>
          <td>{tenant._count.members}</td><td>{tenant.createdAt.slice(0, 10)}</td></tr>)}</tbody>
      </table>}
      {next && <button type="button" className="btn" disabled={busy} onClick={() => void load(next)}>下一页</button>}
    </section>
    {tenantId && <Employees key={tenantId} api={api} token={token} tenantId={tenantId} />}
  </main>;
}
