import { useEffect, useState, type FormEvent } from 'react';

type Creator = { id: string; nickname: string; platformUserId: string | null; status: string };
type Keyword = { id: string; term: string; enabled: boolean };
type Call = (path: string, body?: object, auth?: string, tenant?: string) => Promise<any>;

export function Catalog({ tenant, role, call }: { tenant: string; role: string; call: Call }) {
  const [creators, setCreators] = useState<Creator[]>([]);
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const canEdit = role !== 'MEMBER';

  async function refresh(filter = '') {
    const [nextCreators, nextKeywords] = await Promise.all([
      call('/tenants/creators' + (filter ? '?q=' + encodeURIComponent(filter) : ''), undefined, undefined, tenant),
      call('/tenants/keywords', undefined, undefined, tenant),
    ]);
    setCreators(nextCreators);
    setKeywords(nextKeywords);
  }

  useEffect(() => { refresh().catch(() => setStatus('无法加载达人及关键词')); }, [tenant]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await action();
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function change(path: string, body: object) {
    await call(path, body, undefined, tenant);
    setStatus('已保存');
    await refresh(query.trim()).catch(() => setStatus('已保存，列表刷新失败'));
  }

  function save(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault();
    const form = event.currentTarget;
    void run(async () => {
      await change(path, Object.fromEntries(new FormData(form)));
      form.reset();
    });
  }

  return <section>
    <h2>达人库</h2>
    <fieldset disabled={busy}>
      <form onSubmit={event => { event.preventDefault(); void run(() => refresh(query.trim())); }}>
        <label>搜索昵称<input value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /></label>
        <button>搜索</button>
      </form>
      {canEdit && <form onSubmit={event => save(event, '/tenants/creators')}>
        <label>达人昵称<input name="nickname" required maxLength={100} /></label>
        <label>平台达人 ID<input name="platformUserId" required maxLength={100} /></label>
        <button>添加达人</button>
      </form>}
      <ul>{creators.map(creator => <li key={creator.id}>{creator.nickname} · {creator.platformUserId} · {creator.status}</li>)}</ul>
      <h2>关键词</h2>
      {canEdit && <form onSubmit={event => save(event, '/tenants/keywords')}>
        <label>关键词<input name="term" required maxLength={100} /></label>
        <button>添加关键词</button>
      </form>}
      <ul>{keywords.map(keyword => <li key={keyword.id}>
        {keyword.term} · {keyword.enabled ? '已启用' : '已停用'}
        {canEdit && <button onClick={() => void run(() => change('/tenants/keywords/' + keyword.id + '/status', { enabled: !keyword.enabled }))}>
          {keyword.enabled ? '停用' : '启用'}
        </button>}
      </li>)}</ul>
    </fieldset>
    <p role="status">{status}</p>
  </section>;
}
