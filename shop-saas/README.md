# 抖店 SaaS 全链路运营工作台

首页展示经营数据演示，并连接实际商品、店铺与同步记录。打开「商品与库存」查看入库数据，打开「数据同步中心」查看导入结果。

## 本地启动

需要 Node.js 20+、pnpm 与 PostgreSQL。开发环境可用 `docker compose up -d postgres redis` 启动数据库和 Redis。

1. 运行 `pnpm install` 与 `pnpm db:generate`。
2. 用数据库所有者连接设置 `DATABASE_URL`，运行 `pnpm --filter @shop-saas/database db:deploy`。
3. 在 PostgreSQL 创建独立的 `shop_app` 登录角色并设置密码，再用所有者执行 `packages/database/runtime-role.sql`。将 API 的 `DATABASE_URL` 改为该角色的连接。
4. 参考 `.env.example`，设置 API 进程的 `WEB_ORIGIN`、`SMTP_URL` 与 `MAIL_FROM`。启动 `pnpm dev:api`。
5. 启动 `pnpm dev:web` 并访问 http://localhost:3000。若 API 在其他地址，设置 Web 进程的 `API_ORIGIN`。

## 本机浏览器定时导入

本机执行器使用独立的 Chromium 浏览器资料目录，登录由商家在浏览器内完成。执行器定时读取配置的抖店商品页，将可见在售商品写入对应店铺。请先按 [本机浏览器导入配置](docs/browser-sync.md#本机浏览器定时导入) 初始化本机工作空间和商品页定位器。

```sh
pnpm --filter @shop-saas/browser-worker exec playwright install chromium
pnpm browser:import browser-import.local.json --login
pnpm browser:import browser-import.local.json --once
pnpm browser:import browser-import.local.json
```

最后一个命令启动定时执行。保持终端和浏览器运行，打开工作台的「数据同步中心」并刷新记录查看结果。生产环境使用 HTTPS。迁移与隔离测试见 [数据库](docs/database.md)。

## 验证

运行 `pnpm build:web`、`pnpm build:api` 和 `pnpm --filter @shop-saas/browser-worker build`。本机采集测试和云端连接器要求见 [授权与同步](docs/browser-sync.md)。
