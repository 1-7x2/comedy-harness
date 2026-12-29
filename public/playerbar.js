// The controls of a video or sound in a chat, and its full screen. Moved out of public/app.js.
import { t as T } from '/i18n.js';
import { openModelView } from '/modelview.js';

export function createPlayerBar({
  drawWave, fmtClock, ic, MEDIA_RATES, mediaBlobs, mediaEls, mediaLen, mediaUrl, viewPicture,
}) {
  function syncPlayer(el) {
    const card = el.closest('.md-card'); if (!card) return;
    const want = el.paused ? 'play' : 'pause';
    for (const btn of card.querySelectorAll('.md-play, .mdf-play, .mdf-big')) if (btn.dataset.state !== want) { btn.dataset.state = want; btn.innerHTML = ic(`md-${btn.matches('.mdf-big') ? 'play' : want}`); btn.title = T(el.paused ? 'Play' : 'Pause'); }
    const frac = el.duration ? Math.max(0, Math.min(1, el.currentTime / el.duration)) : 0;
    for (const fill of card.querySelectorAll('.md-fill, .mdf-fill')) fill.style.width = `${frac * 100}%`;
    const knob = card.querySelector('.mdf-knob'); if (knob) knob.style.left = `${frac * 100}%`;
    for (const tm of card.querySelectorAll('.md-time, .mdf-time')) tm.textContent = `${fmtClock(el.currentTime)} / ${fmtClock(mediaLen(el.duration))}`;
    const quiet = el.muted || el.volume === 0;
    for (const mute of card.querySelectorAll('[data-md-mute]')) if (mute.dataset.state !== String(quiet)) { mute.dataset.state = String(quiet); mute.innerHTML = ic(quiet ? 'md-mute' : 'md-vol'); mute.title = T(quiet ? 'Unmute' : 'Mute'); }
    for (const b of card.querySelectorAll('[data-md-rate]')) { const r = `${el.playbackRate}×`; if (b.textContent !== r) { b.textContent = r; b.setAttribute('aria-label', `${T('Playback Speed')}: ${r}`); b.classList.toggle('on', el.playbackRate !== 1); } }
    const bar = card.querySelector('[data-md-seek][role=slider]'); const now = String(Math.floor(el.currentTime || 0));
    if (bar && bar.getAttribute('aria-valuenow') !== now) { bar.setAttribute('aria-valuenow', now); bar.setAttribute('aria-valuetext', `${fmtClock(el.currentTime)} / ${fmtClock(mediaLen(el.duration))}`); }
    const vf = card.querySelector('.mdf-vol-fill'); const vk = card.querySelector('.mdf-vol-knob'); const vol = quiet ? 0 : el.volume;
    if (vf) vf.style.width = `${vol * 100}%`; if (vk) vk.style.left = `${vol * 100}%`;
    card.classList.toggle('playing', !el.paused);
    if (card.querySelector('.md-screen.mdf-on')) mdfWake(card.querySelector('.md-screen'), false);
    if (el.matches('audio')) drawWave(el);
  }

  const nextRate = (r) => MEDIA_RATES[(MEDIA_RATES.indexOf(r) + 1) % MEDIA_RATES.length];

  document.addEventListener('click', (e) => {
    const full = e.target.closest?.('[data-md-full]');
    if (full) { mdfToggle(full.closest('.md-card')?.querySelector('.md-screen')); return; }
    const mute = e.target.closest?.('[data-md-mute]');
    if (mute) { const el = mute.closest('.md-card')?.querySelector('video, audio'); if (el) { el.muted = !(el.muted || el.volume === 0); if (!el.muted && el.volume === 0) el.volume = 1; syncPlayer(el); } return; }
    const rt = e.target.closest?.('[data-md-rate]');
    if (rt) { const el = rt.closest('.md-card')?.querySelector('video, audio'); if (el) { el.playbackRate = nextRate(el.playbackRate); syncPlayer(el); } return; }
    if (e.target.closest?.('[data-md-seek], [data-md-vol], .mdf-top, .mdf-bottom') && !e.target.closest?.('.mdf-bottom [data-md-toggle]')) return; // the bars (a drag that ends in a click) and the empty parts of the panels
    const tg = e.target.closest?.('[data-md-toggle]');
    if (tg) {
      const el = tg.closest('.md-card')?.querySelector('audio, video'); if (!el?.src) return;
      e.preventDefault();
      if (el.paused) { for (const o of mediaEls.values()) if (o !== el && !o.paused) o.pause(); el.play().catch(() => {}); } else el.pause();
      return;
    }
    const turn = e.target.closest?.('[data-md-turn]');
    if (turn) { turnModel(turn); return; }
    const pic = e.target.closest?.('[data-md-view]');
    if (pic) { const img = pic.querySelector('img'); if (img?.src) viewPicture(img); }
  });
  // "View in 3D" on a model's card: its four views become the model, to drag around.
  async function turnModel(btn) {
    const card = btn.closest('.md-card'); const slot = card?.querySelector('[data-md-3d]');
    if (!slot || card.classList.contains('turning')) return;
    const p = btn.dataset.mdTurn;
    card.classList.add('turning');
    try {
      await mediaUrl(p);
      const blob = mediaBlobs.get(p)?.blob;
      if (!blob) throw new Error('The 3D file couldn’t be loaded.');
      const bytes = await blob.arrayBuffer(); // (the page may not fetch blob: URLs)
      if (!card.isConnected) return;
      await openModelView(slot, { path: p, bytes, ext: p.split('.').pop(), hint: T('Drag to turn it, scroll to zoom') });
    } catch (e) { card.classList.remove('turning'); card.title = String(e.message || e); }
  }
  document.addEventListener('pointerdown', (e) => {
    const vb = e.target.closest?.('[data-md-vol]');
    if (vb && e.button === 0) {
      const el = vb.closest('.md-card')?.querySelector('video, audio'); if (!el) return;
      const set = (ev) => { const r = vb.getBoundingClientRect(); if (!(r.width > 0)) return; el.volume = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); el.muted = el.volume === 0; syncPlayer(el); };
      set(e); try { vb.setPointerCapture(e.pointerId); } catch {}
      const up = () => { vb.removeEventListener('pointermove', set); vb.removeEventListener('pointerup', up); vb.removeEventListener('pointercancel', up); };
      vb.addEventListener('pointermove', set); vb.addEventListener('pointerup', up); vb.addEventListener('pointercancel', up);
      return;
    }
    const tr = e.target.closest?.('[data-md-seek]'); if (!tr || e.button !== 0) return;
    const el = tr.closest('.md-card')?.querySelector('audio, video'); if (!el || !Number.isFinite(el.duration)) return;
    const seek = (ev) => { const r = tr.getBoundingClientRect(); if (!(r.width > 0)) return; el.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * el.duration; syncPlayer(el); };
    seek(e); try { tr.setPointerCapture(e.pointerId); } catch {}
    const up = () => { tr.removeEventListener('pointermove', seek); tr.removeEventListener('pointerup', up); tr.removeEventListener('pointercancel', up); };
    tr.addEventListener('pointermove', seek); tr.addEventListener('pointerup', up); tr.addEventListener('pointercancel', up);
  });
  // The full-screen player (a video card's screen in full screen): the app's own controls over the picture. They hide
  // after a few seconds of playing with the mouse still (and the pointer with them), and come back when it moves.
  // Keys: Space or K play and pause, arrows seek 5 s and change the volume, J and L seek 10 s, M mutes, F leaves.
  function mdfToggle(screen) {
    if (!screen) return;
    if (document.fullscreenElement === screen) document.exitFullscreen?.().catch(() => {});
    else screen.requestFullscreen?.().catch(() => {});
  }
  const mdfTimers = new WeakMap(); // screen -> its pending hide timer
  // moved: the mouse moved or a key was pressed (show the controls, hide them again later). From syncPlayer (moved
  // false): paused keeps them shown; playing starts the countdown if none is running.
  function mdfWake(screen, moved = true) {
    if (!screen) return;
    const el = screen.querySelector('video');
    if (!el || el.paused) { clearTimeout(mdfTimers.get(screen)); mdfTimers.delete(screen); screen.classList.remove('mdf-idle'); return; }
    if (!moved && (mdfTimers.has(screen) || screen.classList.contains('mdf-idle'))) return;
    clearTimeout(mdfTimers.get(screen));
    screen.classList.remove('mdf-idle');
    mdfTimers.set(screen, setTimeout(() => {
      mdfTimers.delete(screen);
      if (!el.paused && !screen.querySelector('.mdf-bottom:hover, .mdf-top:hover')) screen.classList.add('mdf-idle');
    }, 2600));
  }
  document.addEventListener('fullscreenchange', () => {
    for (const sc of document.querySelectorAll('.md-screen.mdf-on')) if (sc !== document.fullscreenElement) { sc.classList.remove('mdf-on', 'mdf-idle'); clearTimeout(mdfTimers.get(sc)); }
    const sc = document.fullscreenElement;
    if (sc?.matches?.('.md-screen')) { sc.classList.add('mdf-on'); const el = sc.querySelector('video'); if (el) syncPlayer(el); mdfWake(sc); }
  });

  document.addEventListener('keydown', (e) => {
    const sc = document.fullscreenElement;
    if (!sc?.matches?.('.md-screen') || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = sc.querySelector('video'); if (!el) return;
    const k = e.key.toLowerCase();
    const seek = (d) => { if (Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration, el.currentTime + d)); };
    const vol = (d) => { el.volume = Math.max(0, Math.min(1, Math.round((el.volume + d) * 20) / 20)); el.muted = el.volume === 0; };
    const acts = { ' ': () => (el.paused ? el.play().catch(() => {}) : el.pause()), k: () => (el.paused ? el.play().catch(() => {}) : el.pause()), arrowleft: () => seek(-5), arrowright: () => seek(5), j: () => seek(-10), l: () => seek(10), arrowup: () => vol(0.1), arrowdown: () => vol(-0.1), m: () => { el.muted = !el.muted; }, f: () => mdfToggle(sc), home: () => seek(-1e9), end: () => seek(1e9) };
    if (!Object.hasOwn(acts, k)) return;
    e.preventDefault(); e.stopPropagation();
    acts[k](); syncPlayer(el); mdfWake(sc);
  }, true);

  return { mdfToggle, mdfWake, syncPlayer };
}
