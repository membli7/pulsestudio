import { lazy, Suspense, useEffect, useState } from 'react';
import { authApi, requestJson } from '../lib/api.js';
const App = lazy(() => import('../App.jsx'));
import { PublishingContext } from '../lib/publishingContext.js';

export default function AuthGate() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('login');
  const [google, setGoogle] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const register = mode === 'register';
  const recover = mode === 'recover';

  useEffect(() => {
    authApi.me().then(r => setUser(r.user)).catch(e => {
      if (e.status !== 401) setError(e.message);
    }).finally(() => setLoading(false));
    authApi.config().then(r => setGoogle(r.google)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const check = () => authApi.me().then(result => {
      if (active && result.user.id !== user.id) signedOut('Workspace changed. Sign in again.');
    }).catch(error => {
      if (active && (error.status === 401 || error.code === 'workspace_changed'))
        signedOut('Your session changed. Sign in again.');
    });
    window.addEventListener('focus', check);
    return () => { active = false; window.removeEventListener('focus', check); };
  }, [user]);

  function switchMode(next, message = '') {
    setMode(next);
    setError('');
    setNotice(message);
  }
  function signedOut(warning) {
    setUser(null);
    switchMode('login', warning || 'Signed out of Poppy.');
  }
  async function logout() {
    try { signedOut((await authApi.logout()).warning); }
    catch (e) { setError(e.message); }
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (recover) {
        if (data.password !== data.confirm) throw new Error('The new passwords do not match.');
        delete data.confirm;
        const result = await requestJson('/api/auth/recover', { method: 'POST', body: JSON.stringify(data) });
        switchMode('login', 'Password reset. Sign in and save a new recovery code in Settings. ' + (result.warning || ''));
      } else {
        setUser((await authApi.login(data, register)).user);
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (loading) return <main className="auth-shell"><p role="status">Opening your workspace…</p></main>;
  if (user) return <PublishingContext.Provider value={user.publishingMode || 'local-browser'}>
    <Suspense fallback={<main className="auth-shell"><p role="status">Opening your workspace...</p></main>}>
      <App key={user.id} user={user} onLogout={logout} onSignedOut={signedOut}/>
    </Suspense>
    {error && <p className="toast toast--error" role="alert">{error}</p>}
  </PublishingContext.Provider>;
  return <main className="auth-shell">
    <section className="auth-card">
      <div className="auth-brand">Poppy<span>Social Studio</span></div>
      <p className="eyebrow">A calmer way to create</p>
      <h1>{recover ? 'Reset password' : register ? 'Create your workspace' : 'Welcome back'}</h1>
      <p>{recover ? 'Use the single-use code you saved in Settings. Resetting signs you out on all devices. Google users can recover access through Google.' : 'Plan your content. Keep your accounts close. Work at your own pace.'}</p>
      {notice && <p role="status">{notice}</p>}
      <form key={mode} onSubmit={submit} className="auth-form">
        <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254}/></label>
        {recover && <label>Recovery code<input name="code" type="password" autoComplete="off" required maxLength={64}/></label>}
        <label>{recover ? 'New password' : 'Password'}<input name="password" type="password" autoComplete={register || recover ? 'new-password' : 'current-password'} required minLength={12} maxLength={256}/></label>
        {recover && <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256}/></label>}
        <small>Use at least 12 characters. {register && 'After signup, save a recovery code in Settings. Poppy does not send reset emails.'}</small>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="button button--primary" disabled={busy}>{busy ? 'Please wait…' : recover ? 'Reset password' : register ? 'Create account' : 'Sign in'}</button>
      </form>
      {google && !recover && <a className="button button--quiet" href="/api/auth/google/start">Continue with Google</a>}
      <div className="action-row">
        <button className="text-button" disabled={busy} onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button>
        {mode === 'login' && <button className="text-button" disabled={busy} onClick={() => switchMode('recover')}>Forgot password?</button>}
      </div>
    </section>
    <aside className="auth-story"><span>YOUR IDEAS, IN ONE PLACE</span><h2>Make room<br/>for your next<br/><em>great idea.</em></h2><p>A workspace for drafts, photos, account shortcuts, and publishing reminders.</p></aside>
  </main>;
}
