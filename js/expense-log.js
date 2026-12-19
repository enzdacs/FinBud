// Expenses page: a log of dates and plans that have a budget or expenses.
// Opening a row shows its budget, remaining amount, total and expense history.
import { payText } from './payments.js';
import { loading, failed, skelRows, emptyHtml, errorHtml } from './status.js';
import { getPlans, planTally, reusePlan, deletePlan, openPlanModal } from './plans.js';

let api = null;
let view = 'log';        // log | date | plan
let openPlan = null;

const $ = (id) => document.getElementById(id);
const peso = (n) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parse = (s) => new Date(s + 'T00:00:00Z');
const nice = (s, o = { month: 'short', day: 'numeric', year: 'numeric' }) => parse(s).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const TYPES = { week: 'Weekly', month: 'Monthly', event: 'Event' };

const ICON_DATE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
const ICON_PLAN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>';
const CHEVRON = '<svg class="lr-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg>';

function setView(next) {
  view = next;
  $('expenseLog').hidden = view !== 'log';
  $('expenseDetail').hidden = view !== 'date';
  $('planDetail').hidden = view !== 'plan';
  if (view === 'log') openPlan = null;
  window.scrollTo({ top: 0 });
}
export const showLog = () => { setView('log'); renderLog(); };

function dateRows() {
  const byDate = {};
  api.getExpenses().forEach((e) => {
    const k = api.dateOf(e);
    (byDate[k] = byDate[k] || { list: [], budget: null }).list.push(e);
  });
  Object.entries(api.getBudgets()).forEach(([k, b]) => { (byDate[k] = byDate[k] || { list: [], budget: null }).budget = b; });
  const today = api.today();
  return Object.entries(byDate).map(([key, d]) => {
    const spent = d.list.reduce((s, e) => s + api.convert(e.amount, e.currency, 'PHP'), 0);
    const latest = [...d.list].sort((a, b) => b.date.toDate() - a.date.toDate())[0];
    const budget = d.budget ? api.convert(d.budget.amount, d.budget.currency, 'PHP') : 0;
    return { kind: 'date', key, sort: key, icon: ICON_DATE, title: d.budget && d.budget.name ? esc(d.budget.name) : `${nice(key)} Logs`,
      tag: key === today ? 'Today' : key > today ? 'Upcoming' : '',
      sub: `${nice(key)}${latest ? ` &middot; Latest: ${esc(latest.name)} &middot; ${d.list.length} expense${d.list.length === 1 ? '' : 's'}` : ' &middot; Budget set, no expenses yet'}`,
      spent, budget, count: d.list.length };
  });
}

function planRows() {
  const today = api.today();
  return getPlans().map((p) => {
    const { list, spent } = planTally(p);
    const state = p.startDate <= today && today <= p.endDate ? 'Active' : p.startDate > today ? 'Upcoming' : 'Ended';
    return { kind: 'plan', key: p.id, sort: p.startDate, icon: ICON_PLAN, title: esc(p.name), tag: state,
      sub: `${TYPES[p.type] || 'Event'} &middot; ${nice(p.startDate, { month: 'short', day: 'numeric' })} to ${nice(p.endDate, { month: 'short', day: 'numeric' })}${p.category ? ' &middot; ' + esc(cap(p.category)) : ''}`,
      spent, budget: api.convert(p.amount, p.currency, 'PHP'), count: list.length };
  });
}

function rowHtml(r) {
  const over = r.budget && r.spent > r.budget;
  return `<button type="button" class="log-row" data-kind="${r.kind}" data-key="${esc(r.key)}">
    <span class="lr-icon ${r.kind}">${r.icon}</span>
    <span class="lr-main"><b>${r.title}${r.tag ? `<em class="lr-tag ${r.tag.toLowerCase()}">${r.tag}</em>` : ''}</b><small>${r.sub}</small></span>
    <span class="lr-amt"><b class="${over ? 'bad' : ''}">${peso(r.spent)}</b><small>${r.budget ? 'of ' + peso(r.budget) : `${r.count} item${r.count === 1 ? '' : 's'}`}</small></span>
    ${CHEVRON}</button>`;
}

