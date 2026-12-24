// Shared by the browser and the server, so both always reach the same numbers.
// Everything here is a pure function of the person's figures and today's date.
export const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const HORIZON = 84;
export const CATS = ['Food', 'Groceries', 'Transport', 'Shopping', 'Health', 'Fun', 'Travel', 'Education', 'Gifts', 'Other', 'Rent', 'Bills', 'EMI', 'Insurance', 'Subscriptions'];
export const FIXED = ['Rent', 'Bills', 'EMI', 'Insurance', 'Subscriptions'];
export const inr = n => (n < 0 ? '-' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
export const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const parseDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); if (!m) return null; const d = new Date(+m[1], m[2] - 1, +m[3]); return iso(d) === s ? d : null; };
export const dm = d => d.getDate() + ' ' + MON[d.getMonth()].slice(0, 3);
const clampDay = d => Math.min(28, Math.max(1, Math.round(d) || 1));

const base = now => ({ balance: 0, salary: 0, payday: 1, daily: 500, buffer: 5000, evName: 'Event', evDate: iso(add(now, 46)), evAmt: 0, goal: 'Home loan', months: 18, target: 400000, saved: 0, limit: 0, used: 0, emi: 0, missed: 0, score: 0, age: 0, asks: 0, pay: 0, debts: [], dues: [], plans: [], hist: [], emiMonth: '', was: '', aim: '', auto: false, fest: false, checked: false, ready: false, live: false, budgets: {}, paid: [] });
export const blank = base;
export function sample(now) {
  const n = now.getDate(), later = [[5, 22000], [7, 9500], [18, 14000], [2, 15000]].reduce((t, x) => t + (x[0] > n ? x[1] : 0), 0);
  return { ...base(now), balance: 32600 + 900 * Math.max(0, 30 - n) + later, salary: 85000, daily: 900, evName: 'Family wedding', evAmt: 35000, saved: 130000, emi: 15000, limit: 100000, used: 42000, missed: 1, age: 3, asks: 3, pay: 25000,
    debts: [{ n: 'Everyday card', lim: 60000, bal: 36000, apr: 42, min: 1800 }, { n: 'Travel card', lim: 40000, bal: 6000, apr: 38, min: 300 }, { n: 'Car loan', lim: 0, bal: 180000, apr: 10, min: 9500 }], hist: [15000, 15000, 15000, 15000], ready: true,
    dues: [{ n: 'Rent', a: 22000, d: 5, m: 0 }, { n: 'Car EMI', a: 9500, d: 7, m: 0 }, { n: 'Card bill', a: 14000, d: 18, m: 0 }, { n: 'Insurance', a: 18000, d: 18, m: (now.getMonth() + 2) % 12 + 1 }] };
}

