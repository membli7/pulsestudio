// src/routes/posts.js
import express from 'express';
import { getDb } from '../db.js';

export const postsRouter = express.Router({ mergeParams: true });

// Middleware to ensure authentication (already applied in server)

// GET /api/:tenant/posts - list posts for authenticated user
postsRouter.get('/', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const db = getDb(tenantId);
  const rows = db.prepare('SELECT * FROM posts WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  res.json(rows);
});

// POST /api/:tenant/posts - create a new post
postsRouter.post('/', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const { title, content } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  const db = getDb(tenantId);
  const createdAt = new Date().toISOString();
  const stmt = db.prepare('INSERT INTO posts (user_id, title, content, created_at) VALUES (?, ?, ?, ?)');
  const info = stmt.run(userId, title, content ?? '', createdAt);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(post);
});

// PUT /api/:tenant/posts/:id - update a post
postsRouter.put('/:id', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  const { id } = req.params;
  const { title, content } = req.body;
  const db = getDb(tenantId);
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(id, userId);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  db.prepare('UPDATE posts SET title = ?, content = ?, updated_at = ? WHERE id = ?')
    .run(title ?? post.title, content ?? post.content, new Date().toISOString(), id);
  const updated = db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
  res.json(updated);
});

// DELETE /api/:tenant/posts/:id - delete a post
postsRouter.delete('/:id', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  const { id } = req.params;
  const db = getDb(tenantId);
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND user_id = ?').get(id, userId);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  res.status(204).end();
});
