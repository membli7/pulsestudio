import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const localUrl = '127.0.0.1:8787';
const futureTime = () => new Date(Date.now() + 86_400_000).toISOString();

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

async function withFetchStub(stub, action) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await action();
  } finally {
    globalThis.fetch = original;
  }
}

test('health reports configuration without calling upstream', async () => {
  const response = await withFetchStub(async () => {
    throw new Error('Health must not make a network request.');
  }, () => worker.fetch(request('/api/health'), environment()));

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.configured, true);
  assert.equal(body.mode, 'local');
});

test('non-loopback hosts cannot access API routes', async () => {
  const response = await withFetchStub(async () => {
    throw new Error('A non-local request must not reach external APIs.');
  }, () => worker.fetch(request('/api/ai/image', { host: 'social.example.org' }), environment()));

  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'Poppy API access is limited to this computer.');
});

test('AI image generation proxies the prompt and returns a publishable Pollinations URL', async () => {
  let upstreamUrl = '';
  let upstreamOptions;
  const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const response = await withFetchStub(async (url, options) => {
    upstreamUrl = String(url);
    upstreamOptions = options;
    return new Response(imageBytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }, () => worker.fetch(request('/api/ai/image', {
    method: 'POST',
    body: { prompt: 'A calm studio desk', width: 768, height: 768, seed: 123 },
  }), environment()));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(response.headers.get('X-Pollinations-Seed'), '123');
  assert.equal(response.headers.get('X-Pollinations-Width'), '768');
  assert.equal(response.headers.get('X-Pollinations-Height'), '768');
  assert.equal(upstreamOptions.headers.Accept, 'image/jpeg, image/png, image/*');

  const publicUrl = response.headers.get('X-Pollinations-Url');
  assert.equal(publicUrl, upstreamUrl);
  assert.match(publicUrl, /^https:\/\/image\.pollinations\.ai\/prompt\/A%20calm%20studio%20desk\?/);
  assert.match(publicUrl, /width=768/);
  assert.match(publicUrl, /height=768/);
  assert.match(publicUrl, /seed=123/);
  assert.match(publicUrl, /safe=true/);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), imageBytes);
});

test('AI image generation clamps dimensions to the free-tier area limit', async () => {
  let upstreamUrl = '';
  const response = await withFetchStub(async (url) => {
    upstreamUrl = String(url);
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  }, () => worker.fetch(request('/api/ai/image', {
    method: 'POST',
    body: { prompt: 'A wide landscape', width: 4000, height: 4000, seed: 9 },
  }), environment()));

  assert.equal(response.status, 200);
  assert.match(upstreamUrl, /width=768/);
  assert.match(upstreamUrl, /height=768/);
});

test('AI image rate limits are reported with a retry delay', async () => {
  const response = await withFetchStub(async () => new Response('Too many requests', {
    status: 402,
    headers: { 'Retry-After': '37' },
  }), () => worker.fetch(request('/api/ai/image', {
    method: 'POST',
    body: { prompt: 'A test image' },
  }), environment()));

  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '37');
  const body = await response.json();
  assert.equal(body.code, 'pollinations_rate_limited');
  assert.equal(body.retryAfter, 37);
});

test('AI caption generation sends a guarded prompt to Pollinations and returns plain text', async () => {
  let upstreamUrl = '';
  let upstreamBody;
  const response = await withFetchStub(async (url, options) => {
    upstreamUrl = String(url);
    upstreamBody = JSON.parse(options.body);
    return new Response('Launch day is here. #Poppy\n', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }, () => worker.fetch(request('/api/ai/text', {
    method: 'POST',
    body: { kind: 'caption', topic: 'Launching Poppy 2.0', text: '', tone: 'bold', channel: 'Instagram' },
  }), environment()));

  assert.equal(response.status, 200);
  assert.equal(upstreamUrl, 'https://text.pollinations.ai/');
  assert.equal(upstreamBody.messages[0].role, 'system');
  assert.match(upstreamBody.messages[0].content, /Never invent facts/);
  assert.match(upstreamBody.messages[1].content, /Launching Poppy 2\.0/);
  assert.match(upstreamBody.messages[1].content, /Instagram/);
  assert.deepEqual(await response.json(), { text: 'Launch day is here. #Poppy', kind: 'caption' });
});

test('AI text requests require a topic or draft before contacting Pollinations', async () => {
  const response = await withFetchStub(async () => {
    throw new Error('An empty AI request must not reach Pollinations.');
  }, () => worker.fetch(request('/api/ai/text', {
    method: 'POST',
    body: { kind: 'caption' },
  }), environment()));

  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'invalid_input');
});

test('AI image generation requires a valid prompt', async () => {
  const response = await withFetchStub(async () => {
    throw new Error('Empty or invalid prompt must not reach Pollinations.');
  }, () => worker.fetch(request('/api/ai/image', {
    method: 'POST',
    body: { prompt: 'a' }, // Too short
  }), environment()));

  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'invalid_input');
});

test('messages GET returns local conversations', async () => {
  const response = await worker.fetch(request('/api/messages'), environment());

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.ok(Array.isArray(body.conversations));
  assert.ok(body.lastChecked);
});

test('messages POST accepts message data (local storage)', async () => {
  const response = await withFetchStub(async () => {
    throw new Error('Message API is local only.');
  }, () => worker.fetch(request('/api/messages', {
    method: 'POST',
    body: { recipient: 'Test', text: 'Hello' },
  }), environment()));

  assert.equal(response.status, 200);
});

test('AI image text requests require min 3 char prompt', async () => {
  const response = await withFetchStub(async () => {
    throw new Error('Prompt too short.');
  }, () => worker.fetch(request('/api/ai/image', {
    method: 'POST',
    body: { prompt: 'ab' },
  }), environment()));

  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'invalid_input');
});