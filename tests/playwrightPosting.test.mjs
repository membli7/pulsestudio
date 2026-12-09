import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_PLATFORMS, getPlatformMeta } from '../src/posting/platforms.js';
import { postingService } from '../src/posting/poster.js';
import { SessionManager } from '../src/posting/sessionManager.js';
import { postScheduler } from '../src/posting/scheduler.js';
import { getDb } from '../src/db.js';
import worker from '../worker/index.js';

// Each tenant gets a private in-memory database for this test process.
process.env.POPPY_TEST_MEMORY_DB = '1';

test('supported platforms registry includes all requested social platforms', () => {
  const expected = ['x', 'linkedin', 'facebook', 'instagram', 'threads', 'youtube', 'fed'];
  for (const plat of expected) {
    assert.ok(SUPPORTED_PLATFORMS[plat], `Platform ${plat} is registered`);
    assert.ok(SUPPORTED_PLATFORMS[plat].composeUrl, `Platform ${plat} has a composeUrl`);
    assert.ok(SUPPORTED_PLATFORMS[plat].charLimit > 0, `Platform ${plat} has a charLimit`);
  }
});

test('getPlatformMeta returns platform info or fallback', () => {
  const x = getPlatformMeta('x');
  assert.equal(x.id, 'x');
  assert.equal(x.charLimit, 280);

  const custom = getPlatformMeta('unknown-social');
  assert.equal(custom.id, 'unknown-social');
  assert.ok(custom.composeUrl);
});

test('SessionManager provides isolated session directories per platform', () => {
  const xDir = SessionManager.getSessionDir('tenant-a', 'x');
  const liDir = SessionManager.getSessionDir('tenant-a', 'linkedin');
  assert.notEqual(xDir, liDir);
  assert.match(xDir, /x/);
  assert.match(liDir, /linkedin/);
});

test('PostingService rejects empty posts', async () => {
  await assert.rejects(
    async () => {
      await postingService.publish({
        post: { text: '', imageUrl: '' },
        platform: 'x',
        dryRun: true,
      });
    },
    /text or image required/i
  );
});

test('PostingService dry-run succeeds for all major social platforms', async () => {
  const platforms = ['x', 'linkedin', 'facebook', 'instagram', 'threads', 'youtube', 'fed'];
  for (const plat of platforms) {
    const result = await postingService.publish({
      post: {
        id: `test-${plat}`,
        title: `Test Post for ${plat}`,
        text: `Automated test post for ${plat} via Playwright!`,
        imageUrl: 'https://image.pollinations.ai/prompt/sample.jpg',
      },
      platform: plat,
      tenantId: 'test-dryrun',
      dryRun: true,
    });

    assert.equal(result.success, true, `DryRun should succeed for ${plat}`);
    assert.equal(result.status, 'published');
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].platform, plat);
  }
});

test('PostingService supports multi-platform publishing (all)', async () => {
  const result = await postingService.publish({
    post: {
      id: 'multi-test',
      title: 'Multi post',
      text: 'Broadcasting across all channels',
    },
    platform: 'all',
    tenantId: 'test-multi',
    dryRun: true,
  });

  assert.equal(result.success, true);
  assert.ok(result.platforms.length >= 5);
  assert.equal(result.results.length, result.platforms.length);
});

test('PostScheduler finds and publishes due posts', async () => {
  const db = getDb('test-scheduler');
  db.prepare('DELETE FROM posts').run();

  const dueIso = new Date(Date.now() - 60000).toISOString();
  db.prepare(`
    INSERT INTO posts (id, user_id, title, text, platform, status, due_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('sched-post-1', 'user-1', 'Scheduled Post', 'Ready to go live', 'threads', 'scheduled', dueIso, new Date().toISOString());

  // Using dryRun simulation for network-independent test
  process.env.PLAYWRIGHT_SIMULATION = 'true';
  const processed = await postScheduler.checkAndPublishDuePosts('test-scheduler');
  delete process.env.PLAYWRIGHT_SIMULATION;

  assert.equal(processed.length, 1);
  assert.equal(processed[0].postId, 'sched-post-1');
  assert.equal(processed[0].success, true);

  const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get('sched-post-1');
  assert.equal(updated.status, 'published');
  assert.ok(updated.published_at);
});

test('Worker API handles /api/posts/platforms and /api/posts/publish-now', async () => {
  function makeReq(path, method = 'GET', body) {
    return new Request(`http://127.0.0.1:8787${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:8787',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  // 1. Platforms route
  const platRes = await worker.fetch(makeReq('/api/default/posts/platforms'), {});
  assert.equal(platRes.status, 200);
  const platData = await platRes.json();
  assert.ok(Array.isArray(platData.platforms));
  assert.ok(platData.platforms.length >= 7);

  // 2. Publish-now route (with dryRun)
  const pubRes = await worker.fetch(
    makeReq('/api/default/posts/publish-now', 'POST', {
      text: 'Instant Playwright Publish Test',
      platform: 'x',
      dryRun: true,
    }),
    {}
  );
  assert.equal(pubRes.status, 200);
  const pubData = await pubRes.json();
  assert.equal(pubData.ok, true);
  assert.equal(pubData.result.status, 'published');
  assert.equal(pubData.post.status, 'published');
});

test('SessionManager and Channels API connect and manage Instagram handles', async () => {
  function makeReq(path, method = 'GET', body) {
    return new Request(`http://127.0.0.1:8787${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:8787',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  // 1. Connect Instagram handle
  const connectRes = await worker.fetch(
    makeReq('/api/default/channels/connect-instagram', 'POST', {
      handle: '@poppystudio_official',
      simulation: true,
    }),
    {}
  );
  assert.equal(connectRes.status, 200);
  const connectData = await connectRes.json();
  assert.equal(connectData.ok, true);
  assert.equal(connectData.channel.handle, '@poppystudio_official');
  assert.equal(connectData.channel.service, 'instagram');
  assert.equal(connectData.channel.status, 'connected');

  // 2. List channels
  const listRes = await worker.fetch(makeReq('/api/default/channels'), {});
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.ok(Array.isArray(listData.channels));
  const found = listData.channels.find((c) => c.handle === '@poppystudio_official');
  assert.ok(found, 'Connected Instagram handle should be listed');

  // 3. Verify session
  process.env.PLAYWRIGHT_SIMULATION = 'true';
  const verifyRes = await worker.fetch(
    makeReq('/api/default/channels/verify-instagram', 'POST', {
      handle: 'poppystudio_official',
    }),
    {}
  );
  delete process.env.PLAYWRIGHT_SIMULATION;
  assert.equal(verifyRes.status, 200);
  const verifyData = await verifyRes.json();
  assert.equal(verifyData.ok, true);
  assert.equal(verifyData.loggedIn, true);

  // 4. Disconnect channel
  const delRes = await worker.fetch(
    makeReq(`/api/default/channels/${connectData.channel.id}`, 'DELETE'),
    {}
  );
  assert.equal(delRes.status, 200);
  const delData = await delRes.json();
  assert.equal(delData.ok, true);

  // 5. Verify disconnected
  const listAfter = await worker.fetch(makeReq('/api/default/channels'), {});
  const listAfterData = await listAfter.json();
  const foundAfter = listAfterData.channels.find((c) => c.id === connectData.channel.id);
  assert.equal(foundAfter, undefined, 'Channel should be removed after disconnect');
});

