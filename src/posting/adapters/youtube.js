// src/posting/adapters/youtube.js
import { BasePlatformAdapter } from './base.js';

export class YouTubeAdapter extends BasePlatformAdapter {
  constructor() {
    super('youtube');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    console.log(`[Playwright:YouTube] Navigating to YouTube Studio...`);
    await page.goto('https://studio.youtube.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });

    if (page.url().includes('accounts.google.com')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`Google / YouTube login required. (Saved screenshot: ${screenshot})`);
    }

    // Click Create icon button -> "Create post"
    const createBtn = page.locator('#create-icon, ytcp-button:has-text("CREATE")').first();
    if (await createBtn.isVisible()) {
      await createBtn.click();
      const communityOpt = page.locator('tp-yt-paper-item:has-text("Create post")').first();
      if (await communityOpt.isVisible()) {
        await communityOpt.click();
      }
    }

    const editor = page.locator('#contenteditable-textarea, div[role="textbox"]').first();
    if (await editor.isVisible()) {
      await editor.click();
      if (post.text) await editor.fill(post.text);
    }

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'before-submit');

    if (dryRun) {
      return { platform: 'youtube', success: true, dryRun: true, screenshot: proofScreenshot };
    }

    const postBtn = page.locator('button:has-text("POST"), ytcp-button#post-button').first();
    if (await postBtn.isVisible()) {
      await postBtn.click();
      await page.waitForTimeout(3000);
    }

    const finalScreenshot = await this.takeScreenshot(page, 'published');
    return { platform: 'youtube', success: true, screenshot: finalScreenshot, publishedAt: new Date().toISOString() };
  }
}
