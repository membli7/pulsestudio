import { useEffect, useState } from 'react';
import { usePublishingMode } from '../lib/publishingContext.js';
import BatchPost from '../components/BatchPost.jsx';
import BrowserAccountPanel from '../components/BrowserAccountPanel.jsx';
import Icon from '../components/Icon.jsx';
import { nowPlusOneDayNairobiInput, localDateTimeToNairobiIso, platformLabel } from '../lib/format.js';
import { aiApi, postsApi } from '../lib/api.js';
import { SUPPORTED_PLATFORMS, getPlatformMeta } from '../posting/platforms.js';

function toNairobiInput(iso) {
  if (!iso) return nowPlusOneDayNairobiInput();
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return nowPlusOneDayNairobiInput();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`;
}

import { enabled } from '../components/DevicePrivacy.jsx';
export default function ComposerPage({ userId,
  channels = [],
  isConnected,
  editingPost,
  initialText = '',
  initialImage = '',
  onSubmitPost,
  onSaveDraft,
  onPublishNow,
  onCancel,
  onOpenEditor,
  onOpenConnectInstagram,
}) {
  const publishingMode = usePublishingMode();
  const [draftId, setDraftId] = useState(editingPost?.id);
  const [text, setText] = useState(editingPost?.text || initialText);
  const [platform, setPlatform] = useState(editingPost?.platform || editingPost?.channelId || 'x');
  const [browserChannelId, setBrowserChannelId] = useState(editingPost?.channelId || '');
  const browserChannels = channels.filter(channel => channel.platform === platform);
  const browserChannel = browserChannels.find(channel => channel.id === browserChannelId) || browserChannels[0];
  const [mode, setMode] = useState(editingPost?.dueAt ? 'scheduled' : 'now');
  const [dueAt, setDueAt] = useState(toNairobiInput(editingPost?.dueAt));
  const [imageUrl, setImageUrl] = useState(editingPost?.imageUrl || initialImage || '');
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiTone, setAiTone] = useState('friendly');
  const [aiBusy, setAiBusy] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiCooldown, setAiCooldown] = useState(0);

  const instagramChannels = channels.filter((c) => c.service === 'instagram' || c.platform === 'instagram');
  const currentPlatformMeta = getPlatformMeta(platform);
  const charLimit = currentPlatformMeta.charLimit || 5000;
  const isOverLimit = text.length > charLimit;

  useEffect(() => {
    if (!aiCooldown) return undefined;
    const timer = setInterval(() => setAiCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [aiCooldown]);

  async function handlePublishNow() {
    setError('');
    if (!text.trim() && !imageUrl.trim()) { setError('Write a post or add an image first.'); return; }
    window.open(currentPlatformMeta.composeUrl, '_blank', 'noopener,noreferrer');
    try { await navigator.clipboard.writeText(text); setStatusMessage('Caption copied. Review the account, attach your media, and publish in the platform tab.'); }
    catch { setStatusMessage('Platform opened. Copy your caption manually, attach your media, and publish there.'); }
  }

  async function submit(event) {
    event.preventDefault();
    if (mode === 'now') {
      return handlePublishNow();
    }

    setError('');
    setStatusMessage('');
    if (!text.trim() && !imageUrl.trim()) {
      setError('Write some text or add an image before saving.');
      return;
    }
    setBusy(true);

    const postData = {
      id: draftId,
      title: text.trim().slice(0, 72),
      text: text.trim(),
      platform,
      channelId: browserChannel?.id || platform,
      imageUrl,
      status: mode === 'scheduled' ? 'scheduled' : 'draft',
      dueAt: mode === 'scheduled' ? localDateTimeToNairobiIso(dueAt) : null,
      createdAt: editingPost?.createdAt || new Date().toISOString(),
    };

    const succeeded = onSubmitPost
      ? await onSubmitPost(postData)
      : onSaveDraft
      ? await onSaveDraft(postData)
      : false;

    setBusy(false);
    if (succeeded) {
      if (onCancel) onCancel();
      else setText('');
    }
  }

  async function saveDraft() {
    setError('');
    setStatusMessage('');
    if (!text.trim() && !imageUrl.trim()) {
      setError('Write some text or add an image before saving a draft.');
      return;
    }
    setBusy(true);
    const postData = {
      id: draftId,
      title: text.trim().slice(0, 72),
      text: text.trim(),
      platform,
      channelId: browserChannel?.id || platform,
      imageUrl,
      status: 'draft',
      dueAt: null,
      createdAt: editingPost?.createdAt || new Date().toISOString(),
    };
    const succeeded = onSaveDraft ? await onSaveDraft(postData) : false;
    setBusy(false);
    if (succeeded) {
      if (onCancel) onCancel();
    }
  }

  function triggerInteractiveLogin() {
    window.open(currentPlatformMeta.composeUrl, '_blank', 'noopener,noreferrer');
    setStatusMessage('Sign in directly on the platform. Your browser manages the session.');
  }

  async function generateAi(kind) {
    setAiError('');
    setAiSuggestion('');
    if (!enabled(userId, 'ai')) return setAiError('AI is off in Settings.');
    const topic = kind === 'improve' ? '' : aiTopic.trim();
    if (kind === 'improve' && !text.trim()) {
      setAiError('Write a draft before asking Poppy to polish it.');
      return;
    }
    if (kind !== 'improve' && !topic && !text.trim()) {
      setAiError('Add a topic or write a little draft first.');
      return;
    }
    if (aiCooldown > 0) return;
    setAiBusy(kind);
    try {
      const result = await aiApi.text({
        kind,
        topic,
        text: topic ? '' : text.trim(),
        tone: aiTone,
        channel: `${currentPlatformMeta.name} (${platform})`,
      });
      const suggestion = typeof result.text === 'string' ? result.text.trim() : '';
      if (!suggestion) throw new Error('Pollinations returned an empty response. Try again.');
      setAiSuggestion(suggestion);
      setAiCooldown(45);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Pollinations could not write this copy.');
      if (error?.code === 'pollinations_rate_limited' && Number(error.retryAfter) > 0) {
        setAiCooldown(Number(error.retryAfter));
      }
    } finally {
      setAiBusy('');
    }
  }

  function applySuggestion(suggestionMode) {
    const suggestion = aiSuggestion.trim();
    if (!suggestion) return;
    const base = suggestionMode === 'replace' || !text.trim() ? '' : text + '\n\n';
    const next = base + suggestion;
    if (next.length > 10000) {
      setAiError('This suggestion would exceed 10,000 characters. Shorten the draft or copy the suggestion separately.');
      return;
    }
    setAiError('');
    setText(next);
    setAiSuggestion('');
  }

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">Your next story</p>
          <h1 id="page-title" tabIndex="-1">{editingPost ? 'Edit your post' : 'Create a post'}</h1>
          <p className="page-subtitle">Prepare your caption, save a draft, or set a publishing reminder.</p>
        </div>
        <button className="button button--quiet" type="button" onClick={onCancel}>
          <Icon name="close" size={17} />Cancel
        </button>
      </section>

      {statusMessage && (
        <div className="notice notice--info" role="status" style={{ borderLeft: '4px solid #3b82f6' }}>
          <Icon name="spark" size={18} />
          <div><strong>Ready for review</strong><p>{statusMessage}</p></div>
        </div>
      )}

      {error && (
        <div className="form-error" role="alert">
          <strong>Could not complete action</strong>
          <p>{error}</p>
        </div>
      )}

      <div className="composer-layout">
        <form className="panel composer-form" onSubmit={submit} noValidate>
          {/* Platform selector */}
          <fieldset className="field-group composer-options">
            <legend>Target Social Media Platform</legend>
            <div className="field-row">
              <div className="field-control">
                <label htmlFor="post-platform">Platform</label>
                <select id="post-platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  {Object.values(SUPPORTED_PLATFORMS).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.charLimit} chars max)</option>
                  ))}
                </select>
              </div>
              <div className="field-control" style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button
                  type="button"
                  className="button button--quiet button--small"
                  onClick={platform === 'instagram' && onOpenConnectInstagram ? onOpenConnectInstagram : triggerInteractiveLogin}
                  title="Open this platform in your browser"
                >
                  <Icon name="link" size={15} /> {platform === 'instagram' ? 'Connect / Switch Handle' : 'Open platform'}
                </button>
              </div>
            </div>

            {platform === 'instagram' && (
              <div style={{ marginTop: '0.85rem', padding: '0.85rem', background: 'var(--surface-sunken, #f8fafc)', borderRadius: '8px', border: '1px solid var(--border-color, #e2e8f0)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                  <label htmlFor="ig-handle-select" style={{ fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Icon name="image" size={15} /> Instagram Handle:
                  </label>
                  {onOpenConnectInstagram && (
                    <button type="button" className="text-button" onClick={onOpenConnectInstagram} style={{ fontSize: '0.8rem' }}>
                      <Icon name="plus" size={13} /> Add another handle
                    </button>
                  )}
                </div>
                {instagramChannels.length > 0 ? (
                  <select
                    id="ig-handle-select"
                    value={browserChannel?.id || ''}
                    onChange={(e) => setBrowserChannelId(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    {instagramChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name || c.handle} (browser shortcut)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.35rem' }}>
                    <span style={{ fontSize: '0.825rem', color: '#64748b' }}>No Instagram handle connected yet.</span>
                    <button type="button" className="button button--primary button--small" onClick={onOpenConnectInstagram}>
                      <Icon name="link" size={14} /> Connect Instagram Handle
                    </button>
                  </div>
                )}
              </div>
            )}
          </fieldset>

          <section className="field-group">
            <h2>{publishingMode === 'companion' ? 'Publish in your browser' : 'Local browser workflow'}</h2>
            {browserChannels.length ? <>
              <label htmlFor="browser-account">Account profile</label>
              <select id="browser-account" value={browserChannel?.id || ''} onChange={event => setBrowserChannelId(event.target.value)}>
                {browserChannels.map(channel => <option key={channel.id} value={channel.id}>{channel.handle}</option>)}
              </select>
              <BrowserAccountPanel key={browserChannel.id} channel={browserChannel} text={text} imageUrl={imageUrl} postId={draftId} onSavedPost={setDraftId} composer />
            </> : <p>{publishingMode === 'companion' ? 'Use the companion controls below to open platforms and fill selected editors. Sign in, attach media, review and publish in each platform tab.' : 'Add an account in Settings to use an isolated browser profile. You can still save drafts below.'}</p>}
          </section>

          {/* AI Assist block */}
          <fieldset className="ai-assist" disabled={!enabled(userId, 'ai')}>
            <legend>External AI</legend>
            <p>{enabled(userId, 'ai') ? 'Pollinations receives your topic or, if blank, your draft. Polish sends the draft. Tone and platform are included. Disable AI in Settings.' : 'AI is off in Settings.'}</p>
            <div className="ai-assist__header">
              <span className="ai-assist__mark"><Icon name="spark" size={16} /></span>
              <div className="ai-assist__title"><strong>AI writing assist</strong></div>
              <span className="badge badge--neutral">Tailored for {currentPlatformMeta.name}</span>
            </div>
            <div className="field-row">
              <div className="field-control">
                <label htmlFor="ai-topic">What is this post about?</label>
                <input id="ai-topic" type="text" maxLength={300} value={aiTopic} onChange={(event) => setAiTopic(event.target.value)} placeholder="e.g. Launching product update" disabled={Boolean(aiBusy)} />
              </div>
              <div className="field-control">
                <label htmlFor="ai-tone">Tone</label>
                <select id="ai-tone" value={aiTone} onChange={(event) => setAiTone(event.target.value)} disabled={Boolean(aiBusy)}>
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="playful">Playful</option>
                  <option value="bold">Bold</option>
                  <option value="informative">Informative</option>
                  <option value="warm">Warm</option>
                </select>
              </div>
            </div>
            <div className="ai-assist__actions">
              <button type="button" className="button button--quiet button--small" onClick={() => generateAi('caption')} disabled={Boolean(aiBusy) || aiCooldown > 0}><Icon name="spark" size={15} />{aiBusy === 'caption' ? 'Writing…' : 'Write caption'}</button>
              <button type="button" className="button button--quiet button--small" onClick={() => generateAi('hashtags')} disabled={Boolean(aiBusy) || aiCooldown > 0}><Icon name="filter" size={15} />{aiBusy === 'hashtags' ? 'Finding tags…' : 'Hashtags'}</button>
              <button type="button" className="button button--quiet button--small" onClick={() => generateAi('improve')} disabled={Boolean(aiBusy) || aiCooldown > 0}><Icon name="refresh" size={15} />{aiBusy === 'improve' ? 'Polishing…' : 'Polish draft'}</button>
              {aiCooldown > 0 && <span className="ai-cooldown">Wait {aiCooldown}s</span>}
            </div>
            {aiError && <p className="ai-error" role="alert">{aiError}</p>}
            {aiSuggestion && (
              <div className="ai-suggestion">
                <p>{aiSuggestion}</p>
                <div className="ai-suggestion__actions">
                  <button type="button" className="text-button" onClick={() => applySuggestion('append')}><Icon name="plus" size={14} />Insert</button>
                  <button type="button" className="text-button" onClick={() => applySuggestion('replace')}><Icon name="refresh" size={14} />Replace draft</button>
                  <button type="button" className="text-button" onClick={() => setAiSuggestion('')}><Icon name="close" size={14} />Dismiss</button>
                </div>
              </div>
            )}
          </fieldset>

          {/* Post Text */}
          <div className="field-group">
            <label htmlFor="post-text">Post text <span className="required-word">(required)</span></label>
            <textarea id="post-text" name="text" rows="6" maxLength={10000} required aria-required="true" value={text} onChange={(event) => setText(event.target.value)} placeholder={`What would you like to post to ${currentPlatformMeta.name}?`} />
            <div className="field-meta" style={{ color: isOverLimit ? '#ef4444' : undefined, fontWeight: isOverLimit ? 600 : undefined }}>
              {text.length.toLocaleString()} / {charLimit.toLocaleString()} characters {isOverLimit && `(Exceeds ${currentPlatformMeta.name} limit)`}
            </div>
          </div>

          {/* Image attachment */}
          <div className="field-group">
            <div className="field-header-row">
              <label htmlFor="image-url">Image attachment <span className="optional-word">{currentPlatformMeta.requiresMedia ? '(required for this platform)' : '(optional)'}</span></label>
              {onOpenEditor && (
                <button type="button" className="text-button" onClick={onOpenEditor}>
                  <Icon name="image" size={15} /> Open Photo editor
                </button>
              )}
            </div>
            <p className="field-hint">Provide an image URL or image data generated in Poppy Studio.</p>
            <div className="input-with-icon"><Icon name="link" size={18} /><input id="image-url" name="imageUrl" type="text" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://your-image-url.jpg or data:image/..." /></div>
          </div>

          <BatchPost channelId={browserChannel?.id} text={text} imageUrl={imageUrl} platform={platform} onCancel={onCancel} />
          {/* Publish timing options */}
          <fieldset className="field-group composer-options">
            <legend>Next step</legend>
            <div className="field-row">
              <div className="field-control">
                <label htmlFor="publish-mode">Action</label>
                <select id="publish-mode" value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="now">Copy caption and open platform</option>
                  <option value="scheduled">Set a publishing reminder</option>
                  <option value="local">Save as local draft</option>
                </select>
              </div>

              {mode === 'scheduled' && (
                <div className="field-control field-control--time">
                  <label htmlFor="due-at">Schedule time</label>
                  <input id="due-at" name="dueAt" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
                  <span className="field-hint">Timezone: Africa/Nairobi (UTC+3)</span>
                </div>
              )}
            </div>

          </fieldset>

          <div className="composer-footer">
            <button className="button button--quiet" type="button" onClick={saveDraft} disabled={busy}>
              <Icon name="pencil" size={17} />Save draft
            </button>
            <button className="button button--primary" type="submit" disabled={busy || isOverLimit}>
              <Icon name={busy ? 'clock' : mode === 'now' ? 'share' : 'arrow'} size={17} />
              {busy ? 'Working…' : mode === 'now' ? `Copy caption & open ${currentPlatformMeta.name}` : mode === 'scheduled' ? 'Save reminder' : 'Save draft'}
            </button>
          </div>
          <p className="privacy-note">
            <Icon name="check" size={15} />
            You review and publish in the platform tab. Reminders do not publish automatically.
          </p>
        </form>

        <aside className="composer-preview" aria-label="Post preview">
          <div className="preview-card">
            <div className="preview-card__header">
              <div className="preview-avatar" style={{ backgroundColor: currentPlatformMeta.color || '#4f46e5', color: '#fff' }}>
                <Icon name={currentPlatformMeta.icon || 'leaf'} size={18} />
              </div>
              <div>
                <strong>{currentPlatformMeta.name}</strong>
                <span>{mode === 'now' ? 'Browser-assisted post' : mode === 'scheduled' ? 'Publishing reminder' : 'Local Draft'}</span>
              </div>
              <span className="badge badge--neutral">{platform.toUpperCase()}</span>
            </div>
            {imageUrl && (
              <div className="preview-media">
                <img src={imageUrl} alt="Attached visual preview" />
              </div>
            )}
            <p className="preview-card__text">{text || 'Your post preview will appear here as you write.'}</p>
            <div className="preview-card__footer">
              <span>Platform preview</span>
              <span>{charLimit - text.length} left</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
