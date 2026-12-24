import pg from 'pg';
let pool, ready, lite;
const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL;
// On your own computer, with no database set, a small Postgres runs inside the app and saves to .data.
const local = () => !url() && !process.env.VERCEL;
async function openLite() { const name = '@electric-sql/pglite', { PGlite } = await import(name); const db = await PGlite.create(process.env.LOCAL_DATA || '.data'); await db.exec(SCHEMA); return db; }
const SCHEMA = `
create table if not exists users(id uuid primary key default gen_random_uuid(), email text unique, name text not null, pass text, demo boolean not null default false, created timestamptz not null default now());
create table if not exists sessions(hash text primary key, user_id uuid not null references users on delete cascade, expires timestamptz not null);
create table if not exists states(user_id uuid primary key references users on delete cascade, data jsonb not null, rev int not null default 1);
create table if not exists guardians(user_id uuid primary key references users on delete cascade, name text not null, cap numeric not null, hash text unique, accepted boolean not null default false, sample boolean not null default false);
create table if not exists requests(id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade, lender text not null, amount numeric not null, fraud boolean not null default false, status text not null, created timestamptz not null default now());
create index if not exists requests_user on requests(user_id, created desc);
create table if not exists proposals(id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade, ask text not null, result jsonb not null, mode text not null, status text not null default 'open', created timestamptz not null default now());
create index if not exists proposals_user on proposals(user_id, created desc);
create table if not exists circles(id uuid primary key default gen_random_uuid(), code text unique not null, owner uuid not null references users on delete cascade, streak int not null default 0);
create table if not exists members(id uuid primary key default gen_random_uuid(), circle_id uuid not null references circles on delete cascade, user_id uuid unique references users on delete cascade, name text not null, paid boolean not null default false, joined timestamptz not null default clock_timestamp());
create table if not exists accounts(id uuid primary key default gen_random_uuid(), seq bigserial, user_id uuid not null references users on delete cascade, name text not null, kind text not null, lim numeric not null default 0, opening numeric not null default 0, made timestamptz not null default clock_timestamp());
create index if not exists accounts_user on accounts(user_id);
create table if not exists txns(id uuid primary key default gen_random_uuid(), seq bigserial, user_id uuid not null references users on delete cascade, account_id uuid not null references accounts on delete cascade, to_id uuid references accounts on delete cascade, kind text not null, amount numeric not null check(amount>0), category text not null, note text not null, day date not null, source text not null default 'manual', fp text, made timestamptz not null default clock_timestamp(), unique(user_id,fp));
create index if not exists txns_user on txns(user_id,day desc);
create index if not exists txns_account on txns(account_id);
create index if not exists txns_to on txns(to_id);
alter table users add column if not exists recovery text;
alter table accounts add column if not exists seq bigserial;
alter table txns add column if not exists seq bigserial;
create table if not exists applications(id uuid primary key default gen_random_uuid(), seq bigserial, user_id uuid not null references users on delete cascade, data jsonb not null, status text not null default 'draft', request_id uuid references requests on delete set null, result jsonb, created timestamptz not null default now());
create index if not exists applications_user on applications(user_id);
create table if not exists hits(key text not null, win bigint not null, n int not null, primary key(key, win));
-- Supabase offers every public table through its own web API. Row level security with no policies shuts that door.
-- This server connects as the owner of the tables, so it still works.
alter table users enable row level security;
alter table sessions enable row level security;
alter table states enable row level security;
alter table guardians enable row level security;
alter table requests enable row level security;
alter table proposals enable row level security;
alter table circles enable row level security;
alter table members enable row level security;
alter table accounts enable row level security;
alter table txns enable row level security;
alter table applications enable row level security;
alter table hits enable row level security;
create table if not exists schema_v4(done boolean);
alter table schema_v4 enable row level security;`;
const getPool = () => {
  if (pool) return pool;
  if (!url()) throw Object.assign(new Error('The database is not connected yet. Set DATABASE_URL.'), { status: 503 });
  // Hosted databases are always reached over an encrypted connection. Set DATABASE_CA to also check the server's certificate.
  const u = new URL(url()), here = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname); if (!here) for (const k of ['sslmode', 'supa', 'uselibpqcompat', 'channel_binding']) u.searchParams.delete(k);
  const ssl = here ? undefined : process.env.DATABASE_CA ? { ca: process.env.DATABASE_CA.replace(/\\n/g, '\n') } : u.hostname.includes('supabase') ? { rejectUnauthorized: false } : true;
  pool = new pg.Pool({ connectionString: u.toString(), ssl, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
  pool.on('error', e => console.error('db idle client', e.message));
  return pool;
};
export async function tx(fn) {
  if (local()) { const db = await (lite ??= openLite()); return db.transaction(t => fn((s, v) => t.query(s, v).then(x => x.rows))); }
  await init(); const c = await getPool().connect();
  try { await c.query('begin'); const r = await fn((t, v) => c.query(t, v).then(x => x.rows)); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}
// Creates the tables on first use. The lock stops two cold starts doing it at once.
function init() {
  return ready ??= (async () => { const c = await getPool().connect(); try { if ((await c.query(`select to_regclass('schema_v4') as t`)).rows[0].t) return; await c.query('begin'); await c.query('select pg_advisory_xact_lock(724001)'); await c.query(SCHEMA); await c.query('commit'); } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); } })().catch(e => { ready = null; throw e; });
}
export const q = async (t, v) => { if (local()) return (await (await (lite ??= openLite())).query(t, v)).rows; await init(); return (await getPool().query(t, v)).rows; };
export const close = async () => { await pool?.end(); if (lite) await (await lite).close(); pool = ready = lite = null; };
