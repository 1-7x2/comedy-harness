// Comedy Chat's side of "your PC's models" (the PC's side: lib/phonemodels.js). The phone finds the PC on the Wi-Fi, is
// paired with the 6-digit code the PC shows, and from then on the PC's Ollama is simply this phone's Ollama: its address
// is one on the PC, and every request there carries the phone's key. When the PC has another address one day, it is looked
// for again by itself.
// The key never goes to an address just because the PC had it once: on somebody else's Wi-Fi another device may have the
// same one. First the PC has to show that it is the one that gave out the key (prove).
//   GET  /api/pclink             { linked, name, url }
//   POST /api/pclink/find        the PCs on this Wi-Fi with Comedy Harness open and the switch on: [{ name, url }]
//   POST /api/pclink/pair        { url, code } or { url, secret }
//   POST /api/pclink/check       does it answer now? { ok, name }
//   POST /api/pclink/remove
import crypto from 'node:crypto';
import os from 'node:os';

const PORT = 7780; const NONE = 'http://127.0.0.1:11434';
// "192.168.1.5", "192.168.1.5:7781" or "http://…": as an address, or '' for something else. Home networks only: a key for
// the PC is never sent to the internet. (100.64–127: Tailscale and its like.)
export function pcAddress(text) {
  let u; try { u = new URL(/^https?:\/\//i.test(String(text).trim()) ? String(text).trim() : `http://${String(text).trim()}`); } catch { return ''; }
  const h = u.hostname; const near = /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)\d+(?:\.\d+)*$/.test(h) || h === 'localhost' || /\.(?:local|lan|home|ts\.net)$/i.test(h) || /^[a-z][a-z0-9-]*$/i.test(h);
  return u.protocol === 'http:' && near ? `http://${h}:${u.port || PORT}` : '';
}
// Every address in the phone's own part of the network (a home router's: up to 254). Not the mobile network, a VPN and the like:
// nobody there is the user's PC, and they would only take time.
const NOT_HOME = /^(?:rmnet|ccmni|pdp|clat|v4-|tun|ppp|dummy|ifb|sit|ip6)/i;
export function neighbours(ifaces = os.networkInterfaces()) {
  const out = []; for (const [name, list] of Object.entries(ifaces || {})) if (!NOT_HOME.test(name)) for (const a of list || []) if (!a.internal && (a.family === 'IPv4' || a.family === 4)) { const net = a.address.split('.').slice(0, 3).join('.'); for (let i = 1; i < 255; i++) if (`${net}.${i}` !== a.address) out.push(`http://${net}.${i}:${PORT}`); }
  return [...new Set(out)].slice(0, 1000);
}

export function createPcLink({ getSettings, saveSettings, changed = () => {}, fetchImpl = (...a) => fetch(...a), around = neighbours, knock = async (list) => list, model = () => os.hostname() }) {
  const link = () => { const l = getSettings().pcLink; return l?.url && l.token ? l : null; };
  const ask = (url, p, init = {}, ms = 6000) => fetchImpl(`${url}${p}`, { redirect: 'manual', connectTimeout: ms, signal: AbortSignal.timeout(ms), ...init, headers: { 'content-type': 'application/json', ...init.headers } });
  const hello = async (url, ms, q = '') => { const r = await ask(url, `/p/hello${q}`, {}, ms); const j = await r.json(); if (r.status === 404 && j?.error === 'not found') return { off: true }; if (j?.comedy !== 1) throw new Error('something else'); return { url, proof: j.proof, name: String(j.name || '').slice(0, 60) || url.replace(/^http:\/\//, '') }; };
  async function find() {
    // knock says at which addresses anybody opens at all: on the phone Android tries all of them at once (Knock.java). To ask each of
    // them for its name one by one took too long: most are empty, an empty one doesn't answer, and the PC's answer waited behind them.
    // A PC takes the next port when 7780 is taken, or one a hundred further when Windows keeps it for itself (start in lib/phone.js).
    const near = around(); const others = near.filter((u) => u.endsWith(`:${PORT}`)).flatMap((u) => [1, 2, 100, 200].map((n) => u.replace(/\d+$/, String(PORT + n))));
    for (const [list, ms] of [[near, 3000], [others, 1200]]) { // (by the second round the Wi-Fi knows who is there)
      const todo = list.length ? await knock(list, ms) : []; const found = []; await Promise.all(Array.from({ length: 48 }, async () => { for (let u; (u = todo.shift());) { try { const h = await hello(u, 3000); if (!h.off) found.push({ url: h.url, name: h.name }); } catch { /* somebody else */ } } }));
      if (found.length) return found.sort((a, b) => a.name.localeCompare(b.name));
    }
    return [];
  }
  const use = async (l) => { const s = getSettings(); s.pcLink = l; s.ollamaUrl = l ? `${l.url}/p/ollama` : NONE; await saveSettings(); changed(); };
  async function pair({ url, code, secret }) {
    const at = pcAddress(url); if (!at) return { error: 'That isn’t an address on your own network.' };
    let r; try { r = await ask(at, '/p/pair', { method: 'POST', body: JSON.stringify({ app: 'chat', name: model(), ...(secret ? { secret: String(secret) } : { code: String(code || '').replace(/\D/g, '') }) }) }); } catch { return { error: 'Your PC doesn’t answer. Comedy Harness has to be open on it, and the phone on the same Wi-Fi.' }; }
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.token) return { error: j.error || `HTTP ${r.status}` };
    await use({ url: at, name: String(j.pc || at).slice(0, 60), id: String(j.id || ''), token: String(j.token) }); return { linked: true, name: getSettings().pcLink.name, url: at };
  }
  // -> 'yes', or why not: 'gone' (nobody answers, or somebody else), 'unpaired' (removed on the PC), 'off' (the switch there)
  async function prove(l, url) {
    const n = crypto.randomBytes(16).toString('hex'); let h; try { h = await hello(url, 4000, `?id=${encodeURIComponent(l.id || '')}&n=${n}`); } catch { return 'gone'; } if (h.off) return 'off'; if (!h.proof) return h.name === l.name ? 'unpaired' : 'gone';
    return h.proof === crypto.createHmac('sha256', crypto.createHash('sha256').update(l.token).digest('hex')).update(n).digest('hex') ? 'yes' : 'gone';
  }
  // Asked once, and again after five minutes or on another network.
  let known = { key: '' };
  const nets = () => { try { return Object.values(os.networkInterfaces()).flat().map((a) => a.address).sort().join(); } catch { return ''; } };
  async function isMine(l) {
    const key = [l.url, l.id, l.token, nets()].join(' '); if (known.key !== key || Date.now() - known.at > 300000) known = { key, at: Date.now(), was: prove(l, l.url) };
    const mine = known; if (await mine.was === 'yes') return; if (known === mine) known = { key: '' };
    throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('the PC doesn’t answer'), { code: 'ECONNREFUSED' }) });
  }
  const tell = async (l, p, init, ms) => { await isMine(l); return ask(l.url, p, { ...init, headers: { 'x-comedy-phone': l.token } }, ms); };
  // -> { ok, name }, ok: false with why (prove)
  let looked = 0;
  async function check() {
    const l = link(); if (!l) return { ok: false, why: 'none' }; const now = await prove(l, l.url); if (now === 'yes') return { ok: true, name: l.name }; if (now !== 'gone') return { ok: false, name: l.name, why: now };
    // Another address?
    if (Date.now() - looked < 60000) return { ok: false, name: l.name, why: 'gone' }; looked = Date.now();
    for (const pc of await find()) if (pc.url !== l.url && await prove(l, pc.url) === 'yes') { await use({ ...l, url: pc.url, name: pc.name }); return { ok: true, name: pc.name }; }
    return { ok: false, name: l.name, why: 'gone' };
  }
  const get = async (p) => { const r = await tell(link(), p, {}, 8000); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  const engineUrl = (l, id) => `${l.url}/p/engine/${id}`; let last = [];
  return {
    on: () => !!link(), find, pair, check,
    status: () => { const l = link(); return l ? { linked: true, name: l.name, url: l.url } : { linked: false }; },
    async remove() { const l = link(); if (l) await tell(l, '/p/forget', { method: 'POST', body: '{}' }, 3000).catch(() => {}); await use(null); return { linked: false }; },
    // The PC's other model servers, as lib/localengines.js would list this device's own
    async engines() { const l = link(); try { last = ((await get('/p/models/engines')).engines || []).filter((e) => /^[\w-]{1,60}$/.test(e?.id || '')).map((e) => ({ ...e, url: engineUrl(l, e.id) })); } catch { last = []; } return { engines: last, models: last.flatMap((e) => e.models || []), errors: {}, loading: {} }; },
    targets: () => last, limits: () => get('/p/models/limits'),
    // The key goes with every request to the PC, and with none to anybody else.
    withKey: (own) => (input, init = {}) => { const l = link(); const url = typeof input === 'string' || input instanceof URL ? String(input) : ''; return l && url.startsWith(`${l.url}/p/`) && !url.startsWith(`${l.url}/p/hello`) ? isMine(l).then(() => own(url, { ...init, redirect: 'manual', headers: { ...Object.fromEntries(new Headers(init.headers || {})), 'x-comedy-phone': l.token } })) : own(input, init); },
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
