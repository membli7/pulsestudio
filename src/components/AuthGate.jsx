import { useEffect, useState } from 'react';
import { authApi } from '../lib/api.js';
import App from '../App.jsx';
import { PublishingContext } from '../lib/publishingContext.js';
export default function AuthGate() {
  const [user,setUser]=useState(null), [loading,setLoading]=useState(true), [register,setRegister]=useState(false), [google,setGoogle]=useState(false), [error,setError]=useState(''), [busy,setBusy]=useState(false);
  useEffect(()=>{ authApi.me().then(r=>setUser(r.user)).catch(e=>{if(e.status!==401)setError(e.message)}).finally(()=>setLoading(false)); authApi.config().then(r=>setGoogle(r.google)).catch(()=>{}); },[]);
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); const data=Object.fromEntries(new FormData(e.currentTarget)); try {setUser((await authApi.login(data,register)).user)} catch(e){setError(e.message)} finally{setBusy(false)} }
  if(loading)return <main className="auth-shell"><p role="status">Opening your workspace?</p></main>;
  async function logout() {
    try {
      const result = await authApi.logout();
      setUser(null);
      setRegister(false);
      setError(result.warning || '');
    } catch (e) {
      setError(e.message);
    }
  }
  if(user)return <PublishingContext.Provider value={user.publishingMode || 'local-browser'}><App key={user.id} user={user} onLogout={logout}/>{error&&<p className="toast toast--error" role="alert">{error}</p>}</PublishingContext.Provider>;
  return <main className="auth-shell"><section className="auth-card"><div className="auth-brand">Poppy<span>Social Studio</span></div><p className="eyebrow">A calmer way to create</p><h1>{register?'Create your workspace':'Welcome back'}</h1><p>Plan your content. Keep your accounts close. Work at your own pace.</p><form onSubmit={submit} className="auth-form"><label>Email<input name="email" type="email" autoComplete="username" required maxLength={254}/></label><label>Password<input name="password" type="password" autoComplete={register?'new-password':'current-password'} required minLength={12} maxLength={256}/></label><small>Use at least 12 characters. This account stays on this computer.</small>{error&&<p role="alert" className="form-error">{error}</p>}<button className="button button--primary" disabled={busy}>{busy?'Please wait?':register?'Create account':'Sign in'}</button></form>{google?<a className="button button--quiet" href="/api/auth/google/start">Continue with Google</a>:<p className="field-hint">Google sign-in is available after the workspace owner configures Google OAuth.</p>}<button className="text-button" onClick={()=>{setRegister(!register);setError('')}}>{register?'Already have an account? Sign in':'New here? Create an account'}</button></section><aside className="auth-story"><span>YOUR IDEAS, IN ONE PLACE</span><h2>Make room<br/>for your next<br/><em>great idea.</em></h2><p>A local workspace for drafts, photos, account shortcuts, and publishing reminders. No social API subscription required for browser-assisted work.</p></aside></main>;
}
