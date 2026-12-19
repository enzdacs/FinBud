// Registers the service worker on the deployed site only (not on localhost), so local testing never serves stale files.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support is optional */ }));
}
