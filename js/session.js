// Session handling: tells people why they were signed out, and signs out after 30 idle minutes.
import { auth } from './firebase.js';
import { signOut } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { confirmDialog, infoDialog } from './dialog.js';

const IDLE_MS = 30 * 60 * 1000, WARN_MS = 60 * 1000;
let timer = null, warning = false, reason = '';

export const markManualSignOut = () => { reason = 'manual'; };
export function takeReason() { const r = reason; reason = ''; return r; }

async function warn() {
  warning = true;
  const stay = await confirmDialog({
    title: 'Still there?',
    message: 'For your security you will be signed out in {s} seconds. Everything you saved is safe.',
    confirmText: 'Stay signed in', cancelText: 'Sign out now', autoCancelMs: WARN_MS
  });
  warning = false;
  if (stay) return arm();
  reason = stay === null ? 'idle' : 'manual';
  await signOut(auth).catch(() => {});
}
function arm() { clearTimeout(timer); timer = setTimeout(warn, IDLE_MS - WARN_MS); }
const touch = () => { if (!warning && timer) arm(); };

export function startIdleWatch() { ['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach((e) => window.addEventListener(e, touch, { passive: true })); arm(); }
export function stopIdleWatch() { clearTimeout(timer); timer = null; }

// Explains an unexpected sign out. Returns true when the visitor chose to sign in again.
export function explainSignOut(why) {
  if (why === 'manual') return Promise.resolve(false);
  return infoDialog(why === 'idle'
    ? { title: 'You were signed out', message: 'You were inactive for 30 minutes, so FinBud signed you out to protect your data. Everything you saved is safe.', confirmText: 'Sign in' }
    : { title: 'Your session ended', message: 'For your security you were signed out. Everything you saved is safe. Anything you were typing was not saved.', confirmText: 'Sign in' });
}
