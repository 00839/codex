"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import styles from "./workspace.module.css";

type Membership = { tenant: { id: string; name: string }; role: string };
type Account = { email: string; memberships: Membership[]; local: boolean };
type Product = {
  externalId: string;
  title: string;
  status: string;
  browserSnapshot: { priceCny: { min: string; max: string }; inventory: number; sales: number } | null;
};
type Workspace = {
  role: string;
  shops: { id: string; name: string; status: string; _count: { products: number }; sessions: { expiresAt: string }[] }[];
  members: { role: string; user: { email: string } }[];
  tasks: { id: string; shopId: string; source: string; entityType: string; status: string; error: string | null; updatedAt: string }[];
};

const labels: Record<string, string> = {
  OWNER: "所有者", ADMIN: "管理员", OPERATOR: "运营", CUSTOMER_SERVICE: "客服", ANALYST: "分析师",
  PENDING: "待授权", CONNECTED: "已连接", REVOKED: "已解除", EXPIRED: "已过期", ERROR: "异常",
  PAUSED: "已暂停", QUEUED: "待运行", RUNNING: "运行中", SUCCEEDED: "成功", FAILED: "失败",
  PRODUCT: "商品", ORDER: "订单", MANUAL: "文件导入", BROWSER: "浏览器同步",
};

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api<T>(path: string, body?: object): Promise<T> {
  const result = await fetch("/api/" + path, {
    credentials: "same-origin",
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!result.ok) {
    const error = await result.json().catch(() => null);
    throw new RequestError(typeof error?.message === "string" ? error.message : "服务暂不可用", result.status);
  }
  return result.json();
}

export default function WorkspacePage() {
  const [account, setAccount] = useState<Account | null>();
  const [tenant, setTenant] = useState("");
  const [space, setSpace] = useState<Workspace>();
  const [shopId, setShopId] = useState("");
  const [productList, setProductList] = useState<{ shopId: string; rows: Product[] }>();
  const [productError, setProductError] = useState("");
  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [codes, setCodes] = useState({ verify: "", invite: "", tenant: "" });
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [launch, setLaunch] = useState<{ url: string; expiresAt: string; shopId: string }>();

  function reloadAccount() {
    return api<Account>("auth/me").then(user => {
      setAccount(user);
      setTenant(previous => user.memberships.some(item => item.tenant.id === previous)
        ? previous : user.memberships[0]?.tenant.id ?? "");
    });
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const verify = params.get("verify") ?? "";
    setCodes({ verify, invite: params.get("invite") ?? "", tenant: params.get("tenant") ?? "" });
    if (verify) setMode("verify");
    reloadAccount().catch(error => {
      setAccount(null);
      if (error.status !== 401) setNotice(error.message);
    });
  }, []);

  useEffect(() => {
    let current = true;
    if (tenant) api<Workspace>("workspaces/" + encodeURIComponent(tenant))
      .then(data => { if (current) setSpace(data); })
      .catch(error => { if (current) setNotice(error.message); });
    return () => { current = false; };
  }, [tenant]);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setNotice("");
    try { await action(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "操作失败"); }
    finally { setPending(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<void>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => action(data));
  }

  const path = "workspaces/" + encodeURIComponent(tenant);
  const selected = space?.shops.find(shop => shop.id === shopId) ?? space?.shops[0];
  const selectedId = selected?.id ?? "";
  const shopPath = path + "/shops/" + encodeURIComponent(selectedId);
  const manage = ["OWNER", "ADMIN"].includes(space?.role ?? "");
  const sync = manage || space?.role === "OPERATOR";

  useEffect(() => {
    if (!selectedId) return;
    let current = true;
    setProductError("");
    api<Product[]>(shopPath + "/products")
      .then(rows => { if (current) setProductList({ shopId: selectedId, rows }); })
      .catch(error => {
        if (current) {
          setProductList(undefined);
          setProductError(error.message);
        }
      });
    return () => { current = false; };
  }, [selectedId, shopPath, space]);

  const ready = Boolean(space);
  useEffect(() => {
    if (!ready) return;
    const section = window.location.hash.slice(1);
    if (["shops", "products", "team", "sync"].includes(section)) {
      document.getElementById(section)?.scrollIntoView();
    }
  }, [ready]);

  return <main className={styles.shell}>
    <header className={styles.header}>
      <Link href="/demo">经营数据演示</Link>
      {account?.local && <span>本机工作空间</span>}
      {account && !account.local && <div>{account.email} <button disabled={pending} onClick={() => void run(async () => {
        await api("auth/logout", {});
        setAccount(null);
        setSpace(undefined);
        setTenant("");
        setShopId("");
        setLaunch(undefined);
      })}>退出</button></div>}
    </header>
    <h1>{account ? "商家工作空间" : "商家账户"}</h1>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {account === undefined && <p>正在加载…</p>}
    {account === null && <section className={styles.card}>
      <h2>{{ login: "登录", register: "注册", verify: "设置密码并验证邮箱" }[mode]}</h2>
      <form onSubmit={event => submit(event, async data => {
        if (mode === "register") {
          const result = await api<{ message: string }>("auth/register", { email: data.get("email") });
          setNotice(result.message);
        } else if (mode === "verify") {
          const result = await api<{ message: string }>("auth/verify", { token: codes.verify, password: data.get("password") });
          history.replaceState(null, "", location.pathname);
          setMode("login");
          setNotice(result.message);
        } else {
          await api("auth/login", { email: data.get("email"), password: data.get("password") });
          await reloadAccount();
        }
      })}>
        {mode !== "verify" && <label>邮箱<input name="email" type="email" autoComplete="email" required /></label>}
        {mode !== "register" && <label>密码<input key={mode} name="password" type="password" required
          minLength={mode === "verify" ? 12 : undefined} autoComplete={mode === "verify" ? "new-password" : "current-password"} /></label>}
        <button disabled={pending} type="submit">{{ login: "登录", register: "发送验证邮件", verify: "验证邮箱" }[mode]}</button>
        <button disabled={pending} type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "注册或重发验证邮件" : "返回登录"}
        </button>
      </form>
    </section>}
    {account && <>
      {!account.local && codes.invite && <section className={styles.card}><h2>员工邀请</h2>
        <button disabled={pending} onClick={() => void run(async () => {
          const result = await api<{ message: string }>("workspaces/" + encodeURIComponent(codes.tenant) + "/invitations/accept", { token: codes.invite });
          await reloadAccount();
          if (tenant === codes.tenant) setSpace(await api<Workspace>(path));
          else {
            setSpace(undefined);
            setShopId("");
            setLaunch(undefined);
            setTenant(codes.tenant);
          }
          setCodes({ verify: "", invite: "", tenant: "" });
          history.replaceState(null, "", location.pathname);
          setNotice(result.message);
        })}>接受邀请</button></section>}
      <section className={styles.card}>
        <form onSubmit={event => submit(event, async data => {
          const created = await api<{ id: string }>("workspaces", { name: data.get("name") });
          await reloadAccount();
          setTenant(created.id);
          setSpace(undefined);
          setShopId("");
          setLaunch(undefined);
        })}>
          <label>工作空间<select value={tenant} disabled={pending} onChange={event => {
            setSpace(undefined);
            setShopId("");
            setLaunch(undefined);
            setTenant(event.target.value);
          }}>
            <option value="" disabled>选择工作空间</option>
            {account.memberships.map(item => <option key={item.tenant.id} value={item.tenant.id}>{item.tenant.name} · {labels[item.role]}</option>)}
          </select></label>
          <label>新工作空间名称<input name="name" maxLength={120} required /></label>
          <button disabled={pending}>创建空间</button>
        </form>
      </section>
      {space && <>
        <section className={styles.card}>
          <h2 id="shops">店铺管理</h2>
          {space.shops.length ? <label>店铺<select value={selectedId} disabled={pending} onChange={event => {
            setLaunch(undefined);
            setShopId(event.target.value);
          }}>
            {space.shops.map(shop => <option key={shop.id} value={shop.id}>{shop.name} · {labels[shop.status]}</option>)}
          </select></label> : <p>暂无店铺</p>}
          {manage && <form onSubmit={event => submit(event, async data => {
            const shop = await api<{ id: string }>(path + "/shops", { name: data.get("name") });
            setSpace(await api<Workspace>(path));
            setShopId(shop.id);
          })}>
            <label>新店铺名称<input name="name" maxLength={120} required /></label>
            <button disabled={pending}>添加店铺</button>
          </form>}
          {selected && sync && <form key={selected.id} onSubmit={event => submit(event, async data => {
            const file = data.get("snapshot");
            if (!(file instanceof File) || !file.size || file.size > 96_000) {
              throw new Error("请选择小于 96 KB 的商品清单 JSON");
            }
            let payload: unknown;
            try { payload = JSON.parse(await file.text()); }
            catch { throw new Error("商品清单须为有效 JSON"); }
            if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("商品清单格式无效");
            const result = await api<{ imported: number }>(shopPath + "/products/import", payload);
            setSpace(await api<Workspace>(path));
            setNotice("已为「" + selected.name + "」导入 " + result.imported + " 件商品。");
          })}>
            <label>商品清单 JSON<input type="file" name="snapshot" accept=".json,application/json" required /></label>
            <button disabled={pending}>导入到「{selected.name}」</button>
            <span>已入库 {selected._count.products} 件</span>
          </form>}
          {selected && manage && <div className={styles.actions}>
            <button disabled={pending} onClick={() => void run(async () => {
              const session = await api<{ launchUrl: string; expiresAt: string }>(shopPath + "/browser", {});
              setLaunch({ url: session.launchUrl, expiresAt: session.expiresAt, shopId: selectedId });
              setSpace(await api<Workspace>(path));
            })}>{selected.sessions.length ? "获取会话链接" : "创建浏览器授权会话"}</button>
            <button disabled={pending} onClick={() => void run(async () => {
              await api(shopPath + "/revoke", {});
              setLaunch(undefined);
              setSpace(await api<Workspace>(path));
            })}>解除会话</button>
            {launch?.shopId === selectedId && <a href={launch.url} target="_blank" rel="noopener noreferrer">
              打开授权窗口（{new Date(launch.expiresAt).toLocaleTimeString()} 到期）</a>}
          </div>}
        </section>
        <section className={styles.card}>
          <h2 id="products">商品与库存</h2>
          {!selected && <p>请先添加店铺。</p>}
          {selected && <p>{selected.name} · 已入库 {selected._count.products} 件</p>}
          {selected && productError && <p role="status">{productError}</p>}
          {selected && !productError && productList?.shopId !== selectedId && <p>正在读取商品…</p>}
          {selected && productList?.shopId === selectedId && productList.rows.length > 0 && <>
            {productList.rows.length < selected._count.products && <p>显示当前店铺最近的 {productList.rows.length} 条商品记录。</p>}
            <div className={styles.productTable}><table>
              <thead><tr><th>商品</th><th>商品 ID</th><th>状态</th><th>价格（元）</th><th>总库存</th><th>总销量</th></tr></thead>
              <tbody>{productList.rows.map(product => {
                const details = product.browserSnapshot;
                const price = details?.priceCny;
                return <tr key={product.externalId}>
                  <td>{product.title}</td><td>{product.externalId}</td><td>{product.status}</td>
                  <td>{price ? (price.min === price.max ? price.min : price.min + "–" + price.max) : "—"}</td>
                  <td>{details?.inventory ?? "—"}</td><td>{details?.sales ?? "—"}</td>
                </tr>;
              })}</tbody>
            </table></div>
          </>}
        </section>
        {manage && <section className={styles.card}>
          <h2 id="team">员工与角色</h2>
          <ul>{space.members.map(member => <li key={member.user.email}>{member.user.email} · {labels[member.role]}</li>)}</ul>
          <form onSubmit={event => submit(event, async data => {
            const result = await api<{ message: string }>(path + "/invitations", { email: data.get("email"), role: data.get("role") });
            setNotice(result.message);
          })}>
            <label>员工邮箱<input name="email" type="email" required /></label>
            <label>角色<select name="role">
              {["OPERATOR", "CUSTOMER_SERVICE", "ANALYST", ...(space.role === "OWNER" ? ["ADMIN"] : [])].map(role =>
                <option key={role} value={role}>{labels[role]}</option>)}
            </select></label>
            <button disabled={pending}>发送邀请</button>
          </form>
        </section>}
        <section className={styles.card}>
          <h2 id="sync">同步任务中心</h2>
          {selected && sync && <form onSubmit={event => submit(event, async data => {
            await api(shopPath + "/sync", { entityType: data.get("entityType") });
            setSpace(await api<Workspace>(path));
          })}>
            <label>数据类型<select name="entityType"><option value="PRODUCT">商品</option><option value="ORDER">订单</option></select></label>
            <button disabled={pending}>创建同步任务</button>
          </form>}
          <button disabled={pending} onClick={() => void run(async () => setSpace(await api<Workspace>(path)))}>刷新</button>
          <ul>{space.tasks.map(task => <li key={task.id}>
            {space.shops.find(shop => shop.id === task.shopId)?.name ?? task.shopId} · {labels[task.entityType]} · {labels[task.source] ?? task.source} · {labels[task.status]}
            {" · "}{new Date(task.updatedAt).toLocaleString()}{task.error && " · " + task.error}
          </li>)}</ul>
          {!space.tasks.length && <p>暂无同步任务</p>}
        </section>
      </>}
    </>}
  </main>;
}
