import test from 'node:test';
import assert from 'node:assert/strict';
import { localApi } from '../src/localApi.js';
import { browserWorkflow } from '../src/posting/browserWorkerClient.js';
process.env.POPPY_TEST_MEMORY_DB='1';
async function call(path,method='GET',body,cookie) {
  return localApi(new Request(`http://127.0.0.1:8787/api/default/${path}`,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}));
}
async function signup(email) {
  const response=await localApi(new Request('http://127.0.0.1:8787/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'long synthetic password'})}));
  return response.headers.get('set-cookie').split(';')[0];
}
test('authenticated publishing links a saved snapshot to history and isolates resolution by workspace',async()=>{
  const originalPrepare=browserWorkflow.prepare, originalConfirm=browserWorkflow.confirm;
  browserWorkflow.prepare=async(_u,_c,text)=>({status:'prepared',message:'Ready',review:{id:'api-review',text,expiresAt:Date.now()+300000}});
  browserWorkflow.confirm=async()=>({status:'submitted',message:'Click completed, not verified'});
  try {
    const cookie=await signup('jobs-owner@example.test'), other=await signup('jobs-other@example.test');
    const {channel}=await (await call('channels','POST',{platform:'x',handle:'@synthetic'},cookie)).json();
    const preparedResponse=await call(`channels/${channel.id}/browser/prepare`,'POST',{text:'Saved by preparation'},cookie);
    assert.equal(preparedResponse.status,200);
    const prepared=await preparedResponse.json();
    const confirmed=await call(`channels/${channel.id}/browser/confirm`,'POST',{text:'Saved by preparation',confirmed:true,jobId:prepared.job.id,reviewId:prepared.review.id},cookie);
    assert.equal(confirmed.status,200);
    assert.equal((await (await call('jobs','GET',null,cookie)).json()).jobs[0].status,'submitted');
    assert.equal((await (await call('jobs','GET',null,other)).json()).jobs.length,0);
    assert.equal((await call(`jobs/${prepared.job.id}/resolve`,'POST',{outcome:'published',note:'Checked my profile'},other)).status,409);
    assert.equal((await call(`jobs/${prepared.job.id}/resolve`,'POST',{outcome:'published',note:'Checked my profile'},cookie)).status,200);
    const {posts}=await (await call('posts','GET',null,cookie)).json();
    assert.equal(posts[0].id,prepared.job.post_id);
    assert.equal(posts[0].status,'published');
  } finally { browserWorkflow.prepare=originalPrepare; browserWorkflow.confirm=originalConfirm; }
});
