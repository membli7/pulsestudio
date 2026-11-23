import { useState } from 'react';
import Icon from './Icon.jsx';
import { channelsApi } from '../lib/api.js';

export default function ConnectInstagramModal({ isOpen, onClose, onConnected, initialHandle = '' }) {
  const [handle, setHandle] = useState(initialHandle);
  const [simulation, setSimulation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [connectedChannel, setConnectedChannel] = useState(null);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    const clean = handle.trim().replace(/^@/, '');
    if (!clean) {
      setError('Please enter your Instagram handle.');
      return;
    }

    setError('');
    setBusy(true);
    setStatus(`Launching Playwright browser session for @${clean}…`);

    try {
      const res = await channelsApi.connectInstagram(clean, simulation);
      if (!res.ok) {
        throw new Error(res.error || 'Connection failed.');
      }

      setConnectedChannel(res.channel);
      setStatus(`Successfully connected @${clean}!`);
      setBusy(false);

      if (onConnected) {
        onConnected(res.channel);
      }
    } catch (err) {
      setError(err.message || 'Could not connect Instagram handle.');
      setStatus('');
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-card" style={{ maxWidth: '520px', width: '90%', margin: 'auto', background: 'var(--surface-color, #ffffff)', borderRadius: '12px', padding: '1.75rem', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)', border: '1px solid var(--border-color, #e2e8f0)', zIndex: 1000, position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
              <Icon name="image" size={20} />
            </div>
            <div>
              <h2 id="modal-title" style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0 }}>Connect Instagram Handle</h2>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted, #64748b)' }}>Automated publishing via Playwright</p>
            </div>
          </div>
          <button type="button" className="button button--quiet button--small" onClick={onClose} aria-label="Close modal">
            <Icon name="close" size={16} />
          </button>
        </div>

        {connectedChannel ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem auto' }}>
              <Icon name="check" size={28} />
            </div>
            <h3 style={{ margin: '0 0 0.5rem 0' }}>Connected to {connectedChannel.name || connectedChannel.handle}!</h3>
            <p style={{ color: 'var(--text-muted, #64748b)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              Your Instagram session is saved. You can now compose and publish posts directly to this handle.
            </p>
            <button type="button" className="button button--primary" onClick={onClose} style={{ width: '100%' }}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-body, #334155)', lineHeight: 1.5 }}>
              Enter the Instagram handle you want to use. When you click connect, Playwright will open a browser session so you can log in once.
            </p>

            {status && (
              <div className="notice notice--info" style={{ borderLeft: '4px solid #3b82f6', padding: '0.75rem', fontSize: '0.85rem' }}>
                <Icon name="spark" size={16} />
                <span>{status}</span>
              </div>
            )}

            {error && (
              <div className="form-error" role="alert" style={{ fontSize: '0.85rem', padding: '0.75rem' }}>
                <strong>Could not connect: </strong>{error}
              </div>
            )}

            <div className="field-control">
              <label htmlFor="ig-handle-input" style={{ fontWeight: 500, fontSize: '0.9rem', marginBottom: '0.35rem', display: 'block' }}>
                Instagram Handle
              </label>
              <div className="input-with-icon">
                <Icon name="link" size={16} />
                <input
                  id="ig-handle-input"
                  type="text"
                  placeholder="@your_handle"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  disabled={busy}
                  autoFocus
                  required
                />
              </div>
              <span className="field-hint" style={{ fontSize: '0.8rem', color: '#64748b' }}>
                e.g. @poppystudio or your personal / business handle
              </span>
            </div>

            <div style={{ marginTop: '0.25rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.825rem', color: 'var(--text-muted, #64748b)' }}>
                <input
                  type="checkbox"
                  checked={simulation}
                  onChange={(e) => setSimulation(e.target.checked)}
                  disabled={busy}
                />
                <span>Simulate connection (Dry-Run mode without opening live browser)</span>
              </label>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
              <button type="button" className="button button--quiet" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="button button--primary" disabled={busy || !handle.trim()}>
                <Icon name={busy ? 'clock' : 'link'} size={16} />
                {busy ? 'Connecting…' : 'Log in & Connect'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
