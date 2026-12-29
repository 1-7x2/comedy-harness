// Approve from your phone, with no account (roadmap Later 1, step 3). Like pairing a TV remote app: Comedy Harness
// shows a QR code with this PC's address on your Wi-Fi and a one-time code that runs out after 5 minutes. The phone
// opens a small page that Comedy Harness itself serves, pairs once (it keeps a random key; this PC keeps only a hash
// of it), and from then on sees the AI's pending requests, presses Allow or Deny, and can read the chat they come
// from. Nothing goes through the internet or anyone's server.
//
// Comedy Chat, the Android app, pairs over the same port, with a switch and a code of its own, to use this PC's models
// (lib/phonemodels.js). A phone has one of the two rights, never both with one key.
//
// A browser can't raise a notification from a page on the home network, so the page shows how to connect the free
// ntfy app, which gets them straight from this PC with Allow and Deny on them (lib/phonealerts.js).
//
// Off by default (Settings → Permissions): turning it on opens a port on your home network. It answers only these
// routes, each needing the paired phone's key, on its own port (not the app's): /p (the page), /p/pair, /p/asks,
// /p/asks/<id>, /p/chat/<chat>, /p/test, and for the notifications /p/do/<one request's key> and the phone's own
// channel. Same Wi-Fi only, unless you use a private network app such as Tailscale.
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { qrSvg } from './qr.js';
import { createPhoneAlerts, channelOf, channelHash } from './phonealerts.js';
import { ownText } from '../public/chattitle.js';

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const B32 = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randomSecret = (n = 24) => Array.from(crypto.randomBytes(n), (b) => B32[b % B32.length]).join('');

// The addresses other devices on this network reach this PC at (home Wi-Fi first, then Tailscale's 100.64.0.0/10).
export function lanAddresses(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces || {})) for (const a of list || []) {
    if (a.internal || (a.family !== 'IPv4' && a.family !== 4)) continue;
    const ip = a.address;
    const rank = /^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) ? 3 : /^169\.254\./.test(ip) ? 9 : 5;
    if (rank < 9) out.push({ ip, name, rank, tailscale: rank === 3 });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

