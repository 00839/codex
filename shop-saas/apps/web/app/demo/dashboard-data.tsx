"use client";

import { useEffect, useState } from "react";

export type Section = "shops" | "products" | "team" | "sync";
export const sectionTitles: Record<Section, string> = {
  shops: "店铺管理", products: "商品与库存", team: "员工与角色", sync: "数据同步中心",
};

type Store = { id: string; name: string; status: string; _count: { products: number } };
type Workspace = {
  shops: Store[];
  members: { role: string; user: { email: string } }[];
  tasks: { id: string; shopId: string; entityType: string; source: string; status: string; updatedAt: string; error: string | null }[];
};
type Product = {
  externalId: string; title: string; status: string;
  browserSnapshot: { priceCny: { min: string; max: string }; inventory: number; sales: number } | null;
};
const labels: Record<string, string> = {
  PENDING: "待授权", CONNECTED: "已连接", REVOKED: "已解除", ERROR: "异常", EXPIRED: "已过期",
  PRODUCT: "商品", ORDER: "订单", MANUAL: "文件导入", BROWSER: "浏览器同步",
  SUCCEEDED: "成功", PAUSED: "暂停", QUEUED: "排队中", RUNNING: "运行中", FAILED: "失败",
  OWNER: "所有者", ADMIN: "管理员", OPERATOR: "运营", ANALYST: "分析师", CUSTOMER_SERVICE: "客服",
};
const label = (value: string) => labels[value] ?? value;

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const result = await fetch("/api/" + path, { signal });
  if (!result.ok) throw new Error("无法读取本机数据，请确认本地服务正在运行。");
  return result.json();
}

export function DashboardData({ section }: { section: Section }) {
  const [state, setState] = useState<{ path: string; workspace: Workspace }>();
  const [refresh, setRefresh] = useState(0);
  const [shopId, setShopId] = useState("");
  const [productList, setProductList] = useState<{ shopId: string; rows: Product[] }>();
  const [loadError, setLoadError] = useState("");
  const [productError, setProductError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoadError("");
    void (async () => {
      try {
        const account = await get<{ memberships: { tenant: { id: string } }[] }>("auth/me", signal);
        const tenant = account.memberships[0]?.tenant;
        if (!tenant) throw new Error("当前没有可用的店铺空间。");
        const path = "workspaces/" + encodeURIComponent(tenant.id);
        const workspace = await get<Workspace>(path, signal);
        if (!signal.aborted) setState({ path, workspace });
      } catch (error) {
        if (!signal.aborted) setLoadError((error as Error).message);
      }
    })();
    return () => controller.abort();
  }, [refresh]);

  const shop = state?.workspace.shops.find(item => item.id === shopId) ?? state?.workspace.shops[0];
  const path = state?.path;
  useEffect(() => {
    if (section !== "products" || !path || !shop) return;
    const controller = new AbortController();
    const { signal } = controller;
    setProductError("");
    void get<Product[]>(path + "/shops/" + encodeURIComponent(shop.id) + "/products", signal)
      .then(rows => { if (!signal.aborted) setProductList({ shopId: shop.id, rows }); })
      .catch(error => { if (!signal.aborted) setProductError(error.message); });
    return () => controller.abort();
  }, [section, path, shop]);

  if (loadError) return <p className="demo-banner" role="status">{loadError}</p>;
  if (!state) return <p role="status">正在读取本机数据…</p>;
  const { workspace } = state;
  if (section === "products") {
    const products = productList?.shopId === shop?.id ? productList?.rows : undefined;
    return <section className="panel">
      {shop && <label>店铺 <select value={shop.id} onChange={event => setShopId(event.target.value)}>
        {workspace.shops.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      {!shop && <p>暂无店铺。</p>}
      {shop && <p>{shop.name} · 已入库 {shop._count.products} 件</p>}
      {productError && <p role="status">{productError}</p>}
      {shop && !productError && !products && <p role="status">正在读取商品…</p>}
      {products?.length === 0 && <p>暂无已导入商品。</p>}
      {!!products?.length && <>
        {shop && products.length < shop._count.products && <p>当前显示 {products.length} 件商品。</p>}
        <div className="table-wrap"><table><thead><tr>
          <th>商品</th><th>商品 ID</th><th>状态</th><th>价格（元）</th><th>库存</th><th>销量</th>
        </tr></thead><tbody>{products.map(item => {
          const snapshot = item.browserSnapshot;
          const price = snapshot?.priceCny;
          return <tr key={item.externalId}>
            <td>{item.title}</td><td>{item.externalId}</td><td>{item.status}</td>
            <td>{price ? (price.min === price.max ? price.min : price.min + "–" + price.max) : "—"}</td>
            <td>{snapshot?.inventory ?? "—"}</td><td>{snapshot?.sales ?? "—"}</td>
          </tr>;
        })}</tbody></table></div>
      </>}
    </section>;
  }

  const rows = section === "shops"
    ? workspace.shops.map(item => <li key={item.id}>{item.name} · {label(item.status)} · 已入库 {item._count.products} 件</li>)
    : section === "team"
      ? workspace.members.map(member => <li key={member.user.email}>{member.user.email} · {label(member.role)}</li>)
      : workspace.tasks.map(task => <li key={task.id}>
        {workspace.shops.find(item => item.id === task.shopId)?.name ?? task.shopId} · {label(task.entityType)}
        {" · "}{label(task.source)} · {label(task.status)} · {new Date(task.updatedAt).toLocaleString()}
        {task.error && <div>{task.error}</div>}
      </li>);
  return <section className="panel">
    {section === "sync" && <button type="button" className="outline-button" onClick={() => setRefresh(value => value + 1)}>刷新记录</button>}
    {rows.length ? <ul className="todo">{rows}</ul> : <p>暂无记录。</p>}
  </section>;
}
