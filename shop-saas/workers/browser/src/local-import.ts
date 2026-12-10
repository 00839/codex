import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { browserHost, collectProducts, type Selectors } from "./local-collection";

type Config = {
  tenantId: string;
  shopId: string;
  expectedShop: string;
  productUrl: string;
  profileDir: string;
  intervalMinutes: number;
  chromiumPath?: string;
  selectors: Selectors;
};

async function main() {
  const [, , configPath, mode] = process.argv;
  if (!configPath || (mode && !["--login", "--once"].includes(mode))) {
    throw new Error("用法：pnpm browser:import <配置文件> [--login | --once]");
  }
  const configFile = resolve(process.env.INIT_CWD ?? process.cwd(), configPath);
  const config: Config = JSON.parse(await readFile(configFile, "utf8"));
  const { tenantId, shopId, expectedShop, profileDir, intervalMinutes, selectors } = config;
  const url = new URL(config.productUrl);
  if (url.origin !== "https://" + browserHost || url.username || url.password ||
      ![tenantId, shopId, expectedShop, profileDir].every(value => typeof value === "string" && value.trim()) ||
      !Number.isInteger(intervalMinutes) || intervalMinutes < 5 || intervalMinutes > 1440 ||
      !["rows", "shop", "total", "filter", "information", "price", "inventory", "sales", "quality", "listing"]
        .every(key => typeof selectors?.[key as keyof Selectors] === "string" && selectors[key as keyof Selectors].trim())) {
    throw new Error("请检查抖店商品页地址、店铺信息、采集间隔及定位器");
  }

  const abort = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => abort.abort());
  const context = await chromium.launchPersistentContext(resolve(dirname(configFile), profileDir), {
    headless: false,
    executablePath: config.chromiumPath,
  });
  context.on("close", () => abort.abort());
  try {
    const page = context.pages()[0] ?? await context.newPage();
    if (mode === "--login") {
      await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 30000 });
      console.log("请在浏览器内完成登录并核对店铺，完成后关闭浏览器。");
      await delay(2 ** 31 - 1, undefined, { signal: abort.signal });
      return;
    }

    const port = Number(process.env.PORT ?? 4000);
    const webOrigin = new URL(process.env.WEB_ORIGIN ?? "http://localhost:3000").origin;
    const api = "http://127.0.0.1:" + port + "/api/";
    const endpoint = api + "workspaces/" + encodeURIComponent(tenantId) + "/shops/" +
      encodeURIComponent(shopId) + "/products/browser-import";
    const identity = await fetch(api + "auth/me", { redirect: "error", signal: AbortSignal.timeout(10000) });
    if (!identity.ok || (await identity.json()).local !== true) throw new Error("请启动已配置的本机工作台 API");

    async function report(body: object) {
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json", Origin: webOrigin }, body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error("工作台拒绝本次导入（HTTP " + response.status + "）");
      return response.json();
    }

    do {
      try {
        await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 30000 });
        if (abort.signal.aborted) break;
        if (new URL(page.url()).pathname !== url.pathname) throw new Error("请检查登录状态及商品页地址");
        const snapshot = await collectProducts(page, selectors, expectedShop);
        if (abort.signal.aborted) break;
        const result = await report({ manifest: snapshot });
        console.log(new Date().toISOString(), "已导入", result.imported, "件商品");
      } catch (error) {
        if (abort.signal.aborted) break;
        console.error(new Date().toISOString(), (error as Error).message.split("\n")[0]);
        try {
          await report({ failed: true });
        } catch {
          console.error("运行失败记录未能写入工作台");
        }
        if (mode === "--once") {
          process.exitCode = 1;
          break;
        }
      }
      if (mode === "--once" || abort.signal.aborted) break;
      await delay(intervalMinutes * 60_000, undefined, { signal: abort.signal });
    } while (!abort.signal.aborted);
  } catch (error) {
    if (!abort.signal.aborted) throw error;
  } finally {
    await context.close();
  }
}

void main().catch(error => {
  console.error((error as Error).message.split("\n")[0]);
  process.exitCode = 1;
});
