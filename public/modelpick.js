// Picking a model where a setting or a form needs one: the same models as the model menu, in a list by provider.
// One model (a list), or several in order (the fallback models: a list per model, with + and ×). The value sits in a
// hidden field as "provider:model", comma-separated for several, as settings keep it.
import { inBrackets } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const refOf = (m) => (m?.name ? `${m.provider}:${m.name}` : '');
export const refsIn = (text) => String(text || '').split(',').map((x) => x.trim()).filter(Boolean);
// models: [{ provider, name }], groups: provider id -> its name. A saved model that isn't there now stays picked and
// says so, so a server that is off for a moment doesn't lose it.
export function modelOptions(models, value = '', { none = '', groupName = (p) => p, gone = '' } = {}) {
  const by = new Map(); for (const m of models) (by.get(m.provider) || by.set(m.provider, []).get(m.provider)).push(m);
  const known = models.some((m) => refOf(m) === value);
  return `${none ? `<option value="">${esc(none)}</option>` : ''}${value && !known ? `<option value="${esc(value)}" selected class="notranslate">${esc(value)}${gone ? inBrackets(esc(gone)) : ''}</option>` : ''}`
    + [...by].map(([p, list]) => `<optgroup label="${esc(groupName(p))}" class="notranslate">${list.map((m) => `<option value="${esc(refOf(m))}" class="notranslate"${refOf(m) === value ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>`).join('');
}
export const modelSelect = (id, models, value, opts = {}) => `<select id="${esc(id)}" class="notranslate">${modelOptions(models, value, opts)}</select>`;
// The list of several. ctx: { models, groupName, T, ic }
export const modelList = (id, value) => `<input type="hidden" id="${esc(id)}" value="${esc(value || '')}"><div class="mp-list" data-model-list="${esc(id)}"></div>`;
export function mountModelLists(root, ctx) {
  const { models, groupName, T, ic } = ctx;
  root.querySelectorAll('[data-model-list]').forEach((box) => {
    const field = root.querySelector(`#${CSS.escape(box.dataset.modelList || '')}`); if (!field) return; let refs = refsIn(field.value);
    const save = () => { field.value = refs.filter(Boolean).join(', '); };
    const draw = () => {
      box.innerHTML = refs.map((r, i) => `<div class="mp-row"><span class="mp-n">${i + 1}</span><select data-mp="${i}" class="notranslate" aria-label="${esc(T('Fallback Model {0}', i + 1))}">${modelOptions(models, r, { none: r ? '' : T('Pick a Model…'), groupName, gone: T('not available now') })}</select><button type="button" class="icon-btn" data-mp-x="${i}" title="${esc(T('Remove'))}">${ic('x')}</button></div>`).join('')
        + `<button type="button" class="btn small" data-mp-add>+ ${esc(T('Add a Model'))}</button>`;
    };
    box.onchange = (e) => { const s = e.target.closest('[data-mp]'); if (!s) return; refs[+s.dataset.mp] = s.value; save(); draw(); };
    box.onclick = (e) => {
      const x = e.target.closest('[data-mp-x]'); if (x) { refs.splice(+x.dataset.mpX, 1); save(); draw(); return; }
      if (e.target.closest('[data-mp-add]') && refs.every(Boolean)) { refs = [...refs, '']; draw(); box.querySelector(`[data-mp="${refs.length - 1}"]`)?.focus(); }
    };
    draw();
  });
}
