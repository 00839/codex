import { runBrowser } from './employee-browser.mjs';

const [apiInput, deviceId, portInput = '9222', ...flags] = process.argv.slice(2);
const api = new URL(apiInput);
const port = Number(portInput);
const token = process.env.EMPLOYEE_DEVICE_TOKEN;
const once = flags.includes('--once');
if ((api.protocol !== 'https:' && !(api.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(api.hostname))) ||
    api.username || api.password || api.search || api.hash || !/^[a-z0-9-]{1,64}$/i.test(deviceId ?? '') ||
    !/^[a-zA-Z0-9_-]{43}$/.test(token ?? '') || !Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Invalid worker configuration');
}

async function call(path, body) {
  const response = await fetch(api.href.replace(/\/$/, '') + '/employee-workers/' + deviceId + path, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if ([401, 403].includes(response.status)) throw new Error('DEVICE_AUTHORIZATION_FAILED');
  if (!response.ok) throw new Error('Worker API returned ' + response.status);
  return response.json();
}

do {
  try {
    const { task } = await call('/claim');
    if (task) {
      let result;
      try {

        result = await runBrowser(task, port, flags.includes('--navigate'));
      } catch {
        result = { error: 'BROWSER_UNAVAILABLE' };
      }
      await call('/' + task.id + '/finish', { ...result, leaseUntil: task.leaseUntil });
      console.log('Reported task ' + task.id);
    }
  } catch (error) {
    if (once || error.message === 'DEVICE_AUTHORIZATION_FAILED') throw error;
    console.error('Task request failed. Retrying on the next poll.');
  }
  if (!once) await new Promise(resolve => setTimeout(resolve, 15000));
} while (!once);
