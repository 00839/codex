const assert = require('node:assert/strict');

process.env.STRIPE_SECRET_KEY = 'stripe-fixture-key';
process.env.STRIPE_PRO_PRICE_ID = 'price_test_pro';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_workbench_fixture';

const originalFetch = globalThis.fetch;
let customerTenant;
let reconciliation = 0;
const now = Math.floor(Date.now() / 1000);

globalThis.fetch = async (resource, init) => {
  const url = new URL(resource);
  if (url.origin !== 'https://api.stripe.com') return originalFetch(resource, init);
  assert.equal(init.headers.Authorization, 'Bearer stripe-fixture-key');
  assert.equal(init.headers['Stripe-Version'], '2025-08-27.basil');
  if (url.pathname === '/v1/customers') {
    customerTenant = init.body.get('metadata[tenantId]');
    return Response.json({ id: 'cus_Test1' });
  }
  if (url.pathname === '/v1/checkout/sessions' && init.method === 'GET') {
    return Response.json({ data: [], has_more: false });
  }
  if (url.pathname === '/v1/checkout/sessions' && init.method === 'POST') {
    assert.equal(init.body.get('mode'), 'subscription');
    assert.equal(init.body.get('customer'), 'cus_Test1');
    assert.equal(init.body.get('line_items[0][price]'), 'price_test_pro');
    assert.equal(init.body.get('subscription_data[metadata][tenantId]'), customerTenant);
    return Response.json({ id: 'cs_Test1', url: 'https://checkout.stripe.com/c/pay/test' });
  }
  if (url.pathname === '/v1/billing_portal/sessions') {
    assert.equal(init.body.get('customer'), 'cus_Test1');
    return Response.json({ id: 'bps_Test1', url: 'https://billing.stripe.com/p/session/test' });
  }
  if (url.pathname === '/v1/subscriptions') {
    assert.equal(url.searchParams.get('customer'), 'cus_Test1');
    if (!url.searchParams.get('expand[]')) return Response.json({ data: [], has_more: false });
    reconciliation++;
    return Response.json({
      has_more: false,
      data: [{
        id: 'sub_Test1',
        status: reconciliation === 4 ? 'canceled' : 'active',
        metadata: { tenantId: customerTenant },
        items: { data: [{ price: { id: 'price_test_pro' }, current_period_end: now + (reconciliation >= 3 ? 172800 : 86400) }], has_more: false },
        latest_invoice: { status: 'paid' },
      }],
    });
  }
  throw new Error('Unexpected test Stripe route: ' + url.pathname);
};
