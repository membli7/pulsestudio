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
    assert.equal(result.status, 'simulated');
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

test('Legacy scheduler simulations never claim actual delivery', async () => {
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
  assert.equal(updated.status, 'simulated');
  assert.equal(updated.published_at, null);
});

test('legacy worker cannot publish or create false social connections', async () => {
 for (const path of ['/api/default/posts/publish-now','/api/default/channels/connect-instagram']) {
  const result = await worker.fetch(new Request(`http://127.0.0.1:8787${path}`, {method:'POST', body:JSON.stringify({dryRun:true})}), {});
  assert.equal(result.status,410);
 }
});
