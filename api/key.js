import { q, tx } from '../lib/db.js';
import { handle, json, fail, str, money, uuid, user, sha, token, limit, ip } from '../lib/http.js';
const row = r => ({ id: r.id, lender: r.lender, amount: +r.amount, fraud: r.fraud, status: r.status, at: r.created });
const recent = (id, only = '') => q(`select * from requests where user_id=$1 ${only} order by created desc limit 8`, [id]);
async function mine(u) { const [g] = await q('select name,cap,accepted,sample from guardians where user_id=$1', [u.id]); return { guardian: g ? { ...g, cap: +g.cap } : null, requests: (await recent(u.id)).map(row) }; }
const decide = async (userId, b) => { const [r] = await q(`update requests set status=$1 where id=$2 and user_id=$3 and status='pending' returning id`, [b.yes === true ? 'approved' : 'blocked', uuid(b.id), userId]); if (!r) fail(409, 'This request was already handled.'); };
export const GET = handle(async request => json(await mine(await user(request))));
export const POST = handle(async (request, b) => {
  if (typeof b.g === 'string') { // The trusted person, on their own phone. The secret link is their only key.
    await limit('g' + ip(request), 600, 600);
    const [g] = await q(`select g.*,case when u.demo then 'Your friend' else u.name end as owner from guardians g join users u on u.id=g.user_id where g.hash=$1`, [sha(b.g)]); if (!g) fail(404, 'This link is no longer active.');
    if (!g.accepted && b.action === 'accept') { await q('update guardians set accepted=true where user_id=$1', [g.user_id]); g.accepted = true; }
    if (b.action === 'decide') { if (!g.accepted) fail(403, 'Accept the invitation first.'); await decide(g.user_id, b); }
    if (b.action === 'leave') { await tx(async t => { await t('delete from guardians where user_id=$1', [g.user_id]); await t(`update requests set status='cancelled' where user_id=$1 and status='pending'`, [g.user_id]); }); return json({ left: true }); }
    // They see loan requests above the limit. Never a balance, due or salary.
    return json({ owner: g.owner, name: g.name, cap: +g.cap, accepted: g.accepted, requests: g.accepted ? (await recent(g.user_id, `and status in ('pending','approved','blocked')`)).map(row) : [] });
  }
  const u = await user(request);
  if (b.action === 'invite') {
    const t = token(), name = str(b.name, 24, 'their name'), cap = Math.max(0, Math.min(1e9, Math.round(+b.cap) || 0));
    await q(`insert into guardians(user_id,name,cap,hash) values($1,$2,$3,$4) on conflict(user_id) do update set name=$2,cap=$3,hash=$4,accepted=false,sample=false`, [u.id, name, cap, sha(t)]);
    return json({ ...await mine(u), invite: t });
  }
  if (b.action === 'settings') await q('update guardians set name=$2,cap=$3 where user_id=$1', [u.id, str(b.name, 24, 'their name'), Math.max(0, Math.min(1e9, Math.round(+b.cap) || 0))]);
  else if (b.action === 'remove') await tx(async t => { await t('delete from guardians where user_id=$1', [u.id]); await t(`update requests set status='cancelled' where user_id=$1 and status='pending'`, [u.id]); });
  else if (b.action === 'request') {
    await limit('req' + u.id, 40, 600);
    const fraud = b.fraud === true, [g] = await q('select cap from guardians where user_id=$1', [u.id]), amount = fraud ? Math.max(180000, g ? g.cap * 2 : 0) : money(b.amount, 'a loan amount'), lender = fraud ? 'Unknown loan app' : str(b.lender, 40, 'a lender');
    await q('insert into requests(user_id,lender,amount,fraud,status) values($1,$2,$3,$4,$5)', [u.id, lender, amount, fraud, g && amount > +g.cap ? 'pending' : 'passed']);
  } else if (b.action === 'decide') { // Only the sample guardian can be played from the owner's own screen.
    const [g] = await q('select sample from guardians where user_id=$1', [u.id]); if (!g?.sample) fail(403, 'Only your trusted person can decide this.'); await decide(u.id, b);
  } else fail(400, 'Bad request.');
  return json(await mine(u));
});
