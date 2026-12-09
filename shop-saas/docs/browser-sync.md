# 抖店授权与同步

商家管理员通过店铺页发起授权。API 用租户和店铺复合键检查权限，保存时限为 15 分钟的会话。授权窗口只来自配置的 HTTPS 提供方，并由商家亲自完成登录与验证。

## 提供方接口

通过 `BROWSER_PROVIDER_ORIGIN` 与 `BROWSER_PROVIDER_TOKEN` 配置已审核的提供方。API 对固定路径 `/api/session/open` 与 `/api/session/close` 发送带 Bearer 凭据的 POST 请求。请求携带 `id`、`tenantId`、`shopId`、`expiresAt` 和 `purpose`。`open` 返回同源的 `launchUrl`，`close` 可返回 204。

提供方须为每个会话建立独立的浏览器环境，以租户、店铺、会话 ID 实现幂等和隔离，执行服务端过期与关停。启动链接须有短期访问控制。网络层须限制导航、重定向和子资源访问至平台批准的站点，并禁止访问内网与元数据服务。应停在需要验证码、多因素验证或平台限制的页面，由商家或平台按要求处理。这个仓库目前只有调用方，部署授权浏览器还需提供方实现。

## 同步任务

商品及订单任务保存在 PostgreSQL 中。未接通获准连接器时，任务状态为 `PAUSED`，并显示暂停原因。旧 BullMQ worker 拒绝缺少可验证平台授权的任务，已经移除按任务 URL 启动浏览器的代码。正式接入依赖抖店开放平台或其他书面批准的访问方式，以及可验证的店铺授权和任务执行器。

## 本地接口测试

构建 API 后，在工作区运行 `pnpm --filter @shop-saas/api test:browser-provider`。测试使用模拟提供方，覆盖固定端点、请求认证、同源启动链接和提供方错误。

## 商品管理页面解析

商品解析器接收只读的可见单元格文本。首批字段有商品 ID、可见标题及截断标记、售卖状态、人民币价格区间、总库存、总销量和质量分。运行 `pnpm --filter @shop-saas/browser-worker exec tsc` 后，可在 worker 目录运行 `node --test test/product-list.test.cjs`。测试使用脱敏样例。实际页面的 DOM 定位、权限校验及同步入库需要在获准环境验证。
