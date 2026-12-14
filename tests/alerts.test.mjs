import test from 'node:test';
import assert from 'node:assert/strict';
import { alertDestination, deliverAlert } from '../src/capacity.js';

test('alert delivery requires TLS, omits workspace data and retries transient failures', async () => {
  for (const value of ['http://example.test', 'https://user:pass@example.test/', 'bad'])
    assert.throws(() => alertDestination(value));
  const url = alertDestination('https://alerts.example.test/receive');
  let calls = 0;
  const ok = await deliverAlert(url, { event: 'storage_full', status: 507, jobId: 'private' }, async (target, options) => {
    assert.equal(target, url);
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), { service: 'poppy', event: 'storage_full', status: 507 });
    return new Response(null, { status: ++calls === 1 ? 503 : 204 });
  });
  assert.ok(ok);
  assert.equal(calls, 2);
});
