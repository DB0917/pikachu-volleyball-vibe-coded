import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createProfile, Profiles } from '../src/resources/js/profiles.js';
import {
  displayId,
  parseSaveId,
  storageId,
} from '../src/resources/js/save_id.js';
import {
  checkServer,
  defaultServer,
  downloadSave,
  serverOrigin,
  uploadSave,
} from '../src/resources/js/cloud_saves.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
const migration = readFileSync('server/migrations/0001_saves.sql', 'utf8');
const legacyId = '0123456789abcdef01234567';

async function startApi(t, dir, migrate = true) {
  const api = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: config.name,
          modules: true,
          scriptPath: config.main,
          compatibilityDate: config.compatibility_date,
          d1Databases: { DB: config.d1_databases[0].database_name },
          bindings: config.vars,
          ratelimits: Object.fromEntries(
            config.ratelimits.map(({ name, ...options }) => [name, options])
          ),
        },
      ],
      cf: false,
      resourcePersistencePath: dir,
      host: '127.0.0.1',
      port: 0,
    })
  );
  let closed = false;
  const close = async () => {
    if (!closed) await api.dispose();
    closed = true;
  };
  t.after(close);
  const db = await api.getD1Database('DB');
  if (migrate) await db.prepare(migration.trim()).run();
  return { origin: (await api.ready).origin, close, db };
}

test('health check requires a migrated D1 binding', async (t) => {
  const { origin } = await startApi(t, undefined, false);
  assert.equal((await fetch(origin + '/health')).status, 503);
});

test('Pages prefills its Worker without redirecting existing saves or other hosts', () => {
  const original = process.env.PV_SAVE_URL;
  try {
    const host = 'db0917.github.io';
    const previous = 'https://old.example.org';
    for (const value of ['', '  ']) {
      process.env.PV_SAVE_URL = value;
      assert.equal(
        defaultServer(undefined, host),
        'https://pv-saves.db0917.workers.dev'
      );
      assert.equal(defaultServer(previous, host), previous);
      assert.equal(
        defaultServer(undefined, 'localhost'),
        'http://127.0.0.1:3000'
      );
      assert.equal(defaultServer(undefined, 'fork.github.io'), '');
    }
    process.env.PV_SAVE_URL = ' https://new.example.org/ ';
    assert.equal(defaultServer(previous, host), 'https://new.example.org');
  } finally {
    if (original === undefined) delete process.env.PV_SAVE_URL;
    else process.env.PV_SAVE_URL = original;
  }
});

test('accepts Workers origins and local development only for plaintext HTTP', () => {
  assert.equal(
    serverOrigin('https://pv-saves.example.workers.dev/'),
    'https://pv-saves.example.workers.dev'
  );
  assert.equal(serverOrigin('http://localhost:3000'), 'http://localhost:3000');
  for (const value of [
    'http://example.org',
    'https://example.org/game',
    'https://user:pw@example.org',
    'file:///save',
  ]) {
    assert.throws(() => serverOrigin(value), /address/);
  }
});

test('custom names have stable keys and legacy IDs still use their original slots', async () => {
  const id = parseSaveId(' 小雷_DB-09 ');
  assert.equal(displayId(id), '小雷_DB-09');
  assert.equal(await storageId(id), '9ec2daf3a24cddc7d0924ee9');
  assert.equal(await storageId(id.toLowerCase()), await storageId(id));
  assert.notEqual(await storageId('小雷_DB09'), await storageId(id));
  assert.equal(parseSaveId('Cafe\u0301'), 'Café');
  assert.equal(parseSaveId('a'.repeat(20)), 'a'.repeat(20));
  for (const input of [
    '',
    'a',
    'a'.repeat(21),
    '--',
    'A B',
    'abc/def',
    '<id>',
  ]) {
    assert.throws(() => parseSaveId(input), /saveId/);
  }
  assert.equal(displayId(legacyId), '012345-6789AB-CDEF01-234567');
  assert.equal(parseSaveId(displayId(legacyId)), legacyId);
  assert.equal(await storageId(legacyId), legacyId);
});

