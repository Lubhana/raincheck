// Needs DATABASE_URL to point at an empty test database.
import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http';
import * as E from '../public/engine.js'; import * as M from '../public/money.js'; import * as L from '../public/loans.js'; import { find, answer } from '../lib/rag.js';
import { server } from '../server.js'; import { close, q } from '../lib/db.js';
const today = E.iso(new Date()), tag = Date.now().toString(36); let base, ai, aiReply, aiSaw;
const toMsg = c => { const t = c.find(x => x.type === 'tool_use'); return t ? { content: null, tool_calls: [{ type: 'function', function: { name: t.name, arguments: t.raw ?? JSON.stringify(t.input) } }] } : { content: c.map(x => x.text).join(' ') }; };
test.before(async () => { await new Promise(r => server.listen(0, r)); base = 'http://localhost:' + server.address().port; ai = http.createServer(async (rq, rs) => { let b = ''; for await (const c of rq) b += c; aiSaw = JSON.parse(b); rs.writeHead(aiReply ? 200 : 500, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: toMsg(aiReply || []) }] })); }); await new Promise(r => ai.listen(0, r)); });
test.after(async () => { server.close(); server.closeAllConnections(); ai.close(); await close(); });
const person = () => { let jar = ''; return async (path, body, method = body ? 'POST' : 'GET', h = {}) => { const r = await fetch(base + '/api/' + path, { method, headers: { cookie: jar, 'content-type': 'application/json', ...h }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) jar = c.split(';')[0]; return { s: r.status, ...(await r.json()) }; }; };

test('engine: the sample storm clears with both switches on, on any date', () => {
  for (let i = 0; i < 400; i++) { const now = E.add(new Date(2026, 11, 24), i), S = E.sample(now), k = x => E.weeks(x, now).map(w => w.k); assert(k(S).includes('storm'), E.iso(now)); assert(!k({ ...S, auto: true, fest: true }).includes('storm'), 'still storm ' + E.iso(now)); }
});
test('engine: an approved yes, split or wait never breaks the safety buffer', () => {
  const now = new Date(2026, 11, 24), S = { ...E.sample(now), salary: 140000, auto: true, fest: true }; const seen = new Set();
  for (let a = 1000; a < 300000; a += 3700) { const r = E.judge(S, now, { item: 'a phone', amount: a }); seen.add(r.verdict); if (r.patch) assert(Math.min(...E.sim(E.clean({ ...S, ...r.patch }, now), now).map(x => x.b)) >= S.buffer - 1, a + r.verdict); }
  assert(seen.has('yes') && seen.has('no') && (seen.has('wait') || seen.has('split')), [...seen].join());
});
test('rules: understand Indian amounts and everyday questions', () => {
  const now = new Date(2026, 11, 24), u = t => E.understand(t, now);
  assert.deepEqual(u('Can I buy a ₹60,000 phone?'), { tool: 'judge_purchase', args: { item: 'a phone', amount: 60000 } });
  assert.equal(u('can I afford a trip for 1.5 lakh').args.amount, 150000); assert.equal(u('buy shoes 3k').args.amount, 3000); assert.equal(u('Can I buy an iPhone 17 for 82900').args.amount, 82900);
  assert.equal(u("I'm getting married in February").args.date, '2027-02-15'); assert.equal(u('home loan in 2 years').args.months, 24); assert(u('should I buy a car').ask);
  const J = { 'can i buy chips for 10': ['chips', 10], 'can i buy 10 rs chips': ['chips', 10], 'can i buy chips of 10 rupees': ['chips', 10], 'Can I buy chips?': null, 'buy iphone 17': null, 'can i buy a coffee for ₹250 today': ['a coffee', 250], 'can i eat pizza for 450': ['pizza', 450], 'can I buy a trip for 2 people for 20k': ['a trip for 2 people', 20000], 'can i order 3 pizzas for 900': ['3 pizzas', 900], 'should i get a ps5 for 50000/-': ['a ps5', 50000], 'can i buy a 55 inch tv for 45,000': ['a 55 inch tv', 45000], 'can i buy car worth 8 lakh': ['car', 800000], 'is money everything': null };
  for (const [t, w] of Object.entries(J)) { const c = u(t); w ? assert.deepEqual([t, c.args?.item, c.args?.amount], [t, ...w]) : assert(c.ask && !c.tool, t); }
  assert.equal(u('can i buy chips').needs, 'price'); assert.equal(u('how much can i spend?').tool, 'safe_spend'); const S = E.sample(now), y = E.act(S, now, u('can i buy chips for 10')); assert.equal(y.verdict, 'yes'); assert.equal(y.patch, null); assert(E.spare(S, now).title);
  for (const t of ['Can I buy <img src=x> for 500', '9'.repeat(300), 'buy '.repeat(90)]) u(t);
});
test('score: payments split correctly, payoff adds up and drivers explain the total', () => {
  const now = new Date(2026, 11, 24), S = E.sample(now); assert.deepEqual(E.clean(S, now), { ...S, aim: E.aimFor(S, now) }); assert.equal(E.toTarget(S, .3), 12000);
  for (let c = 0; c <= 45000; c += 777) { const p = E.splitCards(S.debts, c); assert.equal(p.reduce((a, b) => a + b, 0), Math.min(c, 42000)); p.forEach((x, i) => assert(x >= 0 && x <= S.debts[i].bal)); }
  assert.deepEqual(E.splitCards(S.debts, 12000), [12000, 0, 0]); const all = E.splitCards(S.debts, 32000).map((x, i) => (S.debts[i].bal - x) / S.debts[i].lim); assert(Math.abs(all[0] - all[1]) < .001);
  const A = E.payoff(S.debts, 25000, 'avalanche'), B = E.payoff(S.debts, 25000, 'snowball'); assert(A.ok && A.interest <= B.interest); const one = E.payoff([{ n: 'x', lim: 0, bal: 12000, apr: 12, min: 0 }], 12120, 'snowball'); assert.equal(one.months, 1); assert.equal(one.interest, 120);
  assert.equal(E.payoff(S.debts, 100, 'snowball').ok, false); assert.equal(E.payoff([{ n: 'x', bal: 1e5, apr: 60, min: 0 }], 4000, 'snowball').never, true);
  const H = E.habits(S); assert.equal(H.total, H.F.reduce((t, f) => t + f.p, 0)); assert(E.habits({ ...S, missed: 0 }).total > H.total); assert.equal(H.F.reduce((t, f) => t + f.max, 0), 100);
  assert.equal(E.understand('How do I improve my credit score?', now).tool, 'coach_score'); assert.equal(E.understand('I have ₹10,000 for my cards', now).args.cash, 10000); assert.equal(E.understand('home loan in 10 months', now).tool, 'plan_route');
  const rich = { ...S, salary: 160000, balance: 200000 }, r = E.act(rich, now, { tool: 'coach_score', args: {} }); assert.equal(r.verdict, 'yes'); assert.equal(E.clean({ ...rich, ...r.patch }, now).used, 30000); E.coach(E.blank(now), now);
  assert.equal(E.clean({ limit: 50000, used: 20000 }, now).debts[0].bal, 20000);
});
test('cleaning: hostile figures become safe ones', () => {
  const now = new Date(), c = E.clean({ salary: 'x', balance: Infinity, dues: [{ n: {}, a: -5, d: 99, m: 44 }, null], hist: 'no', plans: [{ date: '2026-02-31' }], evDate: '<b>', months: 0, __proto__: { admin: 1 } }, now);
  assert.equal(c.salary, 0); assert.equal(c.balance, 0); assert.deepEqual(c.dues[0], { n: 'Due', a: 0, d: 28, m: 12 }); assert.equal(c.plans.length, 0); assert.equal(c.months, 1); E.weeks(c, now); assert.doesNotThrow(() => E.clean(null, now));
});
test('accounts: sign up, sign in, wrong password, privacy', async () => {
  const a = person(), mail = `a${tag}@example.com`;
  assert.equal((await a('state')).s, 401); assert.equal((await a('auth', { action: 'signup', name: 'A', email: mail, password: 'short' })).s, 400);
  assert.equal((await a('auth', { action: 'signup', name: 'A', email: mail, password: 'long enough', today })).user.email, mail);
  const st = await a('state'); assert.equal(st.data.ready, false);
  const p = await a('state', { data: { ...st.data, salary: 5000 }, rev: st.rev, today }, 'PUT'); assert.equal(p.rev, 2);
  const old = await a('state', { data: st.data, rev: 1, today }, 'PUT'); assert.equal(old.s, 409); assert.equal(old.data.salary, 5000);
  const b = person(); assert.equal((await b('auth', { action: 'signup', name: 'B', email: mail.toUpperCase(), password: 'long enough' })).s, 409);
  assert.equal((await b('auth', { action: 'login', email: mail, password: 'wrong word' })).s, 401); assert.equal((await b('auth', { action: 'login', email: 'no@example.com', password: 'wrong word' })).s, 401);
  assert.equal((await b('auth', { action: 'login', email: mail, password: 'long enough' })).s, 200); assert.equal((await b('state')).data.salary, 5000);
  const [row] = await q('select pass from users where email=$1', [mail]); assert(!row.pass.includes('long enough'));
  assert.equal((await a('state', { data: {}, rev: 2 }, 'PUT', { origin: 'https://evil.example' })).s, 403);
  await a('auth', { action: 'logout' }); assert.equal((await a('state')).s, 401);
  await b('auth', { action: 'delete' }); assert.equal((await q('select 1 from users where email=$1', [mail])).length, 0);
});
test('agents: approve once, only your own, with rules and with AI', async () => {
  const a = person(), b = person(); await a('auth', { action: 'demo', today }); await b('auth', { action: 'demo', today });
  const r = await a('agent', { action: 'ask', text: 'I want a home loan in 10 months', today }); assert.equal(r.item.agent, 'route'); assert.equal(r.item.patch, undefined);
  assert.equal((await b('agent', { action: 'approve', id: r.item.id, today })).s, 409);
  const ok = await a('agent', { action: 'approve', id: r.item.id, today }); assert.equal(ok.data.months, 10); assert.equal((await a('agent', { action: 'approve', id: r.item.id, today })).s, 409);
  process.env.GROQ_API_KEY = 'test'; process.env.GROQ_BASE_URL = 'http://localhost:' + ai.address().port;
  aiReply = [{ type: 'tool_use', name: 'judge_purchase', input: { item: 'a sofa', amount: 900 } }]; let x = await a('agent', { action: 'ask', text: 'thinking of a new sofa, nine hundred', today }); assert.match(x.item.title, /sofa/); assert.equal(x.item.mode, 'ai');
  assert(!JSON.stringify(aiSaw).includes('85000') && !JSON.stringify(aiSaw).includes('salary":8'), 'no private figures go to the AI');
  aiReply = [{ type: 'tool_use', name: 'judge_purchase', input: { item: 'x', amount: -4 } }]; x = await a('agent', { action: 'ask', text: 'Can I buy a ₹900 lamp', today }); assert.equal(x.item.mode, 'rules');
  assert.equal(aiSaw.tools[0].type, 'function'); assert(aiSaw.tools[0].function.parameters && aiSaw.messages[0].role === 'system');
  aiReply = [{ type: 'tool_use', name: 'judge_purchase', raw: '{broken' }]; x = await a('agent', { action: 'ask', text: 'Can I buy a ₹900 lamp', today }); assert.equal(x.item.mode, 'rules');
  aiReply = [{ type: 'text', text: 'How much would you like to borrow?' }]; x = await a('agent', { action: 'ask', text: 'I want a car loan in 10 months', today }); assert.equal(x.item.agent, 'route');
  aiReply = [{ type: 'text', text: 'What is the price?' }]; x = await a('agent', { action: 'ask', text: 'can i buy chips', today }); assert.equal(x.needs, 'price');
  aiReply = null; x = await a('agent', { action: 'ask', text: 'I lost my job', today }); assert.equal(x.item.mode, 'rules'); assert.equal(x.item.agent, 'life');
  delete process.env.GROQ_API_KEY;
  x = await a('agent', { action: 'ask', text: 'can i buy chips', today }); assert.equal(x.needs, 'price'); x = await a('agent', { action: 'ask', text: '10', prev: 'can i buy chips', today }); assert.match(x.item.title, /₹10 for chips/);
});
test('two keys: only the trusted person can decide, and only once', async () => {
  const a = person(), g = person(); await a('auth', { action: 'demo', today });
  const inv = await a('key', { action: 'invite', name: 'Rahul', cap: 50000 }); assert.equal((await g('key', { g: 'guess' })).s, 404);
  assert.equal((await a('key', { action: 'request', lender: 'Small', amount: 40000 })).requests[0].status, 'passed');
  const r = await a('key', { action: 'request', lender: 'Big', amount: 200000 }); assert.equal(r.requests[0].status, 'pending'); const id = r.requests[0].id;
  assert.equal((await a('key', { action: 'decide', id, yes: true })).s, 403); assert.equal((await g('key', { g: inv.invite, action: 'decide', id, yes: true })).s, 403);
  const v = await g('key', { g: inv.invite, action: 'accept' }); assert.equal(v.requests.length, 1); assert(!('balance' in v));
  assert.equal((await g('key', { g: inv.invite, action: 'decide', id, yes: false })).requests[0].status, 'blocked'); assert.equal((await g('key', { g: inv.invite, action: 'decide', id, yes: true })).s, 409); assert.equal((await a('key')).requests[0].status, 'blocked');
  await a('key', { action: 'remove' }); assert.equal((await g('key', { g: inv.invite })).s, 404);
});
test('circle: join by code, mark only yourself, streak', async () => {
  const a = person(), b = person(); await a('auth', { action: 'demo', today }); await b('auth', { action: 'signup', name: 'Bee', email: `c${tag}@example.com`, password: 'long enough', today });
  const c = (await a('circle')).circle, j = await b('circle', { action: 'join', code: c.code }); assert.equal(j.circle.members.length, 6);
  const mine = j.circle.members.find(m => m.me), asha = j.circle.members.find(m => m.name === 'Asha'); assert.equal((await b('circle', { action: 'paid', id: asha.id })).s, 403); await b('circle', { action: 'paid', id: mine.id });
  for (const m of c.members.filter(m => !m.paid)) await a('circle', { action: 'paid', id: m.id });
  assert.equal((await b('circle', { action: 'close' })).s, 403); assert.equal((await a('circle', { action: 'close' })).circle.streak, 8); assert.equal((await a('circle', { action: 'close' })).circle.streak, 0);
  await a('circle', { action: 'leave' }); assert.equal((await b('circle')).circle.owner, true);
});
test('simultaneous approvals and saves do not lose data', async () => {
  const a = person(); await a('auth', { action: 'demo', today }); const s = await a('state'); const r = await Promise.all([1, 2, 3, 4].map(n => a('state', { data: { ...s.data, daily: n }, rev: s.rev, today }, 'PUT'))); assert.equal(r.filter(x => x.s === 200).length, 1);
});

test('sample ledger matches the sample figures on any date', () => {
  for (let i = 0; i < 400; i++) { const now = E.add(new Date(2026, 11, 24), i), L = M.sampleMoney(now), bal = L.accounts.map(a => a.opening); for (const t of L.txns) { bal[t.account] += t.kind === 'in' ? t.amount : -t.amount; if (t.to !== null) bal[t.to] += t.amount; }
    const m = { accounts: L.accounts.map((a, j) => ({ ...a, id: j, balance: bal[j] })), txns: L.txns }, S0 = E.sample(now), S = M.sync({ ...S0, live: true }, m, now); assert.deepEqual([S.balance, S.daily, S.used], [S0.balance, 900, 42000]); assert.equal(M.recurring(L.txns, S.dues).length, 3); assert.equal(M.upcoming(S, now, 0).filter(d => d.in < 0).length, 0, E.iso(now)); }
});
test('reading bank messages, statements and plain sentences', () => {
  const now = new Date(2026, 11, 24), A = { accounts: [{ id: 'b', name: 'HDFC', kind: 'bank' }, { id: 'c', name: 'Cash', kind: 'cash' }], txns: [] };
  const r = M.parseSMS('Rs.250.00 debited from A/c XX1234 on 23-12-26 to VPA chaipoint@ybl Ref 12\n123456 is your OTP for Rs 500\nEMI of Rs 9500 is due on 07-01-27\nYour A/c XX1 is credited with Rs 85,000.00 on 01/12/2026 by SALARY ACME\nRs 300 debited request failed', now); assert.deepEqual(r.rows.map(x => [x.kind, x.amount, x.day]), [['out', 250, '2026-12-23'], ['in', 85000, '2026-12-01']]); assert.equal(r.skipped.length, 3);
  const c = M.parseCSV('Statement for 1234567890\nDate,Narration,Withdrawal Amt.,Deposit Amt.\n21/12/26,"UPI-SWIGGY, X-1234567890","1,250.50",\n22/12/2026,SALARY,,85000', now); assert.deepEqual(c.rows.map(x => [x.kind, x.amount]), [['out', 1250.5], ['in', 85000]]); assert(!/\d{5}/.test(c.rows[0].note)); assert(M.parseCSV('a,b\n1,2', now).error); M.parseCSV('', now); M.parseSMS('x'.repeat(50000), now);
  const e = t => M.readEntry(t, now, A); assert.deepEqual([e('spent 250 on lunch').amount, e('spent 250 on lunch').category, e('spent 250 on lunch').account], [250, 'Food', 'b']); assert.equal(e('paid 60 for auto in cash yesterday').account, 'c'); assert.equal(e('paid 60 for auto in cash yesterday').day, '2026-12-23'); assert.equal(e('got 5000 from dad').kind, 'in'); assert.equal(e('can i buy chips for 10'), null); assert.equal(e('i want to buy a phone for 5000'), null);
  assert.equal(M.scam('Dear customer your KYC is blocked. Share OTP').verdict, 'scam'); assert.equal(M.scam('Lunch at 1?').verdict, 'info');
});
test('money: balances, imports, undo, and nobody else can touch it', async () => {
  const a = person(), b = person(); for (const [p, n] of [[a, 'm'], [b, 'n']]) await p('auth', { action: 'signup', name: n, email: `${n}${tag}@example.com`, password: 'long enough', today });
  assert.equal((await person()('money')).s, 401); let r = await a('money', { action: 'account', name: 'Bank', kind: 'bank', balance: 10000, today }); const bank = r.accounts[0].id; assert.equal(r.state.data.balance, 10000); assert.equal(r.state.data.live, true);
  r = await a('money', { action: 'account', name: 'Card', kind: 'card', balance: 2000, lim: 50000, today }); const card = r.accounts[1].id; assert.equal(r.accounts[1].balance, -2000); assert.equal(r.state.data.used, 2000);
  r = await a('money', { action: 'add', kind: 'out', amount: 250.5, note: 'Lunch', account: bank, day: today, today }); assert.equal(r.accounts[0].balance, 9749.5); const id = r.txns[0].id; r = await a('money', { action: 'add', kind: 'move', amount: 1000, account: bank, to: card, day: today, today }); assert.equal(r.accounts[1].balance, -1000); assert.equal(r.state.data.used, 1000);
  for (const bad of [{ amount: -5 }, { amount: 'x' }, { day: '2099-01-01' }, { kind: 'z' }, { account: 'x' }]) assert.equal((await a('money', { action: 'add', kind: 'out', amount: 5, account: bank, day: today, today, ...bad })).s, 400, JSON.stringify(bad));
  await b('money', { action: 'account', name: 'Mine', kind: 'bank', balance: 5, today }); for (const x of [{ action: 'add', kind: 'out', amount: 5, account: bank, day: today }, { action: 'delete', id }, { action: 'account_delete', id: bank }, { action: 'account', id: bank, name: 'x', balance: 0 }, { action: 'import', account: bank, rows: [{ kind: 'out', amount: 1, day: today }] }]) await b('money', { ...x, today }); r = await a('money?today=' + today); assert.equal(r.accounts[0].balance, 8749.5); assert.equal(r.txns.length, 2);
  const rows = [{ kind: 'out', amount: 90, note: 'Tea', day: today }, { kind: 'out', amount: 90, note: 'Tea', day: today }]; r = await a('money', { action: 'import', account: bank, rows, today }); assert.deepEqual([r.added, r.skipped], [2, 0]); r = await a('money', { action: 'import', account: bank, rows, today }); assert.deepEqual([r.added, r.skipped], [0, 2]);
  r = await a('money', { action: 'delete', id, today }); assert.equal(r.accounts[0].balance, 8820);
  const l = await a('agent', { action: 'ask', text: 'spent 20 on chips', today }); assert.equal(l.item.status, 'logged'); assert.equal(l.money.accounts[0].balance, 8800); assert.equal((await b('agent', { action: 'undo', id: l.item.id, today })).s, 409); r = await a('agent', { action: 'undo', id: l.item.id, today }); assert.equal(r.money.accounts[0].balance, 8820);
  const many = await Promise.all(Array.from({ length: 8 }, () => a('money', { action: 'add', kind: 'out', amount: 10, account: bank, note: 'x', day: today, today }))); assert(many.every(x => x.s === 200)); assert.equal((await a('money?today=' + today)).accounts[0].balance, 8740);
});
test('paying a due ticks it off once, and every agent answers', async () => {
  const a = person(); await a('auth', { action: 'demo', today }); const day = E.iso(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 5)), n0 = (await a('money?today=' + today)).accounts[0].balance; let r = await a('money', { action: 'pay_due', name: 'Rent', day, today }); assert.equal(r.accounts[0].balance, n0 - 22000); r = await a('money', { action: 'pay_due', name: 'Rent', day, today }); assert.equal(r.accounts[0].balance, n0 - 22000);
  for (const [t, g] of [['what needs my attention today', 'brief'], ['where does my money go', 'analyst'], ['find my subscriptions', 'butler'], ["I can't pay my Car EMI", 'writer'], ['is this a scam: share OTP now', 'scam'], ['how much can i spend', 'judge'], ['how do i improve my score', 'coach']]) assert.equal((await a('agent', { action: 'ask', text: t, today })).item?.agent, g, t);
  const f = (await a('agent', { action: 'ask', text: 'find my subscriptions', today })).item, ok = await a('agent', { action: 'approve', id: f.id, today }); assert.equal(ok.data.dues.length, 7);
  for (const [t, g] of [['What are my chances for a 5 lakh personal loan?', 'loan'], ['Which credit is right for me?', 'match'], ['My bank is not closing my credit card', 'rules'], ['someone debited money without my permission', 'rules']]) { const r = await a('agent', { action: 'ask', text: t, today }); assert.equal(r.item?.agent, g, t); if (g === 'rules') assert(r.item.sources[0].url.startsWith('https://')); }
});
test('recovery code resets the password once and signs others out', async () => {
  const a = person(), b = person(), email = `r${tag}@example.com`, s = await a('auth', { action: 'signup', name: 'R', email, password: 'long enough', today }); assert.match(s.code, /^[0-9A-F]{5}(-[0-9A-F]{5}){3}$/);
  assert.equal((await b('auth', { action: 'reset', email, code: 'AAAAA-AAAAA-AAAAA-AAAAA', password: 'new password' })).s, 401); const r = await b('auth', { action: 'reset', email, code: s.code.toLowerCase(), password: 'new password' }); assert.equal(r.s, 200); assert.notEqual(r.code, s.code); assert.equal((await a('state')).s, 401); assert.equal((await a('auth', { action: 'reset', email, code: s.code, password: 'another one' })).s, 401);
  assert.equal((await b('auth', { action: 'password', old: 'nope nope', password: 'third password' })).s, 403); assert.equal((await b('auth', { action: 'password', old: 'new password', password: 'third password' })).s, 200); assert.equal((await b('state')).s, 200);
});

