import { inr } from '/engine.js';
import { api, esc, shield, approve, SAID } from '/ui.js';
const P = document.getElementById('phone'), g = location.hash.slice(1); let last = '', busy = false, stop = false;
function draw(d) {
  const k = JSON.stringify(d); if (k === last) return; last = k;
  const p = d.requests.find(r => r.status === 'pending'); P.className = 'phone' + (p ? ' hot' : '');
  if (!d.accepted) P.innerHTML = `<small>Raincheck</small>${shield(true)}<h2 style="text-align:center">${esc(d.owner)} wants you to help stop fake loans</h2><p>If anyone asks for a loan above ${inr(d.cap)} in their name, you get asked first. Say no, and the loan stops.</p><p>You won't see their balance or spending, and you aren't responsible for their loans.</p><div class="end"><button class="go" data-a="accept">Yes, I'll help</button><button data-a="leave">No thanks</button></div>`;
  else if (p) { P.innerHTML = `<small>${esc(d.name)}'s phone</small>` + approve(p, d.owner); navigator.vibrate?.(200); }
  else P.innerHTML = `<small>${esc(d.name)}'s phone</small>${shield(true)}<h2 style="text-align:center">All quiet</h2><p style="text-align:center">Keep this page open. Loans above ${inr(d.cap)} show up here.</p><ul class="list sm">${d.requests.slice(0, 3).map(r => `<li><span>${inr(r.amount)}, ${esc(r.lender)}</span><b>${SAID[r.status]}</b></li>`).join('')}</ul><div class="end"><button data-a="leave">Stop helping</button></div>`;
}
const end = t => { stop = true; P.className = 'phone off'; P.innerHTML = `<small>Raincheck</small>${shield(false)}<h2 style="text-align:center">${t}</h2>`; };
async function call(x = {}) {
  if (busy || stop) return; busy = true;
  try { const d = await api('key', { g, ...x }); d.left ? end('You have stopped helping') : draw(d); } catch (e) { if (e.status === 404) end('This link is no longer active'); else if (x.action) { last = ''; busy = false; return call(); } } finally { busy = false; }
}
P.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; b.disabled = true; while (busy) await new Promise(r => setTimeout(r, 50)); if (b.dataset.k) call({ action: 'decide', id: b.dataset.id, yes: b.dataset.k === 'yes' }); else call({ action: b.dataset.a }); });
if (g) { call(); setInterval(() => { if (!document.hidden) call(); }, 2500); document.addEventListener('visibilitychange', () => call()); } else end('This link is not complete');
