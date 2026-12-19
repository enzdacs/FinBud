// Analytics, PDF report and CSV exports for the Reports tab.
import { payText, PAY_LABELS } from './payments.js';
import { loading, skelCards, emptyHtml } from './status.js';

let api = null;
let tab = 'pdf';   // pdf | csv | fin

const LIBS = [
  ['https://unpkg.com/jspdf@4.2.1/dist/jspdf.umd.min.js', 'sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3'],
  ['https://unpkg.com/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.min.js', 'sha384-A77YsHWitrPuAj8E0AuB033EXzymUxIajnWKPzrrzqFoYYSCEpFennDUjMG2R1L3']
];
const DAY = 864e5;

const $ = (id) => document.getElementById(id);
const peso = (n) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (n) => 'PHP ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parse = (s) => new Date(s + 'T00:00:00Z');
const fmt = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => fmt(new Date(parse(s).getTime() + n * DAY));
const nice = (s, o = { month: 'short', day: 'numeric' }) => parse(s).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function presetRange(p) {
  const t = api.today(), d = parse(t), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const end = (yy, mm) => fmt(new Date(Date.UTC(yy, mm + 1, 0)));
  if (p === 'lastMonth') return [fmt(new Date(Date.UTC(y, m - 1, 1))), end(y, m - 1)];
  if (p === 'last30') return [addDays(t, -29), t];
  if (p === 'year') return [`${y}-01-01`, `${y}-12-31`];
  return [fmt(new Date(Date.UTC(y, m, 1))), end(y, m)];
}

function analyze(from, to) {
  const today = api.today(), budgets = api.getBudgets();
  const list = api.getExpenses().filter((e) => { const k = api.dateOf(e); return k >= from && k <= to; })
    .map((e) => ({ ...e, key: api.dateOf(e), php: api.convert(e.amount, e.currency, 'PHP') }));
  const byDay = {}, byCat = {};
  list.forEach((e) => { byDay[e.key] = (byDay[e.key] || 0) + e.php; byCat[e.category] = (byCat[e.category] || 0) + e.php; });
  const total = list.reduce((s, e) => s + e.php, 0);
  const lastDay = to < today ? to : today;
  const elapsed = lastDay >= from ? Math.round((parse(lastDay) - parse(from)) / DAY) + 1 : 0;
  let budget = 0, overDays = 0;
  Object.entries(budgets).forEach(([k, b]) => {
    if (k < from || k > to) return;
    const v = api.convert(b.amount, b.currency, 'PHP');
    budget += v; if ((byDay[k] || 0) > v) overDays++;
  });
  const weekday = WEEK.map(() => ({ sum: 0, n: 0 }));
  for (let i = 0; i < elapsed; i++) {
    const day = addDays(from, i), idx = (parse(day).getUTCDay() + 6) % 7;
    weekday[idx].sum += byDay[day] || 0; weekday[idx].n++;
  }
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const top = [...list].sort((a, b) => b.php - a.php);
  return { from, to, list, total, budget, overDays, elapsed, byDay, cats, top, weekday,
    avg: elapsed ? total / elapsed : 0,
    bestDay: Object.entries(byDay).sort((a, b) => b[1] - a[1])[0] };
}

function buckets(a) {
  const span = Math.round((parse(a.to) - parse(a.from)) / DAY) + 1, step = span <= 62 ? 1 : 7, out = [];
  for (let i = 0; i < span; i += step) {
    let v = 0;
    for (let j = 0; j < step && i + j < span; j++) v += a.byDay[addDays(a.from, i + j)] || 0;
    out.push({ label: nice(addDays(a.from, i)), v });
  }
  return out;
}

function bars(items, labelEvery) {
  const max = Math.max(...items.map((i) => i.v), 1);
  return items.map((i, n) => `<div class="tbar" title="${esc(i.label)}: ${peso(i.v)}"><i style="height:${(i.v / max) * 100}%"></i>${n % labelEvery === 0 ? `<span>${esc(i.label)}</span>` : ''}</div>`).join('');
}

