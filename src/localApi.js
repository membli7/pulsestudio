import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getDb } from './db.js';
import { PublishingJobs } from './posting/publishingJobs.js';
import { browserWorkflow } from './posting/browserWorkerClient.js';
import { SUPPORTED_PLATFORMS } from './posting/platforms.js';
import { LoginLimiter } from './auth/loginLimiter.js';
import { publishingMode } from './posting/publishingMode.js';

const publishingJobs = new PublishingJobs(browserWorkflow);
const scrypt = promisify(scryptCallback);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('hex');
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers } });
const cookie = (value, age = 604800) => `poppy_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}`;
const cookies = (request) => Object.fromEntries((request.headers.get('cookie') || '').split(';').map(s => s.trim().split('=')));
const loginLimiter = new LoginLimiter();
function authDb() {
  const db = getDb('_auth');
  db.exec(`CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT, salt TEXT, google_sub TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS login_sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL);`);
  return db;
}
const publicUser = (user) => ({ id: user.id, email: user.email, publishingMode: publishingMode() });
function sessionResponse(db, user, redirect = false) {
  const secret = token();
  db.prepare('DELETE FROM login_sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO login_sessions VALUES (?, ?, ?)').run(hash(secret), user.id, Date.now() + 604800000);
  return redirect ? new Response(null, { status: 302, headers: { Location: '/', 'Set-Cookie': cookie(secret), 'Cache-Control': 'no-store' } }) : json({ user: publicUser(user) }, 200, { 'Set-Cookie': cookie(secret) });
}
function normalize(row) {
  return { ...row, imageUrl: row.image_url || '', channelId: row.channel_id || '', dueAt: row.due_at, createdAt: row.created_at, isLocalDraft: row.status === 'draft' };
}
async function bodyOf(request) {
  try { const body = await request.json(); if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error(); return body; }
  catch { throw Object.assign(new Error('A valid JSON object is required.'), { status: 400 }); }
}
function text(value, max = 10000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }

