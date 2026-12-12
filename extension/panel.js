const feedback = document.querySelector('#feedback');
let prefix = null;
let revision = 0;
const current = () => chrome.runtime.sendMessage({ action: 'panelSession' }).catch(() => null);
function lock() {
  revision++;
  prefix = null;
  document.querySelector('#queue').replaceChildren();
  document.querySelector('#caption').hidden = true;
  document.querySelector('#caption p').textContent = '';
  document.querySelector('#copy').onclick = document.querySelector('#clear').onclick = null;
  feedback.textContent = 'Keep Poppy open and signed in to use the queue.';
}
async function copy(key, text, url) {
  const active = await current();
  if (!active || active !== prefix || !key.startsWith(active)) return lock();
  if (!text.trim()) {
    feedback.textContent = 'Write your reply first.';
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    if (url) await chrome.tabs.create({ url });
    feedback.textContent = 'Copied. Check the destination, paste and send.';
  } catch {
    feedback.textContent = 'Copy the text manually and open the platform.';
  }
}

function show(key, item) {
  if (!prefix || !key.startsWith(prefix)) return;
  const name = key.slice(prefix.length);
  if (name === 'caption') {
    document.querySelector('#caption').hidden = !item;
    document.querySelector('#caption p').textContent = item || '';
    document.querySelector('#copy').onclick = () => copy(key, item);
    document.querySelector('#clear').onclick = () => chrome.storage.session.remove(key);
    return;
  }
  if (!name.startsWith('clip-')) return;
  const existing = document.getElementById(key);
  if (!item) return existing?.remove();
  if (existing) return;
  const card = document.querySelector('template').content.firstElementChild.cloneNode(true);
  card.id = key;
  card.querySelector('h2').textContent = new URL(item.url).hostname;
  card.querySelector('p').textContent = item.text;
  const reply = card.querySelector('textarea');
  reply.value = item.reply || '';
  reply.oninput = () => chrome.storage.session.set({ [key]: { ...item, reply: reply.value } });
  card.querySelector('.reply').onclick = () => copy(key, reply.value, item.url);
  card.querySelector('.remove').onclick = () => chrome.storage.session.remove(key);
  document.querySelector('#queue').prepend(card);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session') for (const [key, change] of Object.entries(changes)) show(key, change.newValue);
});
async function refresh() {
  if (document.hidden) return lock();
  const check = ++revision;
  const active = await current();
  if (check !== revision || active === prefix) return;
  lock();
  if (!active) return;
  const snapshot = revision;
  const items = await chrome.storage.session.get(null);
  if (snapshot !== revision) return;
  prefix = active;
  feedback.textContent = '';
  for (const [key, item] of Object.entries(items).filter(([key]) => key.startsWith(prefix))
    .sort((a,b) => a[1].time - b[1].time)) show(key, item);
}
chrome.runtime.onMessage.addListener(message => {
  if (message.action === 'lockPanel') { lock(); refresh(); }
});
document.addEventListener('visibilitychange', refresh);
lock();
refresh();
setInterval(refresh, 3000);
