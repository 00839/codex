# 本机浏览器任务

在已登记的 Windows 电脑上，使用独立浏览器配置目录打开 Edge 或 Chrome，由操作员在浏览器中登录抖音网页。浏览器调试端口只用于该电脑本机。以下为 Edge 示例，使用 Windows 已安装的 Edge 路径启动。

```powershell
$profilePath = Join-Path $env:LOCALAPPDATA 'MerchantWorkbenchBrowser'
& "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 "--user-data-dir=$profilePath"
```

在浏览器中打开一个抖音达人主页（网址路径以 `/user/` 开头），并保持浏览器运行。执行电脑需要 Node.js 22 或更新版本。在工作台登记电脑后，在另一 PowerShell 窗口启动执行客户端，并输入该电脑登记时得到的设备令牌。将域名和设备 ID 替换为实际配置。

```powershell
.\apps\windows-device\browser-tasks.ps1 -ApiUrl https://saas.example.com/api -DeviceId ci123
```

企业工作台的「本机浏览器任务」可选择本企业设备和执行时间，留空为立即排队。时间按工作台所在电脑的本地时区填写。设备每 15 秒检查任务，离线时任务留在队列。任务到期后，客户端读取唯一打开的抖音达人主页，回传昵称、主页地区和粉丝数，或记录失败原因。粉丝数保留页面上的显示格式；未展示的地区或粉丝数标为「未显示」。主页地区取页面标出的「地区」或「所在地」。任务列表每 15 秒刷新。

可安排单次任务，或勾选每 24 小时重复。重复任务在结果回传后生成下一次排程，错过的时段会跳过。取消排队中的任务可结束该组重复排程。Windows 客户端只访问本机调试端口，抖音登录在浏览器中完成。
