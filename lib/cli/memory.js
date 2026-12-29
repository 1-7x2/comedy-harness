// The terminal's half of the three kinds of memory (public/memorykinds.js says what each is for), the twin of
// public/memoryturn.js: what a turn's prompt gets of them, the AI's tools for them, what the user's message plainly asks to
// have kept, and the command, `comedy memory …` or /memory …. Every change goes through lib/memorycenter.js, as in the app.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { CORE_CHARS, CORE_CHARS_LEAN, MEM_CATS, formatMemoriesPrompt, selectMemoriesForPrompt } from '../../public/memory.js';
import {
  MEMORY_SYSTEMS, NOTE_KIND_NAMES, aboutMemoryNote, asksAboutMemory, changesProjectMemory, cleanSaved, day, memoryOn,
  memorySystem, nameFor, noteKind, noteName, projectMemoryPrompt, savedInfoPrompt,
} from '../../public/memorykinds.js';
import { MEMORY_USE, MEMORY_USE_LEAN, askAboutNote, isOwn, readForMemory, sectionOf, SECTIONS, toAskAbout } from '../../public/memorysummary.js';
import { serious } from '../../public/joking.js';
import { calledAs, normalizePersonalization } from '../../public/personalization.js';
import { isTalk } from '../../public/projectdocs.js';
import { filterMemories } from '../../public/memorylist.js';
import { fold } from '../../public/chatsearch.js';
import { MEMORY_TOOLS } from '../memorycenter.js';
import { renderMarkdown, theme as C } from '../cli-ui.js';

const READS = ['memory_list', 'memory_read'];
const KIND = { saved: 'saved', summary: 'saved', 'memory-summary': 'saved', 'saved-info': 'saved', info: 'saved', chats: 'chats', 'from-chats': 'chats', chat: 'chats', project: 'project', 'project-memory': 'project', notes: 'project' };
const NAMES = Object.fromEntries(MEMORY_SYSTEMS.map((x) => [x.id, x.name]));
const REMOTE = /^(?:ssh|wsl|docker|devcontainer):\/\//i;
const BY = { you: 'by you', agent: 'by the AI', auto: 'by the AI', learned: 'learned from your chats', tidy: 'tidied up', dream: 'tidied up', chat: 'its chat was deleted', import: 'imported', move: 'moved here by an update', back: 'put back' };
// comedy memory help, one line each; a word it doesn't know gets them in one line.
const HELP = [
  ['list [summary|chats|project]', 'What is kept, all three kinds or one'], ['search <query>', 'Only what matches'],
  ['add "<text>"', 'Keep it in the Memory Summary, in your words'], ['add "<text>" --project', 'Keep it as a note about this project'],
  ['show <id>', 'All of one'], ['edit <id> "<text>"', 'Change one'], ['delete <id>', 'Delete one'],
  ['on <kind>, off <kind>', 'Turn summary, chats or project on or off'],
  ['history', 'What changed in the last 30 days'], ['restore <id>', 'Put a change back (history lists the ids)'], ['clear <kind|history>', 'Delete all of one kind'],
  ['export [file]', 'The Memory Summary and From Chats as a file (--project: the notes)'], ['import <file>', 'Bring a file back in (--project: notes, or a folder of them)'],
];
const USAGE = `Usage: comedy memory [${HELP.map(([c]) => c).join(' | ')}]`;

