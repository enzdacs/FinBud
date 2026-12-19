// Shared screen states: loading, empty, error, offline.
// Wording rules: short, say what happened, say whose side it is, give one next step.
export const load = { expenses: 'loading', budgets: 'loading', plans: 'loading', finance: 'loading' };
let lastError = null;

export const loading = () => Object.values(load).includes('loading');
export const failed = () => Object.values(load).includes('error');
export const online = () => navigator.onLine !== false;

export function setLoad(key, state, err = null) {
  load[key] = state;
  if (err) lastError = err;
  window.dispatchEvent(new Event('finbud:state'));
}
export function resetLoad() {
  Object.keys(load).forEach((k) => { load[k] = 'loading'; });
  lastError = null;
  window.dispatchEvent(new Event('finbud:state'));
}

// One sentence for what failed plus one sentence for how to fix it
export function friendly(err, what) {
  const text = `${(err && err.code) || ''} ${(err && err.message) || ''}`.toLowerCase();
  let fix = 'This is on our side. Try again in a moment.';
  if (!online() || /unavailable|network|offline/.test(text)) fix = 'You are offline. Reconnect and try again.';
  else if (text.includes('permission-denied')) fix = 'Access was denied. Sign out and back in. If it continues, tell the app owner.';
  else if (/unauthenticated|token-expired|requires-recent-login/.test(text)) fix = 'Your session ended. Sign in again. Your saved data is safe.';
  else if (/resource-exhausted|quota/.test(text)) fix = 'A usage limit was reached. Try again later.';
  return `${what}. ${fix}`;
}

// Blocks actions that need internet while offline
export function requireOnline(toast, what) {
  if (online()) return true;
  toast(`${what} needs internet. Reconnect and try again.`, 'error');
  return false;
}

const SVG = {
  empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 12l9 4 9-4M3 17l9 4 9-4"/></svg>',
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg>'
};

export const skelCards = (n = 4) => Array.from({ length: n }, () => '<div class="skel-card"><i></i><i></i></div>').join('');
export const skelRows = (n = 3) => Array.from({ length: n }, () => '<div class="skel-row"><span class="skel-box"></span><span class="skel-lines"><i></i><i></i></span><span class="skel-amt"></span></div>').join('');

// Empty state: why it is empty, then one next step. go is a key from the GO table below.
export function emptyHtml({ title, text, go, label }) {
  return `<div class="state-card"><div class="state-ico">${SVG.empty}</div><h4>${title}</h4><p>${text}</p>${go ? `<button type="button" class="state-btn" data-go="${go}">${label}</button>` : ''}</div>`;
}

// Error state for data that could not load
export function errorHtml(what) {
  return `<div class="state-card error"><div class="state-ico">${SVG.error}</div><h4>${what} did not load</h4><p>${friendly(lastError, 'Nothing was lost')}</p><button type="button" class="state-btn" data-retry>Try again</button></div>`;
}

const GO = { addExpense: '#logAddExpense', newBudget: '#logNewBudget', addAccount: '[data-add="account"]', addIncome: '[data-add="income"]', addBill: '[data-add="bill"]' };

export function initStatus(toast) {
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go && GO[go.dataset.go]) { const t = document.querySelector(GO[go.dataset.go]); if (t) t.click(); return; }
    if (e.target.closest('[data-retry]')) window.dispatchEvent(new Event('finbud:retry'));
  });
  const banner = document.createElement('div');
  banner.className = 'net-banner';
  banner.setAttribute('role', 'status');
  banner.hidden = true;
  banner.textContent = 'You are offline. Saved screens stay visible. Saving, sign in, maps, translation and price checks need internet.';
  document.body.appendChild(banner);
  const sync = () => { banner.hidden = online(); };
  window.addEventListener('offline', sync);
  window.addEventListener('online', () => { sync(); toast('Back online. Everything works again.', 'success'); window.dispatchEvent(new Event('finbud:retry')); });
  sync();
}
