export type VisibleProductRow = {
  information: string;
  price: string;
  inventory: string;
  sales: string;
  quality: string;
  listing: string;
};

const lines = (value: string) => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

function count(value: string) {
  const match = lines(value)[0]?.match(/^(\d+(?:,\d{3})*)(?=\s*(?:[|｜]|$))/);
  if (!match) return null;
  const result = Number(match[1].replaceAll(",", ""));
  return Number.isSafeInteger(result) ? result : null;
}

export function parseVisibleProduct(row: VisibleProductRow) {
  const information = lines(row.information);
  const idIndex = information.findIndex(line => /^ID\s*[:：]\s*\d+$/i.test(line));
  if (idIndex <= 0) return null;

  const title = information.slice(0, idIndex).join("");
  const externalId = information[idIndex].match(/\d+$/)![0];
  const price = lines(row.price)[0]?.match(/^[¥￥]\s*(\d+\.\d{2})(?:\s*[~～–-]\s*[¥￥]\s*(\d+\.\d{2}))?$/);
  const listing = lines(row.listing);
  const status = listing.find(line => ["售卖中", "已下架", "审核中", "已售罄"].includes(line)) ?? null;
  const quality = lines(row.quality)[0]?.match(/^(\d{1,3})\s*分$/);

  return {
    externalId,
    title,
    titleTruncated: /(?:\.{3}|…)$/.test(title),
    status,
    priceCny: price ? { min: price[1], max: price[2] ?? price[1] } : null,
    inventory: count(row.inventory),
    sales: count(row.sales),
    qualityScore: quality && Number(quality[1]) <= 100 ? Number(quality[1]) : null,
  };
}
