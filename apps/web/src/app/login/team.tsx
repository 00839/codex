import { useEffect, useState, type FormEvent } from 'react';

type Member = { id: string; role: string; user: { id: string; email: string } };
type Invitation = { id: string; email: string; role: string; expiresAt: string; acceptedAt: string | null; revokedAt: string | null };
type Call = (path: string, body?: object, auth?: string, tenant?: string) => Promise<any>;

export function Team({ tenant, role, call }: { tenant: string; role: string; call: Call }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [nextMembers, nextInvitations] = await Promise.all([
      call('/tenants/members', undefined, undefined, tenant),
      call('/tenants/invitations', undefined, undefined, tenant),
    ]);
    setMembers(nextMembers);
    setInvitations(nextInvitations);
  }

  async function change(path: string, body: object) {
    setBusy(true);
    setStatus('');
    setLink('');
    try {
      const result = await call(path, body, undefined, tenant);
      if (result.token) setLink(window.location.origin + '/login#invite=' + result.token);
      setStatus('操作成功');
      await refresh().catch(() => setStatus('操作成功，列表刷新失败'));
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { refresh().catch(() => setStatus('无法加载成员和邀请')); }, [tenant]);

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change('/tenants/invitations', Object.fromEntries(new FormData(event.currentTarget)));
  }

  return <section>
    <h2>成员与邀请</h2>
    <fieldset disabled={busy}>
      <form onSubmit={invite}>
        <label>受邀邮箱<input type="email" name="email" required maxLength={254} /></label>
        <label>角色<select name="role" defaultValue="MEMBER">
          <option value="MEMBER">成员</option>
          <option value="MANAGER">经理</option>
          {role === 'OWNER' && <option value="ADMIN">管理员</option>}
        </select></label>
        <button>生成邀请链接</button>
      </form>
      {link && <label>邀请链接（48 小时有效，请发送给受邀人）<input readOnly value={link} onFocus={event => event.target.select()} /></label>}
      <ul>{members.map(({ id, role: memberRole, user }) => <li key={id}>
        {user.email} · {memberRole}
        {role === 'OWNER' && memberRole !== 'OWNER' && <>
          <select aria-label={user.email + ' 的角色'} value={memberRole} onChange={event => void change('/tenants/members/role', { userId: user.id, role: event.target.value })}>
            <option value="MEMBER">成员</option><option value="MANAGER">经理</option><option value="ADMIN">管理员</option>
          </select>
          <button onClick={() => {
            if (window.confirm('移除 ' + user.email + ' 的工作台访问权限？')) void change('/tenants/members/remove', { userId: user.id });
          }}>移除</button>
        </>}
      </li>)}</ul>
      <ul>{invitations.map(invitation => {
        const expired = Date.parse(invitation.expiresAt) <= Date.now();
        const pending = !invitation.acceptedAt && !invitation.revokedAt && !expired;
        return <li key={invitation.id}>
          {invitation.email} · {invitation.role} · {invitation.acceptedAt ? '已接受' : invitation.revokedAt ? '已撤销' : expired ? '已过期' : '待接受'}
          {pending && (role === 'OWNER' || invitation.role !== 'ADMIN') &&
            <button onClick={() => void change('/tenants/invitations/revoke', { id: invitation.id })}>撤销</button>}
        </li>;
      })}</ul>
    </fieldset>
    <p role="status">{status}</p>
  </section>;
}
