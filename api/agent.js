import { q, tx } from '../lib/db.js';
import { handle, json, fail, str, uuid, user, limit, today } from '../lib/http.js';
import { askAI } from '../lib/ai.js';
import { answer, find } from '../lib/rag.js';
import { load, entry, insert, lock, tick, settle } from '../lib/ledger.js';
import { amountIn, weeks, clean, iso, inr, dm, parseDay } from '../public/engine.js';
import { hear, act, readEntry, norm, dueKey } from '../public/money.js';
const view = p => ({ id: p.id, ask: p.ask.slice(0, 180), mode: p.mode, status: p.status, ...p.result, patch: undefined, trial: undefined });
const list = async u => (await q('select * from proposals where user_id=$1 order by created desc limit 20', [u.id])).map(view);
export const GET = handle(async request => json({ items: await list(await user(request)) }));
export const POST = handle(async (request, b) => {
  const u = await user(request), now = today(b.today);
  if (b.action === 'ask') {
    const text = str(b.text, 2000, 'a question'), prev = typeof b.prev === 'string' ? b.prev.trim().slice(0, 400) : ''; await limit('ask' + u.id, 60, 600);
    const [s] = await q('select data from states where user_id=$1', [u.id]), S = clean(s.data, now), M = await load(q, u.id, now), [pending] = await q(`select lender,amount from requests where user_id=$1 and status='pending' order by created desc limit 1`, [u.id]), x = { pending: pending && { ...pending, amount: +pending.amount } };
    let call = hear(text, now, S, M), mode = 'rules', ai = null;
    // Pasted messages are checked here and never sent to the AI. Clear entries don't need it either.
    if (!['check_message', 'log_entry'].includes(call.tool)) {
      try { await limit('ai' + u.id, 60, 86400); await limit('aiall', 1500, 86400); ai = await askAI(text, iso(now), prev); } catch (e) { if (!e.status) throw e; }
      if (!ai && prev && /\d/.test(text) && (!call.tool || call.args.item === 'this')) { const n = amountIn('for ' + text); if (n) { const c = hear(`${prev.replace(/[?.!\s]+$/, '')} for ₹${n}`, now, S, M); if (c.tool) call = c; } }
    }
    // If the AI only asks a question back but the rules already have a full answer, give the answer.
    if (ai?.ask && /\?\s*$/.test(ai.ask) && call.tool && call.args?.item !== 'this' && act(S, M, now, call, x)) ai = null;
    if (ai?.tool === 'log_entry') { const a = ai.args, e = readEntry(`${a.kind === 'in' ? 'received' : 'spent'} ${+a.amount || 0} on ${String(a.note || '').slice(0, 60)}`, now, M); ai = e ? { tool: 'log_entry', args: { ...e, day: parseDay(a.day) && parseDay(a.day) <= now ? a.day : e.day } } : null; }
    if (ai?.tool === 'check_message') ai.args = { text };
    if (ai) { mode = 'ai'; if (ai.tool && !['log_entry', 'ask_rules'].includes(ai.tool) && !act(S, M, now, ai, x)) mode = 'rules'; else call = ai; }
    if (call.tool === 'log_entry') {
      const e = call.args; if (!M.accounts.length) return json({ say: 'Add an account on the Money screen first. Then I can log spending for you.', mode });
      return json(await tx(async t => {
        let S = await lock(t, u.id, now); const ok = entry({ ...e, account: e.account || M.accounts[0].id }, M.accounts.map(a => a.id), now), [r] = await insert(t, u.id, [ok], 'agent'); S = tick(S, ok); const money = await settle(t, u.id, S, now), acc = M.accounts.find(a => a.id === ok.account), spent = money.txns.filter(y => y.kind === 'out' && y.category === ok.category && y.day.startsWith(ok.day.slice(0, 7))).reduce((n, y) => n + y.amount, 0), bud = S.budgets[ok.category];
        const result = { agent: 'logger', verdict: 'done', title: `Added: ${ok.note}, ${inr(ok.amount)}${ok.kind === 'in' ? ' received' : ''}`, why: [`${ok.category}, ${dm(parseDay(ok.day))}, ${acc.name}.`, ...(ok.kind === 'out' ? [`${ok.category} this month: ${inr(spent)}${bud ? ` of ${inr(bud)}` : ''}.`] : [])], patch: null, action: null, txn: r.id };
        const [p] = await t(`insert into proposals(user_id,ask,result,mode,status) values($1,$2,$3,$4,'logged') returning *`, [u.id, text, result, mode]); return { item: view(p), money };
      }));
    }
    // Questions no agent claims go to the Rules Expert if it has a good source.
    if (!call.tool && !call.needs && mode === 'rules' && text.length > 5 && find(text).length) call = { tool: 'ask_rules', args: { question: text } };
    const res = call.tool === 'ask_rules' ? await answer(text) : call.tool ? act(S, M, now, call, x) : null;
    if (!res) return json({ say: call.ask || (call.tool === 'write_message' ? `Which payment is it about? You have ${S.dues.map(d => d.n).join(', ') || 'no dues saved yet'}.` : 'I need a little more detail to answer that.'), needs: call.needs || (ai?.ask && /price|cost|how much/i.test(ai.ask) ? 'price' : undefined), mode });
    // Shows what the decision does to the forecast, before anyone approves it.
    const then = res.patch || res.trial; if (then && S.ready) res.chart = { now: weeks(S, now).map(w => Math.round(w.lo)), then: weeks(clean({ ...S, ...then }, now), now).map(w => Math.round(w.lo)), from: weeks(S, now).map(w => dm(w.s)) };
    const [p] = await q('insert into proposals(user_id,ask,result,mode,status) values($1,$2,$3,$4,$5) returning *', [u.id, text, res, mode, res.patch ? 'open' : 'info']);
    return json({ item: view(p) });
  }
  const id = uuid(b.id);
  if (b.action === 'dismiss') { await q(`update proposals set status='dismissed' where id=$1 and user_id=$2 and status='open'`, [id, u.id]); return json({ ok: true }); }
  if (b.action === 'undo') return json(await tx(async t => {
    let S = await lock(t, u.id, now); const [p] = await t(`update proposals set status='undone' where id=$1 and user_id=$2 and status='logged' returning result`, [id, u.id]); if (!p) fail(409, 'This was already undone.');
    const [r] = await t(`delete from txns where id=$1 and user_id=$2 returning note,to_char(day,'YYYY-MM-DD') as day`, [p.result.txn, u.id]); if (r) { const d = S.dues.find(y => norm(y.n) === norm(r.note)); if (d) S.paid = S.paid.filter(k => k !== dueKey(d, r.day)); } return { money: await settle(t, u.id, S, now) };
  }));
  if (b.action === 'approve') return json(await tx(async t => {
    const S = await lock(t, u.id, now), [p] = await t(`update proposals set status='approved' where id=$1 and user_id=$2 and status='open' returning result`, [id, u.id]); if (!p) fail(409, 'This suggestion was already handled.');
    // One approval makes the others stale, because they were worked out from the old figures.
    await t(`update proposals set status='expired' where user_id=$1 and status='open'`, [u.id]);
    return (await t('update states set data=$1,rev=rev+1 where user_id=$2 returning data,rev', [clean({ ...S, ...p.result.patch }, now), u.id]))[0];
  }));
  fail(400, 'Bad request.');
});
