import { randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { getDb } from '../db.js';

/** Generate a short user id */
function makeUserId() {
  return 'u-' + randomBytes(12).toString('hex');
}
/** Generate a secure token for magic‑link flow */
function makeToken() {
  return randomBytes(32).toString('hex');
}
/** Create a nodemailer transport using Brevo (Sendinblue) SMTP */
function getTransport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

/**
 * Request a magic‑link for the given email/tenant.
 * If DEV_MAGIC_LINK_IN_RESPONSE=true the link is returned for local dev;
 * otherwise it is emailed to the user.
 */
export async function requestMagicLink(email, tenantId) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid email address');
  }

  const db = getDb(tenantId);
  const token = makeToken();
  const expires = Date.now() + 15 * 60 * 1000; // 15 min
  const now = new Date().toISOString();

  // Remove any previous token for this email/tenant
  db.prepare('DELETE FROM magic_links WHERE email = ? AND tenant = ?').run(email, tenantId);
  db.prepare(
    'INSERT INTO magic_links (token, email, expires, tenant, created_at) VALUES (?,?,?,?,?)'
  ).run(token, email, expires, tenantId, now);

  const baseUrl = process.env.APP_BASE_URL || 'http://localhost:8787';
  const link = `${baseUrl}/api/${tenantId}/auth/callback?token=${token}`;

  if (process.env.DEV_MAGIC_LINK_IN_RESPONSE === 'true') {
    // For local development only – do not use in production
    return link;
  }

  const transport = getTransport();
  await transport.sendMail({
    from: process.env.SMTP_FROM || 'noreply@poppy.local',
    to: email,
    subject: 'Your Poppy sign‑in link',
    text: `Click the link below to sign in. It expires in 15 minutes.\n\n${link}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<p>Click the link below to sign in. It expires in 15 minutes.</p><p><a href="${link}">${link}</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  });

  // In production we do not expose the link
  return null;
}

/**
 * Verify a magic‑link token, consume it, and ensure a user exists.
 * Returns { email, userId }.
 */
export function verifyAndConsumeToken(token, tenantId) {
  if (!token || typeof token !== 'string' || token.length !== 64) {
    throw new Error('Invalid token format');
  }

  const db = getDb(tenantId);
  const row = db
    .prepare('SELECT * FROM magic_links WHERE token = ? AND tenant = ?')
    .get(token, tenantId);

  if (!row) throw new Error('Token not found');
  if (Date.now() > row.expires) {
    db.prepare('DELETE FROM magic_links WHERE token = ?').run(token);
    throw new Error('Token has expired');
  }

  // Consume token (one‑time use)
  db.prepare('DELETE FROM magic_links WHERE token = ?').run(token);

  // Find or create user record
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(row.email);
  if (existing) return { email: existing.email, userId: existing.id };

  const userId = makeUserId();
  db.prepare('INSERT INTO users (id, email, created_at) VALUES (?,?,?)').run(
    userId,
    row.email,
    new Date().toISOString()
  );
  return { email: row.email, userId };
}
