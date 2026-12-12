import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildCompanion, studioOrigin } from '../scripts/build-companion.mjs';
import { publishingMode } from '../src/posting/publishingMode.js';
import { localApi } from '../src/localApi.js';
import { browserWorkflow } from '../src/posting/browserWorkerClient.js';
process.env.POPPY_TEST_MEMORY_DB = '1';

test('companion packages allow only the selected origin and reject unsafe configuration', async () => {
  for (const value of ['https://*.example.test', 'http://studio.example.test', 'https://user:pass@studio.example.test', 'https://studio.example.test/path', 'https://studio.example.test/?x=1', 'https://studio.example.test/#x', 'file:///tmp']) {
    assert.throws(() => studioOrigin(value));
  }
  const folder = await mkdtemp(path.join(os.tmpdir(), 'poppy-companion-'));
  try {
    await buildCompanion('https://studio.example.test:8443', folder);
    const manifest = JSON.parse(await readFile(path.join(folder, 'manifest.json')));
    assert.deepEqual(manifest.host_permissions, ['https://studio.example.test/*']);
    assert.deepEqual(manifest.content_scripts[0].js, ['config.js', 'bridge.js']);
    assert.match(await readFile(path.join(folder, 'config.js'), 'utf8'), /https:\/\/studio.example.test:8443/);
    assert.match(await readFile(path.join(folder, 'bridge.js'), 'utf8'), /location.origin === globalThis.POPPY_STUDIO_ORIGIN/);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test('companion mode keeps drafts and identity but never dispatches managed browser actions', async () => {
  const previous = process.env.POPPY_PUBLISHING_MODE;
  const originals = {};
  let calls = 0;
  for (const method of ['open', 'status', 'prepare', 'confirm', 'close', 'closeUser']) {
    originals[method] = browserWorkflow[method];
    browserWorkflow[method] = async () => { calls++; throw Error('Unexpected managed browser call'); };
  }
  process.env.POPPY_PUBLISHING_MODE = 'companion';
  let cookie;
  async function call(route, method = 'GET', body) {
    return localApi(new Request('http://127.0.0.1:8787/api/' + route, { method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) }));
  }
  try {
    const registered = await call('auth/register', 'POST', { email: 'companion@example.test', password: 'synthetic long password' });
    cookie = registered.headers.get('set-cookie').split(';')[0];
    assert.equal((await registered.json()).user.publishingMode, 'companion');
    assert.equal((await (await call('auth/me')).json()).user.publishingMode, 'companion');
    assert.match((await (await call('auth/companion')).json()).scope, /^[a-f0-9]{64}$/);
    const { channel } = await (await call('default/channels', 'POST', { platform: 'x', handle: '@test' })).json();
    for (const action of ['open', 'status', 'prepare', 'confirm', 'close']) {
      const response = await call(`default/channels/${channel.id}/browser/${action}`, action === 'status' ? 'GET' : 'POST', action === 'status' ? undefined : {});
      assert.equal(response.status, 409);
      assert.equal((await response.json()).code, 'companion_required');
    }
    assert.equal((await call('default/posts', 'POST', { text: 'Manual review required', platform: 'x' })).status, 201);
    assert.equal((await call(`default/channels/${channel.id}`, 'DELETE')).status, 200);
    assert.equal((await call('auth/logout', 'POST')).status, 200);
    assert.equal((await call('auth/companion')).status, 401);
    assert.equal(calls, 0);
    process.env.POPPY_PUBLISHING_MODE = 'typo';
    assert.throws(publishingMode);
  } finally {
    Object.assign(browserWorkflow, originals);
    if (previous === undefined) delete process.env.POPPY_PUBLISHING_MODE;
    else process.env.POPPY_PUBLISHING_MODE = previous;
  }
});
