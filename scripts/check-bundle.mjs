import { readFile, readdir, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const root = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const scripts = new Set(Array.from(html.matchAll(/(?:src|href)="\/(assets\/[\w.-]+\.js)"/g), match => match[1]));
assert.ok(scripts.size, 'No production entry scripts found');
let raw = 0, compressed = 0;
for (const name of scripts) {
  const file = await readFile(new URL(name, root));
  raw += file.length;
  compressed += gzipSync(file).length;
}
console.log('Initial JavaScript bytes', { raw, compressed });
assert.ok(raw <= 500000, 'Initial scripts exceed 500 kB');
for (const name of await readdir(new URL('assets/', root))) {
  if (name.endsWith('.js')) {
    const { size } = await stat(new URL('assets/' + name, root));
    assert.ok(size <= 500000, name + ' exceeds 500 kB');
  }
}
