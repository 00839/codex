# 云浏览器授权服务

企业所有者和管理员可以在自己的归档前店铺中申请授权会话。API 将会话 ID、企业 ID、店铺 ID、15 分钟有效期和用途 `DOUYIN_SHOP_AUTHORIZATION` 发送给配置的服务商。服务商需在 HTTPS 的 `POST /api/session/open` 端点验证 Bearer 凭据，为会话隔离浏览器状态，并返回同源的 `launchUrl`。授权链接由管理员在新窗口打开，应用数据库只保存审计事件和会话 ID。

联调需要配置 `BROWSER_PROVIDER_ORIGIN` 和 `BROWSER_PROVIDER_TOKEN`，以及有权授权的抖店账号。服务商需确保链接到期后失效，限制每个会话只能操作授权店铺，并提供可验证的授权结果。当前入口负责开启授权会话。授权结果回写、同步任务和抖店官方 API 接入仍待实现。
