// Approach after OpenCode's browser plugin (MIT).
// The browser's pure CDP logic: every function drives ONE page through a cdp object
// { send(method, params) -> Promise<result>, on(event, fn) -> off() }. No Electron and no Node imports, so the
// desktop engine (electron/browser.js), the headless engine (a later phase) and the unit tests all share it.

const clip = (s, n) => { const t = String(s ?? ''); return t.length <= n ? t : `${t.slice(0, n)}…`; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A capture can wait forever for a frame that never comes (an occluded or stalled renderer); bound it.
function deadline(promise, ms, msg) {
  let timer;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(msg)), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}
const excerpt = (name, limit) => name.length <= limit ? name : `${name.slice(0, limit)}… [+${name.length - limit} chars]`;

// The roles a model can act on. A node is interactive when it has a backend node and is editable, focusable, or
// one of these (OpenCode's control set).
const CONTROLS = /^(button|link|textbox|searchbox|combobox|listbox|checkbox|radio|option|switch|tab|menuitem|menuitemcheckbox|menuitemradio|slider|spinbutton|treeitem|scrollbar)$/;
const FLAG_KEYS = ['checked', 'disabled', 'expanded', 'selected', 'pressed', 'focused', 'invalid', 'required', 'readonly'];
const TRUE_ONLY_FLAGS = new Set(['invalid', 'required', 'readonly']);

function axFields(node) {
  const role = String(node.role?.value ?? 'node').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  const name = String(node.name?.value ?? '').replace(/\s+/g, ' ').trim();
  const props = new Map((node.properties ?? []).map((p) => [p.name, p.value?.value]));
  const editable = role === 'textbox' || role === 'searchbox' || !!props.get('editable');
  const interactive = !!node.backendDOMNodeId && role !== 'RootWebArea' && (editable || !!props.get('focusable') || CONTROLS.test(role));
  return { role, name, props, editable, interactive };
}

// A node that only wraps its children: ignored, generic/none/presentation with nothing of its own, or a text
// fragment. Its children move up one level instead of printing an empty line.
function isWrapper(node, f) {
  if (node.ignored) return true;
  if (f.role === 'InlineTextBox') return true;
  if (/^(generic|none|presentation)$/.test(f.role) && !f.name && !f.interactive && !node.value?.value && !node.description?.value && !f.props.size) return true;
  return false;
}

// All the StaticText under a node, for a paragraph whose own name is empty (Chrome puts the text in its children).
function staticText(node, index, out = [], depth = 0) {
  if (depth > 12 || out.join(' ').length > 600) return out;
  for (const id of node.childIds ?? []) {
    const child = index.get(id);
    if (!child) continue;
    const role = String(child.role?.value ?? '');
    if (role === 'StaticText' || role === 'InlineTextBox') {
      const t = String(child.name?.value ?? '').replace(/\s+/g, ' ').trim();
      if (t) out.push(t);
    } else if (!child.ignored) staticText(child, index, out, depth + 1);
  }
  return out;
}

// One Accessibility.getFullAXTree call, then a pure formatting pass in the contract's format:
//   - heading "Title" [level=1]
//   - paragraph: Some text.
//   - link "More" [ref=e1]
//   - textbox "Search" [ref=e2] value="cats"
// Refs (e1, e2, …) go only to interactive nodes, in tree order: ONE numbering for links, buttons and fields alike,
// so the legacy "[3]" target is simply the third ref. Returns { text, refs: Map(ref -> backendDOMNodeId) }.
export async function snapshot(cdp, { maxChars = 25000, header = '' } = {}) {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const walked = walkAx(nodes, maxChars);
  const text = (header ? `${header}\n` : '') + walked.text;
  return { text, refs: walked.refs };
}

// find: the same walk, keeping only the lines whose role, name, value or text matches the query (max 30). The refs
// map is the full one, so a ref found here can be acted on directly.
export async function find(cdp, { query, maxChars = 25000 } = {}) {
  const q = String(query ?? '').toLowerCase();
  if (!q) throw new Error('find needs a query.');
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const walked = walkAx(nodes, maxChars);
  const lines = walked.lines.filter((l) => l.toLowerCase().includes(q)).slice(0, 30);
  return { text: lines.join('\n') || `(nothing on the page matches "${query}")`, refs: walked.refs, matches: lines.length };
}

