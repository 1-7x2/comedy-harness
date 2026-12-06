#!/usr/bin/env node
// Comedy Harness CLI: the same agent as the app, in a terminal (zero dependencies).
import readline from 'node:readline';
import { DONTASK_DENIED } from './public/approval.js';
import { classifyCall } from './public/classify.js';
import { nextRun, cronProblem } from './public/schedule.js';
import { checkJson, jsonIn } from './public/jsonschema.js';
import { doctorSkills, fill as fillFinding } from './lib/skills.js';
import { fetchSource, sourceKind, readMarketplace } from './lib/plugins.js';
import { startBg, listBg, bgLog, stopBg, removeBg, respawnBg, followBg } from './lib/bgagents.js';
import { setupBridge, removeBridge, bridgeInfo } from './lib/userbrowser.js';
import { sandboxStatus, installSandbox, uninstallSandbox } from './lib/sandbox.js';
import { runSpecs, reportText as e2eReport, listSpecs } from './lib/e2e.js';
import { systemNode } from './lib/lsp.js';
import { rtkStatus } from './lib/rtk.js';
import { codegraphStatus, codegraphIndex } from './lib/codegraph.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS } from './public/extra-tools.js';
import { runDoctor, writeClipboard } from './lib/desktoptools.js';
import { probeGhCli, ghSetupRequiredError } from './lib/github.js';
import { discoverEnvironments, testEnvironment } from './lib/environments.js';
import { offlineLines, WORKS_OFFLINE } from './public/offline.js';
import * as gitx from './lib/git.js';
import { fileURLToPath as toPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  theme as C,
  setColorEnabled,
  isColorEnabled,
  setTerminalTitle,
  renderBanner,
  renderHelp,
  renderRule,
  renderStatusBar,
  promptString,
  continuationPrompt,
  openPromptFrame,
  updateStatusBarInPlace,
  closePromptFrame,
  createSpinner,
  renderAssistantHeader,
  renderMarkdown,
  createMarkdownStream,
  formatToolCall,
  formatToolResult,
  formatApprovalBox,
  formatTodoList,
  renderContextBar,
  termWidth,
} from './lib/cli-ui.js';

const rawArgs = process.argv.slice(2);
const COMMANDS = new Set(['chat', 'run', 'serve', 'projects', 'skills', 'fetch', 'rea', 'mcp', 'sessions', 'rewind', 'agents', 'plugin', 'plugins', 'support-bundle', 'lsp', 'browser', 'test', 'sandbox', 'rtk', 'codegraph', 'env', 'doctor', 'pr', 'update', 'upgrade', 'acp', 'setup-ide', 'models']);
const first = rawArgs[0] && !rawArgs[0].startsWith('-') ? rawArgs[0].toLowerCase() : null;
// Anything else is the start of a prompt: comedy "why do the tests fail?" (asks it, then stays in the chat; with -p it
// answers and exits).
const cmd = first && COMMANDS.has(first) ? first : null;

