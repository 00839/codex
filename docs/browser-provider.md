# 云浏览器授权服务

企业所有者和管理员可以为企业下的有效店铺申请 15 分钟授权会话。管理员在新窗口完成抖店授权后，用同一个会话触发达人同步。服务商必须为每个会话隔离浏览器状态，验证商家已授权当前店铺和达人读取范围，并在会话到期后关闭访问。

配置 `BROWSER_PROVIDER_ORIGIN` 和 `BROWSER_PROVIDER_TOKEN`。服务商需提供两个 HTTPS 端点，并校验传入的 Bearer 凭据。

| 端点 | 请求字段 | 响应字段 |
| --- | --- | --- |
| `POST /api/session/open` | `id`、`tenantId`、`shopId`、`expiresAt`、`purpose`、`resource` | 同源的 `launchUrl` |
| `POST /api/session/sync` | 同一组会话字段 | `authorized: true`、`sessionId`、`tenantId`、`shopId`、`creators` |

`purpose` 为 `DOUYIN_SHOP_AUTHORIZATION`，`resource` 为 `CREATORS`。`creators` 最多包含 100 条，每条提供 `platformUserId` 和 `nickname`。SaaS 按企业和平台 ID 去重，保留已有记录并记录同步审计。未授权或授权失效时，服务商返回 403。

集成测试使用模拟服务商。真实联调需要服务商、受批准的读取权限和商家授权。抖店官方 API 的授权、取令牌和刷新流程仍待对接：[抖店开放平台授权介绍](https://op.jinritemai.com/docs/guide-docs/133)。
