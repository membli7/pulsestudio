// src/posting/adapters/x.js
import { BasePlatformAdapter } from './base.js';

export class XAdapter extends BasePlatformAdapter {
  constructor() {
    super('x');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    console.log(`[Playwright:X] Navigating to compose...`);
    await page.goto('https://x.com/compose/post', { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Check if redirected to login
    if (page.url().includes('/login') || page.url().includes('/i/flow/login')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`X login required. Please authenticate the session for X first. (Saved screenshot: ${screenshot})`);
    }

    // Locate compose textarea
    const textarea = page.locator('div[data-testid="tweetTextarea_0"], div[role="textbox"][contenteditable="true"]').first();
    await textarea.waitFor({ state: 'visible', timeout: 15000 });
    await textarea.click();

    // Type text
    if (post.text) {
      await textarea.fill(post.text);
    }

    // Handle image upload if present
    if (post.imageUrl) {
      const mediaFile = await this.prepareMediaFile(post.imageUrl);
      if (mediaFile) {
        const fileInput = page.locator('input[data-testid="fileInput"], input[type="file"]').first();
        if (await fileInput.count() > 0) {
          await fileInput.setInputFiles(mediaFile);
          await page.waitForTimeout(1500); // wait for upload preview
        }
      }
    }

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'before-submit');

    if (dryRun) {
      console.log(`[Playwright:X] Dry-run completed successfully.`);
      return {
        platform: 'x',
        success: true,
        dryRun: true,
        screenshot: proofScreenshot,
        url: page.url(),
      };
    }

    // Click Tweet / Post button
    const postButton = page.locator('button[data-testid="tweetButton"], button[data-testid="tweetButtonInline"]').first();
    await postButton.waitFor({ state: 'visible', timeout: 5000 });
    await postButton.click();

    // Wait for compose dialog to dismiss or post to complete
    await page.waitForTimeout(2500);
    const finalScreenshot = await this.takeScreenshot(page, 'published');

    return {
      platform: 'x',
      success: true,
      screenshot: finalScreenshot,
      url: 'https://x.com',
      publishedAt: new Date().toISOString(),
    };
  }
}
