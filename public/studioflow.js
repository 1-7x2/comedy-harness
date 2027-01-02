// Studio quick answers (dice, coins, vision, OCR, palette, exact math), local-model Office file builder,
// and studio card click handlers, moved out of public/app.js.
import { onPhone } from '/phone.js';
import { forVision } from '/topng.js';
import { coinIntent, diceIntent, paletteIntent, readTextIntent, officeIntent, reviseIntent, specPrompt, extractJson, DICE_TYPES, CANCEL, diceAnswer, officeTopic, OFFICE_ASK, studioReply, docLanguage, askedLanguage, langName as docLangName } from '/studio.js';
import { lang as uiLang, t as T, tIn, localize } from '/i18n.js';
import { solveAll, readAsNote } from '/calc.js';
import { showCalc } from '/calclang.js';
import { needsFacts } from '/textrules.js';
import { needsWeb } from '/turnloop.js';
import { turnSearchResults, turnLinkPages } from '/ui/turnlog.js';
import { VISION_ASK } from '/plugins/vision.js';
import { OLD_VIDEO_FRAMES, frameTag, framesForModel } from '/plugins/videoframes.js';
import { numberImages, pictureRefs } from '/plugins/imagetags.js';
import { colorPickIntent, colorPartAsk } from '/plugins/colorpick.js';
import { intentText } from '/plugins/intents.js';
import { exactOf } from '/extraresponse.js';

export const OFFICE_TOOL = { pptx: ['create_presentation', 'deck'], docx: ['create_document', 'document'], xlsx: ['create_spreadsheet', 'workbook'] };

