const port = 18787;
process.env.POPPY_PORT = String(port);
await import('../scripts/start-local-server.mjs');

const baseUrl = `http://127.0.0.1:${port}`;
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function getJson(path) {
  const response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(35_000) });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, body };
}

try {
  await wait(100);
  const health = await getJson('/api/health');
  console.log(`HEALTH ok=${health.ok} key_configured=${Boolean(health.body?.configured)}`);
  if (health.ok && health.body?.configured) {
    const workspace = await getJson('/api/buffer/workspace');
    const organizations = Array.isArray(workspace.body?.account?.organizations) ? workspace.body.account.organizations : [];
    console.log(`WORKSPACE ok=${workspace.ok} organizations=${organizations.length} code=${workspace.body?.code || 'none'}`);
    if (workspace.ok && organizations.length > 0) {
      const organizationId = encodeURIComponent(organizations[0].id);
      const snapshot = await getJson(`/api/buffer/snapshot?organizationId=${organizationId}`);
      const posts = Array.isArray(snapshot.body?.posts) ? snapshot.body.posts : [];
      const channels = Array.isArray(snapshot.body?.channels) ? snapshot.body.channels : [];
      const postsWithReactions = posts.filter((post) => Array.isArray(post.metrics) && post.metrics.some((metric) => metric.type === 'reactions'));
      const postMetricTypes = [...new Set(posts.flatMap((post) => Array.isArray(post.metrics) ? post.metrics.map((metric) => metric.type) : []))].sort();
      console.log(`SNAPSHOT ok=${snapshot.ok} channels=${channels.length} posts=${posts.length} posts_with_reactions=${postsWithReactions.length} metric_types=${postMetricTypes.join(',')} code=${snapshot.body?.code || 'none'}`);

      const end = new Date();
      end.setUTCHours(23, 59, 59, 999);
      const start = new Date(end);
      start.setUTCDate(start.getUTCDate() - 29);
      start.setUTCHours(0, 0, 0, 0);
      const metricsPath = `/api/buffer/metrics?organizationId=${organizationId}&startDateTime=${encodeURIComponent(start.toISOString())}&endDateTime=${encodeURIComponent(end.toISOString())}`;
      const metrics = await getJson(metricsPath);
      const metricTypes = Array.isArray(metrics.body?.metrics) ? [...new Set(metrics.body.metrics.map((metric) => metric.type))].sort() : [];
      console.log(`AGGREGATE ok=${metrics.ok} metric_types=${metricTypes.join(',')} code=${metrics.body?.code || 'none'}`);
    }
  }
} catch (error) {
  console.log(`READONLY_SMOKE_FAILED ${error instanceof Error ? error.name : 'unknown'}`);
}

await wait(100);
process.exit(0);
