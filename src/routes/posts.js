// src/routes/posts.js
import express from 'express';
import { getDb } from '../db.js';
import { postingService } from '../posting/poster.js';
import { SUPPORTED_PLATFORMS, getPlatformMeta } from '../posting/platforms.js';
import { SessionManager } from '../posting/sessionManager.js';

export const postsRouter = express.Router({ mergeParams: true });

function generateId(prefix = 'post') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// GET /api/:tenant/posts/platforms - get all supported social platforms
postsRouter.get('/platforms', (req, res) => {
  res.json({
    platforms: Object.values(SUPPORTED_PLATFORMS),
  });
});

// GET /api/:tenant/posts - list posts
postsRouter.get('/', (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const userId = req.session?.user?.id || 'default-user';
  const db = getDb(tenantId);
  const rows = db.prepare('SELECT * FROM posts WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  res.json({ ok: true, posts: rows });
});

// POST /api/:tenant/posts - create post (draft or scheduled)
postsRouter.post('/', (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const userId = req.session?.user?.id || 'default-user';
  const { title, text, content, imageUrl, image_url, platform, channelId, status, dueAt, due_at } = req.body;

  const postText = (text ?? content ?? '').trim();
  const postTitle = (title ?? postText.slice(0, 72) ?? 'Untitled').trim();
  const postImg = imageUrl ?? image_url ?? '';
  const postPlatform = platform ?? channelId ?? 'x';
  const postStatus = status ?? (dueAt || due_at ? 'scheduled' : 'draft');
  const postDueAt = dueAt ?? due_at ?? null;

  if (!postText && !postImg) {
    return res.status(400).json({ error: 'Text or image is required to create a post.' });
  }

  const db = getDb(tenantId);
  const id = req.body.id || generateId();
  const createdAt = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT INTO posts (id, user_id, title, text, image_url, channel_id, platform, status, due_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    id,
    userId,
    postTitle,
    postText,
    postImg,
    postPlatform,
    postPlatform,
    postStatus,
    postDueAt,
    createdAt,
    createdAt
  );

  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  res.status(201).json({ ok: true, post });
});

// POST /api/:tenant/posts/:id/publish - publish an existing post immediately using Playwright
postsRouter.post('/:id/publish', async (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const { id } = req.params;
  const { dryRun, headless, platform } = req.body || {};

  const db = getDb(tenantId);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  if (!post) {
    return res.status(404).json({ error: 'Post not found.' });
  }

  const targetPlatform = platform || post.platform || post.channel_id || 'x';

  try {
    const result = await postingService.publish({
      post: {
        id: post.id,
        title: post.title,
        text: post.text,
        imageUrl: post.image_url,
        platform: targetPlatform,
      },
      platform: targetPlatform,
      tenantId,
      dryRun: Boolean(dryRun),
      headless: headless !== false,
    });

    const updatedPost = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
    res.json({ ok: result.success, result, post: updatedPost });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Publishing failed.' });
  }
});

// POST /api/:tenant/posts/publish-now - publish a draft immediately using Playwright
postsRouter.post('/publish-now', async (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const userId = req.session?.user?.id || 'default-user';
  const { title, text, imageUrl, platform = 'x', dryRun = false, headless = true } = req.body || {};

  if (!text?.trim() && !imageUrl?.trim()) {
    return res.status(400).json({ error: 'Write some text or attach an image before publishing.' });
  }

  const db = getDb(tenantId);
  const id = req.body.id || generateId();
  const createdAt = new Date().toISOString();

  // Save/upsert to DB first
  const existing = db.prepare('SELECT id FROM posts WHERE id = ?').get(id);
  if (existing) {
    db.prepare('UPDATE posts SET text = ?, image_url = ?, platform = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(text.trim(), imageUrl || '', platform, 'publishing', createdAt, id);
  } else {
    db.prepare(`
      INSERT INTO posts (id, user_id, title, text, image_url, channel_id, platform, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, userId, title || text.trim().slice(0, 72), text.trim(), imageUrl || '', platform, platform, 'publishing', createdAt, createdAt);
  }

  try {
    const result = await postingService.publish({
      post: { id, title: title || text.trim().slice(0, 72), text: text.trim(), imageUrl, platform },
      platform,
      tenantId,
      dryRun: Boolean(dryRun),
      headless: headless !== false,
    });

    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
    res.json({ ok: result.success, result, post });
  } catch (err) {
    db.prepare('UPDATE posts SET status = ?, publish_error = ?, updated_at = ? WHERE id = ?')
      .run('failed', err.message, new Date().toISOString(), id);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/:tenant/posts/interactive-login - open headed browser for platform login
postsRouter.post('/interactive-login', async (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const { platform = 'x' } = req.body || {};

  try {
    await SessionManager.openInteractiveLogin(platform, tenantId);
    res.json({ ok: true, message: `Opened browser for ${platform} login. Log in and close browser when done.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/:tenant/posts/:id - update a post
postsRouter.put('/:id', (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const userId = req.session?.user?.id || 'default-user';
  const { id } = req.params;
  const { title, text, imageUrl, platform, status, dueAt } = req.body;
  const db = getDb(tenantId);
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(id, userId);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  db.prepare(`
    UPDATE posts SET
      title = ?,
      text = ?,
      image_url = ?,
      platform = ?,
      status = ?,
      due_at = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    title ?? post.title,
    text ?? post.text,
    imageUrl ?? post.image_url,
    platform ?? post.platform,
    status ?? post.status,
    dueAt !== undefined ? dueAt : post.due_at,
    new Date().toISOString(),
    id
  );

  const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  res.json({ ok: true, post: updated });
});

// DELETE /api/:tenant/posts/:id - delete a post
postsRouter.delete('/:id', (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const userId = req.session?.user?.id || 'default-user';
  const { id } = req.params;
  const db = getDb(tenantId);
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(id, userId);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  res.status(204).end();
});

// --- Channels & Instagram Handle Connection ---

// GET /api/:tenant/posts/channels
postsRouter.get('/channels', (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const db = getDb(tenantId);
  try {
    const channels = db.prepare('SELECT * FROM channels ORDER BY created_at DESC').all();
    res.json({ ok: true, channels });
  } catch (err) {
    res.json({ ok: true, channels: [] });
  }
});

// POST /api/:tenant/posts/channels/connect-instagram
postsRouter.post('/channels/connect-instagram', async (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const userId = req.session?.user?.id || 'default-user';
  const { handle, simulation = false } = req.body || {};

  if (!handle?.trim()) {
    return res.status(400).json({ error: 'Instagram handle is required.' });
  }

  const cleanHandle = handle.trim().replace(/^@/, '');
  const formattedHandle = `@${cleanHandle}`;

  try {
    // 1. Launch Playwright login session for this handle
    const sessionResult = await SessionManager.connectInstagram({
      handle: cleanHandle,
      tenantId,
      simulation: Boolean(simulation),
    });

    // 2. Persist connected channel in SQLite
    const db = getDb(tenantId);
    const channelId = `instagram-${cleanHandle.toLowerCase()}`;
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId);
    if (existing) {
      db.prepare(`
        UPDATE channels SET status = 'connected', updated_at = ? WHERE id = ?
      `).run(now, channelId);
    } else {
      db.prepare(`
        INSERT INTO channels (id, user_id, service, platform, name, handle, status, created_at, updated_at)
        VALUES (?, ?, 'instagram', 'instagram', ?, ?, 'connected', ?, ?)
      `).run(channelId, userId, formattedHandle, formattedHandle, now, now);
    }

    const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId);
    res.json({
      ok: true,
      message: `Connected Instagram handle ${formattedHandle}!`,
      channel,
      session: sessionResult,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not connect Instagram handle' });
  }
});

// POST /api/:tenant/posts/channels/verify-instagram
postsRouter.post('/channels/verify-instagram', async (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const { handle } = req.body || {};
  try {
    const result = await SessionManager.verifyInstagramSession({ handle, tenantId });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/:tenant/posts/channels/:id
postsRouter.delete('/channels/:id', (req, res) => {
  const tenantId = req.params.tenant || 'default';
  const { id } = req.params;
  const db = getDb(tenantId);
  db.prepare('DELETE FROM channels WHERE id = ?').run(id);
  res.json({ ok: true, message: 'Channel disconnected' });
});

