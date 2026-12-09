# 架构与阶段边界

浏览器访问 Next.js 工作台，NestJS 提供认证及租户业务 API。PostgreSQL 保存账号、工作空间、店铺、任务与将来的商品订单数据。Redis/BullMQ 将来承载经授权的同步任务；Playwright Worker 独立运行，不在网页请求期间启动。

注册事务创建用户、租户和 OWNER 关系。登录签发 7 天 HttpOnly 会话 Cookie。业务接口从签名 Cookie 取得 tenantId，检查用户成员关系，并以 tenantId 过滤读写。每家店铺具有唯一 shopId，所有店铺业务记录同时携带 tenantId 与 shopId。

第一阶段尚不包含真实店铺授权、员工邀请、平台管理后台、收费、生产安全加固或在线部署。网页驾驶舱是演示视图；后续真实 API 接入时应替换为明确的连接状态与真实数据查询。
