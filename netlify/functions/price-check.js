// Price check powered by the Gemini API (free tier). The API key stays on the server.
// The free tier has no web search, so results are AI estimates, not live listings.
const { json, guard } = require('./lib/auth');

// Tried in order. If a model is retired (404), busy (429, 503) or fails, the next one is used.
// Override without code changes: set GEMINI_MODELS in Netlify, for example "gemini-3.5-flash-lite,gemini-3.8-flash".
const DEFAULT_MODELS = 'gemini-3.5-flash-lite,gemini-3.8-flash,gemini-3.6-flash';
const COUNTRIES = {
  PH: ['Philippines', 'PHP'], US: ['United States', 'USD'], GB: ['United Kingdom', 'GBP'], JP: ['Japan', 'JPY'],
  SG: ['Singapore', 'SGD'], AU: ['Australia', 'AUD'], CA: ['Canada', 'CAD'], KR: ['South Korea', 'KRW'],
  AE: ['United Arab Emirates', 'AED'], DE: ['Germany', 'EUR'], FR: ['France', 'EUR']
};
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_B64 = 450000;       // about 330 KB of image data
const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

const SYSTEM_PROMPT = `You are a shopping price assistant. You cannot browse the internet, so base every answer on your general knowledge of typical retail prices and say so through the confidence field.
Given a product (text and/or a photo) and a country, estimate the typical price in that country's local currency and where people usually buy it there.
Reply with ONE JSON object only, exactly in this shape:
{"product":"short product name","identified":true,"currency":"ISO code","low":number,"typical":number,"high":number,"confidence":"low"|"medium"|"high","notes":"one or two short sentences, max 200 characters","where":[{"name":"well-known real retailer or marketplace in that country","type":"online"|"store"|"social","tip":"max 80 characters"}],"alternatives":[{"name":"similar product","approx":number}],"searchTerms":"best short search phrase"}
Rules: prices are for new items unless the product is clearly secondhand; low <= typical <= high; at most 6 entries in "where" and 3 in "alternatives"; never include URLs; never invent shops; if the photo or text does not show a purchasable product set "identified" to false and use 0 for prices; keep it brief.`;

const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);

function clean(raw, currency) {
  let low = num(raw.low), typical = num(raw.typical), high = num(raw.high);
  [low, typical, high] = [low, typical, high].sort((a, b) => a - b);
  return {
    product: str(raw.product, 80) || 'Unknown product',
    identified: raw.identified !== false && typical > 0,
    currency,
    low, typical, high,
    confidence: ['low', 'medium', 'high'].includes(raw.confidence) ? raw.confidence : 'low',
    notes: str(raw.notes, 220),
    where: (Array.isArray(raw.where) ? raw.where : []).slice(0, 6).map((w) => ({
      name: str(w && w.name, 40), type: ['online', 'store', 'social'].includes(w && w.type) ? w.type : 'store', tip: str(w && w.tip, 90) })).filter((w) => w.name),
    alternatives: (Array.isArray(raw.alternatives) ? raw.alternatives : []).slice(0, 3).map((a) => ({ name: str(a && a.name, 60), approx: num(a && a.approx) })).filter((a) => a.name),
    searchTerms: str(raw.searchTerms, 80)
  };
}

async function askGemini(model, apiKey, parts) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: ctl.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 700, responseMimeType: 'application/json' }
      })
    });
  } finally { clearTimeout(timer); }
}

exports.handler = async (event) => {
  const limit = Number(process.env.AI_DAILY_LIMIT) || 30;
  const { error } = await guard(event, { method: 'POST', env: 'GEMINI_API_KEY', scope: 'price', max: limit, windowMs: 24 * 60 * 60 * 1000 });
  if (error) return error;

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Invalid request' }); }

  const country = COUNTRIES[body.country] ? body.country : null;
  const query = str(body.query, 120);
  const image = typeof body.image === 'string' ? body.image : '';
  const mime = body.mime;
  if (!country) return json(400, { error: 'Choose a supported country' });
  if (!query && !image) return json(400, { error: 'Enter an item or add a photo' });
  if (image && (!IMAGE_TYPES.includes(mime) || image.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(image))) {
    return json(400, { error: 'The photo is not valid or is too large' });
  }

  const [countryName, currency] = COUNTRIES[country];
  const cacheKey = !image ? `${country}|${query.toLowerCase().replace(/\s+/g, ' ')}` : null;
  if (cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return json(200, { ...hit.result, cached: true });
  }

  const parts = [];
  if (image) parts.push({ inlineData: { mimeType: mime, data: image } });
  parts.push({ text: `Country: ${countryName} (${currency}).${query ? ` Product: ${query}` : ' Identify the product in the photo.'}` });

  const models = (process.env.GEMINI_MODELS || DEFAULT_MODELS).split(',').map((m) => m.trim()).filter(Boolean);
  let busy = false;
  for (const model of models) {
    try {
      const res = await askGemini(model, process.env.GEMINI_API_KEY, parts);
      if (res.status === 429 || res.status === 503) { busy = true; continue; }
      if (!res.ok) { console.error(`Gemini ${model} returned ${res.status}`); continue; }   // retired, unavailable or rejected: try the next model
      const data = await res.json();
      const text = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts &&
        data.candidates[0].content.parts.map((p) => p.text || '').join('');
      if (!text) continue;
      let raw;
      try { raw = JSON.parse(text); } catch (e) { continue; }
      const result = clean(raw, currency);
      result.model = model;
      if (cacheKey && result.identified) {
        if (cache.size > 300) cache.clear();
        cache.set(cacheKey, { result, expires: Date.now() + CACHE_MS });
      }
      return json(200, result);
    } catch (e) {
      console.error(`Gemini ${model} failed: ${e.name}`);
    }
  }
  return busy
    ? json(429, { error: 'The price assistant has reached its free limit for now. Please try again later.' })
    : json(502, { error: 'The price assistant is unavailable right now. Please try again.' });
};
