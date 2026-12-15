// The loading screen's checks (GET /api/startup): is this install ready to work? All seven run at the same time, and
// each answers with a short code the page turns into a sentence in the user's language (scripts/i18n) plus the
// numbers or names that sentence needs: no English for people here. A check has 4 seconds, never throws out of run
// and never stops the others; ok is false only when a check says fail. Nothing here starts Ollama, a model server or
// a model, and nothing calls a cloud provider: the model and update checks read what the app already knows.
import fsp from 'node:fs/promises';
import path from 'node:path';

export const CHECK_MS = 4000;    // longer than this and the page says "still checking" instead of waiting
export const LOW_SPACE_MB = 500; // the data folder's disk: under this the page warns (a model or an update needs room)

const STATES = new Set(['ok', 'warn', 'fail', 'skip']);
const CODE = /^[a-z][a-z0-9-]{0,23}$/;

// Everything outside is a dep, so the tests need no server: the server passes the app's own functions and caches.
//   dataDir         the data folder (chats, settings, caches)
//   sessionsDir     where the chats are
//   knownChats      ids the sidebar already parsed (a Map or Set): those files were read before
//   openChat        (file) => a file handle — how a chat is opened (default: fs.promises.open)
//   readSettings    () => { exists, parsed } — what loading settings.json found
//   ollamaModels    async () => how many models Ollama lists (0: not answering)
//   localModels     async () => { models, starting } — model servers on this PC besides Ollama
//   cloudProviders  () => how many providers have a key or a sign-in
//   git             () => whether Git answers
//   mcpCount        () => how many MCP servers are set up
//   internetPolicy  () => 'on' | 'allowlist' | 'off'
//   checkInternet   async () => ({ online }) — lib/netcheck.js, as /api/net uses it
//   updateState     () => the update check already in memory ({ state, remote }), or null
//   statfs          async (dir) => ({ bavail, bsize }) — free space (default: fs.promises.statfs)
export function createStartupChecks(deps = {}) {
  const list = [
    { id: 'data', run: () => dataCheck(deps) },
    { id: 'settings', run: () => settingsCheck(deps) },
    { id: 'chats', run: () => chatsCheck(deps) },
    { id: 'models', run: () => modelsCheck(deps) },
    { id: 'tools', run: () => toolsCheck(deps) },
    { id: 'internet', run: () => internetCheck(deps) },
    { id: 'update', run: () => updateCheck(deps) },
  ];
  return {
    // onCheck gets each check as it ends (the fast ones first); checks is the same list in that order.
    // signal: the window went away. The checks still finish, so a window opening next gets the answer, but
    // onCheck is not called again.
    async run({ onCheck, signal } = {}) {
      const at = Date.now();
      const checks = [];
      const report = (c) => {
        checks.push(c);
        if (signal?.aborted || typeof onCheck !== 'function') return;
        try { onCheck(c); } catch { /* the page's own error, not the checks' */ }
      };
      await Promise.all(list.map(async (c) => report(await one(c))));
      return { ok: !checks.some((c) => c.state === 'fail'), ms: Date.now() - at, checks };
    },
  };
}

async function read(fn, fallback) {
  try { return await (typeof fn === 'function' ? fn() : fn); } catch { return fallback; }
}

// One check: its own clock, 4 seconds, and every answer shaped the same. A check that throws or never ends is that
// check's warning: the app still opens and the other checks still report.
async function one({ id, run }) {
  const at = Date.now();
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), CHECK_MS); timer.unref?.(); });
  let r;
  try { r = await Promise.race([Promise.resolve().then(run), late]); }
  catch { r = { state: 'warn', code: 'error' }; }
  finally { clearTimeout(timer); }
  const ms = Date.now() - at;
  if (r === null) return { id, state: 'warn', code: 'slow', data: {}, ms };
  return {
    id,
    state: STATES.has(r?.state) ? r.state : 'warn',
    code: CODE.test(String(r?.code || '')) ? r.code : 'error',
    data: r?.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : {},
    ms,
  };
}

