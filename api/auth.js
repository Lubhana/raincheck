import { q, tx } from '../lib/db.js';
import { handle, json, fail, str, sha, token, limit, ip, hashPass, checkPass, recoveryCode, cookie, rawSession, user, today } from '../lib/http.js';
import { sample, blank } from '../public/engine.js';
import { sampleLedger } from '../lib/ledger.js';
const strong = p => { if (p.length < 8 || p.length > 200) fail(400, 'Use a password of at least 8 characters.'); return hashPass(p); }, codeHash = c => sha(String(c || '').toUpperCase().replace(/[^A-F0-9]/g, ''));
const me = u => u && { name: u.name, email: u.email, demo: u.demo };
async function session(request, u, more) {
  const t = token(), days = u.demo ? 2 : 30;
  await q(`insert into sessions(hash,user_id,expires) values($1,$2,now()+$3*interval '1 day')`, [sha(t), u.id, days]);
  return json({ user: me(u), ...more }, 200, cookie(request, t, days * 86400));
}
export const GET = handle(async request => json({ user: me(await user(request, false)) }));
export const POST = handle(async (request, b) => {
  const now = today(b.today);
  if (b.action === 'logout') { const t = rawSession(request); if (t) await q('delete from sessions where hash=$1', [sha(t)]); return json({ ok: true }, 200, cookie(request, '', 0)); }
  if (b.action === 'demo') {
    await limit('demo' + ip(request), 60, 3600);
    await q(`delete from users where demo and created<now()-interval '2 days'`); await q('delete from hits where win<$1 and key like $2', [Math.floor(Date.now() / 1000 / 600) - 300, '%:600']);
    const u = await tx(async t => {
      const [u] = await t(`insert into users(name,demo) values('You',true) returning id,name,email,demo`);
      await t('insert into states(user_id,data) values($1,$2)', [u.id, { ...sample(now), live: true, budgets: { Food: 8000, Transport: 6000, Shopping: 4000, Groceries: 7000 } }]);
      await sampleLedger(t, u.id, now);
      await t(`insert into guardians(user_id,name,cap,accepted,sample) values($1,'Rahul',50000,true,true)`, [u.id]);
      const [c] = await t('insert into circles(code,owner,streak) values($1,$2,7) returning id', [token().slice(0, 10), u.id]);
      for (const [n, p] of [['Asha', true], ['Kabir', true], ['Meera', true], ['Dev', false]]) await t('insert into members(circle_id,name,paid) values($1,$2,$3)', [c.id, n, p]);
      await t(`insert into members(circle_id,user_id,name) values($1,$2,'You')`, [c.id, u.id]); return u;
    });
    return session(request, u);
  }
  if (b.action === 'password') { const u = await user(request), old = typeof b.old === 'string' ? b.old : ''; if (u.demo) fail(400, 'Create an account first.'); await limit('pw' + u.id, 10, 600); const [r] = await q('select pass from users where id=$1', [u.id]); if (!await checkPass(old.slice(0, 200), r.pass)) fail(403, 'Your current password is not right.'); await q('update users set pass=$1 where id=$2', [await strong(String(b.password || '')), u.id]); await q('delete from sessions where user_id=$1', [u.id]); return session(request, u); }
  if (b.action === 'code') { const u = await user(request); if (u.demo) fail(400, 'Create an account first.'); const [r] = await q('select pass from users where id=$1', [u.id]); await limit('pw' + u.id, 10, 600); if (!await checkPass(String(b.old || '').slice(0, 200), r.pass)) fail(403, 'Your current password is not right.'); const c = recoveryCode(); await q('update users set recovery=$1 where id=$2', [codeHash(c), u.id]); return json({ code: c }); }
  if (b.action === 'delete') { const u = await user(request); await q('delete from users where id=$1', [u.id]); return json({ ok: true }, 200, cookie(request, '', 0)); }
  const email = str(b.email, 200, 'your email').toLowerCase(), pass = typeof b.password === 'string' ? b.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  await limit('auth' + ip(request), 40, 600); await limit('mail' + email, 10, 600);
  if (b.action === 'login') {
    const [u] = await q('select id,name,email,demo,pass from users where email=$1', [email]);
    if (!await checkPass(pass.slice(0, 200), u?.pass)) fail(401, 'That email and password do not match.');
    return session(request, u);
  }
  if (b.action === 'reset') { // The recovery code works once and signs out every other device.
    const h = await strong(pass), c = recoveryCode(), [u] = await q('update users set pass=$1,recovery=$2 where email=$3 and recovery=$4 returning id,name,email,demo', [h, codeHash(c), email, codeHash(b.code)]); if (!u) fail(401, 'That email and recovery code do not match.');
    await q('delete from sessions where user_id=$1', [u.id]); return session(request, u, { code: c });
  }
  if (b.action === 'signup') {
    const name = str(b.name, 40, 'your name'), h = await strong(pass), code = recoveryCode(), cur = await user(request, false);
    try {
      const u = await tx(async t => {
        // A demo visitor who signs up keeps everything they tried.
        if (cur?.demo) { await t('update members set name=$1 where user_id=$2', [name, cur.id]); return (await t('update users set email=$1,name=$2,pass=$3,recovery=$5,demo=false where id=$4 returning id,name,email,demo', [email, name, h, cur.id, codeHash(code)]))[0]; }
        const [u] = await t('insert into users(email,name,pass,recovery) values($1,$2,$3,$4) returning id,name,email,demo', [email, name, h, codeHash(code)]);
        await t('insert into states(user_id,data) values($1,$2)', [u.id, blank(now)]); return u;
      });
      return session(request, u, { code });
    } catch (e) { if (e.code === '23505') fail(409, 'An account with this email already exists. Sign in instead.'); throw e; }
  }
  fail(400, 'Bad request.');
});

