# 抖店 SaaS 全链路运营工作台

首页保留经营数据演示。通过首页的「进入商家工作空间」或 `/workspace` 使用账户、商家、人员、店铺与同步任务功能。

## 本地启动

需要 Node.js 20+、pnpm 与 PostgreSQL。开发环境可用 `docker compose up -d postgres redis` 启动数据库和 Redis。

1. 运行 `pnpm install` 与 `pnpm db:generate`。
2. 用数据库所有者连接设置 `DATABASE_URL`，运行 `pnpm --filter @shop-saas/database db:deploy`。
3. 在 PostgreSQL 创建独立的 `shop_app` 登录角色并设置密码，再用所有者执行 `packages/database/runtime-role.sql`。将 API 的 `DATABASE_URL` 改为该角色的连接。
4. 参考 `.env.example`，设置 API 进程的 `WEB_ORIGIN`、`SMTP_URL` 与 `MAIL_FROM`。启动 `pnpm dev:api`。
5. 启动 `pnpm dev:web` 并访问 http://localhost:3000。若 API 在其他地址，设置 Web 进程的 `API_ORIGIN`。

生产环境使用 HTTPS。抖店浏览器授权提供方接口与平台接入要求见 [授权与同步](docs/browser-sync.md)。迁移与隔离测试见 [数据库](docs/database.md)。

## 验证

运行 `pnpm build:web`、`pnpm build:api` 和 `pnpm --filter @shop-saas/browser-worker build`。同步任务需要平台批准的连接器才可继续执行。
