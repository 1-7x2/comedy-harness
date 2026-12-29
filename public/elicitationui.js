// The questions of MCP servers, moved out of public/app.js.
import { t as T } from '/i18n.js';

export function createElicitationUi({
  $, closeModal, esc, openModal, toast, live,
}) {
  function askElicitation(e) {
    return new Promise((resolve) => {
      const props = Object.entries(e.schema?.properties || {}).slice(0, 20);
      const req = new Set(e.schema?.required || []);
      const isUrl = e.mode === 'url';
      const field = ([k, p], i) => {
        const opts = Array.isArray(p.enum) ? p.enum.map((v, j) => [String(v), String(p.enumNames?.[j] ?? v)]) : Array.isArray(p.oneOf) ? p.oneOf.map((o) => [String(o.const), String(o.title ?? o.const)]) : p.type === 'boolean' ? [['true', T('Yes')], ['false', T('No')]] : null;
        const val = p.default != null ? String(p.default) : '';
        const input = opts ? `<select id="el-${i}">${req.has(k) || p.type === 'boolean' ? '' : '<option value=""></option>'}${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''} class="notranslate">${esc(l)}</option>`).join('')}</select>`
          : `<input type="${p.type === 'number' || p.type === 'integer' ? 'number' : p.format === 'password' ? 'password' : 'text'}" id="el-${i}" class="notranslate" value="${esc(val)}" spellcheck="false"${p.format === 'password' ? ' autocomplete="off"' : ''}>`;
        return `<div class="field" style="margin-top:12px"><label for="el-${i}" class="notranslate">${esc(`${e.server === 'SSH' ? T(p.title || k) : p.title || k}${req.has(k) ? ' *' : ''}`)}</label>${input}${p.description ? `<div class="muted notranslate" style="font-size:12px;margin-top:3px">${esc(p.description)}</div>` : ''}</div>`;
      };
      let settled = false;
      const done = (a, close = true) => { if (settled) return; settled = true; if (close) closeModal(); resolve(a); };
      openModal(`<h2>${esc(T('{0} asks you', e.server))}</h2>
      <p class="sub notranslate" style="white-space:pre-wrap">${esc(e.message)}</p>
      ${isUrl ? `<p class="mono notranslate" style="word-break:break-all">${esc(e.url)}</p><p class="muted" style="font-size:12px">${esc(T('Opening it shows the page in your browser. Only go on if you trust this server.'))}</p>` : props.map(field).join('')}
      <div class="modal-actions"><button class="btn" data-x="cancel">Cancel</button><button class="btn" data-x="decline">Decline</button><button class="btn primary" data-x="ok">${esc(T(isUrl ? 'Open the Page' : 'Send'))}</button></div>`, (el) => {
        el.querySelector('[data-x=cancel]').onclick = () => done({ action: 'cancel' });
        el.querySelector('[data-x=decline]').onclick = () => done({ action: 'decline' });
        el.querySelector('[data-x=ok]').onclick = () => {
          if (isUrl) { if (/^https?:\/\//i.test(e.url)) window.open(e.url, '_blank', 'noopener'); return done({ action: 'accept', content: {} }); }
          const content = {};
          for (const [i, [k, p]] of props.entries()) {
            const box = $(`#el-${i}`, el); const raw = box.value.trim();
            if (!raw) { if (req.has(k)) { box.focus(); toast(T('Fill in “{0}” first.', p.title || k)); return; } continue; }
            content[k] = p.type === 'boolean' ? raw === 'true' : p.type === 'integer' ? (/^-?\d+$/.test(raw) ? Number(raw) : NaN) : p.type === 'number' ? Number(raw) : raw;
            if ((p.type === 'number' || p.type === 'integer') && !Number.isFinite(content[k])) { box.focus(); return; }
          }
          done({ action: 'accept', content });
        };
      }, { onClose: () => done({ action: 'cancel' }, false) });
    });
  }

  return { askElicitation };
}
