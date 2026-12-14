import { useState } from 'react';
import { SUPPORTED_PLATFORMS } from '../posting/platforms.js';
import { requestJson } from '../lib/api.js';
import { companion } from '../lib/companion.js';
import { localDateTimeToNairobiIso, nowPlusOneDayNairobiInput } from '../lib/format.js';

export default function BatchPost({ text, imageUrl, platform, channelId, onCancel }) {
  const [extra, setExtra] = useState([]);
  const [start, setStart] = useState(nowPlusOneDayNairobiInput);
  const [days, setDays] = useState([0]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [batchId] = useState(() => crypto.randomUUID());
  const platforms = [...new Set([platform, ...extra])];
  const first = localDateTimeToNairobiIso(start);
  const dates = Array.from({ length: 7 }, (_, index) => first && new Date(Date.parse(first) + index * 86400000));
  const over = platforms.filter(key => text.length > SUPPORTED_PLATFORMS[key].charLimit);
  const toggle = (list, key) => list.includes(key) ? list.filter(item => item !== key) : [...list, key];

  async function fill() {
    setBusy(true);
    try {
      const { filled, missed } = await companion('fill', { platforms, text });
      setNotice('Filled ' + (filled.join(', ') || 'no editors') +
        (missed.length ? '. Check these editors: ' + missed.join(', ') : '') +
        '. Review and publish in each tab.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function run(schedule) {
    setBusy(true);
    try {
      if (schedule) {
        await requestJson('/api/default/posts/batch', {
          method: 'POST',
          body: JSON.stringify({ batchId, platforms, channelId, text, imageUrl, dates: days.map(day => dates[day]) }),
        });
        window.dispatchEvent(new Event('poppy:posts-changed'));
        onCancel();
      } else {
        const result = await companion('compose', { platforms, text });
        setNotice('Opened ' + result.count + ' tabs. Use the companion to copy the caption. Attach media and confirm each post there.');
      }
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || !text.trim() || over.length > 0;
  return <details className="poppy-tools">
    <summary>Share across platforms or plan a week</summary>
    <p>Use the caption above. The companion opens your signed-in browser tabs and holds a copy of the caption for this browser session.</p>
    <div className="action-row">{Object.values(SUPPORTED_PLATFORMS).map(({ id, name }) =>
      <label key={id}><input type="checkbox" disabled={id === platform} checked={platforms.includes(id)}
        onChange={() => setExtra(toggle(extra, id))} /> {name}</label>)}</div>
    {over.length > 0 && <p role="alert">Shorten the caption for {over.join(', ')}.</p>}
    <button type="button" className="button button--primary" disabled={disabled} onClick={() => run(false)}>Open {platforms.length} posting tabs</button>
    <p>Right-click each empty post editor and choose “Use this empty editor for Poppy”. A green check marks a ready tab for ten minutes. Return here to fill them together.</p>
    <button type="button" className="button button--quiet" disabled={disabled} onClick={fill}>Fill selected editors</button>
    <label className="field-group">Start time in Nairobi
      <input type="datetime-local" value={start} onChange={event => setStart(event.target.value)} />
    </label>
    <div className="action-row">{first && dates.map((date, index) =>
      <button type="button" key={index} className={'filter-pill' + (days.includes(index) ? ' is-active' : '')}
        aria-pressed={days.includes(index)} onClick={() => setDays(toggle(days, index))}>
        {date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'Africa/Nairobi' })}
      </button>)}</div>
    <p>Repeat this post at the selected time on each chosen day. Review individual reminders in Calendar.</p>
    <button type="button" className="button button--quiet" disabled={disabled || !first || !days.length}
      onClick={() => run(true)}>Save {platforms.length * days.length} reminders</button>
    {notice && <p role="status">{notice}</p>}
  </details>;
}
