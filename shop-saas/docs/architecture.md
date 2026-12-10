# 系统架构

- web：用户交互与演示数据展示。
- api：认证、租户上下文、业务服务与授权检查。
- browser worker：独立后台任务进程，不在 Web 请求线程启动浏览器。
- official API worker：未来接入经批准的抖店开放平台 API 与 webhook。
- PostgreSQL：业务持久化；Redis/BullMQ：异步任务。

## 多租户原则
1. 每个业务实体显式保存 tenantId 与 shopId（适用时）。
2. tenantId 必须由服务端认证上下文确定，不信任客户端传入值。
3. 所有读写都执行租户范围检查；数据库层再使用 RLS 防御纵深。
4. 跨租户 IDOR 测试作为发布阻断项。
5. Token/密钥仅服务端加密保存，绝不发送给浏览器端。

开发期 Docker Compose；生产期建议托管 PostgreSQL/Redis、独立 Web/API/Worker 容器、对象存储、密钥管理、集中日志、监控和备份。
