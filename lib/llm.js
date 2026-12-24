// One place that talks to the language model, hosted by Groq. Returns null on any problem, and the caller falls back.
export const aiOn = () => !!process.env.GROQ_API_KEY;
export async function chat({ system, messages, tools, wait = 9000 }) {
  const key = process.env.GROQ_API_KEY; if (!key) return null;
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  try {
    const r = await fetch((process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1') + '/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(wait), headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, max_completion_tokens: 1500, ...(model.includes('gpt-oss') && { reasoning_effort: 'low' }), messages: [{ role: 'system', content: system }, ...messages],
        ...(tools && { tool_choice: 'auto', tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })) }) })
    });
    if (!r.ok) { console.error('AI', r.status, (await r.text()).slice(0, 300)); return null; }
    const m = (await r.json()).choices?.[0]?.message || {}, f = m.tool_calls?.[0]?.function;
    if (f) return { tool: f.name, args: Object.fromEntries(Object.entries(JSON.parse(f.arguments || '{}') || {}).filter(([, v]) => v !== null)) };
    const text = (m.content || '').trim(); return text ? { text } : null;
  } catch (e) { console.error('AI', e.name); return null; }
}
