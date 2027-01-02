// Obsidian notes flow (vault lookup, install step, note tools and autoNotes),
// moved out of public/app.js.
import { onPhone } from '/phone.js';
import { NOTE_WRITE, noteIntent, noteTopic, messagePath, notePrompt, appendPrompt, noteReply, NOTE_ASK, EXISTS_CHOICES, existsChoice, asksForNote, vaultLabels } from '/notes.js';
import { extractJson, studioReply, docLanguage, langName } from '/studio.js';
import { asksAbout } from '/abilities.js';
import { intentText } from '/plugins/intents.js';
import { turnSearchResults, turnLinkPages } from '/ui/turnlog.js';
import { tIn, lang as uiLang } from '/i18n.js';

export const squashName = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
export const INSTALL_NO = /^(no|nope|nah|not now|later|don'?t|do not|never|skip|tidak|gak|nggak|ga)\b|\b(myself|i'?ll do it|i will do it|sendiri)\b/i;
export const INSTALL_YES = /^(yes|yeah|yep|ya|iya|sure|ok|okay|go ahead|go|do it|please|pls)\b|\binstall\b/i;

export function createNotesFlow({
  api, getState, getSayLangs, effectivePerm, waitFor, scheduleUpdate, putSettings, studioStep,
  dropMessageEl, stripToneTags, userWords, harnessSay, hasCap, toast, uid, appendMessageEl,
  complete, attachmentText, turnFor,
}) {
  // ------------------------------------------------------------------ Obsidian notes (see notes.js and lib/obsidian.js)
  // Small local models fumble note tools: they search the web and then ask "shall I proceed?", call the wrong tool,
  // refuse, or stream the whole note as JSON text into an approval prompt. So, like Office files, the harness does the
  // file work: the model writes the text once (JSON), the server builds and saves the note, and a card shows the result.
  // Link, search and folder requests need no model at all. Cloud models with tools get the note_* tools and the guide.
  const noteTool = (name, args, s, run) => api(`/api/tools/${name}`, { method: 'POST', body: JSON.stringify({ args, workspace: s.workspace, sessionId: s.id, confirmed: true, turn: turnFor(s) }), signal: run?.ac.signal });
  let vaultCache = { ws: null, at: 0, info: null };
  function clearVaultCache() { vaultCache = { ws: null, at: 0, info: null }; }
  async function vaultStatus(ws, fresh) {
    if (!fresh && vaultCache.ws === ws && Date.now() - vaultCache.at < 15000) return vaultCache.info;
    try { const info = await api(`/api/obsidian?workspace=${encodeURIComponent(ws || '')}`); vaultCache = { ws, at: Date.now(), info }; return info; } catch { return null; }
  }
  async function runNoteTool(s, tc, run, asst) {
    if (NOTE_WRITE.includes(tc.name) && !s.allowedTools?.includes(tc.name) && effectivePerm(s).preset === 'ask') {
      const decision = await waitFor(s, tc, run, asst);
      if (decision === 'always') (s.allowedTools ||= []).push(tc.name);
      else if (decision !== 'once') return { ok: false, output: 'The user denied writing to the vault. Ask what they would prefer.' };
    }
    scheduleUpdate(s, asst);
    try { const res = await noteTool(tc.name, tc.args || {}, s, run); return { ...res, studio: res.meta?.studio }; } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  }
  // The vault named in a message ("…in my vault at C:\Users\me\Notes"): the longest existing folder in that text.
  async function vaultFromMessage(text) {
    let p = messagePath(text);
    for (let i = 0; p && i < 8; i++) {
      try { const r = await api('/api/obsidian/check', { method: 'POST', body: JSON.stringify({ path: p }) }); if (r.vault?.ok) return r.vault; } catch { /* try a shorter one */ }
      p = p.includes(' ') ? p.replace(/\s+\S*$/, '').replace(/[.,!?;:]+$/, '') : '';
    }
    return null;
  }
  async function connectVault(dir) {
    await putSettings({ obsidianVault: dir });
    clearVaultCache();
  }
  // No vault connected: the vaults the Obsidian app has on this PC are listed (its own vault list; a folder that only
  // has a .obsidian folder in it doesn't count), and when there are none, the emergency search: REA reads the installed
  // Obsidian to learn where it keeps that list now (lib/obsidian.js reaVaultHunt). The only vault is used right away.
  // Otherwise the user picks one, installs Obsidian first (only with a yes: it is a download), or creates a vault in
  // Obsidian first. Returns the vault status once one is connected, or null after asking.
  async function findVaultFor(s, run, { request, intent, fresh, broken, ask }) {
    const signal = run.ac.signal;
    const ev = await studioStep(s, run, 'vault-scan', '', async () => {
      // Read fresh each time: a vault created in Obsidian a minute ago must count, or "the only vault" could be wrong.
      const info = await api(`/api/obsidian?scan=1&fresh=1&workspace=${encodeURIComponent(s.workspace || '')}`, { signal });
      return { studio: { kind: 'vault-needed', found: info.found || [], installed: info.installed !== false, canInstall: !!info.canInstall, via: info.installVia || '', size: info.download?.size || '' } };
    });
    if (!ev.ok) { ev.studio = { kind: 'vault-needed', found: [], installed: true }; scheduleUpdate(s, ev); } // the folder picker still works
    let found = ev.studio.found || [];
    if (!found.length && ev.studio.installed) {
      ev.pending = true; ev.what = 'vault-hunt'; scheduleUpdate(s, ev);
      let hunted = null;
      try { hunted = await api('/api/obsidian/hunt', { method: 'POST', body: JSON.stringify({ fresh: !!fresh }), signal }); }
      catch (e) { if (signal.aborted || e.name === 'AbortError') { const i = s.messages.indexOf(ev); if (i >= 0) s.messages.splice(i, 1); dropMessageEl(ev.id); throw e; } }
      delete ev.pending;
      found = hunted?.vaults || [];
      ev.studio = { ...ev.studio, found, hunted: true, usedRea: !!hunted?.usedRea };
      scheduleUpdate(s, ev);
    }
    if (found.length === 1 && !broken) {
      await connectVault(found[0].path);
      const st = await vaultStatus(s.workspace, true);
      if (st?.vault?.ok) {
        ev.studio = { kind: 'vault-needed', connected: st.vault.name, auto: true }; scheduleUpdate(s, ev);
        for (const m of s.messages) if (m !== ev && m.studio?.kind === 'vault-needed' && !m.studio.connected) { m.studio = { ...m.studio, connected: st.vault.name }; scheduleUpdate(s, m); } // the earlier question is answered
        return st;
      }
    }
    const c = ev.studio;
    const searched = c.hunted ? ` (its vault list is empty${c.usedRea ? ', and REA checked where this Obsidian keeps that list' : ''})` : '';
    const reply = broken ? `Your vault folder \`${broken.path}\` can’t be used. ${broken.error} ${found.length ? 'Pick a vault above, then I’ll carry on.' : 'Pick it again above, then I’ll carry on.'}`
      : found.length > 1 ? `Your Obsidian app has ${found.length} vaults${c.hunted && c.usedRea ? ' (found with REA’s help)' : ''}. Which one should notes go to? Pick it above, or tell me its name, and I’ll carry on with your request.`
        : found.length ? 'Which Obsidian vault should notes go to? Pick it above, and I’ll carry on with your request.'
          : !c.installed ? `I couldn’t find Obsidian or any Obsidian vault on this PC. Notes are made for Obsidian, so please install it first. ${c.canInstall ? `I can do it for you: ${c.via === 'release' ? '**Install Obsidian** above downloads it from Obsidian’s own GitHub page, checks it and installs it. Or you can' : `**Install Obsidian** above downloads its installer from obsidian.md (${c.size || 'about 340 MB'}) and installs it with winget. Or you can`}` : 'You can'} download it yourself from [obsidian.md](https://obsidian.md/download). After that I’ll make the note.`
            : `Obsidian is installed, but it has no vault yet${searched}. Please create one first: open Obsidian and choose **Create new vault** (**Open Obsidian** above). Tell me when it’s done and I’ll make the note.`;
    ask(reply, { kind: !found.length && !c.installed && c.canInstall ? 'note-install' : 'note-vault', request, intent });
    return null;
  }
  // Installs Obsidian (winget, on the server) after the user said yes. True when it is installed.
  async function installObsidianStep(s, run) {
    const ev = await studioStep(s, run, 'obsidian-install', '', async () => {
      const r = await api('/api/obsidian/install', { method: 'POST', body: '{}', signal: run.ac.signal });
      if (!r.ok) throw new Error(String(r.output || 'winget didn’t finish').split('\n').slice(-2).join(' '));
      return { studio: { kind: 'note-installed', already: !!r.already, via: [...s.messages].reverse().find((m) => m.studio?.kind === 'vault-needed')?.studio?.via || '' }, note: 'Obsidian is installed now.' };
    });
    return ev.ok;
  }
  async function autoNotes(s, model, run) {
    const state = getState();
    const sayLangs = getSayLangs();
    if (s.subagent || s.automation || onPhone()) return; // (notes are files in a vault on a PC)
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || s.messages.at(-1)?.role === 'assistant') return;
    let text = stripToneTags(userWords(lastUser)).replace(/\s+/g, ' ').trim();
    const pend = String(run.pendingWas?.kind || '').startsWith('note') ? run.pendingWas : null;
    const said = intentText(text); // "buat catatan tentang tomat" → "make note tentang tomat"
    if (!pend && !noteIntent(text, { vault: true }) && !noteIntent(said, { vault: true })) return; // the cheap check first: most messages are not about notes
    // "Can you make notes in Obsidian?" asks whether it can, not for a note: the model answers (with the feature list).
    // "Can you make a note about tomatoes?" has a topic, so it is a request.
    // In another language the question's own words would count as a "topic" ("Kannst du Notizen in Obsidian machen?"),
    // so it is also read in English, and a "what can you do?" in the same message always makes it a question.
    if (!pend && asksAbout(text) && (noteTopic(text, {}).length < 3 || noteTopic(said, {}).length < 3 || /\bwhat can you do\b/i.test(said))) return;
    const say = (reply, extra) => harnessSay(s, run, reply, { only: true, ...extra });
    const result = (ev) => say(ev.ok ? noteReply(ev.studio, tIn(sayLangs.get(s.id))) : studioReply(ev.studio, sayLangs.get(s.id)), { own: true }); // (in the chat's language)
    const words = [pend?.words, lastUser.slash ?? text].filter(Boolean).join('\n'); // what the user wrote themselves: its language is the note's
    const inTheirs = () => { const l = docLanguage(words, sayLangs.get(s.id) || uiLang()); return l === 'en' ? '' : `\n\nWrite it in ${langName(l)}.`; };
    const ask = (reply, pending, extra) => { s.pendingStudio = { ...pending, words }; say(reply, { ask: true, ...extra }); };
    const tools = hasCap(model, 'tools') && model.provider !== 'ollama'; // cloud models with tools write notes themselves
    let st = await vaultStatus(s.workspace, !!pend);
    let intent = null; let request = text;
    // ---- answers to a question asked last turn
    // (to "which vault?", "install Obsidian?" or "make a vault first": a short reply, not a new request)
    const answering = (pend?.kind === 'note-vault' && (text.length < 120 || !!messagePath(text)))
      || (pend?.kind === 'note-install' && (INSTALL_YES.test(text) || INSTALL_NO.test(text) || !!messagePath(text) || /\b(done|installed|finished|ready|sudah|udah)\b/i.test(text)));
    if (answering) {
      if (pend.kind === 'note-install' && INSTALL_NO.test(text)) return say('OK, nothing was installed. When you have Obsidian (free, from [obsidian.md](https://obsidian.md/download)), ask me again and I’ll find your vault.');
      if (pend.kind === 'note-install' && INSTALL_YES.test(text)) { // the user said yes to this one download
        if (!(await installObsidianStep(s, run))) return ask('Installing didn’t work. You can download Obsidian yourself from [obsidian.md](https://obsidian.md/download): tell me when it’s installed and I’ll carry on.', { kind: 'note-vault', request: pend.request, intent: pend.intent });
        st = await findVaultFor(s, run, { request: pend.request, intent: pend.intent, fresh: true, ask });
        if (!st) return;
      }
      if (!st?.vault?.ok) { const v = await vaultFromMessage(text); if (v) { await connectVault(v.path); st = await vaultStatus(s.workspace, true); } }
      if (!st?.vault?.ok) { // the name of a vault from the list ("the 1_7x2 one")
        const offered = [...s.messages].reverse().find((m) => m.studio?.kind === 'vault-needed' && !m.studio.connected)?.studio?.found || [];
        const said = squashName(text);
        const hit = vaultLabels(offered).filter((v) => squashName(v.name).length >= 3 && (said.includes(squashName(v.label)) || said.includes(squashName(v.name))));
        if (hit.length === 1) { await connectVault(hit[0].path); st = await vaultStatus(s.workspace, true); }
      }
      intent = pend.intent || { kind: 'create', title: '', folder: '', tags: [], links: [] }; request = pend.request || text;
      if (st?.vault?.ok) {
        const card = [...s.messages].reverse().find((m) => m.studio?.kind === 'vault-needed' && !m.studio.connected);
        if (card) { card.studio = { ...card.studio, connected: st.vault.name, unlinked: st.vault.linked === false }; scheduleUpdate(s, card); } // a folder picked by hand may not be in Obsidian's list
        if (!pend.request) return ask(`Connected your vault **${st.vault.name}**. ${NOTE_ASK.topic}`, { kind: 'note-topic', intent, request: 'Make a Note' });
      } // still none ("done" before a vault exists): looked for again below
    } else if (pend?.kind === 'note-topic') { intent = pend.intent.kind === 'search' ? { kind: 'search', query: text } : pend.intent; request = `${pend.request}\nWhat the note should be about: ${text}`; }
    else if (pend?.kind === 'note-which') { const pair = pend.intent?.pair || ['', '']; intent = pend.intent.kind === 'link' ? { ...pend.intent, pair: pend.slot === 0 ? [text, pair[1]] : [pair[0], text] } : { ...pend.intent, note: text.replace(/^["“]|["”]$/g, '') }; request = pend.request; }
    else if (pend?.kind === 'note-missing' && /^(yes|yeah|yep|sure|ok|okay|create|make)\b/i.test(text)) { intent = { kind: 'create', title: pend.intent.note, folder: '', tags: [], links: [] }; request = pend.request; }
    else if (pend?.kind === 'note-confirm' && /^(yes|yeah|yep|sure|ok|okay|go|do it|save)\b/i.test(text)) { intent = { ...pend.intent, confirmed: true }; request = pend.request; }
    else if (pend?.kind === 'note-confirm') return say('OK, nothing was written to your vault.');
    else if (pend?.kind === 'note-exists' && pend.args) {
      const choice = existsChoice(text);
      if (choice) {
        const heading = choice === 'append' && pend.topic && !/^\s*#{2,6}\s/.test(String(pend.args.content || '')) ? pend.topic : undefined;
        const ev = await studioStep(s, run, 'note', '', async () => { const r = await noteTool('note_create', { ...pend.args, if_exists: choice, heading }, s, run); if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, '')); return { studio: r.meta?.studio, note: r.output }; });
        return result(ev);
      }
    }
    // With no vault connected, a plain "create a note about…" counts too: then the vaults on this PC are looked for.
    if (!intent) intent = noteIntent(text, { vault: !!st?.vault?.ok || asksForNote(text) }) || noteIntent(said, { vault: !!st?.vault?.ok || asksForNote(said) });
    if (!intent) return;
    const link = intent.kind === 'link';
    // ---- no vault yet: one the message names is connected right away; otherwise the vaults Obsidian has are looked up
    if (!st?.vault?.ok) {
      const v = await vaultFromMessage(request);
      if (v) { await connectVault(v.path); st = await vaultStatus(s.workspace, true); toast(`Connected your Obsidian vault: ${v.name}`); }
      else if (intent.soft) return; // "link A and B" without a vault is not about notes
      else {
        st = await findVaultFor(s, run, { request, intent, fresh: !!pend, broken: st?.vault && !st.vault.ok ? st.vault : null, ask });
        if (!st) return;
      }
    }
    const vaultName = st.vault.name;
    // ---- correcting, renaming, moving or deleting one: every model does that itself with note_edit, which asks first
    if (intent.kind === 'edit') { run.noteTurn = 'edit'; return; }
    // ---- link, search and folders: exact work, no model needed (any model)
    if (link) {
      const pair = (intent.pair || []).filter(Boolean);
      if (pair.length < 2) return ask('Which two notes should I link? Name them like: **Tomato Care** and **Garden Plan**.', { kind: 'note-which', intent: { kind: 'link', pair: [pair[0] || '', ''] }, slot: pair.length ? 1 : 0, request: text });
      let fail = null;
      const ev = await studioStep(s, run, 'note-link', '', async () => {
        const r = await noteTool('note_link', { from: pair[0], to: pair[1] }, s, run);
        if (!r.ok) { fail = r.output; throw new Error(String(r.output).replace(/^Error: /, '')); }
        return { studio: r.meta?.studio, note: r.output };
      });
      if (ev.ok) return result(ev);
      if (intent.soft && /No note called/.test(fail || '')) { const i = s.messages.indexOf(ev); if (i >= 0) s.messages.splice(i, 1); dropMessageEl(ev.id); return; }
      const which = String(fail || '').match(/by "([^"]+)": (.+?)\. Ask/); // more than one note could be meant
      if (which) { const slot = pair.findIndex((x) => x.toLowerCase() === which[1].toLowerCase()); return ask(`Which **${which[1]}** do you mean?`, { kind: 'note-which', intent: { kind: 'link', pair }, slot: Math.max(0, slot), request: text }, { quick: which[2].split(', ').map((x) => x.replace(/\.md$/i, '')).slice(0, 6) }); }
      return result(ev);
    }
    if (intent.kind === 'search' || intent.kind === 'folders') {
      const what = intent.kind === 'search' ? 'note-search' : 'note-folders';
      if (intent.kind === 'search' && !intent.query) return ask(`What should I look for in **${vaultName}**? A word, a phrase, or a tag like \`#garden\`.`, { kind: 'note-topic', intent: { kind: 'search' }, request: 'Search my notes for' });
      const ev = await studioStep(s, run, what, '', async () => { const r = await noteTool(intent.kind === 'search' ? 'note_search' : 'note_folders', intent.kind === 'search' ? { query: intent.query } : {}, s, run); if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, '')); return { studio: r.meta?.studio, note: r.output }; });
      return result(ev);
    }
    // ---- reading a note: the harness looks it up, the model answers about it
    const findNote = async (name) => {
      const r = await noteTool('note_read', { note: name }, s, run);
      if (r.ok) return { rel: r.meta?.note?.rel, path: r.meta?.note?.path, text: String(r.output).replace(/^[^\n]*\n\n/, '') };
      const many = String(r.output).match(/: (.+?)\. Ask the user/);
      if (/More than one/.test(r.output) && many) { ask(`Which note do you mean?`, { kind: 'note-which', intent, request }, { quick: many[1].split(', ').map((x) => x.replace(/\.md$/i, '')).slice(0, 6) }); return null; }
      if (/No note called/.test(r.output)) { ask(`I couldn’t find a note called **${name}** in **${vaultName}**. Should I create it? Or tell me its exact name.`, { kind: 'note-missing', intent, request }, { quick: ['Create it'] }); return null; }
      say(String(r.output).replace(/^Error: /, '')); return null;
    };
    if (intent.kind === 'read') {
      const found = await findNote(intent.note); if (!found) return;
      const ev = { id: uid(), role: 'event', kind: 'studio', what: 'note-read', ok: true, ts: Date.now(), studio: { kind: 'note', action: 'read', vault: st.vault.path, vaultName, path: found.path, rel: found.rel, title: found.rel.replace(/^.*\//, '').replace(/\.md$/i, '') }, note: `The note "${found.rel}" from the user's Obsidian vault (read just now):\n${found.text.slice(0, 12000)}` };
      s.messages.push(ev); if (state.current?.id === s.id) appendMessageEl(s, ev);
      run.noteTurn = true;
      return;
    }
    // ---- a new note with nothing to go on ("make a note"): ask, don't invent a topic (any model)
    const fromChat = intent.kind === 'create' && /\b(save|turn|put|make|keep|store|add)\b[^.?!]{0,30}\b(this|that|it|these|the (above|last|previous))\b|\b(above|previous|last) (answer|reply|response|message)\b|\b(this|our) (conversation|chat)\b/i.test(request) && !/\babout\b/i.test(request);
    const prevAnswer = fromChat ? [...s.messages.slice(0, s.messages.indexOf(lastUser))].reverse().find((m) => m.role === 'assistant' && m.content && !m.direct)?.content : '';
    const attached = (lastUser.attachments || []).some((a) => a.kind === 'text');
    if (intent.kind === 'create' && !prevAnswer && !attached && !turnLinkPages(s) && !intent.title && pend?.kind !== 'note-topic' && noteTopic(request, intent).length < 3) return ask(NOTE_ASK.topic, { kind: 'note-topic', intent, request: text });
    // ---- Ask mode: nothing is written without an OK
    if (effectivePerm(s).preset === 'ask' && !intent.confirmed) return ask(`Ask mode is on, so I check first: should I ${intent.kind === 'append' ? `add to **${intent.note === 'daily' ? 'today’s daily note' : intent.note}**` : 'write this note'} in your vault **${vaultName}**?`, { kind: 'note-confirm', intent, request }, { quick: ['Yes, save it', 'No'] });
    if (tools && !intent.confirmed && !(intent.kind === 'append' && intent.text)) { run.noteTurn = true; return; } // the model calls note_* with the guide in its prompt
    // ---- appending: the harness finds the note; quoted text goes in as written, otherwise the model writes the addition
    if (intent.kind === 'append') {
      const daily = intent.note === 'daily';
      const found = daily ? null : await findNote(intent.note); if (!daily && !found) return;
      const name = daily ? 'today’s daily note' : found.rel.replace(/^.*\//, '').replace(/\.md$/i, '');
      const ev = await studioStep(s, run, 'note-append', name, async () => {
        let add = intent.text; let heading = intent.heading;
        if (!add) {
          let spec = null;
          for (let attempt = 0; attempt < 2 && !spec?.content; attempt++) {
            const reply = await complete(model, [{ role: 'system', content: appendPrompt(name, (found?.text || '(empty)').slice(0, 3500)) }, { role: 'user', content: `${request}${inTheirs()}${attempt ? '\n\n(Your last reply had no "content". Reply with the JSON object only.)' : ''}` }], { json: true, signal: run.ac.signal });
            spec = extractJson(reply);
          }
          if (!spec?.content) throw new Error(`${model.name} didn’t write anything to add. Try again, or put the exact text in quotes`);
          add = String(spec.content);
          // A heading the model names counts only when the note really has that section (not its # title).
          const pickedHead = String(spec.heading || '').replace(/^#+\s*/, '').trim().toLowerCase();
          const sections = ((found?.text || '').match(/^#{2,6}\s+.+$/gm) || []).map((h) => h.replace(/^#+\s*/, '').trim());
          heading = heading || sections.find((h) => h.toLowerCase() === pickedHead) || '';
        }
        const r = await noteTool('note_append', { note: daily ? '@daily' : found.rel, content: add, heading }, s, run);
        if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, ''));
        return { studio: r.meta?.studio, note: r.output };
      });
      return result(ev);
    }
    // ---- a new note
    let index = { folders: [], notes: [] };
    try { index = await api(`/api/obsidian/index?workspace=${encodeURIComponent(s.workspace || '')}`); } catch { /* the model just won't suggest folders or links */ }
    const material = [prevAnswer ? `Turn this earlier answer into the note (keep its facts; tidy it into note form):\n${prevAnswer.slice(0, 12000)}\n\nThe user's request: ${request}` : attachmentText({ ...lastUser, content: request }, model), turnSearchResults(s) && `Web search results (use these facts):\n${turnSearchResults(s)}`, turnLinkPages(s) && `Pages the user linked:\n${turnLinkPages(s)}`].filter(Boolean).join('\n\n').slice(0, 24000);
    let args = null;
    const ev = await studioStep(s, run, 'note', '', async () => {
      let spec = null;
      for (let attempt = 0; attempt < 2 && !spec?.content; attempt++) {
        const reply = await complete(model, [{ role: 'system', content: notePrompt(index) }, { role: 'user', content: `${material}${inTheirs()}${attempt ? '\n\n(Your last reply was not a JSON object with "content". Reply with the JSON object only.)' : ''}` }], { json: true, signal: run.ac.signal });
        spec = extractJson(reply);
      }
      if (!spec?.content || !String(spec.content).trim()) throw new Error(`${model.name} didn’t write the note. Try again, or pick a larger model`);
      const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []).map((x) => String(x).trim()).filter(Boolean);
      const title = intent.title || String(spec.title || '').trim() || noteTopic(request, intent).slice(0, 60) || s.title;
      // Small models link and file a note anywhere they are offered. A folder or link they pick is kept only when its
      // name shows up in the note itself ("Garden Plan" for a note tagged garden); ones the user named always stay.
      const about = `${title} ${spec.content} ${list(spec.tags).join(' ')} ${request}`.toLowerCase();
      const own = new Set(String(title).toLowerCase().split(/[^\p{L}\p{N}]+/u)); // "Care" in "Basil Care" says nothing about "Tomato Care"
      const related = (name) => String(name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !own.has(w)).some((w) => about.includes(w.slice(0, Math.max(4, w.length - 2))));
      const folder = String(spec.folder || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      args = { title, content: String(spec.content), tags: [...intent.tags, ...list(spec.tags)], links: [...intent.links, ...list(spec.links).filter((l) => index.notes.some((n) => n.toLowerCase() === l.toLowerCase()) && related(l))] };
      if (intent.folder) { args.folder = intent.folder; args.createFolder = true; } else if (folder && index.folders.some((x) => x.toLowerCase() === folder.toLowerCase()) && related(folder.split('/').pop())) args.folder = folder;
      const r = await noteTool('note_create', args, s, run);
      if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, ''));
      return { studio: r.meta?.studio, note: r.output };
    });
    if (!ev.ok) return result(ev);
    if (ev.studio?.kind === 'note-exists') {
      // Added to the existing note, it goes under its own heading: what this request was about ("Pruning tomato suckers").
      const topic = noteTopic(request.replace(new RegExp(String(args.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' '), intent).replace(/^\w/, (c) => c.toUpperCase()).slice(0, 60);
      return ask(NOTE_ASK.exists(ev.studio.title), { kind: 'note-exists', args, topic }, { quick: EXISTS_CHOICES });
    }
    return result(ev);
  }

  return { noteTool, clearVaultCache, vaultStatus, runNoteTool, connectVault, autoNotes };
}
