import { ServiceUnavailableException } from "@nestjs/common";

async function providerSession(
  action: "open" | "close",
  session: BrowserLease,
  origin: URL,
  token: string,
) {
  try {
    const response = await fetch(new URL("/api/session/" + action, origin), {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: session.id, tenantId: session.tenantId, shopId: session.shopId,
        expiresAt: session.expiresAt, purpose: "DOUYIN_SHOP_AUTHORIZATION",
      }),
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error("Provider request failed");
    if (action === "close") return null;
    const result = await response.json() as { launchUrl?: string };
    const launch = new URL(result.launchUrl ?? "");
    if (launch.origin !== origin.origin || launch.username || launch.password) throw new Error("Invalid launch URL");
    return launch.href;
  } catch {
    throw new ServiceUnavailableException("无法连接云浏览器授权服务");
  }
}

type BrowserLease = { id: string; tenantId: string; shopId: string; expiresAt: Date | null };

export function browserProvider() {
  const { BROWSER_PROVIDER_ORIGIN, BROWSER_PROVIDER_TOKEN } = process.env;
  if (!BROWSER_PROVIDER_ORIGIN || !BROWSER_PROVIDER_TOKEN) {
    throw new ServiceUnavailableException("云浏览器授权服务尚未配置");
  }
  try {
    const origin = new URL(BROWSER_PROVIDER_ORIGIN);
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.href !== origin.origin + "/") {
      throw new Error("Invalid provider origin");
    }
    return (action: "open" | "close", session: BrowserLease) =>
      providerSession(action, session, origin, BROWSER_PROVIDER_TOKEN);
  } catch {
    throw new ServiceUnavailableException("云浏览器授权服务配置无效");
  }
}
