// Learning from chats: now and then, when nothing runs, the chats that changed are looked through for what they say about
// the user (preferences, projects, topics they come back to). One call to the model of the last chat reads only the user's
// own words, at most six chats at a time, and what it answers is checked here (vetLearned in public/memory.js): a small
// model makes things up. Each memory keeps the chats it came from; when they are deleted, it goes too, unless it has Always
// Include on (as what the app learns has from the start: always, in server.js).
// (What the user says about themselves in a message is caught right after the reply: autoMemory in public/memoryturn.js.)
// build: the first Memory Summary, for somebody who has chats or notes already and no line in it yet: one question, then
// the messages keep it up to date.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { seriousAll } from '../public/joking.js';
import { LEARN_PROMPT, canReplace, memSimilar, memTokens, parseMemoryReply, topicForMemory, vetLearned } from '../public/memory.js';
import { memoryOn } from '../public/memorykinds.js';
import { BUILD_PROMPT, LINE_MAX, isOwn, kindSection, meantIt, sectionFor, standsOn } from '../public/memorysummary.js';
import { alwaysIncluded } from '../public/memorylist.js';

const howMuch = (note, line) => { const mine = memTokens(note); const theirs = memTokens(line); let n = 0; for (const w of mine) if (theirs.has(w)) n++; return n; }; // (words of the note in that line)

const BATCH = 6; const FIRST = 30; // the first time, only the newest chats: an old install would be read for days
const PER_CHAT = 1500; const PER_MESSAGE = 500; const MOST = 200;
const strip = (t) => String(t || '').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/<[^>]{1,200}>/g, ' ').replace(/[ \t]+/g, ' ').trim();
// The user's own words in these messages, without what they were only joking about.
const wordsOf = (list) => seriousAll(list.map((m) => strip(m.memText ?? (typeof m.content === 'string' ? m.content : '')).slice(0, 4000))).map((t) => t.slice(0, PER_MESSAGE)).join('\n');
const skipped = (c) => c.automation || c.subagent || /^\u23F1/.test(String(c.title || '')); // (runs with nobody writing in them)

