import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

function request(path, { method = 'GET', body, host = '127.0.0.1:8787' } = {}) {
  return new Request(`http://${host}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function environment() {
  return {
    ASSETS: { fetch: async () => new Response('Poppy assets') },
    defaultConversations: [
      { id: 'conv-1', recipient: 'Test User', messages: [], unread: false, updatedAt: new Date().toISOString() },
    ],
  };
}

test('messages endpoint returns seeded conversations and lastChecked timestamp', async () => {
  const response = await worker.fetch(request('/api/messages'), environment());
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.ok(Array.isArray(data.conversations));
  assert.ok(data.conversations.length >= 1);
  assert.ok(typeof data.lastChecked === 'string');
});

test('messages POST accepts message data (local storage)', async () => {
  const payload = {
    recipient: 'Kiprono Koech',
    handle: '@kiprono_dev',
    channel: 'Direct',
    text: 'Hello Kiprono! Welcome to Poppy Social Studio.',
  };
  const response = await worker.fetch(request('/api/messages', {
    method: 'POST',
    body: payload,
  }), environment());

  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.message, 'Messages are stored locally.');
});

test('checking messages endpoint returns basic info', async () => {
  const checkResponse = await worker.fetch(request('/api/messages/check'), environment());
  assert.equal(checkResponse.status, 200);
  const data = await checkResponse.json();
  assert.equal(data.ok, true);
});