# 平台智能体员工

仅配置为 `PLATFORM_ADMIN_USER_ID` 且邮箱已验证的用户可以在 `/platform` 单击商户，进入智能体控制台。任务、设备和审计记录均使用所选商户的范围。

## 本地启动

安装 Node.js 22、pnpm 9.15 和 Docker。在仓库根目录运行：

```powershell
docker compose up -d postgres
pnpm install --no-frozen-lockfile
$env:DATABASE_URL = 'postgresql://saas:saas_dev_password@localhost:5432/creator_saas?schema=public'
$env:JWT_ACCESS_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
pnpm --filter @saas/database exec prisma migrate deploy
pnpm db:generate
pnpm dev
```

使用现有注册及邮箱验证流程创建账号。邮件验证使用服务端的 `VERIFICATION_MAIL_WEBHOOK` 和 `VERIFICATION_MAIL_KEY` 配置。完成验证后，将该账号的用户 ID 写入启动 API 的 PowerShell 会话中的 `$env:PLATFORM_ADMIN_USER_ID`，并在同一会话重启 `pnpm dev`。打开 [平台控制台](http://localhost:3000/platform)。功能复用现有数据库结构。

## 云端和 Windows 浏览器

在控制台分别注册云端和 Windows 设备。每个执行器需要 Node.js 22，并与经过授权的 Chrome 或 Edge 实例部署在同一主机。使用独立浏览器配置目录，CDP 调试端口只监听回环地址。云端使用自管浏览器主机，执行器连接同一个应用 API 并轮询分配给该设备的任务。

将控制台一次性显示的设备凭据注入执行器进程的 `EMPLOYEE_DEVICE_TOKEN` 环境变量。然后在该设备上运行：

```powershell
node apps/windows-device/employee-worker.mjs https://your-app.example/api DEVICE_ID 9222
```

本机联调可使用 `http://localhost:4000/api`。默认读取已打开且匹配目标的授权页面。已确认平台允许自动导航时，可在命令末尾加 `--navigate`，由执行器打开并关闭单个任务页面。遇到验证、重定向至其它页面或无可用数据时，执行器会回写失败。控制台可以撤销设备凭据，并取消该设备尚未完成的读取任务。

抖音搜索按关键词处理页面中的可见达人链接，每次最多返回 20 个去重结果。显式授权后，可在同一设备自动调度前 3 个结果的资料读取，也可以把单个资料任务交给另一个设备。资料回写包括昵称、粉丝量及按粉丝规模计算的 0–100 分规则评分。调度时间以控制台浏览器的本地时区输入。

## 微信好友申请及跟进

录入客户内部编号、已有授权记录编号、单条草稿和执行时间。审核人到期后逐条核实当前授权与拒绝联系情况，再确认。管理员在授权的微信客户端手工核对并完成操作，回到控制台记录结果。对同一商户内的同一客户编号，系统限制并行任务、重复好友申请与 24 小时内重复跟进。记录拒绝联系后，系统阻止该客户编号的后续任务。授权记录编号由管理员核验，当前版本未连接外部 CRM。

审计记录包括任务创建、领取、结果回写、人工决策和设备撤销。任务表保存审核需要的草稿和最小读取结果。设备接口只领取抖音读取任务。当前版本没有个人信息导出、分享、自动发送或平台第三方账号登录接口。
