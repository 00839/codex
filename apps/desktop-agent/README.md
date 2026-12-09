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

## 本机浏览器审核任务

在工作台的“话术与审核任务”登记每台 Windows 电脑，并将各自的设备凭据交给对应操作员。新建审核任务时可指定电脑、店铺和浏览器账号标记。操作员在本机浏览器中确认相应账号和店铺，再审核并输入结果。

```powershell
.\review-agent.ps1 -ApiRoot https://api.example.com/api
```

客户端每次只领取一个任务。默认保留 30 分钟，超时后该设备可重新领取。同一次提交可以安全重试。设备被撤销后，未完成的任务退回工作台。抖店会话和登录凭据保存在各自的浏览器配置文件。

### 多账号浏览器配置

用 PowerShell 7 运行脚本。可在每台执行电脑上保存账号标记到 Chrome 或 Edge 配置文件的映射，任务领取后会用对应的配置文件打开抖店。配置值可在该浏览器的版本信息页核对。

```json
{
  "运营一组": { "browser": "Chrome", "profile": "Default" },
  "运营二组": { "browser": "Edge", "profile": "Profile 1" }
}
```

```powershell
.eview-agent.ps1 -ApiRoot https://api.example.com/api -ProfileMapPath .rowser-profiles.json
```

映射保存在电脑本地。工作台的任务账号标记必须与映射键一致。操作员仍需核对已登录的店铺再完成审核。
