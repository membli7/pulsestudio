// src/posting/adapters/threads.js
import { BasePlatformAdapter } from './base.js';

export class ThreadsAdapter extends BasePlatformAdapter {
  constructor() {
    super('threads');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    console.log(`[Playwright:Threads] Navigating to Threads...`);
    await page.goto('https://www.threads.net/', { waitUntil: 'domcontentloaded', timeout: 30000 });

    if (page.url().includes('/login')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`Threads login required. (Saved screenshot: ${screenshot})`);
    }

    // Click "New thread" or compose trigger
    const composeTrigger = page.locator('div[role="button"]:has-text("Start a thread"), svg[aria-label="Create"]').first();
    await composeTrigger.waitFor({ state: 'visible', timeout: 15000 });
    await composeTrigger.click();

    const editor = page.locator('div[role="textbox"][contenteditable="true"]').first();
    await editor.waitFor({ state: 'visible', timeout: 10000 });
    await editor.click();

    if (post.text) {
      await editor.fill(post.text);
    }

    if (post.imageUrl) {
      const mediaFile = await this.prepareMediaFile(post.imageUrl);
      if (mediaFile) {
        const fileInput = page.locator('input[type="file"]').first();
        if (await fileInput.count() > 0) {
          await fileInput.setInputFiles(mediaFile);
          await page.waitForTimeout(2000);
        }
      }
    }

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'before-submit');

    if (dryRun) {
      return { platform: 'threads', success: true, dryRun: true, screenshot: proofScreenshot };
    }

    const postBtn = page.locator('div[role="button"]:has-text("Post")').last();
    await postBtn.click();
    await page.waitForTimeout(3000);
    const finalScreenshot = await this.takeScreenshot(page, 'published');

    return { platform: 'threads', success: true, screenshot: finalScreenshot, publishedAt: new Date().toISOString() };
  }
}
