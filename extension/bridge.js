if (location.origin === globalThis.POPPY_STUDIO_ORIGIN && document.querySelector('link[rel=manifest][href=\"/manifest.webmanifest\"]')) {
  // Only the extension worker can request this check. Page messages cannot supply identity.
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message.action !== 'verifySession') return;
    fetch('/api/auth/companion', {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2000),
    }).then(async response => {
      if (!response.ok) return respond(null);
      const identity = await response.json();
      respond(identity.owner === document.querySelector('[data-poppy-owner]')?.dataset.poppyOwner ? identity : null);
    }).catch(() => respond(null));
    return true;
  });
  // Clear an already visible panel immediately when the workspace unmounts.
  let owner;
  new MutationObserver(() => {
    const next = document.querySelector('[data-poppy-owner]')?.dataset.poppyOwner;
    if (next !== owner) {
      owner = next;
      chrome.runtime.sendMessage({ action: 'workspaceChanged' }).catch(() => {});
    }
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('message', async event => {
    const { poppyRequest, action, data } = event.data || {};
    if (event.source !== window || !poppyRequest || !['compose', 'schedule', 'inbox', 'fill'].includes(action)) return;
    try {
      const result = await chrome.runtime.sendMessage({ action, data });
      window.postMessage({ poppyResult: poppyRequest, ...result }, location.origin);
    } catch {
      window.postMessage({ poppyResult: poppyRequest, error: 'Reload Poppy to reconnect the companion.' }, location.origin);
    }
  });
}
