// src/posting/scheduler.js
import { getDb } from '../db.js';
import { postingService } from './poster.js';

export class PostScheduler {
  constructor() {
    this.timer = null;
    this.isProcessing = false;
  }

  /**
   * Scans for due posts in the specified tenant and publishes them via Playwright.
   */
  async checkAndPublishDuePosts(tenantId = 'default') {
    if (this.isProcessing) return [];
    this.isProcessing = true;

    try {
      const db = getDb(tenantId);
      const now = new Date().toISOString();
      const duePosts = db.prepare(
        "SELECT * FROM posts WHERE status = 'scheduled' AND due_at IS NOT NULL AND due_at <= ? ORDER BY due_at ASC"
      ).all(now);

      if (!duePosts || duePosts.length === 0) {
        return [];
      }

      console.log(`[Scheduler] Found ${duePosts.length} due scheduled posts for tenant "${tenantId}".`);
      const results = [];

      for (const rawPost of duePosts) {
        const post = {
          id: rawPost.id,
          title: rawPost.title,
          text: rawPost.text,
          imageUrl: rawPost.image_url,
          platform: rawPost.platform || rawPost.channel_id || 'x',
          dueAt: rawPost.due_at,
        };

        console.log(`[Scheduler] Processing scheduled post ${post.id} (${post.platform})...`);
        const result = await postingService.publish({
          post,
          platform: post.platform,
          tenantId,
        });

        results.push({ postId: post.id, ...result });
      }

      return results;
    } catch (err) {
      console.error('[Scheduler] Error checking due posts:', err);
      return [];
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Starts periodic polling for scheduled posts.
   */
  start({ intervalMs = 30000, tenantId = 'default' } = {}) {
    if (this.timer) return;
    console.log(`[Scheduler] Started scheduled post runner (polling every ${Math.round(intervalMs / 1000)}s)...`);
    this.timer = setInterval(() => {
      this.checkAndPublishDuePosts(tenantId).catch(() => {});
    }, intervalMs);
    // Initial run
    this.checkAndPublishDuePosts(tenantId).catch(() => {});
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log('[Scheduler] Stopped scheduled post runner.');
    }
  }
}

export const postScheduler = new PostScheduler();
