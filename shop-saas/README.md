# 抖店 SaaS 全链路运营工作台

> 第一阶段基础工程。当前仅提供演示数据和安全同步骨架，不代表已连接抖店真实店铺。

## 项目结构
- `apps/web`：Next.js 商家工作台
- `apps/api`：NestJS API 骨架
- `workers/browser`：Playwright 商家主动登录会话 Worker 骨架
- `packages/database`：Prisma 数据模型
- `docker-compose.yml`：PostgreSQL、Redis 本地开发环境

## 启动
需要 Node.js 20+、pnpm 9+、Docker。

```bash
cd shop-saas
cp .env.example .env
docker compose up -d postgres redis
corepack enable
pnpm install
pnpm --filter @shop-saas/web dev
```

Web 默认运行在 http://localhost:3000。

## 安全与接入边界
- 所有业务数据必须绑定 tenantId；生产环境必须启用并验证 PostgreSQL RLS。
- 不收集商家密码，不导入或共享 Cookie，不绕过验证码、登录保护、访问频率限制或平台风控。
- 浏览器会话仅供商家主动登录及访问其获准访问的页面；平台限制或重新验证时暂停并提示用户。
- 抖店 API、消息推送及工具型应用资质尚未接入/审核。上线前须按抖店开放平台要求申请授权并完成合规审查。
- 当前首页全部数字均为 mock 演示数据。

## 当前状态
基础 UI 与工程骨架；尚未完成真实认证、生产级 RLS 策略、抖店授权、真实数据同步、订阅计费和生产部署。
