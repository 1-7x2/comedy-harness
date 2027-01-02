// A tool call goes to the server, what came back is kept with it, and loops a model starts. Moved out of public/app.js.
import { t as T } from '/i18n.js';
import { turnFlags } from '/integrity.js';
import { browserEngineOn, loadBrowserState } from '/browserpane.js';
import { guardedRun } from '/turnloop.js';
import { parseLoopInterval } from '/extra-tools.js';

export function createToolCalls({
  $, answerIds, appChanged, api, artKey, branchChanged, chatLoops, chatOf, ensureLoaded, esc, executeTool, executeToolInner, ic,
  isRunning, modelFromRef, READ_TOOLS, readLines, renderAuxPane, renderHeader, runSubagent, scheduleUpdate,
  sendPromptTo, sentMeanwhile, showNotification, shownTitle, state, syncWatchState, toast, touch, turnUsed, uid, waitFor, waitForShot,
  live,
}) {
  // A guide that was just loaded (find_guide's meta.skill, lib/skills.js): its tool lists hold for the rest of the turn;
  // when the user named it (explicit), its model and thinking level too; "context: fork" runs it in a helper.
  async function useSkill(s, run, asst, res, explicit) {
    const k = res.meta?.skill;
    if (!k || !run) return res;
    if (k.allowedTools?.length) run.skillAllow = new Set([...(run.skillAllow || []), ...k.allowedTools]);
    if (k.disallowedTools?.length) run.skipTools = new Set([...(run.skipTools || []), ...k.disallowedTools.filter((n) => !['find_guide', 'find_tool', 'use_skill'].includes(n))]);
    if (explicit && k.model) { const m = modelFromRef(k.model); if (m) run.skillModel = m; }
    if (explicit && k.effort && !run.thinkSet) { run.thinkSet = true; run.thinkBefore = s.think; s.think = k.effort; }
    if (k.fork && !s.subagent) {
      const last = [...s.messages].reverse().find((m) => m.role === 'user');
      const tc = { id: uid(), name: 'delegate_task', args: { task: `${last ? live.userWords(last) : ''}\n\nWork through this with the guide below, then report what you did and what you found.\n\n${res.output}`, ...(k.agent ? { agent: k.agent } : {}) } };
      const r = await runSubagent(s, tc, run, asst);
      return { ...res, output: `The guide ${k.name} ran in a helper of its own (context: fork). The helper's report:\n${r.output}` };
    }
    return res;
  }

  // A call that could not be repaired answers with its error; an exact repeat of the call that just failed answers
  // with that failure instead of failing again (OpenCode's doom-loop guard). Retrying after changing something, like
  // running the tests again after a fix, is a different call and runs.
  // The same call that just worked, made again: a reminder the second time, and a read-only call is not run a third
  // time (DeepSeek Harness's repeat-tool reminder).
  async function runToolCall(s, tc, run, asst) {
    turnUsed.get(s)?.add(tc.name);
    return runGuarded(run, tc, () => executeTool(s, tc, run, asst));
  }

  // Loop interception for every agent, main and helpers (guardedRun in public/turnloop.js, the CLI's too).
  const runGuarded = (holder, tc, exec) => guardedRun(holder, tc, exec, { readOnly: READ_TOOLS.has(tc.name) && tc.name !== 'find_tool' });

  // What the user's own words allow this turn, and which files this chat made (lib/guard.js on the server).
  // A helper's task is written by the agent, so it counts the chat's real last message, not the task text.
  // The chat and its turn (the last message you sent) on every model call: the server's spans for it carry them.
  function telemetryHeaders(s) {
    const turn = s.subagent ? '' : turnFor(s).id || '';
    return { 'x-comedy-session': s.id, ...(turn ? { 'x-comedy-turn': turn } : {}) };
  }
  function turnFor(s) {
    const real = s.subagent ? chatOf(s.id) || s : s;
    const lastUser = [...(real.messages || [])].reverse().find((m) => m.role === 'user');
    const created = [...new Set([...(real.fileChanges || []), ...(s.fileChanges || [])].filter((f) => f.status === 'added').map((f) => f.path || f.relPath))];
    // chat + id: the server keeps a copy of each file before the AI changes it, by chat and message (rewind).
    // (What you answered to its questions and what you sent while it worked count as your words too: "Commit anyway".)
    const from = lastUser ? real.messages.indexOf(lastUser) + 1 : 0;
    const answers = real.messages.slice(from).filter((m) => m.role === 'tool' && m.toolName === 'ask_user' && m.ok !== false).map((m) => String(m.content || '').slice(0, 500));
    const typed = lastUser ? live.userWords(lastUser) : '';
    const before = real.messages.slice(0, Math.max(0, from - 1)).filter((m) => m.role === 'user').map(live.userWords).reverse(); // ("work on main" stays true in this chat: public/mainbranch.js)
    return { ...turnFlags([typed, ...answers, ...sentMeanwhile(real)].join('\n'), before), asked: typed.slice(0, 300), created, answer: answerIds.get(real.id), ...(s.noCheckpoints ? {} : { chat: real.id, id: lastUser?.id, mid: real.messages.slice(from).findLast((m) => m.role === 'event' && m.kind === 'steer')?.id }) };
  }

  // A GitHub step without GitHub CLI, or without being signed in to it: the user is asked, once a turn, on the card of that
  // step. Yes installs it (its own copy, with the download bar) and signs in with a code at github.com; then the step runs
  // again and the job goes on. Before, only the model was told, and whether the user heard about it depended on the model.
  async function askGitHubCli(s, tc, run, asst, r) {
    run.ghAsked = true;
    const ask = async (view) => { tc.ghAsk = view; const a = await waitFor(s, tc, run, asst); delete tc.ghAsk; scheduleUpdate(s, asst); return a; };
    const no = (why) => ({ ...r, output: `${r.output}\n\n[Comedy Harness asked the user about this: ${why} Don't ask again in this turn. Do what works without GitHub, and say what is left to do.]` });
    if (!r.ghSetup?.installed) {
      if (await ask({ step: 'install' }) !== 'yes') return no('they don’t want to install GitHub CLI now.');
      tc.ghAsk = { step: 'installing' }; scheduleUpdate(s, asst); live.downloadsBar?.poke();
      const got = await api('/api/github/cli/install', { method: 'POST', body: '{}', signal: run.ac.signal }).catch((e) => ({ ok: false, error: e.message }));
      delete tc.ghAsk; scheduleUpdate(s, asst);
      if (!got.ok) { toast(T('Couldn’t install GitHub CLI: {0}', got.error || ''), true); return no(`they said yes, but installing it failed (${got.error}).`); }
    }
    let login = await api('/api/github/cli/login', { method: 'POST', body: '{}' }).catch((e) => ({ status: 'failed', error: e.message }));
    if (login.status === 'waiting') {
      // Entering the code at github.com is enough: the card closes by itself once gh is signed in.
      const timer = setInterval(async () => { const now = await api('/api/github/cli/login').catch(() => null); if (now && now.status !== 'waiting') { login = now; run.pending.get(tc.id)?.('signed-in'); } }, 2000);
      let a;
      try { a = await ask({ step: 'login', code: login.code, url: login.url }); }
      finally { clearInterval(timer); }
      if (a !== 'signed-in') { api('/api/github/cli/login', { method: 'DELETE' }).catch(() => {}); return no('GitHub CLI is installed, but they don’t want to sign in now.'); }
    }
    if (login.status !== 'done') { toast(T('Couldn’t sign in to GitHub: {0}', login.error || ''), true); return no(`GitHub CLI is installed, but signing in didn’t work (${login.error || 'stopped'}).`); }
    toast(T('Signed in via gh CLI'));
    tc.again = (tc.again || 0) + 1; // (a run of its own on the server: the first one is over)
    return executeToolInner(s, tc, run, asst);
  }
  // Its card (public/style.css .ask-card): what is needed, and the two answers.
  function ghAskCard(tc) {
    const g = tc.ghAsk; const btn = (v, label, main = false) => `<button type="button" class="btn small${main ? ' primary' : ''}" data-answer="${v}">${esc(label)}</button>`;
    const q = (text) => `<div class="ask-q">${ic('help', 'inl')}<span>${esc(text)}</span></div>`;
    if (g.step === 'installing') return `<div class="ask-card" data-tc="${esc(tc.id)}"><div class="status-line"><span class="spin"></span><b class="shimmer">${esc(T('Installing GitHub CLI…'))}</b></div></div>`;
    if (g.step === 'install') return `<div class="ask-card" data-tc="${esc(tc.id)}">${q(T('This step needs GitHub CLI, and it isn’t installed on this PC. Install it now?'))}<p class="help">${esc(T('It is downloaded from its own GitHub page, checked, and kept in Comedy Harness’s folder. Then you sign in to GitHub and the job goes on.'))}</p><div class="opts">${btn('yes', T('Install GitHub CLI'), true)}${btn('no', T('Not Now'))}</div></div>`;
    const safeUrl = /^https?:\/\//i.test(String(g.url || '').trim()) ? String(g.url).trim() : 'https://github.com/login/device';
    return `<div class="ask-card" data-tc="${esc(tc.id)}">${q(T('Sign in to GitHub with this code, and the job goes on by itself:'))}<div class="gh-code"><code class="notranslate">${esc(g.code)}</code><button type="button" class="btn small" data-gh-copy="${esc(g.code)}">${esc(T('Copy'))}</button></div><div class="opts"><a class="btn small primary" href="${esc(safeUrl)}" target="_blank" rel="noopener">${esc(T('Open GitHub'))}</a>${btn('no', T('Not Now'))}</div></div>`;
  }

  // A tool call to the server. With onChunk, the server streams what the tool prints while it runs (NDJSON: chunk
  // lines, then the result), so a long command shows its output live. Aborting the request stops the command.
  // onNested: the tool calls a run_code script makes, as each starts and ends.
  async function toolPost(name, body, signal, onChunk, onNested) {
    if (!onChunk && !onNested) return api(`/api/tools/${name}`, { method: 'POST', body: JSON.stringify(body), signal });
    const res = await fetch(`/api/tools/${name}`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ ...body, stream: true }), signal });
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try { const j = await res.json(); msg = j.error?.message || j.error || j.output || msg; } catch { /* ignore */ }
      throw new Error(msg);
    }
    if (!(res.headers.get('content-type') || '').includes('ndjson')) return res.json(); // answered before running (a download to confirm, a denied command)
    let result = null;
    for await (const line of readLines(res)) {
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.type === 'chunk') onChunk?.(String(j.text || ''));
      else if (j.type === 'nested' && j.call) onNested?.(j.call);
      else if (j.type === 'result') { const { type: _t, ...rest } = j; result = rest; }
    }
    return result || { ok: false, output: 'Error: the tool stopped without an answer.' };
  }
  function recordToolMeta(s, meta) {
    if (!meta) return;
    if (Array.isArray(meta.fileChanges) && meta.fileChanges.length) {
      s.fileChanges ||= [];
      for (const fc of meta.fileChanges) {
        const key = fc.relPath || fc.path;
        const idx = s.fileChanges.findIndex((x) => (x.relPath || x.path) === key);
        // A file this chat created stays "added" when it is edited later: it is still this chat's own file (lib/guard.js).
        if (idx >= 0) s.fileChanges[idx] = s.fileChanges[idx].status === 'added' && fc.status === 'modified' ? { ...fc, status: 'added' } : fc; else s.fileChanges.push(fc);
      }
    }
    if (meta.artifact) {
      s.artifacts ||= [];
      const same = meta.artifact.slug ? s.artifacts.findIndex((a) => a.slug === meta.artifact.slug && a.path === meta.artifact.path) : -1;
      if (same >= 0) s.artifacts[same] = meta.artifact; else s.artifacts.push(meta.artifact); // a new version of the same artifact
      live.artVer.delete(artKey(meta.artifact));
      if (state.current?.id === s.id && meta.artifact.placement !== 'inline') { state.auxTab = 'artifacts'; $('#side-panel').classList.remove('hidden'); }
    }
    // A page the AI opened shows in the Browser tab, which opens by itself (like Artifacts). With a browser engine the
    // tab is live (browserpane.js follows its tabs); otherwise its screenshot follows when it is ready (Edge headless).
    if (meta.browserState) {
      if (state.current?.id === s.id) { state.auxTab = 'browser'; $('#side-panel').classList.remove('hidden'); }
      if (browserEngineOn()) loadBrowserState(s.id);
      else { state.browserState = meta.browserState; if (meta.browserState.loading) waitForShot(s); }
    }
    if (Array.isArray(meta.tasks)) state.tasks = [...(state.tasks || []).filter((t) => t.sessionId !== s.id), ...meta.tasks]; // this chat's background tasks: statuses stay fresh (sleep_timer's everyday-set check reads them)
    if (meta.task) {
      const idx = (state.tasks || []).findIndex((t) => t.id === meta.task.id);
      if (idx >= 0) state.tasks[idx] = meta.task; else state.tasks.unshift(meta.task);
    }
    if (meta.branch?.name) { // the AI's first change in a folder on its main branch made a new one (lib/gitflow.js)
      const chat = s.subagent ? chatOf(s.id) || s : s;
      if (meta.branch.created && state.current?.id === chat.id) toast(T('New branch {0}: {1} stays as it was. Click the branch in the message box to rename it.', meta.branch.name, meta.branch.from || 'main'));
      branchChanged(chat).catch(() => {});
    }
    if (meta.settingsChanged || meta.chatSet || meta.chatsChanged || meta.chatsGone || meta.reminders) appChanged(s, meta); // (something of the app itself: public/appchanged.js)
    if (meta.addDir) {
      s.addedFolders = [...new Set([...(s.addedFolders || []), meta.addDir])];
      touch(s);
      if (state.current?.id === s.id) renderHeader?.();
    }
    if (meta.prWatch !== undefined) syncWatchState(s.id, meta.prWatch || null); // also starts or stops the poller
    if (meta.environmentsChanged) {
      api('/api/settings').then((cfg) => { state.settings = cfg; renderHeader?.(); }).catch(() => {});
    }
    if (meta.previewServer && state.current?.id === s.id) {
      state.previewServers ||= [];
      const pi = state.previewServers.findIndex((x) => x.serverId === meta.previewServer.serverId);
      if (pi >= 0) state.previewServers[pi] = meta.previewServer; else state.previewServers.unshift(meta.previewServer);
    }
    // push_notification: the server already shows it on the desktop; here it is a toast (with the chat's name when
    // it came from another chat).
    if (meta.notification && !s.subagent) {
      const n = meta.notification;
      const text = [n.title, n.body].filter(Boolean).join(': ');
      if (text) { toast(state.current?.id === s.id ? text : `${shownTitle(s.title)} · ${text}`); if (!window.comedyDesktop?.notify) showNotification({ title: n.title || 'Comedy Harness', body: n.body || '', chat: s.id, tag: `note-${s.id}` }); } // (in a browser the page does it, once it may)
    }
    if (state.current?.id === s.id) renderAuxPane();
  }

  function startSessionLoop(chatId, intervalStr, prompt, maxRuns = 20) {
    const ms = parseLoopInterval(intervalStr);
    if (!ms) throw new Error(`“${intervalStr}” isn’t an interval. Write one like 30s, 5m, 15m or 1h.`);
    const id = `loop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const max = Math.min(Math.max(Number(maxRuns) || 20, 1), 200);
    const entry = { id, chatId, interval: String(intervalStr || '5m'), ms, prompt: String(prompt), runs: 0, maxRuns: max, createdAt: Date.now(), timer: null };
    let ticking = false;
    entry.timer = setInterval(async () => {
      if (ticking) return;
      ticking = true;
      try {
        const known = state.loaded.get(chatId) || state.sessions?.find?.((x) => x.id === chatId);
        if (!known) { stopSessionLoop(id); return; }
        if (entry.runs >= entry.maxRuns) { stopSessionLoop(id); return; }
        if (isRunning(chatId)) return; // skip this tick: a turn is already running
        const s = await ensureLoaded(chatId).catch(() => null);
        if (!s) { stopSessionLoop(id); return; }
        if (isRunning(chatId)) return;
        entry.runs++;
        sendPromptTo(s, `[Loop ${id} · run ${entry.runs}/${entry.maxRuns}] ${entry.prompt}`);
      } finally { ticking = false; }
    }, ms);
    chatLoops.set(id, entry);
    return entry;
  }
  function stopSessionLoop(id, chatId = '') {
    if (id === 'all') {
      let n = 0;
      for (const [k, v] of [...chatLoops.entries()]) {
        if (!chatId || v.chatId === chatId) { clearInterval(v.timer); chatLoops.delete(k); n++; }
      }
      return n;
    }
    const e = chatLoops.get(id);
    if (!e) return 0;
    clearInterval(e.timer);
    chatLoops.delete(id);
    return 1;
  }

  return {
    askGitHubCli, ghAskCard, recordToolMeta, startSessionLoop, stopSessionLoop, telemetryHeaders, toolPost, turnFor,
    useSkill,
  };
}
