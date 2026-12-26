// Comedy Chat (the Android app) uses this PC's models: Settings → Permissions → Comedy Chat on Your Phone, off by default.
// It goes over the port and the pairing of lib/phone.js, with a right of its own: a phone paired this way can ask for the
// models that are here and talk to them, and nothing else. It can't get, delete or change a model, and it reaches no other
// address, no chat and no file of this PC.
//   GET  /p/models/engines              the model servers beside Ollama that run now, with their models
//   GET  /p/models/limits               each local model's context window on this PC (lib/ollamactx.js)
//   any  /p/ollama/api/<…>              Ollama: list, look at, load, talk
//   any  /p/engine/<server>/<…>         such a model server: list, talk
import { normalizeEngineUrl } from './localengines.js';

const OLLAMA = { GET: /^\/api\/(?:tags|ps|version)$/, POST: /^\/api\/(?:chat|generate|show)$/ };
const ENGINE = { GET: /^\/models$/, POST: /^\/(?:chat\/completions|completions|responses)$/ };
const MOST = 100 * 1024 * 1024; // a message with its pictures

export function createPhoneModels({ getSettings, localEngines, ollamaLimits, fetchImpl = (...a) => fetch(...a) }) {
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(body)); return true; };
  // Hands a request on, and its answer back as it arrives. The phone going away stops the model.
  async function pass(req, res, to) {
    const ac = new AbortController(); res.on('close', () => { if (!res.writableFinished) ac.abort(); });
    const parts = []; let size = 0;
    if (req.method === 'POST') for await (const c of req) { size += c.length; if (size > MOST) return json(res, 413, { error: 'too large' }); parts.push(c); }
    let r; try { r = await fetchImpl(to, { method: req.method, headers: { 'content-type': 'application/json' }, redirect: 'manual', signal: ac.signal, ...(parts.length ? { body: Buffer.concat(parts) } : {}) }); }
    catch (e) { return ac.signal.aborted ? true : json(res, 502, { error: `The model server on the PC doesn’t answer (${e.cause?.code || e.message}).` }); }
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    try { if (r.body) for await (const c of r.body) if (!res.write(c)) await new Promise((go) => { res.once('drain', go); res.once('close', go); }); } catch { if (!ac.signal.aborted) { res.destroy(); return true; } } // (cut off: not a finished answer)
    res.end(); return true;
  }
  return {
    allowed: () => getSettings().phoneModels === true,
    // -> false: not one of these addresses
    async handle(req, res, u) {
      const p = u.pathname; const no = () => json(res, 403, { error: 'Comedy Chat can only use this PC’s models.' });
      if (p === '/p/models/engines' && req.method === 'GET') { const r = await localEngines(); return json(res, 200, { engines: (r.engines || []).map(({ id, name, kind, models }) => ({ id, name, kind, models })) }); }
      if (p === '/p/models/limits' && req.method === 'GET') return json(res, 200, await ollamaLimits({}).catch((e) => ({ models: {}, error: e.message })));
      if (p.startsWith('/p/ollama/')) { const to = p.slice(9); return OLLAMA[req.method]?.test(to) ? pass(req, res, String(getSettings().ollamaUrl).replace(/\/+$/, '') + to) : no(); }
      const m = /^\/p\/engine\/([\w-]{1,60})(\/.*)$/.exec(p);
      if (m) { const e = ((await localEngines()).engines || []).find((x) => x.id === m[1]); if (!e) return json(res, 404, { error: 'That model server doesn’t run on the PC now.' }); return ENGINE[req.method]?.test(m[2]) ? pass(req, res, normalizeEngineUrl(e.url).apiBase + m[2]) : no(); }
      return false;
    },
  };
}
