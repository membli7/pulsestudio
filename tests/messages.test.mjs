import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
for (const [method,path] of [['GET','/api/messages'],['POST','/api/messages'],['GET','/api/messages/check']]) {
 test(`legacy ${method} ${path} cannot claim message synchronization or delivery`, async()=>{
  const response=await worker.fetch(new Request(`http://127.0.0.1:8787${path}`,{method}),{});
  assert.equal(response.status,410);
  assert.match((await response.json()).error,/authenticated local Node server/);
 });
}
