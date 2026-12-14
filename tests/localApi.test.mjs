import test from 'node:test';
import assert from 'node:assert/strict';
import { localApi } from '../src/localApi.js';
import { getDb } from '../src/db.js';
import { browserWorkflow } from '../src/posting/browserWorkerClient.js';
process.env.POPPY_TEST_MEMORY_DB = '1';

async function call(path, method = 'GET', body, cookie, extra = {}) {
  return localApi(new Request(`http://127.0.0.1:8787/api/${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) }));
}
test('password changes, recovery and global logout revoke only the intended sessions', async () => {
  const credentials = { email: 'recover@example.test', password: 'initial password' };
  const post = (route, body, cookie) => call('auth/' + route, 'POST', body, cookie);
  const session = async (route, body) => {
    const response = await post(route, body);
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const me = async cookie => (await call('auth/me', 'GET', null, cookie)).status;
  const a = await session('register', credentials);
  const b = await session('login', credentials);
  const other = await session('register', { ...credentials, email: 'unrelated@example.test' });
  const issue = async (cookie, currentPassword) => (await (await post('recovery-code', { currentPassword }, cookie)).json()).code;
  assert.equal(await issue(a, 'wrong'), undefined);
  const first = await issue(a, credentials.password);
  const code = await issue(a, credentials.password);
  assert.match(code, /^[a-f0-9]{64}$/);
  assert.notEqual(code, first);
  assert.notEqual(getDb('_auth').prepare('SELECT digest FROM recovery_codes').get().digest, code);
  const reset = { email: credentials.email, password: 'recovered password', code };
  assert.equal((await post('recover', { ...reset, code: first })).status, 400);
  assert.equal((await post('recover', { ...reset, email: 'unrelated@example.test' })).status, 400);
  assert.equal(await me(a), 200);
  const attempts = await Promise.all([post('recover', reset), post('recover', reset)]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 400]);
  assert.equal(await me(a), 401);
  assert.equal(await me(b), 401);
  assert.equal((await post('login', credentials)).status, 401);
  const c = await session('login', reset);
  const next = await issue(c, reset.password);
  const updated = { email: credentials.email, password: 'another new password' };
  assert.equal((await post('password', { ...updated, currentPassword: 'incorrect' }, c)).status, 400);
  assert.equal((await post('password', { ...updated, currentPassword: reset.password }, c)).status, 200);
  assert.equal(await me(c), 401);
  assert.equal((await post('recover', { ...reset, code: next })).status, 400);
  assert.equal((await post('login', reset)).status, 401);
  const d = await session('login', updated);
  const e = await session('login', updated);
  assert.equal((await post('logout-all', {}, d)).status, 200);
  assert.equal(await me(d), 401);
  assert.equal(await me(e), 401);
  assert.equal(await me(other), 200);
});

test('authenticated workspace lifecycle, isolation, validation and session revocation', async () => {
  assert.equal((await call('default/posts')).status, 401);
  const first = await call('auth/register', 'POST', { email: 'one@example.test', password: 'a long test password' });
  assert.equal(first.status, 200);
  const firstCookie = first.headers.get('set-cookie').split(';')[0];
  assert.match(first.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const user = (await first.json()).user;
  const second = await call('auth/register', 'POST', { email: 'two@example.test', password: 'another long password' });
  const secondCookie = second.headers.get('set-cookie').split(';')[0];
  const stale = { 'X-Poppy-Owner': user.id };
  assert.equal((await call('default/posts', 'POST', { text: 'private' }, secondCookie, stale)).status, 409);
  assert.equal((await call('auth/logout', 'POST', {}, secondCookie, stale)).status, 409);
  assert.equal((await call('auth/me', 'GET', null, firstCookie, stale)).status, 200);
  const created = await call('default/posts', 'POST', { text: 'Test caption', platform: 'x', status: 'draft' }, firstCookie);
  assert.equal(created.status, 201);
  const { post } = await created.json();
  const oversized = 'data:image/png;base64,' + 'a'.repeat(6000000);
  assert.equal((await call('default/posts/' + post.id, 'PUT', { text: 'changed', imageUrl: oversized }, firstCookie)).status, 400);
  const original = await (await call('default/posts/' + post.id, 'GET', null, firstCookie)).json();
  assert.equal(original.post.text, 'Test caption');
  assert.equal(original.post.imageUrl, '');
  assert.ok(post.createdAt); assert.equal(post.text, 'Test caption');
  assert.equal((await (await call('default/posts', 'GET', null, secondCookie)).json()).posts.length, 0);
  assert.equal((await call(`${user.id}/posts`, 'GET', null, secondCookie)).status, 404);
  assert.equal((await call(`default/posts/${post.id}`, 'PUT', { text: 'Edited', platform: 'whatsapp', status: 'scheduled', dueAt: new Date(Date.now()+3600000).toISOString() }, firstCookie)).status, 200);
  const listed = (await (await call('default/posts', 'GET', null, firstCookie)).json()).posts;
  assert.equal(listed.length, 1); assert.equal(listed[0].text, 'Edited'); assert.ok(listed[0].dueAt); assert.equal(listed[0].isLocalDraft, false);
  assert.equal((await call('default/posts', 'POST', { text: 'Invalid schedule', status: 'scheduled', dueAt: 'invalid' }, firstCookie)).status, 400);
  assert.equal((await call('default/posts/publish-now', 'POST', { text: 'No auto publishing' }, firstCookie)).status, 409);
  assert.equal((await call('default/messages', 'POST', { text: 'No fake delivery' }, firstCookie)).status, 409);
  assert.equal((await call('default/ideas', 'POST', { text: 'A real persisted idea' }, firstCookie)).status, 201);
  assert.equal((await (await call('default/ideas', 'GET', null, firstCookie)).json()).ideas.length, 1);
  const channelResponse = await call('default/channels', 'POST', { platform: 'instagram', handle: '@test' }, firstCookie);
  assert.equal(channelResponse.status, 201);
  const { channel } = await channelResponse.json();
  const route = 'default/channels/' + channel.id;
  assert.equal((await call(route, 'PATCH', { handle: '@renamed' }, firstCookie)).status, 200);
  assert.equal((await call(route, 'PUT', { platform: 'x', handle: '@wrong' }, firstCookie)).status, 400);
  assert.equal((await call(route, 'PATCH', { handle: '@other' }, secondCookie)).status, 404);
  const accounts = (await (await call('default/channels', 'GET', null, firstCookie)).json()).channels;
  assert.deepEqual(accounts.map(c => [c.id, c.handle]), [[channel.id, '@renamed']]);
  assert.equal((await (await call(`default/channels/${channel.id}/browser/status`, 'GET', null, firstCookie)).json()).status, 'closed');
  assert.equal((await call(`default/channels/${channel.id}/browser/open`, 'POST', {}, secondCookie)).status, 404);
  assert.equal((await call(`default/channels/${channel.id}/browser/confirm`, 'POST', { confirmed: true, reviewId: 'invented' }, firstCookie)).status, 409);
  assert.equal((await call(`default/channels/${channel.id}/browser/prepare`, 'GET', null, firstCookie)).status, 405);
  getDb(user.id).prepare("UPDATE posts SET status='published' WHERE id=?").run(post.id);
  assert.equal((await call('default/posts/' + post.id, 'PUT', { text: 'Overwrite' }, firstCookie)).status, 409);
  assert.equal((await call(`default/posts/${post.id}`, 'DELETE', null, firstCookie)).status, 200);
  assert.equal((await (await call('default/posts', 'GET', null, firstCookie)).json()).posts.length, 0);
  assert.equal((await call('auth/logout', 'POST', null, firstCookie)).status, 200);
  assert.equal((await call('auth/me', 'GET', null, firstCookie)).status, 401);
  assert.equal((await call('auth/login', 'POST', { email: 'one@example.test', password: 'wrong password long' })).status, 401);
  assert.equal((await call('auth/login', 'POST', { email: 'one@example.test', password: 'a long test password' })).status, 200);
});
test('logout revokes access before browser cleanup fails or stalls', async t => {
  for (const mode of ['busy', 'stalled']) {
    const signup = await call('auth/register', 'POST', { email: mode + '@example.test', password: 'synthetic test password' });
    const cookie = signup.headers.get('set-cookie').split(';')[0];
    let signalStart;
    const started = new Promise(resolve => { signalStart = resolve; });
    const cleanup = t.mock.method(browserWorkflow, 'closeUser', async () => {
      signalStart();
      if (mode === 'busy') throw Object.assign(new Error('busy'), { status: 409 });
      return new Promise(() => {});
    });
    const pending = call('auth/logout', 'POST', null, cookie);
    await started;
    assert.equal((await call('auth/me', 'GET', null, cookie)).status, 401);
    const response = await pending;
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /^poppy_session=;.*Max-Age=0/);
    assert.match((await response.json()).warning, /close them manually/);
    assert.equal((await call('default/posts', 'GET', null, cookie)).status, 401);
    cleanup.mock.restore();
  }
});

test('companion storage scope expires on logout and changes on fresh sign-in', async () => {
  const account = { email: 'companion@example.test', password: 'synthetic companion password' };
  const signup = await call('auth/register', 'POST', account);
  const cookie = signup.headers.get('set-cookie').split(';')[0];
  const check = token => call('auth/companion', 'GET', null, token);
  const first = await (await check(cookie)).json();
  assert.equal(first.owner, (await signup.json()).user.id);
  assert.match(first.scope, /^[a-f0-9]{64}$/);
  assert.notEqual(first.scope, cookie.split('=')[1]);
  assert.deepEqual(await (await check(cookie)).json(), first);
  await call('auth/logout', 'POST', null, cookie);
  assert.equal((await check(cookie)).status, 401);
  const login = await call('auth/login', 'POST', account);
  const next = await (await check(login.headers.get('set-cookie').split(';')[0])).json();
  assert.equal(next.owner, first.owner);
  assert.notEqual(next.scope, first.scope);
});

test('origin checks and path validation', async () => {
  assert.equal((await call('auth/register', 'POST', { email: 'evil@example.test', password: 'long enough password' }, null, { Origin: 'https://attacker.example' })).status, 403);
  assert.throws(() => getDb('../../escape'), /Invalid workspace/);
  assert.equal((await call('auth/google/callback?state=invalid&code=fake')).status, 400);
});

test('Google code exchange is browser-bound, uses PKCE, and rejects replay', async () => {
  const prior = { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET, redirect: process.env.GOOGLE_REDIRECT_URI, fetch: globalThis.fetch };
  process.env.GOOGLE_CLIENT_ID = 'test-client'; process.env.GOOGLE_CLIENT_SECRET = 'test-secret'; process.env.GOOGLE_REDIRECT_URI = 'http://127.0.0.1:8787/api/auth/google/callback';
  try {
    const start = await call('auth/google/start');
    assert.equal(start.status, 302);
    const target = new URL(start.headers.get('location'));
    const state = target.searchParams.get('state');
    const oauthCookie = start.headers.get('set-cookie').split(';')[0];
    assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
    assert.equal((await call(`auth/google/callback?state=${state}&code=fake`)).status, 400);
    globalThis.fetch = async (url, options) => {
      if (String(url).includes('/token')) {
        assert.ok(options.body.get('code_verifier'));
        assert.equal(options.body.get('redirect_uri'), process.env.GOOGLE_REDIRECT_URI);
        return Response.json({ access_token: 'stub-token' });
      }
      assert.equal(options.headers.Authorization, 'Bearer stub-token');
      return Response.json({ sub: 'google-test-subject', email: 'google@example.test', email_verified: true });
    };
    const signedIn = await call(`auth/google/callback?state=${state}&code=fake`, 'GET', null, oauthCookie);
    assert.equal(signedIn.status, 302);
    const cookie = signedIn.headers.get('set-cookie').split(';')[0];
    assert.equal((await (await call('auth/me', 'GET', null, cookie)).json()).user.email, 'google@example.test');
    assert.equal((await call(`auth/google/callback?state=${state}&code=fake`, 'GET', null, oauthCookie)).status, 400);
  } finally {
    globalThis.fetch = prior.fetch;
    for (const [key, value] of [['GOOGLE_CLIENT_ID', prior.id], ['GOOGLE_CLIENT_SECRET', prior.secret], ['GOOGLE_REDIRECT_URI', prior.redirect]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