test('duplicate custom IDs never replace a backup, even with the right password', async (t) => {
  const { origin } = await startApi(t);
  const pw = 'test password';
  const first = createProfile('甲');
  const second = createProfile('乙');
  const link = await uploadSave(origin, '小雷_DB-09', pw, first, 0);
  assert.equal(link.id, '小雷_DB-09');
  for (const password of [pw, 'other password']) {
    await assert.rejects(
      uploadSave(origin, '小雷_db-09', password, second, 0),
      /idTaken/
    );
  }
  const restored = await downloadSave(origin, '小雷_db-09', pw);
  assert.deepEqual(restored.profile, first);
  assert.equal(restored.link.revision, 1);
  const updated = await uploadSave(origin, restored.link.id, pw, first, 1);
  assert.equal(updated.revision, 2);
});

test('cloud links are scoped to their local profile and excluded from portable profile data', () => {
  let raw = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => raw,
      setItem: (_, v) => {
        raw = v;
      },
    },
  });
  const first = createProfile('甲');
  const second = createProfile('乙');
  raw = JSON.stringify({ list: [first, second], seats: [first.id, second.id] });
  const profiles = new Profiles();
  profiles.load();
  const link = {
    origin: 'https://example.org',
    id: '小雷_DB-09',
    revision: 1,
    savedAt: Date.now(),
  };
  profiles.linkBackup(first, link);
  profiles.load();
  assert.deepEqual(profiles.links[first.id], link);
  assert.equal(profiles.links[second.id], undefined);
  assert.deepEqual(profiles.active(0), first);
  profiles.assign(0, null);
  profiles.assign(1, first);
  assert.deepEqual(profiles.links[first.id], link);
  profiles.remove(1);
  profiles.load();
  assert.deepEqual(profiles.links, {});
});

test('cross-origin preflight, authentication, data size and storage routes', async (t) => {
  const { origin } = await startApi(t);
  assert.equal(await checkServer(origin), origin);
  const url = origin + '/v1/saves/' + legacyId;
  const pages = 'https://db0917.github.io';
  const preflight = await fetch(url, {
    method: 'OPTIONS',
    headers: {
      Origin: pages,
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'content-type,authorization',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), pages);
  assert.equal(
    (await fetch(url, { headers: { Origin: 'https://example.org' } })).status,
    403
  );
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(origin + '/data/saves.sqlite')).status, 404);
  for (const code of ['plaintext', 'PV1-' + 'A'.repeat(66000)]) {
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer ' + '1'.repeat(64),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code, revision: 0 }),
    });
    assert.equal(response.status, 400);
  }
});

test('D1 persists encrypted PV1 across restarts and rejects stale and unauthorized writes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pv-saves-'));
  const first = await startApi(t, dir);
  const id = legacyId;
  const password = 'test password 一';
  const profile = createProfile('cloud-player');
  profile.progress.custom = { games: 42 };
  const link = await uploadSave(first.origin, id, password, profile, 0);
  assert.equal(link.revision, 1);
  const row = await first.db
    .prepare('SELECT code FROM saves WHERE id = ?')
    .bind(id)
    .first();
  assert.ok(row.code.startsWith('PV1-'));
  assert.ok(!row.code.includes(profile.name));
  assert.ok(!row.code.includes(password));
  await first.close();
  const { origin, close } = await startApi(t, dir, false);
  try {
    const loaded = await downloadSave(origin, displayId(id), password);
    assert.deepEqual(loaded.profile, profile);
    await assert.rejects(
      downloadSave(origin, id, 'wrong password'),
      /credentials/
    );
    await assert.rejects(
      uploadSave(origin, id, 'wrong password', profile, 1),
      /credentials/
    );
    const attempts = await Promise.allSettled(
      ['dash', 'sniper'].map((skill) =>
        uploadSave(origin, id, password, { ...profile, skill }, 1)
      )
    );
    const winner = attempts.findIndex((item) => item.status === 'fulfilled');
    assert.ok(winner >= 0);
    assert.match(attempts[1 - winner].reason.message, /conflict/);
    const latest = await downloadSave(origin, id, password);
    assert.equal(latest.link.revision, 2);
    assert.equal(latest.profile.skill, ['dash', 'sniper'][winner]);
  } finally {
    await close();
    rmSync(dir, { recursive: true, force: true });
  }
});