// Turns anything received from outside into a safe, well-formed set of figures.
export function clean(x, now) {
  const b = base(now), o = {}, num = (v, lo, hi, f) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : f, txt = (v, n, f) => typeof v === 'string' ? v.slice(0, n) : f;
  x = x && typeof x === 'object' ? x : {};
  for (const k of ['salary', 'daily', 'buffer', 'evAmt', 'target', 'saved', 'limit', 'used', 'emi']) o[k] = num(x[k], 0, 1e9, b[k]);
  o.balance = num(x.balance, -1e9, 1e9, 0); o.payday = clampDay(num(x.payday, 1, 28, 1)); o.months = Math.round(num(x.months, 1, 600, 18));
  o.evName = txt(x.evName, 30, b.evName); o.goal = txt(x.goal, 40, b.goal); o.evDate = parseDay(x.evDate) ? x.evDate : b.evDate;
  for (const k of ['auto', 'fest', 'checked', 'ready', 'live']) o[k] = !!x[k];
  o.budgets = {}; for (const c of CATS) if (x.budgets && Object.hasOwn(x.budgets, c) && +x.budgets[c] > 0) o.budgets[c] = num(x.budgets[c], 0, 1e9, 0);
  o.paid = (Array.isArray(x.paid) ? x.paid.slice(-120) : []).filter(v => typeof v === 'string').map(v => v.slice(0, 40));
  const arr = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
  o.dues = arr(x.dues, 40).map(d => ({ n: txt(d?.n, 30, 'Due'), a: num(d?.a, 0, 1e9, 0), d: clampDay(d?.d), m: Math.round(num(d?.m, 0, 12, 0)), ...(d?.auto === true && parseDay(d.since) ? { auto: true, since: d.since } : {}), ...(typeof d?.upi === 'string' && /^[\w.-]{2,60}@[a-z][a-z0-9.]{1,30}$/i.test(d.upi) ? { upi: d.upi } : {}) }));
  o.plans = arr(x.plans, 40).filter(p => parseDay(p?.date)).map(p => ({ n: txt(p.n, 40, 'Purchase'), a: num(p.a, 0, 1e9, 0), date: p.date }));
  // Accounts saved before the Score screen existed held one combined card.
  const old = !Array.isArray(x.debts) && +x.limit > 0 ? [{ n: 'Credit card', lim: x.limit, bal: x.used, apr: 40, min: 0 }] : x.debts;
  o.debts = arr(old, 20).map(d => ({ n: txt(d?.n, 30, 'Account'), lim: num(d?.lim, 0, 1e9, 0), bal: num(d?.bal, 0, 1e9, 0), apr: num(d?.apr, 0, 100, 0), min: num(d?.min, 0, 1e9, 0) }));
  o.score = +x.score >= 300 && +x.score <= 900 ? Math.round(+x.score) : 0; o.missed = Math.round(num(x.missed, 0, 12, 0)); o.asks = Math.round(num(x.asks, 0, 12, 0)); o.age = num(x.age, 0, 40, 0); o.pay = num(x.pay, 0, 1e9, 0);
  Object.assign(o, totals(o.debts));
  o.hist = arr(Array.isArray(x.hist) ? x.hist.slice(-120) : [], 120).map(v => num(v, 0, 1e9, 0));
  o.emiMonth = o.hist.length && /^\d{4}-(0[1-9]|1[0-2])$/.test(x.emiMonth) ? x.emiMonth : '';
  o.was = o.hist.at(-1) === 0 && isMonth(x.was) ? x.was : '';
  // The month the goal is meant to be reached. It stays put as time passes, until "within" changes.
  const [aim, set] = String(x.aim || '').split('|'); o.aim = isMonth(aim) && +set === o.months ? x.aim : aimFor(o, now);
  return o;
}

