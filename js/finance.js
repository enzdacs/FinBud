// Bank accounts, income (salary), bills and subscriptions, plus the deposits and payments that move account balances.
// Everything is stored in the "finances" collection (kind: account, income, bill, subscription or transaction).
import { db } from './firebase.js';
import { confirmDialog } from './dialog.js';
import { movements, balanceOf } from './ledger.js';
import { load, setLoad, skelCards, skelRows, emptyHtml, errorHtml, requireOnline, friendly } from './status.js';
import { payText, bindPayment, refreshPayment, readPayment, payError } from './payments.js';
import { setFieldError } from './forms.js';
import { collection, addDoc, query, where, getDocs, deleteDoc, updateDoc, doc, Timestamp }
  from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let api = null;
let items = [];
let editing = null;
let kindNow = 'account';

const FREQ = {
  income: { monthly: 'Monthly', semimonthly: 'Twice a month', weekly: 'Weekly' },
  bill: { monthly: 'Monthly', weekly: 'Weekly', yearly: 'Yearly' }
};
FREQ.subscription = FREQ.bill;
const LABELS = {
  account: { title: 'account', amount: 'Current balance' },
  income: { title: 'income', amount: 'Amount per payment', date: 'Next pay date' },
  bill: { title: 'bill', amount: 'Amount', date: 'Next due date' },
  subscription: { title: 'subscription', amount: 'Amount', date: 'Next billing date' }
};
const BANKS = ['BDO', 'BPI', 'Metrobank', 'Landbank', 'PNB', 'Security Bank', 'UnionBank', 'China Bank', 'RCBC', 'EastWest', 'PSBank', 'GoTyme', 'Maya Bank', 'UNO Digital Bank', 'Tonik', 'CIMB', 'SeaBank'];
const INSTITUTIONS = {
  bank: BANKS, savings: BANKS, cash: [],
  credit: ['BDO', 'BPI', 'Metrobank', 'Security Bank', 'UnionBank', 'RCBC', 'EastWest', 'China Bank', 'Landbank', 'HSBC', 'Citibank'],
  'e-wallet': ['GCash', 'Maya', 'GrabPay', 'ShopeePay', 'Coins.ph', 'PayPal', 'Wise', 'Revolut']
};
const SUFFIX = { bank: ' Account', savings: ' Savings', credit: ' Credit Card', 'e-wallet': '', cash: '' };
const PER_MONTH = { monthly: 1, semimonthly: 2, weekly: 52 / 12, yearly: 1 / 12 };

const $ = (id) => document.getElementById(id);
const peso = (n) => (n < 0 ? '-' : '') + '₱' + Math.abs(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parse = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const toPhp = (i) => api.convert(i.amount, i.currency, 'PHP');
const monthly = (i) => toPhp(i) * PER_MONTH[i.frequency];
const sum = (list, fn) => list.reduce((s, i) => s + fn(i), 0);

function addMonths(s, n) {
  const d = parse(s), day = d.getUTCDate();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, last));
  return fmt(first);
}
function advance(s, freq) {
  const d = parse(s);
  if (freq === 'weekly') { d.setUTCDate(d.getUTCDate() + 7); return fmt(d); }
  if (freq === 'yearly') return addMonths(s, 12);
  if (freq === 'semimonthly') {
    const day = d.getUTCDate();
    if (day < 15) return fmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 15)));
    if (day === 15) return fmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
    return fmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 15)));
  }
  return addMonths(s, 1);
}
const daysUntil = (s) => Math.round((parse(s) - parse(api.today())) / 864e5);

// Shown when a save fails; permission errors usually mean the Firestore rules were not published
const saveError = (err) => friendly(err, 'Could not save');
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const short = (s) => parse(s).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const txnsOf = () => items.filter((i) => i.kind === 'transaction');

function accountExpenses(acc) {
  return api.getExpenses().filter((e) => e.payAccountId === acc.id ||
    (!e.payAccountId && e.payAccount && e.payAccount.toLowerCase() === String(acc.name).toLowerCase()));
}
const expPhp = (e) => api.convert(e.amount, e.currency, 'PHP');

