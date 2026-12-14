import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverFile = fileURLToPath(new URL('../scripts/start-local-server.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/ownership-jobs.mjs', import.meta.url));
const signalServer = fileURLToPath(new URL('./fixtures/ownership-server.mjs', import.meta.url));
async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}
function launch(folder, args, extra = {}) {
  const child = spawn(process.execPath, args, { cwd: folder, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: { ...process.env, POPPY_DATA_DIR: folder, POPPY_TEST_MEMORY_DB: '0', POPPY_PUBLIC_ORIGIN: '', POPPY_TRUSTED_PROXIES: '',
      POPPY_HOST: '127.0.0.1', POPPY_PUBLISHING_MODE: 'companion', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', ...extra },
  });
  let output = '';
  const messages = [];
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  child.on('message', message => messages.push(message));
  const exited = new Promise((resolve, reject) => { child.once('exit', (code, signal) => resolve({ code, signal })); child.once('error', reject); });
  async function waitFor(predicate) {
    const until = Date.now() + 8000;
    while (!predicate()) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`Process exited: ${output}`);
      if (Date.now() > until) throw new Error(`Process readiness timed out: ${output}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  }
  return { child, exited, output: () => output,
    ready: () => waitFor(() => output.includes('running locally')),
    message: async event => { await waitFor(() => messages.some(message => message.event === event)); return messages.splice(messages.findIndex(message => message.event === event), 1)[0]; },
    stop: async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited; },
  };
}

test('hosted pool protects busy connections and reopens evicted workspaces from disk', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'poppy-pool-'));
  const runner = launch(folder, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { leaseWorkspace } from '${new URL('../src/db.js', import.meta.url).href}';
    const leases = Array.from({ length: 16 }, (_, i) => leaseWorkspace('work-' + i, true));
    leases[1].db.exec("INSERT INTO ideas VALUES ('1','1','survives','text','now')");
    assert.throws(() => leaseWorkspace('overflow', true), { status: 503 });
    leases[1].release();
    leaseWorkspace('next', true).release();
    assert.throws(() => leases[1].db.exec('SELECT 1'));
    assert.equal(leases[0].db.prepare('SELECT count(*) AS n FROM ideas').get().n, 0);
    assert.equal(leaseWorkspace('work-1', true).db.prepare('SELECT title FROM ideas').get().title, 'survives');
  `]);
  try { assert.equal((await runner.exited).code, 0, runner.output()); }
  finally { await runner.stop(); await rm(folder, { recursive: true, force: true }); }
});

test('competing API cannot expire approvals or interfere with active submission; crash recovery never replays', { timeout: 30000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'poppy-ownership-jobs-'));
  const children = [];
  const run = (args, extra) => { const process = launch(folder, args, extra); children.push(process); return process; };
  try {
    const owner = run([fixture, 'prepare']);
    const ready = await owner.message('ready');
    assert.ok(ready.jobs.every(job => job.status === 'prepared'));
    for (const active of [false, true]) {
      if (active) { owner.child.send('submit'); await owner.message('dispatched'); }
      const competitor = run([serverFile], { POPPY_PORT: String(await freePort()) });
      assert.equal((await competitor.exited).code, 1);
      assert.match(competitor.output(), /data directory is already in use/);
      assert.doesNotMatch(competitor.output(), /running locally/);
      owner.child.send('state');
      const state = await owner.message('state');
      assert.equal(state.jobs.find(job => job.channel_id === 'unused').status, 'prepared');
      assert.equal(state.jobs.find(job => job.channel_id === 'active').status, active ? 'submitting' : 'prepared');
      assert.equal(state.dispatches, active ? 1 : 0);
    }
    await owner.stop();
    const restarted = run([fixture, 'recover']);
    const recovered = await restarted.message('ready');
    assert.equal(recovered.jobs.find(job => job.channel_id === 'unused').status, 'expired');
    const submitted = recovered.jobs.find(job => job.channel_id === 'active');
    assert.equal(submitted.status, 'submission_unknown');
    assert.equal(submitted.attempts, 1);
    assert.equal(recovered.dispatches, 0);
    restarted.child.send('stop');
    assert.equal((await restarted.exited).code, 0);
    const next = run([fixture, 'recover']);
    assert.equal((await next.message('ready')).jobs.find(job => job.channel_id === 'active').attempts, 1);
  } finally {
    await Promise.all(children.map(child => child.stop()));
    await rm(folder, { recursive: true, force: true });
  }
});

