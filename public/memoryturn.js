// What a chat does with the three kinds of memory (public/memorykinds.js says what each is for): read before a turn, put
// into the prompt each under its own name, changed by the AI's tools, and added to from the user's message after a reply.
// They live on the server (lib/memorycenter.js), where a terminal and an editor change them too, so what is sent there is
// one change at a time, never a whole list from this page.
import { t as T } from '/i18n.js';
import { CORE_CHARS, CORE_CHARS_LEAN, askedToKeep, formatMemoriesPrompt, selectMemoriesForPrompt } from '/memory.js';
import { MEMORY_SYSTEMS, aboutMemoryNote, aboutThisProject, asksAboutMemory, changesProjectMemory, memoryOn, projectAction, projectMemoryPrompt, savedInfoPrompt } from '/memorykinds.js';
import { serious } from '/joking.js';
import { MEMORY_USE, MEMORY_USE_LEAN, askAboutNote, readForMemory, toAskAbout } from '/memorysummary.js';
import { calledAs, normalizePersonalization } from '/personalization.js';
import { isTalk } from '/projectdocs.js';

const READS = ['memory_list', 'memory_read']; const KEEPS = new Set(['remember', 'memory_write', 'memory_forget']);
export const MEMORY_TOOLS = new Set([...READS, ...KEEPS, 'project_memory']);

