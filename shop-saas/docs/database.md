# 数据库与租户隔离

Prisma schema 当前定义 User、Tenant、TenantMember、Shop、BrowserSession、SyncTask、Product、Order。

生产上线前必须：
- 对每张租户业务表启用 PostgreSQL RLS。
- 由可信 API 事务设置 app.tenant_id，并在 RLS policy 中强制 tenant_id = current_setting('app.tenant_id', true)。
- 使用非表所有者运行时数据库角色，避免绕过 RLS。
- 为租户/店铺复合关系增加约束，防止 shopId 属于另一个 tenantId。
- 密码使用 Argon2id 或同等级安全哈希；认证限流、邮箱验证、重置流程需补齐。
- 定期执行跨租户隔离与备份恢复测试。

注意：当前尚未部署 RLS SQL policy，tenantId 字段只是基础，不应视为生产级隔离已验收。
