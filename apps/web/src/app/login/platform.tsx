import { useState } from 'react';

type Tenant = { id: string; name: string; createdAt: string; _count: { members: number } };
type Page = { items: Tenant[]; next: string | null };

export function PlatformDirectory({ call }: { call: (path: string) => Promise<Page> }) {
  const [page, setPage] = useState<Page | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(after?: string) {
    setBusy(true);
    setStatus('');
    try {
      setPage(await call('/platform/tenants' + (after ? '?after=' + encodeURIComponent(after) : '')));
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <button disabled={busy} onClick={() => page ? setPage(null) : void load()}>
      {page ? '收起平台后台' : '打开平台后台'}
    </button>
    {page && <>
      <h2>平台商家</h2>
      {page.items.length === 0 && <p>暂无商家</p>}
      <ul>{page.items.map(tenant => <li key={tenant.id}>
        {tenant.name} · {tenant._count.members} 名成员 · {new Date(tenant.createdAt).toLocaleDateString()}
      </li>)}</ul>
      {page.next && <button disabled={busy} onClick={() => void load(page.next!)}>下一页</button>}
    </>}
    <p role="status">{status}</p>
  </section>;
}
