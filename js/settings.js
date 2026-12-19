// Settings page: profile, email, password and account deletion.
import { auth, db } from './firebase.js';
import { EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup,
  updateProfile, updatePassword, verifyBeforeUpdateEmail, deleteUser }
  from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { collection, query, where, getDocs, writeBatch, doc }
  from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { checkPassword, paintChecklist } from './password-rules.js';
import { confirmDialog } from './dialog.js';
import { setMotion } from './motion.js';
import { requireOnline } from './status.js';
import { setFieldError } from './forms.js';

const COLLECTIONS = ['expenses', 'budgets', 'budgetPlans', 'finances'];
let toast = () => {};

const $ = (id) => document.getElementById(id);
const usesPassword = (u) => u.providerData.some((p) => p.providerId === 'password');

const MESSAGES = {
  'auth/wrong-password': 'Incorrect password. Re-enter your current password.',
  'auth/invalid-credential': 'Incorrect password. Re-enter your current password.',
  'auth/email-already-in-use': 'That email already has an account. Use a different email.',
  'auth/invalid-email': 'Enter a valid email, like name@example.com.',
  'auth/requires-recent-login': 'For security, sign out and sign in again, then retry.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/popup-closed-by-user': 'Google confirmation was cancelled. Try again to continue.'
};
const fail = (e, fallback, field) => {
  const wrong = e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential';
  if (wrong && field) return setFieldError($(field), 'Incorrect password. Re-enter your current password.');
  toast(MESSAGES[e.code] || fallback, 'error');
};

async function confirmIdentity(user, password) {
  if (usesPassword(user)) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  else await reauthenticateWithPopup(user, new GoogleAuthProvider());
}

async function busy(form, work) {
  if (!requireOnline(toast, 'Saving')) return;
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  try { await work(); } finally { btn.disabled = false; }
}

function showSection(name) {
  document.querySelectorAll('.settings-link').forEach((b) => b.classList.toggle('active', b.dataset.section === name));
  document.querySelectorAll('.settings-panel').forEach((p) => {
    const on = p.dataset.panel === name;
    p.classList.toggle('active', on);
    if (on) { p.style.animation = 'none'; void p.offsetWidth; p.style.animation = ''; }
  });
}

export function renderSettings() {
  const user = auth.currentUser;
  if (!user) return;
  const password = usesPassword(user);
  $('stName').value = user.displayName || '';
  $('stEmailShown').textContent = user.email;
  $('stEmailShown2').textContent = user.email;
  $('stProvider').textContent = password ? 'Email and password' : 'Google';
  const paint = () => {
    const ok = auth.currentUser && auth.currentUser.emailVerified;
    $('stVerified').textContent = ok ? 'Verified' : 'Not verified yet';
    $('stVerified').className = `st-badge ${ok ? 'ok' : 'warn'}`;
  };
  paint();
  user.reload().then(paint).catch(() => {});
  document.querySelectorAll('[data-needs-password]').forEach((el) => { el.hidden = !password; });
  document.querySelectorAll('[data-google-only]').forEach((el) => { el.hidden = password; });
}

async function deleteAllData(uid) {
  for (const name of COLLECTIONS) {
    const docs = (await getDocs(query(collection(db, name), where('userId', '==', uid)))).docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(doc(db, name, d.id)));
      await batch.commit();
    }
  }
}

export function initSettings(options) {
  toast = options.toast;
  document.querySelectorAll('.settings-link').forEach((b) => b.addEventListener('click', () => showSection(b.dataset.section)));

  try { $('stMotion').value = localStorage.getItem('finbud_motion') || 'auto'; } catch (e) { /* storage unavailable */ }
  $('stMotion').addEventListener('change', (e) => { setMotion(e.target.value); toast('Saved. The change applies right away.', 'success'); });

  $('stProfileForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('stName').value.trim();
    if (!name) return toast('Please enter your name', 'error');
    busy(e.target, async () => {
      try { await updateProfile(auth.currentUser, { displayName: name.slice(0, 60) }); toast('Profile saved. Your new name shows across FinBud.', 'success'); }
      catch (err) { console.error(err); fail(err, 'Could not update your profile. Try again in a moment.'); }
    });
  });

  $('stEmailForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const user = auth.currentUser, next = $('stNewEmail').value.trim();
    if (!next) return toast('Please enter the new email', 'error');
    busy(e.target, async () => {
      try {
        await confirmIdentity(user, $('stEmailPw').value);
        await verifyBeforeUpdateEmail(user, next);
        e.target.reset();
        toast('Check your new inbox. Your email changes after you open the link we sent.', 'success');
      } catch (err) { console.error(err); fail(err, 'Could not change your email. Try again in a moment.', 'stEmailPw'); }
    });
  });

  const meter = () => paintChecklist(checkPassword($('stNewPw').value, auth.currentUser && auth.currentUser.email, auth.currentUser && auth.currentUser.displayName), $('stPwRules'), $('stPwBar'));
  $('stNewPw').addEventListener('input', meter);
  $('stPasswordForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!meter()) return setFieldError($('stNewPw'), 'Meet every rule below: 12 or more characters, upper and lower case, a number and a symbol.');
    if ($('stNewPw').value !== $('stNewPw2').value) return setFieldError($('stNewPw2'), 'Passwords do not match. Type the same password again.');
    busy(e.target, async () => {
      try {
        await confirmIdentity(user, $('stCurPw').value);
        await updatePassword(user, $('stNewPw').value);
        e.target.reset(); meter();
        toast('Password changed. Use it the next time you sign in.', 'success');
      } catch (err) { console.error(err); fail(err, 'Could not change your password. Try again in a moment.', 'stCurPw'); }
    });
  });

  $('stDeleteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!$('stDelConfirm').checked) return setFieldError($('stDelConfirm'), 'Tick the box to confirm you understand this is permanent.');
    busy(e.target, async () => {
      const sure = await confirmDialog({
        title: 'Delete your account?',
        message: 'This permanently deletes your expenses, budgets, plans, accounts, bills and your login. This cannot be undone.',
        confirmText: 'Delete everything', danger: true
      });
      if (!sure) return;
      try {
        await confirmIdentity(user, $('stDelPw').value);
        await deleteAllData(user.uid);
        await deleteUser(user);
        toast('Account deleted. All your data was removed.', 'success');
      } catch (err) { console.error(err); fail(err, 'Could not delete your account. Try again in a moment.', 'stDelPw'); }
    });
  });
}
