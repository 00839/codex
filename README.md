# 抖音达人智能拓客 SaaS

云端多租户工作台 + Windows 桌面执行节点。

## 第一版

Next.js Web、NestJS API、PostgreSQL、Redis/BullMQ、Electron 客户端。

公开注册、租户隔离、设备管理、关键词、达人管理、话术审核、任务与审计。

## 安全边界

仅接入官方批准的授权能力。未经授权的数据采集与批量陌生私信不在实现范围内。消息发送默认关闭，需验证授权及人工审核。禁止上传浏览器 Cookie 和账号密码。密钥仅存服务端。

## 平台管理

在 API 服务端将 `PLATFORM_ADMIN_USER_ID` 设为已验证邮箱的用户 ID，重启 API 后访问 `/platform` 查看商户与成员数量。留空会关闭平台管理访问。智能体安装与使用见 [平台智能体员工](docs/platform-employees.md)。部署数据库时执行 `pnpm --filter @saas/database exec prisma migrate deploy`。
