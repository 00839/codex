import { useEffect, useState, type FormEvent } from 'react';

type Script = { id: string; title: string; body: string; status: string };
type Creator = { id: string; nickname: string };
type Device = { id: string; name: string; status: string };
type Shop = { id: string; name: string; archivedAt: string | null };
type Review = { deviceId: string | null; id: string; status: string; payload: { accountLabel?: string; creatorId: string; scriptId: string; dueAt: string }; result: { note: string } | null };
type Call = (path: string, body?: object, auth?: string, tenant?: string) => Promise<any>;

export function Reviews({ tenant, role, call }: { tenant: string; role: string; call: Call }) {
  const [scripts, setScripts] = useState<Script[]>([]);
  const [creators, setCreators] = useState<Creator[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [assigned, setAssigned] = useState('');
  const [credential, setCredential] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const canApprove = role === 'OWNER' || role === 'ADMIN';

  async function refresh() {
    const [nextScripts, nextCreators, nextReviews] = await Promise.all(
      ['/tenants/scripts', '/tenants/creators', '/tenants/reviews'].map(path => call(path, undefined, undefined, tenant)),
    );
    setScripts(nextScripts);
    setCreators(nextCreators);
    setReviews(nextReviews);
    if (canApprove) {
      const [nextDevices, nextShops] = await Promise.all([
        call('/tenants/devices', undefined, undefined, tenant),
        call('/tenants/shops', undefined, undefined, tenant),
      ]);
      setDevices(nextDevices);
      setShops(nextShops);
    }
  }

  useEffect(() => { refresh().catch(() => setStatus('无法加载话术和审核任务')); }, [tenant]);

  async function change(path: string, body: object) {
    setBusy(true);
    setStatus('');
    try {
      const result = await call(path, body, undefined, tenant);
      if (typeof result.credential === 'string') setCredential(result.credential);
      setStatus('已保存');
      await refresh().catch(() => setStatus('已保存，列表刷新失败'));
      return true;
    } catch (error) {
      setStatus(String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (typeof data.dueAt === 'string') data.dueAt = new Date(data.dueAt).toISOString();
    if (await change(path, data)) {
      form.reset();
      if (path === '/tenants/reviews') setAssigned('');
    }
  }

  const approved = scripts.filter(script => script.status === 'APPROVED');

  return <section>
    <h2>话术模板</h2>
    <fieldset disabled={busy}>
      <form onSubmit={event => void save(event, '/tenants/scripts')}>
        <label>标题<input name="title" required maxLength={100} /></label>
        <label>内容<textarea name="body" required maxLength={4000} /></label>
        <button>保存草稿</button>
      </form>
      <ul>{scripts.map(script => <li key={script.id}>
        <details><summary>{script.title} · {script.status}</summary><p>{script.body}</p></details>
        {canApprove && script.status === 'DRAFT' &&
          <button onClick={() => void change('/tenants/scripts/' + script.id + '/approve', {})}>批准模板</button>}
      </li>)}</ul>
      {canApprove && <section>
        <h2>Windows 执行电脑</h2>
        <form onSubmit={event => void save(event, '/tenants/devices')}>
          <label>设备名称<input name="name" required maxLength={100} /></label>
          <button>登记设备</button>
        </form>
        {credential && <label>设备凭据（请复制到对应电脑）<input readOnly value={credential} onFocus={event => event.target.select()} /></label>}
        <ul>{devices.map(device => <li key={device.id}>
          {device.name} · {device.status}
          {device.status !== 'REVOKED' && <button onClick={() => {
            if (window.confirm('撤销此设备并将待办任务退回工作台？')) {
              setCredential('');
              if (assigned === device.id) setAssigned('');
              void change('/tenants/devices/' + device.id + '/revoke', {});
            }
          }}>撤销设备</button>}
        </li>)}</ul>
      </section>}
      <h2>人工审核任务</h2>
      <form onSubmit={event => void save(event, '/tenants/reviews')}>
        <label>达人<select name="creatorId" required>
          <option value="">选择达人</option>{creators.map(creator => <option key={creator.id} value={creator.id}>{creator.nickname}</option>)}
        </select></label>
        <label>已批准模板<select name="scriptId" required>
          <option value="">选择模板</option>{approved.map(script => <option key={script.id} value={script.id}>{script.title}</option>)}
        </select></label>
        <label>截止时间<input type="datetime-local" name="dueAt" required /></label>
        {canApprove && <label>执行位置<select name="deviceId" value={assigned} onChange={event => setAssigned(event.target.value)}>
          <option value="">当前工作台</option>
          {devices.filter(device => ['PENDING', 'ACTIVE'].includes(device.status)).map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
        </select></label>}
        {assigned && <>
          <label>目标店铺<select name="shopId" required defaultValue="">
            <option value="">选择店铺</option>
            {shops.filter(shop => !shop.archivedAt).map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
          </select></label>
          <label>浏览器账号标记<input name="accountLabel" required maxLength={100} placeholder="例如 运营一组 Chrome 配置" /></label>
        </>}
        <button>创建审核任务</button>
      </form>
      <ul>{reviews.map(review => <li key={review.id}>
        <p>{creators.find(creator => creator.id === review.payload.creatorId)?.nickname ?? review.payload.creatorId} · {new Date(review.payload.dueAt).toLocaleString()} · {review.status}
          {review.deviceId && ' · ' + (devices.find(device => device.id === review.deviceId)?.name ?? 'Windows 执行电脑')}
          {review.payload.accountLabel && ' · ' + review.payload.accountLabel}</p>
        {review.status === 'QUEUED' && !review.deviceId && <form onSubmit={event => void save(event, '/tenants/reviews/' + review.id + '/complete')}>
          <label>审核结果<textarea name="note" required maxLength={2000} /></label>
          <button>完成审核</button>
        </form>}
        {review.result && <p>{review.result.note}</p>}
      </li>)}</ul>
    </fieldset>
    <p role="status">{status}</p>
  </section>;
}
