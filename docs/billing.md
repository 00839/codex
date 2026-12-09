# 专业版订阅与续费

Stripe 帐户中创建一个专业版循环价格并启用账单门户。API 服务需要 `STRIPE_SECRET_KEY`、`STRIPE_PRO_PRICE_ID` 和 `STRIPE_WEBHOOK_SECRET`。先用测试模式验证，再为生产配置对应的密钥、价格及签名密钥。

将 Stripe Webhook 配置为 API 的 `POST /api/billing/stripe/webhook`，开启以下事件。

- `checkout.session.completed`、`checkout.session.async_payment_succeeded`
- `invoice.paid`、`invoice.payment_failed`
- `customer.subscription.updated`、`customer.subscription.deleted`

企业所有者可在店铺管理进入 Stripe 托管收银台和账单门户。API 从服务端价格创建结账会话。签名事件仅触发对 Stripe 最新状态的核对，同一事件重复送达不会重复延长套餐。专业版的有效期取有效手工套餐与已支付订阅中最晚的日期。工作台会根据 Webhook 同步结果更新套餐。

[Stripe Checkout](https://docs.stripe.com/payments/existing-customers) · [Stripe 订阅账期字段](https://docs.stripe.com/changelog/basil/2025-03-31/deprecate-subscription-current-period-start-and-end)