// ---------- Credit habits, card payments and debt payoff ----------
export const totals = debts => debts.filter(d => d.lim > 0).reduce((t, d) => ({ limit: t.limit + d.lim, used: t.used + d.bal }), { limit: 0, used: 0 });
const between = (P, x) => { for (let i = 1; i < P.length; i++) if (x <= P[i][0]) { const [a, b] = P[i - 1], [c, d] = P[i]; return b + (d - b) * Math.max(0, x - a) / (c - a); } return P.at(-1)[1]; };
// A habit score out of 100, NOT a bureau score. The bureaus keep their formulas private.
// Points add up exactly, so every lost point has a visible reason.
export function habits(S) {
  const use = S.limit > 0 ? S.used / S.limit * 100 : null, card = S.debts.some(d => d.lim > 0), loan = S.debts.some(d => !d.lim && d.bal > 0);
  const F = [
    ['pay', 'On-time payments', 30, [30, 18, 10, 5, 0][Math.min(4, S.missed)], S.missed ? `${S.missed} missed in the last year. Turn on autopay for every due.` : 'No missed payments. Keep it that way.'],
    ['use', 'Card usage', 25, use === null ? 12 : between([[0, 25], [10, 25], [30, 20], [50, 12], [75, 5], [100, 0]], use), use === null ? 'Add a card to measure this.' : `${Math.round(use)}% of your limits. ${use > 30 ? 'Aim for 30% or less.' : use > 10 ? 'Good. Under 10% is even better.' : 'Excellent.'}`],
    ['age', 'Length of history', 20, between([[0, 2], [1, 6], [3, 12], [5, 16], [8, 20]], S.age), 'Keep your oldest card open and lightly used.'],
    ['mix', 'Mix of credit', 15, card && loan ? 15 : card || loan ? 9 : 4, card && loan ? 'You have both a card and a loan.' : "One type only. Don't borrow just to improve this."],
    ['ask', 'New applications', 10, between([[0, 10], [1, 9], [2, 7], [3, 5], [5, 2], [6, 0]], S.asks), S.asks > 1 ? `${S.asks} in the last 6 months. Pause new applications.` : 'Few recent applications.']
  ].map(([k, n, max, p, tip]) => ({ k, n, max, p: Math.round(p), tip }));
  return { total: F.reduce((t, f) => t + f.p, 0), F };
}
// Splits a payment so the fullest cards come down first, to one common level.
export function splitCards(debts, cash) {
  const C = debts.map((d, i) => ({ ...d, i })).filter(d => d.lim > 0 && d.bal > 0), owed = C.reduce((t, d) => t + d.bal, 0), out = debts.map(() => 0); let left = Math.min(Math.round(cash), Math.round(owed));
  if (left <= 0) return out;
  const cut = x => C.reduce((t, d) => t + Math.max(0, d.bal - x * d.lim), 0); let lo = 0, hi = Math.max(...C.map(d => d.bal / d.lim));
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; cut(m) > left ? lo = m : hi = m; }
  C.sort((a, b) => b.bal / b.lim - a.bal / a.lim);
  for (const d of C) { const p = Math.min(left, Math.max(0, Math.ceil(d.bal - hi * d.lim - 1e-6))); out[d.i] = p; left -= p; }
  return out;
}
export const toTarget = (S, share) => Math.max(0, Math.ceil(S.used - share * S.limit));
// Month by month: add interest, pay every minimum, then put the rest on one debt.
export function payoff(debts, budget, method) {
  const D = debts.filter(d => d.bal > 0).map(d => ({ ...d })), mins = D.reduce((t, d) => t + Math.min(d.min, d.bal), 0); let interest = 0, months = 0; const order = [], curve = [D.reduce((t, d) => t + d.bal, 0)];
  if (!D.length) return { ok: true, months: 0, interest: 0, order, curve }; if (budget < mins) return { ok: false, mins };
  while (D.some(d => d.bal > 0)) {
    if (++months > 480) return { ok: false, mins, never: true }; let left = budget;
    for (const d of D) { const i = d.bal * d.apr / 1200; d.bal += i; interest += i; }
    for (const d of D) { const p = Math.min(d.bal, d.min, left); d.bal -= p; left -= p; }
    const live = D.filter(d => d.bal > 0).sort((a, b) => method === 'avalanche' ? b.apr - a.apr || a.bal - b.bal : a.bal - b.bal || b.apr - a.apr);
    for (const d of live) { const p = Math.min(d.bal, left); d.bal -= p; left -= p; }
    for (const d of D) if (d.bal < .01 && !d.done) { d.done = true; d.bal = 0; order.push([d.n, months]); }
    curve.push(D.reduce((t, d) => t + d.bal, 0));
  }
  return { ok: true, months, interest: Math.round(interest), order, curve };
}
export const monthly = S => S.dues.filter(x => !x.m).reduce((t, x) => t + x.a, 0);
export const yearly = S => S.dues.filter(x => x.m).reduce((t, x) => t + x.a, 0) / 12;
export const free = S => S.salary - monthly(S) - yearly(S) - S.emi;
export const safeDaily = S => Math.max(0, free(S) / 30.4);
export const trimmed = S => Math.min(S.daily, Math.max(safeDaily(S), S.daily * .6));
export const spend = S => S.auto ? trimmed(S) : S.daily;

