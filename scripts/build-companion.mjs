import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function studioOrigin(value) {
  const url = new URL(value);
  if (url.hostname.includes('*') || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (url.protocol !== 'https:' && url.origin !== 'http://127.0.0.1:8787')) {
    throw new Error('Use an HTTPS origin without credentials, path, query or fragment. Local development supports http://127.0.0.1:8787.');
  }
  return url.origin;
}

export async function buildCompanion(value, output) {
  const origin = studioOrigin(value);
  const source = new URL('../extension/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', source), 'utf8'));
  const url = new URL(origin);
  const match = `${url.protocol}//${url.hostname}/*`;
  manifest.host_permissions = [match];
  manifest.content_scripts[0].matches = [match];
  // A fixed file list prevents secrets or browser profiles entering the package.
  await mkdir(output, { recursive: true });
  for (const file of ['bridge.js', 'worker.js', 'panel.js', 'panel.html', 'panel.css', 'popup.js', 'popup.html', 'popup.css', 'icon.png']) {
    await copyFile(new URL(file, source), path.join(output, file));
  }
  await writeFile(path.join(output, 'config.js'), `globalThis.POPPY_STUDIO_ORIGIN = ${JSON.stringify(origin)};\n`);
  await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return origin;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = fileURLToPath(new URL('../.work/companion-package/', import.meta.url));
  const origin = await buildCompanion(process.argv[2], output);
  console.log(`Companion for ${origin}: ${output}`);
}
