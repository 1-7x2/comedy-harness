// What Comedy Harness looks up by itself before a model answers: the web, pictures, notes of earlier chats, past tasks and
// the project's notes. Moved out of public/app.js.
import { turnLog } from '/ui/turnlog.js';
import { pastTasksWanted } from '/pasttasks.js';
import { t as T, dateLocale } from '/i18n.js';
import { learnPictures, pictureSheet, pictureInfo } from '/genuiview.js';
import { pictureQuery, pictureNames, finishPictures } from '/webpics.js';
import { notesHaveContent } from '/chatnotes.js';
import { resultsMention } from '/lookup.js';
import {
  searchFirstQuery, followUpSearch, isWorking, resultsText, WRITE_TOOLS, recallWanted, formatRecall, recallAnswer, recallIsAnswer, recallYes,
} from '/turnloop.js';
import { extraOn } from '/extraresponse.js';
import { asksAttached } from '/attachedtext.js';
import { worthRewriting, writeSearches } from '/searchwords.js';

export function createAutoLookup({
  api, appendMessageEl, complete, contextLimit, dropMessageEl, hasCap, isLocalModel, lookupRedo, memoryWords, ranHere, scheduleUpdate,
  searchWeb, state, stripToneTags, studioSay, toolsFor, touch, uid, webOn, live,
}) {
  // Models that can't call web_search still get fresh facts: when a message looks like it needs the web,
  // the harness searches first and hands the results to the model.
  // The searches for the newest message, written by the chat's own model (public/searchwords.js).
  function chatSearches(s, model, run, fallback = '') {
    const turns = s.messages.filter((m) => (m.role === 'user' || (m.role === 'assistant' && m.content)) && !m.error); const at = turns.findLastIndex((m) => m.role === 'user');
    return writeSearches((messages, o) => complete(model, messages, { ...o, max: 120 }), { turns: turns.slice(Math.max(0, at - 4), at + 1).map((m) => ({ role: m.role, text: m.role === 'user' ? stripToneTags(live.userWords(m)) : m.content })), fallback, signal: run.ac.signal, ms: isLocalModel(model) ? 60_000 : 6_000 });
  }
  async function autoSearch(s, model, run) {
    if (!webOn() || s.subagent || s.automation) return;
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || s.messages.at(-1) !== lastUser) return;
    if (await autoPictures(s, model, run, lastUser)) return;
    // Factual questions about a named thing are searched for every model (small ones invent names instead of calling
    // web_search). Other web-looking messages are searched here only when the model has no search tool of its own.
    const typed = stripToneTags(live.userWords(lastUser)).replace(/\s+/g, ' ').trim();
    // What to search, if anything: the same decision as the CLI's (public/turnloop.js).
    const prior = s.messages.some((m) => m !== lastUser && (m.role === 'user' || m.role === 'assistant'));
    const query = searchFirstQuery({ typed, raw: stripToneTags(lastUser.content), hasSearchTool: toolsFor(s, model).some((t) => t.function.name === 'web_search'), prior, local: isLocalModel(model), attached: asksAttached(s.messages, lastUser, typed, contextLimit(model)) });
    const follow = !query && followUpSearch({ typed, prior, working: isWorking(s.messages.slice(-9).flatMap((m) => (m.toolCalls || []).map((c) => c.name))) });
    if (!query && !follow) return;
    // What to search for is written by the chat's own model first, with the chat in front of it (public/searchwords.js): a copy of the
    // question found the green tree frog for "why are trees green?". Your words alone only when they are short, or it can't.
    const write = follow || worthRewriting(typed);
    const ev = { id: uid(), role: 'event', kind: 'search', pending: true, query: write ? '' : query, content: '', summary: '', ts: Date.now() };
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
    const undo = () => { const idx = s.messages.indexOf(ev); if (idx >= 0) s.messages.splice(idx, 1); dropMessageEl(ev.id); };
    try {
      const searches = write ? await chatSearches(s, model, run, query) : [query];
      if (!searches.length) { undo(); return; } // (nothing to go by: the AI asks, or searches itself)
      ev.query = searches[0]; if (searches.length > 1) ev.queries = searches; ev.content = `Searched the web for “${ev.query.slice(0, 80)}”`; scheduleUpdate(s, ev);
      const r = await searchWeb(s, searches.length > 1 ? searches : searches[0], run.ac.signal);
      const failed = Object.entries(r.errors || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
      ev.summary = r.results.length ? resultsText(r.results) : `No results.${failed ? ` (${failed})` : ''}`;
      ev.ok = r.results.length > 0;
    } catch (e) { if (e?.name === 'AbortError' && !ev.query) { undo(); throw e; } ev.query ||= query || typed; ev.content ||= `Searched the web for “${ev.query.slice(0, 80)}”`; ev.summary = `Search failed: ${e.message}`; ev.ok = false; }
    delete ev.pending;
    scheduleUpdate(s, ev);
  }

  // "Show me a frog wearing a hat": a model that calls find_images by itself does; a small local one, or one without
  // tools, gets the pictures found for it first, and only has to put them in its answer (finishTurnPictures does when it
  // does not).
  async function autoPictures(s, model, run, lastUser) {
    if ((lastUser.attachments || []).length) return false;
    const query = pictureQuery(stripToneTags(live.userWords(lastUser)));
    if (!query || (hasCap(model, 'tools') && !isLocalModel(model))) return false;
    const ev = { id: uid(), role: 'event', kind: 'pictures', pending: true, query, content: T('Looked for pictures of “{0}”', query.slice(0, 80)), summary: '', ts: Date.now() };
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
    try {
      const r = await api('/api/web-images', { method: 'POST', body: JSON.stringify({ query, count: /\b(?:a|an|one|the) (?:picture|photo|image|pic)\b/i.test(live.userWords(lastUser)) ? 1 : 3, sessionId: s.id }), signal: run.ac.signal });
      if (r.error) throw new Error(r.error);
      ev.summary = r.text; ev.ok = r.images.length > 0;
      if (ev.ok) {
        ev.webImages = { count: r.count, images: r.images }; learnPictures(r.images);
        if (hasCap(model, 'vision')) ev.shot = await pictureSheet(r.images); // it looks before it chooses (for this turn only)
      }
    } catch (e) { if (e.name === 'AbortError') { const idx = s.messages.indexOf(ev); if (idx >= 0) s.messages.splice(idx, 1); dropMessageEl(ev.id); throw e; } ev.summary = `${e.message}`; ev.ok = false; }
    delete ev.pending;
    scheduleUpdate(s, ev);
    return ev.ok;
  }
  // The end of a turn that looked for web pictures: a reply that shows none gets the best ones (small models forget),
  // and a name that no search gave is taken out. The reply keeps what it shows (m.pics), so a fork, an export or
  // another window has the sources too.
  function finishTurnPictures(s, stopped = false) {
    const from = s.messages.map((m) => m.role).lastIndexOf('user') + 1; const turn = s.messages.slice(from);
    for (const m of turn) if (m.webImages) { delete m.shot; delete m.shotNote; } // the sheets the model chose from
    if (stopped) return;
    const last = [...turn].reverse().find((m) => m.role === 'assistant' && m.content && !m.error);
    if (!last) return;
    const found = turn.filter((m) => m.webImages).map((m) => m.webImages);
    const shown = turn.some((m) => m !== last && m.role === 'assistant' && pictureNames(m.content).some(pictureInfo));
    const made = turnLog(s).some((c) => WRITE_TOOLS.includes(c.name) && c.ok !== false); // a job that made files used them as references
    const text = found.length || /\bweb:/.test(last.content) ? finishPictures(last.content, shown || made || last.stopped ? [] : found, { known: (id) => !!pictureInfo(id) }) : last.content;
    const pics = pictureNames(text).map(pictureInfo).filter(Boolean);
    if (text === last.content && !pics.length) return;
    last.content = text; if (pics.length) last.pics = pics;
    scheduleUpdate(s, last); touch(s);
  }

  // Earlier chats: when the message refers to a previous conversation, the harness looks it up itself and hands the
  // matching parts to the model. Small models rarely call search_chats on their own and make up an answer instead.
  // Where correct spellings of names come from: what the user wrote, what is remembered about them, and this chat's search results.
  function nameSources(s) {
    const found = s.messages.filter((m) => (m.role === 'tool' && m.toolName === 'web_search') || (m.role === 'event' && m.kind === 'search')).map((m) => String(m.role === 'tool' ? m.content : m.summary || '').slice(0, 3000));
    return [...s.messages.filter((m) => m.role === 'user').map(live.userWords), ...memoryWords(), ...found.slice(-4)].join('\n');
  }
  // The latest chats (a question about "the previous conversation" with nothing more to match) come newest first, [1]
  // marked as the previous one, each with what the user asked and how the answer began. qwen2.5-coder:7b was handed
  // the bare list with "say you could not find it if the parts do not cover it" and said exactly that.
  // Each also gives the chat's id and, when that chat kept notes (scratchpad/context.md), their goal and state, so the
  // model can read them in full with read_chat_notes.
  // (formatRecall: public/turnloop.js, the CLI gives the same list)
  // The notes other chats kept, as a list: [id] title (date, this project): goal and state.
  const formatNotesList = (list) => list.map((r) => `- [${r.id}] “${r.title}” (${new Date(r.updated).toDateString()}${r.sameProject ? ', this project' : ''}): ${r.excerpt}`).join('\n');
  async function readChatNotesTool(s, a, run) {
    try {
      if (a.chat) {
        const r = await api(`/api/chat-notes?id=${encodeURIComponent(String(a.chat).trim())}`, { signal: run.ac.signal });
        const files = (r.files || []).filter((f) => f !== 'context.md');
        if (!notesHaveContent(r.text)) return { ok: true, output: `Chat “${r.title || a.chat}” kept no notes.${files.length ? ` Its scratchpad has: ${files.join(', ')}.` : ''} search_chats finds what was said in it.` };
        return { ok: true, output: `Notes of chat “${r.title || a.chat}” (${r.workspace ? `folder ${r.workspace}, ` : ''}last changed ${new Date(r.mtime || r.updated || 0).toDateString()}; ${r.path}):\n${r.text}${files.length ? `\n\nOther files in its scratchpad: ${files.join(', ')}` : ''}\n\n(Notes can be out of date: what the user says now wins.)` };
      }
      const r = await api('/api/chat-notes/find', { method: 'POST', body: JSON.stringify({ query: String(a.query || ''), workspace: s.noFolder ? '' : s.workspace, exclude: s.id, max: 8 }), signal: run.ac.signal });
      return { ok: true, output: r.results?.length ? `Chats that kept notes, best match first:\n${formatNotesList(r.results)}\n\nRead one in full with read_chat_notes and its chat id.` : 'No other chat kept notes that match.' };
    } catch (e) { return { ok: false, output: `Error: ${/no such chat/i.test(e.message) ? `there is no chat with id ${a.chat}. Call read_chat_notes without chat to list them.` : e.message}` }; }
  }
  async function autoRecall(s, model, run) {
    if (s.subagent || s.automation) return;
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || s.messages.at(-1) !== lastUser) return;
    const text = live.userWords(lastUser);
    if (await autoPastTasks(s, model, run, text)) return;
    if (!recallWanted(text)) { await projectNotesHint(s, text, run); return; }
    const ev = { id: uid(), role: 'event', kind: 'recall', content: 'Looked through earlier chats', summary: '', ts: Date.now() };
    try {
      const r = await api('/api/recall', { method: 'POST', body: JSON.stringify({ query: text, exclude: s.id, workspace: s.noFolder ? '' : s.workspace }), signal: run.ac.signal });
      if (!r.results.length) return;
      ev.summary = formatRecall(r.results); ev.ok = true;
      if (r.results[0].latest) { ev.latest = true; ev.answer = recallAnswer(r.results, dateLocale()); }
    } catch { return; }
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
    // "What's my previous conversation?", "can you see my earlier chats?": the list IS the answer, so Comedy Harness
    // gives it itself, exact and instant. qwen2.5-coder:7b, handed the list, replied "I need a specific question".
    // A question with more in it ("…and what did you say about the palette?") still goes to the model.
    if (ev.latest && recallIsAnswer(text) && !extraOn(state.settings)) {
      studioSay(s, `${recallYes(text)}${ev.answer}`);
      run.final = true;
    }
  }
  // "What did the build print?", to a model that can't call read_tasks, or one on this PC (small ones run the build again
  // instead): what ran goes with the message (lib/tasks.js tasksFor). Returns whether there was something.
  async function autoPastTasks(s, model, run, text) {
    if ((hasCap(model, 'tools') && !isLocalModel(model)) || !pastTasksWanted(text, ranHere(s))) return false;
    const r = await api('/api/tasks/about', { method: 'POST', body: JSON.stringify({ words: text, sessionId: s.id }), signal: run.ac.signal }).catch(() => null);
    if (!r?.text) return false;
    const ev = { id: uid(), role: 'event', kind: 'tasks', content: 'Looked through what ran before', summary: r.text, ok: true, ts: Date.now() };
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
    return true;
  }
  // The first message of a chat in a project folder: when earlier chats in the same folder kept notes, the model gets
  // a short list of them (goal and state, newest first) beside the message, to read in full with read_chat_notes when
  // the message carries on that work. Pointers only, never the notes themselves, so a new topic costs a few lines.
  async function projectNotesHint(s, text, run) {
    if (s.noFolder || !s.workspace || String(text || '').trim().length < 12) return;
    if (s.messages.filter((m) => m.role === 'user').length !== 1) return;
    let list = [];
    try { list = ((await api('/api/chat-notes/find', { method: 'POST', body: JSON.stringify({ query: '', workspace: s.workspace, exclude: s.id, max: 3 }), signal: run.ac.signal })).results || []).filter((r) => r.sameProject); } catch { return; }
    if (!list.length) return;
    const ev = { id: uid(), role: 'event', kind: 'notes', content: 'Found notes from earlier chats in this project', summary: formatNotesList(list), ok: true, ts: Date.now() };
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
  }

  // The term with words from the user's sentence first (an acronym finds what they mean); when nothing that comes back
  // mentions the term, the term alone once more (the extra words can throw Wikipedia off). At most two queries.
  async function lookupSearch(s, gap, signal) {
    let r = await searchWeb(s, gap.query, signal);
    let hits = resultsMention(r.results, gap.term); let query = gap.query;
    if (!hits.length && gap.query.toLowerCase() !== gap.term.toLowerCase()) {
      r = await searchWeb(s, gap.term, signal);
      hits = resultsMention(r.results, gap.term); query = gap.term;
    }
    return { hits, query, errors: r.errors || {} };
  }
  // The search behind a reply that did not know something: shown as a search card, attached to the user's message
  // for the model's second try. Only results that mention the term count (search engines answer nearly anything).
  async function lookupGap(s, run, gap, reply) {
    const ev = { id: uid(), role: 'event', kind: 'search', pending: true, query: gap.query, lookup: gap.term, content: `Didn’t know “${gap.term.slice(0, 60)}”, so searched the web for “${gap.query.slice(0, 80)}”`, summary: '', ts: Date.now() };
    // The card goes before the reply that did not know: when nothing is found, that reply stays, under its search.
    const at = s.messages.indexOf(reply);
    if (at >= 0) s.messages.splice(at, 0, ev); else s.messages.push(ev);
    if (state.current?.id === s.id) {
      appendMessageEl(s, ev);
      const el = document.getElementById(`m-${ev.id}`); const mine = reply && document.getElementById(`m-${reply.id}`);
      if (el && mine) mine.before(el);
    }
    let hits = [];
    try {
      const r = await lookupSearch(s, gap, run.ac.signal);
      hits = r.hits;
      if (r.query !== gap.query) ev.content = `Didn’t know “${gap.term.slice(0, 60)}”, so searched the web for it`;
      ev.summary = hits.length ? hits.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n') : `Nothing that mentions “${gap.term}”.${Object.keys(r.errors || {}).length ? ` (${Object.entries(r.errors).map(([k, v]) => `${k}: ${v}`).join(', ')})` : ''}`;
    } catch (e) {
      if (e.name === 'AbortError') { const idx = s.messages.indexOf(ev); if (idx >= 0) s.messages.splice(idx, 1); dropMessageEl(ev.id); throw e; }
      ev.summary = `Search failed: ${e.message}`;
    }
    ev.ok = hits.length > 0;
    delete ev.pending;
    scheduleUpdate(s, ev);
    if (ev.ok) lookupRedo.set(s.id, gap.term);
    return ev.ok;
  }

  function domainAllowed(eff, href) {
    if (eff.internetAccess !== 'allowlist') return true;
    try {
      const host = new URL(href).hostname.toLowerCase();
      return (eff.allowlistDomains || []).some((d) => {
        const pat = String(d || '').trim().toLowerCase().replace(/^\*\./, '').replace(/^\./, '');
        return !!pat && (host === pat || host.endsWith(`.${pat}`));
      });
    } catch { return false; }
  }

  return {
    autoRecall, autoSearch, chatSearches, domainAllowed, finishTurnPictures, lookupGap, lookupSearch, nameSources, readChatNotesTool,
  };
}
