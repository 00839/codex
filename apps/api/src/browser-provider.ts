import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';

export type BrowserSession = { id: string; tenantId: string; shopId: string; expiresAt: Date };
type Creator = { platformUserId: string; nickname: string };

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty provider response');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 65536) throw new Error('Provider response too large');
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function request(action: 'open' | 'sync', session: BrowserSession) {
  const { BROWSER_PROVIDER_ORIGIN, BROWSER_PROVIDER_TOKEN } = process.env;
  if (!BROWSER_PROVIDER_ORIGIN || !BROWSER_PROVIDER_TOKEN) {
    throw new ServiceUnavailableException('云浏览器授权服务尚未配置');
  }
  try {
    const origin = new URL(BROWSER_PROVIDER_ORIGIN);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.href !== origin.origin + '/') {
      throw new Error('Invalid provider origin');
    }
    const response = await fetch(new URL('/api/session/' + action, origin), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + BROWSER_PROVIDER_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...session, purpose: 'DOUYIN_SHOP_AUTHORIZATION', resource: 'CREATORS' }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (action === 'sync' && (response.status === 401 || response.status === 403)) {
      throw new ForbiddenException('店铺授权尚未确认或已经失效');
    }
    if (!response.ok) throw new Error('Provider request failed');
    const payload = await readJson(response);
    if (!payload || typeof payload !== 'object') throw new Error('Invalid provider payload');
    return { origin, payload: payload as Record<string, unknown> };
  } catch (error) {
    if (error instanceof ForbiddenException) throw error;
    throw new ServiceUnavailableException('无法连接云浏览器授权服务');
  }
}

export async function providerSession(session: BrowserSession) {
  const { origin, payload } = await request('open', session);
  try {
    const launch = new URL(typeof payload.launchUrl === 'string' ? payload.launchUrl : '');
    if (launch.origin !== origin.origin || launch.username || launch.password) throw new Error('Invalid launch URL');
    return launch.href;
  } catch {
    throw new ServiceUnavailableException('云浏览器服务返回了无效授权链接');
  }
}

export async function providerCreators(session: BrowserSession): Promise<Creator[]> {
  const { payload } = await request('sync', session);
  if (payload.authorized !== true || payload.sessionId !== session.id ||
      payload.tenantId !== session.tenantId || payload.shopId !== session.shopId) {
    throw new ForbiddenException('云浏览器授权与当前店铺不匹配');
  }
  if (!Array.isArray(payload.creators) || payload.creators.length > 100) {
    throw new ServiceUnavailableException('云浏览器服务返回了无效达人数据');
  }
  return payload.creators.map(row => {
    const platformUserId = typeof row?.platformUserId === 'string' ? row.platformUserId.trim() : '';
    const nickname = typeof row?.nickname === 'string' ? row.nickname.trim() : '';
    if (!platformUserId || platformUserId.length > 100 || !nickname || nickname.length > 100) {
      throw new ServiceUnavailableException('云浏览器服务返回了无效达人数据');
    }
    return { platformUserId, nickname };
  });
}
