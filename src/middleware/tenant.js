// Tenant resolver middleware
// Extracts tenant identifier from sub‑domain or first URL segment and stores it in res.locals.tenantId
export function tenantResolver(req, res, next) {
  // Prefer sub‑domain (e.g., tenant1.localhost)
  const host = req.headers.host || '';
  const sub = host.split('.')[0];
  // If running on localhost the sub‑domain will be "localhost" – fall back to first path segment
  const firstSegment = req.path.split('/')[1];
  const tenantId = sub !== 'localhost' && sub !== '' ? sub : (firstSegment || 'default');

  const VALID_TENANT = /^[a-zA-Z0-9_-]+$/;
  if (!VALID_TENANT.test(tenantId)) {
    return res.status(400).send('Invalid tenant identifier');
  }

  // Allowlist check – if ALLOWED_TENANTS env var is set, only those IDs are permitted.
  const allowed = process.env.ALLOWED_TENANTS;
  if (allowed) {
    const set = new Set(
      allowed.split(',').map((t) => t.trim()).filter(Boolean)
    );
    if (!set.has(tenantId)) {
      return res.status(403).send('Unknown tenant');
    }
  }

  res.locals.tenantId = tenantId;
  next();
}
