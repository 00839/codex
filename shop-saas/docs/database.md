# PostgreSQL 与租户隔离

首次部署对空的数据库运行 Prisma 迁移。第一阶段草稿的原始 `0001` 在表创建前启用 RLS，无法在空库完成。修正后的 `0001` 创建 schema，`0002` 启用强制 RLS。若曾使用第一阶段的 `db push` 或手动建表，请先根据实际 schema 制定基线迁移，再部署到已有数据库。

迁移使用表所有者。用独立的 `shop_app` 登录角色运行 API，并由所有者执行 `packages/database/runtime-role.sql` 授权。API 在启动时拒绝超级用户、可绕过 RLS 的角色和表所有者。运行角色的数据库凭据由服务端保管。

账户发现只查询当前用户的成员关系。商家操作在单个 PostgreSQL 事务内设置 `app.user_id` 和 `app.tenant_id`，查验成员身份和角色后再执行业务写入。店铺子表用 `(tenantId, shopId)` 外键约束店铺归属。运行角色供受信任的 API 使用。API 在设置租户上下文后负责成员身份检查。

在独立的验证数据库，用具有建表和切换角色权限的管理连接运行 `packages/database/tests/tenant-isolation.sql`。测试会回滚创建的商家数据。
