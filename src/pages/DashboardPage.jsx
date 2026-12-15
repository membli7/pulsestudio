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
            setQuickNotice('Idea saved.');
            setTimeout(() => setQuickNotice(''), 3000);
          }
        }
      } else {
        if (onSaveDraft) {
          const success = await onSaveDraft({
            title: quickTitle.trim() || quickText.trim().slice(0, 48),
            text: quickText.trim(),
            channelId: '',
          });
          if (success) {
            setQuickTitle('');
            setQuickText('');
            setQuickNotice('Draft saved.');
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

  const [view, setView] = useState('All');
  const visibleWork = view === 'Drafts' ? localDrafts.slice(0, 6)
    : view === 'Scheduled' ? upcomingPosts.slice(0, 6)
    : [...upcomingPosts.slice(0, 3), ...localDrafts.slice(0, 3)];
  const next = upcomingPosts[0];

  return (
    <div className="page-stack dashboard-page">
      <section className="welcome-row" aria-labelledby="page-title">
        <div>

          <h1 id="page-title" tabIndex="-1">Publishing overview</h1>
          <p className="welcome-copy">{next
            ? (Date.parse(next.dueAt) <= Date.now() ? 'Ready for review' : 'Next reminder') + ' \u00b7 ' + platformLabel(next.platform) + ' \u00b7 ' + formatDate(next.dueAt)
            : localDrafts.length ? 'Continue a draft or set a reminder for your next post.' : 'Start with an idea or plan your next post.'}</p>
        </div>
        <div className="welcome-actions">
          <button
            className="button button--secondary"
            type="button"
            onClick={() => setIsQuickOpen((prev) => !prev)}
            aria-expanded={isQuickOpen}
          >
            <Icon name="pencil" size={17} />
            {isQuickOpen ? 'Close' : 'Quick capture'}
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={() => next ? onEditPost?.(next) : onNavigate?.('calendar')}
          >
            <Icon name="calendar" size={18} />
            {next ? 'Review post' : 'Open calendar'}
          </button>
        </div>
      </section>

      <section className="metrics-grid" aria-label="Workspace overview">
        <MetricCard label="Drafts" value={localDrafts.length} detail="Ready when inspiration strikes" icon="pencil" />
        <MetricCard label="Reminders" value={scheduledPosts.length} detail="Planned in your calendar" icon="calendar" />
        <MetricCard label="Saved ideas" value={totalIdeasCount} detail="Your next post starts here" icon="spark" />
        <MetricCard label="Accounts" value={channels.length} detail="Open and manage your platforms" icon="grid" />
      </section>

      {isQuickOpen && (
        <section className="panel quick-capture-panel" aria-label="Quick capture thought or draft">
          <div className="quick-capture-header">
            <div>
              <p className="eyebrow">Instant capture</p>
              <h3>Save an idea or draft</h3>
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
              <textarea autoFocus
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

      <div className="dashboard-content-grid">
        <section className="panel panel--upcoming" aria-labelledby="upcoming-heading">
          <div className="panel__heading">
            <div>
              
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

          <div className="work-tabs" role="group" aria-label="Show posts">
            {['All','Drafts','Scheduled'].map(label =>
              <button key={label} type="button" aria-pressed={view === label} onClick={() => setView(label)}>{label}</button>)}
          </div>
          {visibleWork.length ? (
            <ul className="upcoming-list">
              {visibleWork.map((post) => (
                <li className="upcoming-item" key={post.id}>
                  <div className="upcoming-item__body">
                    <span>{platformLabel(post.platform)} <b className="work-status" data-draft={post.status === 'draft'}>{post.status === 'draft' ? 'Draft' : 'Scheduled'}</b></span>
                    <strong>{shortText(post.text || post.title || 'Photo post', 82)}</strong>
                    {post.dueAt && <span><Icon name="calendar" size={14} />{formatDate(post.dueAt)} EAT</span>}
                  </div>
                  <button className="text-button" onClick={() => onEditPost?.(post)}>{post.status === 'draft' ? 'Continue draft' : 'Review post'} <Icon name="arrow" size={14}/></button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state empty-state--compact">
              <Icon name="calendar" size={20} />
              <div>
                <strong>{view === 'Drafts' ? 'No drafts' : view === 'Scheduled' ? 'No scheduled reminders' : 'No drafts or reminders'}</strong>
                <p>Save a draft or schedule a reminder from the composer.</p>
                <button className="text-button" type="button" onClick={() => onCompose?.()}>Create your next post <Icon name="arrow" size={14} /></button>
              </div>
            </div>
          )}

          <button className="text-button work-all" onClick={() => onNavigate?.('calendar')}>View full calendar <Icon name="arrow" size={14}/></button>
        </section>

      <section className="panel panel--upcoming" aria-labelledby="dashboard-ideas-heading">
        <div className="panel__heading">
          <div>
            
              <h2 id="dashboard-ideas-heading">Recent ideas</h2>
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
                  title="Turn into post" aria-label={'Turn into post: ' + (idea.title || idea.text)}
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
              <strong>No saved ideas</strong>
              <p>Save campaign notes here to turn into posts later.</p>
              <button className="text-button" type="button" onClick={() => onNavigate?.('ideas')}>Capture an idea <Icon name="arrow" size={14} /></button>
            </div>
          </div>
        )}
      </section>
      </div>
      <section className="studio-launchpad" aria-labelledby="launchpad-heading">
        <h2 id="launchpad-heading">Studio tools</h2>
        <div className="studio-shortcuts">
          {[
            { page: 'compose', icon: 'pencil', title: 'Write a post', copy: 'Create a draft or reminder.' },
            { page: 'editor', icon: 'image', title: 'Edit a photo', copy: 'Make your visuals ready to share.' },
            { page: 'calendar', icon: 'calendar', title: 'Plan your week', copy: 'See your publishing calendar.' },
          ].map(item => <button key={item.page} type="button" className="studio-shortcut" onClick={() => item.page === 'compose' ? onCompose?.() : onNavigate?.(item.page)}><span className="studio-shortcut__icon"><Icon name={item.icon} size={20} /></span><span><strong>{item.title}</strong><small>{item.copy}</small></span><Icon name="arrow" size={17} /></button>)}
        </div>
      </section>

    </div>
  );
}
