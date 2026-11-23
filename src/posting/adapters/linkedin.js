// src/posting/adapters/linkedin.js
import { BasePlatformAdapter } from './base.js';

export class LinkedInAdapter extends BasePlatformAdapter {
  constructor() {
    super('linkedin');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    console.log(`[Playwright:LinkedIn] Navigating to feed...`);
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 30000 });

    if (page.url().includes('/login') || page.url().includes('/checkpoint/')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`LinkedIn login required. Please authenticate session for LinkedIn first. (Saved screenshot: ${screenshot})`);
    }

    // Click "Start a post" button
    const startPostBtn = page.locator('button.share-box-feed-entry__trigger, button:has-text("Start a post")').first();
    await startPostBtn.waitFor({ state: 'visible', timeout: 15000 });
    await startPostBtn.click();

    // Find the editor modal
    const editor = page.locator('div.editor-content div[role="textbox"], div[data-placeholder*="What do you want to talk about"]').first();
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
      return {
        platform: 'linkedin',
        success: true,
        dryRun: true,
        screenshot: proofScreenshot,
      };
    }

    // Click Post button
    const postBtn = page.locator('button.share-actions__primary-action, button:has-text("Post")').last();
    await postBtn.waitFor({ state: 'visible', timeout: 5000 });
    await postBtn.click();

    await page.waitForTimeout(3000);
    const finalScreenshot = await this.takeScreenshot(page, 'published');

    return {
      platform: 'linkedin',
      success: true,
      screenshot: finalScreenshot,
      publishedAt: new Date().toISOString(),
    };
  }
}