// comedy acp: Comedy Harness as an ACP agent for IDEs (lib/acp.js). It runs before the server loads, so stdout
// carries nothing but the protocol; each IDE session is its own `cli.js run --input-format stream-json` process.
// --data <folder> is the data folder the chats, settings and keys live in (the desktop app's, when it registered).
if (cmd === 'acp') {
  const di = rawArgs.indexOf('--data');
  if (di > 0 && rawArgs[di + 1]) process.env.COMEDY_DATA = path.resolve(rawArgs[di + 1]);
  const { runAcpStdio } = await import('./lib/acp.js');
  let version = '1.0.0';
  try { version = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version || version; } catch { /* keep */ }
  await runAcpStdio({ cliPath: fileURLToPath(import.meta.url), nodePath: process.execPath, version, dataDir: process.env.COMEDY_DATA || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data') });
  process.exit(0);
}
if (cmd !== 'serve') process.env.COMEDY_NO_LISTEN = '1';
else {
  const portIdx = rawArgs.indexOf('--port');
  if (portIdx >= 0 && rawArgs[portIdx + 1]) process.env.COMEDY_PORT = rawArgs[portIdx + 1];
}

const srv = await import('./server.js');
await srv.ready;
// Hidden plugins (wordplay decoder, joke sense): the same ones every model in the app gets.
const { hiddenRules, readMessage, checkReply, redoNote, fixReply, tidyReply, weakModel, brainRule, bugSweepNote } = await import('./public/plugins/index.js');
const { REPORT_RULE, REPORT_RULE_LEAN, BUGFIX_RULE, BUGFIX_RULE_LEAN, BUGFIX_RULE_PLAN, BUGFIX_RULE_CHAT, OPTIMIZE_RULE, OPTIMIZE_RULE_LEAN, hasReport, reportFacts, reportText, missingFromReport } = await import('./public/report.js');
const { LOOKUP_RULE, LOOKUP_RULE_LEAN, knowledgeGap, resultsMention, lookupNote, lookupEmpty, MCP_WORDS, mcpNote, mcpLine } = await import('./public/lookup.js');
const { LANGUAGE_RULE, SHIP_RULE, SHIP_RULE_LEAN, SHIP_PLAN_RULE, SHIP_CHAT_RULE, BUILD_APP_RE, NO_SHIP_RE, CODE_IN_CHAT_RE, CLAIMS_BUILT_RE, UI_REQUEST_RE } = await import('./public/textrules.js');
const { shipState } = await import('./lib/ship.js');
const { repairToolCall, callKey, repeatNote, repeatSeen, rescueTextCalls, TOOL_ALIASES, TOOL_TRIGGERS, parseLooseJson, failKey, sameAttemptNote, failStreakNote, reaDefs, REA_WORDS, mcpDefs, mcpWanted, mcpName } = await import('./public/toolrepair.js');
const { turnFlags, EDIT_RULE, TEST_RULE, EDIT_RULE_LEAN, TEST_RULE_LEAN } = await import('./public/integrity.js');
const { taskGoal, crumb, doneSoFar, anchorNote, failed: stepFailed, stallReason, NUDGE, renamesIn, unfinishedNote, cleanEcho, ECHO_RE } = await import('./public/steer.js');
const { compactTools, schemaProfile } = await import('./public/schema.js');
const { quickAsk, quickMath } = await import('./public/quickask.js');
const { isStaticServer, previewNote, previewRule, previewForFileUrl } = await import('./public/preview.js');
const { asksAbout, abilityNote } = await import('./public/abilities.js');
const { intentText } = await import('./public/plugins/intents.js'); // what a message asks for, in any language
const { aiLanguageLine } = await import('./public/i18n.js'); // Settings → Language
const { parseArgs, toAnthropic, toResponses, effortParams, isEffortError, fitThinking, anthropicCache, isCacheError, stripCache, sseJson, ndjson } = await import('./public/wire.js'); // the cloud wire formats, shared with the app
const { matchRule } = await import('./public/permrules.js');
const { vetMemory, REMEMBER_TOOL_DESCRIPTION } = await import('./public/memory.js');
const { recallChats, SEARCH_CHATS_DESCRIPTION } = await import('./public/textrules.js');
const { studioToolDefs, STUDIO_READ } = await import('./public/studio.js');
const { NOTE_TOOL_DEFS, NOTE_READ } = await import('./public/notes.js');
const { projectNotesBrief, projectNotesLog } = await import('./lib/projectnotes.js'); // the project's notes in Obsidian, as in the app
const { userRules, plainFacts, logEntry, replyGist, loggable } = await import('./public/projectnotes.js');
let cliTurnLogs = []; // this message's tool logs (a Stop hook can send the agent back for another run): the project log entry
const { estimateTokens, resultBudget, fitText, planCompaction, stepCrumbs, SUMMARY_PROMPT, transcriptText, summaryBudget, digestText, cleanSummary, mergeSummary, usageFrom, addUsage, usageLine, COMPACT_AT, COMPACT_TO, requestNeed, untilCompact, countdownText, tokensShort } = await import('./public/context.js');
// This run's tokens (every model call, helpers' included) and the rolling summary of what was compacted.
const cliUsage = { total: null };
let cliSummary = '';

// Ollama's context window, sized to the prompt (see ollamaCtx in app.js): Ollama silently cuts the start of a
// prompt that does not fit, and that is where the instructions and tools are. How far it may grow is what this PC
// holds for the model, worked out from what Ollama reports (lib/ollamactx.js: the model's own limit, its size, its
// KV cache per token and the GPU), the same numbers the app uses. It grows in 8k steps and never shrinks in this run
// (each change reloads the model).
const cliLimits = new Map(); // model name -> { max, auto, params, why }
async function cliLoadLimits(model) {
  if (model?.provider !== 'ollama' || cliLimits.has(model.name)) return;
  try { for (const [n, x] of Object.entries((await srv.ollamaLimits()).models)) if (!x.error) cliLimits.set(n, x); } catch { /* Ollama down: the old rule */ }
  if (!cliLimits.has(model.name)) cliLimits.set(model.name, {});
}
function cliCap(model) {
  const base = srv.settings.contextLength || 8192;
  const l = cliLimits.get(model.name) || {};
  const cap = Math.max(base, l.auto || Math.min(l.max || 32768, 32768));
  return l.max ? Math.min(l.max, cap) : cap;
}
let cliCtx = 0;
async function cliOllamaCtx(model, messages, toolDefs) {
  await cliLoadLimits(model);
  // Starts small (16k at most) and grows with the prompt: a big Settings number raises how far it may grow, not where
  // it starts (as in the app: a 128k window loaded gemma4:e4b 4.5 s slower and ran it at a third of the speed).
  const base = Math.min(srv.settings.contextLength || 8192, 16384);
  const cap = cliCap(model);
  const need = Math.ceil((JSON.stringify(messages).length + JSON.stringify(toolDefs || []).length) / 3) + 4096;
  cliCtx = Math.min(cap, Math.max(base, Math.ceil(need / 8192) * 8192, cliCtx));
  return cliCtx;
}

// ANSI theme comes from lib/cli-ui.js (imported as C).

function parseFlags(argv) {
  const opts = { rest: [], unknown: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = argv[i + 1];
    if (a === '--mode' && next) opts.mode = argv[++i];
    else if (a === '--perm' && next) opts.perm = argv[++i];
    else if (a === '--model' && next) opts.model = argv[++i];
    else if ((a === '--dir' || a === '-C') && next) { const d = argv[++i]; opts.dir = /^ssh:\/\//i.test(d) ? d : path.resolve(d); } // ssh://user@host/path: an SSH project
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else if ((a === '--max-turns' || a === '--max-steps') && next) opts.maxTurns = Math.max(1, Math.min(200, parseInt(argv[++i], 10) || 25));
    else if (a === '--effort' && next) opts.effort = String(argv[++i]).toLowerCase().replace(/^auto$/, 'on');
    else if (a === '--print' || a === '-p') opts.print = true;
    else if (a === '--output-format' && next) opts.format = String(argv[++i]).toLowerCase();
    else if (a === '--json') opts.format = 'json';
    else if (a === '--continue' || a === '-c') opts.cont = true;
    else if ((a === '--resume' || a === '-r') && next && !next.startsWith('-')) opts.resume = argv[++i];
    else if (a === '--resume' || a === '-r') opts.resume = 'pick';
    else if (a === '--no-save') opts.noSave = true;
    else if (a === '--dry-run' || a === '--uninstall' || a === '--doctor') opts[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = true; // comedy setup-ide
    else if (a === '--ablate') opts.ablate = true;
    else if (a === '--title' && next) opts.title = String(argv[++i]).slice(0, 120);
    else if (a === '--automation' && next) opts.automation = String(argv[++i]).slice(0, 80); // run by the server's scheduler
    // Permission rules for this run only (the "flag" scope, public/permrules.js): --allow "run_command(npm test)"
    else if (['--allow', '--ask', '--deny'].includes(a) && next) (opts.rules ||= []).push(`${a.slice(2)} ${argv[++i]}`);
    else if ((a === '--allowedTools' || a === '--allowed-tools') && next) (opts.rules ||= []).push(...String(argv[++i]).split(/[,\s]+/).filter(Boolean).map((t) => `allow ${t}`));
    else if ((a === '--disallowedTools' || a === '--disallowed-tools') && next) (opts.rules ||= []).push(...String(argv[++i]).split(/[,\s]+/).filter(Boolean).map((t) => `deny ${t}`));
    else if (a === '--fallback-model' && next) opts.fallback = String(argv[++i]).split(',').map((x) => x.trim()).filter(Boolean);
    else if (a === '--max-budget-usd' && next) opts.budget = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--json-schema' && next) opts.jsonSchema = String(argv[++i]);
    else if (a === '--advisor' && next) opts.advisor = String(argv[++i]);
    else if (a === '--fast') opts.fast = true;
    else if (a === '--bg' || a === '--background') opts.bg = true;
    else if (a === '--session-id' && next) opts.sessionId = String(argv[++i]);
    else if (a === '--fork-session') opts.fork = true;
    else if (a === '--from-pr' && next) opts.fromPr = String(argv[++i]);
    else if (a === '--input-format' && next) opts.inputFormat = String(argv[++i]).toLowerCase();
    else if (a === '--permission-prompt-tool' && next) opts.permTool = String(argv[++i]);
    else if (a === '--include-partial-messages') opts.partial = true;
    else if (a === '--include-hook-events') opts.hookEvents = true;
    else if (a === '--bare') opts.profile = 'bare';
    else if (a === '--safe-mode') opts.profile = 'safe';
    else if (a === '--restricted') opts.profile = 'restricted';
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-v') opts.version = true;
    else if (a === '-') opts.stdin = true; // read the prompt from what is piped in
    else if (a.startsWith('-') && a.length > 1) opts.unknown.push(a);
    else opts.rest.push(a);
  }
  return opts;
}
// --output-format json / stream-json: the human-readable lines go to stderr, plain (no colours), and stdout carries
// only JSON: one result object, or one event per line (init, assistant, tool_use, tool_result, result).
let JSON_MODE = '';
const realStdout = process.stdout.write.bind(process.stdout);
function useJsonOutput(format) {
  JSON_MODE = format;
  setColorEnabled(false);
  process.stdout.write = (chunk, ...rest) => process.stderr.write(chunk, ...rest);
  console.log = (...a) => process.stderr.write(`${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
}
const emit = (ev) => { if (JSON_MODE === 'stream-json') realStdout(`${JSON.stringify(ev)}\n`); };

function showHelp() {
  console.log(renderHelp(srv.APP_VERSION));
}

function normalizePerm(p) {
  if (!p) return srv.settings.permissions?.toolApproval || srv.settings.permissionPreset || 'reads';
  const v = p.toLowerCase();
  if (['dont-ask', 'dontask', 'dont_ask'].includes(v)) return 'dontask';
  return v === 'turbo' ? 'all' : ['all', 'workspace', 'reads', 'ask', 'sandbox', 'auto'].includes(v) ? v : 'reads';
}

const CLI_TOOL_DEFS = [
  { name: 'list_dir', description: 'List directory contents; depth 2-4 shows a tree. Generated folders (node_modules, dist, .git, caches, .gitignore) are marked, not opened', parameters: { type: 'object', properties: { path: { type: 'string' }, depth: { type: 'integer' } } } },
  { name: 'read_file', description: 'Read text file with line numbers', parameters: { type: 'object', properties: { path: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' } }, required: ['path'] } },
  { name: 'write_file', description: 'Create a NEW file (folders are made as needed). Change an existing file with edit_file: overwriting one is refused unless this session made it or the user asked for a rewrite.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  { name: 'edit_file', description: 'Change part of an existing file: old_string (copied exactly from read_file, without the line numbers; enough lines to match one place) and new_string, or start_line/end_line from your latest read_file and new_string. Small slips in spaces, indentation or quotes are forgiven when they still point to one place; not found shows the closest lines.', parameters: { type: 'object', properties: { path: { type: 'string' }, old_string: { type: 'string' }, new_string: { type: 'string' }, replace_all: { type: 'boolean' }, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, required: ['path', 'new_string'] } },
  { name: 'multi_edit', description: 'Several surgical edits to one file, in order; if one does not fit, nothing changes', parameters: { type: 'object', properties: { path: { type: 'string' }, edits: { type: 'array', items: { type: 'object', properties: { old_string: { type: 'string' }, new_string: { type: 'string' }, replace_all: { type: 'boolean' } }, required: ['old_string', 'new_string'] } } }, required: ['path', 'edits'] } },
  { name: 'apply_patch', description: 'Change several files with one patch (*** Begin Patch / *** Update File: path with @@ hunks / *** Add File / *** Delete File / *** End Patch, or a unified diff). Checked in full before anything is written.', parameters: { type: 'object', properties: { patch: { type: 'string' } }, required: ['patch'] } },
  { name: 'find_tool', description: 'Find and load a tool you do not have yet: describe what you want to do, or give exact names separated by commas. The tools found stay loaded for this session.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'find_guide', description: 'Load a step-by-step guide when your task needs one: its name or words for the task ("good ui", "installer", "big project", "git").', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'manage_mcp', description: 'MCP (Model Context Protocol) servers: list them (with their tools and state), add one (url alone is enough: the server\'s address, like "https://mcp.context7.com/mcp"; or command: the command line from the server\'s README, like "npx -y @modelcontextprotocol/server-memory". name is optional: derived from the url or package when missing. env/headers for its variables), connect (start or restart one; with a url for a server not added yet, it adds it; also allows a project .mcp.json server), or remove one. A server that signs in with OAuth opens the user\'s browser automatically and waits for the sign-in. The user approves before a server starts, and a download asks first. Its tools then work as mcp_<server>_<tool>.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'connect', 'remove'] }, name: { type: 'string', description: 'Short server name, like memory or github (optional: derived from the url or command)' }, command: { type: 'string', description: 'add: the command line that starts it' }, args: { type: 'array', items: { type: 'string' }, description: 'add: arguments, if not in command' }, url: { type: 'string', description: 'add or connect: the server\'s address (Streamable HTTP or SSE); alone it is enough' }, env: { type: 'object', description: 'add: variables, like {"API_KEY": "..."}; only values the user gave you' }, headers: { type: 'object', description: 'add: HTTP headers for a url server, like {"Authorization": "Bearer ..."}; only values the user gave you' } }, required: ['action'] } },
  // Built-in vision and EveryInk's picture tools (lib/vision/): image files in the terminal.
  { name: 'look_at_image', description: 'Built-in pixel-exact vision tool for image files (works both when you cannot see images AND for exact pixel measurements/zoom/diffs): measures dimensions, EXIF/PNG metadata, background, main subject, layout dividers, areas/shapes with text margins/centering, tables, OCR text with boxes & WCAG contrast, hex/RGB palette, colour map, ASCII art, and two-image visual/text diffs. Zoom with region, auto-zoom to text with find_text, sample exact colors with points, compare two files with compare.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'The image file' }, compare: { type: 'string', description: 'Optional second image file to pixel-diff and text-diff against path' }, region: { type: 'string', description: 'Zoom in: "x,y,width,height", "x 300-400, y 200-228", "0%,0%,50%,50%", or words like "top half", "top 20%", "bottom-right", "centre"' }, find_text: { type: 'string', description: 'Find matching OCR text and auto-zoom into its region' }, points: { type: 'string', description: 'Exact colors at points: "x,y; x,y"' }, show: { type: 'string', enum: ['summary', 'layout', 'ascii', 'outlines', 'colors', 'grid', 'text', 'diff', 'all'] } }, required: ['path'] } },
  { name: 'read_image_text', description: 'Read the text in an image file (offline OCR with clean-up passes for small, pixel, handwritten and dark-mode text)', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'detect_palette', description: 'The color palette of an image file: main colors as hex codes with their share', parameters: { type: 'object', properties: { path: { type: 'string' }, count: { type: 'integer' }, method: { type: 'string', enum: ['auto', 'dominant', 'exact'] } }, required: ['path'] } },
  { name: 'run_e2e', description: "Run the project's end-to-end tests: plain-language specs in .comedy/tests/<name>.test.md, each step a line like - open /login, - type \"ada@example.com\" into \"Email\", - click \"Sign in\", - see \"Welcome\", - not see \"Error\", - url contains /home, - press Enter, - select \"Red\" in \"Colour\", - check \"I agree\", - wait for \"Done\", - screenshot, - js <expression that must be true>. Header lines: base: http://localhost:PORT, allow: hosts the page may reach (only this PC by default), viewport: 390x844; ## Name starts another test. They run in a headless Chrome or Edge with a throwaway profile; a failed step gives the reason and a screenshot. Start the dev server first (manage_task).", parameters: { type: 'object', properties: { spec: { type: 'string', description: 'One spec (its name, or its file); default: all' }, base: { type: 'string', description: 'Where relative addresses go, when the spec has no base:' }, headed: { type: 'boolean', description: 'Show the browser window' } } } },
  { name: 'run_code', description: "Code mode: JavaScript that does many steps in one go by calling tools; big results stay in the code and only what you console.log or return comes back to you. The app's tools: `await tools.read_file({ path })` (also list_dir, search_files, write_file, edit_file, multi_edit, apply_patch, run_command, lsp, web_search, web_fetch, look_at_image, github_prs…; they return text). Every MCP and REA tool: `await servers.<server>.<tool>(input)` (JSON answers come back as objects to filter). Find tools without loading them all: `await listServers()`, `await searchTools('spreadsheet', 'name' | 'description' | 'full')`, `await describeTool(name)`, or `await fs.ls('servers/<server>')` and `await fs.read('servers/<server>/<tool>.js')`. Keep files between runs in workspace/ (`fs.write`, `fs.read`, `fs.readJson`, `fs.ls`), small values with `store(key, value)` / `load(key)`, and reusable functions with `saveSkill(name, code, description)` then `const m = await importSkill(name)`. A call that needs the user's OK fails inside code (call that tool directly), but MCP tools the code names are asked once for the whole run. No file, network or program access except through these. The last expression (or what code with await returns) is the result; names stay between runs in this chat; reset: true starts fresh. private: true shows emails, phone and card numbers to you as tokens like [EMAIL_1] (pass a token to a tool as it is). workflow: run a saved workflow (.comedy/workflows/<name>.js) with input; workflow 'list' lists them.", parameters: { type: 'object', properties: { code: { type: 'string', description: 'JavaScript to run' }, workflow: { type: 'string', description: 'A saved workflow to run instead of code ("list" lists them)' }, input: { type: 'object', description: 'The workflow\'s input (it sees it as input)' }, timeout: { type: 'number', description: 'Seconds before it is stopped (default 60, at most 300)' }, private: { type: 'boolean', description: 'Hide personal data (emails, phone and card numbers) from you as tokens' }, reset: { type: 'boolean', description: 'Forget the variables of earlier runs' } } } },
  { name: 'lsp', description: "Code intelligence from a language server (TypeScript, JavaScript, Python): action diagnostics (the file's errors and warnings), definition (where a name is defined), references (every place it is used), hover (its type and docs), symbols (a file's outline, or query for a project-wide search), rename_preview (every place a rename would change; you then make the edits). Point at the name with symbol, or with line and column.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['diagnostics', 'definition', 'references', 'hover', 'symbols', 'rename_preview'] }, path: { type: 'string', description: 'The file' }, symbol: { type: 'string', description: 'The name to look up (its first place in the file)' }, line: { type: 'number' }, column: { type: 'number' }, query: { type: 'string', description: 'symbols without path: search the project' }, new_name: { type: 'string', description: 'rename_preview: the new name' } }, required: ['action'] } },
  { name: 'search_files', description: 'Search code/files by regex', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' }, glob: { type: 'string' } }, required: ['pattern'] } },
  { name: 'batch_tools', description: 'Run read-only tools in parallel', parameters: { type: 'object', properties: { calls: { type: 'array', items: { type: 'object' } } }, required: ['calls'] } },
  { name: 'schedule_task', description: 'Schedule an automation: a prompt Comedy Harness runs by itself, in a fresh chat with no one watching (anything that needs approval is answered no).', parameters: { type: 'object', properties: { name: { type: 'string' }, prompt: { type: 'string' }, every: { type: 'string', description: 'Minutes (15, 30, 60, 360), daily, once, or cron' }, time: { type: 'string', description: 'HH:MM when every=daily' }, cron: { type: 'string', description: 'every=cron: 5 fields, minute hour day month weekday, like "0 9 * * MON-FRI"' }, at: { type: 'string', description: 'every=once: the date and time, like 2026-12-01T09:00' } }, required: ['name', 'prompt'] } },
  { name: 'run_command', description: 'Run a shell command in the working folder (PowerShell on Windows unless shell says otherwise)', parameters: { type: 'object', properties: { command: { type: 'string' }, timeout_seconds: { type: 'integer', description: 'Default 120, max 600' }, shell: { type: 'string', enum: ['powershell', 'bash', 'cmd', 'wsl'], description: 'Leave out for the default. bash = Git Bash, wsl = Linux (when installed)' } }, required: ['command'] } },
  { name: 'web_search', description: 'Search web via DuckDuckGo/Wikipedia', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'web_fetch', description: 'Fetch URL as Markdown and links', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } },
  { name: 'web_interact', description: 'Built-in browser: snapshot reads the page with element refs ([ref=e1]); click/type/select/check/press act by ref and return a fresh snapshot. navigate/open/tabs/focus/close, back/forward/reload, wait, screenshot, extract, evaluate, console, network, dialog. Legacy target ("[3]", CSS selector, visible text) still works. Never bypass CAPTCHAs or type passwords the user did not give.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'focus', 'close', 'navigate', 'back', 'forward', 'reload', 'snapshot', 'find', 'click', 'hover', 'type', 'fill', 'press', 'select', 'check', 'scroll', 'wait', 'screenshot', 'extract', 'links', 'console', 'network', 'evaluate', 'dialog'] }, url: { type: 'string' }, tab: { type: 'string' }, ref: { type: 'string' }, target: { type: 'string' }, text: { type: 'string' }, value: { type: 'string' }, submit: { type: 'boolean' }, key: { type: 'string' }, direction: { type: 'string' }, amount: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, query: { type: 'string' }, selector: { type: 'string' }, ms: { type: 'number' }, timeout_ms: { type: 'number' }, full: { type: 'boolean' }, js: { type: 'string' }, accept: { type: 'boolean' }, checked: { type: 'boolean' }, label: { type: 'string' } }, required: ['action'] } },
  { name: 'package_app', description: 'Make an app you built ready to ship: writes update.bat in the app folder (one double-click updates everything: closes the app, git pull in a git repository, updates dependencies, rebuilds the app and the installer; "update.bat nopause" skips the pause at the end) and installer scripts that update.bat packs into installer\\<name>-Setup-<version>.exe with Windows\' own IExpress. Call it when you finish building an app, then run "update.bat nopause".', parameters: { type: 'object', properties: {
    name: { type: 'string', description: 'The app\'s name as the user sees it' },
    folder: { type: 'string', description: 'The app\'s folder, relative to the working folder (default: the working folder)' },
    launch: { type: 'string', description: 'What the Start menu shortcut opens, e.g. "index.html", "My App.exe", "main.py", "index.js"' },
    version: { type: 'string' },
    update: { type: 'array', items: { type: 'string' }, description: 'Commands that update the dependencies; "call" before npm/npx. Default: guessed from package.json or requirements.txt' },
    build: { type: 'array', items: { type: 'string' }, description: 'Commands that build the app. Default: npm run build if package.json has it' },
    output: { type: 'string', description: 'The build output folder to install. Leave out to install the app folder itself' },
    files: { type: 'array', items: { type: 'string' }, description: 'Instead of output: the files and folders to install, inside the app folder ("index.html", not "my-app/index.html")' },
    exe: { type: 'string', description: 'The app\'s .exe, closed before updating and installing' },
    desktop: { type: 'boolean', description: 'Also add a desktop shortcut (default true)' },
    overwrite: { type: 'boolean', description: 'Replace an existing update.bat and installer scripts (read them first)' },
  }, required: ['name', 'launch'] } },
  // The rest of the app's tools, so the terminal agent can do what the app's can (run_command's own results point
  // to manage_task, and the guides name todo_write, ask_user and delegate_task).
  { name: 'manage_task', description: 'Start, inspect, send stdin to, or kill background terminal processes (action: start|list|status|send_input|kill).', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['start', 'list', 'status', 'send_input', 'kill'] }, command: { type: 'string' }, task_id: { type: 'string' }, input: { type: 'string' } }, required: ['action'] } },
  { name: 'notebook_edit', description: 'Change one cell of a Jupyter notebook (.ipynb): replace its source, insert a new cell after it, or delete it. read_file shows a notebook as numbered cells.', parameters: { type: 'object', properties: { path: { type: 'string' }, cell: { type: 'integer', description: 'Cell number from read_file (1 = first); 0 with insert puts the new cell first' }, action: { type: 'string', enum: ['replace', 'insert', 'delete'] }, source: { type: 'string', description: 'The cell text (replace and insert)' }, cell_type: { type: 'string', enum: ['code', 'markdown', 'raw'] } }, required: ['path', 'cell'] } },
  { name: 'create_artifact', description: 'Save an artifact in .comedy/artifacts (the app shows it in its Artifacts pane). type: markdown (a report), html (an interactive page), mermaid (a diagram), chart (content is a Chart.js config in JSON: { "type": "bar", "data": { "labels": [...], "datasets": [{ "label": "...", "data": [...] }] } }), table (CSV with a header line, or JSON rows), slides (Markdown, one slide per part between lines with only ---). The same title again saves a new version.', parameters: { type: 'object', properties: { title: { type: 'string' }, type: { type: 'string', enum: ['markdown', 'html', 'mermaid', 'chart', 'table', 'slides'] }, content: { type: 'string' }, summary: { type: 'string' } }, required: ['title', 'content'] } },
  { name: 'create_skill', description: 'Save a reusable guide (SKILL.md): in the project (.agents/skills, the default) or for every project of this user (scope user).', parameters: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' }, content: { type: 'string' }, scope: { type: 'string', enum: ['workspace', 'user'] } }, required: ['name', 'content'] } },
  { name: 'todo_write', description: 'Create or update the task list shown to the user. Send the full list each time.', parameters: { type: 'object', properties: { todos: { type: 'array', items: { type: 'object', properties: { content: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } }, required: ['content', 'status'] } } }, required: ['todos'] } },
  { name: 'ask_user', description: 'Ask the user a question when you truly need their decision. Optionally offer short answer options.', parameters: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } } }, required: ['question'] } },
  { name: 'monitor', ...{ description: 'Wait until something happens instead of checking by hand: a command\'s output, a file\'s content, or a background task\'s log (task_id) matching "until" (a regular expression). Checks every interval_seconds, for at most timeout_seconds (600).', parameters: { type: 'object', properties: { until: { type: 'string', description: 'A regular expression for what to wait for' }, command: { type: 'string' }, path: { type: 'string' }, task_id: { type: 'string' }, timeout_seconds: { type: 'integer' }, interval_seconds: { type: 'integer' } }, required: ['until'] } } },
  { name: 'schedule_wakeup', ...{ description: 'Continue this chat later by yourself (a build that takes an hour, a deploy to check tomorrow): Comedy Harness runs your note as the next message at that time, in this chat, with no one watching (anything that needs approval is answered no).', parameters: { type: 'object', properties: { minutes: { type: 'integer', description: 'How long from now (1 to 10080)' }, note: { type: 'string', description: 'What to do then, as a message to yourself' } }, required: ['minutes', 'note'] } } },
  { name: 'memory_list', description: 'List the long-term memories this chat sees (for every project, and this project\'s own), with their ids.', parameters: { type: 'object', properties: { scope: { type: 'string', enum: ['all', 'global', 'project'] } } } },
  { name: 'memory_read', description: 'Read one long-term memory by id, with when and by whom it was saved.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'memory_write', description: 'Save a long-term memory, or rewrite one (give its id). One short sentence: a lasting fact, preference or rule about the user or this project.', parameters: { type: 'object', properties: { text: { type: 'string' }, id: { type: 'string' }, category: { type: 'string', enum: ['preference', 'fact', 'project', 'rule', 'note'] }, scope: { type: 'string', enum: ['global', 'project'] } }, required: ['text'] } },
  { name: 'memory_forget', description: 'Delete one long-term memory by id (when it is wrong or out of date).', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'remember', description: REMEMBER_TOOL_DESCRIPTION, parameters: { type: 'object', properties: { text: { type: 'string', description: 'One short sentence' }, category: { type: 'string', enum: ['preference', 'fact', 'project', 'rule', 'note'] } }, required: ['text'] } },
  { name: 'search_chats', description: SEARCH_CHATS_DESCRIPTION, parameters: { type: 'object', properties: { query: { type: 'string', description: 'Key words of what the user is referring to' } }, required: ['query'] } },
  { name: 'delegate_task', description: 'Hand a self-contained sub-task to a helper agent with its own fresh context. Give it complete instructions in the task text. agent: one of the project\'s custom helper agents, when one fits. isolation "worktree": the helper works in its own Git copy of the project (on a branch); its changes come back as a branch to merge.', parameters: { type: 'object', properties: { task: { type: 'string', description: 'Complete instructions for the helper' }, agent: { type: 'string', description: 'Optional: the name of a custom helper agent' }, isolation: { type: 'string', enum: ['none', 'worktree'] } }, required: ['task'] } },
  // Dice, coin, the exact calculator and Office files (lib/studio.js), and Obsidian notes (lib/obsidian.js).
  ...Object.entries(studioToolDefs({})).filter(([n]) => !['look_at_image', 'read_image_text', 'detect_palette'].includes(n)).map(([name, d]) => ({ name, description: d.description, parameters: d.parameters })),
  ...Object.entries(NOTE_TOOL_DEFS).map(([name, d]) => ({ name, description: d.description, parameters: d.parameters })),
  // Built-in GitHub, Environment, Preview Dev-Server, Desktop Utility & MCP Resource tools (public/extra-tools.js).
  ...EXTRA_TOOL_DEFS.filter((t) => !['cron_create', 'cron_list', 'cron_delete', 'list_agents', 'enter_plan_mode', 'exit_plan_mode'].includes(t.name)),
];

const CLI_READ_ONLY = new Set(['lsp', 'list_dir', 'read_file', 'search_files', 'batch_tools', 'web_search', 'web_fetch', 'use_skill', 'find_guide', 'find_tool', 'look_at_image', 'read_image_text', 'detect_palette', 'search_chats', 'todo_write', 'ask_user', ...STUDIO_READ, ...NOTE_READ, ...EXTRA_PLAN_TOOLS]);
// What only touches Comedy Harness itself (the task list, a question, a memory): never asked about.
const CLI_HARNESS = new Set(['todo_write', 'ask_user', 'remember', 'search_chats', 'delegate_task', 'schedule_task', 'memory_list', 'memory_read', 'memory_write', 'memory_forget', 'schedule_wakeup', 'present_files', 'push_notification']);
const CLI_PARALLEL = new Set(['list_dir', 'read_file', 'search_files', 'batch_tools', 'web_search', 'web_fetch', 'find_guide']); // may start together (they only read)
// The everyday tools; the rest load when called by name or found with find_tool, and stay loaded for this run (the
// same partial catalog as the app, see toolsFor in app.js).
const CLI_CORE = new Set(['list_dir', 'read_file', 'search_files', 'write_file', 'edit_file', 'run_command', 'run_e2e', 'find_tool', 'find_guide', 'web_search', 'web_fetch', 'todo_write', 'ask_user', 'delegate_task']);
const CLI_HINTS = { computer: "use the user's Windows computer: screenshot, click, type, keys, windows, zoom, measure", create_image: 'picture, logo or .ico app icon from SVG or HTML', create_sound: 'sound effect, alarm or music (.wav), or a sound module for an app', create_video: 'animation or video (mp4, webm, gif) with a soundtrack', create_3d: '3D with Three.js: a 3D picture or video, or a model file (.glb, .stl, .obj)',
  look_at_image: 'see or measure an image file: built-in vision, zoom, points, diff', read_image_text: 'text in an image', detect_palette: 'colors of an image', multi_edit: 'many edits, one file', apply_patch: 'patch several files', batch_tools: 'parallel reads', web_interact: 'click and fill web pages', package_app: 'update.bat + installer', manage_mcp: 'add or connect MCP servers',
  manage_task: 'background processes', notebook_edit: 'Jupyter notebook cells', lsp: 'errors, definitions, references, renames', run_code: 'many steps in one go (JavaScript), workflows', create_artifact: 'HTML page, diagram or report', create_skill: 'save a guide', remember: 'save a memory', search_chats: 'earlier chats',
  github_prs: 'GitHub pull requests (list, view, create, merge, auto-merge, review, inline comments)', github_issues: 'GitHub issues (list, view, create, comment)', github_checks: 'GitHub CI checks, Actions runs, failed job logs, rerun', github_watch_pr: 'watch a PR with auto-fix CI and auto-archive', github_repos: 'list, search, or clone GitHub repos',
  manage_environment: 'Local/Worktree/SSH/WSL environments, env vars, setup scripts', preview_start: 'start dev server from launch.json', preview_stop: 'stop dev server', preview_list: 'list dev servers & configs', preview_logs: 'dev server logs', preview_inspect: 'inspect DOM element & CSS styles', preview_resize: 'emulate mobile/tablet/desktop viewport', preview_snapshot: 'accessibility snapshot', preview_screenshot: 'browser screenshot', preview_console_logs: 'browser console', preview_network: 'browser network', preview_click: 'click in preview', preview_fill: 'fill preview form', preview_eval: 'run JS in preview',
  read_clipboard: 'read clipboard', write_clipboard: 'copy to clipboard', list_windows: 'list open windows', open_application: 'open an app by name (one already open comes to the front), a file or a URL', present_files: 'show clickable files to user', push_notification: 'desktop notification', mcp_resources: 'list/read MCP server resources',
  roll_dice: 'dice', flip_coin: 'coin', calculate: 'exact math', create_presentation: 'PowerPoint', create_document: 'Word', create_spreadsheet: 'Excel', note_create: 'Obsidian note', note_append: 'add to a note', note_read: 'read a note', note_search: 'search the vault', note_folders: 'vault folders', note_link: 'link notes' };
const cliActive = new Set(); // in the order they were loaded: a new one goes at the end of the tool list
const cliUsedAt = new Map(); // name -> when it was last used
let cliTick = 0;
// Loaded extras stay loaded, but only the 8 used most recently (the app's MAX_ACTIVE): a long session in the terminal
// does not regrow the request with every tool it ever touched. One used again keeps its place, so the start of the
// request (the tool list) stays the same and the model's prompt cache still fits it.
function cliActivate(n) {
  if (!n) return;
  cliActive.add(n); cliUsedAt.set(n, ++cliTick);
  while (cliActive.size > 8) {
    let old = '';
    for (const x of cliActive) if (x !== n && (!old || (cliUsedAt.get(x) || 0) < (cliUsedAt.get(old) || 0))) old = x;
    if (!old) break;
    cliActive.delete(old); cliUsedAt.delete(old);
  }
}
// REA's tools are one entry, not 255 names: find_tool finds the right ones.
const cliCatalog = (later) => {
  const rea = later.filter((t) => t.name.startsWith('rea_')).length;
  const mcp = new Map();
  for (const t of later) { const i = CLI_MCP.get(t.name); if (i) (mcp.get(i.server) || mcp.set(i.server, []).get(i.server)).push(t.name); }
  const mcpLines = [...mcp].map(([server, list]) => { const p = CLI_MCP.get(list[0]).prefix; return `${p}_* (MCP server "${server}": ${list.length} tool${list.length === 1 ? '' : 's'}: ${list.slice(0, 6).map((n) => n.slice(p.length + 1)).join(', ')}${list.length > 6 ? ', …' : ''})`; });
  return [...later.filter((t) => !t.name.startsWith('rea_') && !CLI_MCP.has(t.name)).map((t) => `${t.name}${CLI_HINTS[t.name] ? ` (${CLI_HINTS[t.name]})` : ''}`),
    ...mcpLines,
    ...(rea ? [`rea_* (REA, Reverse Engineer Anything: ${rea} tools for apps, binaries, packages and web pages; find_tool finds the right ones)`] : [])].join(', ');
};
// Other MCP servers (lib/mcpservers.js): their tools join the catalog as mcp_<server>_<tool>, and each asks before it
// runs (not with --perm turbo).
const CLI_MCP = new Map(); // tool name -> { server, tool, readOnly, prefix }
let cliMcpServers = [];
async function loadCliMcp(workspace, wait = 15000) {
  try {
    const r = await srv.mcpToolList(workspace, { wait });
    for (let i = CLI_TOOL_DEFS.length - 1; i >= 0; i--) if (CLI_MCP.has(CLI_TOOL_DEFS[i].name)) CLI_TOOL_DEFS.splice(i, 1);
    CLI_MCP.clear();
    for (const d of mcpDefs(r.servers)) {
      CLI_TOOL_DEFS.push({ name: d.name, description: d.description, parameters: d.parameters });
      CLI_MCP.set(d.name, { server: d.server, tool: d.tool, readOnly: d.readOnly, prefix: `mcp_${r.servers.find((x) => x.name === d.server)?.slug || ''}` });
    }
    cliMcpServers = r.servers;
    // A server set up with alwaysLoad (CodeGraph in an indexed project) has its tools loaded from the start.
    for (const x of r.servers) if (x.alwaysLoad) for (const d of x.toolDefs || []) cliActivate(d.name);
    return r.servers;
  } catch { return []; }
}
const cliMcpSummary = () => cliMcpServers.filter((x) => (x.toolDefs || []).length).map((x) => ({ name: x.name, tools: x.toolDefs.length, prefix: `mcp_${x.slug}_*` }));
// A built-in server's own short note (CodeGraph in an indexed project: explore first), when its tools are loaded.
const cliBuiltInNotes = (mode) => (mode === 'chat' ? '' : cliMcpServers.filter((x) => x.builtIn && x.alwaysLoad && x.instructions && (x.toolDefs || []).length).map((x) => `\n${x.instructions}`).join(''));
// REA (Reverse Engineer Anything), built in: the installed REA's tools join the catalog as rea_<name> (loadCliRea).
const CLI_REA_RISKY = new Set();
async function loadCliRea() {
  try {
    const r = await srv.reaToolList();
    if (!r.found || !r.tools.length) return 0;
    for (const d of reaDefs(r.tools)) {
      if (CLI_TOOL_DEFS.some((t) => t.name === d.name)) continue;
      CLI_TOOL_DEFS.push({ name: d.name, description: d.description, parameters: d.parameters }); // no extra keys: providers reject them
      if (d.risky) CLI_REA_RISKY.add(d.name);
    }
    return r.tools.length;
  } catch { return 0; }
}
// The tools each mode may use: chat only reads the web; plan reads (and REA's look-only tools); the agent modes get all.
const cliHasVault = (ws) => !!(srv.settings.obsidianVault || (srv.settings.projects || []).some((p) => p.vault && ws && path.resolve(ws).toLowerCase().startsWith(path.resolve(p.path).toLowerCase())));
// --bare / --safe-mode / --restricted (set once at start).
let CLI_PROFILE = '';
const RESTRICTED_OFF = new Set(['run_command', 'manage_task', 'package_app', 'web_fetch', 'web_interact', 'web_search', 'delegate_task', 'manage_mcp', 'schedule_task', 'lsp']);
const profileTools = (list) => (CLI_PROFILE === 'restricted' ? list.filter((t) => !RESTRICTED_OFF.has(t.name) && !t.name.startsWith('rea_') && !t.name.startsWith('mcp_'))
  : CLI_PROFILE ? list.filter((t) => !t.name.startsWith('mcp_') && t.name !== 'manage_mcp') : list);
// Your hooks, unless a profile turns them off.
let CLI_HOOK_EVENTS = false; // --include-hook-events
const cliHooks = async (...a) => {
  if (CLI_PROFILE) return { decision: '', reason: '', context: [], ran: 0, errors: [] };
  const r = await srv.runHooks(...a);
  if (CLI_HOOK_EVENTS && r?.ran) emit({ type: 'hook', event: a[0], decision: r.decision || '', reason: r.reason || '', notes: r.context?.length || 0, errors: r.errors || [] });
  return r;
};
const cliModeTools = (mode, ws, { helper = false } = {}) => {
  const usable = profileTools(CLI_TOOL_DEFS).filter((t) => (!t.name.startsWith('note_') || cliHasVault(ws)) && !(helper && t.name === 'delegate_task') && (cliWebOn() || !['web_search', 'web_fetch', 'web_interact'].includes(t.name)));
  return mode === 'chat' ? usable.filter((t) => ['web_search', 'web_fetch', 'web_interact', 'search_chats', 'remember', 'roll_dice', 'flip_coin', 'calculate'].includes(t.name))
    : mode === 'plan' ? usable.filter((t) => CLI_READ_ONLY.has(t.name) || t.name === 'web_interact' || (t.name.startsWith('rea_') && !CLI_REA_RISKY.has(t.name)) || CLI_MCP.get(t.name)?.readOnly)
      : usable;
};
const CLI_REA_NOTE = '[REA means Reverse Engineer Anything: the reverse-engineering toolkit built into Comedy Harness (its tools are rea_*, found with find_tool, and its guide is reverse-engineer-anything).]';
function cliFindTool(query, allowed) {
  const q = String(query || '').trim();
  const has = (n) => allowed.some((t) => t.name === n);
  // REA's own docs say open_binary; here it is rea_open_binary: either name works.
  const asked = q.replace(/^select:/i, '').split(/[\s,]+/).map((x) => TOOL_ALIASES[x.toLowerCase()] || (!has(x) && has(`rea_${x}`) ? `rea_${x}` : !has(x) && mcpName(x, allowed.map((t) => t.name)) ? mcpName(x, allowed.map((t) => t.name)) : x));
  let picks = allowed.filter((t) => asked.includes(t.name)).map((t) => t.name);
  if (!picks.length) {
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
    // "REA" / "reverse engineer": REA's documentation search and its usual first steps come first.
    const reaFirst = new Set(REA_WORDS.test(q) ? TOOL_TRIGGERS.filter(([n, re]) => n.startsWith('rea_') && re === REA_WORDS).map(([n]) => n) : []);
    picks = allowed.map((t) => {
      let score = (words.some((w) => TOOL_ALIASES[w] === t.name) ? 3 : 0) + (reaFirst.has(t.name) ? 3 : 0);
      for (const w of words) {
        if (t.name.split('_').some((p) => p === w || (w.length > 3 && (p.startsWith(w) || w.startsWith(p))))) score += 4;
        if ((CLI_HINTS[t.name] || '').includes(w)) score += 2;
        if (t.description.toLowerCase().includes(w)) score += 1;
      }
      return [t.name, score];
    }).filter(([, sc]) => sc >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
  }
  if (!picks.length) return `No tool matches "${q}". Tools you can load: ${cliCatalog(allowed.filter((t) => !CLI_CORE.has(t.name) && !cliActive.has(t.name))) || '(everything is loaded)'}.`;
  for (const n of picks) cliActivate(n);
  return picks.map((n) => { const t = allowed.find((x) => x.name === n); return `${n} (loaded): ${t.description}\n  Call it with: ${n}({${Object.keys(t.parameters?.properties || {}).join(', ')}})`; }).join('\n\n');
}

// "provider:name" (or a bare local model name such as qwen2.5-coder:7b) as a model, or null.
function modelFromRef(ref) {
  const r = String(ref || '').trim();
  if (!r) return null;
  const idx = r.indexOf(':');
  const prov = idx > 0 ? r.slice(0, idx) : '';
  if (prov === 'ollama' || srv.PROVIDER_MAP[prov]) return r.slice(idx + 1) ? { provider: prov, name: r.slice(idx + 1) } : null;
  return { provider: 'ollama', name: r };
}
async function getAvailableCliModel(overrideRef) {
  const picked = modelFromRef(overrideRef);
  if (picked) return picked;
  // Like a new chat in the app: the model used last, then the default.
  for (const ref of [srv.settings.lastModel, srv.settings.defaultModel]) if (ref?.provider && ref?.name) return ref;
  // Check Ollama first, then first configured cloud provider
  try {
    const r = await fetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (r.ok) {
      const j = await r.json();
      if (j.models?.[0]?.name) return { provider: 'ollama', name: j.models[0].name };
    }
  } catch { /* offline or not running */ }
  for (const [id, key] of Object.entries(srv.settings.apiKeys || {})) {
    if (key && srv.PROVIDER_MAP[id]?.models?.[0]?.id) return { provider: id, name: srv.PROVIDER_MAP[id].models[0].id };
  }
  return null;
}

// Whether a local model can think (Ollama's /api/show capabilities), asked once per model.
const cliCaps = new Map();
async function cliThinks(model) {
  if (!cliCaps.has(model.name)) {
    try {
      const j = await (await fetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: model.name }), signal: AbortSignal.timeout(8000) })).json();
      cliCaps.set(model.name, j.capabilities || []);
    } catch { cliCaps.set(model.name, []); }
  }
  return cliCaps.get(model.name).includes('thinking');
}

// The effort (thinking) setting for this run: --effort, /effort, or the app's (Settings).
const EFFORTS = ['off', 'on', 'low', 'medium', 'high'];
let cliEffortSet = '';
let cliNormalModel = null; // the model before /fast
const cliEffort = () => { const e = cliEffortSet || srv.settings.think || 'on'; return EFFORTS.includes(e) ? e : 'on'; };
async function httpError(r) {
  let j = null; let text = '';
  try { text = await r.text(); j = JSON.parse(text); } catch { /* not JSON */ }
  const e = new Error(j?.error?.message || (typeof j?.error === 'string' ? j.error : '') || text.slice(0, 300) || `HTTP ${r.status}`);
  e.status = r.status;
  const ra = r.headers?.get?.('retry-after');
  if (ra) e.retryAfter = Number.isFinite(Number(ra)) ? Number(ra) * 1000 : Math.max(0, Date.parse(ra) - Date.now()) || 0;
  return e;
}
// One model call, streamed: onText and onThink get the words as they come (the terminal shows them live), and the
// signal (Ctrl+C) stops it. The wire formats come from public/wire.js, the same code the app uses: Anthropic's tool
// results go back in one message, the Responses API (Meta) works, the effort setting is sent where the provider
// takes it, and Anthropic's own models get prompt caching.
async function callCliModel(model, messages, fullDefs, { signal, onText, onThink } = {}) {
  const toolDefs = compactTools(fullDefs, schemaProfile(model, srv.settings.schemaProfile)); // compact schemas on the wire (public/schema.js)
  const say = (t) => { if (t && onText) onText(t); };
  const thinkOut = (t) => { if (t && onThink) onThink(t); };
  const effort = cliEffort();
  if (model.provider === 'ollama') {
    // Thinking at Auto: a quick question ("1+1?") is answered without a thinking pass (public/quickask.js), as in the app.
    const last = messages.at(-1);
    const said = typeof last?.content === 'string' ? last.content.split(/\n\n\[/)[0] : ''; // the user's words, without the hidden notes
    const thinks = await cliThinks(model);
    const quick = last?.role === 'user' && effort === 'on' && thinks && (quickAsk(said, { attachments: last.images?.length || 0 }) || quickMath(said, { attachments: last.images?.length || 0 }));
    const body = {
      model: model.name,
      messages,
      stream: true,
      keep_alive: '30m',
      options: { num_ctx: await cliOllamaCtx(model, messages, toolDefs) },
      ...(toolDefs.length ? { tools: toolDefs.map((t) => ({ type: 'function', function: t })) } : {}),
    };
    if (thinks) body.think = quick || effort === 'off' ? false : effort === 'on' ? true : (/gpt-oss/.test(model.name) ? effort : true);
    const r = await fetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    if (!r.ok) { const he = await httpError(r); he.message = `Ollama: ${he.message}`; throw he; }
    let content = ''; let reasoning = ''; let done = {};
    const calls = [];
    for await (const j of ndjson(r)) {
      if (j.error) throw new Error(j.error);
      const msg = j.message || {};
      if (msg.thinking) { reasoning += msg.thinking; thinkOut(msg.thinking); }
      if (msg.content) { content += msg.content; say(msg.content); }
      for (const tc of msg.tool_calls || []) calls.push(tc);
      if (j.done) done = j;
    }
    const toolCalls = calls.map((tc, idx) => ({ id: tc.id || `cli_${Date.now().toString(36)}_${idx}`, name: tc.function?.name, args: parseArgs(tc.function?.arguments) }));
    return { content, reasoning, toolCalls, usage: usageFrom('ollama', done) };
  }

  const target = srv.cloudTarget(model.provider);
  if (target.error) throw new Error(target.error);
  const wire = target.p.wire || 'openai';
  const info = target.p.models?.find((x) => x.id === model.name) || {};
  const post = (sub, payload) => fetch(`${target.base}${sub}`, { method: 'POST', headers: srv.providerHeaders(target.p, target.key), body: JSON.stringify(payload), signal });
  // Sends with the effort setting; a provider that refuses it (or Anthropic's cache marks, or stream_options) is asked
  // again without, and the model is remembered for this run.
  const send = async (sub, payload, extra = {}) => {
    if (!model.noEffort) Object.assign(payload, extra);
    if (wire === 'anthropic') fitThinking(payload);
    let r = await post(sub, payload);
    for (let tries = 0; !r.ok && tries < 3; tries++) {
      const err = await httpError(r);
      if (Object.keys(extra).some((k) => k in payload) && isEffortError(err.message) && /reasoning|thinking|effort|budget/i.test(err.message)) { for (const k of Object.keys(extra)) delete payload[k]; model.noEffort = true; }
      else if (isCacheError(err.message) && !model.noCache) { model.noCache = true; stripCache(payload); }
      else if (payload.stream_options && /stream_options|include_usage/i.test(err.message)) delete payload.stream_options;
      else if (Object.keys(extra).some((k) => k in payload) && isEffortError(err.message)) { for (const k of Object.keys(extra)) delete payload[k]; model.noEffort = true; }
      else throw err;
      r = await post(sub, payload);
    }
    if (!r.ok) throw await httpError(r);
    return r;
  };

  if (wire === 'anthropic') {
    const { system, messages: msgs } = toAnthropic(messages);
    const payload = { model: model.name, max_tokens: info.maxOut || 8192, stream: true, messages: msgs };
    if (system) payload.system = system;
    if (toolDefs.length) payload.tools = toolDefs.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
    anthropicCache(payload, model);
    const r = await send('/v1/messages', payload, effortParams('anthropic', model, effort));
    const blocks = []; let raw = {}; let content = ''; let reasoning = '';
    for await (const j of sseJson(r)) {
      if (j.type === 'error') throw new Error(j.error?.message || 'API error');
      if (j.type === 'message_start') raw = { ...(j.message?.usage || {}) };
      else if (j.type === 'content_block_start') { const b = j.content_block || {}; blocks[j.index] = { type: b.type, id: b.id, name: b.name, json: '', thinking: '', signature: '', data: b.data }; if (b.type === 'text' && b.text) { content += b.text; say(b.text); } }
      else if (j.type === 'content_block_delta') {
        const d = j.delta || {};
        if (d.type === 'text_delta') { content += d.text || ''; say(d.text); }
        else if (d.type === 'thinking_delta') { reasoning += d.thinking || ''; thinkOut(d.thinking); if (blocks[j.index]) blocks[j.index].thinking += d.thinking || ''; }
        else if (d.type === 'signature_delta' && blocks[j.index]) blocks[j.index].signature += d.signature || '';
        else if (d.type === 'input_json_delta' && blocks[j.index]) blocks[j.index].json += d.partial_json || '';
      } else if (j.type === 'message_delta' && j.usage) raw = { ...raw, ...j.usage };
    }
    const toolCalls = blocks.filter((b) => b?.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: parseArgs(b.json) }));
    const thinkingBlocks = [...blocks.filter((b) => b?.type === 'thinking' && b.signature).map((b) => ({ type: 'thinking', thinking: b.thinking, signature: b.signature })),
      ...blocks.filter((b) => b?.type === 'redacted_thinking' && b.data).map((b) => ({ type: 'redacted_thinking', data: b.data }))];
    return { content, reasoning, toolCalls, usage: usageFrom('anthropic', raw), thinkingBlocks };
  }

  if (wire === 'responses') {
    const { instructions, input } = toResponses(messages);
    const payload = { model: model.name, input, stream: true };
    if (instructions) payload.instructions = instructions;
    if (toolDefs.length) payload.tools = toolDefs.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters }));
    const r = await send('/responses', payload, effortParams('responses', model, effort));
    let content = ''; let reasoning = ''; let usage = null;
    const calls = new Map();
    for await (const j of sseJson(r)) {
      switch (j.type) {
        case 'response.output_text.delta': content += j.delta || ''; say(j.delta); break;
        case 'response.reasoning_summary_text.delta': case 'response.reasoning_text.delta': reasoning += j.delta || ''; thinkOut(j.delta); break;
        case 'response.output_item.added': case 'response.output_item.done':
          if (j.item?.type === 'function_call') { const c = calls.get(j.item.id) || { args: '' }; calls.set(j.item.id, { id: j.item.call_id || j.item.id, name: j.item.name || c.name, args: j.item.arguments || c.args }); }
          break;
        case 'response.function_call_arguments.delta': { const c = calls.get(j.item_id); if (c) c.args += j.delta || ''; break; }
        case 'response.completed': case 'response.incomplete': if (j.response?.usage) usage = usageFrom('responses', j.response.usage); break;
        case 'response.failed': case 'error': throw new Error(j.response?.error?.message || j.error?.message || j.message || 'API error');
        default: break;
      }
    }
    return { content, reasoning, toolCalls: [...calls.values()].filter((c) => c.name).map((c, i) => ({ id: c.id || `cli_${i}`, name: c.name, args: parseArgs(c.args) })), usage };
  }

  // OpenAI compatible (Chat Completions)
  const payload = { model: model.name, messages, stream: true, stream_options: { include_usage: true } };
  if (toolDefs.length) payload.tools = toolDefs.map((t) => ({ type: 'function', function: t }));
  const r = await send('/chat/completions', payload, effortParams('openai', model, effort));
  let content = ''; let reasoning = ''; let usage = null;
  const calls = [];
  for await (const j of sseJson(r)) {
    if (j.error) throw new Error(j.error.message || (typeof j.error === 'string' ? j.error : 'API error'));
    const d = j.choices?.[0]?.delta || {};
    for (const f of ['reasoning_content', 'reasoning', 'reasoning_text']) if (typeof d[f] === 'string') { reasoning += d[f]; thinkOut(d[f]); break; }
    if (typeof d.content === 'string') { content += d.content; say(d.content); }
    for (const tc of d.tool_calls || []) {
      let c = Number.isInteger(tc.index) ? calls[tc.index] : (tc.id ? calls.find((x) => x?.id === tc.id) : calls.at(-1));
      if (!c) { c = { id: tc.id || `cli_${calls.length}`, name: '', argsText: '' }; if (Number.isInteger(tc.index)) calls[tc.index] = c; else calls.push(c); }
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.argsText += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments);
    }
    if (j.usage) usage = usageFrom('openai', j.usage);
  }
  return { content, reasoning, toolCalls: calls.filter((c) => c?.name).map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.argsText) })), usage };
}
// A model call that counts toward this run's usage.
// Model controls for this run: --fallback-model, --max-budget-usd, --include-partial-messages.
const CLI_RUN = { fallback: [], budget: 0, spent: 0, partial: false, resumeMs: 15 * 60 * 1000 };
// What a reply cost: the provider's own figure (OpenRouter), or Settings' modelPricing
// { "provider:model": { "input": $ per 1M tokens, "output": $ per 1M } }.
function replyCost(model, u) {
  if (!u) return 0;
  if (typeof u.cost === 'number') return u.cost;
  const p = (srv.settings.modelPricing || {})[`${model.provider}:${model.name}`] || (srv.settings.modelPricing || {})[model.name];
  return p ? ((u.prompt || 0) * (Number(p.input) || 0) + (u.completion || 0) * (Number(p.output) || 0)) / 1e6 : 0;
}
const pause = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Stopped'), { name: 'AbortError' })); }, { once: true }); });
async function cliModelCall(model, messages, toolDefs, turnUsage, opts = {}) {
  const o = { ...opts };
  if (CLI_RUN.partial) {
    const t0 = o.onText; const k0 = o.onThink;
    o.onText = (t) => { emit({ type: 'stream_event', event: { type: 'text_delta', text: t } }); t0?.(t); };
    o.onThink = (t) => { emit({ type: 'stream_event', event: { type: 'thinking_delta', text: t } }); k0?.(t); };
  }
  if (CLI_RUN.budget && CLI_RUN.spent >= CLI_RUN.budget) throw new Error(`Stopped: this run reached its budget of $${CLI_RUN.budget} (spent $${CLI_RUN.spent.toFixed(4)}).`);
  let waited = 0; let tries = 0;
  for (;;) {
    try {
      const r = await callCliModel(model, messages, toolDefs, o);
      if (r.usage) { cliUsage.total = addUsage(cliUsage.total, r.usage); if (turnUsage) turnUsage.total = addUsage(turnUsage.total, r.usage); }
      CLI_RUN.spent += replyCost(model, r.usage);
      return r;
    } catch (e) {
      if (o.signal?.aborted || e?.name === 'AbortError') throw e;
      // A rate limit or an overloaded provider: wait it out (Retry-After, or 5 s doubling), up to 15 minutes in all.
      const busy = e.status === 429 || e.status === 529 || e.status === 503 || /rate.?limit|too many requests|overloaded|quota.*(exceeded|reached)/i.test(e.message);
      if (busy && waited < CLI_RUN.resumeMs) {
        const ms = Math.min(Math.max(e.retryAfter || 5000 * 2 ** Math.min(tries, 5), 1000), 120000);
        tries++; waited += ms;
        console.log(`${C.dim}(${model.provider}:${model.name} is busy or rate-limited: trying again in ${Math.round(ms / 1000)} s)${C.reset}`);
        emit({ type: 'system', subtype: 'rate_limited', wait_ms: ms, model: `${model.provider}:${model.name}` });
        await pause(ms, o.signal);
        continue;
      }
      // Any other failure: the next fallback model, if there is one.
      const next = CLI_RUN.fallback.shift();
      if (next) {
        const m = await getAvailableCliModel(next).catch(() => null);
        if (m) {
          console.log(`${C.dim}(${model.provider}:${model.name} failed: ${String(e.message).slice(0, 160)}. Going on with ${m.provider}:${m.name}.)${C.reset}`);
          emit({ type: 'system', subtype: 'fallback', from: `${model.provider}:${model.name}`, to: `${m.provider}:${m.name}`, error: String(e.message).slice(0, 300) });
          for (const k of Object.keys(model)) delete model[k];
          Object.assign(model, m);
          tries = 0;
          continue;
        }
      }
      throw e;
    }
  }
}
// The reply as it comes, in the terminal: animated spinner "Thinking… 1.2k tokens" while the model thinks, then
// streamed Markdown as its words arrive. Text that may be a tool call written out (it starts with { [ < or a name
// and a bracket) is held back until it is clearly not one. show() prints what is left once the reply is final: the
// rest, or the corrected reply when the harness changed it (Big Brain's check, a rescued tool call, a redone joke).
function cliLive() {
  const tty = !!process.stdout.isTTY && !JSON_MODE;
  const colored = tty && isColorEnabled();
  const spinner = createSpinner('Thinking\u2026', { tty: colored });
  const mdStream = createMarkdownStream((s) => process.stdout.write(s), { color: colored });
  let buf = ''; let printed = ''; let streaming = false; let shown = false; let thinkChars = 0; let timer = null;
  if (tty && !colored) process.stdout.write('Thinking\u2026');
  const maybeCall = (t) => /^\s*(?:[{[<]|```|[A-Za-z_][\w.]*\s*[({])/.test(t);
  return {
    think(t) {
      thinkChars += t.length;
      if (!timer && tty && !streaming) {
        timer = setTimeout(() => {
          timer = null;
          if (!streaming) spinner.set('Thinking\u2026', `${tokensShort(Math.round(thinkChars / 4))} tokens`);
        }, 250);
      }
    },
    text(t) {
      if (!tty) return;
      if (streaming) { mdStream.push(t); printed += t; return; }
      buf += t;
      if (!buf.trim()) return;
      if (maybeCall(buf) && buf.length < 700) { spinner.set('Writing\u2026'); return; }
      streaming = true;
      clearTimeout(timer); timer = null;
      spinner.stop();
      if (!colored) process.stdout.write('\r\x1b[K');
      const lead = buf.replace(/^\s+/, '');
      process.stdout.write(renderAssistantHeader());
      mdStream.push(lead);
      printed = lead; buf = '';
    },
    stop() { clearTimeout(timer); timer = null; spinner.stop(); if (tty && !colored && !streaming) process.stdout.write('\r\x1b[K'); },
    // A reply that ends here (a lookup or a retry follows): just end its line.
    end() {
      clearTimeout(timer); timer = null;
      spinner.stop();
      if (streaming && !shown) { mdStream.flush(); process.stdout.write('\n'); shown = true; }
    },
    show(final) {
      if (shown) return;
      shown = true;
      clearTimeout(timer); timer = null;
      spinner.stop();
      const text = String(final || '');
      if (!streaming) {
        if (text) console.log(`${renderAssistantHeader()}${renderMarkdown(text)}`);
        return;
      }
      const want = text.replace(/^\s+/, '');
      if (want === printed || want === printed.trimEnd()) { mdStream.flush(); process.stdout.write('\n'); return; }
      if (want.startsWith(printed)) { mdStream.push(want.slice(printed.length)); mdStream.flush(); process.stdout.write('\n'); return; }
      mdStream.flush();
      process.stdout.write(`\n${C.dim}(Comedy Harness corrected that reply:)${C.reset}\n${renderMarkdown(want)}\n`);
    },
    get streamed() { return streaming; },
  };
}

// ---- rolling compaction for long terminal chats (public/context.js; the app does the same in autoCompact). The
// oldest turns are summarized by the model (merged with the summary from before), the oldest steps of the task in
// progress become exact breadcrumbs, and both leave the history; the summary rides along in the system message.
const cliLimit = (model) => (model.provider === 'ollama' ? cliCap(model)
  : srv.PROVIDER_MAP[model.provider]?.models?.find((x) => x.id === model.name)?.ctx || 128000);
// Big Brain (public/plugins/bigbrain.js): a small model, or thinking set to Off or Low, gets the thinking aids.
const cliWeak = (model) => !!model && weakModel({ name: model.name, paramCount: cliLimits.get(model.name)?.params, caps: [] }, srv.settings.think || 'on');
// "18.2k until auto-compact" after each turn: the same sum cliCompact makes for the next request.
let cliLastNeed = null;
function cliCountdown(model, messages) {
  if (!cliLastNeed || !model) return '';
  const need = requestNeed(model, cliView(messages, model, [], false), compactTools(cliLastNeed.tools, schemaProfile(model, srv.settings.schemaProfile)));
  return countdownText(untilCompact(need, cliLimit(model)));
}
const cliWebOn = () => srv.settings.webSearch !== false && srv.settings.permissions?.internetAccess !== 'off';
const HARNESS_NOTE = /^(SYSTEM:|Comedy Harness check:)/;
function cliTurns(list) {
  const turns = [];
  for (const m of list) {
    if (m.role === 'user') turns.push({ role: 'user', text: String(m.content || '') });
    else if (m.role === 'assistant') turns.push({ role: 'assistant', text: m.content || '', tools: [] });
    else if (m.role === 'tool' && turns.at(-1)?.role === 'assistant') { const meta = toolMeta.get(m) || {}; turns.at(-1).tools.push({ name: meta.name || m.tool_name || 'tool', args: meta.args || {}, content: String(m.content || ''), ok: meta.ok }); }
  }
  return turns;
}
async function cliCompact(model, messages, view, toolDefs, turnUsage) {
  const limit = cliLimit(model);
  const need = requestNeed(model, view, compactTools(toolDefs, schemaProfile(model, srv.settings.schemaProfile)));
  cliLastNeed = { need, limit, tools: toolDefs };
  if (need <= limit * COMPACT_AT) return false;
  const budget = resultBudget(model, limit);
  const body = messages.slice(1); // [0] is the system message
  const items = body.map((m) => ({
    role: m.role === 'user' ? 'user' : m.role === 'tool' ? 'tool' : 'assistant',
    harness: m.role === 'user' && HARNESS_NOTE.test(String(m.content || '')),
    calls: (m.tool_calls || []).map((t) => t.id).filter(Boolean), callId: m.tool_call_id,
    tokens: estimateTokens(m.role === 'tool' ? String(m.content || '').slice(0, budget) : `${m.content || ''}${JSON.stringify(m.tool_calls || [])}`),
  }));
  const plan = planCompaction(items, need - limit * COMPACT_TO, { keepSteps: model.provider === 'ollama' ? 3 : 4 });
  if (!plan.fold.length) return false;
  const lastUser = items.map((m, i) => (m.role === 'user' && !m.harness ? i : -1)).filter((i) => i >= 0).at(-1);
  const earlier = plan.fold.filter((i) => i < lastUser).map((i) => body[i]);
  const steps = plan.fold.filter((i) => i > lastUser).map((i) => body[i]);
  await cliHooks('PreCompact', { trigger: 'auto' }, '').catch(() => {});
  const compactSpin = createSpinner('Compacting context\u2026', { tty: !!process.stdout.isTTY && !JSON_MODE && isColorEnabled() });
  let summary = cliSummary; let by = 'model';
  if (earlier.length) {
    const turns = cliTurns(earlier);
    const text = transcriptText(turns, summaryBudget(limit));
    let clean = '';
    try {
      const r = await cliModelCall(model, [{ role: 'system', content: SUMMARY_PROMPT }, { role: 'user', content: `${summary ? `Summary of what came before (merge it in):\n${summary}\n\n` : ''}The conversation:\n${text}` }], [], turnUsage);
      clean = cleanSummary(r.content, text.length + summary.length);
    } catch { /* below: the plain list */ }
    if (clean) summary = clean; else { summary = mergeSummary(summary, digestText(turns)); by = 'digest'; }
  }
  if (steps.length) summary = mergeSummary(summary, `Earlier steps of the task in progress (their output was folded to free the context window; they ran as listed):\n${stepCrumbs(cliTurns([{ role: 'assistant', content: '' }, ...steps.filter((m) => m.role === 'tool')])[0].tools).join('\n')}`);
  const gone = new Set(plan.fold.map((i) => body[i]));
  for (let i = messages.length - 1; i >= 1; i--) if (gone.has(messages[i])) messages.splice(i, 1);
  cliSummary = summary;
  compactSpin.stop();
  console.log(`${C.faint}(Comedy Harness: compacted ${gone.size} older message${gone.size === 1 ? '' : 's'} into a summary to free context, about ${Math.round(need / 1000)}k \u2192 ${Math.round(Math.max(0, need - plan.freed) / 1000)}k of ${Math.round(limit / 1000)}k tokens${by === 'digest' ? '; the model wrote no summary, so it is a plain list' : ''})${C.reset}`);
  return true;
}

// A yes/no question on this readline. When there is no input left to read (stdin was piped and has ended, or the
// window was closed), the answer is no: a download or a change is never allowed without someone saying yes.
function askOn(rl) {
  let closed = false;
  const waiting = new Set(); // questions still open when the input ends get no as well
  rl.on('close', () => { closed = true; for (const r of waiting) r(false); waiting.clear(); });
  return (q, signal) => new Promise((resolve) => {
    if (closed) { console.log(`${q}${C.dim}(no input to read: no)${C.reset}`); resolve(false); return; }
    if (signal?.aborted) { resolve(false); return; }
    waiting.add(resolve);
    const done = (v) => { waiting.delete(resolve); resolve(v); };
    try { rl.question(q, signal ? { signal } : {}, (ans) => done(/^y(es)?$/i.test(String(ans).trim()))); signal?.addEventListener('abort', () => done(false), { once: true }); } catch { done(false); }
  });
}
// A question with a free answer (ask_user, picking a chat), or '' when nobody can answer.
// pipe: answers may come from piped input too (comedy rewind; ask_user waits only for a person at a terminal).
function askTextOn(rl, { pipe = false } = {}) {
  let closed = false;
  rl.on('close', () => { closed = true; });
  // hidden: what is typed shows as * (a password ssh asks for)
  return (q, signal, { hidden = false } = {}) => new Promise((resolve) => {
    if (closed || signal?.aborted || (!pipe && !process.stdin.isTTY)) { resolve(''); return; }
    const orig = rl._writeToOutput;
    if (hidden && typeof orig === 'function') rl._writeToOutput = (t) => orig.call(rl, t.startsWith(q) ? t : t.replace(/[^\r\n]/g, '*'));
    const done = (v) => { if (hidden) rl._writeToOutput = orig; resolve(v); };
    try { rl.question(q, signal ? { signal } : {}, (ans) => done(String(ans || '').trim())); signal?.addEventListener('abort', () => done(''), { once: true }); } catch { done(''); }
  });
}

// /style: how answers are written (the app's Settings has the same choice).
let cliStyle = '';
const OUTPUT_STYLES = {
  concise: 'Output style: concise. Short answers: the result and what matters, no preamble, no recap of what you did beyond the report.',
  explanatory: 'Output style: explanatory. As you work, briefly explain why you chose each approach and what the code you write does, so the user learns the codebase. Keep explanations short and next to the work.',
  learning: 'Output style: learning. Help the user learn by doing: for small, meaningful pieces (a few lines of logic), leave a clearly marked TODO(user) with a hint instead of writing it, and explain what they will learn. Do the rest yourself.',
};
// The memories a chat in this folder sees: every project's, and the folder's own.
const cliSameFolder = (a, b) => String(a || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === String(b || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const cliMemories = (ws, scope = 'all') => (srv.settings.memories || []).filter((x) => !x.muted && (x.project ? cliSameFolder(x.project, ws) && scope !== 'global' : scope !== 'project'));
const cliMemScope = (ws, scope, category) => (ws && (scope === 'project' || (!scope && category === 'project')) ? ws : '');
// --json-schema: a file or the JSON itself.
function readSchema(v) {
  const text = fs.existsSync(v) ? fs.readFileSync(v, 'utf8') : v;
  try { return JSON.parse(text); } catch { console.error('--json-schema: not JSON (give a file or the schema itself).'); process.exit(1); }
}
// --from-pr: a GitHub pull request's title, description and diff, from the folder's GitHub remote (gh when it is
// installed; the GitHub API otherwise, with GITHUB_TOKEN / GH_TOKEN when set).
async function prContext(workspace, ref) {
  const num = /(\d+)\/?$/.exec(String(ref))?.[1];
  if (!num) throw new Error('give a pull request number or its URL.');
  let slug = /github\.com[/:]([^/]+\/[^/#?]+?)\/pull\//.exec(String(ref))?.[1] || '';
  if (!slug) {
    const r = await new Promise((res) => { const ch = spawn('git', ['remote', 'get-url', 'origin'], { cwd: workspace, windowsHide: true }); let o = ''; ch.stdout.on('data', (d) => { o += d; }); ch.on('close', () => res(o.trim())); ch.on('error', () => res('')); });
    slug = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(r)?.[1] || '';
  }
  if (!slug) throw new Error('this folder has no GitHub remote (origin); give the pull request URL instead.');
  const useCli = srv.settings.githubUseCli !== false;
  let token = '';
  if (useCli) {
    const gh = await probeGhCli();
    if (!gh.installed || !gh.token) throw ghSetupRequiredError(gh);
    token = gh.token;
  } else {
    token = srv.settings.searchKeys?.github || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || (await probeGhCli()).token || '';
  }
  const head = { 'user-agent': 'comedy-harness', accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const pr = await fetch(`https://api.github.com/repos/${slug}/pulls/${num}`, { headers: head });
  if (!pr.ok) throw new Error(`GitHub answered HTTP ${pr.status} for ${slug}#${num}${pr.status === 404 && !token ? ' (a private repository needs GITHUB_TOKEN)' : ''}.`);
  const j = await pr.json();
  const diff = await (await fetch(`https://api.github.com/repos/${slug}/pulls/${num}`, { headers: { ...head, accept: 'application/vnd.github.diff' } })).text();
  return `[Pull request ${slug}#${num}: ${j.title}\nBy ${j.user?.login || '?'}, from ${j.head?.ref || '?'} into ${j.base?.ref || '?'} (${j.state}${j.merged ? ', merged' : ''}).\n\n${String(j.body || '(no description)').slice(0, 6000)}\n\nThe changes (diff${diff.length > 60000 ? ', cut short' : ''}):\n${diff.slice(0, 60000)}]`;
}

// The permission rules (Settings → Permissions → Rules, and the project's), public/permrules.js.
function cliRule(toolName, args, workspace) {
  const proj = (srv.settings.projects || []).find((p) => workspace && path.resolve(workspace).toLowerCase().startsWith(path.resolve(p.path).toLowerCase()));
  const rules = [...(srv.settings.permissions?.rules || []), ...(proj?.permissions?.rules || [])];
  return rules.length ? matchRule(rules, toolName, args || {}, workspace) : null;
}
function cliNeedsConfirm(perm, toolName, args, workspace) {
  // The workspace matters: "update.bat nopause" is looked up there, and the downloads inside it count too.
  if ((toolName === 'run_command' || (toolName === 'manage_task' && args?.action === 'start')) && srv.isDownloadCommand(args?.command, workspace) && srv.settings.permissions?.askBeforeDownload !== false) {
    return 'DOWNLOAD DETECTED';
  }
  if (CLI_HARNESS.has(toolName)) return false;
  const rule = cliRule(toolName, args, workspace);
  if (rule?.decision === 'ask') return `RULE ${rule.rule}`;
  if (rule?.decision === 'allow') return false;
  if (toolName === 'manage_task' && ['list', 'status'].includes(String(args?.action || 'list'))) return perm === 'ask' ? 'READ' : false;
  if (toolName === 'notebook_edit' && (perm === 'workspace' || perm === 'sandbox')) return false;
  if (toolName === 'create_artifact' && (perm === 'workspace' || perm === 'sandbox')) return false;
  // manage_mcp: a server whose first start downloads it is a download; adding, connecting or removing one starts or
  // changes a program, so it asks like a command does.
  if (toolName === 'manage_mcp') {
    const action = String(args?.action || 'list');
    if (action === 'list') return perm === 'ask' ? 'READ' : false;
    if (srv.mcpWouldDownload(args, workspace) && srv.settings.permissions?.askBeforeDownload !== false) return 'DOWNLOAD DETECTED';
    return perm === 'all' ? false : 'STARTS A PROGRAM';
  }
  if (perm === 'all') return false;
  if (toolName === 'mcp_codegraph_explore') return perm === 'ask' ? 'READ' : false; // the built-in CodeGraph only reads its index (public/approval.js)
  if (CLI_MCP.has(toolName)) return `MCP TOOL from "${CLI_MCP.get(toolName).server}"`; // Comedy Harness cannot tell what it does
  if (CLI_READ_ONLY.has(toolName)) return perm === 'ask' ? 'READ' : false;
  // REA: looking at files and apps is like reading; running or attaching to programs, devices, writing files asks.
  if (toolName.startsWith('rea_')) return perm === 'ask' ? 'READ' : CLI_REA_RISKY.has(toolName) ? 'RUNS OR CHANGES THINGS' : false;
  if ((perm === 'workspace' || perm === 'sandbox') && ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(toolName)) return false;
  if ((perm === 'workspace' || perm === 'sandbox') && toolName === 'package_app') {
    const rel = path.relative(path.resolve(workspace), path.resolve(workspace, String(args?.folder || '.')));
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) return false;
  }
  return 'WRITE/EXEC';
}

// Every app built here ships with update.bat and an installer (SHIP_RULE). When the agent made a new app this turn
// and stopped without them, it gets one reminder, the same check the app does.
const APP_FILE = /\.(html?|css|m?js|cjs|jsx|tsx?|vue|svelte|py|pyw|cs|csproj|go|rs|java|kt|cpp|cc|c|h|rb|php|dart|swift|lua|ps1)$/i;
const SHIP_NOISE = /^(\.git\w*|\.vscode|\.idea|node_modules|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|readme(\.\w+)?|license(\.\w+)?|\.env.*|__pycache__|\.venv|venv|build|dist|installer|update\.(bat|sh)|.*\.log)$/i;
const isBuildRequest = (text) => !!text && text.length < 4000 && BUILD_APP_RE.test(text) && !NO_SHIP_RE.test(text);
// Returns null when the app is fine, or { text: the reminder, missing: what it lacks }.
async function cliShipNote(workspace, created) {
  if (process.platform !== 'win32') return null;
  const rel = created.filter((f) => APP_FILE.test(f)).map((f) => path.relative(path.resolve(workspace), path.resolve(workspace, f)))
    .filter((f) => f && !f.startsWith('..') && !path.isAbsolute(f)).map((f) => f.split(path.sep));
  if (!rel.length) return null;
  const common = [];
  for (let i = 0; rel.every((p) => i < p.length - 1 && p[i].toLowerCase() === rel[0][i].toLowerCase()); i++) common.push(rel[0][i]);
  const folder = common.join('/') || '.';
  const st = await shipState(path.resolve(workspace, folder)).catch(() => null);
  if (!st || (st.update && st.installer)) return null;
  // New files added to a folder that already held a project: the agent decides by itself (SHIP_RULE), no reminder.
  const top = new Set(rel.map((p) => p[common.length].toLowerCase()));
  if (st.files.filter((f) => !top.has(f.toLowerCase()) && !SHIP_NOISE.test(f)).length > top.size) return null; // most of it was there before
  const lacks = [!st.update && 'update.bat', !st.installer && 'installer'].filter(Boolean);
  return {
    missing: lacks.join(' or '),
    text: `Comedy Harness check: you built an app in ${folder === '.' ? 'the working folder' : `"${folder}"`}, but it has no ${lacks.join(' and no ')} yet. Every app made in Comedy Harness ships with update.bat (one double-click updates everything) and a setup installer. Call package_app now with name, folder "${folder}" and launch (what the Start menu shortcut opens)${st.update ? '. update.bat is already there: read it, and unless it really does every step, call package_app with overwrite: true' : ''}. Then run "update.bat nopause" in that folder, check that the setup .exe appeared in its installer folder, and finish with a short summary that tells the user about update.bat and the installer.`,
  };
}

// ---- the saved chat: the terminal's chats are saved with the app's (data/sessions), in the app's own format, so
// they show in the app's sidebar and either one can carry on with them (comedy -c, --resume, or opening it in the
// app). Only what was said and done is kept, not the harness's own reminders.
const cliId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
function cliRecorder({ workspace, model, mode, perm, noSave, from, title, automation, id }) {
  const s = from || {
    id: id || srv.newId(), title: title || 'New Conversation', created: Date.now(), updated: Date.now(), source: automation ? 'automation' : 'cli', ...(automation ? { automation: true, automationId: automation } : {}),
    model: model ? { provider: model.provider, name: model.name } : null, mode, think: srv.settings.think || 'on', permission: perm,
    checkoutMode: 'local', workspace: workspace || '', messages: [], todos: [], artifacts: [], fileChanges: [], subagentLogs: [], allowedTools: [], pinned: false,
    ...(workspace ? {} : { noFolder: true, noProject: true }),
  };
  let timer = null;
  const save = async () => {
    clearTimeout(timer); timer = null;
    if (noSave || !s.messages.length) return;
    s.updated = Date.now();
    try { await srv.writeSession(s); } catch (e) { console.error(`${C.dim}(could not save this chat: ${e.message})${C.reset}`); }
  };
  const soon = () => { if (!timer) timer = setTimeout(save, 1500); };
  return {
    get id() { return s.id; },
    noSave: !!noSave,
    session: s,
    user(text) {
      const id = cliId();
      s.messages.push({ id, role: 'user', content: text, ts: Date.now() });
      if (s.title === 'New Conversation') s.title = text.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Terminal chat';
      soon();
      return id;
    },
    assistant(reply, m) {
      const msg = { id: cliId(), role: 'assistant', content: reply.content || '', reasoning: reply.reasoning || '', toolCalls: (reply.toolCalls || []).map((t) => ({ id: t.id, name: t.name, args: t.args || {} })),
        model: m ? { provider: m.provider, name: m.name } : null, ts: Date.now(), ...(reply.usage ? { usage: reply.usage } : {}), ...(reply.thinkingBlocks?.length ? { thinkingBlocks: reply.thinkingBlocks } : {}) };
      s.messages.push(msg);
      soon();
      return msg;
    },
    tool(tc, content, ok, meta) {
      s.messages.push({ id: cliId(), role: 'tool', toolCallId: tc.id, toolName: tc.name, content: String(content).slice(0, 20000), ok, ts: Date.now() });
      for (const fc of meta?.fileChanges || []) { const k = fc.relPath || fc.path; const i = s.fileChanges.findIndex((x) => (x.relPath || x.path) === k); if (i >= 0) s.fileChanges[i] = { ...fc, status: s.fileChanges[i].status === 'added' ? 'added' : fc.status }; else s.fileChanges.push(fc); }
      if (meta?.artifact) s.artifacts.push(meta.artifact);
      soon();
    },
    todos(list) { s.todos = list; soon(); },
    save,
  };
}
// A saved chat (the app's or the terminal's) as the CLI's history: what was said, and each tool call with its result
// (cut short: older results become breadcrumbs anyway).
function cliHistory(s, model) {
  const out = [];
  const local = model?.provider === 'ollama';
  const results = new Map((s.messages || []).filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  for (const m of s.messages || []) {
    if (m.role === 'user' && !m.hidden) out.push({ role: 'user', content: [String(m.content || ''), ...(m.attachments || []).map((a) => `[attached: ${a.name}]`)].filter(Boolean).join('\n') });
    else if (m.role === 'assistant' && !m.hidden) {
      const calls = (m.toolCalls || []).filter((t) => t?.name);
      if (!m.content && !calls.length) continue;
      const msg = { role: 'assistant', content: m.content || '' };
      if (calls.length) msg.tool_calls = local ? calls.map((t) => ({ function: { name: t.name, arguments: t.args || {} } })) : calls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args || {}) } }));
      out.push(msg);
      for (const t of calls) {
        const r = results.get(t.id);
        const content = r ? String(r.content || '').slice(0, 2000) : 'Not run (stopped).';
        const tm = local ? { role: 'tool', content, tool_name: t.name } : { role: 'tool', tool_call_id: t.id, content };
        toolMeta.set(tm, { name: t.name, args: t.args || {}, ok: r?.ok !== false, order: -1 });
        out.push(tm);
      }
    }
  }
  return out;
}
// The chats in a folder, newest first (the app's and the terminal's).
async function cliChatsIn(workspace) {
  const key = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return (await srv.allSessions()).filter((s) => !s.subagent && key(s.workspace) === key(workspace) && (s.messages || []).some((m) => m.role === 'user'))
    .sort((a, b) => (b.updated || 0) - (a.updated || 0));
}
const cliAgo = (t) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };

// The harness's own tools in the terminal: the task list, a question, a memory, earlier chats and helpers.
async function cliHarnessTool(tc, { model, workspace, mode, perm, askFn, signal, rec, helper, turnId }) {
  const a = tc.args || {};
  if (tc.name === 'todo_write') {
    const todos = (Array.isArray(a.todos) ? a.todos : []).filter((t) => t?.content).map((t) => ({ content: String(t.content), status: ['pending', 'in_progress', 'completed'].includes(t.status) ? t.status : 'pending' }));
    const before = new Map((rec?.session?.todos || []).map((t) => [t.content, t.status]));
    for (const t of todos) { // your TaskCreated / TaskCompleted hooks (not waited for)
      if (!before.has(t.content)) cliHooks('TaskCreated', { session_id: rec?.id || 'cli', task: t.content, status: t.status }, workspace).catch(() => {});
      if (t.status === 'completed' && before.get(t.content) !== 'completed') cliHooks('TaskCompleted', { session_id: rec?.id || 'cli', task: t.content }, workspace).catch(() => {});
    }
    rec?.todos(todos);
    console.log(formatTodoList(todos));
    return { ok: true, output: `Task list updated (${todos.filter((t) => t.status === 'completed').length}/${todos.length} done).` };
  }
  if (tc.name === 'ask_user') {
    const opts = Array.isArray(a.options) ? a.options.map(String).filter(Boolean).slice(0, 6) : [];
    console.log(`\n${C.bold}${C.accent}Question:${C.reset} ${C.text}${a.question || ''}${C.reset}${opts.length ? `\n${opts.map((o, i) => `  ${C.accentSoft}${i + 1}.${C.reset} ${C.text}${o}${C.reset}`).join('\n')}` : ''}`);
    const ans = await cliAskText(`${C.accent}answer\u276f${C.reset} `, signal);
    if (!ans) return { ok: false, output: 'The user did not answer (no one at the terminal, or stopped). Decide yourself if you can, and say what you assumed.' };
    const pick = /^\d+$/.test(ans) && opts[Number(ans) - 1];
    return { ok: true, output: pick || ans };
  }
  if (tc.name === 'remember') {
    const lastUser = cliGoals.at(-1) || '';
    const v = vetMemory({ text: a.text, category: a.category }, { userText: lastUser, source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    const list = [...(srv.settings.memories || [])];
    const project = cliMemScope(workspace, a.scope, v.category);
    list.push({ id: cliId(), text: v.text, category: v.category, source: 'agent', created: Date.now(), ...(project ? { project } : {}) });
    srv.settings.memories = list.slice(-200);
    await srv.saveSettings();
    return { ok: true, output: 'Memory saved.' };
  }
  if (tc.name === 'schedule_wakeup') {
    if (!rec?.id || rec.noSave) return { ok: false, output: 'Error: this chat is not saved (--no-save), so it cannot be continued later.' };
    const min = Math.min(10080, Math.max(1, Math.round(Number(a.minutes) || 0)));
    if (!a.note) return { ok: false, output: 'Error: note is required: what to do then.' };
    const at = new Date(Date.now() + min * 60000).toISOString();
    srv.settings.automations = [...(srv.settings.automations || []), { id: srv.newId(), created: Date.now(), lastRun: Date.now(), name: `Wake-up: ${rec.session.title}`.slice(0, 80), prompt: String(a.note).slice(0, 4000), every: 'once', at, time: '09:00', cron: '', workspace, permission: perm === 'all' ? 'workspace' : perm, model: model ? { provider: model.provider, name: model.name } : null, enabled: true, resumeChat: rec.id }];
    await srv.saveSettings();
    return { ok: true, output: `This chat continues by itself at ${new Date(at).toLocaleString()} with your note as the next message. Comedy Harness (the app or node server.js) has to be running then.` };
  }
  if (tc.name === 'memory_list') {
    const list = cliMemories(workspace, a.scope || 'all');
    return { ok: true, output: list.length ? list.map((x) => `${x.id} [${x.category}${x.project ? ', this project' : ''}] ${x.text}`).join('\n') : 'No memories yet.' };
  }
  if (tc.name === 'memory_read') {
    const x = (srv.settings.memories || []).find((k) => k.id === a.id);
    return x ? { ok: true, output: JSON.stringify({ id: x.id, text: x.text, category: x.category, scope: x.project ? 'project' : 'global', project: x.project || undefined, savedBy: x.source, created: new Date(x.created || 0).toISOString(), paused: !!x.muted }, null, 2) } : { ok: false, output: `Error: there is no memory with id ${a.id}.` };
  }
  if (tc.name === 'memory_write') {
    const v = vetMemory({ text: a.text, category: a.category }, { userText: cliGoals.at(-1) || '', source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    const list = [...(srv.settings.memories || [])];
    const at = a.id ? list.findIndex((k) => k.id === a.id) : -1;
    if (a.id && at < 0) return { ok: false, output: `Error: there is no memory with id ${a.id}.` };
    const project = cliMemScope(workspace, a.scope, v.category);
    if (at >= 0) list[at] = { ...list[at], text: v.text, category: v.category, updated: Date.now(), ...(project ? { project } : {}) };
    else list.push({ id: cliId(), text: v.text, category: v.category, source: 'agent', created: Date.now(), ...(project ? { project } : {}) });
    srv.settings.memories = list.slice(-200);
    await srv.saveSettings();
    return { ok: true, output: at >= 0 ? 'Memory updated.' : 'Memory saved.' };
  }
  if (tc.name === 'memory_forget') {
    const list = srv.settings.memories || [];
    if (!list.some((k) => k.id === a.id)) return { ok: false, output: `Error: there is no memory with id ${a.id}.` };
    srv.settings.memories = list.filter((k) => k.id !== a.id);
    await srv.saveSettings();
    return { ok: true, output: 'Memory deleted.' };
  }
  if (tc.name === 'search_chats') {
    const found = recallChats(await srv.allSessions(), String(a.query || '').slice(0, 500), { exclude: rec?.id });
    if (!found.length) return { ok: true, output: 'No earlier chat matches that.' };
    return { ok: true, output: `${found.slice(0, 5).map((r, i) => `[${i + 1}] ${r.title || 'Chat'} (${cliAgo(r.updated || 0)})\n${String(r.snippet || '').slice(0, 1500)}${r.answer ? `\nAnswer: ${r.answer}` : ''}`).join('\n\n')}\n\n(Earlier chats can be out of date. Use only what matches what the user means.)` };
  }
  if (tc.name === 'schedule_task') {
    if (!a.name || !a.prompt) return { ok: false, output: 'Error: name and prompt are required.' };
    const every = ['15', '30', '60', '360', 'daily', 'once', 'cron'].includes(String(a.every)) ? String(a.every) : a.cron ? 'cron' : a.at ? 'once' : /^\d+$/.test(String(a.every || '')) ? String(a.every) : '60';
    if (every === 'cron' && cronProblem(a.cron)) return { ok: false, output: `Error: ${cronProblem(a.cron)}` };
    if (every === 'once' && (!a.at || Number.isNaN(Date.parse(String(a.at))))) return { ok: false, output: 'Error: every=once needs "at", a date and time like 2026-12-01T09:00.' };
    const item = { id: srv.newId(), name: String(a.name).slice(0, 80), prompt: String(a.prompt), every, time: String(a.time || '09:00'), cron: every === 'cron' ? String(a.cron) : '', at: every === 'once' ? new Date(String(a.at)).toISOString() : '',
      workspace, permission: perm === 'all' ? 'workspace' : perm, model: model ? { provider: model.provider, name: model.name } : null, enabled: true, created: Date.now(), lastRun: Date.now() };
    srv.settings.automations = [...(srv.settings.automations || []), item];
    await srv.saveSettings();
    const t = nextRun(item);
    return { ok: true, output: `Scheduled "${item.name}" (${every === 'cron' ? `cron ${item.cron}` : every === 'once' ? `once, ${item.at}` : every === 'daily' ? `daily at ${item.time}` : `every ${every} minutes`}). Next run: ${t ? new Date(t).toLocaleString() : 'none'}. Comedy Harness runs it while it is running (the app or node server.js).` };
  }
  if (tc.name === 'delegate_task') {
    if (helper) return { ok: false, output: 'Helpers cannot delegate further.' };
    const task = String(a.task || '').trim();
    if (!task) return { ok: false, output: 'Error: task is required.' };
    // A custom helper agent (lib/agents.js): its instructions, tools, model and step limit.
    let def = null;
    if (a.agent) {
      const defs = srv.agentsFor(workspace);
      def = defs.find((x) => x.name === String(a.agent).toLowerCase().replace(/[^a-z0-9_-]+/g, '-')) || null;
      if (!def) return { ok: false, output: `Error: there is no helper agent called "${a.agent}".${defs.length ? ` This project has: ${defs.map((x) => x.name).join(', ')}.` : ' This project sets up none (.comedy/agents/*.md): leave agent out for a general helper.'}` };
    }
    const subModel = def?.model ? (await getAvailableCliModel(def.model)) || model : model;
    // Its own Git copy (lib/worktrees.js), so its changes come back as a branch.
    let wt = null;
    if (a.isolation === 'worktree' || def?.isolation === 'worktree') {
      try { wt = await srv.createHelperWorktree(workspace, def?.name || 'helper', { sparsePaths: def?.sparsePaths || [], symlinkDirectories: def?.symlinkDirectories || [] }); } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
    }
    const where = wt ? `${wt.path} (your own Git copy of the project, on the branch ${wt.branch}, from its last commit; change files only there)` : workspace;
    console.log(`  ${C.accent}\u25cf${C.reset} ${C.bold}${C.text}delegate_task${C.reset}${def ? ` ${C.accentSoft}${def.name}${C.reset}` : ''} ${C.muted}${task.split('\n')[0].slice(0, 120)}${C.reset}${wt ? ` ${C.faint}(worktree: ${wt.branch})${C.reset}` : ''}`);
    const mems = def?.memory === 'user' ? cliMemories(workspace, 'global') : def?.memory === 'project' ? cliMemories(workspace) : [];
    const sys = `You are ${def ? `the "${def.name}" helper agent` : 'a helper agent'} of Comedy Harness CLI with your own fresh context. Working folder: ${where}. Do this one task completely with your tools, check it, then end with a short report of what you did and found (the agent that sent you reads it).\n${aiLanguageLine(srv.settings.language) || ''}${def?.body ? `\n\nYour own instructions:\n${def.body}` : ''}${mems.length ? `\n\nWhat is remembered about the user:\n${mems.map((x) => `- ${x.text}`).join('\n')}` : ''}`;
    // Its tools: the file's list, less the ones it may not use and other MCP servers' tools; its preset never above ours.
    const slug = (x) => String(x).toLowerCase().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    let only = def?.tools || null;
    if (def?.disallowedTools?.length || def?.mcpServers?.length) {
      only = (only || cliModeTools('agent', workspace, { helper: true }).map((t) => t.name)).filter((n) => !def.disallowedTools.includes(n) && (!n.startsWith('mcp_') || !def.mcpServers.length || def.mcpServers.some((x) => n.startsWith(`mcp_${slug(x)}_`))));
    }
    const RANK = { ask: 0, reads: 1, sandbox: 2, workspace: 3, auto: 3, dontask: 3, all: 4 };
    const subPerm = def?.permissionMode && (RANK[def.permissionMode] ?? 9) <= (RANK[perm] ?? 0) ? def.permissionMode : perm;
    const effortBefore = cliEffortSet;
    if (def?.effort) cliEffortSet = def.effort;
    const sub = [{ role: 'system', content: sys }, { role: 'user', content: task }];
    let note = '';
    try { await runCliTurn({ model: subModel, messages: sub, workspace: wt ? wt.path : workspace, mode: 'agent', perm: subPerm, askFn, typed: task, signal, rec: null, turnId, maxTurns: def?.steps || 20, helper: true, only, ckChat: wt ? null : rec?.id }); }
    finally {
      cliEffortSet = effortBefore;
      if (wt) {
        const fin = await srv.finishHelperWorktree({ repo: wt.repo, root: wt.root, branch: wt.branch, base: wt.base, message: `Helper${def ? ` (${def.name})` : ''}: ${task.split('\n')[0].slice(0, 120)}` }).catch((e) => ({ error: e.message }));
        note = fin.error ? `[The helper's changes could not be put on a branch: ${fin.error}. They are still in ${wt.root}.]`
          : fin.changed ? `[The helper worked in its own Git copy. Its changes are committed on the branch ${fin.branch}:\n${fin.stat}\nThey are NOT in the working folder yet: merge them with run_command "git merge ${fin.branch}", or tell the user the branch name.]`
            : '[The helper worked in its own Git copy and changed nothing; the copy was removed.]';
      }
    }
    const last = [...sub].reverse().find((m) => m.role === 'assistant' && m.content);
    return { ok: !!last, output: `${last ? `The helper's report:\n${last.content}` : 'The helper finished without a report.'}${note ? `\n\n${note}` : ''}` };
  }
  return { ok: false, output: `Error: ${tc.name} is not available in the terminal.` };
}
let cliAskText = async () => '';
// MCP servers' questions (elicitation): asked here in the terminal, sent as an elicitation_request event with
// --input-format stream-json (answered by an {"type":"elicitation_response","id",…,"action","content"} line), or
// declined when there is no one to ask (a piped run).
let cliElicitMode = 'ask'; // 'ask' | 'stream' | 'decline'
const cliElicitSeen = new Set();
let cliElicitBusy = false;
function watchElicitations() {
  const t = setInterval(async () => {
    if (cliElicitBusy) return;
    const e = srv.pendingElicitations().find((x) => !cliElicitSeen.has(x.id));
    if (!e) return;
    cliElicitSeen.add(e.id);
    if (cliElicitMode === 'stream') { emit({ type: 'elicitation_request', id: e.id, server: e.server, message: e.message, mode: e.mode, url: e.url, requested_schema: e.schema }); return; }
    if (cliElicitMode === 'decline') { srv.answerElicitation(e.id, { action: 'decline' }); return; }
    cliElicitBusy = true;
    try { srv.answerElicitation(e.id, await cliAskElicitation(e)); } catch { srv.answerElicitation(e.id, { action: 'cancel' }); } finally { cliElicitBusy = false; }
  }, 800);
  t.unref?.();
}
// A page in the user's browser: never through a shell (the address comes from a server).
function openInBrowser(url) {
  if (!/^https?:\/\//i.test(url)) return;
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* the address is shown */ }
}
async function cliAskElicitation(e) {
  console.log(e.server === 'SSH' ? `\n${C.accent}ssh asks:${C.reset} ${C.text}${e.message}${C.reset}` : `\n${C.accent}The MCP server "${e.server}" asks:${C.reset} ${C.text}${e.message}${C.reset}`);
  if (e.mode === 'url') {
    console.log(`${C.dim}It wants you to open: ${e.url}${C.reset}`);
    const a = String(await cliAskText('Open it in your browser? (y = open, n = decline, empty = cancel) ')).trim().toLowerCase();
    if (a.startsWith('y')) { openInBrowser(e.url); return { action: 'accept', content: {} }; }
    return { action: a.startsWith('n') ? 'decline' : 'cancel' };
  }
  console.log(`${C.dim}(Leave a field with * empty to cancel; type !decline to decline.)${C.reset}`);
  const req = new Set(e.schema?.required || []); const content = {};
  for (const [k, p] of Object.entries(e.schema?.properties || {}).slice(0, 20)) {
    const choices = Array.isArray(p.enum) ? p.enum.map(String) : p.type === 'boolean' ? ['yes', 'no'] : null;
    const raw = String(await cliAskText(`  ${p.title || k}${req.has(k) ? ' *' : ''}${p.description ? ` (${p.description})` : ''}${choices ? ` [${choices.join('/')}]` : ''}: `, undefined, { hidden: p.format === 'password' })).trim();
    if (raw === '!decline') return { action: 'decline' };
    if (!raw) { if (req.has(k)) return { action: 'cancel' }; continue; }
    content[k] = p.type === 'boolean' ? /^(y|yes|true|1)$/i.test(raw) : p.type === 'integer' ? parseInt(raw, 10) : p.type === 'number' ? Number(raw) : raw;
  }
  return { action: 'accept', content };
}
// comedy mcp serve: Comedy Harness's own tools for another app, as an MCP server over stdio (one JSON-RPC message per
// line). The same rules as everywhere (public/approval.js) under --permission-mode: a call that would need an OK is
// refused with the reason (there is no one to ask here), and the hard limits (the Sandbox, Download Guard) hold.
const SERVE_TOOLS = ['list_dir', 'read_file', 'search_files', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'run_command', 'web_fetch', 'web_search'];
const SERVE_READ = new Set(['list_dir', 'read_file', 'search_files', 'web_fetch', 'web_search']);
async function mcpServe(workspace, perm) {
  const out = (msg) => realStdout(`${JSON.stringify(msg)}\n`);
  console.log = console.info = console.warn = (...a) => process.stderr.write(`${a.map(String).join(' ')}\n`); // stdout carries only the protocol
  const defs = CLI_TOOL_DEFS.filter((t) => SERVE_TOOLS.includes(t.name) && srv.tools[t.name]);
  const lines = readline.createInterface({ input: process.stdin });
  for await (const line of lines) {
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (msg?.id === undefined || msg.id === null) continue; // notifications need no answer
    const ok = (result) => out({ jsonrpc: '2.0', id: msg.id, result });
    const fail = (code, message) => out({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
    const text = (t, isError = false) => ok({ content: [{ type: 'text', text: String(t) }], ...(isError ? { isError: true } : {}) });
    if (msg.method === 'initialize') ok({ protocolVersion: msg.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'comedy-harness', version: srv.APP_VERSION }, instructions: `Comedy Harness's file, search and command tools, working in ${workspace}. Relative paths are in that folder.` });
    else if (msg.method === 'ping') ok({});
    else if (msg.method === 'tools/list') ok({ tools: defs.map((d) => ({ name: d.name, description: d.description, inputSchema: d.parameters, annotations: { readOnlyHint: SERVE_READ.has(d.name) } })) });
    else if (msg.method === 'tools/call') {
      const name = String(msg.params?.name || ''); const args = msg.params?.arguments || {};
      if (!defs.some((d) => d.name === name)) { fail(-32602, `Unknown tool ${name}`); continue; }
      const lim = srv.toolLimits(name, args, workspace, { preset: perm });
      const decision = srv.serverApproval(name, args, workspace, { preset: perm, hook: '', mode: 'agent' });
      if (lim?.refuse || lim?.ask || decision !== 'run') { text(`Not run: ${lim?.refuse || lim?.ask || `this call needs the user's OK under the "${perm === 'all' ? 'turbo' : perm}" permission preset, and comedy mcp serve has no one to ask. Start it with --permission-mode turbo, or allow it with a rule (--allow).`}`, true); continue; }
      try {
        const r = await srv.tools[name](args, workspace, { sessionId: 'mcp-serve', preset: perm });
        text(srv.finishToolOutput(name, args, typeof r === 'string' ? r : r?.text ?? JSON.stringify(r), workspace, 'mcp-serve'));
      } catch (e) { text(`Error: ${srv.toolError(name, args, e, workspace)}`, true); }
    } else fail(-32601, `${msg.method} is not supported`);
  }
  srv.stopMcp(); srv.stopRea();
  process.exit(0);
}
let cliLocalNote = ''; // the note about files the latest message names (userTurn)

// joke: the hidden joke plugin's reading of the user's message (a pure joke needs no tools, and its punchline
// or knock-knock line is checked before the reply is shown).
// signal: Ctrl+C stops the turn (the model call, a running command). rec: the saved chat (cliRecorder), turnId: the
// user message this answers (file checkpoints). helper: a delegate_task helper (no further delegation).
async function runCliTurn({ model, messages, workspace, mode, perm, askFn, joke, typed, signal, rec, turnId, maxTurns = 25, helper = false, only = null, ckChat }) {
  const onlyThese = (list) => (only ? list.filter((t) => only.includes(t.name) || (t.name === 'find_tool' && only.length > 3)) : list); // a custom helper agent's own tool list
  let allowed = joke?.quiet ? [] : onlyThese(cliModeTools(mode, workspace, { helper }));
  const lazy = mode !== 'chat' && allowed.some((t) => t.name === 'find_tool');
  const created = []; // files the agent made new this turn
  const ship = { asked: false, packaged: false, built: false, wrote: false, folder: null, ran: false, failed: false, toldRun: false, toldFix: false, denied: false };
  const turn = { ...turnFlags(typed), created: [], chat: ckChat === undefined ? rec?.id : ckChat, id: turnId }; // what the user's own words allow (public/integrity.js); the server remembers what this run created; chat + id: file checkpoints
  const toolCtx = (extra = {}) => ({ sessionId: rec?.id || 'cli', turn, preset: perm, signal, mode, ...extra });
  let finished = false;
  const repeats = {};
  const g = { failed: new Map(), attempts: new Map(), streak: 0 }; // loop interception for this turn
  const log = []; // this turn's tool calls: { name, args, content, ok }
  if (!helper) cliTurnLogs.push(log);
  const steer ={ nudges: 0, stalls: 0, verify: 0, checkedAt: -1 };
  let swept = false; // Big Brain's bug sweep, once per turn
  let lookedUp = false; // one web search per turn for something the model did not know (public/lookup.js)
  const turnUsage = { total: null }; // this turn's tokens (public/context.js)
  if (typed) cliGoals.push(typed);
  const said = typed ? intentText(typed) : ''; // the same words in English, for a message in another language
  if (typed && typed.length < 4000) for (const [n, re] of TOOL_TRIGGERS) if ((re.test(typed) || re.test(said)) && allowed.some((t) => t.name === n)) cliActivate(n); // tools the words call for
  if (isBuildRequest(typed) && allowed.some((t) => t.name === 'package_app')) cliActivate('package_app');
  if (typed) for (const n of mcpWanted(typed, cliMcpServers)) if (allowed.some((t) => t.name === n)) cliActivate(n); // tools of an MCP server the message names
  // A guide the user named ("grill me", "good-ui", or REA for reverse-engineer-anything) is loaded before the model
  // starts, as the app does (autoGuides): small models seldom go looking for one. Once per chat.
  if (typed && typed.length < 4000 && allowed.some((t) => t.name === 'find_guide')) {
    const name = srv.matchGuides(typed, workspace).find((g) => g.explicit)?.name;
    const loaded = (n) => messages.some((m) => toolMeta.get(m)?.name === 'find_guide' && toolMeta.get(m)?.args?.query === n);
    if (name && !loaded(name)) {
      const tc = { id: `call_guide_${Date.now().toString(36)}`, name: 'find_guide', args: { query: name } };
      try {
        const res = await srv.tools.find_guide(tc.args, workspace);
        const out = String(typeof res === 'string' ? res : res?.text || '');
        messages.push(model.provider === 'ollama'
          ? { role: 'assistant', content: '', tool_calls: [{ function: { name: tc.name, arguments: tc.args } }] }
          : { role: 'assistant', content: '', tool_calls: [{ id: tc.id, type: 'function', function: { name: tc.name, arguments: JSON.stringify(tc.args) } }] });
        const msg = model.provider === 'ollama' ? { role: 'tool', content: out, tool_name: tc.name } : { role: 'tool', tool_call_id: tc.id, content: out };
        toolMeta.set(msg, { name: tc.name, args: tc.args, ok: true, order: -1 });
        messages.push(msg);
        console.log(`  ${C.accent}\u25cf${C.reset} ${C.bold}${C.text}find_guide${C.reset} ${C.accentSoft}${name}${C.reset} ${C.faint}(loaded for this task)${C.reset}`);
      } catch { /* the model can still load it itself */ }
    }
  }

  for (let step = 0; step < maxTurns; step++) {
    if (signal?.aborted) { console.log(`${C.warn}Stopped.${C.reset}`); return; }
    // the everyday tools in their order, then the loaded extras in the order they were loaded (see cliActivate)
    const activeTools = !lazy ? allowed : [...allowed.filter((t) => CLI_CORE.has(t.name) && !cliActive.has(t.name)), ...[...cliActive].map((n) => allowed.find((t) => t.name === n)).filter(Boolean)];
    const later = allowed.filter((t) => !activeTools.includes(t));
    let view = cliView(messages, model, log, mode === 'plan');
    if (await cliCompact(model, messages, view, activeTools, turnUsage)) view = cliView(messages, model, log, mode === 'plan'); // past 80% of the window: fold the oldest part
    const live = cliLive();
    let reply;
    try { reply = await cliModelCall(model, view, activeTools, turnUsage, { signal, onText: live.text, onThink: live.think }); }
    catch (e) {
      live.stop(); live.end();
      if (signal?.aborted || e?.name === 'AbortError') { console.log(`\n${C.warn}Stopped.${C.reset}`); return; }
      throw e;
    }
    live.stop();
    if (!reply.toolCalls.length && reply.content && activeTools.length) { // a call written as text (JSON, or "find_guide good-ui")
      const r = rescueTextCalls(reply.content, activeTools, later);
      if (r) { reply.toolCalls = r.calls; reply.content = r.text; }
    }
    reply.toolCalls = reply.toolCalls.map((tc) => repairToolCall(tc, activeTools, later)); // other harnesses' names and arguments, see toolrepair.js
    const echoed = !reply.toolCalls.length && (/<\/?tool_(?:response|result|output)>|\[Comedy Harness, not part of the tool output/.test(reply.content || '') || ECHO_RE.test(reply.content || '')); // a made-up tool result (public/steer.js)
    if (reply.content) reply.content = cleanEcho(reply.content.replace(/<\/?tool_(?:response|call|result)>\s*/g, '')); // small models echo the wrapper around a tool result, and the harness's own notes
    for (const tc of reply.toolCalls) if (tc.activate) cliActivate(tc.activate); // a tool called by name loads
    const miss = joke && !reply.toolCalls.length ? checkReply(joke, reply.content) : null;
    if (miss) {
      // One more try with a firmer note; if that misses too, the line goes in as it should be.
      const again = messages.map((m, i) => (i === messages.length - 1 && m.role === 'user' ? { ...m, content: `${m.content}\n\n${redoNote(miss)}` } : m));
      const second = await cliModelCall(model, again, activeTools, turnUsage);
      const still = checkReply(joke, second.content);
      reply.content = still && miss.fix ? (miss.mode === 'append' ? `${miss.fix}\n\n${second.content}` : miss.fix) : second.content;
    }
    if (typed && reply.content && !reply.toolCalls.length) reply.content = fixReply(typed, reply.content); // pun spelling echoed back -> real name; a wrong count or date gets the exact one (Big Brain)
    if (joke && reply.content) reply.content = tidyReply(joke, reply.content); // no "/s" after a punchline
    // Gave up for lack of knowledge ("MCP is not a concept I know"): one web search for the term the user wrote, then
    // one more try from the results. Once per turn, never for something already searched (public/lookup.js).
    if (!reply.toolCalls.length && !lookedUp && typed && cliWebOn() && !joke?.quiet) {
      const gap = knowledgeGap(reply.content, typed);
      const searched = gap && log.some((c) => c.name === 'web_search' && String(c.args?.query || '').toLowerCase().includes(gap.term.toLowerCase()));
      if (gap && !searched && !cliLocalNote.toLowerCase().includes(gap.term.toLowerCase())) { // (a file in the folder is read, not searched)
        lookedUp = true;
        live.end();
        process.stdout.write('\r\x1b[K');
        console.log(`  ${C.accent}\u25cf${C.reset} ${C.bold}${C.text}web_search${C.reset} ${C.accentSoft}${gap.term}${C.reset} ${C.faint}(auto-lookup "${gap.query}")${C.reset}`);
        let hits = [];
        try {
          hits = resultsMention((await srv.webSearch(gap.query)).results, gap.term);
          // Nothing about the term: the term alone, once (the extra words can throw Wikipedia off). At most two queries.
          if (!hits.length && gap.query.toLowerCase() !== gap.term.toLowerCase()) hits = resultsMention((await srv.webSearch(gap.term)).results, gap.term);
        } catch { /* nothing found */ }
        if (hits.length) {
          console.log(`  ${C.rule}\u2570\u2500${C.reset} ${C.muted}${hits.length} result${hits.length === 1 ? '' : 's'}: ${hits.map((x) => x.title).join(' | ').slice(0, 110)}${C.reset}`);
          messages.push({ role: 'assistant', content: reply.content || '' });
          messages.push({ role: 'user', content: `[Web search results fetched just now by Comedy Harness:\n${hits.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n')}\n]\n\n${lookupNote(gap.term)}` });
          continue;
        }
        reply.content = `${reply.content}\n\n${lookupEmpty(gap.term)}`;
      }
    }
    live.show(reply.content);
    if (reply.content) emit({ type: 'assistant', text: reply.content });
    const assistantMsg = {
      role: 'assistant',
      content: reply.content || '',
      ...(reply.toolCalls.length ? {
        tool_calls: model.provider === 'ollama'
          ? reply.toolCalls.map((t) => ({ function: { name: t.name, arguments: t.args } }))
          : reply.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) } })),
      } : {}),
    };
    if (reply.thinkingBlocks?.length) assistantMsg.thinking_blocks = reply.thinkingBlocks; // (Anthropic: sent back with the reply)
    messages.push(assistantMsg);
    const recMsg = rec?.assistant(reply, model);
    if (!reply.toolCalls.length) {
      // Asked to build an app, but the code is only in the chat (or it says it made files) and nothing was written.
      const onlyText = !ship.wrote && allowed.some((t) => t.name === 'write_file') && typed && typed.length < 4000 && BUILD_APP_RE.test(typed)
        && (CODE_IN_CHAT_RE.test(reply.content || '') || CLAIMS_BUILT_RE.test(reply.content || ''));
      if (onlyText && ship.built) console.log(`${C.warn}Nothing was saved: no file was written, so this app, its update.bat and its installer exist only as text above.${C.reset}`);
      if (onlyText && !ship.built) {
        ship.built = true;
        const st = await shipState(path.resolve(workspace)).catch(() => ({ files: [] }));
        console.log(`${C.dim}(Comedy Harness: nothing was written, asking it to create the files)${C.reset}`);
        messages.push({ role: 'user', content: `Comedy Harness check: no file was written this turn. Everything in the working folder ${workspace}: ${st.files.join(', ') || '(nothing)'}. Code shown in the chat is not saved anywhere, so the app does not exist yet. Build it for real now: create each file with write_file (you can reuse the code you just wrote), check that it works, then call package_app and run "update.bat nopause". Only say a file or installer exists after a tool result shows it.` });
        continue;
      }
      // A new app with no update.bat or installer: one reminder, then a plain note if it still has none.
      if (ship.folder === null && !ship.denied && created.length && allowed.some((t) => t.name === 'package_app') && isBuildRequest(typed)) {
        const note = await cliShipNote(workspace, created);
        if (note && !ship.asked) {
          ship.asked = true;
          cliActivate('package_app'); // the reminder asks for it, so it loads
          console.log(`${C.dim}(Comedy Harness: asking it to add update.bat and the installer)${C.reset}`);
          messages.push({ role: 'user', content: note.text });
          continue;
        }
        if (note) console.log(`${C.warn}This app has no ${note.missing} yet.${C.reset}`);
      }
      // update.bat ran and failed: one pass to fix it, then a plain note.
      if (ship.folder !== null && ship.failed && process.platform === 'win32') {
        if (!ship.toldFix) {
          ship.toldFix = true;
          console.log(`${C.dim}(Comedy Harness: update.bat failed, asking it to fix it)${C.reset}`);
          messages.push({ role: 'user', content: `Comedy Harness check: update.bat in "${ship.folder}" failed (its output is above), so there is no new setup file. Read what went wrong and fix it. If it was not found, the command was run in the wrong folder: run exactly this with run_command, which works from any folder: & "${path.join(path.resolve(workspace, ship.folder), 'update.bat')}" nopause\nIf update.bat itself failed, call package_app again with overwrite: true and real update and build commands (no comments or placeholders; leave update and build out when the app needs none), then run it again. Check that the setup .exe appeared.` });
          continue;
        }
        console.log(`${C.warn}update.bat in ${path.resolve(workspace, ship.folder)} failed, so the setup file was not built. Its output above says why.${C.reset}`);
      }
      // package_app wrote update.bat, but it was never run: there is no setup file yet.
      if (ship.folder !== null && !ship.ran && process.platform === 'win32') {
        const dir = path.resolve(workspace, ship.folder);
        const st = await shipState(dir).catch(() => null);
        if (st?.update && !st.setup.length) {
          if (!ship.toldRun) {
            ship.toldRun = true;
            console.log(`${C.dim}(Comedy Harness: update.bat was never run, asking it to build the setup file)${C.reset}`);
            messages.push({ role: 'user', content: `Comedy Harness check: package_app wrote update.bat in "${ship.folder}", but update.bat has not been run, so there is no setup file in its installer folder yet. Run exactly this with run_command now (it works from any folder; if it downloads packages, the user is asked first): & "${path.join(dir, 'update.bat')}" nopause\nThen check that the setup .exe appeared and finish with your summary. Do not tell the user about a setup file before it exists.` });
            continue;
          }
          console.log(`${C.warn}The setup file has not been built yet: double-click update.bat in ${dir} to build it.${C.reset}`);
        }
      }
      // Force tool mode and the check before "done" (public/steer.js), the same as the app.
      if (['agent', 'goal', 'boost'].includes(mode) && activeTools.some((t) => t.name === 'run_command') && steer.nudges < 6 && !joke?.quiet) {
        const lastCall = log.at(-1);
        const lastFailed = !!lastCall && stepFailed(lastCall.content, lastCall.ok);
        const why = steer.stalls < 3 ? stallReason(reply.content, { lastFailed, steps: log.length, names: activeTools.map((t) => t.name), echoed }) : null;
        let nudge = why ? NUDGE[why] : '';
        if (why) steer.stalls++;
        const writes = log.filter((c) => ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(c.name) && !stepFailed(c.content, c.ok));
        const lastWrite = writes.length ? log.lastIndexOf(writes.at(-1)) : -1;
        if (!nudge && writes.length && steer.verify < 2 && lastWrite > steer.checkedAt) {
          steer.checkedAt = lastWrite;
          const files = [...new Set(writes.map((c) => c.args.path).filter(Boolean))];
          const renames = writes.flatMap((c) => {
            const a = c.args || {};
            const before = c.name === 'edit_file' ? a.old_string : c.name === 'multi_edit' ? (a.edits || []).map((e) => e?.old_string || '').join('\n') : String(a.patch || '').split('\n').filter((l) => /^-(?!--)/.test(l)).join('\n');
            const after = c.name === 'edit_file' ? a.new_string : c.name === 'multi_edit' ? (a.edits || []).map((e) => e?.new_string || '').join('\n') : String(a.patch || '').split('\n').filter((l) => /^\+(?!\+\+)/.test(l)).join('\n');
            return renamesIn(before || '', after || '');
          });
          const check = srv.workCheck(workspace, files, renames);
          const ranAfter = log.slice(lastWrite + 1).some((c) => c.name === 'run_command');
          if (check.leftovers.length) nudge = NUDGE.leftover(check.leftovers[0]);
          else if (check.verify && !ranAfter) nudge = NUDGE.verify(files, check.verify);
          else if (check.slow?.length && !steer.perf) { nudge = NUDGE.slow(check.slow); steer.perf = true; } // the speed check (lib/perflint.js)
          if (nudge) steer.verify++;
        }
        if (nudge) {
          steer.nudges++;
          console.log(`${C.dim}(Comedy Harness: ${nudge.replace(/^SYSTEM: /, '').slice(0, 110)}…)${C.reset}`);
          messages.push({ role: 'user', content: nudge });
          continue;
        }
      }
      // Big Brain's bug sweep (as in the app): a small model, or thinking at Off or Low, gets one focused question with
      // the code in front of it, once a job that changed code is done and working (public/plugins/bigbrain.js).
      if (!swept && ['agent', 'goal', 'boost'].includes(mode) && cliWeak(model) && activeTools.some((t) => t.name === 'edit_file') && !joke?.quiet) {
        swept = true;
        const ok = (c) => !stepFailed(c.content, c.ok);
        const code = (c) => APP_FILE.test(String(c.args?.path || ''));
        const writes = log.filter((c) => ['write_file', 'edit_file', 'multi_edit'].includes(c.name) && code(c) && ok(c));
        const runs = writes.length ? log.slice(log.lastIndexOf(writes.at(-1)) + 1).filter((c) => c.name === 'run_command') : [];
        if (writes.length && (!runs.length || ok(runs.at(-1)))) {
          const paths = [...new Set(log.filter((c) => ['write_file', 'edit_file', 'multi_edit', 'read_file'].includes(c.name) && code(c) && ok(c)).map((c) => String(c.args.path)))].slice(0, 3);
          const files = paths.map((p) => { try { return { path: p, text: fs.readFileSync(path.resolve(workspace, p), 'utf8') }; } catch { return null; } }).filter(Boolean);
          const note = bugSweepNote(files);
          if (note) {
            console.log(`${C.dim}(Comedy Harness: bug sweep, one more look at ${files.map((f) => f.path).join(', ')})${C.reset}`);
            messages.push({ role: 'user', content: note });
            continue;
          }
        }
      }
      // Still broken when the nudges ran out: say so plainly instead of letting "done" stand.
      if (['agent', 'goal', 'boost'].includes(mode)) {
        const writes = log.filter((c) => ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(c.name) && !stepFailed(c.content, c.ok));
        if (writes.length) {
          const lastWrite = log.lastIndexOf(writes.at(-1));
          const runs = log.slice(lastWrite + 1).filter((c) => c.name === 'run_command');
          const renames = writes.flatMap((c) => (c.name === 'edit_file' ? renamesIn(c.args.old_string || '', c.args.new_string || '') : []));
          const check = srv.workCheck(workspace, [...new Set(writes.map((c) => c.args.path).filter(Boolean))], renames);
          const note = unfinishedNote({ leftovers: check.leftovers, lastRunFailed: runs.length > 0 && stepFailed(runs.at(-1).content, runs.at(-1).ok), unverified: !runs.length ? check.verify || '' : '' });
          if (note) console.log(`${C.warn}${note}${C.reset}`);
        }
        // The report (public/report.js): what this job changed, added and ran, from the tool log, when the reply has
        // none; a report that leaves out a changed file gets it named. It stays in the history for the next turn.
        const facts = reportFacts(log);
        let extra = '';
        if (!hasReport(reply.content)) extra = reportText(facts);
        else { const missing = missingFromReport(reply.content, facts); if (missing.length) extra = `Also changed this turn (from the tool log): ${missing.join(', ')}`; }
        if (extra) { console.log(`\n${C.dim}${extra}${C.reset}`); assistantMsg.content = `${assistantMsg.content}\n\n${extra}`; if (recMsg) recMsg.content = assistantMsg.content; }
      }
      finished = true;
      break;
    }

    // The same rules as the app's loop: reads in a row that need no OK start together (up to 6; their results are
    // still handled in order), and the rest of a reply is skipped once the user says no; a change to a file whose
    // earlier change in this reply failed is skipped too. Every call gets a result.
    const calls = reply.toolCalls;
    const started = new Map(); // call -> its promise, for reads started early
    let skipAll = '';
    const failedPaths = new Set();
    const toolFn = (tc) => srv.toolFor(tc.name) || (tc.name.startsWith('rea_') ? (a, ws) => srv.reaCall(tc.name.slice(4), a, ws, srv.settings)
      : CLI_MCP.has(tc.name) ? (a, ws) => srv.mcpCall(srv.settings, ws, tc.name, a) : null);
    // Whether a call waits for an OK: the same rules as the app and the server (public/approval.js); studio and note
    // tools keep the CLI's own rules. 'run' | 'ask' | 'deny' | 'check'.
    const decide = (c, hook = '') => (srv.pageDecides(c.name) ? (cliNeedsConfirm(perm, c.name, c.args, workspace) && hook !== 'allow' ? 'ask' : 'run')
      : srv.serverApproval(c.name, c.args || {}, workspace, { preset: perm, hook, mode }));
    for (let ci = 0; ci < calls.length; ci++) {
      const tc = calls[ci];
      const limited = (c) => srv.toolLimits(c.name, c.args || {}, workspace, { preset: perm });
      if (!started.has(tc) && CLI_PARALLEL.has(tc.name) && !tc.error && decide(tc) === 'run' && !limited(tc)) {
        for (let j = ci; j < calls.length && j < ci + 6; j++) {
          const c = calls[j];
          if (!CLI_PARALLEL.has(c.name) || c.error || decide(c) !== 'run' || limited(c)) break;
          const fn = toolFn(c);
          if (!fn) break;
          const p = Promise.resolve().then(() => fn(c.args, workspace, toolCtx()));
          p.catch(() => {}); // a read that is never used (refused below) must not crash the run
          started.set(c, p);
        }
      }
      console.log(formatToolCall(tc.name, tc.args || {}));
      emit({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args || {} });
      const pushTool = (content, ok, meta = null) => { // the result, remembered for pruning and the anchor (public/steer.js)
        const msg = model.provider === 'ollama' ? { role: 'tool', content: String(content), tool_name: tc.name } : { role: 'tool', tool_call_id: tc.id, content: String(content) };
        toolMeta.set(msg, { name: tc.name, args: tc.args || {}, ok, order: log.length });
        log.push({ name: tc.name, args: tc.args || {}, content: String(content), ok });
        messages.push(msg);
        rec?.tool(tc, String(content), ok, meta);
        emit({ type: 'tool_result', id: tc.id, name: tc.name, ok, output: String(content).slice(0, 4000) });
        console.log(formatToolResult(content, ok, meta));
      };
      // Loop interception (the same as the app's runGuarded): a call that could not be repaired, an identical call
      // that already failed, or the same attempt failing a third time answers with a SYSTEM note instead of running.
      const key = callKey(tc);
      const fk = failKey(tc);
      const tries = fk ? g.attempts.get(fk) : null;
      const target = ['write_file', 'edit_file', 'multi_edit'].includes(tc.name) && tc.args?.path ? String(tc.args.path).replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase() : '';
      const skipped = skipAll || (target && failedPaths.has(target) ? `Not run: the change to ${tc.args.path} just before this one, in the same reply, failed, so this one was written for a file that is not what you expected. Read ${tc.args.path} again, then make the changes again.` : '');
      if (skipped) { pushTool(skipped, false); continue; }
      const refusal = tc.error || (g.failed.has(key) ? repeatNote(g.failed.get(key)) : '') || (tries && tries.count >= 2 ? sameAttemptNote(tc, tries.count, tries.output) : '');
      if (refusal) { g.streak++; pushTool(refusal, false); continue; }
      if (tc.name === 'find_tool') { pushTool(cliFindTool(tc.args?.query ?? tc.args?.name, allowed), true); continue; }
      // The task list, a question, a memory, earlier chats and helpers are the harness's own (no approval).
      if (CLI_HARNESS.has(tc.name)) {
        const r = await cliHarnessTool(tc, { model, workspace, mode, perm, askFn, signal, rec, helper, turnId });
        pushTool(r.output, r.ok !== false);
        continue;
      }
      const again = repeatSeen(repeats, key, CLI_READ_ONLY.has(tc.name)); // the same successful call again (DeepSeek Harness's reminder)
      if (again?.skip) { pushTool(again.note, true); continue; }
      if (tc.name === 'package_app') ship.packaged = true;
      if (tc.name === 'run_command' && /\bupdate\.bat\b/i.test(String(tc.args?.command || ''))) ship.ran = true; // tried, even if refused: no second ask
      // A web server only to look at a plain page is not needed: the folder is served already (public/preview.js).
      if ((tc.name === 'run_command' || (tc.name === 'manage_task' && tc.args?.action === 'start')) && isStaticServer(tc.args?.command)) {
        const base = await srv.previewUrlFor(workspace).catch(() => '');
        if (base) { pushTool(previewNote(base), true); continue; }
      }
      if (['web_fetch', 'web_interact'].includes(tc.name) && /^file:/i.test(String(tc.args?.url || ''))) {
        const http = previewForFileUrl(tc.args.url, workspace, await srv.previewUrlFor(workspace).catch(() => ''));
        if (http) tc.args = { ...tc.args, url: http };
      }
      // The hard limits (server.js toolLimits): permission rules that deny, the denylist, the Sandbox, the Internet
      // policy. A rule that says ask, or a site off the allowlist, asks below.
      const lim = srv.toolLimits(tc.name, tc.args || {}, workspace, { preset: perm });
      if (lim?.refuse) { pushTool(`Error: ${lim.refuse}`, false); continue; }
      // Your hooks (lib/hooks.js): one can stop this call, let it run without asking, or always ask.
      const pre = await cliHooks('PreToolUse', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {} }, workspace);
      if (pre.decision === 'block') { pushTool(`Error: The user's hook stopped this call: ${pre.reason}`, false); continue; }
      if (pre.updatedInput && typeof pre.updatedInput === 'object') tc.args = pre.updatedInput; // the hook changed the arguments
      let decision = decide(tc, ['allow', 'ask'].includes(pre.decision) ? pre.decision : '');
      if (lim?.ask && decision === 'run') decision = 'ask';
      if (decision === 'deny') { pushTool(`Error: ${DONTASK_DENIED}`, false); continue; }
      if (decision === 'check') { // the Auto preset: the safety check first (public/classify.js)
        const lastAsk = [...messages].reverse().find((m) => m.role === 'user' && typeof m.content === 'string')?.content || '';
        const v = await classifyCall({ name: tc.name, args: tc.args || {} }, { request: lastAsk, workspace, mode }, async (msgs) => (await callCliModel(model, msgs, [])).content);
        console.log(`${C.dim}  (safety check: ${v.decision}${v.reason ? `, ${v.reason}` : ''})${C.reset}`);
        if (v.decision === 'deny') { pushTool(`Error: ${v.reason} Do it another way, or tell the user.`, false); continue; }
        decision = v.decision === 'allow' ? 'run' : 'ask';
        if (v.decision === 'allow') srv.approvals.issue({ sessionId: rec?.id || 'cli', tool: tc.name, args: tc.args || {}, decision: 'auto', by: 'auto' });
      }
      const reason = decision === 'ask' ? (cliNeedsConfirm(perm, tc.name, tc.args, workspace) || (lim?.ask || pre.decision === 'ask' ? 'ASKS FIRST' : 'NEEDS YOUR OK')) : '';
      // Your PermissionRequest hooks may answer for you.
      const permHook = reason ? await cliHooks('PermissionRequest', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {} }, workspace).catch(() => null) : null;
      if (permHook?.decision === 'allow') srv.approvals.issue({ sessionId: rec?.id || 'cli', tool: tc.name, args: tc.args || {}, decision: 'hook', by: 'hook' });
      if (reason && permHook?.decision !== 'allow') {
        const box = formatApprovalBox({ reason, tool: tc.name, args: tc.args || {}, note: lim?.ask || '' });
        if (box.banner && !opts.permTool) console.log(box.banner);
        const ok = permHook?.decision === 'block' ? false : await askFn(box.ask, signal, { tool: tc.name, input: tc.args || {}, reason });
        if (!ok) {
          if (tc.name === 'package_app') ship.denied = true; // never asked about again this turn
          cliHooks('PermissionDenied', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {} }, workspace).catch(() => {});
          g.failed.set(key, 'Denied by user.'); // the same call again is not asked again
          pushTool('Denied by user. Do not ask for this again; tell the user what is missing or try another way that needs no download.', false);
          skipAll = `Not run: the user denied ${tc.name} earlier in this reply, so the rest of it was skipped. Tell the user what is missing, or try another way.`;
          continue;
        }
        srv.approvals.issue({ sessionId: rec?.id || 'cli', tool: tc.name, args: tc.args || {}, decision: 'once', by: 'cli' }); // the log of approvals (lib/approvals.js)
      }
      let out; let resMeta = null;
      // A command prints as it runs (dim), so a long build or test run is not a silent wait.
      let printed = false;
      let atLineStart = true;
      const rail = isColorEnabled() ? `  ${C.rule}\u2502${C.reset} ${C.dim}` : '';
      const onChunk = tc.name === 'run_command' || tc.name === 'manage_mcp' ? (t) => { // manage_mcp prints the OAuth sign-in link while it waits
        if (!printed) { printed = true; }
        if (!isColorEnabled()) { process.stdout.write(t); return; }
        const s = String(t);
        for (let i = 0; i < s.length; i++) {
          if (atLineStart && s[i] !== '\n' && s[i] !== '\r') { process.stdout.write(rail); atLineStart = false; }
          process.stdout.write(s[i]);
          if (s[i] === '\n') atLineStart = true;
        }
      } : undefined;
      try {
        const fn = toolFn(tc);
        if (!fn) out = 'Unknown tool';
        else {
          // approved: the user said yes to this call (run_code: the MCP tools its code names may run, server.js codeTool).
          // Code mode's privacy tokens ([EMAIL_1]) become the real values for the tool (lib/codemode.js).
          const priv = tc.name !== 'run_code' ? srv.codePrivacy?.get(rec?.id || 'cli') : null;
          const res = started.has(tc) ? await started.get(tc) : await fn(priv ? priv.untokenize(tc.args) : tc.args, workspace, toolCtx({ onChunk, approved: !!reason || permHook?.decision === 'allow' }));
          resMeta = res?.meta || null;
          out = srv.finishToolOutput(tc.name, tc.args, typeof res === 'string' ? res : res?.text, workspace, rec?.id || 'cli'); // folder rules, long output saved to a file
          // Tool screenshots in the CLI (web_interact screenshot, preview_screenshot, run_e2e failure): run built-in vision so terminal agents can inspect them too.
          const shotData = (tc.name === 'web_interact' && tc.args?.action === 'screenshot' && resMeta?.browserState?.screenshot) || (resMeta?.image && /^data:image\//.test(resMeta.image) ? resMeta.image : '');
          if (shotData && typeof srv.seeImages === 'function') {
            try {
              const sm = /^data:(image\/[^;,]+);base64,(.+)$/i.exec(String(shotData));
              if (sm) {
                const vr = await srv.seeImages([{ name: `${tc.name}.png`, mime: sm[1], data: sm[2] }], { mode: 'companion', signal });
                const rep = vr?.companion || vr?.results?.[0]?.companion;
                if (rep) out = `${out}\n\n[Built-in vision measured this ${tc.name} screenshot from its pixels:\n${rep}\n]`;
              }
            } catch { /* silent helper must never break a CLI tool result */ }
          }
          if (res?.meta?.mcp?.changed) { // a server was added or connected: its tools work from the next step on
            await loadCliMcp(workspace, 2000);
            allowed = joke?.quiet ? [] : onlyThese(cliModeTools(mode, workspace, { helper }));
            for (const n of (res.meta.mcp.tools || []).slice(0, 4)) cliActivate(n);
          }
          if (again?.note) out = `${again.note}\n\n${out}`;
        }
      } catch (e) { out = `Error: ${srv.toolError(tc.name, tc.args, e, workspace)}`; }
      if (printed) process.stdout.write(`${C.reset}\n`);
      const post = await cliHooks('PostToolUse', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {}, tool_output: String(out ?? '').slice(0, 20000), ok: !/^Error:/.test(String(out)) }, workspace).catch(() => null);
      if (post?.updatedOutput != null) out = post.updatedOutput; // the hook replaced what the AI sees
      const failHook = /^Error:/.test(String(out)) ? await cliHooks('PostToolUseFailure', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {}, error: String(out).slice(0, 20000) }, workspace).catch(() => null) : null;
      const hookNotes = [...(post?.context || []), ...(failHook?.context || []), ...(post?.decision === 'block' && post.reason ? [post.reason] : [])];
      if (hookNotes.length) out = `${out}\n\n[Note from the user's hooks:\n${hookNotes.join('\n\n')}]`;
      if (tc.name === 'write_file' && /^Created /.test(String(out))) created.push(String(tc.args?.path || '')); // a new file: maybe a new app
      if (['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'package_app', 'create_image', 'create_sound', 'create_video', 'create_3d'].includes(tc.name) && !/^Error:/.test(String(out))) ship.wrote = true; // (a picture or sound for a game is not the game: no nudge to build it)
      if (tc.name === 'package_app' && !/^Error:/.test(String(out))) { ship.folder = /^Wrote update\.bat, .*? in (.+?) for "/.exec(String(out))?.[1] || String(tc.args?.folder || '.'); ship.ran = false; ship.failed = false; } // update.bat still has to run
      if (tc.name === 'run_command' && /\bupdate\.bat\b/i.test(String(tc.args?.command || ''))) ship.failed = /\*\*\* Update failed|\[exit code [1-9]\d*\]/.test(String(out));
      const bad = /^Error:/.test(String(out)) || out === 'Unknown tool' || (tc.name === 'run_command' && stepFailed(out));
      if (bad && target) failedPaths.add(target);
      if (bad) {
        g.failed.set(key, String(out));
        if (fk) g.attempts.set(fk, { count: (tries?.count || 0) + 1, output: String(out) });
        g.streak++;
        if (g.streak === 3) out = `${out}\n\n${failStreakNote(3)}`;
      } else {
        g.streak = 0;
        if (['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'package_app', 'run_command'].includes(tc.name)) { g.failed.clear(); g.attempts.clear(); } // something changed: earlier failures may work now
        else if (fk) g.attempts.delete(fk);
      }
      pushTool(out, !bad, resMeta);
    }
  }
  if (!finished && !signal?.aborted) console.log(`${C.warn}Stopped after ${maxTurns} steps (the most for one answer; --max-turns changes it). Say "continue" to go on.${C.reset}`);
}
// `comedy rea <file>` and /rea <file>: REA (Reverse Engineer Anything) says what the file or app folder is; an archive
// or app package also gets its inventory summary. Without an installed REA, the small built-in header check runs.
// comedy upgrade: the terminal's Update button. Says why when there's nothing to do (up to date, checks still
// running or failed, offline, not on main), else asks, then runs update.bat pull in this window (Windows) or git pull
// and npm install (macOS, Linux). Returns the exit code.
async function cliUpgrade(opts) {
  const st = await srv.selfUpdateState({ force: true });
  const short = (c) => String(c || '').slice(0, 7);
  const n = st.remote?.behind || 0;
  const commits = `${n} new commit${n === 1 ? '' : 's'}`;
  if (st.state === 'off') { console.log('The update check is off (Settings → General → Check for updates).'); return 0; }
  if (st.state === 'current') { console.log(`${C.ok}Up to date${C.reset} ${C.muted}(${short(st.local?.commit)}, GitHub's main branch has nothing newer)${C.reset}`); return 0; }
  if (st.state === 'pending') { console.log(`main has ${commits}, but its checks haven't all finished${st.checks?.waiting?.length ? ` (${st.checks.waiting.join(', ')})` : ''}. Try again in a few minutes.`); return 0; }
  if (st.state === 'failed') { console.log(`${C.bad}Not updating:${C.reset} main has ${commits}, but a check failed (${(st.checks?.failed || []).join(', ')}).`); return 1; }
  if (st.state === 'diverged') { console.log('This copy has commits that main doesn’t, and main has new ones too. Merge or rebase by hand.'); return 1; }
  if (st.state !== 'available') { console.log(`Couldn't check for updates${st.reason === 'offline' ? ': there is no internet connection' : st.error ? `: ${st.error}` : ''}.`); return 1; }
  console.log(`${C.bold}${C.accent}Update ready:${C.reset} ${commits} on main, every check green. Newest: ${st.remote.message}`);
  if (st.blocker) { console.error(`${C.bad}Can't update here:${C.reset} ${st.blockerText}`); return 1; }
  let ok = !!opts.yes;
  if (!ok) {
    if (!process.stdin.isTTY) { console.log('Run it with --yes to update without asking.'); return 1; }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    ok = await askOn(rl)(`Update now? It closes the desktop app, gets main, installs and rebuilds. [y/N] `);
    rl.close();
  }
  if (!ok) { console.log('Not updated.'); return 0; }
  const src = st.local.source;
  const r = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/c', 'update.bat', 'pull'], { cwd: src, stdio: 'inherit' })
    : spawnSync('sh', ['-c', 'git pull --ff-only origin main && npm install --no-fund --no-audit'], { cwd: src, stdio: 'inherit' });
  if (r.status !== 0) return r.status || 1;
  if (process.platform !== 'win32') console.log(`Updated. Rebuild the desktop app with npm run package:${process.platform === 'darwin' ? 'mac' : 'linux'}.`);
  else console.log('Updated. Start the CLI again to use the new version.');
  return 0;
}

// comedy setup-ide: register Comedy Harness as an ACP agent in every IDE found on this PC (lib/ideconnect.js).
//   --dry-run     show what would change, write nothing      --uninstall   take it out again
//   --doctor      list what was found and start the agent once to check it answers
// A VS Code-family editor needs the ACP Client extension first: that's a download, so it's named and asked.
async function cliSetupIde(args, opts) {
  const { detectIdes, registerIde, unregisterIde, extensionInstallCommand } = await import('./lib/ideconnect.js');
  const spec = srv.ideAgentSpec();
  if (spec.error) { console.error(spec.error); return 1; }
  const dry = args.includes('--dry-run');
  const remove = args.includes('--uninstall');
  const found = (await detectIdes({ agent: spec })).filter((t) => t.detected);
  if (!found.length) { console.log('No IDE that speaks ACP was found on this PC (Zed, JetBrains, Windsurf, VS Code family, Obsidian, T3 Code).'); return 0; }
  console.log(`${C.muted}Agent: ${spec.command} ${spec.args.join(' ')}${C.reset}`);
  if (args.includes('--doctor')) {
    for (const t of found) console.log(`  ${t.upToDate ? `${C.ok}●${C.reset}` : t.registered ? `${C.warn}●${C.reset}` : `${C.faint}○${C.reset}`} ${t.name}${t.registered ? (t.upToDate ? ' (connected)' : ' (connected to an older path)') : ''}${t.notes ? ` ${C.muted}· ${t.notes}${C.reset}` : ''}`);
    const r = await srv.ideSelfTest();
    console.log(r.ok ? `${C.ok}The agent answers:${C.reset} ${r.agent}, ACP version ${r.protocolVersion}.` : `${C.bad}The agent didn't answer:${C.reset} ${r.error}`);
    return r.ok ? 0 : 1;
  }
  let failed = 0;
  for (const t of found) {
    if (!remove && t.needsExtension && !t.extensionInstalled) {
      const ext = extensionInstallCommand(t);
      if (!ext || dry) { console.log(`  ${C.faint}○${C.reset} ${t.name}: ${t.notes}`); continue; }
      const rl = !opts.yes && process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
      const ok = opts.yes ? false : rl ? await askOn(rl)(`${t.name} needs the "${t.needsExtension}" extension (a download from its marketplace, about 1 MB). Install it? [y/N] `) : false;
      rl?.close();
      if (!ok) { console.log(`  ${C.faint}○${C.reset} ${t.name}: skipped (needs the ${t.needsExtension} extension)`); continue; }
      const r = spawnSync(ext.command, ext.args, { stdio: 'inherit', shell: process.platform === 'win32' && /.(cmd|bat)$/i.test(ext.command) });
      if (r.status !== 0) { console.log(`  ${C.bad}✗${C.reset} ${t.name}: the extension didn't install`); failed++; continue; }
    }
    if (!t.configPath) { console.log(`  ${C.faint}○${C.reset} ${t.name}: ${t.notes}`); continue; }
    const r = remove ? await unregisterIde(t, spec, { dryRun: dry }) : await registerIde(t, spec, { dryRun: dry });
    if (!r.ok) failed++;
    console.log(`  ${r.ok ? (r.changed ? `${C.ok}✓${C.reset}` : `${C.faint}·${C.reset}`) : `${C.bad}✗${C.reset}`} ${t.name}: ${r.message}${r.ok && r.changed && !remove && t.notes ? ` ${C.muted}(${t.notes})${C.reset}` : ''}`);
  }
  return failed ? 1 : 0;
}

// /offline: what doesn't work without the internet (public/offline.js, the same list as the app's offline notice).
async function cliOfflineNote(always = false) {
  const net = await srv.netWatch.get(true);
  if (net.online && !always) return;
  console.log(net.online ? `${C.ok}Online.${C.reset} ${C.muted}Without the internet, these won't work:${C.reset}` : `${C.bad}${offlineLines()[0]}${C.reset}`);
  for (const l of offlineLines().slice(1)) console.log(`${C.muted}${l}${C.reset}`);
  console.log(`${C.muted}Still works: ${WORKS_OFFLINE.join(' · ')}.${C.reset}`);
}

// comedy update and /update: the same as the update button beside the name in the app (updateAll in server.js): every
// plugin fetched again from its source, then REA and every allowed MCP server restarted and listed again. What would
// download is named and asked first (--yes answers for you; with no one to answer, it is left out).
async function cliUpdateAll(workspace, ask) {
  const plan = srv.updatePlan(workspace);
  if (!plan.plugins.length && !plan.mcp.length && !plan.rea) { console.log('No MCP servers or plugins to update.'); return null; }
  const downloads = plan.downloads.length ? await ask(`${C.warn}Updating ${plan.downloads.join(', ')} downloads them again from the internet. Download? (y/N): ${C.reset}`) : false;
  console.log(`${C.dim}Updating ${[plan.rea && 'REA', ...plan.mcp.map((x) => x.name), ...plan.plugins.map((x) => x.name)].filter(Boolean).join(', ')}…${C.reset}`);
  const r = await srv.updateAll(workspace, { downloads });
  const line = (kind, x, extra = '') => console.log(`  ${x.ok ? `${C.ok}✓` : `${C.bad}✗`}${C.reset} ${kind} ${C.accentSoft}${x.name}${C.reset}${x.ok ? `${C.dim}${extra}${C.reset}` : ` ${C.dim}(${x.error || 'failed'})${C.reset}`}`);
  if (r.rea) line('MCP', { name: 'REA', ...r.rea }, `${r.rea.version ? ` ${r.rea.version}` : ''} · ${r.rea.tools} tools`);
  for (const x of r.mcp) line('MCP', x, `${x.version ? ` ${x.version}` : ''} · ${x.tools} tool${x.tools === 1 ? '' : 's'}`);
  for (const x of r.plugins) line('plugin', x, x.from && x.version && x.from !== x.version ? ` ${x.from} → ${x.version}` : x.version ? ` ${x.version}` : '');
  return r;
}
// Plugins that are on: the installed ones plus RTK, the built-in plugin. The app's Plugins tab counts RTK too, so the
// banner said "0 plugins" while the app showed one.
const rtkOn = () => rtkStatus().found && srv.settings.customizations?.rtk?.enabled !== false;
function cliPluginsOn() { return srv.pluginReg.enabled().length + (rtkOn() ? 1 : 0); }

// comedy plugin …: the same plugins as Customizations → Plugins (lib/plugins.js). Getting one from Git, GitHub, npm or
// a link downloads it, so it asks first (--yes answers for you).
async function cliPlugin(opts, workspace) {
  const [sub = 'list', ...rest] = opts.rest;
  const reg = srv.pluginReg;
  const ask = async (q) => { if (opts.yes) return true; if (!process.stdin.isTTY) return false; const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const ok = await askOn(rl)(q); rl.close(); return ok; };
  if (sub === 'list' || sub === 'ls') {
    const list = reg.list();
    const rtk = rtkStatus(); // the built-in plugin, listed first like in the app
    if (rtk.found) console.log(`  ${rtkOn() ? C.ok + 'on ' : C.faint + 'off'}${C.reset} ${C.accentSoft}RTK${C.reset} ${String(rtk.version || '').replace(/^rtk\s*/i, '')} ${C.dim}built in, compresses command output${C.reset}`);
    if (!list.length) console.log(`${rtk.found ? C.dim : ''}No${rtk.found ? ' installed' : ''} plugins. Install one: comedy plugin install <folder | .zip | git URL | owner/repo | npm:package>${rtk.found ? C.reset : ''}`);
    for (const p of list) {
      const x = p.parts || {};
      console.log(`  ${p.enabled !== false ? C.ok + 'on ' : C.faint + 'off'}${C.reset} ${C.accentSoft}${p.name}${C.reset} ${p.version || ''} ${C.dim}${[x.commands?.length && `${x.commands.length} commands`, x.skills?.length && `${x.skills.length} skills`, x.agents?.length && `${x.agents.length} agents`, x.hooksFile && 'hooks', x.mcpServers?.length && `${x.mcpServers.length} MCP servers`, x.mods?.length && `${x.mods.length} mods`, p.kind === 'mcpb' && 'MCP bundle'].filter(Boolean).join(', ')}${C.reset}`);
    }
    for (const mk of reg.marketplaces()) console.log(`  ${C.accent}marketplace${C.reset} ${mk.name} ${C.dim}${mk.source}${C.reset}`);
    return;
  }
  if (sub === 'install' || sub === 'update') {
    let src = rest.join(' ').trim();
    if (sub === 'update') src = reg.list().find((p) => p.name === src)?.source || '';
    if (!src) { console.error(`Usage: comedy plugin ${sub} <${sub === 'update' ? 'name' : 'source'}>`); process.exitCode = 1; return; }
    const k = sourceKind(src);
    if (k.download && !(await ask(`${C.warn}Getting ${src} downloads it (${k.kind}). Continue? (y/N): ${C.reset}`))) { console.log('Not installed.'); return; }
    const got = await fetchSource(src).catch((e) => { console.error(e.message); return null; });
    if (!got) { process.exitCode = 1; return; }
    try {
      const pv = reg.preview(got.dir);
      console.log(`${C.bold}${pv.name}${C.reset} ${pv.version}${pv.description ? ` — ${pv.description}` : ''}`);
      if (pv.parts) for (const [label, items] of [['commands', pv.parts.commands.map((c) => c.name)], ['skills', pv.parts.skills], ['helper agents', pv.parts.agents], ['MCP servers', pv.parts.mcpServers.map(([n, c]) => `${n} (${c.url || [c.command, ...(c.args || [])].join(' ')})`)], ['mods', pv.parts.mods.map((x) => x.name)]]) if (items.length) console.log(`  ${label}: ${items.join(', ')}`);
      if (pv.parts?.hooksFile) console.log(`  hooks: ${pv.parts.hooksFile}`);
      if (pv.server) console.log(`  MCP server: ${[pv.server.command, ...(pv.server.args || [])].join(' ')}`);
      if (Object.keys(pv.userConfig || {}).length) console.log(`${C.dim}  It asks for settings (${Object.keys(pv.userConfig).join(', ')}): set them in Customizations → Plugins after installing.${C.reset}`);
      if (!(await ask(`Install ${pv.name}? Its hooks and MCP servers run commands on this PC while it is on. (y/N): `))) { console.log('Not installed.'); return; }
      const done = await reg.install(got.dir, { source: src });
      srv.pluginsChanged();
      console.log(`${C.ok}Installed ${done.name}.${C.reset}`);
    } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await got.cleanup(); }
    return;
  }
  if (sub === 'remove' || sub === 'uninstall') { console.log((await reg.remove(rest[0] || '')) ? `Removed ${rest[0]}.` : `No plugin called ${rest[0]}.`); return; }
  if (sub === 'enable' || sub === 'disable') { console.log(reg.setEnabled(rest[0] || '', sub === 'enable') ? `${rest[0]} is ${sub === 'enable' ? 'on' : 'off'}.` : `No plugin called ${rest[0]}.`); return; }
  if (sub === 'market' || sub === 'marketplace') {
    if (rest[0] === 'add') {
      const src = rest.slice(1).join(' ');
      const k = sourceKind(src);
      if (k.download && !(await ask(`${C.warn}Getting ${src} downloads its plugin list. Continue? (y/N): ${C.reset}`))) return;
      const got = await fetchSource(src).catch((e) => { console.error(e.message); return null; });
      if (!got) { process.exitCode = 1; return; }
      try {
        const mk = readMarketplace(got.dir);
        const keep = path.join(srv.DATA, 'marketplaces', mk.name.replace(/[^\w.-]/g, ''));
        fs.rmSync(keep, { recursive: true, force: true }); fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.cpSync(got.dir, keep, { recursive: true });
        reg.addMarket({ name: mk.name, source: src, dir: keep, description: mk.description, addedAt: Date.now() });
        console.log(`Added ${mk.name}: ${mk.plugins.length} plugins. See them with: comedy plugin market ${mk.name}`);
      } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await got.cleanup(); }
      return;
    }
    const mk = reg.marketplaces().find((x) => x.name === rest[0]);
    if (!mk) { for (const x of reg.marketplaces()) console.log(`  ${x.name}  ${C.dim}${x.source}${C.reset}`); if (!reg.marketplaces().length) console.log('No marketplaces. Add one: comedy plugin market add <source>'); return; }
    for (const p of readMarketplace(mk.dir).plugins) console.log(`  ${C.accentSoft}${p.name}${C.reset} ${p.description}\n    ${C.dim}comedy plugin install ${p.source}${C.reset}`);
    return;
  }
  if (sub === 'eval') return cliPluginEval(rest[0] || '', opts, workspace);
  console.error(`Unknown: comedy plugin ${sub}`); process.exitCode = 1;
}
// comedy plugin eval <name> [--ablate]: the plugin's evals/*.json cases, each run as its own one-shot agent run in a
// fresh folder with the plugin on (and, with --ablate, off), checked by what the answer contains, the tools it
// used, and (judge) a model's yes or no. A case: { "name", "prompt", "files": { "a.js": "…" }, "expect": {
// "contains": ["…"], "notContains": ["…"], "tools": ["read_file"], "judge": "what a good answer does" } }.
async function cliPluginEval(name, opts, workspace) {
  const p = srv.pluginReg.list().find((x) => x.name === name);
  if (!p?.parts) { console.error(`No installed plugin called "${name}". Install it first (comedy plugin install <folder>).`); process.exitCode = 1; return; }
  const cases = p.parts.evals.flatMap((f) => { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(j) ? j : j.cases || []; } catch (e) { console.error(`${f}: ${e.message}`); return []; } }).filter((c) => c?.prompt);
  if (!cases.length) { console.error(`${name} has no eval cases (evals/*.json in its folder).`); process.exitCode = 1; return; }
  const self = toPath(import.meta.url);
  const judgeModel = await getAvailableCliModel(opts.model).catch(() => null);
  const runCase = (c, off) => new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-eval-'));
    for (const [f, text] of Object.entries(c.files || {})) { const full = path.resolve(dir, f); if (full.startsWith(dir)) { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, String(text)); } }
    const args = [self, 'run', '--output-format', 'stream-json', '--no-save', '--perm', opts.perm || 'workspace', '-C', dir, ...(opts.model ? ['--model', opts.model] : []), String(c.prompt)];
    const child = spawn(process.execPath, args, { env: { ...process.env, ...(off ? { COMEDY_PLUGINS_OFF: name } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
    const tools = []; let answer = ''; let buf = '';
    child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const j = JSON.parse(line); if (j.type === 'tool_use') tools.push(j.name); if (j.type === 'result') answer = String(j.result || ''); } catch { /* not JSON */ } } });
    const timer = setTimeout(() => child.kill(), (Number(c.timeout) || 300) * 1000);
    child.on('close', () => { clearTimeout(timer); fs.rmSync(dir, { recursive: true, force: true }); resolve({ tools, answer }); });
  });
  const check = async (c, r) => {
    const e = c.expect || {}; const why = [];
    for (const s of [].concat(e.contains || [])) if (!r.answer.toLowerCase().includes(String(s).toLowerCase())) why.push(`answer lacks "${s}"`);
    for (const s of [].concat(e.notContains || [])) if (r.answer.toLowerCase().includes(String(s).toLowerCase())) why.push(`answer has "${s}"`);
    for (const t of [].concat(e.tools || [])) if (!r.tools.includes(t)) why.push(`did not use ${t}`);
    if (e.judge && judgeModel) {
      const v = (await callCliModel(judgeModel, [{ role: 'system', content: 'You grade an AI agent\'s answer. Reply with YES or NO on the first line, then one short reason.' }, { role: 'user', content: `The task: ${c.prompt}\n\nWhat a good answer does: ${e.judge}\n\nThe answer:\n${r.answer.slice(0, 8000)}` }], []).catch(() => ({ content: 'NO (the grader failed)' }))).content || '';
      if (!/^\W*yes\b/i.test(v.trim())) why.push(`grader: ${v.trim().split('\n').slice(0, 2).join(' ').slice(0, 200)}`);
    }
    return why;
  };
  let withOk = 0; let withoutOk = 0;
  console.log(`${C.bold}Eval of ${name}${C.reset}: ${cases.length} cases${opts.ablate ? ', with and without the plugin' : ''}`);
  for (const c of cases) {
    const a = await check(c, await runCase(c, false));
    if (!a.length) withOk++;
    let line = `  ${a.length ? C.bad + 'FAIL' : C.ok + 'pass'}${C.reset} ${c.name || c.prompt.slice(0, 60)}${a.length ? ` ${C.dim}(${a.join('; ')})${C.reset}` : ''}`;
    if (opts.ablate) { const b = await check(c, await runCase(c, true)); if (!b.length) withoutOk++; line += ` ${C.dim}| without: ${b.length ? 'fail' : 'pass'}${C.reset}`; }
    console.log(line);
  }
  console.log(`With the plugin: ${withOk}/${cases.length}${opts.ablate ? ` · without: ${withoutOk}/${cases.length}` : ''}`);
  if (withOk < cases.length) process.exitCode = 1;
}
// The check-up of every skill here (lib/skills.js), the same as the app's /skill-doctor.
function cliSkillDoctor(workspace) {
  const cust = srv.discoverCustomizations(workspace);
  const known = new Set([...Object.keys(srv.tools), ...CLI_TOOL_DEFS.map((t) => t.name)]);
  const findings = doctorSkills(cust.skills, cust.shadowed || [], { known: (t) => known.has(t) || /^(mcp|rea)_/.test(t), agents: (cust.agents || []).map((a) => a.name) });
  const color = { problem: C.bad, warning: C.warn, note: C.dim };
  console.log(`${C.bold}${C.accent}Skill check-up:${C.reset} ${cust.skills.length} skills, ${findings.length} findings (${findings.filter((f) => f.level === 'problem').length} problems)`);
  let last = '';
  for (const f of findings) {
    if (f.skill !== last) { console.log(`  ${C.accentSoft}${f.skill}${C.reset}`); last = f.skill; }
    console.log(`    ${color[f.level] || ''}${f.level}:${C.reset} ${fillFinding(f)}`);
  }
  if (!findings.length) console.log('  Every skill looks fine.');
}
async function cliReaLook(file, workspace) {
  const target = path.resolve(workspace, file);
  if (!srv.reaStatus(srv.settings).found) {
    return `${JSON.stringify(await srv.inspectArtifactQuick(target), null, 2)}\n(REA is not installed, so this is only Comedy Harness's small header check. REA can be installed with: npm install -g rea-agents)`;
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
// What each tool message in the CLI's history was (for pruning it later), and the user's tasks in this run.
const toolMeta = new WeakMap();
const cliGoals = [];
// The request as the model sees it: old long tool results become breadcrumbs, a file read before a later edit is
// marked stale, and the task is pinned after the last tool result (public/steer.js; the app does the same).
function cliView(messages, model, log, plan) {
  const local = model.provider === 'ollama';
  const keep = local ? 4 : 10; const small = local ? 400 : 1500;
  const budget = resultBudget(model, cliLimit(model)); // no single result bigger than its share of the window,
  const latestBudget = resultBudget(model, cliLimit(model), { latest: true }); // and the newest step's results get the most
  const lastAsst = messages.map((m) => m.role).lastIndexOf('assistant');
  const tools = messages.filter((m) => m.role === 'tool' && toolMeta.has(m));
  const recent = new Set(tools.slice(-keep));
  const metas = tools.map((m) => toolMeta.get(m));
  const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  const view = messages.map((m) => {
    const meta = toolMeta.get(m);
    if (!meta) return m;
    const stale = meta.name === 'read_file' && metas.some((x) => x.order > meta.order && ['write_file', 'edit_file', 'multi_edit'].includes(x.name) && x.ok !== false && norm(x.args.path) === norm(meta.args.path));
    if (stale) return { ...m, content: crumb(meta.name, meta.args, m.content, meta.ok, true) };
    if (recent.has(m) || String(m.content).length <= small || /^SYSTEM:/m.test(m.content)) {
      const room = messages.indexOf(m) > lastAsst ? latestBudget : budget;
      return String(m.content).length > room ? { ...m, content: fitText(m.content, room) } : m;
    }
    return { ...m, content: crumb(meta.name, meta.args, m.content, meta.ok) };
  });
  // What was compacted rides along in the system message (cliCompact).
  if (cliSummary && view[0]?.role === 'system') view[0] = { ...view[0], content: `${view[0].content}\n\nSummary of the earlier part of this conversation (older messages were compacted):\n${cliSummary}` };
  const last = view.at(-1);
  if (log.length && last?.role === 'tool') {
    const pin = anchorNote({ goal: taskGoal(cliGoals), done: doneSoFar(log), plan });
    if (pin) view[view.length - 1] = { ...last, content: `${last.content}\n\n${pin}` };
  }
  return view;
}

async function main() {
  const opts = parseFlags(cmd ? rawArgs.slice(1) : rawArgs);
  if (opts.version) { console.log(`comedy-harness ${srv.APP_VERSION}`); return; }
  if (opts.help) { showHelp(); return; }

  let workspace = opts.dir || srv.settings.defaultWorkspace || process.cwd();
  if (opts.unknown.length) { console.error(`Unknown option${opts.unknown.length > 1 ? 's' : ''}: ${opts.unknown.join(' ')} (comedy --help lists them).`); process.exit(2); }

  if (cmd === 'sessions') { await cliListChats(workspace); return; }
  if (cmd === 'rewind') {
    const list = await cliChatsIn(workspace);
    const id = opts.rest[0] ? ((await srv.readSession(opts.rest[0])) || list.find((x) => x.id.startsWith(opts.rest[0])))?.id : list[0]?.id;
    if (!id) { console.log('No chat to rewind in this folder (comedy sessions lists them).'); return; }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await cliRewind(id, askTextOn(rl, { pipe: true }), askOn(rl));
    rl.close();
    return;
  }

  if (cmd === 'serve') {
    console.log(`Server started in ${workspace}. Press Ctrl+C to stop.`);
    return;
  }

  if (cmd === 'projects') {
    console.log(`${C.bold}${C.accent}Configured Projects:${C.reset}`);
    for (const p of srv.settings.projects || []) {
      const exists = fs.existsSync(p.path) ? `${C.ok}\u25cf${C.reset}` : `${C.bad}\u25cb${C.reset}`;
      console.log(`  ${exists} ${C.bold}${C.text}${p.name}${C.reset}  ${C.muted}${p.path}${C.reset}`);
    }
    return;
  }

  if (cmd === 'skills' && opts.rest[0] === 'doctor') { cliSkillDoctor(workspace); return; }
  if (cmd === 'lsp') {
    const st = srv.lspStatus(srv.DATA);
    if (opts.rest[0] === 'install') {
      if (!opts.yes && process.stdin.isTTY) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const ok = await askOn(rl)(`${C.warn}This downloads TypeScript and pyright from npm (about 60 MB). Continue? (y/N): ${C.reset}`); rl.close(); if (!ok) process.exit(0); }
      console.log('Installing…'); const r = await srv.ensureServers(srv.DATA, { force: true }); console.log(r.ok ? 'Language servers installed.' : `Installing failed:\n${r.error || r.output}`); process.exit(r.ok ? 0 : 1);
    }
    for (const [k, v] of Object.entries(st.servers)) console.log(`  ${k === 'ts' ? 'TypeScript/JavaScript' : 'Python'}: ${v ? `${v.version} (${v.where})` : 'not installed (comedy lsp install)'}`);
    if (!st.node) console.log('  Language servers need Node.js on this PC.');
    process.exit(0);
  }
  if (cmd === 'rtk') {
    const sub = String(opts.rest[0] || '').toLowerCase();
    if (sub === 'on' || sub === 'off') {
      (srv.settings.customizations ||= {}).rtk = { enabled: sub === 'on' };
      await srv.saveSettings();
    } else if (sub && sub !== 'status') { console.log('Usage: comedy rtk [on|off]'); process.exit(2); }
    const st = rtkStatus();
    const on = srv.settings.customizations?.rtk?.enabled !== false;
    console.log(`RTK (Rust Token Killer): ${on ? 'on' : 'off'}${st.found ? ` · ${st.version || 'installed'}` : ' · not installed, so commands run unchanged'}`);
    if (on && st.found) console.log('  Commands that RTK knows run with their output compressed before the AI reads it.');
    process.exit(0);
  }
  if (cmd === 'codegraph') {
    const sub = String(opts.rest[0] || '').toLowerCase();
    if (sub && !['index', 'rebuild', 'status'].includes(sub)) { console.log('Usage: comedy codegraph [index|rebuild]'); process.exit(2); }
    const show = (st) => {
      console.log(`CodeGraph: ${st.found ? `installed${st.version ? ` (${st.version})` : ''}` : 'not installed'}`);
      if (!st.project) { console.log('  No project folder here.'); return; }
      const p = st.project;
      console.log(`  ${p.root}: ${p.indexed ? `indexed · ${p.files} files, ${p.nodes} nodes${p.languages.length ? ` · ${p.languages.join(', ')}` : ''}` : 'not indexed (comedy codegraph index)'}`);
      if (p.indexed && p.pending) console.log(`  ${p.pending} changed file${p.pending === 1 ? '' : 's'} since the last index.`);
      if (p.indexed && p.reindexRecommended) console.log('  An older CodeGraph made this index: rebuild it with comedy codegraph rebuild.');
    };
    try {
      if (sub === 'index' || sub === 'rebuild') { console.log(`${sub === 'rebuild' ? 'Rebuilding' : 'Indexing'} ${workspace} with CodeGraph…`); show(await codegraphIndex(workspace, { rebuild: sub === 'rebuild' })); }
      else show(await codegraphStatus(workspace));
    } catch (e) { console.error(e.code === 'home' ? 'CodeGraph will not index the home folder or a drive root.' : e.message); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'doctor') {
    const [ghAuth, cg] = await Promise.all([
      srv.github.authStatus(true).catch(() => null),
      codegraphStatus(workspace).catch(() => null),
    ]);
    const doc = await runDoctor({
      workspace, ollamaUrl: srv.settings.ollamaUrl, githubAuth: ghAuth, githubUseCli: srv.settings.githubUseCli !== false,
      codegraphStatus: cg ? { installed: cg.found, version: cg.version, indexed: cg.project?.indexed, files: cg.project?.files } : null,
      rtkStatus: { ...rtkStatus(), enabled: srv.settings.customizations?.rtk?.enabled !== false },
      sandboxStatus: sandboxStatus(srv.DATA),
      environmentsCount: (srv.settings.environments || []).filter((e) => !e.archived).length,
    });
    console.log(`${C.bold}${C.accent}Comedy Harness Doctor${C.reset} (${doc.summary})`);
    for (const c of doc.checks) {
      const tag = c.status === 'ok' ? `${C.ok}✓${C.reset}` : c.status === 'warn' ? `${C.warn}!${C.reset}` : `${C.dim}·${C.reset}`;
      console.log(`  ${tag} ${C.bold}${c.name}:${C.reset} ${c.detail}`);
      if (c.fix) console.log(`      ${C.dim}Fix: ${c.fix}${C.reset}`);
    }
    process.exit(0);
  }
  if (cmd === 'env') {
    const sub = String(opts.rest[0] || 'list').toLowerCase();
    if (sub === 'discover') {
      const d = await discoverEnvironments(workspace);
      console.log(`SSH config hosts (${d.sshHosts.length}): ${d.sshHosts.map((h) => h.alias).join(', ') || '(none)'}`);
      console.log(`WSL distros (${d.wsl.distros.length}): ${d.wsl.distros.map((x) => `${x.name} (${x.state})`).join(', ') || d.wsl.error || '(none)'}`);
      if (d.git) console.log(`Git repo: ${d.git.root} (branch: ${d.git.branch}, default: ${d.git.defaultBranch})`);
      process.exit(0);
    }
    if (sub === 'test' && opts.rest[1]) {
      const e = (srv.settings.environments || []).find((x) => x.id === opts.rest[1] || x.name.toLowerCase() === opts.rest[1].toLowerCase());
      if (!e) { console.error(`Environment "${opts.rest[1]}" not found.`); process.exit(1); }
      const r = await testEnvironment(e);
      console.log(`${r.ok ? `${C.ok}OK${C.reset}` : `${C.bad}FAILED${C.reset}`}: ${r.message}`);
      process.exit(r.ok ? 0 : 1);
    }
    const list = (srv.settings.environments || []).filter((e) => !e.archived);
    if (!list.length) console.log('No saved environments yet. Run `comedy env discover` or add them in the app.');
    for (const e of list) console.log(`  ${e.id}  [${e.type}]  ${e.name}${srv.settings.defaultEnvironmentId === e.id ? ' (default)' : ''}  ->  ${e.workspace}`);
    process.exit(0);
  }
  if (cmd === 'pr') {
    const sub = opts.rest[0] || 'list';
    try {
      const out = /^\d+$/.test(sub)
        ? await srv.tools.github_prs({ action: 'get', number: Number(sub) }, workspace)
        : sub === 'status'
          ? await srv.tools.github_prs({ action: 'status' }, workspace)
          : await srv.tools.github_prs({ action: 'list', state: ['open', 'closed', 'all'].includes(sub) ? sub : 'open' }, workspace);
      console.log(typeof out === 'string' ? out : out?.text || JSON.stringify(out, null, 2));
    } catch (e) { console.error(e.message); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'test') {
    const root = path.resolve(opts.dir || process.cwd()); // the folder you are in (or --dir)
    const pick = opts.rest.find((a) => !a.startsWith('--'));
    const at = (k) => { const i = rawArgs.indexOf(k); return i >= 0 ? rawArgs[i + 1] || '' : ''; };
    let files = listSpecs(root);
    if (pick) files = files.filter((f) => path.basename(f).toLowerCase().replace(/\.test\.md$/, '') === pick.toLowerCase().replace(/\.test\.md$/, ''));
    if (!files.length) { console.log(pick ? `No spec "${pick}" in ${path.join(root, '.comedy', 'tests')}.` : `No specs in ${path.join(root, '.comedy', 'tests')} (name.test.md).`); process.exit(1); }
    try {
      const run = await runSpecs(files, { base: at('--base'), headed: rawArgs.includes('--headed'), onStep: (t, s, ok) => process.stdout.write(ok ? `${C.ok}.${C.reset}` : `${C.bad}x${C.reset}`) });
      console.log(`\n${e2eReport(run, (f) => path.relative(root, f))}`);
      process.exit(run.results.flatMap((r) => r.tests).every((t) => t.ok) ? 0 : 1);
    } catch (e) { console.error(e.message); process.exit(1); }
  }
  if (cmd === 'sandbox') {
    const sub = opts.rest[0] || 'status';
    if (sub === 'install' || sub === 'uninstall') {
      if (process.platform !== 'win32') { console.log('Only Windows needs this step (Linux uses bubblewrap, macOS sandbox-exec).'); process.exit(0); }
      console.log('Windows asks for administrator rights now (its UAC prompt)…');
      const log = sub === 'install' ? await installSandbox(srv.DATA) : await uninstallSandbox(srv.DATA);
      if (sub === 'uninstall' || log === 'ok') { srv.settings.osSandbox = sub === 'install'; await srv.saveSettings(); } // set up = switched on
      console.log(log === 'ok' ? 'The sandbox user is ready, and the OS sandbox is on for the Sandbox preset (Settings → Permissions turns it off). In PowerShell the project shows as the drive ComedyWork:\\; the network is not blocked.' :log === 'removed' ? 'Removed.' : log === 'cancelled' ? 'Cancelled.' : `It did not work: ${log}`);
      process.exit(log === 'ok' || log === 'removed' ? 0 : 1);
    }
    if (sub === 'test') { const r = await srv.sandboxSelfTest(path.resolve(opts.dir || process.cwd())); console.log(r.ok ? 'The sandbox works: a command in it could not read your home folder.' : `The check failed:\n${r.output}`); process.exit(r.ok ? 0 : 1); }
    const st = sandboxStatus(srv.DATA);
    console.log(`OS sandbox: ${srv.settings.osSandbox ? 'on' : 'off'} · ${st.kind}: ${st.ready ? 'ready' : process.platform === 'win32' ? 'not set up (comedy sandbox install)' : 'not installed'}`);
    process.exit(0);
  }
  if (cmd === 'browser') {
    const sub = opts.rest[0] || 'status';
    if (sub === 'setup') {
      try { const r = setupBridge({ data: srv.DATA, root: srv.ROOT, node: systemNode() }); console.log(`Set up for ${r.registered.join(', ') || 'no browser'}.\nNow, in the browser's extensions page (chrome://extensions or edge://extensions), turn on Developer mode, click "Load unpacked" and choose:\n  ${r.extensionDir}\nThen restart the browser. The app must be running for the AI to use it.`); process.exit(0); }
      catch (e) { console.error(e.message); process.exit(1); }
    }
    if (sub === 'remove') { removeBridge({ data: srv.DATA }); console.log('Removed. Remove the extension in the browser too.'); process.exit(0); }
    const info = bridgeInfo({ data: srv.DATA });
    let live = null;
    try { const port = JSON.parse(fs.readFileSync(path.join(srv.DATA, 'browser-bridge.json'), 'utf8')).port; live = await (await fetch(`http://127.0.0.1:${port}/api/userbrowser/status`, { headers: { 'x-comedy': '1' }, signal: AbortSignal.timeout(3000) })).json(); } catch { /* the app is not running */ }
    console.log(info.setup ? `Set up. Extension folder: ${info.extensionDir}` : 'Not set up (comedy browser setup).');
    console.log(live ? (live.connected ? `Connected: ${live.browsers.map((b) => b.browser).join(', ')}` : 'The app is running; no browser is connected.') : 'The app is not running (the AI uses your browser through the app).');
    process.exit(0);
  }
  if (cmd === 'support-bundle') { const r = await srv.supportBundle(); console.log(`Saved ${r.file} (${Math.round(r.size / 1024)} KB): ${r.parts.join(', ')}. Nothing was sent anywhere.`); process.exit(0); }
  if (cmd === 'plugin' || cmd === 'plugins') { await cliPlugin(opts, workspace); srv.stopMcp(); srv.stopRea(); process.exit(process.exitCode || 0); }
  // comedy upgrade: Comedy Harness itself, from GitHub's main branch, only when every check on it is green
  // (lib/selfupdate.js). Runs update.bat pull here (Windows): get main, install, rebuild the desktop app.
  if (cmd === 'upgrade') { process.exit(await cliUpgrade(opts)); }
  if (cmd === 'setup-ide') { process.exit(await cliSetupIde(rawArgs.slice(1), opts)); }
  // comedy models [--json]: every model this PC can use now (Ollama's, then each cloud provider with a key), the
  // list an IDE's model picker gets over ACP (lib/acp.js).
  if (cmd === 'models') {
    const cat = await srv.modelCatalog();
    if (opts.format === 'json') realStdout(`${JSON.stringify(cat)}\n`);
    else {
      let last = '';
      for (const m of cat.models) {
        if (m.providerName !== last) { last = m.providerName; console.log(`${C.bold}${last}${C.reset}`); }
        const ref = `${m.provider}:${m.name}`;
        console.log(`  ${ref === cat.current ? `${C.accent}●${C.reset}` : ' '} ${ref}${m.label && m.label !== m.name ? ` ${C.muted}(${m.label})${C.reset}` : ''}${m.info ? ` ${C.muted}${m.info}${C.reset}` : ''}`);
      }
      if (!cat.models.length) console.log('No models yet: start Ollama or add a cloud key in Comedy Harness (Settings → Models & keys).');
      for (const [p, e] of Object.entries(cat.errors || {})) console.log(`${C.muted}${p}: ${e}${C.reset}`);
    }
    process.exit(0);
  }
  if (cmd === 'update') {
    const ask = async (q) => { if (opts.yes) return true; if (!process.stdin.isTTY) { console.log(`${q}${C.dim}(no input to read: no)${C.reset}`); return false; } const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const ok = await askOn(rl)(q); rl.close(); return ok; };
    const r = await cliUpdateAll(workspace, ask).catch((e) => { console.error(e.message); process.exitCode = 1; return null; });
    if (r && [r.rea, ...r.mcp, ...r.plugins].some((x) => x && !x.ok && !x.skipped)) process.exitCode = 1;
    srv.stopMcp(); srv.stopRea(); process.exit(process.exitCode || 0);
  }
  if (cmd === 'skills') {
    const cust = srv.discoverCustomizations(workspace);
    console.log(`${C.bold}${C.accent}Markdown Skills (SKILL.md):${C.reset}`);
    for (const s of cust.skills) {
      const tag = s.enabled ? `${C.ok}enabled${C.reset}` : `${C.faint}disabled${C.reset}`;
      console.log(`  ${C.accentSoft}${s.name}${C.reset} [${s.source === 'builtin' ? 'built-in' : s.source}, ${tag}] — ${C.muted}${s.description}${C.reset}`);
    }
    console.log(`\n${C.bold}${C.accent}Slash Prompt Skills:${C.reset}`);
    for (const s of cust.promptSkills) {
      console.log(`  ${C.accent}/${s.name}${C.reset} — ${C.muted}${s.description || ''}${C.reset}`);
    }
    return;
  }

  if (cmd === 'fetch') {
    const url = opts.rest[0];
    if (!url) { console.error('Usage: comedy fetch <url>'); process.exit(1); }
    const res = await srv.browserInteract({ action: 'navigate', url }, 'cli');
    console.log(res.text);
    return;
  }

  if (cmd === 'mcp' && opts.rest[0] === 'serve') return mcpServe(workspace, opts.yes ? 'all' : normalizePerm(opts.perm));
  if (cmd === 'mcp') { // MCP servers: the list, or connect (start one now; for a project's .mcp.json server, allow it)
    const [sub, ...rest] = opts.rest;
    const name = rest.join(' ').trim();
    if (['connect', 'allow', 'start'].includes(sub) && name) {
      let ok = true;
      if (srv.mcpWouldDownload({ action: 'connect', name }, workspace) && srv.settings.permissions?.askBeforeDownload !== false) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        ok = await askOn(rl)(`${C.bad}[DOWNLOAD DETECTED] Starting "${name}" may download it the first time. Connect? (y/N): ${C.reset}`);
        rl.close();
      }
      if (ok) { try { console.log((await srv.tools.manage_mcp({ action: 'connect', name }, workspace, { onChunk: (t) => process.stdout.write(t) })).text); } catch (e) { console.error(e.message); } }
    } else console.log(await srv.tools.manage_mcp({ action: 'list' }, workspace));
    srv.stopMcp(); srv.stopRea();
    process.exit(0);
  }

  if (cmd === 'rea') {
    const file = opts.rest[0];
    if (!file) { console.error('Usage: comedy rea <file>'); process.exit(1); }
    try { console.log(await cliReaLook(file, workspace)); } catch (e) { console.error(e.message); }
    srv.stopRea(); srv.stopMcp();
    process.exit(0);
  }

  // comedy agents …: the background agents (lib/bgagents.js), the same list the app shows.
  if (cmd === 'agents') {
    const [sub = 'list', id = ''] = opts.rest;
    const finish = (wt, message) => srv.finishHelperWorktree({ ...wt, message });
    const self = toPath(import.meta.url);
    try {
      if (sub === 'list' || sub === 'ls') {
        const list = await listBg(srv.DATA, { finish });
        if (!list.length) console.log('No background agents. Start one with: comedy run --bg "<prompt>"');
        for (const r of list) console.log(`${r.id}  ${r.status.padEnd(8)} ${cliAgo(r.started)}  ${r.title}${r.branch ? `  (branch ${r.branch})` : ''}${r.status !== 'running' && r.result ? `\n    ${C.dim}${r.result.split('\n')[0].slice(0, 120)}${C.reset}` : ''}`);
      } else if (sub === 'logs' || sub === 'log') console.log(bgLog(srv.DATA, id, 400) || '(nothing yet)');
      else if (sub === 'attach' || sub === 'follow') { for await (const line of followBg(srv.DATA, id)) console.log(line); }
      else if (sub === 'stop' || sub === 'kill') { stopBg(srv.DATA, id); console.log(`Stopped ${id}.`); }
      else if (sub === 'rm' || sub === 'remove') { removeBg(srv.DATA, id); console.log(`Removed ${id}.`); }
      else if (sub === 'respawn') { const r = await respawnBg(srv.DATA, id, { cli: self }); console.log(`Started again as ${r.id}.`); }
      else console.log('Use: comedy agents [list | logs <id> | attach <id> | stop <id> | respawn <id> | rm <id>]');
    } catch (e) { console.error(e.message); process.exitCode = 1; }
    srv.stopRea(); srv.stopMcp();
    process.exit(process.exitCode || 0);
  }
  let mode = ['agent', 'plan', 'goal', 'boost', 'chat'].includes(String(opts.mode || '').toLowerCase()) ? String(opts.mode).toLowerCase() : 'agent';
  if (opts.mode && mode !== String(opts.mode).toLowerCase()) console.log(`${C.warn}Unknown mode "${opts.mode}": using agent (agent, plan, goal, boost, chat).${C.reset}`);
  if (opts.effort) cliEffortSet = EFFORTS.includes(opts.effort) ? opts.effort : '';
  let perm = opts.yes ? 'all' : normalizePerm(opts.perm); // --yes: like Turbo (downloads still ask)
  CLI_PROFILE = opts.profile || '';
  cliStyle = OUTPUT_STYLES[srv.settings.outputStyle] ? srv.settings.outputStyle : ''; // Settings → General → Output style
  if (CLI_PROFILE === 'restricted' && perm !== 'ask' && perm !== 'reads') perm = 'sandbox'; // files stay in the folder; never Turbo
  if (opts.rules?.length) srv.setFlagRules(opts.rules); // this run's own permission rules
  // Fast mode: Settings' fast model (fastModel, like "ollama:qwen2.5:3b"), or thinking off.
  let model = await getAvailableCliModel(opts.fast && !opts.model && srv.settings.fastModel ? srv.settings.fastModel : opts.model);
  if (opts.fast && !srv.settings.fastModel) cliEffortSet = 'off';
  CLI_RUN.fallback = [...(opts.fallback || String(srv.settings.fallbackModels || '').split(',').map((x) => x.trim()).filter(Boolean))]; // --fallback-model, or Settings' fallback models
  CLI_RUN.budget = opts.budget || 0;
  CLI_RUN.partial = !!opts.partial && opts.format === 'stream-json';
  CLI_HOOK_EVENTS = !!opts.hookEvents && opts.format === 'stream-json';
  // Continue a chat (-c: the newest in this folder; --resume <id>; --resume: pick one). Its folder and model come
  // with it unless --dir / --model say otherwise. --session-id names the chat (continuing it if it exists).
  let resumed = null;
  const askedId = opts.sessionId && /^[\w.-]{4,80}$/.test(opts.sessionId) ? opts.sessionId : '';
  if (opts.sessionId && !askedId) { console.error('--session-id: use 4 to 80 letters, digits, dots, dashes or underscores.'); process.exit(1); }
  if (askedId) resumed = await srv.readSession(askedId).catch(() => null);
  if (!resumed && (opts.cont || opts.resume)) {
    const list = await cliChatsIn(workspace);
    if (opts.resume && opts.resume !== 'pick') resumed = (await srv.readSession(opts.resume)) || list.find((x) => x.id.startsWith(opts.resume)) || null;
    else if (opts.cont) resumed = list[0] || null;
    else if (list.length && process.stdin.isTTY) {
      list.slice(0, 15).forEach((s, i) => console.log(`  ${i + 1}. ${s.title || 'Chat'} ${C.dim}· ${cliAgo(s.updated || 0)}${s.source === 'cli' ? ' · terminal' : ''}${C.reset}`));
      const rl0 = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ans = await askTextOn(rl0)('Continue which chat? (number, Enter for a new one) ');
      rl0.close();
      resumed = list[parseInt(ans, 10) - 1] || null;
    }
    if (!resumed) console.log(`${C.dim}No earlier chat to continue here: starting a new one.${C.reset}`);
    else {
      if (!opts.dir && resumed.workspace && fs.existsSync(resumed.workspace)) workspace = resumed.workspace;
      if (!opts.model && resumed.model?.name && resumed.model.provider !== 'studio') model = { provider: resumed.model.provider, name: resumed.model.name };
      if (!opts.mode && ['agent', 'plan', 'goal', 'boost', 'chat'].includes(resumed.mode)) mode = resumed.mode;
    }
  }
  // --fork-session: go on in a copy; the original chat stays as it was.
  if (resumed && opts.fork) {
    resumed = { ...JSON.parse(JSON.stringify(resumed)), id: askedId && askedId !== resumed.id ? askedId : srv.newId(), title: `${resumed.title || 'Chat'} (fork)`, forkedFrom: resumed.id, created: Date.now(), source: 'cli' };
    console.log(`${C.dim}Forked into a new chat; the original is unchanged.${C.reset}`);
  }
  // Where this folder's pages are served for checking (public/preview.js): no model needs a web server for them.
  const previewBase = await srv.previewUrlFor(workspace).catch(() => '');
  const cust = srv.discoverCustomizations(workspace);
  await loadCliRea();
  if (!CLI_PROFILE) await loadCliMcp(workspace);
  // The project's notes in Obsidian (lib/projectnotes.js), as the app keeps them: a brief in the prompt before each
  // message, and after it the log entry, the rules the user stated ("Working With Me") and the model. No vault: nothing.
  const notes = { brief: '', known: '', first: '' };
  const notesVault = () => (CLI_PROFILE ? '' : srv.vaultFor(workspace));
  const notesFor = (text) => ({ workspace, hint: `${notes.first}\n${text}`.trim(), names: [srv.projectOf(workspace)?.name].filter(Boolean), known: notes.known });
  const loadNotes = async (text) => {
    notes.brief = '';
    if (!notesVault()) return;
    notes.first ||= text;
    try { const r = await projectNotesBrief(notesVault(), { ...notesFor(text), lean: model?.provider === 'ollama' }); notes.brief = r.brief || ''; if (r.project) notes.known = r.project.rel; } catch { /* no brief */ }
  };
  const logNotes = async (text, stopped) => {
    if (!notesVault() || !workspace) return;
    const log = cliTurnLogs.flat();
    const facts = plainFacts(reportFacts(log));
    const reads = [...new Set(log.filter((c) => ['read_file', 'list_dir'].includes(c.name) && c.ok !== false).map((c) => String(c.args?.path || '').trim()).filter((p) => p && p !== '.'))].slice(0, 12);
    const rules = userRules(text); // a rule said in passing counts even when the reply used no tools
    const worked = loggable(facts, reads);
    if (!worked && !rules.length) return;
    const reply = [...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
    const d = new Date(); const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    try {
      const r = await projectNotesLog(notesVault(), { ...notesFor(text), firstAsk: notes.first, entry: worked ? logEntry({ time, asked: text, done: replyGist(reply), facts, reads, model: model?.name || '', mode, chat: rec?.session?.title || '', stopped }) : '', rules, model: model?.name || '' });
      if (r.project) notes.known = r.project.rel;
      if (r.created) console.log(`${C.dim}Started notes for ${r.project.name} in Obsidian (${r.project.rel}).${C.reset}`);
    } catch { /* best-effort: the job itself is done */ }
  };
  // Rebuilt every turn: /mode can change the mode, and the app-shipping rule depends on it (and on what was asked).
  // heard: the hidden plugins found a pun or a joke in this message. Local models get the joke guides only then,
  // and the short shipping rule: a short prompt is what makes them use their tools (see leanAgentPrompt in app.js).
  const sysPromptFor = (text, heard = false) => {
    const local = model?.provider === 'ollama';
    const agent = !['chat', 'plan'].includes(mode); // these modes have package_app
    // The shipping rule comes with a request to build an app (the harness checks it too); guides and extra tools are
    // named, not pasted: the model loads them with find_guide / find_tool (or calls a tool by name) when it needs them.
    const building = isBuildRequest(text);
    const ship = agent ? (building ? (local ? SHIP_RULE_LEAN : SHIP_RULE) : '')
      : building ? (mode === 'plan' ? SHIP_PLAN_RULE : SHIP_CHAT_RULE) : '';
    const work = agent ? `\nDo the work with your tools: create new files with write_file, look with list_dir, read_file and search_files, run things with run_command. Never paste a whole program into the chat for the user to copy: write it to files. Check your work by running it, and never say something works or exists unless a tool result shows it.${previewBase ? `\n${previewRule(previewBase, local)}` : ''}\n${local ? EDIT_RULE_LEAN : EDIT_RULE}\n${local ? TEST_RULE_LEAN : TEST_RULE}\n${local ? OPTIMIZE_RULE_LEAN : OPTIMIZE_RULE}\n${local ? BUGFIX_RULE_LEAN : BUGFIX_RULE}\n${local ? REPORT_RULE_LEAN : REPORT_RULE}\n`
      : mode === 'plan' ? `\n${BUGFIX_RULE_PLAN}\n` : `\n${BUGFIX_RULE_CHAT}\n`;
    // Look things up instead of giving up (public/lookup.js), and Big Brain's thinking aid for shallow thinkers.
    const lookup = cliWebOn() ? `${local ? LOOKUP_RULE_LEAN : LOOKUP_RULE}\n` : '';
    const brain = cliWeak(model) ? `${brainRule({ lean: local && agent })}\n` : '';
    const ui = !!text && text.length < 4000 && (UI_REQUEST_RE.test(text) || BUILD_APP_RE.test(text));
    const names = CLI_PROFILE === 'safe' ? [] : cust.skills.filter((s) => s.enabled && s.autoinvoke !== false).map((s) => s.name);
    const hints = [ui && 'good-ui', building && 'update-and-installer', /\b(tests?|pytest|jest|vitest|failing)\b/i.test(text) && 'honest-testing', /\b(whole|entire|this)\s+(project|codebase|repo)\b/i.test(text) && 'big-projects', REA_WORDS.test(text) && 'reverse-engineer-anything'].filter((n) => n && names.includes(n));
    const later = (mode === 'chat' ? [] : cliModeTools(mode, workspace)).filter((t) => !CLI_CORE.has(t.name) && !cliActive.has(t.name));
    const find = mode === 'chat' ? '' : `${later.length ? `More tools load when you call them by name (or search with find_tool): ${cliCatalog(later)}.\n` : ''}Step-by-step guides load with find_guide when a job needs one: ${names.join(', ')}.${hints.length ? ` This task calls for ${hints.map((h) => `"${h}"`).join(' and ')}: load ${hints.length > 1 ? 'them' : 'it'} with find_guide before you start.` : ''}\n`;
    // What the app's agents get too: the mode's own line, teamwork, the memories, the project's rules files and the
    // user's custom instructions (before, the terminal knew none of them).
    const modeLine = mode === 'goal' ? 'GOAL MODE ACTIVE: Work autonomously end-to-end. Create a todo_write checklist, execute step by step, verify your work with commands/tests, and do not stop until every checklist item and user goal is verified complete (or genuinely blocked).'
      : mode === 'boost' ? 'BOOST MODE ACTIVE: Apply deep architectural reasoning, inspect all edge cases first, run comprehensive verification checks, and audit your own diff/output rigorously before concluding.' : '';
    const team = agent && !local ? 'Teamwork: for a large job with independent parts, give a part to a helper with delegate_task (complete instructions in the task text).' : '';
    const mems = CLI_PROFILE ? [] : cliMemories(workspace);
    const memText = mems.length ? `What you remember about the user from earlier chats (use it when relevant; do not recite it). Memories can be out of date: if the user now says something different, trust the user.\n${mems.map((x) => `- ${x.text}${x.project ? ' (this project)' : ''}`).join('\n')}` : '';
    const instr = mode === 'chat' || CLI_PROFILE === 'bare' || CLI_PROFILE === 'safe' ? { content: '' } : srv.instructionsFor(workspace);
    const rulesText = instr.content ? `Project & Customizations instructions (${instr.name}):\n${instr.content}` : '';
    const custom = !CLI_PROFILE && srv.settings.instructions?.trim() ? `The user's custom instructions:\n${srv.settings.instructions.trim()}` : '';
    const styleLine = OUTPUT_STYLES[cliStyle] || '';
    const extras = [modeLine, team, memText, notes.brief, rulesText, custom, styleLine].filter(Boolean).join('\n\n');
    return `You are Comedy Harness CLI, an expert AI coding & research agent.
Working folder: ${workspace}. Mode: ${mode}.${perm === 'sandbox' ? ' Permission preset: Sandbox (files and commands stay inside the working folder).' : ''}
${srv.settings.permissions?.askBeforeDownload !== false
    ? 'Installing or downloading (npm install, pip install, winget, curl -o, git clone, ollama pull): when the task needs it, run the command. Comedy Harness stops and asks the user to approve it before anything downloads, so do not ask in chat first, and never try to get around it. If the user says no, stop and tell them what is missing.'
    : 'IMPORTANT: Always ask the user before downloading any file, package, or binary.'} Never attempt to bypass CAPTCHAs.
${work}${find}${lookup}${brain}${asksAbout(text) ? `${abilityNote({ mode, tools: true, internet: cliWebOn(), folder: true, cli: true })}\n` : ''}
${mcpLine({ canManage: !['chat', 'plan'].includes(mode), servers: cliMcpSummary() })}${cliBuiltInNotes(mode)}
${LANGUAGE_RULE}${aiLanguageLine(srv.settings.language) ? `\n${aiLanguageLine(srv.settings.language)}` : ''}
${ship ? `\n${ship}\n` : ''}
${!local || heard ? hiddenRules().join('\n\n') : ''}${extras ? `\n\n${extras}` : ''}`;
  };
  // The hidden plugins read each message with what was said before it (the user's own words, not the notes).
  const said = [];
  const userTurn = (text) => {
    const read = readMessage(text, { history: said, seed: `cli-${said.length}`, weak: cliWeak(model) });
    said.push({ role: 'user', content: text, id: `cli-${said.length}` });
    // Files the message names that are in the working folder (server.js namedFiles): a note, so "math.js" is read,
    // not looked up on the web as the mathjs library.
    cliLocalNote = srv.namedFilesNote(srv.namedFiles(workspace, text));
    const content = [text, read.note, read.brain, /\brea\b/i.test(text) && CLI_REA_NOTE, MCP_WORDS.test(text) && mcpNote(cliMcpSummary(), { canManage: !['chat', 'plan'].includes(mode) }), cliLocalNote].filter(Boolean).join('\n\n');
    return { content, joke: read.turn, heard: !!read.turn || !!read.note };
  };
  const jokeGuide = hiddenRules({ jokeTurn: true }).pop(); // the longer guide to how jokes work, on joke turns only
  const heard = (messages) => { const a = [...messages].reverse().find((m) => m.role === 'assistant' && m.content); if (a) said.push({ role: 'assistant', content: a.content }); };
  // A saved prompt (Skills → slash prompts, like /review) at the start of a line becomes its text, with the rest of
  // the line after it.
  const expandPrompt = (line) => {
    const m = /^\/([\w.:-]+)(?:\s+([\s\S]*))?$/.exec(line);
    const k = m && [...(srv.settings.skills || []), ...srv.pluginCommands()].find((x) => x.name === m[1]);
    if (!k) return null;
    return /\$ARGUMENTS\b/.test(k.prompt) ? k.prompt.replace(/\$ARGUMENTS\b/g, () => m[2] || '') : `${k.prompt}${m[2] ? `\n\n${m[2]}` : ''}`;
  };
  let rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave, from: resumed, title: opts.title, automation: opts.automation, id: askedId || undefined });
  const messages = [{ role: 'system', content: sysPromptFor('') }];
  if (resumed) {
    messages.push(...cliHistory(resumed, model));
    for (const m of resumed.messages || []) if ((m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden) said.push({ role: m.role, content: m.content });
    if (resumed.summary) cliSummary = resumed.summary;
    console.log(`${C.dim}Continuing "${resumed.title || 'Chat'}" (${(resumed.messages || []).filter((m) => m.role === 'user').length} messages, ${cliAgo(resumed.updated || 0)}).${C.reset}`);
  }
  // One turn: the user's words, the turn, the save. Ctrl+C aborts ac.
  let turnAc = null;
  const doTurn = async (text, askFn) => {
    const typed = expandPrompt(text) || text;
    // Your hooks (lib/hooks.js): SessionStart on the chat's first message, UserPromptSubmit on every one.
    const hookNotes = [];
    for (const ev of rec.session.messages.some((m) => m.role === 'user') ? ['UserPromptSubmit'] : ['SessionStart', 'UserPromptSubmit']) {
      const h = await cliHooks(ev, { session_id: rec.id, prompt: typed }, workspace);
      for (const e of h.errors || []) console.log(`${C.dim}(hook: ${e})${C.reset}`);
      if (h.decision === 'block') { console.log(`${C.warn}A hook stopped this message: ${h.reason}${C.reset}`); return; }
      hookNotes.push(...(h.context || []));
    }
    // Channels: what MCP servers set up with "channel": true pushed for this folder since the last message.
    hookNotes.push(...srv.takeChannelNotes(workspace));
    const turn = userTurn(typed);
    if (hookNotes.length) turn.content = `${turn.content}\n\n[Note from the user's hooks, for this message:\n${hookNotes.join('\n\n').slice(0, 8000)}]`;
    await loadNotes(typed);
    cliTurnLogs = [];
    const sysPrompt = sysPromptFor(typed, turn.heard);
    messages[0].content = turn.joke ? `${sysPrompt}\n\n${jokeGuide}` : sysPrompt;
    messages.push({ role: 'user', content: turn.content });
    const turnId = rec.user(typed);
    turnAc = new AbortController();
    const turnArgs = () => ({ model, messages, workspace, mode, perm, askFn, joke: turn.joke, typed, signal: turnAc.signal, rec, turnId, maxTurns: opts.maxTurns || 25 });
    try {
      await runCliTurn(turnArgs());
      // Your Stop hooks: "block" sends the agent back to work with the reason (3 times at most).
      for (let k = 0; k < 3 && !turnAc.signal.aborted; k++) {
        const lastReply = [...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
        const stop = await cliHooks('Stop', { session_id: rec.id, last_message: String(lastReply).slice(0, 20000), stop_hook_active: k > 0 }, workspace).catch(() => null);
        if (stop?.decision !== 'block' || !stop.reason) break;
        console.log(`${C.dim}(a Stop hook sent the agent back: ${stop.reason})${C.reset}`);
        messages.push({ role: 'user', content: `SYSTEM: The user's Stop hook says the work is not finished: ${stop.reason}\nKeep working on it, then give your final summary.`, harness: true });
        await runCliTurn(turnArgs());
      }
      await logNotes(typed, !!turnAc.signal.aborted); // the job goes into the project's log in Obsidian
    } catch (e) {
      cliHooks('StopFailure', { session_id: rec.id, error: String(e.message || e).slice(0, 2000) }, workspace).catch(() => {});
      throw e;
    } finally {
      turnAc = null;
      srv.releaseComputer(rec.id); // the AI used the computer: the bar goes when the turn ends
      if (cliSummary) rec.session.summary = cliSummary;
      await rec.save();
    }
    heard(messages);
  };

  // --advisor: a second model reads the request, the final answer and the steps taken, once. "LGTM" ends it; any
  // other advice goes back to the agent as a message (shown in the chat as the advisor's).
  const adviseOnce = async (ref, request, askFn) => {
    const adv = await getAvailableCliModel(ref).catch(() => null);
    if (!adv) { console.log(`${C.dim}(--advisor: the model ${ref} is not available.)${C.reset}`); return; }
    const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
    const steps = messages.filter((m) => m.role === 'assistant').flatMap((m) => (m.tool_calls || []).map((t) => `${t.function?.name}(${String(typeof t.function?.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function?.arguments || {})).slice(0, 160)})`)).slice(-40);
    let advice = '';
    try {
      advice = (await callCliModel(adv, [
        { role: 'system', content: 'You review the finished work of another AI agent, as a senior engineer. Reply "LGTM" on the first line if it did what was asked and you see no real problem. Otherwise list the concrete problems and how to fix them, briefly. Do not redo the work.' },
        { role: 'user', content: `What the user asked:\n${String(request).slice(0, 4000)}\n\nThe steps the agent took:\n${steps.join('\n') || '(none)'}\n\nIts final answer:\n${String(last).slice(0, 8000)}` },
      ], [])).content || '';
    } catch (e) { console.log(`${C.dim}(--advisor failed: ${e.message})${C.reset}`); return; }
    emit({ type: 'system', subtype: 'advisor', model: `${adv.provider}:${adv.name}`, advice: advice.slice(0, 4000) });
    if (/^\W*lgtm\b/i.test(advice.trim())) { console.log(`${C.dim}(advisor ${adv.provider}:${adv.name}: looks good)${C.reset}`); return; }
    console.log(`${C.accentSoft}(advice from ${adv.provider}:${adv.name})${C.reset}\n${renderMarkdown(advice)}`);
    await doTurn(`[Advice from a second model (${adv.provider}:${adv.name}) that reviewed your work:\n${advice.slice(0, 4000)}]\nAct on what is right in it, check the result, then give your final answer.`, askFn);
  };
  // A prompt to answer and exit: comedy run "<prompt>", comedy -p "<prompt>", or piped in (comedy run -).
  let startPrompt = opts.rest.join(' ').trim();
  if (opts.fromPr) {
    try {
      const pr = await prContext(workspace, opts.fromPr);
      startPrompt = `${pr}\n\n${startPrompt || 'Look at this pull request: what it changes, whether it is right, and anything that should be fixed before it is merged.'}`;
      console.log(`${C.dim}(Started with pull request ${opts.fromPr}.)${C.reset}`);
    } catch (e) { console.error(`--from-pr: ${e.message}`); process.exit(1); }
  }
  const oneShot = cmd === 'run' || opts.print;
  watchElicitations();
  // Who answers approvals in a run with no person: --permission-prompt-tool stdio (a permission_request event, then
  // a permission_response line on stdin) or an MCP tool (called with { tool_name, input }, answering
  // {"behavior": "allow" | "deny"}).
  const pendingPerms = new Map();
  const permAsk = opts.permTool ? async (q, signal, info = {}) => {
    if (opts.permTool === 'stdio') {
      const id = `perm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      emit({ type: 'permission_request', id, tool_name: info.tool || '', input: info.input || {}, reason: info.reason || '' });
      return new Promise((resolve) => { pendingPerms.set(id, resolve); signal?.addEventListener('abort', () => { pendingPerms.delete(id); resolve(false); }, { once: true }); });
    }
    try {
      const r = await srv.mcpCall(srv.settings, workspace, opts.permTool, { tool_name: info.tool || '', input: info.input || {} });
      const j = jsonIn(typeof r === 'string' ? r : r?.text ?? JSON.stringify(r)).value || {};
      return String(j.behavior || j.decision || '').toLowerCase() === 'allow';
    } catch (e) { console.error(`--permission-prompt-tool: ${e.message}`); return false; }
  } : null;
  // --bg: a background agent works on it (comedy agents shows it); this command only starts it.
  if (oneShot && opts.bg) {
    if (!startPrompt) { console.error('Usage: comedy run --bg "<prompt>"'); process.exit(1); }
    const r = await startBg({ data: srv.DATA, cli: toPath(import.meta.url), prompt: startPrompt, workspace, model: model ? `${model.provider}:${model.name}` : '', perm: perm === 'all' ? 'turbo' : perm, title: opts.title || '' });
    console.log(`Started background agent ${r.id}. Follow it: comedy agents attach ${r.id}`);
    srv.stopRea(); srv.stopMcp();
    process.exit(0);
  }
  // --input-format stream-json: messages come as JSON lines on stdin, one turn each, until stdin ends; events go
  // out as stream-json. Also: {"type":"control","subtype":"interrupt"} stops the answer, and permission_response
  // lines answer permission requests (--permission-prompt-tool stdio).
  if (oneShot && opts.inputFormat === 'stream-json') {
    if (!model) { console.error('No model configured.'); process.exit(1); }
    useJsonOutput('stream-json');
    cliElicitMode = 'stream';
    emit({ type: 'system', subtype: 'init', session_id: rec.id, model: `${model.provider}:${model.name}`, workspace, mode, permission: perm === 'all' ? 'turbo' : perm, input: 'stream-json' });
    const askFn = permAsk || (async () => false);
    const queue = []; let wake = null; let ended = false;
    const lines = readline.createInterface({ input: process.stdin });
    lines.on('line', (line) => {
      let j; try { j = JSON.parse(line); } catch { emit({ type: 'system', subtype: 'error', error: 'not a JSON line' }); return; }
      if (j.type === 'permission_response') { const r = pendingPerms.get(j.id); if (r) { pendingPerms.delete(j.id); r(String(j.behavior || j.decision || '').toLowerCase() === 'allow' || j.allow === true); } return; }
      if (j.type === 'control' && j.subtype === 'interrupt') { turnAc?.abort(); return; }
      // Changes for the next turn, without a restart (lib/acp.js: an IDE's model, effort and mode pickers).
      if (j.type === 'control' && j.subtype === 'set_model') { const m = modelFromRef(j.model); if (m) model = m; emit({ type: 'system', subtype: 'model', model: `${model.provider}:${model.name}` }); return; }
      if (j.type === 'control' && j.subtype === 'set_effort') { cliEffortSet = EFFORTS.includes(j.effort) ? j.effort : ''; emit({ type: 'system', subtype: 'effort', effort: cliEffort() }); return; }
      if (j.type === 'control' && j.subtype === 'set_mode') { if (['agent', 'plan', 'goal', 'boost', 'chat'].includes(j.mode)) mode = j.mode; emit({ type: 'system', subtype: 'mode', mode }); return; }
      if (j.type === 'elicitation_response') { srv.answerElicitation(j.id, { action: j.action, content: j.content }); return; }
      if (j.type === 'user') { const c = j.message?.content ?? j.content; queue.push(Array.isArray(c) ? c.map((x) => x.text || '').join('\n') : String(c || '')); wake?.(); }
    });
    lines.on('close', () => { ended = true; wake?.(); });
    if (startPrompt) queue.push(startPrompt);
    let failures = 0;
    for (;;) {
      if (!queue.length) { if (ended) break; await new Promise((r) => { wake = r; }); wake = null; continue; }
      const text = queue.shift().trim();
      if (!text) continue;
      try { await doTurn(text, askFn); } catch (e) { failures++; emit({ type: 'system', subtype: 'error', error: e.message }); }
      const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
      emit({ type: 'result', subtype: 'turn', is_error: false, result: last?.content || '', session_id: rec.id, usage: cliUsage.total || null });
    }
    srv.stopRea(); srv.stopMcp();
    emit({ type: 'result', subtype: 'end', session_id: rec.id, usage: cliUsage.total || null, ...(CLI_RUN.spent ? { total_cost_usd: Number(CLI_RUN.spent.toFixed(6)) } : {}) });
    process.exit(failures ? 1 : 0);
  }
  if (oneShot) {
    let prompt = startPrompt;
    const fromPipe = (opts.stdin || !prompt) && !process.stdin.isTTY; // the prompt is read from stdin, so questions cannot be
    if (fromPipe) prompt =[prompt, (await new Promise((res) => { let t = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => { t += d; }); process.stdin.on('end', () => res(t)); })).trim()].filter(Boolean).join('\n\n');
    if (!prompt) { console.error('Usage: comedy run "<prompt>"   (or: echo "<prompt>" | comedy run -)'); process.exit(1); }
    if (fromPipe || !process.stdin.isTTY) cliElicitMode = 'decline'; // nobody at a terminal to answer a server's question
    if (!model) { console.error('No model configured. Set up Ollama or add a cloud key in Comedy Harness UI.'); process.exit(1); }
    const jsonOut = ['json', 'stream-json'].includes(opts.format) ? opts.format : '';
    if (jsonOut) useJsonOutput(jsonOut);
    emit({ type: 'system', subtype: 'init', session_id: rec.id, model: `${model.provider}:${model.name}`, workspace, mode, permission: perm === 'all' ? 'turbo' : perm });
    const rl = readline.createInterface({ input: !fromPipe ? process.stdin : fs.createReadStream(process.platform === 'win32' ? '\\\\.\\NUL' : '/dev/null'), output: process.stdout });
    cliAskText = askTextOn(rl);
    rl.on('SIGINT', () => { if (turnAc && !turnAc.signal.aborted) { turnAc.abort(); process.stdout.write(`\n${C.warn}Stopping…${C.reset}\n`); } else process.exit(130); });
    process.on('SIGINT', () => { if (turnAc && !turnAc.signal.aborted) turnAc.abort(); else process.exit(130); });
    let failed = null;
    const askFn = permAsk || askOn(rl);
    let structured = null; let schemaProblems = [];
    try {
      await doTurn(prompt, askFn);
      // --advisor: a second model reviews the work once; anything it finds goes back to the agent.
      if (opts.advisor) await adviseOnce(opts.advisor, prompt, askFn);
      // --json-schema: the answer must be JSON that fits; one more try with the problems named.
      if (opts.jsonSchema) {
        const schema = readSchema(opts.jsonSchema);
        for (let k = 0; k < 2; k++) {
          const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
          const got = jsonIn(last);
          schemaProblems = got.ok ? checkJson(schema, got.value) : ['the answer is not JSON'];
          if (!schemaProblems.length) { structured = got.value; break; }
          if (k === 0) await doTurn(`Answer again with only JSON (no other text) that fits this JSON Schema:\n${JSON.stringify(schema)}\nWhat was wrong: ${schemaProblems.slice(0, 8).join('; ')}`, askFn);
        }
        if (!structured) failed = new Error(`The answer did not fit the JSON schema: ${schemaProblems.slice(0, 8).join('; ')}`);
      }
    } catch (e) { failed = e; console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
    finally { rl.close(); srv.stopRea(); srv.stopMcp(); }
    const left = cliCountdown(model, messages);
    if (!jsonOut && (cliUsage.total || left)) console.log(`${C.dim}(${[cliUsage.total && `usage: ${usageLine(cliUsage.total)}`, left].filter(Boolean).join(' · ')})${C.reset}`);
    const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
    const result = { type: 'result', subtype: failed ? 'error' : 'success', is_error: !!failed, result: last?.content || '', ...(failed ? { error: failed.message } : {}), ...(structured ? { structured_output: structured } : {}), session_id: rec.id, model: `${model.provider}:${model.name}`, usage: cliUsage.total || null, ...(CLI_RUN.spent ? { total_cost_usd: Number(CLI_RUN.spent.toFixed(6)) } : {}) };
    if (jsonOut === 'json') realStdout(`${JSON.stringify(result)}\n`);
    else emit(result);
    process.exit(failed ? 1 : 0);
  }

  // Interactive REPL
  const replTty = !!process.stdout.isTTY && !!process.stdin.isTTY;
  const gitBranch = (() => {
    try {
      const r = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: workspace, encoding: 'utf8', timeout: 500, windowsHide: true });
      return r.status === 0 ? String(r.stdout || '').trim() : '';
    } catch { return ''; }
  })();
  const showBanner = (resumedTitle = '') => {
    console.log(renderBanner({
      version: srv.APP_VERSION,
      model,
      workspace,
      mode,
      perm,
      effort: cliEffort(),
      gitBranch,
      skillsCount: cust.skills.filter((s) => s.enabled !== false).length,
      reaReady: srv.reaStatus(srv.settings).found,
      mcpCount: cliMcpSummary().length,
      mcpWaiting: cliMcpServers.filter((x) => x.state === 'needs-ok').length,
      pluginsCount: cliPluginsOn(),
      updateCommand: cliUpdateNote?.state === 'available' ? cliUpdateNote.command : '',
      offline: cliOffline,
      resumedTitle,
    }));
  };
  // Update Now and offline in the status line: the last update check about this same commit (a fresh one runs in the
  // background for next time), and a quick internet check that doesn't hold the banner up.
  const cliUpdateNote = replTty ? await srv.selfUpdateState({ quick: true }).catch(() => null) : null;
  if (replTty && cliUpdateNote?.state !== 'off') srv.selfUpdateState().catch(() => {});
  const cliOffline = replTty ? await Promise.race([srv.netWatch.get().then((r) => !r.online), new Promise((r) => setTimeout(() => r(false), 900))]) : false;
  if (replTty) setTerminalTitle(`Comedy Harness \u00b7 ${path.basename(workspace) || workspace}`);
  showBanner(resumed ? (resumed.title || 'Chat') : '');

  // Tab: / commands, and @paths in the working folder.
  const SLASH = ['/help', '/exit', '/clear', '/cost', '/context', '/btw ', '/recap', '/insights', '/mode ', '/perm ', '/effort ', '/resume ', '/sessions', '/rewind', '/diff', '/statusline ', '/vim', '/fast', '/style ', '/update', '/offline'];
  const completer = (lineNow) => {
    if (/^\/\S*$/.test(lineNow)) { const hits = SLASH.filter((c) => c.startsWith(lineNow)); return [hits.length ? hits : SLASH, lineNow]; }
    const at = /@([^\s@]*)$/.exec(lineNow);
    if (at) {
      const typed = at[1].replace(/\\/g, '/');
      const dir = typed.includes('/') ? typed.slice(0, typed.lastIndexOf('/') + 1) : '';
      let names = [];
      try { names = fs.readdirSync(path.join(workspace, dir), { withFileTypes: true }).filter((d) => !['node_modules', '.git'].includes(d.name)).map((d) => `@${dir}${d.name}${d.isDirectory() ? '/' : ''}`); } catch { /* no such folder */ }
      return [names.filter((n) => n.toLowerCase().startsWith(`@${typed}`.toLowerCase())).slice(0, 60), `@${typed}`];
    }
    return [[], lineNow];
  };
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: promptString(), completer });
  // /vim: a small vim on the input line. Esc goes to normal mode; i a A I go back to typing.
  // Plus Shift+Tab cycles mode and Alt+P cycles permission preset live in the status bar.
  let vim = false; let vimNormal = false; let vimPending = '';
  let atPrompt = false;
  let framed = false;
  const MODES = ['agent', 'plan', 'goal', 'boost', 'chat'];
  const PERMS = ['reads', 'workspace', 'all', 'ask', 'sandbox'];
  const statusState = () => ({
    mode,
    perm,
    model,
    effort: cliEffort(),
    countdown: model ? cliCountdown(model, messages) : '',
    vim,
    vimNormal,
    fast: !!cliNormalModel || cliEffortSet === 'off',
  });
  process.stdin.on('keypress', (ch, key) => {
    if (atPrompt && replTty && key?.name === 'tab' && key?.shift) {
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      if (framed) updateStatusBarInPlace(statusState());
      return;
    }
    if (atPrompt && replTty && key?.meta && key?.name === 'p') {
      perm = PERMS[(PERMS.indexOf(perm) + 1) % PERMS.length];
      if (framed) updateStatusBarInPlace(statusState());
      return;
    }
    if (!vim) return;
    if (!vimNormal) { if (key?.name === 'escape') { vimNormal = true; if (atPrompt && framed) updateStatusBarInPlace(statusState()); } return; }
    const k = key?.sequence || ch || '';
    if (!k || key?.name === 'return' || key?.ctrl) return;
    // readline already typed the key: take it back, then act
    if (k.length === 1 && k >= ' ') rl.write(null, { name: 'backspace' });
    const move = (name, n = 1) => { for (let i = 0; i < n; i++) rl.write(null, { name }); };
    if (vimPending === 'd') { vimPending = ''; if (k === 'd') { rl.write(null, { ctrl: true, name: 'e' }); rl.write(null, { ctrl: true, name: 'u' }); } return; }
    if (k === 'h') move('left'); else if (k === 'l') move('right'); else if (k === '0') rl.write(null, { ctrl: true, name: 'a' }); else if (k === '$') rl.write(null, { ctrl: true, name: 'e' });
    else if (k === 'w') rl.write(null, { meta: true, name: 'f' }); else if (k === 'b') rl.write(null, { meta: true, name: 'b' });
    else if (k === 'x') rl.write(null, { name: 'delete' }); else if (k === 'd') vimPending = 'd';
    else if (k === 'i') { vimNormal = false; if (atPrompt && framed) updateStatusBarInPlace(statusState()); }
    else if (k === 'a') { move('right'); vimNormal = false; if (atPrompt && framed) updateStatusBarInPlace(statusState()); }
    else if (k === 'A') { rl.write(null, { ctrl: true, name: 'e' }); vimNormal = false; if (atPrompt && framed) updateStatusBarInPlace(statusState()); }
    else if (k === 'I') { rl.write(null, { ctrl: true, name: 'a' }); vimNormal = false; if (atPrompt && framed) updateStatusBarInPlace(statusState()); }
  });
  // /statusline: your command's first line, above each prompt (2 s at most).
  const statusLine = () => {
    const cmd = String(srv.settings.cliStatusLine || '').trim();
    if (!cmd) return;
    try {
      const r = process.platform === 'win32' ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { cwd: workspace, encoding: 'utf8', timeout: 3000, windowsHide: true }) : spawnSync('bash', ['-lc', cmd], { cwd: workspace, encoding: 'utf8', timeout: 3000 });
      const first = String(r.stdout || '').split(/\r?\n/).find((x) => x.trim());
      if (first) console.log(`${C.dim}${first.slice(0, 200)}${C.reset}`);
    } catch { /* a status line never stops the chat */ }
  };
  const askConfirm = askOn(rl);
  cliAskText = askTextOn(rl);
  // Piped input can end while a reply is still being written: the lines already read are still answered, and the
  // prompt is not shown again on a closed readline (that threw ERR_USE_AFTER_CLOSE and lost the rest).
  let inputClosed = false;
  rl.on('close', () => { inputClosed = true; atPrompt = false; });
  const promptNext = () => {
    if (inputClosed) return;
    statusLine();
    framed = replTty ? openPromptFrame(statusState()) : false;
    atPrompt = true;
    rl.prompt();
  };
  const finishPromptFrame = () => {
    atPrompt = false;
    if (framed) { closePromptFrame(); framed = false; }
  };
  // Ctrl+C: stops the answer being written (the model call and a running command); with nothing running, a second
  // Ctrl+C within 2 seconds quits.
  let lastInt = 0;
  rl.on('SIGINT', () => {
    if (turnAc && !turnAc.signal.aborted) { turnAc.abort(); process.stdout.write(`\n${C.warn}Stopping…${C.reset}\n`); return; }
    if (Date.now() - lastInt < 2000) { finishPromptFrame(); rl.close(); return; }
    lastInt = Date.now();
    finishPromptFrame();
    process.stdout.write(`\n${C.dim}(Press Ctrl+C again to quit, or type /exit.)${C.reset}\n`);
    promptNext();
  });

  // comedy "<prompt>": asked first, then the chat goes on.
  if (startPrompt && model) {
    console.log(`${C.accent}\u276f${C.reset} ${startPrompt}`);
    try { await doTurn(startPrompt, askConfirm); } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
    console.log('');
  }
  promptNext();
  let multi = ''; let block = false;
  for await (const rawLine of rl) {
    // Several lines: end a line with \, or wrap them in """ lines.
    let text = rawLine;
    if (rawLine.trim() === '"""') {
      if (!block) { block = true; multi = ''; finishPromptFrame(); rl.setPrompt(continuationPrompt()); rl.prompt(); continue; }
      block = false; text = multi; multi = '';
    } else if (block) { multi += `${rawLine}\n`; rl.prompt(); continue; }
    else if (/\\$/.test(rawLine)) { if (!multi) finishPromptFrame(); multi += `${rawLine.slice(0, -1)}\n`; rl.setPrompt(continuationPrompt()); rl.prompt(); continue; }
    else if (multi) { text = multi + rawLine; multi = ''; }
    finishPromptFrame();
    rl.setPrompt(promptString());
    const line = text.trim();
    if (!line) { promptNext(); continue; }
    if (line === '/skill-doctor') { cliSkillDoctor(workspace); promptNext(); continue; }
    if (line === '/recap' || line === '/insights' || line.startsWith('/insights ')) {
      if (line === '/recap' && model) {
        const said2 = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content).slice(-24).map((m) => ({ role: m.role, content: String(m.content).slice(0, 3000) }));
        try { console.log(`${C.accentSoft}(recap)${C.reset}\n${renderMarkdown((await callCliModel(model, [{ role: 'system', content: 'You recap a conversation between a user and an AI agent, briefly and plainly, from what was said in it. You have no tools.' }, ...said2, { role: 'user', content: 'Recap this chat for me: what I asked for, what was done (files changed, commands run), what is finished and what is still open. A few short bullets.' }], [])).content)}`); } catch (e) { console.error(e.message); }
      } else if (line.startsWith('/insights')) {
        const r = await srv.chatInsights(Number(line.slice(9).trim()) || 30);
        console.log(`${C.bold}${C.accent}Your chats in the last ${r.days} days:${C.reset} ${r.chats} chats, ${r.userMessages} messages from you, ${r.replies} replies, about ${r.tokens.toLocaleString()} tokens, ${r.filesChanged} files changed${r.cost ? `, $${r.cost.toFixed(2)} reported cost` : ''}.`);
        for (const [title, rows] of [['Tools', r.tools], ['Failed most', r.failedTools], ['Models', r.models], ['Projects', r.projects], ['Where', r.sources]]) if (rows.length) console.log(`${C.bold}${title}:${C.reset} ${rows.map(([k, v]) => `${k} ${v}`).join(' · ')}`);
      }
      promptNext(); continue;
    }
    if (line === '/vim') { vim = !vim; vimNormal = false; console.log(vim ? 'Vim keys on (Esc for normal mode).' : 'Vim keys off.'); promptNext(); continue; }
    if (line === '/fast') {
      if (srv.settings.fastModel) {
        const fm = await getAvailableCliModel(srv.settings.fastModel).catch(() => null);
        if (fm && !(model?.provider === fm.provider && model?.name === fm.name)) { cliNormalModel = model; model = fm; console.log(`Fast mode on: ${fm.provider}:${fm.name}`); }
        else if (cliNormalModel) { model = cliNormalModel; cliNormalModel = null; console.log(`Fast mode off: ${model.provider}:${model.name}`); }
      } else { cliEffortSet = cliEffortSet === 'off' ? '' : 'off'; console.log(cliEffortSet === 'off' ? 'Fast mode on: thinking off (set fastModel in Settings for a faster model).' : 'Fast mode off.'); }
      promptNext(); continue;
    }
    if (line === '/style' || line.startsWith('/style ')) {
      const v = line.slice(6).trim().toLowerCase();
      if (!v || v === 'default') { cliStyle = ''; console.log('Style: default'); } else if (OUTPUT_STYLES[v]) { cliStyle = v; console.log(`Style: ${v}`); } else console.log('Use /style default|concise|explanatory|learning');
      promptNext(); continue;
    }
    if (line === '/statusline' || line.startsWith('/statusline ')) {
      const v = line.slice(11).trim();
      srv.settings.cliStatusLine = v === 'off' ? '' : v;
      await srv.saveSettings();
      console.log(v && v !== 'off' ? `Status line: ${v}` : 'Status line off.');
      promptNext(); continue;
    }
    if (line === '/diff') {
      const g = spawnSync('git', ['diff', '--stat'], { cwd: workspace, encoding: 'utf8', windowsHide: true });
      console.log(g.status === 0 ? (g.stdout.trim() || '(no uncommitted changes in git)') : '(not a git repository)');
      const fc = rec.session.fileChanges || [];
      if (fc.length) { console.log(`${C.bold}${C.accent}Changed in this chat:${C.reset}`); for (const f of fc) console.log(`  ${f.status === 'added' ? '+' : '~'} ${f.relPath || f.path}${f.added != null ? ` ${C.ok}+${f.added}${C.reset} ${C.bad}-${f.removed || 0}${C.reset}` : ''}`); }
      promptNext(); continue;
    }
    if (line === '/doctor') {
      const ghAuth = await srv.github.authStatus(true).catch(() => null);
      const doc = await runDoctor({ workspace, ollamaUrl: srv.settings.ollamaUrl, githubAuth: ghAuth, githubUseCli: srv.settings.githubUseCli !== false, rtkStatus: { ...rtkStatus(), enabled: srv.settings.customizations?.rtk?.enabled !== false }, sandboxStatus: sandboxStatus(srv.DATA), environmentsCount: (srv.settings.environments || []).filter((e) => !e.archived).length });
      console.log(`${C.bold}${C.accent}Doctor${C.reset} (${doc.summary})`);
      for (const c of doc.checks) {
        console.log(`  ${c.status === 'ok' ? `${C.ok}✓${C.reset}` : c.status === 'warn' ? `${C.warn}!${C.reset}` : `${C.dim}·${C.reset}`} ${c.name}: ${c.detail}`);
        if (c.fix) console.log(`      ${C.dim}Fix: ${c.fix}${C.reset}`);
      }
      promptNext(); continue;
    }
    if (line === '/env' || line.startsWith('/env ')) {
      const arg = line.slice(4).trim();
      const out = await srv.tools.manage_environment({ action: arg === 'discover' ? 'discover' : 'list' }, workspace).catch((e) => `Error: ${e.message}`);
      console.log(typeof out === 'string' ? out : out?.text || '');
      promptNext(); continue;
    }
    if (line === '/pr' || line.startsWith('/pr ')) {
      const arg = line.slice(3).trim();
      const out = (/^\d+$/.test(arg)
        ? await srv.tools.github_prs({ action: 'get', number: Number(arg) }, workspace)
        : await srv.tools.github_prs({ action: arg === 'status' ? 'status' : 'list' }, workspace)).catch((e) => `Error: ${e.message}`);
      console.log(typeof out === 'string' ? out : out?.text || '');
      promptNext(); continue;
    }
    if (line === '/branch' || line.startsWith('/branch ')) {
      const arg = line.slice(7).trim();
      try {
        if (!arg) {
          const b = await gitx.branches(workspace);
          console.log(`Current branch: ${b.current} (default: ${b.defaultBranch})\nLocal: ${b.local.map((x) => x.current ? `* ${x.name}` : x.name).join(', ')}`);
        } else {
          await gitx.switchBranch(workspace, arg);
          console.log(`Switched to branch ${arg}.`);
        }
      } catch (e) { console.error(e.message); }
      promptNext(); continue;
    }
    if (line === '/copy') {
      const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
      if (!last) console.log('No assistant reply to copy yet.');
      else { try { await writeClipboard(String(last.content)); console.log('Copied last reply to clipboard.'); } catch (e) { console.error(e.message); } }
      promptNext(); continue;
    }
    const PLAYBOOK_SLASH = {
      '/code-review': (a) => `Load the code-review guide with find_guide and perform a thorough correctness review of ${a || 'the current git diff'}.`,
      '/security-review': (a) => `Load the security-review guide with find_guide and perform a focused security review of ${a || 'the pending changes on this branch'}.`,
      '/simplify': (a) => `Load the simplify guide with find_guide and simplify ${a || 'the recently changed code'}, then re-run tests.`,
      '/verify': (a) => `Load the verify guide with find_guide and verify end-to-end that ${a || 'the recent changes'} actually work.`,
      '/init': () => 'Load the init-project guide with find_guide and create or update COMEDY.md with concrete documentation for this repository.',
      '/autofix-pr': (a) => `Load the autofix-pr guide with find_guide and check, diagnose, and fix any failing CI checks or review comments on ${a ? `PR #${a.replace(/^#/, '')}` : 'the current branch pull request'}.`,
      '/deep-research': (a) => `Load the deep-research guide with find_guide and conduct thorough multi-source research on: ${a || '(ask the user what topic to research)'}`,
    };
    const pbKey = Object.keys(PLAYBOOK_SLASH).find((k) => line === k || line.startsWith(`${k} `));
    if (pbKey && model) {
      const restArg = line.slice(pbKey.length).trim();
      try { await doTurn(PLAYBOOK_SLASH[pbKey](restArg), askConfirm); } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
      console.log(''); promptNext(); continue;
    }
    if (line === '/exit' || line === '/quit') break;
    if (line === '/clear') {
      messages.splice(1); said.length = 0; cliSummary = '';
      rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave });
      if (replTty && isColorEnabled()) process.stdout.write('\x1b[2J\x1b[H');
      showBanner();
      console.log(`${C.muted}Cleared history (a new chat starts).${C.reset}\n`);
      promptNext(); continue;
    }
    if (line === '/cost') {
      const local = model?.provider === 'ollama';
      console.log(`This session: ${usageLine(cliUsage.total)}${cliUsage.total && typeof cliUsage.total.cost !== 'number' ? (local ? ' (a local model: nothing to pay)' : ' (cost: not reported by this provider; Comedy Harness has no price list)') : ''}`);
      promptNext(); continue;
    }
    if (line === '/help') { showHelp(); promptNext(); continue; }
    if (line === '/offline') { await cliOfflineNote(true); promptNext(); continue; }
    if (line === '/update') {
      try {
        const r = await cliUpdateAll(workspace, (q) => (opts.yes ? Promise.resolve(true) : askConfirm(q)));
        if (r) { await loadCliRea(); await loadCliMcp(workspace, 2000); }
      } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
      promptNext(); continue;
    }
    if (line.startsWith('/mode ')) { const v = line.slice(6).trim().toLowerCase(); if (['agent', 'plan', 'goal', 'boost', 'chat'].includes(v)) { mode = v; console.log(`Mode -> ${C.accent}${mode}${C.reset}`); } else console.log('Use /mode agent|plan|goal|boost|chat'); promptNext(); continue; }
    if (line.startsWith('/perm ')) { perm = normalizePerm(line.slice(6).trim()); console.log(`Perm -> ${C.accentSoft}${perm === 'all' ? 'turbo' : perm}${C.reset}`); promptNext(); continue; }
    if (line === '/effort' || line.startsWith('/effort ')) {
      const v = line.slice(7).trim().toLowerCase().replace(/^auto$/, 'on');
      if (EFFORTS.includes(v)) cliEffortSet = v;
      else if (v) console.log('Use /effort off|auto|low|medium|high');
      console.log(`Effort: ${cliEffort() === 'on' ? 'auto' : cliEffort()}${model?.noEffort ? ' (this model ignores it)' : ''}`);
      promptNext(); continue;
    }
    if (line === '/projects') {
      for (const p of srv.settings.projects || []) console.log(`  - ${p.name}: ${p.path}`);
      promptNext(); continue;
    }
    if (line === '/skills') {
      for (const s of srv.discoverCustomizations(workspace).skills) console.log(`  - ${s.name}: ${s.description}`);
      for (const s of srv.settings.skills || []) console.log(`  - /${s.name}: ${s.description || ''}`);
      promptNext(); continue;
    }
    if (line === '/sessions') { await cliListChats(workspace, rec.id); promptNext(); continue; }
    if (line.startsWith('/resume ')) {
      const id = line.slice(8).trim();
      const s = (await srv.readSession(id)) || (await cliChatsIn(workspace)).find((x) => x.id.startsWith(id));
      if (!s) console.log('No chat with that id here (/sessions lists them).');
      else {
        await rec.save();
        messages.splice(1, messages.length - 1, ...cliHistory(s, model)); said.length = 0; cliSummary = s.summary || '';
        rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave, from: s });
        console.log(`Continuing "${s.title || 'Chat'}".`);
      }
      promptNext(); continue;
    }
    if (line === '/rewind') { await cliRewind(rec.id, cliAskText, askConfirm); promptNext(); continue; }
    if (line === '/context') { // what the next request would fill the window with (estimates)
      const sys = sysPromptFor('');
      const tools = compactTools(cliModeTools(mode, workspace).filter((t) => CLI_CORE.has(t.name) || cliActive.has(t.name)), schemaProfile(model, srv.settings.schemaProfile));
      const parts = [['System prompt (rules, memories, instructions)', estimateTokens(sys) + (cliSummary ? estimateTokens(cliSummary) : 0)], ['Tools ready', estimateTokens(tools)],
        ['Your messages', estimateTokens(messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n'))], ['AI replies', estimateTokens(messages.filter((m) => m.role === 'assistant').map((m) => `${m.content || ''}${JSON.stringify(m.tool_calls || [])}`).join('\n'))],
        ['Tool results', estimateTokens(messages.filter((m) => m.role === 'tool').map((m) => m.content).join('\n'))]];
      const limit = model ? cliLimit(model) : 0; const total = parts.reduce((x, [, n]) => x + n, 0);
      if (limit > 0) console.log(`\n  ${renderContextBar(total, limit)}\n`);
      for (const [k, n] of parts) console.log(`  ${k.padEnd(46)} ${String(n).padStart(8)}`);
      console.log(`  ${'Total (estimate, about 3 characters a token)'.padEnd(46)} ${String(total).padStart(8)} of ${limit}`);
      promptNext(); continue;
    }
    if (line.startsWith('/btw ')) { // a side question: answered from the chat, not added to it
      const q = line.slice(5).trim();
      if (model && q) {
        const said2 = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content).slice(-16).map((m) => ({ role: m.role, content: String(m.content).slice(0, 3000) }));
        try {
          const r = await callCliModel(model, [{ role: 'system', content: 'You answer a quick side question about the conversation below, briefly and plainly, from what was said in it. You have no tools.' }, ...said2, { role: 'user', content: q }], []);
          console.log(`${C.accentSoft}(side answer, not added to the chat)${C.reset}\n${renderMarkdown(r.content)}`);
        } catch (e) { console.error(e.message); }
      }
      promptNext(); continue;
    }
    if (line.startsWith('/fetch ')) {
      try { console.log((await srv.browserInteract({ action: 'navigate', url: line.slice(7).trim() }, 'cli')).text); }
      catch (e) { console.error(e.message); }
      promptNext(); continue;
    }
    if (line.startsWith('/click ')) {
      try { console.log((await srv.browserInteract({ action: 'click', target: line.slice(7).trim() }, 'cli')).text); }
      catch (e) { console.error(e.message); }
      promptNext(); continue;
    }
    if (line.startsWith('/rea ')) {
      try { console.log(await cliReaLook(line.slice(5).trim(), workspace)); }
      catch (e) { console.error(e.message); }
      promptNext(); continue;
    }
    if (line.startsWith('/model')) {
      const mArg = line.slice(6).trim();
      if (mArg) model = await getAvailableCliModel(mArg);
      console.log(`Active model: ${model ? `${C.accentSoft}${model.provider}:${model.name}${C.reset}` : 'none'}`);
      promptNext(); continue;
    }
    if (/^\/[\w-]+(\s|$)/.test(line) && !expandPrompt(line)) { console.log(`Unknown command ${line.split(/\s/)[0]} (/help lists them).`); promptNext(); continue; }

    if (!model) {
      console.log(`${C.bad}No active model found.${C.reset} Start Ollama or add a cloud key in Comedy Harness UI.`);
      promptNext(); continue;
    }
    try {
      await doTurn(line, askConfirm);
      const left = cliCountdown(model, messages);
      if (left) console.log(`${C.dim}(${left})${C.reset}`);
    } catch (e) {
      console.error(`${C.bad}Error:${C.reset} ${e.message}`);
    }
    console.log('');
    promptNext();
  }
  rl.close();
  await rec.save();
  srv.stopRea(); srv.stopMcp();
}
// /sessions and comedy sessions: the chats in this folder.
async function cliListChats(workspace, current) {
  const list = await cliChatsIn(workspace);
  if (!list.length) { console.log('No chats in this folder yet.'); return; }
  for (const s of list.slice(0, 25)) console.log(`  ${s.id === current ? `${C.accent}*${C.reset}` : ' '} ${C.accentSoft}${s.id}${C.reset}  ${s.title || 'Chat'} ${C.dim}· ${cliAgo(s.updated || 0)} · ${(s.messages || []).filter((m) => m.role === 'user').length} messages${s.source === 'cli' ? ' · terminal' : ''}${C.reset}`);
  console.log(`${C.dim}Continue one with: comedy --resume <id>  (or /resume <id>)${C.reset}`);
}
// /rewind and comedy rewind: the file changes the AI made in a chat, by message; going back to before one puts every
// file changed since as it was (lib/checkpoints.js). The state before the rewind is kept, so it can be undone too.
async function cliRewind(sessionId, askText, askYes) {
  const list = (await srv.listCheckpoints(sessionId)).slice().reverse();
  if (!list.length) { console.log('No file changes to undo in this chat.'); return; }
  const s = await srv.readSession(sessionId);
  const label = (cp) => {
    if (cp.kind === 'rewind') return 'Before an earlier rewind';
    const m = s?.messages?.find((x) => x.id === cp.turn);
    return m ? `"${String(m.content || '').replace(/\s+/g, ' ').slice(0, 60)}"` : 'A message';
  };
  list.forEach((cp, i) => console.log(`  ${i + 1}. ${label(cp)} ${C.dim}· ${cliAgo(cp.at)} · ${cp.files.length} file${cp.files.length === 1 ? '' : 's'}: ${cp.files.slice(0, 3).map((f) => path.basename(f.path)).join(', ')}${cp.files.length > 3 ? ', …' : ''}${C.reset}`));
  const n = parseInt(await askText('Undo the changes from which one on? (number, Enter to cancel) '), 10);
  const cp = list[n - 1];
  if (!cp) return;
  const plan = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, dryRun: true });
  for (const x of plan.items) console.log(`  ${x.action === 'delete' ? 'delete ' : x.action === 'restore' ? 'restore' : 'skip (too big to have been copied)'} ${x.path}${x.changedSince ? ` ${C.warn}(changed since)${C.reset}` : ''}`);
  if (!(await askYes(`Put ${plan.items.length === 1 ? 'this file' : `these ${plan.items.length} files`} back? (y/N): `))) return;
  let r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn });
  if (!r.done && r.conflicts?.length) {
    if (!(await askYes(`${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI's last change (by you or a command). Overwrite anyway? (y/N): `))) return;
    r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: true });
  }
  console.log(`Put back ${r.restored.length} file${r.restored.length === 1 ? '' : 's'}${r.failed.length ? `; ${r.failed.length} could not be: ${r.failed.map((f) => `${path.basename(f.path)} (${f.why})`).join(', ')}` : ''}. (/rewind again shows "Before an earlier rewind", to undo this.)`);
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
