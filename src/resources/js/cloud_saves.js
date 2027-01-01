import { cloudCredential, exportCode, importCode } from './profiles.js';
import { parseSaveId, storageId } from './save_id.js';

const localHosts = ['localhost', '127.0.0.1', '[::1]'];

export function defaultServer(previous, hostname = location.hostname) {
  const configured = (process.env.PV_SAVE_URL || '').trim();
  if (configured) return configured.replace(/\/$/, '');
  if (previous) return previous;
  if (hostname === 'db0917.github.io')
    return 'https://pv-saves.db0917.workers.dev';
  return localHosts.includes(hostname) ? 'http://127.0.0.1:3000' : '';
}

export function serverOrigin(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw Error('address');
  }
  const local = url.protocol === 'http:' && localHosts.includes(url.hostname);
  if (
    (!local && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('address');
  return url.origin;
}

const errors = {
  401: 'credentials',
  403: 'origin',
  409: 'conflict',
  429: 'limit',
  507: 'full',
};

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      ...options,
    });
    if (!res.ok) throw Error(errors[res.status] || 'offline');
    return await res.json();
  } catch (error) {
    if (Object.values(errors).includes(error.message)) throw error;
    throw Error('offline');
  } finally {
    clearTimeout(timer);
  }
}

export async function checkServer(address) {
  const origin = serverOrigin(address);
  const data = await request(origin + '/health');
  if (data?.service !== 'pv-saves' || data.version !== 1)
    throw Error('offline');
  return origin;
}

async function transfer(address, id, password, upload) {
  const origin = serverOrigin(address);
  const key = await storageId(id);
  const credential = await cloudCredential(password, key);
  const headers = { Authorization: 'Bearer ' + credential };
  if (upload) headers['Content-Type'] = 'application/json';
  const result = await request(origin + '/v1/saves/' + key, {
    method: upload ? 'PUT' : 'GET',
    headers,
    body: upload ? JSON.stringify(upload) : undefined,
  });
  const { revision, savedAt, code } = result || {};
  if (
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isSafeInteger(savedAt) ||
    savedAt < 1 ||
    (upload && revision !== upload.revision + 1)
  )
    throw Error('offline');
  const link = { origin, id, revision, savedAt };
  if (upload) return { link };
  if (typeof code !== 'string') throw Error('invalid');
  return { link, profile: await importCode(code, password) };
}

export async function uploadSave(address, input, password, profile, revision) {
  const id = parseSaveId(input);
  const code = await exportCode(profile, password);
  try {
    const { link } = await transfer(address, id, password, { revision, code });
    return link;
  } catch (error) {
    // A create cannot overwrite an existing ID, even with the same password.
    if (revision === 0 && ['credentials', 'conflict'].includes(error.message))
      throw Error('idTaken');
    throw error;
  }
}

export async function downloadSave(address, input, password) {
  return transfer(address, parseSaveId(input), password);
}
