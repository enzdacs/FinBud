// Sign in, sign up, Google sign in, email verification and password reset.
import { auth } from './firebase.js';
import { checkPassword as failedRules } from './password-rules.js';
import { setFieldError } from './forms.js';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect,
  GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail, updateProfile, signOut, onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

const $ = (id) => document.getElementById(id);
const forms = ['loginForm', 'signupForm', 'resetForm', 'verifyPanel'].map($);
const notice = $('authNotice');

function say(msg, type = 'error') {
  notice.textContent = msg;
  notice.className = `auth-notice show ${type}`;
  if (type === 'error') { void notice.offsetWidth; notice.classList.add('shake'); }
}
function clearSay() { notice.className = 'auth-notice'; }

function show(form) {
  clearSay();
  forms.forEach((f) => { f.style.display = 'none'; f.classList.remove('enter'); });
  form.style.display = 'block';
  void form.offsetWidth;
  form.classList.add('enter');
}

async function busy(btn, work) {
  btn.classList.add('is-busy'); btn.disabled = true;
  try { await work(); } finally { btn.classList.remove('is-busy'); btn.disabled = false; }
}

// Password strictness comes from js/password-rules.js
function updateMeter() {
  const res = failedRules($('signupPassword').value, $('signupEmail').value, $('signupName').value);
  let score = 0;
  document.querySelectorAll('#pwRules li').forEach((li) => {
    const ok = res[li.dataset.rule]; li.classList.toggle('ok', ok); if (ok) score++;
  });
  const bar = $('pwMeterBar');
  bar.style.width = `${(score / 6) * 100}%`;
  bar.style.background = score < 4 ? '#f87171' : score < 6 ? '#fbbf24' : '#2dd4a7';
  return score === 6;
}
['signupPassword', 'signupEmail', 'signupName'].forEach((id) => $(id).addEventListener('input', updateMeter));

// Switching views
$('showSignup').addEventListener('click', (e) => { e.preventDefault(); show($('signupForm')); });
$('showLogin').addEventListener('click', (e) => { e.preventDefault(); show($('loginForm')); });
$('showReset').addEventListener('click', (e) => { e.preventDefault(); show($('resetForm')); });
$('backToLogin').addEventListener('click', (e) => { e.preventDefault(); show($('loginForm')); });

// Sign up
$('signupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('signupName').value.trim(), email = $('signupEmail').value.trim();
  const pw = $('signupPassword').value;
  if (!name) return setFieldError($('signupName'), 'Enter your name.');
  if (!updateMeter()) return setFieldError($('signupPassword'), 'Meet every rule below: 12 or more characters, upper and lower case, a number and a symbol.');
  if (pw !== $('signupConfirmPassword').value) return setFieldError($('signupConfirmPassword'), 'Passwords do not match. Type the same password again.');
  await busy(e.submitter || e.target.querySelector('.btn-auth'), async () => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pw);
      await updateProfile(cred.user, { displayName: name });
      await sendEmailVerification(cred.user);
      showVerify(cred.user);
    } catch (err) {
      if (err.code === 'auth/email-already-in-use') setFieldError($('signupEmail'), 'This email already has an account. Sign in instead.');
      else if (err.code === 'auth/invalid-email') setFieldError($('signupEmail'), 'Enter a valid email, like name@example.com.');
      else say('Could not create the account. Check your internet and try again.');
    }
  });
});

// Sign in
let fails = 0, lockedUntil = 0;
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (Date.now() < lockedUntil) return say('Too many attempts. Please wait a moment.');
  await busy(e.target.querySelector('.btn-auth'), async () => {
    try {
      const cred = await signInWithEmailAndPassword(auth, $('loginEmail').value.trim(), $('loginPassword').value);
      fails = 0;
      if (!cred.user.emailVerified) { await sendEmailVerification(cred.user).catch(() => {}); showVerify(cred.user); }
    } catch (err) {
      if (++fails >= 5) { lockedUntil = Date.now() + 30000; fails = 0; }
      say(err.code === 'auth/too-many-requests' ? 'Too many attempts. Please try again later.' :
          'Incorrect email or password. Check both, or use Forgot password.');
    }
  });
});

// Google
document.querySelectorAll('[data-google]').forEach((btn) => btn.addEventListener('click', async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (err) {
    if (err.code === 'auth/popup-blocked') return signInWithRedirect(auth, provider);
    if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request')
      say('Google sign in failed. Please try again.');
  }
}));

// Password reset (same message whether or not the account exists)
$('resetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await busy(e.target.querySelector('.btn-auth'), async () => {
    await sendPasswordResetEmail(auth, $('resetEmail').value.trim()).catch(() => {});
    say('If that account exists, a reset link is on its way.', 'success');
  });
});

// Email verification
function showVerify(user) {
  $('verifyEmail').textContent = user.email;
  show($('verifyPanel'));
}
$('verifiedBtn').addEventListener('click', async () => {
  await busy($('verifiedBtn'), async () => {
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) location.reload();
    else say('Not verified yet. Open the link in the email first.');
  });
});
let resendAt = 0;
$('resendBtn').addEventListener('click', async () => {
  if (Date.now() < resendAt) return say('Please wait a minute before requesting another email.');
  try { await sendEmailVerification(auth.currentUser); resendAt = Date.now() + 60000; say('Verification email sent.', 'success'); }
  catch { say('Could not send the email. Please try again later.'); }
});
$('verifySignOut').addEventListener('click', async (e) => { e.preventDefault(); await signOut(auth); show($('loginForm')); });

onAuthStateChanged(auth, (user) => { if (user && !user.emailVerified) showVerify(user); });

// Count up animation for the brand card
const amt = document.querySelector('.bc-amount');
if (amt) {
  const target = +amt.dataset.count, start = performance.now();
  const tick = (t) => {
    const p = Math.min((t - start) / 1400, 1);
    amt.textContent = `₱${Math.round(target * (1 - Math.pow(1 - p, 3))).toLocaleString('en-PH')}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