function expenseRow(e) {
  const php = api.convert(e.amount, e.currency, 'PHP');
  return `<div class="expense-item" data-action="view" data-id="${e.id}">
    <div class="expense-icon ${esc(e.category)}">${api.icons[e.category] || ''}</div>
    <div class="expense-details"><div class="expense-name">${esc(e.name)}</div>
      <div class="expense-meta">${esc(cap(e.category))} &bull; ${esc(payText(e))} &bull; ${e.date.toDate().toLocaleDateString()}</div></div>
    <div class="expense-amount">${peso(php)}</div>
    <div class="expense-actions">
      <button class="expense-edit" data-action="edit" data-id="${e.id}" aria-label="Edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
      <button class="expense-delete" data-action="delete" data-id="${e.id}" aria-label="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
    </div></div>`;
}

function renderPlanDetail() {
  const p = getPlans().find((x) => x.id === openPlan);
  if (!p) return showLog();
  const { list, spent } = planTally(p);
  const budget = api.convert(p.amount, p.currency, 'PHP'), left = budget - spent;
  $('planDetailBody').innerHTML = `
    <div class="summary-cards">
      <div class="summary-card budget-card"><div class="budget-header-row"><h3>Budget</h3></div>
        <p class="amount">${peso(budget)}</p><p class="budget-name">${esc(p.name)}</p></div>
      <div class="summary-card"><h3>Remaining</h3><p class="amount" style="color:var(--${left < 0 ? 'danger' : 'success'})">${peso(Math.abs(left))}</p>
        <span class="period">${left < 0 ? 'over budget' : 'still good'}</span></div>
      <div class="summary-card"><h3>Total Expenses</h3><p class="amount">${peso(spent)}</p>
        <span class="period">${nice(p.startDate, { month: 'short', day: 'numeric' })} to ${nice(p.endDate)}${p.category ? ' &middot; ' + esc(cap(p.category)) : ''}</span></div>
    </div>
    <div class="detail-actions">
      <button type="button" class="btn-primary" id="planAddExpense">+ Add Expense</button>
      <button type="button" class="btn-secondary" id="planReuse">Reuse for next period</button>
      <button type="button" class="btn-secondary danger" id="planDelete">Delete plan</button>
    </div>
    <div class="expenses-list">${list.length ? [...list].sort((a, b) => b.date.toDate() - a.date.toDate()).map(expenseRow).join('') : emptyHtml({ title: 'No expenses in this budget yet', text: 'Expenses inside these dates and category will appear here.', go: 'addExpense', label: 'Add an expense' })}</div>`;
  $('planAddExpense').addEventListener('click', api.addExpense);
  $('planReuse').addEventListener('click', async () => { const id = await reusePlan(p.id); if (id) { openPlan = id; renderLog(); } });
  $('planDelete').addEventListener('click', async () => { if (await deletePlan(p.id)) showLog(); });
}

export function renderLog() {
  if (!api || !$('logList')) return;
  if (loading()) { $('logList').innerHTML = skelRows(4); return; }
  if (failed()) { $('logList').innerHTML = errorHtml('Your budgets and expenses'); return; }
  const rows = [...dateRows(), ...planRows()].sort((a, b) => b.sort.localeCompare(a.sort));
  $('logList').innerHTML = rows.map(rowHtml).join('') || emptyHtml({ title: 'No budgets or expenses yet', text: 'Your dates and budgets will appear here once you add them.', go: 'addExpense', label: 'Add your first expense' });
  if (view === 'plan') renderPlanDetail();
}

export function initExpenseLog(options) {
  api = options;
  window.addEventListener('finbud:state', renderLog);
  $('logList').addEventListener('click', (e) => {
    const row = e.target.closest('.log-row');
    if (!row) return;
    if (row.dataset.kind === 'date') { api.selectDate(row.dataset.key); setView('date'); }
    else { openPlan = row.dataset.key; setView('plan'); renderPlanDetail(); }
  });
  ['detailBack', 'planBack'].forEach((id) => $(id).addEventListener('click', showLog));
  $('logAddExpense').addEventListener('click', api.addExpense);
  $('logNewBudget').addEventListener('click', openPlanModal);
  renderLog();
}
