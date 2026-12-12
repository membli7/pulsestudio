const feedback = document.querySelector('#feedback');
async function copy(text, url) {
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
  if (key === 'caption') {
    document.querySelector('#caption').hidden = !item;
    document.querySelector('#caption p').textContent = item || '';
    document.querySelector('#copy').onclick = () => copy(item);
    document.querySelector('#clear').onclick = () => chrome.storage.session.remove(key);
    return;
  }
  if (!key.startsWith('clip-')) return;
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
  card.querySelector('.reply').onclick = () => copy(reply.value, item.url);
  card.querySelector('.remove').onclick = () => chrome.storage.session.remove(key);
  document.querySelector('#queue').prepend(card);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session') for (const [key, change] of Object.entries(changes)) show(key, change.newValue);
});
chrome.storage.session.get(null).then(items => {
  for (const [key, item] of Object.entries(items).sort((a,b) => a[1].time - b[1].time)) show(key, item);
});
