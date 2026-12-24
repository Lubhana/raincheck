import { q, tx } from '../lib/db.js';
import { handle, json, fail, money, uuid, user, limit, today } from '../lib/http.js';
import { clean } from '../public/engine.js';
import { KINDS, DOCS, lender } from '../public/loans.js';
const view = a => ({ id: a.id, ...a.data, status: a.status, result: a.result });
const list = async (t, uid) => (await t('select * from applications where user_id=$1 order by seq desc limit 10', [uid])).map(view);
async function decide(t, uid, a, now) { const [s] = await t('select data from states where user_id=$1', [uid]), r = lender(clean(s.data, now), a.data); await t('update applications set status=$1,result=$2 where id=$3', [r.ok ? 'offer' : 'declined', r, a.id]); }
// Moves an application on once the trusted person has answered.
async function advance(t, uid, now) { for (const a of await t(`select a.*,r.status as key from applications a left join requests r on r.id=a.request_id where a.user_id=$1 and a.status='waiting' for update of a`, [uid])) { if (['approved', 'passed'].includes(a.key)) await decide(t, uid, a, now); else if (a.key !== 'pending') await t(`update applications set status='blocked' where id=$1`, [a.id]); } }
export const GET = handle(async request => { const u = await user(request), now = today(new URL(request.url).searchParams.get('today')); return json(await tx(async t => { await advance(t, u.id, now); return { items: await list(t, u.id) }; })); });
export const POST = handle(async (request, b) => {
  const u = await user(request), now = today(b.today); await limit('loan' + u.id, 60, 600);
  return json(await tx(async t => {
    await t('select 1 from states where user_id=$1 for update', [u.id]); await advance(t, u.id, now);
    if (b.action === 'draft') { const kind = Object.hasOwn(KINDS, b.kind) ? b.kind : fail(400, 'Choose a loan type.'), months = Math.round(+b.months), rate = +b.rate; if (!(months >= 3 && months <= 360)) fail(400, 'Choose 3 to 360 months.'); if (!(rate >= 0 && rate <= 60)) fail(400, 'Enter a rate from 0 to 60%.'); await t(`delete from applications where user_id=$1 and status='draft'`, [u.id]); await t('insert into applications(user_id,data) values($1,$2)', [u.id, { kind, amount: money(b.amount, 'a loan amount'), months, rate, co: b.co === true, docs: DOCS(kind).map(n => ({ n, ok: false })) }]); }
    else {
      const [a] = await t('select * from applications where id=$1 and user_id=$2 for update', [uuid(b.id), u.id]); if (!a) fail(404, 'That application was not found.');
      if (b.action === 'doc') { if (a.status !== 'draft') fail(409, 'This application was already sent.'); const d = a.data.docs[b.i]; if (!d) fail(400, 'Bad request.'); d.ok = !d.ok; await t('update applications set data=$1 where id=$2', [a.data, a.id]); }
      else if (b.action === 'send') {
        if (a.status !== 'draft') fail(409, 'This application was already sent.'); if (a.data.docs.some(d => !d.ok)) fail(400, 'Tick every document first.');
        if ((await t(`select 1 from applications where user_id=$1 and status in ('waiting','offer')`, [u.id])).length) fail(409, 'Finish your other application first. One at a time protects your score.');
        const [g] = await t('select cap from guardians where user_id=$1', [u.id]), need = g && a.data.amount > +g.cap, [r] = await t('insert into requests(user_id,lender,amount,status) values($1,$2,$3,$4) returning id', [u.id, 'Practice Lender', a.data.amount, need ? 'pending' : 'passed']); await t(`update applications set status='waiting',request_id=$1 where id=$2`, [r.id, a.id]); await advance(t, u.id, now);
      }
      else if (b.action === 'answer') { if (a.status !== 'offer') fail(409, 'There is no open offer.'); await t('update applications set status=$1 where id=$2', [b.yes === true ? 'accepted' : 'refused', a.id]); }
      else if (b.action === 'remove') { await t(`update requests set status='cancelled' where id=$1 and status='pending'`, [a.request_id]); await t('delete from applications where id=$1', [a.id]); } else fail(400, 'Bad request.');
    }
    return { items: await list(t, u.id) };
  }));
});
