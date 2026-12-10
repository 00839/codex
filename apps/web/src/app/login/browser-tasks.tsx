'use client';

import { type FormEvent, useEffect, useState } from 'react';

type Device = { id: string; name: string; lastSeenAt: string | null };
type Task = { id: string; deviceId: string; status: string; scheduledAt: string; result: { title?: string; profile?: { nickname: string; region: string | null; followers: string | null }; error?: string } | null };
const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const statusLabels: Record<string, string> = { QUEUED: '等待执行', RUNNING: '执行中', SUCCEEDED: '已完成', FAILED: '失败', CANCELLED: '已取消' };
const errors: Record<string, string> = { PAGE_UNAVAILABLE: '请打开一个可读取的抖音达人主页标签页', BROWSER_UNAVAILABLE: '本机浏览器连接失败' };

export function BrowserTasks({ token, tenantId, role }: { token: string; tenantId: string; role: string }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notice, setNotice] = useState('');
  const [enrollment, setEnrollment] = useState<{ id: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function request(path: string, body?: unknown) {
    const response = await fetch(api + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, 'x-tenant-id': tenantId, 'Content-Type': 'application/json' },
      cache: 'no-store',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error('任务请求失败（' + response.status + '）');
    return response.json();
  }

  async function refresh() {
    const data = await request('/devices/browser-tasks') as { devices: Device[]; tasks: Task[] };
    setDevices(data.devices);
    setTasks(data.tasks);
  }

  useEffect(() => {
    let active = true;
    let pending = false;
    async function poll() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch(api + '/devices/browser-tasks', {
          headers: { Authorization: 'Bearer ' + token, 'x-tenant-id': tenantId }, cache: 'no-store',
        });
        if (!response.ok) throw new Error();
        const data = await response.json() as { devices: Device[]; tasks: Task[] };
        if (active) { setDevices(data.devices); setTasks(data.tasks); }
      } catch {
        if (active) setNotice('任务状态刷新失败，请检查登录状态。');
      } finally { pending = false; }
    }
    void poll();
    const timer = window.setInterval(poll, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [token, tenantId]);

  async function enroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setNotice('');
    setEnrollment(null);
    try {
      const name = new FormData(form).get('deviceName');
      setEnrollment(await request('/devices', { name }) as { id: string; token: string });
      form.reset();
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '设备登记失败。');
    } finally { setBusy(false); }
  }

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const time = fields.get('scheduledAt');
    setBusy(true);
    setNotice('');
    try {
      await request('/devices/browser-tasks', {
        deviceId: fields.get('deviceId'),
        repeatDaily: fields.has('repeatDaily'),
        ...(time ? { scheduledAt: new Date(String(time)).toISOString() } : {}),
      });
      form.reset();
      setNotice('任务已加入队列。');
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '任务安排失败。');
    } finally { setBusy(false); }
  }

  async function cancel(taskId: string) {
    setBusy(true);
    setNotice('');
    try {
      await request('/devices/browser-tasks/' + encodeURIComponent(taskId) + '/cancel', {});
      setNotice('已取消这项排程。');
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '取消任务失败。');
    } finally { setBusy(false); }
  }

  return <section>
    <h2>本机抖音网页任务</h2>
    {['OWNER', 'ADMIN'].includes(role) && <form onSubmit={enroll}>
      <label>电脑名称 <input name="deviceName" required maxLength={100} /></label>
      <button type="submit" disabled={busy}>登记电脑</button>
    </form>}
    {enrollment && <div>
      <p>设备 ID <code>{enrollment.id}</code></p>
      <label>设备令牌（仅在本次登记后显示） <input readOnly value={enrollment.token} /></label>
      <button type="button" onClick={() => setEnrollment(null)}>清除令牌显示</button>
    </div>}
    <form onSubmit={schedule}>
      <label>执行电脑 <select name="deviceId" required defaultValue="">
        <option value="" disabled>选择设备</option>
        {devices.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
      </select></label>
      <label>执行时间 <input type="datetime-local" name="scheduledAt" /></label>
      <label><input type="checkbox" name="repeatDaily" /> 每 24 小时重复</label>
      <p>留空立即排队。任务读取当前打开的抖音达人主页。</p>
      <button className="btn" disabled={busy || !devices.length}>安排达人采集</button>
    </form>
    <p role="status">{notice}</p>
    {tasks.length > 0 && <ul>{tasks.map(task => <li key={task.id}>
      {new Date(task.scheduledAt).toLocaleString()} · {statusLabels[task.status] ?? task.status}
      {task.result?.profile && <dl>
        <dt>达人昵称</dt><dd>{task.result.profile.nickname}</dd>
        <dt>主页地区</dt><dd>{task.result.profile.region ?? '未显示'}</dd>
        <dt>粉丝数</dt><dd>{task.result.profile.followers ?? '未显示'}</dd>
      </dl>}
      {task.result?.title && ' · ' + task.result.title}
      {task.status === 'QUEUED' && <button type="button" disabled={busy} onClick={() => void cancel(task.id)}>取消</button>}
      {task.result?.error && ' · ' + (errors[task.result.error] ?? task.result.error)}
    </li>)}</ul>}
  </section>;
}
