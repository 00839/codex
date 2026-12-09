# Delivery roadmap

## Milestone 1 — foundation (current)
- [x] Workspace and service skeleton
- [x] Initial tenant-oriented Prisma model
- [x] Local PostgreSQL/Redis compose
- [x] Basic workspace UI placeholder
- [ ] Validate dependency install and builds
- [ ] Add Prisma migrations and seed

## Milestone 2 — identity and tenancy
- [ ] Email verification and secure registration
- [ ] Password hashing, rate limiting, secure session cookies
- [ ] Transactional tenant + owner membership creation
- [ ] Tenant-scoped authorization guards and audit events
- [ ] Tests proving cross-tenant access is denied

## Milestone 3 — devices and tasks
- [ ] One-time device pairing and credential rotation
- [ ] Device heartbeat and revocation
- [ ] BullMQ task leases, retries and idempotency
- [ ] Desktop agent packaging and signed updates

## Milestone 4 — creator workspace
- [ ] Approved data-source adapters
- [ ] Keyword and creator CRUD
- [ ] Deduplication and import/export
- [ ] Human review and follow-up pipeline

## Milestone 5 — compliant communications
- [ ] Verify actual granted platform scopes and recipient consent
- [ ] Approval queue and opt-out enforcement
- [ ] Official API adapter only where the capability is approved
- [ ] Audit and delivery status reconciliation
