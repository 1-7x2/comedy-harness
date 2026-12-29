// Questions in a window of their own, and menus that open at a button. Moved out of public/app.js.
import { onPhone } from '/phone.js';
import { MAC, macKeys } from '/keys.js';
import { cursorLater } from '/bykeys.js';
import { t as T } from '/i18n.js';

export function createDialogs({
  $, $$, closeModal, closePop, esc, menuBounds, openModal, toast, typedIn, unsavedText, live,
}) {
  // Wraps tab/segment labels so each reserves its bold width: a selected (bold) tab then never pushes its neighbours.
  function reserveBold(root) {
    for (const b of $$('.seg button, .tabs button, .cust-tabs button', root)) {
      for (const n of [...b.childNodes]) {
        if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
        const span = document.createElement('span');
        span.className = 'lbl'; span.dataset.t = n.nodeValue.trim(); span.textContent = n.nodeValue.trim();
        b.replaceChild(span, n);
      }
    }
  }

  $('#modal').addEventListener('input', (e) => {
    const f = e.target;
    if (!f.matches?.('textarea, input:not([type]), input[type=text], input[type=password], input[type=url], input[type=email], input[type=number]')) return;
    if (/search|filter/i.test(`${f.id} ${f.className}`)) return; // only narrows a list
    typedIn.add(f);
  });

  const onOutside = (leave) => (e) => {
    if (e.target.id !== 'modal-backdrop') return;
    if (e.isTrusted && live.pressedInside) { live.pressedInside = false; return; }
    if (!unsavedText()) { leave(); return; }
    let bar = $('#modal .modal-ask');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'modal-ask'; bar.setAttribute('role', 'alert');
      bar.innerHTML = `<span>${esc(T('What you typed isn’t saved yet.'))}</span><div class="spacer"></div><button class="btn small" data-ask="leave">${esc(T('Close Without Saving'))}</button><button class="btn small primary" data-ask="stay">${esc(T('Keep Writing'))}</button>`;
      const back = [...typedIn].find((f) => f.isConnected);
      bar.querySelector('[data-ask=stay]').onclick = () => { bar.remove(); back?.focus(); };
      bar.querySelector('[data-ask=leave]').onclick = leave;
      $('#modal').append(bar);
    }
    bar.scrollIntoView({ block: 'nearest' });
    bar.querySelector('[data-ask=stay]').focus();
  };

  // Dialog buttons get their own handlers. A listener on the shared #modal would also catch the click that opened
  // the dialog (still bubbling up from a button of the modal it replaced) and stay behind for later modals.
  // (Every confirm's main button is the accent one, deletes included: the old "danger" switch drew the same either way.)
  function confirmDialog(title, body, okText = 'OK', noText = 'Cancel') {
    return new Promise((resolve) => {
      let done = false;
      const end = (v) => { if (done) return; done = true; resolve(v); };
      // noText null: a notice with only the one button
      openModal(`<h2>${esc(title)}</h2><p class="sub">${esc(body)}</p><div class="modal-actions">${noText == null ? '' : `<button class="btn" data-x="no">${esc(noText)}</button>`}<button class="btn primary" data-x="yes">${esc(okText)}</button></div>`, (el) => {
        for (const b of $$('[data-x]', el)) b.onclick = () => { closeModal(); end(b.dataset.x === 'yes'); };
      }, { onClose: () => end(false) });
      $('#modal-backdrop').onclick = onOutside(() => { closeModal(); end(false); });
    });
  }
  // okText: what the button does (Rename, Run, Create…).
  function promptDialog(title, value = '', okText = 'Save') {
    return new Promise((resolve) => {
      let done = false;
      const end = (v) => { if (done) return; done = true; resolve(v); };
      openModal(`<h2>${esc(title)}</h2><div class="field" style="margin-top:12px"><input type="text" id="prompt-val" value="${esc(value)}"></div><div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(T(okText))}</button></div>`, (el) => {
        const inp = $('#prompt-val', el);
        cursorLater(() => { inp.focus(); inp.select(); }, 40);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { closeModal(); end(inp.value); } });
        for (const b of $$('[data-x]', el)) b.onclick = () => { const v = inp.value; closeModal(); end(b.dataset.x === 'yes' ? v : null); };
      }, { onClose: () => end(null) });
      $('#modal-backdrop').onclick = onOutside(() => { closeModal(); end(null); });
    });
  }

  // One form instead of a row of one-line questions: fields [{ key, label, value, multiline, placeholder, required,
  // options: [[value, label]] }]. Resolves to { key: value } or null (cancelled). A required field left empty is pointed out.
  function formDialog(title, fields, okText = 'Save') {
    return new Promise((resolve) => {
      let done = false;
      const end = (v) => { if (done) return; done = true; resolve(v); };
      const input = (f, i) => (f.options
        ? `<select id="fd-${i}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        : f.multiline ? `<textarea id="fd-${i}" class="${f.mono ? 'mono notranslate' : 'notranslate'}" spellcheck="false" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`
          : f.browse ? `<div class="with-browse"><input type="text" id="fd-${i}" class="notranslate" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" spellcheck="false"><button type="button" class="btn" data-browse="#fd-${i}" data-purpose="${esc(f.browse)}"${f.under ? ` data-under="${esc(f.under)}"` : ''}>${esc(T('Browse…'))}</button></div>`
            : `<input type="text" id="fd-${i}" class="notranslate" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" spellcheck="false">`);
      openModal(`<h2>${esc(title)}</h2>${fields.map((f, i) => `<div class="field" style="margin-top:12px"><label for="fd-${i}">${esc(f.label)}</label>${input(f, i)}</div>`).join('')}
      <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(okText)}</button></div>`, (el) => {
        const get = () => Object.fromEntries(fields.map((f, i) => [f.key, $(`#fd-${i}`, el).value]));
        cursorLater(() => $('#fd-0', el)?.focus(), 40);
        el.querySelector('[data-x=no]').onclick = () => { closeModal(); end(null); };
        el.querySelector('[data-x=yes]').onclick = () => {
          const v = get();
          const missing = fields.findIndex((f) => f.required && !String(v[f.key] || '').trim());
          if (missing >= 0) { $(`#fd-${missing}`, el).focus(); toast(T('Fill in “{0}” first.', T(fields[missing].label))); return; }
          closeModal(); end(v);
        };
        // Enter saves from a one-line field (a multi-line one keeps Enter for new lines).
        el.querySelectorAll('input[id^=fd-]').forEach((x) => x.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-x=yes]').click(); }));
      }, { onClose: () => end(null) });
      $('#modal-backdrop').onclick = onOutside(() => { closeModal(); end(null); });
    });
  }

  // Puts a fixed popover next to its button on the side with more room (preferring `prefer`) and caps its height
  // to that room, so it scrolls instead of being cut off — e.g. on the home screen, where the composer sits mid-window.
  function placePop(el, anchor, prefer = 'down', align = 'left') {
    const r = anchor.getBoundingClientRect(); const b = menuBounds();
    el.style.maxHeight = ''; el.style.overflowY = 'auto';
    const h = el.scrollHeight;
    const roomUp = r.top - 8 - b.top; const roomDown = b.bottom - (r.bottom + 6);
    const up = prefer === 'up' ? (h <= roomUp || roomUp >= roomDown) : !(h <= roomDown || roomDown >= roomUp);
    const room = Math.max(120, up ? roomUp : roomDown);
    const shown = Math.min(h, room);
    el.style.maxHeight = `${room}px`;
    // whole screen pixels, so the icons inside are drawn evenly (see "Rows on whole screen pixels" in style.css)
    const dpr = window.devicePixelRatio || 1, px = (v) => Math.round(v * dpr) / dpr;
    el.style.top = `${px(up ? r.top - 8 - shown : r.bottom + 6)}px`;
    const w = el.offsetWidth;
    el.style.left = `${px(Math.max(8, Math.min(align === 'right' ? r.right - w : r.left, innerWidth - w - 8)))}px`;
  }
  function popMenu(anchor, items, onPick, { cls = '' } = {}) {
    const wasOpen = !!anchor.id && $('#pop')?.dataset.for === anchor.id;
    closePop();
    if (wasOpen) return;
    const el = document.createElement('div');
    el.className = `menu pop${cls ? ` ${cls}` : ''}`; el.id = 'pop'; el.dataset.for = anchor.id;
    el.innerHTML = items.map((it, i) => (it.sep ? '<div class="m-sep"></div>'
      : it.head ? `<div class="m-head">${esc(it.head)}</div>` // a group's name (the project panel's Run on, Workspace…)
      : `<div class="m-item${it.disabled ? ' dis' : ''}${it.danger ? ' danger' : ''}" data-i="${i}"${it.title ? ` title="${esc(it.title)}"` : ''}>${it.icon ? `<span class="mi-ico">${it.icon}</span>` : ''}<div class="mi-text">${it.badge ? `<span class="mi-title"><b>${esc(it.label)}</b><span class="pp-rec">${esc(it.badge)}</span></span>` : `<b${it.nt ? ' class="notranslate"' : ''}>${esc(it.label)}</b>`}${it.desc ? `<small${it.nt ? ' class="notranslate"' : ''}>${esc(it.desc)}</small>` : ''}</div>${it.side ? `<button type="button" class="mi-side" data-side title="${esc(it.side.title || '')}" aria-label="${esc(it.side.title || '')}">${it.side.icon}</button>` : ''}${it.sel ? '<span class="mi-check">✓</span>' : ''}</div>`)).join(''); // nt: a name or a command, never translated
    document.body.append(el);
    placePop(el, anchor, 'down', 'left');
    // (side: the small button on the right of an item, like a script's Edit)
    el.onclick = (e) => { const it = e.target.closest('[data-i]'); if (it && !it.classList.contains('dis')) { const item = items[+it.dataset.i]; if (!item) return; const side = !!e.target.closest('[data-side]'); closePop(); onPick(item, side ? 'side' : ''); } };
  }

  function popAt(x, y, items, onPick) {
    closePop();
    const el = document.createElement('div');
    el.className = 'menu pop ctx'; el.id = 'pop';
    el.innerHTML = items.map((it, i) => (it.sep ? '<div class="m-sep"></div>' : `<div class="m-item ${it.dis ? 'dis' : ''}" data-i="${i}"${it.title ? ` title="${esc(it.title)}"` : ''}><div class="mi-text"><b>${esc(it.label)}</b></div>${it.key && !onPhone() ? `<small>${esc(MAC ? macKeys(it.key) : it.key)}</small>` : ''}</div>`)).join('');
    document.body.append(el);
    el.style.left = `${Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8))}px`;
    el.onmousedown = (e) => e.preventDefault(); // keep focus and selection where they are
    el.onclick = (e) => { const it = e.target.closest('[data-i]'); if (it && !it.classList.contains('dis')) { const item = items[+it.dataset.i]; if (!item) return; closePop(); onPick(item); } };
  }

  return {
    confirmDialog, formDialog, onOutside, placePop, popAt, popMenu, promptDialog, reserveBold,
  };
}
