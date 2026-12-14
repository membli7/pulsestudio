import test from 'node:test';
import assert from 'node:assert/strict';
import { getDb } from '../src/db.js';
import { PublishingJobs } from '../src/posting/publishingJobs.js';
process.env.POPPY_TEST_MEMORY_DB = '1';
const channel = { id:'account-one', platform:'x', handle:'@synthetic' };
function worker(confirm) {
  return { prepare: async (_u,_c,text) => ({status:'prepared',message:'Ready',review:{id:crypto.randomUUID(),text,expiresAt:Date.now()+300000}}), confirm };
}
const input = result => ({jobId:result.job.id,reviewId:result.review.id,confirmed:true,text:result.job.caption,imageUrl:result.job.image_url});

test('job snapshot and submit intent precede dispatch; repeated confirmation cannot send twice',async()=>{
  const db=getDb('jobs-success'); let calls=0;
  const service=new PublishingJobs(worker(async()=>{
    calls++; const row=db.prepare('SELECT * FROM publishing_jobs').get();
    assert.equal(row.status,'submitting'); assert.equal(row.attempts,1); assert.ok(row.approved_at);
    return {status:'verified',message:'Platform confirmed'};
  }));
  const prepared=await service.prepare(db,'user',channel,{text:'Original caption'});
  assert.equal(db.prepare('SELECT text FROM posts').get().text,'Original caption');
  await service.confirm(db,'user',channel,input(prepared));
  await assert.rejects(service.confirm(db,'user',channel,input(prepared)),/already used/);
  assert.equal(calls,1);
  await assert.rejects(service.prepare(db,'user',channel,{postId:prepared.job.post_id,text:'Overwrite'}), /Published posts/);
  assert.equal(db.prepare('SELECT text FROM posts').get().text,'Original caption');
  assert.equal(db.prepare('SELECT status FROM posts').get().status,'published');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM publishing_events').get().count,4);
});

test('lost response survives service restart and blocks new attempts until explicitly resolved',async()=>{
  const db=getDb('jobs-unknown');
  let service=new PublishingJobs(worker(async()=>{throw new Error('connection lost')}));
  const prepared=await service.prepare(db,'user',channel,{text:'Possibly sent'});
  await assert.rejects(service.confirm(db,'user',channel,input(prepared)),/connection lost/);
  service=new PublishingJobs(worker(async()=>({status:'verified'})));
  assert.equal(service.list(db)[0].status,'submission_unknown');
  await assert.rejects(service.prepare(db,'user',channel,{text:'Retry'}),/unresolved/);
  service.resolve(db,prepared.job.id,{outcome:'not_published',note:'Checked account feed; no matching post exists.'});
  assert.equal(service.list(db)[0].status,'not_published');
  assert.equal((await service.prepare(db,'user',channel,{text:'Retry'})).job.status,'prepared');
});

test('a second service in the same process cannot recover another services live jobs',async()=>{
  const db=getDb('jobs-restart'); const service=new PublishingJobs(worker(async()=>({status:'verified'})));
  const prepared=await service.prepare(db,'user',channel,{text:'Pending'});
  db.prepare("UPDATE publishing_jobs SET status='submitting' WHERE id=?").run(prepared.job.id);
  const restarted=new PublishingJobs(worker(async()=>({status:'verified'})));
  assert.equal(restarted.list(db)[0].status,'submitting');
  await assert.rejects(restarted.confirm(db,'user',channel,input(prepared)),/already used/);
  const other=await restarted.prepare(db,'user',{...channel,id:'account-two'},{text:'Never sent'});
  const again=new PublishingJobs(worker(async()=>({status:'verified'})));
  again.init(db);
  assert.equal(again.get(db,other.job.id).status,'prepared');
});

test('newer draft edits invalidate approval and cannot be overwritten by an older result',async()=>{
  const db=getDb('jobs-edit'); const service=new PublishingJobs(worker(async()=>({status:'submitted',message:'No success signal'})));
  const prepared=await service.prepare(db,'user',channel,{text:'First version'});
  db.prepare('UPDATE posts SET text=? WHERE id=?').run('Second version',prepared.job.post_id);
  await assert.rejects(service.confirm(db,'user',channel,input(prepared)),/draft changed/);
  db.prepare('UPDATE posts SET text=? WHERE id=?').run('First version',prepared.job.post_id);
  await service.confirm(db,'user',channel,input(prepared));
  db.prepare('UPDATE posts SET text=? WHERE id=?').run('Second version',prepared.job.post_id);
  service.resolve(db,prepared.job.id,{outcome:'published',note:'Found the first version on my profile.'});
  assert.equal(db.prepare('SELECT status FROM posts').get().status,'draft');
  assert.equal(service.get(db,prepared.job.id).status,'user_verified');
});
