// Landing page: scroll reveal, smooth section links, and switching to the sign in screen.
// This module does not import Firebase so it can run before the app finishes loading.
import { enter, leave, reduced, setMotion } from './motion.js';

const KEY = 'finbud_session';
const $ = (id) => document.getElementById(id);
let wantsAuth = false;

// Saved animation choice (Settings > Display)
try { const m = localStorage.getItem('finbud_motion'); if (m === 'full' || m === 'reduced') document.documentElement.dataset.motion = m; } catch (e) { /* storage unavailable */ }

// Returning users skip the landing page without a flash.
try { if (localStorage.getItem(KEY) === '1') document.documentElement.classList.add('has-session'); } catch (e) { /* storage unavailable */ }

export function setSession(on) {
  try { on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
  document.documentElement.classList.toggle('has-session', on);
  if (on) { wantsAuth = false; $('landing').hidden = true; }
}

// Signed out: show the landing page, or the sign in screen when the visitor asked for it
// or an unverified account needs to finish email verification.
export function routeSignedOut(unverifiedUser) {
  const toAuth = wantsAuth || unverifiedUser;
  document.documentElement.classList.remove('has-session');
  try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
  if (toAuth) { $('landing').hidden = true; enter($('authContainer'), 'flex'); }
  else { $('authContainer').style.display = 'none'; enter($('landing')); }
}

export function openAuth(mode) {
  wantsAuth = true;
  const form = mode === 'signup' ? 'signupForm' : 'loginForm';
  const apply = () => { if ($(form).style.display === 'none') $(mode === 'signup' ? 'showSignup' : 'showLogin').click(); };
  leave($('landing'), () => {
    $('landing').hidden = true;
    enter($('authContainer'), 'flex');
    apply();
    setTimeout(apply, 800);   // auth.js may still be loading
  });
}

document.querySelectorAll('[data-auth]').forEach((b) => b.addEventListener('click', () => openAuth(b.dataset.auth)));
$('authHome').addEventListener('click', (e) => { e.preventDefault(); wantsAuth = false; leave($('authContainer'), () => routeSignedOut(false)); });

const landing = $('landing');
document.querySelectorAll('[data-scroll]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  const target = a.getAttribute('href') === '#top' ? landing : landing.querySelector(a.getAttribute('href'));
  if (target) landing.scrollTo({ top: target === landing ? 0 : target.offsetTop - 64, behavior: reduced() ? 'auto' : 'smooth' });
}));

const year = $('lpYear');
if (year) year.textContent = new Date().getFullYear();

const items = landing.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }), { root: landing, threshold: 0.12 });
  items.forEach((el) => io.observe(el));
} else {
  items.forEach((el) => el.classList.add('in'));
}

// Back to top button and active section highlight in the nav
const topBtn = $('lpTop');
const nav = landing.querySelector('.lp-nav'), bar = $('lpProgress'), hero = landing.querySelector('.lp-hero');
let ticking = false;
landing.addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const y = landing.scrollTop, max = landing.scrollHeight - landing.clientHeight;
    topBtn.classList.toggle('show', y > 480);
    nav.classList.toggle('scrolled', y > 24);
    bar.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : 0);
    hero.style.setProperty('--py', `${Math.min(y, 800) * 0.12}px`);
    ticking = false;
  });
}, { passive: true });
topBtn.addEventListener('click', () => landing.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }));
if ('IntersectionObserver' in window) {
  const spy = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    landing.querySelectorAll('.lp-links a, .lp-mobile-nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
  }), { root: landing, rootMargin: '-40% 0px -55% 0px' });
  landing.querySelectorAll('section[id]').forEach((s) => spy.observe(s));
}

// Phone menu with the section links
const menuBtn = $('lpMenuBtn'), mnav = $('lpMobileNav');
const setMenu = (open) => { mnav.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
menuBtn.addEventListener('click', () => setMenu(!mnav.classList.contains('open')));
mnav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

// Tell visitors whose device asks for reduced motion, and let them choose
const banner = $('lpMotion');
if (reduced() && !document.documentElement.dataset.motion) banner.hidden = false;
$('lpMotionOn').addEventListener('click', () => { setMotion('full'); banner.hidden = true; });
$('lpMotionClose').addEventListener('click', () => { banner.hidden = true; });

// Showcase: illustrations that change from one to the next, in step with a progress bar on each tab
const showcase = landing.querySelector('#showcase');
const slides = [...showcase.querySelectorAll('.slide')], tabs = [...showcase.querySelectorAll('.lp-tab')];
let current = 0;
function showSlide(i) {
  current = i;
  slides.forEach((s, n) => { s.classList.toggle('active', n === i); s.classList.toggle('prev', n < i); });
  tabs.forEach((t, n) => { t.classList.remove('active'); if (n === i) { void t.offsetWidth; t.classList.add('active'); } });
}
tabs.forEach((t, n) => t.addEventListener('click', () => showSlide(n)));
tabs.forEach((t) => t.querySelector('i').addEventListener('animationend', () => { if (!reduced() && t.classList.contains('active')) showSlide((current + 1) % slides.length); }));
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([en]) => showcase.classList.toggle('playing', en.isIntersecting), { root: landing, threshold: 0.35 }).observe(showcase);
} else showcase.classList.add('playing');
