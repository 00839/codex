import { BadRequestException, ConflictException, Controller, Headers, HttpCode, Post, Req, ServiceUnavailableException, type RawBodyRequest } from '@nestjs/common';
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, membership } from './auth';

type StripeList<T> = { data: T[]; has_more: boolean };
type HostedSession = { id: string; url: string | null; status?: string };
type Subscription = {
  id: string;
  status: string;
  metadata: { tenantId?: string };
  items: StripeList<{ price: { id: string }; current_period_end: number }>;
  latest_invoice: { status: string } | null;
};

const terminal = new Set(['canceled', 'incomplete_expired']);
const events = new Set([
  'checkout.session.completed', 'checkout.session.async_payment_succeeded',
  'invoice.paid', 'invoice.payment_failed',
  'customer.subscription.updated', 'customer.subscription.deleted',
]);

export function billingConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRO_PRICE_ID && process.env.STRIPE_WEBHOOK_SECRET);
}

function priceId() {
  if (!billingConfigured()) throw new ServiceUnavailableException('Subscription payments are unavailable');
  return process.env.STRIPE_PRO_PRICE_ID!;
}

async function stripe<T>(path: string, params: Record<string, string>, idempotencyKey?: string): Promise<T> {
  const data = new URLSearchParams(params);
  const response = await fetch('https://api.stripe.com/v1/' + path + (idempotencyKey ? '' : '?' + data), {
    method: idempotencyKey ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY,
      'Stripe-Version': '2025-08-27.basil',
      ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey, 'Content-Type': 'application/x-www-form-urlencoded' }),
    },
    ...(idempotencyKey && { body: data }),
    redirect: 'error',
    signal: AbortSignal.timeout(4500),
  }).catch(() => { throw new ServiceUnavailableException('Payment provider unavailable'); });
  if (!response.ok) throw new ServiceUnavailableException('Payment provider unavailable');
  return response.json() as Promise<T>;
}

function hostedUrl(value: string | null, domain: string) {
  try {
    const url = new URL(value ?? '');
    if (url.origin !== 'https://' + domain || url.username || url.password) throw new Error();
    return url.href;
  } catch {
    throw new ServiceUnavailableException('Payment provider returned an invalid session');
  }
}

function returnUrl() {
  return new URL('/login', process.env.APP_URL ?? 'http://localhost:3000').href;
}

function verifyEvent(signature: string, rawBody?: Buffer) {
  const fields = (signature ?? '').slice(0, 2048).split(',');
  const timestamp = fields.find(part => part.startsWith('t='))?.slice(2);
  if (!rawBody || !timestamp || !/^\d{1,12}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    throw new BadRequestException('Invalid Stripe signature');
  }
  const expected = createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET!)
    .update(timestamp + '.').update(rawBody).digest();
  const valid = fields.some(part => /^v1=[0-9a-f]{64}$/.test(part) &&
    timingSafeEqual(expected, Buffer.from(part.slice(3), 'hex')));
  if (!valid) throw new BadRequestException('Invalid Stripe signature');
  return JSON.parse(rawBody.toString('utf8')) as { type?: string; data?: { object?: { customer?: unknown } } };
}

function listSubscriptions(customer: string, expand = false) {
  return stripe<StripeList<Subscription>>('subscriptions', {
    customer, status: 'all', limit: '100', ...(expand && { 'expand[]': 'data.latest_invoice' }),
  });
}

