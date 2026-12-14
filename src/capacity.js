import { appendFileSync, renameSync, statfsSync, statSync } from 'node:fs';
import path from 'node:path';
import { LoginLimiter } from './auth/loginLimiter.js';

// These counters belong to the single API process that owns the volume.
const quotas = new LoginLimiter({ accountLimit: 240, clientLimit: 240 });
const aiQuotas = new LoginLimiter({ accountLimit: 10, clientLimit: 10 });
const generating = new Set();
const counts = new Map();
let lowSpace = false;
let journal;

export function signal(event, detail = {}) {
  const count = (counts.get(event) || 0) + 1;
  counts.set(event, count);
  // One alert per event per reporting interval, even during overload.
  if (count !== 1) return;
  const line = JSON.stringify({ at: new Date().toISOString(), service: 'poppy', event, ...detail });
  console.warn(line);
  if (!journal) return;
  try {
    if (statSync(journal, { throwIfNoEntry: false })?.size >= 1024 * 1024)
      renameSync(journal, journal + '.1');
    appendFileSync(journal, line + '\n', { mode: 0o600 });
  } catch {
    // Alerting must still work on stderr when the data disk is full.
    console.warn(JSON.stringify({ service: 'poppy', event: 'alert_write_failed' }));
  }
}

export function sampleDisk(directory, inspect = statfsSync) {
  try {
    const { bavail, bsize } = inspect(directory);
    const freeBytes = bavail * bsize;
    lowSpace = freeBytes < 512 * 1024 * 1024;
    if (lowSpace) signal('low_disk', { freeBytes });
    return freeBytes;
  } catch {
    signal('disk_check_failed');
    return null;
  }
}

export function monitor(directory) {
  if (!directory) return;
  journal = path.join(directory, 'alerts.jsonl');
  sampleDisk(directory);
  setInterval(() => {
    const freeBytes = sampleDisk(directory);
    console.info(JSON.stringify({ service: 'poppy', event: 'capacity', freeBytes,
      rssBytes: process.memoryUsage().rss, aiActive: generating.size, counts: Object.fromEntries(counts) }));
    counts.clear();
  }, 60000).unref();
}

export function admit(user, ai, growing) {
  const quota = quotas.check(user, user);
  if (!quota.allowed) return { status: 429, retryAfter: quota.retryAfter };
  if (lowSpace && growing) return { status: 503, retryAfter: 60 };
  if (!ai) return {};
  if (generating.has(user)) return { status: 429, retryAfter: 5 };
  if (generating.size >= 4) return { status: 503, retryAfter: 5 };
  const limit = aiQuotas.check(user, user);
  if (!limit.allowed) return { status: 429, retryAfter: limit.retryAfter };
  generating.add(user);
  return { release: () => generating.delete(user) };
}

export function storageLow() { return lowSpace; }