// Ledger for one account: its movements and current balance (owed amount for credit cards)
function ledger(acc) {
  const list = movements(acc, accountExpenses(acc), txnsOf().filter((t) => t.accountId === acc.id), api.convert, api.dateOf);
  return { list, balance: balanceOf(acc, list) };
}
const balPhp = (acc) => api.convert(ledger(acc).balance, acc.currency, 'PHP');

// Billing cycle of a bill, subscription or income: the due date being worked on and whether it is paid.
// A paid cycle stays "paid" until its due date passes, then the next cycle opens.
function cycle(i) {
  const today = api.today(), pays = txnsOf().filter((t) => t.billId === i.id);
  const find = (d) => pays.find((t) => t.dueDate === d);
  let due = i.nextDate;
  while (find(due) && today > due) due = advance(due, i.frequency);
  return { due, paid: find(due) || null };
}

function when(due) {
  const n = daysUntil(due);
  if (n < 0) return `<span class="due bad">Overdue by ${-n} day${n === -1 ? '' : 's'}</span>`;
  if (n === 0) return '<span class="due warn">Due today</span>';
  return `<span class="due ${n <= 7 ? 'warn' : ''}">Due in ${n} day${n === 1 ? '' : 's'}</span>`;
}

function paidInfo(i, due, p) {
  const late = Math.round((parse(p.date) - parse(due)) / 864e5);
  const where = i.kind === 'income' ? (p.payAccount ? `into ${esc(p.payAccount)}` : 'not added to an account') : esc(payText(p));
  return `<span class="due ok">${i.kind === 'income' ? 'Received' : 'Paid'} ${short(p.date)} &middot; ${where} &middot; ${late > 0 ? `${late} day${late === 1 ? '' : 's'} late` : 'on time'}</span>`;
}

