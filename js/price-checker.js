// Price Checker: AI price estimate for an item (text or photo) plus live search links.
// The AI call goes through /api/price-check so the Gemini key stays on the server.
import { auth } from './firebase.js';
import { requireOnline } from './status.js';
import { setFieldError, clearFieldError } from './forms.js';

const CACHE_KEY = 'finbud_pc_cache', USAGE_KEY = 'finbud_pc_usage';
const CACHE_DAYS = 7, DAILY_SOFT_LIMIT = 25;
const G = ['Google', 'https://www.google.com/search?q=', ' price'];
const REDDIT = ['Reddit', 'https://www.reddit.com/search/?q=', ''];
const TIKTOK = ['TikTok', 'https://www.tiktok.com/search?q=', ''];
const FB = ['Facebook Marketplace', 'https://www.facebook.com/marketplace/search/?query=', ''];
const PLATFORMS = {
  PH: [['Shopee', 'https://shopee.ph/search?keyword=', ''], ['Lazada', 'https://www.lazada.com.ph/catalog/?q=', ''], TIKTOK, FB, ['Carousell', 'https://www.carousell.ph/search/', ''], REDDIT, G],
  SG: [['Shopee', 'https://shopee.sg/search?keyword=', ''], ['Lazada', 'https://www.lazada.sg/catalog/?q=', ''], ['Carousell', 'https://www.carousell.sg/search/', ''], ['Amazon', 'https://www.amazon.sg/s?k=', ''], REDDIT, G],
  US: [['Amazon', 'https://www.amazon.com/s?k=', ''], ['eBay', 'https://www.ebay.com/sch/i.html?_nkw=', ''], FB, TIKTOK, REDDIT, G],
  GB: [['Amazon', 'https://www.amazon.co.uk/s?k=', ''], ['eBay', 'https://www.ebay.co.uk/sch/i.html?_nkw=', ''], REDDIT, G],
  JP: [['Amazon', 'https://www.amazon.co.jp/s?k=', ''], ['Mercari', 'https://jp.mercari.com/search?keyword=', ''], REDDIT, G],
  AU: [['Amazon', 'https://www.amazon.com.au/s?k=', ''], ['eBay', 'https://www.ebay.com.au/sch/i.html?_nkw=', ''], REDDIT, G],
  CA: [['Amazon', 'https://www.amazon.ca/s?k=', ''], ['eBay', 'https://www.ebay.ca/sch/i.html?_nkw=', ''], REDDIT, G]
};
const FALLBACK = [TIKTOK, REDDIT, G];

let api = null;
let image = null;   // { data, mime, preview }

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);

function money(n, code) {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: code, maximumFractionDigits: n >= 100 ? 0 : 2 }).format(n); }
  catch (e) { return `${code} ${n.toFixed(2)}`; }
}

// Small localStorage helpers (all wrapped, storage can be unavailable)
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
const usage = () => { const u = read(USAGE_KEY, {}); return u.date === today() ? u : { date: today(), count: 0 }; };
function showUsage() { $('pcUsage').textContent = `AI checks today: ${usage().count} of ${DAILY_SOFT_LIMIT}`; }

function platformsFor(country) { return PLATFORMS[country] || FALLBACK; }
function linkFor(p, term) { return p[1] + encodeURIComponent(term + p[2]); }

