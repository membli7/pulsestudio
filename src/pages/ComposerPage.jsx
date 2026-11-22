import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { nowPlusOneDayNairobiInput, localDateTimeToNairobiIso, platformLabel } from '../lib/format.js';
import { aiApi } from '../lib/api.js';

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

export default function ComposerPage({ channels = [], isConnected, editingPost, initialText = '', initialImage = '', onSubmitPost, onSaveDraft, onCancel, onOpenEditor }) {
  const [text, setText] = useState(editingPost?.text || initialText);
  const [channelId, setChannelId] = useState(editingPost?.channelId || '');
  const [mode, setMode] = useState('local');
  const [dueAt, setDueAt] = useState(toNairobiInput(editingPost?.dueAt));
  const [imageUrl, setImageUrl] = useState(editingPost?.imageUrl || initialImage || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiTone, setAiTone] = useState('friendly');
  const [aiBusy, setAiBusy] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiCooldown, setAiCooldown] = useState(0);

  useEffect(() => {
    if (!aiCooldown) return undefined;
    const timer = setInterval(() => setAiCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [aiCooldown]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (!text.trim() && !imageUrl.trim()) {
      setError('Write some text or add an image before saving.');
      return;
    }
    setBusy(true);
    const succeeded = await onSaveDraft({
      id: editingPost?.id,
      title: text.trim().slice(0, 72),
      text: text.trim(),
      channelId,
      imageUrl,
      dueAt,
      createdAt: new Date().toISOString(),
    });
    setBusy(false);
    if (succeeded) {
      if (onCancel) onCancel();
      else setText('');
    }
  }

  async function saveDraft() {
    setError('');
    if (!text.trim() && !imageUrl.trim()) {
      setError('Write some text or add an image before saving a draft.');
      return;
    }
    setBusy(true);
    const succeeded = await onSaveDraft({
      id: editingPost?.id,
      title: text.trim().slice(0, 72),
      text: text.trim(),
      channelId,
      imageUrl,
      dueAt: mode === 'scheduled' ? localDateTimeToNairobiIso(dueAt) : null,
      createdAt: editingPost?.createdAt || new Date().toISOString(),
    });
    setBusy(false);
    if (succeeded) {
      setError('');
      if (onCancel) onCancel();
    }
  }

  async function generateAi(kind) {
    setAiError('');
    setAiSuggestion('');
    const topic = aiTopic.trim();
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
        text: text.trim(),
        tone: aiTone,
        channel: selectedChannel ? `${selectedChannel.name} · ${platformLabel(selectedChannel.service)}` : '',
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
    setText((current) => {
      const base = suggestionMode === 'replace' || !current.trim() ? '' : `${current.trimEnd()}\n\n`;
      return `${base}${suggestion}`.slice(0, 5000);
    });
    setAiSuggestion('');
  }

  const selectedChannel = channels.find((ch) => ch.id === channelId);

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">Make it thoughtful</p><h1 id="page-title" tabIndex="-1">{editingPost ? 'Edit your post' : 'Create a post'}</h1><p className="page-subtitle">Write once, decide when to publish later.</p></div>
        <button className="button button--quiet" type="button" onClick={onCancel}><Icon name="close" size={17} />Cancel</button>
      </section>

      {!isConnected && (
        <div className="notice notice--warning" role="status">
          <Icon name="leaf" size={18} />
          <div><strong>Local mode</strong><p>Save drafts locally, then use Photo Editor to attach images.</p></div>
        </div>
      )}

      {error && <div className="form-error" role="alert"><strong>Could not continue</strong><p>{error}</p></div>}

      <div className="composer-layout">
        <form className="panel composer-form" onSubmit={submit} noValidate>
          <div className="ai-assist">
            <div className="ai-assist__header">
              <span className="ai-assist__mark"><Icon name="spark" size={16} /></span>
              <div className="ai-assist__title"><strong>AI writing assist</strong></div>
              <span className="badge badge--neutral">Free tier</span>
            </div>
            <div className="field-row">
              <div className="field-control">
                <label htmlFor="ai-topic">What is this post about?</label>
                <input id="ai-topic" type="text" maxLength={300} value={aiTopic} onChange={(event) => setAiTopic(event.target.value)} placeholder="e.g. Launching weekly planning templates" disabled={Boolean(aiBusy)} />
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
            <p className="ai-footnote"><Icon name="clock" size={14} /><strong>Disclaimer</strong>AI can make mistakes. Review AI copy before publishing. </p>
          </div>

          <div className="field-group">
            <label htmlFor="post-text">Post text <span className="required-word">(required)</span></label>
            <textarea id="post-text" name="text" rows="6" maxLength={5000} required aria-required="true" value={text} onChange={(event) => setText(event.target.value)} placeholder="What would be useful for your audience to read today?" />
            <div className="field-meta">{text.length} / 5,000 characters</div>
          </div>

          <div className="field-group">
            <div className="field-header-row">
              <label htmlFor="image-url">Image attachment <span className="optional-word">(optional)</span></label>
              {onOpenEditor && (
                <button type="button" className="text-button" onClick={onOpenEditor}>
                  <Icon name="image" size={15} /> Open Photo editor
                </button>
              )}
            </div>
            <p className="field-hint">Use an HTTPS image URL or photos prepped in Poppy Photo Studio.</p>
            <div className="input-with-icon"><Icon name="link" size={18} /><input id="image-url" name="imageUrl" type="url" inputMode="url" autoComplete="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://your-image-url.jpg" /></div>
          </div>

          <fieldset className="field-group composer-options">
            <legend>Publish settings</legend>
            <div className="field-row">
              <div className="field-control">
                <label htmlFor="publish-mode">Timing</label>
                <select id="publish-mode" value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="local">Save as local draft</option>
                  <option value="scheduled">Schedule for later</option>
                </select>
              </div>
              {mode === 'scheduled' && (
                <div className="field-control field-control--time">
                  <label htmlFor="due-at">Schedule time</label>
                  <input id="due-at" name="dueAt" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
                  <span className="field-hint">Africa/Nairobi (UTC+3)</span>
                </div>
              )}
            </div>
          </fieldset>

          <div className="composer-footer">
            <button className="button button--quiet" type="button" onClick={saveDraft} disabled={busy}><Icon name="pencil" size={17} />Save local draft</button>
            <button className="button button--primary" type="submit" disabled={busy}><Icon name={busy ? 'clock' : 'arrow'} size={17} />{busy ? 'Saving…' : editingPost ? 'Update draft' : mode === 'scheduled' ? 'Schedule' : 'Save draft'}</button>
          </div>
          <p className="privacy-note"><Icon name="check" size={15} />Works saved locally until you're ready to publish.</p>
        </form>

        <aside className="composer-preview" aria-label="Post preview">
          <div className="preview-card">
            <div className="preview-card__header">
              <div className="preview-avatar"><Icon name="leaf" size={18} /></div>
              <div><strong>Poppy</strong><span>preview</span></div>
              <Icon name="dots" size={19} />
            </div>
            {imageUrl && (
              <div className="preview-media">
                <img src={imageUrl} alt="Attached visual preview" />
              </div>
            )}
            <p className="preview-card__text">{text || 'Your post preview will appear here as you write.'}</p>
            <div className="preview-card__footer"><span>Preview only</span></div>
          </div>
        </aside>
      </div>
    </div>
  );
}