import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { formatDate } from '../lib/format.js';

function normalizeIdea(idea) {
  const content = idea.content || {};
  let createdAt = idea.createdAt;
  if (typeof createdAt === 'number') createdAt = new Date(createdAt * 1000).toISOString();
  return { ...idea, title: idea.title || content.title || 'Untitled idea', text: idea.text || content.text || '', createdAt };
}

export default function IdeasPage({ ideas = [], localIdeas = [], isConnected, onCreateIdea, onCompose }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Combine ideas (normalize remote ones, local ones are already good)
  const allIdeas = [
    ...(localIdeas || []).map(idea => ({ ...idea, isLocal: true })),
    ...(ideas || []).map(idea => normalizeIdea(idea))
  ];

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!text.trim()) {
      setError('Add a little context before saving this idea.');
      return;
    }
    setBusy(true);
    const saved = await onCreateIdea({ title: title.trim(), text: text.trim() });
    setBusy(false);
    if (saved) {
      setTitle('');
      setText('');
    }
  }

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">The idea garden</p><h1 id="page-title" tabIndex="-1">Ideas & planning</h1><p className="page-subtitle">Collect thoughts now; decide where and when to publish later.</p></div>
        <button className="button button--quiet" type="button" onClick={onCompose}><Icon name="pencil" size={17} />Write a post</button>
      </section>

      {error && <div className="form-error" role="alert"><strong>Idea not saved</strong><p>{error}</p></div>}

      <section className="ideas-layout">
        <form className="panel idea-form" onSubmit={handleSubmit} noValidate>
          <div className="idea-form__mark"><Icon name="spark" size={21} /></div>
          <p className="eyebrow">Catch the thought</p>
          <h2>Plant a new idea</h2>
          <div className="field-group">
            <label htmlFor="idea-title">Working title <span className="optional-word">(optional)</span></label>
            <input id="idea-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} placeholder="A useful hook or campaign theme" />
          </div>
          <div className="field-group">
            <label htmlFor="idea-text">What is the idea? <span className="required-word">(required)</span></label>
            <textarea id="idea-text" rows="5" required aria-required="true" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write down the audience question, story or insight to explore…" />
          </div>
          <button className="button button--primary button--full" type="submit" disabled={busy}>
            <Icon name="plus" size={18} /> {busy ? 'Saving…' : 'Save idea'}
          </button>
          <p className="field-hint">Ideas are saved locally on this device.</p>
        </form>

        <section className="idea-board" aria-labelledby="idea-list-heading">
          <div className="panel__heading">
            <div><p className="eyebrow">Your saved ideas</p><h2 id="idea-list-heading">Idea backlog <span className="subtle-count">{allIdeas.length}</span></h2></div>
            <span className="badge badge--neutral">Local only</span>
          </div>
          {allIdeas.length ? (
            <div className="idea-card-grid">
              {allIdeas.map((idea) => (
                <article className={`idea-card idea-card--${allIdeas.indexOf(idea) % 3}`} key={idea.id}>
                  <div className="idea-card__top">
                    <span className="idea-card__icon"><Icon name={idea.isLocal ? 'leaf' : 'spark'} size={17} /></span>
                    <span className={`badge ${idea.isLocal ? 'badge--neutral' : 'badge--success'}`}>{idea.isLocal ? 'Local idea' : 'Buffer idea'}</span>
                  </div>
                  <h3>{idea.title || 'Untitled idea'}</h3>
                  <p>{idea.text || 'No note yet.'}</p>
                  <div className="idea-card__footer">
                    <span>{idea.createdAt ? formatDate(idea.createdAt, { time: false }) : 'Saved idea'}</span>
                    <button className="text-button" type="button" onClick={() => onCompose({ text: idea.text || '', title: idea.title || '' })}>
                      Turn into post <Icon name="arrow" size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <Icon name="spark" size={22} />
              <div>
                <strong>No ideas saved yet</strong>
                <p>Write down useful stories, questions and campaign themes as they come to you.</p>
              </div>
            </div>
          )}
        </section>
      </section>
    </div>
  );
}