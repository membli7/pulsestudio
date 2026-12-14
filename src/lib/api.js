function responseError(payload, status) {
  const error = new Error(typeof payload?.error === 'string' ? payload.error : `Request failed (${status}).`);
  error.status = status;
  if (typeof payload?.code === 'string') error.code = payload.code;
  if (Number.isFinite(payload?.retryAfter)) error.retryAfter = payload.retryAfter;
  return error;
}

function workspaceHeaders(initial) {
  const headers = new Headers(initial);
  const owner = globalThis.document?.querySelector('[data-poppy-owner]')?.dataset.poppyOwner;
  if (owner) headers.set('X-Poppy-Owner', owner);
  return headers;
}

export async function requestJson(path, options = {}) {
  const headers = workspaceHeaders(options.headers);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new Error("Poppy's local server is unavailable. Start or restart the Node server, then try again.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw responseError(payload, response.status);
  if (!payload || typeof payload !== 'object') throw new Error('Poppy received an invalid response.');
  return payload;
}

function getTenantId() { return 'default'; }

// All reminders must reach the companion. Fetch media only when editing.
async function listCollection(resource) {
  const items = [];
  const params = new URLSearchParams({ limit: '100', summary: '1' });
  for (;;) {
    const page = await requestJson('/api/default/' + resource + '?' + params);
    items.push(...page[resource]);
    if (!page.next) return { [resource]: items };
    params.set('before', page.next);
  }
}

export const authApi = {
  me: () => requestJson('/api/auth/me'),
  config: () => requestJson('/api/auth/config'),
  login: (body, register = false) => requestJson(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(body) }),
  logout: () => requestJson('/api/auth/logout', { method: 'POST' }),
};

// Channels & Accounts API
export const channelsApi = {
  list: () => listCollection('channels'),
  create: (data) => requestJson(`/api/${getTenantId()}/channels`, { method: "POST", body: JSON.stringify(data) }),
  connectInstagram: (handle, simulation = false) =>
    requestJson(`/api/${getTenantId()}/channels/connect-instagram`, {
      method: 'POST',
      body: JSON.stringify({ handle, simulation }),
    }),
  verifyInstagram: (handle) =>
    requestJson(`/api/${getTenantId()}/channels/verify-instagram`, {
      method: 'POST',
      body: JSON.stringify({ handle }),
    }),
  disconnect: (id) =>
    requestJson(`/api/${getTenantId()}/channels/${id}`, {
      method: 'DELETE',
    }),
};

// Updated API calls to be tenant‑aware
export const postsApi = {
  list: () => listCollection('posts'),
  get: id => requestJson('/api/default/posts/' + encodeURIComponent(id)),
  create: (data) => requestJson(`/api/${getTenantId()}/posts`, { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => requestJson(`/api/${getTenantId()}/posts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id) => requestJson(`/api/${getTenantId()}/posts/${id}`, { method: 'DELETE' }),
  publish: (id, options = {}) => requestJson(`/api/${getTenantId()}/posts/${id}/publish`, { method: 'POST', body: JSON.stringify(options) }),
  publishNow: (data) => requestJson(`/api/${getTenantId()}/posts/publish-now`, { method: 'POST', body: JSON.stringify(data) }),
  platforms: () => requestJson(`/api/${getTenantId()}/posts/platforms`),
  interactiveLogin: (platform) => requestJson(`/api/${getTenantId()}/posts/interactive-login`, { method: 'POST', body: JSON.stringify({ platform }) }),
};

export const ideasApi = {
  list: () => listCollection('ideas'),
  create: (data) => requestJson(`/api/${getTenantId()}/ideas`, { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => requestJson(`/api/${getTenantId()}/ideas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id) => requestJson(`/api/${getTenantId()}/ideas/${id}`, { method: 'DELETE' }),
};

export const messagesApi = {
  list: () => requestJson(`/api/${getTenantId()}/messages`),
  send: (input) => requestJson(`/api/${getTenantId()}/messages`, { method: 'POST', body: JSON.stringify(input) }),
  reply: (input) => requestJson(`/api/${getTenantId()}/messages/reply`, { method: 'POST', body: JSON.stringify(input) }),
  check: () => requestJson(`/api/${getTenantId()}/messages/check`),
};

// AI routes also need tenant prefix
export const aiApi = {
  image: async (input) => {
    const response = await fetch(`/api/${getTenantId()}/ai/image`, {
      method: 'POST',
      headers: workspaceHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(input),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw responseError(payload, response.status);
    }
    const blob = await response.blob();
    if (!blob.size || !blob.type.toLowerCase().startsWith('image/')) {
      throw new Error('Pollinations did not return a usable image. Try again.');
    }
    return {
      blob,
      publicUrl: response.headers.get('X-Pollinations-Url') || '',
      seed: Number(response.headers.get('X-Pollinations-Seed')) || 0,
      width: Number(response.headers.get('X-Pollinations-Width')) || 0,
      height: Number(response.headers.get('X-Pollinations-Height')) || 0,
    };
  },
  text: (input) => requestJson(`/api/${getTenantId()}/ai/text`, { method: 'POST', body: JSON.stringify(input) }),
};

export const browserApi = {
  status: id => requestJson(`/api/default/channels/${encodeURIComponent(id)}/browser/status`),
  action: (id, action, data = {}) => requestJson(`/api/default/channels/${encodeURIComponent(id)}/browser/${action}`, { method: 'POST', body: JSON.stringify(data) }),
};

export const jobsApi = {
  list: () => requestJson('/api/default/jobs'),
  resolve: (id, input) => requestJson(`/api/default/jobs/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: JSON.stringify(input) }),
};
