import { q, tx } from '../lib/db.js';
import { handle, json, fail, str, uuid, user, token, limit } from '../lib/http.js';
async function view(u) {
  const [c] = await q('select c.* from circles c join members m on m.circle_id=c.id where m.user_id=$1', [u.id]); if (!c) return { circle: null };
  const m = await q('select id,name,paid,user_id from members where circle_id=$1 order by joined', [c.id]);
  return { circle: { code: c.code, streak: c.streak, owner: c.owner === u.id, members: m.map(x => ({ id: x.id, name: x.name, paid: x.paid, me: x.user_id === u.id, sample: !x.user_id })) } };
}
export const GET = handle(async request => json(await view(await user(request))));
export const POST = handle(async (request, b) => {
  const u = await user(request); let msg;
  if (b.action === 'create' || b.action === 'join') {
    await limit('circle' + u.id, 20, 600); const name = u.demo ? str(b.name || 'Guest', 20, 'your name') : u.name.slice(0, 20);
    await tx(async t => {
      const [c] = b.action === 'create' ? [null] : await t('select id from circles where code=$1 for update', [str(b.code, 20, 'the circle code')]); if (b.action === 'join' && !c) fail(404, 'No circle has that code.');
      if (c && (await t('select id from members where circle_id=$1 and user_id=$2', [c.id, u.id])).length) fail(409, 'You are already in this circle.');
      await leave(t, u);
      const id = c?.id || (await t('insert into circles(code,owner) values($1,$2) returning id', [token().slice(0, 10), u.id]))[0].id;
      if ((await t('select id from members where circle_id=$1', [id])).length >= 10) fail(409, 'This circle is full.');
      await t('insert into members(circle_id,user_id,name) values($1,$2,$3)', [id, u.id, name]);
    });
  } else if (b.action === 'paid') {
    const [m] = await q('update members m set paid=not m.paid from circles c where m.id=$1 and c.id=m.circle_id and (m.user_id=$2 or (m.user_id is null and c.owner=$2)) returning m.id', [uuid(b.id), u.id]); if (!m) fail(403, 'Only they can mark themselves as paid.');
  } else if (b.action === 'close') msg = await tx(async t => {
    const [c] = await t('select * from circles where owner=$1 for update', [u.id]); if (!c) fail(403, 'Only the person who started the circle can close the month.');
    const late = (await t('select name from members where circle_id=$1 and not paid', [c.id])).map(x => x.name);
    await t('update circles set streak=$1 where id=$2', [late.length ? 0 : c.streak + 1, c.id]); await t('update members set paid=false where circle_id=$1', [c.id]);
    return late.length ? `Streak reset. Not paid: ${late.join(', ')}.` : 'Everyone paid. Streak extended.';
  });
  else if (b.action === 'leave') await tx(t => leave(t, u)); else fail(400, 'Bad request.');
  return json({ ...await view(u), msg });
});
async function leave(t, u) { // The owner leaving hands the circle to the next person, or ends it.
  await t('delete from members where user_id=$1', [u.id]); const [c] = await t('select id from circles where owner=$1', [u.id]); if (!c) return;
  const [n] = await t('select user_id from members where circle_id=$1 and user_id is not null order by joined limit 1', [c.id]);
  if (n) await t('update circles set owner=$1 where id=$2', [n.user_id, c.id]); else await t('delete from circles where id=$1', [c.id]);
}
