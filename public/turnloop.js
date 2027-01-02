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
import { onlyClock } from './clocknote.js';
import { NOT_DONE, cantBeDone, onlySaid } from './onlysaid.js';
import { failed as stepFailed, stallReason, NUDGE, unfinishedNote, renamesIn, UI_FILE, LOOK_TOOLS, asksUser } from './steer.js';
import { callKey, failKey, ownToolAsked, repeatNote, repeatSeen, sameAttemptNote, failStreakNote, wordsNeedTool } from './toolrepair.js';
import { HEAVY_TURN, smallTalk } from './datenote.js';
import { dropFalseCopies, hasFacts, hasReport, reportFacts, reportText, missingFromReport, missingCopies } from './report.js';
import { plainReplies } from './emptyreport.js';
import { fillLinks } from './linkslots.js';
import { testCounts } from './checks.js';
import { asksForUi, hasUi } from './genui.js';
import { BUILD_APP_RE, NO_SHIP_RE, CODE_IN_CHAT_RE, CLAIMS_BUILT_RE } from './textrules.js';
import { buildRequest as asksToBuild } from './projects.js';
import { asksOwnTool } from './owntools.js';
import { intentText } from './plugins/intents.js';
import { missingExact } from './extraresponse.js';
import { cleanEcho, ECHO_RE } from './steer.js';
import { isCopy, resultsText, searchList, worthRewriting } from './searchwords.js';
import { askedMeanwhile } from './steering.js';
import { cleanLeaks, joinBytesIn, splitThink } from './leaks.js';
import { asksFact, needsFacts, needsContextSubject, sumOnly, unsupportedNames } from './textrules.js';
import { checkReply, fixReply, tidyReply, bugSweepNote } from './plugins/index.js';
import { knowledgeGap, lookupEmpty } from './lookup.js';
import { createNetRetry, resumeMessages, joinResumed } from './netretry.js';
import { isContextOverflowError, isTruncatedResponse } from './context.js';
import { heartbeatDue, heartbeatAfter, heartbeatAsked, heartbeatSlept, HEARTBEAT_NOTE, HEARTBEAT_ONWARD } from './turnend.js';
import { checksResult, injectionSigns, dataNote } from './safety.js';
import { prFollowUp } from './prflow.js';
import { ciNext, isCiWait } from './ciresult.js';
import { factQuery, recallTerms, RECALL_HINT } from './textrules.js';
import { asksAboutMemory } from './memorykinds.js';
import { exactFacts } from './plugins/index.js';
import { callFiles, changedByCall, onlyReads } from './filetools.js';
import { reflectNote, logEvents, refusedSinceChange, FORCED_FINAL_NOTE, STUCK_AFTER, STUCK_FINAL_NOTE, REACT_FINAL_FORM, finalFacts, fileOutcome } from './react.js';

