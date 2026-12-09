import { useEffect, useState } from 'react';
import { browserApi } from '../lib/api.js';

export default function BrowserAccountPanel({ channel, text, composer = false }) {
  const [state, setState] = useState({ status: 'closed', message: 'Open a separate browser for this account.' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [preparedText, setPreparedText] = useState(null);

  useEffect(() => {
    let active = true;
    browserApi.status(channel.id).then(result => { if (active) setState(result); }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [channel.id]);

  async function act(action) {
    setBusy(true);
    setError('');
    const caption = text;
    try {
      const result = action === 'status'
        ? await browserApi.status(channel.id)
        : await browserApi.action(channel.id, action, { text: caption, reviewId: state.review?.id, confirmed });
      setState(result);
      setConfirmed(false);
      if (action === 'prepare') setPreparedText(caption);
    } catch (error) {
      setError(error.message);
      if (action === 'confirm') {
        setState({ status: 'check_required', message: 'The request did not complete. Refresh status and check the platform before trying anything else.' });
        setConfirmed(false);
      }
    } finally { setBusy(false); }
  }

  const supportsPreparation = ['x', 'instagram'].includes(channel.platform);
  const canConfirm = state.status === 'prepared' && state.review && text === preparedText;
  return (
    <section className="browser-account" aria-label={`Browser for ${channel.handle}`}>
      <p><strong>{channel.handle}</strong> · {state.status.replaceAll('_', ' ')}</p>
      <p role="status">{state.message}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="action-row">
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => act('open')}>Open account browser</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => act('status')}>Refresh status</button>
        <button type="button" className="button button--quiet" disabled={busy || state.status === 'closed'} onClick={() => act('close')}>Close browser</button>
        {composer && supportsPreparation && <button type="button" className="button button--primary" disabled={busy || !text?.trim()} onClick={() => act('prepare')}>{busy ? 'Working...' : 'Prepare caption in browser'}</button>}
      </div>
      {composer && <p className="field-hint">Attach media and choose your audience in the account browser. Poppy fills captions for X and Instagram; other platforms are manual for now. Keep this browser open while preparing and submitting.</p>}
      {canConfirm && composer && (
        <div className="browser-review">
          <h3>Review before publishing</h3>
          <p className="browser-review__caption">{state.review.text}</p>
          <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I checked the signed-in account, caption, media, and audience in the browser. Publish this post now.</label>
          <button type="button" className="button button--primary" disabled={busy || !confirmed} onClick={() => act('confirm')}>Confirm and submit once</button>
          <p className="field-hint">Approval expires after five minutes. A changed caption requires preparation again.</p>
        </div>
      )}
      {state.status === 'prepared' && !canConfirm && composer && <p>Prepare the current caption again to enable confirmation.</p>}
    </section>
  );
}
