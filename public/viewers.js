// File-at-line viewer, chat picture viewer wrapper, video frames viewer and turn diff viewer,
// moved out of public/app.js.
import { openImageViewer, SENT_HINT } from '/annotate.js';
import { webPictureItem } from '/genuiview.js';
import { numberedFrames, tileTime, frameTag } from '/plugins/videoframes.js';
import { turnDiffHtml } from '/filesmore.js';
import { t as T, many } from '/i18n.js';
import { windowTurn } from './windowturn.js';

export const FV_AROUND = 300; // lines shown on each side of a long file's line
// Pictures in sent messages and Browser-tab screenshots open to look at (no marking up: a sent message is changed
// with Edit, which puts its pictures back in the message box, where they can be marked up).
export const CHAT_PICTURES = '.attach-thumbs img, .tool-shot, [data-md-view] img, [data-wp]'; // sent, taken by the AI, made by it, found on the web

const frameUrls = new WeakMap(); // frame → a blob: URL, so a long video's frames don't sit in the page as text
export function frameUrl(f) {
  if (!f?.data) return '';
  if (!frameUrls.has(f)) {
    try {
      const bin = atob(String(f.data).replace(/^data:[^,]*,/, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      frameUrls.set(f, URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })));
    } catch { return ''; }
  }
  return frameUrls.get(f);
}

