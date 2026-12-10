'use client';

import { type FormEvent, useEffect, useState } from 'react';

type Device = { id: string; platform: string; name: string };
type Task = { id: string; kind: string; status: string; scheduledAt: string; payload: Record<string, string>;
  result: { candidates?: string[]; profile?: { nickname: string; followers: string | null; score: number }; error?: string; nextFollowUpAt?: string } | null };
type Audit = { id: string; action: string; entityId: string; createdAt: string; userId: string | null };
type Snapshot = { devices: Device[]; tasks: Task[]; audit: Audit[] };
const search = 'EMPLOYEE_DOUYIN_SEARCH';
const profile = 'EMPLOYEE_DOUYIN_PROFILE';
const contact = 'EMPLOYEE_WECHAT_CONTACT';
const labels: Record<string, string> = { [search]: '抖音检索', [profile]: '达人资料', [contact]: '微信跟进' };

export function Employees({ api, token, tenantId }: { api: string; token: string; tenantId: string }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [credential, setCredential] = useState<{ id: string; token: string } | null>(null);
  const [deviceId, setDeviceId] = useState('');

  async function request(path: string, body?: object) {
    const response = await fetch(api + '/platform/employees' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(response.status === 409 ? '任务状态已变更或存在重复任务。'
      : response.status === 403 ? '需要平台超级管理员权限。' : '请求失败，请检查输入或刷新后重试。');
    return response.json();
  }

  async function refresh() {
    setData(await request('?tenantId=' + encodeURIComponent(tenantId)));
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    try { await action(); } catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }

  useEffect(() => { void run(refresh); }, [tenantId, token]);

  function submit(path: string, fields: Record<string, unknown>, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (body.autoProfile) fields.autoProfile = true;
    if (body.scheduledAt) body.scheduledAt = new Date(String(body.scheduledAt)).toISOString();
    void run(async () => {
      const result = await request(path, { ...body, ...fields, tenantId });
      if (path === '/devices') setCredential(result);
      form.reset();
      await refresh();
    });
  }

  function decide(task: Task, decision: string, prompt: string) {
    if (!window.confirm(prompt)) return;
    void run(async () => {
      await request('/tasks/' + task.id + '/decision', { decision, consentVerified: decision === 'APPROVE' });
      await refresh();
    });
  }

  return <section className="card">
    <h2>智能体员工</h2>
    <p role="status">{busy ? '处理中…' : notice}</p>
    <button type="button" disabled={busy} onClick={() => void run(refresh)}>刷新任务与审计</button>
    {data && <>
      <h3>浏览器设备</h3>
      <form onSubmit={event => submit('/devices', {}, event)}>
        <label>设备名称 <input name="name" maxLength={100} required /></label>
        <label>执行位置 <select name="platform"><option value="employee-cloud">云端在线浏览器</option><option value="employee-windows">Windows 本地浏览器</option></select></label>
        <button disabled={busy}>注册设备</button>
      </form>
      {credential && <p>设备 ID <code>{credential.id}</code> · 一次性显示的设备凭据 <code>{credential.token}</code> <button onClick={() => setCredential(null)}>隐藏</button></p>}
      <ul>{data.devices.map(device => <li key={device.id}>{device.name} · {device.platform === 'employee-cloud' ? '云端' : 'Windows'}
        {' '}<button disabled={busy} onClick={() => {
          if (window.confirm('撤销此设备并取消其待处理的浏览器任务？')) void run(async () => {
            await request('/devices/' + device.id + '/revoke', {});
            if (deviceId === device.id) setDeviceId('');
            await refresh();
          });
        }}>撤销</button>
      </li>)}</ul>
      <h3>抖音找博主</h3>
      <label>执行设备 <select value={deviceId} onChange={event => setDeviceId(event.target.value)}>
        <option value="">选择云端或 Windows 设备</option>
        {data.devices.map(device => <option key={device.id} value={device.id}>{device.name} · {device.platform === 'employee-cloud' ? '云端' : 'Windows'}</option>)}
      </select></label>
      <form onSubmit={event => submit('/tasks', { kind: search, deviceId, authorized: true }, event)}>
        <label>关键词 <input name="keyword" maxLength={40} required /></label>
        <label>执行时间 <input name="scheduledAt" type="datetime-local" /></label>
        <label><input type="checkbox" required /> 已核实数据来源和检索范围有授权</label>
        <label><input name="autoProfile" type="checkbox" /> 授权自动读取前 3 个结果的达人资料</label>
        <button disabled={busy || !deviceId}>调度检索</button>
      </form>
      <h3>微信加好友及客户跟进</h3>
      <form onSubmit={event => submit('/tasks', { kind: contact }, event)}>
        <label>操作 <select name="operation"><option value="FRIEND">好友申请</option><option value="MESSAGE">跟进消息</option></select></label>
        <label>客户内部编号 <input name="contactRef" maxLength={64} pattern="[a-zA-Z0-9-]+" required /></label>
        <label>授权记录编号 <input name="consentRef" maxLength={64} pattern="[a-zA-Z0-9-]+" required /></label>
        <label>草稿 <textarea name="draft" maxLength={500} required /></label>
        <label>跟进时间 <input name="scheduledAt" type="datetime-local" /></label>
        <button disabled={busy}>提交人工审核</button>
      </form>
      <h3>任务</h3>
      <ul>{data.tasks.map(task => <li key={task.id}>
        <strong>{labels[task.kind]}</strong> · {task.status} · <time>{new Date(task.scheduledAt).toLocaleString()}</time>
        {task.payload.keyword && <span> · {task.payload.keyword}</span>}
        {task.result?.error && <span> · {task.result.error === 'PAGE_UNAVAILABLE' ? '找不到可读取的授权页面或页面没有可用结果' : '浏览器不可用'}</span>}
        {task.result?.profile && <span> · {task.result.profile.nickname} · 粉丝 {task.result.profile.followers ?? '未知'} · 粉丝规模评分 {task.result.profile.score}</span>}
        {task.result?.candidates?.map(profileId => <form key={profileId} onSubmit={event => submit('/tasks', {
          kind: profile, profileId, sourceId: task.id, deviceId, authorized: true,
        }, event)}>
          <span>{profileId} </span><label><input type="checkbox" required /> 已授权读取此达人资料</label>
          <button disabled={!deviceId || busy}>读取资料</button>
        </form>)}
        {task.kind === contact && <>
          <p>{task.payload.operation === 'FRIEND' ? '好友申请' : '跟进消息'} · 客户 {task.payload.contactRef} · 授权记录 {task.payload.consentRef}</p>
          <p>{task.payload.draft}</p>
          {task.status === 'QUEUED' && <>
            <button disabled={busy || Date.parse(task.scheduledAt) > Date.now()} onClick={() => decide(task, 'APPROVE',
              '已核实当前有效授权、没有拒绝联系记录，并确认由人工向此客户执行这条草稿？')}>确认人工执行</button>
            <button disabled={busy} onClick={() => decide(task, 'DECLINE', '拒绝此任务？')}>拒绝</button>
          </>}
          {task.status === 'RUNNING' && <>
            <p>请在已获授权的微信客户端核对客户和草稿，人工操作后回写结果。</p>
            <button disabled={busy} onClick={() => decide(task, 'DONE', '确认已在微信中完成所批准的操作？')}>回写已完成</button>
            <button disabled={busy} onClick={() => decide(task, 'ABANDON', '确认已停止且尚未执行该操作？')}>回写已停止</button>
          </>}
          {(task.status === 'QUEUED' || task.status === 'RUNNING') && <button disabled={busy} onClick={() => decide(task, 'OPT_OUT', '记录客户拒绝联系并取消此任务？')}>记录拒绝联系</button>}
          {task.result?.nextFollowUpAt && <p>最早可再次跟进时间 {new Date(task.result.nextFollowUpAt).toLocaleString()}</p>}
        </>}
      </li>)}</ul>
      <h3>审计记录</h3>
      <ul>{data.audit.map(entry => <li key={entry.id}><time>{new Date(entry.createdAt).toLocaleString()}</time> · {entry.action} · {entry.entityId} · {entry.userId ?? '执行设备'}</li>)}</ul>
    </>}
  </section>;
}
