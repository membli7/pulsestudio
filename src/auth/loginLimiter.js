import { createHash } from 'node:crypto';

export class LoginLimiter {
  constructor({ windowMs = 60000, accountLimit = 20, clientLimit = 100, maxEntries = 20000, now = Date.now, database = null } = {}) {
    this.database = database;
    Object.assign(this, { windowMs, accountLimit, clientLimit, maxEntries, now });
    this.buckets = new Map();
    this.nextSweep = 0;
  }

  check(clientAddress, email) {
    const now = this.now();
    const client = createHash('sha256').update(clientAddress).digest('hex');
    const account = createHash('sha256').update(email).digest('hex');
    const rules = [[`client:${client}`, this.clientLimit], [`account:${client}:${account}`, this.accountLimit]];
    const retry = until => ({ allowed: false, retryAfter: Math.max(1, Math.ceil((until - now) / 1000)) });
    if (this.database) {
      const db = this.database();
      db.exec('CREATE TABLE IF NOT EXISTS auth_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL)');
      db.exec('CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(until)');
      // Bound attempts across clients without changing the per-client allowance.
      rules.push(['total:' + account, 3 * this.accountLimit]);
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM auth_limits WHERE until <= ?').run(now);
        const read = db.prepare('SELECT count, until FROM auth_limits WHERE key=?');
        let needed = 0;
        for (const [key, limit] of rules) {
          const row = read.get(key);
          if (!row) needed++;
          else if (row.count >= limit) {
            db.exec('COMMIT');
            return retry(row.until);
          }
        }
        if (needed && db.prepare('SELECT count(*) AS n FROM auth_limits').get().n + needed > this.maxEntries) {
          db.exec('COMMIT');
          return retry(now + this.windowMs);
        }
        const increment = db.prepare('INSERT INTO auth_limits VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1');
        for (const [key] of rules) increment.run(key, now + this.windowMs);
        db.exec('COMMIT');
        return { allowed: true };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    if (now >= this.nextSweep) {
      for (const [key, bucket] of this.buckets) if (bucket.until <= now) this.buckets.delete(key);
      this.nextSweep = now + this.windowMs;
    }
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
