import { inr } from '/engine.js';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export async function api(path, body, method = body ? 'POST' : 'GET', extra) {
  let r; try { r = await fetch('/api/' + path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body), ...extra }); } catch { throw new Error('No connection. Check your internet and try again.'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Please try again.'), { status: r.status, data: d }); return d;
}
export const shield = on => `<svg class="shield" viewBox="0 0 100 116" aria-hidden="true"><path d="M50 4L94 20V56Q94 94 50 112Q6 94 6 56V20Z" fill="#28307a"/><path d="M50 4L94 20V56Q94 94 50 112Z" fill="#3a4bb0"/>${on ? '<path d="M30 58L45 73L72 42" fill="none" stroke="#ffd43b" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>' : ''}</svg>`;
export const approve = (p, who) => `<h2>Is this loan real?</h2><span>Someone wants a loan in ${who === 'Your friend' || !who ? "your friend's" : esc(who) + "'s"} name.</span><div class="amt">${inr(p.amount)}</div><span>${esc(p.lender)}</span>${p.fraud ? '<b>Unusual: it came from a new device</b>' : ''}<div class="end"><button class="go" data-k="no" data-id="${esc(p.id)}">No, stop it</button><button data-k="yes" data-id="${esc(p.id)}">Yes, allow it</button></div>`;
export const SAID = { pending: 'waiting for an answer', approved: 'approved', blocked: 'stopped', passed: 'went through', cancelled: 'cancelled' };
