const studio = 'http://127.0.0.1:8787';

// These two functions run in the extension's isolated world in the chosen tab.
function markEditor(nonce) {
  const field = document.activeElement;
  const plain = field instanceof HTMLTextAreaElement;
  if ((!plain && !field?.isContentEditable) || field.readOnly || field.disabled ||
      (plain ? field.value : field.innerText).trim() || !field.getClientRects().length) return false;
  globalThis.poppyTarget = { field, nonce, href: location.href };
  return true;
}

function insertCaption(nonce, text) {
  const target = globalThis.poppyTarget;
  if (target?.nonce !== nonce || target.href !== location.href) return false;
  delete globalThis.poppyTarget;
  const field = target.field;
  const plain = field instanceof HTMLTextAreaElement;
  if (!field.isConnected || !field.getClientRects().length || field.disabled || field.readOnly ||
      (plain ? field.value : field.innerText).trim()) return false;
  if (plain) {
    if (field.maxLength >= 0 && text.length > field.maxLength) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    return field.value === text;
  }
  if (!field.isContentEditable) return false;
  field.focus();
  if (document.activeElement !== field || field.innerText.trim()) return false;
  const range = document.createRange();
  range.selectNodeContents(field);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  document.execCommand('insertText', false, text);
  return field.innerText.trim() === text.trim();
}

async function registerEditor(info, tab) {
  const platform = Object.keys(compose).find(key => new URL(compose[key]).origin === new URL(info.pageUrl).origin);
  if (!platform || info.frameId) return;
  const nonce = crypto.randomUUID();
  const [result] = await chrome.scripting.executeScript({
    target: { tabId: tab.id }, func: markEditor, args: [nonce],
  });
  if (!result.result) throw Error('Select an empty editor.');
  const key = 'editor-' + platform;
  const previous = (await chrome.storage.session.get(key))[key];
  if (previous) await chrome.action.setBadgeText({ tabId: previous.tabId, text: '' }).catch(() => {});
  await chrome.storage.session.set({ [key]: {
    tabId: tab.id, documentId: result.documentId, nonce, expires: Date.now() + 600000,
  } });
  await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#155b43' });
  await chrome.action.setBadgeText({ tabId: tab.id, text: '✓' });
}

async function fillEditors({ platforms, text }) {
  if (typeof text !== 'string' || !text.trim() || text.length > 10000) throw Error('Check the caption.');
  const filled = [];
  const missed = [];
  for (const platform of new Set(platforms)) {
    if (!Object.hasOwn(compose, platform)) continue;
    const key = 'editor-' + platform;
    const editor = (await chrome.storage.session.get(key))[key];
    let success = false;
    if (editor) {
      await chrome.storage.session.remove(key);
      if (editor.expires > Date.now()) {
        const results = await chrome.scripting.executeScript({
          target: { tabId: editor.tabId, documentIds: [editor.documentId] },
          func: insertCaption, args: [editor.nonce, text],
        }).catch(() => []);
        success = results[0]?.result === true;
      }
      await chrome.action.setBadgeText({ tabId: editor.tabId, text: '' }).catch(() => {});
    }
    (success ? filled : missed).push(platform);
  }
  return { filled, missed };
}
const compose = {
  x: 'https://x.com/compose/post', instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/', youtube: 'https://studio.youtube.com/',
  tiktok: 'https://www.tiktok.com/upload', telegram: 'https://web.telegram.org/',
  whatsapp: 'https://web.whatsapp.com/', linkedin: 'https://www.linkedin.com/feed/',
  threads: 'https://www.threads.net/', fed: 'https://mastodon.social/publish',
  pinterest: 'https://www.pinterest.com/pin-creation-tool/',
};
const inbox = {
  x: 'https://x.com/messages', instagram: 'https://www.instagram.com/direct/inbox/',
  facebook: 'https://www.facebook.com/messages/', youtube: 'https://studio.youtube.com/',
  telegram: compose.telegram, tiktok: 'https://www.tiktok.com/messages',
  whatsapp: compose.whatsapp, linkedin: 'https://www.linkedin.com/messaging/',
};
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'target', title: 'Use this empty editor for Poppy', contexts: ['editable'],
    documentUrlPatterns: Object.values(compose).map(url => new URL(url).origin + '/*'),
  });
  chrome.contextMenus.create({
    id: 'collect', title: 'Add selection to Poppy reply queue', contexts: ['selection'],
    documentUrlPatterns: Object.values(inbox).map(url => new URL(url).origin + '/*'),
  });
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'target') {
    registerEditor(info, tab).catch(() => chrome.action.setBadgeText({ tabId: tab.id, text: '!' }));
    return;
  }
  if (info.menuItemId !== 'collect' || !info.selectionText) return;
  const source = new URL(info.pageUrl);
  if (!Object.values(inbox).some(url => new URL(url).origin === source.origin)) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  chrome.storage.session.set({ ['clip-' + crypto.randomUUID()]: {
    text: info.selectionText.slice(0, 5000), url: source.href, time: Date.now(),
  } });
});

async function arm() {
  const { schedules = {} } = await chrome.storage.local.get('schedules');
  const times = Object.values(schedules).flat();
  if (!times.length) return chrome.alarms.clear('due');
  await chrome.alarms.create('due', { when: Math.max(Date.now() + 100, Math.min(...times)) });
}

async function updateSchedule(data) {
  const { schedules = {} } = await chrome.storage.local.get('schedules');
  const now = Date.now();
  if (data) {
    if (!/^u-[a-f0-9]{32}$/.test(data.owner) || !Array.isArray(data.times)) throw Error('Invalid schedule.');
    schedules[data.owner] = [...new Set(data.times.filter(time => Number.isFinite(time) && time > now))];
  }
  let due = false;
  for (const owner of Object.keys(schedules)) {
    due ||= schedules[owner].some(time => time <= now);
    schedules[owner] = schedules[owner].filter(time => time > now);
  }
  await chrome.storage.local.set({ schedules });
  await arm();
  if (due) await chrome.notifications.create('poppy-due', {
    type: 'basic', iconUrl: 'icon.png', title: 'Poppy Social Studio',
    message: 'Publishing reminder. Open your calendar to review due posts.',
  });
}
let pending = Promise.resolve();
function schedule(data) {
  pending = pending.catch(() => {}).then(() => updateSchedule(data));
  return pending;
}
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === 'due') schedule(); });
chrome.runtime.onStartup.addListener(() => schedule());
chrome.notifications.onClicked.addListener(() => chrome.tabs.create({ url: studio + '/#calendar' }));

async function handle({ action, data }) {
  if (action === 'schedule') return schedule(data);
  if (action === 'fill') return fillEditors(data);
  const destinations = action === 'compose' ? compose : inbox;
  const platforms = [...new Set(data.platforms)];
  if (!platforms.length || platforms.some(key => typeof key !== 'string' || !Object.hasOwn(destinations, key))) {
    throw Error('Choose supported destinations.');
  }
  if (action === 'compose') {
    if (!data.text?.trim() || data.text.length > 10000) throw Error('Check the caption.');
    await chrome.storage.session.set({ caption: data.text });
  }
  const opened = await Promise.allSettled(platforms.map(key => chrome.tabs.create({ url: destinations[key], active: false })));
  const count = opened.filter(result => result.status === 'fulfilled').length;
  if (count !== platforms.length) throw Error('Opened ' + count + ' tabs. Check the remaining destinations.');
  return { count };
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.origin !== studio || !['schedule', 'compose', 'inbox', 'fill'].includes(message.action)) return;
  handle(message).then(value => respond({ value }), error => respond({ error: error.message }));
  return true;
});
