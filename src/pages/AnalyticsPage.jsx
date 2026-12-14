import Icon from '../components/Icon.jsx';
import MetricCard from '../components/MetricCard.jsx';
import { formatDate, formatNumber } from '../lib/format.js';

function findMetric(posts, type) {
  const found = posts?.find((item) => item.metrics?.some((m) => (m.type === type || (m.type === 'likes' && type === 'reactions'))));
  if (found) {
    const metric = found.metrics?.find((m) => m.type === type || (m.type === 'likes' && type === 'reactions')) || null;
    return metric && Number.isFinite(Number(metric.value)) ? Number(metric.value) : null;
  }
  return null;
}

export default function AnalyticsPage({ posts = [], channels = [], localDrafts = [], aggregateMetrics = [], metricsWarning = '', onSync, isSyncing = false }) {
  const sentPosts = posts.filter((post) => ['sent', 'published'].includes(String(post.status || '').toLowerCase()));
  const reactions = findMetric(posts, 'reactions');
  const reach = findMetric(posts, 'reach');
  const postCount = sentPosts.length;

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">Local analytics</p><h1 id="page-title" tabIndex="-1">Post analytics</h1><p className="page-subtitle">Workspace totals only. Platform reach, reactions, and delivery are not synchronized.</p></div>
      </section>

      {!posts || posts.length === 0 ? (
        <div className="notice notice--warning" role="status">
          <Icon name="chart" size={18} />
          <div><strong>No posts to analyze</strong><p>Save a draft or reminder to see your workspace totals.</p></div>
        </div>
      ) : (
        <section className="metrics-grid" aria-label="Post metrics">
          <MetricCard
            label="Publication tracking"
            value="Unavailable"
            detail="Publish and check delivery on the platform"
            icon="calendar"
          />
          <MetricCard
            label="Local reactions"
            value={reactions === null ? '—' : formatNumber(reactions)}
            detail={reactions === null ? 'Saved posts have no reaction counts' : 'Reported metric'}
            icon="spark"
            accent
          />
          <MetricCard
            label="Queue status"
            value={posts.length > 0 ? formatNumber(posts.length) : '0'}
            detail={`${posts.length} items saved locally`}
            icon="clock"
          />
          <MetricCard
            label="Drafts saved"
            value={formatNumber(localDrafts?.length || 0)}
            detail="Local drafts ready to publish"
            icon="pencil"
          />
        </section>
      )}

      {sentPosts.length > 0 && (
        <section className="panel panel--posts">
          <div className="panel__heading">
            <div><p className="eyebrow">Your posts</p><h2 id="post-table-heading">Saved posts</h2></div>
          </div>
          <div className="table-scroll" role="region" aria-label="Saved posts">
            <table>
              <caption className="visually-hidden">Your saved posts and drafts</caption>
              <thead>
                <tr>
                  <th scope="col">Text</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                  <th scope="col">Image</th>
                </tr>
              </thead>
              <tbody>
                {posts.slice(0, 10).map((post) => (
                  <tr key={post.id}>
                    <th scope="row">{String(post.text || '').slice(0, 50)}{String(post.text || '').length > 50 ? '…' : ''}</th>
                    <td>{post.status || 'Draft'}</td>
                    <td>{formatDate(post.createdAt, { time: false })}</td>
                    <td>{post.hasImage || post.imageUrl ? <><Icon name="image" size={12} /> attached</> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
