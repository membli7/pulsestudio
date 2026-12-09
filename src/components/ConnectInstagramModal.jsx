import { useEffect, useRef, useState } from 'react';
import { channelsApi } from '../lib/api.js';
import { SUPPORTED_PLATFORMS } from '../posting/platforms.js';

export default function AccountModal({ isOpen, onClose, onConnected }) {
  const [platform, setPlatform] = useState('instagram');
  const [handle, setHandle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    dialog.current?.querySelector('select')?.focus();
    return () => previous?.focus();
  }, [isOpen]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { channel } = await channelsApi.create({ platform, handle });
      onConnected(channel);
      onClose();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function handleKey(event) {
    if (event.key === 'Escape' && !busy) onClose();
    if (event.key !== 'Tab') return;
    const controls = [...dialog.current.querySelectorAll('input, select, button')].filter(el => !el.disabled);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }

  if (!isOpen) return null;
  return (
    <div className="modal-backdrop" onKeyDown={handleKey}>
      <section ref={dialog} className="panel account-modal" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <h2 id="account-title">Add a social account</h2>
        <p>Create an account shortcut. Sign in directly on the platform using your browser's saved passwords and sessions.</p>
        <form className="auth-form" onSubmit={submit}>
          <label>Platform
            <select value={platform} onChange={event => setPlatform(event.target.value)}>
              {Object.values(SUPPORTED_PLATFORMS).map(platform => <option key={platform.id} value={platform.id}>{platform.name}</option>)}
            </select>
          </label>
          <label>Account label or handle
            <input required maxLength={100} value={handle} onChange={event => setHandle(event.target.value)} placeholder="@yourbusiness" />
          </label>
          <p className="field-hint">This adds a shortcut, not a verified connection. For multiple accounts on the same platform, use separate browser profiles.</p>
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="action-row">
            <button type="button" className="button button--quiet" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="button button--primary" disabled={busy}>{busy ? 'Saving...' : 'Add account'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
