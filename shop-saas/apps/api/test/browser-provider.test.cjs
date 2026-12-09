const assert = require("node:assert/strict");
const { test } = require("node:test");
const { browserProvider } = require("../dist/browser-provider");

const origin = "https://browser-provider.example.invalid";
const lease = { id: "lease-1", tenantId: "tenant-1", shopId: "shop-1", expiresAt: new Date("2030-01-01T00:00:00Z") };
const unavailable = error => error.getStatus?.() === 503;

function configure(t, url = origin) {
  const values = { BROWSER_PROVIDER_ORIGIN: url, BROWSER_PROVIDER_TOKEN: "test-token" };
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

test("rejects an insecure provider origin", t => {
  configure(t, "http://browser-provider.example.invalid");
  assert.throws(browserProvider, unavailable);
});

test("uses fixed authenticated session endpoints for open and close", async t => {
  configure(t);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url.href, options]);
    return url.pathname.endsWith("/close")
      ? new Response(null, { status: 204 })
      : Response.json({ launchUrl: origin + "/launch/lease-1" });
  });
  const provider = browserProvider();
  assert.equal(await provider("open", lease), origin + "/launch/lease-1");
  assert.equal(await provider("close", lease), null);
  assert.deepEqual(calls.map(([url]) => url), [origin + "/api/session/open", origin + "/api/session/close"]);
  for (const [, options] of calls) {
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    assert.deepEqual(JSON.parse(options.body), {
      ...lease, expiresAt: lease.expiresAt.toISOString(), purpose: "DOUYIN_SHOP_AUTHORIZATION",
    });
  }
});

test("rejects a launch URL on a different origin", async t => {
  configure(t);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ launchUrl: "https://different.example.invalid/launch/lease-1" }));
  await assert.rejects(browserProvider()("open", lease), unavailable);
});

test("reports provider failures as unavailable", async t => {
  configure(t);
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 500 }));
  await assert.rejects(browserProvider()("close", lease), unavailable);
});