function walkAx(nodes, maxChars) {
  const index = new Map(nodes.map((n) => [n.nodeId, n]));
  const refs = new Map();
  const lines = [];
  let refN = 0;
  // Depth-first, in tree order. level grows only for printed nodes; wrappers and ignored nodes pass it through.
  const stack = [{ node: nodes[0], level: 0, parentName: '', inParagraph: false }];
  const seen = new Set();
  while (stack.length) {
    const { node, level, parentName, inParagraph } = stack.pop();
    if (!node || seen.has(node.nodeId)) continue;
    seen.add(node.nodeId);
    const f = axFields(node);
    const { role, name, props, editable, interactive } = f;
    const children = (node.childIds ?? []).map((id) => index.get(id)).filter(Boolean);
    const pushKids = (lvl, pName, inP) => { for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i], level: lvl, parentName: pName, inParagraph: inP }); };

    if (role === 'RootWebArea') { pushKids(0, name, false); continue; }
    if (isWrapper(node, f)) { pushKids(level, parentName, inParagraph); continue; }
    // A paragraph prints its whole text once; the StaticText inside it is not printed again (links still are).
    if (role === 'paragraph') {
      const text = name || staticText(node, index).join(' ');
      if (text) lines.push(`${'  '.repeat(Math.min(12, level))}- paragraph: ${clip(text, 300)}`);
      pushKids(level + 1, text, true);
      continue;
    }
    if (role === 'StaticText' || role === 'InlineTextBox') {
      if (!inParagraph && name && name !== parentName) lines.push(`${'  '.repeat(Math.min(12, level))}- text: ${clip(name, 300)}`);
      continue;
    }
    const named = !!name;
    if (!interactive && !named && role !== 'heading') { pushKids(level, parentName, inParagraph); continue; }

    let line = `${'  '.repeat(Math.min(12, level))}- ${role}`;
    if (role === 'heading') {
      line += ` ${JSON.stringify(excerpt(name, 160))}`;
      if (props.has('level')) line += ` [level=${props.get('level')}]`;
    } else {
      line += ` ${JSON.stringify(excerpt(name, interactive ? 300 : 160))}`;
    }
    if (interactive) {
      const ref = `e${++refN}`;
      refs.set(ref, node.backendDOMNodeId);
      line += ` [ref=${ref}]`;
      const value = node.value?.value;
      if (value !== undefined && String(value) !== '') line += ` value=${JSON.stringify(excerpt(String(value), 160))}`;
    }
    const flags = FLAG_KEYS.filter((k) => props.has(k) && !(TRUE_ONLY_FLAGS.has(k) && [false, 'false'].includes(props.get(k))))
      .map((k) => `${k}=${props.get(k)}`);
    if (flags.length) line += ` ${flags.join(' ')}`;
    lines.push(line);
    if (editable) continue; // a field's inner text nodes are not the page's content
    pushKids(level + 1, name, inParagraph);
  }
  let text = lines.join('\n');
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}\n… (snapshot cut at ${maxChars} characters; use find to look for something)`;
  return { text, refs, lines };
}

// A ref from the last snapshot -> its backendDOMNodeId. Refs live until the next snapshot or navigation; an old
// one fails closed instead of clicking whatever now sits at that number.
const SNAPSHOT_REF_RE = /^e\d+$/i;
export function resolveRef(refs, ref) {
  const key = String(ref ?? '').trim().replace(/^@/, '');
  const id = refs?.get(key);
  if (id === undefined) {
    if (!SNAPSHOT_REF_RE.test(key)) throw new Error(`"${ref}" is not a snapshot ref (refs look like e1, e2 from snapshot; pass a CSS selector or visible text as target).`);
    throw new Error(`Unknown element ref "${ref}": the page changed: take a new snapshot.`);
  }
  return id;
}

// Where an action lands: explicit x/y, a ref, or a legacy target ("[3]" = the third interactive ref of the last
// snapshot, a CSS selector, or visible text). If a model mistakenly puts a CSS selector or label into ref, fall
// through to selector/text lookup instead of lying that the page changed (T63). Returns { backendNodeId } or { x, y }.
export async function resolveTarget(cdp, args, refs) {
  if (args.x != null && args.y != null) return { x: Number(args.x), y: Number(args.y) };
  let refFallback = '';
  if (args.ref) {
    const key = String(args.ref).trim().replace(/^@/, '');
    if (refs?.has(key) || SNAPSHOT_REF_RE.test(key)) return { backendNodeId: resolveRef(refs, args.ref) };
    refFallback = String(args.ref).trim();
  }
  const target = String(args.target ?? args.selector ?? args.element ?? refFallback ?? '').trim();
  if (!target) throw new Error('This action needs ref, target, or x and y.');
  const num = target.match(/^\[?(\d+)\]?$/);
  if (num) {
    const keys = [...(refs?.keys() ?? [])];
    const key = keys[Number(num[1]) - 1];
    if (!key) throw new Error(`No element [${num[1]}] on the page: take a new snapshot (the numbers are its refs).`);
    return { backendNodeId: refs.get(key) };
  }
  // A CSS selector first, then visible text among the things a person could click or fill.
  const expression = `((t) => {
    try { const el = document.querySelector(t); if (el) return el; } catch {}
    const low = t.toLowerCase();
    for (const el of document.querySelectorAll('a, button, input, textarea, select, summary, label, [role], [onclick], [tabindex]')) {
      const txt = [el.innerText, el.value, el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.name, el.id, el.title]
        .map((v) => String(v || '').trim()).find(Boolean) || '';
      if (txt && txt.toLowerCase().includes(low)) return el;
    }
    return null;
  })(${JSON.stringify(target)})`;
  const { result } = await cdp.send('Runtime.evaluate', { expression, returnByValue: false });
  if (!result?.objectId) throw new Error(`Could not find an element matching "${target}".`);
  const { node } = await cdp.send('DOM.describeNode', { objectId: result.objectId });
  if (!node?.backendNodeId) throw new Error(`Could not find an element matching "${target}".`);
  return { backendNodeId: node.backendNodeId };
}

// The centre of an element in page CSS pixels: scroll it into view, read its content quads (or its box model),
// and take the middle. null when the element has no box (display:none, detached) — the caller falls back to JS.
export async function elementPoint(cdp, backendNodeId) {
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId }).catch(() => {});
  let quads = [];
  try { quads = (await cdp.send('DOM.getContentQuads', { backendNodeId })).quads ?? []; } catch { /* no quads */ }
  if (!quads.length) {
    try { quads = [(await cdp.send('DOM.getBoxModel', { backendNodeId })).model.content]; } catch { /* no box */ }
  }
  for (const q of quads) {
    if (!q || q.length !== 8) continue;
    const pts = [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]];
    let area = 0;
    for (let i = 0; i < 4; i++) { const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % 4]; area += x1 * y2 - x2 * y1; }
    if (Math.abs(area) < 1) continue;
    return { x: pts.reduce((s, p) => s + p[0], 0) / 4, y: pts.reduce((s, p) => s + p[1], 0) / 4 };
  }
  return null;
}

async function mouseClick(cdp, p, button, count) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  for (let n = 1; n <= count; n++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button, clickCount: n });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button, clickCount: n });
  }
}

// A real mouse click at the element's centre (hit-tested by the compositor, so overlays and pointer-events work).
// With no box, a JS click through DOM.resolveNode + Runtime.callFunctionOn is the fallback.
export async function click(cdp, args, refs) {
  const t = await resolveTarget(cdp, args, refs);
  const button = ['left', 'right', 'middle'].includes(args.button) ? args.button : 'left';
  const count = args.double ? 2 : 1;
  const p = t.x != null ? { x: t.x, y: t.y } : await elementPoint(cdp, t.backendNodeId);
  if (p) { await mouseClick(cdp, p, button, count); return { via: 'mouse', ...p }; }
  await jsClick(cdp, t.backendNodeId);
  return { via: 'js' };
}

async function jsClick(cdp, backendNodeId) {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId });
  await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: 'function() { this.scrollIntoView({ block: "center" }); this.click(); }',
    returnByValue: true,
  });
}

export async function hover(cdp, args, refs) {
  const t = await resolveTarget(cdp, args, refs);
  const p = t.x != null ? { x: t.x, y: t.y } : await elementPoint(cdp, t.backendNodeId);
  if (!p) throw new Error('That element has no visible box to hover over.');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  return p;
}

// ---------------------------------------------------------------- keyboard
const KEY_CODES = {
  Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46,
  ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39,
  PageUp: 33, PageDown: 34, Home: 36, End: 35, Space: 32,
  Insert: 45, Shift: 16, Control: 17, Alt: 18, Meta: 91, CapsLock: 20,
  '+': 187, '-': 189, '.': 190, '/': 191, ';': 186, '=': 187, ',': 188, '[': 219, ']': 221, '\\': 220, "'": 222, '`': 192,
};
const MODIFIER_BITS = { alt: 1, option: 1, control: 2, ctrl: 2, meta: 4, cmd: 4, command: 4, super: 4, shift: 8 };
const KEY_NAMES = new Set(['Enter', 'Tab', 'Escape', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Space', 'Insert', 'CapsLock', 'ContextMenu']);

// "Enter", "Control+A", "Shift+Tab", "a" -> the exact Input.dispatchKeyEvent params. Named keys need their character
// data too (Enter submits forms only with "\r"); Control/Meta chords never carry text (Control+A is a shortcut, not
// the letter a). keyUp carries no text.
export function keyParams(chord) {
  const raw = String(chord ?? '').trim();
  if (!raw) throw new Error('press needs a key.');
  let parts; let key;
  if (raw.endsWith('+') && raw !== '+') { parts = raw.slice(0, -1).split('+'); key = '+'; }
  else { parts = raw.split('+'); key = parts.pop(); }
  let modifiers = 0;
  for (const p of parts) {
    const bit = MODIFIER_BITS[p.toLowerCase()];
    if (bit === undefined) throw new Error(`Unknown modifier "${p}" in key "${chord}".`);
    modifiers |= bit;
  }
  const named = KEY_NAMES.has(key) ? key : [...KEY_NAMES].find((k) => k.toLowerCase() === key.toLowerCase());
  if (named) key = named;
  const fKey = /^F([1-9]|1[0-2])$/i.exec(key);
  if (fKey) key = `F${fKey[1]}`;
  // A Control/Meta chord is the physical (lowercase) key: Control+A sends key "a", not "A" (Shift keeps the case).
  if (key.length === 1 && (modifiers & 6) && !(modifiers & 8)) key = key.toLowerCase();
  const code = KEY_CODES[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : fKey ? 111 + Number(fKey[1]) : undefined);
  if (code === undefined) throw new Error(`Unknown key "${key}".`);
  const domCode = key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}`
    : key.length === 1 && /[0-9]/.test(key) ? `Digit${key}`
    : key === ' ' ? 'Space' : key;
  const text = key === 'Enter' ? '\r' : key === 'Space' ? ' ' : key.length === 1 ? key : undefined;
  const base = { key: key === 'Space' ? ' ' : key, code: domCode, windowsVirtualKeyCode: code, modifiers };
  return {
    keyDown: { type: 'keyDown', ...base, ...(text !== undefined && !(modifiers & 6) ? { text } : {}) },
    keyUp: { type: 'keyUp', ...base },
  };
}

// On a Mac the shortcuts for editing are the system's, not the page's: a Cmd+A sent to the browser selects nothing by itself. So
// typing into a field that had text in it added to that text instead of replacing it.
const MAC_EDITS = { a: 'selectAll', c: 'copy', v: 'paste', x: 'cut', z: 'undo', Z: 'redo' };
const macEdit = (k) => (globalThis.process?.platform === 'darwin' && (k.modifiers & 7) === 4 && MAC_EDITS[k.modifiers & 8 ? k.key.toUpperCase() : k.key]) || '';

export async function press(cdp, { key, value, text, ref, target, selector, element } = {}, refs) {
  if (ref || target || selector || element) {
    const t = await resolveTarget(cdp, { ref, target, selector, element }, refs);
    if (t.backendNodeId) await cdp.send('DOM.focus', { backendNodeId: t.backendNodeId });
  }
  const { keyDown, keyUp } = keyParams(key ?? value ?? text);
  const edit = macEdit(keyDown);
  await cdp.send('Input.dispatchKeyEvent', edit ? { ...keyDown, commands: [edit] } : keyDown);
  await cdp.send('Input.dispatchKeyEvent', keyUp);
  return keyDown;
}

// Typing that works with React-controlled inputs: focus, select all, delete, then Input.insertText (a real input
// event the framework sees), and Enter when submit. Setting .value directly is what the old browser did wrong.
export async function type(cdp, args, refs) {
  const t = await resolveTarget(cdp, args, refs);
  if (!t.backendNodeId) throw new Error('type needs an element (ref or target), not coordinates.');
  const text = String(args.text ?? args.value ?? '');
  await cdp.send('DOM.focus', { backendNodeId: t.backendNodeId });
  if (args.clear !== false) {
    const selectAll = globalThis.process?.platform === 'darwin' ? 'Meta+A' : 'Control+A';
    await press(cdp, { key: selectAll });
    await press(cdp, { key: 'Backspace' });
  }
  await cdp.send('Input.insertText', { text });
  if (args.submit) await press(cdp, { key: 'Enter' });
  return { text };
}

// A <select> option by value or label, firing the input+change events a real selection fires.
export async function select(cdp, args, refs) {
  const t = await resolveTarget(cdp, args, refs);
  if (!t.backendNodeId) throw new Error('select needs an element (ref or target).');
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: t.backendNodeId });
  const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: `function(value, label) {
      if (!(this instanceof HTMLSelectElement)) throw new Error('Target is not a <select> dropdown.');
      if (this.disabled) throw new Error('The dropdown is disabled.');
      const opts = [...this.options];
      let opt = value != null ? opts.find((o) => o.value === String(value) && !o.disabled) : null;
      if (!opt && label != null) { const low = String(label).trim().toLowerCase(); opt = opts.find((o) => o.text.trim().toLowerCase() === low && !o.disabled); }
      if (!opt) throw new Error('No option matches ' + JSON.stringify(value != null ? value : label) + '. Options: ' + opts.map((o) => o.value + ' (' + o.text.trim() + ')').join(', '));
      this.value = opt.value;
      this.dispatchEvent(new Event('input', { bubbles: true }));
      this.dispatchEvent(new Event('change', { bubbles: true }));
      return { value: opt.value, label: opt.text.trim() };
    }`,
    arguments: [{ value: args.value ?? null }, { value: args.label ?? null }],
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

// checkbox / radio / switch: click only when the state differs, then verify the page kept it.
export async function check(cdp, args, refs) {
  const t = await resolveTarget(cdp, args, refs);
  if (!t.backendNodeId) throw new Error('check needs an element (ref or target).');
  const wanted = args.checked !== false;
  const read = async () => {
    const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: t.backendNodeId });
    const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
      objectId: object.objectId,
      functionDeclaration: `function(wanted) {
        if (this instanceof HTMLInputElement && (this.type === 'checkbox' || this.type === 'radio')) {
          if (this.disabled) throw new Error('The control is disabled.');
          if (this.type === 'radio' && this.checked && !wanted) throw new Error('A selected radio cannot be cleared by clicking it. Select a different radio in its group instead.');
          return this.checked;
        }
        if (this.getAttribute && (this.getAttribute('role') === 'switch' || this.hasAttribute('aria-checked'))) return this.getAttribute('aria-checked') === 'true';
        throw new Error('Target is not a checkbox, radio or switch.');
      }`,
      arguments: [{ value: wanted }],
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const before = await read();
  if (before !== wanted) {
    const p = await elementPoint(cdp, t.backendNodeId);
    if (p) await mouseClick(cdp, p, 'left', 1);
    else await jsClick(cdp, t.backendNodeId);
  }
  const after = await read();
  if (after !== wanted) throw new Error('The page did not keep the requested checked state. Take a new snapshot and look at the page before retrying.');
  return { checked: after };
}

// A wheel event at the viewport centre (down/up/left/right, one viewport by default), or a ref scrolled into view.
export async function scroll(cdp, args, refs) {
  if (args.ref || args.target || args.selector || args.element) {
    const t = await resolveTarget(cdp, args, refs);
    if (!t.backendNodeId) throw new Error('scroll with a ref needs an element.');
    await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: t.backendNodeId });
    return { scrolledTo: args.ref ?? args.target ?? args.selector ?? args.element };
  }
  const direction = ['down', 'up', 'left', 'right'].includes(args.direction) ? args.direction : 'down';
  const { cssVisualViewport } = await cdp.send('Page.getLayoutMetrics');
  const vw = cssVisualViewport.clientWidth, vh = cssVisualViewport.clientHeight;
  const amount = Number(args.amount) > 0 ? Number(args.amount) : (direction === 'left' || direction === 'right' ? vw : vh);
  const deltaX = direction === 'left' ? -amount : direction === 'right' ? amount : 0;
  const deltaY = direction === 'up' ? -amount : direction === 'down' ? amount : 0;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(vw / 2), y: Math.round(vh / 2), deltaX, deltaY });
  await sleep(150); // the compositor applies the scroll asynchronously; let it land before the next read
  return { direction, amount };
}

// ---------------------------------------------------------------- waiting
// Poll a condition until it holds or the timeout passes. A busy renderer cannot hold one check past the deadline:
// each check races the remaining time (OpenCode's waitFor).
export async function waitForCondition(check, timeoutMs = 10000, signal) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    if (signal?.aborted) throw new Error('Browser operation was cancelled.');
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    let timer;
    const expired = new Promise((r) => { timer = setTimeout(() => r(false), remaining); });
    const ok = await Promise.race([Promise.resolve(check()).catch(() => false), expired]).finally(() => clearTimeout(timer));
    if (ok) return true;
    await sleep(Math.min(100, Math.max(10, deadline - Date.now())));
  }
}

// wait: text appears, a selector exists, or a plain delay. A timeout is a result (met:false), not an exception.
export async function waitFor(cdp, { text, selector, ms, timeout_ms = 10000 } = {}, signal) {
  const timeout = Math.min(Math.max(Number(timeout_ms) || 10000, 100), 30000);
  if (ms != null) {
    const delay = Math.min(Math.max(Number(ms) || 0, 0), 30000);
    if (signal?.aborted) throw new Error('Browser operation was cancelled.');
    await new Promise((resolve, reject) => {
      const onAbort = () => { clearTimeout(timer); reject(new Error('Browser operation was cancelled.')); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, delay);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    return { met: true, waited: delay };
  }
  if (text != null) {
    const expression = `document.body?.innerText.includes(${JSON.stringify(String(text))}) ?? false`;
    const met = await waitForCondition(async () => {
      const { result } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
      return !!result?.value;
    }, timeout, signal);
    return { met, text: String(text) };
  }
  if (selector) {
    const expression = `!!document.querySelector(${JSON.stringify(String(selector))})`;
    const met = await waitForCondition(async () => {
      const { result } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
      return !!result?.value;
    }, timeout, signal);
    return { met, selector: String(selector) };
  }
  throw new Error('wait needs text, selector or ms.');
}

// The short settle after an action: the page fired load, or no new network request for ~500 ms, at most 8 s.
export async function settle(cdp, { maxMs = 8000, quietMs = 500 } = {}, signal) {
  let lastActivity = Date.now();
  let loaded = false;
  const offs = [
    cdp.on('Page.loadEventFired', () => { loaded = true; }),
    cdp.on('Network.requestWillBeSent', () => { lastActivity = Date.now(); }),
  ];
  const deadline = Date.now() + maxMs;
  try {
    while (Date.now() < deadline) {
      if (signal?.aborted) return;
      if (loaded || Date.now() - lastActivity >= quietMs) return;
      await sleep(50);
    }
  } finally { for (const off of offs) off(); }
}

// ---------------------------------------------------------------- the size the AI sees a page at
// Always the same one, whatever the pane on screen measures: with the page laid out at the pane's width, opening the
// Browser tab turned it into its narrow layout under the AI's hands (other elements, other places to click). Scroll
// bars are left out, so a picture is exactly this many pixels and its x and y are the page's own.
export const AI_VIEW = { width: 1280, height: 820 };
// Where a page of that size goes in the pane: as large as fits, never enlarged, centred, from the top, on whole pixels.
export function fitView(view, bounds) {
  if (!view || !bounds) return { ...(bounds || {}), scale: 1 };
  const scale = Math.min(1, bounds.width / view.width, bounds.height / view.height);
  const width = Math.max(1, Math.round(view.width * scale)); const height = Math.max(1, Math.round(view.height * scale));
  return { x: Math.round((bounds.x || 0) + (bounds.width - width) / 2), y: bounds.y || 0, width, height, scale };
}
// The user's zoom in the Browser tab: the page is laid out for a window that much smaller (or larger) and drawn that
// much larger, which is what a browser's own zoom does. The tab keeps it to itself: the AI's pages, other tabs of the
// same site and the page's own code don't notice, and it goes back to 100% when the AI works in the tab.
export const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export const zoomStep = (now, step) => {
  const z = Number(now) || 1; const d = Number(step) || 0;
  if (!d) return 1;
  return (d > 0 ? ZOOMS.find((x) => x > z + 0.001) : ZOOMS.findLast((x) => x < z - 0.001)) || (d > 0 ? ZOOMS.at(-1) : ZOOMS[0]);
};
export const zoomOf = (args, now) => (args.level != null ? Math.min(ZOOMS.at(-1), Math.max(ZOOMS[0], Number(args.level) || 1)) : zoomStep(now, args.step));
// own: the size chosen for the page (or null: its pane's, bounds). The scroll bars of a page with no size of its own stay.
export function zoomView(own, zoom, bounds) {
  const z = Number(zoom) || 1; const b = own || bounds;
  if (z === 1 || !b) return own;
  return { ...(own || { bars: true }), width: Math.max(1, Math.round(b.width / z)), height: Math.max(1, Math.round(b.height / z)) };
}
// Find on the page, for the browser the app drives without showing it (the desktop app has Electron's own): counts
// the words in the page's text and selects the next place they are, going round at the end.
export async function findText(cdp, { text, back = false, fresh = false, at = 0 } = {}) {
  const want = String(text || '').slice(0, 200);
  const count = !want ? 0 : await evaluate(cdp, { js: `(() => {
    const want = ${JSON.stringify(want)}; const low = (s) => s.replace(/\\s+/g, ' ').toLowerCase();
    const all = low(document.body ? document.body.innerText : ''); const w = low(want);
    let n = 0; for (let i = all.indexOf(w); w && i >= 0; i = all.indexOf(w, i + w.length)) n++;
    if (${!!fresh}) getSelection().removeAllRanges();
    return n && window.find(want, false, ${!!back}, true, false, true, false) ? n : 0;
  })()` });
  return { count: Number(count) || 0, at: !count ? 0 : fresh || !at ? (back ? count : 1) : ((at - 1 + (back ? -1 : 1) + count) % count) + 1 };
}
export const findStop = (cdp) => evaluate(cdp, { js: 'getSelection().removeAllRanges(); true' });
// Lays the page out at the view's size (null: at its window's again), drawn at scale.
export async function setView(cdp, view, scale = 1) {
  if (!view) await cdp.send('Emulation.clearDeviceMetricsOverride');
  else await cdp.send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.mobile ? 2 : view.dpr || 0, mobile: !!view.mobile, ...(scale === 1 ? {} : { scale }) });
  await cdp.send('Emulation.setScrollbarsHidden', { hidden: !!view && !view.bars }).catch(() => {});
}

// ---------------------------------------------------------------- reading the page
// JPEG, at most maxWidth (1280) pixels wide. full captures the whole page via Page.getLayoutMetrics. The clip is in
// the page's own coordinates, so a scrolled page is photographed from where it is scrolled to: from 0 the part above
// the window came out empty (a blank area over the page, as tall as the scroll).
// view: the size the page is laid out at (setView). A scroll bar drawn before it was hidden is not in clientWidth.
// sharp: how much larger than its own pixels a page is drawn (the user's zoom), so its picture is as sharp.
export async function screenshot(cdp, { full = false, maxWidth = 1280, quality = 70, view = null, sharp = 1 } = {}) {
  const layout = await cdp.send('Page.getLayoutMetrics');
  const vp = layout.cssVisualViewport;
  const bounds = full ? layout.cssContentSize : view && !view.mobile && vp.clientWidth <= view.width && view.width - vp.clientWidth < 24 ? { width: view.width, height: view.height } : { width: vp.clientWidth, height: vp.clientHeight };
  if (!(bounds.width > 0) || !(bounds.height > 0)) throw new Error('The page has no visible area to photograph.');
  let scale = Math.min(sharp, maxWidth / bounds.width);
  // Bound the bitmap (16 MP) and the compositor's longest edge, like OpenCode's captureScale.
  while (bounds.width * scale * bounds.height * scale > 16000000 || Math.max(bounds.width * scale, bounds.height * scale) > 16384) scale *= 0.8;
  const { data } = await deadline(cdp.send('Page.captureScreenshot', {
    format: 'jpeg', quality, fromSurface: true, captureBeyondViewport: !!full,
    clip: { x: full ? 0 : vp.pageX || 0, y: full ? 0 : vp.pageY || 0, width: bounds.width, height: bounds.height, scale },
  }), full ? 15000 : 5000, 'The page could not be photographed in time (it may still be drawing).');
  return `data:image/jpeg;base64,${data}`;
}

// A close look at part of the page: region [x0, y0, x1, y1] in the pixels of a plain screenshot (the viewport, as
// it is scrolled now), photographed sharper (up to 4x, at most 1600 pixels wide), so small text, icons and colours
// read clearly. Returns { shot, region, scale }.
export async function zoom(cdp, { region, scale = 0, quality = 85 } = {}) {
  const r = (Array.isArray(region) ? region : String(region ?? '').split(/[\s,;]+/).filter(Boolean)).map(Number);
  if (r.length !== 4 || r.some((v) => !Number.isFinite(v))) throw new Error('zoom needs region: [x0, y0, x1, y1] in the pixels of a screenshot of the page.');
  const layout = await cdp.send('Page.getLayoutMetrics');
  const vp = layout.cssVisualViewport;
  const W = vp.clientWidth; const H = vp.clientHeight;
  let [x0, y0, x1, y1] = r;
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  x0 = Math.max(0, Math.min(W, x0)); x1 = Math.max(0, Math.min(W, x1));
  y0 = Math.max(0, Math.min(H, y0)); y1 = Math.max(0, Math.min(H, y1));
  const w = x1 - x0; const h = y1 - y0;
  if (w < 4 || h < 4) throw new Error(`That region is outside the page or too small: the page is ${Math.round(W)}×${Math.round(H)} pixels.`);
  let s = Number(scale) > 0 ? Math.min(4, Number(scale)) : Math.min(4, Math.max(1, 1600 / w));
  while (w * s * h * s > 16000000 || Math.max(w * s, h * s) > 16384) s *= 0.8;
  // The clip is in page coordinates: the viewport's scroll offset is added, so the region is what a screenshot showed.
  const { data } = await deadline(cdp.send('Page.captureScreenshot', {
    format: 'jpeg', quality, fromSurface: true,
    clip: { x: x0 + (vp.pageX || 0), y: y0 + (vp.pageY || 0), width: w, height: h, scale: s },
  }), 8000, 'The page could not be photographed in time (it may still be drawing).');
  return { shot: `data:image/jpeg;base64,${data}`, region: [x0, y0, x1, y1].map((v) => Math.round(v)), scale: Math.round(s * 100) / 100 };
}

// A held-down mouse drag (sliders, drag-and-drop, drawing, resizing): from a ref or x/y to to_ref or to_x/to_y, in
// small steps so the page sees the movement.
export async function drag(cdp, args, refs) {
  const at = async (ref, x, y, what) => {
    if (ref) {
      const t = await resolveTarget(cdp, { ref }, refs);
      const p = t.x != null ? t : await elementPoint(cdp, t.backendNodeId);
      if (!p) throw new Error(`The element ${ref} has no visible box to drag ${what}.`);
      return p;
    }
    if (x != null && y != null && Number.isFinite(Number(x)) && Number.isFinite(Number(y))) return { x: Number(x), y: Number(y) };
    return null;
  };
  const from = (await at(args.ref, args.x, args.y, 'from')) ?? ((args.target || args.selector || args.element) ? await (async () => { const t = await resolveTarget(cdp, { target: args.target, selector: args.selector, element: args.element }, refs); return t.x != null ? t : elementPoint(cdp, t.backendNodeId); })() : null);
  const to = await at(args.to_ref, args.to_x, args.to_y, 'to');
  if (!from) throw new Error('drag needs where to start: ref, target, or x and y.');
  if (!to) throw new Error('drag needs where to end: to_ref, or to_x and to_y.');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
  const steps = Math.max(4, Math.min(24, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 25)));
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, button: 'left', buttons: 1 });
    await sleep(16);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
  return { from: { x: Math.round(from.x), y: Math.round(from.y) }, to: { x: Math.round(to.x), y: Math.round(to.y) } };
}

// Page sizes by name for resize (what a phone, a tablet or a desktop sees): width, height and whether it is a
// touch phone. desktop puts the window's own size back.
export const VIEWPORT_PRESETS = { mobile: { width: 375, height: 812, mobile: true }, tablet: { width: 768, height: 1024, mobile: true }, desktop: { reset: true } };
export function resizeArgs(args = {}) {
  const p = VIEWPORT_PRESETS[String(args.preset || '').toLowerCase()];
  return p ? { ...args, ...p } : args;
}

// The page's main text: its longest <article> or <main> when that has real text, otherwise the page without its
// menus, header, footer and sidebars (the old browser's MAIN_TEXT_JS).
const MAIN_TEXT_JS = `(() => {
  const pick = [...document.querySelectorAll('article, main, [role="main"]')].sort((a, b) => (b.innerText || '').length - (a.innerText || '').length)[0];
  if (pick && (pick.innerText || '').trim().length > 200) return pick.innerText.trim().slice(0, 200000);
  let t = document.body?.innerText || '';
  for (const e of document.querySelectorAll('nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]')) { const x = (e.innerText || '').trim(); if (x) t = t.replace(x, ''); }
  return t.replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 200000);
})()`;

export async function extract(cdp, { selector } = {}) {
  const expression = selector
    ? `(() => { const el = document.querySelector(${JSON.stringify(String(selector))}); return el ? (el.innerText || '') : ''; })()`
    : MAIN_TEXT_JS;
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return String(result?.value ?? '');
}

export async function evaluate(cdp, { js } = {}) {
  const expression = String(js ?? '').trim();
  if (!expression) throw new Error('evaluate needs js.');
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, timeout: 10000 });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result?.value;
}

// ---------------------------------------------------------------- dialogs
// alert/confirm/prompt block the renderer. Track them from Page.javascriptDialogOpening; the dialog op answers with
// Page.handleJavaScriptDialog. The engine skips snapshots while one is open (the renderer cannot answer them).
export function trackDialogs(cdp) {
  let current = null;
  const offs = [
    cdp.on('Page.javascriptDialogOpening', (p) => { current = { type: p.type, message: p.message ?? '', defaultPrompt: p.defaultPrompt ?? '' }; }),
    cdp.on('Page.javascriptDialogClosed', () => { current = null; }),
  ];
  return {
    get: () => current,
    clear: () => { current = null; },
    async answer({ accept = true, text } = {}) {
      if (!current) throw new Error('No JavaScript dialog is open on this tab.');
      const dialog = current;
      await cdp.send('Page.handleJavaScriptDialog', { accept: !!accept, ...(text != null ? { promptText: String(text) } : {}) });
      current = null;
      return dialog;
    },
    dispose() { for (const off of offs) off(); },
  };
}

// ---------------------------------------------------------------- pages that do not open (both engines)
// The browser's user agent without Electron's and the app's own words in it ("comedy-harness/1.2 … Electron/45"):
// some sites refuse such a browser or show it an empty page, while the same Chromium opens them as Chrome.
// Electron writes the app's name without its spaces ("ComedyHarness/1.0.0", seen in the desktop app), so both forms
// go, and any other name/version left between "(KHTML, like Gecko)" and "Chrome/" too.
export function cleanUserAgent(ua, appName = '') {
  let s = String(ua || '').replace(/\sElectron\/\S+/g, '');
  for (const n of new Set([String(appName || ''), String(appName || '').replace(/\s+/g, '')])) {
    if (n) s = s.replace(new RegExp(`\\s${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\/\\S+`, 'gi'), '');
  }
  s = s.replace(/(\(KHTML, like Gecko\))\s+(?!Chrome\/)[^\s()]+\/\S+(?=\s+Chrome\/)/, '$1');
  return s.replace(/\s+/g, ' ').trim();
}
// Why a page did not open, for the pane and the AI (Chromium's net error codes). null: not a failure worth showing
// (-3: a load the page or the user stopped, or one Comedy Harness refused).
export function loadFailure(code, desc, url) {
  const c = Number(code);
  if (!c || c === -3) return null;
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const kind = c <= -200 && c > -300 ? 'cert' // certificate errors: often a provider's block page answering instead
    : [-105, -137, -800].includes(c) ? 'notfound'
      : c === -106 ? 'offline'
        : [-102, -109].includes(c) ? 'refused'
          : [-7, -118].includes(c) ? 'timeout'
            : 'other';
  return { code: c, error: String(desc || `ERR ${c}`), kind, host, url: String(url || '') };
}
// For the AI: what a failed load's error means, in a few words.
export const failureHint = (msg) => (/ERR_CERT_|ERR_SSL_/.test(String(msg)) ? ' (The site\'s certificate did not match: the network may be blocking this site and answering with another address. Say so to the user; do not retry it again and again.)'
  : /ERR_NAME_NOT_RESOLVED|ERR_NAME_RESOLUTION_FAILED/.test(String(msg)) ? ' (No such address could be found: check the spelling.)'
    : /ERR_CONNECTION_REFUSED/.test(String(msg)) ? ' (Nothing answers at that address: on this PC, start the server first.)'
      : /ERR_INTERNET_DISCONNECTED/.test(String(msg)) ? ' (This PC is offline.)' : '');
// The same failure from a DevTools error text ("net::ERR_CERT_COMMON_NAME_INVALID"), for the headless engine.
export const NET_ERRORS = { ERR_NAME_NOT_RESOLVED: -105, ERR_NAME_RESOLUTION_FAILED: -137, ERR_INTERNET_DISCONNECTED: -106, ERR_CONNECTION_REFUSED: -102, ERR_ADDRESS_UNREACHABLE: -109, ERR_TIMED_OUT: -7, ERR_CONNECTION_TIMED_OUT: -118, ERR_ABORTED: -3, ERR_CERT_COMMON_NAME_INVALID: -200, ERR_CERT_DATE_INVALID: -201, ERR_CERT_AUTHORITY_INVALID: -202 };
export function failureFromText(text, url) {
  const m = /ERR_[A-Z_]+/.exec(String(text || ''));
  if (!m) return null;
  const code = NET_ERRORS[m[0]] ?? (/^ERR_(CERT|SSL)_/.test(m[0]) ? -299 : -2);
  return loadFailure(code, m[0], url);
}
// Secure DNS for the headless browser's throwaway profile (the desktop engine sets it with configureHostResolver,
// electron/browser.js): Chrome and Edge read it from the profile's Local State, so no flag, policy or registry change.
export const SECURE_DNS = ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query'];
export const secureDnsLocalState = (servers = SECURE_DNS) => ({ dns_over_https: { mode: 'secure', templates: servers.join(' ') } });
