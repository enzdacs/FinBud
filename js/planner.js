import { payText } from './payments.js';
import { loading, failed, skelCards } from './status.js';

// Day tiles and spending summaries for the Expenses tab.
// app.js passes in accessors so this module never touches Firebase directly.
let api = null;
let period = 'week';   // week | month | year
let ref = null;        // a date inside the period being shown (today when null)
let query = '';        // search text

const $ = (id) => document.getElementById(id);
const peso = (n) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parse = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); };
const label = (s, o) => parse(s).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const toPhp = (e) => api.convert(e.amount, e.currency, 'PHP');

function bounds(ref) {
  const d = parse(ref);
  if (period === 'week') { const start = addDays(ref, -((d.getUTCDay() + 6) % 7)); return [start, addDays(start, 6)]; }
  if (period === 'month') return [ref.slice(0, 7) + '-01', fmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))];
  return [ref.slice(0, 4) + '-01-01', ref.slice(0, 4) + '-12-31'];
}

function shiftRef(dir) {
  const d = parse(ref || api.today());
  if (period === 'week') ref = addDays(fmt(d), dir * 7);
  else if (period === 'month') ref = fmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1)));
  else ref = fmt(new Date(Date.UTC(d.getUTCFullYear() + dir, 0, 1)));
}

function renderSummary() {
  if (loading()) { $('summaryGrid').innerHTML = skelCards(8); $('categoryBars').innerHTML = ''; return; }
  if (failed()) { $('summaryGrid').innerHTML = ''; $('categoryBars').innerHTML = ''; return; }
  const [from, to] = bounds(ref || api.today()), today = api.today(), budgets = query ? {} : api.getBudgets();
  const q = query.trim().toLowerCase();
  const list = api.getExpenses().filter((e) => {
    const k = api.dateOf(e);
    return k >= from && k <= to && (!q || `${e.name} ${e.category} ${payText(e)}`.toLowerCase().includes(q));
  });
  const total = list.reduce((s, e) => s + toPhp(e), 0);
  const budget = Object.entries(budgets).filter(([k]) => k >= from && k <= to)
    .reduce((s, [, b]) => s + api.convert(b.amount, b.currency, 'PHP'), 0);
  const elapsed = Math.max(0, Math.round((parse(to < today ? to : today) - parse(from)) / 864e5) + 1);
  const byCat = {};
  list.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + toPhp(e); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const sorted = [...list].sort((a, b) => toPhp(b) - toPhp(a));
  const big = sorted[0], small = sorted[sorted.length - 1];
  const item = (e) => e ? `${esc(e.name)}<small>${peso(toPhp(e))} on ${label(api.dateOf(e), { month: 'short', day: 'numeric' })}</small>` : 'None yet';
  const stat = (t, v, cls = '') => `<div class="stat ${cls}"><span>${t}</span><strong>${v}</strong></div>`;

  $('summaryRange').textContent = period === 'year' ? from.slice(0, 4) : period === 'month' ? label(from, { month: 'long', year: 'numeric' }) : `${label(from, { month: 'short', day: 'numeric' })} to ${label(to, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  document.querySelectorAll('[data-period]').forEach((b) => b.classList.toggle('active', b.dataset.period === period));
  $('summaryGrid').innerHTML =
    stat('Total spent', peso(total)) +
    stat('Budgeted', budget ? peso(budget) : query ? 'Not shown' : 'Not set') +
    stat(budget && total > budget ? 'Over by' : 'Left', budget ? peso(Math.abs(budget - total)) : '-', budget && total > budget ? 'bad' : 'good') +
    stat('Daily average', elapsed ? peso(total / elapsed) : peso(0)) +
    stat('Expenses', list.length) +
    stat('Biggest', item(big)) +
    stat('Smallest', item(small)) +
    stat('Top category', cats[0] ? `${api.icons[cats[0][0]] || ''} ${esc(cats[0][0])}<small>${peso(cats[0][1])}</small>` : 'None yet');
  $('categoryBars').innerHTML = cats.map(([c, v]) =>
    `<div class="cat-row"><span>${api.icons[c] || ''} ${esc(c)}</span><div class="cat-track"><i style="width:${(v / total) * 100}%"></i></div><b>${peso(v)}</b></div>`).join('');
}

export function renderPlanner() {
  if (!api || !$('summaryGrid')) return;
  renderSummary();
  if (api.onRender) api.onRender();
}

export function initPlanner(options) {
  api = options;
  window.addEventListener('finbud:state', renderPlanner);
  document.querySelectorAll('[data-period]').forEach((b) => b.addEventListener('click', () => { period = b.dataset.period; renderSummary(); }));
  $('sumPrev').addEventListener('click', () => { shiftRef(-1); renderSummary(); });
  $('sumNext').addEventListener('click', () => { shiftRef(1); renderSummary(); });
  $('sumToday').addEventListener('click', () => { ref = null; renderSummary(); });
  let timer;
  $('sumSearch').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { query = e.target.value; renderSummary(); }, 150); });
  renderPlanner();
}
