// One agent turn loop for every surface (roadmap Step 19): the app window (runTurn in app.js), the terminal CLI and
// the IDE sessions (runCliTurn in cli.js; ACP runs it on threads of one process, lib/runtime/engine.js).
//
// Every decision about what a turn does next is made here, once: whether a reply that would end the turn is really
// done (the build, ship, steering, Big Brain, review and finish checks), whether a call runs, is skipped or is
// answered by the loop guard, and how a failed model call is retried. A surface only says how things are done there:
// call the model, run a tool, show a note, save the chat. So the app and the terminal cannot drift apart again.
//
// A turn's tool calls, the "turn log", have one shape on every surface:
//   { id, name, args, content, ok, harness?, pending?, denied?, media?: [paths], sub?: [helper calls], isolated? }
// (app.js builds it from the chat's messages, cli.js keeps it as the tools run). "c", the turn's context:
//   { mode, helper, automation, folder, canTools, tools: [names], weak, light, quiet, final, asked }
import { failed as stepFailed, stallReason, NUDGE, unfinishedNote, renamesIn, UI_FILE, LOOK_TOOLS } from './steer.js';
import { callKey, failKey, repeatNote, repeatSeen, sameAttemptNote, failStreakNote } from './toolrepair.js';
import { hasReport, reportText, missingFromReport, missingCopies } from './report.js';
import { BUILD_APP_RE, NO_SHIP_RE, CODE_IN_CHAT_RE, CLAIMS_BUILT_RE } from './textrules.js';
import { buildRequest as asksToBuild } from './projects.js';
import { intentText } from './plugins/intents.js';

