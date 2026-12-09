# Architecture

## Services
- **web**: Next.js tenant workspace and public registration UI.
- **api**: NestJS HTTP API; authenticates users and resolves tenant membership on every request.
- **database**: PostgreSQL + Prisma. Tenant-owned records carry tenantId; production deployment must enable PostgreSQL row-level security as defense in depth.
- **queue**: Redis/BullMQ for idempotent, lease-based jobs. Workers must verify tenant scope before processing.
- **desktop-agent**: Windows desktop node. It receives short-lived, scoped device credentials; no account passwords, browser cookies, or platform secrets are uploaded.

## Isolation and security
1. Tenant identity is derived from the authenticated membership, never trusted from request body alone.
2. Every tenant-owned query is scoped by tenantId.
3. OAuth credentials are encrypted server-side and never sent to desktop agents.
4. Audit security-sensitive actions and authorization changes.
5. Messaging stays disabled unless an approved official API capability, granted scope, recipient authorization, and human approval are all present.
6. Respect platform terms, user consent, opt-outs, retention and deletion requests.

## Data flow
Web -> API -> PostgreSQL. API enqueues work in Redis. Desktop agents claim only compatible tasks through authenticated API leases and report signed results. Results are idempotently persisted and visible in the tenant workspace.
