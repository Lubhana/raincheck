// The money tracker's logic: reading messages and statements, spotting patterns, and five agents.
// Shared by the browser and the server. Pure functions only.
import { odds, chance, advise, match, readLoan, KINDS as LOANS } from './loans.js';
import { inr, iso, dm, add, parseDay, clean, sim, weeks, spend, safeDaily, amountIn, dateIn, sample, CATS, FIXED, MON, understand, act as coreAct } from './engine.js';
export const INCOME = ['Salary', 'Business', 'Refund', 'Other income'];
export const KINDS = { bank: 'Bank', cash: 'Cash', wallet: 'Wallet', savings: 'Savings', card: 'Credit card' };
const WORDS = [
  ['Subscriptions', /netflix|spotify|prime|hotstar|youtube|subscription|gym|fitclub|streambox|tunebox|icloud|membership/], ['Groceries', /grocer|vegetable|sabzi|supermarket|bigbasket|blinkit|zepto|instamart|dmart|milk|fruit|kirana/],
  ['Food', /food|lunch|dinner|breakfast|snack|chips|tea|chai|coffee|pizza|burger|biryani|restaurant|swiggy|zomato|cafe|juice|sweets|thali|vada|dosa/], ['Transport', /auto|cab|uber|ola\b|rapido|metro|bus\b|train|petrol|diesel|fuel|parking|toll|fastag|rickshaw/],
  ['Travel', /flight|hotel|trip|irctc|makemytrip|goibibo|airbnb|holiday/], ['Rent', /\brent\b/], ['EMI', /\bemi\b|loan/], ['Insurance', /insurance|\blic\b|premium/], ['Bills', /bill|electricity|recharge|wifi|broadband|airtel|jio|gas\b|water|postpaid|maintenance/],
  ['Health', /medicine|doctor|hospital|pharma|chemist|clinic|dentist|apollo|1mg/], ['Education', /book|course|fees|tuition|school|college|exam/], ['Fun', /movie|game|concert|party|pvr|bookmyshow|bowling/], ['Gifts', /gift|donation|birthday|flowers/], ['Shopping', /amazon|flipkart|myntra|ajio|shirt|shoes|clothes|dress|phone|laptop|cover|bag\b|nykaa|meesho/]];
