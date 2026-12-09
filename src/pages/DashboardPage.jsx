import { useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import MetricCard from '../components/MetricCard.jsx';
import { formatDate, formatNumber, platformLabel } from '../lib/format.js';

function metricValue(metrics, type) {
  const found = metrics?.find((item) => item.type === type);
  return found && Number.isFinite(Number(found.value)) ? Number(found.value) : null;
}

function shortText(value, length = 94) {
  const text = String(value || '').trim();
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

export default function DashboardPage({
  channels = [],
  posts = [],
  ideas = [],
  localDrafts = [],
  localIdeas = [],
  aggregateMetrics = [],
  isConnected = false,
  connectionState = 'local-only',
  connectionError = '',
  workspaceName = 'Poppy',
  lastSynced = null,
  onCompose,
  onSync,
  onSettings,
  onNavigate,
  onCreateIdea,
  onSaveDraft,
  onEditPost,
  isSyncing = false,
  metricsWarning = '',
  localDraftCount = 0,
}) {
  const [selectedChannelId, setSelectedChannelId] = useState('all');
  const [quickMode, setQuickMode] = useState('idea');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickText, setQuickText] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickNotice, setQuickNotice] = useState('');
  const [isQuickOpen, setIsQuickOpen] = useState(false);

  const filteredPosts = useMemo(() => {
    if (selectedChannelId === 'all') return posts;
    return posts.filter((post) => post.channelId === selectedChannelId);
  }, [posts, selectedChannelId]);

  const filteredLocalDrafts = useMemo(() => {
    if (selectedChannelId === 'all') return localDrafts;
    return localDrafts.filter((draft) => !draft.channelId || draft.channelId === selectedChannelId);
  }, [localDrafts, selectedChannelId]);

  const sentPosts = useMemo(() => {
    return filteredPosts.filter((post) =>
      ['sent', 'published'].includes(String(post.status || '').toLowerCase())
    );
  }, [filteredPosts]);

  const scheduledPosts = useMemo(() => {
    return filteredPosts.filter((post) =>
      ['scheduled', 'queued'].includes(String(post.status || '').toLowerCase())
    );
  }, [filteredPosts]);

  const upcomingPosts = useMemo(() => {
    return scheduledPosts
      .sort((a, b) => new Date(a.dueAt || 0) - new Date(b.dueAt || 0));
  }, [scheduledPosts]);

  const reactions = metricValue(aggregateMetrics, 'reactions');
  const reach = metricValue(aggregateMetrics, 'reach');
  const postCount = metricValue(aggregateMetrics, 'postCount');
  const comments = metricValue(aggregateMetrics, 'comments');

  const totalIdeasCount = (ideas?.length || 0) + (localIdeas?.length || 0);

  const queueHealth = useMemo(() => {
    const totalQueued = upcomingPosts.length + localDrafts.length;
    if (totalQueued === 0) {
      return { status: 'empty', label: 'Queue needs content', detail: '0 posts queued' };
    }
    return {
      status: 'good',
      label: `${totalQueued} items queued`,
      detail: `${upcomingPosts.length} scheduled • ${localDrafts.length} local drafts`,
    };
  }, [upcomingPosts, localDrafts]);

  async function handleQuickSubmit(e) {
    e.preventDefault();
    if (!quickText.trim()) {
      setQuickNotice('Please write some content before saving.');
      return;
    }
    setQuickBusy(true);
    setQuickNotice('');
    try {
      if (quickMode === 'idea') {
        if (onCreateIdea) {
          const success = await onCreateIdea({
            title: quickTitle.trim() || 'Quick idea',
            text: quickText.trim(),
          });
          if (success) {
            setQuickTitle('');
            setQuickText('');
            setQuickNotice('Idea saved locally!');
            setTimeout(() => setQuickNotice(''), 3000);
          }
        }
      } else {
        if (onSaveDraft) {
          const success = onSaveDraft({
            title: quickTitle.trim() || quickText.trim().slice(0, 48),
            text: quickText.trim(),
            channelId: '',
          });
          if (success) {
            setQuickTitle('');
            setQuickText('');
            setQuickNotice('Local draft saved!');
            setTimeout(() => setQuickNotice(''), 3000);
          }
        }
      }
    } catch (err) {
      setQuickNotice(err instanceof Error ? err.message : 'Could not save item.');
    } finally {
      setQuickBusy(false);
    }
  }

  const connectionLabel = 'Local mode';

  return (
    <div className="page-stack dashboard-page">
      <section className="welcome-row" aria-labelledby="page-title">
        <div>
          <span className="dashboard-tag">
            <Icon name="leaf" size={13} /> Local Studio
          </span>
          <span className="eyebrow">{workspaceName || 'Poppy Social Studio'}</span>
          <h1 id="page-title" tabIndex="-1">
            Your workspace
          </h1>
          <p className="welcome-copy">
            Local-first creative workspace for photo editing, AI image generation, and post planning.
          </p>
        </div>
        <div className="welcome-actions">
          <button
            className="button button--secondary"
            type="button"
            onClick={() => setIsQuickOpen((prev) => !prev)}
            aria-expanded={isQuickOpen}
          >
            <Icon name="pencil" size={17} />
            {isQuickOpen ? 'Close' : 'Quick Capture'}
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={() => onCompose?.()}
          >
            <Icon name="plus" size={18} />
            New post
          </button>
        </div>
      </section>

      {isQuickOpen && (
        <section className="panel quick-capture-panel" aria-label="Quick capture thought or draft">
          <div className="quick-capture-header">
            <div>
              <p className="eyebrow">Instant capture</p>
              <h3>Plant a thought or draft</h3>
            </div>
            <div className="quick-capture-tabs" role="tablist" aria-label="Capture mode">
              <button
                type="button"
                role="tab"
                aria-selected={quickMode === 'idea'}
                className={`quick-tab${quickMode === 'idea' ? ' quick-tab--active' : ''}`}
                onClick={() => setQuickMode('idea')}
              >
                <Icon name="spark" size={14} /> Idea
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={quickMode === 'draft'}
                className={`quick-tab${quickMode === 'draft' ? ' quick-tab--active' : ''}`}
                onClick={() => setQuickMode('draft')}
              >
                <Icon name="pencil" size={14} /> Draft
              </button>
            </div>
          </div>
          <form onSubmit={handleQuickSubmit} className="quick-capture-form">
            <div className="field-group">
              <label htmlFor="quick-title">Title <span className="optional-word">(optional)</span></label>
              <input
                id="quick-title"
                type="text"
                placeholder="Working title"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                maxLength={120}
              />
            </div>
            <div className="field-group">
              <label htmlFor="quick-text">Content <span className="required-word">(required)</span></label>
              <textarea
                id="quick-text"
                rows={3}
                placeholder="Your thought or draft..."
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                required
              />
            </div>
            {quickNotice && <span className="quick-notice">{quickNotice}</span>}
            <button
              className="button button--primary"
              type="submit"
              disabled={quickBusy || !quickText.trim()}
            >
              <Icon name="check" size={16} /> {quickBusy ? 'Saving…' : 'Save'}
            </button>
          </form>
        </section>
      )}

      {isConnected ? (
        <div className="notice notice--connected" role="status">
          <span className="status-dot" aria-hidden="true" />
          <div className="notice-body"><strong>Browser shortcuts ready</strong><p>Review and publish on each platform. No account data is synchronized.</p></div>
        </div>
      ) : (
        <div className="notice notice--warning" role="status">
          <Icon name="leaf" size={18} />
          <div><strong>Local mode</strong><p>All content saved locally on this device only.</p></div>
        </div>
      )}

      {(localDrafts.length > 0 || upcomingPosts.length > 0) && (
        <section className="panel panel--upcoming" aria-labelledby="upcoming-heading">
          <div className="panel__heading">
            <div>
              <p className="eyebrow">Publishing pipeline</p>
              <h2 id="upcoming-heading">Drafts & publishing reminders</h2>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label="Create a post"
              onClick={() => onCompose?.()}
            >
              <Icon name="plus" size={18} />
            </button>
          </div>

          {upcomingPosts.length ? (
            <ul className="upcoming-list">
              {upcomingPosts.slice(0, 4).map((post) => (
                <li className="upcoming-item" key={post.id}>
                  <span className="upcoming-item__date">
                    <strong>{post.dueAt ? formatDate(post.dueAt) : 'Saved'}</strong>
                  </span>
                  <div className="upcoming-item__body">
                    <strong>{shortText(post.text, 68)}</strong><button className="text-button" onClick={() => onEditPost?.(post)}>Review post</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state empty-state--compact">
              <Icon name="calendar" size={20} />
              <div>
                <strong>No upcoming posts</strong>
                <p>Try "New post" to add items to your queue.</p>
              </div>
            </div>
          )}

          <div className="upcoming-footer">
            <span className="upcoming-footer__count">
              <strong>{scheduledPosts.length}</strong> scheduled
            </span>
            <span className="upcoming-footer__count">
              <strong>{localDrafts.length}</strong> local drafts
            </span>
          </div>
        </section>
      )}

      <section className="panel panel--upcoming" aria-labelledby="dashboard-ideas-heading">
        <div className="panel__heading">
          <div>
            <p className="eyebrow">Creative stash</p>
            <h2 id="dashboard-ideas-heading">Recent Ideas & Hooks</h2>
          </div>
          <button
            className="text-button"
            type="button"
            onClick={() => onNavigate?.('ideas')}
          >
            View all <Icon name="arrow" size={14} />
          </button>
        </div>

        {totalIdeasCount > 0 ? (
          <ul className="dashboard-idea-list">
            {[...ideas, ...(localIdeas || [])].slice(0, 3).map((idea, idx) => (
              <li key={idea.id || idx} className="dashboard-idea-item">
                <span className="dashboard-idea-icon"><Icon name="spark" size={15} /></span>
                <div className="dashboard-idea-content">
                  <strong>{shortText(idea.title || idea.text, 56)}</strong>
                  <p>{shortText(idea.text || idea.content?.text, 74)}</p>
                </div>
                <button
                  className="button button--quiet button--small"
                  type="button"
                  title="Turn into post"
                  onClick={() => onCompose?.(idea.text || idea.content?.text || '')}
                >
                  <Icon name="pencil" size={13} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state empty-state--compact">
            <Icon name="spark" size={18} />
            <div>
              <strong>Idea bank is empty</strong>
              <p>Capture sparks and campaign topics to draft later.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}