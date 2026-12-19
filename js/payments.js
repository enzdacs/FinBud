// "Paid with" fields for expenses: cash, e-wallet, debit card or credit card.
// For e-wallets and cards the user picks one of their accounts from Finances, or types a name.
export const PAY_LABELS = { cash: 'Cash', ewallet: 'E-wallet', debit: 'Debit card', credit: 'Credit card' };
const ACCOUNT_TYPES = { ewallet: ['e-wallet'], debit: ['bank', 'savings'], credit: ['credit'] };
const OTHER = '__other';

let getAccounts = () => [];
const $ = (id) => document.getElementById(id);

export function initPayments(accountsGetter) { getAccounts = accountsGetter; }

// Tells the user which field to fix when an e-wallet or card was chosen without saying which one
export function payError(prefix, flag) {
  const other = $(`${prefix}PayOther`), pick = other.hidden ? $(`${prefix}PayAccount`) : other;
  flag(pick, 'Choose one from the list, or type its name.');
}

export function payText(e) {
  if (!e || !e.payMethod || e.payMethod === 'cash') return 'Cash';
  return `${PAY_LABELS[e.payMethod] || 'Other'}${e.payAccount ? ' - ' + e.payAccount : ''}`;
}

// Fills the account list for the chosen method and shows or hides the detail row.
export function refreshPayment(prefix, keep = {}) {
  const method = $(`${prefix}PayMethod`).value;
  const detail = $(`${prefix}PayDetail`), select = $(`${prefix}PayAccount`), other = $(`${prefix}PayOther`);
  detail.hidden = method === 'cash';
  if (method === 'cash') return;
  $(`${prefix}PayLabel`).textContent = method === 'ewallet' ? 'Which e-wallet?' : method === 'debit' ? 'Which debit card or account?' : 'Which credit card?';
  const accounts = getAccounts().filter((a) => (ACCOUNT_TYPES[method] || []).includes(a.accountType));
  select.innerHTML = accounts.map((a) => `<option value="${a.id}">${String(a.name).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))}</option>`).join('') + `<option value="${OTHER}">Other (type a name)</option>`;
  if (keep.id && accounts.some((a) => a.id === keep.id)) select.value = keep.id;
  else if (keep.name) select.value = OTHER;
  other.hidden = select.value !== OTHER;
  if (keep.name && select.value === OTHER) other.value = keep.name;
}

export function bindPayment(prefix, form) {
  $(`${prefix}PayMethod`).addEventListener('change', () => refreshPayment(prefix));
  $(`${prefix}PayAccount`).addEventListener('change', () => { $(`${prefix}PayOther`).hidden = $(`${prefix}PayAccount`).value !== OTHER; });
  form.addEventListener('reset', () => setTimeout(() => { $(`${prefix}PayOther`).value = ''; refreshPayment(prefix); }, 0));
}

// Returns the fields to save, or null when a card or wallet was chosen without saying which one.
export function readPayment(prefix) {
  const method = $(`${prefix}PayMethod`).value;
  if (method === 'cash') return { payMethod: 'cash', payAccountId: '', payAccount: '' };
  const select = $(`${prefix}PayAccount`);
  if (select.value && select.value !== OTHER) {
    return { payMethod: method, payAccountId: select.value, payAccount: select.options[select.selectedIndex].textContent };
  }
  const typed = $(`${prefix}PayOther`).value.trim().slice(0, 40);
  return typed ? { payMethod: method, payAccountId: '', payAccount: typed } : null;
}

export function writePayment(prefix, e) {
  $(`${prefix}PayMethod`).value = e.payMethod || 'cash';
  refreshPayment(prefix, { id: e.payAccountId, name: e.payAccount });
}
