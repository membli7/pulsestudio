import { DatabaseSync, backup } from 'node:sqlite';
import { readdir, readFile, writeFile, mkdtemp, rm, mkdir, lstat, unlink } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash, createCipheriv, createDecipheriv, randomBytes, createHmac, hkdfSync } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { acquireDataDirectory } from '../src/storage/ownership.js';

// Run in a one-off container. Mount the source at /source and an empty
// destination at /app/data. Never overwrite or merge an existing workspace.
const action = process.argv[2];
if (action === 'issue-code') {
  const [, , , directory, email, output] = process.argv;
  if (!directory || !email || !output) throw Error('Use issue-code RESTORED_DIRECTORY VERIFIED_EMAIL NEW_PRIVATE_FILE');
  const lock = acquireDataDirectory(directory);
  try {
    const db = new DatabaseSync(path.join(directory, '_auth.sqlite'), { readOnly: false });
    try {
      const account = db.prepare('SELECT id FROM accounts JOIN restore_pending ON account_id=id WHERE email=? AND password IS NOT NULL').get(email.trim().toLowerCase());
      if (!account) throw Error('No pending password recovery for this account.');
      const code = randomBytes(32).toString('hex');
      await writeFile(output, code, { flag: 'wx', mode: 0o600 });
      db.prepare('INSERT OR REPLACE INTO recovery_codes(account_id,digest) VALUES (?,?)').run(account.id, createHash('sha256').update(code).digest('hex'));
    } finally { db.close(); }
  } finally { lock.close(); }
  process.exit(0);
}
if (!['backup', 'restore'].includes(action)) throw new Error('Choose backup or restore.');
const local = process.argv.length === 5;
if (!local && (process.argv.length !== 3 || process.platform !== 'linux')) {
  throw new Error('Usage: node scripts/offline-snapshot.mjs backup|restore SOURCE NEW_DIRECTORY');
}
const source = local ? path.resolve(process.argv[3]) : '/source';
const dest = local ? path.resolve(process.argv[4]) : '/app/data';
const secret = process.env.POPPY_BACKUP_KEY;
if (!/^[0-9a-f]{64}$/i.test(secret || '')) throw Error('Set POPPY_BACKUP_KEY to a random 32-byte hex key.');
const derive = purpose => hkdfSync('sha256', Buffer.from(secret, 'hex'), 'poppy-snapshot-v1', purpose, 32);
const key = derive('encryption');
const sign = files => createHmac('sha256', derive('manifest')).update(JSON.stringify(files)).digest('hex');
const write = file => createWriteStream(file, { flags: 'wx', mode: 0o600 });
const manifest = 'snapshot.json';
const valid = name => /^[a-zA-Z0-9_-]{1,80}\.sqlite$/.test(name);
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
function verify(file, resetSessions) {
  const db = new DatabaseSync(file);
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('SQLite integrity check failed.');
    if (resetSessions) {
      db.exec('BEGIN IMMEDIATE; DELETE FROM login_sessions; DELETE FROM oauth_states;');
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recovery_codes'").get())
        db.exec('DELETE FROM recovery_codes');
      db.exec('CREATE TABLE IF NOT EXISTS restore_pending(account_id TEXT PRIMARY KEY); DELETE FROM restore_pending; INSERT INTO restore_pending SELECT id FROM accounts WHERE password IS NOT NULL');
      db.exec("UPDATE accounts SET password=lower(hex(randomblob(64))), salt=lower(hex(randomblob(32))) WHERE password IS NOT NULL; COMMIT;");
    }
  } finally { db.close(); }
}
if (!(await lstat(path.join(source, '_auth.sqlite'))).isFile()) throw new Error('Missing authentication database.');
if (action === 'backup' && (await readdir(source)).includes(manifest)) throw new Error('Choose the active data folder as the backup source.');
if (local) {
  // Reserve a fresh destination. Even an empty existing folder may be in use.
  await mkdir(dest, { mode: 0o700 });
} else if ((await readdir(dest)).length) throw new Error('Use a new empty output volume.');
const lock = action === 'backup' ? acquireDataDirectory(source) : null;
try {
  const marker = path.join(dest, '.poppy-incomplete');
  await writeFile(marker, action, { flag: 'wx', mode: 0o600 });
  const entries = await readdir(source, { withFileTypes: true });
  const files = entries.filter(entry => valid(entry.name)).map(entry => entry.name).sort();
  if (entries.some(entry => valid(entry.name) && !entry.isFile())) throw new Error('Expected regular database files.');
  if (!files.includes('_auth.sqlite')) throw new Error('Expected regular database files.');
  const hashes = {};
  let expected;
  if (action === 'restore') {
    if (!(await lstat(path.join(source, manifest))).isFile()) throw new Error('Missing regular manifest.');
    if (entries.some(entry => entry.name !== manifest && !valid(entry.name))) throw new Error('Unexpected file in snapshot.');
    const record = JSON.parse(await readFile(path.join(source, manifest), 'utf8'));
    if (record.version !== 1 || !record.files || sign(record.files) !== record.signature)
      throw Error('Invalid backup key or unauthenticated manifest.');
    expected = record.files;
    if (JSON.stringify(Object.keys(expected).sort()) !== JSON.stringify(files)) throw new Error('Incomplete snapshot.');
    for (const file of files) {
      if (await digest(path.join(source, file)) !== expected[file].digest) throw new Error('Snapshot checksum mismatch.');
    }
  }
  for (const file of files) {
    const input = path.join(source, file);
    const output = path.join(dest, file);
    if (action === 'backup') {
      const temp = await mkdtemp(path.join(tmpdir(), 'poppy-private-'));
      try {
        const plain = path.join(temp, file);
        const db = new DatabaseSync(input, { readOnly: true });
        try { await backup(db, plain); } finally { db.close(); }
        verify(plain, file === '_auth.sqlite');
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        cipher.setAAD(Buffer.from(file));
        await pipeline(createReadStream(plain), cipher, write(output));
        hashes[file] = { iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), digest: await digest(output) };
      } finally { await rm(temp, { recursive: true, force: true }); }
    } else {
      const { iv, tag } = expected[file];
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
      decipher.setAAD(Buffer.from(file));
      decipher.setAuthTag(Buffer.from(tag, 'hex'));
      try { await pipeline(createReadStream(input), decipher, write(output)); }
      catch (error) { await unlink(output).catch(() => {}); throw error; }
      verify(output, file === '_auth.sqlite');
    }
  }
  if (action === 'backup') await writeFile(path.join(dest, manifest), JSON.stringify({ version: 1, files: hashes, signature: sign(hashes) }), { flag: 'wx', mode: 0o600 });
  await unlink(marker);
  console.log('Verified', action, 'of', files.length, 'SQLite databases.');
} finally { lock?.close(); }
