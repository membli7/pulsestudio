import { fork } from 'node:child_process';
import { signal } from '../capacity.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const workerFile = fileURLToPath(new URL('./browserWorker.js', import.meta.url));
const unavailable = message => Object.assign(new Error(message), { status: 503 });
const closed = () => ({ status: 'closed', message: 'Open this account browser to sign in.', review: null });
const interrupted = () => ({ status: 'interrupted', message: 'The browser worker stopped. A pending submission may have completed. Check the platform, then Close browser to acknowledge before reopening. Previous approvals are invalid.', review: null });

function workerEnvironment() {
  // Browser automation does not need database, SMTP, or OAuth credentials.
  const names = new Set(['path', 'systemroot', 'windir', 'comspec', 'pathext', 'temp', 'tmp', 'tmpdir', 'home', 'userprofile', 'localappdata', 'appdata', 'programfiles', 'programfiles(x86)', 'programdata', 'display', 'wayland_display', 'xdg_runtime_dir', 'lang', 'playwright_browsers_path']);
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => names.has(name.toLowerCase())));
}

export class BrowserWorkerClient {
  constructor({ file = workerFile, timeoutMs = 45000, shutdownMs = 7000 } = {}) {
    this.file = file;
    this.timeoutMs = timeoutMs;
    this.shutdownMs = shutdownMs;
    this.child = null;
    this.pending = new Map();
    this.accounts = new Map();
    this.stopping = false;
    this.retiring = false;
  }

  key(userId, channel) { return `${userId}/${channel.id}`; }

  start() {
    if (this.stopping || this.retiring) throw unavailable('Browser worker is stopping. Try again shortly.');
    if (this.child) return this.child;
    const child = fork(this.file, [], { env: workerEnvironment(), execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    this.child = child;
    child.on('message', message => {
      const pending = this.pending.get(message?.id);
      if (!pending || pending.child !== child) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(Object.assign(new Error(message.error.message || 'Browser action failed.'), { status: message.error.status || 500 }));
      else pending.resolve(message.result);
    });
    child.on('error', () => this.terminate(child));
    child.on('disconnect', () => this.terminate(child));
    const finished = () => {
      this.lost(child);
      if (this.child === child) { this.child = null; this.retiring = false; }
    };
    child.on('exit', finished);
    // A failed spawn emits error/close without necessarily emitting exit.
    child.on('close', finished);
    return child;
  }

  lost(child) {
    if (this.child !== child) return;
    if (!this.stopping && !this.retiring) signal('browser_worker_lost');
    this.retiring = true;
    for (const [id, pending] of this.pending) {
      if (pending.child !== child) continue;
      clearTimeout(pending.timer);
      pending.reject(unavailable('Browser worker stopped or timed out. Check the platform before retrying; the action was not replayed.'));
      this.pending.delete(id);
    }
    for (const [key, state] of this.accounts) if (state.status !== 'closed') this.accounts.set(key, interrupted());
  }

  terminate(child) {
    if (this.child !== child || this.retiring) return;
    this.lost(child);
    child.kill();
    const deadline = setTimeout(() => child.kill('SIGKILL'), this.shutdownMs);
    deadline.unref();
    child.once('exit', () => clearTimeout(deadline));
  }

  request(method, args) {
    if (this.pending.size >= 64) return Promise.reject(unavailable('Browser worker is busy. Try again shortly.'));
    let child;
    try { child = this.start(); } catch (error) { return Promise.reject(error); }
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.terminate(child);
      }, this.timeoutMs);
      this.pending.set(id, { child, resolve, reject, timer });
      child.send({ id, method, args }, error => { if (error) this.terminate(child); });
    });
  }

  async action(method, userId, channel, ...args) {
    const key = this.key(userId, channel);
    if (this.accounts.get(key)?.status === 'interrupted') {
      if (method === 'status') return this.accounts.get(key);
      if (method === 'close' && !this.retiring) { this.accounts.delete(key); return closed(); }
      throw unavailable(interrupted().message);
    }
    if (!this.child && method !== 'open') {
      if (['status', 'close'].includes(method)) return closed();
      throw Object.assign(new Error('Open this account browser and prepare the post again.'), { status: 409 });
    }
    // Track before dispatch so a crash during launch also invalidates this account.
    if (method === 'open') this.accounts.set(key, { status: 'opening', review: null });
    const result = await this.request(method, [userId, channel, ...args]);
    if (method === 'close') this.accounts.delete(key);
    else this.accounts.set(key, result);
    return result;
  }

  open(...args) { return this.action('open', ...args); }
  status(...args) { return this.action('status', ...args); }
  prepare(...args) { return this.action('prepare', ...args); }
  confirm(...args) { return this.action('confirm', ...args); }
  close(...args) { return this.action('close', ...args); }

  async closeUser(userId) {
    if (this.child && !this.retiring) await this.request('closeUser', [userId]);
    if (this.retiring) throw unavailable('Browser worker is stopping. Try signing out again shortly.');
    for (const key of this.accounts.keys()) if (key.startsWith(`${userId}/`)) this.accounts.delete(key);
  }

  async shutdown() {
    if (this.stopping) return;
    const child = this.child;
    if (!child) { this.stopping = true; return; }
    // Stop accepting new API operations while the worker drains in-flight work.
    this.stopping = true;
    await new Promise(resolve => {
      const timer = setTimeout(() => { this.lost(child); child.kill('SIGKILL'); }, this.shutdownMs);
      const finished = () => { clearTimeout(timer); resolve(); };
      child.once('exit', finished);
      child.once('close', finished);
      if (child.connected) child.send({ id: randomUUID(), method: 'shutdown', args: [] }, () => {});
      else child.kill();
    });
  }
}

export const browserWorkflow = new BrowserWorkerClient();
