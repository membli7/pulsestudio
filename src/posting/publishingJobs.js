import { randomUUID } from 'node:crypto';
import { signal } from '../capacity.js';
const fail = message => Object.assign(new Error(message), { status: 409 });
// Multiple service objects in one API process share the same cached connection.
// Only the first initialization represents startup recovery.
const initializedDatabases = new WeakSet();

export class PublishingJobs {
  constructor(worker) { this.worker = worker; }

  init(db) {
    if (initializedDatabases.has(db)) return;
    db.exec(`CREATE TABLE IF NOT EXISTS publishing_jobs (
      id TEXT PRIMARY KEY, post_id TEXT NOT NULL, channel_id TEXT NOT NULL,
      account_label TEXT NOT NULL, platform TEXT NOT NULL, caption TEXT NOT NULL, image_url TEXT NOT NULL,
      status TEXT NOT NULL, review_id TEXT, expires_at INTEGER, approved_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS publishing_jobs_channel ON publishing_jobs(channel_id, created_at);
    CREATE TABLE IF NOT EXISTS publishing_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL, status TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL
    );`);
    // A fresh API process cannot reuse approvals or infer that a dispatched click failed.
    for (const job of db.prepare("SELECT * FROM publishing_jobs WHERE status IN ('preparing','prepared','submitting')").all()) {
      this.transition(db, job.id, job.status === 'submitting' ? 'submission_unknown' : 'expired',
        job.status === 'submitting' ? 'App restarted during submission. Check the platform before resolving this job.' : 'App restarted. Prepare a new approval; no submission is inferred.');
    }
    if (db.prepare("SELECT 1 FROM publishing_jobs WHERE status IN ('submitted','submission_unknown') LIMIT 1").get())
      signal('unresolved_on_open');
    initializedDatabases.add(db);
  }