// This is the local Node entry point. Never accept a workspace id as authorization.
export async function localApi(request, { clientAddress = 'local' } = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return null;
  try {
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return json({ error: 'Local access only.' }, 403);
    const origin = request.headers.get('origin');
    const allowed = new Set([url.origin, 'http://127.0.0.1:5173', 'http://localhost:5173']);
    if (origin && !allowed.has(origin)) return json({ error: 'Origin not allowed.' }, 403);
    if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'Cross-site request rejected.' }, 403);
    const db = authDb();
    const p = url.pathname;
    const googleReady = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
    if (p === '/api/auth/config') return json({ google: googleReady });
    if (p === '/api/auth/google/start' && request.method === 'GET') {
      if (!googleReady) return json({ error: 'Google sign-in needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI in .env.' }, 503);
      const state = token(); const verifier = token();
      db.prepare('DELETE FROM oauth_states WHERE expires < ?').run(Date.now());
      db.prepare('INSERT INTO oauth_states VALUES (?, ?, ?)').run(hash(state), verifier, Date.now() + 600000);
      const target = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      target.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: process.env.GOOGLE_REDIRECT_URI, response_type: 'code', scope: 'openid email profile', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' });
      return new Response(null, { status: 302, headers: { Location: target.href, 'Set-Cookie': `poppy_oauth=${state}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600`, 'Cache-Control': 'no-store' } });
    }
    if (p === '/api/auth/google/callback' && request.method === 'GET') {
      const state = url.searchParams.get('state');
      if (!state || cookies(request).poppy_oauth !== state) return json({ error: 'Google sign-in expired. Please start again.' }, 400);
      const pending = db.prepare('DELETE FROM oauth_states WHERE state = ? RETURNING *').get(hash(state));
      if (!pending || pending.expires < Date.now() || !url.searchParams.get('code')) return json({ error: 'Google sign-in cancelled or expired.' }, 400);
      const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: process.env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code', code_verifier: pending.verifier }), signal: AbortSignal.timeout(15000) });
      const tokens = await response.json();
      if (!response.ok || !tokens.access_token) return json({ error: 'Google could not complete sign-in.' }, 400);
      const infoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` }, signal: AbortSignal.timeout(15000) });
      const info = await infoResponse.json();
      if (!infoResponse.ok || !info.sub || info.email_verified !== true) return json({ error: 'A verified Google email is required.' }, 400);
      let user = db.prepare('SELECT * FROM accounts WHERE google_sub = ?').get(info.sub);
      if (!user) {
        // Never silently merge a password account based on a matching email.
        if (db.prepare('SELECT id FROM accounts WHERE email = ?').get(info.email.toLowerCase())) return json({ error: 'This email already has a password account. Sign in with your password.' }, 409);
        user = { id: `u-${randomBytes(16).toString('hex')}`, email: info.email.toLowerCase() };
        db.prepare('INSERT INTO accounts (id,email,google_sub) VALUES (?,?,?)').run(user.id, user.email, info.sub);
      }
      return sessionResponse(db, user, true);
    }
    if (['/api/auth/register', '/api/auth/login'].includes(p) && request.method === 'POST') {
      const body = await bodyOf(request); const email = text(body.email, 254).toLowerCase();
      const password = body.password;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 12 || password.length > 256) return json({ error: 'Enter a valid email and a password of 12–256 characters.' }, 400);
      const limit = loginLimiter.check(clientAddress, email);
      if (!limit.allowed) return json({ error: 'Too many sign-in attempts. Try again shortly.', retryAfter: limit.retryAfter }, 429, { 'Retry-After': String(limit.retryAfter) });
      let user = db.prepare('SELECT * FROM accounts WHERE email = ?').get(email);
      if (p.endsWith('/register')) {
        if (user) return json({ error: 'An account already exists. Sign in instead.' }, 409);
        const salt = token(); const derived = (await scrypt(password, salt, 64)).toString('hex');
        user = { id: `u-${randomBytes(16).toString('hex')}`, email };
        db.prepare('INSERT INTO accounts (id,email,password,salt) VALUES (?,?,?,?)').run(user.id,email,derived,salt);
      } else {
        const derived = await scrypt(password, user?.salt || 'poppy-invalid-account', 64);
        if (!user?.password || !timingSafeEqual(derived, Buffer.from(user.password, 'hex'))) return json({ error: 'Email or password is incorrect.' }, 401);
      }
      return sessionResponse(db, user);
    }
    const sessionToken = cookies(request).poppy_session || '';
    const user = db.prepare('SELECT accounts.* FROM accounts JOIN login_sessions ON accounts.id = login_sessions.account_id WHERE token = ? AND expires > ?').get(hash(sessionToken), Date.now());
    if (p === '/api/auth/logout' && request.method === 'POST') {
      db.prepare('DELETE FROM login_sessions WHERE token = ?').run(hash(sessionToken));
      const headers = { 'Set-Cookie': cookie('', 0) };
      if (user && publishingMode() === 'local-browser') {
        // Revoke access first. A busy worker must not hold up sign-out indefinitely.
        let timer;
        try {
          await Promise.race([
            browserWorkflow.closeUser(user.id),
            new Promise((_, reject) => { timer = setTimeout(reject, 2000); }),
          ]);
        } catch {
          return json({ ok: true, warning: 'Signed out of Poppy. Check for any open account browser windows and close them manually.' }, 200, headers);
        } finally {
          clearTimeout(timer);
        }
      }
      return json({ ok: true }, 200, headers);
    }
    if (!user) return json({ error: 'Sign in to your workspace.', code: 'unauthenticated' }, 401);
    if (p === '/api/auth/companion' && request.method === 'GET') {
      // A storage namespace only. Never return the cookie or its database lookup key.
      return json({ owner: user.id, scope: hash('companion:' + sessionToken) });
    }
    if (p === '/api/auth/me') return json({ user: publicUser(user) });
    if (p === '/api/health') return json({ ok: true, mode: 'browser-assisted' });
    const match = p.match(/^\/api\/([^/]+)\/(posts|ideas|channels|messages|ai|jobs)(?:\/(.*))?$/);
    if (!match || match[1] !== 'default' && match[1] !== user.id) return json({ error: 'Workspace not found.' }, 404);
    const [, , resource, id = ''] = match;
    const workspace = getDb(user.id);
    publishingJobs.init(workspace);
    if (resource === 'posts' && id === 'batch' && request.method === 'POST') {
      const { platforms, dates, text: caption, imageUrl = '', batchId } = await bodyOf(request);
      const valid = Array.isArray(platforms) && platforms.length > 0 && platforms.length <= Object.keys(SUPPORTED_PLATFORMS).length &&
        new Set(platforms).size === platforms.length &&
        platforms.every(key => typeof key === 'string' && Object.hasOwn(SUPPORTED_PLATFORMS, key));
      if (!valid || typeof caption !== 'string' || !caption.trim() || caption.length > 10000 ||
          platforms.some(key => caption.length > SUPPORTED_PLATFORMS[key].charLimit)) {
        return json({ error: 'Check destinations and caption length.' }, 400);
      }
      if (typeof imageUrl !== 'string' || imageUrl.length > 6000000 ||
          (imageUrl && !/^https:\/\/|^data:image\/(png|jpe?g|webp);base64,/i.test(imageUrl))) {
        return json({ error: 'Choose a supported image.' }, 400);
      }
      if (!Array.isArray(dates) || !dates.length || dates.length > 7 ||
          dates.some(date => typeof date !== 'string' || !(Date.parse(date) > Date.now())) ||
          new Set(dates.map(Date.parse)).size !== dates.length || typeof batchId !== 'string' || !/^[a-f0-9-]{36}$/.test(batchId)) {
        return json({ error: 'Choose up to seven distinct future times.' }, 400);
      }
      const now = new Date().toISOString();
      const insert = workspace.prepare(`INSERT INTO posts
        (id,user_id,title,text,image_url,channel_id,platform,status,due_at,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,'scheduled',?,?,?)`);
      workspace.exec('BEGIN IMMEDIATE');
      try {
        workspace.exec('CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, digest TEXT NOT NULL)');
        const digest = hash(JSON.stringify([platforms, dates, caption, imageUrl]));
        const prior = workspace.prepare('SELECT digest FROM batches WHERE id=?').get(batchId);
        if (!prior) {
          workspace.prepare('INSERT INTO batches VALUES (?,?)').run(batchId, digest);
          for (const platform of platforms) {
            for (const date of dates) {
              insert.run('post-' + token(), user.id, caption.slice(0,72), caption, imageUrl,
                platform, platform, new Date(date).toISOString(), now, now);
            }
          }
        }
        workspace.exec('COMMIT');
        if (prior && prior.digest !== digest) return json({ error: 'This batch already exists. Start a new post.' }, 409);
        return json({ count: dates.length * platforms.length });
      } catch (error) {
        workspace.exec('ROLLBACK');
        throw error;
      }
    }
    if (resource === 'jobs') {
      if (!id && request.method === 'GET') return json({ jobs: publishingJobs.list(workspace) });
      const resolve = id.match(/^([a-zA-Z0-9-]+)\/resolve$/);
      if (resolve && request.method === 'POST') return json({ job: publishingJobs.resolve(workspace, resolve[1], await bodyOf(request)) });
      return json({ error: 'Job route not found.' }, 404);
    }
    const browserAction = resource === 'channels' && id.match(/^([a-zA-Z0-9_-]+)\/browser\/(open|status|prepare|confirm|close)$/);
    if (browserAction) {
      const channel = workspace.prepare('SELECT * FROM channels WHERE id = ?').get(browserAction[1]);
      if (!channel) return json({ error: 'Account not found.' }, 404);
      if (publishingMode() === 'companion') return json({ error: 'Use the Poppy companion to prepare content. Review and publish in your platform tab.', code: 'companion_required' }, 409);
      const action = browserAction[2];
      if (action === 'status' && request.method === 'GET') {
        const result = await browserWorkflow.status(user.id, channel);
        const pending = publishingJobs.unresolved(workspace,channel.id);
        if (pending) return json({ ...result, status: pending.status, message: pending.message, review: null, job: pending });
        const job = result.review && workspace.prepare("SELECT * FROM publishing_jobs WHERE channel_id=? AND review_id=? AND status='prepared'").get(channel.id,result.review.id);
        return json({ ...result, job: job || null });
      }
      if (request.method !== 'POST' || action === 'status') return json({ error: 'Method not allowed.' }, 405);
      const body = await bodyOf(request);
      if (action === 'open') return json(await browserWorkflow.open(user.id, channel));
      if (action === 'close') return json(await browserWorkflow.close(user.id, channel));
      if (action === 'prepare') return json(await publishingJobs.prepare(workspace, user.id, channel, body));
      return json(await publishingJobs.confirm(workspace, user.id, channel, body));
    }
    if (resource === 'ai') {
      // Existing optional AI proxy retains validation; no social credentials are shared.
      const { default: worker } = await import('../worker/index.js');
      const target = new URL(request.url); target.pathname = `/api/ai/${id}`;
      return worker.fetch(new Request(target, request), {});
    }
    if (resource === 'messages') {
      if (request.method === 'GET') return json({ conversations: [], available: false, lastChecked: null });
      return json({ error: 'Send messages in the platform tab. Poppy does not yet synchronize or deliver messages.' }, 409);
    }
    if (resource === 'posts' && id === 'platforms') return json({ platforms: Object.values(SUPPORTED_PLATFORMS) });
    if (resource === 'posts' && (id.includes('publish') || id === 'interactive-login')) return json({ error: 'Use Open platform in the composer. Review and publish in your browser.' }, 409);
    if (!['posts', 'ideas', 'channels'].includes(resource)) return json({ error: 'Unknown route.' }, 404);
    if (request.method === 'GET' && !id) {
      const rows = workspace.prepare(`SELECT * FROM ${resource} ORDER BY created_at DESC`).all();
      return json({ [resource]: rows.map(normalize) });
    }
    if (request.method === 'DELETE' && /^[a-zA-Z0-9_-]+$/.test(id)) {
      if (resource === 'channels' && publishingMode() === 'local-browser') {
        const channel = workspace.prepare('SELECT * FROM channels WHERE id = ?').get(id);
        if (channel) await browserWorkflow.close(user.id, channel);
      }
      const result = workspace.prepare(`DELETE FROM ${resource} WHERE id = ?`).run(id);
      return result.changes ? json({ ok: true }) : json({ error: 'Item not found.' }, 404);
    }
    if (!['POST', 'PUT', 'PATCH'].includes(request.method) || (id && !/^[a-zA-Z0-9_-]+$/.test(id))) return json({ error: 'Unknown route.' }, 404);
    const body = await bodyOf(request); const now = new Date().toISOString();
    const itemId = id || `${resource}-${randomBytes(12).toString('hex')}`;
    if (id && !workspace.prepare(`SELECT id FROM ${resource} WHERE id = ?`).get(id)) return json({ error: 'Item not found.' }, 404);
    if (resource === 'posts') {
      const content = text(body.text); const image = text(body.imageUrl, 6000000);
      if (!content && !image) return json({ error: 'Write a post or add an image.' }, 400);
      if (image && !/^https:\/\/|^data:image\/(png|jpeg|webp);base64,/i.test(image)) return json({ error: 'Use an HTTPS image URL or a saved photo.' }, 400);
      const platform = body.platform || 'x';
      if (!Object.hasOwn(SUPPORTED_PLATFORMS, platform)) return json({ error: 'Choose a supported platform.' }, 400);
      const status = body.status || 'draft';
      if (!['draft','scheduled'].includes(status)) return json({ error: 'Choose draft or scheduled reminder.' }, 400);
      const due = status === 'scheduled' ? new Date(body.dueAt).getTime() : null;
      if (status === 'scheduled' && (!Number.isFinite(due) || due <= Date.now())) return json({ error: 'Choose a future reminder date.' }, 400);
      workspace.prepare(`INSERT INTO posts (id,user_id,title,text,image_url,channel_id,platform,status,due_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,text=excluded.text,image_url=excluded.image_url,channel_id=excluded.channel_id,platform=excluded.platform,status=excluded.status,due_at=excluded.due_at,updated_at=excluded.updated_at`).run(itemId,user.id,text(body.title,100) || content.slice(0,72),content,image,body.channelId || platform,platform,status,due ? new Date(due).toISOString() : null,now,now);
    } else if (resource === 'ideas') {
      if (!text(body.text)) return json({ error: 'Write an idea first.' }, 400);
      workspace.prepare(`INSERT INTO ideas VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,text=excluded.text`).run(itemId,user.id,text(body.title,100) || 'Untitled idea',text(body.text),now);
    } else {
      if (!Object.hasOwn(SUPPORTED_PLATFORMS, body.platform) || !text(body.handle,100)) return json({ error: 'Choose a platform and account label.' }, 400);
      workspace.prepare(`INSERT INTO channels (id,user_id,service,platform,name,handle,status,created_at,updated_at) VALUES (?,?,?,?,?,?,'browser-assisted',?,?)`).run(itemId,user.id,body.platform,body.platform,text(body.handle,100),text(body.handle,100),now,now);
    }
    const row = workspace.prepare(`SELECT * FROM ${resource} WHERE id = ?`).get(itemId);
    return json({ [resource === 'ideas' ? 'idea' : resource === 'posts' ? 'post' : 'channel']: normalize(row) }, id ? 200 : 201);
  } catch (error) {
    return json({ error: error.status ? error.message : 'Could not complete the request. Please try again.' }, error.status || 500);
  }
}
