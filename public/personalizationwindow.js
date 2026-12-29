// The Personalization window: the tone and its dials, tones of your own, custom instructions, and who you are to the AI.
// What each choice makes a model do is in public/personalization.js. Everything here is saved as you change it; only a tone
// of your own has a Save, because half a tone is none.
import { t as T } from '/i18n.js';
import { ABOUT_MAX, INSTRUCTIONS_MAX, JOB_MAX, NICK_MAX, PERSONALIZATION, PRONOUNS_MAX, STYLES, TONES_MAX, TONE_NAME_MAX, TONE_TEXT_MAX, TRAITS, addTone, normalizePersonalization, removeTone, toneOf } from '/personalization.js';

const TYPING = 500; // milliseconds without a key before what you typed is saved

export function createPersonalizationWindow({ $, closeModal, confirmDialog, esc, ic, modalShows, openModal, osWords, popMenu, putSettings, renderMessages, state, toast, undoToast }) {
  let el = null; let editing = null; // the tone being written: { id, name, text }, id '' for a new one
  const now = () => normalizePersonalization(state.settings.personalization);
  let line = Promise.resolve(); // one save after the other, each on what the one before left
  const save = (patch) => { const p = line.then(async () => { await putSettings(typeof patch === 'function' ? patch() : patch); if (modalShows('personalization')) said(T('Saved')); }).catch((e) => toast(T('That didn’t work: {0}', e.message), true)); line = p; return p; };
  const set = (key, value) => save(() => ({ personalization: { ...now(), [key]: value } }));
  const said = (text) => { const s = $('.pz-said', el); if (!s) return; s.textContent = text; clearTimeout(said.timer); said.timer = setTimeout(() => { if (s.isConnected) s.textContent = ''; }, 1800); };

  const row = (name, about, right) => `<div class="mm-row"><span>${esc(T(name))}<small>${esc(T(about))}</small></span>${right}</div>`;
  const pick = (id, label, own = false) => `<button type="button" class="btn pz-pick" id="pz-${id}" data-pick="${id}" data-pop aria-haspopup="menu"><span class="lbl${own ? ' notranslate' : ''}">${esc(own ? label : T(label))}</span>${ic('chev')}</button>`;
  function drawRows() {
    const p = now(); const tone = toneOf(p); const own = 'text' in tone;
    $('.pz-rows', el).innerHTML = `${row('Base Style and Tone', 'How replies sound', pick('style', tone.name, own))}<div class="pz-tone"></div>${TRAITS.map((t) => row(t.name, t.about, pick(t.id, p[t.id] === 'more' ? 'More' : p[t.id] ? t.lessName || 'Less' : 'Default'))).join('')}`;
    drawTone(); el.classList.toggle('off', !p.on);
  }
  // Below the tone: the one of yours that is on, or the two fields to write one.
  function drawTone() {
    const box = $('.pz-tone', el); const p = now(); const tone = toneOf(p);
    if (editing) {
      box.innerHTML = `<div class="field"><label for="pz-tone-name">${esc(T('Name'))}</label><input type="text" id="pz-tone-name" class="notranslate" maxlength="${TONE_NAME_MAX}" value="${esc(editing.name)}" placeholder="${esc(T('e.g. Blunt, Narcissistic'))}" spellcheck="false"></div>
        <div class="field"><label for="pz-tone-text">${esc(T('How It Sounds (optional)'))}</label><textarea id="pz-tone-text" class="notranslate" maxlength="${TONE_TEXT_MAX}" placeholder="${esc(T('e.g. Says it straight, no sugar coating, and never says sorry. Empty: the name alone decides.'))}">${esc(editing.text)}</textarea></div>
        <div class="mw-err" role="alert"></div><div class="mw-acts end"><button type="button" class="btn small" data-do="tone-cancel">${esc(T('Cancel'))}</button><button type="button" class="btn small primary" data-do="tone-save">${esc(T('Save Tone'))}</button></div>`;
      $('#pz-tone-name', box).focus({ preventScroll: true }); return;
    }
    box.innerHTML = 'text' in tone ? `${tone.text ? `<div class="pz-tone-text notranslate">${esc(tone.text)}</div>` : ''}<div class="mw-acts"><button type="button" class="btn small" data-do="tone-edit">${esc(T('Edit Tone'))}</button><button type="button" class="btn small" data-do="tone-delete">${esc(T('Delete Tone'))}</button></div>` : '';
  }
  function openPick(id, button) {
    const p = now();
    if (id !== 'style') {
      const t = TRAITS.find((x) => x.id === id);
      if (!t) return;
      const items = [...(t.says.more ? [{ key: 'more', label: 'More', desc: t.more }] : []), { key: '', label: 'Default' }, { key: 'less', label: t.lessName || 'Less', desc: t.less }];
      popMenu(button, items.map((x) => ({ ...x, sel: p[id] === x.key })), async (it) => { await set(id, it.key); if (modalShows('personalization')) drawRows(); }, { cls: 'pz-menu' }); return;
    }
    const items = [...STYLES.map((x) => ({ key: x.id, label: x.name, desc: x.about, sel: p.style === x.id })), ...(p.tones.length ? [{ sep: true }, ...p.tones.map((x) => ({ key: x.id, label: x.name, desc: x.text.replace(/\s+/g, ' ').slice(0, 60), sel: p.style === x.id, nt: true }))] : []),
      ...(p.tones.length < TONES_MAX ? [{ sep: true }, { key: '+', label: 'Add Your Own Tone…' }] : [])];
    popMenu(button, items, async (it) => { editing = it.key === '+' ? { id: '', name: '', text: '' } : null; if (!editing) await set('style', it.key); if (modalShows('personalization')) drawRows(); }, { cls: 'pz-menu' });
  }
  async function saveTone() {
    const name = $('#pz-tone-name', el).value; const text = $('#pz-tone-text', el).value; const err = $('.pz-tone .mw-err', el);
    if (!name.trim()) { err.textContent = T('Give the tone a name.'); return; }
    if (editing.id) {
      const p = now(); if ([...STYLES, ...p.tones].some((x) => x.id !== editing.id && x.name.toLowerCase() === name.trim().toLowerCase())) { err.textContent = T('There is a tone with that name already.'); return; }
      const { id } = editing; await save(() => ({ personalization: { ...now(), tones: now().tones.map((x) => (x.id === id ? { id, name, text } : x)) } }));
    } else {
      const r = addTone(state.settings, name, text); if (r.error || now().tones.some((x) => x.id === r.id)) { err.textContent = T('There is a tone with that name already.'); return; }
      await save(r.patch);
    }
    editing = null; if (modalShows('personalization')) { drawRows(); $('#pz-style', el)?.focus({ preventScroll: true }); }
  }
  async function deleteTone() {
    const was = now(); const r = removeTone(state.settings, was.style); if (r.error) return;
    await save(r.patch); if (modalShows('personalization')) drawRows();
    undoToast(T('Deleted “{0}”', r.tone.name), async () => { await save(() => ({ personalization: { ...now(), tones: [...now().tones, r.tone], style: r.tone.id } })); if (modalShows('personalization')) drawRows(); });
  }
  async function reset() {
    if (await confirmDialog(T('Reset Personalization?'), T('The tone, its settings, your custom instructions and what you wrote about yourself go back to empty. Tones of your own stay.'), T('Reset'))) {
      await save(() => ({ instructions: '', personalization: { ...PERSONALIZATION, tones: now().tones } })); greet();
    }
    openPersonalization();
  }
  const greet = () => { if (!state.current?.messages?.length) renderMessages(); }; // (the home page says your name)

  function openPersonalization() {
    const p = now(); editing = null; const field = (id, label, hint, max) => `<div class="field"><label for="pz-${id}">${esc(T(label))}</label><input type="text" id="pz-${id}" class="notranslate" data-text="${id}" maxlength="${max}" value="${esc(p[id])}" placeholder="${esc(T(hint))}" spellcheck="false"></div>`;
    openModal(`<div class="pz"><h2>${esc(T('Personalization'))}</h2><p class="sub">${esc(T('How the AI writes to you, and who you are to it. It is part of every model’s own instructions, in every chat, also after a long chat was compacted.'))}</p>
      <label class="mm-row pz-on"><span>${esc(T('Use in Chats'))}<small>${esc(T('Turned off, it all stays here and no chat gets it.'))}</small></span><input type="checkbox" class="switch" id="pz-on" ${p.on ? 'checked' : ''}></label>
      <label class="mm-row pz-extra"><span>${esc(T('Extra Response Mode'))}<small>${esc(T('A real model answers every question, also the ones Comedy Harness answers by itself, like dice, math and /joke. Takes a little longer.'))}</small></span><input type="checkbox" class="switch" id="pz-extra" ${p.extra ? 'checked' : ''}></label>
      <div class="pz-rows"></div>
      <div class="field"><label for="pz-instructions">${esc(T('Custom Instructions'))}</label><textarea id="pz-instructions" class="notranslate" data-text="instructions" maxlength="${INSTRUCTIONS_MAX}" placeholder="${esc(T('e.g. Answer briefly. I use {0} and VS Code. Puns are mandatory.', osWords(state.info.platform).name))}">${esc(state.settings.instructions || '')}</textarea></div>
      ${field('nickname', 'Nickname', 'What should the AI call you?', NICK_MAX)}
      ${field('pronouns', 'Pronouns', 'they/them, unless you write others here', PRONOUNS_MAX)}
      ${field('occupation', 'Occupation', 'What do you do?', JOB_MAX)}
      <div class="field"><label for="pz-about">${esc(T('More About You'))}</label><textarea id="pz-about" class="notranslate" data-text="about" maxlength="${ABOUT_MAX}" placeholder="${esc(T('What you like, what matters to you, what to keep in mind'))}">${esc(p.about)}</textarea></div>
      <div class="modal-actions"><button type="button" class="btn danger" data-do="reset">${esc(T('Reset…'))}</button><span class="pz-said" role="status"></span><span class="spacer"></span><button type="button" class="btn primary" data-do="close">${esc(T('Done'))}</button></div></div>`, (box) => {
      el = $('.pz', box); drawRows();
      $('#pz-extra', el).onchange = (e) => set('extra', e.target.checked);
      $('#pz-on', el).onchange = async (e) => { await set('on', e.target.checked); if (modalShows('personalization')) drawRows(); greet(); };
      // What you type is saved a moment later, also when the window is closed right after the last key.
      const timers = {};
      el.addEventListener('input', (e) => {
        const f = e.target; const id = f.dataset?.text; if (!id) return; f.defaultValue = f.value; const { value } = f;
        clearTimeout(timers[id]); timers[id] = setTimeout(async () => { await (id === 'instructions' ? save({ instructions: value }) : set(id, value)); if (id === 'nickname') greet(); }, TYPING);
      });
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return; if (b.dataset.pick) { openPick(b.dataset.pick, b); return; }
        const act = b.dataset.do; if (act === 'close') closeModal(); else if (act === 'reset') await reset(); else if (act === 'tone-save') await saveTone(); else if (act === 'tone-delete') await deleteTone();
        else if (act === 'tone-cancel') { editing = null; drawTone(); } else if (act === 'tone-edit') { editing = { ...toneOf(now()) }; drawTone(); }
      };
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'pz-tone-name') { e.preventDefault(); saveTone(); } });
    });
    $('#modal').dataset.page = 'personalization';
  }
  return { openPersonalization };
}
