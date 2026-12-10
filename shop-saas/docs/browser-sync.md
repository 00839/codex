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

## 导入已采集的商品

完成数据库迁移后，重新执行 `packages/database/runtime-role.sql`，为运行角色授予商品写入权限。打开商家工作空间，选择清单对应的店铺并导入完整的在售商品 JSON。当前每份清单支持 1 至 100 件。文件总数与记录数须一致，商品 ID 须唯一。按店铺和商品 ID 更新或创建商品，导入成功后在任务中心显示记录。未出现在清单中的商品会保留。

## 本机浏览器定时导入

本机执行器适用于有权访问相应商品页、且平台允许自动读取的店铺。它使用商家手动登录后的独立浏览器配置。登录资料留在本机，工作台仅接收商品清单或失败状态。平台提示登录或验证时，商家应使用 `--login` 重新完成验证。

1. 按 README 启动数据库、API 和 Web。API 进程额外设置 `LOCAL_WORKSPACE_OWNER` 为本机工作空间的已验证账户邮箱。Web 开发进程用 `pnpm dev:web --hostname 127.0.0.1` 启动。访问 http://127.0.0.1:3000。
2. 已有本机工作空间时，访问 http://127.0.0.1:4000/api/auth/me 查看 `memberships[].tenant.id`，再访问 `/api/workspaces/<tenantId>` 查看 `shops[].id`。新数据库可以用下面的示例创建本机账号、工作空间和店铺。
3. 将 `browser-import.example.json` 复制为 `browser-import.local.json`。填写工作空间 ID、店铺 ID、浏览器中的店铺名称和抖店商品页实际 URL。调整每页数量，使「售卖中」列表的全部商品都在同一页可见。当前支持 1 至 100 件。页面打开后必须直接保留该筛选。
4. 示例中的 CSS 定位器仅作格式参考。用浏览器开发者工具核实店铺名称、当前筛选、总数和商品行的位置。每个字段定位器都相对单行查找唯一可见的单元格。核实无误后，依次执行 README 中的登录、单次试跑和定时启动命令。
5. 定时执行器启动后立即尝试一次，每次结束后等待配置的分钟数再执行，范围为 5 至 1440 分钟。同一进程串行执行。使用 Ctrl+C 停止。需要多个店铺时，每个店铺使用各自的配置和浏览器资料目录。非默认 API 端口或 Web 来源需要在执行器进程中设置与 API 相同的 `PORT` 或 `WEB_ORIGIN`。

仅在全新的本机开发数据库中，以数据库所有者在迁移后执行以下初始化语句。将示例邮箱填入 API 的 `LOCAL_WORKSPACE_OWNER`。浏览器配置中的 `expectedShop` 要填写实际页面显示的店铺名称。

```sql
BEGIN;
SELECT set_config('app.tenant_id', 'local-merchant', true);
INSERT INTO "User" (id, email, "passwordHash", "verifiedAt")
VALUES ('local-owner', 'operator@example.test', '', now());
INSERT INTO "Tenant" (id, slug, name)
VALUES ('local-merchant', 'local-merchant', '本机商家');
INSERT INTO "TenantMember" (id, "tenantId", "userId", role)
VALUES ('local-owner-membership', 'local-merchant', 'local-owner', 'OWNER');
INSERT INTO "Shop" (id, "tenantId", name, "updatedAt")
VALUES ('local-shop', 'local-merchant', '本机抖店', now());
COMMIT;
```

采集会核对页面域名、店铺名称、筛选状态、商品总数和可见行数。出现缺失字段、重复商品 ID 或列表分页时，本次采集失败。成功和失败都可在「数据同步中心」查看，定位问题时请查看本机执行终端。已有商品按店铺和商品 ID 更新，清单缺少的旧商品继续保留。

### 本机采集测试

```sh
pnpm --filter @shop-saas/browser-worker exec playwright install chromium
pnpm --filter @shop-saas/browser-worker exec tsc
pnpm --filter @shop-saas/browser-worker exec node --test test/product-list.test.cjs test/local-collection.test.cjs
```

浏览器测试使用本地构造的商品页，覆盖可见字段、店铺匹配和清单完整性。
