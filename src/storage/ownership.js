import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const defaultDirectory = fileURLToPath(new URL('../../data/', import.meta.url));
let ownership;

export function testMemoryDatabase() {
  return process.env.POPPY_TEST_MEMORY_DB === '1' &&
    (Boolean(process.env.NODE_TEST_CONTEXT) || process.execArgv.includes('--test'));
}

// A separate database holds only the ownership lock, never application data.
// Keep the file in place: unlinking a locked file can allow a second owner.
export function acquireDataDirectory(directory) {
  mkdirSync(directory, { recursive: true });
  const canonicalDirectory = realpathSync(directory);
  if (existsSync(path.join(canonicalDirectory, '.poppy-incomplete'))) {
    throw new Error('Incomplete snapshot operation. Restore into a fresh directory.');
  }
  if (existsSync(path.join(canonicalDirectory, 'snapshot.json'))) {
    throw new Error('This is a backup. Restore it into a new data directory before starting Poppy.');
  }
  let lock;
  try {
    lock = new DatabaseSync(path.join(canonicalDirectory, '.poppy-owner.sqlite'), { timeout: 0 });
    lock.exec('BEGIN EXCLUSIVE');
  } catch (cause) {
    lock?.close();
    const busy = cause.errcode === 5 || cause.errcode === 6;
    throw Object.assign(new Error(busy
      ? `Poppy data directory is already in use: ${canonicalDirectory}. Stop the other API process before starting this one.`
      : `Cannot acquire Poppy data-directory ownership: ${canonicalDirectory}. ${cause.message}`, { cause }), {
      code: busy ? 'POPPY_DATA_IN_USE' : 'POPPY_DATA_LOCK_FAILED',
    });
  }
  return { directory: canonicalDirectory, close: () => lock.close() };
}

export function ensureDataOwnership() {
  if (testMemoryDatabase()) return null;
  // Keep this connection alive until process exit, including HTTP/worker drain.
  // OS file locks are released on process death; no stale-lock deletion is used.
  ownership ||= acquireDataDirectory(path.resolve(process.env.POPPY_DATA_DIR || defaultDirectory));
  return ownership.directory;
}
