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
