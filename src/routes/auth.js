import express from 'express';
import { requestMagicLink, verifyAndConsumeToken } from '../auth/magicLink.js';
import { getDb } from '../db.js';
import jwt from 'jsonwebtoken';

export const authRouter = express.Router({ mergeParams: true });

// POST /api/:tenant/auth/magic  -> request magic link
authRouter.post('/magic', async (req, res) => {
  const { email } = req.body;
  const tenantId = req.params.tenant;
  if (!email) return res.status(400).json({ error: 'Email required' });
  try {
    await requestMagicLink(email, tenantId);
    // Link is emailed (or returned only in dev mode). Do not expose it in the response.
    res.json({ ok: true, message: 'Check your email for the sign‑in link.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to create magic link' });
  }
});

// GET /api/:tenant/auth/callback?token=...
authRouter.get('/callback', async (req, res) => {
  const { token } = req.query;
  const tenantId = req.params.tenant;
  if (!token) return res.status(400).send('Missing token');
  try {
    const { email, userId } = await verifyAndConsumeToken(token, tenantId);
    // Ensure user exists
    const db = getDb(tenantId);
    let user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) {
      const createdAt = new Date().toISOString();
      db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run(userId, email, '', createdAt);
    }
    // Set session
    req.session.user = { id: userId, email, tenant: tenantId };
    // Create JWT for client use
    const jwtSecret = process.env.JWT_SECRET || 'fallback-jwt-secret';
    const tokenJwt = jwt.sign({ tenant: tenantId, userId, email }, jwtSecret, { expiresIn: '7d' });
    // Redirect to UI root (or you can return JSON)
    res.cookie('auth', tokenJwt, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7*24*60*60*1000 });
    res.redirect(`/${tenantId}/`);
  } catch (e) {
    console.error(e);
    res.status(400).send('Invalid or expired token');
  }
});
