import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildCompanion } from '../scripts/build-companion.mjs';

test('HTTPS companion verifies sessions, locks after logout and rejects a different port', { timeout: 45000 }, async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'poppy-browser-companion-'));
  const studio = 'https://studio.example.test';
  let context;
  let identity = { owner: 'u-' + 'a'.repeat(32), scope: 'b'.repeat(64) };
  try {
    await buildCompanion(studio, folder);
    context = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true,
      args: ['--disable-extensions-except=' + folder, '--load-extension=' + folder] });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.protocol === 'chrome-extension:') return route.continue();
      if (url.hostname !== 'studio.example.test') return route.abort();
      if (url.pathname === '/api/auth/companion') return route.fulfill({ status: identity ? 200 : 401, json: identity || { error: 'Signed out' } });
      return route.fulfill({ contentType: 'text/html', body: `<html><head><link rel="manifest" href="/manifest.webmanifest"></head><body><main data-poppy-owner="${identity?.owner || ''}"></main></body></html>` });
    });
    const page = await context.newPage();
    await page.goto(studio);
    async function compose(target) {
      return target.evaluate(() => new Promise(resolve => {
        const id = crypto.randomUUID();
        const timer = setTimeout(() => resolve({ error: 'timeout' }), 3000);
        window.addEventListener('message', function receive(event) {
          if (event.data?.poppyResult !== id) return;
          clearTimeout(timer); window.removeEventListener('message', receive); resolve(event.data);
        });
        window.postMessage({ poppyRequest: id, action: 'compose', data: { platforms: ['x'], text: 'Private caption' } }, location.origin);
      }));
    }
    assert.equal((await compose(page)).value.count, 1);
    const panel = await context.newPage();
    await panel.goto(new URL('panel.html', worker.url()).href);
    await panel.getByText('Private caption').waitFor();
    const wrongPort = await context.newPage();
    await wrongPort.goto(studio + ':8443');
    assert.equal((await compose(wrongPort)).error, 'timeout');
    identity = null;
    await page.evaluate(() => document.querySelector('main').remove());
    assert.match((await compose(page)).error, /Sign in/);
    await panel.getByText('Private caption').waitFor({ state: 'detached' });
    identity = { owner: 'u-' + 'c'.repeat(32), scope: 'd'.repeat(64) };
    await page.reload();
    await panel.reload();
    await panel.waitForFunction(() => document.querySelector('#feedback').textContent === '');
    assert.equal(await panel.locator('#caption p').textContent(), '');
  } finally {
    await context?.close();
    await rm(folder, { recursive: true, force: true });
  }
});