export function renderReports() {
  if (!api || !$('repKpis')) return;
  if (loading()) { $('repKpis').innerHTML = skelCards(7); ['repCats', 'repTrend', 'repWeekday', 'repTop'].forEach((id) => { $(id).innerHTML = ''; }); return; }
  const a = analyze($('repFrom').value, $('repTo').value);
  const card = (t, v, cls = '') => `<div class="stat ${cls}"><span>${t}</span><strong>${v}</strong></div>`;
  const left = a.budget - a.total;
  $('repKpis').innerHTML = card('Total spent', peso(a.total)) + card('Daily average', peso(a.avg)) + card('Expenses', a.list.length) +
    card('Budgeted', a.budget ? peso(a.budget) : 'Not set') + (a.budget ? card(left < 0 ? 'Over budget by' : 'Under budget by', peso(Math.abs(left)), left < 0 ? 'bad' : 'good') : '') +
    card('Days over budget', a.overDays, a.overDays ? 'warn' : '') +
    card('Highest spending day', a.bestDay ? `${nice(a.bestDay[0])}<small>${peso(a.bestDay[1])}</small>` : 'None yet');
  $('repCats').innerHTML = a.cats.map(([c, v]) => `<div class="cat-row"><span>${api.icons[c] || ''} ${esc(c)}</span><div class="cat-track"><i style="width:${(v / a.total) * 100}%"></i></div><b>${peso(v)}</b></div>`).join('') || emptyHtml({ title: 'No expenses in this period', text: 'Pick another period, or add an expense.', go: 'addExpense', label: 'Add an expense' });
  const b = buckets(a);
  $('repTrend').innerHTML = bars(b, Math.ceil(b.length / 8));
  $('repWeekday').innerHTML = bars(a.weekday.map((w, i) => ({ label: WEEK[i], v: w.n ? w.sum / w.n : 0 })), 1);
  $('repTop').innerHTML = a.top.slice(0, 5).map((e) => `<li><span>${esc(e.name)}</span><small>${nice(e.key)}</small><b>${peso(e.php)}</b></li>`).join('') || '<li class="muted">None yet</li>';
}

// ---------- Report content shared by the preview and the downloads ----------
const share = (v, total) => (total ? ((v / total) * 100).toFixed(1) + '%' : '0%');

function reportSections(a, f) {
  const left = a.budget - a.total;
  const byMethod = {};
  a.list.forEach((e) => { const k = PAY_LABELS[e.payMethod || 'cash'] || 'Cash'; byMethod[k] = (byMethod[k] || 0) + e.php; });
  const php = (i) => plain(api.convert(i.amount, i.currency, 'PHP'));
  return [
    { title: 'Summary', head: ['Measure', 'Value'], body: [
      ['Total spent', plain(a.total)], ['Number of expenses', String(a.list.length)], ['Daily average', plain(a.avg)],
      ['Budgeted', a.budget ? plain(a.budget) : 'Not set'], [left < 0 ? 'Over budget by' : 'Under budget by', a.budget ? plain(Math.abs(left)) : '-'],
      ['Days over budget', String(a.overDays)], ['Total account balance', plain(f.balance)], ['Credit card amount owed', plain(f.owed || 0)],
      ['Income per month', plain(f.incomeMonthly)], ['Bills and subscriptions per month', plain(f.outMonthly)],
      ['Left after bills', plain(f.incomeMonthly - f.outMonthly)]] },
    { title: 'Spending by category', head: ['Category', 'Total', 'Share'], body: a.cats.map(([c, v]) => [c, plain(v), share(v, a.total)]) },
    { title: 'Spending by payment method', head: ['Method', 'Total', 'Share'],
      body: Object.entries(byMethod).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, plain(v), share(v, a.total)]) },
    { title: 'Ten largest expenses', head: ['Date', 'Name', 'Category', 'Paid with', 'Amount'], body: a.top.slice(0, 10).map((e) => [e.key, e.name, e.category, payText(e), plain(e.php)]) },
    { title: 'Accounts', head: ['Name', 'Type', 'Balance'], body: f.accounts.map((i) => [i.name, i.typeLabel || i.accountType || '', php(i)]) },
    { title: 'Income', head: ['Name', 'How often', 'Amount', 'Next date'], body: f.income.map((i) => [i.name, i.frequency, php(i), i.nextDate]) },
    { title: 'Bills and subscriptions', head: ['Name', 'How often', 'Amount', 'Next due'], body: f.recurring.map((i) => [i.name, i.frequency, php(i), i.nextDate]) }
  ].filter((s) => s.body.length);
}

function expenseTable(a) {
  return { head: ['Date', 'Name', 'Category', 'Paid with', 'Amount', 'Currency', 'Amount in PHP', 'Notes'],
    body: [...a.list].sort((x, y) => x.key.localeCompare(y.key)).map((e) => [e.key, e.name, e.category, payText(e), e.amount, e.currency, e.php.toFixed(2), e.notes || '']) };
}

function financeTable(f) {
  const body = [];
  const add = (type, i) => body.push([type, i.name, i.accountType || i.frequency || '', i.amount, i.currency, api.convert(i.amount, i.currency, 'PHP').toFixed(2), i.nextDate || '']);
  f.accounts.forEach((i) => add('Account', i)); f.income.forEach((i) => add('Income', i));
  f.recurring.forEach((i) => add(i.kind === 'bill' ? 'Bill' : 'Subscription', i));
  return { head: ['Type', 'Name', 'Detail', 'Amount', 'Currency', 'Amount in PHP', 'Next date'], body };
}

