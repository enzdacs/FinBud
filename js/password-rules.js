// Password rules shared by sign up and the Settings page.
const COMMON = ['password', 'passw0rd', 'qwerty', '123456', 'letmein', 'welcome', 'iloveyou', 'admin', 'finbud'];

export function checkPassword(pw, email = '', name = '') {
  const local = (email || '').split('@')[0].toLowerCase();
  const lower = pw.toLowerCase();
  const nameParts = (name || '').toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
  return {
    len: pw.length >= 12,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    digit: /\d/.test(pw),
    symbol: /[^A-Za-z0-9\s]/.test(pw),
    safe: !/\s/.test(pw) && !(local.length >= 3 && lower.includes(local)) &&
          !nameParts.some((p) => lower.includes(p)) && !COMMON.some((c) => lower.includes(c))
  };
}

// Marks each rule in a checklist and fills the strength bar. Returns true when every rule passes.
export function paintChecklist(result, listEl, barEl) {
  let score = 0;
  listEl.querySelectorAll('li').forEach((li) => {
    const ok = result[li.dataset.rule];
    li.classList.toggle('ok', ok);
    if (ok) score++;
  });
  barEl.style.width = `${(score / 6) * 100}%`;
  barEl.style.background = score < 4 ? '#f87171' : score < 6 ? '#fbbf24' : '#2dd4a7';
  return score === 6;
}
