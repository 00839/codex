'use client';

import { type FormEvent, useState } from 'react';

type Shop = { id: string; name: string };
const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export function Shops({ token, tenantId, role }: { token: string; tenantId: string; role: string }) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setBusy(true);
    setNotice('');
    const headers = { Authorization: 'Bearer ' + token, 'x-tenant-id': tenantId };
    try {
      if (event) {
        const created = await fetch(api + '/tenants/shops', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (created.status === 409) throw new Error('该店铺名称已存在。');
        if (!created.ok) throw new Error('店铺添加失败。');
        setName('');
      }
      const response = await fetch(api + '/tenants/shops', { headers, cache: 'no-store' });
      if (!response.ok) throw new Error('店铺列表加载失败。');
      const result = await response.json() as Shop[];
      setShops(result);
      setNotice(event ? '店铺已添加。' : result.length ? '' : '暂无店铺。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '店铺请求失败。');
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h2>店铺管理</h2>
    <button type="button" disabled={busy} onClick={() => void load()}>查看店铺</button>
    {(role === 'OWNER' || role === 'ADMIN') && <form onSubmit={load}>
      <label>店铺名称 <input required maxLength={100} value={name} disabled={busy}
        onChange={event => setName(event.target.value)} /></label>
      <button disabled={busy}>添加店铺</button>
    </form>}
    <p role="status">{notice}</p>
    {shops.length > 0 && <ul>{shops.map(shop => <li key={shop.id}>{shop.name}</li>)}</ul>}
  </section>;
}
