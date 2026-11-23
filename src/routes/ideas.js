// src/routes/ideas.js
import express from 'express';
import { getDb } from '../db.js';

export const ideasRouter = express.Router({ mergeParams: true });

// GET /api/:tenant/ideas - list ideas for authenticated user
ideasRouter.get('/', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const db = getDb(tenantId);
  const rows = db.prepare('SELECT * FROM ideas WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  res.json(rows);
});

// POST /api/:tenant/ideas - create a new idea
ideasRouter.post('/', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const { title, text } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  const db = getDb(tenantId);
  const createdAt = new Date().toISOString();
  const stmt = db.prepare('INSERT INTO ideas (id, user_id, title, text, created_at) VALUES (?, ?, ?, ?, ?)');
  const id = crypto.randomBytes(16).toString('hex');
  stmt.run(id, userId, title, text ?? '', createdAt);
  const idea = db.prepare('SELECT * FROM ideas WHERE id = ?').get(id);
  res.status(201).json(idea);
});

// PUT /api/:tenant/ideas/:id - update an idea
ideasRouter.put('/:id', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  const { id } = req.params;
  const { title, text } = req.body;
  const db = getDb(tenantId);
  const existing = db.prepare('SELECT * FROM ideas WHERE id = ? AND user_id = ?').get(id, userId);
  if (!existing) return res.status(404).json({ error: 'Idea not found' });
  db.prepare('UPDATE ideas SET title = ?, text = ?, updated_at = ? WHERE id = ?')
    .run(title ?? existing.title, text ?? existing.text, new Date().toISOString(), id);
  const updated = db.prepare('SELECT * FROM ideas WHERE id = ?').get(id);
  res.json(updated);
});

// DELETE /api/:tenant/ideas/:id - delete an idea
ideasRouter.delete('/:id', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  const { id } = req.params;
  const db = getDb(tenantId);
  const existing = db.prepare('SELECT * FROM ideas WHERE id = ? AND user_id = ?').get(id, userId);
  if (!existing) return res.status(404).json({ error: 'Idea not found' });
  db.prepare('DELETE FROM ideas WHERE id = ?').run(id);
  res.status(204).end();
});
