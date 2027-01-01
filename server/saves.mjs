const MAX_CODE = 65536;
const MAX_BODY = MAX_CODE + 128;
const MAX_SLOTS = 1000;

async function readUpload(request) {
  if (
    !request.body ||
    request.headers.get('Content-Type')?.split(';')[0] !== 'application/json' ||
    Number(request.headers.get('Content-Length')) > MAX_BODY
  )
    return null;

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    const { code, revision } = JSON.parse(body + decoder.decode());
    if (
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      typeof code !== 'string' ||
      code.length > MAX_CODE ||
      !/^PV1-[a-zA-Z0-9_-]{60,}$/.test(code)
    )
      return null;
    return { code, revision };
  } catch {
    return null;
  }
}

// Check credentials and version in the write itself. Parallel Workers cannot
// both advance the same revision, even when they run in different locations.
async function save(db, id, auth, { code, revision }, headers) {
  const savedAt = Date.now();
  const result =
    revision === 0
      ? await db
          .prepare(
            'INSERT OR IGNORE INTO saves (id, auth, code, revision, savedAt) ' +
              'SELECT ?, ?, ?, 1, ? WHERE (SELECT COUNT(*) FROM saves) < ?'
          )
          .bind(id, auth, code, savedAt, MAX_SLOTS)
          .run()
      : await db
          .prepare(
            'UPDATE saves SET code = ?, savedAt = ?, revision = revision + 1 ' +
              'WHERE id = ? AND revision = ? AND auth = ?'
          )
          .bind(code, savedAt, id, revision, auth)
          .run();

  if (result.meta.changes === 1) {
    return Response.json(
      { revision: revision + 1, savedAt },
      { status: 201, headers }
    );
  }
  const row = await db
    .prepare('SELECT auth = ? AS authorized FROM saves WHERE id = ?')
    .bind(auth, id)
    .first();
  if (!row)
    return new Response(null, { status: revision === 0 ? 507 : 409, headers });
  return new Response(null, { status: row.authorized ? 409 : 401, headers });
}

async function route(request, env, headers) {
  const { pathname } = new URL(request.url);
  const { method } = request;
  const reply = (status) => new Response(null, { status, headers });
  if (method === 'GET' && pathname === '/health') {
    // Catch unbound databases and missing migrations before a player uploads.
    await env.DB.prepare('SELECT 1 FROM saves LIMIT 1').first();
    return Response.json({ service: 'pv-saves', version: 1 }, { headers });
  }

  const match = /^\/v1\/saves\/([a-f0-9]{24})$/.exec(pathname);
  if (!match) return reply(404);
  if (method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'GET, PUT');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    headers.set('Access-Control-Max-Age', '600');
    return reply(204);
  }
  if (method !== 'GET' && method !== 'PUT') return reply(405);
  const bearer = /^Bearer ([a-f0-9]{64})$/.exec(
    request.headers.get('Authorization') || ''
  );
  if (!bearer) return reply(401);
  if (!(await env.SAVE_REQUESTS.limit({ key: 'requests' })).success)
    return reply(429);
  const id = match[1];
  const auth = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(bearer[1])
  );
  if (method === 'GET') {
    const row = await env.DB.prepare(
      'SELECT revision, savedAt, code FROM saves WHERE id = ? AND auth = ?'
    )
      .bind(id, auth)
      .first();
    return row ? Response.json(row, { headers }) : reply(401);
  }
  const upload = await readUpload(request);
  if (!upload) return reply(400);
  if (
    upload.revision === 0 &&
    !(await env.SAVE_CREATES.limit({ key: 'creates' })).success
  )
    return reply(429);
  return save(env.DB, id, auth, upload, headers);
}

export default {
  async fetch(request, env) {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    });
    const origin = request.headers.get('Origin');
    if (origin) {
      const allowed = env.PV_SAVE_ORIGINS.split(',').map((s) => s.trim());
      if (!allowed.includes(origin))
        return new Response(null, { status: 403, headers });
      headers.set('Access-Control-Allow-Origin', origin);
    }
    try {
      return await route(request, env, headers);
    } catch {
      // Do not include request secrets, database details or player data in errors.
      return new Response(null, { status: 503, headers });
    }
  },
};
