import { useState, type FormEvent } from 'react';

type Tenant = { effectivePlan: string; effectiveUntil: string | null; plan: string; planExpiresAt: string | null; id: string; name: string; createdAt: string; _count: { members: number } };
type Page = { items: Tenant[]; next: string | null };

export function PlatformDirectory({ call }: { call: (path: string, body?: object) => Promise<any> }) {
  const [page, setPage] = useState<Page | null>(null);
  const [editing, setEditing] = useState('');
  const [cursor, setCursor] = useState<string>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(after?: string) {
    setBusy(true);
    setStatus('');
    try {
      setCursor(after);
      setPage(await call('/platform/tenants' + (after ? '?after=' + encodeURIComponent(after) : '')));
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, tenantId: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const plan = data.get('plan');
    const date = String(data.get('expiresAt') ?? '');
    const expires = new Date(date);
    if (plan === 'PRO' && !Number.isFinite(expires.getTime())) {
      setStatus('请选择专业版到期时间');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      await call('/platform/tenants/' + tenantId + '/plan', { plan, expiresAt: plan === 'PRO' ? expires.toISOString() : null });
      setEditing('');
      setPage(await call('/platform/tenants' + (cursor ? '?after=' + encodeURIComponent(cursor) : '')));
      setStatus('套餐已更新');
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
        {tenant.name} · {tenant._count.members} 名成员 · {tenant.effectivePlan}
        {tenant.effectivePlan === 'PRO' && tenant.effectiveUntil && '（到期 ' + new Date(tenant.effectiveUntil).toLocaleString() + '）'}
        <button disabled={busy} onClick={() => setEditing(editing === tenant.id ? '' : tenant.id)}>更改套餐</button>
        {editing === tenant.id && <form onSubmit={event => void save(event, tenant.id)}>
          <label>套餐<select name="plan" defaultValue={tenant.plan}><option value="FREE">免费版</option><option value="PRO">专业版</option></select></label>
          <label>专业版到期<input type="datetime-local" name="expiresAt" /></label>
          <button disabled={busy}>保存套餐</button>
        </form>}
      </li>)}</ul>
      {page.next && <button disabled={busy} onClick={() => void load(page.next!)}>下一页</button>}
    </>}
    <p role="status">{status}</p>
  </section>;
}
