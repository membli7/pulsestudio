import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

test('a new Node process recovers a disk-backed submission after the writer exits',async()=>{
  const folder=path.resolve('.work','job-restart-tests',randomUUID());
  await mkdir(folder,{recursive:true});
  const file=path.join(folder,'synthetic.sqlite');
  const run=promisify(execFile);
  await run(process.execPath,['tests/fixtures/job-restart.mjs',file,'write'],{windowsHide:true});
  const result=await run(process.execPath,['tests/fixtures/job-restart.mjs',file,'read'],{windowsHide:true});
  assert.match(result.stdout,/recovered as unknown/);
});
