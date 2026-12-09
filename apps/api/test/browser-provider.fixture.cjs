const assert = require('node:assert/strict');

const origin = 'https://browser-provider.example.test';
process.env.BROWSER_PROVIDER_ORIGIN = origin;
process.env.BROWSER_PROVIDER_TOKEN = 'workbench-integration-only';
const sessions = new Map();
const fetchOriginal = globalThis.fetch;

globalThis.fetch = (resource, init) => {
  const url = new URL(resource);
  if (url.origin !== origin) return fetchOriginal(resource, init);
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer workbench-integration-only');
  assert.equal(init.redirect, 'error');
  const session = JSON.parse(init.body);
  assert.equal(session.resource, 'CREATORS');
  assert.equal(session.purpose, 'DOUYIN_SHOP_AUTHORIZATION');

  if (url.pathname === '/api/session/open') {
    sessions.set(session.id, session);
    return Response.json({ launchUrl: origin + '/authorize/' + session.id });
  }
  if (url.pathname === '/api/session/sync') {
    const saved = sessions.get(session.id);
    if (!saved || saved.tenantId !== session.tenantId || saved.shopId !== session.shopId) {
      return new Response(null, { status: 403 });
    }
    return Response.json({
      authorized: true,
      sessionId: saved.id,
      tenantId: saved.tenantId,
      shopId: saved.shopId,
      creators: [{ platformUserId: 'from-provider-1', nickname: 'Synced creator' }],
    });
  }
  throw new Error('Unknown test provider route');
};

require("./billing.fixture.cjs");