export function createViewers({ api, $, $$, esc, ic, getState, toast, openModal, closeModal, baseName, revealPath, isRunning, rewindChat, touch, renderMessages, renderAuxPane }) {
  async function openFileAt(abs, line = 0, col = 0, end = 0) {
    const still = windowTurn();
    const s = getState().current;
    let text;
    try { text = (await api('/api/fs/read', { method: 'POST', body: JSON.stringify({ workspace: s?.noFolder ? '' : s?.workspace || '', path: abs }) })).text; }
    catch (e) { toast(e.message, true); revealPath(abs); return; }
    const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
    const from = Math.max(1, Math.min(line || 1, lines.length));
    const to = Math.max(from, Math.min(end || from, lines.length));
    const start = Math.max(1, from - FV_AROUND); const stop = Math.min(lines.length, to + FV_AROUND);
    const rows = lines.slice(start - 1, stop).map((l, k) => { const n = start + k; return `<div class="fv-row${line && n >= from && n <= to ? ' hit' : ''}"${n === from ? ' id="fv-hit"' : ''}><span class="fv-n">${n}</span><span class="fv-t">${esc(l) || ' '}</span></div>`; }).join('');
    const cut = start > 1 || stop < lines.length ? `<div class="fv-cut">${esc(T('Lines {0} to {1} of {2}', start, stop, lines.length))}</div>` : '';
    if (!still()) return;
    openModal(`<h2 class="fv-title"><span class="notranslate">${esc(baseName(abs))}</span>${line ? `<span class="fv-at notranslate">:${from}${to > from ? `-${to}` : ''}</span>` : ''}</h2><p class="sub notranslate fv-path">${esc(abs)}</p>${cut}<div class="fv-code notranslate">${rows}</div>
      <div class="modal-actions"><button class="btn" data-x="reveal">${esc(T('Show in Folder'))}</button><button class="btn" data-x="editor">${esc(T('Open in Editor'))}</button><button class="btn primary" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
      el.classList.add('wide');
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelector('[data-x=reveal]').onclick = () => revealPath(abs);
      el.querySelector('[data-x=editor]').onclick = async () => {
        try {
          const r = await api('/api/open-ide', { method: 'POST', body: JSON.stringify({ file: abs, line: from, col }) });
          if (r.launched === 'explorer') toast(T('No code editor found (VS Code or Antigravity), so the file is shown in its folder.')); else closeModal();
        } catch (err) { toast(err.message, true); }
      };
      setTimeout(() => { const hit = el.querySelector('#fv-hit'); const box = el.querySelector('.fv-code'); if (hit && box) box.scrollTop = Math.max(0, hit.offsetTop - box.offsetTop - box.clientHeight / 3); }, 0);
    });
  }
  function pictureItem(el) {
    if (el.dataset.wp) return webPictureItem(el.dataset.wp);
    if (!el.src) return null;
    const card = el.closest('[data-md-view]');
    const mime = (el.src.match(/^data:([^;,]+)/) || [])[1] || 'image/png';
    if (card) return { src: el.src, name: card.dataset.mdName || '', size: card.dataset.mdSize?.split('x').map(Number), mime };
    return { src: el.src, name: el.alt && el.alt !== 'Browser Preview' ? el.alt : (getState().browserState?.title || 'Screenshot'), mime, hint: el.closest('.attach-thumbs') ? SENT_HINT : '' };
  }
  // Opens a picture of the chat, with the chat's other pictures before and after it (those on screen now: not the ones in
  // a folded block). The same picture shown twice, under a step and under the answer, is gone through once.
  function viewPicture(el) {
    const open = pictureItem(el); if (!open) return;
    const list = [];
    for (const x of $$(CHAT_PICTURES, el.closest('#messages') || undefined)) {
      if (x !== el && !x.getClientRects().length) continue;
      const it = x === el ? open : pictureItem(x);
      if (it && (x === el || !list.some((y) => y.src === it.src))) { const same = list.findIndex((y) => y.src === it.src); if (same >= 0) list[same] = it; else list.push(it); }
    }
    if (!el.closest('#messages')) { openImageViewer(open); return; }
    openImageViewer({ ...open, list, at: list.indexOf(open) });
  }
  function openFramesViewer(a) {
    const all = numberedFrames(a);
    const raw = new Map((a.frames || []).map((f, i) => [Number(f.n) || i + 1, f])); // the stored frames (blob URLs are kept per frame)
    const repeats = all.filter((f) => !f.data).length;
    const shape = Number(a.width) > 0 && Number(a.height) > 0 ? ` style="aspect-ratio:${Number(a.width)}/${Number(a.height)}"` : ' style="aspect-ratio:16/9"';
    const tiles = all.map((f) => {
      const pic = raw.get(f.data ? f.n : Number(f.same));
      return `<figure class="vf-tile${f.data ? '' : ' same'}"><button type="button" class="vf-pic" data-vf="${f.n}"${shape}><img loading="lazy" alt="" src="${frameUrl(pic)}"></button><figcaption><span class="notranslate">${esc(T('{0} #{1} frame', a.name, f.n))}</span><span class="vf-time">${esc(tileTime(f.t))}</span>${f.data ? '' : `<small>${esc(T('Same as #{0}', f.same))}</small>`}</figcaption></figure>`;
    }).join('');
    const sub = [many(all.length, '1 frame, with the tag the AI sees under it.', '{0} frames, {1} per second, each with the tag the AI sees under it.', Number(a.fps) || 5), repeats ? T('{0} looked the same as the frame before, so they aren’t sent again.', repeats) : ''].filter(Boolean).join(' ');
    openModal(`<h2 class="notranslate">${esc(a.name)}</h2><p class="sub">${esc(sub)}</p><div class="vf-grid">${tiles}</div><div class="modal-actions"><button class="btn primary" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
      el.classList.add('wide');
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelector('.vf-grid').onclick = (ev) => {
        const b = ev.target.closest('[data-vf]'); if (!b) return;
        const f = all.find((x) => x.n === Number(b.dataset.vf));
        const img = b.querySelector('img'); if (!f || !img?.src) return;
        const list = all.map((x) => ({ src: $(`[data-vf="${x.n}"] img`, el)?.src, name: frameTag(a.name, x.n), mime: 'image/jpeg' })).filter((x) => x.src);
        const at = list.findIndex((x) => x.name === frameTag(a.name, f.n));
        if (at < 0) return;
        openImageViewer({ ...list[at], list, at });
      };
    });
  }
  async function openTurnDiff(s, d, focus = '') {
    const still = windowTurn();
    const state = getState();
    let net = d.fromTools ? null : await api(`/api/snapshots/net?sessionId=${encodeURIComponent(s.id)}&turn=${encodeURIComponent(d.turn || '')}`).catch(() => null);
    if (!net?.files?.length) { state.auxTab = 'files'; $('#side-panel').classList.remove('hidden'); renderAuxPane(); return; } // (no snapshot of this turn: the Files tab has the changes)
    if (!still()) return;
    openModal(`<h2>${esc(T('Changes in This Turn'))}</h2><p class="sub">${esc(many(net.files.length, '1 file changed in this turn', '{0} files changed in this turn'))}</p><div class="td-list">${turnDiffHtml(net, { esc, T, ic }, focus)}</div><div class="modal-actions"><button class="btn primary" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
      el.classList.add('wide');
      el.querySelector('[data-x=close]').onclick = closeModal;
      if (focus) setTimeout(() => el.querySelector('.td-file.focus')?.scrollIntoView({ block: 'start' }), 0);
    });
  }

  document.addEventListener('click', (e) => {
    const pic = e.target.closest?.('.attach-thumbs img, .browser-shot, .tool-shot');
    if (pic && e.button === 0) viewPicture(pic);
  });
  // "62 frames" on a sent video: every frame the AI was given, each with its tag under it ("clip.mp4 #12 frame"), like
  // EveryInk's frames gallery. A frame that looked the same as the one before shows that one's picture.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-frames]');
    if (!btn || e.button !== 0) return;
    const [mid, aid] = btn.dataset.frames.split('|');
    const m = getState().current?.messages.find((x) => x.id === mid);
    const a = (m?.attachments || []).find((x) => x.kind === 'video' && (x.id || '') === aid);
    if (a) openFramesViewer(a);
  });
  // "Sound Picture" on a sent sound (or video): the picture of it the AI was given with its Sound Sheet.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-soundpic]');
    if (!btn || e.button !== 0) return;
    const [mid, aid] = btn.dataset.soundpic.split('|');
    const m = getState().current?.messages.find((x) => x.id === mid);
    const a = (m?.attachments || []).find((x) => x.soundPic && (x.id || '') === aid);
    if (a) openImageViewer({ src: a.soundPic, name: a.name, mime: 'image/jpeg', editable: false, hint: T('The picture of the sound the AI gets with its Sound Sheet: waveform, spectrogram with the pitch line, and loudness over time.') });
  });
  // The files card under an answer: a row or View changes opens what this turn changed; Undo puts back everything the
  // turn changed (the same undo as /rewind, which can undo it again).
  document.addEventListener('click', async (e) => {
    const view = e.target.closest?.('[data-dlv-view]');
    const undo = e.target.closest?.('[data-dlv-undo]');
    if (!view && !undo) return;
    e.preventDefault();
    const s = getState().current; const msg = e.target.closest('.msg');
    const m = s && msg ? s.messages.find((x) => `m-${x.id}` === msg.id) : null;
    const d = m?.deliverables; if (!d) return;
    if (view) { openTurnDiff(s, d, view.dataset.dlvView || ''); return; }
    if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; }
    if (await rewindChat(s, d.turn, { turn: d.turn })) { d.undone = true; touch(s); renderMessages(); } // (from this turn's message on, never further back)
  });
  document.addEventListener('click', (e) => {
    const pf = e.target.closest?.('[data-pf-reveal]');
    if (!pf) return;
    e.preventDefault(); e.stopPropagation();
    revealPath(pf.dataset.pfReveal);
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-reveal]');
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    revealPath(el.dataset.reveal);
  }, true);

  return { openFileAt, pictureItem, viewPicture, openFramesViewer, openTurnDiff };
}