@Controller('tenants/billing')
export class BillingController {
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @Post('checkout')
  async checkout(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(authorization, tenantId, ['OWNER']);
    const price = priceId();
    let tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { stripeCustomerId: true } });
    if (!tenant.stripeCustomerId) {
      const customer = await stripe<{ id: string }>('customers', { 'metadata[tenantId]': tenantId }, 'tenant-customer-' + tenantId);
      await db.tenant.updateMany({ where: { id: tenantId, stripeCustomerId: null }, data: { stripeCustomerId: customer.id } });
      tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { stripeCustomerId: true } });
    }
    const customer = tenant.stripeCustomerId!;
    return db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId} FOR UPDATE`;
      const sessions = await stripe<StripeList<HostedSession>>('checkout/sessions', { customer, limit: '1' });
      const last = sessions.data[0];
      if (last?.status === 'open' && last.url) return { url: hostedUrl(last.url, 'checkout.stripe.com') };
      const subscriptions = await listSubscriptions(customer);
      if (subscriptions.has_more || subscriptions.data.some(item => !terminal.has(item.status))) {
        throw new ConflictException('Manage the existing subscription first');
      }
      const session = await stripe<HostedSession>('checkout/sessions', {
        customer, mode: 'subscription', success_url: returnUrl(), cancel_url: returnUrl(),
        'line_items[0][price]': price, 'line_items[0][quantity]': '1',
        'subscription_data[metadata][tenantId]': tenantId,
      }, 'tenant-checkout-' + tenantId + '-' + (last?.id ?? 'first'));
      return { url: hostedUrl(session.url, 'checkout.stripe.com') };
    }, { timeout: 16000 });
  }

  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @Post('portal')
  async portal(@Headers('authorization') authorization: string, @Headers('x-tenant-id') tenantId: string) {
    await membership(authorization, tenantId, ['OWNER']);
    priceId();
    const { stripeCustomerId } = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { stripeCustomerId: true } });
    if (!stripeCustomerId) throw new ConflictException('No billing account');
    const session = await stripe<HostedSession>('billing_portal/sessions', { customer: stripeCustomerId, return_url: returnUrl() },
      'tenant-portal-' + tenantId + '-' + Math.floor(Date.now() / 60000));
    return { url: hostedUrl(session.url, 'billing.stripe.com') };
  }
}

@Controller('billing')
export class BillingWebhookController {
  @SkipThrottle()
  @Post('stripe/webhook')
  @HttpCode(200)
  async webhook(@Headers('stripe-signature') signature: string, @Req() request: RawBodyRequest<Request>) {
    const price = priceId();
    const event = verifyEvent(signature, request.rawBody);
    const customer = event.data?.object?.customer;
    if (!events.has(event.type ?? '') || typeof customer !== 'string' || !/^cus_[a-zA-Z0-9]+$/.test(customer)) {
      return { received: true };
    }
    await db.$transaction(async tx => {
      const [tenant] = await tx.$queryRaw<{ id: string; stripeSubscriptionId: string | null; stripePaidUntil: Date | null }[]>`
        SELECT id, "stripeSubscriptionId", "stripePaidUntil" FROM "Tenant" WHERE "stripeCustomerId" = ${customer} FOR UPDATE
      `;
      if (!tenant) return;
      const subscriptions = await listSubscriptions(customer, true);
      if (subscriptions.has_more) throw new ServiceUnavailableException('Subscription history too large to reconcile');
      let subscriptionId: string | null = null;
      let paidUntil: Date | null = null;

      for (const subscription of subscriptions.data) {
        if (subscription.metadata?.tenantId !== tenant.id || !['active', 'past_due', 'unpaid'].includes(subscription.status)) continue;
        const item = subscription.items.data.find(line => line.price.id === price);
        if (!item) continue;
        const expiry = subscription.status === 'active' && subscription.latest_invoice?.status === 'paid' &&
          Number.isSafeInteger(item.current_period_end) ? new Date(item.current_period_end * 1000)
          : subscription.id === tenant.stripeSubscriptionId ? tenant.stripePaidUntil : null;
        if (expiry && Number.isFinite(expiry.getTime()) && (!paidUntil || expiry > paidUntil)) {
          subscriptionId = subscription.id;
          paidUntil = expiry;
        }
      }
      if (tenant.stripeSubscriptionId === subscriptionId && tenant.stripePaidUntil?.getTime() === paidUntil?.getTime()) return;
      await tx.tenant.update({ where: { id: tenant.id }, data: { stripeSubscriptionId: subscriptionId, stripePaidUntil: paidUntil } });
      await tx.auditLog.create({
        data: { tenantId: tenant.id, action: 'STRIPE_SUBSCRIPTION_RECONCILED', entity: 'Tenant', entityId: tenant.id, metadata: { subscriptionId, expiresAt: paidUntil?.toISOString() ?? null } },
      });
    }, { timeout: 10000 });
    return { received: true };
  }
}
