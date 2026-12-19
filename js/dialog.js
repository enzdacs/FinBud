// Themed confirmation dialog. Replaces the browser's confirm() popup.
// Usage: if (await confirmDialog({ title, message, confirmText, danger: true })) { ... }
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

// autoCancelMs: counts down (use {s} in the message) and resolves null when time runs out.
export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false, autoCancelMs = 0 } = {}) {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'fb-dialog-backdrop';
    wrap.innerHTML = `<div class="fb-dialog" role="alertdialog" aria-modal="true" aria-labelledby="fbDlgTitle" aria-describedby="fbDlgMsg">
      <div class="fb-dialog-icon${danger ? ' danger' : ''}">${ICON}</div>
      <h3 id="fbDlgTitle"></h3><p id="fbDlgMsg"></p>
      <div class="fb-dialog-actions">
        <button type="button" class="fb-btn ghost" data-result="0"></button>
        <button type="button" class="fb-btn ${danger ? 'danger' : 'primary'}" data-result="1"></button>
      </div></div>`;
    wrap.querySelector('#fbDlgTitle').textContent = title;
    const msg = wrap.querySelector('#fbDlgMsg');
    let left = Math.ceil(autoCancelMs / 1000), countdown = null;
    const paint = () => { msg.textContent = message.replace('{s}', left); };
    paint();
    const [cancel, ok] = wrap.querySelectorAll('.fb-btn');
    cancel.textContent = cancelText;
    ok.textContent = confirmText;

    const finish = (value) => {
      clearInterval(countdown);
      document.removeEventListener('keydown', onKey, true);
      wrap.classList.add('closing');
      setTimeout(() => { wrap.remove(); if (previous && previous.focus) previous.focus(); }, 180);
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === ok ? cancel : ok).focus();
      }
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) finish(false);
      const btn = e.target.closest('[data-result]');
      if (btn) finish(btn.dataset.result === '1');
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    if (autoCancelMs) countdown = setInterval(() => { left -= 1; if (left <= 0) finish(null); else paint(); }, 1000);
    (danger ? cancel : ok).focus();
  });
}

// A notice with one button. Resolves true when the button is pressed, false when it is dismissed.
export function infoDialog({ title, message, confirmText = 'OK' }) {
  return confirmDialog({ title, message, confirmText, cancelText: 'Close' });
}
