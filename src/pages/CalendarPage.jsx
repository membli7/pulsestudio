import { useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { formatDate, platformLabel } from '../lib/format.js';

function compactText(text, limit = 120) {
  const value = String(text || '').trim();
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

export default function CalendarPage({ alarmsReady, posts = [], localDrafts = [], isConnected, onCompose, onConnect, onEdit, onDelete }) {
  const [filter, setFilter] = useState('all');
  const allItems = [...posts, ...localDrafts];

  const sortedItems = useMemo(() => {
    return [...allItems].sort((a, b) => {
      const aDate = new Date(a.dueAt || a.createdAt || 0).getTime();
      const bDate = new Date(b.dueAt || b.createdAt || 0).getTime();
      return filter === 'published'
        ? bDate - aDate
        : aDate - bDate;
    });
  }, [allItems, filter]);

  const visibleItems = sortedItems.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'scheduled') {
      const status = String(item.status || '').toLowerCase();
      return ['buffer', 'scheduled', 'queued'].includes(status);
    }
    if (filter === 'published') {
      const status = String(item.status || '').toLowerCase();
      return ['sent', 'published'].includes(status);
    }
    if (filter === 'drafts') return item.isLocalDraft || item.status === 'draft';
    return true;
  });

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">Your publishing schedule</p><h1 id="page-title" tabIndex="-1">Calendar & drafts</h1><p className="page-subtitle">See your scheduled posts and drafts saved locally in Poppy.</p></div>
        <button className="button button--primary" type="button" onClick={onCompose}><Icon name="plus" size={18} />New post</button>
      </section>

      {alarmsReady !== null && <p role="status">{alarmsReady
        ? 'Reminder times synced to the browser companion. Allow browser notifications for alerts.'
        : 'Calendar reminders only. Load the companion at 127.0.0.1:8787 and reload to enable browser alerts.'}</p>}
      {!isConnected && (
        <div className="notice notice--warning" role="status">
          <Icon name="leaf" size={16} />
          <div><strong>Local mode</strong><p>Your drafts are saved locally.</p></div>
        </div>
      )}

      <div className="filter-row" role="group" aria-label="Filter items">
        <button key="all" className={`filter-pill${filter === 'all' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
        <button className={`filter-pill${filter === 'scheduled' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'scheduled'} onClick={() => setFilter('scheduled')}>Scheduled</button>
        <button className={`filter-pill${filter === 'drafts' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'drafts'} onClick={() => setFilter('drafts')}>Drafts</button>
      </div>

      <section aria-label="Posts and drafts" className="calendar-list">
        {visibleItems.map((item) => {
          const isDraft = item.isLocalDraft || item.status === 'draft';
          const channel = null; // No Buffer channels in local mode
          const status = isDraft ? 'Draft' : (item.status || 'Scheduled');
          return (
            <article className={`schedule-card${isDraft ? ' schedule-card--local' : ''}`} key={item.id}>
              <div className="schedule-card__time">
                <span className="schedule-card__date"><Icon name={isDraft ? 'pencil' : 'calendar'} size={17} /></span>
                <strong>{formatDate(item.dueAt || item.createdAt, { time: false })}</strong>
                <span>{item.dueAt ? formatDate(item.dueAt) : 'Saved in workspace'}</span>
              </div>
              <div className="schedule-card__content">
                <div className="schedule-card__meta">
                  <span className={`badge ${isDraft ? 'badge--neutral' : 'badge--scheduled'}`}>{status}</span>
                  <span>{platformLabel(item.platform)}</span>
                </div>
                <p>{compactText(item.text || item.title)}</p>
                {!isDraft && Boolean(item.hasImage || item.imageUrl) && (
                  <span className="schedule-card__image-badge">
                    <Icon name="image" size={12} /> Image attached
                  </span>
                )}
                <div className="schedule-card__actions">
                  <button className="button button--small button--quiet" type="button" onClick={() => onEdit ? onEdit(item) : onCompose(item)}>{['published', 'sent'].includes(item.status) ? 'Copy to draft' : 'Edit'}</button>
                  {onDelete && (
                    <button className="text-button text-button--danger" type="button" onClick={() => onDelete(item)}>Delete</button>
                  )}
                </div>
              </div>
            </article>
          );
        })}

        {visibleItems.length === 0 && (
          <div className="empty-state">
            <Icon name="calendar" size={22} />
            <div>
              <strong>No items here</strong>
              <p>
                {filter === 'drafts'
                  ? 'No local drafts saved yet. Create a post to save a draft.'
                  : 'No items in this view. Create a new post or save a draft.'}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
