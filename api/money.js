import { tx } from '../lib/db.js';
import { handle, json, fail, uuid, user, today, limit } from '../lib/http.js';
import { load, entry, insert, lock, tick, settle, addAccount } from '../lib/ledger.js';
import { norm, dueKey } from '../public/money.js';
import { parseDay, clean } from '../public/engine.js';
import { sampleLedger } from '../lib/ledger.js';
export const GET = handle(async request => { const u = await user(request), now = today(new URL(request.url).searchParams.get('today')); return json(await tx(async t => {
    let S = await lock(t, u.id, now);
    // Demos made before the tracker existed get its sample accounts too.
    if (u.demo && !(await t('select 1 from accounts where user_id=$1 limit 1', [u.id])).length && !(await t(`select 1 from proposals where user_id=$1 and status='logged' limit 1`, [u.id])).length) { const [s] = await t('select data from states where user_id=$1', [u.id]); if (s.data.live === undefined) { await sampleLedger(t, u.id, now); S = { ...S, live: true, budgets: { Food: 8000, Transport: 6000, Shopping: 4000, Groceries: 7000 } }; } }
    return settle(t, u.id, S, now);
  })); });
export const POST = handle(async (request, b) => {
  const u = await user(request), now = today(b.today); await limit('money' + u.id, 400, 600);
  return json(await tx(async t => {
    let S = await lock(t, u.id, now), extra = {}; const M = await load(t, u.id, now), ids = M.accounts.map(a => a.id), own = v => ids.includes(v) ? v : fail(404, 'That account was not found.');
    if (b.action === 'account') { if (b.id) { const a = M.accounts.find(x => x.id === own(b.id)), n = String(b.name || '').trim().slice(0, 30) || a.name, want = b.balance === undefined ? a.balance : a.kind === 'card' ? -Math.abs(+b.balance || 0) : +b.balance || 0; if (Math.abs(want) > 1e9) fail(400, 'Enter a smaller balance.'); await t('update accounts set name=$1,lim=$2,opening=opening+$3 where id=$4', [n, a.kind === 'card' ? Math.max(0, Math.min(1e9, +b.lim || 0)) : 0, Math.round((want - a.balance) * 100) / 100, a.id]); if (a.kind === 'card') S.debts = S.debts.map(d => d.n === a.name ? { ...d, n } : d); }
      else { if (ids.length >= 20) fail(400, 'You can have up to 20 accounts.'); if (M.accounts.some(a => a.name.toLowerCase() === String(b.name || '').trim().toLowerCase())) fail(409, 'You already have an account with this name.'); await addAccount(t, u.id, b); if (!ids.length) S.live = true; } }
    else if (b.action === 'account_delete') await t('delete from accounts where id=$1 and user_id=$2', [own(b.id), u.id]);
    else if (b.action === 'add') { const e = entry(b, ids, now); await insert(t, u.id, [e]); S = tick(S, e); }
    else if (b.action === 'edit') { const e = entry(b, ids, now), r = await t('update txns set account_id=$1,to_id=$2,kind=$3,amount=$4,category=$5,note=$6,day=$7 where id=$8 and user_id=$9 returning id', [e.account, e.to, e.kind, e.amount, e.category, e.note, e.day, uuid(b.id), u.id]); if (!r.length) fail(404, 'That entry was not found.'); }
    else if (b.action === 'delete') { const [r] = await t(`delete from txns where id=$1 and user_id=$2 returning note,to_char(day,'YYYY-MM-DD') as day`, [uuid(b.id), u.id]); if (r) { const d = S.dues.find(x => norm(x.n) === norm(r.note)); if (d) S.paid = S.paid.filter(k => k !== dueKey(d, r.day)); } }
    else if (b.action === 'import') { const rows = Array.isArray(b.rows) ? b.rows.slice(0, 1000) : [], seen = {}, E = rows.map(r => { const e = entry({ ...r, account: b.account }, ids, now), k = [e.account, e.day, e.kind, e.amount, e.note.toLowerCase()].join('|'); seen[k] = (seen[k] || 0) + 1; return { ...e, fp: k + '|' + seen[k] }; }); if (!E.length) fail(400, 'There is nothing to import.'); const done = await insert(t, u.id, E, 'import'); for (const e of E) S = tick(S, e); extra = { added: done.length, skipped: E.length - done.length }; }
    else if (b.action === 'pay_due') { const d = S.dues.find(x => x.n === b.name) || fail(404, 'That due was not found.'); const day = parseDay(b.day) ? b.day : fail(400, 'Bad request.'), k = dueKey(d, day), a = ids.includes(b.account) ? b.account : (M.accounts.find(x => x.kind === 'bank') || M.accounts[0])?.id; if (!S.paid.includes(k)) { S.paid = [...S.paid, k].slice(-120); if (a && d.a > 0) await insert(t, u.id, [{ ...entry({ kind: 'out', amount: d.a, note: d.n, day: b.today, account: a, category: /bill/i.test(d.n) ? 'Bills' : undefined }, ids, now) }]); } }
    else if (b.action === 'setup') { // First-time setup: everything saves together or not at all.
      const L = Array.isArray(b.accounts) ? b.accounts.slice(0, 8) : []; if (!ids.length) for (const a of L) await addAccount(t, u.id, a); const f = b.figures && typeof b.figures === 'object' ? b.figures : {}, pick = Object.fromEntries(['salary', 'payday', 'daily', 'dues', 'goal', 'target', 'months', 'emi', 'saved', 'age', 'missed', 'asks', 'score'].filter(k => f[k] !== undefined).map(k => [k, f[k]])); S = clean({ ...S, ...pick, ready: true, live: true }, now); }
    else if (b.action === 'due') { const i = S.dues.findIndex(x => x.n === b.name); if (i < 0) fail(404, 'That due was not found.'); const upi = String(b.upi || '').trim(); if (upi && !/^[\w.-]{2,60}@[a-z][a-z0-9.]{1,30}$/i.test(upi)) fail(400, 'A UPI ID looks like name@bank.'); const d = S.dues[i], auto = b.auto === true; S.dues[i] = { n: d.n, a: d.a, d: d.d, m: d.m, ...(upi ? { upi } : {}), ...(auto ? { auto, since: d.since || parseDay(b.today) && b.today || new Date().toISOString().slice(0, 10) } : {}) }; }
    else if (b.action === 'live') S.live = b.on === true && ids.length > 0; else fail(400, 'Bad request.');
    return { ...await settle(t, u.id, S, now), ...extra };
  }));
});
