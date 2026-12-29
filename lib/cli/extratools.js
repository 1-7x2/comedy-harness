// The terminal's side of listening, looking at a picture, the games, GitHub's setup and REA. Moved out of cli.js.
import { probeGhCli } from '../github.js';
import { chatPictures, pictureListText, findPicture } from '../../public/lookback.js';
import { NEW_CHAT } from '../../public/chattitle.js';
import fs from 'node:fs';
import path from 'node:path';
import { theme as C } from '../cli-ui.js';
import { playBlockCascade, MIN_COLS as BLOCK_CASCADE_COLS, MIN_ROWS as BLOCK_CASCADE_ROWS } from '../blockcascade-cli.js';
import { compactExtras } from '../../public/chatnotes.js';
import { langName } from '../../public/studio.js';
import { crumb, anchorNote, taskGoal, doneSoFar } from '../../public/steer.js';
import { numberImages } from '../../public/plugins/imagetags.js';
import { supportsVision } from '../../public/wire.js';
import { findSound, listenWindow, listenHeading, soundSheet, compareText } from '../../public/plugins/hearing.js';
import { readSoundFile, hearPcm } from '../hearing.js';
import { appendMessage } from '../../public/sessiontree.js';
import { resultBudget, fitText } from '../../public/context.js';

export function createExtraTools({
  callCliModel, cliGoals, cliId, cliKept, cliLimit, modelFromRef, srv, toolMeta, live,
}) {
  // listen_to_sound in the terminal: the chat's measured sounds read again from their files, one part or band of one
  // measured, or two side by side (the Sound Sheets only: a tool result can't carry a picture here).
  async function cliListen(a, rec) {
    const sounds = (rec?.session?.messages || []).filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((x) => x.hearing && x.path && (x.kind === 'audio' || x.kind === 'video')).map((x) => ({ name: x.name, kind: x.kind === 'video' ? 'video' : 'sound', path: x.path })));
    if (!sounds.length) return { ok: false, output: 'There is no measured sound in this chat. Attach one with /attach <file>.' };
    const list = () => sounds.map((x, i) => `${i + 1}. ${x.name}`).join('; ');
    const pick = findSound(sounds, a.sound);
    if (!pick) return { ok: false, output: `No sound "${a.sound}" in this chat. The sounds here: ${list()}.` };
    const wantOther = a.compare_with != null && String(a.compare_with).trim();
    const other = wantOther ? findSound(sounds, a.compare_with) : null;
    if (wantOther && !other) return { ok: false, output: `No sound "${a.compare_with}" to compare with. The sounds here: ${list()}.` };
    try {
      const one = async (x) => {
        const pcm = await readSoundFile(x.path);
        const w = listenWindow(a, pcm.channels[0].length / pcm.sampleRate);
        return { x, w, h: hearPcm(pcm, { ...w, picture: false }).h };
      };
      const A = await one(pick);
      if (!other) return { ok: true, output: `${listenHeading(pick.name, A.w, pick.kind)}\n\n${soundSheet(pick.name, A.h, { kind: pick.kind })}` };
      const B = await one(other);
      return { ok: true, output: [listenHeading(pick.name, A.w, pick.kind), listenHeading(other.name, B.w, other.kind), compareText({ name: pick.name, h: A.h }, { name: other.name, h: B.h }), soundSheet(pick.name, A.h, { kind: pick.kind }), soundSheet(other.name, B.h, { kind: other.kind })].join('\n\n') };
    } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  }
  // view_chat_image in the terminal: the chat's pictures (attached ones and the files tools saved), and one of them again
  // as the app does (viewChatImage in public/app.js): a model that sees gets the picture itself right after the result,
  // in this turn only; one that cannot see gets built-in vision's full report of it.
  async function cliViewImage(a, rec, model) {
    const msgs = rec?.session?.messages || [];
    const list = chatPictures(msgs, numberImages(msgs));
    if (!String(a.image ?? '').trim()) return { ok: true, output: pictureListText(list) };
    const p = findPicture(list, a.image);
    if (!p) return { ok: false, output: `There is no picture "${a.image}" in this chat. ${pictureListText(list)}` };
    let img = p.data ? { name: p.name, mime: p.mime, data: p.data } : null;
    if (!img && p.path) {
      try { img = { name: p.name, ...(await srv.imageFile(p.path)) }; } catch (e) { return { ok: false, output: `${p.ref} (${p.name}) could not be read again: ${e.message}` }; }
    }
    if (!img?.data) return { ok: false, output: `${p.ref} (${p.name}) is no longer kept.` };
    const head = p.kind === 'attached' ? `${p.ref} (${p.name}), attached by the user${p.said ? ` with "${p.said}"` : ''}.` : `${p.ref} (${p.name}), from ${p.tool}.`;
    if (supportsVision(model)) return { ok: true, output: `${head} It is shown to you right after this result.`, viewImage: { ref: p.ref, kind: p.kind, n: p.n, name: p.name, tool: p.tool || '', said: p.said || '', ...(p.path ? { path: p.path } : {}) }, viewData: { mime: img.mime || 'image/png', data: img.data } };
    // A model that can't see: built-in vision's report (measured when it was attached, or now).
    let sight = p.a?.sight || '';
    if (!sight) {
      try { const vr = await srv.seeImages([img], {}); sight = vr?.text || vr?.results?.[0]?.report || ''; } catch { /* no report */ }
    }
    return { ok: true, output: `${head} This model can't see pictures, so here is Comedy Harness's built-in vision report of it (not 100% accurate). For a closer look, call look_at_image with image "${p.path || p.name}".\n\n${sight || '(built-in vision could not read it)'}` };
  }

  // Block Cascade while a reply is being written (lib/blockcascade-cli.js): Ctrl+T then, or /block-cascade. Says why when it can't open.
  async function cliBlockCascade(running = () => false) {
    const file = path.join(srv.DATA, 'blockcascade.json');
    let best = 0; try { best = Number(JSON.parse(fs.readFileSync(file, 'utf8')).best) || 0; } catch { /* none yet */ }
    const r = await playBlockCascade({ best, saveBest: (n) => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ best: n })); } catch { /* not kept */ } }, status: () => (live.cliAsking ? 'ask' : running() ? 'running' : 'idle') });
    return r.ok ? `Block Cascade: ${r.score.toLocaleString('en-US')} points.` : r.why === 'small' ? `Block Cascade needs a window of at least ${BLOCK_CASCADE_COLS} × ${BLOCK_CASCADE_ROWS} characters.` : r.why === 'no-terminal' ? 'Block Cascade needs a terminal window.' : '';
  }
  // /chess: the chat's newest game goes on, or a new one starts, against the chat's model (lib/cli/chess.js).
  async function cliPlayChess({ arg, rec, model, askText, signal }) {
    const { playChess } = await import('./chess.js'); const { chessPick, mercyWords } = await import('../../public/chess/game.js');
    const s = rec.session; let m = [...s.messages].reverse().find((x) => x.kind === 'chess' && x.chess && x.chess.phase !== 'over');
    const by = (m?.chess.phase === 'play' && m.chess.opponent && modelFromRef(`${m.chess.opponent.provider}:${m.chess.opponent.name}`)) || model; const name = m?.chess.against || by.label || by.name;
    const askModel = async (messages, { signal: stop, reply }) => { const r = await callCliModel(by, messages, [], { signal: stop, effort: 'off', onText: (t) => { reply.content += t; } }); return r.content || reply.content; };
    // A model of this PC is put into memory first: that time is not its own.
    const readyModel = by.provider === 'ollama' ? async (_messages, { signal: stop }) => { await callCliModel(by, [{ role: 'user', content: 'Answer with: ok' }], [], { signal: stop, effort: 'off' }).catch(() => {}); } : null; let warm = false;
    const g = await playChess({
      game: m?.chess || null, pick: chessPick(arg, {}, true), mercy: mercyWords(arg) === 'mercy', opponent: { provider: by.provider, name: by.name }, name, ask: (q) => askText(q, signal), askModel, readyModel: readyModel && (async (...a) => { if (!warm) { await readyModel(...a); warm = true; } }),
      langLine: srv.settings.language && srv.settings.language !== 'en' ? `Write what you say in ${langName(srv.settings.language)}.` : '',
      keep: (game) => { if (!m) { m = appendMessage(s, { id: cliId(), role: 'event', kind: 'chess', content: 'Chess game', chess: game, ts: Date.now() }, { idGen: cliId }); if (s.title === NEW_CHAT) s.title = `Chess with ${name}`; } m.chess = game; rec.save(); },
    });
    await rec.save(); return g;
  }

  // A GitHub step without GitHub CLI: asked here, as in the app (askGitHubCli). Nothing is installed without a yes.
  // -> { ready: true } once gh is there and signed in, else { why }.
  async function cliAskGitHub(guide, askFn, signal) {
    if (!guide?.installed) {
      const yes = await askFn(`${C.warn}This step needs GitHub CLI (gh), and it isn’t installed. Download and install it now? (y/N): ${C.reset}`, signal, { tool: 'install_github_cli', input: { program: 'GitHub CLI' }, reason: 'This step needs GitHub CLI (gh), and it isn’t installed on this PC', eachTime: true });
      if (!yes) return { why: 'GitHub CLI is not installed, and they did not say yes to installing it now.' };
      console.log(`${C.dim}(Installing GitHub CLI…)${C.reset}`);
      const r = await srv.installGhCli();
      if (!r.ok) return { why: `they said yes, but installing it failed (${r.error}).` };
    }
    let gh = await probeGhCli(true);
    if (gh.token) return { ready: true };
    if (!process.stdin.isTTY && process.env.COMEDY_STDIN_LIVE !== '1') return { why: 'GitHub CLI is installed but not signed in. They sign in by running "gh auth login" in a terminal.' };
    const { startGhLogin, ghLoginStatus, stopGhLogin } = await import('../ghlogin.js');
    const l = await startGhLogin({ bin: gh.bin });
    if (l.status !== 'waiting') return { why: `GitHub CLI is installed, but signing in didn't start (${l.error || l.status}). They can run "gh auth login" themselves.` };
    console.log(`\n${C.bold}Sign in to GitHub:${C.reset} open ${C.accentSoft}${l.url}${C.reset} and enter ${C.bold}${l.code}${C.reset}\n${C.dim}(It goes on by itself once you are done. Ctrl+C stops.)${C.reset}`);
    while (ghLoginStatus().status === 'waiting' && !signal?.aborted) await new Promise((r) => setTimeout(r, 1000));
    if (signal?.aborted) { stopGhLogin(); return { why: 'GitHub CLI is installed, but they stopped signing in.' }; }
    gh = await probeGhCli(true);
    return gh.token ? { ready: true } : { why: `GitHub CLI is installed, but signing in didn't work (${ghLoginStatus().error}).` };
  }

  // `comedy rea <file>` and /rea <file>: REA (Reverse Engineer Anything) says what the file or app folder is; an archive
  // or app package also gets its inventory summary. Without an installed REA, the small built-in header check runs.
  async function cliReaLook(file, workspace) {
    const target = path.resolve(workspace, file);
    if (!srv.reaStatus(srv.settings).found) {
      return `${JSON.stringify(await srv.inspectArtifactQuick(target), null, 2)}\n(REA is not installed, so this is only Comedy Harness's small header check. Comedy Harness installs it with: comedy lsp install)`;
    }
    const clipOut = (t) => (t.length > 20000 ? `${t.slice(0, 20000)}\n…[${t.length - 20000} more characters]` : t);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) return clipOut(await srv.reaCall('inspect_desktop_application', { path: target }, workspace, srv.settings));
    const opened = await srv.reaCall('open_binary', { path: target }, workspace, srv.settings);
    let more = '';
    if (/"kind"\s*:\s*"archive"/.test(opened)) more = await srv.reaCall('inspect_artifact', { detail: 'summary' }, workspace, srv.settings).catch((e) => `inspect_artifact: ${e.message}`);
    else if (/"format"\s*:\s*"pe"/.test(opened)) { // a Windows .exe/.dll: which DLLs it uses, one line
      const imp = await srv.reaCall('inspect_pe_imports', { path: target }, workspace, srv.settings).catch((e) => `inspect_pe_imports: ${e.message}`);
      try {
        const list = JSON.parse(imp.slice(imp.indexOf('{'))).normalized_result.imports;
        more = `Imports (DLL, functions): ${list.map((d) => `${d.name} (${d.functions?.length ?? '?'})`).join(', ')}`;
      } catch { more = imp; }
    }
    return clipOut(`${opened}${more ? `\n\n${more}` : ''}`);
  }

  // The request as the model sees it: old long tool results become breadcrumbs, a file read before a later edit is
  // marked stale, and the task is pinned after the last tool result (public/steer.js; the app does the same).
  function cliView(messages, model, log, plan, summaryText = live.cliSummary, keptFor = null) {
    const local = model.provider === 'ollama';
    const keep = local ? 4 : 10; const small = local ? 400 : 1500;
    const budget = resultBudget(model, cliLimit(model)); // no single result bigger than its share of the window,
    const latestBudget = resultBudget(model, cliLimit(model), { latest: true }); // and the newest step's results get the most
    const lastAsst = messages.map((m) => m.role).lastIndexOf('assistant');
    const tools = messages.filter((m) => m.role === 'tool' && toolMeta.has(m));
    const recent = new Set(tools.slice(-keep));
    const metas = tools.map((m) => toolMeta.get(m));
    const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
    const view = messages.map((m, idx) => {
      const meta = toolMeta.get(m);
      if (!meta) return m;
      const readPath = norm(meta.args?.path);
      const stale = meta.name === 'read_file' && !!readPath && metas.some((x) => {
        if (x.order <= meta.order || x.ok === false) return false;
        if (!['write_file', 'edit_file', 'multi_edit', 'edit_document', 'move_file', 'delete_file'].includes(x.name)) return false;
        const targets = x.name === 'move_file' ? [x.args?.from, x.args?.to, x.args?.path] : [x.args?.path];
        return targets.some((t) => norm(t) === readPath);
      });
      if (stale) return { ...m, content: crumb(meta.name, meta.args, m.content, meta.ok, true) };
      if (recent.has(m) || String(m.content).length <= small || /^SYSTEM:/m.test(m.content)) {
        const room = idx > lastAsst ? latestBudget : budget;
        return String(m.content).length > room ? { ...m, content: fitText(m.content, room) } : m;
      }
      return { ...m, content: crumb(meta.name, meta.args, m.content, meta.ok, false, meta.ranAs) };
    });
    // What was compacted rides along in the system message (cliCompact).
    if (summaryText && view[0]?.role === 'system') view[0] = { ...view[0], content: `${view[0].content}\n\nSummary of the earlier part of this conversation (older messages were compacted):\n${summaryText}` };
    const keptText = summaryText ? compactExtras(keptFor || cliKept) : '';
    if (keptText && view[0]?.role === 'system') view[0] = { ...view[0], content: `${view[0].content}\n\n${keptText}` };
    const last = view.at(-1);
    if (log.length && last?.role === 'tool') {
      const pin = anchorNote({ goal: taskGoal(cliGoals), done: doneSoFar(log), plan, also: live.cliSaid });
      if (pin) view[view.length - 1] = { ...last, content: `${last.content}\n\n${pin}` };
    }
    return view;
  }

  return {
    cliAskGitHub, cliBlockCascade, cliListen, cliPlayChess, cliReaLook, cliView, cliViewImage,
  };
}