test('loans: EMI maths, sensible odds and honest matches', () => {
  assert.equal(Math.round(L.emi(100000, 12, 12)), 8885); assert.equal(Math.round(L.emi(1200, 0, 12)), 100); assert(Math.abs(L.borrow(L.emi(5e5, 11, 60), 11, 60) - 5e5) < 1); assert(L.APR(200000, 14, 36, 2000) > 14); assert(Math.abs(L.APR(200000, 14, 36, 0) - 14) < .01);
  const S = E.sample(new Date(2026, 11, 24)), p = (x, q) => L.odds({ ...S, ...x }, { kind: 'personal', amount: 200000, months: 36, rate: 14, ...q }).p; assert(p({ missed: 0 }) > p({ missed: 1 }) && p({ missed: 1 }) > p({ missed: 3 })); assert(p({}, { amount: 100000 }) > p({}, { amount: 900000 })); assert(p({ salary: 200000 }) > p({})); assert(p({ score: 800 }) > p({ score: 620 })); assert(p({ salary: 0 }) < .1);
  for (const x of [{}, { debts: [], limit: 0, used: 0 }, { salary: 0 }, { score: 300 }, { missed: 12, asks: 12 }]) for (const k in L.KINDS) for (const a of [1, 1e5, 1e9]) { const r = L.advise({ ...S, ...x }, { kind: k, amount: a, months: 12, rate: 10 }); assert(r.o.p > 0 && r.o.p < 1 && Number.isFinite(r.o.emi)); L.match({ ...S, ...x }); L.lender({ ...S, ...x }, { kind: k, amount: a, months: 12, rate: 10 }); }
  const g = L.scoreRange(S); assert(g.lo >= 300 && g.hi <= 900 && g.lo < g.hi && !g.real); assert.equal(L.scoreRange({ ...S, score: 760 }).lo, 760);
});
test('scam check: questions are answered, suspicious messages are still caught', async () => {
  const S = E.sample(new Date(2026, 11, 24)), now = new Date(2026, 11, 24), m = { accounts: [], txns: [] };
  for (const t of ['what is kyc', 'explain KYC', 'What is an OTP?', 'kyc meaning', 'KYC kya hai', 'how do i update my kyc', 'what is phishing', 'define cvv', 'what documents do i need for kyc']) assert.notEqual(M.hear(t, now, S, m).tool, 'check_message', t);
  for (const t of ['Dear customer your KYC is blocked. Share OTP', 'is this a scam: share OTP', 'Your KYC expires today, click http://x.co', 'what should i do someone asked for my otp', 'What to do, got a call about digital arrest', 'share your otp', 'You won a lottery', 'is this message fake', 'what is this kyc message']) assert.equal(M.hear(t, now, S, m).tool, 'check_message', t);
  assert.notEqual(M.scam('Your KYC is pending, update it today').verdict, 'info');
  const a = person(); await a('auth', { action: 'demo', today }); for (const t of ['what is kyc', 'explain KYC']) { const r = await a('agent', { action: 'ask', text: t, today }); assert.equal(r.item.agent, 'rules'); assert.match(r.item.title, /KYC/); assert(r.item.sources[0].url.includes('rbi.org.in')); }
  for (const [t, w] of [['what is an otp', /OTP/], ['define cvv', /CVV/], ['KYC kya hai', /KYC/]]) assert.match(find(t)[0]?.title || 'none', w, t);
});
test('route: one practice EMI a month, and it can be corrected', () => {
  const S = E.sample(new Date(2026, 11, 24)), d = new Date(2026, 11, 24); for (let i = 0; i < 6; i++) E.record(S, S.emi, d); assert.equal(S.hist.length, 5); assert.equal(E.route(S).run, 5);
  E.record(S, 0, d); assert.equal(S.hist.length, 5); assert.equal(E.route(S).run, 0); E.record(S, 15000, d); E.record(S, 15000, new Date(2027, 0, 2)); assert.equal(E.route(S).run, 6);
  const c = E.clean(S, d); assert.equal(c.emiMonth, '2027-01'); assert.equal(E.clean({ ...S, emiMonth: '<x>' }, d).emiMonth, '');
});
test('route: a missed month moves the date, and catching up brings it back', () => {
  const d = new Date(2026, 11, 24), S = E.clean(E.sample(d), d), a = E.path(S, d); assert.equal(a.end, '2028-01'); assert.equal(a.aim, '2028-05'); assert(!a.late);
  E.record(S, S.emi, d); assert.equal(E.path(S, d).end, '2028-01'); E.record(S, 0, d); let p = E.path(S, d); assert.equal(p.end, '2028-02'); assert.equal(p.slip, '2028-01'); assert.equal(p.catchUp, 16200);
  assert.equal(E.path(E.clean(S, d), d).slip, '2028-01'); const C = { ...S, emi: p.catchUp }; assert.equal(E.path(C, d).end, '2028-01'); assert.equal(E.path(C, d).slip, '');
  E.record(S, S.emi, d); assert.equal(E.path(S, d).slip, ''); assert.equal(E.path(S, d).end, '2028-01');
  const later = E.clean(S, new Date(2027, 5, 1)); assert.equal(E.path(later, new Date(2027, 5, 1)).aim, '2028-05'); assert.equal(E.path(E.clean({ ...S, months: 10 }, d), d).aim, '2027-10');
  const one = E.clean({ ...E.sample(d), hist: [], saved: 0, target: 15000, emi: 15000 }, d); E.record(one, 0, d); assert.equal(E.path(one, d).catchUp, 0); assert.equal(E.path(one, d).end, '2027-01'); assert.equal(E.path({ ...one, emi: 0 }, d).end, null);
});
test('rules expert: right source, or says it does not know', async () => {
  for (const [q, w] of [['close my credit card', /Closing/], ['how is my cibil score calculated', /makes up/], ['wrong entry in my report', /Wrong/], ['repay my loan early charges', /early/i], ['money stolen from my account', /without permission|scam/], ['how to complain about my bank to rbi', /Ombudsman/], ['paid my card bill two days late', /late/], ['what is a guarantor', /guarantor/i], ['loan app cooling off', /app/]]) assert.match(find(q)[0]?.title || 'none', w, q);
  for (const q of ['what is the capital of france', 'best pizza in mumbai', 'who won the match', '']) assert.equal(find(q).length, 0, q); assert.match((await answer('capital of france')).title, /don't have/);
  process.env.GROQ_API_KEY = 'x'; process.env.GROQ_BASE_URL = 'http://localhost:' + ai.address().port; aiReply = [{ type: 'text', text: 'Seven working days [1].' }]; assert.equal((await answer('close my credit card')).why[0], 'Seven working days [1].'); aiReply = [{ type: 'text', text: 'Made up, no source.' }]; assert.match((await answer('close my credit card')).why[0], /₹500/); aiReply = [{ type: 'text', text: 'Bad [9].' }]; assert.match((await answer('close my credit card')).why[0], /₹500/); aiReply = null; delete process.env.GROQ_API_KEY;
});
test('autopay: records once on the day, warns before it fails', async () => {
  const now = new Date(2026, 11, 24), S = { ...E.sample(now), salary: 0, balance: 1000, live: true }; S.dues[0] = { ...S.dues[0], auto: true, since: '2026-12-01' }; assert.equal(M.autoDue(S, now).length, 1); assert.equal(M.autoDue({ ...S, paid: ['Rent|2026-12'] }, now).length, 0); assert.equal(M.bounce(S, now).n, 'Rent'); assert.match(M.upiLink({ n: 'Rent & co', a: 100, upi: 'a.b@okaxis' }), /^upi:\/\/pay\?pa=a\.b@okaxis&pn=Rent%20%26%20co&am=100\.00&cu=INR/);
  const a = person(); await a('auth', { action: 'signup', name: 'P', email: `p${tag}@example.com`, password: 'long enough', today }); const t = E.parseDay(today), d = Math.min(28, t.getDate()); let r = await a('money', { action: 'setup', today, accounts: [{ name: 'Bank', kind: 'bank', balance: 5000 }], figures: { salary: 1000, dues: [{ n: 'Wifi', a: 700, d, m: 0 }] } }); assert.equal(r.accounts[0].balance, 5000);
  assert.equal((await a('money', { action: 'due', name: 'Wifi', auto: true, upi: 'javascript:alert(1)', today })).s, 400); r = await a('money', { action: 'due', name: 'Wifi', auto: true, upi: 'isp@upi', today }); if (d === t.getDate()) { assert.equal(r.accounts[0].balance, 4300); r = await a('money?today=' + today); assert.equal(r.accounts[0].balance, 4300); assert.equal(r.txns.length, 1); }
});
test('loan applications: papers, second key, decision, one at a time', async () => {
  const a = person(), b = person(); await a('auth', { action: 'demo', today }); await b('auth', { action: 'demo', today }); const st = await a('money?today=' + today); await a('state', { data: { ...st.state.data, salary: 200000, missed: 0 }, rev: st.state.rev, today }, 'PUT');
  assert.equal((await a('loans', { action: 'draft', kind: 'zzz', amount: 5, months: 12, rate: 10, today })).s, 400); let r = await a('loans', { action: 'draft', kind: 'personal', amount: 200000, months: 36, rate: 14, today }), x = r.items[0]; assert.equal((await a('loans', { action: 'send', id: x.id, today })).s, 400); assert.equal((await b('loans', { action: 'doc', id: x.id, i: 0, today })).s, 404);
  for (let i = 0; i < x.docs.length; i++) await a('loans', { action: 'doc', id: x.id, i, today }); r = await a('loans', { action: 'send', id: x.id, today }); assert.equal(r.items[0].status, 'waiting'); assert.equal((await a('loans', { action: 'answer', id: x.id, yes: true, today })).s, 409);
  const k = (await a('key')).requests[0]; await a('key', { action: 'decide', id: k.id, yes: true }); r = await a('loans?today=' + today); assert.equal(r.items[0].status, 'offer'); assert(r.items[0].result.apr > 14); r = await a('loans', { action: 'draft', kind: 'car', amount: 60000, months: 12, rate: 10, today }); const y = r.items[0]; for (let i = 0; i < y.docs.length; i++) await a('loans', { action: 'doc', id: y.id, i, today }); assert.equal((await a('loans', { action: 'send', id: y.id, today })).s, 409);
  r = await a('loans', { action: 'answer', id: x.id, yes: true, today }); assert.equal(r.items.find(i => i.id === x.id).status, 'accepted'); r = await a('loans', { action: 'send', id: y.id, today }); assert(['waiting', 'offer', 'declined'].includes(r.items[0].status));
});
