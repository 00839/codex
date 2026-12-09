# Local development

Requirements: Node.js 20+, pnpm 9+, Docker Desktop.

1. `cp .env.example .env`
2. `docker compose up -d`
3. `pnpm install`
4. `pnpm db:generate`
5. `pnpm --filter @saas/database exec prisma migrate deploy`
6. `pnpm dev`

The initial migration matches the schema used by main before invitations and shops. Databases created by the previous CI migration can apply the additive migration directly. For an existing database created with `prisma db push`, first verify that its schema matches the checked-in baseline, then mark `20261209000000_init` applied with `prisma migrate resolve --applied 20261209000000_init` before deploying subsequent migrations.

Set `DATABASE_URL` and `JWT_ACCESS_SECRET` in the API process environment. Email verification requires the configured mail webhook. The integration suite starts from a dedicated test database and sets verification timestamps directly for its test accounts.

Do not put real platform credentials in .env files committed to Git. Use a managed secret store in production.

## Windows 本地试运行

启动 Docker Desktop，在仓库根目录用 PowerShell 7 执行 `pwsh -File scripts/start-local.ps1`。首次启动会构建镜像并迁移本地数据库。打开 [注册页](http://127.0.0.1:3000/register)，注册后登录，点击发送验证邮件。到[本地收件箱](http://127.0.0.1:8025/)复制令牌，回到工作台粘贴验证。测试邮件只进入本机收件箱。

Web、API 和收件箱只绑定本机回环地址。设备脚本的 API 地址为 `http://127.0.0.1:4000/api`，适用于同一台电脑上的试运行。
