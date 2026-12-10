const assert = require("node:assert/strict");
const { test } = require("node:test");
const { chromium } = require("playwright");
const { collectProducts } = require("../dist/local-collection");

const selectors = {
  shop: "#shop", total: "#total", filter: "#filter", rows: "tbody tr",
  information: ".info", price: ".price", inventory: ".inventory", sales: ".sales",
  quality: ".quality", listing: ".listing",
};

test("reads a complete visible list and rejects wrong stores, hidden fields and partial pages", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.route("https://fxg.jinritemai.com/**", route => route.fulfill({
      contentType: "text/html",
      body: `<meta charset="utf-8">
        <div id="shop">样例店铺</div><div id="filter">售卖中</div><div id="total">共 1 条</div>
        <table><tbody><tr>
          <td class="info">测试商品<br>ID：9007199254740993123</td>
          <td class="price">¥19.90</td><td class="inventory">12</td><td class="sales">4</td>
          <td class="quality">70分</td><td class="listing">2026/10/05<br>15:55:23<br>售卖中</td>
        </tr></tbody></table>`,
    }));
    await page.goto("https://fxg.jinritemai.com/fixture");
    const manifest = await collectProducts(page, selectors, "样例店铺");
    assert.equal(manifest.reportedCount, 1);
    assert.equal(manifest.products[0].externalId, "9007199254740993123");
    assert.equal(manifest.products[0].listedAt, "2026/10/05 15:55:23");
    await assert.rejects(collectProducts(page, selectors, "另一家店铺"), /不一致/);
    await page.locator(".sales").evaluate(cell => { cell.style.visibility = "hidden"; });
    await assert.rejects(collectProducts(page, selectors, "样例店铺"), /缺失字段/);
    await page.locator("#total").evaluate(total => { total.textContent = "共 2 条"; });
    await assert.rejects(collectProducts(page, selectors, "样例店铺"), /可见行数/);
  } finally {
    await browser.close();
  }
});
