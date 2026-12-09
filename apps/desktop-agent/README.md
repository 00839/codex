# Desktop Agent (Windows)

Reserved for the signed Windows desktop execution client. Initial release contract:
- Device enrollment via one-time pairing code.
- Short-lived scoped device tokens; rotate and revoke server-side.
- Heartbeats and task leases with idempotency keys.
- No upload of Douyin passwords, browser cookies, or OAuth secrets.
- Only execute data access tasks supported by the tenant's approved official scopes.

Desktop packaging and enrollment API are not implemented yet.

## Windows 设备接入

企业所有者或管理员通过 `POST /api/tenants/devices` 登记设备，请求携带企业 ID 和登录令牌。响应的 `credential` 只在登记时返回。每台电脑使用自己的凭据。

```powershell
.\heartbeat.ps1 -ApiRoot https://api.example.com/api -Once
```

移除 `-Once` 后脚本持续发送心跳。管理员可以在 `POST /api/tenants/devices/:id/revoke` 吊销设备凭据。当前脚本负责登记后的设备在线状态，多账号任务执行和结果回写尚未接入。
