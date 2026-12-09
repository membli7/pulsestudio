import { useEffect, useState } from 'react';
import { jobsApi } from '../lib/api.js';
import { formatDate } from '../lib/format.js';

export default function PublishingHistory() {
  const [jobs,setJobs] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [limit,setLimit] = useState(5);
  async function refresh() {
    setLoading(true);
    try { setJobs((await jobsApi.list()).jobs); setError(''); }
    catch (error) { setError(error.message); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    refresh();
    window.addEventListener('poppy:posts-changed', refresh);
    return () => window.removeEventListener('poppy:posts-changed', refresh);
  }, []);
  async function resolve(job,outcome) {
    const note = window.prompt(`Check ${job.account_label} on ${job.platform} first. What evidence confirms this post was ${outcome === 'published' ? 'published' : 'not published'}?`);
    if (!note) return;
    setBusy(true);
    try { await jobsApi.resolve(job.id,{ outcome,note }); window.dispatchEvent(new Event('poppy:posts-changed')); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  return <section className="panel" aria-label="Publishing history">
    <div className="panel__heading"><h2>Publishing history</h2><button className="button button--quiet" type="button" disabled={loading} onClick={refresh}>{loading ? 'Refreshing history…' : 'Refresh history'}</button></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!loading && !error && !jobs.length && <p>No publishing attempts yet. Preparing a post saves its snapshot here.</p>}
    {[...jobs].sort((a,b) => Number(['submitted','submission_unknown'].includes(b.status)) - Number(['submitted','submission_unknown'].includes(a.status))).slice(0,limit).map(job => <article key={job.id} className="browser-account">
      <p><strong>{job.account_label}</strong> Â· {job.platform} Â· <strong>{job.status.replaceAll('_',' ')}</strong></p>
      <p>{job.caption}</p><p>{job.message}</p>
      <small>{formatDate(job.updated_at)} Â· {job.attempts} submit attempt(s){job.has_media ? ' Â· Attachment snapshot saved; upload reviewed manually' : ''}</small>
      {['submitted','submission_unknown'].includes(job.status) && <div className="action-row">
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => resolve(job,'published')}>I checked: published</button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => resolve(job,'not_published')}>I checked: not published</button>
      </div>}
    </article>)}
    {jobs.length > limit && <button type="button" className="button button--quiet" onClick={() => setLimit(value => value + 5)}>Show more history ({jobs.length - limit} remaining)</button>}
  </section>;
}