export function createMemoryTurn({ api, complete, esc, ic, isNoProject, lastUserMsg, mdi, putSettings, state, toast, undoToast, userWords, onChange = () => {} }) {
  const notes = new Map(); // folder -> { key, name, notes }: its project's notes, as they were before the last turn there
  const parts = new Map(); // chat -> what its last prompt had of each kind (/context counts it)
  const on = (id) => memoryOn(state.settings, id);
  const placeOf = (s) => (!s || isNoProject(s) ? '' : s.workspace || ''); // (No project: the shared folder is no project)
  const said = (s) => { const m = lastUserMsg(s); return m ? userWords(m) : ''; };
  const notesOf = (s) => (on('project') && notes.get(placeOf(s))) || null;
  const hasNotes = (s) => !!notesOf(s)?.notes.length;
  const post = (path, body, signal) => api(path, { method: 'POST', body: JSON.stringify(body), ...(signal ? { signal } : {}) });

  // Right before a turn, so what a terminal or an editor saved a minute ago is there too.
  async function loadMemory(s) {
    const place = placeOf(s);
    try {
      const r = await api(`/api/memory/turn?workspace=${encodeURIComponent(place)}`);
      Object.assign(state.settings, { savedInfo: r.savedInfo, memories: r.memories }); for (const x of MEMORY_SYSTEMS) state.settings[x.key] = r.on[x.id]; if (place) notes.set(place, r.project);
    } catch { /* the turn goes on with what the page has */ }
  }

  // Which of the memories a chat sees are paused, or belong to another folder (an older version kept those in one list).
  const learned = (s) => { const at = placeOf(s); const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); return (state.settings.memories || []).filter((x) => !x.muted && (!x.project || norm(x.project) === norm(at))); };

  // The memory tools this chat has: what its mode allows, and none for a kind that is turned off.
  function memoryNames(s, { light = false } = {}) {
    const about = asksAboutMemory(said(s)); const save = on('saved') || on('chats'); const look = MEMORY_SYSTEMS.some((x) => on(x.id));
    if (light) return [...(save ? ['remember'] : []), ...(about && look ? [...READS, 'memory_forget'] : [])];
    if (s.mode === 'chat') return [...(about && look ? [...READS, 'memory_forget'] : []), ...(hasNotes(s) ? ['project_memory'] : [])]; // (remember is one of Chat mode's own)
    if (s.mode === 'plan') return [...(about && look ? READS : []), ...(hasNotes(s) ? ['project_memory'] : [])];
    return [...(save ? ['remember'] : []), ...(look ? READS : []), ...(save ? ['memory_write'] : []), ...(look ? ['memory_forget'] : []), ...(on('project') && placeOf(s) ? ['project_memory'] : [])];
  }
  const canSaveAny = () => on('saved') || on('chats');
  // From Chats: the ones that are always included, and what fits these words. small: a model on this PC, in any mode.
  const picked = (s, text, small) => (on('chats') ? selectMemoriesForPrompt(learned(s), text, { workspace: placeOf(s), coreChars: small ? CORE_CHARS_LEAN : CORE_CHARS }) : { items: [], omitted: 0 });

  // The parts of the prompt, in the order the user's own words come first.
  function memoryPrompt(s, { lean = false, small = lean, tools = [] } = {}) {
    const text = said(s); const asks = asksAboutMemory(text); const given = (n) => tools.some((t) => t.function.name === n); const has = given('project_memory'); const canList = given('memory_list'); const at = notesOf(s);
    const pick = picked(s, text, small);
    const p = {
      pick, savedCount: (state.settings.savedInfo || []).filter((x) => !x.muted).length, notesCount: at?.notes.length || 0,
      saved: on('saved') ? savedInfoPrompt(state.settings.savedInfo, { lean, canList }) : '',
      chats: pick.items.length ? formatMemoriesPrompt(pick.items, { omitted: canList ? pick.omitted : 0 }) : '', // (a tool it doesn't have isn't named)
      project: at && (has || (asks && at.notes.length)) ? projectMemoryPrompt({ name: at.name, notes: at.notes, query: text, lean, canRead: has, canSave: has && s.mode !== 'plan' }) : '',
      about: asks ? aboutMemoryNote(state.settings) : '',
    };
    parts.set(s.id, p); const use = p.saved || p.chats ? (small ? MEMORY_USE_LEAN : MEMORY_USE) : '';
    return [p.saved, p.chats, use, p.project, p.about].filter(Boolean);
  }
  const lastMemory = (s) => parts.get(s.id) || { pick: { items: [], omitted: 0 }, savedCount: 0, notesCount: 0, saved: '', chats: '', project: '' };
  // A helper agent's own file says what it gets: memory: user (about the user) or project (its project's notes too).
  function helperMemory(s, memory, task, { canRead = true } = {}) {
    if (!memory || memory === 'none') return '';
    const pick = picked(s, task, true); const at = memory === 'project' ? notesOf(s) : null;
    return [on('saved') ? savedInfoPrompt(state.settings.savedInfo, { lean: true, canList: false }) : '', pick.items.length ? formatMemoriesPrompt(pick.items) : '',
      at?.notes.length ? projectMemoryPrompt({ name: at.name, notes: at.notes, query: task, lean: true, canRead, canSave: false }) : ''].filter(Boolean).join('\n\n');
  }

  // A call of one of the tools. What can't work is said before the user is asked; refused() asks when the rules say so.
  async function runMemoryTool(s, tc, { signal, refused }) {
    const args = tc.args || {}; const reads = READS.includes(tc.name) || (tc.name === 'project_memory' && !changesProjectMemory(args));
    // (a helper's task and an automation's prompt aren't the user speaking now: Memory Summary stays as it is)
    const body = { name: tc.name, args, workspace: placeOf(s), userText: s.subagent || s.automation ? '' : said(s), chat: s.id, msg: s.subagent || s.automation ? '' : lastUserMsg(s)?.id || '', readOnly: s.mode === 'plan' };
    try {
      if (!reads) { const r = await post('/api/memory/tool', { ...body, check: true }, signal); if (!r.ok) return r; }
      if (!READS.includes(tc.name)) { const no = await refused(); if (no) return no; }
      const r = await post('/api/memory/tool', body, signal); if (!reads && r.ok) { await loadMemory(s); onChange(); }
      return r;
    } catch (e) { if (e.name === 'AbortError') throw e; return { ok: false, output: `Error: ${e.message}` }; }
  }
  // A new chat that starts with a hello: something in the summary whose day has come, to ask about. Once ever for each, and
  // it stays with that message, so the prompt is the same when it is built again.
  function checkIn(s) {
    const m = lastUserMsg(s); if (!m || s.subagent || s.automation) return ''; if (m.checkIn !== undefined) return m.checkIn;
    const x = on('saved') && state.settings.memCheckIn !== false && s.messages.filter((y) => y.role === 'user').length === 1 && isTalk(userWords(m)) ? toAskAbout(state.settings.savedInfo) : null;
    if (x) { x.askedAt = Date.now(); post('/api/memory/saved', { action: 'asked', id: x.id }).catch(() => {}); }
    m.checkIn = x ? askAboutNote(x) : ''; return m.checkIn;
  }
  const savedByAi = (s, from) => { const at = s.messages.indexOf(from); return at >= 0 && s.messages.slice(at + 1).some((m) => (m.toolCalls || []).some((c) => (KEEPS.has(c.name) || (c.name === 'project_memory' && changesProjectMemory(c.args)))
    && s.messages.some((r) => r.role === 'tool' && r.toolCallId === c.id && r.ok !== false))); };

  // "Call me Rafi", "my pronouns are she/her": from now on, in every chat. They stand in Personalization, and can be undone.
  async function calledNow(userText) {
    const was = normalizePersonalization(state.settings.personalization); const said = calledAs(userText); const next = normalizePersonalization({ ...was, ...said });
    if (!was.on || (next.nickname === was.nickname && next.pronouns === was.pronouns)) return false;
    await putSettings({ personalization: next });
    undoToast(T('From now on the AI calls you: {0}', [next.nickname, next.pronouns].filter(Boolean).join(', ')), () => putSettings({ personalization: { ...normalizePersonalization(state.settings.personalization), nickname: was.nickname, pronouns: was.pronouns } }));
    return true;
  }
  // After a reply: what the user's message plainly asks to have kept is kept in their words (no model needed). Else, when
  // learning is on, a model is asked what the message says about them that lasts (readForMemory); questions, searches and one-off tasks
  // are dropped by memoryGate() before that.
  async function autoMemory(s, model) {
    if (s.subagent || s.automation || String(s.title).startsWith('\u23F1')) return; // \u23F1 = automation chats from older versions
    const lastUser = lastUserMsg(s); if (!lastUser || lastUser.memChecked) return;
    lastUser.memChecked = true; const userText = userWords(lastUser).slice(0, 4000);
    // "jk": what they said before it was no fact about them, so what it brought in goes again.
    if (serious(userText).back) {
      const before = s.messages.slice(0, s.messages.indexOf(lastUser)).findLast((m) => m.role === 'user'); const { forgot } = before ? await post('/api/memory/takeback', { chat: s.id, msg: before.id }).catch(() => ({ forgot: [] })) : { forgot: [] };
      if (forgot.length) { toast(T('Forgot: {0}', forgot.map((t) => String(t).replace(/\s+/g, ' ').slice(0, 80)).join(' · '))); await loadMemory(s); onChange(); }
    }
    const called = await calledNow(serious(userText).text).catch(() => false); if (savedByAi(s, lastUser)) return;
    const short = (t) => String(t).replace(/\s+/g, ' ').slice(0, 80);
    try {
      if (askedToKeep(userText).length) {
        const { kept } = await post('/api/memory/asked', { userText, workspace: placeOf(s), chat: s.id, msg: lastUser.id });
        for (const k of kept) toast(T(k.kind === 'saved' ? 'Added to Memory Summary: {0}' : 'Saved to Project Memory: {0}', short(k.text)));
        if (kept.length) { await loadMemory(s); onChange(); return; }
      }
      if (!state.settings.autoMemory || !(on('saved') || on('chats'))) return;
      const ops = (await readForMemory({ userText, savedInfo: state.settings.savedInfo, memories: state.settings.memories, on: { saved: on('saved'), chats: on('chats') }, complete: (msgs) => complete(model, msgs) }))
        .filter((op) => !(called && (/\b(?:name|named|called|goes by|pronouns?)\b/i.test(op.text) || op.text.length < 24 && op.text.includes(normalizePersonalization(state.settings.personalization).nickname || '\u0000')))); // (that is the nickname now)
      let changed = false; const mine = [];
      for (const op of ops) {
        if (op.do === 'forget' || !placeOf(s) || !on('project') || !aboutThisProject(op.text)) { mine.push(op); continue; }
        const r = await post('/api/memory/tool', { name: 'remember', args: { text: op.text, scope: 'project' }, workspace: placeOf(s), userText, chat: s.id, msg: lastUser.id });
        if (r.ok) { changed = true; toast(T('Saved to Project Memory: {0}', short(op.text))); }
      }
      const { done } = mine.length ? await post('/api/memory/update', { ops: mine, chat: s.id, msg: lastUser.id }) : { done: [] };
      for (const [what, text] of [['added', 'Remembered: {0}'], ['updated', 'Updated memory: {0}'], ['forgot', 'Forgot: {0}']]) { const list = done.filter((d) => d.what === what); if (list.length) { changed = true; toast(T(text, list.map((d) => short(d.text)).join(' · '))); } } // (one notice, however many)
      if (changed) { await loadMemory(s); onChange(); }
    } catch { /* a memory that couldn't be kept never gets in the way of the chat */ }
  }

  // What a card for one of these calls says it is about (the thing itself, not its id).
  function memoryThing(s, tc) {
    const a = tc.args || {}; if (tc.name === 'project_memory') { const n = notesOf(s)?.notes.find((x) => x.name === a.name); return `${projectAction(a) === 'delete' ? '- ' : '+ '}${[a.name, a.description || n?.description].filter(Boolean).join(': ')}`; }
    const old = [...(state.settings.savedInfo || []), ...(state.settings.memories || [])].find((x) => x.id === a.id)?.text;
    return [old && `- ${old}`, tc.name !== 'memory_forget' && `+ ${a.text || ''}`].filter(Boolean).join('\n');
  }
  // The line in the chat for something that was kept: what was kept, as it was kept. A click opens the Memory window there.
  function memoryLine(tc, res) {
    const a = tc.args || {}; const act = tc.name === 'project_memory' ? projectAction(a) : 'save'; if (act === 'list' || !res) return '';
    const [, there, own] = /^(?:Added to (?:Saved Info|Memory Summary), in the user’s own words|(That is in (?:Saved Info|the Memory Summary) already)): ([\s\S]+)$/.exec(res.content || '') || []; const name = tc.name === 'project_memory' ? String(a.name || '') : /project note "([^"]+)"/.exec(res.content || '')?.[1];
    const tab = own ? 'saved' : name ? 'project' : 'chats'; const what = String(own || (tab === 'project' && act !== 'save' ? name : a.description || a.text || name) || '').slice(0, 160);
    const text = res.ok === false ? (act === 'read' ? '' : T('Couldn’t save a memory')) : act === 'read' ? T('Read from Project Memory: {0}', '\u0001') : act === 'delete' ? T('Deleted from Project Memory: {0}', '\u0001') : own ? T(there ? 'In Memory Summary already: {0}' : 'Added to Memory Summary: {0}', '\u0001') : tab === 'project' ? T('Saved to Project Memory: {0}', '\u0001') : T('Remembered: {0}', '\u0001');
    if (!text) return '';
    return `<div class="tool-line mem-line"${res.ok === false ? '' : ` role="button" tabindex="0" data-memory="${tab}" data-memory-id="${esc(tab === 'project' ? name : '')}" title="${esc(T('Open Memory'))}"`}>${ic('brain', 'inl')}<span>${esc(text).replace('\u0001', () => `<span class="notranslate">${mdi(what)}</span>`)}</span></div>`;
  }
  // The user's own spellings of names, for a search or an answer (nameSources).
  const memoryWords = () => [...(on('saved') ? state.settings.savedInfo || [] : []), ...(on('chats') ? state.settings.memories || [] : [])].map((x) => x.text);

  return { autoMemory, canSaveAny, checkIn, hasNotes, helperMemory, lastMemory, loadMemory, memoryLine, memoryNames, memoryPrompt, memoryThing, memoryWords, placeOf, runMemoryTool };
}