export const JOB_MODES = ['agent', 'goal', 'boost'];
export const isJob = (mode) => JOB_MODES.includes(mode);
export const WRITE_TOOLS = ['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'package_app', 'create_image', 'create_sound', 'create_video', 'create_3d', 'move_file', 'copy_file', 'delete_file', 'rename_symbol', 'edit_document', 'create_pdf', 'edit_image', 'edit_media'];
// (not zip_files and download_file: what is unpacked or downloaded isn't the AI's own work, and a second AI had looked through it)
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
export const appRequest = (text) => !!text && text.length < 4000 && !asksForUi(text) && !asksOwnTool(text) && (BUILD_APP_RE.test(text) || buildsInOtherWords(text)); // ("a calculator right here in the chat" is a ui block, not an app)
export const shipRequest = (text) => appRequest(text) && !NO_SHIP_RE.test(text);

// A test the user asked for (roadmap item 83, small models finish the job): "add a test for X", "with tests",
// "test it", "unit tests", "run the tests". A question about a test ("what does this test do?") is not one, nor
// "no tests" / "without tests" / "don't write tests". intentText reads the verb in other languages, as appRequest does.
const TEST_ASKED_RE = /\b(?:write|add|create|make|include|build|generate|need|want)\s+(?:[\w'-]+\s+){0,3}tests?\b|\bwith\s+(?:[\w'-]+\s+){0,2}tests?\b|\b(?:and|plus|including|then|also)\s+(?:[\w'-]+\s+){0,2}tests?\b|\btests?\s+(?:for|of|covering)\b|\bunit\s+tests?\b|\btest\s+coverage\b|\btest\s+(?:it|this|that|them|everything)\b|\btest\s+(?:the|my|our)\s+\w+|\brun\s+(?:the\s+|all\s+(?:the\s+)?)?tests?\b/i;
const NO_TESTS_RE = /\b(?:no|without|skip|avoid|never)\s+(?:[\w'-]+\s+){0,2}tests?\b|\bdon'?t\s+(?:[\w'-]+\s+){0,3}tests?\b|\bdo\s+not\s+(?:[\w'-]+\s+){0,3}tests?\b|\btests?\s+(?:are\s+)?(?:not\s+needed|optional|unnecessary)\b/i;
export function testAsked(text) {
  const t = String(text || '');
  if (!t || t.length >= 4000) return false;
  const said = intentText(t);
  return TEST_ASKED_RE.test(said) && !NO_TESTS_RE.test(said);
}
// What the test is for, when the request names it ("a test for the parser"): the words after for/of, or after
// "test the". '' when it does not (or names only a pronoun).
const TEST_OF_RE = /\btests?\s+(?:for|of|covering)\s+([^\n.,;!?]{2,60})/i;
const TEST_THE_RE = /\btest\s+(?:the|my|our)\s+([^\n.,;!?]{2,60})/i;
export function testOf(text) {
  const said = intentText(String(text || ''));
  const m = TEST_OF_RE.exec(said) || TEST_THE_RE.exec(said);
  const of = m ? m[1].trim().replace(/\s+/g, ' ').replace(/\s+(?:please|thanks|thank you)$/i, '').slice(0, 60) : '';
  return /^(?:it|this|that|them|everything|anything|something|us|me|you)$/i.test(of) ? '' : of;
}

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
// A file that is a test (or holds tests): foo.test.js, foo.spec.ts, test_foo.py, foo_test.go, tests/, __tests__/,
// FooTest.java, FooTests.cs, foo_spec.rb, tests.py.
export const TEST_FILE_RE = /(?:^|[\\/])(?:tests?|__tests__|specs?)(?:[\\/]|$)|(?:^|[\\/])tests?\.py$|\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|[\\/])test_[^\\/]+\.py$|_test\.(?:py|go|rb)$|_spec\.rb$|Tests?\.(?:java|kt|cs|scala)$/i;
// A command that runs tests: a runner (npm test, pytest, node --test, cargo test…), as one command or in a line.
export const TEST_RUN_RE = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\b(?:pytest|py\.test|rspec|phpunit|jest|vitest|mocha|ctest)\b|\bnode\s+--test\b|\b(?:cargo|go|dotnet|mvnw?|gradlew?|make|mix|deno|composer)\s+test\b|\bpython[3]?\s+-m\s+(?:pytest|unittest)\b|\bmanage\.py\s+test\b/i;
// A test written or run this turn: a test file changed, or a command that runs tests (a runner, a test file named
// in it, or output with test counts). A helper's write counts too (the lead can hand the tests out).
export function testDone(log) {
  const testFile = (p) => TEST_FILE_RE.test(String(p || '').replace(/\\/g, '/'));
  for (const c of turnCalls(log)) {
    if (stepFailed(c.content, c.ok)) continue;
    if (EDIT_TOOLS.includes(c.name) && testFile(c.args?.path)) return true;
    if (c.name === 'apply_patch') for (const m of String(c.args?.patch || '').matchAll(/^\*\*\* (?:Add|Update) File: *(.+)$/gm)) if (testFile(m[1])) return true;
    if (c.name === 'run_command' || c.name === 'manage_task') {
      const cmd = String(c.args?.command || '');
      if (cmd && (TEST_RUN_RE.test(cmd) || testFile(cmd) || testCounts(c.content))) return true;
    }
    if (!c.isolated) for (const x of c.sub || []) if (x.done && x.ok !== false && EDIT_TOOLS.includes(x.name) && testFile(x.args?.path)) return true;
  }
  return false;
}
// Every file this turn changed: edits, packages, pictures, sounds, videos, and what its helpers wrote.
export function changedFiles(log) {
  const files = new Set();
  for (const c of log) {
    if (c.media?.length && !c.pending) for (const f of c.media) files.add(String(f));
    else if (onlyReads(c.name, c.args)) continue; // (a list of what is in a document, info about a video)
    else if (WRITE_TOOLS.includes(c.name) && callFiles(c.name, c.args)?.write.length && answered(c)) for (const f of callFiles(c.name, c.args).write) files.add(f);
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
    if (c.name === 'copy_file' && answered(c)) files.push(...changedByCall(c.name, c.args).map((x) => x.path));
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
  && !hasUi(reply.content) && (CODE_IN_CHAT_RE.test(reply.content || '') || CLAIMS_BUILT_RE.test(reply.content || ''));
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
// A message sent while the turn worked, with a task list that was open then and not written since (runTurnLoop's t.also).
export const addedDue = (c, log, t) => !!t.also?.listed && isJob(c.mode) && c.canTools && c.tools.includes('todo_write') && !log.slice(t.also.at).some((x) => x.name === 'todo_write' && x.ok !== false);
// Force tool mode and the check before "done" (public/steer.js): prose while the task is pending, an announced step
// not taken, an apology after an error, "done" right after a failure, open todo items, a renamed function still used
// under its old name, changed code that was never run, slow spots, and web files nobody looked at each get a nudge.
// st: the turn's counters (kept by the loop). Returns the nudge, or null.
export const steerDue = (c, st) => isJob(c.mode) && !c.automation && c.canTools && c.tools.includes('run_command')
  && !c.light && !c.quiet && !c.final && (st.nudges || 0) < 6;
// "hello", answered with "I should just wait for you": that is talk, no step a model forgot to take. It got the note "You described the
// next step but did not take it" and answered that one in the chat, too (2027-01-01). An answer that says it will look something up is
// still sent back, also to a plain question.
const LOOKS_UP = /\b(?:look(?:ing)?|search(?:ing)?|check(?:ing)?|find(?:ing)?|google|browse)\b/i;
export function justTalk(asked, said = '') {
  const t = String(asked || ''); if (smallTalk(t)) return true;
  return t.length <= 240 && !LOOKS_UP.test(String(said).slice(-500)) && ![t, intentText(t)].some((x) => HEAVY_TURN.test(x)) && !wordsNeedTool(t, intentText(t));
}
// What only works something out for the answer. When such a call fails and the answer is there all the same, nothing is left to do: qwen3.5:4b counted
// four words right, its sum "a + o + e + i = 4" had failed, and it was told three times to go on, so the same answer stood there four times (2027-01-02).
const WORKS_OUT = new Set(['calculate', 'calculate_with_code', 'count_and_sort', 'roll_dice', 'flip_coin', 'ask_user']); // (ask_user: nobody answered)
// A step of the task list that is the answer itself: "Present final result to user". (qwen3.5:4b gave the result, heard that this step is open, and gave it again.)
const TELLS = /^\W*(?:present|show|tell|report|give|share|deliver|provide|summari[sz]e|explain|answer|display|inform|respond|reply|pr[äa]sentier\p{L}*|zeig\p{L}*|bericht\p{L}*|antwort\p{L}*|erkl[äa]r\p{L}*|present(?:ar|er)|mostrar|informar|resumir|explicar|responder|montrer|pr[ée]senter|r[ée]sumer|expliquer|r[ée]pondre|sajikan|tampilkan|beri ?tahu|laporkan|jelaskan|jawab|apresentar|relatar|представ\p{L}*|показ\p{L}*|сообщ\p{L}*|ответ\p{L}*|объясн\p{L}*)(?!\p{L})|(?:結果|答え).{0,8}(?:伝え|報告|提示|見せ|まとめ)|(?:결과|답).{0,8}(?:알려|보여|보고|설명)|(?:展示|告诉|报告|汇报|说明).{0,8}(?:结果|用户|答案)/iu; const inFile = /[\w-]+\.[a-z]\w{1,4}\b|\b(?:file|folder|commit|pull request|branch)\b/i;
const saidWords = (t) => new Set(String(t || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []); const sameAnswer = (a, b) => { const x = saidWords(a); const y = saidWords(b); let both = 0; for (const w of x) if (y.has(w)) both++; return both >= 3 && both / Math.min(x.size, y.size) >= 0.8; };
export async function steerCheck(c, log, reply, st, { workCheck, pageAddress = () => '', open = [] } = {}) {
  const calls = turnCalls(log); if (String(reply.content || '').trim().length > 30) open = open.filter((t) => { const s = typeof t === 'string' ? t : t?.content || ''; return !TELLS.test(s) || inFile.test(s); });
  if (!calls.length && !open.length && !reply.echoed && justTalk(c.asked, reply.content)) return null;
  const last = calls.at(-1);
  // The user said no: that is no mistake to try again. What the model says to it is the answer. (It was told up to three times to "call the
  // next tool", and answered that in the chat, 2027-01-01.)
  if (deniedEnd(log) && !calls.some((x) => EDIT_TOOLS.includes(x.name) && !stepFailed(x.content, x.ok))) return null;
  const lastFailed = !!last && stepFailed(last.content, last.ok) && !deniedEnd(log) && !(WORKS_OUT.has(last.name) && String(reply.content || '').trim().length > 20);
  st.nudges ||= 0; st.stalls ||= 0;
  // (a model that hasn't called one tool in this turn hears it once: after the second time it only argued with the note, in the chat)
  if (st.stalls < (calls.length ? 3 : 1)) {
    const why = stallReason(reply.content, { lastFailed, open, steps: calls.length, names: c.tools, echoed: !!reply.echoed });
    if (why === 'prose') { if (st.prose && sameAnswer(st.prose, reply.content)) return null; st.prose = reply.content; } // (the same answer again: that is its answer)
    if (why) { st.stalls++; st.nudges++; return why === 'todo' ? NUDGE.todo(open) : NUDGE[why]; }
  }
  // Changed code is checked before the turn ends: leftovers of a rename, then a run of the project's check.
  const writes = calls.filter((x) => EDIT_TOOLS.includes(x.name) && !stepFailed(x.content, x.ok));
  if (!writes.length) return null;
  const lastWrite = calls.lastIndexOf(writes.at(-1));
  const files = [...new Set(writes.map((x) => x.args.path).filter(Boolean))];
  // Web files changed and nothing looked at them since (LIVE_CHECK_RULE): one nudge a turn to open the page, after
  // the run check has had its say.
  const look = async () => {
    const ui = files.filter((f) => UI_FILE.test(f));
    if (!ui.length || st.lookNudged || calls.slice(lastWrite + 1).some((x) => LOOK_TOOLS.has(x.name))) return null;
    st.lookNudged = true; st.nudges++;
    const page = ui.find((f) => /\.html?$/i.test(f));
    return NUDGE.look(ui, page ? await pageAddress(page) : '');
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
// The same for a file that a tool hands over finished, and for one that was only moved: a small model as the reviewer said "no script was written to
// convert it" about a PDF that was there, and the agent began to install packages (2027-01-02).
const HANDS_OVER = new Set(['edit_image', 'create_pdf', 'edit_media', 'make_qr', 'edit_document', 'create_image', 'create_sound', 'create_video', 'create_3d', 'create_document', 'create_spreadsheet', 'create_presentation', 'zip_files', 'download_file']); const NO_CODE = /\.(?:pdf|docx?|xlsx?|pptx?|od[tsp]|rtf|csv|zip|7z|rar|gz|tar|epub|heic|avif|bmp|tiff?|svg|mov|mkv|m4a|flac)$/i; const MOVES = new Set(['move_file', 'copy_file', 'delete_file']);
const toReview = (log) => changedFiles(log.filter((x) => !HANDS_OVER.has(x.name))).filter((f) => !MEDIA_FILE.test(f) && !NO_CODE.test(f)); const wrote = (log) => turnCalls(log).some((x) => !MOVES.has(x.name) && !HANDS_OVER.has(x.name) && WRITE_TOOLS.includes(x.name) && !stepFailed(x.content, x.ok)) || log.some((x) => (x.sub || []).some((y) => WRITE_TOOLS.includes(y.name) && !MOVES.has(y.name) && !HANDS_OVER.has(y.name)));
export const reviewDue = (c, log) => isJob(c.mode) && !c.helper && !c.automation && c.canTools && wrote(log) && toReview(log).length > 0;
export const reviewTask = ({ workspace, asked, files, preview = '' }) => `Review the work another agent just did in ${workspace}.
The user asked: ${String(asked || '').slice(0, 1500)}
Files it created or changed: ${files.join(', ')}

1. Read each of those files with read_file (the number in front of each line is its line number, and is not in the file). Look for bugs, missing pieces, and anything that would stop it from running or from doing what the user asked. Also look for other bugs in those files, even ones the user did not ask about (code that does not do what its comment or name says, a typo, a crash waiting to happen), and mark each of those "(outside the task)".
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

// What is still broken after the changes, as the note the reply ends with and the instruction that names it: a
// rename left behind, a last run that failed, changes that were never run. null when nothing is missing. Shared by
// unfinishedCheck (the forced last answer) and finishGap (the send-back before "done", roadmap item 83).
async function unfinishedGaps(c, log, workCheck) {
  const calls = turnCalls(log);
  const writes = calls.filter((x) => EDIT_TOOLS.includes(x.name) && !stepFailed(x.content, x.ok));
  if (!writes.length) return null;
  const lastWrite = calls.lastIndexOf(writes.at(-1));
  const runs = calls.slice(lastWrite + 1).filter((x) => x.name === 'run_command');
  let r = null;
  try { r = await workCheck([...new Set(writes.map((x) => x.args.path).filter(Boolean))], writes.flatMap(renamesOf)); } catch (e) { if (e?.name === 'AbortError') throw e; return null; }
  const leftovers = r?.leftovers || [];
  const lastRunFailed = runs.length > 0 && stepFailed(runs.at(-1).content, runs.at(-1).ok);
  const unverified = !runs.length ? r?.verify || '' : '';
  const note = unfinishedNote({ leftovers, lastRunFailed, unverified });
  if (!note) return null;
  const files = [...new Set(writes.map((x) => x.args.path).filter(Boolean))];
  const nudge = leftovers.length ? NUDGE.leftover(leftovers[0]) : lastRunFailed ? NUDGE.falseDone : NUDGE.verify(files.length ? files : ['files'], unverified);
  const what = leftovers.length ? 'sent back once: the rename was left behind' : lastRunFailed ? 'sent back once: the last run failed' : 'sent back once: the changes were never run';
  return { note, nudge, what };
}
// When the nudges ran out and the changed code is still broken (a rename left behind, the last run failed, never
// run), the reply ends with a plain note instead of standing as "done". Once a turn.
export async function unfinishedCheck(c, log, st, workCheck) {
  if (st.finalChecked || !isJob(c.mode) || c.automation) return '';
  st.finalChecked = true;
  return (await unfinishedGaps(c, log, workCheck))?.note || '';
}
// The turn ended on a denied approval: the last call the user said no to (or one skipped because of it).
const deniedEnd = (log) => { const last = turnCalls(log).at(-1); return !!last && (last.denied || DENIED_RE.test(String(last.content || ''))); };
// Roadmap item 83, small models finish the job: a reply that would end the turn with something the user asked for
// missing (a test never written or run, or the gaps unfinishedCheck names) gets one send-back with that part as
// its next instruction; the second time the turn ends with the note, as before. null when nothing is missing.
export async function finishGap(c, log, workCheck) {
  if (!isJob(c.mode) || c.automation || !c.canTools) return null;
  const asked = String(c.asked || '');
  if (testAsked(asked) && !testDone(log)) {
    const of = testOf(asked);
    return {
      nudge: `SYSTEM: You were asked for ${of ? `a test of ${of}` : 'a test'} and none was written or run. Write it now, run it with run_command, fix what fails, then report.`,
      note: 'Not finished: the test you asked for wasn’t written or run.',
      what: 'sent back once: the test is missing',
    };
  }
  return unfinishedGaps(c, log, workCheck);
}
// An empty answer (some local models stop like this, often right after a tool call failed) says so.
export const emptyAnswerNote = (log) => `*No answer: the model stopped without replying${log.length && log.at(-1).ok === false ? ', right after a tool call failed (see above)' : ''}. Send “continue” to let it go on, or try another model.*`;
// The report (public/report.js): a job that changed files or ran commands ends with what was changed, added and run.
// The reply's text with what it lacks: the old copies it left out, then the report from the tool log when it wrote
// none, or the changed files its own report forgot.
export function withReport(text, facts) {
  let out = String(text || '');
  const copies = missingCopies(out, facts); // "A copy of the old file is at …" (lib/oldcopies.js), always
  if (copies.length) out = `${out.trimEnd()}\n\n${copies.join('\n')}`;
  if (!hasReport(out, facts)) {
    const rep = reportText(facts);
    return rep ? `${out ? `${out}\n\n` : ''}${rep}` : out;
  }
  const missing = missingFromReport(out, facts);
  return missing.length ? `${out}\n\n*Also changed this turn (from the tool log): ${missing.map((p) => `\`${p}\``).join(', ')}*` : out;
}
const ASKS_REPORT = /report|summar|recap|changelog|what (?:did|have) you|laporan|ringkas|bericht|zusammenfass|informe|resum|rapport|relat[óo]rio|отч[её]т|レポート|報告|보고|요약|报告|总结/i; // (then it is the answer)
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
// (a new branch name, the user's answer and an undo unlock what was refused before: a push, a commit without tests)
// (and a page that was opened, clicked or waited for: what failed on it before may work now. gemma4:e4b opened its website, and the look at it was
// refused four times as "the identical command" that had failed while no page was open: 2027-01-02)
const VIEWS = new Set(['web_interact', 'user_browser', 'computer']); const ONLY_LOOKS = /^(?:snapshot|find|screenshot|zoom|extract|links|inspect|console|network|tabs|text|read|cursor_position|list_windows|windows)$/;
export const GUARD_CLEARS = new Set([...WRITE_TOOLS, 'run_command', 'manage_task', 'delegate_task', 'rename_branch', 'ask_user', 'undo_changes']);
// Only the connection was bad: a page that timed out, a server that was busy. The same call may work a moment later, so it isn't the mistake the
// rule below is for ("You called the identical command … It was not run again", after one slow website: 2026-12-30). Twice at most. A command that
// ran into its own time limit is none of these: it would take as long again.
const HICCUP = /\b(?:ETIMEDOUT|ECONNRESET|EAI_AGAIN|ENETUNREACH|EPIPE|socket hang up|fetch failed|network (?:error|timeout)|the connection was cut|temporarily unavailable|no internet)\b|\bHTTP (?:408|425|429|500|502|503|504|52\d)\b/i; const TOO_LATE = /\btimed? ?out\b|\btook (?:longer|too long)\b/i;
export const wasHiccup = (tc, output) => HICCUP.test(String(output || '')) || (tc.name !== 'run_command' && TOO_LATE.test(String(output || '')));
export async function guardedRun(holder, tc, exec, { readOnly = false } = {}) {
  if (tc.error) return noteFailure(holder, tc, { ok: false, output: tc.error });
  // sleep_timer is called again and again with the same arguments while a task runs: that is its normal wait loop,
  // not a doom loop, so the repeat guards (same call twice, failed attempts, the DeepSeek reminder) skip it. So is
  // waiting for CI again after a fix or a rerun.
  if (tc.name === 'sleep_timer' || isCiWait(tc)) return noteFailure(holder, tc, await exec(), false);
  const key = callKey(tc);
  holder.failed ||= new Map(); holder.attempts ||= new Map();
  if (holder.failed.has(key)) return noteFailure(holder, tc, { ok: false, output: repeatNote(holder.failed.get(key)), ours: true }, true);
  const fk = failKey(tc);
  const tries = fk ? holder.attempts.get(fk) : null;
  if (tries && tries.count >= 2) return noteFailure(holder, tc, { ok: false, output: sameAttemptNote(tc, tries.count, tries.output), ours: true }, true);
  const again = repeatSeen(holder, key, readOnly && tc.name !== 'read_tasks'); // (a task that still runs has printed more by the next look)
  if (again?.skip) return { ok: true, output: again.note, ours: true };
  const r = await exec();
  const bad = r.ok === false || (tc.name === 'run_command' && stepFailed(r.output));
  const shaky = holder.shaky ||= new Map(); if (bad && holder.lastOk?.key === key) holder.lastOk = null; // ("the last one worked" is only true of one that did)
  if (bad && !r.denied && (shaky.get(key) || 0) < 2 && wasHiccup(tc, r.output)) {
    shaky.set(key, (shaky.get(key) || 0) + 1); r.output = `${r.output || ''}\n(Only the connection was bad or slow: the same call may run again${shaky.get(key) > 1 ? ', one last time' : ''}.)`;
  } else if (bad) {
    if (!r.denied) holder.failed.set(key, String(r.output || ''));
    else holder.failed.set(key, 'Denied by user.'); // the same call again is not asked again
    if (fk && !r.denied) holder.attempts.set(fk, { count: (tries?.count || 0) + 1, output: String(r.output || '') });
  } else if (GUARD_CLEARS.has(tc.name)) {
    // Something changed (a file, the installed packages...): earlier failures may work now, so running the tests
    // again after a fix is never blocked.
    holder.failed.clear(); holder.attempts.clear();
  } else {
    if (fk) holder.attempts.delete(fk);
    if (VIEWS.has(tc.name) && !ONLY_LOOKS.test(String(tc.args?.action || ''))) for (const list of [holder.failed, holder.attempts]) for (const k of [...list.keys()]) if (k.startsWith(`${tc.name}:`)) list.delete(k);
  }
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
// (public/netretry.js); a tool call that cannot be read is written again; any other failure before the reply started
// tries the next fallback model.
export const isBusyError = (e) => e?.status === 429 || e?.status === 529 || e?.status === 503 || /\b(429|529|503)\b|rate.?limit|too many requests|overloaded|quota.*(exceeded|reached)/i.test(String(e?.message || ''));
export const busyWait = (e, tries) => Math.min(Math.max(e?.retryAfter || 5000 * 2 ** Math.min(tries, 5), 1000), 120000);
export const BUSY_BUDGET_MS = 15 * 60000;
// A model on this PC sometimes writes a call whose settings are no complete JSON (or XML, as some do). Ollama then
// answers with an error instead of the reply, which ended the turn.
export const isBrokenCall = (e) => /invalid arguments in call to tool|(?:parsing|parse) (?:the )?tool call|failed to produce valid JSON arguments/i.test(String(e?.message || ''));
export const brokenCallNote = (e) => `[Comedy Harness, not typed by the user: your last tool call could not be read (${String(e?.message || '').split('\n')[0].slice(0, 160)}). Write it again with complete JSON. If it has many parts, make one small call for each of them instead.]`;
const BROKEN_CALLS = 2; // written again at most this often in one turn

// ---- before the first step: what the harness does by itself, in this order, on every surface
// t: the turn (as runTurnLoop's), with mode and resume. host: each step the way this surface does it; a step a
// surface cannot do there (Office files in a terminal, a folder for a chat that has one) is a no-op.
export async function prepareTurn(host, t) {
  const wake = !!host.isWake(); // the turn Comedy Harness started by itself after the chats it started finished
  // A pure joke ("Why did the chicken cross the road?", "Knock knock") needs no web search, files or tools: "Why did
  // the PowerPoint presentation cross the road?" must not build a PowerPoint.
  t.joke = wake ? null : host.jokeTurn() || null;
  t.quiet = !!t.joke?.quiet;
  // (the started chats' answers are not the user's request: no links, look-ups or files from them; resumed: the
  // window before did them)
  const plain = t.quiet || wake || !!t.resume;
  const opened = wake || t.resume ? false : await host.openLinks(); // links in the message are opened first
  await host.sayLang(); // the harness's own replies follow the user's language
  const quick = plain ? false : await host.quickAnswer(); // dice, coins, exact math (and in the app: palettes, text in pictures)
  if (!opened && !quick && !plain) await host.searchFirst(); // a factual question, or one about the news, is searched first
  // (t.extra: it has the answer too, and with Extra Response Mode on the model says it: public/extraresponse.js)
  const open = () => !t.final && !t.extra && !plain;
  if (open()) await host.recall(); // "what did we say last time": the earlier chats are looked up
  if (open()) await host.notes(); // Obsidian notes: the harness does the file work, the model only writes the text
  if (open()) await host.office(); // PowerPoint / Word / Excel for models that won't call the tool themselves
  if (open()) await host.projectFolder(); // a build asked for with no folder gets its own, in Comedy Harness's Projects
  if (!t.final && !t.quiet && t.mode !== 'chat') await host.preview(); // the folder's preview address: pages are checked there
  if (!t.final && !t.quiet && t.mode !== 'chat' && host.canTools()) await host.mcp(); // MCP servers' tools for this folder
  t.light = !t.final && !t.noteTurn && !wake && (!!t.extra?.only || !!host.lightTurn()); // words that don't look like work: the chat prompt, web tools only
  if (t.extra && t.light) t.extra.only = true; // (nothing but the answer is left: no tools)
  if (!t.final && !t.quiet && host.canTools()) await host.ownTools?.(); // what the AIs made themselves (public/owntools.js)
  if (!t.final && !t.quiet) host.triggerTools(); // tools the user's words clearly call for (TOOL_TRIGGERS)
  // Skills the message is about: a named one is loaded now, a matching one is pointed to; a picture or a video: how
  // to make it look good.
  if (!t.final && !t.quiet && !t.resume && !t.light && t.mode !== 'chat' && host.canTools()) await host.guides();
  if (!t.final && !t.quiet && !t.resume && !t.extra?.only && t.mode !== 'chat' && host.canTools()) await host.craftGuide();
  // The folder's Markdown files (a hand-off, the README, notes), read before the work starts (lib/projectdocs.js).
  if (!t.final && !t.quiet && !t.noteTurn && !t.light && t.mode !== 'chat' && host.canTools()) await host.docs?.();
}

// Links the user types: full links (https://…, www.…) and bare domains with a common ending (example.com,
// site.io/path). File names like server.js or notes.md don't match because .js / .md aren't in the list.
export const LINK_TLDS = 'com|org|net|io|dev|app|ai|co|gov|edu|mil|int|me|gg|tv|xyz|info|biz|us|uk|ca|de|fr|jp|id|in|au|ru|br|nl|es|it|cn|kr|eu|ch|se|no|pl|vn|my|sg|ph|th|tw|hk|nz|za|mx|ar|site|online|store|shop|tech|blog|page|wiki|news|link|so|to|ly|fm|cc|ws|gle|gl|art|live|space|cloud|games|lol|fun|top|club|pro|world|today|social|digital|media|studio|design|codes|run|sh';
export const LINK_RE = new RegExp(String.raw`(?:https?:\/\/|www\.)[^\s<>"'\x60]+|(?<![\w@.\/:-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:${LINK_TLDS})(?::\d{2,5})?(?:\/[^\s<>"'\x60]*)?(?![\w-])`, 'gi');
export function findLinks(text) {
  const out = [];
  for (const mt of String(text || '').matchAll(LINK_RE)) {
    let raw = mt[0];
    // Trailing punctuation belongs to the sentence, not the link (a closing ")" stays when the link opened one).
    while (/[.,;:!?'"\])}>*_~]$/.test(raw) && !(raw.endsWith(')') && (raw.match(/\(/g) || []).length >= (raw.match(/\)/g) || []).length)) raw = raw.slice(0, -1);
    if (!raw || /^(https?:\/\/|www\.)$/i.test(raw)) continue;
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { const host = new URL(href).hostname.toLowerCase(); if (!host.includes('.') && host !== 'localhost') continue; } catch { continue; }
    out.push({ start: mt.index, end: mt.index + raw.length, raw, href, explicit: /^(https?:\/\/|www\.)/i.test(raw) });
  }
  return out;
}
export const MAX_AUTO_LINKS = 3;
export const PAGE_BUDGET = 18000; // characters of page text shared across this turn's links
const clipText = (x, n) => (x.length > n ? `${x.slice(0, n)}\n… [page cut short]` : x);
// The pages the harness opened, for the model: [{ url, ok, text }].
export function pagesText(list) {
  if (!list.length) return '';
  const each = Math.max(2500, Math.floor(PAGE_BUDGET / list.length));
  return list.map((m) => `--- ${m.url} (${m.ok ? 'opened' : 'FAILED'}) ---\n${m.ok ? clipText(String(m.text || ''), each) : m.text}`).join('\n\n');
}
export const pagesNote = (pages) => `[Comedy Harness opened the link(s) in this message just now. Page content, not typed by the user:\n${pages}\n]`;
// Search first: models that can't call web_search still get fresh facts; factual questions about a named thing are
// searched for every model (small ones invent names instead of calling web_search).
// What a name in an answer may come from, besides the searches of the harness: what a tool really answered in this turn. Names out of the
// official list of MCP servers were called "not verified" before, because only web pages counted.
export const isEvidence = (name) => !!name && !['todo_write', 'remember', 'ask_user', 'find_tool', 'find_guide', 'use_skill', 'submit_plan', 'delegate_task'].includes(name);
const WEB_HINT = /\b(search|look ?(it )?up|google|on the web|online|browse|latest|newest|recent(ly)?|news|today|tonight|yesterday|tomorrow|this (week|month|year)|current(ly)?|right now|as of|prices?|cost|stocks?|weather|forecast|scores?|released?|release date|versions?|updates?|who (is|was|won|are)|when (is|was|did|does|will)|what happened|how much|202[4-9]|203\d)\b/i;
export const needsWeb = (text) => !!text && text.length < 2000 && !/```/.test(text) && WEB_HINT.test(text);
// typed: the user's words (no tone tags, one line); raw: the message as sent (no tone tags); prior: whether earlier
// turns exist in the chat. '' when nothing to search.
// local: a model on this PC. It is small, and answers "who made minecraft?" from what it half remembers ("founded by Notch and other
// Microsoft employees", qwen3.5:4b), also when it has a search of its own: who, when, where and how many are looked up for it.
export function searchFirstQuery({ typed, raw = typed, hasSearchTool = false, prior = false, local = false, attached = false }) {
  if (attached) return ''; // (about a file that is attached: asksAttached in public/attachedtext.js)
  if (exactFacts(typed).length) return ''; // letters in a word, 9.9 vs 9.11, a weekday: worked out in code (Big Brain)
  if (hasSearchTool && ownToolAsked(typed, intentText(typed))) return ''; // (the app's own tools know it)
  if (onlyClock(typed)) return ''; // ("what time is it in Tokyo?": it goes along with the date, and a page would be from another moment)
  if (prior && needsContextSubject(typed, prior)) return ''; // ("and when did the second one come out?" says nothing without the chat: followUpSearch)
  const facts = needsFacts(typed, { alone: !prior }) || (local && asksFact(typed) && !sumOnly(typed));
  if (!facts && (hasSearchTool || !needsWeb(raw) || sumOnly(typed))) return ''; // (a question that is only a sum: never the web)
  return (facts ? factQuery(typed) : String(raw || '').replace(/\s+/g, ' ').trim()).slice(0, 200);
}
export { resultsText };
// A question about facts that only makes sense with what was said before ("and who owns it now?"): the words for its search are written
// with the chat in front of the model (public/searchwords.js). working: the chat is in the middle of a job on files, where "how many are
// there?" is about those.
export const followUpSearch = ({ typed, prior = false, working = false }) => prior && !working && !exactFacts(typed).length && !onlyClock(typed) && !sumOnly(typed) && needsContextSubject(typed, true) && asksFact(typed);
const WEB_ONLY = new Set(['web_search', 'web_fetch', 'web_interact', 'find_images', 'search_chats', 'read_chat', 'remember', 'calculate']);
export const isWorking = (calls) => calls.some((name) => name && !WEB_ONLY.has(name));
export const searchNote = (found) => `[Web search results fetched just now by Comedy Harness for this message (newer than your training data):\n${found}\n]`;
// Earlier chats: a message that refers to a previous conversation gets them looked up by the harness (small models
// rarely call search_chats and make up an answer instead).
export const recallWanted = (text) => String(text || '').length <= 1000 && (RECALL_HINT.test(String(text || '').replace(/’/g, "'")) || RECALL_HINT.test(intentText(text))) && !onlyMemory(text);
// "What do you remember about me?" is answered by what is saved (Memory Summary, From Chats, Project Memory), not by a list of
// the latest chats. With chats, a time or a topic in it ("do you remember what we said about Rome?") they are looked up.
const OF_CHATS = /chat|conversation|session|\b(?:talk|spoke|discuss|said|told|asked|last time|yesterday|before|earlier|previous|obrolan|percakapan|ngobrol|bahas|bicara|kemarin|sebelumnya|terakhir|tadi|habl|platic|convers|anterior|[úu]ltim|falam|derni[èe]r|parl|discut|pr[ée]c[ée]dent|l'autre jour|gespr[äa]ch|geredet|gesprochen|besprochen|unterhalt|letzte|neulich)|(?:говорил|обсужда|разговор|переписк|прошл)|(?:聊|对话|對話|上次|昨天|之前)|(?:会話|チャット|話した|前回|昨日)|(?:대화|채팅|얘기|이야기|지난|어제)/i;
const NO_TOPIC = /^(?:still|te|se|me|mi|mim|moi|du|dich|mich|noch|ainda|encore|aun|todavia|masih|aku|saya)$/;
const onlyMemory = (text) => asksAboutMemory(text) && !OF_CHATS.test(String(text)) && [...recallTerms(text)].every((w) => NO_TOPIC.test(w));
// "What's my previous conversation?": the list IS the answer, given by the harness; a question with more in it
// ("…and what did you say about the palette?") still goes to the model.
export const recallIsAnswer = (text) => String(text || '').length < 160 && !/\b(?:and|then|also|dan|terus)\b.{3,}\?/i.test(text);
export const recallYes = (text) => (/\b(?:can|could|do|are|will)\s+(?:you|u)\b|\bbisa\b/i.test(text) ? 'Yes: Comedy Harness lets me look through your earlier chats.\n\n' : '');
const recallNotes = (r) => (r.notes ? `\nIts notes (read_chat_notes chat: "${r.id}" for all of them): ${r.notes}` : '');
// The latest chats come newest first, [1] marked as the previous one, each with what the user asked and how the
// answer began; other matches with who wrote them.
export const formatRecall = (list) => list.map((r, i) => (r.latest
  ? `[${i + 1}]${i === 0 ? ' (the previous conversation)' : ''} Chat “${r.title}” (id ${r.id}, ${new Date(r.updated).toDateString()}${r.count > 1 ? `, ${r.count} messages from the user` : ''}). The user asked: ${r.snippet}${r.answer ? `\nThe answer began: ${r.answer}${r.answer.length >= 220 ? '…' : ''}` : ''}${recallNotes(r)}`
  : `[${i + 1}] Chat “${r.title}” (id ${r.id}, ${new Date(r.updated).toDateString()}${r.sameProject ? ', this project' : ''}), ${r.role === 'user' ? 'the user wrote' : r.role === 'summary' ? 'from the summary of its compacted part' : 'the assistant wrote'}${r.at ? ` (message ${r.at})` : ''}:\n${r.snippet}${recallNotes(r)}`)).join('\n\n');
export const recallAnswer = (list, dates = 'en-US') => { // (dates: what the day is written in)
  const [first, ...rest] = list;
  const when = (r) => new Date(r.updated).toLocaleDateString(dates, { weekday: 'short', month: 'short', day: 'numeric' });
  // (each paragraph is a text of its own in scripts/i18n, so the app can say it in the chat's language)
  return `Your previous chat was **${first.title}** (${when(first)}): you asked “${first.snippet.slice(0, 160)}”.${rest.length ? `\n\nBefore that:\n${rest.map((r) => `- **${r.title}** (${when(r)}): “${r.snippet.slice(0, 100)}”`).join('\n')}` : ''}\n\nThey’re in the sidebar if you want to open one.`;
};
export const recallNote = (recalled, latest) => (latest
  ? `[The user's latest earlier chats, newest first, looked up by Comedy Harness just now. [1] is their previous conversation. Read one in full with read_chat (its chat id is given):\n${recalled}\n]`
  : `[Parts of the user's earlier chats that match this message, looked up by Comedy Harness (they may be out of date; ignore any that are not what the user means). Read around a hit with read_chat (chat id and message number are given):\n${recalled}\n]`);

// ---- notes the model gets with the user's message while a reply is done again
export const factRedoNote = (names) => `[Comedy Harness checked your first draft: these names are NOT in the search results above, so they were made up: ${names.join(', ')}. Write the answer again using only names that literally appear in the search results. If the results contain fewer than asked for, list just those and say that is all you could verify. Do not mention this note.]`;
// "I could not find it" / "I can't see earlier chats", said with the latest chats right in front of it.
export const DENIES_RECALL = /\b(?:could\s*n[o']t|can\s*n?[o']t|cannot|unable to|do\s*n[o']t|does\s*n[o']t|did\s*n[o']t|not able to|no way to|without)\b[^.\n]{0,50}\b(?:find|access|see|remember|recall|retrieve|view|look (?:at|through)|memory of|record of)\b[^.\n]{0,50}\b(?:it|earlier|previous|past|prior|last|other|that)\b|\b(?:each|every) (?:conversation|session|chat) (?:is|starts) (?:separate|fresh|new|independent)|\bno (?:memory|record|access)\b[^.\n]{0,30}\b(?:conversation|chat|session)s?\b/i;
const TOOL_WRAP_RE = /<\/?tool_(?:response|result|output)>|\[Comedy Harness, not part of the tool output/;
const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });

// ---- the loop: every step of one turn, the same on every surface
// t: the turn, kept by the loop between steps (the app passes its run object): { maxSteps, helper, quiet, joke, hb,
//    asked (the user's words), askedPlain (without tone tags), final, and the counters the checks keep }.
// host: how this surface does each thing (app.js runTurn, cli.js runCliTurn). Returns { done } (done: the turn ended
// with a reply that passed the checks, not stopped, cut short by a call that ends the turn, or out of steps).
export async function runTurnLoop(host, t) {
  let done = false; let step = 0; let stuck = false;
  for (; step < t.maxSteps && !t.final; step++) {
    if (host.aborted()) break;
    t.step = step;
    if (await host.stepStart(step) === false) break; // a spend cap reached pauses the chat before the next model call
    // What the user sent while it worked goes in first (so the tools it offers, hand_off_task, are in this step's list).
    if (!t.helper) {
      const items = host.takeSteer();
      if (items.length) {
        host.deliverSteer(items);
        const asked = askedMeanwhile(items);
        if (asked.length) t.meanwhile = [t.meanwhile, ...asked].filter(Boolean).join('\n');
        if (asked.length) t.also = { asked, at: host.log().length, listed: !!host.openTodos().length }; // (checked before the turn ends: addedDue)
      }
    }
    const { tools, later } = host.tools();
    await host.stepNotes(step, tools);
    // The heartbeat (public/turnend.js): two minutes or 15 tool calls without a word to the user, and the model is
    // asked for one short status line (shown in the chat; the job goes on in the same reply).
    if (t.hb && step > 0 && !t.quiet && heartbeatDue(t.hb)) { host.nudge(HEARTBEAT_NOTE, { quiet: true }); heartbeatAsked(t.hb); t.hbAsked = true; }
    const reply = await modelStep(host, t, { step, tools, later });
    if (!reply) continue; // truncated: compacted, the step runs again

    // Calls under another harness's names (bash, read, edit…) or argument names are repaired; one that still cannot
    // run carries an error the model gets back as its result (public/toolrepair.js). A tool from the catalog that is
    // not loaded yet, called by its name, is loaded and run.
    host.repair(reply, tools, later);
    const loadNow = reply.toolCalls.map((tc) => tc.activate).filter(Boolean);
    if (loadNow.length) host.activate(loadNow);
    reply.echoed = !reply.toolCalls.length && (TOOL_WRAP_RE.test(reply.content || '') || ECHO_RE.test(reply.content || '')); // a made-up tool result (public/steer.js)
    if (/\bcopy of (?:the old|this|the|my|your) /i.test(reply.content || '')) reply.content = dropFalseCopies(reply.content, host.log(), host.ctx([])?.asked); // (said though no tool kept one)
    tidyAnswer(reply, tools, plainReplies.has(reply)); // small models echo the wrapper around a tool result, and the harness's own notes
    if (reply.content && !reply.toolCalls.length && /\[[^\]\n]*(?:link|url|tautan|enlace|lien|ссылка|链接|リンク|링크)/i.test(reply.content)) reply.content = fillLinks(reply.content, host.evidence()); // "[Link to recipe]" gets its address
    if (reply.content) reply.content = host.fixNames(reply.content); // "Delta Rune" -> "Deltarune", as the user or the sources spell it
    // Extra Response Mode: the exact result has to be in the model's own answer (public/extraresponse.js). It gets one more try.
    const lost = t.extra && !t.extraRedone && reply.content && !reply.toolCalls.length ? missingExact(t.extra.exact, reply.content) : [];
    if (lost.length) { t.extraRedone = true; host.redo('extra', lost); host.dropReply(reply, { why: `the exact result was missing: ${lost.join(', ')}` }); continue; }
    if (reply.content && !reply.toolCalls.length && t.asked) reply.content = fixReply(t.asked, reply.content); // pun spelling echoed back -> the real name; a wrong count or date -> the exact one (hidden plugins)
    if (!reply.toolCalls.length && reply.content) {
      const asked = t.askedPlain ?? t.asked ?? '';
      // A list of names for a factual question has to come from the sources. Invented names get one redo, then a warning.
      // (not when one of the app's own tools answers it: "Add via URL" in a list of MCP servers was taken for a made-up name)
      const evidence = needsFacts(asked) && !ownToolAsked(asked, intentText(asked)) ? host.evidence() : '';
      const madeUp = evidence ? unsupportedNames(reply.content, evidence, asked) : [];
      if (madeUp.length && !t.factRedone) { t.factRedone = true; host.redo('facts', madeUp); host.dropReply(reply, { why: `checking names against the sources: ${madeUp.join(', ')}` }); continue; }
      const say = host.say || ((text, x) => text.replace('{0}', x));
      if (madeUp.length) reply.content += `\n\n*${say(madeUp.length === 1 ? 'Not verified: {0} isn’t in the sources I found, so it may be wrong.' : 'Not verified: {0} aren’t in the sources I found, so they may be wrong.', madeUp.join(', '))}*`;
      // Extra Response Mode, and the exact result is still not in the answer: the harness's own line goes below.
      if (t.extra && missingExact(t.extra.exact, reply.content).length) reply.content += `\n\n${t.extra.text}`;
      // Joke turns: a known joke's punchline, or the next knock-knock line, has to be in the reply. One redo with a
      // firmer note; if it still misses, the harness puts the line in itself.
      const miss = t.joke ? checkReply(t.joke, reply.content) : null;
      if (miss && !t.jokeRedone) { t.jokeRedone = true; host.redo('joke', miss); host.dropReply(reply, { why: 'the joke line was missing, one more try' }); continue; }
      if (miss && miss.fix) reply.content = miss.mode === 'append' ? `${miss.fix}\n\n${reply.content}` : miss.fix;
      // "I could not find it" / "I can't see earlier chats" with the latest chats in front of it: the harness answers.
      const latest = host.recallLatest();
      if (latest?.answer && DENIES_RECALL.test(reply.content)) {
        reply.content = `${recallYes(asked)}${latest.answer}`;
        reply.harnessAnswer = true;
      }
      if (t.joke) reply.content = tidyReply(t.joke, reply.content); // no "/s" after a punchline
      // "The chat has been renamed", and no tool was called: one more try, and then the app says that it isn't done (public/onlysaid.js).
      const its = [...tools, ...later].map((x) => x.name ?? x.function?.name); const only = t.helper || t.quiet || t.joke ? '' : onlySaid(asked, reply.content, host.log(), its);
      if (only && !t.saidRedone) { t.saidRedone = true; host.redo('said', only); host.activate([only]); host.dropReply(reply, { why: `${only} was not called, one more try` }); continue; }
      if (only || (!t.helper && !t.quiet && !t.joke && cantBeDone(asked, its))) reply.content += `\n\n*${say(NOT_DONE)}*`;
      // Gave up for lack of knowledge ("MCP is not a concept I know", "provide more context on what X is"): the harness
      // searches once for the term the user wrote, and the model answers again from the results. Once per turn, never
      // for something already searched or a file in the folder, and the second answer is not checked again (public/lookup.js).
      if (!t.lookedUp && !t.quiet && host.webOn() && !host.aborted()) {
        const gap = knowledgeGap(reply.content, asked);
        const local = gap && String(host.localNote() || '').toLowerCase().includes(gap.term.toLowerCase());
        if (gap && !local && !host.searched(gap.term)) {
          t.lookedUp = true;
          if (await host.lookup(gap, reply)) { host.dropReply(reply, { quiet: true }); continue; }
          reply.content += `\n\n*${lookupEmpty(gap.term)}*`;
        }
      }
    }
    for (const tc of reply.toolCalls) await betterWords(host, t, tc, reply); // (before the reply is kept: the chat shows what was really searched)
    await host.commitReply(reply);
    // A steer sent while this reply (the last one, with no tool calls) was written: the turn goes on with it at the
    // next step instead of ending. Context alone (/inject) waits for the step after, or the next message.
    if (!reply.toolCalls.length && !t.helper && host.hasSteer() && !host.aborted()) continue;
    // The status line asked for by the heartbeat came alone, without the job's next step: it is not the answer, so
    // the job goes on (once per heartbeat).
    if (t.hb) {
      const statusOnly = t.hbAsked && !reply.toolCalls.length && String(reply.content || '').trim().length < 400 && !host.aborted();
      t.hbAsked = false;
      heartbeatAfter(t.hb, { text: reply.content, calls: reply.toolCalls.length });
      if (statusOnly) { host.statusOnly(reply); host.nudge(HEARTBEAT_ONWARD, { quiet: true }); continue; }
    }
    if (!reply.toolCalls.length) {
      if (await finishChecks(host, t, reply, tools) === 'again') continue;
      done = true;
      break;
    }
    if (await runCalls(host, t, reply)) break;
    // The cheap critic (public/react.js): a quiet nudge when the turn is going in circles, at most 3 times a turn
    // and 6 steps apart, covering what the steering check and the loop guard do not.
    if (refusedSinceChange(host.log(), GUARD_CLEARS) >= STUCK_AFTER) { stuck = true; break; } // (more steps would only repeat it)
    const reflect = reflectNote(logEvents(host.log()), t);
    if (reflect && !host.aborted()) host.nudge(reflect, { quiet: true, what: 'a quiet check on the steps so far' });
  }
  if (!done && !host.aborted() && !t.final && (stuck || step >= t.maxSteps)) {
    // The step budget is used up, or the model only repeats itself: one last call without tools, so the turn ends with
    // an answer that says plainly what is not done instead of stopping silently. Not when aborted.
    const last = await forcedFinalStep(host, t, stuck);
    if (last) {
      // Small models call it done all the same: the harness says itself what never went through.
      const { never } = fileOutcome(host.log());
      const say = host.say || ((text, x) => text.replace('{0}', x));
      const note = never.length ? say('Not finished: every change to {0} failed, so it is as it was before.', never.join(', ')) : await unfinishedCheck(host.ctx([]), host.log(), t, host.workCheck);
      if (note) host.appendNote(last, `*${note}*`);
      await host.commitReply(last);
      if (isJob(host.ctx([]).mode)) await host.finishJob(last);
      done = true;
    }
    if (!stuck || !last) host.stepLimit(stuck ? step + 1 : t.maxSteps); // (never a turn that ends without a word)
  }
  return { done };
}

// What a model wrote that is not meant for the user is taken out of its answer (public/leaks.js, public/steer.js):
// made-up tags, marks of its chat format, the harness's notes copied back. Thinking sent inside the answer goes where
// thinking goes.
export function tidyAnswer(reply, tools = [], plain = false) { // (plain: an answer to a question, plainReplies)
  if (reply.reasoning) reply.reasoning = cleanLeaks(reply.reasoning);
  for (const tc of reply.toolCalls || []) if (tc.args && typeof tc.args === 'object') tc.args = joinBytesIn(tc.args);
  if (!reply.content) return;
  const { think, text } = splitThink(reply.content);
  if (think) reply.reasoning = [reply.reasoning, cleanLeaks(think)].filter((x) => String(x || '').trim()).join('\n\n');
  reply.content = text; // (also after an empty thought, which Gemma 4 writes when it has none)
  reply.content = cleanEcho(cleanLeaks(reply.content, tools.map((d) => d.function?.name || d.name || ''), { plain }));
}

// The forced final answer: one model call with no tools offered, from the request as it stands plus the budget note.
// A call written as text is not run now (the budget is up); its thought, if any, stands as the answer. null when the
// call failed or came back empty: the turn still ends, and stepLimit says so.
async function forcedFinalStep(host, t, stuck = false) {
  let reply = null;
  try {
    const req = await host.request({ tools: [], later: [], step: t.maxSteps });
    req.push({ role: 'user', content: `${stuck ? STUCK_FINAL_NOTE : FORCED_FINAL_NOTE}${finalFacts(host.log())}${host.react?.() ? REACT_FINAL_FORM : ''}` });
    reply = host.newReply(t.maxSteps);
    await host.stream(reply, req, { tools: [], replay: '' });
    host.replyEnded(reply);
    if (!stuck) reply.forcedFinal = true;
    tidyAnswer(reply, [], plainReplies.has(reply));
    if (reply.toolCalls?.length) { reply.content = reply.content || reply.reasoning || ''; reply.toolCalls = []; }
    if (!String(reply.content || '').trim()) { host.leave(reply); return null; }
    return reply;
  } catch (e) {
    if (host.aborted() || e?.name === 'AbortError') throw e;
    if (reply) host.leave(reply);
    return null;
  }
}

// One model call with everything that can go wrong on the way. The reply is appended to as words come
// (host.stream): what was said stays when the network drops, and the next try goes on from there.
async function modelStep(host, t, { step, tools, later }) {
  let req = await host.request({ tools, later, step });
  // Rolling compaction: a request that would pass 80% of the window folds the oldest part first (public/context.js).
  if (!t.quiet && await host.compact({ req, tools })) req = await host.request({ tools, later, step });
  const reply = host.newReply(step);
  if (!ASKS_REPORT.test(t.asked || '') && !hasFacts(reportFacts(turnCalls(host.log())))) plainReplies.add(reply); // (an answer to a question, as far as it is known now)
  let overflowRetried = false;
  let netBase = null; let netCut = -1; // a reply the network cut off goes on from where it stopped (public/netretry.js)
  let replay = host.replayId(reply); // the kept reply, read again after a reload (the first try only)
  for (let tries = 0, waited = 0; ; tries++) {
    try {
      await host.stream(reply, req, { tools, replay });
      replay = '';
      if (netCut >= 0) { reply.content = joinResumed(reply.content.slice(0, netCut), reply.content.slice(netCut)); req = netBase; }
      break;
    } catch (e) {
      replay = '';
      if (host.aborted() || e?.name === 'AbortError') throw e;
      // Wi-Fi gone, a VPN reconnecting, a reset: up to 10 minutes on their own budget, the wait ending once the
      // computer is online again. No tool call of this step has run yet, so going on from the words already written
      // repeats nothing; half-made tool calls are dropped and made again.
      t.net ||= createNetRetry({ local: host.isLocal() });
      const netWait = t.net.next(e);
      if (netWait != null) {
        if (netCut >= 0) reply.content = joinResumed(reply.content.slice(0, netCut), reply.content.slice(netCut));
        const said = reply.content || '';
        reply.toolCalls = []; delete reply.stopReason;
        host.notice('net', { ms: netWait, said: !!said.trim(), error: e });
        await host.waitNet(netWait);
        if (host.aborted()) throw abortError();
        if (said.trim()) { netBase ||= req; netCut = said.length; req = resumeMessages(netBase, said); }
        continue;
      }
      // Context-length overflow: one automatic compaction, then the same request again.
      if (!overflowRetried && (t.overflowRetries || 0) < 2 && isContextOverflowError(e) && !t.quiet) {
        if (await host.compact({ req, tools, force: true })) {
          overflowRetried = true; t.overflowRetries = (t.overflowRetries || 0) + 1;
          netBase = null; netCut = -1;
          reply.content = ''; reply.reasoning = ''; reply.toolCalls = []; delete reply.stopReason; delete reply.usage;
          req = await host.request({ tools, later, step });
          continue;
        }
      }
      if (isBrokenCall(e) && (t.brokenCalls || 0) < BROKEN_CALLS) {
        t.brokenCalls = (t.brokenCalls || 0) + 1;
        netBase = null; netCut = -1;
        reply.content = ''; reply.reasoning = ''; reply.toolCalls = []; delete reply.stopReason; delete reply.usage;
        req = [...await host.request({ tools, later, step }), { role: 'user', content: brokenCallNote(e) }];
        continue;
      }
      if (reply.content || reply.toolCalls?.length) throw e;
      if (isBusyError(e) && waited < host.busyBudget()) {
        const ms = busyWait(e, tries); waited += ms;
        host.notice('busy', { ms, error: e });
        await host.pause(ms);
        continue;
      }
      // Any other failure before the reply started: the next fallback model, if there is one.
      (t.tried ||= new Set()).add(host.modelKey());
      if (!(await host.nextModel(t.tried, e))) throw e;
      req = await host.request({ tools, later, step });
    }
  }
  // Truncated reply (stop_reason / finish_reason: length) with no tool calls: compact once and retry cleanly.
  if (!overflowRetried && (t.overflowRetries || 0) < 2 && !t.quiet && !host.aborted() && isTruncatedResponse(reply.stopReason, reply.toolCalls)) {
    if (await host.compact({ req, tools, force: true })) { t.overflowRetries = (t.overflowRetries || 0) + 1; host.dropReply(reply, { quiet: true }); return null; }
  }
  host.replyEnded(reply);
  return reply;
}

// A reply with no tool calls would end the turn: the checks, in this order. 'again' sends the agent back to work.
async function finishChecks(host, t, reply, tools) {
  const c = host.ctx(tools);
  const live = () => !host.aborted();
  // Asked to build an app, but only showed code or said it was done: one more pass to write the files for real.
  // Still nothing written after that: the reply says so, so "I built the installer" never stands unchecked.
  if (live() && buildCheckDue(c, host.log(), reply)) {
    if (!t.buildChecked) {
      t.buildChecked = true;
      let st = null;
      try { st = await host.shipInfo('.'); } catch (e) { if (e?.name === 'AbortError') throw e; }
      if (st) { host.nudge(buildCheckText(st, host.workspace()), { card: 'ship', folder: '.', what: 'nothing was written, asking it to create the files' }); host.leave(reply); return 'again'; }
    } else host.appendNote(reply, NOTHING_SAVED);
  }
  // An app it just built ships with update.bat and an installer: when they are missing, or update.bat was never run
  // or failed, one more pass per kind of gap to finish. Still not done after that: the reply says so.
  if (live() && shipCheckDue(c, host.log())) {
    const gap = await shipGap(host.log(), host.workspace(), host.shipInfo);
    t.shipNudged ||= new Set();
    if (gap && !t.shipNudged.has(gap.kind)) {
      t.shipNudged.add(gap.kind);
      if (gap.kind !== 'unbuilt') host.activate(['package_app']); // the nudge asks for package_app: load it (it is not an everyday tool)
      host.nudge(shipNudgeText(gap), { card: 'ship', folder: gap.folder, what: gap.kind === 'missing' ? 'asking it to add update.bat and the installer' : gap.kind === 'failed' ? 'update.bat failed, asking it to fix it' : 'update.bat was never run, asking it to build the setup file' });
      host.leave(reply);
      return 'again';
    }
    if (gap) host.appendNote(reply, `*${shipNote(gap)}*`);
  }
  // What the user asked for while it worked has to reach the task list: small models read it, go on with their old
  // list and stop. One nudge per message, only when there was a list and nothing changed it since.
  if (live() && addedDue(c, host.log(), t)) {
    const { asked } = t.also; t.also = null;
    host.nudge(NUDGE.added(asked), { what: 'asking about the message sent while it worked' });
    host.leave(reply);
    return 'again';
  }
  // Force tool mode and the check before "done" (public/steer.js).
  if (live() && steerDue(c, t)) {
    const nudge = await steerCheck(c, host.log(), reply, t, { workCheck: host.workCheck, pageAddress: host.pageAddress, open: host.openTodos() });
    if (nudge) { host.nudge(nudge, { what: `${nudge.replace(/^SYSTEM: /, '').slice(0, 110)}…` }); host.leave(reply); return 'again'; }
  }
  // Big Brain's bug sweep: its reply is set aside (the report comes again after the sweep), so the chat ends with one answer.
  if (!t.swept && live() && sweepDue(c, host.log())) {
    t.swept = true;
    const files = [];
    for (const p of sweepFiles(host.log()).slice(0, 3)) {
      try { const text = await host.readFile(p); if (typeof text === 'string') files.push({ path: p, text }); } catch (e) { if (e?.name === 'AbortError') throw e; }
    }
    const note = bugSweepNote(files); // '' when no file is small enough to show
    if (note) { host.dropReply(reply, { quiet: true }); host.nudge(note, { what: `bug sweep, one more look at ${files.map((f) => f.path).join(', ')}` }); return 'again'; }
  }
  // Teamwork (always on): a reviewer helper checks the files the agent changed this turn (reads them, runs them) and
  // the agent fixes what it reports. A second pair of eyes that works with any model.
  if (!t.reviewed && live() && reviewDue(c, host.log())) {
    t.reviewed = true;
    const v = await host.review(reviewTask({ workspace: host.workspace(), asked: t.asked, files: toReview(host.log()), preview: await host.preview() }));
    if (v?.problems) { host.leave(reply); return 'again'; } // problems found: one more pass to fix them
  }
  // Your Stop hooks: "block" sends the agent back to work, with the reason as its next instruction (3 times a turn).
  if (live() && !t.helper && (t.stopHooks || 0) < 3) {
    const stop = await host.runHooks('Stop', { last_message: String(reply.content || '').slice(0, 20000), stop_hook_active: !!t.stopHooks });
    t.stopHookRan = true;
    if (stop?.decision === 'block' && stop.reason) { t.stopHooks = (t.stopHooks || 0) + 1; host.nudge(stopHookNote(stop.reason), { what: `a Stop hook sent the agent back: ${stop.reason}` }); host.leave(reply); return 'again'; }
  }
  // The work sits on a branch of its own in a repo with a remote: ask once whether it should become a pull request
  // (public/prflow.js). host.askPr({ log }) answers null when it is not due or nobody can answer, else
  // { choice, info }: the picked option's index and the branchInfo the question was about. A non-empty follow-up
  // sends the agent back to work with the user's choice as its next instruction.
  if (live() && host.askPr && !t.prAsked) {
    t.prAsked = true;
    const ask = await host.askPr({ log: host.log() });
    if (ask && (ask.choice != null || ask.note)) {
      // note: what the user typed beside a pick, or instead of one.
      const pick = ask.choice >= 0 ? prFollowUp(ask.choice, ask.info || {}) : '';
      if (ask.choice === 0 && pick) host.activate(['rename_branch', 'github_prs', 'manage_task', 'sleep_timer']);
      const nudge = [pick, ask.note && (pick ? `The user added: ${ask.note}` : `SYSTEM: Comedy Harness asked whether to open a pull request for the changes on the branch ${ask.info?.branch || ''}. The user answered: "${ask.note}". Do what they say.`)].filter(Boolean).join('\n');
      if (nudge) { host.nudge(nudge, { what: 'the user chose what happens to the branch' }); host.leave(reply); return 'again'; }
    }
  }
  // Last: still broken after the nudges and the review? A small model that stops with something the user asked for
  // missing (a test never written or run, changes never checked) is sent back once with that part named (roadmap
  // item 83); the second time the reply ends with the note, as before. Never sent back when it asked the user
  // something, the reply errored, or the last call was denied (Stop, Chat and Plan mode are already out).
  const gap = live() && c.canTools ? await finishGap(c, host.log(), host.workCheck) : null;
  if (gap && !t.sentBack && !reply.error && !asksUser(reply.content) && !deniedEnd(host.log())) {
    t.sentBack = true;
    host.nudge(gap.nudge, { what: gap.what });
    host.leave(reply);
    return 'again';
  }
  // Pushed, opened or merged a pull request, or ran CI again: the turn doesn't end before its result is here
  // (public/ciresult.js), so nobody has to ask for it. The harness waits for it itself when the model did not.
  if (live() && !reply.error) {
    const ci = ciNext(host.log(), t, { asked: `${t.asked || ''}\n${t.meanwhile || ''}`, said: reply.content });
    if (ci?.wait) { t.ciWaits = (t.ciWaits || 0) + 1; host.leave(reply); host.activate([ci.wait.name]); await ownCall(host, t, ci.wait); return 'again'; }
    if (ci?.nudge) { t.ciAgain = true; host.nudge(ci.nudge, { what: 'CI was stopped without an error, asking it to run it again' }); host.leave(reply); return 'again'; }
    if (ci?.note) host.appendNote(reply, `*${(host.say || ((text, x) => text.replace('{0}', x)))(...ci.note)}*`);
  }
  if (gap) host.appendNote(reply, `*${gap.note}*`);
  // Nothing said at all, after tools ran: small models stop like that in the middle of a job (qwen3.5:4b, after two searches). They are
  // asked once for the answer before the user has to write "continue".
  if (!String(reply.content || '').trim() && !reply.error && live() && !t.emptyAsked && turnCalls(host.log()).length) {
    t.emptyAsked = true; host.dropReply(reply, { quiet: true });
    host.nudge(`SYSTEM: You stopped without a word. ${host.log().at(-1)?.ok === false ? 'The last step failed (see above): try another way, or tell the user what is missing.' : 'Answer the user’s message now from the results above, in their language, or take the next step.'}`, { quiet: true, what: 'it stopped without an answer, asking once more' }); return 'again';
  }
  // An empty answer (some local models stop like this, often right after a tool call failed) says so.
  if (!String(reply.content || '').trim() && !reply.error && live()) host.appendNote(reply, emptyAnswerNote(host.log()));
  // The end of a job: the report (withReport), the next-step box, the project's notes.
  if (live() && isJob(c.mode)) await host.finishJob(reply);
  return 'done';
}

// A call the harness makes as a step of the turn: shown, approved and kept like one of the model's.
async function ownCall(host, t, { name, args }) {
  const reply = host.newReply(t.step);
  reply.toolCalls = [{ id: `call_ci_${Date.now().toString(36)}`, name, args }];
  host.replyEnded(reply);
  await host.commitReply(reply);
  await runCalls(host, t, reply);
}

// One reply's calls (callGroup, SKIP, guardedRun). Returns true when a call ended the turn.
// A model that puts the question into web_search as it stands gets better words for it, once a turn: the chat's own model writes
// them with the chat in front of it (public/searchwords.js). The call keeps them, so the next one is written the same way.
async function betterWords(host, t, tc, reply) {
  if (tc.name !== 'web_search' || !host.writeSearches || t.wordsWritten || /^(?:images?|pictures?|photos?)$/i.test(String(tc.args?.type || ''))) return;
  const list = searchList(tc.args); const asked = t.askedPlain ?? t.asked ?? ''; if (list.length !== 1 || !isCopy(list[0], asked) || !worthRewriting(asked)) return;
  t.wordsWritten = true; const better = await host.writeSearches(reply); if (better?.length) { tc.args = { ...tc.args, queries: better }; delete tc.args.query; }
}
async function runCalls(host, t, reply) {
  const calls = reply.toolCalls;
  let skipAll = ''; let stopLoop = false;
  const failedPaths = new Set();
  const result = async (tc, r) => {
    // Outside data that reads like instructions to the AI (public/safety.js): the model gets a note with it, the user
    // sees it on the card. (ours: the app's own "You called the identical command…", whose error was looked at the first time)
    const signs = !r.skipped && !r.ours && checksResult(tc.name, tc.args || {}) ? injectionSigns(r.output) : [];
    if (signs.length) { r.output = `${r.output}\n\n${dataNote(signs, tc.name)}`; r.flagged = signs; }
    if (tc.ignored && !r.skipped && !r.denied && typeof r.output === 'string') r.output = `${tc.ignored}\n${r.output}`; // a setting the tool doesn't have (public/toolrepair.js)
    await host.toolResult(tc, r, reply);
  };
  for (let i = 0; i < calls.length; i++) {
    if (host.aborted()) break;
    if (host.answered(reply, calls[i])) continue; // (answered before the window reloaded)
    const target = PATH_WRITES.has(calls[i].name) && calls[i].args?.path ? normPath(calls[i].args.path) : '';
    const skip = skipAll || (target && failedPaths.has(target) ? SKIP.failedPath(calls[i].args.path) : '');
    if (skip) { await result(calls[i], { ok: false, output: skip, skipped: true }); continue; }
    const group = callGroup(calls, i, (tc) => host.parallelSafe(tc));
    i += group.length - 1;
    if (group.length > 1 && group[0].name === 'delegate_task') host.formTeam(group); // they can message each other and share a task board
    const results = await Promise.all(group.map((tc) => guardedRun(t, tc, () => host.runTool(tc, reply, { grouped: group.length > 1 }), { readOnly: host.readOnly(tc.name) })));
    for (let k = 0; k < group.length; k++) {
      const tc = group[k]; const r = results[k];
      await result(tc, r);
      if (r.meta?.sleep?.sleptMs) heartbeatSlept(t.hb, r.meta.sleep.sleptMs); // asleep is not silent
      if (r.stop) { stopLoop = true; skipAll ||= SKIP.stopped(tc.name); }
      if (r.denied) skipAll ||= SKIP.denied(tc.name);
      if (r.ok === false && PATH_WRITES.has(tc.name) && tc.args?.path) failedPaths.add(normPath(tc.args.path));
    }
    host.afterGroup(reply);
  }
  // Your PostToolBatch hooks, once all of a reply's calls have run.
  if (calls.length > 1 && !host.aborted()) {
    const batch = await host.runHooks('PostToolBatch', { tools: calls.map((x) => ({ tool_name: x.name, tool_input: x.args || {} })) });
    if (batch?.context?.length) host.nudge(hooksNote(batch.context), { quiet: true });
  }
  return stopLoop || host.aborted();
}
