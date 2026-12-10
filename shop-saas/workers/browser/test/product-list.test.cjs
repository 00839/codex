const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parseVisibleProduct } = require("../dist/product-list");

const row = {
  information: "示例家居\n清洁用品...\nID： 9007199254740993123\n现货模式\n预览 | 复制链接",
  price: "¥ 79.80 ～ ￥219.80\n建议改价",
  inventory: "19,992\n部分SKU售罄",
  sales: "4 | 暂无评价\n提升销量",
  quality: "70分\n影响商品转化",
  listing: "2026/10/05\n15:55:23\n售卖中",
};

test("reads visible cells without rounding IDs or treating action labels as values", () => {
  assert.deepEqual(parseVisibleProduct(row), {
    externalId: "9007199254740993123",
    title: "示例家居清洁用品...",
    titleTruncated: true,
    status: "售卖中",
    priceCny: { min: "79.80", max: "219.80" },
    inventory: 19992,
    sales: 4,
    qualityScore: 70,
  });
});

test("supports a single price, zero sales, and unknown optional fields", () => {
  const product = parseVisibleProduct({
    ...row, price: "¥138.00", sales: "0｜暂无评价", quality: "—", inventory: "", listing: "下架",
  });
  assert.deepEqual(product.priceCny, { min: "138.00", max: "138.00" });
  assert.equal(product.sales, 0);
  assert.equal(product.qualityScore, null);
  assert.equal(product.inventory, null);
  assert.equal(product.status, null);
});

test("skips rows without an explicit product ID and title", () => {
  assert.equal(parseVisibleProduct({ ...row, information: "暂无商品" }), null);
  assert.equal(parseVisibleProduct({ ...row, information: "ID: 12345" }), null);
});
