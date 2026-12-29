// Notifications for "Approve from Your Phone" (lib/phone.js). A browser only allows notifications from a secure
// (https) page, and the phone's page is plain HTTP on the home network, so the page alone can never raise one. The
// free, open-source ntfy app (no account) can: it keeps a connection open to any server that speaks its small
// protocol. This file is that server's side, so a request goes straight from this PC to the phone over the Wi-Fi,
// with Allow and Deny on the notification itself. Nothing passes through ntfy.sh or anyone else's server.
//
// What the app asks for, on the same port as the phone's page (<channel> is a paired phone's own secret name):
//   GET /<channel>/json?since=…          a connection that stays open, one JSON message per line
//   GET /<channel>/json?poll=1&since=…   what is waiting now, then it ends (the app's check in the background)
//   GET /<channel>/ws?since=…            the same over a WebSocket (the app offers to switch to it)
//   GET /<channel>/auth                  may this channel be read?
//   POST /p/do/<key>                     a button on a notification: the key works for one request, until it is answered
// The app joins several channels of one address with commas. Messages it already has (same id) it ignores, so a new
// connection simply gets everything still waiting.
//
// Taking one away is two messages: message_clear closes the pop-up, and message_delete, a moment later, takes it out
// of the app's own list, where its buttons would otherwise stay. Not at once: after a button worked, the app saves the
// message again, and that would bring it back.
//
// Android only: on iPhone the ntfy app gets its notifications through ntfy.sh and Apple, not from a PC.
import crypto from 'node:crypto';

const CHANNEL = /^comedy-[A-Za-z0-9_-]{43}$/;
const id12 = () => crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// A phone's channel comes from its key, so this PC keeps no copy of it: only its hash, like the key's own.
export const channelOf = (token) => `comedy-${crypto.createHash('sha256').update(`alerts:${token}`).digest('base64url')}`;
export const channelHash = (channel) => sha(channel);