export function createChatLearner({ dataDir, getSettings, saveSettings, keeper, history, allChats, pathOf = (c) => c.messages || [], complete, askMeant = null, canRun = async () => true, newId = () => crypto.randomBytes(8).toString('hex'), always = false, summary = null, now = Date.now, idleMs = 10 * 60_000, gapMs = 3 * 3600_000, moreMs = 30 * 60_000 }) {
  const file = path.join(dataDir, 'memory', 'learned.json'); let state = null; let busy = null; let active = now(); let last = null;
  const load = () => { if (!state) { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); state = { at: Number(j.at) || 0, more: !!j.more, ...(Number(j.built) ? { built: Number(j.built) } : {}), chats: j.chats && typeof j.chats === 'object' ? j.chats : {} }; } catch { state = { at: 0, more: false, chats: null }; } } return state; };
  async function keep() { await fsp.mkdir(path.dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`; await fsp.writeFile(tmp, JSON.stringify(state)); await fsp.rename(tmp, file).catch(async () => { await fsp.writeFile(file, JSON.stringify(state)); await fsp.rm(tmp, { force: true }).catch(() => {}); }); }
  const isOn = () => memoryOn(getSettings(), 'chats') && getSettings().autoMemory !== false;

  // The chats with words of the user that weren't read yet, the newest first: { chat, read (messages so far), text }
  async function waiting() {
    const st = load(); const all = (await allChats()).filter((c) => c?.id && !skipped(c)).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const mine = (c) => pathOf(c).filter((m) => m?.role === 'user');
    if (!st.chats) { st.chats = {}; for (const c of all.slice(FIRST)) st.chats[c.id] = mine(c).length; }
    const have = new Set(all.map((c) => c.id)); for (const id of Object.keys(st.chats)) if (!have.has(id)) delete st.chats[id];
    const out = [];
    for (const c of all) {
      const list = mine(c); const read = Math.min(st.chats[c.id] || 0, list.length); if (read >= list.length) continue;
      const text = wordsOf(list.slice(read)).slice(0, PER_CHAT);
      if (text.length < 40) { if (now() - (c.updated || 0) > 864e5) st.chats[c.id] = list.length; continue; } // (a "hi" and nothing more: not worth a question)
      out.push({ chat: c, read: list.length, text, from: Number(list[read].ts) || 0 });
    }
    return out;
  }

  // Did they mean it? askMeant(model, messages) is one more short question for what would be kept (null: it isn't asked),
  // about the line it comes from, not the whole chat.
  const meant = async (note, texts, model) => {
    if (!askMeant) return true; const lines = texts.flatMap((t) => t.split('\n')); const best = lines.map((l) => [l, howMuch(note, l)]).sort((a, b) => b[1] - a[1])[0]?.[0] || lines[0]; return meantIt(best, note, (m) => askMeant(model, m));
  };
  async function pass({ model = '' } = {}) {
    const list = await waiting(); const now6 = list.slice(0, BATCH);
    if (!now6.length) { state.at = now(); state.more = false; await keep(); return { ok: true, looked: 0, added: 0, updated: 0, left: 0 }; }
    keeper?.fresh(); const known = (getSettings().memories || []).filter((x) => !x.project);
    const reply = await complete(model, [{ role: 'system', content: LEARN_PROMPT }, { role: 'user', content: `Known memories:\n${known.map((x, i) => `${i + 1}. ${x.text}`).join('\n') || '(none)'}\n\nThe chats:\n${now6.map((w, i) => `### Chat ${i + 1}: ${String(w.chat.title || 'Untitled').slice(0, 80)}\n${w.text}`).join('\n\n')}` }]);
    // What the user deleted stays deleted, also when a chat still says it.
    const gone = (await history?.list({ kind: 'chats', limit: 500 }) || []).filter((h) => h.what === 'removed' && h.by === 'you').map((h) => h.text);
    keeper?.fresh(); const s = getSettings(); const mem = [...(s.memories || [])]; let added = 0; let updated = 0;
    for (const it of parseMemoryReply(reply).slice(0, 5)) {
      const v = vetLearned(it, now6.map((w) => w.text)); if (!v.ok || gone.some((t) => memSimilar(t, v.text) >= 0.75)) continue;
      if (memoryOn(s, 'saved') && (s.savedInfo || []).some((x) => !x.muted && memSimilar(x.text, v.text) >= 0.75)) continue; // (the user wrote it down themselves)
      const ids = v.from.map((i) => now6[i].chat.id); const old = known[Math.trunc(Number(it.replaces)) - 1];
      let at = old && canReplace(old.text, v.text) ? mem.findIndex((x) => x.id === old.id) : -1; const replaces = at >= 0;
      if (at < 0) at = mem.findIndex((x) => !x.project && memSimilar(x.text, v.text) >= 0.75);
      if ((at < 0 || replaces) && !await meant(v.text, v.from.map((i) => now6[i].text), model)) continue;
      if (at >= 0) {
        const x = mem[at]; const theirs = x.source === 'you' || x.edited; // (what the user wrote is theirs: it only learns where else it came up)
        const y = { ...x, ...(x.chats ? { chats: [...new Set([...x.chats, ...ids])] } : {}) };
        if (replaces && !theirs && x.text !== v.text) { Object.assign(y, { text: v.text, category: v.category, updated: now() }); y.topic = topicForMemory({ ...y, topic: '' }); updated++; }
        mem[at] = y;
      } else if (mem.length < MOST) {
        const y = { id: newId(), text: v.text, category: v.category, source: 'auto', created: now(), muted: false, chats: ids, ...(ids.length === 1 ? { heard: now6[v.from[0]].from } : {}), ...(always ? { core: true } : {}) }; y.topic = topicForMemory(y); mem.push(y); added++;
      }
    }
    s.memories = mem; await saveSettings({ memoryBy: 'learned' }); await summary?.().tidySummary();
    for (const w of now6) state.chats[w.chat.id] = w.read;
    state.at = now(); state.more = list.length > now6.length; await keep();
    return { ok: true, looked: now6.length, added, updated, left: list.length - now6.length };
  }
  // summary(): lib/memorycenter.js, which writes it. What a model puts in has to stand on a note or on what they wrote.
  async function buildPass({ model = '' } = {}) {
    keeper?.fresh(); const s = getSettings(); const notes = (s.memories || []).filter((x) => !x.project && !x.muted).slice(-60);
    const chats = (await allChats()).filter((c) => c?.id && !skipped(c)).sort((a, b) => (b.updated || 0) - (a.updated || 0)).map((chat) => ({ chat, text: wordsOf(pathOf(chat).filter((m) => m?.role === 'user')).slice(0, 900) })).filter((c) => c.text.length >= 40).slice(0, 10);
    if (!notes.length && !chats.length) return { ok: true, added: 0 };
    const sources = [...notes.map((x) => ({ text: x.text, note: x })), ...chats.map((c) => ({ text: c.text, chat: c.chat }))];
    const reply = await complete(model, [{ role: 'system', content: BUILD_PROMPT }, { role: 'user', content: sources.map((x, i) => (x.note ? `${i + 1}. Note: ${x.text}` : `${i + 1}. Chat “${String(x.chat.title || 'Untitled').slice(0, 80)}”:\n${x.text}`)).join('\n') }]);
    const gone = (await history?.list({ limit: 500 }) || []).filter((h) => h.what === 'removed' && h.by === 'you').map((h) => h.text); const lines = [];
    for (const it of parseMemoryReply(reply).slice(0, 12)) {
      const text = String(it.text || '').replace(/\s+/g, ' ').trim().replace(/^(?:the user|user)\s+(?:is |has )?/i, '').replace(/([^.])\.$/, '$1').slice(0, LINE_MAX); if (text.length < 4 || gone.some((t) => memSimilar(t, text) >= 0.75)) continue;
      const about = notes.filter((n) => standsOn(text, [n.text]) || standsOn(n.text, [text])); let from = [];
      if (!about.length) { const v = vetLearned({ text, category: it.kind === 'interest' ? 'topic' : 'fact', chats: chats.map((c, i) => i + 1) }, chats.map((c) => c.text)); if (!v.ok) continue; if (!await meant(text, v.from.map((i) => chats[i].text), model)) continue; from = v.from.filter((i) => standsOn(text, [chats[i].text])).map((i) => chats[i].chat.id); }
      lines.push({ text, section: kindSection(it.kind) || sectionFor(about[0]?.category, text), notes: about.map((n) => n.id), chats: from });
    }
    return { ok: true, added: await summary().writeSummary(lines.map((l) => ({ ...l, section: l.section === 'now' ? 'you' : l.section }))) };
  }
  const build = async (opts = {}) => { if (busy) return { ok: false, code: 'running' }; if (!summary) return { ok: false, code: 'failed' }; busy = buildPass(opts).catch((e) => ({ ok: false, code: 'failed', error: e.message })).finally(() => { busy = null; }); const r = await busy; load(); if (r.ok) state.built = now(); else state.at = now(); /* (tried again in a few hours, not every five minutes) */ await keep().catch(() => {}); return r; };
  const noSummary = () => !!summary && memoryOn(getSettings(), 'saved') && !load().built && !(getSettings().savedInfo || []).some((x) => !isOwn(x));

  // Now (the window's Learn From Chats Now), or by itself when it is time. One at a time.
  async function run(opts = {}) {
    if (busy) return { ok: false, code: 'running' };
    busy = pass(opts).then((r) => { last = { ...r, at: now() }; return r; }, (e) => { last = { ok: false, error: e.message, at: now() }; return { ok: false, code: 'failed', error: e.message }; }).finally(() => { busy = null; });
    return busy;
  }
  async function tick() {
    if (!isOn()) return { skipped: 'off' };
    if (now() - active < idleMs) return { skipped: 'busy' };
    const st = load(); if (now() - st.at < (st.more ? moreMs : gapMs)) return { skipped: 'recent' };
    if (noSummary() && ((getSettings().memories || []).length > 1 || (await allChats()).length > 2) && await canRun()) return build(); // (once: after that every message keeps it going)
    if (!(await waiting()).length) { state.at = now(); state.more = false; return { skipped: 'nothing' }; }
    if (!await canRun()) return { skipped: 'no-model' }; // (a model on this PC is never loaded for this)
    return run();
  }

  // A chat was deleted: what was learned from it alone goes with it, but not what is always included. What the user asked
  // for or edited is theirs.
  async function forgetChat(id) {
    keeper?.fresh(); const s = getSettings(); let changed = false; const keepList = [];
    for (const m of s.memories || []) {
      if (!Array.isArray(m.chats) || !m.chats.includes(id)) { keepList.push(m); continue; }
      changed = true; const rest = m.chats.filter((x) => x !== id);
      if (rest.length || m.asked || m.edited || alwaysIncluded(m) || m.source === 'you') keepList.push({ ...m, chats: rest });
    }
    // The summary keeps its lines (they are who the user is, not what that chat was about), without the way to a chat that is gone.
    if ((s.savedInfo || []).some((x) => x.chats?.includes(id))) { s.savedInfo = s.savedInfo.map((x) => (x.chats?.includes(id) ? { ...x, chats: x.chats.filter((c) => c !== id) } : x)); changed = true; }
    if (changed) { s.memories = keepList; await saveSettings({ memoryBy: 'chat' }); }
    if (load().chats?.[id] !== undefined) { delete state.chats[id]; await keep().catch(() => {}); }
  }
  // It came back from Recently Deleted: so does what went with it.
  async function chatBack(id) {
    const went = (await history?.list({ kind: 'chats', limit: 500 }) || []).filter((h) => h.what === 'removed' && h.by === 'chat' && h.item?.chats?.includes(id)).map((h) => h.item);
    keeper?.fresh(); const s = getSettings(); const have = new Set((s.memories || []).map((m) => m.id)); const back = went.filter((m) => !have.has(m.id) && have.add(m.id));
    if (back.length) { s.memories = [...(s.memories || []), ...back]; await saveSettings({ memoryBy: 'back' }); }
    return back.length;
  }
  // Deleted for good: the history no longer keeps the text of what only that chat had said.
  const chatGone = (id) => history?.drop((h) => h.kind === 'chats' && Array.isArray(h.item?.chats) && h.item.chats.length > 0 && h.item.chats.every((x) => x === id));

  // Import All: how far the chats were read on the other PC, so they aren't all read again here.
  async function readAlready(chats) {
    const st = load(); st.chats ||= {};
    for (const [id, n] of Object.entries(chats || {})) if (/^[\w-]{1,80}$/.test(id) && Number(n) > (st.chats[id] || 0)) st.chats[id] = Number(n);
    await keep();
  }

  let timer = null;
  return {
    run, build, tick, forgetChat, chatBack, chatGone, readAlready,
    noteActivity() { active = now(); },
    start(every = 5 * 60_000) { timer ||= setInterval(() => { tick().catch(() => {}); }, every); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
    async status() { const st = load(); return { on: isOn(), at: st.at, canBuild: !!summary && !(getSettings().savedInfo || []).some((x) => !isOwn(x)), running: !!busy, waiting: (await waiting()).length, last }; },
  };
}
