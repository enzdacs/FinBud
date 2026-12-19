// Shared helpers for the map functions: sign-in check, rate limit and JSON replies.
// Not a function itself (it lives in a subfolder), only imported by the others.

const cache = new Map();   // token -> { user, expires }
const hits = new Map();    // uid -> { count, reset }
const TOKEN_TTL_MS = 5 * 60 * 1000;
const LIMIT = 60;          // requests per minute per user (per function instance)

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  body: JSON.stringify(body)
});

// Confirms the Firebase ID token with Google. Only verified, enabled users pass.
async function getUser(event) {
  const header = event.headers.authorization || event.headers.Authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const key = process.env.FIREBASE_API_KEY;
  if (!token || !key) return null;

  const cached = cache.get(token);
  if (cached && cached.expires > Date.now()) return cached.user;

  const host = event.headers.host || '';
  const referer = `${/^(localhost|127\.0\.0\.1)/.test(host) ? 'http' : 'https'}://${host}/`;
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Referer: referer },
      body: JSON.stringify({ idToken: token })
    });
    if (!res.ok) return null;
    const user = ((await res.json()).users || [])[0];
    if (!user || !user.emailVerified || user.disabled) return null;
    if (cache.size > 500) cache.clear();
    cache.set(token, { user, expires: Date.now() + TOKEN_TTL_MS });
    return user;
  } catch (e) {
    return null;
  }
}

function limited(uid, scope, max, windowMs) {
  const now = Date.now(), key = `${scope}:${uid}`;
  const entry = hits.get(key);
  if (!entry || entry.reset < now) { hits.set(key, { count: 1, reset: now + windowMs }); return false; }
  entry.count += 1;
  return entry.count > max;
}

// Runs the common checks. Returns { error } to send back, or { user } to continue.
// Options: method (default GET), env (required environment variable), scope, max and windowMs for the rate limit.
async function guard(event, opts = {}) {
  const { method = 'GET', env = 'GEOAPIFY_API_KEY', scope = 'maps', max = LIMIT, windowMs = 60000 } = opts;
  if (event.httpMethod !== method) return { error: json(405, { error: 'Method not allowed' }) };
  const user = await getUser(event);
  if (!user) return { error: json(401, { error: 'Please sign in with a verified account' }) };
  if (limited(user.localId, scope, max, windowMs)) return { error: json(429, { error: 'Too many requests. Please slow down.' }) };
  if (!process.env[env]) return { error: json(500, { error: 'Service not configured' }) };
  return { user };
}

module.exports = { json, guard };
