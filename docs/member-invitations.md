# 企业邀请与成员管理

此分支新增以下接口：

- `GET /api/tenants/invitations`：OWNER/ADMIN 查看邀请清单。
- `POST /api/tenants/invitations`：OWNER 可以邀请 ADMIN/MANAGER/MEMBER；ADMIN 只能邀请 MANAGER/MEMBER。
- `POST /api/tenants/invitations/revoke`：撤销尚未接受的邀请。
- `POST /api/auth/accept-invitation`：已验证邮箱的本人使用登录令牌接受一次性邀请。
- `GET /api/tenants/members`、`POST /api/tenants/members/role`、`POST /api/tenants/members/remove`：管理企业成员。

邀请邮件通过 `VERIFICATION_MAIL_WEBHOOK` 和 `VERIFICATION_MAIL_KEY` 发往用户已配置的邮件服务。它接收 JSON `{type:'tenant-invitation',email,invitationUrl,expiresAt}` 并负责实际投递。未配置邮件服务时拒绝发放邀请；不向公开 API 响应暴露令牌。

成员管理页面 /members 目前要求手动填入短时登录令牌和企业 ID。这是开发版临时 UI，不是生产级登录会话管理。正式对外部署需要实现 HttpOnly Cookie 会话、CSRF 保护、退出撤销、域名 HTTPS 和企业切换。邀请接受页暂未自动从邮件链接读取令牌，以避免泄漏查询参数。

多实例部署须将限流存储由内存换成 Redis。正式生产环境必须配置独立邮件服务、审批官方开放平台授权和相关平台规则，默认不启用批量消息发送或未经授权的浏览器抓取。
