// Mods: small scripts of yours (~/.comedy/mods/<name>.js or <name>/mod.js) or a plugin's (its mods/ folder) that
// react to what the app does. Each runs in a Web Worker of its own, served with a policy that allows no network and
// no app API (server.js MOD_PRELUDE), so a mod only sees the events below and can only:
//   comedy.toast(text)              a short message
//   comedy.status(text)             a line under the message box ('' clears it)
//   comedy.pane(html, { title })    a pane beside the chat (Mods tab), shown on its own page with no network either
//   comedy.note(text)               a note the AI gets with its next step
//   comedy.command(name, description, fn)
//                                   a slash command: fn({ args, chat }) answers a prompt to send (a string), or
//                                   { reply } to show without asking the AI
//   comedy.store.get(k) / set(k, v) a small store of its own, kept between runs
//   await comedy.chat()             the current chat: { id, title, workspace, mode, model }
// Events (comedy.on(event, fn)): turn:start, turn:end, tool:before (answer { block: "why" } to stop the call),
// tool:start, tool:end, message (what you sent), usage, compact.
//
// Example ~/.comedy/mods/counter.js:
//   let calls = 0;
//   comedy.on('tool:end', () => comedy.status(`${++calls} tool calls`));
//   comedy.on('tool:before', ({ call }) => (call.name === 'run_command' && /rm -rf/.test(call.args.command) ? { block: 'no rm -rf' } : undefined));

const clip = (v, n = 4000) => { try { const s = JSON.stringify(v); return s.length > n ? JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'string' && x.length > 400 ? `${x.slice(0, 400)}…` : x))) : v; } catch { return null; } };
export const chatView = (s) => (s ? { id: s.id, title: s.title || '', workspace: s.workspace || '', mode: s.mode || '', model: s.model ? `${s.model.provider}:${s.model.name}` : '' } : null);
export const callView = (tc) => (tc ? { id: tc.id, name: tc.name, args: clip(tc.args || {}) } : null);

export function createMods({ api, onToast, onStatus, onPane, onNote, onCommand, chatInfo, onError }) {
  const workers = new Map(); // mod name -> { w, seq, pending }
  let startSeq = 0;
  const stop = () => {
    startSeq++;
    for (const x of workers.values()) {
      for (const p of x.pending.values()) { clearTimeout(p.t); p.resolve([]); }
      x.pending.clear();
      x.w.terminate();
    }
    workers.clear();
  };
  async function start() {
    stop();
    const seq = startSeq;
    let list = [];
    try { list = (await api('/api/mods')).mods || []; } catch { return []; }
    if (seq !== startSeq) return list;
    for (const m of list.filter((x) => x.enabled)) {
      let w;
      try { w = new Worker(`/mods/${encodeURIComponent(m.name)}/worker.js`); } catch (e) { onError?.(m.name, e.message); continue; }
      const x = { w, seq: 0, pending: new Map() };
      w.onmessage = (e) => {
        const d = e.data || {};
        if (d.type === 'done') { const p = x.pending.get(d.id); x.pending.delete(d.id); if (p) { clearTimeout(p.t); p.resolve(Array.isArray(d.results) ? d.results : []); } }
        else if (d.type === 'toast') onToast?.(m.name, String(d.text || ''));
        else if (d.type === 'status') onStatus?.(m.name, String(d.text || ''));
        else if (d.type === 'pane') onPane?.(m.name, String(d.title || m.name), String(d.html || ''));
        else if (d.type === 'note') onNote?.(m.name, String(d.text || ''));
        else if (d.type === 'command' && /^[\w-]{1,40}$/.test(d.name)) onCommand?.(m.name, d.name, String(d.description || ''));
        else if (d.type === 'store') api('/api/mods/storage', { method: 'POST', body: JSON.stringify({ name: m.name, data: d.data }) }).catch(() => {});
        else if (d.type === 'chat') w.postMessage({ type: 'answer', id: d.id, value: chatInfo?.() || null });
        else if (d.type === 'error') onError?.(m.name, String(d.text || ''));
      };
      w.onerror = (e) => { e.preventDefault?.(); onError?.(m.name, e.message || 'the mod failed to load'); };
      workers.set(m.name, x);
    }
    return list;
  }
  // Send an event to every mod (or one: only). wait: how long to wait for answers (ms); 0 waits for nothing.
  function emit(event, data, { wait = 0, only = '' } = {}) {
    const answers = [];
    for (const [name, x] of workers) {
      if (only && name !== only) continue;
      const id = ++x.seq;
      try { x.w.postMessage({ type: 'event', event, data: clip(data, 20000), id }); } catch { continue; }
      if (wait) answers.push(new Promise((resolve) => {
        const t = setTimeout(() => { if (x.pending.delete(id)) resolve([]); }, wait);
        x.pending.set(id, { t, resolve: (r) => resolve(r.map((v) => ({ mod: name, value: v }))) });
      }));
    }
    return wait ? Promise.all(answers).then((a) => a.flat()) : Promise.resolve([]);
  }
  return { start, stop, emit, get count() { return workers.size; } };
}
