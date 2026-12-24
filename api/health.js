import { q } from '../lib/db.js';
import { aiOn } from '../lib/llm.js';
import { handle, json } from '../lib/http.js';
export const GET = handle(async () => { await q('select 1'); return json({ ok: true, ai: aiOn() }); });
