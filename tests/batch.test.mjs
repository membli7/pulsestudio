import test from 'node:test';
import assert from 'node:assert/strict';
import { localApi } from '../src/localApi.js';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

process.env.POPPY_TEST_MEMORY_DB = '1';
const origin = 'http://127.0.0.1:8787';
function call(path, cookie = '', body) {
  return localApi(new Request(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET', headers: { cookie, origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

test('week batches validate every destination, isolate users and tolerate replays', async () => {
  const register = async email => {
    const response = await call('auth/register', '', { email, password: 'disposable test password' });
    return response.headers.get('set-cookie').split(';')[0];
  };
  const cookie = await register('weekly@example.test');
  const other = await register('other-week@example.test');
  const dates = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + (i + 1) * 86400000).toISOString());
  const batch = { batchId: crypto.randomUUID(), platforms: ['telegram','x','facebook','instagram','youtube','tiktok'], text: 'Weekly', dates };
  const submit = changes => call('default/posts/batch', cookie, { ...batch, ...changes });
  const list = async key => (await (await call('default/posts', key)).json()).posts;
  assert.equal((await submit({ text: 'a'.repeat(281) })).status, 400);
  assert.equal((await submit({ dates: [dates[0], dates[0]] })).status, 400);
  assert.equal((await submit({ platforms: ['x', 'constructor'] })).status, 400);
  assert.equal((await list(cookie)).length, 0);
  assert.equal((await submit()).status, 200);
  assert.equal((await submit()).status, 200);
  assert.equal((await submit({ text: 'Changed' })).status, 409);
  assert.equal((await list(cookie)).length, 42);
  assert.equal((await list(other)).length, 0);
  const single = { platform: 'x', text: 'a'.repeat(281), status: 'scheduled', dueAt: dates[0] };
  assert.equal((await call('default/posts', other, single)).status, 400);
  assert.equal((await call('default/posts', other, { ...single, status: 'draft' })).status, 201);
  assert.equal((await call('default/posts', other, { ...single, text: 'a'.repeat(280) })).status, 201);
  assert.equal((await call('default/posts', other, { text: 'a'.repeat(10001) })).status, 400);
  const account = await call('default/channels', cookie, { platform: 'telegram', handle: '@second' });
  const channelId = (await account.json()).channel.id;
  assert.equal((await submit({ batchId: crypto.randomUUID(), channelId, dates: dates.slice(0,1) })).status, 200);
  assert.equal((await list(cookie)).filter(p => p.channelId === channelId).length, 1);
  assert.equal((await submit({ channelId, platforms: ['instagram'] })).status, 400);
});

test('companion limits navigation and consumes selected editors once', async () => {
  const store = {};
  const session = {
    get: async key => ({ [key]: store[key] }),
    set: async values => Object.assign(store, values),
    remove: async key => { delete store[key]; },
  };
  const event = { addListener() {} };
  const opened = [];
  const owner = 'u-' + 'a'.repeat(32);
  const first = { owner, scope: 'a'.repeat(64) };
  let identity = first;
  const chrome = {
    runtime: { onInstalled: event, onMessage: event, onStartup: event },
    contextMenus: { onClicked: event }, notifications: { onClicked: event },
    storage: { session, local: session }, alarms: { onAlarm: event, create: async () => {} },
    action: { setBadgeText: async () => {} },
    tabs: { create: async ({ url }) => opened.push(url), sendMessage: async () => identity },
    scripting: { executeScript: async ({ target }) => {
      if (target.tabId === 3) throw Error('Closed');
      return [{ result: true }];
    } },
  };
  const context = vm.createContext({ chrome, URL });
  const config = await readFile('extension/config.js', 'utf8');
  context.importScripts = file => { assert.equal(file, 'config.js'); vm.runInContext(config, context); };
  vm.runInContext(await readFile('extension/worker.js', 'utf8'), context);
  let reminders = 0;
  chrome.notifications.create = async () => { reminders++; };
  store.schedules = { [owner]: [Date.now() - 1000] };
  const refreshed = { owner, times: [Date.now() + 60000] };
  await context.schedule(refreshed);
  await context.schedule(refreshed);
  assert.equal(reminders, 1);
  assert.equal(store.schedules[owner][0], refreshed.times[0]);
  const otherOwner = 'u-' + 'b'.repeat(32);
  store.schedules[otherOwner] = refreshed.times;
  await assert.rejects(context.handle({ action: 'schedule', data: { owner: otherOwner, times: [], disconnect: true } }, 1));
  await context.handle({ action: 'schedule', data: { owner, times: [], disconnect: true } }, 1);
  assert.equal(Object.hasOwn(store.schedules, owner), false);
  assert.equal(store.schedules[otherOwner][0], refreshed.times[0]);
  class TextArea {
    get value() { return this.content || ''; }
    set value(value) { this.content = value; }
    getClientRects() { return [1]; }
    dispatchEvent(event) { this.lastEvent = event.type; }
  }
  const field = new TextArea();
  field.isConnected = true;
  field.maxLength = 280;
  Object.assign(context, { HTMLTextAreaElement: TextArea, document: { activeElement: field },
    location: { href: 'https://x.com/compose/post' }, Event });
  assert.equal(context.markEditor('one'), true);
  context.location.href = 'https://x.com/messages';
  assert.equal(context.insertCaption('one', 'wrong page'), false);
  assert.equal(context.markEditor('two'), true);
  field.value = 'Already writing';
  assert.equal(context.insertCaption('two', 'overwrite'), false);
  assert.equal(field.value, 'Already writing');
  field.value = '';
  assert.equal(context.markEditor('three'), true);
  assert.equal(context.insertCaption('three', 'Caption'), true);
  assert.equal(field.lastEvent, 'input');
  assert.equal(context.insertCaption('three', 'again'), false);
  const data = { platforms: ['telegram','x'], text: 'Hello' };
  await context.handle({ action: 'compose', data });
  assert.equal(opened.length, 2);
  await assert.rejects(context.handle({ action: 'compose', data: { ...data, platforms: ['https://example.com/'] } }));
  const key = name => context.privateKey(first, name);
  assert.equal(store[key('caption')], 'Hello');
  store[key('editor-x')] = { tabId: 3, expires: Date.now() + 60000 };
  store[key('editor-telegram')] = { tabId: 4, expires: Date.now() + 60000 };
  const fill = () => context.handle({ action: 'fill', data: { ...data, ...first } }, 1);
  identity = null;
  await assert.rejects(fill, /Sign in/);
  identity = { owner: 'u-' + 'b'.repeat(32), scope: 'b'.repeat(64) };
  assert.equal((await fill()).filled.length, 0);
  await assert.rejects(context.handle({ action: 'schedule', data: { owner, times: [] } }, 1), /Workspace changed/);
  await context.handle({ action: 'compose', data: { ...data, text: 'Second' } }, 1);
  assert.equal(store[key('caption')], 'Hello');
  assert.equal(store[context.privateKey(identity, 'caption')], 'Second');
  identity = { owner, scope: 'c'.repeat(64) };
  assert.equal((await fill()).filled.length, 0);
  identity = first;
  assert.equal((await fill()).filled.join(), 'telegram');
  assert.equal((await fill()).filled.length, 0);
  const time = Date.now() + 3600000;
  await context.schedule({ owner, times: [time, time] });
  assert.equal(store.schedules[owner].length, 1);
});
