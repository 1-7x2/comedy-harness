// The Tools window: every tool the model has in this chat, by where it comes from, ready or loaded when needed, and the
// ones it can't use here with the reason (the list itself: public/toolsview.js). It opens from the project panel in the
// Tasks tab, below Where This Chat Runs, and with /tools.
import { many, num, t as T, tl as Tl } from '/i18n.js';
import { isVirtualModel } from '/lib/router.js';
import { TOOL_HINTS } from '/findtool.js';
import { toolSources, toolTotal, toolsHtml } from '/toolsview.js';
import { moreList } from '/morelist.js';
import { cursorLater } from '/bykeys.js';
import { windowTurn } from './windowturn.js';
import { onPhone, phoneOff } from './phone.js';

export function createToolsWindow({
  $, MODES, TOOL_DEFS, activeModel, closeModal, ensureMcp, esc, heldTools, makeSession, mcpServersOf, modelInfo, openModal, physicalModelFor,
  physicalModels, renderAuxPane, state, toolCatalog, toolItems, toolsFor, toolsKnown, toolsOff,
}) {
  const opened = new Set(['built-in']);
  function toolsNow() {
    const s = state.current || makeSession({}); const model = modelInfo(s.model) || activeModel(); if (!model) return { sources: [], model: null, s };
    const m = isVirtualModel(model) ? physicalModelFor(s) || physicalModels()[0] || model : model;
    const all = toolCatalog(s, m, null, false, false); const held = heldTools(s, all); const loaded = new Set(toolsFor(s, m, null, false, false).map((t) => t.function.name));
    const servers = s.mode === 'chat' ? [] : mcpServersOf(s).filter((x) => !(x.toolDefs || []).length).map((x) => ({ name: x.name, plugin: x.plugin, state: x.state, error: x.error }));
    const about = Object.fromEntries(Object.entries(TOOL_DEFS).map(([n, d]) => [n, { description: d.description, hint: TOOL_HINTS[n] || '' }]));
    return { s, model: m, sources: toolSources({ items: toolItems(s, m, all.filter((n) => !held.has(n)), loaded), off: phoneOff(toolsOff(s, m, all)), servers, about }) };
  }
  // How many there are, for the panel's row (and the sidebar's on a phone): once the servers' tools are read, since the number
  // without them would be wrong. That is not left to the chat's first turn or to this window: the row that is seen asks for it, and
  // show() draws it again. The panel is drawn often while a job runs, so the number is kept for a moment.
  let last = { key: '', at: 0, n: 0 }; const asked = new Map();
  async function readServers(s, show) {
    const ws = s.workspace || ''; if (Date.now() - (asked.get(ws) || 0) < 20000 || $('#side-panel')?.classList.contains('hidden')) return; asked.set(ws, Date.now());
    await ensureMcp(s).catch(() => {}); if (state.current !== s || !toolsKnown(s)) return; last.at = 0; show();
    if (mcpServersOf(s).some((x) => x.error === 'still starting')) setTimeout(() => { if (state.current === s) readServers(s, show); }, 21000); // (a slow one: its tools count, too)
  }
  function toolCount(show) {
    const s = state.current || makeSession({}); const m = modelInfo(s.model) || activeModel(); if (!m) return 0;
    if (!toolsKnown(s)) { if (show) readServers(s, show); return 0; }
    const key = [s.id, s.mode, s.workspace, m.provider, m.name].join('|');
    if (key !== last.key || Date.now() - last.at > 4000) last = { key, at: Date.now(), n: toolTotal(toolsNow().sources) };
    return last.n;
  }
  async function openTools(query = '') {
    const still = windowTurn();
    if (state.current && state.current.mode !== 'chat') await ensureMcp(state.current).catch(() => {});
    const { s, model, sources } = toolsNow();
    const off = sources.reduce((n, x) => n + x.parts.reduce((k, p) => k + p.tools.filter((t) => t.why).length, 0), 0);
    const search = esc(T('Search tools by name or by what they do'));
    if (!still()) return;
    openModal(`<h2>${esc(model ? T('Tools ({0})', num(toolTotal(sources))) : T('Tools'))}</h2>
    ${model ? `<p class="sub">${T('What {0} can use in this chat, in {1}. “Ready” tools go with every message; the others load by themselves when the AI needs them.', `<b class="notranslate">${esc(model.name)}</b>`, `<b>${esc(T(MODES[s.mode]?.label || s.mode))}</b>`)}${off ? ` ${esc(many(off, '1 more isn’t available here: it is gray, with the reason.', '{0} more aren’t available here: they are gray, with the reason.'))}` : ''}</p>
    <div class="field"><input type="text" id="tv-q" value="${esc(query)}" placeholder="${search}" aria-label="${search}" spellcheck="false"></div>
    <div class="cust-body" id="tv-list"></div>` : `<div class="aux-empty">${esc(T('No model available yet'))}</div>`}
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
      $('#modal').classList.add('wide');
      el.querySelector('[data-x=close]').onclick = closeModal;
      const list = $('#tv-list', el); if (!list) return;
      const q = $('#tv-q', el);
      const draw = () => { list.innerHTML = toolsHtml(sources, { esc, T, Tl, many, moreList, open: opened, query: q.value.trim() }); };
      q.oninput = draw;
      list.onclick = (e) => { const b = e.target.closest('[data-tv-open]'); if (!b || q.value.trim()) return; const id = b.dataset.tvOpen; if (opened.has(id)) opened.delete(id); else opened.add(id); draw(); };
      draw(); if (!onPhone()) cursorLater(() => q.focus(), 40); // (there the keyboard would come up over the list)
    });
    $('#modal').dataset.page = 'tools'; last.at = 0; renderAuxPane(); // (the row says the same number)
  }
  return { openTools, toolCount };
}