function row(i) {
  let amountHtml, sub, buttons;
  if (i.kind === 'account') {
    const { balance } = ledger(i), credit = i.accountType === 'credit';
    const spent = i.accountType === 'cash' ? 0 : sum(accountExpenses(i).filter((e) => api.dateOf(e).slice(0, 7) === api.today().slice(0, 7)), expPhp);
    const avail = credit && i.creditLimit ? ` &middot; available ${peso(api.convert(i.creditLimit - balance, i.currency, 'PHP'))}` : '';
    amountHtml = `${peso(api.convert(balance, i.currency, 'PHP'))}${i.currency !== 'PHP' ? `<small>${i.currency} ${balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}</small>` : ''}`;
    sub = `<small>${esc(cap(i.accountType || 'account'))}${credit ? ' &middot; amount owed' : ''}${avail}${spent ? ' &middot; spent this month ' + peso(spent) : ''}</small>`;
    buttons = i.accountType === 'cash' ? '' : `<button type="button" data-act="statement" data-id="${i.id}">Statement</button><button type="button" data-act="deposit" data-id="${i.id}">${credit ? 'Record payment' : 'Add funds'}</button>`;
  } else {
    const { due, paid } = cycle(i), income = i.kind === 'income';
    amountHtml = `${peso(toPhp(i))}${i.currency !== 'PHP' ? `<small>${i.currency} ${i.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</small>` : ''}`;
    sub = `<small>${FREQ[i.kind][i.frequency] || ''}${i.kind === 'subscription' ? ' &middot; subscription' : ''} &middot; ${income ? 'Pay date' : 'Due'} ${short(due)}</small> ${paid ? paidInfo(i, due, paid) : when(due)}`;
    buttons = paid ? `<span class="paid-chip">&#10003; ${income ? 'Received' : 'Paid'}</span>` : `<button type="button" data-act="done" data-id="${i.id}">${income ? 'Received' : 'Mark paid'}</button>`;
  }
  return `<div class="fin-row"><div class="fr-main"><b>${esc(i.name)}</b>${sub}</div>
    <div class="fr-amt">${amountHtml}</div>
    <div class="fr-actions">${buttons}${i.kind === 'account' ? '' : `<button type="button" data-act="history" data-id="${i.id}">History</button>`}<button type="button" data-act="edit" data-id="${i.id}">Edit</button><button type="button" data-act="delete" data-id="${i.id}" class="danger">Delete</button></div></div>`;
}

export function renderFinance() {
  if (!api || !$('accountsList')) return;
  const by = (k) => items.filter((i) => i.kind === k);
  const byDue = (a, b) => cycle(a).due.localeCompare(cycle(b).due);
  const recurring = [...by('bill'), ...by('subscription')].sort(byDue);
  const income = by('income').sort(byDue);
  const inc = sum(income, monthly), out = sum(recurring, monthly);
  const dueSoon = sum(recurring.filter((i) => { const c = cycle(i); return !c.paid && daysUntil(c.due) <= 7; }), toPhp);
  const accounts = by('account'), credit = accounts.filter((a) => a.accountType === 'credit');
  const card = (t, v, cls = '') => `<div class="stat ${cls}"><span>${t}</span><strong>${v}</strong></div>`;
  $('finOverview').innerHTML = card('Total balance', peso(sum(accounts.filter((a) => a.accountType !== 'credit'), balPhp))) +
    card('Credit card owed', peso(sum(credit, balPhp)), credit.length && sum(credit, balPhp) > 0 ? 'warn' : '') +
    card('Income per month', peso(inc)) + card('Bills and subscriptions per month', peso(out)) +
    card('Left after bills', peso(inc - out), inc - out < 0 ? 'bad' : 'good') + card('Unpaid and due in 7 days', peso(dueSoon), dueSoon ? 'warn' : '');
  if (load.finance === 'loading') {
    $('finOverview').innerHTML = skelCards(6); $('accountsList').innerHTML = skelRows(2); $('incomeList').innerHTML = skelRows(1); $('billsList').innerHTML = skelRows(2);
    return;
  }
  if (load.finance === 'error') {
    $('finOverview').innerHTML = ''; $('accountsList').innerHTML = errorHtml('Your finances'); $('incomeList').innerHTML = ''; $('billsList').innerHTML = '';
    return;
  }
  $('accountsList').innerHTML = accounts.map(row).join('') || emptyHtml({ title: 'No accounts yet', text: 'Add a bank, e-wallet or cash to track balances.', go: 'addAccount', label: 'Add an account' });
  $('incomeList').innerHTML = income.map(row).join('') || emptyHtml({ title: 'No income yet', text: 'Add your salary to see what is left after bills.', go: 'addIncome', label: 'Add income' });
  $('billsList').innerHTML = recurring.map(row).join('') || emptyHtml({ title: 'No bills or subscriptions yet', text: 'Add them to see due dates and payments.', go: 'addBill', label: 'Add a bill' });
}

export async function loadFinance() {
  const user = api.getUser();
  if (!user) return;
  try {
    const snap = await getDocs(query(collection(db, 'finances'), where('userId', '==', user.uid)));
    items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    setLoad('finance', 'ready');
    renderFinance();
  } catch (e) {
    console.error('Error loading finances:', e);
    setLoad('finance', 'error', e);
  }
}

function fillInstitutions(selected) {
  const type = $('finAccountType').value, list = INSTITUTIONS[type] || [];
  $('finInstRow').style.display = list.length ? '' : 'none';
  $('finInstitution').innerHTML = list.map((n) => `<option>${esc(n)}</option>`).join('') + '<option value="Other">Other (type a name)</option>';
  if (selected) $('finInstitution').value = list.includes(selected) ? selected : 'Other';
  $('finLimitRow').style.display = type === 'credit' ? '' : 'none';
  if (kindNow === 'account') $('finAmountLabel').textContent = type === 'credit' ? 'Amount owed now' : (editing ? 'Current balance' : 'Starting balance');
}

function openForm(kind, item = null) {
  kindNow = kind; editing = item;
  const L = LABELS[kind];
  $('finAccountType').disabled = $('finCurrency').disabled = !!item && kind === 'account';
  $('finModalTitle').textContent = `${item ? 'Edit' : 'Add'} ${L.title}`;
  $('finAmountLabel').textContent = L.amount;
  $('finAccountRow').style.display = kind === 'account' ? '' : 'none';
  $('finName').required = kind !== 'account';
  $('finNameLabel').textContent = kind === 'account' ? 'Name (optional)' : 'Name';
  $('finInstRow').style.display = 'none';
  $('finLimitRow').style.display = 'none';
  $('finFreqRow').style.display = $('finDateRow').style.display = kind === 'account' ? 'none' : '';
  if (kind !== 'account') {
    $('finDateLabel').textContent = L.date;
    $('finFrequency').innerHTML = Object.entries(FREQ[kind]).map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  }
  $('finForm').reset();
  $('finName').value = item ? item.name : '';
  $('finAmount').value = item ? (kind === 'account' ? ledger(item).balance.toFixed(2) : item.amount) : '';
  $('finCurrency').value = item ? item.currency : 'PHP';
  if (kind === 'account') {
    $('finAccountType').value = item ? item.accountType : 'bank';
    $('finLimit').value = item && item.creditLimit ? item.creditLimit : '';
    fillInstitutions(item && item.institution);
  } else { $('finFrequency').value = item ? item.frequency : 'monthly'; $('finNextDate').value = item ? item.nextDate : api.today(); }
  $('finModal').classList.add('active');
}

async function save(e) {
  e.preventDefault();
  if (!requireOnline(api.toast, 'Saving')) return;
  const name = $('finName').value.trim(), amount = parseFloat($('finAmount').value);
  let finalName = name;
  if (kindNow === 'account' && !finalName) {
    const inst = $('finInstitution').value, type = $('finAccountType').value;
    finalName = type === 'cash' ? 'Cash on hand' : inst && inst !== 'Other' && $('finInstRow').style.display !== 'none' ? inst + SUFFIX[type] : '';
  }
  if (!finalName) return setFieldError($('finName'), kindNow === 'account' ? 'Choose a bank or e-wallet above, or type a name here.' : 'Enter a name.');
  if (Number.isNaN(amount)) return setFieldError($('finAmount'), 'Enter an amount.');
  if (kindNow !== 'account' && amount <= 0) return setFieldError($('finAmount'), 'Amount must be more than zero.');
  // Renaming the bank also renames an account that still has its automatic name
  if (editing && kindNow === 'account' && editing.institution && editing.name === editing.institution + SUFFIX[editing.accountType] && finalName === editing.name) {
    const inst = $('finInstitution').value;
    if ($('finInstRow').style.display !== 'none' && inst && inst !== 'Other') finalName = inst + SUFFIX[editing.accountType];
  }
  const data = { name: finalName.slice(0, 60), amount, currency: $('finCurrency').value, updatedAt: Timestamp.now() };
  let adjust = null;
  if (kindNow === 'account') {
    data.accountType = $('finAccountType').value;
    data.institution = $('finInstRow').style.display === 'none' ? '' : $('finInstitution').value;
    data.creditLimit = data.accountType === 'credit' ? Math.max(0, parseFloat($('finLimit').value) || 0) : 0;
    if (editing) {
      // Keep the history. A changed balance is recorded as an adjustment instead of restarting the ledger.
      delete data.amount; delete data.currency;
      const current = ledger(editing).balance, diff = amount - current, credit = data.accountType === 'credit';
      if (Math.abs(diff) >= 0.005) {
        const funds = credit ? -diff : diff;
        adjust = { type: funds > 0 ? 'deposit' : 'withdrawal', adjustment: true, name: 'Balance adjustment', accountId: editing.id, amount: Math.round(Math.abs(funds) * 100) / 100, currency: editing.currency || 'PHP', date: api.today() };
      }
    } else data.balanceAt = new Date().toISOString();   // the balance entered is the starting point for the ledger
  } else { data.frequency = $('finFrequency').value; data.nextDate = $('finNextDate').value; if (!data.nextDate) return api.toast('Pick a date', 'error'); }
  if (editing && kindNow === 'account') {
    const ok = await confirmDialog({
      title: 'Save changes?',
      message: adjust ? `Update "${editing.name}"? Its balance changes from ${peso(api.convert(ledger(editing).balance, editing.currency, 'PHP'))} to ${peso(api.convert(amount, editing.currency, 'PHP'))}. The difference is added to the statement as a balance adjustment.` : `Update "${editing.name}"?`,
      confirmText: 'Save changes'
    });
    if (!ok) return;
  }
  try {
    if (editing) {
      await updateDoc(doc(db, 'finances', editing.id), data);
      Object.assign(items.find((i) => i.id === editing.id), data);
      if (adjust) await addTxn(adjust);
    } else {
      const full = { ...data, userId: api.getUser().uid, kind: kindNow, createdAt: Timestamp.now() };
      items.push({ id: (await addDoc(collection(db, 'finances'), full)).id, ...full });
    }
    $('finModal').classList.remove('active');
    renderFinance();
    api.toast(editing ? 'Changes saved. Your totals are updated.' : 'Saved. It now counts in your totals.', 'success');
  } catch (err) {
    console.error(err);
    api.toast(saveError(err), 'error');
  }
}

// Saves a ledger entry (deposit, bill payment or received income)
async function addTxn(fields) {
  const full = { kind: 'transaction', userId: api.getUser().uid, createdAt: Timestamp.now(), ...fields };
  items.push({ id: (await addDoc(collection(db, 'finances'), full)).id, ...full });
}

// Statement of account with opening and closing balance
let stAccount = null;
function renderStatement() {
  const month = $('stMonth').value, credit = stAccount.accountType === 'credit', cur = stAccount.currency || 'PHP';
  const { list } = ledger(stAccount), sign = credit ? -1 : 1;
  const P = (v) => peso(api.convert(Math.abs(v), cur, 'PHP'));   // amounts
  const B = (v) => peso(api.convert(v, cur, 'PHP'));            // balances keep their sign
  const opening = list.filter((m) => m.date.slice(0, 7) < month).reduce((s, m) => s + sign * m.delta, stAccount.amount);
  const rows = list.filter((m) => m.date.slice(0, 7) === month);
  const closing = rows.reduce((s, m) => s + sign * m.delta, opening);
  const inn = rows.filter((m) => m.delta > 0).reduce((s, m) => s + m.delta, 0), outt = rows.filter((m) => m.delta < 0).reduce((s, m) => s - m.delta, 0);
  const card = (t, v) => `<div class="stat"><span>${t}</span><strong>${v}</strong></div>`;
  $('stSummary').innerHTML = card(credit ? 'Owed at start' : 'Opening balance', B(opening)) + card(credit ? 'Payments' : 'Money in', P(inn)) +
    card(credit ? 'Charges' : 'Money out', P(outt)) + card(credit ? 'Amount owed' : 'Closing balance', B(closing));
  let running = opening;
  $('stRows').innerHTML = rows.map((m) => {
    running += sign * m.delta;
    return `<div class="st-row"><span class="st-date">${short(m.date)}</span><span class="st-desc"><b>${esc(m.label)}</b><small>${esc(m.sub)}</small></span>
      <span class="st-amt ${m.delta > 0 ? 'in' : ''}">${m.delta > 0 ? '+' : '-'}${P(m.delta)}</span><span class="st-run">${B(running)}</span></div>`;
  }).join('') || emptyHtml({ title: 'Nothing recorded this month', text: 'Pick another month, or pay an expense with this account.' });
}
function openStatement(acc) {
  stAccount = acc;
  $('stTitle').textContent = `${acc.name} statement`;
  $('stMonth').value = api.today().slice(0, 7);
  renderStatement();
  $('statementModal').classList.add('active');
}

// Add funds to an account, or record a payment toward a credit card
let depAccount = null;
function openDeposit(acc) {
  depAccount = acc;
  const credit = acc.accountType === 'credit';
  $('depTitle').textContent = `${credit ? 'Record payment' : 'Add funds'}: ${acc.name}`;
  $('depForm').reset();
  $('depDate').value = api.today();
  $('depNote').placeholder = credit ? 'e.g., Card payment' : 'e.g., GCash cash in, salary transfer';
  $('depModal').classList.add('active');
}
async function saveDeposit(e) {
  e.preventDefault();
  if (!requireOnline(api.toast, 'Saving')) return;
  const amount = parseFloat($('depAmount').value), date = $('depDate').value, credit = depAccount.accountType === 'credit';
  if (!(amount > 0) || !date) return api.toast('Enter an amount and a date', 'error');
  try {
    await addTxn({ type: 'deposit', name: ($('depNote').value.trim() || (credit ? 'Card payment' : 'Deposit')).slice(0, 60), accountId: depAccount.id, amount, currency: depAccount.currency || 'PHP', date });
    $('depModal').classList.remove('active');
    renderFinance();
    api.toast(credit ? 'Payment recorded. Your amount owed is lower.' : 'Funds added. Your balance is updated.', 'success');
  } catch (err) { console.error(err); api.toast(saveError(err), 'error'); }
}

// Payment history of a bill, subscription or income: one row per billing cycle
function cyclesOf(i) {
  const pays = txnsOf().filter((t) => t.billId === i.id), now = cycle(i).due, dues = new Set(pays.map((p) => p.dueDate));
  const list = [];
  for (let d = [i.nextDate, ...dues].sort()[0], n = 0; d <= now && n < 240; d = advance(d, i.frequency), n++) list.push(d);
  dues.forEach((d) => { if (!list.includes(d)) list.push(d); });
  return list.sort().reverse().slice(0, 36).map((due) => ({ due, paid: pays.find((p) => p.dueDate === due) || null }));
}
function openHistory(item) {
  const today = api.today(), income = item.kind === 'income', rows = cyclesOf(item);
  const paid = rows.filter((r) => r.paid), late = rows.filter((r) => !r.paid && r.due < today);
  $('histTitle').textContent = `${item.name} history`;
  const card = (t, v, cls = '') => `<div class="stat ${cls}"><span>${t}</span><strong>${v}</strong></div>`;
  $('histSummary').innerHTML = card(income ? 'Received' : 'Paid', paid.length, 'good') + card(income ? 'Not received' : 'Unpaid', late.length, late.length ? 'bad' : '') +
    card(income ? 'Total received' : 'Total paid', peso(sum(paid, (r) => api.convert(r.paid.amount, r.paid.currency, 'PHP'))));
  $('histRows').innerHTML = rows.map((r) => {
    const n = daysUntil(r.due);
    let badge, text;
    if (r.paid) {
      const lateBy = Math.round((parse(r.paid.date) - parse(r.due)) / 864e5);
      badge = `<span class="hist-badge ok">${income ? 'Received' : 'Paid'}</span>`;
      text = `${short(r.paid.date)} &middot; ${income ? (r.paid.payAccount ? 'into ' + esc(r.paid.payAccount) : 'not added to an account') : esc(payText(r.paid))} &middot; ${lateBy > 0 ? lateBy + ' day' + (lateBy === 1 ? '' : 's') + ' late' : 'on time'}`;
    } else if (r.due < today) { badge = `<span class="hist-badge bad">${income ? 'Not received' : 'Unpaid'}</span>`; text = `Overdue by ${-n} day${n === -1 ? '' : 's'}`; }
    else { badge = '<span class="hist-badge warn">Upcoming</span>'; text = n === 0 ? 'Due today' : `Due in ${n} day${n === 1 ? '' : 's'}`; }
    return `<div class="hist-row"><span class="hist-due">${short(r.due)}</span><span class="hist-text">${badge}<small>${text}</small></span><span class="st-amt">${peso(api.convert(r.paid ? r.paid.amount : item.amount, r.paid ? r.paid.currency : item.currency, 'PHP'))}</span></div>`;
  }).join('') || emptyHtml({ title: 'No billing cycles yet', text: 'Cycles appear after the first due date.' });
  $('historyModal').classList.add('active');
}

// Mark a bill, subscription or income as paid or received for the current cycle
let payItem = null, payDue = '';
function openPay(item) {
  payItem = item; payDue = cycle(item).due;
  const income = item.kind === 'income';
  $('payTitle').textContent = income ? 'Mark income as received' : 'Mark as paid';
  $('payFor').textContent = `${item.name} \u00b7 due ${short(payDue)}`;
  $('payForm').reset();
  $('payDateLabel').textContent = income ? 'Received on' : 'Paid on';
  $('payDate').value = api.today();
  $('payAmount').value = item.amount;
  $('payBillFields').hidden = income;
  $('payIncomeRow').hidden = !income;
  if (income) {
    const accs = items.filter((i) => i.kind === 'account' && i.accountType !== 'credit' && i.accountType !== 'cash');
    $('payInto').innerHTML = accs.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('') + '<option value="">Not added to an account</option>';
  } else refreshPayment('bill');
  $('payModal').classList.add('active');
}
async function savePay(e) {
  e.preventDefault();
  if (!requireOnline(api.toast, 'Saving')) return;
  const it = payItem, date = $('payDate').value, amount = parseFloat($('payAmount').value);
  if (!date || !(amount > 0)) return api.toast('Enter a date and an amount', 'error');
  const txn = { type: it.kind === 'income' ? 'income' : 'bill', name: it.name.slice(0, 60), billId: it.id, dueDate: payDue, date, amount, currency: it.currency, accountId: '', payMethod: '', payAccount: '' };
  if (it.kind === 'income') {
    const sel = $('payInto');
    if (sel.value) { txn.accountId = sel.value; txn.payAccount = sel.options[sel.selectedIndex].textContent; }
  } else {
    const p = readPayment('bill');
    if (!p) return payError('bill', setFieldError);
    Object.assign(txn, { accountId: p.payAccountId, payMethod: p.payMethod, payAccount: p.payAccount });
  }
  try {
    await addTxn(txn);
    $('payModal').classList.remove('active');
    renderFinance();
    api.toast(it.kind === 'income' ? 'Marked as received. Your account balance is updated.' : 'Marked as paid. This bill is done until its next due date.', 'success');
  } catch (err) { console.error(err); api.toast(saveError(err), 'error'); }
}

async function onAction(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const item = items.find((i) => i.id === btn.dataset.id);
  if (!item) return;
  if (btn.dataset.act === 'edit') return openForm(item.kind, item);
  if (btn.dataset.act === 'statement') return openStatement(item);
  if (btn.dataset.act === 'deposit') return openDeposit(item);
  if (btn.dataset.act === 'done') return openPay(item);
  if (btn.dataset.act === 'history') return openHistory(item);
  if (btn.dataset.act !== 'delete') return;
  const account = item.kind === 'account';
  const sure = await confirmDialog({ title: 'Delete this item?', message: account ? `"${item.name}" and the deposits and payments recorded for it will be removed. Your expenses are not deleted.` : `"${item.name}" will be removed.`, confirmText: 'Delete', danger: true });
  if (!sure) return;
  if (!requireOnline(api.toast, 'Deleting')) return;
  try {
    const gone = [item, ...(account ? txnsOf().filter((t) => t.accountId === item.id) : [])];
    for (const g of gone) await deleteDoc(doc(db, 'finances', g.id));
    items = items.filter((i) => !gone.includes(i));
    renderFinance();
  } catch (err) {
    console.error(err);
    api.toast(friendly(err, 'Could not delete'), 'error');
  }
}

export function initFinance(options) {
  api = options;
  window.addEventListener('finbud:state', renderFinance);
  document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => openForm(b.dataset.add)));
  ['accountsList', 'incomeList', 'billsList'].forEach((id) => $(id).addEventListener('click', onAction));
  const close = (modal) => () => $(modal).classList.remove('active');
  [['closeFin', 'finModal'], ['cancelFin', 'finModal'], ['closeStatement', 'statementModal'], ['closeDep', 'depModal'], ['cancelDep', 'depModal'], ['closePay', 'payModal'], ['cancelPay', 'payModal'], ['closeHist', 'historyModal']]
    .forEach(([btn, modal]) => $(btn).addEventListener('click', close(modal)));
  ['finModal', 'statementModal', 'depModal', 'payModal', 'historyModal'].forEach((m) => $(m).addEventListener('click', (e) => { if (e.target === $(m)) close(m)(); }));
  $('finForm').addEventListener('submit', save);
  $('depForm').addEventListener('submit', saveDeposit);
  $('payForm').addEventListener('submit', savePay);
  bindPayment('bill', $('payForm'));
  $('finAccountType').addEventListener('change', () => fillInstitutions());
  $('stMonth').addEventListener('change', renderStatement);
  renderFinance();
}

// Totals used by the Reports tab and the Paid with lists
export function getFinanceSummary() {
  if (!api) return { accounts: [], income: [], recurring: [], balance: 0, owed: 0, incomeMonthly: 0, outMonthly: 0 };
  const by = (k) => items.filter((i) => i.kind === k);
  const recurring = [...by('bill'), ...by('subscription')];
  const accounts = by('account').map((a) => ({ ...a, amount: ledger(a).balance, typeLabel: a.accountType === 'credit' ? 'credit (owed)' : a.accountType }));
  return { accounts, income: by('income'), recurring,
    balance: sum(accounts.filter((a) => a.accountType !== 'credit'), toPhp), owed: sum(accounts.filter((a) => a.accountType === 'credit'), toPhp),
    incomeMonthly: sum(by('income'), monthly), outMonthly: sum(recurring, monthly) };
}