// off(): a profile (--bare, --safe-mode, --restricted) keeps all of it out of the prompt. said(): the user's latest words.
export function createCliMemory({ srv, askOn, realStdout, off = () => false, said = () => '' }) {
  const center = () => srv.memoryCenter; const on = (id) => memoryOn(srv.settings, id);
  let at = { ws: null, project: null }; // the working folder's notes, as they were right before this turn
  let last = null; // what the last prompt had of each kind (/context counts it)
  const notesOf = (ws) => (at.ws === ws && on('project') ? at.project : null);
  const hasNotes = (ws) => !!notesOf(ws)?.notes.length;

  // ------------------------------------------------------------------ a turn
  // Right before it, so what the app or an editor saved a minute ago is there too.
  async function load(ws) { try { at = { ws, project: (await center().forTurn(ws)).project }; } catch { /* the turn goes on with what there is */ } }

  // The memory tools of this mode, and none for a kind that is turned off (the app's rule: memoryNames).
  function names(mode, ws) {
    const about = asksAboutMemory(said()); const save = on('saved') || on('chats'); const look = MEMORY_SYSTEMS.some((x) => on(x.id)); const notes = hasNotes(ws) ? ['project_memory'] : [];
    if (mode === 'chat') return [...(save ? ['remember'] : []), ...(about && look ? [...READS, 'memory_forget'] : []), ...notes];
    if (mode === 'plan') return [...(about && look ? READS : []), ...notes];
    return [...(save ? ['remember', 'memory_write'] : []), ...(look ? [...READS, 'memory_forget'] : []), ...(on('project') && ws ? ['project_memory'] : [])];
  }
  const offers = (name, mode, ws) => !MEMORY_TOOLS.includes(name) || names(mode, ws).includes(name);
  const learned = (ws) => { const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); return (srv.settings.memories || []).filter((x) => !x.muted && (!x.project || norm(x.project) === norm(ws))); };
  const picked = (ws, text, small) => (on('chats') ? selectMemoriesForPrompt(learned(ws), text, { workspace: ws, coreChars: small ? CORE_CHARS_LEAN : CORE_CHARS }) : { items: [], omitted: 0 });

  // tools: the names the model can call in this turn; small: it runs on this PC. -> the parts of the prompt, the user's own words first
  function prompt(text, { ws = '', mode = 'agent', lean = false, small = lean, tools = [] } = {}) {
    if (off()) { last = null; return []; }
    const asks = asksAboutMemory(text); const has = tools.includes('project_memory'); const canList = tools.includes('memory_list'); const notes = notesOf(ws); const pick = picked(ws, text, small);
    last = {
      pick, savedCount: (srv.settings.savedInfo || []).filter((x) => !x.muted).length, notesCount: notes?.notes.length || 0,
      saved: on('saved') ? savedInfoPrompt(srv.settings.savedInfo, { lean, canList }) : '',
      chats: pick.items.length ? formatMemoriesPrompt(pick.items, { omitted: canList ? pick.omitted : 0 }) : '',
      project: notes && (has || (asks && notes.notes.length)) ? projectMemoryPrompt({ name: notes.name, notes: notes.notes, query: text, lean, canRead: has, canSave: has && mode !== 'plan' }) : '',
      about: asks ? aboutMemoryNote(srv.settings, { terminal: true }) : '',
    };
    return [last.saved, last.chats, last.saved || last.chats ? (small ? MEMORY_USE_LEAN : MEMORY_USE) : '', last.project, last.about].filter(Boolean);
  }
  const lastPrompt = () => last || { pick: { items: [], omitted: 0 }, savedCount: 0, notesCount: 0, saved: '', chats: '', project: '' };
  // A helper agent's own file says what it gets: memory: user (about the user) or project (its project's notes too).
  function helperPrompt(memory, task, ws, { canRead = true } = {}) {
    if (off() || !memory || memory === 'none') return '';
    const pick = picked(ws, task, true); const notes = memory === 'project' ? notesOf(ws) : null;
    return [on('saved') ? savedInfoPrompt(srv.settings.savedInfo, { lean: true, canList: false }) : '', pick.items.length ? formatMemoriesPrompt(pick.items) : '',
      notes?.notes.length ? projectMemoryPrompt({ name: notes.name, notes: notes.notes, query: task, lean: true, canRead, canSave: false }) : ''].filter(Boolean).join('\n\n');
  }

  const changes = (tc) => MEMORY_TOOLS.includes(tc.name) && !READS.includes(tc.name) && (tc.name !== 'project_memory' || changesProjectMemory(tc.args));
  // user: false in a helper and in an automation: its task isn't the user speaking now, so Memory Summary stays as it is.
  // check: only says whether it would work (asked before the user is, so nobody approves what is refused anyway).
  // The message they are at, and the one before it: "jk" takes back what that one brought in (public/joking.js).
  let turn = 0; const msg = () => `t${turn}`; const nextTurn = () => { turn++; };
  async function takenBack({ chat = '' } = {}) {
    if (off() || !serious(said()).back) return []; const { forgot } = await center().takeBack({ chat, msg: `t${turn - 1}` }).catch(() => ({ forgot: [] })); return forgot.map((t) => `Forgot: ${t}`);
  }
  const run = (tc, { ws = '', chat = '', mode = '', user = true, check = false } = {}) => center().tool(tc.name, tc.args || {}, { workspace: ws, userText: user ? said() : '', chat, msg: user ? msg() : '', check, readOnly: mode === 'plan' });
  // After a reply in which the AI saved nothing: what the message plainly asks to have kept. -> the lines to print
  async function keepAsked({ ws = '', chat = '', log = [] } = {}) {
    const text = said(); if (off() || !text || log.some((c) => changes(c) && c.ok !== false)) return [];
    try { return (await center().keepAsked(text, { workspace: ws, chat, msg: msg() })).map((k) => ({ ...k, line: `${k.kind === 'saved' ? 'Added to Memory Summary' : 'Saved to Project Memory'}: ${k.text.replace(/\s+/g, ' ').slice(0, 160)}` })); } catch { return []; }
  }

  // "Call me Rafi": from now on, in every chat (Personalization). -> the lines to print
  async function calledNow() {
    const was = normalizePersonalization(srv.settings.personalization); const next = normalizePersonalization({ ...was, ...calledAs(serious(said()).text) });
    if (off() || !was.on || (next.nickname === was.nickname && next.pronouns === was.pronouns)) return [];
    srv.settings.personalization = next; await srv.saveSettings(); return [`From now on the AI calls you: ${[next.nickname, next.pronouns].filter(Boolean).join(', ')}. Change it with /about-me nickname`];
  }
  // What a message says about them that lasts, asked of the chat's own model while they type the next one (the app's
  // autoMemory). complete(messages) -> its answer. -> the lines to print
  async function learn({ chat = '', log = [], complete }) {
    const text = said(); if (off() || !text || !srv.settings.autoMemory || log.some((c) => changes(c) && c.ok !== false)) return [];
    try {
      const ops = await readForMemory({ userText: text, savedInfo: srv.settings.savedInfo, memories: srv.settings.memories, on: { saved: on('saved'), chats: on('chats') }, complete });
      const { done } = ops.length ? await center().applyUpdate(ops, { chat, msg: msg() }) : { done: [] };
      return done.map((d) => `${{ added: 'Remembered', updated: 'Updated memory', forgot: 'Forgot' }[d.what]}: ${d.text}`);
    } catch { return []; }
  }
  // The first message of a chat is a hello: something whose day has come, to ask about, once ever (public/memorysummary.js).
  async function checkIn(first) {
    const x = first && !off() && on('saved') && srv.settings.memCheckIn !== false && isTalk(said()) ? toAskAbout(srv.settings.savedInfo) : null;
    if (!x) return ''; await center().changeSaved({ action: 'asked', id: x.id }).catch(() => {}); return askAboutNote(x);
  }

  // ------------------------------------------------------------------ comedy memory …, /memory …
  async function manage(args, { workspace = '', category = '', project = false, yes = false, useStdin = false, askConfirm = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
    let scoped = project; let cat = category; const words = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--category' && args[i + 1]) cat = String(args[++i]).toLowerCase(); else if (args[i] === '--project') scoped = true; else words.push(args[i]);
    }
    const [rawSub = 'list', ...rest] = words; const sub = String(rawSub || 'list').toLowerCase(); const tail = rest.join(' ').trim();
    const base = workspace && !REMOTE.test(workspace) ? workspace : process.cwd(); const ws = workspace || base;
    const file = (p) => path.resolve(base, /^~(?:[\\/]|$)/.test(p) ? path.join(os.homedir(), p.slice(1)) : p);
    const ok = (p, s) => ({ ok: true, out: say(p, s) }); const bad = (m) => ({ ok: false, out: sayErr(m) }); const good = (p) => ok(p, `${C.ok}${p}${C.reset}`);
    const askOnce = async (q) => {
      if (yes) return true; if (askConfirm) return askConfirm(q);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const r = await askOn(rl)(q); rl.close(); return r;
    };
    const short = (t, n = 80) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
    const all = async () => { const o = await center().overview({ workspace: ws }); return { ...o, notes: o.project?.notes || [] }; };
    const kindIn = (w) => KIND[String(w || '').toLowerCase()] || ''; const needKind = (verb) => bad(`Say which: comedy memory ${verb} summary, chats or project`);

    // One list, every kind under its own heading. q: only what matches.
    const print = async (which, q = '') => {
      const o = await all(); const plain = []; const styled = []; let n = 0; const wanted = fold(q).split(/\s+/).filter(Boolean); const hits = (t) => wanted.every((w) => fold(t).includes(w));
      const part = (id, title, rows) => {
        if (which ? which !== id : q && !rows.length) return; n += rows.length;
        const head = `${title} (${rows.length})${o.on[id] ? '' : ', turned off'}:`; if (plain.length) { plain.push(''); styled.push(''); }
        plain.push(head); styled.push(`${C.bold}${C.accent}${head}${C.reset}`);
        for (const [id2, text, meta] of rows) { plain.push(`  ${id2}  ${text} · ${meta}`); styled.push(`  ${C.accentSoft}${id2}${C.reset}  ${text} ${C.dim}· ${meta}${C.reset}`); }
        if (!rows.length) { plain.push('  Nothing here yet'); styled.push(`  ${C.dim}Nothing here yet${C.reset}`); }
      };
      const flat = (t) => cleanSaved(t).replace(/\n+/g, ' / ');
      part('saved', NAMES.saved, o.savedInfo.filter((x) => hits(x.text)).map((x) => [x.id, flat(x.text), [!isOwn(x) && SECTIONS.find((g) => g.id === sectionOf(x))?.name, `saved ${day(x.updated || x.created)}`, x.by === 'agent' && 'by the AI, in your words', !isOwn(x) && 'learned from what you said', x.muted && 'paused'].filter(Boolean).join(' · ')]));
      part('chats', NAMES.chats, filterMemories(o.memories, { q, kind: cat }).map((i) => o.memories[i]).map((m) => [m.id, m.text, [m.category, m.source === 'you' ? 'by you' : m.chats?.length ? 'learned from your chats' : 'by the AI', m.muted && 'paused', m.project && `only ${path.basename(m.project)}`].filter(Boolean).join(' · ')]));
      const texts = q ? new Map(((await center().exportNotes({ workspace: ws }))?.notes || []).map((x) => [x.name, x.text])) : null;
      part('project', `${NAMES.project} of ${o.project?.name || path.basename(ws)}`, o.notes.filter((x) => hits(`${x.name} ${x.description} ${texts?.get(x.name) || ''}`)).map((x) => [x.name, x.description, `${NOTE_KIND_NAMES[noteKind(x.kind)]} · saved ${day(x.updated)}`]));
      if (q && !n) return ok(`No memories matched “${q}”`);
      if (!q && !which && !n) return ok('No memories yet. Add one with: comedy memory add "<fact or preference>"');
      return ok(plain.join('\n'), styled.join('\n'));
    };
    // The entry an id (or the start of one), or a note's name, stands for: { kind, id, text, … } or { error }
    const find = async (ref) => {
      const o = await all(); const list = [...o.savedInfo.map((x) => ({ kind: 'saved', id: x.id, text: x.text, x })), ...o.memories.map((x) => ({ kind: 'chats', id: x.id, text: x.text, x })), ...o.notes.map((x) => ({ kind: 'project', id: x.name, text: x.description, x }))];
      const exact = list.find((e) => e.id === ref) || list.find((e) => e.kind === 'project' && e.id === noteName(ref)); if (exact) return exact;
      const some = ref ? list.filter((e) => String(e.id).startsWith(ref)) : [];
      return some.length === 1 ? some[0] : { error: some.length ? `More than one memory starts with “${ref}”: give a longer id.` : `No memory with id “${ref}”. comedy memory list shows them.` };
    };

    if (['list', 'ls'].includes(sub)) { const k = scoped ? 'project' : cat ? 'chats' : kindIn(rest[0]); return rest[0] && !k ? print('', tail) : print(k); }
    if (kindIn(sub) && !rest.length) return print(kindIn(sub)); // (/memory project, as in the app)
    if (sub === 'help' || sub === '--help') { const rows = HELP.map(([c, d]) => [`  ${c}`.padEnd(32), d]); return ok(['comedy memory, or /memory in a chat:', ...rows.map((r) => r.join(''))].join('\n'), [`${C.bold}comedy memory${C.reset}, or /memory in a chat:`, ...rows.map(([c, d]) => `${C.accentSoft}${c}${C.reset}${d}`)].join('\n')); }
    if (['search', 'find'].includes(sub)) return tail ? print(scoped ? 'project' : cat ? 'chats' : '', tail) : bad('Usage: comedy memory search <query>');

    if (sub === 'add') {
      if (!tail) return bad(`Usage: comedy memory add "<text>" [--project] [--category ${MEM_CATS.join('|')}]`);
      if (scoped) {
        const r = await srv.projectMemory.save({ workspace: ws }, { name: nameFor(tail), description: tail, text: tail, kind: cat }, { by: 'you' });
        return r.ok ? good(`${{ added: 'Saved to', updated: 'Changed in', same: 'Nothing changed in' }[r.action]} ${NAMES.project} (${r.note.name}): ${short(r.note.description, 200)}`) : bad(`Couldn’t save memory: ${r.error}`);
      }
      // (a category belongs to From Chats: what is written down word for word needs none)
      const r = await (cat ? center().changeLearned({ action: 'add', text: tail, category: cat, source: 'you', core: true }) : center().changeSaved({ action: 'add', text: tail }));
      return r.ok ? good(`${r.action === 'updated' ? 'Changed in' : 'Added to'} ${cat ? NAMES.chats : NAMES.saved} (${r.entry.id}): ${short(r.entry.text, 200)}`) : bad(`Couldn’t save memory: ${r.error}`);
    }
    if (['show', 'read', 'get'].includes(sub)) {
      if (!tail) return bad('Usage: comedy memory show <id>');
      const e = await find(tail); if (e.error) return bad(e.error);
      const note = e.kind === 'project' ? await srv.projectMemory.read({ workspace: ws }, e.id) : null; const text = note?.text || cleanSaved(e.text);
      const meta = note ? [NAMES.project, NOTE_KIND_NAMES[noteKind(note.kind)], `saved ${day(note.updated)}`, note.file] : [NAMES[e.kind], e.x.category, `saved ${day(e.x.updated || e.x.created)}`, e.x.muted && 'paused'];
      const head = `${note ? note.description : e.id}\n${meta.filter(Boolean).join(' · ')}`; const [title, under] = head.split('\n');
      return ok(`${head}\n\n${text}`, `${C.bold}${title}${C.reset}\n${C.dim}${under}${C.reset}\n\n${note ? renderMarkdown(text) : text}`);
    }
    if (['edit', 'change', 'update'].includes(sub)) {
      const [ref = '', ...more] = rest; const text = more.join(' ').trim(); if (!ref || !text) return bad('Usage: comedy memory edit <id> "<new text>"');
      const e = await find(ref); if (e.error) return bad(e.error);
      const r = await (e.kind === 'saved' ? center().changeSaved({ action: 'change', id: e.id, text }) : e.kind === 'chats' ? center().changeLearned({ action: 'change', id: e.id, text, ...(cat ? { category: cat } : {}) }) : srv.projectMemory.save({ workspace: ws }, { name: e.id, text, ...(cat ? { kind: cat } : {}) }, { by: 'you' }));
      return r.ok ? good(`Changed ${e.id} in ${NAMES[e.kind]}`) : bad(`Couldn’t save memory: ${r.error}`);
    }
    if (['delete', 'rm', 'remove', 'forget'].includes(sub)) {
      if (!tail) return bad('Usage: comedy memory delete <id>');
      const e = await find(tail); if (e.error) return bad(e.error);
      if (!await askOnce(`Delete “${short(e.text)}” from ${NAMES[e.kind]}? (y/N): `)) return ok('Cancelled');
      const r = await (e.kind === 'saved' ? center().changeSaved({ action: 'remove', id: e.id }) : e.kind === 'chats' ? center().changeLearned({ action: 'remove', id: e.id }) : srv.projectMemory.remove({ workspace: ws }, e.id, { by: 'you' }));
      return r.ok ? good(`Deleted ${e.id} from ${NAMES[e.kind]}. To put it back: comedy memory history`) : bad(r.error);
    }
    if (sub === 'on' || sub === 'off') {
      const id = kindIn(tail); if (!id) return needKind(sub);
      srv.memoryKeeper.fresh(); srv.settings[memorySystem(id).key] = sub === 'on'; await srv.saveSettings();
      return good(`${NAMES[id]} is ${sub}${sub === 'off' ? ': nothing is saved there or read from it. What is in it stays.' : ''}`);
    }
    if (sub === 'history' || sub === 'log') {
      const list = await center().historyList({ kind: scoped ? 'project' : kindIn(rest[0]), limit: 40 }); if (!list.length) return ok('No changes in the last 30 days');
      const WHAT = { added: 'Added to', changed: 'Changed in', removed: 'Deleted from' }; const clock = (t) => { const d = new Date(t); return `${day(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      const rows = list.map((h) => [h.id, `${clock(h.at)}  ${WHAT[h.what]} ${NAMES[h.kind]}${h.project ? ` of ${h.project}` : ''}: ${short(h.text, 100)}`, [BY[h.by], h.canPutBack && `comedy memory restore ${h.id}`].filter(Boolean).join(' · ')]);
      return ok(['Changes in the last 30 days:', ...rows.map(([, t, m]) => `  ${t} · ${m}`)].join('\n'), [`${C.bold}${C.accent}Changes in the last 30 days:${C.reset}`, ...rows.map(([, t, m]) => `  ${t} ${C.dim}· ${m}${C.reset}`)].join('\n'));
    }
    if (sub === 'restore') {
      if (!tail) return bad('Usage: comedy memory restore <id> (comedy memory history lists them)');
      const r = await center().putBack(tail); return r.ok ? good('Put back as it was') : bad(`Couldn’t put it back: ${r.error}`);
    }
    if (sub === 'clear') {
      const id = String(tail).toLowerCase() === 'history' ? 'history' : kindIn(tail); if (!id) return bad('Say which: comedy memory clear summary, chats, project or history');
      const o = await all(); const what = id === 'history' ? 'the history of all changes' : id === 'project' ? `every note about ${o.project?.name || 'this folder'}` : `everything in ${NAMES[id]}`;
      if (!await askOnce(`Delete ${what}? This can’t be undone. (y/N): `)) return ok('Cancelled');
      const r = await center().forget(id, { workspace: ws }); return r.ok ? good(id === 'history' ? 'The history is empty' : `Deleted ${r.count} from ${NAMES[id]}`) : bad(r.error);
    }

    const count = (n) => `${n} ${n === 1 ? 'memory' : 'memories'}`;
    if (sub === 'export') {
      const out = scoped ? await center().exportNotes({ workspace: ws }) : center().exportFile(); const n = scoped ? (out?.notes || []).length : (out?.memories || []).length + (out?.savedInfo || []).length;
      const target = tail || (useStdin ? '-' : ''); if (target === '-') { realStdout(`${JSON.stringify(out, null, 2)}\n`); return { ok: true }; }
      const to = file(target || `comedy-harness-${scoped ? `project-memory-${noteName(out?.project?.name || path.basename(ws) || 'project')}` : 'memory'}-${day(Date.now())}.json`);
      try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, JSON.stringify(out, null, 2), 'utf8'); return good(`Exported ${count(n)} → ${to}`); } catch (e) { return bad(`Couldn’t export memories: ${e.message}`); }
    }
    if (sub === 'import') {
      const target = tail || (useStdin ? '-' : ''); if (!target) return bad('Usage: comedy memory import <file or folder> [--project]');
      let files;
      try {
        if (target === '-') files = [{ name: '', text: await new Promise((resolve, reject) => { let buf = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => { buf += c; }); process.stdin.once('error', reject); process.stdin.once('end', () => resolve(buf)); process.stdin.resume(); }) }];
        else { // a folder of notes comes in as its Markdown files
          const from = file(target); const dir = fs.statSync(from).isDirectory();
          files = (dir ? fs.readdirSync(from).filter((f) => /\.md$/i.test(f)).map((f) => path.join(from, f)) : [from]).map((f) => ({ name: path.basename(f), text: fs.readFileSync(f, 'utf8') }));
          if (dir) scoped = true;
        }
      } catch (e) { return bad(`Couldn’t import memories: ${e.message}`); }
      const r = await center().importFiles(files, { into: scoped ? 'project' : 'chats', workspace: ws });
      const wrong = r.problems.map((p) => `${p.file ? `${p.file}: ` : ''}${p.error}`).join('; '); const some = r.added || r.updated;
      if (wrong && !some) return bad(`Couldn’t import memories: ${wrong}`);
      return good(some ? `Imported memories: ${r.added} new, ${r.updated} updated, ${r.skipped} skipped${wrong ? ` (${wrong})` : ''}` : 'No new memories in that file');
    }
    return bad(USAGE);
  }

  return { calledNow, changes, checkIn, hasNotes, learn, helperPrompt, keepAsked, lastPrompt, load, manage, names, nextTurn, offers, prompt, run, takenBack };
}
