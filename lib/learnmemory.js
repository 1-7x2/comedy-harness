// Learning from chats: now and then, when nothing runs, the chats that changed are looked through for what they say about
// the user (preferences, projects, topics they come back to). One call to the model of the last chat reads only the user's
// own words, at most six chats at a time, and what it answers is checked here (vetLearned in public/memory.js): a small
// model makes things up. Each memory keeps the chats it came from; when they are deleted, it goes too, unless it has Always
// Include on (as what the app learns has from the start: always, in server.js).
// (What the user says about themselves in a message is caught right after the reply: autoMemory in public/app.js.)
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { LEARN_PROMPT, canReplace, memSimilar, parseMemoryReply, topicForMemory, vetLearned } from '../public/memory.js';
import { memoryOn } from '../public/memorykinds.js';
import { alwaysIncluded } from '../public/memorylist.js';

const BATCH = 6; const FIRST = 30; // the first time, only the newest chats: an old install would be read for days
const PER_CHAT = 1500; const PER_MESSAGE = 500; const MOST = 200;
const strip = (t) => String(t || '').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/<[^>]{1,200}>/g, ' ').replace(/[ \t]+/g, ' ').trim();
const wordsOf = (m) => strip(m.memText ?? (typeof m.content === 'string' ? m.content : '')).slice(0, PER_MESSAGE);
const skipped = (c) => c.automation || c.subagent || /^\u23F1/.test(String(c.title || '')); // (runs with nobody writing in them)

export function createChatLearner({ dataDir, getSettings, saveSettings, keeper, history, allChats, pathOf = (c) => c.messages || [], complete, canRun = async () => true, newId = () => crypto.randomBytes(8).toString('hex'), always = false, now = Date.now, idleMs = 10 * 60_000, gapMs = 3 * 3600_000, moreMs = 30 * 60_000 }) {
  const file = path.join(dataDir, 'memory', 'learned.json'); let state = null; let busy = null; let active = now(); let last = null;
  const load = () => { if (!state) { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); state = { at: Number(j.at) || 0, more: !!j.more, chats: j.chats && typeof j.chats === 'object' ? j.chats : {} }; } catch { state = { at: 0, more: false, chats: null }; } } return state; };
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
      const text = list.slice(read).map(wordsOf).filter(Boolean).join('\n').slice(0, PER_CHAT);
      if (text.length < 40) { if (now() - (c.updated || 0) > 864e5) st.chats[c.id] = list.length; continue; } // (a "hi" and nothing more: not worth a question)
      out.push({ chat: c, read: list.length, text });
    }
    return out;
  }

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
      if (at >= 0) {
        const x = mem[at]; const theirs = x.source === 'you' || x.edited; // (what the user wrote is theirs: it only learns where else it came up)
        const y = { ...x, ...(x.chats ? { chats: [...new Set([...x.chats, ...ids])] } : {}) };
        if (replaces && !theirs && x.text !== v.text) { Object.assign(y, { text: v.text, category: v.category, updated: now() }); y.topic = topicForMemory({ ...y, topic: '' }); updated++; }
        mem[at] = y;
      } else if (mem.length < MOST) {
        const y = { id: newId(), text: v.text, category: v.category, source: 'auto', created: now(), muted: false, chats: ids, ...(always ? { core: true } : {}) }; y.topic = topicForMemory(y); mem.push(y); added++;
      }
    }
    s.memories = mem; await saveSettings({ memoryBy: 'learned' });
    for (const w of now6) state.chats[w.chat.id] = w.read;
    state.at = now(); state.more = list.length > now6.length; await keep();
    return { ok: true, looked: now6.length, added, updated, left: list.length - now6.length };
  }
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

  let timer = null;
  return {
    run, tick, forgetChat, chatBack, chatGone,
    noteActivity() { active = now(); },
    start(every = 5 * 60_000) { timer ||= setInterval(() => { tick().catch(() => {}); }, every); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
    async status() { const st = load(); return { on: isOn(), at: st.at, running: !!busy, waiting: (await waiting()).length, last }; },
  };
}
