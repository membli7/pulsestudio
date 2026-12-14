import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { localApi } from '../src/localApi.js';
import { hostingConfig } from '../src/auth/hosting.js';
process.env.POPPY_TEST_MEMORY_DB = '1';
process.env.POPPY_PUBLISHING_MODE = 'companion';
const studioOrigin = process.env.POPPY_TEST_PUBLIC_ORIGIN || 'http://127.0.0.1:8787';
const config = hostingConfig(studioOrigin.startsWith('https:') ? {
  POPPY_PUBLIC_ORIGIN: studioOrigin, POPPY_TRUSTED_PROXIES: '127.0.0.1', POPPY_PUBLISHING_MODE: 'companion',
} : {});

test('companion interface replaces managed-browser controls in composer and settings', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== studioOrigin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        const response = await localApi(new Request(request.url(), { method: request.method(), headers: await request.allHeaders(), body: request.postData() || undefined }), { config });
        return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
      }
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!/^(index\.html|assets\/[\w.-]+|manifest\.webmanifest|favicon\.svg)$/.test(file)) return route.abort();
      return route.fulfill({ path: path.resolve(process.env.POPPY_TEST_BUILD_DIR || 'dist', file) });
    });
    await page.goto(studioOrigin);
    await page.getByRole('button', { name: 'New here? Create an account' }).click();
    await page.getByLabel('Email', { exact: true }).fill('companion-ui@example.test');
    await page.getByLabel('Password', { exact: true }).fill('synthetic long password');
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.locator('[data-poppy-owner]').waitFor();
    if (config.origin) {
      const session = (await page.context().cookies()).find(cookie => cookie.name === 'poppy_session');
      assert.equal(session.secure, true);
      assert.equal(session.httpOnly, true);
      assert.equal(session.sameSite, 'Lax');
      assert.equal(await page.evaluate(() => document.cookie.includes('poppy_session')), false);
    }
    assert.equal(await page.evaluate(async () => (await fetch('/api/default/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'x', handle: '@review' }) })).status), 201);
    await page.evaluate(async () => {
      for (const handle of ['@second', '@first']) {
        const response = await fetch('/api/default/channels', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ platform: 'instagram', handle }),
        });
        if (!response.ok) throw Error('Account setup failed');
      }
    });
    await page.reload();
    await page.locator('#nav-settings').click();
    await page.getByRole('heading', { name: 'Your browser, your accounts' }).waitFor();
    await page.evaluate(() => {
      const owner = document.querySelector('[data-poppy-owner]').dataset.poppyOwner;
      localStorage.setItem('poppy.' + owner + '.savedPhotos', '[]');
      localStorage.setItem('poppy.other.savedPhotos', '[]');
    });
    page.once('dialog', dialog => dialog.accept());
    await page.getByText('Clear saved photos', { exact: true }).click();
    await page.getByText(/Gallery cleared/).waitFor();
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.endsWith('.savedPhotos'))), ['poppy.other.savedPhotos']);
    await page.getByLabel(/Allow Pollinations/).uncheck();
    assert.equal(await page.getByRole('button', { name: 'Open account browser' }).count(), 0);
    await page.getByRole('button', { name: 'New post', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Publish in your browser' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Prepare caption in browser' }).count(), 0);
    assert.ok(await page.locator('#ai-topic').isDisabled());
    await page.locator('#nav-settings').click();
    await page.getByLabel(/Allow Pollinations/).check();
    await page.getByRole('button', { name: 'New post', exact: true }).first().click();
    await page.getByText(/Pollinations receives your topic/).waitFor();
    await page.route('**/api/default/ai/text', route => route.fulfill({ json: { text: 'Synthetic suggestion' } }));
    await page.locator('#post-text').fill('Private content');
    await page.locator('#ai-topic').fill('Public topic');
    const request = page.waitForRequest('**/api/default/ai/text');
    await page.getByRole('button', {name: 'Write caption'}).click();
    const payload = (await request).postDataJSON();
    assert.equal(payload.topic, 'Public topic');
    assert.equal(payload.text, '');
    await page.locator('#post-platform').selectOption('instagram');
    const choices = page.locator('#ig-handle-select');
    const initialId = await choices.inputValue();
    const [selectedId] = await choices.selectOption({ label: '@second (browser shortcut)' });
    assert.notEqual(initialId, selectedId);
    assert.equal(await page.locator('#browser-account').inputValue(), selectedId);
    await page.locator('textarea').first().fill('Review in my own browser');
    await page.getByText('Share across platforms or plan a week', { exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Fill selected editors' }).isVisible(), true);
    const owner = await page.locator('[data-poppy-owner]').getAttribute('data-poppy-owner');
    const write = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/api/default/posts'));
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    assert.equal((await write).headers()['x-poppy-owner'], owner);
    await page.getByRole('heading', { name: 'Calendar & drafts' }).waitFor();
    assert.equal(await page.locator('.schedule-card').count(), 1);
    await page.reload();
    await page.locator('#nav-calendar').click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    assert.equal(await choices.inputValue(), selectedId);
    assert.equal(await page.locator('#browser-account').inputValue(), selectedId);
    await page.locator('#nav-settings').click();
    await page.getByText('Save a recovery code', { exact: true }).click();
    await page.getByLabel('Current password').first().fill('synthetic long password');
    await page.getByRole('button', { name: 'Generate recovery code' }).click();
    const code = await page.getByLabel('Recovery code', { exact: true }).inputValue();
    await page.getByRole('button', { name: 'Sign out on all devices' }).click();
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email', { exact: true }).fill('companion-ui@example.test');
    await page.getByLabel('Recovery code', { exact: true }).fill(code);
    await page.getByLabel('New password', { exact: true }).fill('replacement test password');
    await page.getByLabel('Confirm new password').fill('replacement test password');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await page.getByText(/Password reset\. Sign in/).waitFor();
    await page.getByLabel('Email', { exact: true }).fill('companion-ui@example.test');
    await page.getByLabel('Password', { exact: true }).fill('replacement test password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.locator('#nav-calendar').click();
    await page.locator('.schedule-card').getByText('Review in my own browser', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
    assert.equal((await page.context().cookies()).some(cookie => cookie.name === 'poppy_session'), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
