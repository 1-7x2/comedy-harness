// The computer tool on Wayland (roadmap Later 1). Wayland does not let a program see the screen or move the pointer by
// itself: it asks the desktop's portal (xdg-desktop-portal, the same system pop-up a browser shows to share a
// screen), and the user approves. This uses three portals over the session bus (lib/computer/dbus.js):
//   Screenshot     a picture of the whole desktop (the region is cut from it)
//   RemoteDesktop  the pointer and the keys, in a session the user starts once (Allow in the system dialog); the
//                  approval is remembered with a restore token, so the next start asks no more (persist_mode 2)
//   ScreenCast     only to learn where each screen is (its streams' positions and sizes); no video is read
// There is no window list on Wayland and no way to read where the pointer is: this backend says so, and keeps the
// pointer's last position itself.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, crop, resize } from './imaging.js';
import { parseChord, x11Keysym, keyName } from './keys.js';

const DEST = 'org.freedesktop.portal.Desktop';
const OBJ = '/org/freedesktop/portal/desktop';
const BTN = { left: 0x110, right: 0x111, middle: 0x112 }; // evdev BTN_LEFT, BTN_RIGHT, BTN_MIDDLE
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createPortalNative(bus, { stateFile = '', approveMs = 5 * 60 * 1000, readFile = (p) => fs.readFileSync(p), removeFile = (p) => fs.rm(p, { force: true }, () => {}) } = {}) {
  const sender = bus.name.replace(/^:/, '').replace(/\./g, '_');
  let n = 0;
  const token = () => `comedy_${process.pid}_${++n}`;
  let session = null; // { handle, streams: [{ node, x, y, width, height }] }
  let pointer = null;

  // A portal request: the answer comes as a Response signal on the request's own object.
  async function ask(iface, member, signature, body, optIndex) {
    const t = token();
    const want = `${OBJ}/request/${sender}/${t}`;
    body[optIndex] = { ...(body[optIndex] || {}), handle_token: ['s', t] };
    let done; let fail;
    const got = new Promise((res, rej) => { done = res; fail = rej; });
    const paths = new Set([want]);
    const off = bus.onSignal((m) => {
      if (m.member !== 'Response' || !paths.has(m.path)) return;
      off();
      const [code, results] = m.body;
      if (code === 0) done(results || {}); else fail(new Error(code === 1 ? 'The request was cancelled in the system dialog.' : 'The desktop portal could not do that.'));
    });
    let tm;
    try {
      await bus.addMatch(`type='signal',interface='org.freedesktop.portal.Request',member='Response',path='${want}'`);
      const reply = await bus.call({ destination: DEST, path: OBJ, interface: `org.freedesktop.portal.${iface}`, member, signature, body });
      if (reply.body?.[0] && reply.body[0] !== want) { paths.add(reply.body[0]); await bus.addMatch(`type='signal',interface='org.freedesktop.portal.Request',member='Response',path='${reply.body[0]}'`); }
      const timeout = new Promise((_, rej) => { tm = setTimeout(() => rej(new Error('Nobody answered the system dialog.')), approveMs); tm.unref?.(); });
      return await Promise.race([got, timeout]);
    } finally { clearTimeout(tm); off(); }
  }
  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };
  const writeState = (s) => { if (!stateFile) return; try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(s)); } catch { /* not kept */ } };

  async function ensureSession() {
    if (session) return session;
    const created = await ask('RemoteDesktop', 'CreateSession', 'a{sv}', [{ session_handle_token: ['s', token()] }], 0);
    const handle = created.session_handle;
    if (!handle) throw new Error('The desktop portal did not start a session.');
    const saved = readState().restoreToken;
    await ask('RemoteDesktop', 'SelectDevices', 'oa{sv}', [handle, { types: ['u', 3], persist_mode: ['u', 2], ...(saved ? { restore_token: ['s', saved] } : {}) }], 1); // keyboard | pointer
    await ask('ScreenCast', 'SelectSources', 'oa{sv}', [handle, { types: ['u', 1], multiple: ['b', true] }], 1).catch(() => null); // monitors (for their positions)
    const started = await ask('RemoteDesktop', 'Start', 'osa{sv}', [handle, '', {}], 2);
    if (started.restore_token) writeState({ ...readState(), restoreToken: started.restore_token });
    const streams = (started.streams || []).map(([node, p]) => ({ node, x: p?.position?.[0] ?? 0, y: p?.position?.[1] ?? 0, width: p?.size?.[0] ?? 0, height: p?.size?.[1] ?? 0 }));
    session = { handle, streams };
    return session;
  }
  const call = (member, signature, body) => bus.call({ destination: DEST, path: OBJ, interface: 'org.freedesktop.portal.RemoteDesktop', member, signature, body });
  const streamAt = (x, y) => session.streams.find((s) => x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height) || session.streams[0];
  async function moveTo(x, y) {
    const s = await ensureSession();
    const st = streamAt(x, y);
    if (st) await call('NotifyPointerMotionAbsolute', 'oa{sv}udd', [s.handle, {}, st.node, x - st.x, y - st.y]);
    else if (pointer) await call('NotifyPointerMotion', 'oa{sv}dd', [s.handle, {}, x - pointer.x, y - pointer.y]);
    pointer = { x, y };
  }
  const button = async (b, down) => { const s = await ensureSession(); const code = Object.hasOwn(BTN, b) ? BTN[b] : BTN.left; await call('NotifyPointerButton', 'oa{sv}iu', [s.handle, {}, code, down ? 1 : 0]); };
  const keysym = async (sym, down) => { const s = await ensureSession(); await call('NotifyKeyboardKeysym', 'oa{sv}iu', [s.handle, {}, sym, down ? 1 : 0]); };
  async function glide(from, to, ms) {
    const steps = Math.max(1, Math.round((Number(ms) || 0) / 12));
    for (let i = 1; i <= steps; i++) { await moveTo(Math.round(from.x + ((to.x - from.x) * i) / steps), Math.round(from.y + ((to.y - from.y) * i) / steps)); if (steps > 1) await sleep(12); }
  }

  return {
    id: 'wayland-portal',
    flashes: true, // (up to 20 looks after every action made the screen flash)
    async screens() {
      const s = await ensureSession();
      if (s.streams.length) return s.streams.map((st, i) => ({ index: i, name: `Screen ${i + 1}`, primary: i === 0, x: st.x, y: st.y, width: st.width, height: st.height, workArea: { x: st.x, y: st.y, width: st.width, height: st.height }, scale: 1 }));
      const img = await this.desktop();
      return [{ index: 0, name: 'Screen 1', primary: true, x: 0, y: 0, width: img.width, height: img.height, workArea: { x: 0, y: 0, width: img.width, height: img.height }, scale: 1 }];
    },
    // The whole desktop, from the Screenshot portal (its file is read, then removed).
    async desktop() {
      const r = await ask('Screenshot', 'Screenshot', 'sa{sv}', ['', { interactive: ['b', false] }], 1);
      if (!r.uri) throw new Error('The screenshot portal gave no picture.');
      const file = fileURLToPath(r.uri);
      try { return decodePng(readFile(file)); } finally { removeFile(file); }
    },
    async grab(box) {
      const img = await this.desktop();
      const streams = session?.streams?.length ? session.streams : [{ x: 0, y: 0, width: img.width, height: img.height }];
      const minX = Math.min(...streams.map((s) => s.x)); const minY = Math.min(...streams.map((s) => s.y));
      const w = Math.max(...streams.map((s) => s.x + s.width)) - minX; const h = Math.max(...streams.map((s) => s.y + s.height)) - minY;
      const kx = img.width / Math.max(1, w); const ky = img.height / Math.max(1, h); // (a scaled desktop has more pixels than points)
      const part = crop(img, Math.round((box.x - minX) * kx), Math.round((box.y - minY) * ky), Math.max(1, Math.round(box.width * kx)), Math.max(1, Math.round(box.height * ky)));
      return kx === 1 && ky === 1 ? part : resize(part, Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height)));
    },
    async cursor() { if (!pointer) { const sc = (await this.screens())[0]; if (!sc) throw new Error('No display found.'); pointer = { x: Math.round(sc.x + sc.width / 2), y: Math.round(sc.y + sc.height / 2) }; } return { ...pointer }; },
    async mouse(a) {
      const action = String(a.action || '').toLowerCase();
      const btn = ['right', 'middle'].includes(a.button) ? a.button : 'left';
      const here = await this.cursor();
      const at = { x: a.x != null ? Math.round(Number(a.x)) : here.x, y: a.y != null ? Math.round(Number(a.y)) : here.y };
      const mods = (Array.isArray(a.modifiers) ? a.modifiers : String(a.modifiers || '').split(/[+, ]+/)).map(keyName).filter(Boolean);
      if (action === 'move') { await glide(here, at, a.duration_ms); return {}; }
      if (action === 'scroll') {
        await moveTo(at.x, at.y);
        const s = await ensureSession();
        await call('NotifyPointerAxisDiscrete', 'oa{sv}ui', [s.handle, {}, a.horizontal ? 1 : 0, Math.round(Number(a.amount) || 0)]);
        return {};
      }
      if (action === 'drag') {
        const to = { x: Math.round(Number(a.to_x ?? at.x)), y: Math.round(Number(a.to_y ?? at.y)) };
        await moveTo(at.x, at.y); await button(btn, true); await glide(at, to, a.duration_ms ?? 300); await button(btn, false);
        return {};
      }
      if (action === 'down' || action === 'up') { await moveTo(at.x, at.y); await button(btn, action === 'down'); return {}; }
      const clicks = action === 'double_click' ? 2 : action === 'triple_click' ? 3 : action === 'click' ? 1 : 0;
      if (!clicks) throw new Error(`Unknown mouse action ${a.action}`);
      await moveTo(at.x, at.y);
      for (const m of mods) await keysym(x11Keysym(m), true);
      for (let c = 0; c < clicks; c++) { await button(btn, true); await button(btn, false); }
      for (const m of [...mods].reverse()) await keysym(x11Keysym(m), false);
      return {};
    },
    async key(a) {
      const chords = (Array.isArray(a.keys) ? a.keys : [a.keys]).map((k) => String(k ?? '')).filter(Boolean);
      if (!chords.length) throw new Error('keys cannot be empty');
      const rep = Number(a.repeat); const repeat = Number.isFinite(rep) ? Math.min(1000, Math.max(1, Math.round(rep))) : 1; const hold = Math.max(0, Number(a.hold_ms) || 0);
      for (let r = 0; r < repeat; r++) for (const chord of chords) {
        const { mods, key } = parseChord(chord);
        for (const m of mods) await keysym(x11Keysym(m), true);
        const sym = x11Keysym(key);
        await keysym(sym, true); if (hold) await sleep(hold); await keysym(sym, false);
        for (const m of [...mods].reverse()) await keysym(x11Keysym(m), false);
      }
      return {};
    },
    async type(a) {
      const gap = Math.max(0, Number(a.delay_ms) || 0);
      for (const ch of String(a.text ?? '')) { const sym = ch === '\n' ? x11Keysym('enter') : ch === '\t' ? x11Keysym('tab') : x11Keysym(ch); await keysym(sym, true); await keysym(sym, false); if (gap) await sleep(gap); }
      return {};
    },
    // (no windows(), foreground() or window(): Wayland keeps other apps' windows to themselves)
    async close() {
      if (session) { try { await bus.call({ destination: DEST, path: session.handle, interface: 'org.freedesktop.portal.Session', member: 'Close' }); } catch { /* gone */ } }
      session = null;
      bus.close();
    },
  };
}
