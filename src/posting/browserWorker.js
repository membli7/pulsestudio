import { BrowserWorkflow } from './browserWorkflow.js';

// Private parent/child IPC only: no HTTP port and no caller-selected code or URLs.
const workflow = new BrowserWorkflow();
const methods = new Set(['open', 'status', 'prepare', 'confirm', 'close', 'closeUser']);
const active = new Set();
const closingUsers = new Set();
let stopping = false;

function send(message) {
  if (process.connected) process.send(message, () => {});
}

async function stop() {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => process.exit(1), 6000);
  await Promise.allSettled([...active]);
  await workflow.shutdown();
  clearTimeout(deadline);
  process.exit(0);
}

process.on('message', message => {
  if (message?.method === 'shutdown') { void stop(); return; }
  const { id, method, args } = message || {};
  if (typeof id !== 'string' || !methods.has(method) || !Array.isArray(args) || typeof args[0] !== 'string') return;
  if (stopping || closingUsers.has(args[0])) {
    send({ id, error: { status: 503, message: 'Browser worker or account is closing.' } });
    return;
  }
  if (method === 'closeUser') closingUsers.add(args[0]);
  const task = Promise.resolve().then(() => workflow[method](...args))
    .then(result => send({ id, result }), error => send({ id, error: { status: error.status || 500, message: error.status ? error.message : 'Browser action failed. Check the account browser.' } }))
    .finally(() => { active.delete(task); if (method === 'closeUser') closingUsers.delete(args[0]); });
  active.add(task);
});

process.once('disconnect', () => void stop());
process.once('SIGTERM', () => void stop());
process.once('SIGINT', () => void stop());
