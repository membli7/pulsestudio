import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, appendFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { acquireDataDirectory } from '../src/storage/ownership.js';

const cli = fileURLToPath(new URL('../scripts/offline-snapshot.mjs', import.meta.url));
const run = (action, source, dest) => promisify(execFile)(process.execPath,
  [cli, action, source, dest], { windowsHide: true, timeout: 15000 });

test('offline recovery preserves workspace data, rejects active or corrupt sources and strips sessions', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'poppy-backup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = name => path.join(root, name);
  const source = dir('source'), snapshot = dir('snapshot'), restored = dir('restored');
  await mkdir(source);
  const count = (folder, name, table) => {
    const db = new DatabaseSync(path.join(folder, name + '.sqlite'), { readOnly: true });
    try { return db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n; }
    finally { db.close(); }
  };
  for (const [database, tables] of [['_auth', ['accounts','login_sessions','oauth_states']], ['user', ['posts']]]) {
    const db = new DatabaseSync(path.join(source, database + '.sqlite'));
    try {
      db.exec('PRAGMA journal_mode=WAL');
      for (const table of tables) db.exec('CREATE TABLE ' + table + '(id INTEGER); INSERT INTO ' + table + ' VALUES(1)');
    } finally { db.close(); }
  }
  const owner = acquireDataDirectory(source);
  try { await assert.rejects(run('backup', source, dir('busy')), /already in use/); }
  finally { owner.close(); }
  await run('backup', source, snapshot);
  assert.throws(() => acquireDataDirectory(snapshot), /backup/);
  await assert.rejects(run('restore', snapshot, source), /EEXIST/);
  await run('restore', snapshot, restored);
  assert.equal(count(restored, 'user', 'posts'), 1);
  assert.equal(count(restored, '_auth', 'accounts'), 1);
  for (const table of ['login_sessions','oauth_states']) {
    assert.equal(count(source, '_auth', table), 1);
    assert.equal(count(restored, '_auth', table), 0);
  }
  await appendFile(path.join(snapshot, 'user.sqlite'), 'corruption');
  await assert.rejects(run('restore', snapshot, dir('bad')), /checksum mismatch/);
  await assert.rejects(readFile(dir('bad/_auth.sqlite')), /ENOENT/);
  assert.throws(() => acquireDataDirectory(dir('bad')), /Incomplete/);
});
