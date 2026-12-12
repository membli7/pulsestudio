import { isIP } from 'node:net';

function ip(value) {
  if (typeof value !== 'string' || !isIP(value)) return null;
  if (value.startsWith('::ffff:') && isIP(value.slice(7)) === 4) return value.slice(7);
  return isIP(value) === 6 ? new URL(`http://[${value}]/`).hostname.slice(1, -1) : value;
}

export function hostingConfig(env = process.env) {
  const bindHost = env.POPPY_HOST || '127.0.0.1';
  if (!ip(bindHost)) throw new Error('POPPY_HOST must be a literal IP address.');
  if (!env.POPPY_PUBLIC_ORIGIN) {
    if (!['127.0.0.1', '::1'].includes(bindHost) || env.POPPY_TRUSTED_PROXIES) {
      throw new Error('Public binding/proxy trust requires POPPY_PUBLIC_ORIGIN.');
    }
    return { origin: null, bindHost, trustedProxies: [] };
  }
  let url;
  try { url = new URL(env.POPPY_PUBLIC_ORIGIN); } catch { throw new Error('Invalid POPPY_PUBLIC_ORIGIN.'); }
  if (url.protocol !== 'https:' || url.username || url.password ||
      ![url.origin, `${url.origin}/`].includes(env.POPPY_PUBLIC_ORIGIN) || url.hostname.includes('*')) {
    throw new Error('POPPY_PUBLIC_ORIGIN must be one exact HTTPS origin without credentials, path, query or fragment.');
  }
  const trustedProxies = (env.POPPY_TRUSTED_PROXIES || '').split(',').map(value => ip(value.trim()));
  if (trustedProxies.some(value => !value)) throw new Error('Set POPPY_TRUSTED_PROXIES to exact proxy IP addresses (no wildcard or CIDR).');
  if (env.POPPY_PUBLISHING_MODE !== 'companion') throw new Error('Hosted use requires POPPY_PUBLISHING_MODE=companion.');
  if ((env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_SECRET) &&
      (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || env.GOOGLE_REDIRECT_URI !== `${url.origin}/api/auth/google/callback`)) {
    throw new Error('Hosted Google sign-in requires both credentials and the public origin /api/auth/google/callback redirect.');
  }
  return { origin: url.origin, publicHost: url.host, bindHost, trustedProxies };
}

function reject(message, statusCode = 403) {
  throw Object.assign(new Error(message), { statusCode });
}

// One TLS-terminating proxy. It must overwrite Host, X-Forwarded-Proto and
// X-Forwarded-For, not append a client-controlled chain. Never trust hop counts.
export function requestContext(incoming, config) {
  const peer = ip(incoming.socket.remoteAddress);
  const target = incoming.url || '/';
  if (!target.startsWith('/') || target.startsWith('//') || /[\\#\r\n]/.test(target)) reject('Invalid request target.', 400);
  const host = incoming.headers.host;
  if (typeof host !== 'string') reject('Host is required.', 400);
  if (config.origin) {
    if (!peer || !config.trustedProxies.includes(peer)) reject('A trusted HTTPS proxy is required.');
    if (host.toLowerCase() !== config.publicHost || incoming.headers['x-forwarded-proto'] !== 'https') reject('Public HTTPS origin required.');
    const clientAddress = ip(incoming.headers['x-forwarded-for']);
    if (!clientAddress) reject('The proxy must supply one client IP address.', 400);
    return { url: config.origin + target, clientAddress };
  }
  let url;
  try { url = new URL(`http://${host}${target}`); } catch { reject('Invalid Host.', 400); }
  if (url.username || url.password || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.host !== host.toLowerCase()) reject('Local access only.');
  return { url: url.href, clientAddress: peer || 'unknown' };
}

export function validateApiRequest(request, config) {
  const url = new URL(request.url);
  if (config.origin ? url.origin !== config.origin : !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    reject(config.origin ? 'Public HTTPS origin required.' : 'Local access only.');
  }
  const allowed = config.origin ? new Set([config.origin]) : new Set([url.origin, 'http://127.0.0.1:5173', 'http://localhost:5173']);
  const origin = request.headers.get('origin');
  if (origin !== null && !allowed.has(origin)) reject('Origin not allowed.');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    if (request.headers.get('sec-fetch-site') === 'cross-site') reject('Cross-site request rejected.');
    if (config.origin && !origin) {
      let refererOrigin;
      try { refererOrigin = new URL(request.headers.get('referer')).origin; } catch { /* Fail closed. */ }
      if (refererOrigin !== config.origin) reject('A same-origin Origin or Referer is required.');
    }
  }
}
