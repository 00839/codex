import { extractProfile } from './profile-fields.mjs';

const origin = 'https://www.douyin.com';
const profilePath = /^\/user\/([A-Za-z0-9_-]{1,128})\/?$/;

export function targetFor(task) {
  if (task?.kind === 'EMPLOYEE_DOUYIN_SEARCH' && /^[\p{L}\p{N} -]{1,40}$/u.test(task.payload?.keyword ?? '')) {
    return new URL('/search/' + encodeURIComponent(task.payload.keyword), origin);
  }
  if (task?.kind === 'EMPLOYEE_DOUYIN_PROFILE' && /^[A-Za-z0-9_-]{1,128}$/.test(task.payload?.profileId ?? '')) {
    return new URL('/user/' + task.payload.profileId, origin);
  }
  throw new Error('Unsupported browser task');
}

export function matchingPage(actual, target) {
  try {
    const url = new URL(actual);
    return url.origin === target.origin &&
      decodeURIComponent(url.pathname).replace(/\/$/, '') === decodeURIComponent(target.pathname).replace(/\/$/, '');
  } catch {
    return false;
  }
}

export function searchResults(links) {
  const ids = new Set();
  for (const link of links) {
    const url = new URL(link, origin);
    if (url.origin !== origin) continue;
    const id = url.pathname.match(profilePath)?.[1];
    if (id) ids.add(id);
    if (ids.size === 20) break;
  }
  return [...ids];
}

async function evaluate(debuggerUrl, port, target, kind) {
  const url = new URL(debuggerUrl);
  if (url.origin !== 'ws://127.0.0.1:' + port || url.username || url.password ||
      !/^\/devtools\/page\/[a-z0-9-]+$/i.test(url.pathname) || url.search || url.hash) {
    throw new Error('Invalid local browser endpoint');
  }
  const socket = new WebSocket(url);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser timed out')), 7000);
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Browser connection failed'));
      }, { once: true });
      socket.addEventListener('open', () => socket.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate', params: {
          expression: `(${matchingPage.toString()})(location.href, new URL(${JSON.stringify(target.href)})) ? ({
            url: location.href,
            heading: document.querySelector('h1')?.innerText,
            title: document.title,
            text: ${kind === 'EMPLOYEE_DOUYIN_PROFILE' ? "(document.body?.innerText || '').slice(0, 12000)" : "''"},
            links: ${kind === 'EMPLOYEE_DOUYIN_SEARCH' ? "Array.from(document.querySelectorAll('a[href*=\"/user/\"]')).filter(node => node.checkVisibility()).slice(0, 100).map(node => node.href)" : "[]"}
          }) : ({ url: location.href === 'about:blank' ? 'about:blank' : '' })`,
          returnByValue: true,
        },
      })), { once: true });
      socket.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        clearTimeout(timer);
        resolve(message.result?.result?.value);
      });
    });
  } finally {
    socket.close();
  }
}

export async function runBrowser(task, port, navigate = false) {
  const target = targetFor(task);
  const endpoint = 'http://127.0.0.1:' + port;
  const request = (path, method = 'GET') => fetch(endpoint + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  const tabs = await request('/json/list');
  if (!tabs.ok) return { error: 'BROWSER_UNAVAILABLE' };
  let tab = (await tabs.json()).find(entry => entry.type === 'page' && matchingPage(entry.url, target));
  let createdId;
  try {
    if (!tab && navigate) {
      const opened = await request('/json/new?' + encodeURIComponent(target.href), 'PUT');
      if (!opened.ok) return { error: 'BROWSER_UNAVAILABLE' };
      tab = await opened.json();
      if (!/^[a-z0-9-]+$/i.test(tab.id)) return { error: 'BROWSER_UNAVAILABLE' };
      createdId = tab.id;
    }
    if (!tab) return { error: 'PAGE_UNAVAILABLE' };
    for (let attempt = 0; attempt < (createdId ? 4 : 1); attempt++) {
      if (createdId) await new Promise(resolve => setTimeout(resolve, 1500));
      const result = await readAuthorizedTab(tab, port, target, task.kind);
      if (result) return result;
    }
    return { error: 'PAGE_UNAVAILABLE' };
  } finally {
    if (createdId) await request('/json/close/' + createdId).catch(() => {});
  }
}

async function readAuthorizedTab(tab, port, target, kind) {
  const page = await evaluate(tab.webSocketDebuggerUrl, port, target, kind);
  if (!page || page.url === 'about:blank') return null;
  if (!matchingPage(page.url, target) ||
      /^(?:访问验证|安全验证|登录抖音|验证码)/.test(page.heading ?? '') ||
      /^(?:访问验证|安全验证|登录抖音|验证码)/.test(page.title)) return { error: 'PAGE_UNAVAILABLE' };
  if (kind === 'EMPLOYEE_DOUYIN_SEARCH') {
    const candidates = searchResults(page.links);
    return candidates.length ? { candidates } : null;
  }
  const profile = extractProfile(page);
  return profile ? { profile: { nickname: profile.nickname, followers: profile.followers } } : null;
}