export function sim(S, now, ev = evSpend(S, now)) {
  let b = S.balance; const out = [];
  for (let i = 0; i < HORIZON; i++) {
    const d = add(now, i), n = d.getDate(), key = iso(d), items = [];
    const pay = (name, a) => { b += a; items.push([name, a]); };
    if (i) {
      if (n === S.payday && S.salary) pay('Salary', S.salary);
      for (const x of S.dues) if (n === x.d && (!x.m || x.m === d.getMonth() + 1) && !S.paid.includes(x.n + '|' + key.slice(0, 7))) pay(x.n, -x.a);
      if (n === clampDay(S.payday % 28 + 1) && S.emi) pay('Practice EMI', -S.emi);
      b -= spend(S);
    }
    if (ev && key === S.evDate) pay(S.evName || 'Event', -ev);
    for (const p of S.plans) if (p.date === key) pay(p.n, -p.a);
    out.push({ d, b, items });
  }
  return out;
}
const low = (days, from = 0) => Math.min(...days.slice(from).map(x => x.b));
export function cap(S, now) {
  const days = sim(S, now, 0), i = days.findIndex(x => iso(x.d) === S.evDate);
  return i < 0 ? null : Math.max(0, Math.floor((low(days, i) - S.buffer) / 500) * 500);
}
export function evSpend(S, now) { if (!S.fest) return S.evAmt; const c = cap(S, now); return c === null ? S.evAmt : Math.min(c, S.evAmt); }
export function weeks(S, now) {
  const days = sim(S, now), W = [];
  for (let i = 0; i < HORIZON / 7; i++) { const w = days.slice(i * 7, i * 7 + 7), lo = low(w); W.push({ s: w[0].d, e: w[6].d, lo, k: lo < 0 ? 'storm' : lo < S.buffer ? 'tight' : 'clear', items: w.flatMap(x => x.items.map(y => [...y, x.d])) }); }
  return W;
}
// Months as text, such as "2028-01".
const isMonth = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(v), addM = (m, n) => { const [y, k] = m.split('-').map(Number), t = y * 12 + k - 1 + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; }, gapM = (a, b) => { const [y, k] = a.split('-').map(Number), [z, l] = b.split('-').map(Number); return (z - y) * 12 + l - k; };
export const monthName = m => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
// The next month that still needs a saving: this one, or the next if this one is already answered.
const nextM = (S, now) => { const m = iso(now).slice(0, 7); return S.emiMonth === m && S.hist.length ? addM(m, 1) : m; };
export const aimFor = (S, now) => `${addM(nextM(S, now), S.months - 1)}|${S.months}`;
// One practice EMI a month. A second answer in the same month corrects the first. A miss remembers the old finish month.
export function record(S, amount, now) {
  const m = iso(now).slice(0, 7), again = S.emiMonth === m && S.hist.length, before = again ? S.hist.slice(0, -1) : S.hist, old = path({ ...S, hist: before, emiMonth: '' }, now);
  S.hist = [...before, amount]; S.emiMonth = m; S.was = amount ? '' : old.end || '';
}
// When the goal is reached, and how to get back to the old finish month after a miss.
export function path(S, now) {
  const { left, put, run } = route(S), next = nextM(S, now), n = left ? S.emi > 0 ? Math.ceil(left / S.emi) : Infinity : 0, end = n && n < 1200 ? addM(next, n - 1) : null, aim = S.aim.split('|')[0], room = aim ? gapM(next, aim) + 1 : S.months, up = v => Math.ceil(v / 100) * 100;
  const slip = end && S.was && end > S.was ? S.was : '', k = slip ? gapM(next, slip) + 1 : 0;
  return { left, put, run, n, end, aim, late: !!left && (!end || end > aim), need: up(left / Math.max(1, room)), past: room < 1, slip, catchUp: k > 0 ? up(left / k) : 0 };
}
export function route(S) {
  const put = S.saved + S.hist.reduce((a, b) => a + b, 0), left = Math.max(0, S.target - put);
  let run = 0; for (let i = S.hist.length - 1; i >= 0 && S.hist[i] > 0; i--) run++;
  return { put, left, run, eta: left ? S.emi > 0 ? Math.ceil(left / S.emi) : Infinity : 0, need: Math.ceil(left / Math.max(1, S.months)) };
}

