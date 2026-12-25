// The three kinds of memory in one place (public/memorykinds.js says what each is for): what a turn's prompt needs, the
// tools the AI uses on them, the changes the Memory window and the terminal make, "Put Back" from the history, and the
// files they are exported to and imported from. The app's server and the terminal both run this, so an AI meets the same
// rules in both.
import { askedToKeep, memSimilar, topicForMemory, vetMemory, MEM_CATS } from '../public/memory.js';
import {
  MEMORY_SYSTEMS, aboutThisProject, asksToChange, asksToKeep, cleanSaved, day, keepForAgent, keepsWhere,
  memoryListText, memoryOffText, memoryOn, nameFor, normalizeSaved, noteKind, noteName, parseNote, projectAction,
  savedProblem, splitMemories,
} from '../public/memorykinds.js';
import { HISTORY_DAYS } from './memoryhistory.js';
import { PROJECT_MEMORY_FORMAT, holdsSecret } from './projectmemory.js';

const MEMORY_FORMAT = 'comedy-harness-memory'; const MOST = 200;
export const MEMORY_TOOLS = ['remember', 'memory_write', 'memory_list', 'memory_read', 'memory_forget', 'project_memory'];

export function createMemoryCenter({ getSettings, saveSettings, newId, keeper, history, project, learner = null, addMemoryItem, exportMemoriesPayload, importMemoriesText, now = Date.now }) {
  const on = (id) => memoryOn(getSettings(), id);
  const saved = () => getSettings().savedInfo || []; const learned = () => getSettings().memories || [];
  // (the history is waited for: a terminal ends right after a change)
  const setSaved = async (list, by) => { getSettings().savedInfo = list; await saveSettings({ memoryBy: by }); await history.settled(); };
  const setLearned = async (list, by) => { getSettings().memories = list.slice(-MOST); await saveSettings({ memoryBy: by }); await history.settled(); };
  const refOf = ({ workspace = '', key = '' } = {}) => (key ? { key } : { workspace });

  // What the prompt of a turn in this folder needs, as it is right now (a terminal or an editor may have saved something).
  async function forTurn(workspace = '') {
    keeper.fresh(); const at = on('project') && workspace ? await project.list({ workspace }) : null;
    return { on: Object.fromEntries(MEMORY_SYSTEMS.map((x) => [x.id, on(x.id)])), savedInfo: saved(), memories: learned(), project: at ? { key: at.key, name: at.name, notes: at.notes.map(({ name, description, kind, updated }) => ({ name, description, kind, updated })) } : null };
  }
  async function overview({ workspace = '', key = '' } = {}) {
    keeper.fresh(); const [at, projects, learn] = await Promise.all([project.list(refOf({ workspace, key })), project.projects(), learner?.status() || null]);
    const s = getSettings();
    return { on: Object.fromEntries(MEMORY_SYSTEMS.map((x) => [x.id, on(x.id)])), savedInfo: saved(), memories: learned(), project: at, projects, learn, days: HISTORY_DAYS, lastTidy: s.memoryTidyAt || 0, lastDream: s.memoryConsolidationAt || 0 };
  }

  // ---- Saved Info. Codes for the page to say in the user's language; error is the same for the terminal and the model.
  const WHY = { empty: () => 'Write something first', long: (p) => `it is ${p.n} characters long and one entry holds ${p.max}`, twice: () => 'that is in Saved Info already', count: (p) => `Saved Info is full (${p.max} entries)`, total: (p) => `Saved Info is full: together it can hold ${p.max} characters`, secret: () => 'it holds what looks like a password, key or token', gone: () => 'that entry isn’t there any more' };
  const no = (code, more = {}) => ({ ok: false, code, ...more, error: WHY[code](more) });
  async function changeSaved({ action = 'add', id = '', text, muted, entry: was = null, at = -1, by = 'you' } = {}) {
    keeper.fresh(); const list = [...saved()]; const i = list.findIndex((x) => x.id === id);
    if (action === 'restore') { // the window's Undo: where it was, as it was
      const [entry] = normalizeSaved([was]); if (!entry) return no('gone');
      if (!list.some((x) => x.id === entry.id)) { list.splice(at >= 0 ? Math.min(at, list.length) : list.length, 0, entry); await setSaved(list, 'back'); }
      return { ok: true, action: 'added', entry, savedInfo: saved() };
    }
    if (action !== 'add' && i < 0) return no('gone');
    if (action === 'remove') { const [entry] = list.splice(i, 1); await setSaved(list, by); return { ok: true, action: 'removed', entry, savedInfo: saved() }; }
    if (action === 'pause') { const { muted: _m, ...x } = list[i]; list[i] = { ...x, ...(muted ? { muted: true } : {}) }; await setSaved(list, by); return { ok: true, action: muted ? 'paused' : 'used', entry: list[i], savedInfo: saved() }; }
    const p = savedProblem(text, list, action === 'add' ? '' : id); if (p) return no(p.code, p);
    if (holdsSecret(text)) return no('secret');
    let entry; const t = cleanSaved(text);
    if (action === 'add') { entry = { id: newId(), text: t, created: now(), ...(by === 'agent' ? { by: 'agent' } : {}) }; list.push(entry); } else { entry = { ...list[i], text: t, updated: now() }; list[i] = entry; }
    await setSaved(list, by); return { ok: true, action: action === 'add' ? 'added' : 'updated', entry, savedInfo: saved() };
  }

  // ---- From Chats: one entry at a time, by id, on the list as it is now (a window that sent its whole list back could
  // undo what was learned in the meantime). core: Always Include. A new one starts as the caller says (the app: on); one
  // that is there already keeps its own.
  const gone = { ok: false, code: 'gone', error: 'That memory isn’t there anymore.' };
  async function changeLearned({ action = 'add', id = '', text = '', category = '', source = 'you', chat = '', asked = false, muted, core, by } = {}) {
    keeper.fresh(); const list = [...learned()]; let i = id ? list.findIndex((x) => x.id === id) : -1; const who = by || (source === 'you' ? 'you' : source);
    if (action !== 'add' && i < 0) return gone;
    if (action === 'remove') { const [entry] = list.splice(i, 1); await setLearned(list, who); return { ok: true, action: 'removed', entry, memories: learned() }; }
    if (action === 'set') { list[i] = { ...list[i], ...(muted === undefined ? {} : { muted: !!muted }), ...(core === undefined ? {} : { core: !!core }) }; await setLearned(list, who); return { ok: true, action: 'updated', entry: list[i], memories: learned() }; }
    const t = String(text).replace(/\s+/g, ' ').trim().slice(0, 400); if (t.length < 4) return { ok: false, code: 'empty', error: 'Write something first' };
    if (holdsSecret(t)) return { ok: false, code: 'secret', error: WHY.secret() };
    const kind = MEM_CATS.includes(category) ? category : i >= 0 ? list[i].category : 'note';
    if (i < 0) i = list.findIndex((x) => !x.project && memSimilar(x.text, t) >= 0.75);
    if (i < 0 && who !== 'you' && on('saved') && saved().some((x) => !x.muted && memSimilar(x.text, t) >= 0.75)) return { ok: false, code: 'twice', error: WHY.twice() };
    const base = i >= 0 ? { ...list[i] } : { id: newId(), source: ['you', 'agent', 'auto'].includes(source) ? source : 'you', created: now(), muted: false, ...(core === undefined ? {} : { core: !!core }) };
    const entry = { ...base, text: t, category: kind, ...(i >= 0 ? { updated: now() } : {}), ...(chat && (i < 0 || base.chats) ? { chats: [...new Set([...(base.chats || []), chat])] } : {}), ...(asked ? { asked: true } : {}), ...(who === 'you' && i >= 0 ? { edited: true } : {}) };
    entry.topic = topicForMemory({ ...entry, topic: '' });
    if (i >= 0) list[i] = entry; else list.push(entry);
    await setLearned(list, who); return { ok: true, action: i >= 0 ? 'updated' : 'added', entry, memories: learned() };
  }

  // Everything of one kind, for good: its history goes too, since that holds the text.
  async function forget(kind, where = {}) {
    if (kind === 'history') return { ok: true, count: await history.drop(() => true) };
    if (kind === 'project') return project.clear(refOf(where));
    keeper.fresh(); const n = kind === 'saved' ? saved().length : learned().length;
    await (kind === 'saved' ? setSaved([], 'you') : setLearned([], 'you')); await history.drop((h) => h.kind === kind); return { ok: true, count: n };
  }

  // ---- the history
  async function putBack(id) {
    const h = await history.get(id); if (!h?.item) return { ok: false, code: 'gone', error: 'That isn’t in the history anymore.' };
    if (h.kind === 'project') return project.save({ key: h.key, root: h.root }, { ...h.item, was: h.item.name === h.name ? '' : h.name }, { by: 'back', keepDates: true });
    keeper.fresh(); const list = [...(h.kind === 'saved' ? saved() : learned())]; const i = list.findIndex((x) => x.id === h.item.id);
    if (i >= 0) list[i] = { ...h.item, updated: now() }; else list.push(h.item);
    await (h.kind === 'saved' ? setSaved(list, 'back') : setLearned(list, 'back')); return { ok: true };
  }
  const historyList = async (o) => (await history.list(o)).map(({ item, ...h }) => ({ ...h, canPutBack: !!item }));

  // ---- the tools. check: only says whether it would work (the page asks for permission after that, not before a refusal).
  const say = (output) => ({ ok: true, output }); const err = (output) => ({ ok: false, output });
  const noteText = (n) => `${n.name} [${n.kind}, saved ${day(n.updated)}]: ${n.description}\n\n${n.text}`;
  async function noteTool(action, a, { workspace, chat, check }) {
    if (!on('project')) return err(memoryOffText('project'));
    const at = await project.list({ workspace }); if (!at) return err('This chat has no project folder, so it has no project memory. What is about the user goes to remember.');
    if (action === 'list') return say(at.notes.length ? memoryListText({ notes: at.notes, project: at.name }) : `No notes about ${at.name} yet. Save one with action save.`);
    const name = noteName(a.name || ''); const had = at.notes.find((n) => n.name === name);
    if (action === 'read') { const n = name ? await project.read({ workspace }, name) : null; return n ? say(noteText(n)) : err(`There is no note called ${a.name || '(no name)'}. ${at.notes.length ? `There are: ${at.notes.slice(0, 40).map((x) => x.name).join(', ')}.` : 'This project has no notes yet.'}`); }
    if (action === 'delete') {
      if (!had) return err(`There is no note called ${a.name || '(no name)'}. action list shows them.`);
      if (!check) await project.remove({ workspace }, name, { by: 'agent' }); return say(`Deleted the project note "${name}".`);
    }
    if (!String(a.text ?? '').trim() && !had) return err('Not saved: text is required (the note itself, in Markdown).');
    if (holdsSecret(`${a.description || ''}\n${a.text || ''}`)) return err('Not saved: it holds what looks like a password, key or token. Say where it is kept instead.');
    if (check) return say('');
    const r = await project.save({ workspace }, { name: a.name, description: a.description, kind: a.kind, text: a.text, chat }, { by: 'agent' });
    if (!r.ok) return err(`Not saved: ${r.error}.`);
    return { same: r.action === 'same', ...say(`${r.action === 'added' ? 'Saved' : r.action === 'same' ? 'Nothing changed in' : 'Updated'} the project note "${r.note.name}".${r.similar?.length ? ` ${r.similar.map((x) => `"${x}"`).join(' and ')} ${r.similar.length > 1 ? 'say' : 'says'} nearly the same: put them into one note and delete the other.` : ''}`) };
  }
  async function tool(name, args = {}, { workspace = '', userText = '', chat = '', check = false, readOnly = false } = {}) {
    keeper.fresh(); const a = args || {}; const id = String(a.id || '').trim();
    if (name === 'project_memory') {
      const action = projectAction(a);
      if (readOnly && !['list', 'read'].includes(action)) return err('Plan mode only reads: the note can be saved once the plan is approved.');
      return noteTool(action, a, { workspace, chat, check });
    }
    if (name === 'memory_list') {
      const scope = ['global', 'project', 'saved'].includes(a.scope) ? a.scope : 'all'; const want = (x) => scope === 'all' || (scope === 'global' ? x !== 'project' : scope === x);
      const at = want('project') && workspace && on('project') ? await project.list({ workspace }) : null;
      return say(memoryListText({ saved: want('saved') && on('saved') ? saved() : null, chats: want('chats') && on('chats') ? learned().filter((x) => !x.muted) : null, notes: at?.notes || null, project: at?.name, off: MEMORY_SYSTEMS.filter((x) => want(x.id) && !on(x.id)).map((x) => x.id) }) || 'No memories yet.');
    }
    const mine = id ? saved().find((x) => x.id === id) : null; const old = id ? learned().find((x) => x.id === id) : null;
    const note = id && !mine && !old && workspace && on('project') ? await project.read({ workspace }, id) : null;
    const none = err(`Error: there is no memory with id ${a.id}. memory_list shows them.`);
    if (name === 'memory_read') {
      if (note) return say(noteText(note));
      const x = mine || old; if (!x) return none;
      return say(JSON.stringify({ id: x.id, kind: mine ? 'Saved Info (the user’s own words)' : 'from chats', text: x.text, ...(old ? { category: x.category, savedBy: x.source } : {}), created: new Date(x.created || 0).toISOString(), updated: x.updated ? new Date(x.updated).toISOString() : undefined, paused: !!x.muted }, null, 2));
    }
    if (name === 'memory_forget') {
      if (note) return noteTool('delete', { name: note.name }, { workspace, chat, check });
      if (!mine && !old) return none;
      if (mine && !asksToChange(userText)) return err('Not deleted: Saved Info is the user’s own, and their latest message doesn’t ask for it to go.');
      if (!check) await (mine ? changeSaved({ action: 'remove', id, by: 'agent' }) : changeLearned({ action: 'remove', id, by: 'agent' })); return say('Memory deleted.');
    }
    // remember (and memory_write, its older name): which kind it belongs to
    // (what the user asked to remember is Saved Info, in their own words, also when the model didn't say so)
    const own = !a.scope && !id && on('saved') ? keepForAgent(a.text, { userText, list: saved() }) : null;
    const to = own?.ok || own?.same ? keepsWhere(own.text, { project: !!workspace && on('project'), said: userText }) : '';
    const forProject = !!workspace && (a.scope === 'project' || !!note || (!a.scope && !mine && !old && (to ? to === 'project' : a.category === 'project' || (on('project') && aboutThisProject(a.text)))));
    if (id && !mine && !old && !note) return none;
    if (!String(a.text || '').trim()) return err('Error: text is required.');
    if (a.scope === 'saved' || mine || to === 'saved') {
      if (!on('saved')) return err(memoryOffText('saved'));
      const v = keepForAgent(a.text, { userText, list: saved(), id: mine ? id : '' }); if (v.same) return { ...say(`That is in Saved Info already: ${v.text}`), same: true }; if (!v.ok) return err(`Not saved: ${v.reason}.`);
      if (holdsSecret(v.text)) return err('Not saved: memories never hold passwords, keys, tokens or other secrets.');
      if (check) return say('');
      const r = await changeSaved({ action: mine ? 'change' : 'add', id, text: v.text, by: 'agent' }); return r.ok ? say(mine ? 'Saved Info updated.' : `Added to Saved Info, in the user’s own words: ${v.text}`) : err(`Not saved: ${r.error}.`);
    }
    if (forProject && !old) {
      const kind = { preference: 'working', rule: 'working' }[a.category] || 'decision';
      return noteTool('save', { name: note?.name || nameFor(a.text), description: a.text, text: a.text, kind: note?.kind || kind }, { workspace, chat, check });
    }
    if (!on('chats')) return err(memoryOffText('chats'));
    const v = vetMemory({ text: a.text, category: a.category }, { userText, source: 'agent' }); if (!v.ok) return err(`Not saved: ${v.reason}.`);
    if (check) return say('');
    const r = await changeLearned({ action: 'add', id, text: v.text, category: v.category, source: 'agent', chat, asked: asksToKeep(userText), core: true, by: 'agent' });
    return r.ok ? say(`Memory ${r.action}.`) : err(`Not saved: ${r.error}.`);
  }

  // After a reply in which the AI saved nothing: what the message plainly asks to have kept is kept all the same, in the
  // user's words. No model is asked. -> [{ kind: 'saved' | 'project', text }]
  async function keepAsked(userText, { workspace = '', chat = '' } = {}) {
    const kept = []; keeper.fresh();
    for (const text of askedToKeep(userText)) {
      const where = keepsWhere(text, { project: !!workspace && on('project'), said: userText }); if (!on(where)) continue;
      const r = await tool('remember', { text, scope: where }, { workspace, userText, chat }); if (r.ok && !r.same) kept.push({ kind: where, text });
    }
    return kept;
  }

  // ---- files
  function exportFile() {
    keeper.fresh(); const p = exportMemoriesPayload();
    return { ...p, savedInfo: saved().map(({ text, created, updated, muted }) => ({ text, created, ...(updated ? { updated } : {}), ...(muted ? { muted: true } : {}) })) };
  }
  const add = (into, r) => { for (const k of ['added', 'updated', 'skipped']) into[k] += Number(r?.[k]) || 0; };
  // { savedInfo, memories } from a memory file or from the settings of an export; older: from before there were three kinds.
  async function mergeLists({ savedInfo, memories }, { by = 'import' } = {}) {
    const totals = { added: 0, updated: 0, skipped: 0 }; keeper.fresh();
    const older = !Array.isArray(savedInfo); const parts = older ? splitMemories(memories) : { savedInfo: normalizeSaved(savedInfo), memories: memories || [], project: (memories || []).filter((x) => x?.project) };
    const list = [...saved()];
    for (const x of parts.savedInfo) {
      if (savedProblem(x.text, list) || holdsSecret(x.text)) { totals.skipped++; continue; }
      list.push({ ...x, id: list.some((y) => y.id === x.id) ? newId() : x.id }); totals.added++;
    }
    if (list.length > saved().length) await setSaved(list, by);
    const notes = parts.project; if (notes.length) { const done = await project.adopt(notes, { by }); totals.added += done.length; totals.skipped += notes.length - done.length; }
    const rest = parts.memories.filter((x) => !x?.project); if (rest.length) add(totals, await importMemoriesText(JSON.stringify({ memories: rest }), { by }));
    return totals;
  }
  // files: [{ name, text }] (.json, .md or .txt); into: the tab it was dropped on, for a file that doesn't say what it is.
  async function importFiles(files, { into = 'chats', workspace = '', key = '' } = {}) {
    const totals = { added: 0, updated: 0, skipped: 0, problems: [] }; const ref = refOf({ workspace, key }); const notes = [];
    for (const f of (Array.isArray(files) ? files : []).slice(0, 300)) {
      const raw = String(f?.text ?? '').replace(/^\uFEFF/, ''); const file = String(f?.name || '');
      try {
        if (/^\s*[[{]/.test(raw)) {
          let j; try { j = JSON.parse(raw); } catch { throw Object.assign(new Error('the file isn’t valid JSON'), { code: 'json' }); }
          if (j?.format === PROJECT_MEMORY_FORMAT || Array.isArray(j?.notes)) { notes.push(...(j.notes || [])); continue; }
          const from = Array.isArray(j) ? { memories: j } : Array.isArray(j?.memories) || Array.isArray(j?.savedInfo) ? j : j?.settings && (Array.isArray(j.settings.memories) || Array.isArray(j.settings.savedInfo)) ? j.settings : null;
          if (!from) throw Object.assign(new Error('this file has no memories in it'), { code: 'none' });
          add(totals, await mergeLists({ savedInfo: from.savedInfo, memories: (from.memories || []).map((x) => (typeof x === 'string' ? { text: x, source: into === 'saved' ? 'you' : 'auto', category: 'note' } : x)) }));
        } else if (/^---[ \t]*\r?\n[\s\S]*?\r?\n---/.test(raw) || (into === 'project' && raw.trim())) {
          if (/^MEMORY\.md$/i.test(file.split(/[\\/]/).pop())) continue; // (the list of the notes next to it, written again from them)
          notes.push(parseNote(raw, file));
        } else {
          const lines = raw.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l && !l.startsWith('#'));
          if (!lines.length) throw Object.assign(new Error('this file has no memories in it'), { code: 'none' });
          add(totals, into === 'saved' ? await mergeLists({ savedInfo: lines.map((text) => ({ text })), memories: [] }) : await importMemoriesText(lines.join('\n'), { by: 'import' }));
        }
      } catch (e) { totals.problems.push({ file, code: e.code || 'failed', error: e.message }); }
    }
    if (notes.length) {
      const r = await project.importNotes(ref, notes.map((n) => ({ ...n, kind: noteKind(n.kind) }))); add(totals, r);
      if (r.error) totals.problems.push({ file: '', code: r.code, error: r.error });
    }
    return totals;
  }

  return { forTurn, overview, changeSaved, changeLearned, forget, putBack, historyList, tool, keepAsked, exportFile, exportNotes: (o) => project.exportNotes(refOf(o)), importFiles, mergeLists, addMemoryItem };
}
