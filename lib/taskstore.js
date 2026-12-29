// What ran in each chat, kept on disk: <data>/tasks/<chat>/<task id>.log, one file per command. The first line is the
// task as JSON (what ran, where, when, how it ended), the rest is what it printed. So a command's output can be read
// again after a restart, by the Terms tab and by every model (read_tasks), wherever it ran: the app, the terminal and a
// code editor are separate programs with one data folder. That is also why a file is written as a copy that then takes
// its place: another program can be reading it at that moment.
//
// Only what belongs to a chat is kept, it goes when the chat is deleted, and lib/retention.js removes old ones.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const MAX_COMMAND = 20_000; // (a whole script can be written into a command: its start is enough to know it again)
const FILE = /^task_[\w-]{1,70}\.log$/;
const safe = (v, n = 80) => String(v || '').replace(/[^\w-]+/g, '-').replace(/^-+/, '').slice(0, n);
const fileOf = (id) => { const n = safe(id, 60); return `${n.startsWith('task_') ? n : `task_${n || 'unnamed'}`}.log`; };
// A chat that is not saved (a one-off run in the terminal, another app using the tools) leaves nothing here either.
export const keepsTasks = (chat) => !!safe(chat) && !['cli', 'default', 'mcp-serve'].includes(String(chat));

// The last line with something on it, without terminal colours: what a list shows of a task's output.
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
export function lastLine(output, max = 160) {
  const end = String(output || '').slice(-4000).replace(ANSI, '').split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
  return end.length > max ? `${end.slice(0, max - 1)}…` : end;
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }; // (EPERM: it is there, it just isn't ours)