// ---------- Agents: each returns a verdict, reasons and a patch the person can approve ----------
// "How much can I spend?" has two answers: a daily one and a one-time one.
export function spare(S, now) {
  const lo = low(sim(S, now)), most = Math.max(0, Math.floor((lo - S.buffer) / 500) * 500), d = Math.round(safeDaily(S)), W = weeks(S, now).find(w => w.k === 'storm');
  return { agent: 'judge', verdict: W ? 'wait' : 'yes', title: `You can safely spend about ${inr(d)} a day`, why: [most > 0 ? `On top of that, you have room for one purchase of up to ${inr(most)}.` : 'There is no room for a big one-time purchase in the next 12 weeks.', `Your lowest balance in that time is ${inr(lo)}.`, ...(W ? [`Your forecast shows a storm in the week of ${dm(W.s)}. Payday autopilot or festival mode may clear it.`] : []), ...(S.daily > d ? [`You spend ${inr(S.daily)} a day now, which is ${inr(S.daily - d)} over.`] : [])], patch: null, action: null };
}
export function judge(S, now, { item = 'this', amount }) {
  // Everyday buys are already part of daily spending, so they don't need a verdict on the next 12 weeks.
  const day = spend(S);
  if (amount <= day) return { agent: 'judge', verdict: 'yes', title: `Yes, ${inr(amount)} for ${item} fits in today's spending`, why: [`Your forecast already allows ${inr(day)} a day.`, `As a daily habit, it would cost about ${inr(amount * 30)} a month.`], patch: null, action: null };
  const t = iso(now), name = item.slice(0, 1).toUpperCase() + item.slice(1), one = date => [{ n: name.slice(0, 40), a: amount, date }];
  // Hold the event budget fixed, so a purchase can't quietly eat into it.
  const ev = evSpend(S, now), test = plans => low(sim({ ...S, plans: [...S.plans, ...plans] }, now, ev));
  const before = low(sim(S, now)), after = test(one(t)), ok = x => x >= S.buffer, why = [];
  why.push(`Your lowest balance in the next 12 weeks goes from ${inr(before)} to ${inr(after)}.`);
  if (S.limit > 0) { const u = Math.round((S.used + amount) / S.limit * 100); why.push(u > 100 ? `It doesn't fit on your card: you have ${inr(Math.max(0, S.limit - S.used))} of limit left.` : `On your card, usage would go from ${Math.round(S.used / S.limit * 100)}% to ${u}%${u > 30 ? ', above the usual 30% guide' : ''}.`); }
  if (S.emi > 0) why.push(`It costs as much as ${(amount / S.emi).toFixed(1)} months of your practice EMI.`);
  const res = (verdict, title, plans, action) => ({ agent: 'judge', verdict, title, why, patch: plans && { plans: [...S.plans, ...plans].slice(-40) }, action });
  if (ok(after)) return res('yes', `Yes, you can buy ${item} for ${inr(amount)}`, one(t), 'Add it to my forecast');
  const third = Math.ceil(amount / 3), parts = [0, 30, 60].map((n, i) => ({ n: `${name.slice(0, 30)}, part ${i + 1}`, a: i < 2 ? third : amount - 2 * third, date: iso(add(now, n)) }));
  if (ok(test(parts))) return res('split', `Split it: pay for ${item} in three parts of ${inr(third)}`, parts, 'Plan three parts');
  for (let i = 1; i <= HORIZON - 14; i++) { const d = add(now, i); if (ok(test(one(iso(d))))) return res('wait', `Wait until ${dm(d)} to buy ${item}`, one(iso(d)), `Plan it for ${dm(d)}`); }
  if (!ok(before)) why.push('Your forecast already dips below your safety buffer without this purchase.');
  const most = Math.max(0, Math.floor((before - S.buffer) / 500) * 500);
  return { ...res('no', most > 0 ? `Not now. The most you can safely spend is ${inr(most)}` : `Not now. There's no safe room for ${item} in the next 12 weeks`, null, null), trial: { plans: [...S.plans, ...one(t)].slice(-40) } };
}
export const maxEmi = S => Math.max(0, Math.floor((S.salary - monthly(S) - yearly(S) - S.daily * .6 * 30.4) / 500) * 500);
export function plan(S, now, { goal, months, target } = {}) {
  const N = { ...S, goal: goal || S.goal, months: months || S.months, target: target || S.target }, r = route(N), most = maxEmi(N), why = [];
  const patch = { goal: N.goal, target: N.target, was: '' }, out = (verdict, title, action) => ({ agent: 'route', verdict, title, why, patch: action ? patch : null, action });
  const check = emi => {
    const T = { ...N, emi }; if (safeDaily(T) < T.daily) { T.auto = patch.auto = true; why.push(`Payday autopilot trims daily spending to about ${inr(trimmed(T))}.`); }
    const lo = low(sim(T, now)); if (lo < T.buffer) why.push(`Watch out: your balance could fall to ${inr(lo)} in the next 12 weeks. Festival mode or a smaller purchase can prevent that.`);
  };
  if (!N.target) { why.push('Tell me the amount, such as "save 1 lakh in 10 months", or fill it in on the Route page.'); return out('info', `${N.goal}: how much do you need?`, null); }
  if (!r.left) { why.push(`You have set aside ${inr(r.put)}.`); patch.months = N.months; return out('yes', `${N.goal}: you already have the full amount`, 'Save this goal'); }
  why.push(`${inr(r.left)} is left to save.`);
  const need = Math.ceil(r.need / 500) * 500;
  if (need <= most) { patch.months = N.months; patch.emi = need; check(need); why.push(need > S.emi ? `Raise your practice EMI from ${inr(S.emi)} to ${inr(need)} a month.` : `A practice EMI of ${inr(need)} a month is enough. You pay ${inr(S.emi)} now.`, `The most you could set aside is about ${inr(most)}, if daily spending drops by up to 40%.`); return out('yes', `${N.goal} in ${N.months} months works at ${inr(need)} a month`, 'Use this route'); }
  if (most <= 0) { why.push('Your dues and essential spending use up your whole salary. Lower a due first.'); return out('no', `${N.goal}: no safe route yet`, null); }
  const real = Math.ceil(r.left / most); patch.months = real; patch.emi = most;
  why.push(`${N.months} months would need ${inr(need)} a month, but you can safely set aside about ${inr(most)}.`); check(most);
  return out('wait', `New route: ${N.goal} in ${real} months at ${inr(most)} a month`, 'Use this route');
}
export function coach(S, now, { cash } = {}) {
  const H = habits(S), lost = H.F.map(f => ({ ...f, gap: f.max - f.p })).filter(f => f.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 3), why = lost.map(f => `${f.n}, ${f.gap} points to gain: ${f.tip}`);
  const need = cash || toTarget(S, .3) || toTarget(S, .1), amount = Math.min(Math.round(need), Math.round(S.used)), out = (verdict, title, patch, action) => ({ agent: 'coach', verdict, title, why, patch, action });
  why.push('This is a Raincheck habit score, not your CIBIL score.');
  if (amount <= 0) return out('yes', `Habit score ${H.total} of 100: your cards are in good shape`, null, null);
  const parts = splitCards(S.debts, amount), debts = S.debts.map((d, i) => ({ ...d, bal: d.bal - parts[i] })), list = S.debts.map((d, i) => parts[i] ? `${inr(parts[i])} on ${d.n}` : '').filter(Boolean).join(' and ');
  why.unshift(`Card usage drops from ${Math.round(S.used / S.limit * 100)}% to ${Math.round((S.used - amount) / S.limit * 100)}%.`);
  const ev = evSpend(S, now);
  for (let i = 0; i <= HORIZON - 14; i++) {
    const d = add(now, i), plans = [...S.plans, { n: 'Extra card payment', a: amount, date: iso(d) }].slice(-40);
    if (low(sim({ ...S, plans }, now, ev)) >= S.buffer) return i ? out('wait', `On ${dm(d)}, pay ${list}`, { plans }, `Plan it for ${dm(d)}`) : out('yes', `Pay ${list} now`, S.live ? { plans } : { plans, debts }, 'Plan this payment');
  }
  why.unshift(`Paying ${inr(amount)} would push your forecast below your safety buffer.`);
  return out('no', `Not yet: keep paying your bills on time first`, null, null);
}
export const EVENTS = {
  wedding: ['Wedding', 0, ['Fix the total budget before booking anything', 'Pay venue and caterer in stages', 'Ask for the refund terms in writing', 'Avoid new loans until your home loan is approved']],
  baby: ['New baby', 8000, ['Check your maternity cover and its waiting period', 'Add the baby to your health insurance', 'Build your buffer before parental leave starts', 'Apply for the birth certificate early']],
  job_change: ['Job change', 0, ['Get the offer in writing before you resign', 'Check the gap between your last and first salary', 'Transfer your PF', 'Wait for new salary slips before a loan application']],
  job_loss: ['Job loss', 0, ['Pay rent, food and insurance first', 'Ask lenders for revised dates before you miss one', 'Pause practice EMIs and non-essentials', 'Collect your relieving letter and final settlement']],
  move: ['Moving home', 0, ['Keep the deposit receipt', 'Update your address with your bank and on Aadhaar', 'Get three quotes from movers', 'Overlap the two homes for as few days as possible']],
  medical: ['Medical bills', 0, ['Ask the hospital for a cashless claim', 'Keep every bill and discharge paper', 'Ask about paying in instalments', 'Tell lenders early if a due is at risk']]
};
export function life(S, now, { event, amount, date, salary }) {
  const [name, monthlyCost, steps] = EVENTS[event], N = structuredClone(S), why = [], patch = {}, set = o => { Object.assign(N, o); Object.assign(patch, o); };
  if (monthlyCost) { set({ dues: [...N.dues, { n: 'Baby costs', a: monthlyCost, d: 10, m: 0 }].slice(-40) }); why.push(`Adds ${inr(monthlyCost)} a month for the baby. This is an assumption, so edit it on the Payday screen.`); }
  if (event === 'job_loss') set({ salary: 0, emi: 0, auto: true });
  else if (salary > 0) { why.push(`Monthly salary changes from ${inr(S.salary)} to ${inr(salary)}.`); set({ salary }); }
  if (event !== 'job_loss' && (amount > 0 || ['wedding', 'move', 'medical', 'baby'].includes(event))) {
    let d = parseDay(date) || add(now, 45); if (d < now || d > add(now, HORIZON - 1)) { why.push(`The forecast covers 12 weeks, so I placed the cost on ${dm(add(now, HORIZON - 1))}.`); d = add(now, HORIZON - 1); }
    set({ evName: name, evDate: iso(d), evAmt: amount || 0, fest: true, auto: true });
    const safe = cap(N, now); if (!amount) { set({ evAmt: safe }); why.push(`A safe budget is ${inr(safe)} on ${dm(d)}.`); }
    else why.push(amount <= safe ? `${inr(amount)} fits on ${dm(d)}. Your safe limit is ${inr(safe)}.` : `${inr(amount)} is ${inr(amount - safe)} more than your safe limit of ${inr(safe)}, so festival mode will hold you to the limit.`);
  }
  let title = `${name}: here is your plan`;
  if (event === 'job_loss') {
    const i = sim(N, now).findIndex(x => x.b < 0); title = i < 0 ? 'Job loss: your money lasts at least 12 weeks' : `Job loss: your money lasts until about ${dm(add(now, Math.max(0, i - 1)))}`;
    why.push('Salary and practice EMIs are paused, and daily spending drops by 40%.');
  } else {
    const a = route(S), m = maxEmi(N), emi = Math.min(S.emi, m);
    if (emi !== S.emi) set({ emi }); const b = route(N);
    if (a.left && Number.isFinite(b.eta)) { set({ months: Math.max(N.months, b.eta) }); why.push(a.eta === b.eta ? `${S.goal} stays about ${b.eta} months away.` : `${S.goal} moves from about ${a.eta} to ${b.eta} months away.`); }
    else if (a.left) why.push(`${S.goal} is paused until your practice EMI restarts.`);
  }
  return { agent: 'life', verdict: 'plan', title, why, steps, patch, action: 'Apply this plan' };
}

