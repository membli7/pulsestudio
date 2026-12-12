const platforms={TikTok:'https://www.tiktok.com/',Telegram:'https://web.telegram.org/',X:'https://x.com/',YouTube:'https://studio.youtube.com/',WhatsApp:'https://web.whatsapp.com/',Instagram:'https://www.instagram.com/',Facebook:'https://www.facebook.com/',LinkedIn:'https://www.linkedin.com/'};
document.querySelector('#panel').onclick = async () => {
  const current = await chrome.windows.getCurrent();
  await chrome.sidePanel.open({ windowId: current.id });
  window.close();
};
const saved=await chrome.storage.local.get('selected');
for(const name of Object.keys(platforms)){const label=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.value=name;input.checked=(saved.selected||[]).includes(name);label.append(input,document.createTextNode(name));document.querySelector('form').append(label)}
document.querySelector('#open').addEventListener('click',async()=>{const selected=[...document.querySelectorAll('input:checked')].map(input=>input.value);if(!selected.length){document.querySelector('#status').textContent='Choose at least one platform.';return;}await chrome.storage.local.set({selected});for(const name of selected)await chrome.tabs.create({url:platforms[name],active:false});document.querySelector('#status').textContent=`Opened ${selected.length} platform tabs.`;});
