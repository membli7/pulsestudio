import { useEffect, useState } from 'react';
import { jobsApi } from '../lib/api.js';
import { formatDate } from '../lib/format.js';

export default function PublishingHistory() {
  const [jobs,setJobs] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  async function refresh() {
    try { setJobs((await jobsApi.list()).jobs); setError(''); }
    catch (error) { setError(error.message); }
  }
  useEffect(() => { refresh(); }, []);
  async function resolve(job,outcome) {
    const note = window.prompt(`Check ${job.account_label} on ${job.platform} first. What evidence confirms this post was ${outcome === 'published' ? 'published' : 'not published'}?`);
    if (!note) return;
    setBusy(true);
    try { await jobsApi.resolve(job.id,{ outcome,note }); await refresh(); window.dispatchEvent(new Event('poppy:posts-changed')); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  return <section className="panel" aria-label="Publishing history">
    <div className="panel__heading"><h2>Publishing history</h2><button className="button button--quiet" type="button" onClick={refresh}>Refresh history</button></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!jobs.length && <p>No publishing attempts yet. Preparing a post saves its snapshot here.</p>}
    {jobs.map(job => <article key={job.id} className="browser-account">
      <p><strong>{job.account_label}</strong> Â· {job.platform} Â· <strong>{job.status.replaceAll('_',' ')}</strong></p>
      <p>{job.caption}</p><p>{job.message}</p>
      <small>{formatDate(job.updated_at)} Â· {job.attempts} submit attempt(s){job.has_media ? ' Â· Attachment snapshot saved; upload reviewed manually' : ''}</small>
      {['submitted','submission_unknown'].includes(job.status) && <div className="action-row">
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => resolve(job,'published')}>I checked: published</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => resolve(job,'not_published')}>I checked: not published</button>
      </div>}
    </article>)}
  </section>;
}

