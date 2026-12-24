import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';
import { iso, parseDay } from '../public/engine.js';
const scrypt = promisify(crypto.scrypt);
export const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export const sha = s => crypto.createHash('sha256').update(s).digest('hex');
export const token = () => crypto.randomBytes(24).toString('base64url');
export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
export const str = (v, max, label) => { v = typeof v === 'string' ? v.trim() : ''; if (!v) fail(400, `Enter ${label}.`); return v.slice(0, max); };
export const money = (v, label) => { v = Number(v); if (!Number.isFinite(v) || v <= 0 || v > 1e9) fail(400, `Enter ${label}.`); return Math.round(v); };
export const money2 = (v, label) => { v = Math.round(Number(v) * 100) / 100; if (!Number.isFinite(v) || v <= 0 || v > 1e9) fail(400, `Enter ${label}.`); return v; };
export const uuid = v => /^[0-9a-f-]{36}$/i.test(v || '') ? v : fail(400, 'That item was not found.');

// Wraps a handler: checks the origin on writes, parses JSON and hides internal errors.
export const handle = fn => async request => {
  try {
    let body = {};
    if (request.method !== 'GET') {
      const o = request.headers.get('origin'), h = request.headers.get('x-forwarded-host') || request.headers.get('host');
      if (o && new URL(o).host !== h) fail(403, 'Request blocked.');
      const raw = await request.text(); if (raw.length > 400000) fail(413, 'That is too much data.');
      try { body = JSON.parse(raw || '{}'); } catch { fail(400, 'Bad request.'); }
      if (!body || typeof body !== 'object') fail(400, 'Bad request.');
    }
    return await fn(request, body);
  } catch (e) { if (!e.status) console.error(e); return json({ error: e.status ? e.message : 'Something went wrong. Please try again.' }, e.status || 500); }
};
export const ip = r => (r.headers.get('x-real-ip') || r.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
export async function limit(key, max, seconds, msg = 'Too many tries. Please wait a few minutes.') {
  const win = Math.floor(Date.now() / 1000 / seconds);
  const [r] = await q('insert into hits(key,win,n) values($1,$2,1) on conflict(key,win) do update set n=hits.n+1 returning n', [sha(key) + ':' + seconds, win]);
  if (r.n > max) fail(429, msg);
}
export const hashPass = async p => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 64)).toString('hex'); };
export const checkPass = async (p, stored) => { const [s, h] = (stored || '00:' + '00'.repeat(64)).split(':'), a = await scrypt(p, Buffer.from(s, 'hex'), 64); return crypto.timingSafeEqual(a, Buffer.from(h, 'hex')) && !!stored; };
const NAME = 'rc_session';
export const cookie = (request, value, age) => ({ 'set-cookie': `${NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${(request.headers.get('x-forwarded-proto') || new URL(request.url).protocol).startsWith('https') ? '; Secure' : ''}` });
export const rawSession = r => new RegExp(`(?:^|; )${NAME}=([\\w-]+)`).exec(r.headers.get('cookie') || '')?.[1];
export async function user(request, must = true) {
  const t = rawSession(request), [u] = t ? await q('select u.id,u.name,u.email,u.demo from sessions s join users u on u.id=s.user_id where s.hash=$1 and s.expires>now()', [sha(t)]) : [];
  if (!u && must) fail(401, 'Please sign in.'); return u || null;
}
// "Today" comes from the person's device, because the server runs in another time zone.
export const recoveryCode = () => crypto.randomBytes(10).toString('hex').toUpperCase().match(/.{5}/g).join('-');
export const today = v => { const d = parseDay(v), n = new Date(); return d && Math.abs(d - n) < 2 * 864e5 ? d : parseDay(iso(n)); };
