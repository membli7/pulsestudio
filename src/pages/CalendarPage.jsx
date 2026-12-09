import { useMemo, useState } from 'react';
import PublishingHistory from '../components/PublishingHistory.jsx';
import Icon from '../components/Icon.jsx';
import { formatDate, postStatus } from '../lib/format.js';

function compactText(text, limit = 120) {
  const value = String(text || '').trim();
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

export default function CalendarPage({ posts = [], localDrafts = [], isConnected, onCompose, onConnect, onEdit, onDelete }) {
  const [filter, setFilter] = useState('all');
  const allItems = [...new Map([...posts, ...localDrafts].map(item => [item.id, item])).values()];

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
      return ['scheduled', 'queued'].includes(status);
    }
    if (filter === 'published') {
      const status = String(item.status || '').toLowerCase();
      return ['sent', 'published'].includes(status);
    }
    if (filter === 'drafts') return item.status === 'draft';
    return true;
  });

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">Your publishing schedule</p><h1 id="page-title" tabIndex="-1">Calendar & drafts</h1><p className="page-subtitle">Plan reminders, continue drafts, and review published posts. Times shown in Nairobi (EAT).</p></div>
        <button className="button button--primary" type="button" onClick={onCompose}><Icon name="plus" size={18} />New post</button>
      </section>

      {!isConnected && (
        <div className="notice notice--warning" role="status">
          <Icon name="leaf" size={16} />
          <div><strong>Local mode</strong><p>Your plans are saved on this computer. Scheduled reminders require you to open the platform and publish.</p></div>
        </div>
      )}

      <div className="filter-row" role="group" aria-label="Filter items">
        <button key="all" className={`filter-pill${filter === 'all' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
        <button className={`filter-pill${filter === 'scheduled' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'scheduled'} onClick={() => setFilter('scheduled')}>Reminders</button>
        <button className={`filter-pill${filter === 'drafts' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'drafts'} onClick={() => setFilter('drafts')}>Drafts</button>
        <button className={`filter-pill${filter === 'published' ? ' is-active' : ''}`} type="button" aria-pressed={filter === 'published'} onClick={() => setFilter('published')}>Published</button>
      </div>

      <section aria-label="Posts and drafts" className="calendar-list">
        {visibleItems.map((item) => {
          const isDraft = item.status === 'draft';
          const isReminder = ['scheduled', 'queued'].includes(String(item.status).toLowerCase());
          const overdue = isReminder && new Date(item.dueAt).getTime() < Date.now();
          const status = overdue ? 'Reminder overdue' : isReminder ? 'Reminder' : postStatus(item);
          return (
            <article className={`schedule-card${isDraft ? ' schedule-card--local' : ''}`} key={item.id}>
              <div className="schedule-card__time">
                <span className="schedule-card__date"><Icon name={isDraft ? 'pencil' : 'calendar'} size={17} /></span>
                <strong>{formatDate(item.dueAt || item.createdAt, { time: false })}</strong>
                <span>{item.dueAt ? formatDate(item.dueAt) : 'Saved locally'}</span>
              </div>
              <div className="schedule-card__content">
                <div className="schedule-card__meta">
                  <span className={`badge ${isDraft ? 'badge--neutral' : 'badge--scheduled'}`}>{status}</span>
                  <span>{isDraft ? 'Local draft' : 'Post'}</span>
                </div>
                <p>{compactText(item.text || item.title)}</p>
                {item.imageUrl && (
                  <span className="schedule-card__image-badge">
                    <Icon name="image" size={12} /> Image attached
                  </span>
                )}
                <div className="schedule-card__actions">
                  <button className="button button--small button--quiet" type="button" onClick={() => onEdit ? onEdit(item) : onCompose(item)}>Edit</button>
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
                  : filter === 'published'
                    ? 'Confirmed published posts will appear here after you complete the publishing review.'
                    : 'No items in this view. Create a new post or save a draft.'}
              </p>
            </div>
          </div>
        )}
      </section>
      <PublishingHistory />
    </div>
  );
}
