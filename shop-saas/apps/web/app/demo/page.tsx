"use client";

import { useEffect, useState } from "react";
import { DashboardData, Section, sectionTitles } from "./dashboard-data";
import {
  LayoutDashboard, Store, Package, ShoppingCart, RotateCcw, Warehouse,
  Wallet, Truck, Users, BrainCircuit, RefreshCw, Settings, Search,
  CalendarDays, ChevronDown, ArrowUpRight,
  CheckCircle2, Clock3, AlertCircle, Sparkles, Menu
} from "lucide-react";

const nav = [
  { title: "经营中心", items: [["经营驾驶舱", LayoutDashboard], ["店铺管理", Store], ["经营分析", ArrowUpRight]] },
  { title: "商品与交易", items: [["商品管理", Package], ["订单管理", ShoppingCart], ["售后管理", RotateCcw], ["库存管理", Warehouse]] },
  { title: "运营管理", items: [["财务利润", Wallet], ["采购供应链", Truck], ["员工与角色", Users], ["AI 智能分析", BrainCircuit]] },
  { title: "系统中心", items: [["数据同步中心", RefreshCw], ["系统设置", Settings]] }
] as const;

const workspaceLinks: Record<string, Section> = {
  店铺管理: "shops",
  商品管理: "products",
  库存管理: "products",
  数据同步中心: "sync",
  员工与角色: "team",
};

const stats = [
  { label: "今日支付金额", value: "¥28,650.80", delta: "+12.8%", tone: "green", icon: Wallet },
  { label: "今日支付订单", value: "386", delta: "+8.6%", tone: "blue", icon: ShoppingCart },
  { label: "待发货订单", value: "42", delta: "需及时处理", tone: "orange", icon: Package },
  { label: "在售商品", value: "1,286", delta: "+26 件", tone: "purple", icon: Store }
];

const stages = [
  ["待付款", "28", "muted"], ["待发货", "42", "orange"], ["已发货", "156", "blue"],
  ["已完成", "980", "green"], ["退款售后", "12", "purple"], ["异常订单", "5", "red"]
];

const hot = [
  ["轻量保温杯", "¥12,800", "512", "8.6%"],
  ["家居收纳套装", "¥9,600", "386", "7.9%"],
  ["厨房清洁刷", "¥6,300", "291", "6.8%"],
  ["便携随行水壶", "¥4,850", "208", "6.1%"]
];

function Sparkline({ color = "#16b981" }: { color?: string }) {
  return <svg viewBox="0 0 120 36" className="spark" aria-hidden="true"><path d="M1 30 C14 27 15 19 28 23 S45 28 55 16 S72 22 82 11 S101 14 119 3" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round"/></svg>;
}

