import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('running hosted server validates proxy headers and isolates client login limits', { timeout: 30000 }, async () => {
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const cwd = await mkdtemp(path.join(tmpdir(), 'poppy-hosted-test-'));
  const origin = 'https://studio.example.test';
  const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/start-local-server.mjs', import.meta.url))], {
    cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, POPPY_PORT: String(port), POPPY_HOST: '127.0.0.1', POPPY_PUBLIC_ORIGIN: origin,
      POPPY_PUBLISHING_MODE: 'companion', POPPY_TRUSTED_PROXIES: '127.0.0.1', POPPY_TEST_MEMORY_DB: '1',
      NODE_TEST_CONTEXT: 'child-v8', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: '' },
  });
  let output = '';
  child.stderr.on('data', data => { output += data; });
  try {
    await new Promise((resolve, reject) => {
      child.stdout.on('data', data => { output += data; if (output.includes('through its trusted HTTPS proxy')) resolve(); });
      child.once('error', reject);
      child.once('exit', code => reject(new Error(`Hosted server exited ${code}: ${output}`)));
    });
    const call = (route, body, headers = {}) => new Promise((resolve, reject) => {
      const request = httpRequest(`http://127.0.0.1:${port}${route}`, {
        method: body ? 'POST' : 'GET',
        headers: { Host: 'studio.example.test', 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '192.0.2.1', Origin: origin, 'Content-Type': 'application/json', ...headers },
      }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve(new Response(Buffer.concat(chunks), {
          status: response.statusCode, headers: Object.fromEntries(Object.entries(response.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : value])),
        })));
        response.on('error', reject);
      });
      request.on('error', reject);
      request.end(body ? JSON.stringify(body) : undefined);
    });
    const ready = await call('/api/auth/config');
    assert.equal(ready.status, 200);
    assert.equal(ready.headers.get('strict-transport-security'), 'max-age=31536000');
    assert.equal((await call('/api/auth/config', null, { 'X-Forwarded-Proto': 'http' })).status, 403);
    assert.equal((await call('/api/auth/config', null, { Host: 'evil.example' })).status, 403);
    assert.equal((await call('/', null, { Host: 'evil.example' })).status, 403, 'static assets also validate the host');
    assert.equal((await call('/api/auth/config', null, { 'X-Forwarded-For': '192.0.2.1, 192.0.2.2' })).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/auth/config`)).status, 403);
    const login = { email: 'missing@example.test', password: 'synthetic long password' };
    for (let i = 0; i < 20; i++) assert.equal((await call('/api/auth/login', login)).status, 401);
    const blocked = await call('/api/auth/login', login);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal((await call('/api/auth/login', login, { 'X-Forwarded-For': '192.0.2.2' })).status, 401);
    assert.equal((await call('/api/auth/login', { ...login, email: 'another@example.test' })).status, 401);
    const signup = await call('/api/auth/register', { email: 'server@example.test', password: login.password }, { 'X-Forwarded-For': '192.0.2.3' });
    assert.equal(signup.status, 200);
    assert.match(signup.headers.get('set-cookie'), /; Secure/);
    const cookie = signup.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('/api/auth/me', null, { cookie })).status, 200);
    assert.equal((await call('/api/default/posts', { text: 'Hosted draft', platform: 'x' }, { cookie })).status, 201);
    assert.equal((await call('/api/default/posts', { text: 'Forged draft', platform: 'x' }, { cookie, Origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('/api/auth/logout', {}, { cookie })).status, 200);
    assert.equal((await call('/api/auth/me', null, { cookie })).status, 401);
    // Hold 32 bodies in progress, then complete them and verify recovery.
    const open = [];
    try {
      for (let i = 0; i < 32; i++) {
        const req = httpRequest('http://127.0.0.1:' + port + '/api/auth/logout', {
          method: 'POST', agent: false, headers: { Host: 'studio.example.test', 'X-Forwarded-Proto': 'https',
            'X-Forwarded-For': '192.0.2.1', Origin: origin, Expect: '100-continue', 'Content-Length': '2' },
        });
        const result = once(req, 'response').then(([response]) => { response.resume(); return response.statusCode; });
        open.push({ req, result });
        // A local write callback alone does not establish that the server received the headers.
        const accepted = once(req, 'continue');
        req.flushHeaders();
        await accepted;
        await new Promise((resolve, reject) => req.write('{', error => error ? reject(error) : resolve()));
      }
      const overloaded = await call('/api/auth/config');
      assert.equal(overloaded.status, 503);
      assert.equal(overloaded.headers.get('retry-after'), '2');
    } finally {
      for (const { req } of open) req.end('}');
      const responses = await Promise.all(open.map(item => item.result));
      assert.ok(responses.every(status => status === 200));
    }
    assert.equal((await call('/api/auth/config')).status, 200);
    assert.match(output, /"event":"api_overload"/);
  } finally {
    if (child.exitCode === null && child.signalCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; }
    await rm(cwd, { recursive: true, force: true });
  }
});
