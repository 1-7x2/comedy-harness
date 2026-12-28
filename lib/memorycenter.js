// The three kinds of memory in one place (public/memorykinds.js says what each is for): what a turn's prompt needs, the
// tools the AI uses on them, the changes the Memory window and the terminal make, "Put Back" from the history, and the
// files they are exported to and imported from. The app's server and the terminal both run this, so an AI meets the same
// rules in both.
import { askedToKeep, memSimilar, topicForMemory, vetMemory, wasJoked, MEM_CATS } from '../public/memory.js';
import {
  MEMORY_SYSTEMS, aboutThisProject, asksToChange, asksToKeep, cleanSaved, day, keepForAgent, keepsWhere,
  memoryListText, memoryOffText, memoryOn, nameFor, normalizeSaved, noteKind, noteName, parseNote, projectAction,
  savedProblem, splitMemories,
} from '../public/memorykinds.js';
import { LINE_MAX, SECTION_MAX, categoryFor, isOver, isOwn, sectionFor, sectionOf, standsOn, weakest } from '../public/memorysummary.js';
import { detectContradiction } from './memorystore.js';
import { HISTORY_DAYS, changesById } from './memoryhistory.js';
import { PROJECT_MEMORY_FORMAT, holdsSecret } from './projectmemory.js';

const MEMORY_FORMAT = 'comedy-harness-memory'; const MOST = 200;
export const MEMORY_TOOLS = ['remember', 'memory_write', 'memory_list', 'memory_read', 'memory_forget', 'project_memory'];

