import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserWorkflow } from '../src/posting/browserWorkflow.js';

test('browser capacity includes pending launches and releases reservations after failures', async () => {
  let release;
  const workflow = new BrowserWorkflow({ maxContexts: 1, launch: () => new Promise(resolve => { release = resolve; }) });
  const channel = { id: 'one', platform: 'x', handle: '@test' };
  const opening = workflow.open('user', channel);
  await assert.rejects(workflow.open('user', { ...channel, id: 'two' }), error => error.status === 429);
  let cleaned = false;
  release({ pages: () => [], newPage: async () => { throw new Error('page creation failed'); }, close: async () => { cleaned = true; } });
  await assert.rejects(opening, /Could not start Chromium/);
  assert.equal(cleaned, true);
  assert.equal(workflow.opening.size, 0);
  assert.equal(workflow.sessions.size, 0);
  workflow.launch = async () => { throw new Error('launch failed'); };
  await assert.rejects(workflow.open('user', channel), /Could not start Chromium/);
  assert.equal(workflow.opening.size, 0);
});