// What kind of phone asks, from what its browser says about itself: { kind, name } with a name a person knows ("Samsung
// SM-A546E", "Android Phone", "iPhone"), never "Linux armv81". kind is '' for anything that is not a phone's browser.
export function phoneKind(ua = '', platform = '') {
  const u = String(ua);
  if (/iPad/.test(u)) return { kind: 'ipad', name: 'iPad' };
  if (/iPhone|iPod/.test(u)) return { kind: 'iphone', name: 'iPhone' };
  if (/Android/.test(u)) {
    const model = /Android [\d.]+; (?:[a-z]{2}[-_][A-Za-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?(?:; wv)?\)/.exec(u)?.[1]?.trim() || '';
    const brand = /SamsungBrowser/.test(u) || /^SM-/.test(model) ? 'Samsung' : '';
    if (model && model !== 'K' && !/^(?:Mobile|Tablet|Linux)\b/.test(model)) return { kind: 'android', name: `${brand && !/samsung/i.test(model) ? `${brand} ` : ''}${model}`.slice(0, 40) };
    return { kind: 'android', name: brand ? 'Samsung Phone' : /Mobile/.test(u) ? 'Android Phone' : 'Android Tablet' };
  }
  return { kind: '', name: /^(?:Linux|Win|Mac)/.test(String(platform)) ? '' : String(platform) };
}
const AUTO_NAME = /^(?:Linux (?:arm|aarch|i\d86|x86)\S*|Linux|Phone|iPhone|iPad|Android(?: phone| tablet)?)$/i; // a name nobody chose

export function createPhoneBridge({ dataDir, t = (s, ...a) => s.replace(/\{(\d+)\}/g, (_, i) => String(a[i] ?? '')), lang = () => 'en', readChat = async () => null, onAnswer = () => {}, now = () => Date.now(), addresses = () => lanAddresses(), approvals = () => true, models = null, pcName = () => os.hostname() } = {}) {
  const file = dataDir ? path.join(dataDir, 'phones.json') : '';
  let devices = [];
  try { devices = JSON.parse(fs.readFileSync(file, 'utf8')).devices || []; } catch { /* none yet */ }
  const saveDevices = () => { if (!file) return; try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ devices }, null, 2)); } catch { /* not kept */ } };
  const asks = new Map(); // id -> { id, sessionId, chatTitle, tool, summary, at, answer }
  let pairing = null; // { code, secret, expiresAt, tries }
  let server = null; let port = 0;
  const hits = new Map(); // ip -> [times] (pairing tries)
  const alerts = createPhoneAlerts({ t, now });
  const waiting = () => [...asks.values()].filter((x) => !x.answer);
  // One phone can hold more than one key: it was paired again from another browser, or after its page's data was
  // cleared. Its first key is the device's own (hash, alertHash), later ones are in keys.
  const keysOf = (d) => [d, ...(d.keys || [])];
  // "Last seen" is kept on disk too (at most once a minute), or it showed the day of the pairing after every restart.
  const savedAt = new Map();
  const seen = (d, ip = '') => {
    d.lastSeen = now();
    if (ip && d.kind && d.ip !== ip) { d.ip = ip; savedAt.delete(d.id); }
    if (ip) for (const x of devices) if (x !== d && x.ip === ip) delete x.ip; // (the router gave this address to another phone)
    if (now() - (savedAt.get(d.id) || 0) > 60000) { savedAt.set(d.id, now()); saveDevices(); }
  };
  const byChannel = (h) => { const d = devices.find((x) => keysOf(x).some((k) => k.alertHash && same(k.alertHash, h))); if (d) { if (!d.alertsFrom) { d.alertsFrom = now(); savedAt.delete(d.id); } seen(d); } return d || null; };

  const url = (secret, kind = 'page') => { const a = addresses()[0]; return a && port ? `http://${a.ip}:${port}/p${kind === 'chat' ? '/chat' : ''}#${secret}` : ''; };
  function status() {
    const live = pairing && pairing.expiresAt > now() ? pairing : null;
    return {
      on: !!server, port, addresses: addresses().map((a) => ({ ip: a.ip, tailscale: a.tailscale })),
      devices: devices.map(({ id, name, created, lastSeen, app }) => ({ id, name, created, ...(app ? { app } : {}), lastSeen: alerts.connected(id) ? now() : lastSeen, alerts: alerts.connected(id) })),
      pairing: live ? { kind: live.kind, code: live.code, expiresAt: live.expiresAt, url: url(live.secret, live.kind), qr: url(live.secret) ? qrSvg(url(live.secret, live.kind), { px: 5 }) : '' } : null,
      waiting: waiting().length,
    };
  }
  function newPairing(kind = 'page') {
    pairing = { kind: kind === 'chat' ? 'chat' : 'page', code: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), secret: randomSecret(), expiresAt: now() + 5 * 60 * 1000, tries: 0 };
    return status();
  }
  function removeDevice(id) { devices = devices.filter((d) => d.id !== id); alerts.drop(id); savedAt.delete(id); saveDevices(); return status(); }
  const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} ._'’()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  function renameDevice(id, name) { const d = devices.find((x) => x.id === id); const n = cleanName(name); if (d && n) { d.name = n; d.named = true; saveDevices(); } return status(); }
  // A name no other phone here has ("Android Phone", "Android Phone 2").
  const freeName = (name, but) => { const taken = new Set(devices.filter((d) => d !== but).map((d) => d.name.toLowerCase())); let n = name; for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${name} ${k}`; return n; };

  // A long command with both its ends and how much is between them. Cut at the end, nobody saw what they allowed.
  const bothEnds = (s, most) => { const x = String(s || ''); if (x.length <= most) return x; const a = Math.floor(most * 0.65); const b = Math.floor(most * 0.25); return `${x.slice(0, a)}\n${t('… {0} more characters: read them in Comedy Harness …', x.length - a - b)}\n${x.slice(-b)}`; };

  // The app's pending OKs (an approval card in a chat), mirrored here for the phone.
  function addAsk(a) {
    if (!a?.id) return null;
    const ask = { id: String(a.id).slice(0, 200), sessionId: String(a.sessionId || '').slice(0, 80), chatTitle: String(a.chatTitle || '').slice(0, 120), tool: String(a.tool || '').slice(0, 80), summary: bothEnds(a.summary, 4000), short: bothEnds(a.summary, 700), at: now(), answer: null, by: '' };
    asks.set(ask.id, ask);
    for (const [k, v] of asks) if (now() - v.at > 2 * 60 * 60 * 1000) removeAsk(k);
    alerts.push(ask);
    return ask;
  }
  const getAsk = (id) => asks.get(id) || null;
  const removeAsk = (id) => { alerts.clear(id); return asks.delete(id); };
  function answer(id, decision, by = '') {
    const a = asks.get(id);
    if (!a || a.answer) return false;
    a.answer = decision === 'once' ? 'once' : 'deny'; a.by = by; a.answeredAt = now();
    alerts.clear(id, a.answer);
    try { onAnswer(a); } catch { /* the app reads it anyway */ }
    return true;
  }

  // ---- the phone's side (the LAN port)
  const send = (res, code, obj, extra = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); res.end(JSON.stringify(obj)); };
  const readJson = (req) => new Promise((resolve) => { let b = ''; req.on('data', (d) => { b += d; if (b.length > 4096) req.destroy(); }); req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } }); });
  const deviceOf = (req) => { const tok = String(req.headers['x-comedy-phone'] || ''); if (!tok) return null; const h = sha(tok); const d = devices.find((x) => keysOf(x).some((k) => same(k.hash, h)));
    if (d) {
      const k = keysOf(d).find((x) => same(x.hash, h));
      if (!k.alertHash) { k.alertHash = channelHash(channelOf(tok)); savedAt.delete(d.id); }
      const what = phoneKind(req.headers['user-agent']);
      if (!d.kind && what.kind) { d.kind = what.kind; if (!d.named && AUTO_NAME.test(d.name)) d.name = freeName(t(what.name), d); savedAt.delete(d.id); } // paired by an older version
      seen(d, ipOf(req));
    }
    return d || null; };
  const ipOf = (req) => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');

  async function handle(req, res) {
    const u = new URL(req.url, 'http://phone');
    const p = u.pathname;
    // Comedy Chat looks for this PC on the Wi-Fi: only the PC's name, and only while its switch is on. A paired phone asks with
    // a random number (n) and gets a proof that this is the PC it was paired with, before it sends its key (lib/pclink.js).
    if (req.method === 'GET' && p === '/p/hello') { if (!models?.allowed()) return send(res, 404, { error: 'not found' }); const d = devices.find((x) => x.app === 'chat' && x.id === u.searchParams.get('id')); const n = u.searchParams.get('n') || ''; return send(res, 200, { comedy: 1, name: pcName(), ...(d && /^[0-9a-f]{32}$/.test(n) ? { proof: crypto.createHmac('sha256', d.hash).update(n).digest('hex') } : {}) }); }
    if (req.method === 'GET' && p === '/p/chat' && models?.allowed()) { // what the QR code for Comedy Chat opens: one button that goes on in the app
      const nonce = crypto.randomBytes(12).toString('base64'); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` }); res.end(chatPage({ t, lang: lang(), nonce })); return;
    }
    if (req.method === 'GET' && (p === '/p' || p === '/p/') && approvals()) {
      const nonce = crypto.randomBytes(12).toString('base64');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
        'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
      res.end(phonePage({ t, lang: lang(), nonce }));
      return;
    }
    if (req.method === 'POST' && p === '/p/pair') {
      const ip = req.socket.remoteAddress || '';
      const recent = (hits.get(ip) || []).filter((x) => now() - x < 60000); recent.push(now()); hits.set(ip, recent);
      if (recent.length > 10) return send(res, 429, { error: t('Too many tries: wait a minute.') });
      const b = await readJson(req);
      const chat = b.app === 'chat'; if (pairing && pairing.expiresAt > now() && (pairing.kind === 'chat') !== chat) return send(res, 403, { error: t(chat ? 'That code is for approving requests. Make one under “Comedy Chat on Your Phone”.' : 'That code is for the Comedy Chat app.') });
      if (!pairing || pairing.expiresAt <= now()) return send(res, 403, { error: t('The code is wrong or has run out. Make a new one in Comedy Harness.') });
      const ok = (b.secret && same(String(b.secret).toUpperCase(), pairing.secret)) || (b.code && same(String(b.code).replace(/\D/g, ''), pairing.code));
      if (!ok) { pairing.tries++; if (pairing.tries >= 5) pairing = null; return send(res, 403, { error: t('The code is wrong or has run out. Make a new one in Comedy Harness.') }); }
      pairing = null; // one use
      const token = crypto.randomBytes(32).toString('base64url');
      const what = phoneKind(req.headers['user-agent'], b.platform);
      const typed = cleanName(b.name);
      // The same phone once more (another browser, or its page's data was cleared): the same address on this network and
      // the same kind of phone. It gets a new key on the entry it has, and keeps its name and its notifications.
      const addr = ipOf(req);
      const again = what.kind ? devices.find((d) => d.kind === what.kind && d.ip === addr && !d.app && !chat) : null;
      if (again) {
        again.keys = [...(again.keys || []), { hash: sha(token), alertHash: channelHash(channelOf(token)) }].slice(-4);
        if (typed) { again.name = typed; again.named = true; }
        savedAt.delete(again.id); seen(again, addr);
        return send(res, 200, { token, name: again.name });
      }
      const name = typed || freeName(what.name ? t(what.name) : t('Phone'));
      devices.push({ id: crypto.randomBytes(6).toString('hex'), name, ...(typed ? { named: true } : {}), ...(what.kind ? { kind: what.kind, ip: addr } : {}), ...(chat ? { app: 'chat' } : {}), hash: sha(token), created: now(), lastSeen: now() });
      saveDevices();
      return send(res, 200, { token, name, ...(chat ? { pc: pcName(), id: devices.at(-1).id } : {}) });
    }
    // Allow or Deny on a notification: its key is for that one request and that one phone.
    const dm = p.match(/^\/p\/do\/([A-Za-z0-9_-]{32})$/);
    if (req.method === 'POST' && dm) {
      const k = alerts.keyOf(dm[1]); const d = k && devices.find((x) => x.id === k.deviceId);
      const b = await readJson(req);
      const was = alerts.doneOf(dm[1]); // the same button again after it worked: still fine, nothing to do
      const ok = was ? was.decision === b.decision && devices.some((x) => x.id === was.deviceId) : !!d && (b.decision === 'once' || b.decision === 'deny') && answer(k.askId, b.decision, d.name);
      return send(res, ok ? 200 : 409, ok ? { ok: true } : { error: t('That request was already answered.') });
    }
    if (approvals() && alerts.handle(req, res, u, { find: byChannel, waiting })) return;
    const dev = p.startsWith('/p/') ? deviceOf(req) : null;
    if (p.startsWith('/p/') && !dev) return send(res, 401, { error: t('This phone isn’t paired anymore: pair it again in Comedy Harness.') });
    if (dev && p === '/p/forget' && req.method === 'POST') { removeDevice(dev.id); return send(res, 200, { ok: true }); } // Forget on the phone: gone from the PC's list too
    if (dev?.app === 'chat') { if (!models?.allowed()) return send(res, 403, { error: t('Comedy Chat on Your Phone is turned off on the PC.') }); if (await models.handle(req, res, u)) return; return send(res, 403, { error: 'not for this app' }); }
    if (!approvals()) return send(res, 404, { error: 'not found' });
    if (req.method === 'GET' && p === '/p/asks') {
      const link = `ntfy://${req.headers.host || ''}/${channelOf(String(req.headers['x-comedy-phone']))}?secure=false&display=Comedy%20Harness`;
      return send(res, 200, { asks: waiting().map(({ id, sessionId, chatTitle, tool, summary, at }) => ({ id, sessionId, chatTitle, tool, summary, at })), alerts: { on: alerts.connected(dev.id), before: !!dev.alertsFrom, link } });
    }
    if (req.method === 'POST' && p === '/p/test') return send(res, 200, { ok: alerts.test(dev.id) });
    const am = p.match(/^\/p\/asks\/([^/]+)$/);
    if (req.method === 'POST' && am) {
      const b = await readJson(req);
      const ok = answer(decodeURIComponent(am[1]), b.decision === 'once' ? 'once' : 'deny', dev.name);
      return send(res, ok ? 200 : 409, ok ? { ok: true } : { error: t('That request was already answered.') });
    }
    const cm = p.match(/^\/p\/chat\/([A-Za-z0-9_-]{1,80})$/);
    if (req.method === 'GET' && cm) {
      if (![...asks.values()].some((a) => a.sessionId === cm[1] && !a.answer)) return send(res, 403, { error: t('Only a chat that is waiting for your OK can be read here.') });
      const chat = await readChat(cm[1]).catch(() => null);
      if (!chat) return send(res, 404, { error: t('Chat not found') });
      const msgs = (chat.messages || []).filter((m) => (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim()).slice(-14).map((m) => ({ role: m.role, text: (m.role === 'user' ? ownText(m) : String(m.content)).slice(0, 2000) }));
      return send(res, 200, { title: chat.title || '', messages: msgs });
    }
    return send(res, 404, { error: 'not found' });
  }

  // host: 0.0.0.0 (every network of this PC); tests use 127.0.0.1 (COMEDY_PHONE_HOST), so no firewall question pops up.
  async function start(wantPort = 7780, host = process.env.COMEDY_PHONE_HOST || '0.0.0.0') {
    if (server) return status();
    // The next port when one is taken. A port Windows keeps for itself (EACCES) sits in a block of about a hundred of them, so
    // the search goes on behind that block.
    for (let k = 0, want = wantPort; k < 20 && !server; k++) {
      const s = http.createServer((req, res) => { handle(req, res).catch(() => { try { send(res, 500, { error: 'error' }); } catch { /* gone */ } }); });
      s.headersTimeout = 10000; s.requestTimeout = 120000; // (a message with pictures over a slow Wi-Fi)
      s.on('upgrade', (req, socket, head) => { try { alerts.upgrade(req, socket, head, { find: byChannel, waiting }); } catch { socket.destroy(); } });
      const bad = await new Promise((resolve) => { s.once('error', (e) => resolve(e.code || 'error')); s.listen(want, host, () => resolve('')); });
      if (!bad) { server = s; port = want; } else want += bad === 'EACCES' ? 100 : 1;
    }
    if (!server) throw new Error('No free port for the phone page.');
    return status();
  }
  async function stop() { for (const d of devices) if (alerts.connected(d.id)) { d.lastSeen = now(); savedAt.delete(d.id); } if (server && devices.length) saveDevices(); const s = server; server = null; port = 0; pairing = null; alerts.closeAll(); if (s) await new Promise((r) => s.close(() => r())); return status(); }

  return { start, stop, status, newPairing, removeDevice, renameDevice, addAsk, getAsk, removeAsk, answer, handle, get port() { return port; } };
}

