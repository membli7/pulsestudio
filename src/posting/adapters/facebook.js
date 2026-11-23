// src/posting/adapters/facebook.js
import { BasePlatformAdapter } from './base.js';

export class FacebookAdapter extends BasePlatformAdapter {
  constructor() {
    super('facebook');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    console.log(`[Playwright:Facebook] Navigating to Facebook...`);
    await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });

    if (page.url().includes('/login')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`Facebook login required. (Saved screenshot: ${screenshot})`);
    }

    // Click "What's on your mind?" trigger
    const createTrigger = page.locator('div[role="button"]:has-text("What\'s on your mind"), div[role="button"]:has-text("Create a post")').first();
    await createTrigger.waitFor({ state: 'visible', timeout: 15000 });
    await createTrigger.click();

    // Find post text dialog
    const textbox = page.locator('div[role="dialog"] div[role="textbox"][contenteditable="true"]').first();
    await textbox.waitFor({ state: 'visible', timeout: 10000 });
    await textbox.click();

    if (post.text) {
      await textbox.fill(post.text);
    }

    if (post.imageUrl) {
      const mediaFile = await this.prepareMediaFile(post.imageUrl);
      if (mediaFile) {
        const fileInput = page.locator('div[role="dialog"] input[type="file"]').first();
        if (await fileInput.count() > 0) {
          await fileInput.setInputFiles(mediaFile);
          await page.waitForTimeout(2000);
        }
      }
    }

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'before-submit');

    if (dryRun) {
      return { platform: 'facebook', success: true, dryRun: true, screenshot: proofScreenshot };
    }

    const postBtn = page.locator('div[role="dialog"] div[aria-label="Post"][role="button"], div[role="dialog"] button:has-text("Post")').first();
    await postBtn.click();
    await page.waitForTimeout(3000);
    const finalScreenshot = await this.takeScreenshot(page, 'published');

    return { platform: 'facebook', success: true, screenshot: finalScreenshot, publishedAt: new Date().toISOString() };
  }
}