function renderResult(r, ctx) {
  const rate = (v) => (r.currency === 'PHP' ? null : api.convert(v, r.currency, 'PHP'));
  const span = r.high - r.low, pos = (v) => (span > 0 ? Math.min(100, Math.max(0, ((v - r.low) / span) * 100)) : 50);
  const term = r.searchTerms || ctx.query || r.product;
  const plats = platformsFor(ctx.country);
  let verdict = '';
  if (ctx.seen > 0 && r.identified) {
    const diff = ((ctx.seen - r.typical) / r.typical) * 100;
    const [cls, text] = ctx.seen <= r.typical * 0.9 ? ['good', 'Good price'] : ctx.seen <= r.typical * 1.1 ? ['fair', 'Fair price'] : ctx.seen <= r.high ? ['warn', 'A bit high'] : ['bad', 'Overpriced'];
    verdict = `<div class="pc-verdict ${cls}"><b>${text}</b><span>${money(ctx.seen, r.currency)} is ${Math.abs(diff).toFixed(0)}% ${diff >= 0 ? 'above' : 'below'} the estimated typical price.</span></div>`;
  }
  const where = r.where.map((w) => {
    const p = plats.find((x) => w.name.toLowerCase().includes(x[0].toLowerCase()));
    const inner = `<b>${esc(w.name)}</b><small>${esc(w.type)}${w.tip ? ' &middot; ' + esc(w.tip) : ''}</small>`;
    return p ? `<a class="pc-where" href="${linkFor(p, term)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : `<div class="pc-where">${inner}</div>`;
  }).join('');
  const alts = r.alternatives.map((a) => `<li><span>${esc(a.name)}</span><b>${a.approx ? money(a.approx, r.currency) : ''}</b></li>`).join('');
  $('pcResult').innerHTML = !r.identified
    ? `<div class="pc-card"><h3>Could not identify a product</h3><p class="pc-note">${esc(r.notes || 'Try a clearer photo or a more specific name, for example the brand and model.')}</p></div>`
    : `<div class="pc-card">
      <div class="pc-head"><h3>${esc(r.product)}</h3><span class="pc-conf ${r.confidence}">${r.confidence} confidence</span></div>
      <div class="pc-range"><div class="pc-nums"><span>${money(r.low, r.currency)}</span><b>${money(r.typical, r.currency)}<small>typical</small></b><span>${money(r.high, r.currency)}</span></div>
        <div class="pc-bar"><i class="t" style="left:${pos(r.typical)}%"></i>${ctx.seen > 0 ? `<i class="s" style="left:${pos(ctx.seen)}%"></i>` : ''}</div>
        ${rate(r.typical) ? `<p class="pc-php">About ${money(rate(r.low), 'PHP')} to ${money(rate(r.high), 'PHP')} in pesos</p>` : ''}</div>
      ${verdict}
      ${r.notes ? `<p class="pc-note">${esc(r.notes)}</p>` : ''}
      ${where ? `<h4>Where to find it</h4><div class="pc-wheres">${where}</div>` : ''}
      <h4>Check live listings</h4>
      <div class="pc-links">${plats.map((p) => `<a href="${linkFor(p, term)}" target="_blank" rel="noopener noreferrer">${esc(p[0])}</a>`).join('')}</div>
      ${alts ? `<h4>Similar items</h4><ul class="pc-alts">${alts}</ul>` : ''}
      <p class="pc-foot">${ctx.cached ? 'Saved result. ' : ''}Estimates come from AI general knowledge, not live listings. Open a live listing to confirm the current price.</p></div>`;
  $('pcResult').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function resizeImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
    const scale = Math.min(1, 640 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const preview = c.toDataURL('image/jpeg', 0.7);
    return { data: preview.split(',')[1], mime: 'image/jpeg', preview };
  } finally { URL.revokeObjectURL(url); }
}

function setImage(next) {
  image = next;
  $('pcPhotoPreview').hidden = !next;
  $('pcPhotoImg').src = next ? next.preview : '';
}

async function check() {
  const query = $('pcItem').value.trim(), country = $('pcCountry').value, seen = parseFloat($('pcSeen').value) || 0;
  clearFieldError($('pcItem'));
  if (!query && !image) return setFieldError($('pcItem'), 'Enter an item name, or add a photo of it.');
  const ctx = { query, country, seen };

  const key = `${country}|${query.toLowerCase().replace(/\s+/g, ' ')}`;
  const cache = read(CACHE_KEY, {});
  if (!image && cache[key] && Date.now() - cache[key].t < CACHE_DAYS * 864e5) return renderResult(cache[key].r, { ...ctx, cached: true });

  if (!requireOnline(api.toast, 'The price check')) return;
  if (usage().count >= DAILY_SOFT_LIMIT) return api.toast('Daily AI check limit reached. Saved results still work.', 'error');
  const btn = $('pcCheck');
  btn.disabled = true; btn.classList.add('is-busy');
  $('pcResult').innerHTML = '<div class="pc-card pc-skeleton"><i></i><i></i><i></i></div>';
  try {
    const token = await auth.currentUser.getIdToken();
    const res = await fetch('/api/price-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, country, image: image && image.data, mime: image && image.mime })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    const u = usage(); u.count += 1; write(USAGE_KEY, u); showUsage();
    if (!image && data.identified) {
      const keys = Object.keys(cache);
      if (keys.length > 40) delete cache[keys[0]];
      cache[key] = { t: Date.now(), r: data }; write(CACHE_KEY, cache);
    }
    renderResult(data, ctx);
  } catch (e) {
    $('pcResult').innerHTML = `<div class="pc-card"><h3>Price check unavailable</h3><p class="pc-note">${esc(e.message)}</p></div>`;
  } finally { btn.disabled = false; btn.classList.remove('is-busy'); }
}

export function initPriceChecker(options) {
  api = options;
  showUsage();
  $('pcCheck').addEventListener('click', check);
  $('pcItem').addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
  $('pcPhoto').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) return api.toast('Please choose an image file', 'error');
    try { setImage(await resizeImage(file)); } catch (err) { api.toast('Could not read that image', 'error'); }
    e.target.value = '';
  });
  $('pcPhotoRemove').addEventListener('click', () => setImage(null));
}
