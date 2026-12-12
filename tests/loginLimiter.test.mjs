import test from 'node:test';
import assert from 'node:assert/strict';
import { LoginLimiter } from '../src/auth/loginLimiter.js';
import { localApi } from '../src/localApi.js';

process.env.POPPY_TEST_MEMORY_DB = '1';

test('API throttling isolates clients and emails and returns a retry deadline', async () => {
  const login = (clientAddress, email) => localApi(new Request('http://127.0.0.1:8787/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': crypto.randomUUID() },
    body: JSON.stringify({ email, password: 'isolated-test-password' }),
  }), { clientAddress });
  for (let i = 0; i < 20; i++) assert.equal((await login('client-a', 'missing@example.test')).status, 401);
  const blocked = await login('client-a', 'missing@example.test');
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('Retry-After')) > 0);
  assert.equal((await login('client-a', 'unrelated@example.test')).status, 401);
  assert.equal((await login('client-b', 'missing@example.test')).status, 401);
});

test('failed attempts isolate accounts and clients without consuming unrelated quotas', () => {
  const limiter = new LoginLimiter();
  for (let i = 0; i < 20; i++) assert.equal(limiter.check('client-a', 'one@example.test').allowed, true);
  for (let i = 0; i < 200; i++) assert.equal(limiter.check('client-a', 'one@example.test').allowed, false);
  assert.equal(limiter.check('client-a', 'two@example.test').allowed, true);
  assert.equal(limiter.check('client-b', 'one@example.test').allowed, true);
});

test('rotating accounts cannot bypass the client quota, which expires at its deadline', () => {
  let now = 0;
  const limiter = new LoginLimiter({ now: () => now });
  for (let i = 0; i < 100; i++) assert.equal(limiter.check('client-a', `${i}@example.test`).allowed, true);
  assert.deepEqual(limiter.check('client-a', 'another@example.test'), { allowed: false, retryAfter: 60 });
  assert.equal(limiter.check('client-b', 'another@example.test').allowed, true);
  now = 59999;
  assert.equal(limiter.check('client-a', 'another@example.test').retryAfter, 1);
  now = 60000;
  assert.equal(limiter.check('client-a', 'another@example.test').allowed, true);
});

test('counter storage is bounded and expired entries release capacity', () => {
  let now = 0;
  const limiter = new LoginLimiter({ maxEntries: 2, now: () => now });
  assert.equal(limiter.check('client-a', 'one@example.test').allowed, true);
  assert.equal(limiter.check('client-b', 'two@example.test').allowed, false);
  assert.equal(limiter.buckets.size, 2);
  now = 60000;
  assert.equal(limiter.check('client-b', 'two@example.test').allowed, true);
  assert.equal(limiter.buckets.size, 2);
});
