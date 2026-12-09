import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_PLATFORMS } from './platforms.js';

const root = fileURLToPath(new URL('../../.work/browser-profiles/', import.meta.url));
const fail = (message, status = 409) => Object.assign(new Error(message), { status });
const digest = value => createHash('sha256').update(value).digest('hex');

// Deliberately small adapters: unsupported layouts pause instead of guessing a button.
export const COMPOSERS = {
  x: { editor: '[data-testid="tweetTextarea_0"]', submit: '[data-testid="tweetButton"]', success: '[data-testid="toast"]', successText: /your post was sent|your post was posted/i },
  instagram: { editor: '[role="textbox"][aria-label^="Write a caption"], textarea[aria-label^="Write a caption"]', submit: '[role="dialog"] [role="button"]:text-is("Share"), [role="dialog"] button:text-is("Share")', success: '[role="dialog"]', successText: /your post has been shared/i },
};

export class BrowserWorkflow {
  constructor({ launch, profileRoot = root, maxContexts = 4 } = {}) {
    this.launch = launch || (async directory => {
      const { chromium } = await import('playwright');
      return chromium.launchPersistentContext(directory, { headless: false, viewport: { width: 1280, height: 850 } });
    });
    this.profileRoot = profileRoot;
    this.sessions = new Map();
    this.locks = new Set();
    this.opening = new Set();
    this.maxContexts = maxContexts;
  }

