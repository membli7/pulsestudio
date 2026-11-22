const API_ROOT = '/api/v1/vaults/';
const MAX_STATE_BYTES = 800_000;
const SAFE_JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store, private',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: SAFE_JSON_HEADERS });
}

function validHex(value, min = 32, max = 64) {
  return typeof value === 'string' && value.length >= min && value.length <= max && /^[0-9a-f]+$/i.test(value);
}

export function isEncryptedEnvelope(payload) {
  if (typeof payload !== 'string' || payload.length > MAX_STATE_BYTES) return false;
  try {
    const envelope = JSON.parse(payload);
    return envelope?.version === 1
      && envelope?.kdf === 'PBKDF2-SHA-256'
      && envelope?.iterations === 310_000
      && typeof envelope?.salt === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(envelope.salt)
      && typeof envelope?.iv === 'string' && /^[A-Za-z0-9+/]{16}$/.test(envelope.iv)
      && typeof envelope?.ciphertext === 'string' && envelope.ciphertext.length >= 24
      && /^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext);
  } catch {
    return false;
  }
}

async function proofFor(request) {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(header);
  if (!match) return null;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(match[1].toLowerCase()));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readJson(request, maxBytes) {
  const rawLength = Number(request.headers.get('content-length') || 0);
  if (rawLength > maxBytes) return { error: 'Request too large', status: 413 };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maxBytes) return { error: 'Request too large', status: 413 };
  try {
    return { value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: 'Invalid JSON', status: 400 };
  }
}

export async function handleRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname === '/api/health') {
    return request.method === 'GET'
      ? json({ ok: true, service: 'OwedPath', storage: 'encrypted-client-payloads', version: 1 })
      : json({ error: 'Method not allowed' }, 405);
  }

  if (!url.pathname.startsWith(API_ROOT)) {
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  }

  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) {
    return json({ error: 'Method not allowed' }, 405);
  }

  const parts = url.pathname.slice(API_ROOT.length).split('/');
  const vaultId = parts[0];
  if (!validHex(vaultId, 64, 64)) return json({ error: 'Invalid workspace address' }, 400);
  const proof = await proofFor(request);
  if (!proof) return json({ error: 'A valid workspace proof is required' }, 401);

  let internalPath;
  if (parts.length === 2 && parts[1] === 'workspace') {
    internalPath = '/workspace';
    if (request.method === 'POST' || request.method === 'PUT') {
      const parsed = await readJson(request, MAX_STATE_BYTES);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      if (!parsed.value || !isEncryptedEnvelope(parsed.value.payload)) {
        return json({ error: 'Encrypted workspace is not valid' }, 400);
      }
      const stub = env.VAULTS.get(env.VAULTS.idFromName(vaultId));
      return stub.fetch(new Request(`https://vault.internal${internalPath}`, {
        method: request.method,
        headers: { 'content-type': 'application/json', 'x-owedpath-proof': proof },
        body: JSON.stringify({ payload: parsed.value.payload }),
      }));
    }
  } else {
    return json({ error: 'Not found' }, 404);
  }

  const stub = env.VAULTS.get(env.VAULTS.idFromName(vaultId));
  return stub.fetch(new Request(`https://vault.internal${internalPath}`, {
    method: request.method,
    headers: { 'x-owedpath-proof': proof },
  }));
}

export class VaultCore {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS workspace (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      proof TEXT NOT NULL,
      payload TEXT NOT NULL,
      modified_at TEXT NOT NULL
    )`);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    const method = request.method;
    const proof = request.headers.get('x-owedpath-proof') || '';
    const workspace = this.sql.exec('SELECT proof, payload FROM workspace WHERE singleton = 1').toArray()[0];

    if (path === '/workspace' && method === 'POST') {
      if (workspace) return json({ error: 'This encrypted workspace already exists' }, 409);
      const parsed = await readJson(request, MAX_STATE_BYTES);
      if (parsed.error || !isEncryptedEnvelope(parsed.value?.payload)) return json({ error: parsed.error || 'Invalid encrypted workspace' }, parsed.status || 400);
      this.sql.exec('INSERT INTO workspace (singleton, proof, payload, modified_at) VALUES (1, ?, ?, ?)', proof, parsed.value.payload, new Date().toISOString());
      return json({ ok: true, created: true }, 201);
    }

    if (!workspace || !proof || workspace.proof !== proof) return json({ error: 'Workspace proof was not accepted' }, 401);

    if (path === '/workspace' && method === 'GET') {
      return json({ payload: workspace.payload });
    }
    if (path === '/workspace' && method === 'PUT') {
      const parsed = await readJson(request, MAX_STATE_BYTES);
      if (parsed.error || !isEncryptedEnvelope(parsed.value?.payload)) return json({ error: parsed.error || 'Invalid encrypted workspace' }, parsed.status || 400);
      this.sql.exec('UPDATE workspace SET payload = ?, modified_at = ? WHERE singleton = 1', parsed.value.payload, new Date().toISOString());
      return json({ ok: true, updated: true });
    }
    if (path === '/workspace' && method === 'DELETE') {
      this.sql.exec('DELETE FROM workspace WHERE singleton = 1');
      return json({ ok: true, deleted: true });
    }
    return json({ error: 'Not found' }, 404);
  }
}