export function createMemoryCenter({ getSettings, saveSettings, newId, keeper, history, project, learner = null, addMemoryItem, exportMemoriesPayload, importMemoriesText, now = Date.now }) {
  const on = (id) => memoryOn(getSettings(), id);
  const saved = () => getSettings().savedInfo || []; const learned = () => getSettings().memories || [];
  // (the history is waited for: a terminal ends right after a change)
  const setSaved = async (list, by) => { getSettings().savedInfo = list; await saveSettings({ memoryBy: by }); await history.settled(); };
  const setLearned = async (list, by) => { getSettings().memories = list.slice(-MOST); await saveSettings({ memoryBy: by }); await history.settled(); };
  // What one message brought into a chat's memory, so "jk" as the next one can take it back (public/joking.js): the last
  // message of each chat that did, as long as the app runs. msg: the message's id.
  const brought = new Map(); const lists = () => ({ saved: [...saved()], chats: [...learned()] });
  // What some work changed in the two lists: diff, and of: which entries, for the history.
  async function seen(work) {
    keeper.fresh(); const was = lists(); const r = await work(); const is = lists(); const diff = { saved: changesById(was.saved, is.saved), chats: changesById(was.chats, is.chats) };
    return { r, diff, of: ['saved', 'chats'].flatMap((k) => [...diff[k].added, ...diff[k].removed, ...diff[k].changed.map((c) => c.now)].map((x) => `${k}|${x.id}`)) };
  }
  const takingBack = async (chat, back, work, notes = []) => { const from = now(); const { r, of } = await seen(work); await history.mark({ chat, back, from, of: [...of, ...notes.flatMap((h) => [h.name, h.item?.name || h.name]).map((n) => `project|${n}`)] }); return r; };
  async function noting({ chat = '', msg = '' }, work) {
    if (!chat) return work(); const at = now(); const { r, diff, of } = await seen(work); if (!of.length) return r; await history.mark({ chat, msg, from: at, of }); if (!msg) return r;
    const had = brought.get(chat); brought.delete(chat); brought.set(chat, { msg, at: had?.msg === msg ? had.at : at, diffs: [...(had?.msg === msg ? had.diffs : []), diff] }); if (brought.size > 50) brought.delete(brought.keys().next().value);
    return r;
  }
  // -> { forgot: [the texts that went] }. What was changed again in the meantime stays as it is.
  async function takeBack({ chat = '', msg = '', since = 0, msgs = null } = {}) {
    if (since) {
      const p = await broughtLater({ chat, since, msgs }); if (!p.forgot.length) return { forgot: [] }; brought.delete(chat);
      return takingBack(chat, since, async () => {
        for (const h of p.notes) { const at = { key: h.key, root: h.root }; await (h.item ? project.save(at, { ...h.item, was: h.what === 'removed' || h.item.name === h.name ? '' : h.name }, { by: 'back', keepDates: true }) : project.remove(at, h.name, { by: 'back' })); }
        if (p.lists) await store(p.lists.saved, p.lists.chats, 'back'); return { forgot: p.forgot };
      }, p.notes);
    }
    const b = brought.get(chat); if (!b || b.msg !== msg) return { forgot: [] }; brought.delete(chat); return takingBack(chat, b.at, () => undoDiffs(b.diffs));
  }
  // Rewind goes back to any message: what this chat brought in or changed since then, out of the history, so also after the app was
  // closed. msgs: the messages that go (what an earlier one brought may have been written down after the next was sent). What was
  // changed again later, by the user or another chat, stays as it is. -> { forgot: [texts], lists: as they would be, notes: [to put back] }
  async function broughtLater({ chat = '', since = 0, msgs = null } = {}) {
    keeper.fresh(); await history.settled(); const to = lists(); const forgot = []; const notes = []; const touched = new Set(); const undone = new Map(); let changed = false; const put = (k, list, text) => { to[k] = list; changed = true; forgot.push(text); };
    for (const h of await history.list({ limit: 500 })) { // (the newest first)
      if (h.at < since) continue; const key = [h.kind, h.key, h.ref || h.name].join('|');
      if (h.back && h.chat === chat) { if (!touched.has(key)) undone.set(key, Math.min(h.back, undone.get(key) ?? Infinity)); continue; } if (h.at >= undone.get(key)) continue; // (taken back already)
      if (h.chat !== chat || (msgs && h.msg && !msgs.includes(h.msg))) { touched.add(key); continue; } if (touched.has(key)) continue;
      if (h.kind === 'project') { notes.push(h); forgot.push(h.name); continue; }
      const list = to[h.kind]; if (!list) continue; const is = list.find((x) => x.id === h.ref);
      if (h.what === 'removed' ? !is && h.item : is?.text === h.text) put(h.kind, h.what === 'added' ? list.filter((x) => x !== is) : h.what === 'changed' ? list.map((x) => (x === is ? h.item : x)) : [...list, h.item], h.text);
    }
    for (const x of to.chats) if (x.heard >= since && x.source === 'auto' && !x.edited && x.chats?.length === 1 && x.chats[0] === chat) put('chats', to.chats.filter((y) => y !== x), x.text); // (learned later on, from these messages alone: lib/learnmemory.js)
    return { forgot: [...new Set(forgot)], lists: changed ? to : null, notes };
  }
  // What goes with it, in words, for the question before.
  const broughtSince = async (o) => (await broughtLater(o)).forgot;
  async function undoDiffs(diffs) {
    keeper.fresh(); const now2 = lists(); const forgot = []; const same = (a, c) => JSON.stringify(a) === JSON.stringify(c);
    for (const diff of [...diffs].reverse()) for (const k of ['saved', 'chats']) {
      const d = diff[k]; let list = now2[k];
      for (const x of d.added) if (list.some((y) => same(x, y))) { list = list.filter((y) => y.id !== x.id); forgot.push(x.text); }
      for (const c of d.changed) if (list.some((y) => same(c.now, y))) { list = list.map((y) => (y.id === c.old.id ? c.old : y)); if (c.old.text !== c.now.text) forgot.push(c.now.text); }
      for (const x of d.removed) if (!list.some((y) => y.id === x.id)) list = [...list, x];
      now2[k] = list;
    }
    await store(now2.saved, now2.chats, 'back'); return { forgot: [...new Set(forgot)] };
  }
  const refOf = ({ workspace = '', key = '' } = {}) => (key ? { key } : { workspace });

  // What the prompt of a turn in this folder needs, as it is right now (a terminal or an editor may have saved something).
  async function forTurn(workspace = '') {
    keeper.fresh(); const at = on('project') && workspace ? await project.list({ workspace }) : null;
    return { on: Object.fromEntries(MEMORY_SYSTEMS.map((x) => [x.id, on(x.id)])), savedInfo: saved(), memories: learned(), project: at ? { key: at.key, name: at.name, notes: at.notes.map(({ name, description, kind, updated }) => ({ name, description, kind, updated })) } : null };
  }
  async function overview({ workspace = '', key = '' } = {}) {
    keeper.fresh(); const [at, projects, learn] = await Promise.all([project.list(refOf({ workspace, key })), project.projects(), learner?.status() || null]);
    const s = getSettings();
    return { on: Object.fromEntries(MEMORY_SYSTEMS.map((x) => [x.id, on(x.id)])), savedInfo: saved(), memories: learned(), project: at, projects, learn, days: HISTORY_DAYS, checkIn: s.memCheckIn !== false, lastTidy: s.memoryTidyAt || 0, lastDream: s.memoryConsolidationAt || 0 };
  }

  // ---- Memory Summary. Codes for the page to say in the user's language; error is the same for the terminal and the model.
  const WHY = { empty: () => 'Write something first', long: (p) => `it is ${p.n} characters long and one entry holds ${p.max}`, twice: () => 'that is in the Memory Summary already', count: (p) => `the Memory Summary is full (${p.max} entries)`, total: (p) => `the Memory Summary is full: together it can hold ${p.max} characters`, secret: () => 'it holds what looks like a password, key or token', gone: () => 'that entry isn’t there any more' };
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
    if (action === 'asked') { list[i] = { ...list[i], askedAt: now() }; await setSaved(list, 'auto'); return { ok: true, action: 'updated', entry: list[i], savedInfo: saved() }; } // ("how did it go?": once)
    if (action === 'pause') { const { muted: _m, ...x } = list[i]; list[i] = { ...x, ...(muted ? { muted: true } : {}) }; await setSaved(list, by); return { ok: true, action: muted ? 'paused' : 'used', entry: list[i], savedInfo: saved() }; }
    const p = savedProblem(text, list, action === 'add' ? '' : id); if (p) return no(p.code, p);
    if (holdsSecret(text)) return no('secret');
    let entry; const t = cleanSaved(text);
    if (action === 'add') { entry = { id: newId(), text: t, created: now(), ...(by === 'agent' ? { by: 'agent' } : {}) }; list.push(entry); } else { const { by: _b, ...x } = list[i]; entry = { ...x, ...(by === 'agent' || _b === 'agent' ? { by: 'agent' } : {}), text: t, updated: now() }; list[i] = entry; } // (a line the app wrote is theirs once they changed it: it stays in its section, and nothing rewrites it)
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

  // ---- after a message: what readForMemory (public/memorysummary.js) made of it, already checked against the user's words.
  // One change at a time, on the lists as they are now. -> { ok, done: [{ what: 'added' | 'updated' | 'forgot', to, text }] }
  // by: 'auto' from a message, 'you' for what was typed into the box under the summary.
  const applyUpdate = (ops, o = {}) => noting(o, () => applyOps(ops, o));
  async function applyOps(ops, { chat = '', by = 'auto' } = {}) {
    keeper.fresh(); const done = []; let sum = [...saved()]; let box = [...learned()]; const at = now(); const none = new Set();
    const heard = (x) => ({ ...x, seen: (x.seen || 1) + 1, last: at, ...(chat ? { chats: [...new Set([...(x.chats || []), chat])].slice(-20) } : {}) });
    const intoBox = (text, category, was = {}) => { // a detail: a new one, or one that is there already
      const i = box.findIndex((x) => !x.project && memSimilar(x.text, text) >= 0.75);
      if (i >= 0) { box[i] = { ...box[i], ...(chat && box[i].chats ? { chats: [...new Set([...box[i].chats, chat])] } : {}) }; return false; }
      const x = { id: newId(), text, category, source: 'auto', created: was.created || at, muted: false, core: true, ...(chat || was.chats?.length ? { chats: [...new Set([...(was.chats || []), ...(chat ? [chat] : [])])] } : {}) }; x.topic = topicForMemory(x); box.push(x); return true;
    };
    for (const op of (Array.isArray(ops) ? ops : []).slice(0, 12)) {
      if (op?.do === 'forget') {
        const had = [...sum, ...box].find((x) => x.id === op.id); if (!had) continue;
        sum = sum.filter((x) => x !== had); box = box.filter((x) => x !== had); done.push({ what: 'forgot', to: '', text: had.text }); continue;
      }
      const text = String(op?.text || '').replace(/\s+/g, ' ').trim().slice(0, LINE_MAX); if (text.length < 3 || holdsSecret(text)) continue;
      const old = op.replaces ? [...sum, ...box].find((x) => x.id === op.replaces) : null;
      if (op.to !== 'summary') {
        if (!on('chats')) continue; const i = old ? box.indexOf(old) : -1;
        if (sum.some((x) => memSimilar(x.text, text) >= 0.75)) { sum = sum.map((x) => (!isOwn(x) && memSimilar(x.text, text) >= 0.75 ? heard(x) : x)); continue; }
        if (i >= 0) { const x = { ...old, text, category: MEM_CATS.includes(op.category) ? op.category : old.category, updated: at, ...(chat && old.chats ? { chats: [...new Set([...old.chats, chat])] } : {}) }; x.topic = topicForMemory({ ...x, topic: '' }); box[i] = x; done.push({ what: 'updated', to: 'chats', text }); } else if (intoBox(text, MEM_CATS.includes(op.category) ? op.category : 'fact')) done.push({ what: 'added', to: 'chats', text });
        continue;
      }
      if (!on('saved')) continue; const section = sectionOf({ by: 'auto', section: op.section });
      // The same said again makes a line stronger; something else about the same thing takes its place.
      const same = sum.find((x) => !x.muted && x !== old && (memSimilar(x.text, text) >= 0.75 || (isOwn(x) && standsOn(text, [x.text]))) && !detectContradiction(x, { text }));
      if (same) { if (!isOwn(same)) sum[sum.indexOf(same)] = heard(same); else none.add(same.id); if (old && !isOwn(old)) sum = sum.filter((x) => x !== old); continue; }
      const stale = old && sum.includes(old) ? old : sum.find((x) => !isOwn(x) && detectContradiction(x, { text }));
      if (stale) { sum[sum.indexOf(stale)] = isOwn(stale) ? { ...stale, text, updated: at } : { ...heard(stale), text, section, updated: at, askedAt: undefined }; done.push({ what: 'updated', to: 'summary', text }); } else {
        const from = box.find((x) => !x.project && (x === old || memSimilar(x.text, text) >= 0.75));
        sum.push({ id: newId(), text, by: 'auto', section, created: from?.created || at, last: at, ...(from?.chats?.length || chat ? { chats: [...new Set([...(from?.chats || []), ...(chat ? [chat] : [])])] } : {}), ...(from?.chats?.length > 1 ? { seen: from.chats.length } : {}) }); done.push({ what: old ? 'updated' : 'added', to: 'summary', text });
      }
      box = box.filter((x) => x.project || x.source === 'you' || (x !== old && memSimilar(x.text, text) < 0.75)); // (it is in one place only)
    }
    ({ sum, box } = settle(sum, box, intoBox)); await store(sum, box, by === 'you' ? 'you' : 'auto'); return { ok: true, done };
  }
  // What came up in three chats or more is no small thing: it moves up into the summary. What a full section has no room
  // for moves down, and what was "right now" and is long over goes (the history keeps it a while).
  function settle(sum, box, intoBox) {
    if (!on('saved')) return { sum, box }; const at = now();
    for (const x of box.filter((m) => !m.project && !m.muted && m.source === 'auto' && !m.edited && m.core !== false && m.chats?.length > 2 && ['fact', 'preference', 'rule', 'project', 'topic'].includes(m.category))) {
      const section = sectionFor(x.category, x.text); if (sum.filter((s) => !isOwn(s) && sectionOf(s) === section).length >= SECTION_MAX) continue;
      box.splice(box.indexOf(x), 1); if (!sum.some((s) => memSimilar(s.text, x.text) >= 0.75)) sum.push({ id: x.id, text: x.text.slice(0, LINE_MAX), by: 'auto', section, created: x.created, last: x.updated || at, seen: x.chats.length, chats: x.chats });
    }
    let kept = sum.filter((x) => !isOver(x, at));
    for (const section of ['you', 'work', 'likes', 'answers', 'now']) for (let w = weakest(kept, section); w; w = weakest(kept, section)) { const out = w; kept = kept.filter((x) => x !== out); if (section !== 'now' && on('chats')) intoBox?.(out.text, categoryFor(section, out.text), out); }
    return { sum: kept, box };
  }
  async function store(sum, box, by) {
    const s = getSettings(); const same = (a, b) => JSON.stringify(a) === JSON.stringify(b); if (same(sum, saved()) && same(box, learned())) return;
    s.savedInfo = normalizeSaved(sum); s.memories = box.slice(-MOST); await saveSettings({ memoryBy: by }); await history.settled();
  }
  // After learning from several chats (lib/learnmemory.js): the same moves, without a message.
  async function tidySummary() {
    keeper.fresh(); const box = [...learned()]; const { sum, box: rest } = settle([...saved()], box, (text, category, was) => { box.push({ id: newId(), text, category, source: 'auto', created: was.created || now(), muted: false, core: true, ...(was.chats?.length ? { chats: was.chats } : {}) }); return true; }); await store(sum, rest, 'learned');
  }
  // The first summary, from the notes and the chats there are (learner.build asks for it). lines: { text, section, chats, notes: [ids it says it all of] }
  async function writeSummary(lines) {
    keeper.fresh(); const sum = [...saved()]; let box = [...learned()]; let added = 0; if (!on('saved')) return 0;
    for (const l of lines) {
      if (sum.some((x) => memSimilar(x.text, l.text) >= 0.75) || sum.filter((x) => !isOwn(x) && sectionOf(x) === l.section).length >= SECTION_MAX || holdsSecret(l.text)) continue;
      const from = box.filter((x) => (l.notes || []).includes(x.id)); const chats = [...new Set([...(l.chats || []), ...from.flatMap((x) => x.chats || [])])];
      sum.push({ id: newId(), text: l.text, by: 'auto', section: l.section, created: Math.min(now(), ...from.map((x) => x.created || now())), last: now(), ...(chats.length ? { chats } : {}), ...(chats.length > 1 ? { seen: chats.length } : {}) }); added++;
      box = box.filter((x) => !from.includes(x) || x.source === 'you' || memSimilar(x.text, l.text) < 0.75);
    }
    await store(sum, box, 'learned'); return added;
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
  const JOKED = 'Not saved: they were joking or being sarcastic. Memory holds only what they mean.';
  const say = (output) => ({ ok: true, output }); const err = (output) => ({ ok: false, output });
  const noteText = (n) => `${n.name} [${n.kind}, saved ${day(n.updated)}]: ${n.description}\n\n${n.text}`;
  async function noteTool(action, a, { workspace, chat, msg = '', check }) {
    if (!on('project')) return err(memoryOffText('project'));
    const at = await project.list({ workspace }); if (!at) return err('This chat has no project folder, so it has no project memory. What is about the user goes to remember.');
    if (action === 'list') return say(at.notes.length ? memoryListText({ notes: at.notes, project: at.name }) : `No notes about ${at.name} yet. Save one with action save.`);
    const name = noteName(a.name || ''); const had = at.notes.find((n) => n.name === name);
    if (action === 'read') { const n = name ? await project.read({ workspace }, name) : null; return n ? say(noteText(n)) : err(`There is no note called ${a.name || '(no name)'}. ${at.notes.length ? `There are: ${at.notes.slice(0, 40).map((x) => x.name).join(', ')}.` : 'This project has no notes yet.'}`); }
    if (action === 'delete') {
      if (!had) return err(`There is no note called ${a.name || '(no name)'}. action list shows them.`);
      if (!check) { const from = now(); await project.remove({ workspace }, name, { by: 'agent' }); await history.mark({ chat, msg, from, of: [`project|${name}`] }); } return say(`Deleted the project note "${name}".`);
    }
    if (!String(a.text ?? '').trim() && !had) return err('Not saved: text is required (the note itself, in Markdown).');
    if (holdsSecret(`${a.description || ''}\n${a.text || ''}`)) return err('Not saved: it holds what looks like a password, key or token. Say where it is kept instead.');
    if (check) return say('');
    const from = now(); const r = await project.save({ workspace }, { name: a.name, description: a.description, kind: a.kind, text: a.text, chat }, { by: 'agent' });
    if (!r.ok) return err(`Not saved: ${r.error}.`); await history.mark({ chat, msg, from, of: [`project|${r.note.name}`] });
    return { same: r.action === 'same', ...say(`${r.action === 'added' ? 'Saved' : r.action === 'same' ? 'Nothing changed in' : 'Updated'} the project note "${r.note.name}".${r.similar?.length ? ` ${r.similar.map((x) => `"${x}"`).join(' and ')} ${r.similar.length > 1 ? 'say' : 'says'} nearly the same: put them into one note and delete the other.` : ''}`) };
  }
  const tool = (name, args = {}, o = {}) => (o.check ? useTool(name, args, o) : noting(o, () => useTool(name, args, o)));
  async function useTool(name, args = {}, { workspace = '', userText = '', chat = '', msg = '', check = false, readOnly = false } = {}) {
    keeper.fresh(); const a = args || {}; const id = String(a.id || '').trim();
    if (name === 'project_memory') {
      const action = projectAction(a);
      if (readOnly && !['list', 'read'].includes(action)) return err('Plan mode only reads: the note can be saved once the plan is approved.');
      if (action === 'save' && wasJoked(`${a.description || ''} ${a.text || ''}`, userText)) return err(JOKED);
      return noteTool(action, a, { workspace, chat, msg, check });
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
      return say(JSON.stringify({ id: x.id, kind: mine ? 'Memory Summary (the user’s own words)' : 'from chats', text: x.text, ...(old ? { category: x.category, savedBy: x.source } : {}), created: new Date(x.created || 0).toISOString(), updated: x.updated ? new Date(x.updated).toISOString() : undefined, paused: !!x.muted }, null, 2));
    }
    if (name === 'memory_forget') {
      if (note) return noteTool('delete', { name: note.name }, { workspace, chat, msg, check });
      if (!mine && !old) return none;
      if (mine && !asksToChange(userText)) return err('Not deleted: that is in the user’s own words, and their latest message doesn’t ask for it to go.');
      if (!check) await (mine ? changeSaved({ action: 'remove', id, by: 'agent' }) : changeLearned({ action: 'remove', id, by: 'agent' })); return say('Memory deleted.');
    }
    // remember (and memory_write, its older name): which kind it belongs to
    // (what the user asked to remember is Memory Summary, in their own words, also when the model didn't say so)
    const own = !a.scope && !id && on('saved') ? keepForAgent(a.text, { userText, list: saved() }) : null;
    const to = own?.ok || own?.same ? keepsWhere(own.text, { project: !!workspace && on('project'), said: userText }) : '';
    const forProject = !!workspace && (a.scope === 'project' || !!note || (!a.scope && !mine && !old && (to ? to === 'project' : a.category === 'project' || (on('project') && aboutThisProject(a.text)))));
    if (id && !mine && !old && !note) return none;
    if (!String(a.text || '').trim()) return err('Error: text is required.');
    if (wasJoked(a.text, userText)) return err(JOKED);
    if (a.scope === 'saved' || mine || to === 'saved') {
      if (!on('saved')) return err(memoryOffText('saved'));
      const v = keepForAgent(a.text, { userText, list: saved(), id: mine ? id : '' }); if (v.same) return { ...say(`That is in the Memory Summary already: ${v.text}`), same: true }; if (!v.ok) return err(`Not saved: ${v.reason}.`);
      if (holdsSecret(v.text)) return err('Not saved: memories never hold passwords, keys, tokens or other secrets.');
      if (check) return say('');
      const r = await changeSaved({ action: mine ? 'change' : 'add', id, text: v.text, by: 'agent' }); return r.ok ? say(mine ? 'Memory Summary updated.' : `Added to Memory Summary, in the user’s own words: ${v.text}`) : err(`Not saved: ${r.error}.`);
    }
    if (forProject && !old) {
      const kind = { preference: 'working', rule: 'working' }[a.category] || 'decision';
      return noteTool('save', { name: note?.name || nameFor(a.text), description: a.text, text: a.text, kind: note?.kind || kind }, { workspace, chat, msg, check });
    }
    if (!on('chats')) return err(memoryOffText('chats'));
    const v = vetMemory({ text: a.text, category: a.category }, { userText, source: 'agent' }); if (!v.ok) return err(`Not saved: ${v.reason}.`);
    if (check) return say('');
    const r = await changeLearned({ action: 'add', id, text: v.text, category: v.category, source: 'agent', chat, asked: asksToKeep(userText), core: true, by: 'agent' });
    return r.ok ? say(`Memory ${r.action}.`) : err(`Not saved: ${r.error}.`);
  }

  // After a reply in which the AI saved nothing: what the message plainly asks to have kept is kept all the same, in the
  // user's words. No model is asked. -> [{ kind: 'saved' | 'project', text }]
  async function keepAsked(userText, { workspace = '', chat = '', msg = '' } = {}) {
    const kept = []; keeper.fresh();
    for (const text of askedToKeep(userText)) {
      const where = keepsWhere(text, { project: !!workspace && on('project'), said: userText }); if (!on(where)) continue;
      const r = await tool('remember', { text, scope: where }, { workspace, userText, chat, msg }); if (r.ok && !r.same) kept.push({ kind: where, text });
    }
    return kept;
  }

  // ---- files
  function exportFile() {
    keeper.fresh(); const p = exportMemoriesPayload();
    return { ...p, savedInfo: saved().map(({ text, created, updated, muted, by, section, seen, last }) => ({ text, created, ...(updated ? { updated } : {}), ...(muted ? { muted: true } : {}), ...(by ? { by } : {}), ...(section ? { section } : {}), ...(seen ? { seen } : {}), ...(last ? { last } : {}) })) };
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

  return { applyUpdate, takeBack, broughtSince, tidySummary, writeSummary, forTurn, overview, changeSaved, changeLearned, forget, putBack, historyList, tool, keepAsked, exportFile, exportNotes: (o) => project.exportNotes(refOf(o)), importFiles, mergeLists, addMemoryItem };
}
