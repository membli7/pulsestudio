import { useEffect, useState } from 'react';
import { browserApi } from '../lib/api.js';
import { usePublishingMode } from '../lib/publishingContext.js';

export default function BrowserAccountPanel(props) {
  const mode = usePublishingMode();
  if (mode === 'companion') return <p>Sign in to this account in your own browser. Review the account, caption, media and audience before publishing in the platform tab.</p>;
  return <LocalBrowserAccountPanel {...props} />;
}

function LocalBrowserAccountPanel({ channel, text, imageUrl = '', postId, onSavedPost, composer = false }) {
  const [state, setState] = useState({ status: 'closed', message: 'Open a separate browser for this account.' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [preparedText, setPreparedText] = useState(null);
  const [savedPostId, setSavedPostId] = useState(postId);
  const [now, setNow] = useState(Date.now());

  useEffect(() => { setConfirmed(false); }, [text, imageUrl, channel.id]);
  useEffect(() => {
    if (!state.review) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state.review]);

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
        : await browserApi.action(channel.id, action, { text: caption, imageUrl, postId: savedPostId, jobId: state.job?.id, reviewId: state.review?.id, confirmed });
      setState(result);
      if (result.job) { setSavedPostId(result.job.post_id); onSavedPost?.(result.job.post_id); if (action === 'status') setPreparedText(result.job.caption); window.dispatchEvent(new Event('poppy:posts-changed')); }
      setConfirmed(false);
      if (action === 'prepare') setPreparedText(caption);
    } catch (error) {
      setError(error.message);
      window.dispatchEvent(new Event('poppy:posts-changed'));
      if (action === 'confirm') {
        setState({ status: 'check_required', message: 'The request did not complete. Refresh status and check the platform before trying anything else.' });
        setConfirmed(false);
      }
    } finally { setBusy(false); }
  }

  const supportsPreparation = ['x', 'instagram'].includes(channel.platform);
  const expired = state.review && (!Number.isFinite(state.review.expiresAt) || now >= state.review.expiresAt);
  const mustCheck = ['submitting', 'interrupted', 'submitted', 'submission_unknown', 'verified', 'check_required'].includes(state.status);
  const canConfirm = state.status === 'prepared' && state.review && !expired && text === preparedText && (!state.job || imageUrl === state.job.image_url);
  return (
    <section className="browser-account" aria-label={`Browser for ${channel.handle}`}>
      <p><strong>{channel.handle}</strong> · {state.status.replaceAll('_', ' ')}</p>
      <p role="status">{state.message}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="action-row">
        <button type="button" className="button button--quiet" disabled={busy || state.status === 'interrupted'} onClick={() => act('open')}>Open account browser</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => act('status')}>Refresh status</button>
        <button type="button" className="button button--quiet" disabled={busy || state.status === 'closed'} onClick={() => act('close')}>{state.status === 'interrupted' ? 'Acknowledge interruption' : 'Close browser'}</button>
        {composer && supportsPreparation && <button type="button" className="button button--primary" disabled={busy || mustCheck || state.status === 'closed' || !text?.trim()} onClick={() => act('prepare')}>{busy ? 'Working...' : 'Prepare caption in browser'}</button>}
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
      {state.status === 'prepared' && !canConfirm && composer && <p>{expired ? 'Approval expired. Prepare the caption again to review a new approval.' : 'Prepare the current caption again to enable confirmation.'}</p>}
    </section>
  );
}
