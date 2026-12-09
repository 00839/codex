# 抖店全链路运营工作台

面向商家的第一阶段 SaaS Monorepo。公开注册并创建独立工作空间；驾驶舱中的经营数字、图表、待办和目标均为**演示数据**，当前没有真实抖店连接。

## 项目结构

- `apps/web`：Next.js、TypeScript、Tailwind 商家工作台。
- `apps/api`：NestJS 注册、登录、工作空间、店铺、同步任务 API。
- `apps/worker`：独立 Playwright/BullMQ 浏览器 Worker 骨架。
- `packages/db`：Prisma 数据模型、PostgreSQL 初始迁移及 RLS 策略。

## 本地启动

需要 Node.js 20+、pnpm 11+、Docker Compose。复制 `.env.example` 为 `.env`，修改 `JWT_SECRET` 为至少 32 字符随机值。运行：

```sh
pnpm install
docker compose up -d
pnpm db:generate
pnpm db:migrate
pnpm dev
```

运行 `node tests/smoke.mjs` 可检查注册、登录、店铺租户隔离和任务待授权状态；需要先启动 PostgreSQL 与 API。仓库的独立 CI 工作流执行相同检查。

分别访问 `http://localhost:3000` 和 `http://localhost:3001/health`。可在 `/login` 注册，创建租户及第一个 OWNER 账号。API 使用 HttpOnly Cookie；生产环境必须配置 HTTPS、独立数据库应用角色、限流、邮件验证、CSRF 防护、日志与备份后再公开部署。

`pnpm dev` 也会启动同步 Worker 骨架。当前 API 创建的任务状态保持 `AWAITING_AUTHORIZATION`，不会自动入队，也不会采集任何抖店数据。

## 当前边界

第一阶段提供 UI 与基础账号流程。店铺仅是本平台记录，不代表抖店授权。商品、订单、财务等数据没有真实接入。浏览器 Worker 只接受明确授权后投递的、限定商家域名的任务；交互登录、验证码或访问限制需要商家自行完成，框架不会绕过。详见 `docs/browser-sync.md`。

真实抖店 Open API、服务市场工具型应用资质及商家授权仍需后续申请和接入。

## 历史说明

仓库最初 README 定义的是“抖音达人智能拓客 SaaS”和 Windows 执行节点。按照本次明确的新方向，首阶段转为抖店商家运营工作台；此前 README 的安全边界（不收集密码/Cookie、不做未经授权采集）继续适用。
