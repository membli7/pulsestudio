if (location.origin === 'http://127.0.0.1:8787' && document.querySelector('link[rel=manifest][href=\"/manifest.webmanifest\"]')) {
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
