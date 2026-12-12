export function companion(action, data = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    function finish(error, value) {
      window.removeEventListener('message', receive);
      clearTimeout(timer);
      if (error) reject(new Error(error));
      else resolve(value);
    }
    function receive(event) {
      if (event.source === window && event.data?.poppyResult === id) {
        finish(event.data.error, event.data.value);
      }
    }
    const timer = setTimeout(() => finish('Load the Poppy companion in Chrome or Edge and reload this page.'), 4000);
    window.addEventListener('message', receive);
    window.postMessage({ poppyRequest: id, action, data }, location.origin);
  });
}
