import { BadRequestException } from "@nestjs/common";
import { text } from "./security";

function invalid(): never {
  throw new BadRequestException("商品清单格式无效，须包含 1 至 100 件完整且不重复的在售商品");
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function integer(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max) return invalid();
  return value;
}

export function parseProductImport(value: unknown) {
  const manifest = record(value);
  const { products, reportedCount, filter } = manifest;
  if (filter !== "售卖中" || !Array.isArray(products) || products.length !== reportedCount ||
      products.length < 1 || products.length > 100) return invalid();

  const ids = new Set<string>();
  return products.map(value => {
    const item = record(value);
    const id = text(item.externalId, 32);
    if (!/^\d+$/.test(id) || ids.has(id) || item.status !== "售卖中") return invalid();
    ids.add(id);
    const price = record(item.priceCny);
    const min = text(price.min, 16);
    const max = text(price.max, 16);
    if (![min, max].every(value => /^\d{1,12}\.\d{2}$/.test(value)) || Number(min) > Number(max)) return invalid();
    const listedAt = text(item.listedAt, 19);
    if (!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(listedAt)) return invalid();

    return {
      externalId: id,
      title: text(item.title, 500),
      status: "售卖中",
      browserSnapshot: {
        priceCny: { min, max },
        inventory: integer(item.inventory),
        sales: integer(item.sales),
        qualityScore: item.qualityScore === null ? null : integer(item.qualityScore, 100),
        qualityLabel: text(item.qualityLabel, 40),
        listedAt,
      },
    };
  });
}
