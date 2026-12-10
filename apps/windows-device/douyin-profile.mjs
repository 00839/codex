import { extractProfile } from './profile-fields.mjs';

const port = Number(process.argv[2]);
const endpoint = 'http://127.0.0.1:' + port;
const origin = 'https://www.douyin.com';

function isProfile(value) {
  try {
    const url = new URL(value);
    return url.origin === origin && /^\/user\/[^/]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

async function readPage(debuggerUrl) {
  const url = new URL(debuggerUrl);
  if (url.protocol !== 'ws:' || url.hostname !== '127.0.0.1' || Number(url.port) !== port ||
      url.username || url.password || !/^\/devtools\/page\/[a-z0-9-]+$/i.test(url.pathname) || url.search || url.hash) {
    throw new Error('Invalid local browser endpoint');
  }
  const socket = new WebSocket(url);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser timed out')), 8000);
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Browser connection failed'));
      }, { once: true });
      socket.addEventListener('open', () => socket.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: {
          expression: '({url: location.href, title: document.title, heading: document.querySelector("h1")?.innerText, text: (document.body?.innerText || "").slice(0, 12000)})',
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

async function run() {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return { error: 'BROWSER_UNAVAILABLE' };
  const response = await fetch(endpoint + '/json/list', { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) return { error: 'BROWSER_UNAVAILABLE' };
  const targets = await response.json();
  const profiles = targets.filter(tab => tab.type === 'page' && isProfile(tab.url));
  if (profiles.length !== 1) return { error: 'PAGE_UNAVAILABLE' };
  const page = await readPage(profiles[0].webSocketDebuggerUrl);
  const profile = page && isProfile(page.url) ? extractProfile(page) : null;
  return profile ? { profile } : { error: 'PAGE_UNAVAILABLE' };
}

try {
  process.stdout.write(JSON.stringify(await run()).replace(/[^\x20-\x7e]/g, character => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0')));
} catch {
  process.stdout.write(JSON.stringify({ error: 'BROWSER_UNAVAILABLE' }));
}