  transaction(db, action) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = action(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  transition(db, id, status, message) {
    if (status === 'submitted' || status === 'submission_unknown') signal('review_submission', { status, jobId: id });
    const now = new Date().toISOString();
    this.transaction(db, () => {
      db.prepare('UPDATE publishing_jobs SET status=?, message=?, updated_at=? WHERE id=?').run(status, message, now, id);
      db.prepare('INSERT INTO publishing_events(job_id,status,message,created_at) VALUES(?,?,?,?)').run(id,status,message,now);
      if (['verified','user_verified'].includes(status)) this.markPublished(db,this.get(db,id));
    });
    return this.get(db, id);
  }

  get(db, id) { return db.prepare('SELECT * FROM publishing_jobs WHERE id=?').get(id); }
  list(db) { this.init(db); return db.prepare("SELECT id,post_id,channel_id,account_label,platform,caption,status,attempts,message,created_at,updated_at,approved_at,(image_url != '') AS has_media FROM publishing_jobs ORDER BY created_at DESC, rowid DESC LIMIT 200").all(); }
  unresolved(db, channelId) {
    return db.prepare("SELECT * FROM publishing_jobs WHERE channel_id=? AND status IN ('submitting','submitted','submission_unknown') LIMIT 1").get(channelId);
  }

  async prepare(db, userId, channel, input) {
    this.init(db);
    if (this.unresolved(db, channel.id)) throw fail('This account has an unresolved submission. Check the platform and resolve it in Calendar before preparing another post.');
    if (db.prepare("SELECT id FROM publishing_jobs WHERE channel_id=? AND status='preparing'").get(channel.id)) throw fail('Preparation is already running for this account.');
    const caption = typeof input.text === 'string' ? input.text.trim() : '';
    const image = typeof input.imageUrl === 'string' ? input.imageUrl : '';
    if (!caption || caption.length > 10000 || image.length > 6000000 || image && !/^https:\/\/|^data:image\/(png|jpeg|webp);base64,/i.test(image)) throw fail('Provide a valid caption and optional HTTPS or saved image.');
    const postId = input.postId || `post-${randomUUID()}`;
    if (input.postId && !db.prepare('SELECT id FROM posts WHERE id=?').get(input.postId)) throw fail('The saved draft no longer exists.');
    if (input.postId && db.prepare("SELECT 1 FROM posts WHERE id=? AND status IN ('published','sent')").get(postId))
      throw fail('Published posts cannot be edited. Copy to a new draft.');
    const id = randomUUID(), now = new Date().toISOString();
    this.transaction(db, () => {
      db.prepare("UPDATE publishing_jobs SET status='superseded', updated_at=? WHERE channel_id=? AND status='prepared'").run(now, channel.id);
      // Save the exact composer snapshot before starting browser work.
      db.prepare(`INSERT INTO posts(id,user_id,title,text,image_url,channel_id,platform,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,'draft',?,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text,image_url=excluded.image_url,channel_id=excluded.channel_id,platform=excluded.platform,updated_at=excluded.updated_at`)
        .run(postId,userId,caption.slice(0,72),caption,image,channel.id,channel.platform,now,now);
      db.prepare(`INSERT INTO publishing_jobs(id,post_id,channel_id,account_label,platform,caption,image_url,status,message,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,'preparing','Preparing caption in browser.',?,?)`).run(id,postId,channel.id,channel.handle,channel.platform,caption,image,now,now);
      db.prepare('INSERT INTO publishing_events(job_id,status,message,created_at) VALUES(?,?,?,?)').run(id,'preparing','Draft snapshot saved before preparation.',now);
    });
    try {
      const result = await this.worker.prepare(userId,channel,caption);
      if (result.status === 'prepared' && result.review) {
        db.prepare('UPDATE publishing_jobs SET review_id=?,expires_at=? WHERE id=?').run(result.review.id,result.review.expiresAt,id);
        const job = this.transition(db,id,'prepared',result.message);
        return { ...result, job };
      }
      return { ...result, job: this.transition(db,id,'failed',result.message || 'Preparation needs manual attention.') };
    } catch (error) {
      this.transition(db,id,'failed','Preparation failed before any submit request.');
      throw error;
    }
  }

  async confirm(db, userId, channel, input) {
    this.init(db);
    const job = this.get(db,input.jobId || '');
    if (!job || job.channel_id !== channel.id || job.status !== 'prepared' || input.confirmed !== true || input.reviewId !== job.review_id || job.expires_at <= Date.now()) throw fail('Approval is missing, expired, or already used. Prepare the post again.');
    if (input.text?.trim() !== job.caption || (input.imageUrl || '') !== job.image_url) throw fail('The caption or attachment changed. Prepare again.');
    const draft = db.prepare('SELECT * FROM posts WHERE id=?').get(job.post_id);
    if (!draft || draft.text !== job.caption || draft.image_url !== job.image_url || draft.channel_id !== job.channel_id || draft.platform !== job.platform) throw fail('The saved draft changed or was deleted. Prepare again.');
    if (this.unresolved(db,channel.id)) throw fail('Resolve the previous submission in Calendar first.');
    const now = new Date().toISOString();
    this.transaction(db, () => {
      const updated = db.prepare("UPDATE publishing_jobs SET status='submitting',attempts=attempts+1,approved_at=?,updated_at=? WHERE id=? AND status='prepared'").run(now,now,job.id);
      if (!updated.changes) throw fail('Approval was already used.');
      db.prepare('INSERT INTO publishing_events(job_id,status,message,created_at) VALUES(?,?,?,?)').run(job.id,'submitting','User approved this snapshot. Submit intent saved before dispatch.',now);
    });
    try {
      const result = await this.worker.confirm(userId,channel,job.review_id,true);
      const status = ['verified','submitted','submission_unknown'].includes(result.status) ? result.status : 'failed';
      const saved = this.transition(db,job.id,status,result.message || 'Inspect the platform for the result.');
      return { ...result, job: saved };
    } catch (error) {
      this.transition(db,job.id,'submission_unknown','Submission response was lost. Check the platform; this job will not be retried automatically.');
      throw error;
    }
  }

  markPublished(db, job) {
    // Never overwrite a newer edit with the outcome of an older snapshot.
    db.prepare("UPDATE posts SET status='published',published_at=?,updated_at=? WHERE id=? AND text=? AND image_url=? AND channel_id=?")
      .run(job.updated_at,job.updated_at,job.post_id,job.caption,job.image_url,job.channel_id);
  }

  resolve(db, id, input) {
    this.init(db);
    const job = this.get(db,id);
    if (!job || !['submitted','submission_unknown'].includes(job.status)) throw fail('Only uncertain or unverified submissions can be resolved.');
    if (!['published','not_published'].includes(input.outcome) || typeof input.note !== 'string' || input.note.trim().length < 5 || input.note.length > 1000) throw fail('Choose an outcome and record what you checked on the platform.');
    const saved = this.transition(db,id,input.outcome === 'published' ? 'user_verified' : 'not_published',`User checked platform: ${input.note.trim()}`);
    return saved;
  }
}
