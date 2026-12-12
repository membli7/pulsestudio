import { getDb } from '../../src/db.js';
import { PublishingJobs } from '../../src/posting/publishingJobs.js';

const db = getDb('ownership-test');
let dispatches = 0;
const jobs = new PublishingJobs({
  prepare: async () => ({ status: 'prepared', message: 'Synthetic approval', review: { id: crypto.randomUUID(), expiresAt: Date.now() + 300000 } }),
  confirm: async () => {
    dispatches++;
    process.send({ event: 'dispatched' });
    return new Promise(() => {}); // Simulate a submit whose outcome has not arrived.
  },
});
let active;
const channel = { id: 'active', platform: 'x', handle: '@synthetic' };
jobs.init(db);
if (process.argv[2] === 'prepare') {
  await jobs.prepare(db, 'user', { ...channel, id: 'unused' }, { text: 'Unused approval' });
  active = await jobs.prepare(db, 'user', channel, { text: 'Pending submission' });
}
const state = () => ({ event: 'state', jobs: jobs.list(db), dispatches });
process.on('message', message => {
  if (message === 'state') process.send(state());
  if (message === 'submit') void jobs.confirm(db, 'user', channel, {
    jobId: active.job.id, reviewId: active.review.id, confirmed: true, text: active.job.caption,
  });
  if (message === 'stop') process.exit(0);
});
process.send({ ...state(), event: 'ready' });
