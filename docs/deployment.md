# 云端容器部署

部署需要一台有 Docker Compose 的主机、托管 PostgreSQL、Web 和 API 域名、TLS 反向代理，以及发信 Webhook。通过主机的环境变量或 `docker compose --env-file` 注入 `DATABASE_URL`、`JWT_ACCESS_SECRET`、`APP_URL`、`NEXT_PUBLIC_API_URL`、`VERIFICATION_MAIL_WEBHOOK` 和 `VERIFICATION_MAIL_KEY`。

将 Web 的 HTTPS 源设为 `APP_URL`，将浏览器可访问的 API 地址（含 `/api`）设为 `NEXT_PUBLIC_API_URL`。反向代理分别转发到主机的 `127.0.0.1:3000` 和 `127.0.0.1:4000`，并保留 API 的 `/api` 路径。更改公开 API 地址后需要重建 Web 镜像。

```sh
docker compose -f compose.deploy.yml config --quiet
docker compose -f compose.deploy.yml build
docker compose -f compose.deploy.yml run --rm --no-deps api apps/api/node_modules/.bin/prisma migrate deploy --schema packages/database/prisma/schema.prisma
docker compose -f compose.deploy.yml up -d
```

生产数据库使用原先的迁移历史时，先参阅[开发文档](development.md)中的初始迁移说明。上线后验证 API 的 `/api/health`、Web 登录页和实际邮箱收件。工作台的本机浏览器模式见[本机浏览器执行](local-browser.md)。如启用付费专业版，请配置[Stripe 订阅与续费](billing.md)。

CI 会构建 API 和 Web 两个生产镜像，运行数据库迁移并验证容器健康端点、登录页及静态资源。
