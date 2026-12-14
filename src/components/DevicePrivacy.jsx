import { useState } from 'react';
import { companion } from '../lib/companion.js';

export function enabled(owner, feature) {
  try { return localStorage.getItem('poppy.' + owner + '.' + feature) !== 'off'; }
  catch { return false; }
}

export default function DevicePrivacy({ owner, refresh }) {
  const [message, setMessage] = useState('');
  function update(key, value) {
    try {
      localStorage.setItem('poppy.' + owner + '.' + key, value ? 'on' : 'off');
      refresh();
      setMessage('Preference saved in this browser.');
      return true;
    } catch { setMessage('Browser storage is unavailable.'); return false; }
  }
  function clearPhotos() {
    if (!window.confirm('Delete all saved gallery photos for this workspace in this browser? Download any photos you want to keep first.')) return;
    try {
      localStorage.removeItem('poppy.' + owner + '.savedPhotos');
      setMessage('Gallery cleared. Draft attachments are unchanged.');
    } catch { setMessage('Could not clear this gallery.'); }
  }
  async function disconnect() {
    if (!update('reminders', false)) return;
    try {
      const result = await companion('schedule', { owner, times: [], disconnect: true });
      if (!result?.removed) throw Error();
      setMessage('Reminder data removed from the companion. Calendar entries are unchanged.');
    } catch { setMessage('Sync paused. Reconnect the updated companion and retry removal.'); }
  }
  return <section className="panel">
    <h2>Privacy on this device</h2>
    <p>This browser keeps up to 20 saved photos after sign-out. Older photos are replaced as you save more.</p>
    <button className="button button--quiet" onClick={clearPhotos}>Clear saved photos</button>
    <p><label><input type="checkbox" checked={enabled(owner, 'ai')} onChange={e => update('ai', e.target.checked)} /> Allow Pollinations AI for writing and images in this browser</label></p>
    <p>Calendar reminders stay in the companion after sign-out. Disconnect to remove this workspace reminder times and stop syncing.</p>
    <button className="button button--quiet" onClick={disconnect}>Disconnect reminders and clear data</button>
    {!enabled(owner, 'reminders') && <button className="button button--quiet" onClick={() => update('reminders', true)}>Resume reminder sync</button>}
    <p role="status">{message}</p>
  </section>;
}
