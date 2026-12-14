import test from 'node:test';
import assert from 'node:assert/strict';
import { localApi } from '../src/localApi.js';
import { getDb } from '../src/db.js';
import { sampleDisk } from '../src/capacity.js';
import { postsApi } from '../src/lib/api.js';

process.env.POPPY_TEST_MEMORY_DB = '1';
process.env.POPPY_PUBLISHING_MODE = 'companion';
const origin = 'https://studio.example.test';
const call = (path, cookie, body) => localApi(new Request(origin + '/api/' + path, {
  method: body ? 'POST' : 'GET', headers: { origin, cookie, 'Content-Type': 'application/json' },
  body: body && JSON.stringify(body),
}), { config: { origin } });
async function register(name) {
  const response = await call('auth/register', '', { email: name + '@example.test', password: 'synthetic test password' });
  assert.equal(response.status, 200);
  return { cookie: response.headers.get('set-cookie').split(';')[0], id: (await response.json()).user.id };
}

test('pagination preserves older reminders without downloading their images', async t => {
  const { cookie } = await register('calendar');
  const imageUrl = 'data:image/png;base64,AAAA';
  const post = { text: 'Older reminder', status: 'scheduled', dueAt: new Date(Date.now()+86400000).toISOString(), imageUrl };
  const first = (await (await call('default/posts', cookie, post)).json()).post;
  for (let i = 0; i < 101; i++) assert.equal((await call('default/posts', cookie, { text: String(i) })).status, 201);
  assert.equal((await call('default/posts?limit=101', cookie)).status, 400);
  t.mock.method(globalThis, 'fetch', path => call(path.slice(5), cookie));
  const { posts } = await postsApi.list();
  assert.equal(new Set(posts.map(p => p.id)).size, 102);
  assert.equal(posts.at(-1).hasImage, 1);
  assert.equal(posts.at(-1).imageUrl, '');
  assert.equal((await postsApi.get(first.id)).post.imageUrl, imageUrl);
  assert.equal((await call('default/posts/' + first.id, (await register('other')).cookie)).status, 404);
});

test('storage limits roll back oversized batches and recover after pressure clears', async () => {
  const { cookie, id } = await register('storage');
  await call('default/posts', cookie);
  const db = getDb(id);
  const pages = db.prepare('PRAGMA max_page_count').get().max_page_count;
  assert.equal(pages * db.prepare('PRAGMA page_size').get().page_size, 64 * 1024 * 1024);
  db.exec('PRAGMA max_page_count=64');
  const batch = { batchId: crypto.randomUUID(), text: 'scheduled', platforms: ['x','instagram','facebook'],
    dates: [new Date(Date.now()+86400000).toISOString()], imageUrl: 'data:image/png;base64,' + 'A'.repeat(100000) };
  assert.equal((await call('default/posts/batch', cookie, batch)).status, 507);
  assert.equal((await (await call('default/posts', cookie)).json()).posts.length, 0);
  db.exec('PRAGMA max_page_count=' + pages);
  assert.equal((await call('default/posts/batch', cookie, batch)).status, 200);
  sampleDisk('.', () => ({ bavail: 1, bsize: 4096 }));
  try {
    assert.equal((await call('default/posts', cookie, { text: 'blocked' })).status, 503);
    assert.equal((await (await call('default/posts', cookie)).json()).posts.length, 3);
  } finally { sampleDisk('.', () => ({ bavail: 1e6, bsize: 4096 })); }
  assert.equal((await call('default/posts', cookie, { text: 'accepted' })).status, 201);
});

test('bounded AI concurrency releases slots and cancels oversized streams', async t => {
  const accounts = await Promise.all(Array.from({ length: 5 }, (_, i) => register('ai' + i)));
  const ask = i => call('default/ai/text', accounts[i].cookie, { kind: 'caption', topic: 'Synthetic' });
  const gate = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async () => { await gate.promise; return new Response('ready'); });
  const tasks = accounts.slice(0,4).map((_, i) => ask(i));
  try {
    assert.equal((await ask(0)).status, 429);
    assert.equal((await ask(4)).status, 503);
  } finally { gate.resolve(); }
  for (const response of await Promise.all(tasks)) assert.equal(response.status, 200);
  let cancelled = false;
  globalThis.fetch.mock.mockImplementation(async () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(32768)); },
    cancel() { cancelled = true; },
  })));
  assert.equal((await (await ask(4)).json()).code, 'ai_response_too_large');
  assert.equal(cancelled, true);
  globalThis.fetch.mock.mockImplementation(async () => new Response('image', { headers: { 'content-type':'image/png', 'content-length':'5000000' } }));
  assert.equal((await call('default/ai/image', accounts[4].cookie, { prompt: 'a blue sky' })).status, 502);
});

test('normal request bursts succeed and sustained excess is isolated by workspace', async () => {
  const a = await register('burst'), b = await register('neighbor');
  for (let batch = 0; batch < 15; batch++) {
    const results = await Promise.all(Array.from({ length: 16 }, () => call('default/ideas', a.cookie)));
    assert.ok(results.every(r => r.status === 200));
  }
  const limited = await call('default/posts', a.cookie);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await call('default/posts', b.cookie)).status, 200);
});
