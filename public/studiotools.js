// The studio's tools as a chat uses them, moved out of public/app.js: made pictures, sounds, documents and 3D, looking at a
// picture again, listening to a sound. The tools themselves are in public/studio.js.
import { forVision } from '/topng.js';
import { STUDIO_MAKE, studioReply } from '/studio.js';
import { appName } from '/phone.js';
import { lang as uiLang, t as T, tl as Tl, ensureLang, localize } from '/i18n.js';
import { isStopword } from '/plugins/lang.js';
import { NOTE_ERRORS } from '/notes.js';
import { numberImages } from '/plugins/imagetags.js';
import { findSound, listenWindow, listenHeading, compareText, soundSheet } from '/plugins/hearing.js';
import { hearPcm, hearPair, keptSound } from '/hearing/page.js';
import { intentText, writtenIn } from '/plugins/intents.js';
import { chatPictures, findPicture, pictureListText } from '/lookback.js';
import * as CG from '/chess/game.js';
import { exactOf, extraNote, extraOn } from '/extraresponse.js';

export function createStudioTools({
  activeModel, api, appendMessageEl, chatSounds, chessLive, chessOfferedLast, dropMessageEl, effectivePerm, esc,
  hasCap, ic, lastUserMsg, modelInfo, needsApproval, physicalModelFor, renderAuxPane, scheduleUpdate, state, uid,
  userWords, waitFor, weakFor, turnFor,
}) {
  // All image attachments in a chat, in chronological order.
  function allChatImages(s) {
    return s.messages.filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.kind === 'image').map((a) => ({ name: a.name, mime: a.mime, data: a.data, msg: m.id })));
  }
  // Images a studio tool should look at: the named attachment, or the newest attached images in this chat.
  function chatImages(s, wanted) {
    const all = allChatImages(s);
    const name = String(wanted || '').trim().toLowerCase().replace(/^.*[\\/]/, '');
    if (name) { const hit = all.filter((a) => a.name.toLowerCase() === name || a.name.toLowerCase().replace(/\.[a-z0-9]+$/, '') === name.replace(/\.[a-z0-9]+$/, '')); if (hit.length) return hit; }
    if (wanted && /[\\/]|\.(png|jpe?g|gif|bmp|webp|tiff?)$/i.test(String(wanted)) && !all.some((a) => a.name.toLowerCase() === name)) return null; // a file on disk
    const last = all.at(-1)?.msg;
    return all.filter((a) => a.msg === last);
  }
  // ---- view_chat_image (public/lookback.js): a picture from earlier in the chat, again. Attached pictures come from the
  // chat itself (also folded or compacted messages); a tool's picture from the file it saved, read once and kept here
  // while the app is open. A model that sees gets the picture right after the result, in that turn only; one that does
  // not gets built-in vision's report of it.
  const viewCache = new Map(); // tool result message id -> { mime, data }
  const picturesOf = (s) => chatPictures(s?.messages || [], numberImages(s?.messages || []));
  function viewedPicture(s, r) {
    const v = r.viewImage; if (!v) return null;
    if (viewCache.has(r.id)) return viewCache.get(r.id);
    const p = v.kind === 'attached' ? picturesOf(s).find((x) => x.kind === 'attached' && x.n === v.n) : null;
    return p?.data ? { mime: p.mime || 'image/png', data: p.data } : null;
  }
  async function viewChatImage(s, tc, run) {
    const a = tc.args || {};
    const list = picturesOf(s);
    if (!String(a.image ?? '').trim()) return { ok: true, output: pictureListText(list) };
    const p = findPicture(list, a.image);
    if (!p) return { ok: false, output: `There is no picture "${a.image}" in this chat. ${pictureListText(list)}` };
    let pic = p.data ? { mime: p.mime || 'image/png', data: p.data } : null;
    if (!pic && p.path) {
      const read = async (file) => { const r = await api('/api/studio/image', { method: 'POST', body: JSON.stringify({ path: file }), signal: run?.ac?.signal }); return { mime: r.mime, data: r.data }; };
      try { pic = await read(p.path).catch((e) => { if (p.copy) return read(p.copy); throw e; }); } // (moved or deleted by the user: the chat's own copy)
      catch (e) { return { ok: false, output: `${p.ref} (${p.name}) could not be read again: ${e.message}. It may have been moved or deleted.` }; }
    }
    if (!pic?.data) return { ok: false, output: `${p.ref} (${p.name}) is no longer kept.` };
    const model = modelInfo(s.model) || activeModel();
    const view = { ref: p.ref, kind: p.kind, n: p.n, name: p.name, tool: p.tool || '', said: p.said || '', ...(p.path ? { path: p.path } : {}), msg: p.msg };
    const head = p.kind === 'attached' ? `${p.ref} (${p.name}), attached by the user${p.said ? ` with "${p.said}"` : ''}.` : `${p.ref} (${p.name}), from ${p.tool}.`;
    if (hasCap(model, 'vision')) return { ok: true, output: `${head} It is shown to you right after this result.`, viewImage: view, viewData: pic };
    // A model that can't see: built-in vision's report (measured when it was attached, or now).
    let sight = p.a?.sight || '';
    if (!sight) {
      try { const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: [{ name: p.name, mime: pic.mime, data: pic.data }] }), signal: run?.ac?.signal }); sight = r.text || r.report || ''; } catch { /* no report */ }
    }
    return { ok: true, output: `${head} This model can't see pictures, so here is Comedy Harness's built-in vision report of it (not 100% accurate). For a closer look, call look_at_image with image "${p.path || p.name}".\n\n${sight || '(built-in vision could not read it)'}`, viewImage: view };
  }
  // The card: "Looked again at" and the picture as a chip (its thumbnail and name); a click opens it.
  function lookBackCard(s, tc, res) {
    const v = res?.viewImage;
    if (!v) {
      const st = !res ? '<span class="t-status"><span class="spin"></span></span>' : res.ok === false ? `<span class="t-status bad">${esc(Tl('not found'))}</span>` : '';
      return `<div class="look-back">${ic('image', 'inl')}<span>${esc(T(tc.args?.image ? 'Looking again at a picture' : 'Listed the pictures in this chat'))}</span>${st}</div>`;
    }
    const att = v.kind === 'attached' ? picturesOf(s).find((x) => x.kind === 'attached' && x.n === v.n) : null;
    const thumb = att?.data ? `<img src="data:${esc(att.mime)};base64,${att.data}" alt="">` : v.path ? `<img alt="" data-md-src="${esc(v.path)}">` : ic('image');
    return `<div class="look-back">${ic('eye', 'inl')}<span>${esc(T('Looked again at'))}</span><button type="button" class="lb-chip" data-lookback="${esc(v.msg || '')}" title="${esc(v.path || v.name)}" data-keep="title">${thumb}<span class="notranslate">${esc(v.kind === 'attached' ? `${T('Image {0}', v.n)} · ${v.name}` : v.name)}</span></button></div>`;
  }
  function noteFile(s, st) {
    if (st?.kind !== 'file') return;
    s.artifacts ||= [];
    if (st.changed) s.artifacts = s.artifacts.filter((x) => x.type !== 'file' || x.path !== st.path);
    s.artifacts.push({ id: uid(), type: 'file', fileType: st.type, title: st.title || st.name, summary: st.detail, path: st.path, updatedAt: Date.now() });
    if (state.current?.id === s.id) renderAuxPane();
  }
  // listen_to_sound (the hidden hearing plugin): an attached sound decoded again from what the server kept, one part or
  // band of it measured, or two sounds side by side. Its picture goes to a vision model with the next message.
  async function listenToSound(s, tc) {
    const a = tc.args || {};
    const sounds = chatSounds(s);
    if (!sounds.length) return { ok: false, output: 'There is no measured sound in this chat. Ask the user to attach one.' };
    const pick = findSound(sounds, a.sound);
    if (!pick) return { ok: false, output: `No sound "${a.sound}" in this chat. The sounds here: ${sounds.map((x, i) => `${i + 1}. ${x.name}`).join('; ')}.` };
    const other = a.compare_with != null && String(a.compare_with).trim() ? findSound(sounds, a.compare_with) : null;
    if (a.compare_with != null && String(a.compare_with).trim() && !other) return { ok: false, output: `No sound "${a.compare_with}" to compare with. The sounds here: ${sounds.map((x, i) => `${i + 1}. ${x.name}`).join('; ')}.` };
    const model = modelInfo(s.model) || activeModel();
    const vision = hasCap(model, 'vision');
    const load = async (x) => {
      if (!x.a.soundId) throw new Error(`${x.name} was not kept, so it can't be measured again (attach it again)`);
      return keptSound(x.a.soundId, { seconds: x.a.hearing?.duration });
    };
    try {
      const pcm = await load(pick);
      const w = listenWindow(a, pcm.channels[0].length / pcm.sampleRate);
      if (other) {
        const pcm2 = await load(other);
        const w2 = listenWindow(a, pcm2.channels[0].length / pcm2.sampleRate);
        const r = await hearPair({ pcm, w }, { pcm: pcm2, w: w2 }, { picture: vision, names: [pick.name, other.name] });
        const [ha, hb] = r.hearings;
        const text = [listenHeading(pick.name, w, pick.kind), listenHeading(other.name, w2, other.kind), compareText({ name: pick.name, h: ha }, { name: other.name, h: hb }), soundSheet(pick.name, ha, { kind: pick.kind, picture: !!r.picture }), soundSheet(other.name, hb, { kind: other.kind, picture: !!r.picture })].join('\n\n');
        return { ok: true, output: text, ...(r.picture ? { shot: r.picture, soundShot: true } : {}) };
      }
      const title = w.lo || w.hi ? `SPECTROGRAM (LOG Hz): ${w.lo ? `ABOVE ${Math.round(w.lo)} Hz` : ''}${w.lo && w.hi ? ', ' : ''}${w.hi ? `BELOW ${Math.round(w.hi)} Hz` : ''}` : undefined;
      const r = await hearPcm(pcm, { ...w, picture: vision, title, keep: true });
      return { ok: true, output: `${listenHeading(pick.name, w, pick.kind)}\n\n${soundSheet(pick.name, r.hearing, { kind: pick.kind, picture: !!r.picture })}`, ...(r.picture ? { shot: r.picture, soundShot: true } : {}) };
    } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  }
  async function runStudioTool(s, tc, run, asst) {
    const a = tc.args || {};
    if (run.skipTools?.has(tc.name)) return { ok: false, output: 'Comedy Harness already did this for the latest message; the result is attached to it. Do not do it again: answer with that result.' };
    const eff = effectivePerm(s);
    const ask = async (as) => {
      if (!needsApproval(s, as)) return true;
      const decision = await waitFor(s, tc, run, asst);
      if (decision === 'always') { (s.allowedTools ||= []).includes(tc.name) || s.allowedTools.push(tc.name); }
      return decision === 'once' || decision === 'always';
    };
    try {
      if (tc.name === 'detect_palette' || tc.name === 'read_image_text' || tc.name === 'look_at_image') {
        let want = tc.name === 'look_at_image' ? (a.image ?? a.path ?? a.file) : (a.image ?? a.path);
        // A small model often calls these with no image at all: with none in the chat, the one image file the user's
        // message names is the one meant (qwen2.5:3b called look_at_image {} for "Look at settings-screen.png").
        if (!want && !chatImages(s).length) {
          const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
          const named = [...new Set(String(lastUser ? userWords(lastUser) : '').match(/(?:[A-Za-z]:[\\/][^\n"'<>|?*]*?|[\w.\\/-]*?)[\w-]+\.(?:png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/gi) || [])].map((x) => x.trim());
          if (named.length === 1) { want = named[0]; tc.args = { ...a, image: want }; }
        }
        let imgs = chatImages(s, want);
        const post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body), signal: run.ac.signal });
        const seeArgs = { region: a.region, points: a.points, show: a.show, findText: a.find_text || a.findText || '' };
        if (tc.name === 'look_at_image' && (a.compare || a.show === 'diff')) {
          // Comparing two images: each side can be a chat attachment or a file path on disk (or latest two chat images).
          const wantB = a.compare ? String(a.compare) : '';
          const aImgs = want ? chatImages(s, want) : null;
          const bImgs = wantB ? chatImages(s, wantB) : null;
          const payload = { ...seeArgs, compare: true };
          const baseList = [];
          const pathList = [];
          if (want) {
            if (aImgs === null) {
              if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: String(want) } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
              pathList.push(String(want));
            } else if (aImgs.length) baseList.push(aImgs[0]);
          }
          if (wantB) {
            if (bImgs === null) {
              if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: wantB } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
              pathList.push(wantB);
            } else if (bImgs.length) baseList.push(bImgs[0]);
          }
          if (!want && !wantB) {
            const two = allChatImages(s).slice(-2);
            baseList.push(...two);
          } else if (baseList.length === 1 && !pathList.length) {
            const other = allChatImages(s).filter((x) => x.name !== baseList[0].name).at(-1);
            if (other) baseList.push(other);
          }
          if (baseList.length + pathList.length < 2) return { ok: false, output: 'Need two images to compare: attach two images, or pass image and compare file paths.' };
          if (baseList.length) payload.images = await forVision(baseList, state.info.platform);
          if (pathList.length) { payload.paths = pathList; payload.workspace = s.workspace; }
          const r = await post('/api/studio/vision', payload);
          return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
        }
        if (imgs === null) { // an image file on disk: the same rules as reading any other file
          if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: String(want) } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
          if (tc.name === 'read_image_text') { const res = await post('/api/tools/read_image_text', { args: { path: String(want) }, workspace: s.workspace, sessionId: s.id }); return { ...res, studio: res.meta?.studio }; }
          if (tc.name === 'detect_palette') { const r = await post('/api/studio/palette', { path: String(want), workspace: s.workspace, count: a.count, method: a.method }); return { ok: true, output: r.text, studio: r.studio }; }
          const r = await post('/api/studio/vision', { path: String(want), workspace: s.workspace, ...seeArgs });
          return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
        }
        if (!imgs.length) return { ok: false, output: 'There is no image in this chat to look at. Ask the user to attach one, or give a file path.' };
        const pics = await forVision(imgs, state.info.platform);
        if (tc.name === 'detect_palette') { const r = await post('/api/studio/palette', { images: pics, count: a.count, method: a.method }); return { ok: true, output: r.text, studio: r.studio }; }
        if (tc.name === 'look_at_image') {
          const r = await post('/api/studio/vision', { images: pics.slice(-4), ...seeArgs, compare: pics.length >= 2 });
          return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
        }
        const r = await post('/api/studio/ocr', { images: pics });
        return { ok: true, output: r.text, studio: { kind: 'ocr', images: r.results } };
      }
      if (tc.name === 'pick_color') {
        // The colour picker (hidden plugin): a chat picture ("image 2", its name, or the newest) or an image file.
        let want = a.image ?? a.path ?? a.file;
        if (!want && !chatImages(s).length) {
          const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
          const named = [...new Set(String(lastUser ? userWords(lastUser) : '').match(/(?:[A-Za-z]:[\\/][^\n"'<>|?*]*?|[\w.\\/-]*?)[\w-]+\.(?:png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/gi) || [])].map((x) => x.trim());
          if (named.length === 1) { want = named[0]; tc.args = { ...a, image: want }; }
        }
        const imgs = chatImages(s, want);
        const args = { points: a.points, region: a.region, findText: a.find_text || a.findText || '', formats: a.formats };
        let r;
        if (imgs === null) {
          if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: String(want) } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
          r = await api('/api/studio/pick', { method: 'POST', body: JSON.stringify({ path: String(want), workspace: s.workspace, ...args }), signal: run.ac.signal });
        } else {
          if (!imgs.length) return { ok: false, output: 'There is no image in this chat to pick colours from. Ask the user to attach one, or give a file path.' };
          r = await api('/api/studio/pick', { method: 'POST', body: JSON.stringify({ images: await forVision(imgs.slice(want ? 0 : -1).slice(-4), state.info.platform), ...args }), signal: run.ac.signal });
        }
        return { ok: true, output: r.text, studio: { kind: 'pick', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })) } };
      }
      if (STUDIO_MAKE.includes(tc.name)) {
        // Saving to the app's own Documents folder needs no OK (except in Ask mode); a chosen path follows the file-writing rules.
        const asWrite = a.path ? { name: 'write_file', args: { path: String(a.path) } } : null;
        if (!s.allowedTools?.includes(tc.name) && (asWrite ? !(await ask(asWrite)) : eff.preset === 'ask' && !(await ask({ name: tc.name, args: {} })))) return { ok: false, denied: true, output: 'The user denied saving that file. Ask what they would prefer.' };
      }
      scheduleUpdate(s, asst);
      const res = await api(`/api/tools/${tc.name}`, { method: 'POST', body: JSON.stringify({ args: a, workspace: s.workspace, sessionId: s.id, confirmed: true, turn: turnFor(s) }), signal: run.ac.signal });
      if (res.meta?.studio) noteFile(s, res.meta.studio);
      // A roll or a flip a small model asked for ("again"): the harness says the result itself, exactly, and the
      // model's turn ends there (small models misread them: "Heads" under a card showing Tails).
      if (['roll_dice', 'flip_coin'].includes(tc.name) && res.ok !== false && res.meta?.studio && weakFor(s, physicalModelFor(s))) {
        const said = studioReply(res.meta.studio, sayLangs.get(s.id));
        if (extraOn(state.settings)) { run.extra = { text: said, exact: exactOf(res.meta.studio, said) }; run.skipTools = new Set([...(run.skipTools || []), tc.name]); return { ...res, studio: res.meta.studio }; } // (the model says it, and it is checked)
        run.sayAfter = said; return { ...res, studio: res.meta.studio, stop: true };
      }
      return { ...res, studio: res.meta?.studio };
    } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  }
  // One studio step the harness runs itself, shown as a card in the chat.
  async function studioStep(s, run, what, detail, work) {
    const ev = { id: uid(), role: 'event', kind: 'studio', what, detail, pending: true, ts: Date.now() };
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
    try {
      const r = await work();
      ev.studio = r.studio; ev.note = r.note; ev.ok = true;
      if (r.spec) ev.spec = r.spec;
      noteFile(s, r.studio);
    } catch (e) {
      if (run.ac.signal.aborted || e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); dropMessageEl(ev.id); throw e; }
      ev.ok = false;
      ev.studio = { kind: 'error', title: { pptx: 'Couldn’t build the presentation', docx: 'Couldn’t build the document', xlsx: 'Couldn’t build the spreadsheet', ocr: 'Couldn’t read the image', palette: 'Couldn’t scan the colors', vision: 'Built-in vision couldn’t look at the image', ...NOTE_ERRORS }[what] || 'That didn’t work.', message: e.message };
      ev.note = `${ev.studio.title}: ${e.message}. Tell the user plainly that it failed and why; do not pretend it worked.`;
    }
    delete ev.pending;
    scheduleUpdate(s, ev);
    return ev;
  }
  // (turn: which message it belongs to, so Rewind takes its file back)
  const studioTool = (name, args, s, run) => api(`/api/tools/${name}`, { method: 'POST', body: JSON.stringify({ args, workspace: s.workspace, sessionId: s.id, confirmed: true, turn: turnFor(s) }), signal: run.ac.signal });
  // A reply written by the harness itself: exact, instant, and nothing for a small model to get wrong. own: it is in the
  // chat's language already (studioReply, noteReply).
  function studioSay(s, text, { own = false, ...extra } = {}) {
    const m = { id: uid(), role: 'assistant', content: own ? text : localize(text, sayLangs.get(s.id)), reasoning: '', toolCalls: [], model: { provider: 'studio', name: appName() }, ts: Date.now(), streaming: false, direct: true, ...extra };
    s.messages.push(m);
    if (state.current?.id === s.id) appendMessageEl(s, m);
    return m;
  }
  // What the harness has to say about the user's message: it says it itself and the turn ends there, or, with Extra Response
  // Mode on, the model says it (public/extraresponse.js). ask: a question back. exact: what has to be in the reply (exactOf).
  // only: there is nothing else to do, so the model gets no tools (small ones would do the work a second time).
  function harnessSay(s, run, text, { exact = [], ask = false, only = ask, ...extra } = {}) {
    const m = extraOn(state.settings) && lastUserMsg(s);
    if (!m) { studioSay(s, text, extra); run.final = true; return; }
    const said = extra.own ? text : localize(text, sayLangs.get(s.id));
    m.harnessSaid = extraNote(said, { ask }); run.extra = { text: said, exact, only, quick: extra.quick };
    run.skipTools = new Set([...(run.skipTools || []), 'roll_dice', 'flip_coin']);
  }
  // The language the harness writes its own replies in (studioSay: dice, notes, "which die?"): the one the user wrote
  // in when the app has a dictionary for it ("lempar dadu" → Indonesian, "サイコロを振って" → Japanese), English for an
  // English message, and the app's language (Settings → Language) when the message doesn't show one ("d20").
  const sayLangs = new Map(); // chat id -> language code for this turn
  async function sayLangFor(text) {
    const t = String(text || '');
    const ui = uiLang();
    const l = writtenIn(t);
    let want = ui;
    if (l === 'en') { if ((t.toLowerCase().match(/[a-z']+/g) || []).some((w) => isStopword(w, 'en'))) want = 'en'; }
    else if (l === 'zh') want = 'zh-CN';
    else if (l) want = l;
    return want === 'en' || (await ensureLang(want)) ? want : ui;
  }
  // ---- the harness's own actions a model calls itself (public/studio.js HARNESS_ACTIONS: dice, coin, chess board)
  // A local model's prompt is kept small, so it gets one only when the chat is about it: a roll or a flip in the last
  // few messages ("again", "one more", "the same with two dice"), or chess in the message (or "yes" to the offer).
  function harnessWanted(s, n) {
    if (n === 'start_chess') { const lu = lastUserMsg(s); const w = lu ? userWords(lu) : ''; return CG.chessTalk(w, intentText(w)) || chessOfferedLast(s); }
    const kind = n === 'roll_dice' ? 'dice' : 'coin';
    return s.messages.slice(-10).some((m) => (m.role === 'event' && m.kind === 'studio' && m.what === kind && !m.pending) || (m.role === 'tool' && m.toolName === n));
  }
  // "Again" right after a roll or a flip, for a model that can't call roll_dice / flip_coin (or a small one): the same roll or flip.
  const AGAIN = /^\s*(again|one more( time)?|once more|do it again|(roll|flip|throw|toss)( it| them| that)? again|another( one| roll| flip)?|re-?roll|re-?flip|same again|lagi|sekali lagi|ulangi?|encore( une fois)?|otra vez|de nuevo|nochmal|noch einmal|de novo|outra vez|ещё( раз)?|еще( раз)?|もう一回|もう一度|다시|한 번 더|再来一次|再来|再一次)(?=$|[\s,.!?！。、~])/i;
  function againStudio(s, text, said) {
    if (text.length > 40 || !(AGAIN.test(text) || AGAIN.test(said))) return null;
    const at = s.messages.findLastIndex((m) => m.role === 'user');
    for (let i = at - 1; i >= Math.max(0, at - 8); i--) {
      const m = s.messages[i];
      if (m.role === 'user') break;
      const st = (m.role === 'event' && m.kind === 'studio') || (m.role === 'tool' && ['roll_dice', 'flip_coin'].includes(m.toolName)) ? m.studio : null;
      if (st?.kind === 'dice' && st.expression) return { dice: st.expression };
      if (st?.kind === 'coin' && st.flips?.length) return { coins: st.flips.length };
    }
    return null;
  }
  // What the harness adds after the model's steps: the result of a roll or flip a small model asked for (said exactly),
  // and under the reply that offered a chess game (once per chat), a /chess button.
  function afterHarnessTurn(s, run) {
    if (run.sayAfter) studioSay(s, run.sayAfter, { own: true });
    if (run.extra?.quick) { const reply = s.messages.at(-1); if (reply?.role === 'assistant' && reply.content) reply.quick = run.extra.quick; } // (the buttons under a question back)
    if (run.chessOffer && !chessLive(s)) {
      const reply = s.messages.at(-1);
      if (reply?.role === 'assistant' && reply.content) { reply.chessOffer = true; reply.quick = [...(reply.quick || []), '/chess']; }
    }
  }

  return {
    afterHarnessTurn, againStudio, allChatImages, chatImages, harnessSay, harnessWanted, listenToSound, lookBackCard, noteFile,
    picturesOf, runStudioTool, sayLangFor, sayLangs, studioSay, studioStep, studioTool, viewCache, viewChatImage,
    viewedPicture,
  };
}
