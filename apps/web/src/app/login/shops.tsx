import { useEffect, useState, type FormEvent } from 'react';

type Shop = { id: string; name: string; archivedAt: string | null };
type Call = (path: string, body?: object, auth?: string, tenant?: string) => Promise<any>;

export function Shops({ tenant, role, call }: { tenant: string; role: string; call: Call }) {
  const [plan, setPlan] = useState<{ effectivePlan: string; planExpiresAt: string | null } | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [launch, setLaunch] = useState<{ url: string; expiresAt: string; shopId: string; sessionId: string } | null>(null);
  const [editing, setEditing] = useState('');
  const manage = role === 'OWNER' || role === 'ADMIN';
  const path = '/tenants/shops';

  async function refresh() {
    setShops(await call(path, undefined, undefined, tenant));
  }

  useEffect(() => {
    Promise.all([
      refresh(),
      call('/tenants/plan', undefined, undefined, tenant).then(setPlan),
    ]).catch(() => setStatus('无法加载店铺或套餐'));
  }, [tenant]);

  async function change(endpoint: string, body: object) {
    setBusy(true);
    setStatus('');
    try {
      await call(endpoint, body, undefined, tenant);
      setEditing('');
      setStatus('店铺已更新');
      await refresh().catch(() => setStatus('店铺已更新，列表刷新失败'));
      return true;
    } catch (error) {
      setStatus(String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function openBrowser(shopId: string) {
    setBusy(true);
    setLaunch(null);
    setStatus('');
    try {
      const result = await call(path + '/' + shopId + '/browser', {}, undefined, tenant);
      setLaunch({ url: result.launchUrl, expiresAt: result.expiresAt, sessionId: result.sessionId, shopId });
    } catch (error) {
      setStatus(String(error).includes('503') ? '云浏览器服务暂不可用' : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function syncCreators(shopId: string, sessionId: string) {
    setBusy(true);
    setStatus('');
    try {
      const result = await call(path + '/' + shopId + '/browser/sync', { sessionId }, undefined, tenant);
      setStatus('已导入 ' + result.imported + ' 位新达人');
    } catch (error) {
      setStatus(String(error).includes('403') ? '请先在云浏览器完成当前店铺授权' : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, endpoint: string) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await change(endpoint, Object.fromEntries(new FormData(form)))) form.reset();
  }

  return <section>
    <h2>店铺管理</h2>
    {plan && <p>当前套餐 {plan.effectivePlan === 'PRO' ? '专业版' : '免费版'}
      {plan.effectivePlan === 'PRO' && plan.planExpiresAt && ' · 到期 ' + new Date(plan.planExpiresAt).toLocaleString()}
    </p>}
    <fieldset disabled={busy}>
      {manage && <form onSubmit={event => void save(event, path)}>
        <label>店铺名称<input name="name" required maxLength={100} /></label>
        <button>添加店铺</button>
      </form>}
      <ul>{shops.map(shop => <li key={shop.id}>
        {shop.name}{shop.archivedAt && '（已归档）'}
        {manage && !shop.archivedAt && <>
          <button onClick={() => void openBrowser(shop.id)}>申请云浏览器授权会话</button>
          {launch?.shopId === shop.id && <>
          <a href={launch.url} target="_blank" rel="noopener noreferrer">
            在新窗口授权（有效至 {new Date(launch.expiresAt).toLocaleTimeString()}）
          </a>
          <button onClick={() => void syncCreators(shop.id, launch.sessionId)}>同步已授权达人</button>
          </>}
          {editing === shop.id ? <form onSubmit={event => void save(event, path + '/' + shop.id + '/rename')}>
            <label>新名称<input name="name" defaultValue={shop.name} required maxLength={100} /></label>
            <button>保存</button><button type="button" onClick={() => setEditing('')}>取消</button>
          </form> : <button onClick={() => setEditing(shop.id)}>改名</button>}
          <button onClick={() => {
            if (window.confirm('归档店铺「' + shop.name + '」？')) void change(path + '/' + shop.id + '/archive', {});
          }}>归档</button>
        </>}
      </li>)}</ul>
    </fieldset>
    <p role="status">{status}</p>
  </section>;
}
