import { useEffect, useState, type FormEvent } from 'react';

type Shop = { id: string; name: string; archivedAt: string | null };
type Call = (path: string, body?: object, auth?: string, tenant?: string) => Promise<any>;

export function Shops({ tenant, role, call }: { tenant: string; role: string; call: Call }) {
  const [plan, setPlan] = useState<{ effectivePlan: string; effectiveUntil: string | null; billingAvailable: boolean } | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [importShop, setImportShop] = useState('');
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

  async function importCreators(event: FormEvent<HTMLFormElement>, shopId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get('creators') ?? '');
    const rows = text.split(/\r?\n/).filter(row => row.trim()).map(row => row.split('\t'));
    if (!rows.length || rows.length > 100 || rows.some(row => row.length !== 2 ||
        row.some(field => !field.trim() || field.trim().length > 100))) {
      setStatus('请粘贴 1 到 100 行，每行包含两列，依次为达人 ID 和昵称');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      const creators = rows.map(([platformUserId, nickname]) => ({ platformUserId, nickname }));
      const result = await call(path + '/' + shopId + '/browser/import', { creators }, undefined, tenant);
      setStatus('已导入 ' + result.imported + ' 位新达人，跳过 ' + (creators.length - result.imported) + ' 条重复记录');
      form.reset();
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function openBilling(action: 'checkout' | 'portal') {
    setBusy(true);
    setStatus('');
    try {
      const { url } = await call('/tenants/billing/' + action, {}, undefined, tenant);
      window.location.assign(url);
    } catch (error) {
      setStatus(String(error).includes('409') ? '请从订阅管理查看当前套餐或账单' : String(error));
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
      {plan.effectivePlan === 'PRO' && plan.effectiveUntil && ' · 到期 ' + new Date(plan.effectiveUntil).toLocaleString()}
    </p>}
    {role === 'OWNER' && plan?.billingAvailable && <>
      <button disabled={busy} onClick={() => void openBilling('checkout')}>订阅专业版</button>
      <button disabled={busy} onClick={() => void openBilling('portal')}>管理订阅和账单</button>
    </>}
    <fieldset disabled={busy}>
      {manage && <form onSubmit={event => void save(event, path)}>
        <label>店铺名称<input name="name" required maxLength={100} /></label>
        <button>添加店铺</button>
      </form>}
      <ul>{shops.map(shop => <li key={shop.id}>
        {shop.name}{shop.archivedAt && '（已归档）'}
        {manage && !shop.archivedAt && <>
          <a href="https://fxg.jinritemai.com/login/common" target="_blank" rel="noopener noreferrer">在本机浏览器打开抖店</a>
          <button onClick={() => setImportShop(importShop === shop.id ? '' : shop.id)}>导入浏览器结果</button>
          {importShop === shop.id && <form onSubmit={event => void importCreators(event, shop.id)}>
            <label>将已登录店铺的达人 ID 和昵称整理为两列，再从表格复制粘贴
              <textarea name="creators" rows={5} required maxLength={20500} />
            </label>
            <button>导入当前店铺</button>
          </form>}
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
