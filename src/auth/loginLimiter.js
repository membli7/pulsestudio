import { createHash } from 'node:crypto';

// Single-process protection. A multi-instance deployment needs shared counters.
export class LoginLimiter {
  constructor({ windowMs = 60000, accountLimit = 20, clientLimit = 100, maxEntries = 20000, now = Date.now } = {}) {
    Object.assign(this, { windowMs, accountLimit, clientLimit, maxEntries, now });
    this.buckets = new Map();
    this.nextSweep = 0;
  }

  check(clientAddress, email) {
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
