import { createServer } from 'node:http';

const key = process.env.VERIFICATION_MAIL_KEY;
if (!key) throw new Error('VERIFICATION_MAIL_KEY is required');
const messages = new Map();
const escape = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (request.method === 'GET' && request.url === '/') {
    const now = Date.now();
    const rows = [...messages.values()].filter(message => message.expiry > now).reverse();
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end('<!doctype html><html lang="zh"><meta charset="utf-8"><title>本地验证收件箱</title><h1>本地验证收件箱</h1><p>复制对应邮箱的令牌，回到工作台完成验证。刷新此页查看新消息。</p>' +
      rows.map(({ email, token }) => '<h2>' + escape(email) + '</h2><textarea readonly rows="4" cols="80">' + escape(token) + '</textarea>').join('') + '</html>');
    return;
  }
  if (request.method !== 'POST' || request.url !== '/verify') {
    response.writeHead(404).end();
    return;
  }
  if (request.headers.authorization !== 'Bearer ' + key) {
    response.writeHead(403).end();
    return;
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 4096) throw new Error('Message too large');
      chunks.push(chunk);
    }
    const { email, token } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof email !== 'string' || email.length > 254 || typeof token !== 'string' || token.length > 2048) throw new Error('Invalid message');
    messages.delete(email);
    messages.set(email, { email, token, expiry: Date.now() + 900000 });
    if (messages.size > 100) messages.delete(messages.keys().next().value);
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
}).listen(Number(process.env.INBOX_PORT ?? 8025), process.env.INBOX_HOST ?? '127.0.0.1');
