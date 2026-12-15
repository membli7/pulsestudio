// Updated imports
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { companion } from './lib/companion.js';
import Icon from './components/Icon.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import ComposerPage from './pages/ComposerPage.jsx';
import IdeasPage from './pages/IdeasPage.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import DevicePrivacy, { enabled } from './components/DevicePrivacy.jsx';
import AccountSecurity from './components/AccountSecurity.jsx';
import BrowserInbox from './pages/BrowserInbox.jsx';
const PhotoEditorPage = lazy(() => import('./pages/PhotoEditorPage.jsx'));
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

export default function App({ user, onLogout, onSignedOut }) {
  useEffect(() => {
    const reload = () => postsApi.list().then(result => setLocalDrafts(result.posts || [])).catch(() => {
      setNotice({ type: 'error', message: 'Could not refresh the calendar. Reload to synchronize reminders.' });
    });
    window.addEventListener('poppy:posts-changed', reload);
    return () => window.removeEventListener('poppy:posts-changed', reload);
  }, []);
  const [activePage, setActivePage] = useState(location.hash === '#calendar' ? 'calendar' : 'dashboard');
  const [localDrafts, setLocalDrafts] = useState([]);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const changed = () => refresh(n => n + 1);
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  const [alarmsReady, setAlarmsReady] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    if (!enabled(user.id, 'reminders')) { setAlarmsReady(false); return; }
    const times = localDrafts.filter(post => post.status === 'scheduled').map(post => Date.parse(post.dueAt));
    let active = true;
    companion('schedule', { owner: user.id, times })
      .then(() => { if (active) setAlarmsReady(true); })
      .catch(() => { if (active) setAlarmsReady(false); });
    return () => { active = false; };
  }, [loaded, localDrafts, user.id, revision]);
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
      message: `Added ${newChannel.name || newChannel.handle}. Open the platform to sign in and manage this account.`,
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
      setLoaded(true);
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
  const [menuOpen, setMenuOpen] = useState(false);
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
        dueAt: seed.dueAt, platform: seed.platform, createdAt: seed.createdAt,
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

  function saveLocalDraft(draft) { return submitPost({ ...draft, status: 'draft', dueAt: null }); }

  async function submitPost(input) {
    const id = input.id || makeId('post');
    const isScheduled = input.status === 'scheduled' && input.dueAt;
    const postRecord = {
      id,
      title: input.title || input.text?.slice(0, 72) || 'Untitled',
      text: input.text || '',
      imageUrl: input.imageUrl || '',
      platform: input.platform || input.channelId || 'x',
      channelId: input.channelId || input.platform || 'x',
      status: isScheduled ? 'scheduled' : 'draft',
      dueAt: input.dueAt || null,
      createdAt: input.createdAt || new Date().toISOString(),
      isLocalDraft: true,
    };

    // Save to server SQLite so scheduler can monitor it
    try {
      const result = input.id ? await postsApi.update(input.id, postRecord) : await postsApi.create(postRecord);
      Object.assign(postRecord, result.post);
    } catch (e) {
      setNotice({ type: 'error', message: e.message });
      return false;
    }

    const updated = input.id
      ? localDrafts.map((item) => (item.id === input.id ? postRecord : item))
      : [postRecord, ...localDrafts];

    setLocalDrafts(updated);
    setEditingPost(null);
    setNotice({
      type: 'success',
      message: isScheduled
        ? `Post scheduled for ${formatDate(input.dueAt)}. Open Poppy to review and publish when due.`
        : 'Post saved to drafts.',
    });
    setActivePage('calendar');
    return true;
  }

  async function createIdea(input) {
    if (!input.text?.trim()) return false;
    try {
      const { idea } = await ideasApi.create(input);
      setLocalIdeas(current => [idea, ...current]);
      setNotice({ type: 'success', message: 'Idea saved.' });
      return true;
    } catch (error) { setNotice({ type: 'error', message: error.message }); return false; }
  }

  async function editPost(post) {
    try {
      const source = post.hasImage ? (await postsApi.get(post.id)).post : post;
      if (['published', 'sent'].includes(source.status)) {
        startCompose({ text: source.text, imageUrl: source.imageUrl, channelId: source.channelId, platform: source.platform });
        return;
      }
      startCompose(source);
    } catch (error) {
      setNotice({ type: 'error', message: error.message });
    }
  }

  async function deletePost(post) {
    if (!post?.id) return;
    const local = post.isLocalDraft || localDrafts.some((item) => item.id === post.id);
    const itemText = String(post.text || 'this item').replace(/\s+/g, ' ').slice(0, 110);
    const confirmation = 'Delete this item from your Poppy workspace? This cannot be undone. It will not remove a post from a social platform.\n\n"' + itemText + '"';
    if (!window.confirm(confirmation)) return;
    if (local) {
      const updated = localDrafts.filter((item) => item.id !== post.id);
      try { await postsApi.delete(post.id); } catch (error) { setNotice({ type: 'error', message: error.message }); return; }
      setLocalDrafts(updated);
      setNotice({ type: 'success', message: 'Item deleted from your Poppy workspace.' });
    }
    window.requestAnimationFrame(() => document.getElementById('page-title')?.focus());
  }

  useEffect(() => {
    if (!notice.message || notice.type === 'error') return;
    const timer = setTimeout(() => setNotice({ type: '', message: '' }), 5500);
    return () => clearTimeout(timer);
  }, [notice]);

  function setPage(page) {
    setMenuOpen(false);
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
        return <CalendarPage alarmsReady={alarmsReady} posts={localDrafts} localDrafts={[]} channels={channels} onCompose={() => startCompose()} onConnect={() => setPage('settings')} onEdit={editPost} onDelete={deletePost} isConnected={channels.length > 0} />;
      case 'compose':
        return (
          <ComposerPage userId={user.id}
            key={editingPost?.id || `new-${starterText.slice(0, 12)}`}
            channels={channels}
            isConnected={channels.length > 0}
            editingPost={editingPost}
            initialText={starterText}
            initialImage={starterImage}
            onOpenEditor={() => setPage('editor')}
            onSubmitPost={submitPost}
            onSaveDraft={saveLocalDraft}
            onCancel={() => setPage('calendar')}
            onOpenConnectInstagram={() => setIsConnectModalOpen(true)}
          />
        );
      case 'editor':
        return <Suspense fallback={<p role="status">Opening photo editor…</p>}>
          <PhotoEditorPage userId={user.id} onCompose={(seed) => startCompose(seed)} onSaveToDrafts={saveLocalDraft} />
        </Suspense>;
      case 'ideas':
        return <IdeasPage ideas={[]} localIdeas={localIdeas} isConnected={channels.length > 0} onCreateIdea={createIdea} onCompose={(seed) => startCompose(seed)} />;
      case 'analytics':
        return <AnalyticsPage localDrafts={localDrafts.filter(post => post.status === "draft")} posts={localDrafts} channelCount={channels.length} aggregateMetrics={[]} metricsWarning="" onSync={() => {}} isSyncing={false} />;
      case 'inbox':
        return <BrowserInbox channels={channels} />;
      case 'settings':
        return (
          <div className="page-stack"><SettingsPage
            channels={channels}
            onOpenConnectInstagram={() => setIsConnectModalOpen(true)}
            onDisconnectChannel={handleDisconnectChannel}
            onNavigate={(p) => setPage(p)}
          />
          <DevicePrivacy owner={user.id} refresh={() => refresh(n => n + 1)} />
          <AccountSecurity user={user} onSignedOut={onSignedOut} /></div>
        );
      case 'dashboard':
      case 'overview':
      default:
        return (
          <DashboardPage
            channels={channels}
            posts={localDrafts}
            ideas={[]}
            localDrafts={localDrafts.filter(post => post.status === "draft")}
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
            localDraftCount={localDrafts.filter(post => post.status === "draft").length}
          />
        );
    }
  }

  const today = new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());

  return (
    <div className="app-shell" data-poppy-owner={user.id}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Poppy workspace">
        <div className="sidebar__brand"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="29" height="29" fill="currentColor">{[0,90,180,270].map(angle => <rect key={angle} x="4" y="3" width="11" height="12" rx="5" transform={'rotate('+angle+' 16 16)'} />)}</svg></span><span><strong>Poppy</strong><small>Social Studio</small></span></div>
        <div className="sidebar__label">WORKSPACE</div>
        <button className="workspace-menu" type="button" aria-controls="workspace-links" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>
          <Icon name={menuOpen ? 'close' : 'grid'} size={16} />{menuOpen ? 'Close' : 'Menu'}
        </button>
        <nav id="workspace-links" className={menuOpen ? 'sidebar__nav is-open' : 'sidebar__nav'} aria-label="Primary navigation">
          {NAV_ITEMS.filter((item) => item.id !== 'compose').map((item) => (
            <button id={`nav-${item.id}`} key={item.id} type="button" className={`nav-item${activePage === item.id ? ' nav-item--active' : ''}`} aria-current={activePage === item.id ? 'page' : undefined} onClick={() => setPage(item.id)}>
              <Icon name={item.icon} size={19} /><span>{item.label}</span>{item.id === 'inbox' && <span className="nav-beta nav-beta--active">Manual</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <div className={`connection-mini connection-mini--local`}>
            <span className="status-dot" aria-hidden="true" />
            <div><strong>{user.publishingMode === 'companion' ? 'Browser companion' : 'Local browser'}</strong><small>Review before publishing</small></div>
          </div>
          <div className="sidebar__user"><span className="user-avatar">{user.email.slice(0,1).toUpperCase()}</span><span><strong>{user.email}</strong><small>{user.publishingMode === 'companion' ? 'Your workspace' : 'Local on this computer'}</small></span></div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar__context"><span className="topbar__breadcrumb">Poppy <span aria-hidden="true">/</span> {PAGE_TITLES[activePage]}</span><span className="topbar__date">{today} · Africa/Nairobi</span></div>
          <div className="topbar__actions"><button type="button" className="button button--quiet button--small" onClick={onLogout}>Sign out</button>
            {channels.length > 0 ? (
              <button
                type="button"
                className="button button--quiet button--small topbar__account"
                onClick={() => setIsConnectModalOpen(true)}
                title="Browser-assisted account"
              >
                <span className="topbar__account-dot" aria-hidden="true" />
                <strong>{channels[0].name || channels[0].handle}</strong>
              </button>
            ) : (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => setIsConnectModalOpen(true)}
              >
                <Icon name="image" size={15} />
                <span>Add account</span>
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
        key={String(isConnectModalOpen)}
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        onConnected={handleChannelConnected}
      />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{notice.type !== 'error' ? notice.message : ''}</div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">{notice.type === 'error' ? notice.message : ''}</div>
      {notice.message && <div className={`toast toast--${notice.type}`}><span aria-hidden="true" className="toast__icon"><Icon name={notice.type === 'error' ? 'close' : 'check'} size={17} /></span><span aria-hidden="true">{notice.message}</span><button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => setNotice({ type: '', message: '' })}><Icon name="close" size={16} /></button></div>}
    </div>
  );
}
