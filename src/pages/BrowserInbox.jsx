import { useState } from 'react';
import { companion } from '../lib/companion.js';
import { getPlatformMeta } from '../posting/platforms.js';

const inboxes = {
  x: 'https://x.com/messages', instagram: 'https://www.instagram.com/direct/inbox/',
  facebook: 'https://www.facebook.com/messages/', youtube: 'https://studio.youtube.com/',
  telegram: 'https://web.telegram.org/', tiktok: 'https://www.tiktok.com/messages',
  whatsapp: 'https://web.whatsapp.com/', linkedin: 'https://www.linkedin.com/messaging/',
};

export default function BrowserInbox() {
  const [platforms, setPlatforms] = useState(Object.keys(inboxes).slice(0, 6));
  const [notice, setNotice] = useState('');
  const [reply, setReply] = useState('');
  async function open() {
    try {
      const result = await companion('inbox', { platforms });
      setNotice('Opened ' + result.count + ' tabs. Select text and right-click to add it to your reply queue.');
    } catch (error) {
      setNotice(error.message);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(reply);
      setNotice('Reply copied. Paste into the conversation and send.');
    } catch {
      setNotice('Select your reply and copy it manually.');
    }
  }
  return <div className="page-stack">
    <section className="page-heading-row"><div>
      <p className="eyebrow">Conversations</p>
      <h1 id="page-title" tabIndex="-1">Inbox</h1>
      <p className="page-subtitle">Open your inboxes together with the Poppy companion, or choose a link below.</p>
    </div></section>
    <section className="panel poppy-tools">
      <h2>Open an inbox</h2>
      <div className="action-row">{Object.entries(inboxes).map(([id, url]) => {
        const name = id === 'youtube' ? 'YouTube Studio comments' : getPlatformMeta(id).name;
        return <div key={id}>
          <input aria-label={'Include ' + name} type="checkbox" checked={platforms.includes(id)}
            onChange={() => setPlatforms(current => current.includes(id) ? current.filter(key => key !== id) : [...current, id])} />
          <a className="button button--quiet" href={url} target="_blank" rel="noopener noreferrer">{name}</a>
        </div>;
      })}</div>
      <button className="button button--primary" disabled={!platforms.length} onClick={open}>Open selected inboxes ({platforms.length})</button>
      {notice && <p role="status">{notice}</p>}
    </section>
    <section className="panel poppy-tools">
      <h2>Reply queue</h2>
      <p>Select a message on a platform and right-click “Add selection to Poppy reply queue”. The companion sidebar keeps your selected messages and draft replies together for this browser session. Open it from the extension menu at any time.</p>
      <label className="field-group">Quick reply
        <textarea rows={4} placeholder="Draft a response to copy into a conversation" value={reply} onChange={event => setReply(event.target.value)} />
      </label>
      <button className="button button--quiet" onClick={copy} disabled={!reply.trim()}>Copy reply</button>
    </section>
  </div>;
}
