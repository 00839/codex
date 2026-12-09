# 数据库与隔离

`users` 为全局身份，`tenants` 为商家工作空间，`tenant_members` 关联身份与角色。`shops`、`sync_tasks`、`products`、`orders` 均保存 tenant_id，店铺相关表保存 shop_id；复合外键和唯一约束防止将 A 租户记录关联至 B 租户店铺。

迁移对租户表启用 PostgreSQL RLS，并通过 `app.tenant_id` 会话设置定义读写策略。当前 API 使用租户条件过滤；默认数据库所有者可以绕过 RLS，因此这套迁移**尚不能作为生产级数据库隔离保证**。正式上线前需创建非 owner、无 BYPASSRLS 的应用账号，事务内 `SET LOCAL app.tenant_id`，审计所有访问路径，并为注册及登录身份查询提供受限权限路径。连接池不可泄漏租户上下文。迁移和管理账号与应用账号分离。

后续扩充 SKU、售后、库存、财务、供应链及审计表时沿用 tenant_id/shop_id、复合外键与 RLS；严禁只凭前端传来的 tenantId 决定数据归属。
