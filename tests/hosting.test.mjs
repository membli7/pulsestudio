import test from 'node:test';
import assert from 'node:assert/strict';
import { hostingConfig, requestContext } from '../src/auth/hosting.js';
import { localApi } from '../src/localApi.js';

process.env.POPPY_TEST_MEMORY_DB = '1';
process.env.POPPY_PUBLISHING_MODE = 'companion';
const origin = 'https://studio.example.test';
const env = { POPPY_PUBLIC_ORIGIN: origin, POPPY_TRUSTED_PROXIES: '127.0.0.1,::1', POPPY_PUBLISHING_MODE: 'companion' };
const config = hostingConfig(env);
function incoming(headers = {}, peer = '127.0.0.1', target = '/api/auth/config') {
  return { url: target, socket: { remoteAddress: peer }, headers: { host: 'studio.example.test', 'x-forwarded-proto': 'https', 'x-forwarded-for': '192.0.2.1', ...headers } };
}
const call = (route, method = 'GET', body, headers = {}) => localApi(new Request(`${origin}/api/${route}`, {
  method, headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
  ...(body ? { body: JSON.stringify(body) } : {}),
}), { config, clientAddress: '192.0.2.10' });

test('hosted configuration fails closed for unsafe origins, binding, proxy and OAuth settings', () => {
  for (const value of ['http://studio.example.test', 'https://*.example.test', 'https://a:b@studio.example.test', origin + '/path', origin + '?', origin + '#']) {
    assert.throws(() => hostingConfig({ ...env, POPPY_PUBLIC_ORIGIN: value }));
  }
  for (const value of ['', '*', '127.0.0.0/8', 'localhost', '127.0.0.1,']) assert.throws(() => hostingConfig({ ...env, POPPY_TRUSTED_PROXIES: value }));
  assert.throws(() => hostingConfig({ POPPY_HOST: '0.0.0.0' }));
  assert.throws(() => hostingConfig({ ...env, POPPY_PUBLISHING_MODE: 'local-browser' }));
  assert.throws(() => hostingConfig({ ...env, GOOGLE_CLIENT_ID: 'test' }));
  assert.throws(() => hostingConfig({ ...env, GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test', GOOGLE_REDIRECT_URI: 'https://other.example/api/auth/google/callback' }));
  assert.equal(hostingConfig({ ...env, POPPY_HOST: '0.0.0.0' }).bindHost, '0.0.0.0');
  assert.equal(hostingConfig({}).origin, null);
});

test('only a configured proxy with exact host, HTTPS and one client IP is accepted', () => {
  assert.deepEqual(requestContext(incoming(), config), { url: origin + '/api/auth/config', clientAddress: '192.0.2.1' });
  assert.equal(requestContext(incoming({}, '::ffff:127.0.0.1'), config).clientAddress, '192.0.2.1');
  assert.throws(() => requestContext(incoming({}, '192.0.2.99'), config), /trusted HTTPS proxy/);
  for (const headers of [
    { host: 'evil.example', 'x-forwarded-host': 'studio.example.test' },
    { host: 'studio.example.test:444' }, { 'x-forwarded-proto': 'http' },
    { 'x-forwarded-proto': 'https,http' }, { 'x-forwarded-for': 'garbage' },
    { 'x-forwarded-for': '192.0.2.1, 192.0.2.2' }, { 'x-forwarded-for': undefined },
  ]) assert.throws(() => requestContext(incoming(headers), config));
  for (const target of ['https://evil.example/', '//evil.example/', '/\\evil.example/', '/#fragment']) assert.throws(() => requestContext(incoming({}, '127.0.0.1', target), config));
  const local = requestContext(incoming({ host: 'localhost:8787', 'x-forwarded-for': '192.0.2.200' }), hostingConfig({}));
  assert.equal(local.clientAddress, '127.0.0.1', 'local mode ignores spoofed forwarding headers');
});

test('hosted requests reject alternate origins and missing or cross-site write provenance', async () => {
  assert.equal((await call('auth/config')).status, 200);
  for (const target of ['http://studio.example.test', 'https://studio.example.test:444', 'http://127.0.0.1:8787']) {
    assert.equal((await localApi(new Request(target + '/api/auth/config'), { config })).status, 403);
  }
  for (const Origin of ['https://evil.example', 'https://sub.studio.example.test', 'null', 'http://localhost:5173']) {
    assert.equal((await call('auth/config', 'GET', null, { Origin })).status, 403);
  }
  const write = headers => localApi(new Request(origin + '/api/auth/logout', { method: 'POST', headers }), { config });
  assert.equal((await write({})).status, 403);
  assert.equal((await write({ Referer: 'https://studio.example.test.evil.example/' })).status, 403);
  assert.equal((await write({ Origin: origin, 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await write({ Referer: origin + '/settings' })).status, 200);
});

test('hosted sessions use Secure cookies, isolate workspaces and revoke logout', async () => {
  const accounts = [];
  for (const email of ['hosted-one@example.test', 'hosted-two@example.test']) {
    const result = await call('auth/register', 'POST', { email, password: 'hosted synthetic password' });
    assert.equal(result.status, 200);
    assert.match(result.headers.get('set-cookie'), /; Secure(?:;|$)/);
    assert.match(result.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Path=\//);
    accounts.push({ cookie: result.headers.get('set-cookie').split(';')[0], ...(await result.json()) });
  }
  const [one, two] = accounts;
  const created = await call('default/posts', 'POST', { text: 'Private hosted draft', platform: 'x' }, { cookie: one.cookie });
  assert.equal(created.status, 201);
  const { post } = await created.json();
  assert.deepEqual((await (await call('default/posts', 'GET', null, { cookie: two.cookie })).json()).posts, []);
  assert.equal((await call(`${one.user.id}/posts`, 'GET', null, { cookie: two.cookie })).status, 404);
  assert.equal((await call(`default/posts/${post.id}`, 'DELETE', null, { cookie: two.cookie })).status, 404);
  const logout = await call('auth/logout', 'POST', null, { cookie: one.cookie });
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0; Secure/);
  assert.equal((await call('auth/me', 'GET', null, { cookie: one.cookie })).status, 401);
  const login = await call('auth/login', 'POST', { email: one.user.email, password: 'hosted synthetic password' });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /; Secure/);
});

test('hosted AI remains authenticated and forwards only through the validated workspace API', async () => {
  const payload = { kind: 'caption', topic: 'Synthetic hosted caption' };
  assert.equal((await call('default/ai/text', 'POST', payload)).status, 401);
  const signup = await call('auth/register', 'POST', { email: 'hosted-ai@example.test', password: 'hosted synthetic password' });
  const headers = { cookie: signup.headers.get('set-cookie').split(';')[0] };
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls++; return new Response('Synthetic response'); };
  try {
    assert.equal((await call('default/ai/text', 'POST', payload, { ...headers, Origin: 'https://evil.example' })).status, 403);
    assert.equal(upstreamCalls, 0);
    assert.equal((await call('default/ai/text', 'POST', payload, headers)).status, 200);
    assert.equal(upstreamCalls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('hosted OAuth sets Secure state/session cookies and preserves browser binding and replay protection', async () => {
  const keys = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'];
  const previous = keys.map(key => process.env[key]);
  const originalFetch = globalThis.fetch;
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'synthetic-client', GOOGLE_CLIENT_SECRET: 'synthetic-secret', GOOGLE_REDIRECT_URI: origin + '/api/auth/google/callback' });
  try {
    const start = await call('auth/google/start');
    assert.equal(start.status, 302);
    assert.match(start.headers.get('set-cookie'), /; Secure/);
    const target = new URL(start.headers.get('location'));
    assert.equal(target.searchParams.get('redirect_uri'), origin + '/api/auth/google/callback');
    assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
    const route = `auth/google/callback?state=${target.searchParams.get('state')}&code=fake`;
    assert.equal((await call(route)).status, 400);
    globalThis.fetch = async (url, options) => {
      if (String(url).includes('/token')) {
        assert.ok(options.body.get('code_verifier'));
        return Response.json({ access_token: 'mock' });
      }
      return Response.json({ sub: 'hosted-mock-google', email: 'hosted-google@example.test', email_verified: true });
    };
    const headers = { cookie: start.headers.get('set-cookie').split(';')[0] };
    const callback = await call(route, 'GET', null, headers);
    assert.equal(callback.status, 302);
    assert.match(callback.headers.get('set-cookie'), /; Secure/);
    assert.equal((await call(route, 'GET', null, headers)).status, 400);
  } finally {
    globalThis.fetch = originalFetch;
    keys.forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; });
  }
});
