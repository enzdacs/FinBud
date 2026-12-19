// Screen transitions for landing, sign in and the app: a short fade and slide.
// Honors the "reduce motion" setting. This module has no Firebase imports.
// "full" and "reduced" are the user's own choice (Settings > Display); otherwise the device setting decides.
export function reduced() {
  const choice = document.documentElement.dataset.motion;
  if (choice === 'full') return false;
  if (choice === 'reduced') return true;
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function setMotion(value) {
  if (value === 'full' || value === 'reduced') document.documentElement.dataset.motion = value;
  else delete document.documentElement.dataset.motion;
  try { value === 'full' || value === 'reduced' ? localStorage.setItem('finbud_motion', value) : localStorage.removeItem('finbud_motion'); } catch (e) { /* storage unavailable */ }
}

const visible = (el) => !el.hidden && getComputedStyle(el).display !== 'none';

// Shows an element with an entrance animation (skipped when it is already on screen).
export function enter(el, display) {
  const wasVisible = visible(el) && !el.classList.contains('screen-out');
  if (display) el.style.display = display;
  el.hidden = false;
  el.classList.remove('screen-out');
  if (wasVisible || reduced()) return;
  el.classList.add('screen-in');
  el.addEventListener('animationend', () => el.classList.remove('screen-in'), { once: true });
}

// Fades an element out, then calls done (immediately when it is not visible).
export function leave(el, done) {
  if (!el || !visible(el) || reduced()) { if (done) done(); return; }
  el.classList.add('screen-out');
  setTimeout(() => { el.classList.remove('screen-out'); if (done) done(); }, 230);
}