export default function Home() {
  const [unavailable, setUnavailable] = useState("");
  const [section, setSection] = useState<Section>();
  const [range, setRange] = useState("近30日");
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    function updateSection() {
      const key = window.location.hash.slice(1);
      setSection(Object.hasOwn(sectionTitles, key) ? key as Section : undefined);
      setUnavailable("");
      setMenuOpen(false);
    }
    updateSection();
    window.addEventListener("hashchange", updateSection);
    return () => window.removeEventListener("hashchange", updateSection);
  }, []);

  return <div className="shell">
    <aside className={menuOpen ? "sidebar open" : "sidebar"}>
      <div className="brand"><div className="brand-mark">W</div><div><b>ShopBuddy</b><small>抖店全链路工作台</small></div></div>
      <div className="tenant"><Store size={16}/> 演示商家空间 <ChevronDown size={14}/></div>
      <nav>{nav.map(group => <section key={group.title}>
        <p className="nav-heading">{group.title}</p>
        {group.items.map(([label, Icon]) => {
          const href = workspaceLinks[label];
          if (href) return <a key={label} href={"#" + href} className={section === href ? "nav-item selected" : "nav-item"}><Icon size={17}/><span>{label}</span></a>;
          if (label === "经营驾驶舱") return <a key={label} href="#dashboard" className={section ? "nav-item" : "nav-item selected"}><Icon size={17}/><span>{label}</span></a>;
          return <button key={label} className="nav-item" onClick={() => {
            setUnavailable(label);
            setMenuOpen(false);
          }}><Icon size={17}/><span>{label} · 待接入</span></button>;
        })}
      </section>)}</nav>
      <div className="sidebar-bottom"><div className="user-avatar">演</div><div><b>演示账号</b><small>免费体验空间</small></div></div>
    </aside>
    <main className="main">
      <header className="topbar">
        <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)}><Menu/></button>
        <a href="#products" className="search"><Search size={17}/>查看已导入商品</a>
        <div className="top-actions"><div className="profile">演</div></div>
      </header>
      <div className="content" id="dashboard">
        {unavailable && <p role="status" className="demo-banner">{unavailable}尚未接入。</p>}
        {section ? <>
          <div className="page-heading"><h1>{sectionTitles[section]}</h1></div>
          <DashboardData section={section} />
        </> : <>
        <div className="page-heading"><div><div className="eyebrow">SHOP OPERATIONS · WORKSPACE</div><h1>抖店全链路运营工作台</h1><p>经营数据 · 商品交易 · 库存协同 · 团队增长</p></div><div className="range"><CalendarDays size={17}/><select value={range} onChange={e=>setRange(e.target.value)}><option>近7日</option><option>近30日</option><option>本月</option></select><ChevronDown size={15}/></div></div>
        <div className="demo-banner"><span><AlertCircle size={16}/> 驾驶舱指标为演示数据。已导入的实际商品可在商品管理中查看。</span><a href="#products" className="demo-dot">查看已导入商品</a></div>
        <div className="stat-grid">{stats.map((s) => <article className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><span className={"stat-icon "+s.tone}><s.icon size={18}/></span></div><strong>{s.value}</strong><div className="stat-bottom"><span>{s.delta}</span><Sparkline color={s.tone==="orange"?"#f59e0b":s.tone==="blue"?"#3b82f6":s.tone==="purple"?"#8b5cf6":"#10b981"}/></div></article>)}</div>
        <div className="grid-two">
          <section className="panel"><div className="panel-head"><div><h2>订单全流程</h2><p>各状态订单分布 · 示例统计</p></div></div><div className="stage-grid">{stages.map(([name,num,tone],i)=><div className={"stage "+tone} key={name}><span className="stage-index">{i+1}</span><b>{name}</b><strong>{num}</strong><small>笔订单</small></div>)}</div></section>
          <section className="panel"><div className="panel-head"><div><h2>店铺经营概览</h2><p>核心指标趋势 · 示例统计</p></div><span className="pill">近30日</span></div><div className="chart-wrap"><div className="chart-y"><span>30k</span><span>20k</span><span>10k</span><span>0</span></div><div className="chart"><div className="chart-grid"><i/><i/><i/><i/></div><svg viewBox="0 0 500 160" preserveAspectRatio="none"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#10b981" stopOpacity=".22"/><stop offset="1" stopColor="#10b981" stopOpacity="0"/></linearGradient></defs><path d="M0 130 C45 125 55 115 95 118 S145 95 190 105 S245 72 285 82 S345 57 380 63 S440 28 500 20 L500 160 L0 160Z" fill="url(#fill)"/><path d="M0 130 C45 125 55 115 95 118 S145 95 190 105 S245 72 285 82 S345 57 380 63 S440 28 500 20" fill="none" stroke="#10b981" strokeWidth="3"/></svg></div></div><div className="chart-labels"><span>12.01</span><span>12.07</span><span>12.14</span><span>12.21</span><span>12.30</span></div></section>
        </div>
        <div className="grid-two lower">
          <section className="panel"><div className="panel-head"><div><h2>热销商品排行榜</h2><p>按模拟支付金额排序</p></div><a className="text-button" href="#products">查看已导入商品 <ArrowUpRight size={14}/></a></div><div className="table-wrap"><table><thead><tr><th>#</th><th>商品名称</th><th>支付金额</th><th>销量</th><th>转化率</th></tr></thead><tbody>{hot.map((r,i)=><tr key={r[0]}><td><span className={"rank r"+i}>{i+1}</span></td><td><b>{r[0]}</b></td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></div></section>
          <section className="panel assistant"><div className="panel-head"><div><h2><Sparkles size={18}/> AI 经营助手</h2><p>基于经营数据生成分析建议</p></div><span className="pill">预览功能</span></div><div className="ai-card"><div className="ai-icon"><BrainCircuit/></div><div><b>让经营决策更简单</b><p>接入真实店铺数据后，可在此生成商品、订单与库存分析建议。</p></div></div><div className="prompt-row"><input placeholder="输入你想分析的问题..." disabled/><button disabled>生成分析</button></div></section>
        </div>
        <div className="grid-three">
          <section className="panel"><div className="panel-head"><div><h2>今日待办</h2><p>演示任务清单</p></div><span className="pill">3 项</span></div><ul className="todo"><li><CheckCircle2 className="done"/>检查昨日经营报表</li><li><Clock3/>处理待发货订单（示例）</li><li><Clock3/>复核库存预警（示例）</li></ul></section>
          <section className="panel goals"><div className="panel-head"><div><h2>本周经营目标</h2><p>示例目标进度</p></div><b className="goal-percent">72%</b></div>{[["支付订单目标",72],["销售额目标",58],["商品动销目标",84]].map(([n,v])=><div className="goal" key={n as string}><div><span>{n}</span><b>{v}%</b></div><div className="progress"><i style={{width:v+"%"}}/></div></div>)}</section>
          <section className="panel sync-panel"><div className="panel-head"><div><h2>数据同步中心</h2><p>连接状态</p></div><RefreshCw/></div><div className="sync-state"><span className="status-dot"/>尚未连接抖店</div><p className="sync-note">完成平台授权后，可配置允许的数据同步任务。</p><a className="outline-button" href="#sync">进入同步任务中心 <ArrowUpRight size={14}/></a></section>
        </div>
        </>}
        <footer><span>ShopBuddy · 抖店全链路运营工作台</span><span>演示版本 · 真实数据接入待完成</span></footer>
      </div>
    </main>
  </div>;
}
