import { useState, useEffect, useRef, useMemo } from 'react';
import Icon from '../components/Icon.jsx';
import { getStoredConversations, saveStoredConversations } from '../lib/messages.js';

function formatRelativeTime(dateString) {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'Recently';
    const diffMs = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Intl.DateTimeFormat('en-KE', { month: 'short', day: 'numeric' }).format(date);
  } catch {
    return 'Recently';
  }
}

const QUICK_REPLIES = [
  'Thanks for reaching out! 🙏',
  'Looking into this right now.',
  'Yes, multi-platform publishing is fully supported!',
  'Could you share a bit more context?',
  'Have a great day!',
];

export default function InboxPage({ channels = [], isConnected = false, onCompose = () => {} }) {
  const [conversations, setConversations] = useState(() => getStoredConversations());
  const [selectedId, setSelectedId] = useState(() => getStoredConversations()[0]?.id || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [replyText, setReplyText] = useState('');
  const [statusNotice, setStatusNotice] = useState(null);

  const selectedConv = conversations.find((c) => c.id === selectedId);

  // Filter conversations
  const filteredConvs = useMemo(() => {
    return conversations.filter((conv) => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return conv.recipient?.toLowerCase().includes(q) ||
          conv.handle?.toLowerCase().includes(q) ||
          conv.messages?.some((m) => m.text?.toLowerCase().includes(q));
      }
      if (filterType === 'unread') return conv.unread === true;
      if (filterType === 'direct') return conv.channelType === 'direct';
      if (filterType === 'social') return conv.channelType === 'social';
      return true;
    });
  }, [conversations, searchQuery, filterType]);

  function handleReply() {
    if (!selectedConv || !replyText.trim()) return;

    const newMessage = {
      id: 'msg-' + Date.now(),
      sender: 'me',
      text: replyText,
      timestamp: new Date().toISOString(),
      status: 'sent',
    };

    const updatedConvs = filteredConvs.map((conv) => {
      if (conv.id === selectedId) {
        return {
          ...conv,
          unread: false,
          updatedAt: new Date().toISOString(),
          messages: [...conv.messages, newMessage],
        };
      }
      return conv;
    });

    setConversations(updatedConvs);
    saveStoredConversations(updatedConvs);
    setReplyText('');
    setStatusNotice('Reply sent!');
    setTimeout(() => setStatusNotice(null), 3000);
  }

  const unreadCount = conversations.filter((c) => c.unread).length;

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">Community & direct messages</p><h1 id="page-title" tabIndex="-1">Inbox</h1><p className="page-subtitle">Local conversations and saved replies.</p></div>
      </section>

      {!isConnected && (
        <div className="notice notice--warning" role="status">
          <Icon name="leaf" size={18} />
          <div><strong>Local mode</strong><p>Messages are stored locally. External inbox coming soon.</p></div>
        </div>
      )}

      <div className="inbox-header-row">
        <div className="inbox-stats">
          <span className="badge badge--neutral">{conversations.length} conversations</span>
          {unreadCount > 0 && <span className="badge badge--warning">{unreadCount} unread</span>}
        </div>
        <div className="inbox-actions">
          <input
            type="text"
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="inbox-workspace">
        {filteredConvs.length > 0 ? (
          <>
            <div className="conversation-list">
              {filteredConvs.map((conv) => (
                <div
                  key={conv.id}
                  className={`conversation-item${conv.unread ? ' conversation-item--unread' : ''}${conv.id === selectedId ? ' conversation-item--active' : ''}`}
                  onClick={() => setSelectedId(conv.id)}
                >
                  <div className="conversation-item__header">
                    <span className="conversation-item__avatar">{conv.recipient?.[0] || '?'} {conv.recipient?.split(' ').pop()?.[0] || ''}</span>
                    <strong>{conv.recipient}</strong>
                    <span className="conversation-item__time">{formatRelativeTime(conv.updatedAt)}</span>
                  </div>
                  {conv.messages.length > 0 && (
                    <p className="conversation-item__preview">{conv.messages[conv.messages.length - 1]?.text?.slice(0, 80) || ''}...</p>
                  )}
                </div>
              ))}
            </div>

            <div className="conversation-view">
              {selectedConv ? (
                <div className="conversation-content">
                  <div className="conversation-messages">
                    {selectedConv.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`message${msg.sender === 'me' ? ' message--me' : ' message--them'}`}
                      >
                        <div className="message__text">{msg.text}</div>
                        <span className="message__time">{formatRelativeTime(msg.timestamp)}</span>
                      </div>
                    ))}
                  </div>

                  {statusNotice && (
                    <div className="notice notice--success">{statusNotice}</div>
                  )}

                  <div className="reply-area">
                    <textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Type your reply..."
                      rows={3}
                    />
                    <div className="reply-actions">
                      {QUICK_REPLIES.map((reply) => (
                        <button
                          key={reply}
                          type="button"
                          className="button button--quiet button--small"
                          onClick={() => setReplyText(reply)}
                        >
                          {reply}
                        </button>
                      ))}
                    </div>
                    <button
                      className="button button--primary"
                      type="button"
                      onClick={handleReply}
                      disabled={!replyText.trim()}
                    >
                      Send reply
                    </button>
                  </div>
                </div>
              ) : (
                <div className="empty-state empty-state--compact">
                  <Icon name="message" size={20} />
                  <div>
                    <strong>Select a conversation</strong>
                    <p>Click a conversation to read and send replies.</p>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="empty-state empty-state--compact">
            <Icon name="message" size={22} />
            <div>
              <strong>No conversations found</strong>
              <p>
                {searchQuery
                  ? 'No conversations match your search.'
                  : 'No conversations saved locally. Your local inbox starts empty.'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}