const EARN = [['Salary', /salary|payroll|stipend/], ['Refund', /refund|cashback|reversal/], ['Business', /client|invoice|sale|freelance|business/]];
export const guess = (note, kind = 'out') => { const n = (note || '').toLowerCase(); return (kind === 'in' ? EARN : WORDS).find(w => w[1].test(n))?.[0] || (kind === 'in' ? 'Other income' : 'Other'); };
export const norm = s => (s || '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
const sum = L => L.reduce((t, x) => t + x.amount, 0);

// ---------- Reading dates, bank messages and statements ----------
export function readDate(s, now) {
  s = String(s || '').trim(); let m = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(s), y, mo, d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]; else if ((m = /\b(\d{1,2})[-/. ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/. ,]*(\d{4}|\d{2})?\b/i.exec(s))) { d = +m[1]; mo = MON.findIndex(x => x.slice(0, 3).toLowerCase() === m[2].toLowerCase()) + 1; y = m[3] ? +m[3] : now.getFullYear(); } else if ((m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(s))) [d, mo, y] = [+m[1], +m[2], +m[3]]; else return null;
  if (y < 100) y += 2000; const t = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return parseDay(t) && y >= 2000 && parseDay(t) <= add(now, 1) ? t : null;
}
export function parseSMS(text, now) {
  const rows = [], skipped = [];
  for (const raw of String(text).split(/\n+/)) {
    const t = raw.trim(); if (!t) continue; const L = t.toLowerCase(), a = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(t);
    const out = /\b(debited|spent|paid|sent|withdrawn|purchase|deducted|dr\b)/.exec(L), into = /\b(credited|received|deposited|refunded|cr\b)/.exec(L);
    if (!a || (!out && !into) || /\botp\b|one time password|has requested|will be debited|is due|payment due|overdue|pre-?approved|eligible|failed|declined/.test(L)) { skipped.push(t.slice(0, 80)); continue; }
    const kind = out && (!into || out.index < into.index) ? 'out' : 'in', rest = t.slice(0);
    const who = (kind === 'out' ? /(?:\bat|\bto|\btowards|info:?|vpa|;)\s+(?:vpa\s+|upi[/-])?([a-z][\w.&@ '-]{1,40}?)(?=\s+(?:on|ref|upi|via|using|avl|avbl|bal|from|credited|not you)\b|[.;,(]|\s*$)/i : /(?:\bfrom|\bby)\s+(?:vpa\s+)?([a-z][\w.&@ '-]{1,40}?)(?=\s+(?:on|ref|upi|via|to|avl|bal)\b|[.;,(]|\s*$)/i).exec(rest);
    let note = (who?.[1] || '').replace(/@.*/, '').replace(/^(a\/c|ac|acct|your|account|card)\b.*/i, '').trim(); note = note ? note[0].toUpperCase() + note.slice(1) : /atm|withdrawn/.test(L) ? 'Cash withdrawal' : kind === 'in' ? 'Money received' : 'Payment';
    const amount = parseFloat(a[1].replace(/,/g, '')); if (amount > 0) rows.push({ kind, amount, note: note.slice(0, 60), day: readDate(t, now) || iso(now), category: guess(t.includes('salary') || /salary/i.test(t) ? 'salary' : note, kind) });
  }
  return { rows, skipped };
}
export function csvRows(text) {
  const R = [[]]; let c = '', q = false; const first = text.split('\n').slice(0, 30).join('\n'), sep = [',', ';', '\t'].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === sep) { R.at(-1).push(c.trim()); c = ''; } else if (ch === '\n') { R.at(-1).push(c.replace(/\r$/, '').trim()); c = ''; R.push([]); } else c += ch; }
  R.at(-1).push(c.trim()); return R.filter(r => r.some(x => x));
}
export function parseCSV(text, now) {
  const R = csvRows(String(text).replace(/^\uFEFF/, '')), H = [/date/i, /narration|description|particular|details|remark|merchant|payee|note/i, /withdraw|debit|\bdr\b|paid out|spent/i, /deposit|credit(?! card)|\bcr\b|paid in|received/i, /^amount|amount|value\s*\(/i, /type|dr\s*\/\s*cr/i];
  const hi = R.findIndex(r => r.some(x => H[0].test(x)) && r.some(x => H[2].test(x) || H[4].test(x))); if (hi < 0) return { rows: [], skipped: R.length, error: "I couldn't find the column names. The file needs a date column and an amount, or debit and credit, column." };
  const h = R[hi], ty = h.findIndex(x => H[5].test(x)), at = i => h.findIndex((x, j) => H[i].test(x) && j !== ty), D = at(0), N = at(1), O = at(2), I = at(3), A = O >= 0 && I >= 0 ? -1 : at(4), rows = []; let skipped = 0;
  const num = s => { const n = parseFloat(String(s || '').replace(/[₹,\s]|rs\.?|inr/gi, '').replace(/^\((.*)\)$/, '-$1')); return Number.isFinite(n) ? n : 0; };
  for (const r of R.slice(hi + 1)) {
    const day = readDate(r[D], now); let kind, amount;
    if (A < 0) { const o = num(r[O]), i = num(r[I]); kind = o ? 'out' : 'in'; amount = Math.abs(o || i); } else { const v = num(r[A]), t = `${ty >= 0 ? r[ty] : ''} ${r[A]}`; amount = Math.abs(v); kind = /\bcr\b|credit|deposit/i.test(t) ? 'in' : /\bdr\b|debit|withdraw/i.test(t) || v < 0 || !R.slice(hi + 1).some(x => num(x[A]) < 0) ? 'out' : 'in'; }
    if (!day || !(amount > 0)) { skipped++; continue; }
    // Statement text can hold reference and account numbers, so long digit runs are dropped.
    const note = (r[N] || 'Payment').replace(/\d{5,}/g, '').replace(/^(upi|neft|imps|pos|ach|nach)[\s/-]+/i, '').replace(/[-/\s]{2,}/g, ' ').replace(/@\w+/g, '').replace(/[\s,;:/-]+$/, '').trim().slice(0, 60) || 'Payment'; rows.push({ kind, amount, note, day, category: guess(r[N], kind) });
  }
  return { rows, skipped };
}

// ---------- Patterns ----------
export function recurring(txns, dues = []) {
  const G = {}; for (const t of txns) if (t.kind === 'out' && norm(t.note)) (G[norm(t.note)] ??= []).push(t); const known = dues.map(d => norm(d.n)).filter(Boolean), out = [];
  for (const [k, L] of Object.entries(G)) {
    L.sort((a, b) => a.day < b.day ? -1 : 1); if (L.length < 2 || known.some(d => d === k)) continue; const a = L.map(x => x.amount);
    if (Math.max(...a) > Math.min(...a) * 1.2 || L.some((x, i) => i && (daysBetween(L[i - 1].day, x.day) < 25 || daysBetween(L[i - 1].day, x.day) > 36))) continue;
    out.push({ n: L.at(-1).note, a: L.at(-1).amount, d: Math.min(28, +L.at(-1).day.slice(8)), last: L.at(-1).day, seen: L.length, category: L.at(-1).category });
  }
  return out.sort((a, b) => b.a - a.a);
}
export const balances = M => M.accounts.reduce((t, a) => { if (['bank', 'cash', 'wallet'].includes(a.kind)) t.spendable += a.balance; else if (a.kind === 'savings') t.savings += a.balance; else t.owed -= a.balance; return t; }, { spendable: 0, savings: 0, owed: 0 });
// Everyday spending: a daily average over up to 30 full days, without rent, bills and other fixed costs.
export function average(txns, now) {
  const t = iso(now), past = txns.filter(x => x.day < t); if (!past.length) return null; const span = Math.min(30, daysBetween(past.reduce((a, x) => x.day < a ? x.day : a, t), t)); if (span < 7) return null; const from = iso(add(now, -span));
  return Math.round(sum(past.filter(x => x.day >= from && x.kind === 'out' && !FIXED.includes(x.category))) / span / 10) * 10;
}
export function sync(S, M, now) {
  if (!M.accounts.length) return S; const N = structuredClone(S), avg = average(M.txns, now); N.balance = Math.round(balances(M).spendable); if (avg !== null) N.daily = avg;
  for (const a of M.accounts) if (a.kind === 'card') { const owed = Math.max(0, Math.round(-a.balance)), d = N.debts.find(x => x.n === a.name && x.lim > 0); if (d) { d.bal = owed; if (a.lim > 0) d.lim = a.lim; } else if (a.lim > 0) N.debts.push({ n: a.name, lim: a.lim, bal: owed, apr: 40, min: 0 }); }
  // Anything already paid from the tracker counts as paid this month.
  for (const t of M.txns) if (t.kind !== 'in' && t.day >= iso(add(now, -40))) { const d = N.dues.find(x => norm(x.n) && norm(x.n) === norm(t.note)), k = d && dueKey(d, t.day); if (k && !N.paid.includes(k)) N.paid.push(k); }
  return clean(N, now);
}
const monthOf = (now, back = 0) => iso(new Date(now.getFullYear(), now.getMonth() - back, 1)).slice(0, 7);
export function spentBy(txns, month) { const o = {}; for (const t of txns) if (t.kind === 'out' && t.day.startsWith(month)) o[t.category] = (o[t.category] || 0) + t.amount; return o; }
// Income and spending for each full month on record, oldest first.
export function months(txns, now, n = 6) {
  const first = txns.reduce((a, t) => t.day < a ? t.day : a, '9'), out = []; for (let i = n - 1; i >= 0; i--) { const m = monthOf(now, i); if (!i || (first.slice(0, 7) < m || (first.slice(0, 7) === m && +first.slice(8) <= 3))) out.push({ m, in: sum(txns.filter(t => t.kind === 'in' && t.day.startsWith(m))), out: sum(txns.filter(t => t.kind === 'out' && t.day.startsWith(m))) }); } return out;
}
export const dueKey = (d, day) => d.n + '|' + day.slice(0, 7);
export function upcoming(S, now, days = 7) {
  const out = []; for (let i = -3; i <= days; i++) { const d = add(now, i), k = iso(d); for (const x of S.dues) if (d.getDate() === x.d && (!x.m || x.m === d.getMonth() + 1) && !S.paid.includes(dueKey(x, k)) && (i >= 0 || S.live)) out.push({ ...x, day: k, in: i }); } return out;
}

// Dues your bank collects by itself. Raincheck records them on the day and warns you if the money won't be there.
export function autoDue(S, now) { const out = []; for (let i = -31; i <= 0; i++) { const d = add(now, i), k = iso(d); for (const x of S.dues) if (x.auto && x.a > 0 && k >= x.since && d.getDate() === x.d && (!x.m || x.m === d.getMonth() + 1) && !S.paid.includes(dueKey(x, k))) out.push({ ...x, day: k }); } return out; }
export function bounce(S, now) { const days = sim(S, now); for (let i = 1; i < 21; i++) for (const x of S.dues) if (x.auto && days[i].b < 0 && days[i].items.some(y => y[0] === x.n)) return { n: x.n, a: x.a, day: iso(days[i].d), short: -days[i].b }; return null; }
export const upiLink = (d, amount = d.a) => `upi://pay?pa=${encodeURIComponent(d.upi).replace('%40', '@')}&pn=${encodeURIComponent(d.n)}&am=${(+amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(d.n)}`;

// ---------- The agents ----------
const res = (agent, verdict, title, why, more = {}) => ({ agent, verdict, title, why, patch: null, action: null, ...more });
export function brief(S, M, now, x = {}) {
  const items = [], W = weeks(S, now), storm = W.find(w => w.k === 'storm'), t = iso(now), left = safeDaily(S) - sum(M.txns.filter(y => y.kind === 'out' && y.day === t && !FIXED.includes(y.category)));
  const push = (rank, title, text, go, label, tone = '') => items.push({ rank, title, text, go, label, tone });
  if (x.pending) push(0, `${inr(x.pending.amount)} loan request in your name`, `From ${x.pending.lender}. If this wasn't you, make sure it gets blocked.`, '#two-keys', 'Check it', 'bad');
  const bo = bounce(S, now); if (bo) push(1, `${bo.n} autopay may fail`, `You could be ${inr(bo.short)} short on ${dm(parseDay(bo.day))}. Move money in, or ask for a new date.`, `ask:I can't pay my ${bo.n} on time`, 'Write to them', 'bad');
  const late = upcoming(S, now, 0).filter(d => d.in < 0); for (const d of late.slice(0, 2)) push(1, `${d.n} may be late`, `${inr(d.a)} was due on ${dm(parseDay(d.day))} and isn't marked as paid.`, '#payday', 'See dues', 'bad');
  if (storm) push(2, `Storm in the week of ${dm(storm.s)}`, `Your balance could fall to ${inr(Math.min(...W.map(w => w.lo)))}. ${!S.auto || !S.fest ? 'I can trim daily spending and cap your event budget.' : 'Lower a due or a planned purchase.'}`, !S.auto || !S.fest ? 'fix' : '#forecast', !S.auto || !S.fest ? 'Fix it for me' : 'See why', 'bad');
  const now30 = spentBy(M.txns, monthOf(now)); for (const [c, b] of Object.entries(S.budgets)) { const u = (now30[c] || 0) / b; if (u >= .9) push(u > 1 ? 3 : 5, u > 1 ? `${c} is ${inr(now30[c] - b)} over budget` : `${c} budget is ${Math.round(u * 100)}% used`, `${inr(now30[c])} of ${inr(b)} this month.`, '#money', 'See spending'); }
  const R = recurring(M.txns, S.dues); if (R.length) push(4, `${R.length} repeating payment${R.length > 1 ? 's' : ''} you haven't planned for`, `${R.slice(0, 3).map(r => r.n).join(', ')}: ${inr(R.reduce((a, r) => a + r.a, 0))} a month.`, 'ask:Find my subscriptions', 'Show me');
  if (S.limit > 0 && S.used / S.limit > .3) push(6, `Cards are ${Math.round(S.used / S.limit * 100)}% used`, 'Getting to 30% or less helps your credit habits most quickly.', 'ask:How do I improve my credit score?', 'Make a plan');
  const last = M.txns.filter(y => y.kind !== 'move').reduce((a, y) => y.day > a ? y.day : a, ''); if (M.accounts.length && (!last || daysBetween(last, t) >= 3)) push(7, 'Your tracker is out of date', last ? `The last entry is from ${dm(parseDay(last))}.` : 'Add your first entry to start.', '#money', 'Catch up');
  return { left, daily: safeDaily(S), items: items.sort((a, b) => a.rank - b.rank).slice(0, 4), storm: !!storm };
}
export function analyst(S, M, now, { category, last } = {}) {
  const m = monthOf(now, last ? 1 : 0), name = MON[+m.slice(5) - 1], by = spentBy(M.txns, m), before = spentBy(M.txns, monthOf(now, last ? 2 : 1)), all = Object.entries(by).sort((a, b) => b[1] - a[1]), total = all.reduce((t, x) => t + x[1], 0);
  if (!total) return res('analyst', 'info', `No spending recorded for ${name}`, ['Add entries on the Money screen, or paste your bank messages there.']);
  const cat = CATS.includes(category) ? category : null;
  if (cat) { const L = M.txns.filter(t => t.kind === 'out' && t.category === cat && t.day.startsWith(m)).sort((a, b) => b.amount - a.amount), why = [`${L.length} payment${L.length === 1 ? '' : 's'}, ${Math.round((by[cat] || 0) / total * 100)}% of ${name}'s spending.`]; if (L[0]) why.push(`Biggest: ${L[0].note}, ${inr(L[0].amount)}.`); if (before[cat]) why.push(`The month before, it was ${inr(before[cat])} in full.`); if (S.budgets[cat]) why.push(`Your budget is ${inr(S.budgets[cat])}.`); return res('analyst', 'info', `${inr(by[cat] || 0)} on ${cat.toLowerCase()} in ${name}`, why); }
  const loose = all.filter(x => !FIXED.includes(x[0])); return res('analyst', 'info', `${inr(total)} spent in ${name}`, [...all.slice(0, 4).map(x => `${x[0]}: ${inr(x[1])}, ${Math.round(x[1] / total * 100)}%`), ...(loose[0] ? [`Easiest place to cut: ${loose[0][0].toLowerCase()}. Spending 20% less would save about ${inr(loose[0][1] * .2)} this month.`] : [])]);
}
export function butler(S, M) {
  const R = recurring(M.txns, S.dues); if (!R.length) return res('butler', 'info', 'No forgotten payments found', ['I look for payments of about the same amount, roughly a month apart.', M.txns.length < 20 ? 'Import two or three months of bank messages for a better search.' : 'Everything that repeats is already in your dues.']);
  const t = R.reduce((a, r) => a + r.a, 0); return res('butler', 'plan', `${R.length} repeating payment${R.length > 1 ? 's' : ''} you hadn't planned for: ${inr(t)} a month`, [...R.slice(0, 8).map(r => `${r.n}: ${inr(r.a)} around day ${r.d}, seen ${r.seen} times`), `Together, that is ${inr(t * 12)} a year. Cancel what you don't use, in that service's own app.`], { patch: { dues: [...S.dues, ...R.map(r => ({ n: r.n.slice(0, 30), a: Math.round(r.a), d: r.d, m: 0 }))].slice(0, 40) }, action: 'Add them to my dues' });
}
export function writer(S, now, { due } = {}) {
  const w = norm(due), d = S.dues.find(x => w && (norm(x.n).includes(w) || w.split(' ').some(y => y.length > 2 && y !== 'the' && norm(x.n).split(' ').includes(y)))); if (!d) return null;
  let when = new Date(now.getFullYear(), now.getMonth(), d.d); if (when < now) when = new Date(now.getFullYear(), now.getMonth() + 1, d.d); if (d.m) { when = new Date(now.getFullYear(), d.m - 1, d.d); if (when < now) when = new Date(now.getFullYear() + 1, d.m - 1, d.d); }
  let pay = new Date(when.getFullYear(), when.getMonth(), S.payday + 1); if (pay <= when) pay = new Date(when.getFullYear(), when.getMonth() + 1, S.payday + 1);
  return res('writer', 'plan', `A message about your ${d.n}`, [`It asks to move ${inr(d.a)} from ${dm(when)} to ${dm(pay)}, the day after your payday.`, 'Send it before the due date. Keep the original date until they agree in writing.', 'Paying late can add charges and may be reported to the credit bureaus.'], { draft: `Hello,\n\nMy payment of ${inr(d.a)} for ${d.n} is due on ${dm(when)}. My funds will arrive a little later this time, and I can pay the full amount on ${dm(pay)}.\n\nCould you please move the due date to ${dm(pay)}? If so, please confirm in writing:\n1. the new date\n2. any extra charge or interest\n3. that it won't be reported as a late payment\n\nIf this isn't possible, please tell me what options I have.\n\nThank you,\n[Your name]\n[Loan or customer number]` });
}
export function predictor(S, a) {
  const kind = LOANS[a.kind] ? a.kind : 'personal', q = { kind, amount: a.amount, months: Math.min(360, Math.max(3, a.months || LOANS[kind][2])), rate: LOANS[kind][1] }; if (!S.salary) return res('loan', 'info', 'I need your income to judge this', ['Add it on the Forecast or Payday screen, then ask again.']);
  const A = advise(S, q), p = Math.round(A.o.p * 100); return res('loan', p >= 70 ? 'yes' : p >= 45 ? 'careful' : 'no', `${chance(A.o.p)}: about ${p}% odds for a ${inr(a.amount)} ${LOANS[kind][0].toLowerCase()}`, [`EMI about ${inr(A.o.emi)} for ${q.months} months at an example rate of ${q.rate}%.`, ...A.why.map(w => w[1]), ...(A.up[0] ? [`Best way up: ${A.up[0].label}. That lifts the odds to about ${A.up[0].to}%.`] : []), 'An estimate from a small practice dataset. Each lender decides for itself.'], { loan: q });
}
export function matcher(S) { const L = match(S); return res('match', 'info', L.length ? `Best fit: ${L[0].n[0].toLowerCase() + L[0].n.slice(1)}` : 'You don\'t need new credit right now', L.length ? L.map(x => `${x.n} (${x.fit}% fit). ${x.why}`) : ['Your current mix looks fine. Borrowing less is a good choice.'], { loans: true }); }
const FLAGS = [[3, /\botp\b|\bcvv\b|\bpin\b|password/i, 'Asks for an OTP, PIN, CVV or password. No bank needs these from you.'], [3, /digital arrest|arrest warrant|cbi|narcotics|customs.*parcel|police case/i, 'Threatens arrest or a police case. There is no such thing as a "digital arrest".'], [3, /anydesk|teamviewer|quick ?support|screen ?shar|\.apk\b|install.*app/i, 'Wants you to install an app or share your screen.'], [3, /(processing|registration|release|advance|security)\s*(fee|charge|deposit)|pay.*(to|and) (receive|claim|release)/i, 'Asks you to pay first to get money.'], [2, /kyc.*(block|suspend|expir|updat|pending|complet|verif|link|click|clos|stop)|(block|suspend|expir|updat|complet|verif|clos|stop).*kyc|account.*(block|suspend|deactivat)|sim.*(block|deactivat)|pan.*(updat|expir)/i, 'Pushes you about your KYC, account, SIM or PAN.'], [2, /bit\.ly|tinyurl|t\.co\/|cutt\.ly|wa\.me|https?:\/\/(?!\S*\.(gov|bank)\.in)\S+/i, "Has a link. Open the bank's own app instead."], [2, /lottery|won|winner|prize|lucky draw|kbc/i, 'Promises a prize.'], [2, /guaranteed (return|profit)|double your|daily profit|work from home.*(earn|\d)|telegram.*(task|group)|part.?time job/i, 'Promises easy or guaranteed money.'], [2, /no (cibil|documents|credit check)|instant loan|pre.?approved loan|100% approval/i, 'Offers a loan with no checks.'], [1, /urgent|immediately|within \d+ (hours?|minutes?)|last chance|today only|act now/i, 'Rushes you.'], [1, /dear (customer|user|sir)/i, "Doesn't use your name."]];
export function scam(text) {
  const F = FLAGS.filter(f => f[1].test(text)), n = F.reduce((t, f) => t + f[0], 0), why = F.map(f => f[2]);
  if (n >= 3) return res('scam', 'scam', 'This looks like a scam. Do not reply, pay or tap anything', [...why, 'If you already paid or shared details, call 1930 straight away and report it at cybercrime.gov.in. Then call your bank.']);
  if (n) return res('scam', 'careful', 'Be careful with this one', [...why, "Contact the company using the number on its own website or app, not the one in the message."]);
  return res('scam', 'info', 'No common warning signs found', ["That doesn't prove it is safe. New scams won't match my list.", "If it asks for money or personal details, check with the company yourself."]);
}
// "spent 250 on lunch yesterday" becomes an entry.
export function readEntry(text, now, M) {
  const t = text.trim(), L = t.toLowerCase(); if (/\?\s*$|^(can|could|should|may|will|how|what|when|why|is|do|did)\b/.test(L)) return null;
  const v = /\b(spent|paid|bought|gave|sent|lost|ordered|ate|recharged|received|got|earned|credited|refund|salary|income|add(?:ed)?|log|kharcha|diya|mila)\b/.exec(L), amount = amountIn(L) || amountIn('for ' + (L.match(/\d[\d,.]*/)?.[0] || '')); if (!v || !amount) return null;
  const kind = /received|\bgot\b|earned|credited|refund|salary|income|\bmila\b/.test(L) && !/\b(spent|paid|bought)\b/.test(L) ? 'in' : 'out', day = /\byesterday\b|\bkal\b/.test(L) ? iso(add(now, -1)) : /day before/.test(L) ? iso(add(now, -2)) : readDate(t, now) || iso(now);
  const how = M.accounts.find(a => new RegExp(`\\b(by|from|with|using|via|in|on)\\s+(my\\s+)?${a.name.replace(/[^\w ]/g, '.')}\\b`, 'i').test(t)) || (/\b(in|by|with) cash\b/.test(L) && M.accounts.find(a => a.kind === 'cash')) || (/\b(by|on|with|using) (my )?(credit )?card\b/.test(L) && M.accounts.find(a => a.kind === 'card')) || M.accounts.find(a => a.kind === 'bank') || M.accounts.find(a => a.kind !== 'savings');
  let note = t.replace(/(₹|\brs\.?|\binr)?\s*\d[\d,.]*\s*(k|lakhs?|lacs?|thousand|hundred|crores?)?\b\s*(₹|\/-|rs\b\.?|rupees?|rupaye|bucks)?/i, ' ').replace(/\b(i|have|just|today|yesterday|kal|spent|paid|bought|gave|sent|ordered|received|got|earned|added?|log|the|my|a|an|kharcha|diya|mila|day before)\b/gi, ' ').replace(how ? new RegExp(`\\b(by|from|with|using|via|in|on)\\s+${how.name.replace(/[^\w ]/g, '.')}\\b`, 'i') : /$^/, ' ').replace(/\b(in|by|with|using|on) (cash|credit card|card|upi)\b/gi, ' ').replace(/[.!,₹]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^((on|for|at|to|from|of)\s+)+/i, '').replace(/(\s+(on|for|at|to|from|of))+$/i, '').trim();
  if (!note) note = kind === 'in' ? 'Money received' : 'Spending'; note = (note[0].toUpperCase() + note.slice(1)).slice(0, 60); return { kind, amount, note, day, category: guess(/salary/.test(L) ? 'salary' : note, kind), account: how?.id || null };
}
// "What is KYC?" is a question to answer. "Your KYC is blocked, share the OTP" is a message to check.
export const asksMeaning = t => { const L = t.trim().toLowerCase(); return L.length < 90 && /^(what|whats|what's|explain|define|meaning|how|why|when|who|which|where|tell me (about|what)|do i need|can i|should i)\b|\b(meaning|full ?form|matlab|kya (hai|hota|hoti)|kaise)\b/.test(L) && !/\b(messages?|sms|calls?|called|caller|emails?|links?|click|blocked|suspended|got|received|dear|says?|saying|someone|asking|asked|asks|urgent|won|lottery|arrest|anydesk|this|real|genuine)\b|https?:|\d{3}/.test(L); };
export function hear(text, now, S, M) {
  const t = text.trim(), L = t.toLowerCase(), asks = asksMeaning(t); if (!asks && /\b(scam|fraud|fake|phishing|otp|kyc|cvv|lottery|digital arrest|anydesk)\b/.test(L)) return { tool: 'check_message', args: { text: t } };
  if (/can'?t pay|cannot pay|won'?t be able to pay|pay.*late|late.*(payment|emi|rent)|postpone|extend.*(date|due)|write (to|a message)|(message|letter|email) (to|for) (my|the)|new due date/.test(L)) return { tool: 'write_message', args: { due: S.dues.find(d => norm(d.n).split(' ').some(w => w.length > 2 && L.includes(w)))?.n || t } };
  if (/subscription|recurring|repeating|auto.?pay(ment)?s|forgot(ten)? (bill|payment)|find.*bills/.test(L)) return { tool: 'find_bills', args: {} };
  if (/how much (did|have) (i|we)|where (is|does|did).*money|what did i spend|my (spending|expenses)|spending (on|this|last|report)|spend on .*(month|week)/.test(L)) return { tool: 'ask_spending', args: { category: CATS.find(c => L.includes(c.toLowerCase())) || (guess(L) !== 'Other' ? guess(L) : undefined), last: /last month/.test(L) } };
  if (/what.*(today|attention|matters|do now)|brief|good morning|catch me up|how am i doing|anything (urgent|important)/.test(L)) return { tool: 'today_brief', args: {} };
  if (/(chance|odds|likely|approv|eligib|will i get|can i get|get approved|apply|need|want|take|predict).*\b(loan)\b|\bloan\b.*(chance|odds|approv|eligib|apply)/.test(L) && !/goal|save|\bin \d+ (months|years)\b/.test(L)) { const amount = amountIn(L); if (/which|best|recommend|suggest/.test(L) && !amount) return { tool: 'match_credit', args: {} }; return amount ? { tool: 'predict_loan', args: { amount, ...readLoan(t) } } : { ask: 'How much do you want to borrow? You can reply with just the number.', needs: 'price' }; }
  if (/(which|best|recommend|suggest|right).*(card|loan|credit)|(card|loan|credit).*(for me|recommend|suggest)|consolidat/.test(L)) return { tool: 'match_credit', args: {} };
  if (/\brbi\b|ombudsman|\brules?\b|\brights?\b|\blaw\b|legal|complain|dispute|wrong.*report|report.*wrong|settled|prepay|foreclos|repay.*early|close (my|a|the).*(card|loan)|clos(e|ing).*card|unauthori[sz]ed|debited without|money (was )?(stolen|taken|gone)|minimum (amount )?due|cooling|key fact|guarantor|co-?sign|(hard|soft) (enquiry|inquiry|check)|free (credit )?report|how (is|are).*(score|cibil).*(calculat|made|work)|what makes up|how often.*(score|update)|how long.*(score|update)|mandate|what (is|are|does)\b.*(emi|cibil|apr|kfs|enquiry|utili[sz]ation|nach|credit score)|no credit history/.test(L)) return { tool: 'ask_rules', args: { question: t } };
  const e = readEntry(t, now, M); if (e) return { tool: 'log_entry', args: e }; return understand(t, now);
}
export function act(S, M, now, call, extra) {
  const a = call.args || {}; switch (call.tool) {
    case 'check_message': return scam(String(a.text || '')); case 'find_bills': return butler(S, M); case 'ask_spending': return analyst(S, M, now, a); case 'write_message': return writer(S, now, a);
    case 'predict_loan': return +a.amount > 0 ? predictor(S, { ...a, amount: Math.min(1e9, +a.amount) }) : null; case 'match_credit': return matcher(S);
    case 'today_brief': { const b = brief(S, M, now, extra); return res('brief', b.storm ? 'careful' : 'info', b.items.length ? `${b.items.length} thing${b.items.length > 1 ? 's' : ''} to look at today` : 'Nothing needs you today', [b.left >= 0 ? `You can still safely spend ${inr(b.left)} today.` : `You are ${inr(-b.left)} past today's safe amount.`, ...b.items.map(i => `${i.title}. ${i.text}`)]); }
    default: return coreAct(S, now, call);
  }
}

// ---------- Sample ledger: its totals match the sample figures exactly ----------
export function sampleMoney(now) {
  const S = sample(now), A = [['Salary account', 'bank', 0], ['Cash', 'cash', 0], ['UPI wallet', 'wallet', 0], ['Savings', 'savings', 0], ['Everyday card', 'card', 60000], ['Travel card', 'card', 40000]].map(([name, kind, lim]) => ({ name, kind, lim, opening: 0 })), T = [], put = (day, kind, amount, category, note, account, to = null) => T.push({ day, kind, amount, category, note, account, to });
  const D = [[['Vegetables', 'Groceries', 620, 2], ['Auto', 'Transport', 120, 1]], [['Lunch with team', 'Food', 480, 2], ['Metro', 'Transport', 60, 2]], [['Petrol', 'Transport', 1000, 4]], [['Pizza night', 'Food', 760, 2], ['Tea', 'Food', 40, 1]], [['Supermarket', 'Groceries', 1450, 4]], [['Medicines', 'Health', 320, 0], ['Auto', 'Transport', 140, 1]], [['Movie', 'Fun', 900, 4], ['Snacks', 'Food', 260, 2]], [['Shirt', 'Shopping', 1300, 4]], [['Breakfast', 'Food', 150, 2], ['Cab', 'Transport', 330, 2]], [['Dinner out', 'Food', 870, 0], ['Phone cover', 'Shopping', 200, 2]]];
  for (let i = 185; i >= 1; i--) { const d = add(now, -i), k = iso(d), n = d.getDate(); const f = i > 31 ? [1.15, .9, 1.05, 1.2, .95, 1.1][d.getMonth() % 6] : 1; for (const [note, c, a, w] of D[i % 10]) put(k, 'out', Math.round(a * f / 10) * 10, c, note, w);
    if (n === 1) put(k, 'in', 85000, 'Salary', 'Salary', 0); if (n === 2) put(k, 'move', 15000, 'Savings', 'Practice EMI', 0, 3); if (n === 5) put(k, 'out', 22000, 'Rent', 'Rent', 0); if (n === 7) put(k, 'out', 9500, 'EMI', 'Car EMI', 0); if (n === 18) put(k, 'move', 14000, 'Bills', 'Card bill', 0, 4);
    if (n === 11) put(k, 'out', 649, 'Subscriptions', 'StreamBox', 4); if (n === 21) put(k, 'out', 1499, 'Subscriptions', 'FitClub gym', 0); if (n === 24) put(k, 'out', 119, 'Subscriptions', 'TuneBox', 4); if (n === 10 || n === 25) put(k, 'move', 2500, 'Transfer', 'ATM', 0, 1); if (n % 7 === 0) put(k, 'move', 2000, 'Transfer', 'Wallet top-up', 0, 2); }
  put(iso(now), 'out', 40, 'Food', 'Tea', 1);
  const want = [S.balance - 2300, 1500, 800, 190000, -36000, -6000]; A.forEach((a, i) => { let n = 0; for (const t of T) { if (t.account === i) n += t.kind === 'in' ? t.amount : -t.amount; if (t.to === i) n += t.amount; } a.opening = want[i] - n; }); return { accounts: A, txns: T };
}