// ---------- Downloads ----------
function download(name, blob) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const cell = (v) => {
  if (typeof v === 'number') return String(v);
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // stops spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvBlob = (t) => new Blob(['\uFEFF' + [t.head, ...t.body].map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });

const loadScript = ([src, integrity]) => new Promise((ok, fail) => {
  const s = document.createElement('script');
  s.src = src; s.integrity = integrity; s.crossOrigin = 'anonymous';
  s.onload = ok; s.onerror = () => fail(new Error('Could not load ' + src));
  document.head.appendChild(s);
});

export function buildPdf(jsPDF, a, f, who) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' }), W = pdf.internal.pageSize.getWidth();
  pdf.setFillColor(35, 45, 68); pdf.rect(0, 0, W, 86, 'F');
  pdf.setTextColor(255); pdf.setFontSize(22); pdf.text('FinBud Financial Report', 40, 42);
  pdf.setFontSize(10); pdf.text(`${a.from} to ${a.to}`, 40, 62);
  pdf.text(`Prepared for ${who} on ${api.today()}`, 40, 76);
  reportSections(a, f).forEach((s) => {
    const y = (pdf.lastAutoTable ? pdf.lastAutoTable.finalY : 86) + 26;
    pdf.setTextColor(30); pdf.setFontSize(13); pdf.text(s.title, 40, y);
    pdf.autoTable({ startY: y + 8, head: [s.head], body: s.body, headStyles: { fillColor: [59, 130, 246] }, styles: { fontSize: 9 }, margin: { left: 40, right: 40 } });
  });
  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { pdf.setPage(p); pdf.setFontSize(8); pdf.setTextColor(130); pdf.text(`FinBud  |  Page ${p} of ${pages}`, 40, 820); }
  return pdf;
}

async function downloadPdf(btn) {
  btn.disabled = true;
  try {
    if (!window.jspdf) for (const lib of LIBS) await loadScript(lib);
    const a = analyze($('repFrom').value, $('repTo').value);
    buildPdf(window.jspdf.jsPDF, a, api.getFinance(), api.userName()).save(`FinBud-Report-${a.from}-to-${a.to}.pdf`);
  } catch (e) {
    console.error(e);
    api.toast('Could not create the PDF. Check your connection and try again.', 'error');
  } finally { btn.disabled = false; }
}

// ---------- Preview ----------
const table = (head, body) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

function renderPreview() {
  const a = analyze($('repFrom').value, $('repTo').value), f = api.getFinance();
  document.querySelectorAll('.rep-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'pdf') {
    $('repMeta').textContent = `FinBud-Report-${a.from}-to-${a.to}.pdf`;
    $('repPreviewBody').innerHTML = `<div class="paper"><div class="paper-head"><h3>FinBud Financial Report</h3><p>${a.from} to ${a.to}</p><p>Prepared for ${esc(api.userName())} on ${api.today()}</p></div>` +
      reportSections(a, f).map((s) => `<h4>${esc(s.title)}</h4>${table(s.head, s.body)}`).join('') + '</div>';
    $('repDownload').textContent = 'Download PDF';
    return;
  }
  const t = tab === 'csv' ? expenseTable(a) : financeTable(f), max = 25;
  $('repMeta').textContent = `${tab === 'csv' ? `FinBud-Expenses-${a.from}-to-${a.to}.csv` : `FinBud-Finances-${api.today()}.csv`} - ${t.body.length} row${t.body.length === 1 ? '' : 's'}`;
  $('repPreviewBody').innerHTML = t.body.length
    ? `<div class="csv-wrap">${table(t.head, t.body.slice(0, max))}</div>${t.body.length > max ? `<p class="csv-more">Showing the first ${max} of ${t.body.length} rows. The download has all rows.</p>` : ''}`
    : emptyHtml({ title: 'Nothing to export', text: 'Pick a period that has expenses or finance items.' });
  $('repDownload').textContent = 'Download CSV';
}

function openPreview() { tab = 'pdf'; renderPreview(); $('repModal').classList.add('active'); }
const closePreview = () => $('repModal').classList.remove('active');

export function initReports(options) {
  api = options;
  window.addEventListener('finbud:state', renderReports);
  const setPreset = () => {
    const p = $('repPreset').value;
    if (p !== 'custom') [$('repFrom').value, $('repTo').value] = presetRange(p);
    renderReports();
  };
  $('repPreset').addEventListener('change', setPreset);
  ['repFrom', 'repTo'].forEach((id) => $(id).addEventListener('change', () => {
    if ($('repFrom').value > $('repTo').value) $('repTo').value = $('repFrom').value;
    $('repPreset').value = 'custom'; renderReports();
  }));
  $('repPreview').addEventListener('click', openPreview);
  document.querySelectorAll('.rep-tab').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; renderPreview(); }));
  $('repDownload').addEventListener('click', (e) => {
    const a = analyze($('repFrom').value, $('repTo').value);
    if (tab === 'pdf') return downloadPdf(e.currentTarget);
    if (tab === 'csv') download(`FinBud-Expenses-${a.from}-to-${a.to}.csv`, csvBlob(expenseTable(a)));
    else download(`FinBud-Finances-${api.today()}.csv`, csvBlob(financeTable(api.getFinance())));
  });
  ['closeRep', 'cancelRep'].forEach((id) => $(id).addEventListener('click', closePreview));
  $('repModal').addEventListener('click', (e) => { if (e.target === $('repModal')) closePreview(); });
  setPreset();
}
