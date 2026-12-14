import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildCompanion } from '../scripts/build-companion.mjs';

test('real loopback TLS, Nginx, hosted API, built studio and packaged companion', { timeout: 150000 }, async () => {
  const args = ['bash', 'tests/localhost-stack.sh', process.env.POPPY_TEST_IMAGE || 'poppy:check'];
  if (process.platform === 'win32') args.unshift('wsl.exe', '-d', 'Ubuntu', '--');
  const stack = spawn(args.shift(), args, { windowsHide: true, stdio: ['pipe','pipe','inherit'] });
  const exited = once(stack, 'exit');
  const folder = await mkdtemp(path.join(tmpdir(), 'poppy-tls-'));
  let context;
  try {
    let log = '';
    const [, studio, pin] = await new Promise((resolve, reject) => {
      stack.stdout.on('data', chunk => {
        log += chunk;
        const ready = log.match(/READY (https:\/\/127\.0\.0\.1:\d+) ([A-Za-z0-9+/=]+)\s/);
        if (ready) resolve(ready);
      });
      exited.then(([code]) => reject(Error('Stack exited ' + code + ': ' + log)), reject);
    });
    await buildCompanion(studio, folder);
    context = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true,
      args: ['--ignore-certificate-errors-spki-list=' + pin, '--disable-extensions-except=' + folder, '--load-extension=' + folder] });
    context.setDefaultTimeout(12000);
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === studio || url.protocol === 'chrome-extension:') return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    const home = await page.goto(studio);
    assert.equal(home.status(), 200);
    assert.match(home.headers()['strict-transport-security'], /max-age=31536000/);
    const signup = async email => {
      await page.getByText('New here? Create an account').click();
      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Password', { exact: true }).fill('disposable testing passphrase');
      await page.getByRole('button', { name: 'Create account', exact: true }).click();
      await page.locator('[data-poppy-owner]').waitFor();
      return page.locator('[data-poppy-owner]').getAttribute('data-poppy-owner');
    };
    const first = await signup('one@example.test');
    const session = (await context.cookies()).find(c => c.name === 'poppy_session');
    assert.ok(session.secure && session.httpOnly && session.sameSite === 'Lax');
    assert.equal(await page.evaluate(async () => (await fetch('/healthz')).status), 404);
    await page.getByRole('button', { name: 'New post', exact: true }).first().click();
    await page.locator('textarea').first().fill('Private fixture caption');
    await page.getByText('Share across platforms or plan a week').click();
    await page.getByRole('button', { name: 'Open 1 posting tabs' }).click();
    await page.getByText(/Opened 1 tabs/).waitFor();
    const panel = await context.newPage();
    await panel.goto(new URL('panel.html', worker.url()).href);
    await panel.getByText('Private fixture caption').waitFor();
    await worker.evaluate(async () => {
      const key = Object.keys(await chrome.storage.session.get(null)).find(k => k.endsWith(':caption'));
      await chrome.storage.session.set({ [key.replace(/caption$/, 'clip-test')]: {
        text: 'Private fixture reply', url: 'https://x.com/messages', time: 1,
      } });
    });
    await panel.getByText('Private fixture reply').waitFor();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await page.locator('.schedule-card').getByText('Private fixture caption').waitFor();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await panel.getByText('Private fixture caption').waitFor({ state: 'detached' });
    await panel.getByText('Private fixture reply').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(async () => (await fetch('/api/auth/me')).status), 401);
    assert.match(await page.evaluate(() => new Promise(resolve => {
      const id = crypto.randomUUID();
      window.addEventListener('message', event => { if (event.data?.poppyResult === id) resolve(event.data.error); });
      window.postMessage({ poppyRequest: id, action: 'compose', data: { platforms: ['x'], text: 'Denied' } }, location.origin);
      setTimeout(() => resolve('timeout'), 4000);
    })), /Sign in/);
    assert.notEqual(await signup('two@example.test'), first);
    assert.equal(await page.evaluate(async id => (await fetch('/api/' + id + '/posts')).status, first), 404);
    assert.deepEqual(await page.evaluate(async () => (await (await fetch('/api/default/posts')).json()).posts), []);
    await panel.reload();
    await panel.waitForFunction(() => document.querySelector('#feedback').textContent === '');
    assert.equal(await panel.locator('#queue article').count(), 0);
    assert.equal(await panel.locator('#caption p').textContent(), '');
    // Exercise repeated TLS reads with a media-heavy batch, retaining no real photos.
    const metrics = await page.evaluate(async () => {
      const imageUrl = 'data:image/png;base64,' + 'A'.repeat(1024 * 1024);
      const result = await fetch('/api/default/posts/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId: crypto.randomUUID(), text: 'Media rehearsal', imageUrl,
          platforms: ['x', 'instagram', 'facebook'], dates: Array.from({ length: 7 }, (_, day) =>
            new Date(Date.now() + (day + 1) * 86400000).toISOString()) }),
      });
      if (!result.ok) throw Error('Batch failed ' + result.status);
      const times = [];
      for (let i = 0; i < 20; i++) {
        await Promise.all(Array.from({ length: 6 }, async () => {
          const start = performance.now();
          const response = await fetch('/api/default/posts?summary=1');
          const { posts } = await response.json();
          if (posts?.length !== 21 || posts.some(p => !p.hasImage || p.imageUrl || p.image_url))
            throw Error('Invalid summary page');
          times.push(performance.now() - start);
        }));
      }
      const { posts } = await (await fetch('/api/default/posts?summary=1')).json();
      const { post } = await (await fetch('/api/default/posts/' + posts[0].id)).json();
      return { intact: post.imageUrl === imageUrl, reads: times.length, p95: times.sort((a,b) => a-b)[113] };
    });
    assert.ok(metrics.intact);
    assert.equal(metrics.reads, 120);
    console.log('120 TLS summary reads at concurrency six, p95 ms:', metrics.p95.toFixed(1));
  } finally {
    stack.stdin.end('stop\n');
    await context?.close();
    await rm(folder, { recursive: true, force: true });
    await exited;
  }
});