test('simultaneous servers have one directory owner, and ownership transfers after process exit', { timeout: 30000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'poppy-ownership-race-'));
  const children = [];
  try {
    const ports = [await freePort(), await freePort()];
    for (const port of ports) children.push(launch(folder, [serverFile], { POPPY_PORT: String(port) }));
    const first = await Promise.race(children.map(async (child, i) => ({ i, result: await child.exited })));
    assert.equal(first.result.code, 1);
    assert.match(children[first.i].output(), /data directory is already in use/);
    const winner = children[1 - first.i];
    await winner.ready();
    assert.equal((await fetch(`http://127.0.0.1:${ports[1 - first.i]}/api/auth/config`)).status, 200);
    await winner.stop();
    const replacement = launch(folder, [serverFile], { POPPY_PORT: String(ports[first.i]) });
    children.push(replacement);
    await replacement.ready();
  } finally {
    await Promise.all(children.map(child => child.stop()));
    await rm(folder, { recursive: true, force: true });
  }
});

test('occupied API port fails startup without fallback and releases directory ownership', { timeout: 15000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'poppy-ownership-port-'));
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const children = [];
  try {
    const failed = launch(folder, [serverFile], { POPPY_PORT: String(socket.address().port) });
    children.push(failed);
    assert.equal((await failed.exited).code, 1);
    assert.match(failed.output(), /EADDRINUSE/);
    assert.doesNotMatch(failed.output(), /running locally|trying an available/);
    const replacement = launch(folder, [serverFile], { POPPY_PORT: String(await freePort()) });
    children.push(replacement);
    await replacement.ready();
  } finally {
    await Promise.all(children.map(child => child.stop()));
    await new Promise(resolve => socket.close(resolve));
    await rm(folder, { recursive: true, force: true });
  }
});

test('graceful shutdown retains ownership until an in-flight API request drains', { timeout: 20000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'poppy-ownership-drain-'));
  const children = [];
  let request;
  try {
    const port = await freePort();
    const owner = launch(folder, [signalServer], { POPPY_PORT: String(port) });
    children.push(owner);
    await owner.ready();
    // Hold an authenticated-registration request open while the server stops.
    // A second completed request establishes that the server is processing
    // connections before invoking its actual shutdown handler.
    const body = JSON.stringify({ email: 'drain@example.test', password: 'synthetic drain password' });
    const response = new Promise((resolve, reject) => {
      request = httpRequest(`http://127.0.0.1:${port}/api/auth/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      }, incoming => { incoming.resume(); incoming.once('end', () => resolve(incoming.statusCode)); });
      request.once('error', reject);
      request.write(body.slice(0, -1));
    });
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/auth/config`)).status, 200);
    owner.child.send('shutdown');
    await owner.message('shutdown-requested');
    const competitor = launch(folder, [serverFile], { POPPY_PORT: String(await freePort()) });
    children.push(competitor);
    assert.equal((await competitor.exited).code, 1);
    assert.match(competitor.output(), /data directory is already in use/);
    assert.equal(owner.child.exitCode, null);
    request.end(body.slice(-1));
    assert.equal(await response, 200);
    assert.equal((await owner.exited).code, 0);
    const replacement = launch(folder, [serverFile], { POPPY_PORT: String(port) });
    children.push(replacement);
    await replacement.ready();
  } finally {
    request?.destroy();
    await Promise.all(children.map(child => child.stop()));
    await rm(folder, { recursive: true, force: true });
  }
});
