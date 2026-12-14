import { createHash } from 'node:crypto';

// Single-process protection. A multi-instance deployment needs shared counters.
export class LoginLimiter {
  constructor({ windowMs = 60000, accountLimit = 20, clientLimit = 100, maxEntries = 20000, now = Date.now, database = null } = {}) {
    this.database = database;
    Object.assign(this, { windowMs, accountLimit, clientLimit, maxEntries, now });
    this.buckets = new Map();
    this.nextSweep = 0;
  }

  check(clientAddress, email) {
    if (this.database) {
      const db = this.database();
      db.exec('CREATE TABLE IF NOT EXISTS auth_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL)');
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM auth_limits WHERE until <= ?').run(this.now());
        const limiter = new LoginLimiter({ windowMs: this.windowMs, accountLimit: this.accountLimit, clientLimit: this.clientLimit, maxEntries: this.maxEntries, now: this.now });
        limiter.buckets = new Map(db.prepare('SELECT * FROM auth_limits').all().map(row => [row.key, { count: row.count, until: row.until }]));
        const result = limiter.check(clientAddress, email);
        const save = db.prepare('INSERT INTO auth_limits VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET count=excluded.count, until=excluded.until');
        for (const [key, value] of limiter.buckets) save.run(key, value.count, value.until);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    const now = this.now();
    if (now >= this.nextSweep) {
      for (const [key, bucket] of this.buckets) if (bucket.until <= now) this.buckets.delete(key);
      this.nextSweep = now + this.windowMs;
    }
    const client = createHash('sha256').update(clientAddress).digest('hex');
    const account = createHash('sha256').update(email).digest('hex');
    const rules = [[`client:${client}`, this.clientLimit], [`account:${client}:${account}`, this.accountLimit]];
    const retry = until => ({ allowed: false, retryAfter: Math.max(1, Math.ceil((until - now) / 1000)) });
    // Check all limits before consuming either one, so retries against a blocked
    // account cannot consume the allowance for other accounts on that client.
    for (const [key, limit] of rules) {
      const bucket = this.buckets.get(key);
      if (bucket?.until > now && bucket.count >= limit) return retry(bucket.until);
    }
    const needed = rules.filter(([key]) => !this.buckets.has(key)).length;
    if (this.buckets.size + needed > this.maxEntries) return retry(this.nextSweep);
    for (const [key] of rules) {
      let bucket = this.buckets.get(key);
      if (!bucket || bucket.until <= now) {
        bucket = { count: 0, until: now + this.windowMs };
        this.buckets.set(key, bucket);
      }
      bucket.count++;
    }
    return { allowed: true };
  }
}