// hide: takes the passwords and keys typed for a chat out of what is written down (lib/chatsecrets.js).
export function createTaskStore({ dir, hide = (s) => s, now = () => Date.now(), keep = 300, everyMs = 5000, staleMs = 90_000 }) {
  const chatDir = (chat) => path.join(dir, safe(chat));
  const chains = new Map(); // task id -> its last write: writes of one task stay in order, so the newest always wins
  const heads = new Map(); // file -> { key, head }: first lines read before (a list reads only the files that changed)
  const open = new Map(); // task id -> { entry, saved }: tasks that still run here
  const gone = new Map(); // chats deleted for good -> when: what still ran then leaves nothing behind (what starts later does: the chat was imported again)
  const kept = (t) => !!t && !t.cleared && keepsTasks(t.sessionId) && !(gone.get(safe(t.sessionId)) >= t.createdAt);
  let saves = 0;

  const text = (t) => `${JSON.stringify({
    id: t.id, title: hide(t.title || ''), command: hide(String(t.command || '').slice(0, MAX_COMMAND)), cwd: t.cwd || '', sessionId: t.sessionId || '',
    kind: t.kind || 'task', status: t.status, exitCode: t.exitCode ?? null, createdAt: t.createdAt, completedAt: t.completedAt || null,
    chars: (t.output || '').length, dropped: t.dropped || 0, last: hide(lastLine(t.output)), owner: process.pid, at: now(),
  })}\n${hide(t.output || '')}`;

  async function write(t) {
    const folder = chatDir(t.sessionId); const file = path.join(folder, fileOf(t.id)); const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    await fsp.mkdir(folder, { recursive: true });
    await fsp.writeFile(tmp, text(t), { mode: 0o600 });
    for (let i = 0; ; i++) { // (Windows: another program has the file open for a moment)
      try { await fsp.rename(tmp, file); break; } catch (e) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 10) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
        await new Promise((r) => setTimeout(r, 30 + i * 20));
      }
    }
  }
  // Writes a task down as it is when its turn comes. A data folder that can't be written never breaks a command.
  function save(t) {
    if (!kept(t)) return Promise.resolve();
    const run = (chains.get(t.id) || Promise.resolve()).then(() => kept(t) && write(t)).catch(() => {}).then(() => { if (chains.get(t.id) === run) chains.delete(t.id); });
    chains.set(t.id, run);
    if (t.status === 'running') open.set(t.id, { entry: t, saved: now(), size: size(t) }); else { open.delete(t.id); if (++saves % 20 === 0) run.then(() => prune(t.sessionId)); }
    return run;
  }
  const size = (t) => (t.output || '').length + (t.dropped || 0);
  // A task that runs is written again while it prints, and now and then when it doesn't: that says it is still going.
  const timer = setInterval(() => {
    for (const o of open.values()) if (size(o.entry) !== o.size || now() - o.saved > staleMs / 3) save(o.entry);
  }, everyMs);
  timer.unref?.();
  // Takes back a task that turned out not to run (it was refused after all).
  function remove(t) {
    if (!t || !keepsTasks(t.sessionId)) return Promise.resolve();
    open.delete(t.id); const file = path.join(chatDir(t.sessionId), fileOf(t.id));
    const run = (chains.get(t.id) || Promise.resolve()).then(() => drop(file)).then(() => { if (chains.get(t.id) === run) chains.delete(t.id); });
    chains.set(t.id, run); return run;
  }
  // While the program ends there is no time for the queue: one write, at once.
  function saveNow(t) {
    if (!kept(t)) return;
    const folder = chatDir(t.sessionId); const file = path.join(folder, fileOf(t.id)); const tmp = `${file}.${process.pid}.end.tmp`;
    try { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(tmp, text(t), { mode: 0o600 }); fs.renameSync(tmp, file); } catch { try { fs.rmSync(tmp, { force: true }); } catch { /* nothing left to do */ } }
    open.delete(t.id);
  }
  const unsaved = () => [...open.values()].map((o) => o.entry);

  // A task that ran in a program that is gone (it crashed, the PC was turned off) did not finish: it was stopped then.
  function settle(head) {
    if (head.status !== 'running' || (now() - (head.at || 0) < staleMs && alive(head.owner))) return head;
    return { ...head, status: 'killed', completedAt: head.at || head.createdAt, lost: true };
  }
  async function headOf(file) {
    let fh;
    try {
      const st = await fsp.stat(file); const key = `${st.mtimeMs}:${st.size}`; const had = heads.get(file);
      if (had?.key === key) return settle(had.head);
      fh = await fsp.open(file); let all = Buffer.alloc(0);
      for (let at = 0; at < 1024 * 1024 && all.indexOf(10) < 0; at += 16384) { const { bytesRead, buffer } = await fh.read(Buffer.alloc(16384), 0, 16384, at); if (!bytesRead) break; all = Buffer.concat([all, buffer.subarray(0, bytesRead)]); }
      const head = JSON.parse(all.subarray(0, all.indexOf(10)).toString('utf8')); if (!head?.id) return null;
      if (heads.size > 4000) heads.clear();
      heads.set(file, { key, head }); return settle(head);
    } catch { return null; } finally { await fh?.close().catch(() => {}); }
  }
  const files = async (folder) => (await fsp.readdir(folder).catch(() => [])).filter((n) => FILE.test(n));
  async function inBatches(items, fn, n = 24) { const out = []; for (let i = 0; i < items.length; i += n) out.push(...await Promise.all(items.slice(i, i + n).map(fn))); return out; }
  const newest = (rows) => rows.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);

  // The tasks of one chat, newest first, without what they printed.
  async function list(chat) {
    if (!keepsTasks(chat)) return [];
    const folder = chatDir(chat); return newest(await inBatches(await files(folder), (n) => headOf(path.join(folder, n))));
  }
  // The tasks of the chats something ran in last, newest first (for "what ran in my other chats").
  async function listAll({ chats = 60, except = '' } = {}) {
    const dirs = (await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && e.name !== safe(except)).map((e) => e.name);
    const dated = await inBatches(dirs, async (n) => ({ n, at: (await fsp.stat(path.join(dir, n)).catch(() => null))?.mtimeMs || 0 }));
    const rows = await inBatches(dated.sort((a, b) => b.at - a.at).slice(0, chats), ({ n }) => list(n), 6);
    return newest(rows.flat());
  }
  async function read(file, id) {
    const head = await headOf(file); if (!head || (id && head.id !== id)) return null;
    const all = await fsp.readFile(file, 'utf8').catch(() => ''); return { ...head, output: all.slice(all.indexOf('\n') + 1) };
  }
  // One task with what it printed: of this chat first, then of any other. null when it isn't kept.
  async function find(id, chat = '') {
    const name = fileOf(id); const own = keepsTasks(chat) ? await read(path.join(chatDir(chat), name), String(id)) : null; if (own) return own;
    for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || !fs.existsSync(path.join(dir, e.name, name))) continue;
      const t = await read(path.join(dir, e.name, name), String(id)); if (t) return t;
    }
    return null;
  }
  const drop = async (file) => { heads.delete(file); await fsp.rm(file, { force: true }).catch(() => {}); };
  // Clear Finished: the tasks of one chat that no longer run. alsoIds: tasks already stopped and cleared in memory
  // whose queued final save was cancelled by cleared=true while the file on disk still held status "running".
  async function clear(chat, alsoIds = null) {
    if (!keepsTasks(chat)) return 0;
    await settled(); // (one that was stopped a moment ago is still being written)
    const folder = chatDir(chat); let n = 0;
    for (const f of await files(folder)) { const h = await headOf(path.join(folder, f)); if (!h || h.status !== 'running' || alsoIds?.has(h.id)) { await drop(path.join(folder, f)); n++; } }
    return n;
  }
  // One chat keeps its newest 300.
  async function prune(chat) {
    const folder = chatDir(chat); const all = await files(folder); if (all.length <= keep) return;
    const dated = await inBatches(all, async (n) => ({ f: path.join(folder, n), h: await headOf(path.join(folder, n)) }));
    for (const x of dated.filter((d) => d.h?.status !== 'running').sort((a, b) => (b.h?.createdAt || 0) - (a.h?.createdAt || 0)).slice(keep)) await drop(x.f);
  }
  // A chat that is deleted for good takes its tasks along.
  async function dropChat(chat) {
    if (!safe(chat)) return;
    gone.set(safe(chat), now());
    for (const [id, o] of open) if (safe(o.entry.sessionId) === safe(chat)) open.delete(id);
    await settled();
    await fsp.rm(chatDir(chat), { recursive: true, force: true }).catch(() => {});
  }
  const settled = () => Promise.all([...chains.values()]);
  const stop = () => clearInterval(timer);

  return { save, saveNow, remove, unsaved, list, listAll, find, clear, prune, dropChat, settled, stop };
}
