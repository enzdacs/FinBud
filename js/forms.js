// Inline form validation: flags the exact field, says what is wrong and how to fix it.
const clean = (s) => String(s).replace(/\([^)]*\)/g, '').replace(/[:*]/g, '').replace(/\s+/g, ' ').trim();

function labelOf(el) {
  const l = el.id && document.querySelector(`label[for="${el.id}"]`);
  return clean(l ? l.textContent : el.getAttribute('aria-label') || el.placeholder || 'This field');
}

// Words for each kind of mistake. Each says what to do next.
function messageFor(el) {
  const v = el.validity, name = labelOf(el), low = name.toLowerCase();
  if (v.valueMissing) return el.type === 'checkbox' ? 'Tick the box to continue.' : `${name} is required. ${el.tagName === 'SELECT' ? 'Choose an option.' : 'Fill it in.'}`;
  if (v.typeMismatch && el.type === 'email') return 'Enter a valid email, like name@example.com.';
  if (v.badInput) return `Enter a number in ${low}.`;
  if (v.rangeUnderflow) return Number(el.min) === 0.01 ? `${name} must be more than zero.` : `${name} must be ${el.min} or more.`;
  if (v.rangeOverflow) return `${name} must be ${el.max} or less.`;
  if (v.stepMismatch) return `${name} can have up to 2 decimals.`;
  if (v.tooShort) return `${name} needs at least ${el.minLength} characters.`;
  if (v.tooLong) return `${name} can have up to ${el.maxLength} characters.`;
  return `Check ${low} and try again.`;
}

const anchorOf = (el) => el.closest('.password-input-wrapper') || el.closest('label') || el;

export function clearFieldError(el) {
  el.removeAttribute('aria-invalid');
  const group = el.closest('.input-group') || el.parentElement;
  if (group) group.classList.remove('has-error');
  const msg = document.getElementById(`${el.id}-err`);
  if (msg) msg.remove();
}

export function setFieldError(el, text) {
  if (!el) return;
  clearFieldError(el);
  el.setAttribute('aria-invalid', 'true');
  const group = el.closest('.input-group') || el.parentElement;
  if (group) group.classList.add('has-error');
  const p = document.createElement('p');
  p.className = 'field-msg';
  p.id = `${el.id}-err`;
  p.setAttribute('role', 'alert');
  p.textContent = text;
  el.setAttribute('aria-describedby', p.id);
  anchorOf(el).insertAdjacentElement('afterend', p);
  if (document.activeElement !== el) el.focus({ preventScroll: false });
}

function validate(form) {
  let first = null;
  form.querySelectorAll('input, select, textarea').forEach((el) => {
    if (el.disabled || el.type === 'hidden' || !el.offsetParent) return;
    clearFieldError(el);
    if (el.dataset.match) {
      const other = document.getElementById(el.dataset.match);
      if (other && el.value !== other.value) { setFieldError(el, 'Passwords do not match. Type the same password again.'); first = first || el; return; }
    }
    if (!el.checkValidity()) { setFieldError(el, messageFor(el)); first = first || el; }
  });
  if (first) first.focus();
  return !first;
}

export function initForms() {
  document.querySelectorAll('form').forEach((f) => { f.noValidate = true; });
  // Runs before each form's own handler and stops it when something needs fixing
  document.addEventListener('submit', (e) => {
    if (!(e.target instanceof HTMLFormElement)) return;
    if (!validate(e.target)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  const clear = (e) => { if (e.target.getAttribute && e.target.getAttribute('aria-invalid')) clearFieldError(e.target); };
  document.addEventListener('input', clear);
  document.addEventListener('change', clear);
  // Closing a window clears its leftover errors
  document.addEventListener('click', (e) => {
    const m = e.target.closest('.modal');
    if (m && (e.target === m || e.target.closest('.close-modal') || /^cancel/i.test(e.target.id))) m.querySelectorAll('[aria-invalid]').forEach(clearFieldError);
  });
  document.addEventListener('reset', (e) => e.target.querySelectorAll('[aria-invalid]').forEach(clearFieldError), true);
}
