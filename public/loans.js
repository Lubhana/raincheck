// Loans: approval odds, credit matching and applications. Pure functions, shared by browser and server.
import { inr, habits, monthly, yearly, HORIZON } from './engine.js';
export const MODEL = {"w": {"clean": 3.6789, "burden": -2.8937, "co": 0.4291}, "b": -1.9453, "rows": 529, "accuracy": 0.817, "auc": 0.741, "baseline": 0.692, "balanced": 0.717, "brier": 0.147};
export const KINDS = { personal: ['Personal loan', 14, 36, 'No security needed, so rates are higher.'], home: ['Home loan', 8.5, 240, 'The home is the security.'], car: ['Car loan', 9.5, 60, 'The car is the security.'], education: ['Education loan', 10, 84, 'Often starts repayment after the course.'], gold: ['Gold loan', 10, 12, 'Your jewellery is the security.'] };
export const emi = (P, rate, n) => { const r = rate / 1200; return r ? P * r / (1 - (1 + r) ** -n) : P / n; };
export const borrow = (E, rate, n) => { const r = rate / 1200; return r ? E * (1 - (1 + r) ** -n) / r : E * n; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// An estimate on the 300 to 900 scale. The bureaus' formula is private, so this is always a range.
export function scoreRange(S) { const h = habits(S).total, mid = S.score ? S.score : Math.round((330 + h * 5.6) / 5) * 5, w = S.score ? 0 : S.debts.length && S.age ? 35 : 70; return { mid, lo: clamp(mid - w, 300, 900), hi: clamp(mid + w, 300, 900), real: !!S.score }; }
export const scoreWord = v => v >= 775 ? 'Excellent' : v >= 725 ? 'Good' : v >= 650 ? 'Fair' : 'Needs work';
export const emisNow = S => { const d = S.debts.filter(x => !x.lim && x.bal > 0).reduce((t, x) => t + x.min, 0), e = S.dues.filter(x => /\bemi\b|loan/i.test(x.n)).reduce((t, x) => t + (x.m ? x.a / 12 : x.a), 0); return Math.max(d, e); };
export function odds(S, { amount, rate, months, co }) {
  const E = emi(amount, rate, months), have = emisNow(S), burden = S.salary > 0 ? (have + E) / S.salary : 9;
  const clean = S.score ? clamp((S.score - 600) / 150, 0, 1) : S.missed ? [.75, .45, .2, 0][Math.min(4, S.missed) - 1] : S.age ? 1 : .6;
  // In the training data, a bad history means failing the lender's guidelines, so one or two late payments count only in part.
  const z = MODEL.b + MODEL.w.clean * clean + MODEL.w.burden * Math.min(1, burden) + MODEL.w.co * (co ? 1 : 0), model = 1 / (1 + Math.exp(-z));
  // The practice data has few overloaded borrowers, so a plain affordability rule lowers the odds as EMIs eat into income.
  const P = [[.4, 1], [.5, .75], [.6, .4], [.75, .12], [1, .03]]; let k = burden <= .4 ? 1 : burden >= 1 ? .03 : 1; for (let i = 1; i < P.length; i++) if (burden > P[i - 1][0] && burden <= P[i][0]) k = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (burden - P[i - 1][0]) / (P[i][0] - P[i - 1][0]);
  return { p: clamp(model * k, .01, .97), emi: E, have, burden, clean, total: E * months, interest: E * months - amount };
}
export const chance = p => p >= .7 ? 'Likely' : p >= .45 ? 'Uncertain' : 'Unlikely';
export function advise(S, q) {
  const o = odds(S, q), base = Math.round(o.p * 100), why = [], up = [], pct = Math.round(o.burden * 100), gain = (label, S2, q2, act) => { const n = Math.round(odds(S2, q2).p * 100); if (n > base + 1) up.push({ label, to: n, act }); };
  if (!S.salary) return { o, why: [['bad', 'Add your income first. Lenders start there.']], up };
  why.push([o.burden <= .4 ? 'good' : o.burden <= .5 ? 'mid' : 'bad', `EMIs would take ${pct}% of your income${o.have ? `, including ${inr(o.have)} you already pay` : ''}. Many lenders look for 40 to 50% or less.`]);
  why.push(S.score ? [S.score >= 725 ? 'good' : S.score >= 650 ? 'mid' : 'bad', `Your score of ${S.score} is ${scoreWord(S.score).toLowerCase()}.`] : S.missed ? ['bad', `${S.missed} missed payment${S.missed > 1 ? 's' : ''} in the last year. This weighs more than anything else in the model.`] : S.age ? ['good', 'No missed payments in the last year.'] : ['mid', 'No credit history given, so lenders have little to go on.']);
  if (S.limit > 0) { const u = Math.round(S.used / S.limit * 100); why.push([u <= 30 ? 'good' : 'mid', `Cards are ${u}% used${u > 30 ? '. Lenders may read that as money stress' : ''}.`]); } if (S.asks >= 3) why.push(['mid', `${S.asks} recent applications. Several in a short time can count against you.`]);
  const fit = Math.max(0, S.salary * .4 - o.have), max = Math.floor(borrow(fit, q.rate, q.months) / 10000) * 10000; if (max > 0 && max < q.amount) gain(`Borrow ${inr(max)} instead`, S, { ...q, amount: max }, { amount: max });
  const cap = { personal: 60, home: 360, car: 84, education: 180, gold: 24 }[q.kind] || 60; if (q.months < cap) gain(`Take ${cap >= 24 ? cap / 12 + ' years' : cap + ' months'} to repay. You would pay more interest`, S, { ...q, months: cap }, { months: cap });
  if (!q.co) gain('Apply with an earning family member', S, { ...q, co: true }, { co: true }); if (S.missed && !S.score) gain('Keep a year with no missed payments', { ...S, missed: 0 }, q, null);
  return { o, why, up: up.sort((a, b) => b.to - a.to).slice(0, 4), max };
}
// Matches types of credit, never brands, and takes no commission. "Don't borrow" is a valid answer.
export function match(S) {
  const R = scoreRange(S), use = S.limit > 0 ? S.used / S.limit : 0, dear = S.debts.filter(d => d.bal > 0 && d.apr >= 24), dearSum = dear.reduce((t, d) => t + d.bal, 0), load = S.salary ? emisNow(S) / S.salary : 1, card = S.debts.some(d => d.lim > 0), L = [], put = (fit, n, why, watch, next) => L.push({ fit: clamp(Math.round(fit), 0, 100), n, why, watch, next });
  if (dearSum > 0) { const now = dearSum * dear.reduce((t, d) => t + d.apr * d.bal, 0) / dearSum / 100, then = dearSum * .14; put(60 + (use > .3 ? 20 : 0) + (dearSum > 20000 ? 10 : 0) - (S.missed * 12) - (load > .45 ? 25 : 0), 'One cheaper loan to replace card debt', `You owe ${inr(dearSum)} at high rates, costing about ${inr(now)} a year. At 14%, it would be about ${inr(then)} in the first year.`, 'Only works if you stop building up the card balance again. Check the processing fee.', { kind: 'personal', amount: Math.ceil(dearSum / 1000) * 1000, months: 24 }); }
  if (!card || R.mid < 680) put(card ? 55 : 82, 'Secured card against a fixed deposit', card ? 'An easier approval that builds a clean record.' : 'Builds a credit history with little approval risk, and your deposit keeps earning.', 'The bank can use the deposit if you do not pay.');
  if (card && R.mid >= 700 && use > .3 && !S.missed) put(66, 'A higher limit on a card you already have', `The same spending on a bigger limit lowers your ${Math.round(use * 100)}% usage.`, 'Ask if they do a hard check first. Skip this if a bigger limit makes you spend more.');
  if (card && R.mid >= 720 && use <= .3 && S.asks < 2) put(58, 'A no-fee rewards card', 'You pay on time and use little of your limit, so rewards can be worth more than they cost.', 'Interest wipes out rewards if you carry a balance.');
  if (S.saved > 50000 || S.hist.length) put(48, 'Loan or overdraft against your deposit', 'Usually much cheaper than a personal loan, and quick, because your own deposit backs it.', 'Your deposit is locked until you repay.');
  if (S.asks >= 3 || load > .5 || S.missed >= 2) put(95, 'Nothing new for six months', load > .5 ? `EMIs already take ${Math.round(load * 100)}% of your income.` : S.asks >= 3 ? `You have applied ${S.asks} times recently. A pause protects your score.` : 'A run of on-time payments will open cheaper options.', 'Ignore "pre-approved" offers. They can still lead to a hard check.');
  return L.sort((a, b) => b.fit - a.fit).slice(0, 4);
}
export const DOCS = k => ['PAN card', 'Address proof', 'Last 3 salary slips, or 2 years of tax returns', 'Last 6 months of bank statements', ...({ home: ['Property papers and builder approvals', 'Down payment proof'], car: ['Car quotation'], education: ['Admission letter and fee details'], gold: ['Gold for valuation'] }[k] || []), 'A recent photo'];
export const APR = (amount, rate, months, fee) => { const E = emi(amount, rate, months); let lo = 0, hi = 200; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; borrow(E, m, months) > amount - fee ? lo = m : hi = m; } return lo; };
// The practice lender. It is part of this app: no real lender is contacted and no money moves.
export function lender(S, a) {
  const o = odds(S, a), fee = Math.round(Math.min(10000, a.amount * .01)), ok = o.p >= .55 && o.burden <= .5; if (ok) return { ok, p: o.p, emi: Math.round(o.emi), fee, apr: +APR(a.amount, a.rate, a.months, fee).toFixed(2), total: Math.round(o.total + fee), got: a.amount - fee };
  const A = advise(S, a); return { ok, p: o.p, why: A.why.filter(w => w[0] !== 'good').map(w => w[1]), try: A.up[0]?.label || null };
}
export function readLoan(t) { const L = t.toLowerCase(), kind = /home|house|flat|property/.test(L) ? 'home' : /car|bike|vehicle|scooter/.test(L) ? 'car' : /education|study|college|course/.test(L) ? 'education' : /gold/.test(L) ? 'gold' : 'personal', y = /(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/.exec(L), m = /(\d+)\s*months?/.exec(L); return { kind, months: y ? Math.round(y[1] * 12) : m ? +m[1] : KINDS[kind][2] }; }