export const JOB_MODES = ['agent', 'goal', 'boost'];
export const isJob = (mode) => JOB_MODES.includes(mode);
export const WRITE_TOOLS = ['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'package_app', 'create_image', 'create_sound', 'create_video', 'create_3d'];
export const EDIT_TOOLS = ['write_file', 'edit_file', 'multi_edit', 'apply_patch'];
export const CODE_WRITES = ['write_file', 'edit_file', 'multi_edit'];
export const APP_FILE = /\.(html?|css|m?js|cjs|jsx|tsx?|vue|svelte|py|pyw|cs|csproj|go|rs|java|kt|cpp|cc|c|h|rb|php|dart|swift|lua|ps1)$/i;
// Not part of the app itself: tells nothing about whether the folder held something else before.
export const SHIP_NOISE = /^(\.git\w*|\.vscode|\.idea|node_modules|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|readme(\.\w+)?|license(\.\w+)?|\.env.*|__pycache__|\.venv|venv|build|dist|installer|update\.(bat|sh)|.*\.log)$/i;
const MEDIA_FILE = /\.(png|jpe?g|webp|gif|ico|wav|mp3|ogg|mp4|webm)$/i;
const DENIED_RE = /\bthe user (denied|declined)\b|^Denied by user\b/i;

// ---- what the user asked for
// "Build me an app" in another language, read in English by the intents plugin. Languages that put the verb last
// ("電卓アプリを作って", "कैलकुलेटर ऐप बनाओ") read "app … make". A question about what the AI can do ("Was kannst
// du alles?…") is not one, nor a screenshot of a page; a polite "Kannst du mir eine App bauen?" is.
export function buildsInOtherWords(text) {
  const said = intentText(text);
  if (said === text || /\bwhat can you do\b|\bscreenshot\b/i.test(said)) return false;
  return BUILD_APP_RE.test(said) || asksToBuild(said) || /\b(?:app|website|project)\b[^.?!\n]{0,40}\bmake\b/i.test(said);
}
// The user asked for an app to be built (and, for shipRequest, didn't say to leave out the installer).
export const appRequest = (text) => !!text && text.length < 4000 && (BUILD_APP_RE.test(text) || buildsInOtherWords(text));
export const shipRequest = (text) => appRequest(text) && !NO_SHIP_RE.test(text);

// ---- the turn log
export const turnCalls = (log) => log.filter((c) => !c.harness && !c.pending);
const answered = (c) => !c.pending && c.ok !== false;
// Renames a change made: one definition gone and a new one in its place (edit_file, multi_edit, apply_patch).
export function renamesOf(c) {
  const a = c.args || {};
  let before = ''; let after = '';
  if (c.name === 'edit_file') { before = a.old_string || ''; after = a.new_string || ''; }
  else if (c.name === 'multi_edit') { for (const e of a.edits || []) { before += `${e?.old_string || ''}\n`; after += `${e?.new_string || ''}\n`; } }
  else if (c.name === 'apply_patch') for (const l of String(a.patch || '').split('\n')) { if (/^-(?!--)/.test(l)) before += `${l.slice(1)}\n`; else if (/^\+(?!\+\+)/.test(l)) after += `${l.slice(1)}\n`; }
  return renamesIn(before, after).map((r) => ({ ...r, file: a.path || '' }));
}
// Changes that worked this turn (edits, not pictures).
export const turnWrites = (log) => turnCalls(log).filter((c) => EDIT_TOOLS.includes(c.name) && !stepFailed(c.content, c.ok));
// Every file this turn changed: edits, packages, pictures, sounds, videos, and what its helpers wrote.
export function changedFiles(log) {
  const files = new Set();
  for (const c of log) {
    if (c.media?.length && !c.pending) for (const f of c.media) files.add(String(f));
    else if (WRITE_TOOLS.includes(c.name) && answered(c)) files.add(String(c.args?.path || c.args?.file || (c.name === 'package_app' ? `${c.args?.folder || '.'}/update.bat` : '')).trim() || '(a patch)');
    if (!c.isolated) for (const x of c.sub || []) if (WRITE_TOOLS.includes(x.name) && x.ok !== false && x.done) files.add(String(x.preview || '').trim() || '(a file)'); // (a helper in its own Git copy changed its branch, not this folder)
  }
  return [...files].filter(Boolean);
}
// Files the agent (or its helpers) made new this turn: an app made just now, not edits to one that was already there.
export function createdFiles(log) {
  const files = [];
  for (const c of log) {
    if (c.name === 'write_file' && answered(c) && /^Created /.test(String(c.content || ''))) files.push(String(c.args?.path || ''));
    if (c.name === 'apply_patch' && answered(c)) for (const x of String(c.args?.patch || '').matchAll(/^\*\*\* Add File: *(.+)$/gm)) files.push(x[1].trim());
    if (!c.isolated) for (const x of c.sub || []) if (x.created) files.push(String(x.args?.path || ''));
  }
  return files.filter(Boolean);
}
// What this turn did about shipping: the folder of its last package_app call that worked (null: none), whether
// update.bat was run after it (and failed), whether package_app was tried, and whether the user said no to it.
export function shipTurn(log) {
  const out = { folder: null, ran: false, failed: false, tried: false, denied: false };
  // The folder package_app really used: its result names it (it finds the app folder itself when none was given).
  const usedFolder = (args, res) => (res && /^Wrote update\.bat, .*? in (.+?) for "/.exec(res)?.[1]) || String(args?.folder || '.');
  const see = (name, args, good, res) => {
    if (name === 'package_app') { out.tried = true; if (good) { out.folder = usedFolder(args, res); out.ran = false; out.failed = false; } }
    if (name === 'run_command' && /\bupdate\.bat\b/i.test(String(args?.command || ''))) {
      out.ran = true; // tried, even if the user said no: never asked twice
      out.failed = !!res && /\*\*\* Update failed|\[exit code [1-9]\d*\]/.test(res) && !DENIED_RE.test(res);
    }
  };
  for (const c of log) {
    if (c.name === 'package_app' && !c.pending && c.ok === false && (c.denied || DENIED_RE.test(String(c.content || '')))) out.denied = true;
    see(c.name, c.args, answered(c), c.pending ? undefined : String(c.content ?? ''));
    if (!c.isolated) for (const x of c.sub || []) see(x.name, x.args, x.done && x.ok !== false, null);
  }
  return out;
}

// ---- a reply with no tool calls would end the turn: the checks before it may
// "Built" without building: small models answer "build me an app" with the code in the chat, or even say they made
// the files and the installer, without writing anything. One more pass with the folder's real contents.
export const buildCheckDue = (c, log, reply) => isJob(c.mode) && !c.helper && !c.automation && !!c.folder && c.canTools
  && c.tools.includes('write_file') && appRequest(c.asked) && !changedFiles(log).length
  && (CODE_IN_CHAT_RE.test(reply.content || '') || CLAIMS_BUILT_RE.test(reply.content || ''));
export const buildCheckText = (st, workspace) => `${(st?.files || []).join('\n') || '(empty)'}\n\nComedy Harness check: no file was written this turn. Above is everything in the working folder ${workspace}. Code shown in the chat is not saved anywhere, so the app does not exist yet${st?.update ? '' : ', and there is no update.bat or installer'}. Build it for real now: create each file with write_file (you can reuse the code you just wrote), check that it works, then call package_app and run "update.bat nopause". Only say a file or installer exists after a tool result shows it.`;
export const NOTHING_SAVED = '*Nothing was saved: no file was written in this reply, so this app, its update.bat and its installer exist only as text above. Try again, or use a model that can call tools.*';

// Apps ship ready to use (SHIP_RULE): update.bat and an installer.
export function shipCheckDue(c, log) {
  if (!isJob(c.mode) || c.helper || c.automation || !c.canTools || !c.tools.includes('package_app')) return false;
  const t = shipTurn(log);
  if (t.folder !== null) return !t.ran || t.failed; // packaged, but update.bat never run or failed: is there a setup file?
  return !t.denied && shipRequest(c.asked) && createdFiles(log).some((f) => APP_FILE.test(f)); // a new app, not packaged (or package_app failed)
}
// The folder the app was built in: the deepest folder that all the files written this turn share.
export function appFolder(workspace, files) {
  const ws = String(workspace || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const rel = files.map((f) => String(f).replace(/\\/g, '/')).map((f) => (ws && f.toLowerCase().startsWith(`${ws}/`) ? f.slice(ws.length + 1) : f.replace(/^\.\//, '')))
    .filter((f) => !/^([a-z]:|\/)/i.test(f) && !/(^|\/)\.\.(\/|$)/.test(f)); // only files inside the working folder
  if (!rel.length) return null;
  const parts = rel.map((f) => f.split('/').slice(0, -1));
  const common = [];
  for (let i = 0; parts.every((p) => i < p.length && p[i].toLowerCase() === parts[0][i].toLowerCase()); i++) common.push(parts[0][i]);
  return common.join('/') || '.';
}
// Is the app this turn built ready to ship? null when it is (or when it is not this check's business), otherwise
// { kind: 'missing' } (no update.bat or installer), { kind: 'unbuilt' } (update.bat never ran, so no setup file) or
// { kind: 'failed' }, with the folder and what shipInfo(folder) saw there ({ dir, platform, files, update, installer,
// setup, app }: /api/fs/ship in the app, the same from lib/ship.js in the CLI).
export async function shipGap(log, workspace, shipInfo) {
  const t = shipTurn(log);
  const made = createdFiles(log).filter((f) => APP_FILE.test(f));
  const folder = t.folder ?? appFolder(workspace, made);
  if (!folder) return null;
  let st;
  try { st = await shipInfo(folder); } catch (e) { if (e?.name === 'AbortError') throw e; return null; }
  if (!st || st.platform !== 'win32') return null;
  if (t.folder !== null && t.failed) return { kind: 'failed', folder, st };
  if (t.folder !== null) return st.update && !(st.setup || []).length ? { kind: 'unbuilt', folder, st } : null;
  if (st.update && st.installer) return null;
  // A folder that already held a project (or lots of other things) before this turn: the new files were added to
  // something that was already there, so the agent decides about update.bat by itself (SHIP_RULE), no extra pass.
  const ws = String(workspace || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const base = folder === '.' ? '' : `${folder.toLowerCase()}/`;
  const top = new Set(made.map((f) => String(f).replace(/\\/g, '/').replace(/^\.\//, '')).map((f) => (ws && f.toLowerCase().startsWith(`${ws}/`) ? f.slice(ws.length + 1) : f))
    .map((f) => f.toLowerCase()).filter((f) => f.startsWith(base)).map((f) => f.slice(base.length).split('/')[0]));
  const older = (st.files || []).filter((f) => !top.has(String(f).toLowerCase()) && !SHIP_NOISE.test(f));
  if (older.length > top.size) return null; // most of the folder was there before this turn
  return { kind: 'missing', folder, st };
}
const shipWhere = (folder) => (folder === '.' ? 'the working folder' : `"${folder}"`);
// What the reply says when the agent still did not finish after its extra pass.
export const shipNote = (gap) => (gap.kind === 'unbuilt'
  ? `The setup file has not been built yet: double-click update.bat in ${shipWhere(gap.folder)} to build it.`
  : gap.kind === 'failed' ? `update.bat in ${shipWhere(gap.folder)} failed, so the setup file was not built. Its output above says why.`
    : `This app has no ${[!gap.st.update && 'update.bat', !gap.st.installer && 'installer'].filter(Boolean).join(' or ')} yet.`);
const SHIP_HINTS = {
  web: () => 'it is plain HTML, CSS and JavaScript: no update or build commands; launch "index.html"',
  node: (a) => `it has a package.json: package_app fills in npm install and npm update${a.build?.length ? ', and npm run build' : ''} by itself; launch ${a.launch ? `"${a.launch}"` : 'its main file'} (the PC that installs it needs Node.js)`,
  electron: () => 'it is an Electron app: build it into an .exe first (for example with @electron/packager, which is a download: ask the user first), then give package_app that build command, the packaged folder as output and the .exe as launch',
  python: (a) => `it is Python: launch ${a.launch ? `"${a.launch}"` : 'its main .py file'} (the PC that installs it needs Python), or bundle it into an .exe with PyInstaller first (a download: ask the user first)`,
  dotnet: () => 'it is .NET: build with "dotnet publish -c Release -r win-x64 --self-contained -o publish", then give package_app that command, output "publish" and the .exe as launch',
  go: () => 'it is Go: build with "go build -o <name>.exe", then files ["<name>.exe"] and that .exe as launch',
  rust: () => 'it is Rust: build with "cargo build --release", then files ["target/release/<name>.exe"] and that .exe as launch (not the whole target/release folder)',
};
// The extra pass: a look at the app folder (its listing first), and what is missing.
export function shipNudgeText(gap) {
  const { folder, st } = gap;
  // The exact command, with the full path: models told "run it in that folder" often run it somewhere else.
  const run = `& "${st.dir ? `${String(st.dir).replace(/[\\/]+$/, '')}\\update.bat` : 'update.bat'}" nopause`;
  let note;
  if (gap.kind === 'failed') {
    note = `Comedy Harness check: update.bat in ${shipWhere(folder)} failed (its output is above), so there is no new setup file. Read what went wrong and fix it. If it was not found, the command was run in the wrong folder: run exactly this with run_command, which works from any folder: ${run}\nIf update.bat itself failed, call package_app again with overwrite: true and real update and build commands (no comments or placeholders; leave update and build out when the app needs none), then run it again. Check that the setup .exe appeared.`;
  } else if (gap.kind === 'unbuilt') {
    note = `Comedy Harness check: package_app wrote update.bat in ${shipWhere(folder)}, but update.bat has not been run, so there is no setup file in its installer folder yet. Run exactly this with run_command now (it works from any folder; if it downloads packages, the user is asked first): ${run}\nThen check that the setup .exe appeared and finish with your summary. Do not tell the user about a setup file before it exists.`;
  } else {
    const missing = [!st.update && 'update.bat', !st.installer && 'installer'].filter(Boolean).join(' and no ');
    const hint = (SHIP_HINTS[st.app?.stack] || (() => 'give package_app the commands that update and build it, and what the shortcut should open'))(st.app || {});
    note = `Comedy Harness check: you built an app in ${shipWhere(folder)}, but it has no ${missing} yet. Every app made in Comedy Harness ships with update.bat (one double-click updates everything) and a setup installer. Call package_app now with name (the app's name), folder "${folder}", and launch (${hint})${st.update ? '. update.bat is already there: read it, and unless it really does every step, call package_app with overwrite: true' : ''}. Then run update.bat with run_command, exactly as package_app's result shows (with its full path), check that the setup .exe appeared in its installer folder, and finish with a short summary that tells the user about update.bat and the installer.`;
  }
  return `${(st.files || []).join('\n') || '(empty)'}\n\n${note}`;
}

// A page in the chat's folder at its preview address (Comedy Harness serves the folder: public/preview.js), or ''.
export function pageAt(base, workspace, file) {
  if (!base) return '';
  const ws = String(workspace || '').replace(/\\/g, '/').replace(/\/+$/, '');
  let rel = String(file || '').replace(/\\/g, '/');
  if (ws && rel.toLowerCase().startsWith(`${ws.toLowerCase()}/`)) rel = rel.slice(ws.length + 1);
  if (/^[A-Za-z]:\//.test(rel) || rel.startsWith('/') || rel.split('/').includes('..')) return ''; // not in the folder
  return `${base}${rel.replace(/^\.\//, '').split('/').map(encodeURIComponent).join('/')}`;
}
// Force tool mode and the check before "done" (public/steer.js): prose while the task is pending, an announced step
// not taken, an apology after an error, "done" right after a failure, open todo items, a renamed function still used
// under its old name, changed code that was never run, slow spots, and web files nobody looked at each get a nudge.
// st: the turn's counters (kept by the loop). Returns the nudge, or null.
export const steerDue = (c, st) => isJob(c.mode) && !c.automation && c.canTools && c.tools.includes('run_command')
  && !c.light && !c.quiet && !c.final && (st.nudges || 0) < 6;
export async function steerCheck(c, log, reply, st, { workCheck, pageAddress = () => '', open = [] } = {}) {
  const calls = turnCalls(log);
  const last = calls.at(-1);
  const lastFailed = !!last && stepFailed(last.content, last.ok);
  st.nudges ||= 0; st.stalls ||= 0;
  if (st.stalls < 3) {
    const why = stallReason(reply.content, { lastFailed, open, steps: calls.length, names: c.tools, echoed: !!reply.echoed });
    if (why) { st.stalls++; st.nudges++; return why === 'todo' ? NUDGE.todo(open) : NUDGE[why]; }
  }
  // Changed code is checked before the turn ends: leftovers of a rename, then a run of the project's check.
  const writes = calls.filter((x) => EDIT_TOOLS.includes(x.name) && !stepFailed(x.content, x.ok));
  if (!writes.length) return null;
  const lastWrite = calls.lastIndexOf(writes.at(-1));
  const files = [...new Set(writes.map((x) => x.args.path).filter(Boolean))];
  // Web files changed and nothing looked at them since (LIVE_CHECK_RULE): one nudge a turn to open the page, after
  // the run check has had its say.
  const look = () => {
    const ui = files.filter((f) => UI_FILE.test(f));
    if (!ui.length || st.lookNudged || calls.slice(lastWrite + 1).some((x) => LOOK_TOOLS.has(x.name))) return null;
    st.lookNudged = true; st.nudges++;
    const page = ui.find((f) => /\.html?$/i.test(f));
    return NUDGE.look(ui, page ? pageAddress(page) : '');
  };
  if ((st.verifyNudges || 0) >= 2) return look();
  if (st.checkedAt !== undefined && lastWrite <= st.checkedAt) return look(); // nothing new since the last check
  st.checkedAt = lastWrite;
  const ranAfter = calls.slice(lastWrite + 1).filter((x) => x.name === 'run_command' || x.name === 'manage_task');
  let r = null;
  try { r = await workCheck(files, writes.flatMap(renamesOf)); } catch (e) { if (e?.name === 'AbortError') throw e; return null; }
  if (r?.leftovers?.length) { st.verifyNudges = (st.verifyNudges || 0) + 1; st.nudges++; return NUDGE.leftover(r.leftovers[0]); }
  if (r?.verify && !ranAfter.length) { st.verifyNudges = (st.verifyNudges || 0) + 1; st.nudges++; return NUDGE.verify(files.length ? files : ['files'], r.verify); }
  // Slow spots (lib/perflint.js): one nudge a turn, with the lines and what to do instead.
  if (r?.slow?.length && !st.perfNudged) { st.perfNudged = true; st.nudges++; return NUDGE.slow(r.slow); }
  return look();
}

// Big Brain's bug sweep (public/plugins/bigbrain.js): a small model, or one thinking at Off or Low, gets one focused
// question about other bugs in the code it read, once a job that changed code is done and working (its last run after
// the change did not fail). The files: the code it changed and read this turn.
export function sweepDue(c, log) {
  if (!isJob(c.mode) || c.helper || c.automation || c.light || c.quiet || !c.canTools) return false;
  if (!c.tools.includes('edit_file') || !c.weak) return false;
  const calls = turnCalls(log);
  const writes = calls.filter((x) => CODE_WRITES.includes(x.name) && APP_FILE.test(String(x.args.path || '')) && !stepFailed(x.content, x.ok));
  if (!writes.length) return false;
  const runs = calls.slice(calls.lastIndexOf(writes.at(-1)) + 1).filter((x) => x.name === 'run_command');
  return !runs.length || !stepFailed(runs.at(-1).content, runs.at(-1).ok);
}
export function sweepFiles(log) {
  const calls = turnCalls(log).filter((x) => !stepFailed(x.content, x.ok));
  const paths = calls.filter((x) => CODE_WRITES.includes(x.name) || x.name === 'read_file').map((x) => String(x.args.path || '')).filter((p) => APP_FILE.test(p));
  return [...new Set(paths)];
}

// Teamwork (always on): before the agent calls it done, a reviewer helper checks the files it changed this turn (reads
// them, runs them) and the agent fixes what it reports. Pictures and sounds alone: nothing for a code review to read.
export const reviewDue = (c, log) => isJob(c.mode) && !c.helper && !c.automation && c.canTools && changedFiles(log).some((f) => !MEDIA_FILE.test(f));
export const reviewTask = ({ workspace, asked, files, preview = '' }) => `Review the work another agent just did in ${workspace}.
The user asked: ${String(asked || '').slice(0, 1500)}
Files it created or changed: ${files.join(', ')}

1. Read each of those files with read_file. Look for bugs, missing pieces, and anything that would stop it from running or from doing what the user asked. Also look for other bugs in those files, even ones the user did not ask about (code that does not do what its comment or name says, a typo, a crash waiting to happen), and mark each of those "(outside the task)".
2. If it can be run (a script, tests, a server), run it with run_command and look at what happens. A server is moved to the background and you get its address: open it with web_fetch, then stop it with manage_task kill. If the agent already left a server running (manage_task list), open its address instead of starting a second copy.${preview ? ` A plain web page needs no server: open ${preview}index.html (Comedy Harness serves the folder).` : ''}
3. Check it is fast and light, as you check it works: work repeated on every frame, keystroke or loop pass that could be done once (element look-ups, new images or sounds, added listeners), animation on setInterval instead of requestAnimationFrame, busy-wait loops or synchronous requests, a game loop with no frame cap, needless nested loops over big lists, huge images. Mark each "(speed)".
4. Do not change any files.
Reply with LGTM on the first line only if it runs, does what was asked, is not needlessly slow, and you found no other bug. Otherwise reply with a short numbered list of concrete problems: the file, what is wrong, and how to fix it.`;
// The reviewer's answer: { problems, text } (text: what the agent gets as the review's result).
export function reviewVerdict(r, names = []) {
  const out = String(r?.output ?? '');
  const good = !!r?.ok && /^\W*(lgtm|looks good|all good|no (problems|issues))/i.test(out.trim());
  // Still only narration after its nudges ("I will first list the files…"): no verdict, so no problems to fix.
  const unfinished = !!r?.ok && !good && stallReason(out, { names }) === 'intent';
  const text = good || !r?.ok ? out
    : unfinished ? `The reviewer did not finish its review (it only described its next step), so it reported no problems.\n(Its last note: ${out.slice(0, 400)})`
      : `A reviewer checked your changes and found these problems:\n${out}\n\nFix them, check the result again, then give your final summary.`;
  return { problems: !!r?.ok && !good && !unfinished, good, text };
}

// When the nudges ran out and the changed code is still broken (a rename left behind, the last run failed, never
// run), the reply ends with a plain note instead of standing as "done". Once a turn.
export async function unfinishedCheck(c, log, st, workCheck) {
  if (st.finalChecked || !isJob(c.mode) || c.automation) return '';
  st.finalChecked = true;
  const calls = turnCalls(log);
  const writes = calls.filter((x) => EDIT_TOOLS.includes(x.name) && !stepFailed(x.content, x.ok));
  if (!writes.length) return '';
  const lastWrite = calls.lastIndexOf(writes.at(-1));
  const runs = calls.slice(lastWrite + 1).filter((x) => x.name === 'run_command');
  let r = null;
  try { r = await workCheck([...new Set(writes.map((x) => x.args.path).filter(Boolean))], writes.flatMap(renamesOf)); } catch (e) { if (e?.name === 'AbortError') throw e; return ''; }
  return unfinishedNote({ leftovers: r?.leftovers || [], lastRunFailed: runs.length > 0 && stepFailed(runs.at(-1).content, runs.at(-1).ok), unverified: !runs.length ? r?.verify || '' : '' });
}
// An empty answer (some local models stop like this, often right after a tool call failed) says so.
export const emptyAnswerNote = (log) => `*No answer: the model stopped without replying${log.length && log.at(-1).ok === false ? ', right after a tool call failed (see above)' : ''}. Send "continue" to let it go on, or try another model.*`;
// The report (public/report.js): a job that changed files or ran commands ends with what was changed, added and run.
// The reply's text with what it lacks: the old copies it left out, then the report from the tool log when it wrote
// none, or the changed files its own report forgot.
export function withReport(text, facts) {
  let out = String(text || '');
  const copies = missingCopies(out, facts); // "A copy of the old file is at …" (lib/oldcopies.js), always
  if (copies.length) out = `${out.trimEnd()}\n\n${copies.join('\n')}`;
  if (!hasReport(out)) {
    const rep = reportText(facts);
    return rep ? `${out ? `${out}\n\n` : ''}${rep}` : out;
  }
  const missing = missingFromReport(out, facts);
  return missing.length ? `${out}\n\n*Also changed this turn (from the tool log): ${missing.map((p) => `\`${p}\``).join(', ')}*` : out;
}
export const stopHookNote = (reason) => `SYSTEM: The user's Stop hook says the work is not finished: ${reason}\nKeep working on it, then give your final summary.`;
export const hooksNote = (context) => `[Note from the user's hooks:\n${context.join('\n\n')}]`;

// ---- running a reply's tool calls
// Loop interception for every agent (main and helpers), before a call runs:
// - a call that could not be repaired answers with its error;
// - an identical call that already failed in this turn is not run again (the SYSTEM note says why), OpenCode's
//   doom-loop guard; retrying after changing something, like the tests again after a fix, is a different call;
// - the same attempt in other words (same old_string in the same file, same command) that failed twice is stopped;
// - after three failures in a row, the next result says to stop guessing and inspect first;
// - the same successful call again gets a reminder, and a read-only one is not run a third time (DeepSeek Harness).
// holder: any object that lives for the turn (it keeps failed, attempts, failStreak). exec() runs the call and
// returns { ok, output, ... }.
export const GUARD_CLEARS = new Set([...WRITE_TOOLS, 'run_command', 'manage_task', 'delegate_task']);
export async function guardedRun(holder, tc, exec, { readOnly = false } = {}) {
  if (tc.error) return noteFailure(holder, tc, { ok: false, output: tc.error });
  const key = callKey(tc);
  holder.failed ||= new Map(); holder.attempts ||= new Map();
  if (holder.failed.has(key)) return noteFailure(holder, tc, { ok: false, output: repeatNote(holder.failed.get(key)) }, true);
  const fk = failKey(tc);
  const tries = fk ? holder.attempts.get(fk) : null;
  if (tries && tries.count >= 2) return noteFailure(holder, tc, { ok: false, output: sameAttemptNote(tc, tries.count, tries.output) }, true);
  const again = repeatSeen(holder, key, readOnly);
  if (again?.skip) return { ok: true, output: again.note };
  const r = await exec();
  const bad = r.ok === false || (tc.name === 'run_command' && stepFailed(r.output));
  if (bad) {
    if (!r.denied) holder.failed.set(key, String(r.output || ''));
    else holder.failed.set(key, 'Denied by user.'); // the same call again is not asked again
    if (fk && !r.denied) holder.attempts.set(fk, { count: (tries?.count || 0) + 1, output: String(r.output || '') });
  } else if (GUARD_CLEARS.has(tc.name)) {
    // Something changed (a file, the installed packages...): earlier failures may work now, so running the tests
    // again after a fix is never blocked.
    holder.failed.clear(); holder.attempts.clear();
  } else if (fk) holder.attempts.delete(fk);
  if (again?.note && r.ok !== false) r.output = `${again.note}\n\n${r.output}`;
  return noteFailure(holder, tc, r, false, bad);
}
function noteFailure(holder, tc, r, intercepted = false, bad = r.ok === false) {
  holder.lastFail = bad ? { key: callKey(tc), output: String(r.output || '') } : null;
  holder.failStreak = bad ? (holder.failStreak || 0) + 1 : 0;
  if (holder.failStreak === 3 && !intercepted) r.output = `${r.output}\n\n${failStreakNote(3)}`;
  return r;
}
// One reply's calls in groups: helpers handed out together work at the same time (teamwork), and so do reads in a
// row that need no OK (up to 6). Everything else runs alone, in order.
export function callGroup(calls, i, parallelSafe) {
  const group = [calls[i]];
  if (calls[i].name === 'delegate_task') while (calls[i + group.length]?.name === 'delegate_task') group.push(calls[i + group.length]);
  else if (parallelSafe(calls[i])) while (group.length < 6 && calls[i + group.length] && parallelSafe(calls[i + group.length])) group.push(calls[i + group.length]);
  return group;
}
// Short-circuit: once the user denies a call, or a call ends the turn, the rest of the reply is not run; a change to
// a file whose earlier change in this reply failed is not run either. Each still gets a result.
export const PATH_WRITES = new Set(['write_file', 'edit_file', 'multi_edit']);
export const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
export const SKIP = {
  failedPath: (p) => `Not run: the change to ${p} just before this one, in the same reply, failed, so this one was written for a file that is not what you expected. Read ${p} again, then make the changes again.`,
  stopped: (name) => `Not run: ${name} ended this turn before this call.`,
  denied: (name) => `Not run: the user denied ${name} earlier in this reply, so the rest of it was skipped. Ask the user what they would like, or try another way.`,
};

// ---- the model call
// A rate limit or a busy provider is waited out (Retry-After, or 5 s doubling up to 2 minutes a wait, 15 minutes in
// all); context-length overflow runs one compaction and retries; a network outage waits for the network
// (public/netretry.js); any other failure before the reply started tries the next fallback model.
export const isBusyError = (e) => e?.status === 429 || e?.status === 529 || e?.status === 503 || /\b(429|529|503)\b|rate.?limit|too many requests|overloaded|quota.*(exceeded|reached)/i.test(String(e?.message || ''));
export const busyWait = (e, tries) => Math.min(Math.max(e?.retryAfter || 5000 * 2 ** Math.min(tries, 5), 1000), 120000);
export const BUSY_BUDGET_MS = 15 * 60000;
