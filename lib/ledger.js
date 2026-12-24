import { fail, money2, str } from './http.js';
import { clean, iso, add, parseDay, CATS } from '../public/engine.js';
import { INCOME, KINDS, guess, sync, norm, dueKey, sampleMoney, autoDue } from '../public/money.js';
export const isId = v => /^[0-9a-f-]{36}$/i.test(v || '');
export async function load(t, uid, now) {
  const accounts = (await t(`select a.id,a.name,a.kind,a.lim,a.opening + coalesce((select sum(case when x.kind='in' then x.amount else -x.amount end) from txns x where x.account_id=a.id),0) + coalesce((select sum(x.amount) from txns x where x.to_id=a.id),0) as balance from accounts a where a.user_id=$1 order by a.seq`, [uid])).map(a => ({ ...a, lim: +a.lim, balance: +a.balance }));
  const txns = (await t(`select id,account_id as account,to_id as "to",kind,amount,category,note,to_char(day,'YYYY-MM-DD') as day from txns where user_id=$1 and day>=$2::date order by day desc,seq desc limit 1500`, [uid, iso(add(now, -190))])).map(x => ({ ...x, amount: +x.amount }));
  return { accounts, txns };
}
// Checks one entry from outside. Both accounts must belong to this person.
export function entry(b, ids, now) {
  const kind = ['in', 'out', 'move'].includes(b.kind) ? b.kind : fail(400, 'Choose spent, received or moved.'), day = parseDay(b.day), account = ids.includes(b.account) ? b.account : fail(400, 'Choose an account.'), to = kind === 'move' ? ids.includes(b.to) && b.to !== account ? b.to : fail(400, 'Choose a different account to move money to.') : null;
  if (!day || day < add(now, -3700) || day > add(now, 1)) fail(400, 'Choose a date up to today.'); const note = typeof b.note === 'string' ? b.note.trim().slice(0, 60) : '';
  const list = kind === 'in' ? INCOME : CATS, category = kind === 'move' ? 'Transfer' : list.includes(b.category) ? b.category : guess(note, kind); return { kind, day: iso(day), account, to, amount: money2(b.amount, 'an amount'), note: note || category, category };
}
export const insert = (t, uid, rows, source = 'manual') => t(`insert into txns(user_id,account_id,to_id,kind,amount,category,note,day,source,fp) select $1,r.account,r."to",r.kind,r.amount,r.category,r.note,r.day,$3,r.fp from jsonb_to_recordset($2::text::jsonb) as r(account uuid,"to" uuid,kind text,amount numeric,category text,note text,day date,fp text) on conflict(user_id,fp) do nothing returning id`, [uid, JSON.stringify(rows), source]);
export const lock = async (t, uid, now) => clean((await t('select data from states where user_id=$1 for update', [uid]))[0].data, now);
// Paying a due by name also ticks it off for that month.
export function tick(S, e) { if (e.kind === 'in') return S; const d = S.dues.find(x => norm(x.n) && norm(x.n) === norm(e.note)); if (!d) return S; const k = dueKey(d, e.day); return S.paid.includes(k) ? S : { ...S, paid: [...S.paid, k].slice(-120) }; }
// Records dues that the bank collects automatically, once each, on their due day.
async function collect(t, uid, S, now) {
  const D = autoDue(S, now); if (!D.length) return S; const [a] = await t(`select id from accounts where user_id=$1 order by (kind='bank') desc,seq limit 1`, [uid]);
  if (a) await insert(t, uid, D.map(d => ({ kind: 'out', day: d.day, account: a.id, to: null, amount: d.a, note: d.n, category: guess(d.n) === 'Other' ? 'Bills' : guess(d.n), fp: `auto|${d.n}|${d.day}` })), 'auto'); return { ...S, paid: [...S.paid, ...D.map(d => dueKey(d, d.day))].slice(-120) };
}
export async function settle(t, uid, S, now) {
  S = await collect(t, uid, S, now); const M = await load(t, uid, now), N = S.live ? sync(S, M, now) : S, [old] = await t('select data,rev from states where user_id=$1', [uid]);
  const same = JSON.stringify(clean(old.data, now)) === JSON.stringify(clean(N, now)), state = same ? { data: N, rev: old.rev } : (await t('update states set data=$1,rev=rev+1 where user_id=$2 returning data,rev', [N, uid]))[0]; return { ...M, state };
}
export const addAccount = (t, uid, b) => { const kind = Object.hasOwn(KINDS, b.kind) ? b.kind : fail(400, 'Choose a type.'), v = Math.round((+b.balance || 0) * 100) / 100; if (Math.abs(v) > 1e9) fail(400, 'Enter a smaller balance.'); return t('insert into accounts(user_id,name,kind,lim,opening) values($1,$2,$3,$4,$5) returning id', [uid, str(b.name, 30, 'a name'), kind, kind === 'card' ? Math.max(0, Math.min(1e9, +b.lim || 0)) : 0, kind === 'card' ? -Math.abs(v) : v]); };
export async function sampleLedger(t, uid, now) {
  const L = sampleMoney(now), ids = []; await t('delete from accounts where user_id=$1', [uid]);
  for (const a of L.accounts) ids.push((await t('insert into accounts(user_id,name,kind,lim,opening) values($1,$2,$3,$4,$5) returning id', [uid, a.name, a.kind, a.lim, a.opening]))[0].id);
  await insert(t, uid, L.txns.map(x => ({ ...x, account: ids[x.account], to: x.to === null ? null : ids[x.to] })), 'sample');
}
