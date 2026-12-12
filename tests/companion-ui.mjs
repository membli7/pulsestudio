import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { localApi } from '../src/localApi.js';
process.env.POPPY_TEST_MEMORY_DB = '1';
process.env.POPPY_PUBLISHING_MODE = 'companion';

test('companion interface replaces managed-browser controls in composer and settings', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== 'http://127.0.0.1:8787') return route.abort();
      if (url.pathname.startsWith('/api/')) {
        const response = await localApi(new Request(request.url(), { method: request.method(), headers: await request.allHeaders(), body: request.postData() || undefined }));
        return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
      }
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!/^(index\.html|assets\/[\w.-]+|manifest\.webmanifest|favicon\.svg)$/.test(file)) return route.abort();
      return route.fulfill({ path: path.resolve(process.env.POPPY_TEST_BUILD_DIR || 'dist', file) });
    });
    await page.goto('http://127.0.0.1:8787');
    await page.getByRole('button', { name: 'New here? Create an account' }).click();
    await page.getByLabel('Email', { exact: true }).fill('companion-ui@example.test');
    await page.getByLabel('Password', { exact: true }).fill('synthetic long password');
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.locator('[data-poppy-owner]').waitFor();
    assert.equal(await page.evaluate(async () => (await fetch('/api/default/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'x', handle: '@review' }) })).status), 201);
    await page.reload();
    await page.locator('#nav-settings').click();
    await page.getByRole('heading', { name: 'Your browser, your accounts' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Open account browser' }).count(), 0);
    await page.getByRole('button', { name: 'New post', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Publish in your browser' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Prepare caption in browser' }).count(), 0);
    await page.locator('textarea').first().fill('Review in my own browser');
    await page.getByText('Share across platforms or plan a week', { exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Fill selected editors' }).isVisible(), true);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await page.getByRole('heading', { name: 'Calendar & drafts' }).waitFor();
    assert.equal(await page.locator('.schedule-card').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
