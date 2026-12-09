# 抖音达人智能拓客 SaaS

云端多租户工作台和 Windows 设备接入。Web 使用 Next.js，API 使用 NestJS，数据库使用 PostgreSQL。

## 工作台入口

商家可以公开注册企业，验证邮箱后登录工作台。企业所有者可管理成员角色和移除成员。所有者及管理员可生成受邀邮箱专用链接、添加店铺、改名和归档。平台商家目录仅对部署时配置且已验证邮箱的平台账号开放。

工作台还支持达人和关键词维护、话术草稿审批、人工审核任务与结果回写。平台管理员可以分配免费版或带到期时间的专业版。

## 集成配置

- 邮箱验证依赖 `VERIFICATION_MAIL_WEBHOOK` 和 `VERIFICATION_MAIL_KEY`。企业邀请由管理员复制链接转发，受邀人使用匹配的已验证邮箱接受。
- 平台后台通过 `PLATFORM_ADMIN_EMAILS` 配置授权邮箱。
- 店铺达人导入使用商家本机浏览器。[浏览器执行与结果回写](docs/local-browser.md)
- Windows 节点支持设备注册、心跳和吊销。[Windows 设备接入](apps/desktop-agent/README.md)

商家在本机登录抖店并提交选定结果。Windows 客户端可领取分配到对应店铺和账号的审核任务，并回写操作人提交的结果。订阅与续费通过可选的 Stripe Checkout 和账单门户接入。消息发送默认关闭。

本地运行和验证步骤见[开发文档](docs/development.md)。云主机的容器部署配置见[部署文档](docs/deployment.md)。