// ---------- Rules: understands a request without any AI ----------
const UNIT = '(crores?|cr|lakhs?|lacs?|l|k|thousand|hundred)', NOTMONEY = '(?:months?|weeks?|days?|nights?|years?|yrs?|hours?|people|persons?|friends|kids|guests|pieces?|packets?|packs?|kg|gb|tb|inch(?:es)?|%)';
export function amountIn(t) {
  const m = [...t.matchAll(new RegExp(`(₹|\\brs\\.?\\s*|\\binr\\s*|\\b(?:for|at|cost(?:s|ing)?|worth|priced|price|is|of|around|about|under)\\s+)?(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${UNIT}\\b)?\\s*(₹|/-|\\brs\\b\\.?|\\brupees?\\b|\\brupaye\\b|\\binr\\b|\\bbucks\\b)?(?!\\d)(?!\\s*${NOTMONEY}\\b)(?!\\s*%)`, 'gi'))]
    .filter(x => !/[a-z]$/i.test(t.slice(0, x.index + (x[1] || '').length)) || x[1])
    .map(x => { const u = (x[3] || '').toLowerCase(), n = parseFloat(x[2].replace(/,/g, '')), word = /^[a-z]+\s+$/i.test(x[1] || '') && !/^(rs|inr)/i.test(x[1]); return { n: Math.round(n * (/^c/.test(u) ? 1e7 : /^l/.test(u) ? 1e5 : u === 'hundred' ? 100 : u ? 1e3 : 1)), sure: !!(x[4] || x[3] || (x[1] && !word)), hint: word }; });
  // A marked price wins, then a number after "for" or "costs", then any number big enough to be one.
  return (m.find(x => x.sure) || m.find(x => x.hint) || m.find(x => x.n >= 100))?.n || 0;
}
export function dateIn(t, now) {
  const w = /in (\d+|a|one|two|three) (day|week|month)s?/i.exec(t);
  if (w) { const n = { a: 1, one: 1, two: 2, three: 3 }[w[1].toLowerCase()] || +w[1]; return iso(w[2].toLowerCase() === 'month' ? new Date(now.getFullYear(), now.getMonth() + n, Math.min(28, now.getDate())) : add(now, n * (w[2].toLowerCase() === 'week' ? 7 : 1))); }
  for (let i = 0; i < 12; i++) { const m = new RegExp(`(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+)?\\b(${MON[i]}|${MON[i].slice(0, 3)})\\b(?:\\s+(\\d{1,2})\\b)?`, 'i').exec(t); if (!m || (i === 4 && !/\b(in|on|by|this|next)\s+(\d+\w*\s+)?may\b/i.test(t))) continue; let d = new Date(now.getFullYear(), i, +(m[1] || m[3] || 15)); if (d < now) d = new Date(now.getFullYear() + 1, i, d.getDate()); return iso(d); }
  return null;
}
export function understand(text, now) {
  const t = text.trim(), L = t.toLowerCase(), amount = amountIn(L), mo = /(\d+)\s*months?/.exec(L), yr = /(\d+)\s*years?/.exec(L), months = mo ? +mo[1] : yr ? yr[1] * 12 : undefined;
  const buying = /\b(buy|afford|purchase|order|spend)\b/.test(L);
  const ev = /lost my job|laid off|job loss|fired|lose my job/.test(L) ? 'job_loss' : /new job|chang\w* jobs?|switch\w* jobs?|job change/.test(L) ? 'job_change' : /married|marry|wedding|shaadi/.test(L) ? 'wedding' : /baby|pregnan|expecting/.test(L) ? 'baby' : /hospital|surgery|medical/.test(L) ? 'medical' : /moving|shifting|new flat|new house|relocat/.test(L) ? 'move' : null;
  if (ev && !buying) return { tool: 'life_event', args: ev === 'job_change' ? { event: ev, salary: amount || undefined } : { event: ev, amount: amount || undefined, date: dateIn(t, now) || undefined } };
  if (!buying && /\bscore\b|cibil|credit card|\bcards?\b|utili[sz]ation|card usage/.test(L)) return { tool: 'coach_score', args: { cash: amount || undefined } };
  if (!buying && /goal|loan|route|down ?payment|save|reach|faster|sooner/.test(L)) { const g = /\b(home|house|car|bike|education|business)\b/.exec(L); return { tool: 'plan_route', args: { goal: g ? { house: 'Home' }[g[1]] ? 'Home loan' : g[1][0].toUpperCase() + g[1].slice(1) + ' loan' : undefined, months, target: amount || undefined } }; }
  if (/how much .*(spend|afford|have|left)|safe to spend|can i spend\??$|run(ning)? out|(am i|will i be) (ok|okay|safe|broke)/.test(L) && !amount) return { tool: 'safe_spend', args: {} };
  const item = itemIn(t);
  if (amount) return { tool: 'judge_purchase', args: { item: item || 'this', amount } };
  if (buying || /\b(should|can|could|may) i (get|have|eat|order|take|go)\b/.test(L)) return { ask: `What's the price of ${item || 'it'}? You can reply with just the number.`, needs: 'price' };
  if (/^(hi|hello|hey|namaste|thanks|thank you|ok|okay)\b/.test(L)) return { ask: 'Hello! Ask me about a purchase, a goal, your credit score or a life change.' };
  return { ask: "I can only help with your money decisions. I can check a purchase, plan a goal, improve your credit habits or prepare for a life change." };
}
export function itemIn(t) {
  const m = /\b(?:buy|afford|purchase|order|get|have|eat|take|go (?:to|on|for)|on)\s+(.+)/i.exec(t); if (!m) return '';
  const x = m[1].replace(new RegExp(`(₹|\\brs\\.?|\\binr)?\\s*(?<![a-z0-9])(?<!(?:iphone|galaxy|pixel|ps|model|pro|note)\\s?)\\d[\\d,.]*\\s*(?:${UNIT}\\b)?\\s*(₹|/-|\\brs\\b\\.?|\\brupees?\\b|\\brupaye\\b|\\bbucks\\b)?(?!\\s*${NOTMONEY})`, 'gi'), (all, pre, unit, post, at, whole) => !pre && !unit && !post && parseFloat(all) < 100 && !/\b(for|at|of|costs?|worth|is)\s*$/i.test(whole.slice(0, at)) ? all : ' ')
    .replace(/\b(worth|costing|priced|which|that costs?|now|today|tonight|right now|please|this month)\b.*$/i, '').replace(/[?.!,"]/g, ' ').replace(/\s+/g, ' ').trim().replace(/(\s+(for|at|of|around|about|under|is|costs?|in|on))+$/i, '').replace(/^(for|of|at)\s+/i, '').trim();
  return x.slice(0, 40);
}
// Runs a tool call from the rules or the AI. Returns null when the details aren't usable.
export function act(S, now, { tool, args = {} }) {
  const n = (v, hi = 1e9) => { v = +v; return Number.isFinite(v) && v > 0 ? Math.min(v, hi) : undefined; }, s = (v, l) => typeof v === 'string' && v.trim() ? v.trim().slice(0, l) : undefined;
  if (tool === 'judge_purchase') return n(args.amount) ? judge(S, now, { item: s(args.item, 40), amount: n(args.amount) }) : null;
  if (tool === 'safe_spend') return spare(S, now);
  if (tool === 'coach_score') return coach(S, now, { cash: n(args.cash) });
  if (tool === 'plan_route') return plan(S, now, { goal: s(args.goal, 40), months: n(args.months, 600) && Math.max(1, Math.round(n(args.months, 600))), target: n(args.target) });
  if (tool === 'life_event') return Object.hasOwn(EVENTS, args.event) ? life(S, now, { event: args.event, amount: n(args.amount), date: s(args.date, 10), salary: n(args.salary) }) : null;
  return null;
}
