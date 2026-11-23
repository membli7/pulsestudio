import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { channelsApi } from '../lib/api.js';

export default function SettingsPage({
  channels = [],
  onOpenConnectInstagram,
  onDisconnectChannel,
  onNavigate,
}) {
  const [verifyingId, setVerifyingId] = useState('');
  const [verifyNotice, setVerifyNotice] = useState('');

  async function handleVerify(channel) {
    setVerifyingId(channel.id);
    setVerifyNotice('');
    try {
      const res = await channelsApi.verifyInstagram(channel.handle);
      if (res.loggedIn) {
        setVerifyNotice(`Verified! Session for ${channel.handle} is active and valid.`);
      } else {
        setVerifyNotice(`Session for ${channel.handle} requires login. Click Connect to re-authenticate.`);
      }
    } catch (err) {
      setVerifyNotice(`Verification error: ${err.message}`);
    } finally {
      setVerifyingId('');
    }
  }

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">Your Poppy setup</p>
          <h1 id="page-title" tabIndex="-1">Settings</h1>
          <p className="page-subtitle">Connected social media accounts, handles, and local preferences.</p>
        </div>
      </section>

      {verifyNotice && (
        <div className="notice notice--info" role="status" style={{ borderLeft: '4px solid #3b82f6' }}>
          <Icon name="spark" size={18} />
          <div><strong>Account Verification</strong><p>{verifyNotice}</p></div>
        </div>
      )}

      <section className="settings-grid">
        {/* Connected Accounts Panel */}
        <article className="panel connection-panel" style={{ gridColumn: '1 / -1' }}>
          <div className="panel__heading">
            <div>
              <p className="eyebrow">Playwright Automation</p>
              <h2>Connected Social Accounts & Handles</h2>
            </div>
            <button
              type="button"
              className="button button--primary button--small"
              onClick={onOpenConnectInstagram}
            >
              <Icon name="plus" size={16} /> Connect Instagram Handle
            </button>
          </div>
          <p>
            Connected accounts are authenticated via Playwright browser sessions stored safely on your machine.
          </p>

          {channels.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', background: 'var(--surface-sunken, #f8fafc)', borderRadius: '8px', border: '1px dashed var(--border-color, #cbd5e1)', marginTop: '1rem' }}>
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#e0e7ff', color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.75rem auto' }}>
                <Icon name="link" size={22} />
              </div>
              <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1.05rem' }}>No Instagram handle connected yet</h3>
              <p style={{ margin: '0 0 1rem 0', color: 'var(--text-muted, #64748b)', fontSize: '0.875rem' }}>
                Connect your Instagram handle to schedule and publish posts automatically using Playwright.
              </p>
              <button
                type="button"
                className="button button--primary"
                onClick={onOpenConnectInstagram}
              >
                <Icon name="image" size={16} /> Connect Your Instagram Handle
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
              {channels.map((ch) => (
                <div
                  key={ch.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.85rem 1rem',
                    background: 'var(--surface-color, #ffffff)',
                    border: '1px solid var(--border-color, #e2e8f0)',
                    borderRadius: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'linear-gradient(45deg, #f09433, #dc2743, #bc1888)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                      <Icon name="image" size={18} />
                    </div>
                    <div>
                      <strong style={{ fontSize: '0.95rem' }}>{ch.name || ch.handle}</strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: '#64748b' }}>
                        <span>Instagram</span>
                        <span>•</span>
                        <span style={{ color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          ● Connected via Playwright
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="button button--quiet button--small"
                      onClick={() => handleVerify(ch)}
                      disabled={verifyingId === ch.id}
                    >
                      <Icon name="refresh" size={14} />
                      {verifyingId === ch.id ? 'Checking…' : 'Verify Session'}
                    </button>
                    {onDisconnectChannel && (
                      <button
                        type="button"
                        className="button button--quiet button--small"
                        style={{ color: '#ef4444' }}
                        onClick={() => onDisconnectChannel(ch)}
                      >
                        <Icon name="close" size={14} /> Disconnect
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Local Mode Info */}
        <article className="panel connection-panel">
          <div className="panel__heading">
            <div><p className="eyebrow">Local mode</p><h2>Workspace Storage</h2></div>
            <span className="connection-mark"><Icon name="leaf" size={22} /></span>
          </div>
          <p>Poppy stores your database, browser sessions, and image drafts locally on this machine.</p>
          <ul className="setup-steps">
            <li><span>1</span><div><strong>Session Isolation</strong><p>Each handle has an isolated browser profile in <code>.work/sessions</code>.</p></div></li>
            <li><span>2</span><div><strong>Automated Publishing</strong><p>Playwright uses your persistent cookies to post without manual password re-entry.</p></div></li>
            <li><span>3</span><div><strong>Reset Options</strong><p>You can clear local browser cache or disconnect individual handles anytime.</p></div></li>
          </ul>
          <button className="button button--quiet" type="button" onClick={() => {
            if (window.confirm('Clear browser local storage? (Database and Playwright sessions will remain).')) {
              localStorage.clear();
              if (onNavigate) onNavigate('dashboard');
              alert('Local storage reset.');
            }
          }}>Clear local cache</button>
        </article>

        <article className="panel capability-panel">
          <div><p className="eyebrow">Capabilities</p><h2>Playwright Automation</h2></div>
          <ul className="capability-list">
            <li><strong>Instagram Handle Linking</strong><span> Login once per handle; session cookies persist locally.</span></li>
            <li><strong>Photo Editing & Filters</strong><span> Filerobot-powered photo editing ready for Instagram 1:1 and 4:5.</span></li>
            <li><strong>AI Writing Assist</strong><span> Captions and hashtags tailored for your target audience.</span></li>
            <li><strong>Automated Scheduling</strong><span> Background runner checks due posts every 30 seconds.</span></li>
            <li><strong>Dry-Run Verification</strong><span> Preview posting steps before publishing to live accounts.</span></li>
          </ul>
        </article>
      </section>
    </div>
  );
}
