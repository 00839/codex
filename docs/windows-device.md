# Windows 设备接入

企业所有者或管理员通过 `POST /api/devices` 登记设备。请求使用登录访问令牌和 `x-tenant-id`，正文为 `{"name":"运营电脑-01"}`。记录响应中的设备 ID 和首次返回的设备令牌。

在 Windows PowerShell 中启动心跳，将示例域名替换为部署环境的 API 域名。客户端启动后会提示输入该设备的令牌。

```powershell
.\apps\windows-device\heartbeat.ps1 -ApiUrl https://saas.example.com/api -DeviceId <设备ID>
```

可用 `-Once` 验证单次心跳。每个设备独立登记。撤销设备使用 `POST /api/devices/{id}/revoke`，请求使用企业管理员身份和企业 ID。当前脚本提供设备心跳，可用于逐台验证设备连接。
