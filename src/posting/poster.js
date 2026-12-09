// src/posting/poster.js
import { SessionManager } from './sessionManager.js';
import { getPlatformMeta, SUPPORTED_PLATFORMS } from './platforms.js';
import { XAdapter } from './adapters/x.js';
import { LinkedInAdapter } from './adapters/linkedin.js';
import { FacebookAdapter } from './adapters/facebook.js';
import { InstagramAdapter } from './adapters/instagram.js';
import { ThreadsAdapter } from './adapters/threads.js';
import { YouTubeAdapter } from './adapters/youtube.js';
import { FedAdapter } from './adapters/fed.js';
import { GenericAdapter } from './adapters/generic.js';
import { getDb } from '../db.js';

export class PostingService {
  constructor() {
    this.adapters = new Map([
      ['x', new XAdapter()],
      ['twitter', new XAdapter()],
      ['linkedin', new LinkedInAdapter()],
      ['facebook', new FacebookAdapter()],
      ['instagram', new InstagramAdapter()],
      ['threads', new ThreadsAdapter()],
      ['youtube', new YouTubeAdapter()],
      ['fed', new FedAdapter()],
      ['mastodon', new FedAdapter()],
    ]);
  }

  getAdapter(platformId) {
    const key = String(platformId || 'x').toLowerCase().trim();
    if (this.adapters.has(key)) return this.adapters.get(key);
    return new GenericAdapter(key);
  }

  /**
   * Publishes a post across specified platform(s) using Playwright.
   *
   * @param {Object} options
   * @param {Object} options.post Post data { id, text, imageUrl, title, platform }
   * @param {string|string[]} options.platform Target platform(s)
   * @param {string} options.tenantId Tenant id for session isolation & db
   * @param {boolean} options.dryRun If true, prepares & previews without finalizing submission
   * @param {boolean} options.headless Whether to run browser headless (defaults to true)
   */
  async publish({ post, platform, tenantId = 'default', dryRun = false, headless = true }) {
    if (!post) throw new Error('Missing post data');
    const text = String(post.text || '').trim();
    if (!text && !post.imageUrl) {
      throw new Error('Cannot publish empty post: text or image required.');
    }

    // Parse platform list
    let targetPlatforms = [];
    if (Array.isArray(platform)) {
      targetPlatforms = platform;
    } else if (typeof platform === 'string' && platform.includes(',')) {
      targetPlatforms = platform.split(',').map((p) => p.trim());
    } else if (platform === 'all') {
      targetPlatforms = ['x', 'linkedin', 'facebook', 'instagram', 'threads', 'youtube', 'fed'];
    } else {
      targetPlatforms = [platform || post.platform || 'x'];
    }

    const db = getDb(tenantId);
    if (post.id) {
      try {
        db.prepare('UPDATE posts SET status = ?, updated_at = ? WHERE id = ?')
          .run('publishing', new Date().toISOString(), post.id);
      } catch {
        // Continue even if local record update was not applicable
      }
    }

    const results = [];
    let hasFailure = false;
    let lastError = null;

    // Check simulation flag from environment
    const isSimulated = dryRun || process.env.PLAYWRIGHT_SIMULATION === 'true';

    for (const plat of targetPlatforms) {
      const adapter = this.getAdapter(plat);
      let context = null;
      let page = null;

      try {
        if (isSimulated) {
          console.log(`[PostingService] Simulating Playwright publish to ${plat}...`);
          results.push({
            platform: plat,
            success: true,
            simulated: true,
            publishedAt: null,
          });
          continue;
        }

        const { chromium } = await import('playwright');
        const targetHandle = post.handle || '';
        const sessionDir = SessionManager.getSessionDir(tenantId, plat, targetHandle);

        context = await chromium.launchPersistentContext(sessionDir, {
          headless,
          viewport: { width: 1280, height: 800 },
          args: ['--disable-blink-features=AutomationControlled'],
        });

        page = context.pages()[0] || (await context.newPage());
        const result = await adapter.post({ page, post, dryRun });
        results.push(result);
      } catch (err) {
        console.error(`[PostingService] Error posting to ${plat}:`, err.message);
        hasFailure = true;
        lastError = err.message;
        results.push({
          platform: plat,
          success: false,
          error: err.message,
        });
      } finally {
        if (context) {
          await context.close().catch(() => {});
        }
      }
    }

    const overallSuccess = !hasFailure && results.length > 0;
    const finalStatus = isSimulated ? 'simulated' : overallSuccess ? 'published' : 'failed';

    if (post.id) {
      try {
        db.prepare(
          'UPDATE posts SET status = ?, publish_status = ?, publish_error = ?, published_at = ?, updated_at = ? WHERE id = ?'
        ).run(
          finalStatus,
          finalStatus,
          lastError || null,
          overallSuccess && !isSimulated ? new Date().toISOString() : null,
          new Date().toISOString(),
          post.id
        );
      } catch {
        // Local database update
      }
    }

    return {
      success: overallSuccess,
      status: finalStatus,
      platforms: targetPlatforms,
      results,
      error: lastError,
      publishedAt: overallSuccess && !isSimulated ? new Date().toISOString() : null,
    };
  }
}

export const postingService = new PostingService();
