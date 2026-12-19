// Account balances as a ledger: a starting balance, plus everything recorded after it.
// Debit accounts and e-wallets: balance = start + money in - money out.
// Credit cards: the balance is the amount owed = start + charges - payments.
const stamp = (x) => {
  const t = x.createdAt || x.date;
  return t && t.toDate ? t.toDate().toISOString() : '';
};

// When the starting balance was set. Older accounts use the day they were created.
export const baseAt = (acc) => acc.balanceAt || stamp({ createdAt: acc.createdAt });

// Everything that moved this account after its starting balance.
// expenses: expenses paid with the account. txns: deposits, income and bill payments for it.
// delta is the change in funds (positive means money in) in the account's own currency.
export function movements(acc, expenses, txns, convert, dateOf) {
  const from = baseAt(acc), cur = acc.currency || 'PHP', out = [];
  expenses.forEach((e) => out.push({ at: stamp(e), date: dateOf(e), label: e.name, sub: e.category, type: 'expense', delta: -convert(e.amount, e.currency, cur) }));
  txns.forEach((t) => {
    const into = t.type === 'deposit' || t.type === 'income';
    out.push({ at: stamp(t), date: t.date, label: t.name, sub: t.adjustment ? 'Balance adjustment' : { deposit: 'Deposit', income: 'Income', bill: 'Bill payment', withdrawal: 'Withdrawal' }[t.type] || 'Transaction',
      type: t.type, delta: (into ? 1 : -1) * convert(t.amount, t.currency, cur) });
  });
  return out.filter((m) => m.at >= from).sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
}

// Current balance: funds for debit accounts and wallets, amount owed for credit cards.
export function balanceOf(acc, list) {
  const net = list.reduce((s, m) => s + m.delta, 0);
  return acc.accountType === 'credit' ? acc.amount - net : acc.amount + net;
}
