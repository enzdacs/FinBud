// Firebase bootstrap. On Netlify the project config is served by a Netlify
// Function (/api/firebase-config) so it lives in environment variables and
// not in the repository. On localhost without Netlify (for example VS Code
// Live Server) it falls back to a git-ignored file, js/firebase-config.local.js.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

// Firebase only authorizes "localhost", so move 127.0.0.1 over to it.
if (location.hostname === '127.0.0.1') {
  location.replace(location.href.replace('127.0.0.1', 'localhost'));
  await new Promise(() => {});
}

async function loadConfig() {
  // Local development: use the git-ignored file first so no failing API request is logged.
  if (location.hostname === 'localhost') {
    try { return (await import('./firebase-config.local.js')).default; }
    catch (e) { /* no local file, try the Netlify function */ }
  }
  try {
    const res = await fetch('/api/firebase-config', { cache: 'no-store' });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    if (res.ok && isJson) {
      const cfg = await res.json();
      try { localStorage.setItem('finbud_cfg', JSON.stringify(cfg)); } catch (e) { /* storage unavailable */ }
      return cfg;
    }
  } catch (e) { /* offline or blocked: try the saved copy below */ }
  try { const saved = JSON.parse(localStorage.getItem('finbud_cfg')); if (saved && saved.apiKey) return saved; } catch (e) { /* no saved copy */ }
  throw new Error('No Firebase config found. On localhost create js/firebase-config.local.js from js/firebase-config.local.example.js, or run "netlify dev".');
}

export const app = initializeApp(await loadConfig());
export const auth = getAuth(app);
export const db = getFirestore(app);
