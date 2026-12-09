/**
 * Playwright worker foundation. Requires tenant-scoped user authorization.
 * Never accept passwords or uploaded cookies. Stop at CAPTCHA/MFA/access denial/rate limits.
 */
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { chromium } from "playwright";

const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });
new Worker("shop-browser-sync", async (job) => {
  const { tenantId, shopId, approvedStartUrl } = job.data as { tenantId: string; shopId: string; approvedStartUrl: string };
  if (!tenantId || !shopId || !approvedStartUrl) throw new Error("Missing tenant-scoped authorization context");
  const url = new URL(approvedStartUrl);
  if (url.protocol !== "https:") throw new Error("Only HTTPS destinations are allowed");
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 30000 });
    return { tenantId, shopId, title: await page.title(), state: "SESSION_OPENED_REQUIRES_APPROVED_PARSER" };
  } finally { await browser.close(); }
}, { connection, concurrency: 2 });
