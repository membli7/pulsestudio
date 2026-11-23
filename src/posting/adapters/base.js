// src/posting/adapters/base.js
import path from 'node:path';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(import.meta.url), '../../../../');
const screenshotDir = path.resolve(projectRoot, '.work', 'screenshots');
if (!existsSync(screenshotDir)) {
  mkdirSync(screenshotDir, { recursive: true });
}

export class BasePlatformAdapter {
  constructor(platformId) {
    this.platformId = platformId;
  }

  validate(post) {
    if (!post) throw new Error('Post payload is required');
    const text = String(post.text || '').trim();
    if (!text && !post.imageUrl) {
      throw new Error(`Cannot publish empty post to ${this.platformId}: text or image required.`);
    }
    return true;
  }

  async takeScreenshot(page, step = 'step') {
    try {
      const filename = `${this.platformId}-${Date.now()}-${step}.png`;
      const fullPath = path.join(screenshotDir, filename);
      await page.screenshot({ path: fullPath, fullPage: false });
      return fullPath;
    } catch {
      return null;
    }
  }

  /**
   * Helper to download or resolve local media file path for fileChooser or setInputFiles.
   */
  async prepareMediaFile(imageUrl) {
    if (!imageUrl) return null;
    if (imageUrl.startsWith('data:')) {
      // Data URL: extract buffer and save to temporary file
      const matches = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (matches) {
        const ext = matches[1].split('/')[1] || 'jpg';
        const buffer = Buffer.from(matches[2], 'base64');
        const tempPath = path.join(screenshotDir, `upload-${Date.now()}.${ext}`);
        writeFileSync(tempPath, buffer);
        return tempPath;
      }
    } else if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
      try {
        const res = await fetch(imageUrl);
        if (res.ok) {
          const buffer = Buffer.from(await res.arrayBuffer());
          const ext = (res.headers.get('content-type') || 'image/jpeg').split('/')[1] || 'jpg';
          const tempPath = path.join(screenshotDir, `upload-${Date.now()}.${ext}`);
          writeFileSync(tempPath, buffer);
          return tempPath;
        }
      } catch (err) {
        console.warn(`[Playwright:${this.platformId}] Could not download remote media:`, err.message);
      }
    }
    return null;
  }

  /**
   * Main automation method to be implemented by each platform adapter.
   */
  async post({ page, post, dryRun = false }) {
    throw new Error(`post() not implemented for ${this.platformId}`);
  }
}
