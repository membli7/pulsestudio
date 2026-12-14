import { useState } from 'react';
import { requestJson } from '../lib/api.js';

export default function AccountSecurity({ user, onSignedOut }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const action = event.nativeEvent.submitter?.value;
    if (busy || !action) return;
    const body = Object.fromEntries(new FormData(form));
    if (action === 'password' && body.password !== body.confirm) {
      setError('The new passwords do not match.');
      return;
    }
    delete body.confirm;
    setBusy(true);
    setError('');
    try {
      const result = await requestJson('/api/auth/' + action, { method: 'POST', body: JSON.stringify(body) });
      form.reset();
      if (action === 'recovery-code') setCode(result.code);
      else onSignedOut(result.warning);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel page-stack">
    <h2>Account security</h2>
    {user.passwordAccount ? <>
      <details>
        <summary>Save a recovery code</summary>
        <p>Keep this single-use code in a password manager. Anyone with the code and your email can reset your password. Generating a code replaces the previous one.</p>
        {code ? <div role="status">
          <label>Recovery code<input readOnly value={code} onFocus={e => e.target.select()} /></label>
          <button className="button button--quiet" onClick={() => setCode('')}>I saved my code</button>
        </div> : <form className="auth-form" onSubmit={submit}>
          <label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={256}/></label>
          <button className="button button--quiet" value="recovery-code" disabled={busy}>Generate recovery code</button>
        </form>}
      </details>
      <details>
        <summary>Change password</summary>
        <p>Changing your password signs you out everywhere and cancels your recovery code. Save a new code after signing back in.</p>
        <form className="auth-form" onSubmit={submit}>
          <label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={256}/></label>
          <label>New password<input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={256}/></label>
          <label>Confirm new password<input type="password" name="confirm" autoComplete="new-password" required minLength={12} maxLength={256}/></label>
          <button className="button button--primary" value="password" disabled={busy}>Change password and sign out</button>
        </form>
      </details>
    </> : <p>Manage your password and recovery through Google.</p>}
    <form onSubmit={submit}>
      <p>This ends every Poppy session, including this one. Social platforms may stay signed in.</p>
      <button className="button button--quiet" value="logout-all" disabled={busy}>Sign out on all devices</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>;
}
