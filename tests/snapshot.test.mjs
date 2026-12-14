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
const key = crypto.randomUUID().replaceAll('-', '').repeat(2);
const run = (action, source, dest, secret = key) => promisify(execFile)(process.execPath,
  [cli, action, source, dest], { env: { ...process.env, POPPY_BACKUP_KEY: secret }, windowsHide: true, timeout: 15000 });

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
      if (database === '_auth') db.exec("ALTER TABLE accounts ADD COLUMN email TEXT; UPDATE accounts SET email='owner@example.test'; ALTER TABLE accounts ADD COLUMN password TEXT; ALTER TABLE accounts ADD COLUMN salt TEXT; UPDATE accounts SET password='old'; CREATE TABLE recovery_codes(account_id TEXT PRIMARY KEY,digest TEXT); INSERT INTO recovery_codes VALUES ('1','old');");
    } finally { db.close(); }
  }
  const owner = acquireDataDirectory(source);
  try { await assert.rejects(run('backup', source, dir('busy')), /already in use/); }
  finally { owner.close(); }
  await run('backup', source, snapshot);
  assert.throws(() => acquireDataDirectory(snapshot), /backup/);
  await assert.rejects(run('restore', snapshot, source), /EEXIST/);
  await assert.rejects(run('restore', snapshot, dir('wrong'), '0'.repeat(64)), /Invalid backup key/);
  assert.equal((await readFile(dir('snapshot/user.sqlite'))).includes('SQLite format'), false);
  await run('restore', snapshot, restored);
  const auth = new DatabaseSync(dir('restored/_auth.sqlite'));
  assert.notEqual(auth.prepare('SELECT password FROM accounts').get().password, 'old');
  auth.close();
  assert.equal(count(restored, '_auth', 'recovery_codes'), 0);
  assert.equal(count(source, '_auth', 'recovery_codes'), 1);
  const issue = () => promisify(execFile)(process.execPath, [cli, 'issue-code', restored, 'owner@example.test', dir('private-code')]);
  await issue();
  await assert.rejects(issue(), /EEXIST/);
  const code = await readFile(dir('private-code'), 'utf8');
  const { createHash } = await import('node:crypto');
  const check = new DatabaseSync(dir('restored/_auth.sqlite'));
  assert.equal(check.prepare('SELECT digest FROM recovery_codes').get().digest, createHash('sha256').update(code).digest('hex'));
  check.close();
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
