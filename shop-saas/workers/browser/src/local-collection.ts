import type { Page } from "playwright";
import { parseVisibleProduct, type VisibleProductRow } from "./product-list";

const fields = ["information", "price", "inventory", "sales", "quality", "listing"] as const;
export type Selectors = Record<(typeof fields)[number] | "rows" | "shop" | "total" | "filter", string>;

export const browserHost = "fxg.jinritemai.com";

export async function collectProducts(page: Page, selectors: Selectors, expectedShop: string) {
  const url = new URL(page.url());
  if (url.protocol !== "https:" || url.host !== browserHost) throw new Error("请在本机浏览器中完成抖店登录");

  const read = (selector: string) => page.locator(selector).filter({ visible: true }).innerText({ timeout: 5000 });
  const shop = (await read(selectors.shop)).trim();
  const filter = (await read(selectors.filter)).trim();
  if (shop !== expectedShop || filter !== "售卖中") throw new Error("当前店铺或商品筛选与配置不一致");

  const totalText = (await read(selectors.total)).trim();
  const match = /^(?:共\s*)?(\d+)\s*(?:条|件|个)?$/.exec(totalText);
  const reportedCount = Number(match?.[1]);
  const rows = page.locator(selectors.rows).filter({ visible: true });
  if (!Number.isInteger(reportedCount) || reportedCount < 1 || reportedCount > 100 || await rows.count() !== reportedCount) {
    throw new Error("可见行数须与列表总数一致，每份清单支持 1 至 100 件商品");
  }

  // Read the row set in one browser evaluation so pagination cannot mix snapshots.
  const snapshots = await rows.evaluateAll((elements, columns) => elements.map(element =>
    Object.fromEntries(Object.entries(columns).map(([field, selector]) => {
      const cells = Array.from(element.querySelectorAll(selector))
        .filter(cell => cell instanceof HTMLElement && cell.getClientRects().length > 0 &&
          getComputedStyle(cell).visibility === "visible");
      return [field, cells.length === 1 ? (cells[0] as HTMLElement).innerText : ""];
    })),
  ), Object.fromEntries(fields.map(field => [field, selectors[field]])));

  if (snapshots.length !== reportedCount || (await read(selectors.shop)).trim() !== shop ||
      (await read(selectors.filter)).trim() !== filter || (await read(selectors.total)).trim() !== totalText ||
      page.url() !== url.href) {
    throw new Error("采集期间商品列表发生变化");
  }

  const ids = new Set<string>();
  const products = snapshots.map(snapshot => {
    const row = snapshot as VisibleProductRow;
    const product = parseVisibleProduct(row);
    const listedAt = row.listing.match(/\b(\d{4}\/\d{2}\/\d{2})\s+(\d{2}:\d{2}:\d{2})\b/);
    if (!product || product.status !== filter || !product.priceCny || product.inventory === null ||
        product.sales === null || !row.quality.trim() || !listedAt || ids.has(product.externalId)) {
      throw new Error("商品列表包含缺失字段、重复 ID 或不匹配的售卖状态");
    }
    ids.add(product.externalId);
    return {
      ...product,
      qualityLabel: row.quality.split(/\r?\n/).find(line => line.trim())!.trim(),
      listedAt: listedAt[1] + " " + listedAt[2],
    };
  });
  return { filter, reportedCount, products };
}
