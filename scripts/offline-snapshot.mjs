import { DatabaseSync, backup } from 'node:sqlite';
import { readdir, readFile, writeFile, stat, copyFile } from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { acquireDataDirectory } from '../src/storage/ownership.js';

// Run in a one-off container. Mount the source at /source and an empty
// destination at /app/data. Never overwrite or merge an existing workspace.
const action = process.argv[2];
if (!['backup', 'restore'].includes(action)) throw new Error('Choose backup or restore.');
const source = '/source';
const dest = '/app/data';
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
      db.exec('BEGIN IMMEDIATE; DELETE FROM login_sessions; DELETE FROM oauth_states; COMMIT;');
    }
  } finally { db.close(); }
}
if ((await readdir(dest)).length) throw new Error('Use a new empty output volume.');
if (!(await stat(path.join(source, '_auth.sqlite'))).isFile()) throw new Error('Missing authentication database.');
const lock = action === 'backup' ? acquireDataDirectory(source) : null;
try {
  const files = (await readdir(source, { withFileTypes: true }))
    .filter(entry => entry.isFile() && valid(entry.name)).map(entry => entry.name).sort();
  if (!files.includes('_auth.sqlite')) throw new Error('Expected regular database files.');
  const hashes = {};
  if (action === 'restore') {
    const expected = JSON.parse(await readFile(path.join(source, manifest), 'utf8'));
    if (JSON.stringify(Object.keys(expected).sort()) !== JSON.stringify(files)) throw new Error('Incomplete snapshot.');
    for (const file of files) {
      if (await digest(path.join(source, file)) !== expected[file]) throw new Error('Snapshot checksum mismatch.');
    }
  }
  for (const file of files) {
    const input = path.join(source, file);
    const output = path.join(dest, file);
    if (action === 'backup') {
      const db = new DatabaseSync(input, { readOnly: true });
      try { await backup(db, output); } finally { db.close(); }
      verify(output, file === '_auth.sqlite');
      hashes[file] = await digest(output);
    } else {
      await copyFile(input, output, constants.COPYFILE_EXCL);
      verify(output, file === '_auth.sqlite');
    }
  }
  if (action === 'backup') await writeFile(path.join(dest, manifest), JSON.stringify(hashes), { flag: 'wx', mode: 0o600 });
  console.log('Verified', action, 'of', files.length, 'SQLite databases.');
} finally { lock?.close(); }
