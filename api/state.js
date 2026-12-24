import { q, tx } from '../lib/db.js';
import { handle, json, user, today } from '../lib/http.js';
import { clean, sample } from '../public/engine.js';
import { sampleLedger } from '../lib/ledger.js';
export const GET = handle(async request => { const u = await user(request), [s] = await q('select data,rev from states where user_id=$1', [u.id]); return json({ data: s.data, rev: s.rev }); });
export const PUT = handle(async (request, b) => {
  const u = await user(request), now = today(b.today);
  if (b.reset) return json(await tx(async t => { const [s] = await t('update states set data=$1,rev=rev+1 where user_id=$2 returning data,rev', [{ ...sample(now), live: true }, u.id]); await sampleLedger(t, u.id, now); return s; }));
  const [s] = await q('update states set data=$1,rev=rev+1 where user_id=$2 and rev=$3 returning rev', [clean(b.data, now), u.id, Number.isInteger(b.rev) ? b.rev : -1]);
  if (s) return json(s);
  // Someone saved from another tab or device first: send back the newer copy.
  const [cur] = await q('select data,rev from states where user_id=$1', [u.id]); return json({ ...cur, conflict: true }, 409);
});
