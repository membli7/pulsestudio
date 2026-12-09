import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
import { BrowserWorkflow } from '../src/posting/browserWorkflow.js';

const fixture = `<!doctype html><html><body>
<div data-testid="tweetTextarea_0" role="textbox" contenteditable="true"></div>
<button data-testid="tweetButton" onclick="window.submits=(window.submits||0)+1;document.querySelector('[data-testid=toast]').hidden=false">Post</button>
<div data-testid="toast" hidden>Your post was sent</div>
</body></html>`;

test('real Chromium: isolated sessions, preparation, verification pause, single confirmation and persistence', { timeout: 90000 }, async () => {
  const directories = [];
  const workflow = new BrowserWorkflow({
    profileRoot: path.resolve('.work', 'browser-tests', randomUUID()),
    launch: async directory => {
      directories.push(directory);
      const context = await chromium.launchPersistentContext(directory, { headless: true });
      // All external requests are intercepted. No real accounts or social actions.
      await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: fixture }));
      return context;
    },
  });
  const account = { id: 'channel-a', platform: 'x', handle: '@synthetic' };
  const second = { ...account, id: 'channel-b' };
  try {
    await workflow.open('user-a', account);
    const session = workflow.sessions.get('user-a/channel-a');
    await session.context.addCookies([{ name: 'synthetic-login', value: 'test', url: 'https://x.com', expires: Math.floor(Date.now()/1000) + 3600 }]);
    await workflow.open('user-a', second);
    assert.notEqual(directories[0], directories[1]);
    assert.equal((await workflow.sessions.get('user-a/channel-b').context.cookies()).length, 0);
    assert.equal(workflow.status('other-user', account).status, 'closed');

    const extraTab = await session.context.newPage();
    await session.page.close();
    await workflow.open('user-a', account);
    assert.equal(directories.length, 2, 'closed managed tab reuses the existing profile context');
    assert.equal(session.page.isClosed(), false);
    await extraTab.close();
    await session.page.setContent('<h1>Verify you are human</h1>');
    assert.equal((await workflow.prepare('user-a', account, 'First post')).status, 'manual_action');
    await session.page.goto('https://x.com/compose/post');
    let prepared = await workflow.prepare('user-a', account, 'First post');
    assert.equal(prepared.status, 'prepared');
    assert.equal(await session.page.locator('[data-testid=tweetTextarea_0]').innerText(), 'First post');
    assert.equal(await session.page.evaluate(() => window.submits || 0), 0);
    await assert.rejects(workflow.confirm('user-a', account, prepared.review.id, false), /Confirmation/);

    await session.page.locator('[data-testid=tweetTextarea_0]').fill('Changed manually');
    assert.equal((await workflow.confirm('user-a', account, prepared.review.id, true)).status, 'manual_action');
    assert.equal(await session.page.evaluate(() => window.submits || 0), 0);
    prepared = await workflow.prepare('user-a', account, 'Approved post');
    session.review.expiresAt = Date.now() - 1;
    await assert.rejects(workflow.confirm('user-a', account, prepared.review.id, true), /expired/);
    prepared = await workflow.prepare('user-a', account, 'Approved post');
    const result = await workflow.confirm('user-a', account, prepared.review.id, true);
    assert.equal(result.status, 'verified');
    assert.equal(await session.page.evaluate(() => window.submits), 1);
    await assert.rejects(workflow.confirm('user-a', account, prepared.review.id, true), /Confirmation/);
    await assert.rejects(workflow.prepare('user-a', account, 'Duplicate'), /submission result/);

    await workflow.close('user-a', account);
    await workflow.open('user-a', account);
    const reopened = workflow.sessions.get('user-a/channel-a');
    assert.equal((await reopened.context.cookies()).find(cookie => cookie.name === 'synthetic-login').value, 'test');
    await reopened.page.setContent(fixture.replace("document.querySelector('[data-testid=toast]').hidden=false", 'void 0'));
    prepared = await workflow.prepare('user-a', account, 'Unverified submission');
    const pending = workflow.confirm('user-a', account, prepared.review.id, true);
    await assert.rejects(workflow.confirm('user-a', account, prepared.review.id, true), /busy/);
    assert.equal((await pending).status, 'submitted');
    assert.equal(await reopened.page.evaluate(() => window.submits), 1);
    await workflow.closeUser('user-a');
    assert.equal(workflow.sessions.size, 0);
  } finally { await workflow.shutdown(); }
});

test('real Chromium: Instagram pauses for media, then fills the caption and confirms once', { timeout: 30000 }, async () => {
  const workflow = new BrowserWorkflow({
    profileRoot: path.resolve('.work', 'browser-tests', randomUUID()),
    launch: async directory => {
      const context = await chromium.launchPersistentContext(directory, { headless: true });
      await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<h1>Instagram fixture</h1>' }));
      return context;
    },
  });
  const account = { id: 'ig-a', platform: 'instagram', handle: '@synthetic' };
  try {
    await workflow.open('user-a', account);
    assert.match((await workflow.prepare('user-a', account, 'Caption')).message, /attach your media/);
    const session = workflow.sessions.get('user-a/ig-a');
    await session.page.setContent(`<div role="dialog"><textarea aria-label="Write a caption..."></textarea><button onclick="this.parentElement.innerHTML='Your post has been shared'">Share</button></div>`);
    const prepared = await workflow.prepare('user-a', account, 'Caption');
    assert.equal(prepared.status, 'prepared');
    assert.equal((await workflow.confirm('user-a', account, prepared.review.id, true)).status, 'verified');
  } finally { await workflow.shutdown(); }
});
