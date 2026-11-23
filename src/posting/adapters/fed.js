// src/posting/adapters/fed.js
import { BasePlatformAdapter } from './base.js';

export class FedAdapter extends BasePlatformAdapter {
  constructor() {
    super('fed');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    const instanceUrl = post.instanceUrl || 'https://mastodon.social';
    console.log(`[Playwright:Fediverse] Navigating to ${instanceUrl}...`);
    await page.goto(`${instanceUrl}/publish`, { waitUntil: 'domcontentloaded', timeout: 30000 });

    if (page.url().includes('/auth/sign_in')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`Fediverse login required. (Saved screenshot: ${screenshot})`);
    }

    const textarea = page.locator('textarea.autosuggest-textarea__textarea, textarea[placeholder*="What is on your mind"]').first();
    await textarea.waitFor({ state: 'visible', timeout: 15000 });
    await textarea.click();

    if (post.text) {
      await textarea.fill(post.text);
    }

    if (post.imageUrl) {
      const mediaFile = await this.prepareMediaFile(post.imageUrl);
      if (mediaFile) {
        const fileInput = page.locator('input[type="file"][multiple]').first();
        if (await fileInput.count() > 0) {
          await fileInput.setInputFiles(mediaFile);
          await page.waitForTimeout(2000);
        }
      }
    }

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'before-submit');

    if (dryRun) {
      return { platform: 'fed', success: true, dryRun: true, screenshot: proofScreenshot };
    }

    const publishBtn = page.locator('button.button--block:has-text("Publish"), button:has-text("Publish!")').first();
    await publishBtn.click();
    await page.waitForTimeout(3000);
    const finalScreenshot = await this.takeScreenshot(page, 'published');

    return { platform: 'fed', success: true, screenshot: finalScreenshot, publishedAt: new Date().toISOString() };
  }
}