// The page behind the QR code for Comedy Chat. A camera opens web addresses only, so the way into the app is a button here.
function chatPage({ t, lang, nonce }) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>Comedy Chat</title><style nonce="${nonce}">body{margin:0;background:#1f1f1f;color:#ececec;font:16px/1.45 system-ui,Roboto,sans-serif;padding:24px}h1{font-size:20px}h1 b{color:#ed2553}a{display:block;text-align:center;background:#ed2553;color:#fff;font-weight:600;text-decoration:none;border-radius:12px;padding:14px;margin:20px 0}p{color:#a0a0a0;font-size:14px}</style></head><body><h1><b>comedy</b> chat</h1><p>${esc(t('This connects Comedy Chat on this phone to your PC, so it can use the models there.'))}</p><a id="go" href="#">${esc(t('Open Comedy Chat'))}</a><p>${esc(t('Nothing happens? Open Comedy Chat yourself, go to Settings → Your PC, and enter the 6-digit code.'))}</p><script nonce="${nonce}">document.getElementById('go').href='comedychat://pair?u='+encodeURIComponent(location.origin)+'&s='+encodeURIComponent(location.hash.slice(1));</script></body></html>`;
}
// The phone's page: its words in the app's language, no outside files, dark like the app.
function phonePage({ t, lang, nonce }) {
  const W = { title: t('Comedy Harness on Your Phone'), pairHead: t('Pair This Phone'), pairHelp: t('Enter the 6-digit code shown in Comedy Harness (Settings → Permissions → Approve from Your Phone).'), code: t('Code'), pair: t('Pair'),
    name: t('A Name for This Phone'), paired: t('Paired. This phone can answer the AI’s requests while it is on the same network as your PC.'), none: t('Nothing is waiting for your OK.'),
    allow: t('Allow'), deny: t('Deny'), read: t('Read the Chat'), hide: t('Hide the Chat'), allowed: t('Allowed'), denied: t('Denied'), lost: t('This phone isn’t paired anymore: pair it again in Comedy Harness.'), offline: t('Comedy Harness can’t be reached. Is the PC on and on the same network?'),
    you: t('You'), ai: t('AI'), forget: t('Forget This Pairing'),
    alHead: t('Get a notification when the AI needs your OK'), alWhy: t('A browser can’t show notifications from your home network, so a free app does it: ntfy (open source, no account). They come straight from your PC, with Allow and Deny on them.'),
    al1: t('1. Install ntfy, open it once and let it send notifications.'), al2: t('2. Come back to this page and connect it to your PC.'), alGo: t('Connect ntfy'),
    alOn: t('Notifications are on: ntfy is connected to your PC.'), alTest: t('Send a Test Notification'), alSent: t('Sent. Look at your phone’s notifications.'),
    alOff: t('ntfy isn’t connected right now, so no notifications come. Open the ntfy app, or connect it again if your PC’s address has changed.'),
    alIos: t('On iPhone and iPad, ntfy can’t get notifications straight from your PC. Keep this page open to see the requests.') };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(W.title)}</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#1f1f1f;color:#ececec;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:16px;padding-bottom:40px}
