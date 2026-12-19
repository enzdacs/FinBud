// Budgets for a single date, a week, a month or an event (for example "Monthly Groceries").
// Date budgets use the daily budget flow in app.js. Weeks, months and events are "plans"
// stored in Firestore; a plan tallies every expense inside its dates, optionally by category.
import { db } from './firebase.js';
import { confirmDialog } from './dialog.js';
import { setLoad, requireOnline, friendly } from './status.js';
import { setFieldError } from './forms.js';
import { collection, addDoc, query, where, getDocs, deleteDoc, doc, Timestamp }
  from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let api = null;
let plans = [];

const $ = (id) => document.getElementById(id);
const parse = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); };
const short = (s) => parse(s).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const monthEnd = (s) => { const d = parse(s); return fmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); };

export const getPlans = () => plans;

export function planTally(p) {
  const list = api.getExpenses().filter((e) => {
    const d = api.dateOf(e);
    return d >= p.startDate && d <= p.endDate && (!p.category || e.category === p.category);
  });
  return { list, spent: list.reduce((s, e) => s + api.convert(e.amount, e.currency, 'PHP'), 0) };
}

function nextRange(p) {
  if (p.type === 'month') {
    const s = parse(p.startDate), y = s.getUTCFullYear(), m = s.getUTCMonth() + 1;
    return [fmt(new Date(Date.UTC(y, m, 1))), fmt(new Date(Date.UTC(y, m + 1, 0)))];
  }
  const len = Math.round((parse(p.endDate) - parse(p.startDate)) / 864e5) + 1;
  return [addDays(p.endDate, 1), addDays(p.endDate, len)];
}

export async function loadPlans() {
  const user = api.getUser();
  if (!user) return;
  try {
    const snap = await getDocs(query(collection(db, 'budgetPlans'), where('userId', '==', user.uid)));
    plans = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    setLoad('plans', 'ready');
    api.onChange();
  } catch (e) {
    console.error('Error loading plans:', e);
    setLoad('plans', 'error', e);
  }
}

export async function reusePlan(id) {
  const p = plans.find((x) => x.id === id);
  if (!p) return;
  if (!requireOnline(api.toast, 'Reusing a budget')) return;
  try {
    const [startDate, endDate] = nextRange(p);
    const { id: _old, ...rest } = p;
    const data = { ...rest, startDate, endDate, createdAt: Timestamp.now() };
    const ref = await addDoc(collection(db, 'budgetPlans'), data);
    plans.push({ id: ref.id, ...data });
    api.toast(`Budget reused for ${short(startDate)} to ${short(endDate)}. It starts at zero spent.`, 'success');
    api.onChange();
    return ref.id;
  } catch (e) {
    console.error(e);
    api.toast(friendly(e, 'Could not reuse the budget'), 'error');
  }
}

export async function deletePlan(id) {
  const p = plans.find((x) => x.id === id);
  if (!p) return false;
  const sure = await confirmDialog({ title: 'Delete this plan?', message: `"${p.name}" will be removed. Your expenses are not deleted.`, confirmText: 'Delete', danger: true });
  if (!sure) return false;
  if (!requireOnline(api.toast, 'Deleting')) return false;
  try {
    await deleteDoc(doc(db, 'budgetPlans', id));
    plans = plans.filter((x) => x.id !== id);
    api.toast('Budget deleted. Your expenses are kept.', 'success');
    api.onChange();
    return true;
  } catch (e) {
    console.error(e);
    api.toast(friendly(e, 'Could not delete the budget'), 'error');
    return false;
  }
}

function autoDates() {
  const type = $('planType').value, start = $('planStart').value;
  const single = type === 'day';
  $('planEndRow').hidden = $('planCatRow').hidden = single;
  $('planStartLabel').textContent = single ? 'Date' : 'Start date';
  if (!start) return;
  if (type === 'day') $('planEnd').value = start;
  if (type === 'week') $('planEnd').value = addDays(start, 6);
  if (type === 'month') { $('planStart').value = start.slice(0, 7) + '-01'; $('planEnd').value = monthEnd(start); }
}

export function openPlanModal() {
  $('planForm').reset();
  $('planStart').value = api.today();
  autoDates();
  $('planModal').classList.add('active');
}

async function save(e) {
  e.preventDefault();
  if (!requireOnline(api.toast, 'Saving')) return;
  const type = $('planType').value, name = $('planName').value.trim(), amount = parseFloat($('planAmount').value);
  const startDate = $('planStart').value, endDate = type === 'day' ? startDate : $('planEnd').value;
  if (!(amount > 0)) return setFieldError($('planAmount'), 'Amount must be more than zero.');
  if (type !== 'day' && !name) return setFieldError($('planName'), 'Enter a name, like Monthly Groceries.');
  if (!startDate || !endDate || endDate < startDate) return setFieldError($('planEnd'), 'End date must be on or after the start date.');
  try {
    if (type === 'day') {
      await api.saveDayBudget(startDate, { amount, currency: $('planCurrency').value, name: name.slice(0, 60) });
    } else {
      const data = { userId: api.getUser().uid, name: name.slice(0, 60), amount, currency: $('planCurrency').value,
        category: $('planCategory').value, type, startDate, endDate, createdAt: Timestamp.now() };
      const ref = await addDoc(collection(db, 'budgetPlans'), data);
      plans.push({ id: ref.id, ...data });
      api.toast('Budget created. Add expenses to see what remains.', 'success');
    }
    $('planModal').classList.remove('active');
    api.onChange();
  } catch (err) {
    console.error(err);
    api.toast(friendly(err, 'Could not save the budget'), 'error');
  }
}

export function initPlans(options) {
  api = options;
  ['closePlan', 'cancelPlan'].forEach((id) => $(id).addEventListener('click', () => $('planModal').classList.remove('active')));
  $('planModal').addEventListener('click', (e) => { if (e.target === $('planModal')) $('planModal').classList.remove('active'); });
  $('planType').addEventListener('change', autoDates);
  $('planStart').addEventListener('change', autoDates);
  $('planForm').addEventListener('submit', save);
}
