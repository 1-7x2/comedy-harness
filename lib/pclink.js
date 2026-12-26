// Comedy Chat's side of "your PC's models" (the PC's side: lib/phonemodels.js). The phone finds the PC on the Wi-Fi, is
// paired with the 6-digit code the PC shows, and from then on the PC's Ollama is simply this phone's Ollama: its address
// is one on the PC, and every request there carries the phone's key. When the PC has another address one day, it is looked
// for again by itself.
//   GET  /api/pclink             { linked, name, url }
//   POST /api/pclink/find        the PCs on this Wi-Fi with Comedy Harness open and the switch on: [{ name, url }]
//   POST /api/pclink/pair        { url, code } or { url, secret }
//   POST /api/pclink/check       does it answer now? { ok, name }
//   POST /api/pclink/remove
import os from 'node:os';

const PORT = 7780; const NONE = 'http://127.0.0.1:11434';
// "192.168.1.5", "192.168.1.5:7781" or "http://…": as an address, or '' for something else. Home networks only: a key for
// the PC is never sent to the internet. (100.64–127: Tailscale and its like.)
export function pcAddress(text) {
  let u; try { u = new URL(/^https?:\/\//i.test(String(text).trim()) ? String(text).trim() : `http://${String(text).trim()}`); } catch { return ''; }
  const h = u.hostname; const near = /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)\d+(?:\.\d+)*$/.test(h) || h === 'localhost' || /\.(?:local|lan|home|ts\.net)$/i.test(h) || /^[a-z][a-z0-9-]*$/i.test(h);
  return u.protocol === 'http:' && near ? `http://${h}:${u.port || PORT}` : '';
}
// Every address in the phone's own part of the network (a home router's: up to 254).
export function neighbours(ifaces = os.networkInterfaces()) {
  const out = []; for (const list of Object.values(ifaces || {})) for (const a of list || []) if (!a.internal && (a.family === 'IPv4' || a.family === 4)) { const net = a.address.split('.').slice(0, 3).join('.'); for (let i = 1; i < 255; i++) if (`${net}.${i}` !== a.address) out.push(`http://${net}.${i}:${PORT}`); }
  return [...new Set(out)].slice(0, 1000);
}

export function createPcLink({ getSettings, saveSettings, changed = () => {}, fetchImpl = (...a) => fetch(...a), around = neighbours, model = () => os.hostname() }) {
  const link = () => { const l = getSettings().pcLink; return l?.url && l.token ? l : null; };
  const ask = (url, p, init = {}, ms = 6000) => fetchImpl(`${url}${p}`, { redirect: 'manual', connectTimeout: ms, signal: AbortSignal.timeout(ms), ...init, headers: { 'content-type': 'application/json', ...init.headers } });
  const hello = async (url, ms) => { const r = await ask(url, '/p/hello', {}, ms); const j = await r.json(); if (j?.comedy !== 1) throw new Error('something else'); return { url, name: String(j.name || '').slice(0, 60) || url.replace(/^http:\/\//, '') }; };
  async function find() {
    const todo = around(); const found = []; await Promise.all(Array.from({ length: 48 }, async () => { for (let u; (u = todo.shift());) { try { found.push(await hello(u, 1200)); } catch { /* nobody there */ } } })); return found.sort((a, b) => a.name.localeCompare(b.name));
  }
  const use = async (l) => { const s = getSettings(); s.pcLink = l; s.ollamaUrl = l ? `${l.url}/p/ollama` : NONE; await saveSettings(); changed(); };
  async function pair({ url, code, secret }) {
    const at = pcAddress(url); if (!at) return { error: 'That isn’t an address on your own network.' };
    let r; try { r = await ask(at, '/p/pair', { method: 'POST', body: JSON.stringify({ app: 'chat', name: model(), ...(secret ? { secret: String(secret) } : { code: String(code || '').replace(/\D/g, '') }) }) }); } catch { return { error: 'Your PC doesn’t answer. Comedy Harness has to be open on it, and the phone on the same Wi-Fi.' }; }
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.token) return { error: j.error || `HTTP ${r.status}` };
    await use({ url: at, name: String(j.pc || at).slice(0, 60), token: String(j.token) }); return { linked: true, name: getSettings().pcLink.name, url: at };
  }
  const mine = (l, url, ms) => ask(url, '/p/models/engines', { headers: { 'x-comedy-phone': l.token } }, ms);
  // -> { ok, name }, ok: false with why: 'gone' (nobody answers), 'unpaired' (removed on the PC), 'off' (the switch there)
  let looked = 0;
  async function check() {
    const l = link(); if (!l) return { ok: false, why: 'none' }; const say = (r) => (r.ok ? { ok: true, name: l.name } : { ok: false, name: l.name, why: r.status === 401 ? 'unpaired' : 'off' });
    try { return say(await mine(l, l.url, 4000)); } catch { /* another address? */ }
    if (Date.now() - looked < 60000) return { ok: false, name: l.name, why: 'gone' }; looked = Date.now();
    for (const pc of await find()) { if (pc.url === l.url || pc.name !== l.name) continue; try { const r = await mine(l, pc.url, 4000); if (r.ok) { await use({ ...l, url: pc.url }); return { ok: true, name: l.name }; } } catch { /* not that one */ } }
    return { ok: false, name: l.name, why: 'gone' };
  }
  const get = async (p) => { const l = link(); const r = await ask(l.url, p, { headers: { 'x-comedy-phone': l.token } }, 8000); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  const engineUrl = (l, id) => `${l.url}/p/engine/${id}`; let last = [];
  return {
    on: () => !!link(), find, pair, check,
    status: () => { const l = link(); return l ? { linked: true, name: l.name, url: l.url } : { linked: false }; },
    async remove() { const l = link(); if (l) await ask(l.url, '/p/forget', { method: 'POST', body: '{}', headers: { 'x-comedy-phone': l.token } }, 3000).catch(() => {}); await use(null); return { linked: false }; },
    // The PC's other model servers, as lib/localengines.js would list this device's own
    async engines() { const l = link(); try { last = ((await get('/p/models/engines')).engines || []).filter((e) => /^[\w-]{1,60}$/.test(e?.id || '')).map((e) => ({ ...e, url: engineUrl(l, e.id) })); } catch { last = []; } return { engines: last, models: last.flatMap((e) => e.models || []), errors: {}, loading: {} }; },
    targets: () => last, limits: () => get('/p/models/limits'),
    // The key goes with every request to the PC, and with none to anybody else.
    withKey: (own) => (input, init = {}) => { const l = link(); const url = typeof input === 'string' || input instanceof URL ? String(input) : ''; return l && url.startsWith(`${l.url}/p/`) ? own(url, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers || {})), 'x-comedy-phone': l.token } }) : own(input, init); },
  };
}

export function createPcLinkRoutes({ pcLink, send, readBody }) {
  return async function handlePcLink(req, res, url) {
    const p = url.pathname; if (!p.startsWith('/api/pclink')) return false;
    if (p === '/api/pclink' && req.method === 'GET') return send(res, 200, pcLink.status()); if (req.method !== 'POST') return false; const b = await readBody(req).catch(() => ({}));
    if (p === '/api/pclink/find') return send(res, 200, { found: await pcLink.find() });
    if (p === '/api/pclink/pair') { const r = await pcLink.pair(b); return send(res, r.error ? 400 : 200, r); }
    if (p === '/api/pclink/check') return send(res, 200, await pcLink.check()); if (p === '/api/pclink/remove') return send(res, 200, await pcLink.remove());
    return false;
  };
}
