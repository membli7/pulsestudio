import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest, VaultCore } from '../worker/core.js';

const vaultId = 'a'.repeat(64);
const token = 'b'.repeat(64);
const envelope = (byte) => JSON.stringify({ version: 1, kdf: 'PBKDF2-SHA-256', iterations: 310000, salt: Buffer.alloc(16, byte).toString('base64'), iv: Buffer.alloc(12, byte + 1).toString('base64'), ciphertext: Buffer.alloc(48, byte + 2).toString('base64') });

function mockSql() {
  const state = { row: null };
  return {
    exec(statement, ...parameters) {
      if (statement.startsWith('CREATE TABLE')) return {};
      if (statement.startsWith('SELECT')) {
        return { toArray: () => state.row ? [{ proof: state.row.proof, payload: state.row.payload }] : [] };
      }
      if (statement.startsWith('INSERT')) {
        state.row = { proof: parameters[0], payload: parameters[1], modified_at: parameters[2] };
        return {};
      }
      if (statement.startsWith('UPDATE')) {
        state.row = { ...state.row, payload: parameters[0], modified_at: parameters[1] };
        return {};
      }
      if (statement.startsWith('DELETE')) {
        state.row = null;
        return {};
      }
      throw new Error(`Unexpected SQL in test adapter: ${statement}`);
    },
  };
}

function environment() {
  const vaults = new Map();
  return {
    VAULTS: {
      idFromName(id) { return id; },
      get(id) {
        if (!vaults.has(id)) {
          const sql = mockSql();
          const core = new VaultCore({ storage: { sql } });
          vaults.set(id, { fetch: (request) => core.fetch(request) });
        }
        return vaults.get(id);
      },
    },
    ASSETS: { fetch: async () => new Response('asset', { status: 200 }) },
  };
}

function request(env, path, init = {}) {
  return handleRequest(new Request(`https://owedpath.test${path}`, init), env);
}

test('Worker API validates ciphertext, protects each vault, and supports the full encrypted-storage lifecycle', async () => {
  const env = environment();
  const health = await request(env, '/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).storage, 'encrypted-client-payloads');
  assert.match(health.headers.get('cache-control'), /no-store/i);
  assert.equal((await request(env, '/api/not-a-route')).status, 404);
  assert.equal((await request(env, `/api/v1/vaults/${vaultId}/files/anything`, { method: 'GET', headers: { authorization: `Bearer ${token}` } })).status, 404);

  const endpoint = `/api/v1/vaults/${vaultId}/workspace`;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const first = envelope(7);
  const invalid = await request(env, `/api/v1/vaults/${'c'.repeat(64)}/workspace`, { method: 'POST', headers, body: JSON.stringify({ payload: 'plain user data, not an encrypted envelope' }) });
  assert.equal(invalid.status, 400);

  const created = await request(env, endpoint, { method: 'POST', headers, body: JSON.stringify({ payload: first }) });
  assert.equal(created.status, 201);
  assert.equal((await request(env, endpoint, { method: 'POST', headers, body: JSON.stringify({ payload: first }) })).status, 409);

  const wrongProof = await request(env, endpoint, { headers: { ...headers, authorization: `Bearer ${'d'.repeat(64)}` } });
  assert.equal(wrongProof.status, 401);
  const read = await request(env, endpoint, { headers });
  assert.equal(read.status, 200);
  assert.equal((await read.json()).payload, first);

  const second = envelope(11);
  const updated = await request(env, endpoint, { method: 'PUT', headers, body: JSON.stringify({ payload: second }) });
  assert.equal(updated.status, 200);
  assert.equal((await (await request(env, endpoint, { headers })).json()).payload, second);

  const large = await request(env, `/api/v1/vaults/${'e'.repeat(64)}/workspace`, { method: 'POST', headers, body: JSON.stringify({ payload: 'x'.repeat(820_000) }) });
  assert.equal(large.status, 413);

  const deleted = await request(env, endpoint, { method: 'DELETE', headers });
  assert.equal(deleted.status, 200);
  assert.equal((await request(env, endpoint, { headers })).status, 401);
});
