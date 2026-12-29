// The mode of a chat, Fast, the shape of pictures and videos, and the menus of the chips beside the message box. Moved out
// of public/app.js.
import { t as T } from '/i18n.js';
import { ratioInfo, RATIOS } from '/mediaratio.js';

export function createModes({
  $, activeModel, api, copyPlain, customModes, esc, hasCap, ic, modelFromRef, MODES, openCustomizationsModal, PERMS,
  popMenu, renderHeader, renderModelButton, state, toast, touch, wsKey,
}) {
  async function loadCustomModes(ws, { force = false } = {}) {
    const k = wsKey(ws || '');
    const hit = customModes.get(k);
    if (!force && hit && Date.now() - hit.at < 30000) return hit.list;
    const list = await api(`/api/modes?ws=${encodeURIComponent(ws || '')}`).then((r) => r.modes || []).catch(() => hit?.list || []);
    customModes.set(k, { at: Date.now(), list });
    return list;
  }

  function setMode(mode) {
    const s = state.current; if (!s) return;
    const builtIn = Object.hasOwn(MODES, mode);
    const cm = builtIn ? null : customModes.get(wsKey(s.workspace || ''))?.list.find((m) => m.name === mode);
    if (!builtIn && !cm) { toast(T('There is no mode called {0} here.', mode), true); return; }
    // A custom mode's preset becomes the chat's permission, unless you chose one for this chat yourself.
    if (cm?.preset && Object.hasOwn(PERMS, cm.preset) && (!s.permission || s.permissionByMode)) { s.permission = cm.preset; s.permissionByMode = true; }
    else if (!cm?.preset && s.permissionByMode) { delete s.permission; delete s.permissionByMode; }
    s.mode = mode; touch(s, false, true); renderHeader();
    const m = activeModel();
    if (mode !== 'chat' && m && !hasCap(m, 'tools')) toast(`${m.name} has no tool support, so it will just chat. Pick a model with the “tools” badge for ${mode} mode.`);
  }

  // /fast: the fast model from Settings for this chat (again: the model before), or thinking off when there is none.
  function toggleFast(s) {
    const fast = state.settings.fastModel ? modelFromRef(state.settings.fastModel) : null;
    if (fast) {
      if (s.fastFrom) { s.model = s.fastFrom.none ? null : s.fastFrom; delete s.fastFrom; toast(T('Fast Mode off: {0}', s.model?.name || activeModel()?.name || '')); }
      else { const prev = s.model || activeModel(); s.fastFrom = prev ? { provider: prev.provider, name: prev.name } : { none: true }; s.model = { provider: fast.provider, name: fast.name }; toast(T('Fast Mode on: {0}', fast.name)); }
    } else if (s.think === 'off' && s.fastThink) { s.think = s.fastThink; delete s.fastThink; toast(T('Fast Mode off')); }
    else { s.fastThink = s.think || 'on'; s.think = 'off'; toast(T('Fast Mode on: thinking off')); }
    touch(s); renderModelButton();
  }
  // The modes in the order a shortcut goes through them (your own modes are in the mode menu).
  function nextMode() {
    const s = state.current; if (!s) return;
    const order = Object.keys(MODES); const next = order[(order.indexOf(s.mode) + 1) % order.length];
    setMode(next); toast(T(MODES[next].label));
  }
  async function copyLastReply() {
    const m = [...(state.current?.messages || [])].reverse().find((x) => x.role === 'assistant' && String(x.content || '').trim());
    if (!m) { toast(T('No reply to copy yet')); return; }
    if (await copyPlain(m.content)) toast(T('Copied')); else toast(T('Couldn’t copy'), true);
  }

  // Per chat, from + → Picture and Video Shape, the chip beside + once one is picked, or /ratio. Default: the AI picks
  // the shape that fits each picture or video (an icon square, a car wide, a phone wallpaper tall); a picked one is
  // used for every picture and video in the chat, unless the user's message asks for another size or shape.
  const MEDIA_SHAPE_TOOLS = new Set(['create_image', 'create_video', 'create_3d']);
  // The shape drawn small in the 24-unit icon box: 18 units on its long side (a square 15, so it does not look bigger).
  function ratioIcon(id) {
    const r = ratioInfo(id); if (!r) return ic('sparkles');
    const a = r.w / r.h;
    const w = a === 1 ? 15 : a > 1 ? 18 : Math.round(18 * a); const h = a === 1 ? 15 : a > 1 ? Math.round(18 / a) : 18;
    return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="${(24 - w) / 2}" y="${(24 - h) / 2}" width="${w}" height="${h}" rx="2"/></svg>`;
  }
  function setRatio(s, id) {
    if (!s) return;
    const next = ratioInfo(id)?.id || '';
    if ((ratioInfo(s.mediaRatio)?.id || '') === next) return;
    if (next) s.mediaRatio = next; else delete s.mediaRatio;
    touch(s, false, true);
    renderRatioChip();
    toast(next ? T('Pictures and videos in this chat: {0}', `${next} · ${T(ratioInfo(next).name)}`) : T('Pictures and videos: the AI picks the shape'));
  }
  function openRatioMenu(anchor) {
    const s = state.current; if (!s || !anchor) return;
    const cur = ratioInfo(s.mediaRatio)?.id || '';
    const items = [{ key: '', icon: ic('sparkles'), label: T('Default'), desc: T('The AI picks the shape that fits each picture or video'), sel: !cur, nt: true }, { sep: true },
      ...RATIOS.map((r) => ({ key: r.id, icon: ratioIcon(r.id), label: `${r.id} · ${T(r.name)}`, desc: T(r.use), sel: cur === r.id, nt: true }))];
    popMenu(anchor, items, (it) => setRatio(s, it.key), { cls: 'ratio-pop' });
  }
  // The chip beside + (only once a shape is picked) and the value in the + menu.
  function renderRatioChip() {
    const r = ratioInfo(state.current?.mediaRatio);
    const val = $('#attach-ratio-val'); if (val) val.textContent = r ? r.id : T('Default');
    const chip = $('#ratio-chip'); if (!chip) return;
    chip.classList.toggle('hidden', !r);
    if (!r) return;
    chip.innerHTML = `${ratioIcon(r.id)}<span class="notranslate">${esc(r.id)}</span>`;
    chip.title = T('Pictures and videos in this chat: {0}', `${r.id} · ${T(r.name)}`);
    chip.setAttribute('aria-label', chip.title);
  }

  async function openModeMenu(anchor) {
    const s = state.current; if (!s) return;
    const custom = s.noFolder ? await loadCustomModes('') : await loadCustomModes(s.workspace);
    if (!anchor?.isConnected || state.current?.id !== s.id) return;
    const items = Object.entries(MODES).map(([key, v]) => ({ key, label: v.label, desc: v.desc, badge: v.badge, sel: s.mode === key }));
    if (custom.length) items.push({ sep: true }, ...custom.map((m) => ({ key: m.name, label: m.name, desc: m.description || '', badge: T('Custom'), sel: s.mode === m.name })));
    items.push({ sep: true }, { key: '', hint: true, label: T('Add Modes'), desc: T('A Markdown file in .comedy/modes (this project) or ~/.comedy/modes (every project).') });
    popMenu(anchor, items, (it) => (it.hint ? openCustomizationsModal('rules') : setMode(it.key)));
  }

  return {
    copyLastReply, loadCustomModes, MEDIA_SHAPE_TOOLS, nextMode, openModeMenu, openRatioMenu, renderRatioChip, setMode,
    setRatio, toggleFast,
  };
}
