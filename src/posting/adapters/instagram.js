// src/posting/adapters/instagram.js
import { BasePlatformAdapter } from './base.js';

export class InstagramAdapter extends BasePlatformAdapter {
  constructor() {
    super('instagram');
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    if (!post.imageUrl && !dryRun) {
      throw new Error('Instagram requires an image or video to create a post.');
    }

    console.log(`[Playwright:Instagram] Navigating to Instagram...`);
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });

    if (page.url().includes('/accounts/login')) {
      const screenshot = await this.takeScreenshot(page, 'login-required');
      throw new Error(`Instagram login required. (Saved screenshot: ${screenshot})`);
    }

    // Click "New post" / Create icon
    const createBtn = page.locator('svg[aria-label="New post"], a[href="#"]:has-text("Create"), svg[aria-label="Create"]').first();
    await createBtn.waitFor({ state: 'visible', timeout: 15000 });
    await createBtn.click();

    if (post.imageUrl) {
      const mediaFile = await this.prepareMediaFile(post.imageUrl);
      if (mediaFile) {
        const fileInput = page.locator('input[type="file"]').first();
        await fileInput.setInputFiles(mediaFile);
        await page.waitForTimeout(2000);

        // Next button (crop / filter)
        const nextBtn = page.locator('div[role="button"]:has-text("Next")').first();
        if (await nextBtn.isVisible()) {
          await nextBtn.click();
          await page.waitForTimeout(1000);
          if (await nextBtn.isVisible()) {
            await nextBtn.click(); // Next to caption
            await page.waitForTimeout(1000);
          }
        }
      }
    }

    // Write caption
    const captionBox = page.locator('div[aria-label="Write a caption..."][role="textbox"]').first();
    if (await captionBox.isVisible() && post.text) {
      await captionBox.click();
      await captionBox.fill(post.text);
    }

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'before-submit');

    if (dryRun) {
      return { platform: 'instagram', success: true, dryRun: true, screenshot: proofScreenshot };
    }

    const shareBtn = page.locator('div[role="button"]:has-text("Share")').first();
    await shareBtn.click();
    await page.waitForTimeout(4000);
    const finalScreenshot = await this.takeScreenshot(page, 'published');

    return { platform: 'instagram', success: true, screenshot: finalScreenshot, publishedAt: new Date().toISOString() };
  }
}