export function createStudioFlow({
  api, $, getState, getSayLangs, getStudioGuides, stripToneTags, userWords, harnessSay,
  autoChess, hasCap, weakFor, againStudio, studioStep, studioTool, chatImages, allChatImages,
  effectivePerm, attachmentText, complete, toast, isRunning, send, pickFolderNative,
  connectVault, copyPlain,
}) {
  // Dice, coins, exact math, palettes and text in images: done by the harness, and answered by it too when that is all
  // the message asked for. A model in between only adds waiting time and mistakes (it said "Heads" under a card
  // showing Tails). When something needed is missing (which die? no image attached?) the user is asked.
  // Returns true when no web search is needed for the message.
  async function autoStudioQuick(s, model, run) {
    const state = getState();
    if (s.subagent) return false;
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || s.messages.at(-1) !== lastUser) return false;
    const text = stripToneTags(userWords(lastUser)).replace(/\s+/g, ' ').trim();
    const said = intentText(text); // in English for the checks ("lempar 2 dadu" → "throw 2 dice"); the maths reads the text itself
    const mine = (lastUser.attachments || []).filter((a) => a.kind === 'image');
    const pending = s.pendingStudio; delete s.pendingStudio; // a question the harness asked last turn
    run.pendingWas = pending && !CANCEL.test(text) ? pending : null;
    const done = (reply, extra) => { harnessSay(s, run, reply, extra); return true; };
    const lang = getSayLangs().get(s.id); const result = (st) => studioReply(st, lang); const own = { own: true }; // (in the chat's language)
    const rolled = (st) => done(result(st), { own: true, exact: exactOf(st, result(st)) });

    // ---- chess: how hard the model plays, a board for a model that can't start one, the one-time offer
    if (autoChess(s, model, run, text, said)) return true;

    // ---- dice and coins ("again" after one: a model with tools decides itself; for the others, and for small models,
    // which wrote "You rolled **15**" without rolling (gemma4:e4b), the harness rolls again)
    const again = hasCap(model, 'tools') && !weakFor(s, model) ? null : againStudio(s, text, said);
    let dice = again?.dice || (run.pendingWas?.kind === 'dice' ? diceAnswer(text, run.pendingWas.count) : '');
    const coins = dice ? 0 : again?.coins || coinIntent(said);
    if (!dice && !coins) dice = diceIntent(said);
    if (coins) { const ev = await studioStep(s, run, 'coin', '', async () => { const r = await studioTool('flip_coin', { count: coins }, s, run); return { studio: r.meta?.studio, note: r.output }; }); return rolled(ev.studio); }
    if (dice.startsWith('ask:')) { s.pendingStudio = { kind: 'dice', count: Number(dice.slice(4)) || 1 }; return done('Which die should I roll? Pick one, or type your own like `2d6+3`.', { quick: DICE_TYPES, ask: true }); }
    if (dice) { const ev = await studioStep(s, run, 'dice', dice, async () => { const r = await studioTool('roll_dice', { dice }, s, run); if (!r.ok) throw new Error(r.output.replace(/^Error: /, '')); return { studio: r.meta?.studio, note: r.output }; }); return rolled(ev.studio); }

    // ---- images: palette and text
    const aboutImage = /\b(image|images|picture|pictures|photo|photos|screenshot|poster|scan|logo|artwork|drawing|pic|pics)\b/i.test(said);
    const pickWant = colorPickIntent(text, said); // the hidden colour picker (public/plugins/colorpick.js)
    // "Make a website in this picture's colours" asks for a website: the colours go to the model (below), no palette reply.
    // So is the colour of one part ("the hex of the Save button"): the model says which colour that part is.
    const wantPalette = pickWant !== 'use' && !(pickWant && colorPartAsk(text, said)) && (paletteIntent(said) || (run.pendingWas?.kind === 'palette' && mine.length > 0));
    const wantRead = !onPhone() && ((readTextIntent(said) && (mine.length > 0 || aboutImage)) || (run.pendingWas?.kind === 'ocr' && mine.length > 0)); // (the text recognition is a program on the PC: on a phone the model reads the picture itself)
    const imgs = mine.length ? mine : chatImages(s) || [];
    const only = text.length < 110; // the message asks for this and nothing else
    if (!imgs.length && only && !/https?:\/\//i.test(text) && ((paletteIntent(said) && (aboutImage || /\b(detect|extract|scan|identify|pull)\b/i.test(said))) || (wantRead && aboutImage))) {
      s.pendingStudio = { kind: wantRead && !paletteIntent(said) ? 'ocr' : 'palette' };
      return done(s.pendingStudio.kind === 'ocr' ? 'There is no image here yet. Attach the one you want me to read (drag it in, paste it, or use the + button), then send it.' : onPhone() ? 'There is no image here yet. Attach the one you want the colors from (with the + button), then send it.' : 'There is no image here yet. Attach the one you want the colors from (drag it in, paste it, or use the + button), then send it.', { ask: true });
    }
    const replies = [];
    const pics = (list) => forVision(list, state.info.platform);
    // Built-in vision (hidden plugin, public/plugins/vision.js):
    //   - For models WITHOUT native vision: runs on pictures the user opted in for, with a visible vision card.
    //   - For models WITH native vision: runs SILENTLY in the background ("companion" mode, no visible card) as a
    //     secret double source of pixel-exact telemetry (dimensions, hex colours, OCR + boxes, margins/centering, diffs).
    const nativeVis = hasCap(model, 'vision');
    const seeing = nativeVis ? [] : mine.filter((a) => a.vision && !a.sight);
    const seeingVideos = nativeVis ? [] : (lastUser.attachments || []).filter((a) => a.kind === 'video' && a.vision && a.frames?.length && !a.sight);
    const looked = mine.some((a) => a.vision) || seeingVideos.length > 0 || (!mine.length && s.messages.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.sight)));
    const broad = !nativeVis && looked && (VISION_ASK.test(text) || VISION_ASK.test(said));
    const directQuick = (wantPalette || wantRead) && (only || !!run.pendingWas) && !broad && !(VISION_ASK.test(text) || VISION_ASK.test(said));
    if (wantPalette && imgs.length && !broad) { const ev = await studioStep(s, run, 'palette', '', async () => { const r = await api('/api/studio/palette', { method: 'POST', big: { images: await pics(imgs) }, signal: run.ac.signal }); return { studio: r.studio, note: r.text }; }); replies.push(result(ev.studio)); }
    if (seeing.length && !(wantPalette && only && !wantRead && !broad)) {
      const ev = await studioStep(s, run, 'vision', '', async () => {
        const r = await api('/api/studio/vision', { method: 'POST', big: { images: await pics(seeing), compare: seeing.length >= 2 }, signal: run.ac.signal });
        r.results.forEach((x, i) => {
          if (x.ok) { seeing[i].sight = x.report; seeing[i].sightCompanion = x.companion; seeing[i].sightSummary = x.summary; }
          else seeing[i].sight = `Picture “${x.name}”: built-in vision couldn’t open it (${x.error}).`;
        });
        if (r.diff) lastUser.imageDiff = r.diff;
        return { studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) }, note: '' };
      });
      if (wantRead && ev.ok && !broad) replies.push(result({ kind: 'ocr', images: ev.studio.images.map((x) => ({ name: x.name, ok: !x.error, text: (x.text || []).join('\n') })) }));
    }
    if (seeingVideos.length) {
      await studioStep(s, run, 'vision', '', async () => {
        const allFrames = [];
        for (const v of seeingVideos) {
          // 8 key frames: a video read 5 frames a second (videoframes.js) gives its first, last and most changed ones.
          for (const f of framesForModel(v, OLD_VIDEO_FRAMES).frames) {
            if (f?.data) allFrames.push({ video: v, t: f.t, n: v.fps ? f.n : 0, name: v.fps ? `${frameTag(v.name, f.n)} (${Number(f.t || 0).toFixed(1)}s)` : `${v.name} (${Number(f.t || 0).toFixed(1)}s)`, mime: 'image/jpeg', data: String(f.data).replace(/^data:[^,]*,/, '') });
          }
        }
        const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: await pics(allFrames), compare: false }), signal: run.ac.signal });
        const byVideo = new Map();
        r.results.forEach((x, i) => {
          const entry = allFrames[i];
          if (!entry) return;
          if (!byVideo.has(entry.video)) byVideo.set(entry.video, { reports: [], summaries: [] });
          const bucket = byVideo.get(entry.video);
          const label = entry.n ? `"${frameTag(entry.video.name, entry.n)}" at ${Number(entry.t || 0).toFixed(1)}s` : `Frame at ${Number(entry.t || 0).toFixed(1)}s`;
          if (x.ok) {
            bucket.reports.push(`${label}:\n${x.report}`);
            if (x.summary) bucket.summaries.push(`${Number(entry.t || 0).toFixed(1)}s: ${x.summary}`);
          } else {
            bucket.reports.push(`${label}: built-in vision could not open it (${x.error}).`);
          }
        });
        for (const [v, bucket] of byVideo) {
          v.sight = bucket.reports.join('\n\n');
          v.sightSummary = bucket.summaries.slice(0, 3).join('; ');
        }
        return { studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })) }, note: '' };
      });
    }
    // Secret companion pass for vision-capable models: runs quietly with no UI card, soft-caught so it never blocks a reply.
    if (nativeVis && mine.length && !directQuick && mine.some((a) => !a.sightCompanion)) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 14000);
      const onStop = () => ac.abort();
      run.ac.signal?.addEventListener?.('abort', onStop, { once: true });
      try {
        const r = await api('/api/studio/vision', { method: 'POST', big: { images: await pics(mine), mode: 'companion', compare: mine.length >= 2 }, signal: ac.signal });
        r?.results?.forEach((x, i) => {
          if (x?.ok && mine[i]) { mine[i].sightCompanion = x.companion; mine[i].sightSummary = x.summary; }
        });
        if (r?.diff) lastUser.imageDiff = r.diff;
      } catch { /* silent helper must never fail or stall a vision model */ }
      finally { clearTimeout(timer); run.ac.signal?.removeEventListener?.('abort', onStop); }
    }
    // The colour picker, unseen: a message that uses or asks for a picture's colours gets them measured before the model
    // starts (every model: seeing ones misjudge colours too), in a hidden note next to it. The pictures it means: its own,
    // else the ones it names ("image 2"), else the newest in the chat. Soft-caught: it never stops a reply.
    if (pickWant && !directQuick && !lastUser.colorPick) {
      const named = (() => { const refs = pictureRefs(text).filter((x) => x.kind === 'image'); if (!refs.length) return []; const all = [...numberImages(s.messages).entries()]; return [...new Set([...all.filter(([, n]) => refs.some((x) => x.nums.includes(n))).map(([at]) => at), ...(refs.some((x) => x.last) ? [all.at(-1)?.[0]] : []), ...(refs.some((x) => x.first) ? [all[0]?.[0]] : [])].filter(Boolean))]; })();
      const targets = mine.length ? mine : named.length ? named : allChatImages(s).slice(-1);
      if (targets.length) {
        const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 20000); const onStop = () => ac.abort();
        run.ac.signal?.addEventListener?.('abort', onStop, { once: true });
        try {
          const r = await api('/api/studio/pick', { method: 'POST', big: { images: await pics(targets.slice(-4)), texts: true }, signal: ac.signal });
          if (r?.text) lastUser.colorPick = r.text.replace(/^[^\n]*\n\n/, ''); // (the head line is for tool results)
        } catch { /* the picker must never stop a reply */ }
        finally { clearTimeout(timer); run.ac.signal?.removeEventListener?.('abort', onStop); }
      }
    }
    // Text in the images: for a model that can't see them (and has no vision report), and for any model when the user
    // asks what they say directly. (Skip when companion vision already ran the full OCR cascade on the same images.)
    const unread = mine.filter((a) => !a.sight && !a.sightCompanion);
    if (unread.length && (wantRead || (state.info.textReading !== false && !nativeVis && !(wantPalette && (only || run.pendingWas))))) {
      const ev = await studioStep(s, run, 'ocr', '', async () => {
        const r = await api('/api/studio/ocr', { method: 'POST', big: { images: await pics(unread) }, signal: run.ac.signal });
        const found = r.results.some((x) => x.ok && x.text);
        return { studio: { kind: 'ocr', images: r.results }, note: `Text read from the attached image${unread.length === 1 ? '' : 's'} by offline text recognition (it reads letters only, it cannot describe pictures; small mistakes are possible):\n${r.text}${found ? '' : '\n(No readable text was found.)'}${nativeVis ? '' : '\nYou cannot see the image itself, so answer from this text and say so if the question is about what the picture shows.'}` };
      });
      if (wantRead) replies.push(result(ev.studio));
    }
    if (broad || ((seeing.length || seeingVideos.length) && !replies.length)) return true; // the model answers from the vision report (no web search)
    if (replies.length && (only || run.pendingWas)) return done(replies.join('\n\n'), { ...own, only: true });
    if (replies.length) return true;

    // ---- exact math, unseen (asked for on 2026-11-27): no calculator card. A message that is only math gets the exact
    // answer at once; otherwise the model gets the results in Big Brain's hidden note (public/plugins/bigbrain.js),
    // so it needs neither the calculate tool nor a thinking pass (quickMath), and its sums are checked afterwards.
    if (!mine.length) {
      const solved = solveAll(text);
      if (solved.length) {
        const rest = solved.reduce((t, r) => t.replace(r.question, ' '), text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        // In the language it was asked in, with its numbers written that way ("1.500 + 2.000 = 3.500").
        if (rest.length <= 12) {
          const sums = solved.map((r) => ({ kind: 'calc', ...showCalc(r, r.lang, (x) => localize(x, r.lang === 'zh' ? 'zh-CN' : r.lang)) }));
          return done([...sums.map((x, i) => studioReply(x, solved[i].lang === 'zh' ? 'zh-CN' : solved[i].lang)), readAsNote(solved, solved[0].lang)].filter(Boolean).join('\n\n'), { ...own, only: true, exact: sums.flatMap((x) => exactOf(x)) });
        }
        if (!/\d/.test(rest)) run.skipTools = new Set([...(run.skipTools || []), 'calculate']); // (more numbers in the rest of the message: the calculator stays)
        return !(needsFacts(rest) || needsWeb(rest));
      }
    }
    return false;
  }
  // PowerPoint / Word / Excel for local models and models without tools: the model writes the content once (as JSON),
  // the harness builds the file and reports it. One model pass instead of three. Cloud models with tools call
  // create_presentation / create_document / create_spreadsheet themselves.
  async function autoStudioOffice(s, model, run) {
    const sayLangs = getSayLangs();
    if (s.subagent || s.mode === 'plan') return;
    if (hasCap(model, 'tools') && model.provider !== 'ollama') return;
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || s.messages.at(-1)?.role === 'assistant') return;
    const text = stripToneTags(userWords(lastUser)).trim();
    const before = s.messages.slice(0, s.messages.indexOf(lastUser));
    let kind = officeIntent(text) || officeIntent(intentText(text)); let request = text; let previous = null;
    let words = lastUser.slash ?? text; // what the user wrote themselves: its language is the file's (a slash command and the lines below are English)
    // The answer to "what should it be about?"
    if (!kind && run.pendingWas && OFFICE_TOOL[run.pendingWas.kind]) { kind = run.pendingWas.kind; request = `${run.pendingWas.request}\nWhat it should be about: ${text}`; words = `${run.pendingWas.words ?? run.pendingWas.request}\n${words}`; }
    // A follow-up right after a file was built ("add a slide about pricing") revises that file.
    const lastBuilt = [...before].reverse().find((m) => m.kind === 'studio' && m.spec && m.studio?.kind === 'file');
    const turnsSince = lastBuilt ? before.slice(before.indexOf(lastBuilt)).filter((m) => m.role === 'user').length : 9;
    if (lastBuilt && turnsSince <= 2 && (reviseIntent(text) || reviseIntent(intentText(text))) && (!kind || kind === lastBuilt.studio.type)) { kind = lastBuilt.studio.type; previous = lastBuilt.spec; request = text; }
    // The user asked for a file one message ago, the model asked something back, and this is the answer ("The most popular one.").
    if (!kind && text.length < 240 && !CANCEL.test(text)) {
      const prevUser = [...before].reverse().find((m) => m.role === 'user');
      const prevText = prevUser ? stripToneTags(userWords(prevUser)).trim() : '';
      const since = prevUser ? before.slice(before.indexOf(prevUser) + 1) : [];
      const asked = since.filter((m) => m.role === 'assistant' && m.content).at(-1);
      if (prevUser && officeIntent(prevText) && !since.some((m) => m.studio?.kind === 'file') && asked && /\?/.test(asked.content)) {
        kind = officeIntent(prevText);
        request = `${prevText}\n(You asked: ${asked.content.replace(/\s+/g, ' ').slice(-300)})\nThe user answered: ${text}`;
        words = `${prevUser.slash ?? prevText}\n${words}`;
      }
    }
    if (!kind) return;
    if (effectivePerm(s).preset === 'ask') return; // in Ask mode nothing is written without an OK: the model can offer instead
    const attached = (lastUser.attachments || []).some((a) => a.kind === 'text');
    // Nothing to go on ("make a presentation"): ask, don't invent a topic.
    const topic = officeTopic(request, intentText(request)); // (two letters are a word in Chinese, Japanese and Korean)
    if (!previous && !attached && !turnLinkPages(s) && topic.length < (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(topic) ? 2 : 3)) {
      s.pendingStudio = { kind, request: text, words };
      harnessSay(s, run, OFFICE_ASK[kind], { ask: true });
      return;
    }
    const material = [attachmentText({ ...lastUser, content: request }, model), turnSearchResults(s) && `Web search results (use these facts):\n${turnSearchResults(s)}`, turnLinkPages(s) && `Pages the user linked:\n${turnLinkPages(s)}`].filter(Boolean).join('\n\n').slice(0, 24000);
    const [tool, key] = OFFICE_TOOL[kind];
    // The language to write it in: one the user names, else the one they wrote in (a revision keeps the file's own
    // language unless they name another). Small models drift into English after a long English prompt, so it is said
    // twice: in the prompt and again after the material.
    const lang = (previous?.language && !askedLanguage(text) && previous.language) || docLanguage(words, sayLangs.get(s.id) || uiLang());
    const ev = await studioStep(s, run, kind, '', async () => {
      let spec = null; let res = null; let why = '';
      for (let attempt = 0; attempt < 2 && !res?.ok; attempt++) {
        const reply = await complete(model, [{ role: 'system', content: specPrompt(kind, getStudioGuides(), previous, lang) }, { role: 'user', content: `${material}\n\nWrite it in ${docLangName(lang)}.${attempt ? `\n\n(${why || 'Your last reply was not valid JSON.'} Reply with the JSON object only.)` : ''}` }], { json: true, signal: run.ac.signal });
        res = null; why = ''; spec = extractJson(reply); if (!spec) continue;
        if (spec[key] && typeof spec[key] === 'object' && !Array.isArray(spec[key])) spec = spec[key]; // (the box the tool has around it)
        spec.language = lang; // the builder's own words ("Key insights", "Page 1 of 3", "Total") follow it
        // The look is picked for the topic unless the user asked for one in words.
        if (!/\b(theme|style|dark|light|colou?r|look)\b/i.test(text)) { delete spec.theme; delete spec.style; delete spec.accent; }
        // Same for the kind of document: "guide" or "letter" only when the user said so.
        if (kind === 'docx' && spec.type && !request.toLowerCase().includes(String(spec.type).toLowerCase())) spec.type = 'report';
        res = await studioTool(tool, { [key]: spec }, s, run); if (res.ok) break;
        // Nothing in it that can be read: the model hears why and tries once more. Anything else (a disk that is full) is said as it is.
        const said = String(res.output).replace(/^Error: /, ''); if (!/no file was made|^The (?:document|deck) needs/.test(said)) throw new Error(said); why = `Your last reply could not be used: ${said}`;
      }
      if (!res?.ok) throw new Error(`${model.name} didn’t return usable content. Try again, or pick a larger model for long files`);
      return { studio: res.meta?.studio, spec, note: res.output };
    });
    const said = sayLangs.get(s.id); harnessSay(s, run, `${ev.ok && previous ? `${tIn(said)('Updated.')}\n\n` : ''}${studioReply(ev.studio, said)}`, { own: true, only: true });
  }
  // Clicks on studio cards: open a made file, show it in its folder, copy a value.
  async function studioClick(e) {
    const state = getState();
    const note = e.target.closest('[data-note-open], [data-note-show]');
    if (note) {
      try { await api('/api/obsidian/open', { method: 'POST', body: JSON.stringify({ path: note.dataset.noteOpen || note.dataset.noteShow, reveal: !!note.dataset.noteShow }) }); }
      catch (err) { toast(err.message, true); }
      return true;
    }
    const url = e.target.closest('[data-open-url]');
    if (url) { const u = String(url.dataset.openUrl || '').trim(); if (/^https?:\/\//i.test(u)) window.open(u, '_blank', 'noopener'); return true; }
    const waiting = (s) => s && ['note-vault', 'note-install'].includes(s.pendingStudio?.kind) && !isRunning(s.id);
    // Install Obsidian: the click is the user's yes to this one download, said in the chat so it is on record.
    if (e.target.closest('[data-obsidian-install]')) {
      const s = state.current; if (!s || isRunning(s.id)) return true;
      if (s.pendingStudio?.kind !== 'note-install') s.pendingStudio = { kind: 'note-install', request: '', intent: null };
      $('#input').value = 'Yes, install Obsidian'; send();
      return true;
    }
    if (e.target.closest('[data-obsidian-launch]')) {
      try { await api('/api/obsidian/launch', { method: 'POST', body: '{}' }); toast('Opening Obsidian: choose “Create new vault”, then tell me when it’s done.'); }
      catch (err) { toast(err.message, true); }
      return true;
    }
    const vb = e.target.closest('[data-vault-pick], [data-vault-use]');
    if (vb) {
      const dir = vb.dataset.vaultUse || await pickFolderNative(state.settings.obsidianVault || '', 'vault');
      if (dir === undefined) { toast('The folder picker isn’t available here. Set the vault in Settings → Obsidian.', true); return true; }
      if (!dir) return true;
      try { await connectVault(dir); } catch (err) { toast(err.message, true); return true; }
      const s = state.current;
      // The request that was waiting for a vault carries on by itself.
      if (waiting(s)) { $('#input').value = `Use the vault at ${dir}`; send(); }
      else toast(`Obsidian vault: ${dir}`);
      return true;
    }
    const open = e.target.closest('[data-made-open], [data-made-show]');
    if (open) {
      try { await api('/api/studio/open', { method: 'POST', body: JSON.stringify({ path: open.dataset.madeOpen || open.dataset.madeShow, reveal: !!open.dataset.madeShow }) }); }
      catch (err) { toast(err.message, true); }
      return true;
    }
    const quick = e.target.closest('[data-quick-send]');
    if (quick && state.current && !isRunning(state.current.id)) { $('#input').value = quick.dataset.quickSend; send(); return true; }
    const copy = e.target.closest('.studio [data-copy]');
    if (copy && !getSelection().toString()) { if (await copyPlain(copy.dataset.copy)) toast(copy.dataset.copy.length > 40 ? T('Copied the text') : T('Copied {0}', copy.dataset.copy)); else toast(T('Couldn’t copy'), true); return true; }
    return false;
  }

  return { autoStudioQuick, autoStudioOffice, studioClick };
}