h1{font-size:18px;margin:4px 0 14px}h1 b{color:#ed2553}.card{background:#2a2a2a;border:1px solid #3a3a3a;border-radius:12px;padding:14px;margin:0 0 12px}
.muted{color:#a0a0a0;font-size:14px}.chat{font-size:13px;color:#a0a0a0;margin-bottom:4px}.what{white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,Consolas,monospace;font-size:13px;background:#1f1f1f;border-radius:8px;padding:8px;margin:8px 0}
.row{display:flex;gap:8px;margin-top:10px}button{flex:1;font:inherit;font-weight:600;border-radius:10px;border:1px solid #3a3a3a;background:#333;color:#ececec;padding:12px}button.go,a.btn.go{background:#ed2553;border-color:#ed2553;color:#fff}a.btn{flex:1;font-weight:600;border-radius:10px;border:1px solid #3a3a3a;background:#333;color:#ececec;padding:12px;text-align:center;text-decoration:none}
input{width:100%;font:inherit;font-size:22px;letter-spacing:6px;text-align:center;background:#1f1f1f;color:#ececec;border:1px solid #3a3a3a;border-radius:10px;padding:10px;margin:8px 0}input.name{font-size:16px;letter-spacing:0;text-align:left}
.msg{margin:6px 0;font-size:14px}.msg b{color:#ed2553}.err{color:#ff5a6a;font-size:14px;min-height:20px}.link{background:none;border:0;color:#a0a0a0;text-decoration:underline;padding:8px 0;font-weight:400}
</style></head><body><h1><b>comedy</b> harness</h1><div id="app"></div>
<script nonce="${nonce}">
const W=${JSON.stringify(W).replace(/</g, '\\u003c')};
const $=(s)=>document.querySelector(s);const app=$('#app');
const esc=(s)=>String(s).replace(/[&<>"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let token=localStorage.getItem('comedyPhone')||'';const secret=(location.hash||'').slice(1);
const call=async(p,o={})=>{const r=await fetch(p,{...o,headers:{'content-type':'application/json',...(token?{'x-comedy-phone':token}:{})}});const j=await r.json().catch(()=>({}));if(r.status===401){token='';localStorage.removeItem('comedyPhone');pairView(W.lost);throw new Error('lost');}if(!r.ok)throw new Error(j.error||r.status);return j;};
function pairView(msg=''){app.innerHTML='<div class="card"><b>'+esc(W.pairHead)+'</b><p class="muted">'+esc(W.pairHelp)+'</p><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" aria-label="'+esc(W.code)+'"><input id="name" class="name" maxlength="60" placeholder="'+esc(W.name)+'"><div class="err" id="err">'+esc(msg)+'</div><div class="row"><button class="go" id="pair">'+esc(W.pair)+'</button></div></div>';
$('#pair').onclick=()=>pair({code:$('#code').value});if(secret&&!msg)pair({secret});}
async function pair(b){try{const j=await call('/p/pair',{method:'POST',body:JSON.stringify({...b,name:($('#name')&&$('#name').value)||'',platform:navigator.platform||''})});token=j.token;localStorage.setItem('comedyPhone',token);history.replaceState(null,'',location.pathname);home(W.paired);}catch(e){if(e.message!=='lost'){const el=$('#err');if(el)el.textContent=e.message;}}}
function home(msg=''){app.innerHTML=(msg?'<p class="muted">'+esc(msg)+'</p>':'')+'<div id="asks"></div><div id="alerts"></div><button class="link" id="forget">'+esc(W.forget)+'</button>';$('#forget').onclick=async()=>{clearInterval(timer);await call('/p/forget',{method:'POST',body:'{}'}).catch(()=>{});token='';localStorage.removeItem('comedyPhone');pairView();};lastKey='';lastAl='';loop();}
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);let lastAl='';
function drawAlerts(a){const box=$('#alerts');if(!box||!a)return;const key=[a.on,a.before,a.link].join('|');if(key===lastAl)return;lastAl=key;
if(ios){box.innerHTML='<p class="muted">'+esc(W.alIos)+'</p>';return;}
if(a.on){box.innerHTML='<div class="card"><div class="muted">'+esc(W.alOn)+'</div><div class="row"><button id="altest">'+esc(W.alTest)+'</button></div></div>';$('#altest').onclick=async(e)=>{const j=await call('/p/test',{method:'POST',body:'{}'}).catch(()=>null);if(j&&j.ok)e.target.textContent=W.alSent;else{lastAl='';draw();}};return;}
box.innerHTML='<div class="card"><b>'+esc(W.alHead)+'</b><p class="muted">'+esc(a.before?W.alOff:W.alWhy)+'</p><div class="muted">'+esc(W.al1)+'</div><div class="row"><a class="btn" target="_blank" rel="noopener noreferrer" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy">Google Play</a><a class="btn" target="_blank" rel="noopener noreferrer" href="https://f-droid.org/packages/io.heckel.ntfy/">F-Droid</a></div><p class="muted">'+esc(W.al2)+'</p><div class="row"><a class="btn go" href="'+esc(a.link)+'">'+esc(W.alGo)+'</a></div></div>';}
const open=new Set();let lastKey='';
async function draw(){let j;try{j=await call('/p/asks');}catch(e){if(e.message!=='lost'){const el=$('#asks');if(el)el.innerHTML='<p class="err">'+esc(W.offline)+'</p>';}return;}
drawAlerts(j.alerts);const box=$('#asks');if(!box)return;const key=j.asks.map((a)=>a.id).join('|')+'#'+[...open].join(',');if(key===lastKey&&box.childElementCount){open.forEach(readChat);return;}lastKey=key;if(!j.asks.length){box.innerHTML='<p class="muted">'+esc(W.none)+'</p>';return;}
box.innerHTML=j.asks.map((a)=>'<div class="card" data-id="'+esc(a.id)+'"><div class="chat">'+esc(a.chatTitle)+'</div><b>'+esc(a.tool)+'</b><div class="what">'+esc(a.summary)+'</div><div class="row"><button data-d="deny">'+esc(W.deny)+'</button><button class="go" data-d="once">'+esc(W.allow)+'</button></div><button class="link" data-read="'+esc(a.sessionId)+'">'+esc(open.has(a.sessionId)?W.hide:W.read)+'</button><div class="log" id="log-'+esc(a.sessionId)+'"></div></div>').join('');
box.querySelectorAll('[data-d]').forEach((b)=>b.onclick=async()=>{const id=b.closest('[data-id]').dataset.id;b.disabled=true;try{await call('/p/asks/'+encodeURIComponent(id),{method:'POST',body:JSON.stringify({decision:b.dataset.d})});b.closest('.card').innerHTML='<p class="muted">'+esc(b.dataset.d==='once'?W.allowed:W.denied)+'</p>';}catch(e){b.disabled=false;}});
box.querySelectorAll('[data-read]').forEach((b)=>{const id=b.dataset.read;if(open.has(id))readChat(id);b.onclick=()=>{if(open.has(id))open.delete(id);else open.add(id);draw();};});}
async function readChat(id){try{const j=await call('/p/chat/'+id);const el=document.getElementById('log-'+id);if(el)el.innerHTML=j.messages.map((m)=>'<div class="msg"><b>'+esc(m.role==='user'?W.you:W.ai)+':</b> '+esc(m.text)+'</div>').join('');}catch(e){}}
let timer=null;function loop(){draw();clearInterval(timer);timer=setInterval(draw,2500);}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token)draw();});
if(token)home();else pairView();
</script></body></html>`;
}