// 1. The data folder: there, writable, readable, and with room left. statfs is missing on a network folder or an old
// Node: then only the free space is unknown, not the folder.
async function dataCheck({ dataDir, statfs = fsp.statfs }) {
  const dir = String(dataDir || '');
  if (!dir) return { state: 'fail', code: 'readonly' };
  const file = path.join(dir, `.startup-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.tmp`);
  let left = false;
  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(file, 'ok');
    left = true;
    if (await fsp.readFile(file, 'utf8') !== 'ok') return { state: 'fail', code: 'readonly' };
    await fsp.rm(file);
    left = false;
  } catch {
    return { state: 'fail', code: 'readonly' };
  } finally {
    if (left) await fsp.rm(file, { force: true }).catch(() => {});
  }
  const st = await read(() => statfs(dir), null);
  const freeMb = Math.floor((Number(st?.bavail) * Number(st?.bsize)) / 1048576);
  if (Number.isFinite(freeMb) && freeMb < LOW_SPACE_MB) return { state: 'warn', code: 'lowspace', data: { freeMb } };
  return { state: 'ok', code: 'ok' };
}

// 2. settings.json. loadSettings uses "no settings yet" for a file it cannot parse and leaves that file on disk as it
// is: the page says that (kept) instead of claiming the app has no settings.
async function settingsCheck({ readSettings }) {
  const r = await read(readSettings, null);
  if (!r || !r.exists) return { state: 'ok', code: 'fresh' };
  if (!r.parsed) return { state: 'warn', code: 'broken', data: { kept: true } };
  return { state: 'ok', code: 'ok' };
}

// 3. Chats: how many, and whether their files open. Counting never parses a chat (they can be megabytes); chats the
// sidebar already read are known good, the rest are opened a few at a time and closed again.
async function chatsCheck({ sessionsDir, knownChats, openChat }) {
  const dir = String(sessionsDir || '');
  let files;
  try { files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')); } catch { files = []; }
  if (!files.length) return { state: 'ok', code: 'none', data: { count: 0 } };
  const open = typeof openChat === 'function' ? openChat : (file) => fsp.open(file, 'r');
  const todo = files.filter((f) => !knownChats?.has?.(f.slice(0, -5)));
  let unreadable = 0;
  for (let i = 0; i < todo.length; i += 64) {
    await Promise.all(todo.slice(i, i + 64).map(async (f) => {
      try { const fh = await open(path.join(dir, f)); await fh?.close?.(); } catch { unreadable++; }
    }));
  }
  if (unreadable) return { state: 'warn', code: 'unreadable', data: { count: unreadable } };
  return { state: 'ok', code: 'ok', data: { count: files.length } };
}

// 4. A model to talk to, read only: Ollama's list (the app's own address), the model servers on this PC
// (lib/localengines.js), the providers with a key or a sign-in, and whether a saved server is still starting.
async function modelsCheck({ ollamaModels, localModels, cloudProviders }) {
  const [ollama, local, cloud] = await Promise.all([
    read(ollamaModels, 0).then((n) => Math.max(0, Number(n) || 0)),
    read(localModels, null),
    read(cloudProviders, 0).then((n) => Math.max(0, Number(n) || 0)),
  ]);
  const data = { ollama, local: Math.max(0, Number(local?.models) || 0), cloud };
  if (data.ollama + data.local + data.cloud > 0) return { state: 'ok', code: 'ok', data };
  if (local?.starting) return { state: 'warn', code: 'starting', data };
  return { state: 'warn', code: 'nomodel', data };
}

// 5. Git (snapshots, branches, PR tools) and how many MCP servers are set up.
async function toolsCheck({ git, mcpCount }) {
  const [hasGit, mcp] = await Promise.all([read(git, false), read(mcpCount, 0)]);
  const data = { git: !!hasGit, mcp: Math.max(0, Number(mcp) || 0) };
  return hasGit ? { state: 'ok', code: 'ok', data } : { state: 'warn', code: 'nogit', data };
}

// 6. The internet, as /api/net asks lib/netcheck.js. With the Internet policy off no request is made at all: skip.
async function internetCheck({ internetPolicy, checkInternet }) {
  const policy = String((await read(internetPolicy, 'on')) || 'on');
  if (policy === 'off') return { state: 'skip', code: 'skip', data: { policy } };
  const r = await read(checkInternet, null);
  return r?.online ? { state: 'ok', code: 'ok', data: { policy } } : { state: 'warn', code: 'offline', data: { policy } };
}

// 7. The update check the app already ran (no request here): a newer release is good news, not a problem, and an
// answer that never came (off, unknown, another branch) is left to Settings.
async function updateCheck({ updateState }) {
  const st = await read(updateState, null);
  if (st?.state === 'available') return { state: 'ok', code: 'available', data: { version: String(st.remote?.version || st.version || '') } };
  if (st?.state === 'current') return { state: 'ok', code: 'ok' };
  return { state: 'skip', code: 'skip' };
}
