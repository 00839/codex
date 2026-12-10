'use client';

import { type FormEvent, useState } from 'react';

type Tenant = { id: string; name: string; createdAt: string; _count: { members: number } };
const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function PlatformPage() {
  const [token, setToken] = useState('');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(after?: string) {
    setBusy(true);
    setNotice('');
    try {
      const query = after ? '?after=' + encodeURIComponent(after) : '';
      const response = await fetch(api + '/platform/tenants' + query, {
        headers: { Authorization: 'Bearer ' + token.trim() },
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
      setNext(null);
      setNotice(error instanceof Error ? error.message : '商户列表加载失败。');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load();
  }

  return <main className="shell">
    <header className="top"><h1>平台管理</h1><a href="/login">登录</a></header>
    <section className="card">
      <form onSubmit={submit}>
        <label>平台管理员访问令牌 <input type="password" autoComplete="off" required disabled={busy}
          value={token} onChange={event => {
            setToken(event.target.value);
            setTenants([]);
            setNext(null);
            setNotice('');
          }} /></label>
        <button className="btn" disabled={busy}>加载商户</button>
      </form>
      <p role="status">{busy ? '正在加载商户。' : notice}</p>
      {tenants.length > 0 && <table>
        <caption>商户列表</caption>
        <thead><tr><th scope="col">名称</th><th scope="col">商户 ID</th><th scope="col">成员数</th><th scope="col">创建日期</th></tr></thead>
        <tbody>{tenants.map(tenant => <tr key={tenant.id}><td>{tenant.name}</td><td>{tenant.id}</td>
          <td>{tenant._count.members}</td><td>{tenant.createdAt.slice(0, 10)}</td></tr>)}</tbody>
      </table>}
      {next && <button type="button" className="btn" disabled={busy} onClick={() => void load(next)}>下一页</button>}
    </section>
  </main>;
}