export function createPhoneAlerts({ t = (s) => s, now = () => Date.now(), keepaliveMs = 45000, deleteMs = 2000 } = {}) {
  const live = new Map(); // device id -> Set of open connections { channel, base, write, end }
  const sent = new Map(); // ask id -> Map(device id -> { msg, key })
  const keys = new Map(); // button key -> { askId, deviceId }
  const done = new Map(); // button key -> { decision, deviceId, at }: pressed again, the same button just works
  const timers = new Set();
  const missed = new Map(); // device id -> [message ids to take away once it is back]
  const at = () => Math.floor(now() / 1000);

  const connected = (deviceId) => (live.get(deviceId)?.size || 0) > 0;
  const baseOf = (req) => { const h = String(req.headers.host || ''); return /^[A-Za-z0-9.:[\]-]{1,255}$/.test(h) ? `http://${h}` : ''; };

  // One request as the app's message. The same request keeps its id and keys for a phone, however often it connects.
  function messageFor(ask, deviceId, channel, base) {
    let per = sent.get(ask.id); if (!per) sent.set(ask.id, per = new Map());
    let m = per.get(deviceId);
    if (!m) { m = { msg: id12(), key: crypto.randomBytes(24).toString('base64url') }; per.set(deviceId, m); keys.set(m.key, { askId: ask.id, deviceId }); }
    const button = (decision, label) => ({ id: decision, action: 'http', label, clear: true, url: `${base}/p/do/${m.key}`, method: 'POST', body: JSON.stringify({ decision }) });
    return { id: m.msg, sequence_id: m.msg, time: Math.floor(ask.at / 1000), event: 'message', topic: channel, title: t('Comedy Harness needs your OK'), message: [ask.chatTitle, `${ask.tool}: ${ask.short ?? ask.summary}`].filter(Boolean).join('\n'), priority: 4, click: `${base}/p`, actions: [button('once', t('Allow')), button('deny', t('Deny'))] };
  }
  const clearFor = (msg, channel, event = 'message_clear') => ({ id: id12(), sequence_id: msg, time: at(), event, topic: channel });
  const missedOne = (deviceId, msg) => missed.set(deviceId, [...(missed.get(deviceId) || []), msg].slice(-50));
  const tell = (deviceId, make) => { let n = 0; for (const c of live.get(deviceId) || []) if (c.write(make(c))) n++; return n; };

  // A new request: to every phone that listens now. The others get it when they connect.
  function push(ask) { for (const deviceId of live.keys()) tell(deviceId, (c) => messageFor(ask, deviceId, c.channel, c.base)); }
  // Answered, here or on a phone, or its turn ended: the notification goes away everywhere and its buttons stop working.
  // decision: what a phone answered, so that pressing the same again isn't an error.
  function clear(askId, decision = '') {
    const per = sent.get(askId); if (!per) return;
    sent.delete(askId);
    for (const [k, d] of done) if (now() - d.at > 2 * 60 * 60 * 1000) done.delete(k);
    for (const [deviceId, m] of per) {
      keys.delete(m.key);
      if (decision) done.set(m.key, { decision, deviceId, at: now() });
      if (!tell(deviceId, (c) => clearFor(m.msg, c.channel))) { missedOne(deviceId, m.msg); continue; }
      const timer = setTimeout(() => { timers.delete(timer); if (!tell(deviceId, (c) => clearFor(m.msg, c.channel, 'message_delete'))) missedOne(deviceId, m.msg); }, deleteMs);
      timer.unref?.(); timers.add(timer);
    }
  }
  const test = (deviceId) => tell(deviceId, (c) => ({ id: id12(), time: at(), event: 'message', topic: c.channel, title: t('Notifications work'), message: t('The AI’s requests come like this, with Allow and Deny.'), priority: 4, click: `${c.base}/p` })) > 0;
  const keyOf = (key) => keys.get(key) || null;
  const doneOf = (key) => done.get(key) || null;

  function attach(phones, base, names, waiting, conn) {
    const made = [];
    conn.write({ id: id12(), time: at(), event: 'open', topic: names });
    for (const { device, channel } of phones) {
      const c = { channel, base, write: conn.write, end: conn.end };
      let set = live.get(device.id); if (!set) live.set(device.id, set = new Set());
      set.add(c); made.push([device.id, c]);
      while (set.size > 4) { const old = set.values().next().value; set.delete(old); old.end(); } // (a phone that changed networks leaves old ones behind)
      for (const msg of missed.get(device.id) || []) { c.write(clearFor(msg, channel)); c.write(clearFor(msg, channel, 'message_delete')); }
      missed.delete(device.id);
      for (const a of waiting()) c.write(messageFor(a, device.id, channel, base));
    }
    // The app gives a silent connection up after 77 seconds.
    const beat = setInterval(() => conn.write({ id: id12(), time: at(), event: 'keepalive', topic: names }), keepaliveMs);
    beat.unref?.();
    return () => { clearInterval(beat); for (const [dev, c] of made) { const set = live.get(dev); set?.delete(c); if (set && !set.size) live.delete(dev); } };
  }

  // The channels in a request's path that belong to paired phones: [{ device, channel }].
  const phonesOf = (names, find) => names.split(',').slice(0, 20).filter((c) => CHANNEL.test(c)).map((channel) => ({ channel, device: find(channelHash(channel)) })).filter((x) => x.device);

  // GET /<channel>/json and /auth. find(hash) → the paired phone; waiting() → the requests without an answer.
  // False when the path is not one of these.
  function handle(req, res, url, { find, waiting }) {
    const m = url.pathname.match(/^\/([A-Za-z0-9_,-]{1,1100})\/(json|auth)$/);
    if (!m || req.method !== 'GET') return false;
    const phones = phonesOf(m[1], find); const base = baseOf(req);
    if (!phones.length || !base) { res.writeHead(403, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end('{"code":40301,"http":403,"error":"forbidden"}'); return true; }
    if (m[2] === 'auth') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end('{"success":true}'); return true; }
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    if (/^(1|true|yes)$/.test(url.searchParams.get('poll') || '')) {
      for (const { device, channel } of phones) for (const a of waiting()) res.write(`${JSON.stringify(messageFor(a, device.id, channel, base))}\n`);
      res.end(); return true;
    }
    req.socket.setKeepAlive?.(true, 30000); req.socket.setNoDelay?.(true);
    let gone = false;
    const detach = attach(phones, base, m[1], waiting, {
      write: (o) => { if (gone || res.writableEnded || res.destroyed) return false; res.write(`${JSON.stringify(o)}\n`); return true; },
      end: () => { try { res.destroy(); } catch { /* closed */ } },
    });
    const bye = () => { if (gone) return; gone = true; detach(); };
    res.on('close', bye); res.on('error', bye);
    return true;
  }

  // GET /<channel>/ws: just enough of a WebSocket server for the app (text out; ping and close in).
  function upgrade(req, socket, head, { find, waiting }) {
    socket.on('error', () => socket.destroy());
    let url;
    try { url = new URL(req.url, 'http://phone'); } catch { socket.destroy(); return; }
    const m = url.pathname.match(/^\/([A-Za-z0-9_,-]{1,1100})\/ws$/);
    const wsKey = String(req.headers['sec-websocket-key'] || ''); const base = baseOf(req);
    const phones = m ? phonesOf(m[1], find) : [];
    if (!phones.length || !wsKey || !base) { socket.end(`HTTP/1.1 ${m ? '403 Forbidden' : '404 Not Found'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); return; }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${wsKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    socket.setTimeout(0); socket.setKeepAlive(true, 30000); socket.setNoDelay(true);
    const frame = (op, data) => { const b = Buffer.from(data); const h = b.length < 126 ? Buffer.from([0x80 | op, b.length]) : b.length < 65536 ? Buffer.from([0x80 | op, 126, b.length >> 8, b.length & 255]) : null; if (!h || socket.destroyed || !socket.writable) return false; socket.write(Buffer.concat([h, b])); return true; };
    const detach = attach(phones, base, m[1], waiting, { write: (o) => frame(1, JSON.stringify(o)), end: () => { frame(8, Buffer.from([3, 232])); socket.destroy(); } });
    let buf = Buffer.alloc(0);
    const read = (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > 131072) { socket.destroy(); return; }
      for (;;) {
        if (buf.length < 2) return;
        const op = buf[0] & 15; let len = buf[1] & 127; let off = 2;
        if (!(buf[1] & 128) || len === 127) { socket.destroy(); return; } // (a client's frames are masked; the app sends nothing long)
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        if (buf.length < off + 4 + len) return;
        const mask = buf.subarray(off, off + 4); const data = Buffer.from(buf.subarray(off + 4, off + 4 + len)); for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
        buf = buf.subarray(off + 4 + len);
        if (op === 9) frame(10, data);
        else if (op === 8) { frame(8, data.subarray(0, 2)); socket.end(); return; }
      }
    };
    socket.on('data', read); socket.on('end', () => socket.destroy()); socket.on('close', detach); // (this kind of socket stays half open by itself)
    if (head?.length) read(head);
  }

  const drop = (deviceId) => { for (const c of [...(live.get(deviceId) || [])]) c.end(); live.delete(deviceId); missed.delete(deviceId); for (const per of sent.values()) { const m = per.get(deviceId); if (m) { keys.delete(m.key); per.delete(deviceId); } } };
  const closeAll = () => { for (const x of timers) clearTimeout(x); timers.clear(); for (const set of [...live.values()]) for (const c of [...set]) c.end(); live.clear(); };

  return { connected, push, clear, test, keyOf, doneOf, handle, upgrade, drop, closeAll };
}
