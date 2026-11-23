function responseError(payload, status) {
  const error = new Error(typeof payload?.error === 'string' ? payload.error : `Request failed (${status}).`);
  error.status = status;
  if (typeof payload?.code === 'string') error.code = payload.code;
  if (Number.isFinite(payload?.retryAfter)) error.retryAfter = payload.retryAfter;
  return error;
}

async function requestJson(path, options = {}) {
  const headers = new Headers(options.headers || {});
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

function getTenantId() {
  const parts = window.location.pathname.split('/').filter(Boolean);
  return parts[0] || 'default';
}

// Updated API calls to be tenant‑aware
export const postsApi = {
  list: () => requestJson(`/api/${getTenantId()}/posts`),
  create: (data) => requestJson(`/api/${getTenantId()}/posts`, { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => requestJson(`/api/${getTenantId()}/posts/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id) => requestJson(`/api/${getTenantId()}/posts/${id}`, { method: 'DELETE' }),
};

export const ideasApi = {
  list: () => requestJson(`/api/${getTenantId()}/ideas`),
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
      headers: { 'Content-Type': 'application/json' },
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
  // Existing AI functions remain unchanged
};

// Posts API
export const postsApi = {
  list: () => requestJson('/api/posts'),
  create: (data) => requestJson('/api/posts', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => requestJson(`/api/posts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id) => requestJson(`/api/posts/${id}`, { method: 'DELETE' }),
};

// Ideas API
export const ideasApi = {
  list: () => requestJson('/api/ideas'),
  create: (data) => requestJson('/api/ideas', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => requestJson(`/api/ideas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id) => requestJson(`/api/ideas/${id}`, { method: 'DELETE' }),
};

// Messages API (existing) stays same
  async image(input) {
    let response;
    try {
      response = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      throw new Error("Poppy's local server is unavailable. Start or restart the Node server, then try again.");
    }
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
  text(input) {
    return requestJson('/api/ai/text', { method: 'POST', body: JSON.stringify(input) });
  },
};

export const messagesApi = {
  list() {
    return requestJson('/api/messages');
  },
  send(input) {
    return requestJson('/api/messages', { method: 'POST', body: JSON.stringify(input) });
  },
  reply(input) {
    return requestJson('/api/messages/reply', { method: 'POST', body: JSON.stringify(input) });
  },
  check() {
    return requestJson('/api/messages/check');
  },
};