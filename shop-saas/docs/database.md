# 数据库与租户隔离

Prisma schema 当前定义 User、Tenant、TenantMember、Shop、BrowserSession、SyncTask、Product、Order。

已提供初始 RLS migration：`prisma/migrations/0001_tenant_rls/migration.sql`。API 必须在每个可信数据库事务中设置 `app.tenant_id`，策略使用该上下文约束租户行。

生产上线前必须：
- 使用非 superuser 且无 BYPASSRLS 的专用运行时数据库角色。
- 确保每个事务设置正确 tenant_id，连接池归还前清理会话上下文。
- 为租户/店铺复合关系增加数据库约束，防止 shopId 属于另一个 tenantId。
- 密码使用 Argon2id 或同等级安全哈希；认证限流、邮箱验证、重置流程需补齐。
- 定期执行跨租户隔离与备份恢复测试。

注意：当前只是初始 schema 与 RLS migration 草案，尚未在数据库实例执行或验证；不可视为生产级隔离已验收。
