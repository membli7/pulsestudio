import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { BrowserWorkerClient, browserWorkflow } from '../src/posting/browserWorkerClient.js';
import { localApi } from '../src/localApi.js';

const file = fileURLToPath(new URL('./fixtures/browser-worker.mjs', import.meta.url));
const channel = { id: 'account-a', platform: 'x', handle: '@synthetic' };

test('worker is separate, excludes secrets, rejects crashed submission and requires acknowledgement', async () => {
  const client = new BrowserWorkerClient({ file, timeoutMs: 5000 });
  const previous = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_SECRET = 'must-not-reach-worker';
  try {
    assert.equal(client.child, null);
    assert.equal((await client.status('user-a', channel)).status, 'closed');
    assert.equal(client.child, null, 'read-only closed status does not start a worker');
    await client.open('user-a', channel);
    const info = await client.request('inspect', []);
    assert.notEqual(info.pid, process.pid);
    assert.equal(info.secret, null);
    await client.prepare('user-a', channel, 'Synthetic post');
    const exited = once(client.child, 'exit');
    await assert.rejects(client.confirm('user-a', channel, 'fixture-approval', true), /not replayed/);
    await exited;
    assert.equal(client.pending.size, 0);
    assert.equal((await client.status('user-a', channel)).status, 'interrupted');
    await assert.rejects(client.open('user-a', channel), /pending submission/);
    await client.close('user-a', channel);
    await client.open('user-a', channel);
    assert.notEqual((await client.request('inspect', [])).pid, info.pid);
    assert.equal((await client.status('user-a', channel)).review, null);
  } finally {
    await client.shutdown();
    if (previous === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = previous;
  }
});

test('hung commands time out and the worker can be replaced without replay', async () => {
  const client = new BrowserWorkerClient({ file, timeoutMs: 5000, shutdownMs: 100 });
  try {
    await client.open('user-a', channel);
    // Only the intentionally hung command needs a short timeout.
    client.timeoutMs = 300;
    const exited = once(client.child, 'exit');
    await assert.rejects(client.request('hang', []), /timed out/);
    await exited;
    assert.equal(client.child, null);
    assert.equal(client.pending.size, 0);
    assert.equal((await client.status('user-a', channel)).status, 'interrupted');
  } finally { await client.shutdown(); }
});

test('production worker handles IPC while API login and drafts survive its exit', async () => {
  process.env.POPPY_TEST_MEMORY_DB = '1';
  async function call(path, method = 'GET', body, cookie) {
    return localApi(new Request(`http://127.0.0.1:8787/api/${path}`, { method, headers: { ...(cookie ? { cookie } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  }
  try {
    const response = await call('auth/register', 'POST', { email: 'worker@example.test', password: 'long worker password' });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.equal((await browserWorkflow.request('status', ['user-a', channel])).status, 'closed');
    const exited = once(browserWorkflow.child, 'exit');
    browserWorkflow.child.kill('SIGKILL');
    await exited;
    assert.equal((await call('auth/me', 'GET', null, cookie)).status, 200);
    assert.equal((await call('default/posts', 'POST', { text: 'API still saves drafts', platform: 'x' }, cookie)).status, 201);
    assert.equal((await (await call('default/posts', 'GET', null, cookie)).json()).posts.length, 1);
    assert.equal((await browserWorkflow.request('status', ['user-a', channel])).status, 'closed');
  } finally { await browserWorkflow.shutdown(); }
});
