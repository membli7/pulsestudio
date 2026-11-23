// src/posting/adapters/generic.js
import { BasePlatformAdapter } from './base.js';

export class GenericAdapter extends BasePlatformAdapter {
  constructor(platformId = 'generic') {
    super(platformId);
  }

  async post({ page, post, dryRun = false }) {
    this.validate(post);
    console.log(`[Playwright:${this.platformId}] Simulating/posting to generic target...`);
    const targetUrl = post.targetUrl || 'about:blank';
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});

    const proofScreenshot = await this.takeScreenshot(page, dryRun ? 'preview-dryrun' : 'simulated');

    return {
      platform: this.platformId,
      success: true,
      dryRun,
      screenshot: proofScreenshot,
      publishedAt: new Date().toISOString(),
    };
  }
}
