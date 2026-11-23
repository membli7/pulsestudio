// src/routes/messages.js
import express from 'express';
import { getDb } from '../db.js';
import crypto from 'crypto';

export const messagesRouter = express.Router({ mergeParams: true });

// Helper to generate short UUIDs
function uuid() {
  return crypto.randomBytes(16).toString('hex');
}

// GET /api/:tenant/messages - list conversations for the authenticated user
messagesRouter.get('/', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const db = getDb(tenantId);
  const rows = db.prepare(`
    SELECT c.id, c.recipient, c.handle, c.channel, c.channel_type, c.unread,
           c.updated_at, c.created_at,
           m.id AS last_message_id, m.text AS last_message_text, m.created_at AS last_message_at
    FROM conversations c
    LEFT JOIN messages m ON m.id = (
      SELECT id FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1
    )
    WHERE c.user_id = ?
    ORDER BY c.updated_at DESC
  `).all(userId);
  res.json(rows);
});

// POST /api/:tenant/messages - create a new conversation or send a message to existing one
messagesRouter.post('/', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const { conversationId, recipient, handle, channel, channel_type, text } = req.body;
  if (!text) return res.status(400).json({ error: 'Message text required' });
  const db = getDb(tenantId);

  let convId = conversationId;
  if (!convId) {
    if (!recipient) return res.status(400).json({ error: 'recipient required for new conversation' });
    convId = uuid();
    const createdAt = new Date().toISOString();
    db.prepare(`INSERT INTO conversations (id, user_id, recipient, handle, channel, channel_type, unread, updated_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`).run(
      convId, userId, recipient, handle ?? '', channel ?? '', channel_type ?? '', createdAt, createdAt
    );
  }

  const msgId = uuid();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO messages (id, conversation_id, sender, text, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`).run(
    msgId, convId, userId, text, 'sent', now
  );

  // Update conversation metadata
  db.prepare(`UPDATE conversations SET updated_at = ?, unread = unread + 1 WHERE id = ?`).run(now, convId);

  const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId);
  res.status(201).json(message);
});

// POST /api/:tenant/messages/reply - reply within an existing conversation
messagesRouter.post('/reply', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const { conversationId, text } = req.body;
  if (!conversationId || !text) return res.status(400).json({ error: 'conversationId and text required' });
  const db = getDb(tenantId);

  const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(conversationId, userId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });

  const msgId = uuid();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO messages (id, conversation_id, sender, text, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`).run(msgId, conversationId, userId, text, 'sent', now);

  db.prepare('UPDATE conversations SET updated_at = ?, unread = unread + 1 WHERE id = ?').run(now, conversationId);
  const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId);
  res.status(201).json(message);
});

// GET /api/:tenant/messages/check - return total unread count for the user
messagesRouter.get('/check', (req, res) => {
  const tenantId = req.params.tenant;
  const userId = req.session?.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthenticated' });
  const db = getDb(tenantId);
  const row = db.prepare('SELECT SUM(unread) AS total_unread FROM conversations WHERE user_id = ?').get(userId);
  res.json({ unread: row.total_unread || 0 });
});
