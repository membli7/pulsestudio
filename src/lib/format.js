const metricAliases = {
  likes: 'reactions',
  favorites: 'reactions',
  replies: 'comments',
  retweets: 'reposts',
  reblogs: 'reposts',
};

export function getMetric(post, type) {
  const wanted = metricAliases[type] || type;
  const item = Array.isArray(post?.metrics)
    ? post.metrics.find((metric) => (metricAliases[metric.type] || metric.type) === wanted)
    : null;
  return item && Number.isFinite(Number(item.value)) ? Number(item.value) : null;
}

export function getInteractions(post) {
  const reported = ['reactions', 'comments', 'reposts', 'shares', 'saves']
    .map((type) => getMetric(post, type))
    .filter((value) => value !== null);
  return reported.length ? reported.reduce((total, value) => total + value, 0) : null;
}

export function formatNumber(value, options = {}) {
  if (!Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0, ...options }).format(Number(value));
}

export function formatDate(value, options = {}) {
  if (!value) return 'Not scheduled';
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    dateStyle: 'medium',
    timeStyle: options.time === false ? undefined : 'short',
  }).format(date);
}

export function formatRelative(value) {
  if (!value) return 'No update time';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Update time unavailable';
  const hours = Math.max(0, Math.round((Date.now() - date.getTime()) / 3_600_000));
  if (hours < 1) return 'Updated less than an hour ago';
  if (hours < 24) return `Updated ${hours}h ago`;
  const days = Math.round(hours / 24);
  return `Updated ${days}d ago`;
}

export function platformLabel(service) {
  if (!service) return 'Platform';
  const value = String(service).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
  return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function postStatus(post) {
  const status = String(post?.status || '').toLowerCase();
  if (['scheduled', 'queued'].includes(status)) return 'Scheduled';
  if (status === 'sent' || status === 'published') return 'Published';
  if (status === 'draft') return 'Draft';
  if (status === 'error' || status === 'failed') return 'Needs attention';
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unconfirmed';
}

export function isUpcoming(post) {
  const status = String(post?.status || '').toLowerCase();
  return ['scheduled', 'queued', 'draft'].includes(status);
}

export function localDateTimeToNairobiIso(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function nowPlusOneDayNairobiInput() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}