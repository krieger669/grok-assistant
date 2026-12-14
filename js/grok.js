// Grok (xAI) client: OpenAI-compatible chat completions with streaming + tool calls.
import { settings } from './store.js';

export class GrokError extends Error {
  constructor(msg, status = 0) { super(msg); this.status = status; }
}
const base = () => settings.baseUrl.replace(/\/+$/, '');
const authHeaders = () => ({ Authorization: 'Bearer ' + settings.apiKey });

export async function listModels(signal) {
  let res;
  try { res = await fetch(base() + '/models', { headers: authHeaders(), signal }); }
  catch (e) { throw netError(e); }
  if (!res.ok) throw await httpError(res);
  const j = await res.json();
  return (j.data || []).map((m) => m.id).sort();
}

function netError(e) {
  if (e && e.name === 'AbortError') return e;
  return new GrokError('Could not reach ' + base() + ' (' + (e && e.message || 'network error') + '). Check your connection. If you are online, a browser CORS block is possible; see the README for the optional proxy.');
}
async function httpError(res) {
  let t = ''; try { t = await res.text(); } catch {}
  let msg = t;
  try { const j = JSON.parse(t); msg = (j.error && (j.error.message || j.error)) || j.message || j.detail || t; } catch {}
  if (typeof msg !== 'string') msg = JSON.stringify(msg);
  if (res.status === 401 || res.status === 403) msg = 'The API key was rejected (' + res.status + '). Check it in Settings. ' + msg.slice(0, 200);
  if (res.status === 429) msg = 'Rate limit or credits problem (429). ' + msg.slice(0, 200);
  return new GrokError(msg.slice(0, 500) || 'HTTP ' + res.status, res.status);
}

/**
 * Streams one assistant turn.
 * Returns { content, toolCalls:[{id,name,arguments}], finish }.
 */
export async function streamChat({ messages, tools, signal, onText }) {
  const body = { model: settings.model, messages, stream: true };
  if (tools && tools.length) { body.tools = tools; body.tool_choice = 'auto'; }
  let res;
  try {
    res = await fetch(base() + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) { throw netError(e); }
  if (!res.ok) throw await httpError(res);

  let content = '', finish = null;
  const calls = [];
  const handle = (chunk) => {
    const choice = chunk.choices && chunk.choices[0];
    if (!choice) return;
    const d = choice.delta || choice.message || {};
    if (d.content) { content += d.content; onText && onText(content); }
    for (const tc of d.tool_calls || []) {
      const i = tc.index ?? calls.length;
      const c = (calls[i] ||= { id: '', name: '', arguments: '' });
      if (tc.id) c.id = tc.id;
      if (tc.function && tc.function.name) c.name += tc.function.name;
      if (tc.function && tc.function.arguments) c.arguments += tc.function.arguments;
    }
    if (choice.finish_reason) finish = choice.finish_reason;
  };

  if (!res.body || !(res.headers.get('content-type') || '').includes('event-stream')) {
    // Non-streaming fallback (e.g. a proxy that buffers).
    handle(await res.json());
  } else {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try { handle(JSON.parse(data)); } catch { /* ignore partial/keepalive */ }
      }
    }
  }
  const toolCalls = calls.filter(Boolean).map((c, i) => ({ id: c.id || 'call_' + i, name: c.name, arguments: c.arguments }));
  return { content, toolCalls, finish };
}
