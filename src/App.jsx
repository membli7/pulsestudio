// Updated imports
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './components/Icon.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import ComposerPage from './pages/ComposerPage.jsx';
import IdeasPage from './pages/IdeasPage.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import InboxPage from './pages/InboxPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import PhotoEditorPage from './pages/PhotoEditorPage.jsx';
// Import server‑side APIs
import { postsApi, ideasApi, channelsApi } from './lib/api.js';
import { formatDate } from './lib/format.js';
import ConnectInstagramModal from './components/ConnectInstagramModal.jsx';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'compose', label: 'New post', icon: 'pencil' },
  { id: 'editor', label: 'Photo editor', icon: 'image' },
  { id: 'ideas', label: 'Ideas & planning', icon: 'spark' },
  { id: 'analytics', label: 'Analytics', icon: 'chart' },
  { id: 'inbox', label: 'Inbox', icon: 'inbox' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const PAGE_TITLES = { ...Object.fromEntries(NAV_ITEMS.map((item) => [item.id, item.label])), overview: 'Dashboard' };

function makeId(prefix) {
  const random = globalThis.crypto?.randomUUID?.();
  return `${prefix}-${random || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
}

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [localDrafts, setLocalDrafts] = useState([]);
  const [channels, setChannels] = useState([]);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await channelsApi.list();
        if (res && Array.isArray(res.channels)) {
          setChannels(res.channels);
        }
      } catch (e) {
        console.warn('Could not load channels:', e);
      }
    })();
  }, []);

  function handleChannelConnected(newChannel) {
    setChannels((prev) => [newChannel, ...prev.filter((c) => c.id !== newChannel.id)]);
    setNotice({
      type: 'success',
      message: `Connected ${newChannel.name || newChannel.handle}! Playwright session is ready for posting.`,
    });
  }

  async function handleDisconnectChannel(channel) {
    if (!window.confirm(`Disconnect ${channel.handle} from Poppy?`)) return;
    try {
      await channelsApi.disconnect(channel.id);
      setChannels((prev) => prev.filter((c) => c.id !== channel.id));
      setNotice({ type: 'success', message: `Disconnected ${channel.handle}.` });
    } catch (err) {
      setNotice({ type: 'error', message: `Failed to disconnect: ${err.message}` });
    }
  }

useEffect(() => {
  // Load posts from server on mount
  (async () => {
    try {
      const { posts } = await postsApi.list();
      setLocalDrafts(posts || []);
    } catch (e) {
      console.error('Failed to load posts', e);
      setNotice({ type: 'error', message: 'Could not load posts.' });
    }
  })();
}, []);

const [localIdeas, setLocalIdeas] = useState([]);

useEffect(() => {
  (async () => {
    try {
      const { ideas } = await ideasApi.list();
      setLocalIdeas(ideas || []);
    } catch (e) {
      console.error('Failed to load ideas', e);
      setNotice({ type: 'error', message: 'Could not load ideas.' });
    }
  })();
}, []);
  const [editingPost, setEditingPost] = useState(null);
  const [starterText, setStarterText] = useState('');
  const [starterImage, setStarterImage] = useState('');
  const [notice, setNotice] = useState({ type: '', message: '' });
  const [theme, setTheme] = useState(() => {
    try {
      const stored = window.localStorage.getItem('poppy.theme');
      return stored === 'dark' || stored === 'light' ? stored : 'system';
    } catch {
      return 'system';
    }
  });

  useEffect(() => {
    document.title = `${PAGE_TITLES[activePage] || 'Workspace'} · Poppy`;
    document.getElementById('page-title')?.focus();
    window.scrollTo(0, 0);
  }, [activePage]);

  useEffect(() => {
    if (theme === 'system') {
      delete document.documentElement.dataset.theme;
      try { window.localStorage.removeItem('poppy.theme'); } catch { /* Local preference is optional. */ }
      return;
    }
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('poppy.theme', theme); } catch { /* Local preference is optional. */ }
  }, [theme]);

  function startCompose(seed = '', imageSeed = '') {
    if (typeof seed === 'string') {
      setEditingPost({ text: seed, imageUrl: imageSeed, status: 'draft', isLocalDraft: true });
      setStarterText(seed);
      setStarterImage(imageSeed);
    } else if (seed && typeof seed === 'object') {
      const editedPost = {
        id: seed.id,
        text: seed.text || '',
        imageUrl: seed.imageUrl || '',
        channelId: seed.channelId || '',
        status: seed.status || 'draft',
        isLocalDraft: seed.isLocalDraft ?? true,
      };
      setEditingPost(editedPost);
      setStarterText(seed.text || '');
      setStarterImage(seed.imageUrl || '');
    } else {
      setEditingPost(null);
      setStarterText('');
      setStarterImage('');
    }
    setActivePage('compose');
  }

  function saveLocalDraft(draft) {
    const id = draft.id || makeId('local-draft');
    const next = {
      id,
      title: draft.title || String(draft.text || '').slice(0, 72),
      text: String(draft.text || '').trim(),
      channelId: draft.channelId || '',
      imageUrl: draft.imageUrl || '',
      status: 'draft',
      isLocalDraft: true,
      createdAt: draft.createdAt || new Date().toISOString(),
    };
    const updated = draft.id
      ? localDrafts.map((item) => item.id === draft.id ? next : item)
      : [next, ...localDrafts];
    const saved = writeLocalItems('poppy.localDrafts', updated);
    if (!saved) {
      setNotice({ type: 'error', message: 'This browser could not save local storage. Copy your draft text before closing the page.' });
      return false;
    }
    setLocalDrafts(updated);
    setEditingPost(null);
    setNotice({ type: 'success', message: 'Draft saved locally.' });
    setActivePage('calendar');
    return true;
  }

  async function submitPost(input) {
    const id = input.id || makeId('post');
    const isScheduled = input.status === 'scheduled' && input.dueAt;
    const postRecord = {
      id,
      title: input.title || input.text?.slice(0, 72) || 'Untitled',
      text: input.text || '',
      imageUrl: input.imageUrl || '',
      platform: input.platform || input.channelId || 'x',
      channelId: input.platform || input.channelId || 'x',
      status: isScheduled ? 'scheduled' : 'draft',
      dueAt: input.dueAt || null,
      createdAt: input.createdAt || new Date().toISOString(),
      isLocalDraft: true,
    };

    // Save to server SQLite so scheduler can monitor it
    try {
      await postsApi.create(postRecord);
    } catch (e) {
      console.warn('Failed to save to server SQLite, falling back to localStorage only:', e);
    }

    const updated = input.id
      ? localDrafts.map((item) => (item.id === input.id ? postRecord : item))
      : [postRecord, ...localDrafts];

    setLocalDrafts(updated);
    setEditingPost(null);
    setNotice({
      type: 'success',
      message: isScheduled
        ? `Post scheduled for ${formatDate(input.dueAt)}! Playwright runner will publish automatically.`
        : 'Post saved to drafts.',
    });
    setActivePage('calendar');
    return true;
  }

  async function publishNowWithPlaywright(input) {
    try {
      const res = await postsApi.publishNow(input);
      if (res.ok) {
        setNotice({
          type: 'success',
          message: `Successfully published to ${(input.platform || 'x').toUpperCase()} with Playwright!`,
        });
        const { posts } = await postsApi.list().catch(() => ({ posts: [] }));
        if (posts && posts.length) setLocalDrafts(posts);
        setActivePage('dashboard');
        return { success: true };
      } else {
        throw new Error(res.error || 'Publishing failed');
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: `Playwright publish failed: ${err.message}`,
      });
      throw err;
    }
  }

  function submitLocalPost(input) {
    return submitPost(input);
  }

  async function createIdea(input) {
    if (!input.text?.trim()) return false;
    const next = [{ id: makeId('local-idea'), title: input.title || 'Untitled idea', text: input.text, createdAt: new Date().toISOString() }, ...localIdeas];
    if (!writeLocalItems('poppy.localIdeas', next)) {
      setNotice({ type: 'error', message: 'This browser could not save the idea locally.' });
      return false;
    }
    setLocalIdeas(next);
    setNotice({ type: 'success', message: 'Idea saved locally.' });
    return true;
  }

  function editPost(post) {
    startCompose(post);
  }

  async function deletePost(post) {
    if (!post?.id) return;
    const local = post.isLocalDraft || localDrafts.some((item) => item.id === post.id);
    const itemText = String(post.text || 'this item').replace(/\s+/g, ' ').slice(0, 110);
    const confirmation = local
      ? `Delete this local draft from this device?\n\n"${itemText}"`
      : `Delete this local item?\n\n"${itemText}"`;
    if (!window.confirm(confirmation)) return;
    if (local) {
      const updated = localDrafts.filter((item) => item.id !== post.id);
      writeLocalItems('poppy.localDrafts', updated);
      setLocalDrafts(updated);
      setNotice({ type: 'success', message: 'Item deleted locally.' });
    }
    window.requestAnimationFrame(() => document.getElementById('page-title')?.focus());
  }

  function setPage(page) {
    if (page !== 'compose') {
      setEditingPost(null);
      setStarterText('');
      setStarterImage('');
    }
    setActivePage(page);
  }

  function renderPage() {
    switch (activePage) {
      case 'calendar':
        return <CalendarPage posts={localDrafts} localDrafts={localDrafts} channels={channels} onCompose={() => startCompose()} onConnect={() => setPage('settings')} onEdit={editPost} onDelete={deletePost} isLocalMode={channels.length === 0} />;
      case 'compose':
        return (
          <ComposerPage
            key={editingPost?.id || `new-${starterText.slice(0, 12)}`}
            channels={channels}
            isConnected={channels.length > 0}
            editingPost={editingPost}
            initialText={starterText}
            initialImage={starterImage}
            onOpenEditor={() => setPage('editor')}
            onSubmitPost={submitPost}
            onSaveDraft={saveLocalDraft}
            onPublishNow={publishNowWithPlaywright}
            onCancel={() => setPage('calendar')}
            onOpenConnectInstagram={() => setIsConnectModalOpen(true)}
          />
        );
      case 'editor':
        return <PhotoEditorPage onCompose={(seed) => startCompose(seed)} onSaveToDrafts={saveLocalDraft} />;
      case 'ideas':
        return <IdeasPage ideas={[]} localIdeas={localIdeas} isConnected={channels.length > 0} onCreateIdea={createIdea} onCompose={(seed) => startCompose(seed)} />;
      case 'analytics':
        return <AnalyticsPage posts={localDrafts} channelCount={channels.length} aggregateMetrics={[]} metricsWarning="" onSync={() => {}} isSyncing={false} />;
      case 'inbox':
        return <InboxPage channels={channels} isConnected={channels.length > 0} />;
      case 'settings':
        return (
          <SettingsPage
            channels={channels}
            onOpenConnectInstagram={() => setIsConnectModalOpen(true)}
            onDisconnectChannel={handleDisconnectChannel}
            onNavigate={(p) => setPage(p)}
          />
        );
      case 'dashboard':
      case 'overview':
      default:
        return (
          <DashboardPage
            channels={channels}
            posts={localDrafts}
            ideas={[]}
            localDrafts={localDrafts}
            localIdeas={localIdeas}
            aggregateMetrics={[]}
            isConnected={channels.length > 0}
            connectionState={channels.length > 0 ? 'connected' : 'local-only'}
            workspaceName={channels.length > 0 ? `Poppy Studio (${channels[0].handle})` : 'Poppy Local Studio'}
            lastSynced={null}
            onCompose={(seed) => startCompose(seed)}
            onSettings={() => setPage('settings')}
            onNavigate={(page) => setPage(page)}
            onCreateIdea={createIdea}
            onSaveDraft={saveLocalDraft}
            onEditPost={editPost}
            isSyncing={false}
            metricsWarning=""
            localDraftCount={localDrafts.length}
          />
        );
    }
  }

  const today = new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Poppy workspace">
        <div className="sidebar__brand"><span className="brand-mark"><Icon name="leaf" size={22} /></span><span><strong>Poppy</strong><small>Social Studio</small></span></div>
        <div className="sidebar__label">WORKSPACE</div>
        <nav className="sidebar__nav" aria-label="Primary navigation">
          {NAV_ITEMS.filter((item) => item.id !== 'compose').map((item) => (
            <button id={`nav-${item.id}`} key={item.id} type="button" className={`nav-item${activePage === item.id ? ' nav-item--active' : ''}`} aria-current={activePage === item.id ? 'page' : undefined} onClick={() => setPage(item.id)}>
              <Icon name={item.icon} size={19} /><span>{item.label}</span>{item.id === 'inbox' && <span className="nav-beta nav-beta--active">Active</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <div className={`connection-mini connection-mini--local`}>
            <span className="status-dot" aria-hidden="true" />
            <div><strong>Local mode</strong><small>Work saved on this device only</small></div>
          </div>
          <div className="sidebar__user"><span className="user-avatar">P</span><span><strong>Poppy workspace</strong><small>Local on this computer</small></span></div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar__context"><span className="topbar__breadcrumb">Poppy <span aria-hidden="true">/</span> Social Studio</span><span className="topbar__date">{today} · Africa/Nairobi</span></div>
          <div className="topbar__actions">
            {channels.length > 0 ? (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => setIsConnectModalOpen(true)}
                title="Instagram account connected via Playwright"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', border: '1px solid var(--border-color, #e2e8f0)' }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />
                <strong>{channels[0].name || channels[0].handle}</strong>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Instagram</span>
              </button>
            ) : (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => setIsConnectModalOpen(true)}
                style={{ color: '#e1306c', borderColor: '#e1306c', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Icon name="image" size={15} />
                <span>Connect Instagram</span>
              </button>
            )}
            <button className="icon-button" type="button" aria-label="Toggle theme" title="Toggle theme" aria-pressed={theme === 'dark'} onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} /></button>
            <button className="button button--primary topbar__compose" type="button" onClick={() => startCompose()}><Icon name="plus" size={17} />New post</button>
          </div>
        </header>

        <main id="main-content" className="main-content" tabIndex="-1">
          <div className="page-container">{renderPage()}</div>
        </main>
      </div>

      <ConnectInstagramModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        onConnected={handleChannelConnected}
      />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{notice.type !== 'error' ? notice.message : ''}</div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">{notice.type === 'error' ? notice.message : ''}</div>
      {notice.message && <div className={`toast toast--${notice.type}`} aria-hidden="true"><span className="toast__icon"><Icon name={notice.type === 'error' ? 'close' : 'check'} size={17} /></span><span>{notice.message}</span></div>}
    </div>
  );
}