// The controls of other apps on Linux, through AT-SPI: the service screen readers use, spoken to over D-Bus
// (lib/computer/dbus.js) with nothing to install. The session bus says where the accessibility bus is; every app on it
// describes its windows as a tree of objects, and this file reads the tree of the window in front. The answers have the
// fields of the Windows helper (lib/computer/controls.cs).
//
// Where things are: on X11 an app knows its place on the screen. On Wayland it does not, so its controls come without
// one (nowhere: true) and are pressed and focused through AT-SPI itself, not with the mouse.
//
// Written from the AT-SPI2 interfaces; this project has no Linux desktop to try it on yet.
import { connectBus } from './dbus.js';
import { saysWell } from './lists.js';

const ROOT = { app: 'org.a11y.atspi.Registry', path: '/org/a11y/atspi/accessible/root' };
const OBJECT = 'org.a11y.atspi.Accessible'; const PLACE = 'org.a11y.atspi.Component'; const TEXT = 'org.a11y.atspi.Text';
const PROPS = 'org.freedesktop.DBus.Properties';
const MOST = 3000; // objects read at most
const LIMIT_MS = 5000; // and how long that may take
const FRESH_MS = 300; // a second question right after the first gets the same reading

const TYPES = {
  'push button': 'Button', button: 'Button', 'toggle button': 'Button', 'push button menu': 'Button', 'check box': 'CheckBox', switch: 'CheckBox', 'radio button': 'RadioButton',
  entry: 'Edit', 'password text': 'Edit', 'date editor': 'Edit', editbar: 'Edit', terminal: 'Edit', 'combo box': 'ComboBox', 'spin button': 'Spinner', slider: 'Slider', link: 'Hyperlink',
  menu: 'MenuItem', 'menu item': 'MenuItem', 'check menu item': 'MenuItem', 'radio menu item': 'MenuItem', 'page tab': 'TabItem', 'list item': 'ListItem', 'tree item': 'TreeItem', 'table cell': 'DataItem', icon: 'ListItem',
  label: 'Text', static: 'Text', heading: 'Text', paragraph: 'Text', caption: 'Text', 'status bar': 'Text', 'document web': 'Document', 'document frame': 'Document', 'document text': 'Document', frame: 'Window', window: 'Window', dialog: 'Window', alert: 'Window',
};
const USABLE = new Set(['Button', 'CheckBox', 'RadioButton', 'Edit', 'ComboBox', 'Spinner', 'Slider', 'Hyperlink', 'MenuItem', 'TabItem', 'ListItem', 'TreeItem', 'DataItem']);
const CHECKS = new Set(['check box', 'switch', 'toggle button', 'radio button', 'check menu item', 'radio menu item']);
// States, by their place in the two 32-bit numbers an object answers with (AtspiStateType).
const S = { active: 1, checked: 4, defunct: 6, editable: 7, enabled: 8, expandable: 9, expanded: 10, focused: 12, selected: 23, sensitive: 24, showing: 25, mixed: 32, readonly: 43 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// What there is to use at a point: the smallest control under it, or the nearest one within `near` pixels (off_by).
export function atPoint(items, x, y, near = 0) {
  let best = null; let least = near + 0.5; let size = Infinity;
  for (const e of items) {
    if (e.usable === false || e.offscreen || !(e.width > 1 && e.height > 1)) continue;
    const dx = Math.max(e.x - x, 0, x - (e.x + e.width - 1)); const dy = Math.max(e.y - y, 0, y - (e.y + e.height - 1)); const d = Math.hypot(dx, dy);
    if (d === 0 ? e.width * e.height < size : size === Infinity && d < least) { best = e; least = d; if (d === 0) size = e.width * e.height; }
  }
  return best ? { ...best, ...(least > 0 ? { off_by: Math.ceil(least) } : {}) } : null;
}

// The native functions for generic.js, or null when this desktop has no accessibility bus. placed: apps know where they
// are on the screen (X11). connect: how a bus is reached (the check passes its own).
export async function openControls({ address, placed = true, connect = connectBus } = {}) {
  const session = await connect({ address });
  const service = { destination: 'org.a11y.Bus', path: '/org/a11y/bus', timeoutMs: 3000 };
  // Qt and Chromium apps describe themselves only while this is on. It is put back when computer use ends.
  const status = (member, signature, more = []) => session.call({ ...service, interface: PROPS, member, signature, body: ['org.a11y.Status', 'IsEnabled', ...more] });
  let bus; let wasOff = false;
  try {
    wasOff = (await status('Get', 'ss').catch(() => null))?.body?.[0] === false;
    if (wasOff) await status('Set', 'ssv', [['b', true]]).catch(() => { wasOff = false; });
    bus = await connect({ address: (await session.call({ ...service, interface: 'org.a11y.Bus', member: 'GetAddress' })).body[0] });
  } catch (e) { session.close(); throw e; }

  const refs = new Map(); const numbers = new Map(); let next = 1;
  const refOf = (n) => { const k = `${n.app}${n.path}`; if (!numbers.has(k)) { numbers.set(k, next); refs.set(next++, n); } return numbers.get(k); };
  const forget = () => { refs.clear(); numbers.clear(); next = 1; };
  const nodeOf = (ref) => { const n = refs.get(Number(ref)); if (!n) throw new Error(`Element ref ${ref} not found: list them again with elements or find.`); return n; };
  const ask = async (n, iface, member, signature = '', body = []) => (await bus.call({ destination: n.app, path: n.path, interface: iface, member, signature, body, timeoutMs: 1500 })).body[0];
  const prop = (n, iface, name) => ask(n, PROPS, 'Get', 'ss', [iface, name]);
  const kidsOf = async (n) => ((await ask(n, OBJECT, 'GetChildren').catch(() => null)) || []).map(([app, path]) => ({ app, path })).filter((k) => !k.path.endsWith('/null'));

  // One object as it is now. gone: the app took it away.
  async function look(n) {
    const [role, words, name, help, place] = await Promise.all([ask(n, OBJECT, 'GetRoleName').catch(() => null), ask(n, OBJECT, 'GetState').catch(() => null), prop(n, OBJECT, 'Name').catch(() => ''), prop(n, OBJECT, 'Description').catch(() => ''), ask(n, PLACE, 'GetExtents', 'u', [0]).catch(() => null)]);
    const is = (bit) => !!(((words?.[bit >> 5] ?? 0) >>> (bit & 31)) & 1);
    if (role == null || !words || is(S.defunct)) return { gone: true, is };
    const password = role === 'password text'; const writes = is(S.editable) && !is(S.readonly);
    const type = role === 'text' ? (writes ? 'Edit' : 'Text') : (Object.hasOwn(TYPES, role) ? TYPES[role] : role.replace(/(^|[ -])\w/g, (c) => c.trim().toUpperCase()));
    const [x, y, width, height] = place || [0, 0, 0, 0];
    const e = { type, name: String(name || ''), x, y, width: Math.max(0, width), height: Math.max(0, height), enabled: is(S.enabled) || is(S.sensitive), offscreen: !is(S.showing), focused: is(S.focused), password };
    if (help) e.help = String(help);
    if (CHECKS.has(role) && (role !== 'toggle button' || is(S.checked))) e.toggle = is(S.mixed) ? 'mixed' : is(S.checked) ? 'on' : 'off';
    if (is(S.expandable)) e.expanded = is(S.expanded);
    if (is(S.selected)) e.selected = true;
    if (!placed) e.nowhere = true;
    if (!password && (type === 'Edit' || type === 'ComboBox')) { const t = await ask(n, TEXT, 'GetText', 'ii', [0, 300]).catch(() => null); if (t != null) e.value = String(t); }
    else if (type === 'Slider' || type === 'Spinner') { const v = await prop(n, 'org.a11y.atspi.Value', 'CurrentValue').catch(() => null); if (v != null) e.value = String(v); }
    return { ...e, is };
  }

  // The window in front: the one its app calls active.
  async function frontWindow() {
    const apps = await kidsOf(ROOT);
    const found = await Promise.all(apps.map(async (app) => {
      for (const w of await kidsOf(app)) { const e = await look(w); if (!e.gone && e.is(S.active)) return { node: w, app, e }; }
      return null;
    }));
    return found.find(Boolean) || null;
  }

  // Every object of the window in front, in the order one reads it. A part that is not showing is not opened, unless
  // everything is asked for.
  let last = null;
  async function read(everything = false) {
    if (last && last.everything === everything && Date.now() - last.at < FRESH_MS) return last;
    const front = await frontWindow();
    const out = { everything, at: Date.now(), front, items: [], more: false, cut: false };
    if (!front) return out;
    const top = { ...front.e, node: front.node, kids: [] }; let level = [top]; let count = 1; const t0 = Date.now();
    while (level.length) {
      if (count > MOST || Date.now() - t0 > LIMIT_MS) { out.cut = true; break; }
      const nextLevel = [];
      await Promise.all(level.map(async (up) => {
        const kids = await kidsOf(up.node); count += kids.length;
        up.kids = (await Promise.all(kids.map(async (node) => ({ ...(await look(node)), node, up, kids: [] })))).filter((k) => !k.gone);
        for (const k of up.kids) if (k.offscreen && !everything) out.more = true; else nextLevel.push(k);
      }));
      level = nextLevel;
    }
    const flat = (e) => { for (const k of e.kids) { out.items.push(k); flat(k); } };
    flat(top);
    // A box without a name is called what the text before it says.
    out.items.forEach((e, i) => { if (USABLE.has(e.type) && !e.name && !e.help) { const b = out.items[i - 1]; if (b?.type === 'Text' && b.name) e.name = b.name; } });
    out.at = Date.now();
    last = out;
    return out;
  }
  const clean = ({ node, up, kids, is, gone, ...e }, ref = true) => ({ ...(ref ? { ref: refOf(node) } : {}), ...e });
  // The words on a control belong to it.
  const inside = (e) => { for (let u = e.up; u; u = u.up) if (USABLE.has(u.type)) return u.name.includes(e.name); return false; };
  const windowInfo = (r) => (r.front ? { title: r.front.e.name, width: r.front.e.width, height: r.front.e.height } : null);

  return {
    async elementTree(a = {}) {
      if (a.fresh) forget();
      const r = await read(); const only = a.interactive_only !== false; const max = Math.max(1, Math.min(2000, Number(a.max) || 300)); const elements = [];
      for (const e of r.items) {
        if (e.offscreen) continue;
        const control = USABLE.has(e.type); const text = !control && a.texts && e.type === 'Text' && e.name && !inside(e);
        if (only && !control && !text) continue;
        if (elements.length >= max) { r.cut = true; break; }
        elements.push(text ? { ...clean(e, false), usable: false } : clean(e));
      }
      return { window: windowInfo(r), elements, truncated: r.cut, more: r.more };
    },
    async find(a = {}) {
      if (a.fresh) forget();
      const type = String(a.type || '').toLowerCase();
      const hits = (r) => r.items.map((e) => ({ e, score: Math.max(saysWell(e.name, a.text), saysWell(e.help, a.text) - 12, saysWell(e.value, a.text) - 25) + (USABLE.has(e.type) ? 8 : 0) })).filter((m) => m.score > 8 && (!type || m.e.type.toLowerCase() === type) && !(m.e.type === 'Text' && inside(m.e)));
      let found = hits(await read()).filter((m) => !m.e.offscreen); let where = 'front';
      if (!found.length) { found = hits(await read(true)); if (found.length) where = 'out of view'; }
      return { elements: found.sort((p, q) => q.score - p.score).slice(0, Number(a.max) || 20).map((m) => ({ ...clean(m.e), score: m.score })), where };
    },
    async elementBox(a) {
      const n = nodeOf(a.ref); let e = await look(n); let scrolled = false;
      if (e.gone) return { gone: true };
      if (e.offscreen && a.reveal) { scrolled = !!(await ask(n, PLACE, 'ScrollTo', 'u', [6]).catch(() => false)); await sleep(150); e = await look(n); if (e.gone) return { gone: true }; }
      const { is, ...element } = e;
      return { element: { ...element, ref: Number(a.ref) }, x: Math.round(e.x + e.width / 2), y: Math.round(e.y + e.height / 2), scrolled };
    },
    async elementAt(a) {
      if (!placed) return { element: null };
      if (a.fresh) forget();
      const e = atPoint((await read()).items.filter((x) => USABLE.has(x.type)), Number(a.x), Number(a.y), Number(a.near) || 0);
      return { element: e ? clean(e) : { type: 'Window', name: '', usable: false } };
    },
    async element(a) {
      const n = nodeOf(a.ref); const op = String(a.action || 'invoke'); last = null;
      if (op === 'focus') await ask(n, PLACE, 'GrabFocus');
      else if (op === 'scroll_into_view') await ask(n, PLACE, 'ScrollTo', 'u', [6]);
      else if (op === 'set_value') { if (!(await ask(n, 'org.a11y.atspi.EditableText', 'SetTextContents', 's', [String(a.value ?? '')]))) throw new Error('This control does not take a text.'); } else {
        const actions = ((await ask(n, 'org.a11y.atspi.Action', 'GetActions').catch(() => null)) || []).map(([name]) => String(name).toLowerCase());
        if (!actions.length) throw new Error('This control cannot be pressed.');
        const want = op === 'expand' || op === 'collapse' ? /expand|collapse|open/ : /click|press|activate|jump|toggle|select/;
        await ask(n, 'org.a11y.atspi.Action', 'DoAction', 'i', [Math.max(0, actions.findIndex((x) => want.test(x)))]);
      }
      await sleep(60);
      const { is, gone, ...element } = await look(n);
      return { element: gone ? null : { ...element, ref: Number(a.ref) } };
    },
    async focusedElement() { const e = (await read()).items.findLast((x) => x.focused); return { element: e ? clean(e, false) : null }; },
    // The window in front, for a desktop that has no window list (Wayland).
    async frontWindow() {
      const w = await frontWindow(); if (!w) return null;
      const pid = (await bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'GetConnectionUnixProcessID', signature: 's', body: [w.app.app], timeoutMs: 1500 }).catch(() => null))?.body?.[0] || 0;
      return { hwnd: refOf(w.node), title: w.e.name, className: '', process: String((await prop(w.app, OBJECT, 'Name').catch(() => '')) || ''), pid, x: 0, y: 0, width: w.e.width, height: w.e.height, visible: true, minimized: false, maximized: false, foreground: true, topmost: false, elevated: false, z: 0 };
    },
    async close() { if (wasOff) await status('Set', 'ssv', [['b', false]]).catch(() => {}); bus.close(); session.close(); },
  };
}
