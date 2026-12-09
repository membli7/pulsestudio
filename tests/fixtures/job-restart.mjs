import { DatabaseSync } from 'node:sqlite';
import { PublishingJobs } from '../../src/posting/publishingJobs.js';
const db = new DatabaseSync(process.argv[2]);
const jobs = new PublishingJobs({});
jobs.init(db);
if (process.argv[3] === 'write') {
  db.prepare(`INSERT INTO publishing_jobs(id,post_id,channel_id,account_label,platform,caption,image_url,status,message,created_at,updated_at,attempts)
    VALUES('restart-job','draft','account','@test','x','Persist me','','submitting','Dispatching',?,?,1)`).run(new Date().toISOString(),new Date().toISOString());
} else {
  const job = jobs.list(db)[0];
  if (job.status !== 'submission_unknown' || job.attempts !== 1 || job.caption !== 'Persist me') process.exitCode = 1;
  else console.log('Disk-backed submission recovered as unknown.');
}
db.close();
