// scripts/run-scheduler.mjs
import { postScheduler } from '../src/posting/scheduler.js';

const tenantId = process.env.POPPY_TENANT || 'default';
const mode = process.argv.includes('--once') ? 'once' : 'watch';

console.log(`[Poppy Scheduler] Running in mode: ${mode} for tenant: ${tenantId}`);

if (mode === 'once') {
  const results = await postScheduler.checkAndPublishDuePosts(tenantId);
  console.log(`[Poppy Scheduler] Completed check. Processed ${results.length} posts.`);
  process.exit(0);
} else {
  postScheduler.start({ intervalMs: 30000, tenantId });
  process.on('SIGINT', () => {
    postScheduler.stop();
    process.exit(0);
  });
}