  key(userId, channel) {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(userId) || !/^[a-zA-Z0-9_-]{1,80}$/.test(channel.id) || !Object.hasOwn(SUPPORTED_PLATFORMS, channel.platform)) throw fail('Invalid account.', 400);
    return `${userId}/${channel.id}`;
  }

  async exclusive(userId, channel, action) {
    const key = this.key(userId, channel);
    if (this.locks.has(key)) throw fail('This account is busy. Wait for the current action.');
    this.locks.add(key);
    try { return await action(key); } finally { this.locks.delete(key); }
  }

  publicState(session) {
    return { status: session?.status || 'closed', message: session?.message || 'Open this account browser to sign in.', review: session?.review ? { id: session.review.id, text: session.review.text, account: session.channel.handle, expiresAt: session.review.expiresAt } : null };
  }

  async open(userId, channel) {
    return this.exclusive(userId, channel, async key => {
      let session = this.sessions.get(key);
      if (session && !session.page.isClosed()) { await session.page.bringToFront(); return this.publicState(session); }
      if (session) {
        // The user may close the managed tab while leaving another tab in this profile.
        session.page = await session.context.newPage();
        session.page.setDefaultTimeout(5000);
        session.review = null;
        if (!['submitted', 'submission_unknown', 'verified'].includes(session.status)) {
          this.pause(session, 'Account tab reopened. Review the account and prepare the caption again.');
        }
      } else {
        if (this.sessions.size + this.opening.size >= this.maxContexts) throw fail(`At most ${this.maxContexts} account browsers can be open at once. Close an account browser before opening another.`, 429);
        this.opening.add(key);
        let context;
        try {
          context = await this.launch(path.join(this.profileRoot, userId, channel.id));
          const page = context.pages()[0] || await context.newPage();
          page.setDefaultTimeout(5000);
          session = { context, page, channel, status: 'manual_action', message: 'Sign in in the account browser. Complete any verification there, then prepare your post.', review: null };
          this.sessions.set(key, session);
          context.on('close', () => { if (this.sessions.get(key) === session) this.sessions.delete(key); });
        } catch {
          if (context) await context.close().catch(() => {});
          throw fail('Could not start Chromium. Run npx playwright install chromium, close any other process using this account profile, and try again.', 503);
        } finally { this.opening.delete(key); }
      }
      try { await session.page.goto(SUPPORTED_PLATFORMS[channel.platform].composeUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }); }
      catch { session.message = 'The platform did not finish loading. Check the account browser and your connection.'; }
      return this.publicState(session);
    });
  }

  async obstacle(session) {
    const { page, channel } = session;
    if (page.isClosed()) return 'The account browser was closed. Open it again.';
    const url = new URL(page.url());
    const expected = new URL(SUPPORTED_PLATFORMS[channel.platform].composeUrl);
    if (url.origin !== expected.origin) return 'Sign in or finish verification in the account browser, then return to the platform.';
    if (/\/login|\/challenge|\/checkpoint|\/captcha|\/accounts\/suspended|\/i\/flow/i.test(url.pathname)) return 'Complete sign-in or verification in the account browser, then try again.';
    if (await page.locator('input[type="password"], iframe[src*="captcha"], iframe[src*="challenge"], [data-testid="ocfEnterTextTextInput"]').first().isVisible().catch(() => false)) return 'Sign-in or verification needs your attention in the account browser.';
    if (await page.getByText(/verify (that )?you are human|confirm you.re human|unusual activity|security check|enter.*verification code/i).first().isVisible().catch(() => false)) return 'Human verification is required. Complete it manually in the account browser.';
    return null;
  }

  pause(session, message) {
    session.review = null;
    session.status = 'manual_action';
    session.message = message;
    return this.publicState(session);
  }

  async prepare(userId, channel, text) {
    if (typeof text !== 'string' || !text.trim() || text.length > SUPPORTED_PLATFORMS[channel.platform]?.charLimit) throw fail('Enter a caption within the platform character limit.', 400);
    return this.exclusive(userId, channel, async key => {
      const session = this.sessions.get(key);
      if (!session || session.page.isClosed()) throw fail('Open this account browser and sign in first.');
      // Never automatically retry a click whose outcome could be an actual post.
      if (['submitted', 'submission_unknown', 'verified'].includes(session.status)) throw fail('This browser has a submission result. Close it and open it again before starting another post. Check the platform for duplicates first.');
      session.review = null;
      const obstacle = await this.obstacle(session);
      if (obstacle) return this.pause(session, obstacle);
      const adapter = COMPOSERS[channel.platform];
      if (!adapter) return this.pause(session, 'Automatic preparation is not available for this platform yet. Compose and send in the account browser.');
      const { page } = session;
      try {
        if (channel.platform === 'x' && !await page.locator(adapter.editor).isVisible()) {
          await page.goto(SUPPORTED_PLATFORMS.x.composeUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
        }
        const blocked = await this.obstacle(session);
        if (blocked) return this.pause(session, blocked);
        const editor = page.locator(adapter.editor);
        const submit = page.locator(adapter.submit);
        if (await editor.count() !== 1 || !await editor.isVisible()) return this.pause(session, channel.platform === 'instagram' ? 'In Instagram, choose Create, attach your media, and advance to the caption screen. Then click Prepare again.' : 'Open a single post composer in the account browser, then click Prepare again.');
        await editor.fill(text.trim());
        if (await submit.count() !== 1 || !await submit.isVisible() || !await submit.isEnabled()) return this.pause(session, 'Caption filled, but a unique enabled submit button was not found. Finish media selection or review the page manually.');
        session.status = 'prepared';
        session.message = 'Caption prepared. Review the actual signed-in account, media, and audience in the browser before confirming.';
        session.review = { id: randomUUID(), text: text.trim(), url: page.url(), expiresAt: Date.now() + 300000 };
        // Textareas expose their current value separately from textContent.
        session.review.hash = digest(await this.editorText(editor));
        return this.publicState(session);
      } catch {
        return this.pause(session, 'The platform layout changed or did not respond. Check the browser and prepare again. No submit action was attempted.');
      }
    });
  }

  async editorText(editor) {
    return editor.evaluate(element => 'value' in element ? element.value : element.innerText);
  }

  async confirm(userId, channel, reviewId, confirmed) {
    return this.exclusive(userId, channel, async key => {
      const session = this.sessions.get(key);
      const review = session?.review;
      if (confirmed !== true || session?.status !== 'prepared' || !review || review.id !== reviewId || review.expiresAt < Date.now()) throw fail('Confirmation is missing, expired, or already used. Prepare the post again.');
      session.review = null; // Consume before any asynchronous work or potential click.
      session.status = 'checking';
      const adapter = COMPOSERS[channel.platform];
      try {
        const obstacle = await this.obstacle(session);
        if (obstacle) return this.pause(session, obstacle);
        const editor = session.page.locator(adapter.editor);
        const submit = session.page.locator(adapter.submit);
        if (session.page.url() !== review.url || await editor.count() !== 1 || digest(await this.editorText(editor)) !== review.hash || await submit.count() !== 1 || !await submit.isEnabled()) return this.pause(session, 'The composer changed after preparation. Review it and prepare again.');
        const success = session.page.locator(adapter.success).filter({ hasText: adapter.successText }).first();
        const staleSuccess = await success.isVisible();
        // Mark uncertain before click: even a timeout may follow a successful submission.
        session.status = 'submission_unknown';
        session.message = 'A submit action was attempted. Check the platform before doing anything else; Poppy will not retry it.';
        await submit.click({ timeout: 5000 });
        session.status = 'submitted';
        session.message = 'Submit clicked. Delivery is not yet verified. Check the account browser; do not submit again.';
        try {
          if (staleSuccess) return this.publicState(session);
          await success.waitFor({ state: 'visible', timeout: 5000 });
          session.status = 'verified';
          session.message = 'The platform displayed its post-success confirmation. Check your profile for the published post.';
        } catch { /* A missing success signal must never become a false published status. */ }
      } catch {
        if (session.status === 'checking') return this.pause(session, 'Could not verify the prepared composer. Prepare again. No submit action was attempted.');
      }
      return this.publicState(session);
    });
  }

  status(userId, channel) { return this.publicState(this.sessions.get(this.key(userId, channel))); }

  async close(userId, channel) {
    return this.exclusive(userId, channel, async key => {
      const session = this.sessions.get(key);
      if (session) { await session.context.close(); this.sessions.delete(key); }
      return this.publicState(null);
    });
  }

  async closeUser(userId) {
    const sessions = [...this.sessions.entries()].filter(([key]) => key.startsWith(`${userId}/`));
    if ([...this.locks].some(key => key.startsWith(`${userId}/`))) throw fail('An account action is still running. Wait before signing out.');
    await Promise.all(sessions.map(([, session]) => this.close(userId, session.channel)));
  }

  async shutdown() { await Promise.allSettled([...this.sessions.values()].map(session => session.context.close())); }
}

export const browserWorkflow = new BrowserWorkflow();
