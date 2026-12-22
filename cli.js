#!/usr/bin/env node
// Comedy Harness CLI: the same agent as the app, in a terminal (zero dependencies).
import readline from 'node:readline';
import { DONTASK_DENIED, asksEachTime } from './public/approval.js';
import { classifyCall } from './public/classify.js';
import { nextRun, cronProblem } from './public/schedule.js';
import { checkJson, jsonIn } from './public/jsonschema.js';
import { doctorSkills, fill as fillFinding } from './lib/skills.js';
import { fetchSource, sourceKind, readMarketplace } from './lib/plugins.js';
import { startBg, listBg, bgLog, stopBg, removeBg, respawnBg, followBg } from './lib/bgagents.js';
import { setupBridge, removeBridge, bridgeInfo } from './lib/userbrowser.js';
import { sandboxStatus, installSandbox, uninstallSandbox, cleanupSandboxGrants, buildSandboxHelper } from './lib/sandbox.js';
import { runSpecs, reportText as e2eReport, listSpecs } from './lib/e2e.js';
import { systemNode } from './lib/lsp.js';
import { rtkStatus } from './lib/rtk.js';
import { codegraphStatus, codegraphIndex } from './lib/codegraph.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS, parseLoopInterval } from './public/extra-tools.js';
import { chatModeTools } from './public/toolparity.js';
import { envLine } from './public/os.js';
import { TONE_GUIDE, toneNote, stripToneTags } from './public/tonetag.js';
import { HEAVY_TURN, needsDate, dateNote } from './public/datenote.js';
import { docsBudget, isTalk } from './public/projectdocs.js';
import { writeClipboard } from './lib/desktoptools.js';
import { studioSlashParse, runStudioSlash, studioPendingAnswer, OFFICE_KINDS } from './lib/clistudio.js';
import { probeGhCli, ghSetupRequiredError } from './lib/github.js';
import { releaseEnv, releasePullCommand, fetchReleaseTags } from './lib/selfupdate.js';
import { formatFoundImages } from './lib/webimages.js';
import { FIND_IMAGES_PARAMS } from './public/webpics.js';
import { discoverEnvironments, testEnvironment } from './lib/environments.js';
import { offlineLines, WORKS_OFFLINE } from './public/offline.js';
import { parseShellEscape, shellContextNote } from './public/shellescape.js';
import { createNetRetry, waitForNet, resumeMessages, joinResumed, isNetworkError } from './public/netretry.js';
import { steerNote, hasSteer, injectedPrefix, parseDelivery, joinsJob, askedMeanwhile } from './public/steering.js';
import { isLocalProvider, configuredLocalTargets } from './lib/localengines.js';
import { GUESS_VISION, providerDisplayName } from './public/providers.js'; // the app's name guess for a cloud model's vision (providerModels)
import { serverTimingsFromTail } from './lib/servertimings.js';
import { buildHandoffDraft } from './public/handoff.js';
import { quotesNote } from './public/messagebox.js'; // what the user quoted in the app goes with their message
import { mcpPromptCmd, mcpPromptLine, mcpPromptArgs, mcpPromptMissing } from './public/mcpprompts.js'; // MCP prompts as "/" commands, read as the app reads them
import { VIEW_IMAGE_TOOL, VIEW_IMAGE_DESCRIPTION, VIEW_IMAGE_PARAMS, chatPictures, findPicture, pictureListText, viewedNote } from './public/lookback.js';
import { exportHtml, exportMarkdown } from './lib/exporthtml.js';
import { sanitizeSession } from './lib/sanitize.js';
import { listWorkflows } from './lib/coderun.js';
import { PRIVATE_DIR, vaultInfo, knownVaults } from './lib/obsidian.js';
import { moveCheckpoints, dropCheckpoints } from './lib/checkpoints.js';
import { plainJoke } from './public/plugins/jokes.js';
import { commandsFor, findCommand, didYouMean, commandOf, isToneTag } from './public/commands.js';
import { extractMentions, mentionAt, mentionKind, mentionText, matching, chatText } from './public/mentions.js';
import { scanTree } from './lib/scan.js';
import { toolListing, listAsked, moreLike } from './public/toollist.js';
import { writeCiWorkflow } from './lib/forge.js';
import { NEW_CHAT, isUnnamed } from './public/chattitle.js';
import { changeSteps, openSteps, stepsAnswer, TODO_TOOL } from './public/tasklist.js';
import * as gitx from './lib/git.js';
import { removeWorktree } from './lib/worktrees.js';
import { readChatNotes } from './lib/workfolders.js';
import { fileURLToPath as toPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  theme as C,
  stripAnsi,
  setColorEnabled,
  isColorEnabled,
  setTerminalTitle,
  renderBanner,
  renderHelp,
  renderSlashHelp,
  slashCompletions,
  PERM_CYCLE,
  PERM_NAMES,
  permLabel,
  parsePerm,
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
import { playBlockCascade, MIN_COLS as BLOCK_CASCADE_COLS, MIN_ROWS as BLOCK_CASCADE_ROWS } from './lib/blockcascade-cli.js';

const rawArgs = process.argv.slice(2);
const COMMANDS = new Set(['chat', 'run', 'serve', 'projects', 'skills', 'fetch', 'rea', 'mcp', 'sessions', 'rewind', 'agents', 'plugin', 'plugins', 'support-bundle', 'lsp', 'browser', 'test', 'sandbox', 'rtk', 'codegraph', 'env', 'doctor', 'pr', 'ci-init', 'update', 'upgrade', 'acp', 'setup-ide', 'models', 'trust', 'providers', 'keys', 'memory', 'schedule', 'automations']);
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
const { hiddenRules, readMessage, checkReply, redoNote, fixReply, tidyReply, weakModel, brainRule, bugSweepNote, JOKE_GUIDE } = await import('./public/plugins/index.js');
const { REPORT_RULE, REPORT_RULE_LEAN, BUGFIX_RULE, BUGFIX_RULE_LEAN, BUGFIX_RULE_PLAN, BUGFIX_RULE_CHAT, OPTIMIZE_RULE, OPTIMIZE_RULE_LEAN, COPY_RULE, COPY_RULE_LEAN, hasReport, reportFacts, reportText, missingFromReport, missingCopies } = await import('./public/report.js');
const { LOOKUP_RULE, LOOKUP_RULE_LEAN, knowledgeGap, resultsMention, lookupNote, lookupEmpty, MCP_WORDS, mcpNote, mcpLine } = await import('./public/lookup.js');
const { mapScratch, scratchRule } = await import('./public/scratchpad.js');
const { othersNote, CLI_TEXT: FORK_CLI_TEXT } = await import('./public/forks.js');
// The end of a turn (public/turnend.js): the next-step box, the heartbeat, questions with details, chapters.
const { WRAP_UP_DESCRIPTION, WRAP_UP_PARAMS, WRAP_UP_DONE, WRAP_RULE, normalizeWrapUp, harnessRecap, recapSentences, newHeartbeat, heartbeatDue, heartbeatAfter, heartbeatAsked, HEARTBEAT_NOTE, HEARTBEAT_ONWARD, ASK_USER_DESCRIPTION, ASK_USER_PARAMS, askSpec, askSpecs, askAnswerText, askAnswersText, askPicksFrom, MARK_CHAPTER_DESCRIPTION, MARK_CHAPTER_PARAMS, chapterTitle, CHAPTER_DONE, HANDOFF_CLI_TEXT } = await import('./public/turnend.js');
// Safety rules every model gets (public/safety.js): tool results are data, browser actions that always need a yes.
const { DATA_RULE, DATA_RULE_LEAN, checksResult, injectionSigns, dataNote, BROWSER_TOOLS, isBrowserAct, refLabel, browserActRisk, NEVER_TEXT, ASK_NOTE, DOWNLOAD_FOLDER_RULE } = await import('./public/safety.js');
const { testCounts } = await import('./public/checks.js'); // "12 passing · 1 failing · 0 pending" under a test run
let cliTurnWrap = null; // this turn's wrap_up (shown when the job ends)
let cliNextActions = []; // the last box's answers: typing 1 or 2 at the prompt sends that answer
const { NOTES_RULE_SELF: NOTES_RULE, NOTES_RULE_LEAN, READ_NOTES_DESCRIPTION, ruleBlocks, keepRules, keepAsked, compactExtras, notesForSummary, notesDraft, notesFiles, notesState, notesHaveContent, textHash, keepLimits, fitNotes } = await import('./public/chatnotes.js'); // what compaction keeps
const { RATIOS, ratioInfo, parseRatio, chatShape, ratioPromptLine } = await import('./public/mediaratio.js'); // picture and video shape
const { SWITCH_RULE, SWITCH_RULE_LEAN, LANGUAGE_RULE, SHIP_RULE, SHIP_RULE_LEAN, SHIP_PLAN_RULE, SHIP_CHAT_RULE, BUILD_APP_RE, NO_SHIP_RE, CODE_IN_CHAT_RE, CLAIMS_BUILT_RE, UI_REQUEST_RE } = await import('./public/textrules.js');
const { shipState, detectApp } = await import('./lib/ship.js');
// One turn loop for every surface (roadmap Step 19): the decisions the app and the CLI share.
const { runTurnLoop, prepareTurn, isJob, shipRequest, reviewVerdict, withReport, hooksNote, factRedoNote, pageAt, findLinks, MAX_AUTO_LINKS, pagesText, pagesNote, needsWeb, searchFirstQuery, resultsText, searchNote, recallWanted, recallIsAnswer, recallYes, formatRecall, recallAnswer, recallNote } = await import('./public/turnloop.js');
const { cleanLeaks } = await import('./public/leaks.js');
const { searchRule } = await import('./public/searchengines.js');
const { fixNames, needsFacts } = await import('./public/textrules.js');
const { coinIntent, diceIntent, studioReply } = await import('./public/studio.js');
const { solveAll, sumInSearch, readAsNote, CALC_RULE, CALC_RULE_LEAN } = await import('./public/calc.js');
const { showCalc } = await import('./public/calclang.js');
const { craftGuidesFor } = await import('./public/toolrepair.js');
const { reactTools, REACT_MORE, REACT_REPAIR_NOTE, reactSystem, reactMessages, parseReact, reactStreamView, traceOf, traceSummary, renderTrace, traceJsonl, wireToApp } = await import('./public/react.js'); // ReAct + reasoning traces
// What /api/fs/ship tells the app, for the ship checks (public/turnloop.js shipGap).
async function cliShipInfo(workspace, folder) {
  const dir = path.resolve(workspace, folder || '.');
  const { pkg, ...app } = await detectApp(dir).catch(() => ({}));
  return { dir, platform: process.platform, ...(await shipState(dir)), app: { ...app, name: pkg?.productName || pkg?.name || '' } };
}
const { repairToolCall, callKey, repeatNote, repeatSeen, rescueTextCalls, TOOL_ALIASES, TOOL_TRIGGERS, parseLooseJson, failKey, sameAttemptNote, failStreakNote, reaDefs, REA_WORDS, mcpDefs, mcpWanted, mcpName } = await import('./public/toolrepair.js');
const { turnFlags, EDIT_RULE, TEST_RULE, EDIT_RULE_LEAN, TEST_RULE_LEAN, GIT_RULE, GIT_RULE_LEAN } = await import('./public/integrity.js');
const { prAskDue, prQuestion } = await import('./public/prflow.js'); // the pull-request question at the end of a job
const { branchInfo } = await import('./lib/gitflow.js');
const { suiteOf } = await import('./lib/testgate.js');
const { UNDO_RULE } = await import('./public/undo.js');
const { taskGoal, crumb, doneSoFar, anchorNote, failed: stepFailed, stallReason, NUDGE, renamesIn, unfinishedNote, cleanEcho, ECHO_RE, LIVE_CHECK_RULE, LIVE_CHECK_RULE_LEAN } = await import('./public/steer.js');
const { compactTools, schemaProfile } = await import('./public/schema.js');
const { quickAsk, quickMath } = await import('./public/quickask.js');
const { isStaticServer, previewNote, previewRule, previewForFileUrl } = await import('./public/preview.js');
const { asksAbout, abilityNote } = await import('./public/abilities.js');
const { intentText } = await import('./public/plugins/intents.js'); // what a message asks for, in any language
const { colorPickIntent, colorPickRule, colorPickNote } = await import('./public/plugins/colorpick.js'); // the hidden colour picker
const { numberImages, pictureRefsNote, imagesListNote, IMAGE_TAGS_RULE } = await import('./public/plugins/imagetags.js'); // Image 1, Image 2…
const { visionRule, visionAttachmentText, visionDiffText, shotVisionText } = await import('./public/plugins/vision.js'); // built-in vision's rules and notes, shared with the app
// The hidden video tools (inspect_frame, scrub_clip, diff_frames) read a video in the app's page: the terminal has no browser.
const { VIDEO_TOOLS, VIDEO_TOOLS_NEED_APP } = await import('./public/plugins/videotools.js');
const { aiLanguageLine } = await import('./public/i18n.js'); // Settings → Language
const { parseArgs, toAnthropic, toResponses, effortParams, isEffortError, fitThinking, stabilizePayload, AUDIO_EXT, audioMime, VIDEO_EXT, videoMime, buildAttachmentParts, supportsVision, sseJson, ndjson } = await import('./public/wire.js'); // the cloud wire formats, shared with the app
// The hidden hearing plugin: sound files (and a video's sound track) measured into a Sound Sheet and a picture.
const { HEARING_RULE, LISTEN_TOOL_DEF, findSound, listenWindow, listenHeading, compareText, soundSheet } = await import('./public/plugins/hearing.js');
const { readSoundFile, hearPcm, pictureDataUrl } = await import('./lib/hearing.js');
const { isVirtualModel, routeTurn, createTurnRouter, formatRoutedLabel } = await import('./lib/router.js');
const { readDocument } = await import('./lib/pdfpages.js');
const { cutText, cutNote, MAX_TEXT } = await import('./public/cuttext.js');
const { matchRule } = await import('./public/permrules.js');
const { vetMemory, REMEMBER_TOOL_DESCRIPTION, selectMemoriesForPrompt, formatMemoriesPrompt, topicForMemory } = await import('./public/memory.js');
const { ensureIds, pathTo, appendMessage, branchFrom, listBranches, switchTo, summarizeBranch, formatBranchSummaryNote, formatTreePicker } = await import('./public/sessiontree.js');
const { traceFetch, formatTelemetryWaterfall, flushTraceRecorders } = await import('./lib/telemetry.js');
const { SEARCH_CHATS_DESCRIPTION, READ_CHAT_DESCRIPTION } = await import('./public/textrules.js');
const { studioToolDefs, STUDIO_READ } = await import('./public/studio.js');
const { NOTE_TOOL_DEFS, NOTE_READ, NOTE_GUIDE, noteIntent, noteTopic, asksForNote } = await import('./public/notes.js');
const { findVaults, obsidianInstalled, obsidianPlan, installObsidian, OBSIDIAN_DOWNLOAD } = await import('./lib/obsidian.js');
const { projectNotesBrief, projectNotesLog } = await import('./lib/projectnotes.js'); // the project's notes in Obsidian, as in the app
const { userRules, plainFacts, logEntry, replyGist, loggable } = await import('./public/projectnotes.js');
let cliTurnLogs = []; // this message's tool logs (a Stop hook can send the agent back for another run): the project log entry
const { estimateTokens, resultBudget, fitText, planCompaction, planOverflowCompaction, stepCrumbs, SUMMARY_PROMPT, summaryPrompt, isContextOverflowError, isTruncatedResponse, transcriptText, summaryBudget, digestText, cleanSummary, mergeSummary, usageFrom, speedMeter, addUsage, addModelUsage, usageLine, COMPACT_AT, COMPACT_TO, requestNeed, replyRoom, untilCompact, countdownText, tokensShort, compactWindow } = await import('./public/context.js');
const { discoverModes, modeFor, modeAllowsTool } = await import('./lib/modes.js'); // custom modes (.comedy/modes/*.md)
const { usageCostUsd, spendStatus, spendLine } = await import('./public/spendcap.js'); // per-chat / daily spend caps
// This run's tokens (every model call, helpers' included) and the rolling summary of what was compacted.
const cliUsage = { total: null, byModel: {} };
let cliSummary = '';
// Kept word for word at the compactions (public/chatnotes.js): the user's words, rules from tool results, the notes.
const cliKept = { asked: [], rules: [], notes: null, hash: '', files: [] };
// The picture and video shape picked with /ratio for this chat ('' = the AI picks one for each picture or video).
let cliRatio = '';
const CLI_SHAPED = new Set(['create_image', 'create_video', 'create_3d']);
let cliLastRouted = null;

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
    else if (a === '--attach' && next) (opts.attach ||= []).push(argv[++i]);
    else if ((a === '--dir' || a === '-C') && next) { const d = argv[++i]; opts.dir = /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(d) ? d : path.resolve(d); } // ssh/wsl/docker/devcontainer URLs keep their scheme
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
    else if (a === '--dry-run' || a === '--uninstall' || a === '--doctor') opts[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = true; // comedy setup-ide / ci-init
    else if (a === '--force') opts.force = true; // comedy ci-init
    else if (a === '--out' && next) opts.out = String(argv[++i]); // comedy ci-init
    else if (a === '--trace' && next) opts.trace = String(argv[++i]); // comedy run --trace <file.jsonl>: write the turn's reasoning trace
    else if (a === '--trigger' && next) opts.trigger = String(argv[++i]); // comedy ci-init
    else if (a === '--ablate') opts.ablate = true;
    else if (a === '--title' && next) opts.title = String(argv[++i]).slice(0, 120);
    else if (a === '--automation' && next) opts.automation = String(argv[++i]).slice(0, 80); // run by the server's scheduler
    // Permission rules for this run only (the "flag" scope, public/permrules.js): --allow "run_command(npm test)"
    else if (['--allow', '--ask', '--deny'].includes(a) && next) (opts.rules ||= []).push(`${a.slice(2)} ${argv[++i]}`);
    else if ((a === '--allowedTools' || a === '--allowed-tools') && next) (opts.rules ||= []).push(...String(argv[++i]).split(/[,\s]+/).filter(Boolean).map((t) => `allow ${t}`));
    else if ((a === '--disallowedTools' || a === '--disallowed-tools') && next) (opts.rules ||= []).push(...String(argv[++i]).split(/[,\s]+/).filter(Boolean).map((t) => `deny ${t}`));
    else if (a === '--fallback-model' && next) opts.fallback = String(argv[++i]).split(',').map((x) => x.trim()).filter(Boolean);
    else if (a === '--max-budget-usd' && next) opts.budget = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--archived') opts.archived = true; // comedy sessions --archived: the archived chats
    else if (a === '--all') opts.all = true; // comedy sessions --all: every chat, not only the newest 25
    else if (a === '--category' && next) opts.category = String(argv[++i]).toLowerCase(); // comedy memory add/list
    else if (a === '--project') opts.project = true; // comedy memory / comedy vault: scope to current project
    else if (a === '--json-schema' && next) opts.jsonSchema = String(argv[++i]);
    else if (a === '--advisor' && next) opts.advisor = String(argv[++i]);
    else if (a === '--fast') opts.fast = true;
    else if (a === '--bg' || a === '--background') opts.bg = true;
    else if (a === '--session-id' && next) opts.sessionId = String(argv[++i]);
    else if (a === '--fork-session') opts.fork = true;
    else if (a === '--from-pr' && next) opts.fromPr = String(argv[++i]);
    else if (a === '--input-format' && next) opts.inputFormat = String(argv[++i]).toLowerCase();
    else if (a === '--permission-prompt-tool' && next) opts.permTool = String(argv[++i]);
    else if (a === '--question-prompt-tool' && next) opts.questionTool = String(argv[++i]);
    else if (a === '--include-partial-messages') opts.partial = true;
    else if (a === '--include-hook-events') opts.hookEvents = true;
    else if (a === '--bare') opts.profile = 'bare';
    else if (a === '--safe-mode') opts.profile = 'safe';
    else if (a === '--restricted') opts.profile = 'restricted';
    else if (a === '--trust') opts.trust = 'trusted';
    else if (a.startsWith('--trust=')) opts.trust = a.slice('--trust='.length).toLowerCase() === 'session' ? 'session' : 'trusted';
    else if (a === '--sha256' && next) opts.sha256 = String(argv[++i]).trim();
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-v') opts.version = true;
    else if (a === '-') opts.stdin = true; // read the prompt from what is piped in
    else if (cmd === 'rewind' && ['--both', '--code', '--chat', '--code-only', '--chat-only', '--code-and-chat'].includes(a.toLowerCase())) opts.rewindMode = a.toLowerCase();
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

// Bidirectional ACP bridge (Step 27): when launched under `comedy acp` and the IDE offers
// `fs/read_text_file`, `fs/write_text_file`, or `terminal/*`, route those operations through the IDE.
const initAcpCaps = new Set(String(process.env.COMEDY_ACP_CAPS || '').split(',').map((x) => x.trim()).filter(Boolean));
const acpCaps = { fsRead: initAcpCaps.has('fs_read'), fsWrite: initAcpCaps.has('fs_write'), terminal: initAcpCaps.has('terminal') };
const acpPending = new Map();
let acpReqSeq = 0;
function acpHostCall(op, params, signal) {
  if (JSON_MODE !== 'stream-json') return Promise.reject(new Error('ACP bridge unavailable'));
  const id = `acp_${++acpReqSeq}_${Date.now().toString(36)}`;
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      if (!acpPending.has(id)) return;
      acpPending.delete(id);
      emit({ type: 'acp_cancel', id });
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    if (signal?.aborted) { reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); return; }
    signal?.addEventListener('abort', onAbort, { once: true });
    acpPending.set(id, {
      resolve: (v) => { signal?.removeEventListener('abort', onAbort); resolve(v); },
      reject: (e) => { signal?.removeEventListener('abort', onAbort); reject(e); },
    });
    emit({ type: 'acp_request', id, op, params });
  });
}
function acpToolFn(name) {
  if (JSON_MODE !== 'stream-json') return null;
  const isLocalWs = (ws) => !/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws || '').trim());
  const absOf = (ws, p) => srv.resolveIn(ws, p);
  if (name === 'read_file' && acpCaps.fsRead) {
    return async (args, ws, ctx) => {
      if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
      const file = absOf(ws, args?.path);
      const ext = path.extname(file).toLowerCase();
      if (['.pdf', '.docx', '.xlsx', '.pptx', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ipynb'].includes(ext)) return srv.tools.read_file(args, ws, ctx);
      try {
        const res = await acpHostCall('fs_read', { path: file, ...(args?.offset ? { line: Number(args.offset) } : {}), ...(args?.limit ? { limit: Number(args.limit) } : {}) }, ctx?.signal);
        const content = String(res?.content ?? '');
        srv.observe?.(ctx?.sessionId, file, content);
        const start = Math.max(1, Number(args?.offset) || 1);
        const lines = content.split(/\r?\n/);
        return lines.map((l, i) => `${String(start + i).padStart(5)}  ${l.length > 2000 ? `${l.slice(0, 2000)} …[line cut at 2000 characters]` : l}`).join('\n');
      } catch (e) {
        if (e?.name === 'AbortError') throw e;
        return srv.tools.read_file(args, ws, ctx);
      }
    };
  }
  if (name === 'write_file' && acpCaps.fsWrite) {
    return async (args, ws, ctx) => {
      if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
      const file = absOf(ws, args?.path);
      const content = String(args?.content ?? '');
      const existed = fs.existsSync(file);
      let before = '';
      if (existed) { try { before = fs.readFileSync(file, 'utf8'); } catch {} }
      if (existed) {
        const why = srv.changeProblem?.({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'write', existed, before, after: content });
        if (why) throw new Error(why);
      }
      await srv.beforeChange?.(ctx, file);
      await acpHostCall('fs_write', { path: file, content }, ctx?.signal);
      await srv.afterChange?.(ctx, file);
      srv.observe?.(ctx?.sessionId, file, content);
      if (!existed) srv.markCreated?.(ctx?.sessionId, file);
      return `${existed ? 'Overwrote' : 'Created'} ${file} via IDE (${Buffer.byteLength(content)} bytes, ${content.split(/\r?\n/).length} lines)`;
    };
  }
  if ((name === 'edit_file' || name === 'multi_edit') && acpCaps.fsRead && acpCaps.fsWrite) {
    return async (args, ws, ctx) => {
      if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
      const file = absOf(ws, args?.path);
      const rd = await acpHostCall('fs_read', { path: file }, ctx?.signal);
      const before = String(rd?.content ?? '');
      let next = before;
      let count = 0;
      let line = 1;
      if (name === 'edit_file') {
        const planned = srv.planEdit(before, args, path.basename(file));
        next = planned.next; count = planned.count; line = planned.line;
      } else {
        const edits = Array.isArray(args?.edits) ? args.edits : [];
        if (!edits.length) throw new Error('edits array is required');
        for (let i = 0; i < edits.length; i++) {
          const planned = srv.planEdit(next, edits[i] || {}, path.basename(file));
          next = planned.next; count += planned.count; line = planned.line;
        }
      }
      const why = srv.changeProblem?.({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'edit', existed: true, before, after: next });
      if (why) throw new Error(why);
      await srv.beforeChange?.(ctx, file);
      await acpHostCall('fs_write', { path: file, content: next }, ctx?.signal);
      await srv.afterChange?.(ctx, file);
      srv.observe?.(ctx?.sessionId, file, next);
      return `Edited ${file} via IDE: ${count} change${count === 1 ? '' : 's'} (around line ${line}).`;
    };
  }
  if (name === 'run_command' && acpCaps.terminal) {
    return async (args, ws, ctx) => {
      if (!isLocalWs(ws)) return srv.toolFor(name)(args, ws, ctx);
      const command = String(args?.command || '').trim();
      if (!command) throw new Error('command is required');
      const cwd = args?.cwd ? absOf(ws, args.cwd) : absOf(ws, '.');
      const timeout = Math.min(Math.max(Number(args?.timeout_seconds || args?.timeout) || 120, 1), 600) * 1000;
      const res = await acpHostCall('terminal_run', { command, cwd, timeout }, ctx?.signal);
      const out = String(res?.output || '').trim() || '(no output)';
      const code = res?.timedOut ? 'timeout' : (res?.exitCode ?? 0);
      return `${out}\n[exit code ${code}]`;
    };
  }
  return null;
}

function showHelp(opts = {}) {
  console.log(renderHelp(srv.APP_VERSION, { savedPrompts: srv.settings.skills || [], pluginCommands: srv.pluginCommands(), extensionCommands: cliExtCommands, mcpPrompts: cliMcpPrompts, cols: termWidth(), ...opts }));
}


function normalizePerm(p) {
  if (!p) return srv.settings.permissions?.toolApproval || srv.settings.permissionPreset || 'reads';
  return parsePerm(p) || 'reads';
}

const CLI_TOOL_DEFS = [
  { name: 'list_dir', description: 'List directory contents; depth 2-4 shows a tree. Generated folders (node_modules, dist, .git, caches, .gitignore) are marked, not opened', parameters: { type: 'object', properties: { path: { type: 'string' }, depth: { type: 'integer' } } } },
  { name: 'read_file', description: 'Read text file with line numbers', parameters: { type: 'object', properties: { path: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' } }, required: ['path'] } },
  { name: 'write_file', description: 'Create a NEW file (folders are made as needed). Change an existing file with edit_file: overwriting one is refused unless this session made it or the user asked for a rewrite.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  { name: 'edit_file', description: 'Change part of an existing file: old_string (copied exactly from read_file, without the line numbers; enough lines to match one place) and new_string, or start_line/end_line from your latest read_file and new_string. Small slips in spaces, indentation or quotes are forgiven when they still point to one place; not found shows the closest lines.', parameters: { type: 'object', properties: { path: { type: 'string' }, old_string: { type: 'string' }, new_string: { type: 'string' }, replace_all: { type: 'boolean' }, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, required: ['path', 'new_string'] } },
  { name: 'multi_edit', description: 'Several surgical edits to one file, in order; if one does not fit, nothing changes', parameters: { type: 'object', properties: { path: { type: 'string' }, edits: { type: 'array', items: { type: 'object', properties: { old_string: { type: 'string' }, new_string: { type: 'string' }, replace_all: { type: 'boolean' } }, required: ['old_string', 'new_string'] } } }, required: ['path', 'edits'] } },
  { name: 'apply_patch', description: 'Change several files with one patch (*** Begin Patch / *** Update File: path with @@ hunks / *** Add File / *** Delete File / *** End Patch, or a unified diff). Checked in full before anything is written.', parameters: { type: 'object', properties: { patch: { type: 'string' } }, required: ['patch'] } },
  { name: 'find_tool', description: 'Every tool you have, and loading one. With no query (or "all"): the complete list by group, built-in ones and those of REA, MCP servers, plugins and extensions; "all github" or "all <server>" gives one group with what each does. Use that when the user asks what you can do or which tools you have. With words for what you want to do ("apply a patch to several files", "run a server in the background", "make an installer") or exact names separated by commas: the matching tools are added for this session, and the result shows how to call them.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Leave out for the whole list' } } } },
  { name: 'find_guide', description: 'Load a step-by-step guide when your task needs one: its name or words for the task ("good ui", "installer", "big project", "git").', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'manage_mcp', description: 'MCP (Model Context Protocol) servers: list them (with their tools and state), add one (url alone is enough: the server\'s address, like "https://mcp.context7.com/mcp"; or command: the command line from the server\'s README, like "npx -y @modelcontextprotocol/server-memory". name is optional: derived from the url or package when missing. env/headers for its variables), connect (start or restart one; with a url for a server not added yet, it adds it; also allows a project .mcp.json server), or remove one. A server that signs in with OAuth opens the user\'s browser automatically and waits for the sign-in. The user approves before a server starts, and a download asks first. Its tools then work as mcp_<server>_<tool>.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'connect', 'remove'] }, name: { type: 'string', description: 'Short server name, like memory or github (optional: derived from the url or command)' }, command: { type: 'string', description: 'add: the command line that starts it' }, args: { type: 'array', items: { type: 'string' }, description: 'add: arguments, if not in command' }, url: { type: 'string', description: 'add or connect: the server\'s address (Streamable HTTP or SSE); alone it is enough' }, env: { type: 'object', description: 'add: variables, like {"API_KEY": "..."}; only values the user gave you' }, headers: { type: 'object', description: 'add: HTTP headers for a url server, like {"Authorization": "Bearer ..."}; only values the user gave you' } }, required: ['action'] } },
  // Built-in vision and EveryInk's picture tools (lib/vision/): image files in the terminal.
  { name: 'look_at_image', description: 'Built-in pixel-exact vision tool for image files (works both when you cannot see images AND for exact pixel measurements/zoom/diffs): measures dimensions, EXIF/PNG metadata, background, main subject, layout dividers, areas/shapes with text margins/centering, tables, OCR text with boxes & WCAG contrast, hex/RGB palette, colour map, ASCII art, and two-image visual/text diffs. Zoom with region, auto-zoom to text with find_text, sample exact colors with points, compare two files with compare.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'The image file' }, compare: { type: 'string', description: 'Optional second image file to pixel-diff and text-diff against path' }, region: { type: 'string', description: 'Zoom in: "x,y,width,height", "x 300-400, y 200-228", "0%,0%,50%,50%", or words like "top half", "top 20%", "bottom-right", "centre"' }, find_text: { type: 'string', description: 'Find matching OCR text and auto-zoom into its region' }, points: { type: 'string', description: 'Exact colors at points: "x,y; x,y"' }, show: { type: 'string', enum: ['summary', 'layout', 'ascii', 'outlines', 'colors', 'grid', 'text', 'diff', 'all'] } }, required: ['path'] } },
  { name: 'pick_color', description: 'Colour picker for image files: exact colours from the pixels, never guessed by eye. HEX and RGB by default (formats "all" adds HSL, HSV, HWB, CMYK, OKLCH, Lab, code formats and contrast); JPEG noise cleaned out (each point measured over the flat area around it). points "x,y; x,y" for the colour at each point, find_text for a text\'s colour and what it sits on, or neither for the picture\'s colour roles (background, surfaces, accents, text, gradients) with CSS variables.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'The image file' }, points: { type: 'string', description: '"x,y; x,y" in pixels' }, find_text: { type: 'string' }, region: { type: 'string', description: '"x,y,width,height", "top 20%"…' }, formats: { type: 'string', enum: ['main', 'all'] } }, required: ['path'] } },
  { name: 'read_image_text', description: 'Read the text in an image file (offline OCR with clean-up passes for small, pixel, handwritten and dark-mode text)', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'detect_palette', description: 'The color palette of an image file: main colors as hex codes with their share', parameters: { type: 'object', properties: { path: { type: 'string' }, count: { type: 'integer' }, method: { type: 'string', enum: ['auto', 'dominant', 'exact'] } }, required: ['path'] } },
  { name: 'run_e2e', description: "Run the project's end-to-end tests: plain-language specs in .comedy/tests/<name>.test.md, each step a line like - open /login, - type \"ada@example.com\" into \"Email\", - click \"Sign in\", - see \"Welcome\", - not see \"Error\", - url contains /home, - press Enter, - select \"Red\" in \"Colour\", - check \"I agree\", - wait for \"Done\", - screenshot, - js <expression that must be true>. Header lines: base: http://localhost:PORT, allow: hosts the page may reach (only this PC by default), viewport: 390x844; ## Name starts another test. They run in a headless Chrome or Edge with a throwaway profile; a failed step gives the reason and a screenshot. Start the dev server first (manage_task).", parameters: { type: 'object', properties: { spec: { type: 'string', description: 'One spec (its name, or its file); default: all' }, base: { type: 'string', description: 'Where relative addresses go, when the spec has no base:' }, headed: { type: 'boolean', description: 'Show the browser window' } } } },
  { name: 'run_code', description: "Code mode: JavaScript that does many steps in one go by calling tools; big results stay in the code and only what you console.log or return comes back to you. The app's tools: `await tools.read_file({ path })` (also list_dir, search_files, find_files, write_file, edit_file, multi_edit, apply_patch, run_command, lsp, web_search, web_fetch, look_at_image, github_prs…; they return text). Every MCP and REA tool: `await servers.<server>.<tool>(input)` (JSON answers come back as objects to filter). Find tools without loading them all: `await listServers()`, `await searchTools('spreadsheet', 'name' | 'description' | 'full')`, `await describeTool(name)`, or `await fs.ls('servers/<server>')` and `await fs.read('servers/<server>/<tool>.js')`. Keep files between runs in workspace/ (`fs.write`, `fs.read`, `fs.readJson`, `fs.ls`), small values with `store(key, value)` / `load(key)`, and reusable functions with `saveSkill(name, code, description)` then `const m = await importSkill(name)`. A call that needs the user's OK fails inside code (call that tool directly), but MCP tools the code names are asked once for the whole run. No file, network or program access except through these. The last expression (or what code with await returns) is the result; names stay between runs in this chat; reset: true starts fresh. private: true shows emails, phone and card numbers to you as tokens like [EMAIL_1] (pass a token to a tool as it is). workflow: run a saved workflow (.comedy/workflows/<name>.js) with input; workflow 'list' lists them.", parameters: { type: 'object', properties: { code: { type: 'string', description: 'JavaScript to run' }, workflow: { type: 'string', description: 'A saved workflow to run instead of code ("list" lists them)' }, input: { type: 'object', description: 'The workflow\'s input (it sees it as input)' }, timeout: { type: 'number', description: 'Seconds before it is stopped (default 60, at most 300)' }, private: { type: 'boolean', description: 'Hide personal data (emails, phone and card numbers) from you as tokens' }, reset: { type: 'boolean', description: 'Forget the variables of earlier runs' } } } },
  { name: 'lsp', description: "Code intelligence from a language server (TypeScript/JavaScript, Python, Rust, Go, C/C++, C#, Java, HTML, CSS, JSON, and any set up in Settings, when its server is on this PC): action diagnostics (the file's errors and warnings), definition (where a name is defined), references (every place it is used), hover (its type and docs), symbols (a file's outline, or query for a project-wide search), rename_preview (every place a rename would change; you then make the edits). Point at the name with symbol, or with line and column.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['diagnostics', 'definition', 'references', 'hover', 'symbols', 'rename_preview'] }, path: { type: 'string', description: 'The file' }, symbol: { type: 'string', description: 'The name to look up (its first place in the file)' }, line: { type: 'number' }, column: { type: 'number' }, query: { type: 'string', description: 'symbols without path: search the project' }, new_name: { type: 'string', description: 'rename_preview: the new name' } }, required: ['action'] } },
  { name: 'find_files', ...{ description: 'Find files by name: a name, a part of one, or a pattern (*.test.js, src/**/*.ts, {a,b}.json), newest first, with size and date. Use it instead of listing folders one by one or running dir/find. Skips generated folders and says which.', parameters: { type: 'object', properties: { pattern: { type: 'string', description: 'A file name, part of one, or a pattern' }, path: { type: 'string', description: 'Folder to look in, default "."' }, type: { type: 'string', enum: ['file', 'folder', 'any'], description: 'Default file' }, sort: { type: 'string', enum: ['newest', 'name', 'size'] }, limit: { type: 'integer', description: 'Default 100' }, offset: { type: 'integer', description: 'Skip this many (the next page)' } }, required: ['pattern'] } } },
  { name: 'search_files', ...{ description: 'Search inside files (regex, like grep), recursively. Returns path:line: text. context shows the lines around each hit; output "files" gives only the file names, "count" the hits per file. Skips generated folders, lockfiles, minified, binary and very large files, and says what it left out and how to go on. To find files by name use find_files. mode "ast": a code-shaped pattern ($NAME for one node, $$$ for any number), like console.log($$$) or function $F($$$) { $$$ }, matched structurally (lang: js, ts, py, go, rust…).', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string', description: 'Folder or file to search, default "."' }, glob: { type: 'string', description: 'Only these files: *.js, or several like "*.js, !*.test.js"' }, context: { type: 'integer', description: 'Lines to show before and after each hit (0-20)' }, case_sensitive: { type: 'boolean', description: 'Exact capital letters (default false)' }, output: { type: 'string', enum: ['lines', 'files', 'count'], description: 'Default lines' }, multiline: { type: 'boolean', description: 'The pattern may go over several lines' }, limit: { type: 'integer', description: 'Hits to show (default 200)' }, offset: { type: 'integer', description: 'Skip this many hits (the next page)' }, mode: { type: 'string', enum: ['regex', 'ast'], description: 'regex (default) or ast (structural)' }, lang: { type: 'string', description: 'ast mode: the language of the pattern' } }, required: ['pattern'] } } },
  { name: 'repo_map', description: 'A map of a project you have not seen: its most-used source files with the functions, classes and types each defines and their line numbers. focus: words of the task; path: one subfolder', parameters: { type: 'object', properties: { path: { type: 'string' }, focus: { type: 'string' }, budget: { type: 'integer' } } } },
  { name: 'batch_tools', description: 'Run read-only tools in parallel', parameters: { type: 'object', properties: { calls: { type: 'array', items: { type: 'object' } } }, required: ['calls'] } },
  { name: 'schedule_task', description: 'Schedule an automation: a prompt Comedy Harness runs by itself, in a fresh chat with no one watching (anything that needs approval is answered no).', parameters: { type: 'object', properties: { name: { type: 'string' }, prompt: { type: 'string' }, every: { type: 'string', description: 'Minutes (15, 30, 60, 360), daily, once, or cron' }, time: { type: 'string', description: 'HH:MM when every=daily' }, cron: { type: 'string', description: 'every=cron: 5 fields, minute hour day month weekday, like "0 9 * * MON-FRI"' }, at: { type: 'string', description: 'every=once: the date and time, like 2026-12-01T09:00' } }, required: ['name', 'prompt'] } },
  { name: 'run_command', description: 'Run a shell command in the working folder (PowerShell on Windows unless shell says otherwise)', parameters: { type: 'object', properties: { command: { type: 'string' }, timeout_seconds: { type: 'integer', description: 'Default 120, max 600' }, shell: { type: 'string', enum: ['powershell', 'bash', 'cmd', 'wsl'], description: 'Leave out for the default. bash = Git Bash, wsl = Linux (when installed)' } }, required: ['command'] } },
  { name: 'find_images', description: 'Find real pictures on the web that match a description (a photo, a meme, what something looks like). A terminal cannot show them: you get their titles and the pages they are on, to give the user as links.', parameters: FIND_IMAGES_PARAMS },
  { name: 'web_search', description: 'Search web via DuckDuckGo/Wikipedia (when they find nothing, Bing/DuckDuckGo/Brave in the built-in browser). type images searches pictures (references: how something looks, a design or UI style) and returns their addresses plus a picture of the results.', parameters: { type: 'object', properties: { query: { type: 'string' }, type: { type: 'string', enum: ['web', 'images'] } }, required: ['query'] } },
  { name: 'web_fetch', description: 'Fetch URL as Markdown and links', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } },
  { name: 'web_interact', description: 'Built-in browser: snapshot reads the page with element refs ([ref=e1]); click/type/select/check/press act by ref and return a fresh snapshot. navigate/open/tabs/focus/close, back/forward/reload, wait, screenshot, zoom (region [x0, y0, x1, y1] up close), drag (ref or x/y to to_ref or to_x/to_y), resize (preset mobile/tablet/desktop, or width/height), extract, evaluate, console, network, dialog. Legacy target ("[3]", CSS selector, visible text) still works. Never bypass CAPTCHAs or type passwords the user did not give. ' + searchRule(srv.settings.browserSearch), parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'focus', 'close', 'navigate', 'back', 'forward', 'reload', 'snapshot', 'find', 'click', 'hover', 'type', 'fill', 'press', 'select', 'check', 'scroll', 'drag', 'wait', 'screenshot', 'zoom', 'resize', 'extract', 'links', 'console', 'network', 'evaluate', 'dialog'] }, region: { type: 'array', items: { type: 'number' } }, to_ref: { type: 'string' }, to_x: { type: 'number' }, to_y: { type: 'number' }, preset: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' }, url: { type: 'string' }, tab: { type: 'string' }, ref: { type: 'string' }, target: { type: 'string' }, text: { type: 'string' }, value: { type: 'string' }, submit: { type: 'boolean' }, key: { type: 'string' }, direction: { type: 'string' }, amount: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, query: { type: 'string' }, selector: { type: 'string' }, ms: { type: 'number' }, timeout_ms: { type: 'number' }, full: { type: 'boolean' }, js: { type: 'string' }, accept: { type: 'boolean' }, checked: { type: 'boolean' }, label: { type: 'string' } }, required: ['action'] } },
  { name: 'user_browser', description: "Use the user's own browser (Chrome, Edge, Brave or Vivaldi with the Comedy Harness Bridge extension), where they are signed in. The user is asked before every call. action: tabs (list open tabs), open (url in a new tab), navigate (tab to url), back, read (a tab's text and its numbered elements), click (index from read, or selector, or target_text), type (text into index/selector/target_text; submit: true sends the form), scroll (amount in pixels), screenshot (for a model that can see images), eval (JavaScript in the page; returns its value), close. tab: the tab id (default: the active tab). It never types into password fields: the user signs in.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'navigate', 'back', 'read', 'click', 'type', 'scroll', 'screenshot', 'eval', 'close'] }, tab: { type: 'number', description: 'Tab id from tabs or open (default: the active tab)' }, url: { type: 'string' }, index: { type: 'number', description: 'Element number from read' }, selector: { type: 'string', description: 'CSS selector' }, target_text: { type: 'string', description: 'Visible text of the element' }, text: { type: 'string', description: 'What to type' }, submit: { type: 'boolean' }, amount: { type: 'number' }, code: { type: 'string', description: 'JavaScript for eval' }, max: { type: 'number', description: 'Most characters of text for read (default 12000)' } }, required: ['action'] } },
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
  { name: 'create_artifact', description: 'Save an artifact in .comedy/artifacts (the app shows it in its Artifacts pane). type: markdown (a report), html (an interactive page), mermaid (a diagram), chart (content is a Chart.js config in JSON: { "type": "bar", "data": { "labels": [...], "datasets": [{ "label": "...", "data": [...] }] } }), table (CSV with a header line, or JSON rows), slides (Markdown, one slide per part between lines with only ---). The same title again saves a new version.', parameters: { type: 'object', properties: { title: { type: 'string' }, type: { type: 'string', enum: ['markdown', 'html', 'mermaid', 'chart', 'table', 'slides'] }, content: { type: 'string' }, summary: { type: 'string' }, placement: { type: 'string', enum: ['pane', 'inline'], description: 'inline: a small widget shown in the app\'s chat (html, chart, table, mermaid; at most 450 px tall)' } }, required: ['title', 'content'] } },
  { name: 'create_skill', description: 'Save a reusable guide (SKILL.md): in the project (.agents/skills, the default) or for every project of this user (scope user).', parameters: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' }, content: { type: 'string' }, scope: { type: 'string', enum: ['workspace', 'user'] } }, required: ['name', 'content'] } },
  { name: 'todo_write', ...TODO_TOOL },
  { name: 'ask_user', description: ASK_USER_DESCRIPTION, parameters: ASK_USER_PARAMS },
  { name: 'wrap_up', description: WRAP_UP_DESCRIPTION, parameters: WRAP_UP_PARAMS },
  { name: 'mark_chapter', description: MARK_CHAPTER_DESCRIPTION, parameters: MARK_CHAPTER_PARAMS },
  { name: 'monitor', ...{ description: 'Wait until something happens instead of checking by hand: a command\'s output, a file\'s content, or a background task\'s log (task_id) matching "until" (a regular expression). Checks every interval_seconds, for at most timeout_seconds (600).', parameters: { type: 'object', properties: { until: { type: 'string', description: 'A regular expression for what to wait for' }, command: { type: 'string' }, path: { type: 'string' }, task_id: { type: 'string' }, timeout_seconds: { type: 'integer' }, interval_seconds: { type: 'integer' } }, required: ['until'] } } },
  { name: 'schedule_wakeup', ...{ description: 'Continue this chat later by yourself (a build that takes an hour, a deploy to check tomorrow): Comedy Harness runs your note as the next message at that time, in this chat, with no one watching (anything that needs approval is answered no).', parameters: { type: 'object', properties: { minutes: { type: 'integer', description: 'How long from now (1 to 10080)' }, note: { type: 'string', description: 'What to do then, as a message to yourself' } }, required: ['minutes', 'note'] } } },
  { name: 'memory_list', description: 'List the long-term memories this chat sees (for every project, and this project\'s own), with their ids.', parameters: { type: 'object', properties: { scope: { type: 'string', enum: ['all', 'global', 'project'] } } } },
  { name: 'memory_read', description: 'Read one long-term memory by id, with when and by whom it was saved.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'memory_write', description: 'Save a long-term memory, or rewrite one (give its id). One short sentence: a lasting fact, preference or rule about the user or this project.', parameters: { type: 'object', properties: { text: { type: 'string' }, id: { type: 'string' }, category: { type: 'string', enum: ['preference', 'fact', 'project', 'rule', 'note'] }, scope: { type: 'string', enum: ['global', 'project'] } }, required: ['text'] } },
  { name: 'memory_forget', description: 'Delete one long-term memory by id (when it is wrong or out of date).', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'remember', description: REMEMBER_TOOL_DESCRIPTION, parameters: { type: 'object', properties: { text: { type: 'string', description: 'One short sentence' }, category: { type: 'string', enum: ['preference', 'fact', 'project', 'rule', 'note'] } }, required: ['text'] } },
  { name: 'search_chats', description: SEARCH_CHATS_DESCRIPTION, parameters: { type: 'object', properties: { query: { type: 'string', description: 'Key words of what the user is referring to' }, queries: { type: 'array', items: { type: 'string' }, description: '2-4 wordings of the same thing, also in the user\'s other languages' }, project: { type: 'string', description: 'Only this project (its folder or name)' }, tag: { type: 'string', description: 'Only chats with this tag' }, archived: { type: 'boolean', description: 'true: only archived chats; false: only chats not archived' }, from: { type: 'string', description: 'Only chats from this date (YYYY-MM-DD)' }, to: { type: 'string', description: 'Only chats up to this date (YYYY-MM-DD)' } }, required: ['query'] } },
  { name: 'read_chat', description: READ_CHAT_DESCRIPTION, parameters: { type: 'object', properties: { chat: { type: 'string', description: 'Chat id from search_chats' }, at: { type: 'integer', description: 'Message number to read around (from search_chats)' }, before: { type: 'integer', description: 'Messages before it (default 3)' }, after: { type: 'integer', description: 'Messages after it (default 6)' }, offset: { type: 'integer', description: 'Without at: first message number (default 1)' }, limit: { type: 'integer', description: 'Without at: how many messages (default 20)' } }, required: ['chat'] } },
  { name: 'read_chat_notes', description: READ_NOTES_DESCRIPTION, parameters: { type: 'object', properties: { chat: { type: 'string', description: 'A chat id from search_chats or from this tool\'s list: read that chat\'s notes in full.' }, query: { type: 'string', description: 'Without chat: words to find the right chats (the same project comes first).' } } } },
  { name: 'delegate_task', description: 'Hand a self-contained sub-task to a helper agent with its own fresh context. Give it complete instructions in the task text. agent: one of the project\'s custom helper agents, when one fits. isolation "worktree": the helper works in its own Git copy of the project (on a branch); its changes come back as a branch to merge.', parameters: { type: 'object', properties: { task: { type: 'string', description: 'Complete instructions for the helper' }, agent: { type: 'string', description: 'Optional: the name of a custom helper agent' }, isolation: { type: 'string', enum: ['none', 'worktree'] }, background: { type: 'boolean', description: 'true: you go on while it works; its report comes back as a note when it is done' } }, required: ['task'] } },
  { name: 'enter_worktree', description: 'Move this chat into its own Git worktree of the project (a separate copy on a new branch, from the last commit), to try a change without touching the working folder. Leave it with exit_worktree.', parameters: { type: 'object', properties: { label: { type: 'string', description: 'A short name for the branch' }, symlinkDirectories: { type: 'array', items: { type: 'string' }, description: 'Folders to link from the project instead of copying, like node_modules' }, sparsePaths: { type: 'array', items: { type: 'string' }, description: 'Only check out these paths (big repositories)' } } } },
  { name: 'exit_worktree', description: 'Leave the worktree entered with enter_worktree: its changes are committed on its branch (named in the result, to merge or delete), and the chat goes back to the project folder.', parameters: { type: 'object', properties: { message: { type: 'string', description: 'The commit message' }, discard: { type: 'boolean', description: 'true: throw the changes away instead' } } } },
  // Dice, coin, the exact calculator and Office files (lib/studio.js), and Obsidian notes (lib/obsidian.js). (The chess
  // board is the app's: a terminal has no board to play on.)
  ...Object.entries(studioToolDefs({})).filter(([n]) => !['look_at_image', 'pick_color', 'read_image_text', 'detect_palette', 'start_chess'].includes(n)).map(([name, d]) => ({ name, description: d.description, parameters: d.parameters })),
  ...Object.entries(NOTE_TOOL_DEFS).map(([name, d]) => ({ name, description: d.description, parameters: d.parameters })),
  // Looking closer at an attached sound (the hidden hearing plugin, public/plugins/hearing.js).
  { name: 'listen_to_sound', description: LISTEN_TOOL_DEF.function.description, parameters: LISTEN_TOOL_DEF.function.parameters },
  // A picture from earlier in the chat again (public/lookback.js): here as built-in vision's report of it.
  { name: VIEW_IMAGE_TOOL, description: VIEW_IMAGE_DESCRIPTION, parameters: VIEW_IMAGE_PARAMS },
  // Built-in GitHub, Environment, Preview Dev-Server, Desktop Utility & MCP Resource tools (public/extra-tools.js).
  ...EXTRA_TOOL_DEFS,
];

const CLI_READ_ONLY = new Set(['lsp', 'repo_map', 'list_dir', 'read_file', 'search_files', 'find_files', 'batch_tools', 'web_search', 'find_images', 'web_fetch', 'use_skill', 'find_guide', 'find_tool', 'look_at_image', 'pick_color', 'read_image_text', 'detect_palette', 'listen_to_sound', VIEW_IMAGE_TOOL, 'search_chats', 'read_chat', 'todo_write', 'ask_user', 'sleep_timer', ...STUDIO_READ, ...NOTE_READ, ...EXTRA_PLAN_TOOLS, 'read_chat_notes']);
// What only touches Comedy Harness itself (the task list, a question, a memory): never asked about.
// (The video tools are not offered here; a call by name, from a chat begun in the app, is answered that they need the app.)
const CLI_HARNESS = new Set(['start_session', 'wrap_up', 'mark_chapter', 'hand_off_task', 'listen_to_sound', VIEW_IMAGE_TOOL, 'todo_write', 'ask_user', 'remember', 'search_chats', 'read_chat', 'delegate_task', 'schedule_task', 'memory_list', 'memory_read', 'memory_write', 'memory_forget', 'schedule_wakeup', 'cron_create', 'cron_list', 'cron_delete', 'read_chat_notes', 'list_agents', 'enter_plan_mode', 'exit_plan_mode', ...VIDEO_TOOLS]);
const CLI_PARALLEL = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'repo_map', 'batch_tools', 'web_search', 'find_images', 'web_fetch', 'find_guide']); // may start together (they only read)
// The everyday tools; the rest load when called by name or found with find_tool, and stay loaded for this run (the
// same partial catalog as the app, see toolsFor in app.js).
const CLI_CORE = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'run_command', 'run_e2e', 'find_tool', 'find_guide', 'web_search', 'web_fetch', 'calculate', 'todo_write', 'ask_user', 'delegate_task']);
const CLI_HINTS = { wrap_up: 'the next-step box: a recap, and a question with one or two answers', mark_chapter: 'a divider when the work moves to a new phase', computer: "use the user's computer (Windows, macOS, Linux): screenshot, click, type, keys, windows, zoom, measure", screen_capture: 'see the screen: one screenshot (asks every time)', create_image: 'picture, logo, .svg file or .ico app icon from SVG or HTML, or change a part of one', create_sound: 'sound effect, alarm, music or a spoken line (.wav), or a sound module for an app', create_video: 'animation or video (mp4, webm, gif) with a soundtrack', create_3d: '3D with Three.js: a 3D picture or video, or a model file (.glb, .stl, .obj)',
  look_at_image: 'see or measure an image file: built-in vision, zoom, points, diff', pick_color: 'exact colors in an image file (HEX, RGB, cleaned of compression)', listen_to_sound: 'look closer at an attached sound: a part, a band, or two compared', view_chat_image: 'a picture from earlier in this chat again (Image 3, Shot 2)', read_image_text: 'text in an image', detect_palette: 'colors of an image', multi_edit: 'many edits, one file', apply_patch: 'patch several files', batch_tools: 'parallel reads', web_interact: 'click and fill web pages', user_browser: "the user's own signed-in browser (tabs, read, click, type)", package_app: 'update.bat + installer', manage_mcp: 'add or connect MCP servers',
  manage_task: 'background processes', enter_worktree: 'try changes in a separate Git copy of the project', exit_worktree: 'leave the Git copy: its changes go on a branch', notebook_edit: 'Jupyter notebook cells', lsp: 'errors, definitions, references, renames', run_code: 'many steps in one go (JavaScript), workflows', create_artifact: 'HTML page, diagram or report', create_skill: 'save a guide', remember: 'save a memory', search_chats: 'earlier chats', read_chat: 'read an earlier chat around a search_chats hit', read_chat_notes: 'notes other chats kept (goal, decisions, state)',
  github_prs: 'GitHub pull requests (list, view, create, merge, auto-merge, review, inline comments)', github_issues: 'GitHub issues (list, view, create, comment)', github_checks: 'GitHub CI checks, Actions runs, failed job logs, rerun', github_watch_pr: 'watch a PR with auto-fix CI and auto-archive', github_repos: 'list, search, or clone GitHub repos', rename_branch: 'name the branch the harness made, in the repo\'s style, before a pull request',
  manage_environment: 'Local/Worktree/SSH/WSL environments, env vars, setup scripts', test_copy: 'throwaway copy of the project to test risky things in', preview_start: 'start dev server from launch.json', preview_stop: 'stop dev server', preview_list: 'list dev servers & configs', preview_logs: 'dev server logs', preview_inspect: 'inspect DOM element & CSS styles', preview_resize: 'emulate mobile/tablet/desktop viewport', preview_snapshot: 'accessibility snapshot', preview_screenshot: 'browser screenshot', preview_console_logs: 'browser console', preview_network: 'browser network', preview_click: 'click in preview', preview_fill: 'fill preview form', preview_eval: 'run JS in preview',
  read_clipboard: 'read clipboard', write_clipboard: 'copy to clipboard', list_windows: 'list open windows', open_application: 'open an app by name (one already open comes to the front), a file or a URL', present_files: 'show clickable files to user', push_notification: 'desktop notification', mcp_resources: 'list/read MCP server resources',
  cron_create: 'recurring session loop (/loop)', cron_list: 'list active session loops', cron_delete: 'stop a session loop',
  roll_dice: 'dice', flip_coin: 'coin', calculate: 'exact math', undo_changes: 'undo or redo what this chat changed (put files back)', create_presentation: 'PowerPoint', create_document: 'Word', create_spreadsheet: 'Excel', note_create: 'Obsidian note', note_append: 'add to a note', note_read: 'read a note', note_search: 'search the vault', note_folders: 'vault folders', note_link: 'link notes',
  sleep_timer: 'wait for a task or a timer; wakes on finish, match, or the user', list_agents: 'list running helpers & background agents', enter_plan_mode: 'switch to read-only Plan mode', exit_plan_mode: 'submit plan & leave Plan mode' };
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
      CLI_MCP.set(d.name, { server: d.server, label: d.label, tool: d.tool, readOnly: d.readOnly, prefix: `mcp_${r.servers.find((x) => x.name === d.server)?.slug || ''}` });
    }
    cliMcpServers = r.servers;
    // A server set up with alwaysLoad (CodeGraph in an indexed project) has its tools loaded from the start.
    for (const x of r.servers) if (x.alwaysLoad) for (const d of x.toolDefs || []) cliActivate(d.name);
    return r.servers;
  } catch { return []; }
}
// MCP servers' prompts as "/" commands (/mcp__<server>__<prompt>), as in the app's "/" menu: listed once the servers
// are loaded (for Tab, /help and "did you mean"), and read again when one is used. lib/mcpservers.js is the module
// server.js set up (the same instance), so it knows this folder's trusted servers.
let cliMcpPrompts = [];
async function loadCliMcpPrompts(workspace) {
  try { cliMcpPrompts = (await (await import('./lib/mcpservers.js')).mcpPrompts(srv.settings, workspace)).map((p) => ({ ...p, c: mcpPromptCmd(p), d: p.description || `From MCP server ${p.server}` })); } catch { cliMcpPrompts = []; }
  return cliMcpPrompts;
}
const cliMcpSummary = () => cliMcpServers.filter((x) => (x.toolDefs || []).length).map((x) => ({ name: x.label || x.name, tools: x.toolDefs.length, prefix: `mcp_${x.slug}_*` }));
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
// Server extensions (Step 31, lib/extensions.js): their registered tools join CLI_TOOL_DEFS and go through serverApproval (ask unless Turbo).
const CLI_EXT_TOOLS = new Map(); // tool name -> { extension, readOnly }
let cliExtCommands = []; // cached extension slash commands for Tab completion and /help
const cliSteerQueue = []; // mid-turn steering messages injected via stream-json control:steer, or /steer and /inject while a turn runs
const cliInjected = []; // /inject while nothing runs: context in front of the next message (public/steering.js)
const cliUnread = []; // messages sent while a turn ran that it ended without reading: the next message, sent by itself
let cliSaid = []; // what the user wrote while this turn worked, once the AI has read it: pinned with the task (cliView)
const cliTasks = []; // the background tasks as the last manage_task/run_command result listed them: sleep_timer joins the everyday tools while one runs here
const cliHelpers = []; // helper agents started in this chat (delegate_task, foreground and background): listed by list_agents
const cliBgDone = []; // finished background helpers waiting to be delivered as a note to the model on the next step/turn
async function waitCliHelpers() {
  for (;;) {
    const pending = cliHelpers.filter((h) => h.status === 'running' && h.promise).map((h) => h.promise);
    if (!pending.length) break;
    await Promise.allSettled(pending);
  }
}
async function loadCliExtensions(workspace) {
  try {
    for (let i = CLI_TOOL_DEFS.length - 1; i >= 0; i--) if (CLI_EXT_TOOLS.has(CLI_TOOL_DEFS[i].name)) CLI_TOOL_DEFS.splice(i, 1);
    CLI_EXT_TOOLS.clear();
    const extTools = await srv.extensions.getTools(workspace);
    for (const t of extTools) {
      if (CLI_TOOL_DEFS.some((x) => x.name === t.name)) continue;
      CLI_TOOL_DEFS.push({ name: t.name, description: t.description, parameters: t.parameters });
      CLI_EXT_TOOLS.set(t.name, { extension: t.extension, readOnly: !!t.readOnly });
    }
    cliExtCommands = await srv.extensions.getCommands(workspace).catch(() => []);
    return extTools.length;
  } catch { cliExtCommands = []; return 0; }
}
// The tools each mode may use: chat only reads the web; plan reads (and REA's look-only tools); the agent modes get all.
const cliHasVault = (ws) => !!(srv.settings.obsidianVault || (srv.settings.projects || []).some((p) => p.vault && ws && path.resolve(ws).toLowerCase().startsWith(path.resolve(p.path).toLowerCase())));
// --bare / --safe-mode / --restricted (set once at start).
let CLI_PROFILE = '';
// --permission-prompt-tool: approvals go to that tool (or to stdio), so the terminal draws no approval box of its own. Set
// in main() like CLI_PROFILE: the turn loop has no opts of its own, and reading opts there threw for every approval box.
let PERM_TOOL = '';
const RESTRICTED_OFF = new Set(['run_command', 'manage_task', 'package_app', 'web_fetch', 'web_interact', 'web_search', 'find_images', 'delegate_task', 'manage_mcp', 'schedule_task', 'lsp']);
const profileTools = (list) => (CLI_PROFILE === 'restricted' ? list.filter((t) => !RESTRICTED_OFF.has(t.name) && !t.name.startsWith('rea_') && !t.name.startsWith('mcp_'))
  : CLI_PROFILE ? list.filter((t) => !t.name.startsWith('mcp_') && t.name !== 'manage_mcp') : list);
// Your hooks, unless a profile turns them off.
let CLI_HOOK_EVENTS = false; // --include-hook-events
// Through the server runtime's session runner (lib/runtime/session-runner.js), like the app's: recorded with the turn
// and announced as hook.fired, whichever surface fired it.
const cliHooks = async (...a) => {
  if (CLI_PROFILE) return { decision: '', reason: '', context: [], ran: 0, errors: [] };
  const [event, input = {}, ws = '', skills = cliHookCtx.skills || []] = a;
  const r = await srv.runtimeRunner.fireHook({ event, sessionId: String(input?.session_id || ''), payload: input, workspace: ws || '', skills, source: process.env.COMEDY_ENGINE_SESSION ? 'engine' : 'cli' }).catch((e) => ({ decision: '', reason: '', context: [], ran: 0, errors: [e.message] }));
  if (CLI_HOOK_EVENTS && r?.ran) emit({ type: 'hook', event: a[0], decision: r.decision || '', reason: r.reason || '', notes: r.context?.length || 0, errors: r.errors || [] });
  return r;
};
// The chat and folder of the turn running now, for the hooks fired outside it (compaction, an MCP server's question,
// a notification): the same events, with the same fields, as the app fires (public/app.js runHooksFor).
let cliHookCtx = { sessionId: 'cli', workspace: '', skills: [] };
const cliHookBg = (event, input = {}) => cliHooks(event, { session_id: cliHookCtx.sessionId, ...input }, cliHookCtx.workspace).catch(() => null);
const cliModeTools = (mode, ws, { helper = false, rec = null } = {}) => {
  const custom = modeFor(ws, mode); // a custom mode's tools allow-list (lib/modes.js); built-in modes: null
  const usable = profileTools(CLI_TOOL_DEFS).filter((t) => (!t.name.startsWith('note_') || cliHasVault(ws)) && (t.name !== 'screen_capture' || srv.screenCaptureOk()) && (t.name !== 'user_browser' || srv.settings.userBrowser || bridgeInfo({ data: srv.DATA }).setup) && !(helper && t.name === 'delegate_task') && (cliWebOn() || !['web_search', 'web_fetch', 'web_interact', 'find_images'].includes(t.name)) && (!custom || modeAllowsTool(custom, t.name)));
  if (mode === 'chat') {
    const msgs = rec?.session?.messages || [];
    const hasImages = msgs.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.kind === 'image'));
    const hasSounds = msgs.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.hearing && (a.kind === 'audio' || a.kind === 'video')));
    const hasPictures = hasImages || chatPictures(msgs, numberImages(msgs)).length > 0;
    // Shared with the app (public/toolparity.js chatModeTools), minus APP_ONLY tools the terminal truly can't run
    // (start_chess needs the app's chess board; inspect_frame / scrub_clip / diff_frames need the app's video player).
    const chatSet = new Set(chatModeTools({ web: cliWebOn(), hasImages, hasSounds, hasPictures, screen: srv.screenCaptureOk(), terminal: true }));
    return usable.filter((t) => chatSet.has(t.name));
  }
  return mode === 'plan' ? usable.filter((t) => CLI_READ_ONLY.has(t.name) || t.name === 'web_interact' || (t.name.startsWith('rea_') && !CLI_REA_RISKY.has(t.name)) || CLI_MCP.get(t.name)?.readOnly || CLI_EXT_TOOLS.get(t.name)?.readOnly)
    : usable;
};
const CLI_REA_NOTE = '[REA means Reverse Engineer Anything: the reverse-engineering toolkit built into Comedy Harness (its tools are rea_*, found with find_tool, and its guide is reverse-engineer-anything).]';
function cliFindTool(query, allowed, lean = false) {
  const q = String(query || '').trim();
  const has = (n) => allowed.some((t) => t.name === n);
  // With no words, or "all …": the whole list (public/toollist.js), or one group of it.
  const plugin = (name) => cliMcpServers.find((x) => x.name === name)?.plugin || '';
  const items = allowed.map((t) => { const m = CLI_MCP.get(t.name); const x = CLI_EXT_TOOLS.get(t.name); return { name: t.name, description: t.description, hint: CLI_HINTS[t.name] || '', loaded: CLI_CORE.has(t.name) || cliActive.has(t.name), source: t.name.startsWith('rea_') ? { kind: 'rea' } : m ? { kind: 'mcp', name: m.server, plugin: plugin(m.server) } : x ? { kind: 'extension', name: x.extension } : undefined }; });
  const ask = listAsked(q);
  if (ask !== null) {
    const off = ask ? [] : CLI_TOOL_DEFS.filter((t) => !has(t.name) && !t.name.startsWith('rea_') && !CLI_MCP.has(t.name) && !CLI_EXT_TOOLS.has(t.name)).map((t) => ({ name: t.name, why: t.name.startsWith('note_') && !cliHasVault(cliHookCtx.workspace) ? 'no Obsidian vault is connected' : ['web_search', 'web_fetch', 'web_interact', 'find_images'].includes(t.name) && !cliWebOn() ? 'web search is off in Settings' : t.name === 'user_browser' && !srv.settings.userBrowser && !bridgeInfo({ data: srv.DATA }).setup ? 'your browser is not set up (comedy browser setup)' : 'not in this mode' }));
    const list = toolListing({ tools: items, off, servers: cliMcpServers.filter((x) => !(x.toolDefs || []).length).map((x) => ({ name: x.name, plugin: x.plugin, state: x.state, error: x.error })), lean, ask });
    if (list) return list;
  }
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
  return picks.map((n) => { const t = allowed.find((x) => x.name === n); return `${n} (loaded): ${t.description}\n  Call it with: ${n}({${Object.keys(t.parameters?.properties || {}).join(', ')}})`; }).join('\n\n') + moreLike(picks, items);
}

// "provider:name" (or a bare local model name such as qwen2.5-coder:7b) as a model, or null. A model server on this
// PC is a provider too, by the id `comedy models` lists (local-<name>, llamacpp, lmstudio, vllm…).
function modelFromRef(ref) {
  const r = String(ref || '').trim();
  if (!r) return null;
  const idx = r.indexOf(':');
  const prov = idx > 0 ? r.slice(0, idx) : '';
  if (prov === 'router') return { provider: 'router', name: r.slice(idx + 1) || 'auto', virtual: true };
  if (prov === 'ollama' || prov === 'virtual' || srv.PROVIDER_MAP[prov] || srv.extensions.getProviderSync(prov) || isLocalProvider(prov)) return r.slice(idx + 1) ? { provider: prov, name: r.slice(idx + 1) } : null;
  return { provider: 'ollama', name: r };
}
let cliCandidateCache = null;
async function cliPhysicalCandidates(force = false) {
  if (cliCandidateCache && !force && Date.now() - cliCandidateCache.at < 30000) return cliCandidateCache.list;
  const list = [];
  try {
    const r = await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (r.ok) {
      const j = await r.json();
      for (const x of j.models || []) {
        if (!x?.name) continue;
        list.push({ provider: 'ollama', name: x.name, ctx: x.details?.context_length || 32768, caps: x.capabilities || ['completion', 'tools'] });
      }
    }
  } catch { /* ollama offline */ }
  for (const [id, p] of Object.entries(srv.PROVIDER_MAP)) {
    const hasKey = !!(srv.settings.apiKeys?.[id] || (p.keyOptional && srv.settings.providerUrls?.[id]));
    if (!hasKey) continue;
    const seen = new Set();
    for (const extraId of srv.settings.extraModels?.[id] || []) {
      if (!extraId || seen.has(extraId)) continue;
      seen.add(extraId);
      list.push({ provider: id, name: extraId, wire: p.wire, ctx: 128000, caps: ['completion', 'tools', ...(GUESS_VISION.test(extraId) ? ['vision'] : [])] });
    }
    for (const m of p.models || []) {
      if (!m?.id || seen.has(m.id)) continue;
      seen.add(m.id);
      list.push({
        provider: id, name: m.id, wire: p.wire, ctx: m.ctx || 128000, vision: !!m.vision,
        caps: ['completion', ...(m.tools === false ? [] : ['tools']), ...(m.think ? ['thinking'] : []), ...(m.vision ? ['vision'] : [])],
      });
    }
  }
  // Model servers on this PC besides Ollama (LM Studio, llama.cpp, vLLM, Strata: lib/localengines.js), as in the app.
  try {
    const r = await srv.localEngines({ force, fast: true });
    for (const e of r?.engines || []) {
      for (const x of e.models || []) {
        if (!x?.id) continue;
        list.push({
          provider: e.id, name: x.id, label: x.name || x.id, wire: 'openai', local: true, loaded: x.loaded !== false, vision: !!x.vision,
          ctx: x.ctx || 8192,
          caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(x.think ? ['thinking'] : []), ...(x.vision ? ['vision'] : [])],
        });
      }
    }
  } catch { /* no local model servers running */ }
  cliCandidateCache = { at: Date.now(), list };
  return list;
}
async function cliResolvePhysical(m, { text = '', attachments = [], mode = 'agent', online = true } = {}) {
  if (!isVirtualModel(m)) return m;
  const candidates = await cliPhysicalCandidates();
  const routed = routeTurn({ virtualModel: m, text, attachments, mode, candidates, online, settings: srv.settings });
  return routed?.model || candidates[0] || null;
}
async function getAvailableCliModel(overrideRef) {
  const picked = modelFromRef(overrideRef);
  if (picked) return picked;
  // Like a new chat in the app: the model used last, then the default.
  for (const ref of [srv.settings.lastModel, srv.settings.defaultModel]) if (ref?.provider && ref?.name) return ref;
  // Check Ollama first, then first configured cloud provider, then any running local model server (never starts one).
  try {
    const r = await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (r.ok) {
      const j = await r.json();
      if (j.models?.[0]?.name) return { provider: 'ollama', name: j.models[0].name };
    }
  } catch { /* offline or not running */ }
  for (const [id, key] of Object.entries(srv.settings.apiKeys || {})) {
    if (key && srv.PROVIDER_MAP[id]?.models?.[0]?.id) return { provider: id, name: srv.PROVIDER_MAP[id].models[0].id };
  }
  try {
    const r = await srv.localEngines({ fast: true });
    const models = r?.models || [];
    const pick = models.find((m) => m.loaded !== false) || models[0];
    if (pick?.provider && pick?.name) return { provider: pick.provider, name: pick.name };
  } catch { /* no local model servers running */ }
  return null;
}

// Whether a local model can think (Ollama's /api/show capabilities), asked once per model.
const cliCaps = new Map();
async function cliOllamaCaps(model) {
  if (!cliCaps.has(model.name)) {
    try {
      const j = await (await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: model.name }), signal: AbortSignal.timeout(8000) })).json();
      cliCaps.set(model.name, j.capabilities || []);
    } catch { cliCaps.set(model.name, []); }
  }
  return cliCaps.get(model.name);
}
async function cliThinks(model) { return (await cliOllamaCaps(model)).includes('thinking'); }
// Whether this model sees pictures, known the way the app knows it for every provider (loadModels / providerModels in
// public/app.js): Ollama's own capabilities, a local server's reported vision (lib/localengines.js), the provider's
// built-in flags, and for a model typed in by hand the same name guess. Without this the terminal sent pictures only
// to built-in cloud models: an Ollama model that can see, a local server and an extra cloud model all looked blind.
async function cliWithVision(model) {
  if (!model || isVirtualModel(model) || model.caps || model.vision !== undefined) return model;
  if (model.provider === 'ollama') return { ...model, caps: await cliOllamaCaps(model) };
  if (isLocalProvider(model.provider)) {
    try {
      const m = ((await srv.localEngines()).models || []).find((x) => x.provider === model.provider && x.name === model.name);
      return { ...model, vision: m?.vision ? 1 : 0 };
    } catch { return { ...model, vision: 0 }; }
  }
  const meta = srv.PROVIDER_MAP[model.provider]?.models?.find((x) => x.id === model.name);
  return { ...model, vision: (meta ? !!meta.vision : GUESS_VISION.test(model.name)) ? 1 : 0 };
}
// Whether a model can call tools natively. One that cannot gets the ReAct JSON protocol in the agent modes
// (public/react.js): a small everyday set, no tools array on the wire, its decision parsed into a normal reply.
async function cliCanTools(model) {
  if (!model || isVirtualModel(model)) return true;
  if (model.provider === 'ollama') return (await cliOllamaCaps(model)).includes('tools');
  if (isLocalProvider(model.provider)) return true; // a model server on this PC (llama.cpp, LM Studio, vLLM…) takes tools
  return srv.PROVIDER_MAP[model.provider]?.models?.find((x) => x.id === model.name)?.tools !== false;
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
// results go back in one message, the Responses API (Meta) works, and the effort setting is sent where the provider
// takes it.
async function callCliModel(model, messages, fullDefs, { signal, onText, onThink, sessionId = '', turnId = '', effort: effortOpt = '' } = {}) {
  if (isVirtualModel(model)) {
    const phys = await cliResolvePhysical(model, {});
    if (!phys) throw new Error('No physical model available for router.');
    model = phys;
  }
  const toolDefs = compactTools(fullDefs, schemaProfile(model, srv.settings.schemaProfile)); // compact schemas on the wire (public/schema.js)
  const modelStartMs = Date.now();
  let firstTokenMs = 0;
  const markFirst = () => { if (!firstTokenMs) firstTokenMs = Date.now(); };
  const say = (t) => { if (t) { markFirst(); if (onText) onText(t); } };
  const thinkOut = (t) => { if (t) { markFirst(); if (onThink) onThink(t); } };
  const recordModelSpan = (extra = {}) => {
    const sid = sessionId || CLI_RUN.chatId || '';
    if (!sid || !srv.telemetry) return;
    srv.telemetry.recordModelTiming(sid, {
      turnId,
      model: model.name,
      provider: model.provider,
      startMs: modelStartMs,
      firstTokenMs,
      endMs: Date.now(),
      ...extra,
    });
  };
  const effort = effortOpt && EFFORTS.includes(effortOpt) ? effortOpt : cliEffort();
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
    const r = await traceFetch(`${srv.settings.ollamaUrl.replace(/\/$/, '')}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    if (!r.ok) { const he = await httpError(r); he.message = `Ollama: ${he.message}`; recordModelSpan({ status: 'error', error: he.message }); throw he; }
    let content = ''; let reasoning = ''; let done = {};
    const calls = [];
    for await (const j of ndjson(r)) {
      if (j.error) { recordModelSpan({ status: 'error', error: j.error }); throw new Error(j.error); }
      const msg = j.message || {};
      if (msg.thinking) { reasoning += msg.thinking; thinkOut(msg.thinking); }
      if (msg.content) { content += msg.content; say(msg.content); }
      for (const tc of msg.tool_calls || []) { markFirst(); calls.push(tc); }
      if (j.done) done = j;
    }
    const toolCalls = calls.map((tc, idx) => ({ id: tc.id || `cli_${Date.now().toString(36)}_${idx}`, name: tc.function?.name, args: parseArgs(tc.function?.arguments) }));
    const usage = usageFrom('ollama', done);
    recordModelSpan({
      loadDurationNs: Number(done.load_duration) || 0,
      promptEvalDurationNs: Number(done.prompt_eval_duration) || 0,
      evalDurationNs: Number(done.eval_duration) || 0,
      promptTokens: Number(usage?.prompt) || 0,
      completionTokens: Number(usage?.completion) || 0,
      status: 'ok',
    });
    return { content, reasoning, toolCalls, usage, stopReason: done.done_reason || '', wire: 'ollama' };
  }

  const target = srv.cloudTarget(model.provider);
  if (target.error) throw new Error(target.error);
  const wire = target.p.wire || 'openai';
  const info = target.p.models?.find((x) => x.id === model.name) || {};
  const post = (sub, payload) => (target.fetch || traceFetch)(`${target.base}${sub}`, { method: 'POST', headers: srv.providerHeaders(target.p, target.key), body: JSON.stringify(payload), signal }); // (target.fetch: a sign-in)
  // Sends with the effort setting; a provider that refuses it (or stream_options) is asked again without, and the
  // model is remembered for this run.
  const send = async (sub, payload, extra = {}) => {
    if (!model.noEffort) Object.assign(payload, extra);
    if (wire === 'anthropic') fitThinking(payload);
    let r = await post(sub, payload);
    for (let tries = 0; !r.ok && tries < 3; tries++) {
      const err = await httpError(r);
      if (Object.keys(extra).some((k) => k in payload) && isEffortError(err.message) && /reasoning|thinking|effort|budget/i.test(err.message)) { for (const k of Object.keys(extra)) delete payload[k]; model.noEffort = true; }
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
    stabilizePayload('anthropic', payload);
    const r = await send('/v1/messages', payload, effortParams('anthropic', model, effort));
    const blocks = []; let raw = {}; let content = ''; let reasoning = ''; let stopReason = '';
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
      } else if (j.type === 'message_delta') {
        if (j.delta?.stop_reason) stopReason = j.delta.stop_reason;
        if (j.usage) raw = { ...raw, ...j.usage };
      }
    }
    const toolCalls = blocks.filter((b) => b?.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: parseArgs(b.json) }));
    const thinkingBlocks = [...blocks.filter((b) => b?.type === 'thinking' && b.signature).map((b) => ({ type: 'thinking', thinking: b.thinking, signature: b.signature })),
      ...blocks.filter((b) => b?.type === 'redacted_thinking' && b.data).map((b) => ({ type: 'redacted_thinking', data: b.data }))];
    const usage = usageFrom('anthropic', raw);
    recordModelSpan({ promptTokens: Number(usage?.prompt) || 0, completionTokens: Number(usage?.completion) || 0, status: 'ok' });
    return { content, reasoning, toolCalls, usage, thinkingBlocks, stopReason, wire: 'anthropic' };
  }

  if (wire === 'responses') {
    const { instructions, input } = toResponses(messages);
    const payload = { model: model.name, input, stream: true };
    if (instructions) payload.instructions = instructions;
    if (toolDefs.length) payload.tools = toolDefs.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters }));
    stabilizePayload('responses', payload);
    const r = await send('/responses', payload, effortParams('responses', model, effort));
    let content = ''; let reasoning = ''; let usage = null; let stopReason = '';
    const calls = new Map();
    for await (const j of sseJson(r)) {
      switch (j.type) {
        case 'response.output_text.delta': content += j.delta || ''; say(j.delta); break;
        case 'response.reasoning_summary_text.delta': case 'response.reasoning_text.delta': reasoning += j.delta || ''; thinkOut(j.delta); break;
        case 'response.output_item.added': case 'response.output_item.done':
          if (j.item?.type === 'function_call') { const c = calls.get(j.item.id) || { args: '' }; calls.set(j.item.id, { id: j.item.call_id || j.item.id, name: j.item.name || c.name, args: j.item.arguments || c.args }); }
          break;
        case 'response.function_call_arguments.delta': { const c = calls.get(j.item_id); if (c) c.args += j.delta || ''; break; }
        case 'response.completed': case 'response.incomplete':
          if (j.response?.usage) usage = usageFrom('responses', j.response.usage);
          if (j.type === 'response.incomplete' && j.response?.incomplete_details?.reason === 'max_output_tokens') stopReason = 'length';
          else if (j.response?.status === 'incomplete') stopReason = 'length';
          break;
        case 'response.failed': case 'error': throw new Error(j.response?.error?.message || j.error?.message || j.message || 'API error');
        default: break;
      }
    }
    recordModelSpan({ promptTokens: Number(usage?.prompt) || 0, completionTokens: Number(usage?.completion) || 0, status: 'ok' });
    return { content, reasoning, toolCalls: [...calls.values()].filter((c) => c.name).map((c, i) => ({ id: c.id || `cli_${i}`, name: c.name, args: parseArgs(c.args) })), usage, stopReason, wire: 'responses' };
  }

  // OpenAI compatible (Chat Completions)
  const payload = { model: model.name, messages, stream: true, stream_options: { include_usage: true } };
  if (toolDefs.length) payload.tools = toolDefs.map((t) => ({ type: 'function', function: t }));
  stabilizePayload('openai', payload);
  const r = await send('/chat/completions', payload, effortParams('openai', model, effort));
  let content = ''; let reasoning = ''; let usage = null; let stopReason = '';
  const calls = [];
  // A server on this PC: the reply keeps its writing speed, as Ollama's replies do (speedMeter in public/context.js).
  const meter = isLocalProvider(model.provider) ? speedMeter() : null;
  // The last chunks kept whole so a server that reports its own timings (llama.cpp's timings, LM Studio's stats)
  // fills the turn's spans, as Ollama's final line does.
  let timingsTail = '';
  for await (const j of sseJson(r)) {
    if (j.error) throw new Error(j.error.message || (typeof j.error === 'string' ? j.error : 'API error'));
    meter?.chunk(j);
    if (meter) timingsTail = (timingsTail + JSON.stringify(j) + '\n').slice(-4096);
    const ch = j.choices?.[0];
    const d = ch?.delta || {};
    if (ch?.finish_reason) stopReason = ch.finish_reason;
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
  const tps = meter?.tps(usage?.completion);
  if (tps && usage) usage.tps = tps;
  const reported = meter ? serverTimingsFromTail(timingsTail) : null;
  recordModelSpan({
    loadDurationNs: reported?.loadDurationNs || 0,
    promptEvalDurationNs: reported?.promptEvalDurationNs || 0,
    evalDurationNs: reported?.evalDurationNs || 0,
    promptTokens: Number(usage?.prompt) || reported?.promptTokens || 0,
    completionTokens: Number(usage?.completion) || reported?.completionTokens || 0,
    status: 'ok',
  });
  return { content, reasoning, toolCalls: calls.filter((c) => c?.name).map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.argsText) })), usage, stopReason, wire: 'openai' };
}

// A model call that counts toward this run's usage.
// Model controls for this run: --fallback-model, --max-budget-usd, --include-partial-messages.
const CLI_RUN = { fallback: [], budget: 0, spent: 0, partial: false, resumeMs: 15 * 60 * 1000, chatId: '', spendWarned: false };
// What a reply cost: the provider's own figure (OpenRouter), or Settings' modelPricing
// { "provider:model": { "input": $ per 1M tokens, "output": $ per 1M } }, or the models.dev catalog's price when it is
// on (server.js pricingFor).
function replyCost(model, u) {
  if (!u) return 0;
  if (typeof u.cost === 'number') return u.cost;
  const p = srv.pricingFor ? srv.pricingFor(model.provider, model.name) : (srv.settings.modelPricing || {})[`${model.provider}:${model.name}`] || (srv.settings.modelPricing || {})[model.name];
  return p ? usageCostUsd(model, u, { [`${model.provider}:${model.name}`]: p }) : 0;
}
const pause = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Stopped'), { name: 'AbortError' })); }, { once: true }); });
async function cliModelCall(model, messages, toolDefs, turnUsage, opts = {}) {
  const o = { ...opts };
  if (CLI_RUN.partial && !o.silent) {
    const t0 = o.onText; const k0 = o.onThink;
    o.onText = (t) => { emit({ type: 'stream_event', event: { type: 'text_delta', text: t } }); t0?.(t); };
    o.onThink = (t) => { emit({ type: 'stream_event', event: { type: 'thinking_delta', text: t } }); k0?.(t); };
  }
  if (CLI_RUN.budget && CLI_RUN.spent >= CLI_RUN.budget) throw new Error(`Stopped: this run reached its budget of $${CLI_RUN.budget} (spent $${CLI_RUN.spent.toFixed(4)}).`);
  // Spend caps (Settings → Spend Caps, public/spendcap.js): pause before the next call when a cap is reached,
  // like --max-budget-usd. Today's total comes from every chat's saved replies; this run's own spend is added once
  // (its chat is excluded from the scan, so its saved replies are not counted twice).
  if (Number(srv.settings.spendCapChat) > 0 || Number(srv.settings.spendCapDaily) > 0) {
    const caps = spendStatus({ chatSpent: CLI_RUN.spent, dailySpent: CLI_RUN.spent + (await srv.spendToday({ exclude: CLI_RUN.chatId })).total, settings: srv.settings });
    if (caps.state === 'stop') throw new Error(`Stopped: ${caps.over === 'daily' ? `today's spend cap of $${caps.daily.cap} is reached` : `this chat's spend cap of $${caps.chat.cap} is reached`} (${spendLine(caps)}). Raise the cap in Settings, or use a local model.`);
    if (caps.state === 'warn' && !CLI_RUN.spendWarned) {
      CLI_RUN.spendWarned = true;
      console.log(`${C.warn}(${spendLine(caps)} — the run stops at the cap.)${C.reset}`);
      emit({ type: 'system', subtype: 'spend_warning', state: caps.state, chat: caps.chat, daily: caps.daily });
    }
  }
  let waited = 0; let tries = 0;
  for (;;) {
    try {
      const r = await callCliModel(model, messages, toolDefs, o);
      if (r.usage) {
        cliUsage.total = addUsage(cliUsage.total, r.usage);
        cliUsage.byModel = addModelUsage(cliUsage.byModel, model, r.usage);
        if (turnUsage) turnUsage.total = addUsage(turnUsage.total, r.usage);
      }
      CLI_RUN.spent += replyCost(model, r.usage);
      return r;
    } catch (e) {
      if (o.signal?.aborted || e?.name === 'AbortError') throw e;
      // A rate limit or an overloaded provider: wait it out (Retry-After, or 5 s doubling), up to 15 minutes in all.
      const busy = e.status === 429 || e.status === 529 || e.status === 503 || /rate.?limit|too many requests|overloaded|quota.*(exceeded|reached)/i.test(e.message);
      if (busy && !o.loop && waited < CLI_RUN.resumeMs) { // (in a turn, public/turnloop.js waits it out)
        const ms = Math.min(Math.max(e.retryAfter || 5000 * 2 ** Math.min(tries, 5), 1000), 120000);
        tries++; waited += ms;
        console.log(`${C.dim}(${model.provider}:${model.name} is busy or rate-limited: trying again in ${Math.round(ms / 1000)}s)${C.reset}`);
        emit({ type: 'system', subtype: 'rate_limited', wait_ms: ms, model: `${model.provider}:${model.name}` });
        await pause(ms, o.signal);
        continue;
      }
      // Context-length overflow belongs to the turn loop's compact-and-retry, not fallback-model switching.
      if (isContextOverflowError(e)) throw e;
      // So does a network outage (public/netretry.js): another model would not get through either.
      if (isNetworkError(e, { local: /^(ollama|lmstudio|llamacpp|vllm|local)/.test(String(model.provider || '')) })) throw e;
      // Any other failure: the next fallback model, if there is one.
      const next = o.loop ? null : CLI_RUN.fallback.shift(); // (in a turn, public/turnloop.js picks it)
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
  const spinner = createSpinner('Thinking\u2026', { tty: colored, tip: cliInteractive && process.stdin.isTTY ? 'Ctrl+T: Block Cascade' : '' });
  const mdStream = createMarkdownStream((s) => process.stdout.write(s), { color: colored });
  let buf = ''; let printed = ''; let all = ''; let held = false; let streaming = false; let shown = false; let thinkChars = 0; let timer = null;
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
      if (streaming) {
        all += t;
        if (!held && !/[<[(]/.test(t)) { mdStream.push(t); printed += t; return; }
        const vis = cleanLeaks(all, Object.keys(srv.tools), { hold: true }); // half a made-up tag waits until it is whole (public/leaks.js)
        held = vis !== all;
        if (vis.length > printed.length && vis.startsWith(printed)) { mdStream.push(vis.slice(printed.length)); printed = vis; }
        return;
      }
      buf += t;
      if (!buf.trim()) return;
      if (maybeCall(buf) && buf.length < 700) { spinner.set('Writing\u2026'); return; }
      streaming = true;
      clearTimeout(timer); timer = null;
      spinner.stop();
      if (!colored) process.stdout.write('\r\x1b[K');
      all = buf.replace(/^\s+/, '');
      const lead = cleanLeaks(all, Object.keys(srv.tools), { hold: true }); held = lead !== all;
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
const cliLimit = (model) => {
  const m = isVirtualModel(model) && cliLastRouted?.model ? cliLastRouted.model : model;
  if (!m) return 128000;
  return m.provider === 'ollama' ? cliCap(m) : srv.PROVIDER_MAP[m.provider]?.models?.find((x) => x.id === m.name)?.ctx || m.ctx || 128000;
};
const cliDocsBudget = (model, o) => docsBudget(model?.provider === 'ollama' ? Math.min(cliLimit(model), 32000) : cliLimit(model), o); // the project's Markdown files (lib/projectdocs.js)
// Where auto-compaction counts from (public/context.js compactWindow): API models stop at 400k, as in the app.
const cliCompactLimit = (model) => { const m = isVirtualModel(model) && cliLastRouted?.model ? cliLastRouted.model : model; return compactWindow(cliLimit(model), { api: !!m && m.provider !== 'ollama' && !isLocalProvider(m.provider), on: srv.settings.apiCompact400k !== false }); };
// This run on the running list (lib/runningjobs.js), and the others in the same folder.
async function cliBeat(rec, workspace, model, log) {
  const id = rec?.id || `cli-${process.pid}`;
  try {
    await srv.running.beat({ id, title: rec?.title || 'Terminal chat', workspace, model: model?.name || '', what: log?.length ? `using ${log.at(-1).name}` : '', by: process.env.COMEDY_RUN_BY === 'automation' ? 'automation' : 'cli' }); // (an automation the server runs: COMEDY_RUN_BY)
    if (!cliBeat.hooked) { cliBeat.hooked = true; process.once('exit', () => { try { fs.rmSync(path.join(srv.DATA, 'running', `${id}.json`), { force: true }); } catch { /* gone */ } }); }
    return await srv.running.list({ workspace, exclude: id });
  } catch { return []; }
}
// Big Brain (public/plugins/bigbrain.js): a small model, or thinking set to Off or Low, gets the thinking aids.
const cliWeak = (model) => !!model && weakModel({ name: model.name, paramCount: cliLimits.get(model.name)?.params, caps: [] }, srv.settings.think || 'on');
// "18.2k until auto-compact" after each turn: the same sum cliCompact makes for the next request.
let cliLastNeed = null;
function cliCountdown(model, messages) {
  if (!cliLastNeed || !model) return '';
  const need = requestNeed(model, cliView(messages, model, [], false), compactTools(cliLastNeed.tools, schemaProfile(model, srv.settings.schemaProfile)));
  return countdownText(untilCompact(need, cliCompactLimit(model)));
}
const cliWebOn = () => srv.settings.webSearch !== false && srv.settings.permissions?.internetAccess !== 'off';
const HARNESS_NOTE = /^(SYSTEM:|Comedy Harness check:)/;
const cliMsgText = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p?.type === 'text' ? p.text || '' : `[${p?.type || 'part'}]`)).join('\n') : String(c || ''));
function cliTurns(list) {
  const turns = [];
  for (const m of list) {
    if (m.role === 'user') turns.push({ role: 'user', text: cliMsgText(m.content) });
    else if (m.role === 'assistant') turns.push({ role: 'assistant', text: m.content || '', tools: [] });
    else if (m.role === 'tool' && turns.at(-1)?.role === 'assistant') { const meta = toolMeta.get(m) || {}; turns.at(-1).tools.push({ name: meta.name || m.tool_name || 'tool', args: meta.args || {}, content: String(m.content || ''), ok: meta.ok }); }
  }
  return turns;
}
async function cliNotesAt() {
  if (!CLI_RUN.chatId) return null;
  try {
    const { readChatNotes } = await import('./lib/workfolders.js');
    const r = await readChatNotes(srv.scratchDirFor(CLI_RUN.chatId));
    const text = String(r?.text || '');
    return { text, files: (r?.files || []).filter((x) => x !== 'context.md').slice(0, 12), has: notesHaveContent(text), mine: !!cliKept.hash && textHash(text) === cliKept.hash };
  } catch { return null; }
}
function cliKeepFolded(kept, folded, model, notes) {
  const lim = keepLimits(model.provider === 'ollama');
  kept.asked = keepAsked(kept.asked || [], folded.filter((m) => m.role === 'user' && !m.harness && !HARNESS_NOTE.test(cliMsgText(m.content))).map((m) => cliMsgText(m.content)), lim.asked);
  const found = folded.filter((m) => m.role === 'tool').flatMap((m) => ruleBlocks(m.content));
  if (found.length || kept.rules?.length) kept.rules = keepRules(kept.rules || [], found, lim.rules);
  if (notes) kept.notes = notes.has && !notes.mine ? { text: fitNotes(notes.text, lim.notes), files: notes.files } : (notes.files.length ? { text: '', files: notes.files } : null);
}
async function cliDraftNotes(notes, { after = 'compaction', state = '' } = {}) {
  if (!notes || !CLI_RUN.chatId || (notes.has && !notes.mine)) return;
  try {
    const { writeChatNotes } = await import('./lib/workfolders.js');
    const said = cliGoals.filter(Boolean);
    const goal = [said[0], said.length > 1 && taskGoal(said) !== said[0] ? `Latest: ${taskGoal(said)}` : ''].filter(Boolean).join(' | ');
    const asked = after === 'job' ? keepAsked([], said, keepLimits(false).asked) : cliKept.asked;
    const text = notesDraft({ goal, asked, summary: cliSummary, files: cliKept.files || [], state, after });
    const r = await writeChatNotes(srv.scratchDirFor(CLI_RUN.chatId), text, { onlyIfMissing: !notes.mine });
    if (r?.written) cliKept.hash = textHash(text);
  } catch { /* the summary still has it */ }
}
// A job that changed files ends: like the app's jobNotes, the notes are written when the model kept none.
async function cliJobNotes(facts, reply) {
  if (!facts.added.size && !facts.changed.size) return;
  cliKept.files = notesFiles(facts, cliKept.files || []);
  await cliDraftNotes(await cliNotesAt(), { after: 'job', state: notesState(reply) });
}
async function cliCompact(model, messages, view, toolDefs, turnUsage, { force = false, focus = '', helper = false, summaryRef = null, signal = null } = {}) {
  const limit = cliCompactLimit(model); // the model's window, or 500k for an API model (compacts at 400k)
  const need = requestNeed(model, view, compactTools(toolDefs, schemaProfile(model, srv.settings.schemaProfile)));
  if (!helper) cliLastNeed = { need, limit, tools: toolDefs };
  if (!force && need <= limit * COMPACT_AT) return false;
  const budget = resultBudget(model, limit);
  const body = messages.slice(1); // [0] is the system message
  const items = body.map((m) => ({
    role: m.role === 'user' ? 'user' : m.role === 'tool' ? 'tool' : 'assistant',
    harness: m.role === 'user' && (m.harness || HARNESS_NOTE.test(cliMsgText(m.content))),
    calls: (m.tool_calls || []).map((t) => t.id).filter(Boolean), callId: m.tool_call_id,
    tokens: estimateTokens(m.role === 'tool' ? String(m.content || '').slice(0, budget) : m.role === 'user' ? m.content : `${m.content || ''}${JSON.stringify(m.tool_calls || [])}`),
  }));
  const plan = force
    ? planOverflowCompaction(items, { keepSteps: model.provider === 'ollama' ? 1 : 2 })
    : planCompaction(items, need - limit * COMPACT_TO, { keepSteps: model.provider === 'ollama' ? 3 : 4 });
  if (!plan.fold.length) return false;
  const compactStartMs = Date.now();
  const lastUser = items.map((m, i) => (m.role === 'user' && !m.harness ? i : -1)).filter((i) => i >= 0).at(-1);
  const earlier = plan.fold.filter((i) => i < lastUser).map((i) => body[i]);
  const steps = plan.fold.filter((i) => i > lastUser).map((i) => body[i]);
  if (!helper) await cliHookBg('PreCompact', { trigger: force ? 'overflow' : 'auto' });
  const compactSpin = createSpinner(helper ? 'Compacting helper context\u2026' : 'Compacting context\u2026', { tty: !!process.stdout.isTTY && !JSON_MODE && isColorEnabled() });
  let summary = summaryRef ? summaryRef.value : cliSummary; let by = 'model';
  const notes = helper ? null : await cliNotesAt();
  const kept = summaryRef ? (summaryRef.kept ||= { asked: [], rules: [], notes: null }) : cliKept;
  if (earlier.length) {
    const turns = cliTurns(earlier);
    const text = transcriptText(turns, summaryBudget(limit));
    const fromNotes = notes?.has && !notes.mine ? notesForSummary({ text: fitNotes(notes.text, keepLimits(model.provider === 'ollama').notes) }) : '';
    let clean = '';
    if (!CLI_PROFILE) {
      const extComp = await srv.extensions.runCompaction({ messages: earlier, summary, focus, transcript: text }).catch(() => ({ handled: false }));
      if (extComp?.handled && typeof extComp.summary === 'string' && extComp.summary.trim()) {
        clean = extComp.summary.trim();
        by = `extension:${extComp.extension || 'custom'}`;
      }
    }
    if (!clean) {
      try {
        const r = await cliModelCall(model, [{ role: 'system', content: summaryPrompt(focus) }, { role: 'user', content: `${fromNotes}${summary ? `Summary of what came before (merge it in):\n${summary}\n\n` : ''}The conversation:\n${text}` }], [], turnUsage, { signal });
        clean = cleanSummary(r.content, text.length + summary.length + fromNotes.length);
      } catch { /* below: the plain list */ }
    }
    if (clean) summary = clean; else { summary = mergeSummary(summary, digestText(turns)); by = 'digest'; }
  }
  if (steps.length) summary = mergeSummary(summary, `Earlier steps of the task in progress (their output was folded to free the context window; they ran as listed):\n${stepCrumbs(cliTurns([{ role: 'assistant', content: '' }, ...steps.filter((m) => m.role === 'tool')])[0].tools).join('\n')}`);
  const gone = new Set(plan.fold.map((i) => body[i]));
  cliKeepFolded(kept, [...gone], model, notes);
  for (let i = messages.length - 1; i >= 1; i--) if (gone.has(messages[i])) messages.splice(i, 1);
  if (summaryRef) summaryRef.value = summary; else { cliSummary = summary; cliDraftNotes(notes); }
  compactSpin.stop();
  if (CLI_RUN.chatId && srv.telemetry) {
    srv.telemetry.recordSpan(CLI_RUN.chatId, { name: 'compaction', kind: 'compaction', startMs: compactStartMs, endMs: Date.now(), status: 'ok', attributes: { trigger: force ? 'overflow' : 'auto', folded: gone.size, by } });
  }
  console.log(`${C.faint}(Comedy Harness${helper ? ' helper' : ''}: compacted ${gone.size} older message${gone.size === 1 ? '' : 's'} into a summary to free context, about ${Math.round(need / 1000)}k \u2192 ${Math.round(Math.max(0, need - plan.freed) / 1000)}k of ${Math.round(limit / 1000)}k tokens${by === 'digest' ? '; the model wrote no summary, so it is a plain list' : ''})${C.reset}`);
  if (!helper) cliHookBg('PostCompact', { trigger: force ? 'overflow' : 'auto', summary: String(summary || '').slice(0, 8000) });
  return true;
}

// Manual /compact [focus] in the CLI REPL & stream-json: folds the whole conversation so far into cliSummary without prompt-cache writes.
async function cliCompactAll(model, messages, focus = '', { signal = null, rec = null, quiet = false } = {}) {
  const body = messages.slice(1);
  if (body.length < 2) {
    const message = 'Not much to compact yet';
    if (!quiet) console.log(`${C.dim}${message}${C.reset}`);
    return { ok: false, message };
  }
  const phys = await cliResolvePhysical(model, { text: focus, mode: 'chat', online: true });
  if (!phys) {
    const message = 'No active model to compact with.';
    if (!quiet) console.log(`${C.bad}${message}${C.reset}`);
    return { ok: false, message };
  }
  await cliHookBg('PreCompact', { trigger: 'manual', ...(focus ? { focus: String(focus).slice(0, 600) } : {}) });
  const spin = createSpinner('Compacting context\u2026', { tty: !!process.stdout.isTTY && !JSON_MODE && isColorEnabled() });
  const turns = cliTurns(body);
  const text = transcriptText(turns, summaryBudget(cliLimit(phys)));
  let summary = cliSummary; let by = 'model';
  const notes = await cliNotesAt();
  const fromNotes = notes?.has && !notes.mine ? notesForSummary({ text: fitNotes(notes.text, keepLimits(phys.provider === 'ollama').notes) }) : '';
  try {
    const r = await cliModelCall(phys, [
      { role: 'system', content: summaryPrompt(focus) },
      { role: 'user', content: `${fromNotes}${summary ? `Summary of what came before (merge it in):\n${summary}\n\n` : ''}The conversation:\n${text}` },
    ], [], null, { signal });
    const clean = cleanSummary(r.content, text.length + summary.length + fromNotes.length);
    if (clean) summary = clean; else { summary = mergeSummary(summary, digestText(turns)); by = 'digest'; }
  } catch {
    summary = mergeSummary(summary, digestText(turns)); by = 'digest';
  } finally {
    spin.stop();
  }
  const count = body.length;
  cliKeepFolded(cliKept, body, phys, notes);
  messages.splice(1);
  cliSummary = summary;
  cliDraftNotes(notes);
  if (rec?.session) {
    for (const m of rec.session.messages || []) if (!m.hidden && m.role !== 'event') { m.hidden = true; m.compacted = 'manual'; }
    rec.session.summary = summary;
    Object.assign(rec.session, { asked: cliKept.asked, keptRules: cliKept.rules, compactNotes: cliKept.notes || undefined, notesHash: cliKept.hash || undefined });
    await rec.save();
  }
  const message = `(Compacted ${count} message${count === 1 ? '' : 's'} into a summary${focus ? ` focusing on "${focus}"` : ''}${by === 'digest' ? '; used a plain list' : ''}.)`;
  if (!quiet) console.log(`${C.faint}${message}${C.reset}`);
  cliHookBg('PostCompact', { trigger: 'manual', summary: String(summary || '').slice(0, 8000) });
  return { ok: true, message };
}

// A yes/no question on this readline (or y/a/N when info.allowAlways is set, returning 'always' for a/always).
// When there is no input left to read (stdin was piped and has ended, or the window was closed), the answer is no:
// a download or a change is never allowed without someone saying yes.
function askOn(rl) {
  let closed = false;
  const waiting = new Set(); // questions still open when the input ends get no as well
  rl.on('close', () => { closed = true; cliAsking -= waiting.size; for (const r of waiting) r(false); waiting.clear(); });
  return (q, signal, info = {}) => new Promise((resolve) => {
    if (closed) { console.log(`${q}${C.dim}(no input to read: no)${C.reset}`); resolve(false); return; }
    if (signal?.aborted) { resolve(false); return; }
    waiting.add(resolve); cliAsking++;
    const done = (v) => { if (waiting.delete(resolve)) cliAsking--; resolve(v); };
    try {
      rl.question(q, signal ? { signal } : {}, (ans) => {
        const t = String(ans).trim();
        if (info?.allowAlways && /^a(lways)?$/i.test(t)) return done('always');
        done(/^y(es)?$/i.test(t));
      });
      signal?.addEventListener('abort', () => done(false), { once: true });
    } catch { done(false); }
  });
}
// A question with a free answer (ask_user, picking a chat), or '' when nobody can answer.
// pipe: answers may come from piped input too (comedy rewind; ask_user waits only for a person at a terminal).
function askTextOn(rl, { pipe = false } = {}) {
  let closed = false;
  rl.on('close', () => { closed = true; });
  // hidden: what is typed shows as * (a password ssh asks for); silent: nothing is echoed (API keys).
  return (q, signal, { hidden = false, silent = false, pipe: allowPipe = pipe } = {}) => new Promise((resolve) => {
    if (closed || signal?.aborted || (!allowPipe && !process.stdin.isTTY)) { resolve(''); return; }
    const orig = rl._writeToOutput;
    if ((hidden || silent) && typeof orig === 'function') rl._writeToOutput = (t) => orig.call(rl, t.startsWith(q) ? t : silent ? t.replace(/[^\r\n]/g, '') : t.replace(/[^\r\n]/g, '*'));
    let open = true; cliAsking++;
    const done = (v) => { if (open) { open = false; cliAsking--; } if (hidden || silent) rl._writeToOutput = orig; resolve(v); };
    try { rl.question(q, signal ? { signal } : {}, (ans) => done(String(ans || '').trim())); signal?.addEventListener('abort', () => done(''), { once: true }); } catch { done(''); }
  });
}
// Reads a secret line for standalone CLI commands: no echo on a TTY (works on Windows, macOS and Linux),
// or the first line from stdin when piped.
function readSecretLine(promptText) {
  if (!process.stdin.isTTY) {
    return new Promise((resolve) => {
      let data = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (c) => { data += c; });
      process.stdin.on('end', () => resolve(String(data.split(/\r?\n/)[0] || '').trim()));
      process.stdin.resume();
    });
  }
  return new Promise((resolve) => {
    process.stdout.write(promptText);
    const wasRaw = !!process.stdin.isRaw;
    if (typeof process.stdin.setRawMode === 'function') process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    let buf = '';
    const finish = (val) => {
      process.stdin.removeListener('data', onData);
      if (typeof process.stdin.setRawMode === 'function') process.stdin.setRawMode(wasRaw);
      process.stdin.pause();
      process.stdout.write('\n');
      resolve(val);
    };
    const onData = (chunk) => {
      for (const ch of String(chunk)) {
        if (ch === '\u0003') { finish(''); return; }
        if (ch === '\r' || ch === '\n') { finish(buf.trim()); return; }
        if (ch === '\u007f' || ch === '\b') { buf = buf.slice(0, -1); continue; }
        if (ch >= ' ') buf += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

// API keys: shared handler for `comedy keys`, `comedy providers list|add|remove`, and `/keys` in chat.
// Never prints a key (shows only that one is saved, like the app) and saves through srv.setApiKey().
async function cliManageKeys(args, { all = false, yes = false, askConfirm = null, readSecret = readSecretLine, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
  const [rawSub = 'list', ...rest] = args;
  const sub = String(rawSub || 'list').toLowerCase();
  const list = srv.apiKeySummary();
  const findProvider = (raw) => list.find((p) => p.id.toLowerCase() === String(raw || '').trim().toLowerCase()) || null;

  if (sub === 'list' || sub === 'ls') {
    const showAll = all || rest.includes('--all') || rest.includes('all');
    const items = showAll ? list : list.filter((p) => p.saved || p.signedIn || (p.keyOptional && p.hasUrl));
    if (!items.length) {
      return { ok: true, out: say('No saved API keys yet. Add one with: comedy keys add <provider> (or comedy keys list --all to see every provider).') };
    }
    const plain = [showAll ? 'Providers:' : 'Saved API Keys:'];
    const styled = [`${C.bold}${C.accent}${showAll ? 'Providers:' : 'Saved API Keys:'}${C.reset}`];
    for (const p of items) {
      const tags = [p.saved && 'saved', p.signedIn && 'signed in', p.hasUrl && 'custom URL'].filter(Boolean);
      const statePlain = tags.length ? tags.join(' · ') : 'not set';
      const stateStyled = tags.length ? `${C.ok}${tags.join(' · ')}${C.reset}` : `${C.dim}not set${C.reset}`;
      plain.push(`  ${p.id.padEnd(20)} ${p.name} · ${statePlain}`);
      styled.push(`  ${C.accentSoft}${p.id.padEnd(20)}${C.reset} ${p.name} ${C.dim}·${C.reset} ${stateStyled}`);
    }
    const kr = srv.keyringStatus();
    if (!kr.available && kr.warning) {
      plain.push(kr.warning);
      styled.push(`${C.warn}${kr.warning}${C.reset}`);
    }
    return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
  }

  if (sub === 'add' || sub === 'set' || sub === 'set-key') {
    const rawId = rest[0] || '';
    if (!rawId) return { ok: false, out: sayErr('Usage: comedy keys add <provider> (run comedy keys list --all to see every provider).') };
    const p = findProvider(rawId);
    if (!p) return { ok: false, out: sayErr(`Unknown provider “${rawId}”. Run comedy keys list --all to see every provider.`) };
    if (rest.length > 1) return { ok: false, out: sayErr(`Don’t pass an API key on the command line (shell history records it). Run comedy keys add ${p.id} and paste it at the hidden prompt or pipe it on stdin.`) };
    const key = await readSecret(`Enter API key for ${p.name} (input hidden): `);
    if (!key) return { ok: false, out: say('No key entered; nothing was saved.') };
    const res = await srv.setApiKey(p.id, key);
    return { ok: true, out: say(`Saved API key for ${res.name} (${res.id})`, `${C.ok}Saved API key for ${res.name} (${res.id})${C.reset}`) };
  }

  if (sub === 'remove' || sub === 'rm' || sub === 'delete' || sub === 'clear' || sub === 'clear-key') {
    const rawId = rest[0] || '';
    if (!rawId) return { ok: false, out: sayErr('Usage: comedy keys remove <provider>') };
    const p = findProvider(rawId);
    if (!p) return { ok: false, out: sayErr(`Unknown provider “${rawId}”. Run comedy keys list --all to see every provider.`) };
    if (!p.saved) return { ok: true, out: say(`No saved API key for ${p.name} (${p.id})`) };
    let ok = yes;
    if (!ok) {
      if (askConfirm) ok = await askConfirm(`Remove the saved API key for ${p.name} (${p.id})? (y/N): `);
      else {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        ok = await askOn(rl)(`Remove the saved API key for ${p.name} (${p.id})? (y/N): `);
        rl.close();
      }
    }
    if (!ok) return { ok: true, out: say('Cancelled') };
    const res = await srv.setApiKey(p.id, '');
    return { ok: true, out: say(`Removed saved API key for ${res.name} (${res.id})`, `${C.ok}Removed saved API key for ${res.name} (${res.id})${C.reset}`) };
  }

  return { ok: false, out: sayErr('Usage: comedy keys [list [--all] | add <provider> | remove <provider>]') };
}

function cliFmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

// Local Ollama model management (shared by `comedy models` and `/models` in chat).
// Mirrors the app's Models screen: list (size + loaded state), pull (Download Guard ask, never skipped by --yes),
// delete (asks first), unload, and use (in chat).
async function cliManageOllama(args, { yes = false, askConfirm = null, onUse = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
  const [rawSub = 'list', ...rest] = args;
  const sub = String(rawSub || 'list').toLowerCase();
  const target = rest.join(' ').trim();
  const askOnce = async (q) => {
    if (askConfirm) return askConfirm(q);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ok = await askOn(rl)(q);
    rl.close();
    return ok;
  };

  if (sub === 'list' || sub === 'ls' || sub === 'local' || sub === 'ollama') {
    const r = await srv.ollamaModels();
    if (!r.ok) return { ok: false, out: say(`Can’t reach Ollama at ${r.url} (${r.error}). Start the Ollama app, then try again.`) };
    if (!r.models.length) {
      return { ok: true, out: say(`Ollama is running at ${r.url}.\nNo local models installed. Pull one with: comedy models pull <name>`) };
    }
    const plain = [`Ollama is running at ${r.url}.`];
    const styled = [`${C.muted}Ollama is running at ${r.url}.${C.reset}`];
    for (const m of r.models) {
      const sizeStr = cliFmtBytes(m.size);
      const meta = [m.params, m.quant, sizeStr, m.loaded ? 'loaded' : 'not loaded'].filter(Boolean).join(' · ');
      const badge = m.loaded ? `${C.ok}loaded${C.reset}` : `${C.dim}not loaded${C.reset}`;
      const details = [m.params, m.quant, sizeStr].filter(Boolean).join(' · ');
      plain.push(`  ${m.name} · ${meta}`);
      styled.push(`  ${m.loaded ? `${C.ok}●${C.reset}` : `${C.faint}○${C.reset}`} ${C.accentSoft}${m.name}${C.reset}${details ? ` ${C.muted}${details}${C.reset}` : ''} ${C.faint}·${C.reset} ${badge}`);
    }
    return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
  }

  if (sub === 'pull' || sub === 'download') {
    if (!target) return { ok: false, out: sayErr('Usage: comedy models pull <name> (for example qwen3:8b)') };
    // Look up local Ollama only (never a network download lookup) to show current size if updating an installed model.
    const existing = (await srv.ollamaModels({ timeout: 2000 })).models.find((m) => m.name === target);
    const sizeText = existing?.size
      ? `currently ${cliFmtBytes(existing.size)} on disk; models are usually several GB`
      : 'size varies, usually several GB';
    const box = formatApprovalBox({
      reason: 'DOWNLOAD DETECTED',
      tool: 'ollama pull',
      args: { model: target },
      note: `Downloads “${target}” from the Ollama library (ollama.com) onto this computer (${sizeText}).`,
    });
    if (box.banner) console.log(box.banner);
    // Download Guard: NEVER skipped by --yes.
    const ok = await askOnce(box.ask);
    if (!ok) return { ok: false, out: say('Not downloaded') };
    let lastStatus = '';
    let lastPct = -1;
    try {
      await srv.ollamaPull(target, {
        onProgress: (j) => {
          const st = String(j.status || '');
          if (j.total > 0) {
            const pct = Math.min(100, Math.round(((j.completed || 0) / j.total) * 100));
            if (st !== lastStatus || pct >= lastPct + 20 || pct === 100) {
              lastStatus = st;
              lastPct = pct;
              console.log(`${C.dim}  ${st} — ${cliFmtBytes(j.completed || 0)} / ${cliFmtBytes(j.total)} (${pct}%)${C.reset}`);
            }
          } else if (st && st !== lastStatus) {
            lastStatus = st;
            lastPct = -1;
            console.log(`${C.dim}  ${st}${C.reset}`);
          }
        },
      });
      return { ok: true, out: say(`${target} is ready.`, `${C.ok}${target} is ready.${C.reset}`) };
    } catch (e) {
      return { ok: false, out: sayErr(`Couldn’t download ${target}: ${e.message}`) };
    }
  }

  if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
    if (!target) return { ok: false, out: sayErr('Usage: comedy models delete <name>') };
    const ok = yes || await askOnce(`Delete “${target}”? The model files will be removed from this computer. You can download it again later. (y/N): `);
    if (!ok) return { ok: true, out: say('Cancelled') };
    try {
      await srv.ollamaDelete(target);
      return { ok: true, out: say(`${target} deleted`, `${C.ok}${target} deleted${C.reset}`) };
    } catch (e) {
      return { ok: false, out: sayErr(`Couldn’t delete ${target}: ${e.message}`) };
    }
  }

  if (sub === 'unload') {
    if (!target) return { ok: false, out: sayErr('Usage: comedy models unload <name>') };
    try {
      await srv.ollamaUnload(target);
      return { ok: true, out: say(`${target} unloaded`, `${C.ok}${target} unloaded${C.reset}`) };
    } catch (e) {
      return { ok: false, out: sayErr(`Couldn’t unload ${target}: ${e.message}`) };
    }
  }

  if (sub === 'use' && onUse) {
    if (!target) return { ok: false, out: sayErr('Usage: /models use <name>') };
    return { ok: true, out: await onUse(target) };
  }

  return { ok: false, out: sayErr(`Usage: ${onUse ? '/models [list | pull <name> | delete <name> | unload <name> | use <name>]' : 'comedy models [list | local | pull <name> | delete <name> | unload <name>]'}`) };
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
  if (toolName === 'screen_capture') return 'SEES YOUR SCREEN'; // (asked before every capture: public/approval.js)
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
  if (CLI_MCP.has(toolName)) return `MCP TOOL from "${CLI_MCP.get(toolName).label}"`; // Comedy Harness cannot tell what it does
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

// A request to build an app (and not to leave out the installer), read as the app reads it, so the prompt's shipping
// rule and the checks before "done" agree (public/turnloop.js).
const isBuildRequest = shipRequest;

// ---- the saved chat: the terminal's chats are saved with the app's (data/sessions), in the app's own format, so
// they show in the app's sidebar and either one can carry on with them (comedy -c, --resume, or opening it in the
// app). Only what was said and done is kept, not the harness's own reminders.
const cliId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
function cliRecorder({ workspace, model, mode, perm, noSave, from, title, automation, id }) {
  const s = from || {
    id: id || srv.newId(), title: title || NEW_CHAT, created: Date.now(), updated: Date.now(), source: automation ? 'automation' : 'cli', ...(automation ? { automation: true, automationId: automation } : {}),
    model: model ? { provider: model.provider, name: model.name } : null, mode, think: srv.settings.think || 'on', permission: perm,
    checkoutMode: 'local', workspace: workspace || '', messages: [], activeLeaf: null, todos: [], artifacts: [], fileChanges: [], subagentLogs: [], allowedTools: [], pinned: false,
    ...(workspace ? {} : { noFolder: true, noProject: true }),
  };
  ensureIds(s, { idGen: cliId });
  CLI_RUN.chatId = s.id; // the spend-cap scan excludes this chat: its own run's spend is counted once, live
  let timer = null;
  const save = async () => {
    clearTimeout(timer); timer = null;
    if (noSave || !s.messages.length) return;
    s.updated = Date.now();
    try { await srv.writeSession(s); } catch (e) { console.error(`${C.dim}(couldn’t save this chat: ${e.message})${C.reset}`); }
  };
  const soon = () => { if (!timer) timer = setTimeout(save, 1500); };
  return {
    get id() { return s.id; },
    noSave: !!noSave,
    session: s,
    user(text, attachments = []) {
      const id = cliId();
      const recAtt = Array.isArray(attachments) && attachments.length ? { attachments: attachments.map(({ id: aid, name, mime, kind, format, size, duration, width, height, frames, text: atext, data, no, path: apath, hearing, soundPic, hearingError, pages, scan, cut, files, skipped, sight, sightCompanion, sightSummary }) => ({ id: aid, name, mime, kind, ...(no ? { no } : {}), ...(apath && (kind === 'folder' || hearing || hearingError) ? { path: apath } : {}), ...(hearing ? { hearing } : {}), ...(soundPic ? { soundPic } : {}), ...(sight ? { sight } : {}), ...(sightCompanion ? { sightCompanion } : {}), ...(sightSummary ? { sightSummary } : {}), ...(hearingError ? { hearingError } : {}), ...(format ? { format } : {}), ...(size != null ? { size } : {}), ...(duration != null ? { duration } : {}), ...(width != null ? { width } : {}), ...(height != null ? { height } : {}), ...(Array.isArray(frames) && frames.length ? { frames } : {}), ...(Array.isArray(pages) && pages.length ? { pages } : {}), ...(scan ? { scan } : {}), ...(cut ? { cut } : {}), ...(files != null ? { files } : {}), ...(Array.isArray(skipped) && skipped.length ? { skipped } : {}), ...(atext ? { text: atext } : {}), ...(data ? { data } : {}) })) } : {};
      appendMessage(s, { id, role: 'user', content: text, ...recAtt, ts: Date.now() }, { idGen: cliId });
      if (isUnnamed(s.title)) s.title = text.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Terminal chat';
      soon();
      return id;
    },
    assistant(reply, m, routedFrom = '') {
      const msg = appendMessage(s, { id: cliId(), role: 'assistant', content: reply.content || '', reasoning: reply.reasoning || '', toolCalls: (reply.toolCalls || []).map((t) => ({ id: t.id, name: t.name, args: t.args || {} })),
        model: m ? { provider: m.provider, name: m.name, ...(routedFrom ? { routedFrom } : {}) } : null, ts: Date.now(), ...(reply.usage ? { usage: reply.usage } : {}), ...(reply.thinkingBlocks?.length ? { thinkingBlocks: reply.thinkingBlocks } : {}) }, { idGen: cliId });
      soon();
      return msg;
    },
    drop(msg) { // a reply the harness set aside (public/turnloop.js): out of the saved chat again
      const i = msg ? s.messages.lastIndexOf(msg) : -1;
      if (i < 0) return;
      s.messages.splice(i, 1);
      if (s.activeLeaf === msg.id) s.activeLeaf = msg.parentId ?? null;
      soon();
    },
    tool(tc, content, ok, meta) {
      appendMessage(s, { id: cliId(), role: 'tool', toolCallId: tc.id, toolName: tc.name, content: String(content).slice(0, 20000), ok, ts: Date.now(), ...(meta?.shot ? { shot: meta.shot } : {}), ...(meta?.shotSight ? { shotSight: true } : {}) }, { idGen: cliId }); // the newest screenshot stays in the chat (view_chat_image shows it again), as the app keeps it
      for (const fc of meta?.fileChanges || []) { const k = fc.relPath || fc.path; const i = s.fileChanges.findIndex((x) => (x.relPath || x.path) === k); if (i >= 0) s.fileChanges[i] = { ...fc, status: s.fileChanges[i].status === 'added' ? 'added' : fc.status }; else s.fileChanges.push(fc); }
      if (meta?.artifact) s.artifacts.push(meta.artifact);
      soon();
    },
    branchFrom(messageId, newMsg = null, bOpts = {}) {
      const r = branchFrom(s, messageId, newMsg, { ...bOpts, idGen: cliId });
      soon();
      return r;
    },
    switchTo(leaf) {
      const r = switchTo(s, leaf);
      if (r.ok) soon();
      return r;
    },
    todos(list) { s.todos = list; soon(); },
    // What was sent while the AI worked, where it was read (the app shows it as one of your messages).
    said(items) {
      for (const x of items) appendMessage(s, { id: cliId(), role: 'event', kind: 'steer', steer: typeof x === 'string' ? 'steer' : x.kind || 'steer', content: String(typeof x === 'string' ? x : x.text), from: 'terminal', ts: Date.now() }, { idGen: cliId });
      soon();
    },
    save,
  };
}
// A saved chat (the app's or the terminal's) as the CLI's history: ONLY the active root->leaf path
// goes to the model (public/sessiontree.js; backward compatible with old linear sessions).
async function cliHistory(s, model) {
  const out = [];
  const local = model?.provider === 'ollama';
  const active = pathTo(s);
  const results = new Map(active.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  // An earlier message keeps its attachments, as in the app (attachmentText + buildAttachmentParts): file text and
  // folder trees inline, pictures for a model that sees them, Sound Sheets. The latest few user messages carry full
  // media; older pictures go as a one-line note (Settings: older pictures on request), within the app's size limits.
  const providerInfo = srv.PROVIDER_MAP[model?.provider];
  const modelMeta = providerInfo?.models?.find((x) => x.id === model?.name);
  let capsModel = modelMeta && model?.vision === undefined && !model?.caps ? { ...model, ...(modelMeta.vision ? { vision: 1 } : {}) } : model;
  if (local && capsModel?.vision === undefined && !capsModel?.caps) capsModel = { ...capsModel, caps: await cliOllamaCaps(capsModel) };
  const visionOk = supportsVision(capsModel);
  const numbers = numberImages(active);
  const recentUsers = new Set(active.filter((m) => m.role === 'user' && !m.hidden).slice(-6)); // HIDDEN_NOTES_FOR in the app
  const oldPicsOn = srv.settings.oldPicsOnRequest !== false;
  for (const m of active) {
    if (m.role === 'event' && m.kind === 'steer' && m.from === 'terminal') out.push({ role: 'user', content: steerNote([{ kind: m.steer, text: m.content }]) }); // (the app keeps its own copy as a note)
    else if (m.role === 'user' && !m.hidden) {
      const atts = m.attachments || [];
      const recent = recentUsers.has(m);
      let text = [quotesNote(m.quotes), String(m.content || '')].filter(Boolean).join('\n');
      for (const a of atts) {
        if (a.kind === 'text') text += `\n\n<attachment name="${a.name}">\n${cutText(a.text || '').text}\n</attachment>`;
        if (a.kind === 'folder') text += `\n\n<folder path="${a.path}">\n${cutText(a.text || '').text}\n</folder>\n[The user added this folder to the chat. Read the files in it with read_file, list_dir, find_files and search_files, using full paths.]`;
      }
      const oldPics = !recent && oldPicsOn && visionOk;
      const { parts: mediaParts, textNotes } = buildAttachmentParts(atts, capsModel, { numbers, recent, oldPics, videoFrames: srv.settings?.videoFrames !== false, perPicture: !local, canListen: true });
      for (const note of textNotes) text += `\n\n${note}`;
      const msg = { role: 'user', content: text };
      if (local) { // Ollama's pictures ride beside the text, not as parts between it
        const imgs = mediaParts.filter((p) => p?.type === 'image_url' && p.image_url?.url).map((p) => String(p.image_url.url).replace(/^data:[^,]*,/, ''));
        if (imgs.length) msg.images = imgs;
      } else if (mediaParts.length) {
        msg.content = [{ type: 'text', text: text || ' ' }, ...mediaParts];
      }
      out.push(msg);
    }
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
// The chats in a folder, newest first (the app's and the terminal's). Archived chats are hidden unless asked for
// (comedy sessions --archived); resuming one by id still works.
async function cliChatsIn(workspace, { archived = false } = {}) {
  const key = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return (await srv.allSessions()).filter((s) => !s.subagent && !!s.archived === archived && key(s.workspace) === key(workspace) && (s.messages || []).some((m) => m.role === 'user'))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updated || 0) - (a.updated || 0));
}
const cliAgo = (t) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)}m ago` : s < 129600 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)} days ago`; };

// The next-step box at the end of a job: the recap, then the question with its answers (1 or 2 at the prompt).
function cliNextStep(box) {
  const recap = box.by === 'harness' ? recapSentences(box).join(' ') : box.recap;
  const width = Math.max(40, Math.min(96, (process.stdout.columns || 80) - 6));
  const wrap = (t) => { const out = []; let cur = ''; for (const w of String(t).split(/\s+/)) { if ((cur + ' ' + w).trim().length > width) { out.push(cur); cur = w; } else cur = `${cur} ${w}`.trim(); } if (cur) out.push(cur); return out; };
  const lines = [...(recap ? wrap(recap).map((l) => `${box.by === 'harness' ? C.muted : C.text}${l}${C.reset}`) : [])];
  if (box.ask) lines.push(...wrap(box.ask).map((l) => `${C.bold}${C.text}${l}${C.reset}`), ...(box.actions || []).map((x, i) => `  ${C.accentSoft}${i + 1}.${C.reset} ${C.text}${x}${C.reset}${i === 0 ? ` ${C.dim}(recommended)${C.reset}` : ''}`));
  if (!lines.length) return;
  console.log(`\n${C.rule}\u256d\u2500${C.reset} ${C.dim}Next Step${C.reset}\n${lines.map((l) => `${C.rule}\u2502${C.reset} ${l}`).join('\n')}\n${C.rule}\u2570\u2500${C.reset}${box.ask && box.actions?.length ? ` ${C.dim}type 1${box.actions.length > 1 ? ' or 2' : ''} to answer${C.reset}` : ''}`);
  cliNextActions = box.ask ? [...(box.actions || [])] : [];
}
// The harness's own tools in the terminal: the task list, a question, a memory, earlier chats and helpers.
async function cliHarnessTool(tc, { model, workspace, mode, perm, askFn, signal, rec, helper, turnId, skillAllow = null, skillSkip = null, skillNames = null, setMode }) {
  const a = tc.args || {};
  if (VIDEO_TOOLS.includes(tc.name)) return { ok: true, output: VIDEO_TOOLS_NEED_APP }; // (not a failure to retry: the answer is to say so)
  if (tc.name === 'enter_plan_mode') {
    if (helper) return { ok: false, output: 'Error: helpers cannot change chat mode.' };
    await setMode?.('plan');
    const why = String(a.reason || '').trim();
    console.log(`  ${C.dim}Mode → plan${why ? ` (${why})` : ''}${C.reset}`);
    return { ok: true, output: `Switched this chat into read-only Plan mode${why ? ` (${why})` : ''}. Explore the codebase and call exit_plan_mode when your plan is ready.` };
  }
  if (tc.name === 'exit_plan_mode') {
    if (helper) return { ok: false, output: 'Error: helpers cannot change chat mode.' };
    const plan = String(a.plan || '').trim();
    if (!plan) return { ok: false, output: 'Error: plan is required.' };
    const title = String(a.title || '').trim();
    const heading = title ? `Plan: ${title}` : 'Plan';
    console.log(`\n${C.rule}\u256d\u2500${C.reset} ${C.bold}${C.accentSoft}${heading}${C.reset}\n${renderMarkdown(plan)}\n${C.rule}\u2570\u2500${C.reset}`);
    const ok = askFn ? await askFn(`${C.accent}Approve this plan and switch to Agent Mode? (y/N): ${C.reset}`, signal, { tool: 'exit_plan_mode', input: { title, plan }, reason: 'Approve the plan and switch to Agent Mode', eachTime: true }) : false;
    if (ok) {
      await setMode?.('agent');
      console.log(`  ${C.dim}Mode → agent${C.reset}`);
      return { ok: true, output: 'Plan approved. Switched back to Agent mode; go ahead and implement the plan step by step.' };
    }
    return { ok: true, output: 'Plan shown to the user, who did not approve switching to Agent mode yet. Stay in Plan mode and wait for their feedback or revisions.', stop: true };
  }
  if (tc.name === 'list_agents') {
    const helpers = cliHelpers.map((h) => `- helper "${h.name || h.id}" [${h.status || 'running'}]${h.background ? ' (background)' : ''}${h.branch ? ` (branch ${h.branch})` : ''}: ${String(h.task || '').slice(0, 100)}`);
    let bg = [];
    try { bg = (listBg({ data: srv.DATA }) || []).map((b) => `- background ${b.id} [${b.status}]: ${String(b.prompt || '').slice(0, 100)}`); } catch { /* ignore */ }
    const all = [...helpers, ...bg];
    return { ok: true, output: all.length ? all.join('\n') : 'No helper or background agents running right now.' };
  }
  if (tc.name === 'start_session') return { ok: true, output: FORK_CLI_TEXT }; // public/forks.js: the app's
  if (tc.name === 'hand_off_task') return { ok: true, output: HANDOFF_CLI_TEXT };
  if (tc.name === 'wrap_up') { // shown under the job's last answer (cliNextStep)
    const box = normalizeWrapUp(a);
    if (!box) return { ok: false, output: 'Error: wrap_up needs a recap (two or three short sentences).' };
    if (!helper) cliTurnWrap = box;
    return { ok: true, output: WRAP_UP_DONE };
  }
  if (tc.name === 'mark_chapter') {
    const title = chapterTitle(a);
    if (!title) return { ok: false, output: 'Error: mark_chapter needs a title (a short noun phrase).' };
    if (!helper) console.log(`\n${C.rule}\u2500\u2500${C.reset} ${C.bold}${C.accentSoft}${title}${C.reset} ${C.rule}${'\u2500'.repeat(Math.max(4, Math.min(60, (process.stdout.columns || 80) - title.length - 8)))}${C.reset}`);
    return { ok: true, output: CHAPTER_DONE(title) };
  }
  if (tc.name === 'listen_to_sound') return cliListen(a, rec);
  if (tc.name === VIEW_IMAGE_TOOL) return cliViewImage(a, rec, model);
  if (tc.name === 'todo_write') {
    const now = rec?.session?.todos || [];
    const before = new Map(now.map((t) => [t.content, t.status]));
    const change = changeSteps(now, a);
    const todos = change.steps;
    for (const t of todos) { // your TaskCreated / TaskCompleted hooks (not waited for)
      if (!before.has(t.content)) cliHooks('TaskCreated', { session_id: rec?.id || 'cli', task: t.content, status: t.status }, workspace).catch(() => {});
      if (t.status === 'completed' && before.get(t.content) !== 'completed') cliHooks('TaskCompleted', { session_id: rec?.id || 'cli', task: t.content }, workspace).catch(() => {});
    }
    rec?.todos(todos);
    console.log(formatTodoList(todos));
    return { ok: true, output: stepsAnswer(change) };
  }
  if (tc.name === 'ask_user') { // with what each option means, its preview, the recommended one, several picks, several questions (public/turnend.js)
    const specs = askSpecs(a);
    if (!specs.length) return { ok: false, output: 'Error: ask_user needs a question (or a questions list of 2 to 4, each with its question).' };
    const pre = (t) => t.split('\n').slice(0, 12).map((l) => `       ${C.faint}\u2502${C.reset} ${C.dim}${l.slice(0, 110)}${C.reset}`).join('\n');
    if (!helper) cliHookBg('Notification', { kind: 'ok', message: specs.map((x) => x.question).join(' \u00b7 ').slice(0, 1000) });
    if (cliAskOver) return cliAskOver(specs, signal); // an IDE asks in its own window
    const answers = [];
    for (const [i, spec] of specs.entries()) {
      const rows = spec.options.map((o, j) => `  ${C.accentSoft}${j + 1}.${C.reset} ${C.text}${o.label}${C.reset}${o.recommended ? ` ${C.ok}(recommended)${C.reset}` : ''}${o.description ? `\n     ${C.muted}${o.description}${C.reset}` : ''}${o.preview ? `\n${pre(o.preview)}` : ''}`);
      const head = specs.length > 1 ? `Question ${i + 1} of ${specs.length}${spec.header ? ` (${spec.header})` : ''}:` : 'Question:';
      console.log(`\n${C.bold}${C.accent}${head}${C.reset} ${C.text}${spec.question}${C.reset}${rows.length ? `\n${rows.join('\n')}` : ''}${spec.multi ? `\n${C.dim}(several can be picked: type their numbers, like 1,3)${C.reset}` : ''}${specs.length > 1 && i < specs.length - 1 ? `\n${C.dim}(Enter on its own skips this one)${C.reset}` : ''}`);
      const ans = await cliAskText(`${C.accent}answer\u276f${C.reset} `, signal);
      if (!ans && (specs.length === 1 || signal?.aborted)) return { ok: false, output: 'The user did not answer (no one at the terminal, or stopped). Decide yourself if you can, and say what you assumed.' };
      const picks = ans ? askPicksFrom(spec, ans) : null;
      answers.push(picks ? askAnswerText(spec, picks) : ans || '');
    }
    if (!answers.some(Boolean)) return { ok: false, output: 'The user did not answer. Decide yourself if you can, and say what you assumed.' };
    return { ok: true, output: askAnswersText(specs, answers) };
  }
  if (tc.name === 'remember') {
    const lastUser = cliGoals.at(-1) || '';
    const v = vetMemory({ text: a.text, category: a.category }, { userText: lastUser, source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    const list = [...(srv.settings.memories || [])];
    const project = cliMemScope(workspace, a.scope, v.category);
    const entry = { id: cliId(), text: v.text, category: v.category, source: 'agent', created: Date.now(), ...(project ? { project } : {}) };
    entry.topic = topicForMemory(entry);
    list.push(entry);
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
    return { ok: true, output: list.length ? list.map((x) => `${x.id} [${x.topic || topicForMemory(x)}, ${x.category}${x.project ? ', this project' : ''}] ${x.text}`).join('\n') : 'No memories yet.' };
  }
  if (tc.name === 'memory_read') {
    const x = (srv.settings.memories || []).find((k) => k.id === a.id);
    return x ? { ok: true, output: JSON.stringify({ id: x.id, text: x.text, topic: x.topic || topicForMemory(x), category: x.category, scope: x.project ? 'project' : 'global', project: x.project || undefined, savedBy: x.source, created: new Date(x.created || 0).toISOString(), paused: !!x.muted }, null, 2) } : { ok: false, output: `Error: there is no memory with id ${a.id}.` };
  }
  if (tc.name === 'memory_write') {
    const v = vetMemory({ text: a.text, category: a.category }, { userText: cliGoals.at(-1) || '', source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    const list = [...(srv.settings.memories || [])];
    const at = a.id ? list.findIndex((k) => k.id === a.id) : -1;
    if (a.id && at < 0) return { ok: false, output: `Error: there is no memory with id ${a.id}.` };
    const project = cliMemScope(workspace, a.scope, v.category);
    if (at >= 0) {
      const updated = { ...list[at], text: v.text, category: v.category, updated: Date.now(), ...(project ? { project } : {}) };
      updated.topic = topicForMemory(updated);
      list[at] = updated;
    } else {
      const entry = { id: cliId(), text: v.text, category: v.category, source: 'agent', created: Date.now(), ...(project ? { project } : {}) };
      entry.topic = topicForMemory(entry);
      list.push(entry);
    }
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
    // The same pipeline as the app's (server.js recallFromIndex): period words become a date range, filters narrow it.
    const found = await srv.recallFromIndex(String(a.query || '').slice(0, 500), rec?.id, workspace, { queries: Array.isArray(a.queries) ? a.queries.map(String) : undefined, project: a.project, tag: a.tag, archived: a.archived, from: a.from, to: a.to });
    if (!found.length) return { ok: true, output: 'No earlier chat matches that.' };
    return { ok: true, output: `${found.slice(0, 5).map((r, i) => `[${i + 1}] Chat "${r.title || 'Chat'}" (id ${r.id}, ${cliAgo(r.updated || 0)}), ${r.role === 'summary' ? 'from the summary of its compacted part' : `${r.role} wrote${r.at ? ` (message ${r.at})` : ''}`}:\n${String(r.snippet || '').slice(0, 1500)}${r.answer ? `\nAnswer: ${r.answer}` : ''}${r.notes ? `\nIts notes: ${r.notes}` : ''}`).join('\n\n')}\n\n(Earlier chats can be out of date. Use only what matches what the user means. Read around a hit with read_chat: its chat id and message number are given.)` };
  }
  if (tc.name === 'read_chat') {
    const r = await srv.readChatMessages(a.chat, a);
    return { ok: r.ok, output: r.output };
  }
  // The notes other chats kept (readChatNotesTool in public/app.js): the same list and the same full read, from the
  // same scratchpad files through the server's own helpers.
  if (tc.name === 'read_chat_notes') {
    try {
      if (a.chat) {
        const id = String(a.chat).trim();
        const [s, notes] = await Promise.all([srv.readSession(id), readChatNotes(srv.scratchDirFor(id))]);
        if (!s && !notes.mtime) return { ok: false, output: `Error: there is no chat with id ${id}. Call read_chat_notes without chat to list them.` };
        const title = s?.title || '';
        const files = (notes.files || []).filter((f) => f !== 'context.md');
        if (!notesHaveContent(notes.text)) return { ok: true, output: `Chat “${title}” kept no notes.${files.length ? ` Its scratchpad has: ${files.join(', ')}.` : ''} search_chats finds what was said in it.` };
        return { ok: true, output: `Notes of chat “${title}” (${s?.workspace ? `folder ${s.workspace}, ` : ''}last changed ${new Date(notes.mtime || s?.updated || 0).toDateString()}; ${notes.path}):\n${notes.text}${files.length ? `\n\nOther files in its scratchpad: ${files.join(', ')}` : ''}\n\n(Notes can be out of date: what the user says now wins.)` };
      }
      const results = await srv.findChatNotes({ query: String(a.query || '').slice(0, 500), workspace, exclude: rec?.id || '', max: 8 });
      return { ok: true, output: results.length ? `Chats that kept notes, best match first:\n${results.map((r) => `- [${r.id}] “${r.title}” (${new Date(r.updated).toDateString()}${r.sameProject ? ', this project' : ''}): ${r.excerpt}`).join('\n')}\n\nRead one in full with read_chat_notes and its chat id.` : 'No other chat kept notes that match.' };
    } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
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
  if (tc.name === 'cron_create') {
    if (!cliLoopsApi) return { ok: false, output: 'Error: recurring loops need an open interactive chat (comedy chat), not a one-shot comedy run. Use schedule_task or schedule_wakeup to schedule work after this command exits.' };
    if (!a.prompt) return { ok: false, output: 'Error: prompt is required.' };
    try {
      const e = cliLoopsApi.start(rec?.id || CLI_RUN.chatId || 'cli', a.interval || '5m', a.prompt, a.max_runs || 20);
      return { ok: true, output: `Started recurring session loop ${e.id}: every ${e.interval} (up to ${e.maxRuns} runs) while this chat stays open. Stop with cron_delete({"id":"${e.id}"}).` };
    } catch (err) { return { ok: false, output: `Error: ${err.message}` }; }
  }
  if (tc.name === 'cron_list') {
    if (!cliLoopsApi) return { ok: true, output: 'No active recurring loops: loops need an open interactive chat (comedy chat), not a one-shot comedy run.' };
    const list = cliLoopsApi.list(rec?.id || CLI_RUN.chatId || 'cli');
    return { ok: true, output: list.length ? list.map((l) => `- ${l.id}: every ${l.interval} (${l.runs}/${l.maxRuns} runs) — "${l.prompt.slice(0, 120)}"`).join('\n') : 'No active recurring loops in this chat.' };
  }
  if (tc.name === 'cron_delete') {
    if (!cliLoopsApi) return { ok: true, output: 'No active recurring loops: loops need an open interactive chat (comedy chat), not a one-shot comedy run.' };
    const n = cliLoopsApi.stop(String(a.id || ''), rec?.id || CLI_RUN.chatId || 'cli');
    return { ok: true, output: n ? `Stopped ${n} loop(s).` : `No active loop matching "${a.id}".` };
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
    const isBg = !!(a.background || def?.background) && !a.review;
    const name = String(def?.name || a.agent || a.role || 'helper');
    const entry = {
      id: tc.id || `helper_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      task,
      status: 'running',
      background: isBg,
      branch: '',
      startedAt: Date.now(),
      finishedAt: 0,
      output: '',
      promise: null,
    };
    if (!a.review) cliHelpers.push(entry);
    const runHelper = async () => {
      const rawSubModel = def?.model ? (await getAvailableCliModel(def.model)) || model : model;
      const subModel = isVirtualModel(rawSubModel) ? (await cliResolvePhysical(rawSubModel, { text: task, mode: 'agent' })) || model : rawSubModel;
      // Its own Git copy (lib/worktrees.js), so its changes come back as a branch.
      let wt = null;
      if (!a.review && (a.isolation === 'worktree' || def?.isolation === 'worktree')) {
        try { wt = await srv.createHelperWorktree(workspace, def?.name || 'helper', { sparsePaths: def?.sparsePaths || [], symlinkDirectories: def?.symlinkDirectories || [] }); }
        catch (e) { entry.status = 'failed'; entry.finishedAt = Date.now(); entry.output = `Error: ${e.message}`; return { ok: false, output: entry.output }; }
        entry.branch = wt.branch || '';
      }
      const where = wt ? `${wt.path} (your own Git copy of the project, on the branch ${wt.branch}, from its last commit; change files only there)` : workspace;
      if (!isBg) console.log(`  ${C.accent}\u25cf${C.reset} ${C.bold}${C.text}delegate_task${C.reset}${def ? ` ${C.accentSoft}${def.name}${C.reset}` : ''} ${C.muted}${task.split('\n')[0].slice(0, 120)}${C.reset}${wt ? ` ${C.faint}(worktree: ${wt.branch})${C.reset}` : ''}`);
      const memsAll = def?.memory === 'user' ? cliMemories(workspace, 'global') : def?.memory === 'project' ? cliMemories(workspace) : [];
      const mems = memsAll.length ? selectMemoriesForPrompt(memsAll, task, { workspace }).items : [];
      const sys = `You are ${def ? `the "${def.name}" helper agent` : 'a helper agent'} of Comedy Harness CLI with your own fresh context. Working folder: ${where}. Do this one task completely with your tools, check it, then end with a short report of what you did and found (the agent that sent you reads it).\n${aiLanguageLine(srv.settings.language) || ''}${def?.body ? `\n\nYour own instructions:\n${def.body}` : ''}${mems.length ? `\n\nWhat is remembered about the user:\n${mems.map((x) => `- ${x.text}`).join('\n')}` : ''}`;
      // Its tools: the file's list, less the ones it may not use and other MCP servers' tools; its preset never above ours.
      const slug = (x) => String(x).toLowerCase().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      let only = def?.tools || null;
      if (def?.disallowedTools?.length || def?.mcpServers?.length) {
        only = (only || cliModeTools('agent', workspace, { helper: true }).map((t) => t.name)).filter((n) => !def.disallowedTools.includes(n) && (!n.startsWith('mcp_') || !def.mcpServers.length || def.mcpServers.some((x) => n.startsWith(`mcp_${slug(x)}_`))));
      }
      if (a.review) only = (only || cliModeTools('agent', workspace, { helper: true }).map((t) => t.name)).filter((n) => CLI_READ_ONLY.has(n) || ['run_command', 'manage_task'].includes(n)); // the teamwork reviewer looks and runs, it never edits
      const RANK = { ask: 0, reads: 1, sandbox: 2, workspace: 3, auto: 3, dontask: 3, all: 4 };
      const subPerm = def?.permissionMode && (RANK[def.permissionMode] ?? 9) <= (RANK[perm] ?? 0) ? def.permissionMode : perm;
      const subDocs = CLI_PROFILE === 'bare' || CLI_PROFILE === 'safe' ? '' : (await srv.projectDocsFor(wt ? wt.path : workspace, cliDocsBudget(subModel, { helper: true }))).text; // the project's Markdown files, for a helper too
      const sub = [{ role: 'system', content: subDocs ? `${sys}\n\n${subDocs}` : sys }, { role: 'user', content: task }];
      const subSummary = { value: '' }; // isolated rolling compaction for this helper (never touches main cliSummary)
      let note = '';
      await cliHooks('SubagentStart', { session_id: rec?.id || 'cli', agent_type: name, task: task.slice(0, 4000), isolated: !!wt }, workspace).catch(() => null);
      try {
        await runCliTurn({ model: subModel, messages: sub, workspace: wt ? wt.path : workspace, mode: 'agent', perm: subPerm, askFn: isBg ? (async () => false) : askFn, typed: task, signal, rec: null, turnId, maxTurns: def?.steps || 20, helper: true, only, ckChat: wt ? null : rec?.id, summaryRef: subSummary, skillAllow, skillSkip, skillNames, silent: isBg, effort: def?.effort || '' });
      } catch (e) {
        entry.status = 'failed'; entry.finishedAt = Date.now(); entry.output = `Error: ${e.message}`;
        return { ok: false, output: entry.output };
      } finally {
        if (wt) {
          const fin = await srv.finishHelperWorktree({ repo: wt.repo, root: wt.root, branch: wt.branch, base: wt.base, message: `Helper${def ? ` (${def.name})` : ''}: ${task.split('\n')[0].slice(0, 120)}` }).catch((e) => ({ error: e.message }));
          note = fin.error ? `[The helper's changes could not be put on a branch: ${fin.error}. They are still in ${wt.root}.]`
            : fin.changed ? `[The helper worked in its own Git copy. Its changes are committed on the branch ${fin.branch}:\n${fin.stat}\nThey are NOT in the working folder yet: merge them with run_command "git merge ${fin.branch}", or tell the user the branch name.]`
              : '[The helper worked in its own Git copy and changed nothing; the copy was removed.]';
        }
      }
      const last = [...sub].reverse().find((m) => m.role === 'assistant' && m.content);
      cliHooks('SubagentStop', { session_id: rec?.id || 'cli', agent_type: name, ok: !!last, result: String(last?.content || '').slice(0, 8000) }, workspace).catch(() => {});
      const res = a.review && last
        ? { ok: true, output: last.content } // the reviewer's own words: reviewVerdict (public/turnloop.js) reads how they start
        : { ok: !!last, output: `${last ? `The helper's report:\n${last.content}` : 'The helper finished without a report.'}${note ? `\n\n${note}` : ''}` };
      entry.status = res.ok ? 'done' : 'failed';
      entry.finishedAt = Date.now();
      entry.output = String(res.output || '').slice(0, 12000);
      return res;
    };
    if (isBg) {
      console.log(`  ${C.accent}\u25cf${C.reset} ${C.bold}${C.text}delegate_task${C.reset}${def ? ` ${C.accentSoft}${def.name}${C.reset}` : ''} ${C.muted}${task.split('\n')[0].slice(0, 120)}${C.reset} ${C.faint}(background)${C.reset}`);
      const p = runHelper().then((r) => {
        const ok = r?.ok !== false;
        const out = String(r?.output || '').slice(0, 12000);
        cliBgDone.push({ id: entry.id, name: entry.name, ok, output: out });
        const preview = out.replace(/^The helper's report:\s*/i, '').split(/\r?\n/).find((x) => x.trim()) || '';
        console.log(`  ${C.dim}Background helper “${entry.name}” ${ok ? 'finished' : 'failed'}${preview ? `: ${preview.slice(0, 100)}` : ''}${C.reset}`);
        if (rec?.session?.messages) {
          rec.session.messages.push({ id: cliId(), role: 'event', kind: 'helper', content: `Background helper ${entry.name} ${ok ? 'finished' : 'failed'}`, summary: String(r?.output || '').slice(0, 20000), ts: Date.now() });
          rec.save?.();
        }
        return r;
      }).catch((e) => {
        entry.status = 'failed'; entry.finishedAt = Date.now(); entry.output = `Error: ${e.message}`;
        cliBgDone.push({ id: entry.id, name: entry.name, ok: false, output: entry.output });
        console.log(`  ${C.dim}Background helper “${entry.name}” failed: ${String(e.message || e).slice(0, 100)}${C.reset}`);
      });
      entry.promise = p;
      return { ok: true, output: `Started the background helper "${name}". It works while you go on; its report comes back as a note when it is done. Do not wait for it or start it again.` };
    }
    return runHelper();
  }
  return { ok: false, output: `Error: ${tc.name} is not available in the terminal.` };
}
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
let cliAskText = async () => '';
let cliAskOver = null; // --question-prompt-tool stdio: ask_user goes out as a question_request event (lib/acp.js shows it)
// The interactive REPL: a person is at the terminal to answer the end-of-job pull-request question (host.askPr).
// Not --print/json/automation/ACP runs: those never ask it.
let cliInteractive = false;
let cliAsking = 0; // questions to the user that wait for an answer
// Block Cascade while a reply is being written (lib/blockcascade-cli.js): Ctrl+T then, or /block-cascade. Says why when it can't open.
async function cliBlockCascade(running = () => false) {
  const file = path.join(srv.DATA, 'blockcascade.json');
  let best = 0; try { best = Number(JSON.parse(fs.readFileSync(file, 'utf8')).best) || 0; } catch { /* none yet */ }
  const r = await playBlockCascade({ best, saveBest: (n) => { try { fs.writeFileSync(file, JSON.stringify({ best: n })); } catch { /* not kept */ } }, status: () => (cliAsking ? 'ask' : running() ? 'running' : 'idle') });
  return r.ok ? `Block Cascade: ${r.score.toLocaleString('en-US')} points.` : r.why === 'small' ? `Block Cascade needs a window of at least ${BLOCK_CASCADE_COLS} × ${BLOCK_CASCADE_ROWS} characters.` : r.why === 'no-terminal' ? 'Block Cascade needs a terminal window.' : '';
}
// Active only while an interactive `comedy chat` REPL is open ({ start, stop, list }); null in one-shot `comedy run`.
let cliLoopsApi = null;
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
  const { startGhLogin, ghLoginStatus, stopGhLogin } = await import('./lib/ghlogin.js');
  const l = await startGhLogin({ bin: gh.bin });
  if (l.status !== 'waiting') return { why: `GitHub CLI is installed, but signing in didn't start (${l.error || l.status}). They can run "gh auth login" themselves.` };
  console.log(`\n${C.bold}Sign in to GitHub:${C.reset} open ${C.accentSoft}${l.url}${C.reset} and enter ${C.bold}${l.code}${C.reset}\n${C.dim}(It goes on by itself once you are done. Ctrl+C stops.)${C.reset}`);
  while (ghLoginStatus().status === 'waiting' && !signal?.aborted) await new Promise((r) => setTimeout(r, 1000));
  if (signal?.aborted) { stopGhLogin(); return { why: 'GitHub CLI is installed, but they stopped signing in.' }; }
  gh = await probeGhCli(true);
  return gh.token ? { ready: true } : { why: `GitHub CLI is installed, but signing in didn't work (${ghLoginStatus().error}).` };
}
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
    try {
      // Your Elicitation hooks may answer for you (block = decline; updatedInput = the answer), as in the app.
      const h = await cliHookBg('Elicitation', { mcp_server_name: e.server, message: e.message, requested_schema: e.schema, mode: e.mode, url: e.url });
      const answer = h?.decision === 'block' ? { action: 'decline' } : h?.updatedInput && typeof h.updatedInput === 'object' ? { action: 'accept', content: h.updatedInput } : await cliAskElicitation(e);
      srv.answerElicitation(e.id, answer);
      cliHookBg('ElicitationResult', { mcp_server_name: e.server, action: answer.action, content: answer.content || {} });
    } catch { srv.answerElicitation(e.id, { action: 'cancel' }); } finally { cliElicitBusy = false; }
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
// line). The same rules as everywhere (public/approval.js) under --perm: a call that would need an OK is
// refused with the reason (there is no one to ask here), and the hard limits (the Sandbox, Download Guard) hold.
const SERVE_TOOLS = ['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'run_command', 'web_fetch', 'web_search'];
const SERVE_READ = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'web_fetch', 'web_search']);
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
      if (lim?.refuse || lim?.ask || decision !== 'run') { text(`Not run: ${lim?.refuse || lim?.ask || `this call needs the user’s OK under the "${perm === 'all' ? 'turbo' : perm}" permission preset, and comedy mcp serve has no one to ask. Start it with --perm turbo, or allow it with a rule (--allow).`}`, true); continue; }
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
// One turn in the terminal and the IDE sessions (ACP runs this on engine threads). The steps are the app's: one
// loop for every surface (public/turnloop.js runTurnLoop). This function says how each thing is done here: the
// wire-format history in `messages`, the saved chat (rec), the terminal and stream-json, and the tools in this process.
async function runCliTurn({ model, messages, workspace, mode, perm, askFn, joke, typed, hasAttachments = false, signal, rec, turnId, maxTurns = 25, helper = false, only = null, ckChat, summaryRef = null, sessionId = '', routedFrom = '', react: reactOpt, skillAllow = null, skillSkip = null, skillNames = null, setMode = null, silent = false, effort = '' }) {
  model = await cliWithVision(model); // tool screenshots and view_chat_image need to know whether this model sees (also on /retry and helpers)
  const onlyThese = (list) => (only ? list.filter((t) => only.includes(t.name) || (t.name === 'find_tool' && only.length > 3)) : list); // a custom helper agent's own tool list
  // Per-turn SKILL.md settings (public/app.js useSkill / run.skillAllow / run.skipTools / run.skillModel /
  // run.thinkBefore, and skill hooks via cliHookCtx.skills): held for this turn only and restored in finally.
  const turnSkill = {
    allow: new Set(skillAllow || []),
    skip: new Set(skillSkip || []),
    skills: new Set(skillNames || []),
    thinkSet: false,
    thinkBefore: '',
  };
  const lastRecUser = !helper ? [...(rec?.session?.messages || [])].reverse().find((m) => m.role === 'user') : null;
  if (lastRecUser && lastRecUser.id === turnId) {
    for (const a of lastRecUser.attachments || []) if (/^skill:/.test(a.name || '')) turnSkill.skills.add(a.name.slice(6));
  }
  const prevHookSkills = cliHookCtx.skills || [];
  const syncHookSkills = () => { cliHookCtx.skills = [...turnSkill.skills]; };
  syncHookSkills();
  // ReAct (public/react.js): a model without native tool calling works in the agent modes through JSON decisions,
  // with the small everyday set (no find_tool: the protocol is one action per reply, a long catalog only confuses it).
  let react = reactOpt ?? (isJob(mode) && !(await cliCanTools(model)));
  let allowed = (joke?.quiet ? [] : onlyThese(cliModeTools(mode, workspace, { helper, rec }))).filter((t) => !turnSkill.skip.has(t.name));
  if (react) allowed = allowed.filter((t) => reactTools(mode).includes(t.name) || (REACT_MORE.includes(t.name) && (cliActive.has(t.name) || TOOL_TRIGGERS.some(([n, re]) => n === t.name && re.test(typed || '')))));
  let lazy = mode !== 'chat' && allowed.some((t) => t.name === 'find_tool');
  const turn = { ...turnFlags(typed), created: [], chat: ckChat === undefined ? rec?.id : ckChat, id: turnId }; // what the user's own words allow (public/integrity.js); the server remembers what this run created; chat + id: file checkpoints
  const scratchHere = srv.scratchDirFor(rec?.id || 'cli'); // this chat's scratchpad (public/scratchpad.js)
  const folderAttDirs = (rec?.session?.messages || []).filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.kind === 'folder' && a.path).map((a) => a.path));
  const extraDirs = [...new Set([scratchHere, ...(rec?.session?.addedFolders || []), ...folderAttDirs].filter(Boolean))];
  const chatGrants = () => [...(Array.isArray(rec?.session?.allowedTools) ? rec.session.allowedTools : []), ...turnSkill.allow];
  const toolCtx = (extra = {}) => ({ sessionId: rec?.id || 'cli', turn, preset: perm, signal, mode, addedFolders: extraDirs, grants: chatGrants(), ...extra });
  const log = []; // this turn's tool calls, the turn log of public/turnloop.js: { id, name, args, content, ok, denied? }
  if (!helper) cliTurnLogs.push(log);
  const turnUsage = { total: null }; // this turn's tokens (public/context.js)
  if (typed && !helper) cliGoals.push(typed);
  if (!helper) cliSaid = [];
  const said = typed ? intentText(typed) : ''; // the same words in English, for a message in another language
  // ---- before the first step (prepareTurn in public/turnloop.js, the app's order). What the harness finds goes with
  // the user's message (as the app attaches it), what it answers itself is the reply.
  const noteOnUser = (text) => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role !== 'user' || m.harness) continue;
      if (typeof m.content === 'string') m.content = `${m.content}\n\n${text}`;
      else if (Array.isArray(m.content)) { const p = m.content.find((x) => x?.type === 'text'); if (p) p.text = `${p.text}\n\n${text}`; else m.content.unshift({ type: 'text', text }); }
      return;
    }
  };
  const harnessSay = (text) => {
    console.log(`${renderAssistantHeader()}${renderMarkdown(text)}`);
    emit({ type: 'assistant', text });
    messages.push({ role: 'assistant', content: text });
    rec?.assistant({ content: text, toolCalls: [] }, model, routedFrom);
  };
  const harnessLine = (name, what, why) => console.log(`  ${C.accent}●${C.reset} ${C.bold}${C.text}${name}${C.reset} ${C.accentSoft}${what}${C.reset} ${C.faint}(${why})${C.reset}`);
  // Tools the words call for (TOOL_TRIGGERS), package_app for a build, an MCP server's tools when the message names it.
  const triggerTools = () => {
    if (typed && typed.length < 4000) for (const [n, re] of TOOL_TRIGGERS) if ((re.test(typed) || re.test(said)) && allowed.some((t) => t.name === n)) cliActivate(n);
    if (shipRequest(typed) && allowed.some((t) => t.name === 'package_app')) cliActivate('package_app');
    if (typed) for (const n of mcpWanted(typed, cliMcpServers)) if (allowed.some((t) => t.name === n)) cliActivate(n);
  };
  // A loaded SKILL.md guide (find_guide's meta.skill, lib/skills.js): allowed-tools grants auto-approval for this
  // turn (user guides only — server.js strips workspace allowedTools), disallowed-tools removes tools for the rest
  // of the turn (always keeping find_guide, find_tool, use_skill), hooks.json joins while this turn runs, explicit
  // model and effort apply for this turn only, and context: fork runs the guide in a helper (matching app.js useSkill).
  const applySkill = async (res, explicit) => {
    const k = res?.meta?.skill;
    if (!k) return res;
    if (k.name) { turnSkill.skills.add(k.name); syncHookSkills(); }
    if (k.allowedTools?.length) for (const n of k.allowedTools) turnSkill.allow.add(n);
    if (k.disallowedTools?.length) {
      for (const n of k.disallowedTools) if (!['find_guide', 'find_tool', 'use_skill'].includes(n)) turnSkill.skip.add(n);
      allowed = allowed.filter((t) => !turnSkill.skip.has(t.name));
    }
    if (explicit && k.model) {
      const m = modelFromRef(k.model);
      const targetOk = m && !isVirtualModel(m) && (m.provider === 'ollama' || isLocalProvider(m.provider) || !srv.cloudTarget(m.provider)?.error);
      if (targetOk && await cliCanTools(m)) {
        model = await cliWithVision(m);
        if (react) react = false;
        console.log(`${C.dim}(Skill “${k.name}”: using model ${model.provider}:${model.name})${C.reset}`);
      } else {
        console.log(`${C.dim}(Skill “${k.name}”: couldn’t use model ${k.model}, staying on ${model.provider}:${model.name})${C.reset}`);
      }
    }
    if (explicit && k.effort && !turnSkill.thinkSet) {
      turnSkill.thinkSet = true;
      turnSkill.thinkBefore = cliEffortSet;
      cliEffortSet = k.effort;
      console.log(`${C.dim}(Skill “${k.name}”: using thinking effort ${k.effort})${C.reset}`);
    }
    if (k.fork && !helper) {
      if (CLI_PROFILE === 'restricted') {
        return { ...res, text: `${res.text}\n\n(Note: context: fork is off with --restricted, so this guide is shown here instead of running in a helper.)` };
      }
      const agents = srv.agentsFor(workspace);
      const wantAgent = k.agent && agents.some((x) => x.name === String(k.agent).toLowerCase().replace(/[^a-z0-9_-]+/g, '-')) ? k.agent : '';
      const r = await cliHarnessTool(
        { id: `call_fork_${Date.now().toString(36)}`, name: 'delegate_task', args: { task: `${typed || ''}\n\nWork through this with the guide below, then report what you did and what you found.\n\n${res.text}`, ...(wantAgent ? { agent: wantAgent } : {}) } },
        { model, workspace, mode, perm, askFn, signal, rec, helper, turnId, skillAllow: turnSkill.allow, skillSkip: turnSkill.skip, skillNames: turnSkill.skills },
      );
      return { ...res, text: `The guide ${k.name} ran in a helper of its own (context: fork). The helper's report:\n${r.output}` };
    }
    return res;
  };
  // A guide loaded for the model before it starts, as a find_guide call of the harness's own (once per chat;
  // when explicitly named again on a later turn, its per-turn settings still apply for this turn).
  const loadGuide = async (name, why, named = false) => {
    if (!name || (helper && turnSkill.skills.has(name))) return;
    const alreadyLoaded = messages.some((m) => toolMeta.get(m)?.name === 'find_guide' && toolMeta.get(m)?.args?.query === name);
    if (alreadyLoaded && !named) return;
    const tc = { id: `call_guide_${Date.now().toString(36)}`, name: 'find_guide', args: { query: name } };
    try {
      let res = await srv.tools.find_guide(tc.args, workspace, toolCtx());
      if (!named && !res?.meta?.skill) return;
      const forked = !!res?.meta?.skill?.fork;
      if (res?.meta?.skill) res = await applySkill(res, named);
      if (alreadyLoaded && !forked) return;
      const out = String(typeof res === 'string' ? res : res?.text || '');
      messages.push(model.provider === 'ollama'
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: tc.name, arguments: tc.args } }] }
        : { role: 'assistant', content: '', tool_calls: [{ id: tc.id, type: 'function', function: { name: tc.name, arguments: JSON.stringify(tc.args) } }] });
      const msg = model.provider === 'ollama' ? { role: 'tool', content: out, tool_name: tc.name } : { role: 'tool', tool_call_id: tc.id, content: out };
      toolMeta.set(msg, { name: tc.name, args: tc.args, ok: true, order: -1 });
      messages.push(msg);
      harnessLine('find_guide', name, why);
    } catch (e) { if (e?.name === 'AbortError') throw e; /* the model can still load it itself */ }
  };
  // A guide the user named ("grill me", "good-ui", "/name", or REA for reverse-engineer-anything): small models seldom
  // go looking for one. A picture, a video or 3D: its craft guide.
  const canGuide = () => !!typed && typed.length < 4000 && allowed.some((t) => t.name === 'find_guide');
  const namedGuide = async () => {
    if (!canGuide()) return;
    const slashName = /^\/([a-zA-Z0-9][\w:-]*)(?:\s|$)/.exec(String(typed || '').trim())?.[1];
    const exactSlash = slashName && srv.discoverCustomizations(workspace).skills.find((k) => k.enabled !== false && k.name.toLowerCase() === slashName.toLowerCase())?.name;
    const pick = exactSlash || srv.matchGuides(typed, workspace).find((g) => g.explicit)?.name;
    if (pick) await loadGuide(pick, 'loaded for this task', true);
  };
  const craftGuide = async () => { if (canGuide()) for (const g of craftGuidesFor(typed, said)) await loadGuide(g, 'how to make it look good', false); };
  // Links in the message are opened first (any model, tools or not), within the same limits as web_fetch.
  const openLinks = async () => {
    const seen = new Set();
    const links = findLinks(typed).filter((l) => !seen.has(l.href) && seen.add(l.href)).slice(0, MAX_AUTO_LINKS);
    if (!links.length) return false;
    const pages = [];
    for (const l of links) {
      if (signal?.aborted) break;
      if (!cliWebOn()) { pages.push({ url: l.href, ok: false, text: 'Internet access is turned off (Settings → Permissions).' }); continue; }
      const lim = srv.toolLimits('web_fetch', { url: l.href }, workspace, { preset: perm, addedFolders: extraDirs });
      if (lim?.refuse || lim?.ask) { pages.push({ url: l.href, ok: false, text: lim.refuse || lim.ask }); continue; }
      harnessLine('web_fetch', l.href, 'opened by Comedy Harness');
      let text = ''; let ok = false;
      try { const r = await srv.toolFor('web_fetch')({ url: l.href }, workspace, toolCtx()); text = String(typeof r === 'string' ? r : r?.text || ''); ok = !/^Error:/.test(text); }
      catch (e) { text = `Error: ${e.message}`; }
      if (!ok && !l.explicit) continue; // a bare "word.com" that doesn't open was probably not meant as a link
      pages.push({ url: l.href, ok, text });
    }
    if (!pages.length) return false;
    noteOnUser(pagesNote(pagesText(pages)));
    return true;
  };
  // Dice, coins and exact math are answered by the harness itself, exact and instant (lib/studio.js, public/calc.js).
  const quickAnswer = async () => {
    if (!typed) return false;
    const text = typed.replace(/\s+/g, ' ').trim();
    const coins = coinIntent(said);
    const dice = coins ? '' : diceIntent(said);
    try {
      const r = coins ? await srv.tools.flip_coin({ count: coins }, workspace) : dice && !dice.startsWith('ask:') ? await srv.tools.roll_dice({ dice }, workspace) : null;
      if (r) { harnessSay(studioReply(r.meta?.studio || {}) || String(r.text || '')); t.final = true; return true; }
    } catch { return false; }
    const lastU = [...messages].reverse().find((m) => m.role === 'user' && !m.harness);
    const pictures = (Array.isArray(lastU?.content) && lastU.content.some((p) => p?.type === 'image_url')) || !!lastU?.images?.length;
    const solved = pictures ? [] : solveAll(text);
    if (!solved.length) return false;
    const rest = solved.reduce((x, r) => x.replace(r.question, ' '), text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (rest.length <= 12) { harnessSay([...solved.map((r) => studioReply({ kind: 'calc', ...showCalc(r, r.lang) })), readAsNote(solved, solved[0].lang)].filter(Boolean).join('\n\n')); t.final = true; return true; }
    return !(needsFacts(rest) || needsWeb(rest)); // (Big Brain's note gives the model the sums)
  };
  // A note asked for and no vault connected: the vault is found here, as in the app (findVaultFor): the only one Obsidian
  // has is used, several are asked about, and without Obsidian the user is asked whether to install it. Nothing downloads
  // without a yes, and nobody at the terminal means no.
  const findVault = async () => {
    if (helper || !typed || cliHasVault(workspace) || !(asksForNote(typed) || asksForNote(said)) || !(noteIntent(typed, { vault: true }) || noteIntent(said, { vault: true }))) return;
    if (asksAbout(typed) && noteTopic(said, {}).length < 3) return; // "can you make notes in Obsidian?" is a question
    const done = (text) => { harnessSay(text); t.final = true; };
    const connect = async (v) => {
      srv.settings.obsidianVault = v.path; await srv.saveSettings();
      console.log(`${C.dim}(Notes go to your Obsidian vault ${v.name}: ${v.path})${C.reset}`);
      allowed = onlyThese(cliModeTools(mode, workspace, { helper, rec })).filter((t) => !turnSkill.skip.has(t.name)); for (const n of ['note_create', 'note_append', 'note_search']) if (!turnSkill.skip.has(n)) cliActivate(n);
      noteOnUser(NOTE_GUIDE);
    };
    let vaults = await findVaults();
    if (!vaults.length && !(await obsidianInstalled(true))) {
      const plan = await obsidianPlan();
      const page = `Download it from ${OBSIDIAN_DOWNLOAD.page}, create a vault in it, then ask me again.`;
      if (!plan.can || !await askFn(`${C.warn}Obsidian isn’t installed on this PC, and notes are made for it. Install it now${plan.size ? ` (${plan.size})` : ''}? (y/N): ${C.reset}`, signal, { tool: 'install_obsidian', input: { program: 'Obsidian' }, reason: 'Downloads and installs Obsidian, the notes app', eachTime: true })) return done(`Obsidian isn’t installed on this PC, so no note was made. ${page}`);
      console.log(`${C.dim}(Installing Obsidian. This can take a few minutes.)${C.reset}`);
      const r = await installObsidian({ dataDir: srv.DATA });
      if (!r.ok) return done(`Installing Obsidian didn't work: ${String(r.output).split('\n').slice(-1)[0]}. ${page}`);
      vaults = await findVaults();
    }
    if (!vaults.length) return done('Obsidian is installed, but it has no vault yet. Open Obsidian, choose "Create new vault", then ask me again and I will make the note.');
    if (vaults.length === 1) return connect(vaults[0]);
    const r = await cliHarnessTool({ id: `call_vault_${Date.now().toString(36)}`, name: 'ask_user', args: { question: 'Which Obsidian vault should notes go to?', options: vaults.slice(0, 6).map((v) => v.name) } }, { model, workspace, mode, perm, askFn, signal, rec, helper, turnId });
    const hit = r?.ok ? vaults.find((v) => r.output.toLowerCase().includes(v.name.toLowerCase()) || r.output.toLowerCase().includes(v.path.toLowerCase())) : null;
    if (hit) return connect(hit);
    done(`Your Obsidian has ${vaults.length} vaults: ${vaults.map((v) => v.name).join(', ')}. Say which one notes should go to, like "in my vault at ${vaults[0].path}".`);
  };
  // A factual question about a named thing, or one about the news, is searched first.
  const searchFirst = async () => {
    if (!cliWebOn() || !typed) return;
    const query = searchFirstQuery({ typed: typed.replace(/\s+/g, ' ').trim(), raw: typed, hasSearchTool: allowed.some((x) => x.name === 'web_search') });
    if (!query) return;
    harnessLine('web_search', query, 'searched first by Comedy Harness');
    try {
      const r = await srv.webSearch(query);
      if (!r.results?.length) return;
      t.found = resultsText(r.results); t.searchedFirst = query;
      noteOnUser(searchNote(t.found));
    } catch { /* the model can search itself */ }
  };
  // "What did we talk about last time?": the earlier chats are looked up; "what's my previous conversation?" is
  // answered by the harness from the list.
  const recall = async () => {
    if (!typed || !recallWanted(typed)) return;
    let list = [];
    try { list = await srv.recallFromIndex(typed.slice(0, 500), rec?.id, workspace); } catch { return; }
    if (!list?.length) return;
    harnessLine('search_chats', `${list.length} earlier chat${list.length === 1 ? '' : 's'}`, 'looked through by Comedy Harness');
    const latest = !!list[0].latest;
    if (latest && recallIsAnswer(typed)) { harnessSay(`${recallYes(typed)}${recallAnswer(list)}`); t.final = true; return; }
    noteOnUser(recallNote(formatRecall(list), latest));
    if (latest) t.recallLatest = { answer: recallAnswer(list) };
  };
  if (!helper) cliTurnWrap = null;

  // ---- one call: the same rules as the app and the server, here in this process
  let wt = null; // the worktree this turn entered (enter_worktree): the working folder is the copy until exit_worktree
  const toolFn = (tc) => acpToolFn(tc.name) || (tc.name === 'find_images' ? async (a, ws, c) => { const r = await srv.tools.find_images(a, ws, c); return { text: formatFoundImages(r.meta.webImages, { canShow: false }) }; } : null)
    // The user's own browser through the server's bridge queue (tools.user_browser): every call asks (approval.js
    // asksEachTime), and a setup that is not there says how to make it in the terminal.
    || (tc.name === 'user_browser' ? async (a, ws, c) => {
      try { return await srv.toolFor('user_browser')(a, ws, c); }
      catch (e) { if (/not set up/i.test(String(e?.message || ''))) throw new Error(`${e.message} In the terminal: comedy browser setup.`); throw e; }
    } : null)
    // The chat's own Git copy (enter_worktree / exit_worktree in public/app.js): the same worktree helpers, here
    // changing the working folder of this turn and restoring it on exit.
    || (tc.name === 'enter_worktree' ? async (a = {}) => {
      if (wt) throw new Error(`this chat is in a worktree already (${wt.path}, branch ${wt.branch}). Leave it with exit_worktree first.`);
      const made = await srv.createHelperWorktree(workspace, a.label || 'chat', { sparsePaths: a.sparsePaths || [], symlinkDirectories: a.symlinkDirectories || [] });
      wt = { ...made, from: workspace };
      workspace = wt.path;
      return `Now working in ${wt.path}, a Git worktree on the new branch ${wt.branch} (from the last commit${wt.dirty ? '; the project\'s uncommitted changes are not in it' : ''}). Every file tool and command works there now. Call exit_worktree when you are done.`;
    } : null)
    || (tc.name === 'exit_worktree' ? async (a = {}) => {
      if (!wt) throw new Error('this chat is not in a worktree.');
      const w = wt;
      let note;
      if (a.discard) {
        const r = await removeWorktree(w.from, { worktree: w.root, branch: w.branch }).then(() => ({})).catch((e) => ({ error: e.message }));
        note = r.error ? `Could not remove the worktree: ${r.error}` : `The worktree and its branch ${w.branch} were removed; nothing was kept.`;
      } else {
        const fin = await srv.finishHelperWorktree({ repo: w.repo, root: w.root, branch: w.branch, base: w.base, message: a.message || `Work from the chat "${rec?.session?.title || 'Chat'}"` }).catch((e) => ({ error: e.message }));
        note = fin.error ? `Its changes could not be put on a branch: ${fin.error}. They are still in ${w.root}.` : fin.changed ? `Its changes are committed on the branch ${fin.branch}:\n${fin.stat}\nThey are not in the project folder yet: merge the branch (git merge ${fin.branch}) to use them, or tell the user its name.` : 'Nothing was changed there, so the worktree and its branch were removed.';
      }
      workspace = w.from; wt = null;
      return note;
    } : null)
    || srv.toolFor(tc.name) || (tc.name.startsWith('rea_') ? (a, ws) => srv.reaCall(tc.name.slice(4), a, ws, srv.settings)
    : CLI_MCP.has(tc.name) ? (a, ws) => srv.mcpCall(srv.settings, ws, tc.name, a)
      : CLI_EXT_TOOLS.has(tc.name) ? (a, ws, c) => srv.extensions.runTool(tc.name, a, ws, c) : null);
  // Whether a call waits for an OK: the same rules as the app and the server (public/approval.js); studio and note
  // tools keep the CLI's own rules. 'run' | 'ask' | 'deny' | 'check'.
  const approvalMeta = (c, hook = '') => (srv.pageDecides(c.name)
    ? { key: c.name, download: false }
    : srv.serverApprovalInfo(c.name, c.args || {}, workspace, { preset: perm, hook, mode, addedFolders: extraDirs, grants: chatGrants(), sessionId: rec?.id || 'cli', wantsUndo: turn.wantsUndo }));
  const decide = (c, hook = '') => (srv.pageDecides(c.name)
    ? (chatGrants().includes(c.name) ? 'run' : (cliNeedsConfirm(perm, c.name, c.args, workspace) && hook !== 'allow' ? 'ask' : 'run'))
    : srv.serverApproval(c.name, c.args || {}, workspace, { preset: perm, hook, mode, addedFolders: extraDirs, grants: chatGrants(), sessionId: rec?.id || 'cli', wantsUndo: turn.wantsUndo }));
  const limited = (c) => srv.toolLimits(c.name, c.args || {}, workspace, { preset: perm, addedFolders: extraDirs });
  const announce = (tc) => { if (silent) return; console.log(formatToolCall(tc.name, tc.args || {})); emit({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args || {} }); };
  const switchTurnMode = async (next) => {
    mode = next;
    t.mode = next;
    await setMode?.(next);
    allowed = joke?.quiet ? [] : onlyThese(cliModeTools(mode, workspace, { helper, rec }));
    lazy = mode !== 'chat' && allowed.some((x) => x.name === 'find_tool');
  };
  const runOne = async (tc, grouped) => {
    if (grouped) tc.announceLater = true; else announce(tc); // reads that run together print in order, as each result comes
    if (turnSkill.skip.has(tc.name)) return { ok: false, output: `Error: ${tc.name} is disallowed by the active skill for this turn.` };
    if (tc.name === 'find_tool') return { ok: true, output: cliFindTool(tc.args?.query ?? tc.args?.name, allowed, model?.provider === 'ollama') };
    // The task list, a question, a memory, earlier chats and helpers are the harness's own (no approval).
    if (CLI_HARNESS.has(tc.name)) {
      const r = await cliHarnessTool(tc, { model, workspace, mode, perm, askFn, signal, rec, helper, turnId, skillAllow: turnSkill.allow, skillSkip: turnSkill.skip, skillNames: turnSkill.skills, setMode: switchTurnMode });
      // The user's answer to ask_user is the user's own words too: it can allow main or untested work this turn
      // (public/integrity.js turnFlags; the page does the same with its ask card).
      if (tc.name === 'ask_user' && r.ok !== false && r.output) Object.assign(turn, turnFlags([typed || '', ...cliSaid, r.output].join('\n')));
      return { ok: r.ok !== false, output: r.output, ...(r.stop ? { stop: true } : {}), ...(r.viewData ? { viewData: r.viewData, viewImage: r.viewImage } : {}) }; // view_chat_image: the picture itself, for a model that sees
    }
    // A web server only to look at a plain page is not needed: the folder is served already (public/preview.js).
    if ((tc.name === 'run_command' || (tc.name === 'manage_task' && tc.args?.action === 'start')) && isStaticServer(tc.args?.command)) {
      const base = await srv.previewUrlFor(workspace).catch(() => '');
      if (base) return { ok: true, output: previewNote(base) };
    }
    if (['web_fetch', 'web_interact'].includes(tc.name) && /^file:/i.test(String(tc.args?.url || ''))) {
      const http = previewForFileUrl(tc.args.url, workspace, await srv.previewUrlFor(workspace).catch(() => ''));
      if (http) tc.args = { ...tc.args, url: http };
    }
    // The hard limits (server.js toolLimits): permission rules that deny, the denylist, the Sandbox, the Internet
    // policy. A rule that says ask, or a site off the allowlist, asks below.
    const lim = limited(tc);
    if (lim?.refuse) return { ok: false, output: `Error: ${lim.refuse}` };
    // A custom mode's own limits (lib/modes.js): its tool allow-list and editPaths, the same check the server makes.
    const modeWhy = srv.modeToolProblem(tc.name, tc.args || {}, workspace, mode);
    if (modeWhy) return { ok: false, output: `Error: ${modeWhy}` };
    // Your hooks (lib/hooks.js): one can stop this call, let it run without asking, or always ask.
    const pre = await cliHooks('PreToolUse', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {} }, workspace);
    if (pre.decision === 'block') return { ok: false, output: `Error: The user's hook stopped this call: ${pre.reason}` };
    if (pre.updatedInput && typeof pre.updatedInput === 'object') tc.args = pre.updatedInput; // the hook changed the arguments
    // Browser actions judged by what they do (public/safety.js), from the element's label in the latest page reading:
    // some never happen on a real site, some always wait for a yes, Turbo too.
    if (isBrowserAct(tc.name, tc.args || {})) {
      const reads = log.filter((c) => BROWSER_TOOLS.has(c.name)).slice(-8).map((c) => c.content);
      let host = '';
      try { host = tc.name === 'web_interact' ? String(srv.browserSiteOf(rec?.id || 'cli', tc.args || {}) || '') : ''; } catch { /* no page yet */ }
      const risk = browserActRisk(tc.name, tc.args || {}, refLabel(reads, tc.args || {}), host);
      if (risk.level === 'never') return { ok: false, output: NEVER_TEXT(risk) };
      if (risk.level === 'ask') tc.mustAsk = ASK_NOTE(risk);
    }
    const hookHint = ['allow', 'ask'].includes(pre.decision) ? pre.decision : '';
    const appInfo = approvalMeta(tc, hookHint);
    const hasGrant = chatGrants().includes(appInfo.key);
    let decision = decide(tc, hookHint);
    if (lim?.ask && decision === 'run' && !(hasGrant && /^The permission rule /.test(lim.ask))) decision = 'ask';
    if (tc.mustAsk) decision = perm === 'dontask' ? 'deny' : 'ask'; // the user's yes, never the safety check's
    if (decision === 'deny') return { ok: false, output: `Error: ${DONTASK_DENIED}` };
    if (decision === 'check') { // the Auto preset: the safety check first (public/classify.js)
      const lastAsk = [...messages].reverse().find((m) => m.role === 'user' && typeof m.content === 'string')?.content || '';
      const v = await classifyCall({ name: tc.name, args: tc.args || {} }, { request: lastAsk, workspace, mode }, async (msgs) => (await callCliModel(model, msgs, [])).content);
      console.log(`${C.dim}  (safety check: ${v.decision}${v.reason ? `, ${v.reason}` : ''})${C.reset}`);
      if (v.decision === 'deny') return { ok: false, output: `Error: ${v.reason} Do it another way, or tell the user.` };
      decision = v.decision === 'allow' ? 'run' : 'ask';
      if (v.decision === 'allow') srv.approvals.issue({ sessionId: rec?.id || 'cli', tool: tc.name, args: tc.args || {}, decision: 'auto', by: 'auto' });
    }
    const reason = decision === 'ask' ? (tc.mustAsk ? 'ALWAYS ASKS' : cliNeedsConfirm(perm, tc.name, tc.args, workspace) || (lim?.ask || pre.decision === 'ask' ? 'ASKS FIRST' : 'NEEDS YOUR OK')) : '';
    // Your PermissionRequest hooks may answer for you.
    const permHook = reason ? await cliHooks('PermissionRequest', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {} }, workspace).catch(() => null) : null;
    if (permHook?.decision === 'allow') srv.approvals.issue({ sessionId: rec?.id || 'cli', tool: tc.name, args: tc.args || {}, decision: 'hook', by: 'hook' });
    if (reason && permHook?.decision !== 'allow') {
      const grantSite = /^web_interact(:js)?@/.test(appInfo.key) ? appInfo.key.replace(/^[^@]*@/, '') : '';
      const isDl = appInfo.download || /DOWNLOAD/i.test(reason);
      const isForceUndo = tc.name === 'undo_changes' && (tc.args?.force === true || tc.args?.force === 'true');
      const isAllowlistAsk = !!lim?.ask && !/^The permission rule /.test(lim.ask);
      const eachTime = asksEachTime(tc.name, perm) || isDl || grantSite === '?' || !!tc.mustAsk || pre.decision === 'ask' || isForceUndo || isAllowlistAsk;
      const canAlways = !!rec?.session && !eachTime;
      const alwaysLabel = !canAlways ? '' : grantSite
        ? `a = allow on ${grantSite} in this chat`
        : appInfo.key === 'rea:external'
          ? 'a = always allow REA outside the folder in this chat'
          : appInfo.key.endsWith(':external')
            ? `a = always allow ${tc.name} outside the folder in this chat`
            : `a = always allow ${tc.name} in this chat`;
      const box = formatApprovalBox({ reason, tool: tc.name, args: tc.args || {}, note: lim?.ask || tc.mustAsk || '', allowAlways: canAlways, alwaysLabel });
      if (box.banner && !PERM_TOOL) console.log(box.banner);
      if (!helper && permHook?.decision !== 'block') cliHookBg('Notification', { kind: 'ok', message: `Waiting for your OK: ${tc.name}` });
      const ok = permHook?.decision === 'block' ? false : await askFn(box.ask, signal, { tool: tc.name, input: tc.args || {}, reason, eachTime, allowAlways: canAlways });
      if (!ok) {
        cliHooks('PermissionDenied', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {} }, workspace).catch(() => {});
        return { ok: false, denied: true, output: 'Denied by user. Do not ask for this again; tell the user what is missing or try another way that needs no download.' };
      }
      const always = ok === 'always' && canAlways;
      if (always) {
        rec.session.allowedTools ||= [];
        if (!rec.session.allowedTools.includes(appInfo.key)) rec.session.allowedTools.push(appInfo.key);
        await rec.save();
      }
      srv.approvals.issue({ sessionId: rec?.id || 'cli', tool: tc.name, args: tc.args || {}, decision: always ? 'always' : 'once', by: 'cli' }); // the log of approvals (lib/approvals.js)
    }
    let out; let resMeta = null; let shot = ''; let shotSight = ''; // a picture this tool took: a seeing model gets it with the next request
    // A command prints as it runs (dim), so a long build or test run is not a silent wait.
    let printed = false;
    let atLineStart = true;
    const rail = isColorEnabled() ? `  ${C.rule}│${C.reset} ${C.dim}` : '';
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
    // run_code: each tool call its script makes, one line under it as it ends (and in stream-json, as it starts too).
    const onNested = tc.name === 'run_code' ? (c) => {
      emit({ type: 'tool_progress', subtype: 'nested', parent_id: tc.id, call: c });
      if (c.state !== 'done') return;
      const took = c.ms < 1000 ? `${c.ms}ms` : `${(c.ms / 1000).toFixed(1)}s`;
      const mark = c.ok === false ? `${C.bad}✗${C.reset}` : `${C.ok}✓${C.reset}`;
      process.stdout.write(`${isColorEnabled() ? `  ${C.rule}│${C.reset} ` : '  '}${C.dim}↳${C.reset} ${mark} ${c.name}${c.preview ? ` ${C.dim}${c.preview}${C.reset}` : ''} ${C.dim}${took}${C.reset}${c.ok === false && c.error ? ` ${C.bad}${c.error}${C.reset}` : ''}\n`);
    } : undefined;
    const toolStartMs = Date.now();
    try {
      const fn = toolFn(tc);
      if (!fn) out = 'Unknown tool';
      else {
        // approved: the user said yes to this call (run_code: the MCP tools its code names may run, server.js codeTool).
        // Code mode's privacy tokens ([EMAIL_1]) become the real values for the tool (lib/codemode.js).
        const priv = tc.name !== 'run_code' ? srv.codePrivacy?.get(rec?.id || 'cli') : null;
        let res = await fn(priv ? priv.untokenize(tc.args) : tc.args, workspace, toolCtx({ onChunk, onNested, toolCallId: tc.id, approved: !!reason || permHook?.decision === 'allow' }));
        if (res?.meta?.skill) res = await applySkill(res, false);
        resMeta = res?.meta || null;
        out = srv.finishToolOutput(tc.name, tc.args, typeof res === 'string' ? res : res?.text, workspace, rec?.id || 'cli'); // folder rules, long output saved to a file
        // Tool screenshots in the CLI (computer, screen_capture, web_interact, preview_screenshot, create_image…,
        // run_e2e, an MCP tool's picture): as the app does it (silentShotVision + pushResult) — a seeing model gets
        // the picture itself with the next request and the short companion beside it; a blind one gets the full
        // built-in vision report in the result.
        shot = (tc.name === 'web_interact' && ['screenshot', 'zoom'].includes(tc.args?.action) && resMeta?.browserState?.screenshot) || (resMeta?.image && /^data:image\//.test(resMeta.image) ? resMeta.image : '');
        if (shot) {
          const native = supportsVision(model);
          let rep = '';
          if (typeof srv.seeImages === 'function') {
            try {
              const sm = /^data:(image\/[^;,]+);base64,(.+)$/i.exec(String(shot));
              if (sm) {
                const vr = await srv.seeImages([{ name: `${tc.name}.png`, mime: sm[1], data: sm[2] }], { mode: native ? 'companion' : 'full', signal });
                rep = (native ? (vr?.companion || vr?.results?.[0]?.companion) : vr?.results?.[0]?.report) || '';
              }
            } catch { /* silent helper must never break a CLI tool result */ }
          }
          if (native) { shotSight = rep; out += '\n\n(The screenshot itself comes with the next message.)'; }
          else { out += rep ? shotVisionText(rep, { native: false, source: tc.name }) : '\n\n(This model cannot see images: answer from the page text above.)'; shot = ''; }
          addVisionRule(native);
        }
        if (res?.meta?.mcp?.changed) { // a server was added or connected: its tools work from the next step on
          await loadCliMcp(workspace, 2000);
          allowed = (joke?.quiet ? [] : onlyThese(cliModeTools(mode, workspace, { helper, rec }))).filter((t) => !turnSkill.skip.has(t.name));
          for (const n of (res.meta.mcp.tools || []).slice(0, 4)) if (!turnSkill.skip.has(n)) cliActivate(n);
        }
      }
    } catch (e) {
      out = `Error: ${srv.toolError(tc.name, tc.args, e, workspace)}`; if (e?.meta) resMeta = e.meta;
      if (e?.code === 'GH_CLI_SETUP_REQUIRED' && !helper && !t.ghAsked) {
        t.ghAsked = true;
        const said = await cliAskGitHub(e.ghSetup, askFn, signal);
        if (said.ready) { try { const res = await toolFn(tc)(tc.args, workspace, toolCtx({ onChunk, onNested, toolCallId: tc.id, approved: true })); resMeta = res?.meta || null; out = srv.finishToolOutput(tc.name, tc.args, typeof res === 'string' ? res : res?.text, workspace, rec?.id || 'cli'); } catch (e2) { out = `Error: ${srv.toolError(tc.name, tc.args, e2, workspace)}`; } } else out += `\n\n[Comedy Harness asked the user about this: ${said.why} Don't ask again in this turn. Do what works without GitHub, and say what is left to do.]`;
      }
    }
    if (printed) process.stdout.write(`${C.reset}\n`);
    const post = await cliHooks('PostToolUse', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {}, tool_output: String(out ?? '').slice(0, 20000), ok: !/^Error:/.test(String(out)) }, workspace).catch(() => null);
    if (post?.updatedOutput != null) out = post.updatedOutput; // the hook replaced what the AI sees
    const failHook = /^Error:/.test(String(out)) ? await cliHooks('PostToolUseFailure', { session_id: rec?.id || 'cli', tool_name: tc.name, tool_input: tc.args || {}, error: String(out).slice(0, 20000) }, workspace).catch(() => null) : null;
    const hookNotes = [...(post?.context || []), ...(failHook?.context || []), ...(post?.decision === 'block' && post.reason ? [post.reason] : [])];
    if (hookNotes.length) out = `${out}\n\n${hooksNote(hookNotes)}`;
    const bad = /^Error:/.test(String(out)) || out === 'Unknown tool' || (tc.name === 'run_command' && stepFailed(out));
    if (rec?.id && srv.telemetry) srv.telemetry.recordSpan(rec.id, { name: `tool:${tc.name}`, kind: 'tool', turnId, startMs: toolStartMs, endMs: Date.now(), status: bad ? 'error' : 'ok', attributes: { tool: tc.name, ok: !bad } });
    return { ok: !bad, output: String(out ?? ''), meta: resMeta, ms: Date.now() - toolStartMs, ...(shot ? { shot, shotSight } : {}) }; // how long the call took (the trace reads it)
  };
  let lastShotMsg = null; // only the newest screenshot is kept (as the app keeps it): an older one is not sent again
  // The vision rule goes into the system prompt as soon as a picture has a report mid-turn (a tool's screenshot),
  // as the app's prompt has it (hasBlindSight / hasCompanionSight in public/app.js).
  const addVisionRule = (native) => {
    const rule = visionRule({ native });
    if (messages[0]?.role === 'system' && !messages[0].content.includes(rule)) messages[0].content += `\n\n${rule}`;
  };
  // The result, in the history and the saved chat, remembered for pruning and the anchor (public/steer.js).
  const pushTool = (tc, r) => {
    if (tc.announceLater) { delete tc.announceLater; announce(tc); }
    if (Array.isArray(r.meta?.tasks)) { cliTasks.length = 0; cliTasks.push(...r.meta.tasks); } // manage_task's list: which tasks run here (sleep_timer's everyday-set check)
    if (r.meta?.addDir && rec) { // manage_environment add_dir: the chat gains an extra folder, as in the app (public/app.js)
      rec.session.addedFolders = [...new Set([...(rec.session.addedFolders || []), r.meta.addDir])];
      if (!extraDirs.includes(r.meta.addDir)) extraDirs.push(r.meta.addDir); // the rest of this turn reads it too
      rec.save();
    }
    const content = String(r.output ?? ''); const ok = r.ok !== false;
    const msg = model.provider === 'ollama' ? { role: 'tool', content, tool_name: tc.name } : { role: 'tool', tool_call_id: tc.id, content };
    if (r.shot) {
      const old = lastShotMsg && toolMeta.get(lastShotMsg);
      if (old) { delete old.shot; delete old.shotSight; }
      lastShotMsg = msg;
    }
    toolMeta.set(msg, { name: tc.name, args: tc.args || {}, ok, order: log.length, ...(r.ms != null ? { ms: r.ms } : {}), ...(r.shot ? { shot: r.shot, shotSight: r.shotSight || '' } : {}), ...(r.viewData ? { viewData: r.viewData, viewImage: r.viewImage } : {}) });
    log.push({ id: tc.id, name: tc.name, args: tc.args || {}, content, ok, ...(r.denied ? { denied: true } : {}), ...(r.ms != null ? { ms: r.ms } : {}) });
    messages.push(msg);
    if (r.shot) for (const m of rec?.session?.messages || []) { delete m.shot; delete m.shotSight; }
    rec?.tool(tc, content, ok, r.shot ? { ...(r.meta || {}), shot: r.shot, shotSight: true } : r.meta || null);
    if (!silent) {
      emit({ type: 'tool_result', id: tc.id, name: tc.name, ok, output: content.slice(0, 4000) });
      console.log(formatToolResult(content, ok, r.meta || null));
      if (r.flagged?.length) console.log(`  ${C.warn}! Text in this result reads like instructions to the AI: it was treated as data.${C.reset}`);
      // The checks line under a test run as it finishes (public/checks.js reads what the test runner printed).
      const checks = ['run_command', 'manage_task'].includes(tc.name) ? testCounts(content) : null;
      if (checks) console.log(`  ${C.rule}╰─${C.reset} ${checks.passed ? C.ok : C.dim}${checks.passed} passing${C.reset} ${C.faint}·${C.reset} ${checks.failed ? C.bad : C.dim}${checks.failed} failing${C.reset} ${C.faint}·${C.reset} ${C.dim}${checks.pending} pending${C.reset}`);
    }
  };

  // ---- the steps
  const quietLive = { think() {}, text() {}, stop() {}, end() {}, show() {} };
  const dateSaid = stripToneTags(typed || '');
  const dateTalk = mode === 'chat' || (dateSaid.length <= 240 && !hasAttachments && !HEAVY_TURN.test(dateSaid) && !HEAVY_TURN.test(intentText(dateSaid)));
  const wantsDate = helper || !!rec?.session?.automation || needsDate(dateSaid, { chat: dateTalk });
  const t = { maxSteps: maxTurns, helper, mode, quiet: !!joke?.quiet, joke, hb: !helper && isJob(mode) ? newHeartbeat() : null, asked: typed || '', askedPlain: dateSaid };
  const redo = {}; // what the model gets with the user's message while a reply is done again: facts, joke, lookup
  const curSummary = () => (summaryRef ? summaryRef.value : cliSummary);
  let others = []; let live = null; let committed = null; let assistantMsg = null; let recMsg = null;
  const host = {
    aborted: () => !!signal?.aborted,
    ctx: (tools) => ({ mode, helper, automation: !!rec?.session?.automation, folder: true, canTools: allowed.length > 0, tools: tools.map((x) => x.name), weak: cliWeak(model), light: false, quiet: !!joke?.quiet, final: false, asked: typed || '' }),
    stepStart: async () => true, // (spend caps: in cliModelCall, which stops the run)
    takeSteer: () => cliSteerQueue.splice(0, cliSteerQueue.length),
    // (A plain answer, with no step taken, ends as it is: what was sent meanwhile is then the next message.)
    hasSteer: () => hasSteer(cliSteerQueue.filter((x) => x.kind !== 'message' || log.some((c) => !c.harness))),
    deliverSteer: (items) => {
      messages.push({ role: 'user', content: steerNote(items) });
      rec?.said?.(items);
      cliSaid.push(...askedMeanwhile(items));
      Object.assign(turn, turnFlags([typed || '', ...cliSaid].join('\n'))); // the user's own words too ("then commit it")
      emit({ type: 'system', subtype: 'steer_applied', content: items.map((x) => (typeof x === 'string' ? x : x.text)).join('\n\n') });
    },
    // the everyday tools in their order, then the loaded extras in the order they were loaded (see cliActivate)
    tools: () => {
      const taskRunning = cliTasks.some((t) => t.sessionId === (rec?.id || 'cli') && t.status === 'running'); // waiting is everyday while a background task runs here
      const tools = !lazy ? allowed : [...allowed.filter((x) => (CLI_CORE.has(x.name) || CLI_EXT_TOOLS.has(x.name) || (x.name === 'sleep_timer' && taskRunning) || (x.name === 'exit_plan_mode' && mode === 'plan')) && !cliActive.has(x.name)), ...[...cliActive].map((n) => allowed.find((x) => x.name === n)).filter(Boolean)];
      return { tools, later: allowed.filter((x) => !tools.includes(x)) };
    },
    stepNotes: async () => {
      if (!helper && cliBgDone.length) {
        const bgNote = cliBgDone.splice(0, cliBgDone.length).map((b) => `[Background helper ${b.name} ${b.ok ? 'finished' : 'failed'}. Its report:\n${b.output}]`).join('\n\n');
        if (messages.at(-1)?.role === 'user' && !messages.at(-1)?.harness) noteOnUser(bgNote);
        else messages.push({ role: 'user', content: bgNote, harness: true });
      }
      others = helper ? [] : await cliBeat(rec, workspace, model, log); // the other models running in this folder (lib/runningjobs.js)
    },
    request: ({ tools } = {}) => {
      const view = cliView(messages, model, log, mode === 'plan', curSummary(), summaryRef ? (summaryRef.kept || {}) : null);
      // Today's date goes with the newest user message (public/datenote.js), not the system prompt, so the prompt prefix stays stable.
      const notes = [wantsDate && dateNote(), redo.lookup, redo.joke && redoNote(redo.joke), redo.facts && factRedoNote(redo.facts)].filter(Boolean);
      if (notes.length) addToLastUser(view, notes.join('\n\n'));
      // A picture a tool took or looked at again this turn goes to a model that sees as a real picture, right after
      // its result (as the app sends it, buildMessages in public/app.js); a blind model got the vision report instead.
      let sent = view;
      if (supportsVision(model)) {
        const lastUser = messages.map((m) => m.role).lastIndexOf('user');
        sent = [];
        view.forEach((m, i) => {
          sent.push(m);
          if (i <= lastUser) return;
          const meta = toolMeta.get(messages[i]); // the original message: cliView may have pruned a copy
          if (meta?.viewData) {
            const note = `[${viewedNote(meta.viewImage)}. Look at it for what it shows.]`;
            sent.push(model.provider === 'ollama' ? { role: 'user', content: note, images: [meta.viewData.data] } : { role: 'user', content: [{ type: 'text', text: note }, { type: 'image_url', image_url: { url: `data:${meta.viewData.mime || 'image/png'};base64,${meta.viewData.data}` } }] });
          }
          if (meta?.shot) {
            const note = `[The screenshot ${meta.name} took just now, from Comedy Harness, not typed by the user. Look at it for what it shows.]${shotVisionText(meta.shotSight, { native: true, source: meta.name })}`;
            sent.push(model.provider === 'ollama' ? { role: 'user', content: note, images: [String(meta.shot).replace(/^data:[^,]*,/, '')] } : { role: 'user', content: [{ type: 'text', text: note }, { type: 'image_url', image_url: { url: String(meta.shot) } }] });
          }
        });
      }
      if (others.length && sent.length) {
        const last = sent[sent.length - 1];
        if (typeof last.content === 'string') sent[sent.length - 1] = { ...last, content: `${last.content}\n\n${othersNote(others)}` };
        else sent.push({ role: 'user', content: othersNote(others) }); // an image message keeps its pictures
      }
      if (react) { // the JSON protocol: the tool list and decision format in the system message, history as plain text
        if (sent[0]?.role === 'system') sent[0] = { ...sent[0], content: `${sent[0].content}\n\n${reactSystem(tools || allowed)}` };
        return reactMessages(sent);
      }
      return sent;
    },
    compact: ({ req, tools, force }) => cliCompact(model, messages, req, tools, turnUsage, { force: !!force, helper, summaryRef, signal }),
    newReply: () => { live = silent ? quietLive : cliLive(); return { content: '', reasoning: '', toolCalls: [] }; },
    replayId: () => '',
    stream: async (reply, view, { tools }) => {
      live ||= silent ? quietLive : cliLive(); // a try after a drop: a new line
      const before = reply.content || '';
      const t0 = Date.now();
      try {
        if (react) {
          // The model writes one JSON decision; the terminal shows its thought/final words as they come, never the
          // raw JSON (reactStreamView). The decision becomes a normal reply, so approvals, guards and checks work.
          const names = (tools || allowed).map((x) => x.name);
          let raw = ''; let shown = '';
          const onText = (x) => {
            raw += x;
            const v = reactStreamView(raw);
            const cur = v.final || v.thought || '';
            if (cur.startsWith(shown)) { if (cur.length > shown.length) live.text(cur.slice(shown.length)); }
            else live.text(cur); // the view switched from thought to final: the corrected-reply path shows the truth at the end
            shown = cur;
          };
          const call = (msgs) => cliModelCall(model, msgs, [], turnUsage, { signal, onText, onThink: live.think, sessionId: sessionId || rec?.id || '', turnId, loop: true, effort, silent });
          let r = await call(view);
          let d = parseReact(r.content || '', names);
          if (d.problem) { // one repair request, then the text is the answer
            const first = r.content || ''; raw = ''; shown = '';
            r = await call([...view, { role: 'assistant', content: first }, { role: 'user', content: REACT_REPAIR_NOTE }]);
            d = parseReact(r.content || '', names);
          }
          reply.reasoning = d.thought || '';
          reply.usage = r.usage;
          if (d.problem && !d.calls?.length) { reply.content = before + (r.content || '').trim(); reply.toolCalls = []; }
          else if (d.final != null) { reply.content = before + d.final; reply.toolCalls = []; }
          else {
            reply.content = before; reply.toolCalls = d.calls.map((c, i) => ({ id: `cli_${Date.now().toString(36)}_${i}`, name: c.name, args: c.args || {} }));
            live.end(); live = null; // the thought was streamed; the tool cards follow (commitReply shows nothing more)
          }
        } else {
          const r = await cliModelCall(model, view, tools, turnUsage, { signal, onText: (x) => { reply.content += x; live.text(x); }, onThink: live.think, sessionId: sessionId || rec?.id || '', turnId, loop: true, effort, silent });
          Object.assign(reply, r, { content: before + (r.content || '') });
        }
      } catch (e) { live?.stop(); live?.end(); live = null; throw e; }
      reply.ms = (reply.ms || 0) + (Date.now() - t0); // how long this reply took (the trace reads it; retries add up)
      live?.stop();
    },
    isLocal: () => /^(ollama|lmstudio|llamacpp|vllm|local)/.test(String(model?.provider || '')),
    notice: (kind, i) => {
      if (silent) return;
      if (kind === 'net') {
        console.log(`\n${C.dim}(The connection dropped${i.said ? ' mid-reply' : ''}: trying again in ${Math.round(i.ms / 1000)}s${i.said ? ', going on from where it stopped' : ''}.)${C.reset}`);
        emit({ type: 'system', subtype: 'network_retry', wait_ms: i.ms, resumed: !!i.said, error: String(i.error?.message || i.error).slice(0, 200) });
      } else if (kind === 'busy') {
        console.log(`${C.dim}(${model.provider}:${model.name} is busy or rate-limited: trying again in ${Math.round(i.ms / 1000)}s)${C.reset}`);
        emit({ type: 'system', subtype: 'rate_limited', wait_ms: i.ms, model: `${model.provider}:${model.name}` });
      }
    },
    waitNet: (ms) => waitForNet(ms, { signal, online: async () => (await srv.netWatch.get(true).catch(() => null))?.online === true }).catch(() => {}),
    pause: (ms) => pause(ms, signal),
    busyBudget: () => CLI_RUN.resumeMs,
    modelKey: () => `${model.provider}:${model.name}`,
    // Any other failure: the next fallback model (--fallback-model, or Settings' fallback models).
    nextModel: async (tried, e) => {
      while (CLI_RUN.fallback.length) {
        const m = await getAvailableCliModel(CLI_RUN.fallback.shift()).catch(() => null);
        if (!m || tried.has(`${m.provider}:${m.name}`)) continue;
        console.log(`${C.dim}(${model.provider}:${model.name} failed: ${String(e?.message || e).slice(0, 160)}. Going on with ${m.provider}:${m.name}.)${C.reset}`);
        emit({ type: 'system', subtype: 'fallback', from: `${model.provider}:${model.name}`, to: `${m.provider}:${m.name}`, error: String(e?.message || e).slice(0, 300) });
        for (const k of Object.keys(model)) delete model[k];
        Object.assign(model, m);
        return m;
      }
      return null;
    },
    replyEnded: () => {},
    // A reply set aside: before it is in the history, its line just ends; after, it is taken out again.
    dropReply: (reply, o = {}) => {
      if (committed === reply) {
        const i = messages.lastIndexOf(assistantMsg); if (i >= 0) messages.splice(i, 1);
        rec?.drop?.(recMsg);
        committed = null; assistantMsg = null; recMsg = null;
      } else { live?.end(); live = null; }
      if (o.why && !o.quiet) console.log(`${C.dim}(Comedy Harness: ${o.why})${C.reset}`);
    },
    leave: () => {},
    repair: (reply, tools, later) => {
      if (!reply.toolCalls.length && reply.content && tools.length) { // a call written as text (JSON, or "find_guide good-ui")
        const r = rescueTextCalls(reply.content, tools, later);
        if (r) { reply.toolCalls = r.calls; reply.content = r.text; }
      }
      // other harnesses' names and arguments, see toolrepair.js; a video tool (the app's) is answered that it needs the app
      reply.toolCalls = reply.toolCalls.map((tc) => (VIDEO_TOOLS.includes(tc.name) || tc.name === 'start_session' ? tc : repairToolCall(tc, tools, later)));
      for (const c of reply.toolCalls) if (c.args && typeof c.args === 'object') c.args = mapScratch(c.args, scratchHere); // scratchpad/... -> this chat's scratchpad
      // The shape picked with /ratio: every picture and video is made in it, unless the user's message asks for another
      // size or shape; an svg drawn for another shape goes back to the model (public/mediaratio.js, as in the app).
      if (ratioInfo(cliRatio)) {
        for (const c of reply.toolCalls) {
          if (!CLI_SHAPED.has(c.name) || c.error || !c.args || typeof c.args !== 'object') continue;
          const sh = chatShape(c.name, c.args, { ratio: cliRatio, userText: cliGoals.at(-1) || '' });
          if (sh.error) c.error = `Error: ${sh.error}`; else c.args = sh.args;
        }
      }
    },
    activate: (names) => { for (const n of names) cliActivate(n); },
    fixNames: (text) => fixNames(text, [...messages.filter((m) => m.role === 'user' && !m.harness).map((m) => cliMsgText(m.content)), ...log.filter((c) => c.name === 'web_search').map((c) => c.content.slice(0, 3000)).slice(-4), redo.lookup || ''].join('\n')),
    evidence: () => [t.found || '', ...log.filter((c) => ['web_search', 'web_fetch', 'web_interact'].includes(c.name) && c.ok !== false).map((c) => c.content), redo.lookup || ''].join('\n\n'),
    redo: (kind, v) => { redo[kind] = v; },
    recallLatest: () => t.recallLatest || null,
    webOn: () => cliWebOn(),
    localNote: () => cliLocalNote, // a file in the folder: read, not searched
    searched: (term) => String(t.searchedFirst || '').toLowerCase().includes(term.toLowerCase()) || log.some((c) => c.name === 'web_search' && String(c.args?.query || '').toLowerCase().includes(term.toLowerCase())),
    // The term with words from the user's sentence first; when nothing that comes back mentions the term, the term
    // alone once more (public/lookup.js). The results go with the user's message for the second try.
    lookup: async (gap) => {
      live?.end(); live = null;
      process.stdout.write('\r\x1b[K');
      console.log(`  ${C.accent}●${C.reset} ${C.bold}${C.text}web_search${C.reset} ${C.accentSoft}${gap.term}${C.reset} ${C.faint}(auto-lookup "${gap.query}")${C.reset}`);
      let hits = [];
      try {
        hits = resultsMention((await srv.webSearch(gap.query)).results, gap.term);
        if (!hits.length && gap.query.toLowerCase() !== gap.term.toLowerCase()) hits = resultsMention((await srv.webSearch(gap.term)).results, gap.term);
      } catch { /* nothing found */ }
      if (!hits.length) return false;
      console.log(`  ${C.rule}╰─${C.reset} ${C.muted}${hits.length} result${hits.length === 1 ? '' : 's'}: ${hits.map((x) => x.title).join(' | ').slice(0, 110)}${C.reset}`);
      redo.lookup = `[Web search results fetched just now by Comedy Harness:\n${hits.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n')}\n]\n\n${lookupNote(gap.term)}`;
      return true;
    },
    commitReply: (reply) => {
      live?.show(reply.content); live = null;
      if (!silent && reply.content) emit({ type: 'assistant', text: reply.content });
      assistantMsg = {
        role: 'assistant',
        content: reply.content || '',
        ...(reply.toolCalls.length ? {
          tool_calls: model.provider === 'ollama'
            ? reply.toolCalls.map((x) => ({ function: { name: x.name, arguments: x.args } }))
            : reply.toolCalls.map((x) => ({ id: x.id, type: 'function', function: { name: x.name, arguments: JSON.stringify(x.args) } })),
        } : {}),
      };
      if (reply.thinkingBlocks?.length) assistantMsg.thinking_blocks = reply.thinkingBlocks; // (Anthropic: sent back with the reply)
      messages.push(assistantMsg);
      if (reply.ms != null) cliReplyMs.set(assistantMsg, reply.ms); // the trace reads these; they never go on the wire
      if (reply.reasoning) cliThought.set(assistantMsg, reply.reasoning);
      if (reply.forcedFinal) cliForced.add(assistantMsg);
      recMsg = rec?.assistant(reply, model, routedFrom);
      committed = reply;
    },
    statusOnly: () => {},
    nudge: (text, o = {}) => {
      if (!silent && !o.quiet && o.what) console.log(`${C.dim}(Comedy Harness: ${o.what})${C.reset}`);
      messages.push({ role: 'user', content: text, harness: true });
    },
    appendNote: (reply, note) => {
      if (!silent) console.log(`${C.warn}${String(note).replace(/^\*|\*$/g, '')}${C.reset}`);
      reply.content = `${reply.content ? `${reply.content}\n\n` : ''}${note}`;
      if (assistantMsg && committed === reply) assistantMsg.content = reply.content;
      if (recMsg && committed === reply) { recMsg.content = reply.content; rec?.save?.(); }
    },
    log: () => log,
    workspace: () => workspace,
    shipInfo: (folder) => cliShipInfo(workspace, folder),
    workCheck: async (files, renames) => srv.workCheck(workspace, files, renames),
    pageAddress: async (f) => pageAt(await srv.previewUrlFor(workspace).catch(() => ''), workspace, f),
    openTodos: () => openSteps(rec?.session?.todos || []).map((x) => x.content),
    readFile: async (p) => fs.readFileSync(path.resolve(workspace, p), 'utf8'),
    // The teamwork reviewer: a helper that reads and runs, never edits (cliHarnessTool delegate_task, review: true).
    review: async (task) => {
      const r = await cliHarnessTool({ id: `call_review_${Date.now().toString(36)}`, name: 'delegate_task', args: { role: 'Reviewer', task, review: true } }, { model, workspace, mode, perm, askFn, signal, rec, helper, turnId });
      const v = reviewVerdict(r ? { ok: r.ok !== false, output: r.output } : null, allowed.map((x) => x.name));
      console.log(`  ${C.rule}╰─${C.reset} ${C.muted}${v.problems ? 'The reviewer found problems.' : v.good ? 'The reviewer found nothing to fix.' : 'No verdict from the reviewer.'}${C.reset}`);
      if (v.problems) messages.push({ role: 'user', content: v.text, harness: true });
      return v;
    },
    preview: async () => srv.previewUrlFor(workspace).catch(() => ''),
    runHooks: (event, payload) => cliHooks(event, { session_id: rec?.id || 'cli', ...payload }, workspace).catch(() => null),
    // The pull-request question at the end of a job (public/prflow.js): only when a person is at the terminal to
    // answer (not --print/json/automation/ACP). Null when not due or unanswered, else { choice, info } — the picked
    // option's index and the branchInfo — which public/turnloop.js turns into the prFollowUp nudge.
    askPr: async ({ log }) => {
      if (helper || rec?.session?.automation || !cliInteractive || signal?.aborted) return null;
      const info = await branchInfo(workspace).catch(() => null);
      if (!prAskDue(host.ctx(allowed), log, info, typed)) return null;
      info.suite = await suiteOf(info.root).catch(() => null);
      try { // the branch's open PR, when GitHub can be reached quickly (the question then says "push to PR #N")
        const repo = await gitx.githubRepo(info.root);
        if (repo) info.pr = await Promise.race([srv.github.forBranch(repo, info.branch, await gitx.headSha(info.root)), new Promise((r) => setTimeout(() => r(null), 4000))]).catch(() => null);
      } catch { /* offline: the plain question */ }
      const spec = prQuestion(info);
      const rows = spec.options.map((o, j) => `  ${C.accentSoft}${j + 1}.${C.reset} ${C.text}${o.label}${C.reset}${o.recommended ? ` ${C.ok}(recommended)${C.reset}` : ''}${o.description ? `\n     ${C.muted}${o.description}${C.reset}` : ''}`);
      console.log(`\n${C.bold}${C.accent}Question:${C.reset} ${C.text}${spec.question}${C.reset}\n${rows.join('\n')}`);
      const ans = await cliAskText(`${C.accent}answer\u276f${C.reset} `, signal);
      if (!ans) return null;
      Object.assign(turn, turnFlags(`${typed || ''}\n${ans}`)); // the answer is the user's own words too
      const picks = askPicksFrom(spec, ans);
      const choice = picks ? spec.options.findIndex((o) => o.label === picks[0]) : -1;
      return { choice, info, note: choice >= 0 ? '' : ans };
    },
    // The end of a job: the report (public/report.js, it stays in the history for the next turn), the project's notes,
    // and the next-step box (public/turnend.js: the model's wrap_up, or the harness's recap from the tool log).
    finishJob: async (reply) => {
      const facts = reportFacts(log);
      const full = withReport(reply.content, facts);
      if (full !== String(reply.content || '')) {
        console.log(`\n${C.dim}${full.slice(String(reply.content || '').length).trim()}${C.reset}`);
        reply.content = full;
        if (assistantMsg && committed === reply) assistantMsg.content = full;
        if (recMsg && committed === reply) recMsg.content = full;
      }
      if (!helper) await cliJobNotes(facts, full);
      const box = !helper ? cliTurnWrap || harnessRecap(facts) : null;
      if (box) { cliNextStep(box); if (recMsg) { recMsg.nextStep = box; rec?.save?.(); } }
    },
    answered: () => false,
    parallelSafe: (tc) => CLI_PARALLEL.has(tc.name) && !tc.error && !!toolFn(tc) && decide(tc) === 'run' && !limited(tc), // reads that need no OK start together
    formTeam: () => {},
    readOnly: (name) => CLI_READ_ONLY.has(name),
    runTool: (tc, reply, o = {}) => runOne(tc, !!o.grouped),
    toolResult: (tc, r) => pushTool(tc, r),
    afterGroup: () => {},
    react: () => react, // on the JSON protocol (public/react.js)
    stepLimit: (max) => { if (!silent) console.log(`${C.warn}Stopped after ${max} steps (the most for one answer; --max-turns changes it). Say "continue" to go on.${C.reset}`); },
  };
  try {
    // A helper's task is not the user's message: its tools and the guide it names, nothing searched or answered for it.
    // (The app's Obsidian note work and Office files for models that won't call the tool, the folder for a chat with
    // none, light turns and its language for the harness's own words are the window's: here the model calls the note
    // and Office tools itself, every chat has a folder, and the terminal speaks English.)
    if (helper) { triggerTools(); await namedGuide(); }
    else await prepareTurn({ isWake: () => false, jokeTurn: () => joke || null, openLinks, sayLang: async () => {}, quickAnswer, searchFirst, recall, notes: findVault, office: async () => {}, projectFolder: async () => {}, preview: async () => {}, mcp: async () => {}, canTools: () => allowed.length > 0, lightTurn: () => false, triggerTools, guides: namedGuide, craftGuide }, t);
    await runTurnLoop(host, t);
  } catch (e) {
    live?.stop(); live?.end();
    if (signal?.aborted || e?.name === 'AbortError') { console.log(`\n${C.warn}Stopped${C.reset}`); return; }
    throw e;
  } finally {
    if (turnSkill.thinkSet) cliEffortSet = turnSkill.thinkBefore;
    cliHookCtx.skills = prevHookSkills;
    // The turn ended while the chat was still in its worktree (no exit_worktree): its changes go on the branch, as
    // a helper's do (delegate_task), and the working folder goes back, so no copy is left behind.
    if (wt) {
      const w = wt; wt = null; workspace = w.from;
      const fin = await srv.finishHelperWorktree({ repo: w.repo, root: w.root, branch: w.branch, base: w.base, message: `Work from the chat "${rec?.session?.title || 'Chat'}"` }).catch((e) => ({ error: e.message }));
      console.log(`${C.dim}(The turn ended in the worktree: ${fin.error ? `its changes could not be put on a branch (${fin.error}); they are still in ${w.root}` : fin.changed ? `its changes are committed on the branch ${fin.branch}, to merge or delete` : 'nothing was changed there, so the copy and its branch were removed'}.)${C.reset}`);
    }
  }
  if (signal?.aborted) { console.log(`${C.warn}Stopped${C.reset}`); return; }
  // A turn that ended another way (a call that ends it, out of steps) still tells your Stop hooks (not waited for).
  if (!helper && !t.stopHookRan) cliHooks('Stop', { session_id: rec?.id || 'cli', last_message: String([...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '').slice(0, 20000) }, workspace, [...turnSkill.skills]).catch(() => {});
  // Not read in time: a message is the next one by itself, the rest goes with it.
  if (!helper) for (const x of cliSteerQueue.splice(0, cliSteerQueue.length)) { if (x.kind === 'message') cliUnread.push(x.text); else cliInjected.push(x); }
}
// The note for a reply done again (and today's date) goes with the user's latest message (a copy: the history is not changed).
function addToLastUser(view, text) {
  let target = -1;
  for (let i = view.length - 1; i >= 0; i--) {
    if (view[i].role === 'user' && !view[i].harness) { target = i; break; }
    if (view[i].role === 'user' && target < 0) target = i;
  }
  if (target < 0) return;
  const m = view[target];
  if (typeof m.content === 'string') view[target] = { ...m, content: `${m.content}\n\n${text}` };
  else if (Array.isArray(m.content)) {
    const k = m.content.findIndex((p) => p?.type === 'text');
    view[target] = { ...m, content: k >= 0 ? m.content.map((p, j) => (j === k ? { ...p, text: `${p.text}\n\n${text}` } : p)) : [{ type: 'text', text }, ...m.content] };
  }
}
// `comedy rea <file>` and /rea <file>: REA (Reverse Engineer Anything) says what the file or app folder is; an archive
// or app package also gets its inventory summary. Without an installed REA, the small built-in header check runs.
// comedy upgrade: the terminal's Update button. Says why when there's nothing to do (no newer release, its checks still
// running or failed, offline, not on main), else asks, then brings the source folder to that release: update.bat pull in
// this window (Windows), Git and npm install (macOS, Linux). Returns the exit code.
async function cliUpgrade(opts) {
  const st = await srv.selfUpdateState({ force: true });
  const short = (c) => String(c || '').slice(0, 7);
  const n = st.remote?.behind || 0;
  const commits = n ? ` (${n} new commit${n === 1 ? '' : 's'})` : '';
  const name = st.remote?.tag || 'A newer release';
  if (st.state === 'off') { console.log('The update check is off (Settings → General → Check for Updates).'); return 0; }
  if (st.state === 'current') { console.log(`${C.ok}Up to date${C.reset} ${C.muted}(${short(st.local?.commit)}, GitHub has no newer release)${C.reset}`); return 0; }
  if (st.state === 'pending') { console.log(`${name} is out${commits}, but its checks haven’t all finished${st.checks?.waiting?.length ? ` (${st.checks.waiting.join(', ')})` : ''}. Try again in a few minutes.`); return 0; }
  if (st.state === 'failed') { console.log(`${C.bad}Not updating:${C.reset} ${name} is out${commits}, but a check failed (${(st.checks?.failed || []).join(', ')}).`); return 1; }
  if (st.state === 'diverged') { console.log(`This copy has commits that ${name} doesn’t, and ${name} has new ones too. Merge or rebase by hand.`); return 1; }
  if (st.state !== 'available') { console.log(`Couldn’t check for updates${st.reason === 'offline' ? ': there is no internet connection' : st.error ? `: ${st.error}` : ''}`); return 1; }
  if (st.mode === 'release' && st.plan) {
    const { tag, asset, sumsAsset } = st.plan;
    const mb = asset.size ? `${(asset.size / (1024 * 1024)).toFixed(1)} MB` : 'unknown size';
    console.log(`${C.bold}${C.accent}Release update ready:${C.reset} ${tag} (${short(st.remote?.commit)}), every check green.`);
    console.log(`  Asset: ${asset.name} (${mb}) · Checksums: ${sumsAsset.name}`);
    let ok = !!opts.yes;
    if (!ok) {
      if (!process.stdin.isTTY) { console.log('Run it with --yes to download and verify without asking.'); return 1; }
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      ok = await askOn(rl)(`Download and verify ${asset.name} (${mb}) from GitHub Releases? (y/N): `);
      rl.close();
    }
    if (!ok) { console.log('Not downloaded'); return 0; }
    try {
      const done = await srv.confirmReleaseUpdate({ confirm: true, tag });
      console.log(`${C.ok}Verified SHA-256${C.reset} (${done.sha256.slice(0, 16)}…)`);
      console.log(`Staged release file: ${done.file}`);
      return 0;
    } catch (e) { console.error(`${C.bad}Release update failed:${C.reset} ${e.message}`); return 1; }
  }
  console.log(`${C.bold}${C.accent}Update ready:${C.reset} ${name}${commits}, every check green.${st.remote.url ? ` What's new: ${st.remote.url}` : ''}`);
  if (st.blocker) { console.error(`${C.bad}Can’t update here:${C.reset} ${st.blockerText}`); return 1; }
  let ok = !!opts.yes;
  if (!ok) {
    if (!process.stdin.isTTY) { console.log('Run it with --yes to update without asking.'); return 1; }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    ok = await askOn(rl)(`Update now? It closes the desktop app, gets ${name}, installs and rebuilds. (y/N): `);
    rl.close();
  }
  if (!ok) { console.log('Not updated'); return 0; }
  const src = st.local.source;
  const r = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/c', 'update.bat', 'pull'], { cwd: src, stdio: 'inherit', env: { ...process.env, ...releaseEnv(st.remote) } })
    : spawnSync('sh', ['-c', releasePullCommand(st.remote)], { cwd: src, stdio: 'inherit' });
  if (r.status !== 0) return r.status || 1;
  await fetchReleaseTags(src); // (this copy's version is the newest release tag it has)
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
    console.log(r.ok ? `${C.ok}The agent answers:${C.reset} ${r.agent}, ACP version ${r.protocolVersion}.` : `${C.bad}The agent didn’t answer:${C.reset} ${r.error}`);
    return r.ok ? 0 : 1;
  }
  let failed = 0;
  for (const t of found) {
    if (!remove && t.needsExtension && !t.extensionInstalled) {
      const ext = extensionInstallCommand(t);
      if (!ext || dry) { console.log(`  ${C.faint}○${C.reset} ${t.name}: ${t.notes}`); continue; }
      const rl = !opts.yes && process.stdin.isTTY ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
      const ok = opts.yes ? false : rl ? await askOn(rl)(`${t.name} needs the “${t.needsExtension}” extension (a download from its marketplace, about 1 MB). Install it? (y/N): `) : false;
      rl?.close();
      if (!ok) { console.log(`  ${C.faint}○${C.reset} ${t.name}: skipped (needs the ${t.needsExtension} extension)`); continue; }
      const r = spawnSync(ext.command, ext.args, { stdio: 'inherit', shell: process.platform === 'win32' && /.(cmd|bat)$/i.test(ext.command) });
      if (r.status !== 0) { console.log(`  ${C.bad}✗${C.reset} ${t.name}: the extension didn’t install`); failed++; continue; }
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
  console.log(net.online ? `${C.ok}Online.${C.reset} ${C.muted}Without the internet, these won’t work:${C.reset}` : `${C.bad}${offlineLines()[0]}${C.reset}`);
  for (const l of offlineLines().slice(1)) console.log(`${C.muted}${l}${C.reset}`);
  console.log(`${C.muted}Still works: ${WORKS_OFFLINE.join(' · ')}.${C.reset}`);
}

// comedy update and /update: the same as the update button beside the name in the app (updateAll in server.js): every
// plugin fetched again from its source, then REA and every allowed MCP server restarted and listed again. What would
// download is named and asked first (--yes answers for you; with no one to answer, it is left out).
async function cliUpdateAll(workspace, ask) {
  const plan = srv.updatePlan(workspace);
  const tools = plan.codeTools || [];
  if (!plan.plugins.length && !plan.mcp.length && !plan.rea && !tools.length) { console.log('No MCP servers or plugins to update.'); return null; }
  const why = [plan.downloads.length ? `Updating ${plan.downloads.join(', ')} downloads them again from the internet.` : '',
    plan.lookups?.length ? `MCP servers (${plan.lookups.join(', ')}) look for newer versions and download them.` : '',
    tools.length ? `Code Intelligence (${tools.map((t) => t.name).join(', ')}) looks for newer versions and downloads them.` : ''].filter(Boolean).join(' ');
  const downloads = why ? await ask(`${C.warn}${why} Download? (y/N): ${C.reset}`) : false;
  console.log(`${C.dim}Updating ${[plan.rea && 'REA', ...plan.mcp.map((x) => x.label || x.name), ...tools.map((t) => t.name), ...plan.plugins.map((x) => x.name)].filter(Boolean).join(', ')}…${C.reset}`);
  const r = await srv.updateAll(workspace, { downloads });
  // What happened to each: updated (old → new), already the newest, only restarted, or not updated (why).
  const what = (x) => (x.from && x.version && x.from !== x.version && !x.upToDate ? ` ${x.from} → ${x.version}` : x.version ? ` ${x.version}` : '')
    + (x.online ? ' · online, always the newest' : x.upToDate ? ' · already up to date' : x.restarted ? ' · restarted (nothing to look up)' : '');
  const line = (kind, x, extra = '') => console.log(`  ${x.ok ? `${C.ok}✓` : `${C.bad}✗`}${C.reset} ${kind} ${C.accentSoft}${x.name}${C.reset}${x.ok ? `${C.dim}${what(x)}${extra}${C.reset}` : ` ${C.dim}(${x.error || 'failed'})${C.reset}`}`);
  if (r.rea) line('MCP', { name: 'REA', ...r.rea }, ` · ${r.rea.tools} tools`);
  for (const x of r.mcp) line('MCP', x, ` · ${x.tools} tool${x.tools === 1 ? '' : 's'}`);
  for (const x of r.codeTools || []) line('code', x);
  for (const x of r.plugins) line('plugin', x);
  const all = [...(r.rea ? [r.rea] : []), ...r.mcp, ...(r.codeTools || []), ...r.plugins];
  if (all.length && all.every((x) => x.ok && (x.upToDate || x.online || x.restarted))) console.log(`${C.ok}Everything is already up to date.${C.reset}`);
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
      console.log(`  ${p.enabled !== false ? C.ok + 'on ' : C.faint + 'off'}${C.reset} ${C.accentSoft}${p.name}${C.reset} ${p.version || ''} ${C.dim}${[x.commands?.length && `${x.commands.length} commands`, x.skills?.length && `${x.skills.length} skills`, x.agents?.length && `${x.agents.length} agents`, x.hooksFile && 'hooks', x.mcpServers?.length && `${x.mcpServers.length} MCP servers`, x.mods?.length && `${x.mods.length} mods`, p.kind === 'mcpb' && 'MCP Bundle'].filter(Boolean).join(', ')}${C.reset}`);
    }
    for (const mk of reg.marketplaces()) console.log(`  ${C.accent}marketplace${C.reset} ${mk.name} ${C.dim}${mk.source}${C.reset}`);
    return;
  }
  if (sub === 'install' || sub === 'update') {
    let src = rest.join(' ').trim();
    if (sub === 'update') src = reg.list().find((p) => p.name === src)?.source || '';
    if (!src) { console.error(`Usage: comedy plugin ${sub} <${sub === 'update' ? 'name' : 'source'}>`); process.exitCode = 1; return; }
    const k = sourceKind(src);
    if (k.download && !(await ask(`${C.warn}Getting ${src} downloads it (${k.kind}). Continue? (y/N): ${C.reset}`))) { console.log('Not installed'); return; }
    let wantSha = opts.sha256 || '';
    if (!wantSha) {
      for (const mk of reg.marketplaces()) {
        try {
          const hit = readMarketplace(mk.dir).plugins.find((x) => x.source === src);
          if (hit?.sha256) { wantSha = hit.sha256; break; }
        } catch { /* unreadable marketplace */ }
      }
    }
    const got = await fetchSource(src, { sha256: wantSha }).catch((e) => { console.error(e.message); return null; });
    if (!got) { process.exitCode = 1; return; }
    try {
      const pv = reg.preview(got.dir);
      console.log(`${C.bold}${pv.name}${C.reset} ${pv.version}${pv.description ? ` — ${pv.description}` : ''}`);
      if (got.sha256) console.log(`  SHA-256: ${got.sha256}${got.verified ? ` ${C.ok}(verified)${C.reset}` : ''}`);
      if (pv.parts) for (const [label, items] of [['commands', pv.parts.commands.map((c) => c.name)], ['skills', pv.parts.skills], ['helper agents', pv.parts.agents], ['MCP servers', pv.parts.mcpServers.map(([n, c]) => `${n} (${c.url || [c.command, ...(c.args || [])].join(' ')})`)], ['mods', pv.parts.mods.map((x) => x.name)]]) if (items.length) console.log(`  ${label}: ${items.join(', ')}`);
      if (pv.parts?.hooksFile) console.log(`  Hooks: ${pv.parts.hooksFile}`);
      if (pv.server) console.log(`  MCP Server: ${[pv.server.command, ...(pv.server.args || [])].join(' ')}`);
      if (Object.keys(pv.userConfig || {}).length) console.log(`${C.dim}  It asks for settings (${Object.keys(pv.userConfig).join(', ')}): set them in Customizations → Plugins after installing.${C.reset}`);
      if (!(await ask(`Install ${pv.name}? Its hooks and MCP servers run commands on this PC while it is on. (y/N): `))) { console.log('Not installed'); return; }
      const done = await reg.install(got.dir, { source: src, sha256: got.sha256 || '' });
      srv.pluginsChanged();
      console.log(`${C.ok}Installed ${done.name}${C.reset}`);
    } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await got.cleanup(); }
    return;
  }
  if (sub === 'remove' || sub === 'uninstall') { console.log((await reg.remove(rest[0] || '')) ? `Removed ${rest[0]}` : `No plugin called ${rest[0]}`); return; }
  if (sub === 'enable' || sub === 'disable') { console.log(reg.setEnabled(rest[0] || '', sub === 'enable') ? `${rest[0]} is ${sub === 'enable' ? 'on' : 'off'}.` : `No plugin called ${rest[0]}`); return; }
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
  console.log(`${C.bold}${C.accent}Skill Check-Up:${C.reset} ${cust.skills.length} skills, ${findings.length} findings (${findings.filter((f) => f.level === 'problem').length} problems)`);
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
// What each tool message in the CLI's history was (for pruning it later), and the user's tasks in this run.
const toolMeta = new WeakMap();
const cliReplyMs = new WeakMap(); // assistant message -> how long its model reply took (the trace reads it; off the wire)
const cliThought = new WeakMap(); // assistant message -> its reasoning / ReAct thought (the trace reads it; off the wire)
const cliForced = new WeakSet(); // assistant messages that were the forced final answer (the step budget ran out)
let cliReact = false; // this turn's model cannot call tools natively: the ReAct JSON protocol (set in doTurn)
const cliGoals = [];
// The request as the model sees it: old long tool results become breadcrumbs, a file read before a later edit is
// marked stale, and the task is pinned after the last tool result (public/steer.js; the app does the same).
function cliView(messages, model, log, plan, summaryText = cliSummary, keptFor = null) {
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
  if (summaryText && view[0]?.role === 'system') view[0] = { ...view[0], content: `${view[0].content}\n\nSummary of the earlier part of this conversation (older messages were compacted):\n${summaryText}` };
  const keptText = summaryText ? compactExtras(keptFor || cliKept) : '';
  if (keptText && view[0]?.role === 'system') view[0] = { ...view[0], content: `${view[0].content}\n\n${keptText}` };
  const last = view.at(-1);
  if (log.length && last?.role === 'tool') {
    const pin = anchorNote({ goal: taskGoal(cliGoals), done: doneSoFar(log), plan, also: cliSaid });
    if (pin) view[view.length - 1] = { ...last, content: `${last.content}\n\n${pin}` };
  }
  return view;
}

async function main() {
  const opts = parseFlags(cmd ? rawArgs.slice(1) : rawArgs);
  if (opts.version) { console.log(`comedy-harness ${srv.APP_VERSION}`); return; }
  if (opts.help) { showHelp(); return; }

  let workspace = opts.dir || srv.settings.defaultWorkspace || process.env.COMEDY_ENGINE_CWD || process.cwd(); // (an engine session's thread cannot chdir: lib/runtime/engine.js)
  if (opts.unknown.length) { console.error(`Unknown option${opts.unknown.length > 1 ? 's' : ''}: ${opts.unknown.join(' ')} (comedy --help lists them).`); process.exit(2); }

  if (cmd === 'schedule' || cmd === 'automations') {
    const r = await cliManageAutomations(opts.rest, { yes: !!opts.yes });
    process.exit(r.ok ? 0 : 1);
  }
  if (cmd === 'memory') {
    const r = await cliManageMemory(opts.rest, { workspace, category: opts.category || '', project: !!opts.project, yes: !!opts.yes, useStdin: !!opts.stdin });
    process.exit(r.ok ? 0 : 1);
  }
  if (cmd === 'sessions') {
    const r = await cliManageSessions(opts.rest, { workspace, all: !!opts.all, archived: !!opts.archived });
    process.exit(r.ok ? 0 : 1);
  }
  if (cmd === 'rewind') {
    const list = await cliChatsIn(workspace);
    const id = opts.rest[0] ? ((await srv.readSession(opts.rest[0])) || list.find((x) => x.id.startsWith(opts.rest[0])))?.id : list[0]?.id;
    if (!id) { console.log('No chat to rewind in this folder (comedy sessions lists them).'); return; }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const rwArg = [opts.rest[1] || '', opts.rewindMode || '', opts.force ? '--force' : ''].filter(Boolean).join(' ');
    await cliRewind(id, askTextOn(rl, { pipe: true }), askOn(rl), { arg: rwArg });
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
  // Code intelligence (lib/codetools.js): every language server, formatter, CodeGraph and RTK (and the Go, .NET SDK and
  // Java they run on), and installing the missing ones.
  if (cmd === 'lsp') {
    const status = () => srv.codeToolsStatus(srv.DATA, { settingsLsp: srv.settings.lspServers });
    const line = (t) => (t.state === 'ready' ? `${[t.program, t.version].filter(Boolean).join(' ') || 'found'} (${t.where})`
      : t.state === 'needs' ? `needs ${t.needs}` : t.state === 'comes-with' ? `comes with ${t.comesWith}` : t.state === 'failed' ? `installing failed: ${t.error}` : t.state === 'off' ? 'off' : t.state === 'not-needed' ? 'not needed (no server above runs on it)' : 'not on this PC (comedy lsp install)');
    // Go, the .NET SDK and Java come after the rest, under their own heading: they are there for gopls, csharp-ls and jdtls.
    const list = () => { let head = false; for (const t of status().tools) { if (t.group === 'toolchain' && !head) { head = true; console.log('  What They Run On (downloaded only when a server above needs it):'); } console.log(`  ${head ? '  ' : ''}${t.label}: ${line(t)}`); } };
    if (opts.rest[0] === 'install') {
      const missing = status().tools.filter((t) => t.state === 'missing' || t.state === 'failed');
      if (!missing.length) { console.log('Nothing is missing.'); list(); process.exit(0); }
      if (!opts.yes && process.stdin.isTTY) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const ok = await askOn(rl)(`${C.warn}This downloads ${missing.map((t) => t.name).join(', ')} into Comedy Harness’s data folder. Continue? (y/N): ${C.reset}`); rl.close(); if (!ok) process.exit(0); }
      console.log('Installing…');
      const r = await srv.ensureCodeTools(srv.DATA, { settingsLsp: srv.settings.lspServers });
      for (const x of r.results) console.log(`  ${x.name}: ${x.ok ? `installed ${x.version || ''}`.trim() : `failed: ${x.error}`}`);
      process.exit(r.ok ? 0 : 1);
    }
    list();
    if (!status().node) console.log('  Language servers need Node.js on this PC.');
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
      if (!st.project) { console.log('  No project folder here'); return; }
      const p = st.project;
      console.log(`  ${p.root}: ${p.indexed ? `indexed · ${p.files} files, ${p.nodes} nodes${p.languages.length ? ` · ${p.languages.join(', ')}` : ''}` : 'not indexed (comedy codegraph index)'}`);
      if (p.indexed && p.pending) console.log(`  ${p.pending} changed file${p.pending === 1 ? '' : 's'} since the last index.`);
      if (p.indexed && p.reindexRecommended) console.log('  An older CodeGraph made this index: rebuild it with comedy codegraph rebuild.');
    };
    try {
      if (sub === 'index' || sub === 'rebuild') { console.log(`${sub === 'rebuild' ? 'Rebuilding' : 'Indexing'} ${workspace} with CodeGraph…`); show(await codegraphIndex(workspace, { rebuild: sub === 'rebuild' })); }
      else show(await codegraphStatus(workspace));
    } catch (e) { console.error(e.code === 'home' ? 'CodeGraph won’t index the home folder or a drive root.' : e.message); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'doctor') {
    const doc = await srv.setupCheck(workspace); // the app's own (server.js), so both say the same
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
      if (!e) { console.error(`Environment “${opts.rest[1]}” not found`); process.exit(1); }
      const r = await testEnvironment(e);
      console.log(`${r.ok ? `${C.ok}OK${C.reset}` : `${C.bad}FAILED${C.reset}`}: ${r.message}`);
      process.exit(r.ok ? 0 : 1);
    }
    const list = (srv.settings.environments || []).filter((e) => !e.archived);
    if (!list.length) console.log('No saved environments yet. Run comedy env discover, or add them in the app.');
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
  if (cmd === 'ci-init') {
    try {
      const r = await writeCiWorkflow(workspace, {
        dryRun: !!opts.dryRun,
        force: !!opts.force,
        outPath: opts.out || '.github/workflows/comedy.yml',
        trigger: opts.trigger || '/comedy',
        model: opts.model || '',
        perm: opts.perm || 'workspace',
        maxTurns: opts.maxTurns || 20,
      });
      if (r.dryRun) {
        console.log(`# Dry run — would write ${r.relPath}:\n`);
        process.stdout.write(r.content);
      } else {
        console.log(`Wrote ${r.relPath} (${r.path}).`);
        console.log('Add an AI provider secret (e.g. ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY) in repository Secrets, then mention /comedy on an issue or PR.');
      }
      process.exit(0);
    } catch (e) { console.error(e.message); process.exit(1); }
  }
  if (cmd === 'test') {
    const root = path.resolve(opts.dir || process.cwd()); // the folder you are in (or --dir)
    const pick = opts.rest.find((a) => !a.startsWith('--'));
    const at = (k) => { const i = rawArgs.indexOf(k); return i >= 0 ? rawArgs[i + 1] || '' : ''; };
    let files = listSpecs(root);
    if (pick) files = files.filter((f) => path.basename(f).toLowerCase().replace(/\.test\.md$/, '') === pick.toLowerCase().replace(/\.test\.md$/, ''));
    if (!files.length) { console.log(pick ? `No spec “${pick}” in ${path.join(root, '.comedy', 'tests')}` : `No specs in ${path.join(root, '.comedy', 'tests')} (name.test.md).`); process.exit(1); }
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
      if (sub === 'install' && log === 'ok') { await buildSandboxHelper().catch(() => {}); }
      if (sub === 'uninstall' || log === 'ok') { srv.settings.osSandbox = sub === 'install'; await srv.saveSettings(); } // set up = switched on
      console.log(log === 'ok'
        ? 'The Windows sandbox is ready and switched on for the Sandbox preset (Settings → Permissions turns it off). Outbound network access is blocked at the Windows Firewall layer when Internet is Off or Allowlist; Internet On runs as ComedySandboxNet. In PowerShell the project shows as the drive ComedyWork:\\.'
        : log === 'removed' ? 'Removed.' : log === 'cancelled' ? 'Cancelled' : `It didn’t work: ${log}`);
      process.exit(log === 'ok' || log === 'removed' ? 0 : 1);
    }
    if (sub === 'cleanup') {
      const r = cleanupSandboxGrants(srv.DATA, { forceAll: true });
      if (r.errors.length) { console.error(`Some folders couldn’t be cleaned: ${r.errors.join('; ')}`); process.exit(1); }
      console.log(r.cleaned.length ? `Removed sandbox ACL grants from ${r.cleaned.length} folder${r.cleaned.length === 1 ? '' : 's'}.` : 'No tracked sandbox folder grants to remove.');
      process.exit(0);
    }
    if (sub === 'test') {
      const r = await srv.sandboxSelfTest();
      if (r.checks) {
        for (const [k, v] of Object.entries(r.checks)) {
          console.log(`  ${v.ok ? '✓' : '✗'} ${k}: ${v.detail}`);
        }
      }
      console.log(r.ok ? 'The sandbox works: home folder, .env, and outbound network (Internet Off) are all blocked, and folder ACLs are clean.' : `The check failed:\n${r.output}`);
      process.exit(r.ok ? 0 : 1);
    }
    const st = sandboxStatus(srv.DATA);
    const netLabel = st.network ? 'OS network block active' : (process.platform === 'win32' && st.needsUpgrade ? 'OS firewall rule not set up yet (run comedy sandbox install)' : 'proxy-only network filter');
    console.log(`OS sandbox: ${srv.settings.osSandbox ? 'on' : 'off'} · ${st.kind}: ${st.ready ? `ready (${netLabel})` : process.platform === 'win32' ? 'not set up (comedy sandbox install)' : 'not installed'}${st.trackedGrants ? ` · ${st.trackedGrants} tracked grant(s)` : ''}`);
    process.exit(0);
  }
  if (cmd === 'browser') {
    const sub = opts.rest[0] || 'status';
    if (sub === 'setup') {
      try { const r = setupBridge({ data: srv.DATA, root: srv.ROOT, node: systemNode() }); console.log(`Set up for ${r.registered.join(', ') || 'no browser'}.\nNow, in the browser’s extensions page (chrome://extensions or edge://extensions), turn on Developer mode, click “Load unpacked” and choose:\n  ${r.extensionDir}\nThen restart the browser. The app must be running for the AI to use it.`); process.exit(0); }
      catch (e) { console.error(e.message); process.exit(1); }
    }
    if (sub === 'remove') { removeBridge({ data: srv.DATA }); console.log('Removed. Remove the extension in the browser too.'); process.exit(0); }
    const info = bridgeInfo({ data: srv.DATA });
    let live = null;
    try { const port = JSON.parse(fs.readFileSync(path.join(srv.DATA, 'browser-bridge.json'), 'utf8')).port; live = await (await fetch(`http://127.0.0.1:${port}/api/userbrowser/status`, { headers: { 'x-comedy': '1' }, signal: AbortSignal.timeout(3000) })).json(); } catch { /* the app is not running */ }
    console.log(info.setup ? `Set up. Extension folder: ${info.extensionDir}` : 'Not set up (comedy browser setup)');
    console.log(live ? (live.connected ? `Connected: ${live.browsers.map((b) => b.browser).join(', ')}` : 'The app is running; no browser is connected.') : 'The app isn’t running (the AI uses your browser through the app).');
    process.exit(0);
  }
  if (cmd === 'support-bundle') { const r = await srv.supportBundle(); console.log(`Saved ${r.file} (${Math.round(r.size / 1024)} KB): ${r.parts.join(', ')}. Nothing was sent anywhere.`); process.exit(0); }
  if (cmd === 'plugin' || cmd === 'plugins') { await cliPlugin(opts, workspace); srv.stopMcp(); srv.stopRea(); process.exit(process.exitCode || 0); }
  // comedy upgrade: Comedy Harness itself, from the newest release on GitHub, only when every check on it is green
  // (lib/selfupdate.js). Runs update.bat pull here (Windows): get the release, install, rebuild the desktop app.
  if (cmd === 'upgrade') { process.exit(await cliUpgrade(opts)); }
  if (cmd === 'trust') {
    const [sub = '', ...rest] = opts.rest;
    const subLow = sub.toLowerCase();
    if (subLow === 'list' || subLow === 'ls') {
      const list = srv.trustStore.list();
      if (!list.length) console.log('No trusted or restricted folders recorded yet.');
      for (const f of list) console.log(`  ${f.state.padEnd(10)} ${f.path}${f.source ? ` ${C.dim}(${f.source})${C.reset}` : ''}`);
      process.exit(0);
    }
    const target = ['status', 'allow', 'trusted', 'session', 'restrict', 'restricted', 'revoke', 'remove', 'untrust'].includes(subLow)
      ? (rest[0] ? path.resolve(rest[0]) : workspace)
      : (sub ? path.resolve(sub) : workspace);
    if (subLow === 'status') {
      const st = srv.getWorkspaceTrust(target);
      console.log(`${st.workspace}: ${st.state}${st.source ? ` (${st.source})` : ''}`);
      if (st.items?.any) {
        const parts = [
          st.items.mcpServers.length && `.mcp.json (${st.items.mcpServers.join(', ')})`,
          st.items.hooks && '.comedy/hooks.json',
          st.items.extensions.length && `extensions (${st.items.extensions.join(', ')})`,
          st.items.skillShellCommands.length && `skill !cmd (${st.items.skillShellCommands.join(', ')})`,
          st.items.launchConfig && '.comedy/launch.json',
          st.items.rules.length && `rules (${st.items.rules.join(', ')})`,
        ].filter(Boolean);
        console.log(`  Project items: ${parts.join(', ')}`);
      }
      process.exit(0);
    }
    const nextState = subLow === 'session' ? 'session'
      : (subLow === 'restrict' || subLow === 'restricted') ? 'restricted'
      : (subLow === 'revoke' || subLow === 'remove' || subLow === 'untrust') ? 'untrusted'
      : 'trusted';
    const r = srv.setWorkspaceTrust(target, nextState);
    console.log(`${r.workspace}: ${r.state}`);
    process.exit(0);
  }
  if (cmd === 'setup-ide') { process.exit(await cliSetupIde(rawArgs.slice(1), opts)); }
  // comedy models [list | local | pull <name> | delete <name> | unload <name>] [--json]: every model this PC can use
  // now (Ollama's with size and loaded status, then local servers and cloud providers), plus Ollama model management.
  if (cmd === 'models') {
    const sub = String(opts.rest[0] || '').toLowerCase();
    if (['local', 'ollama', 'pull', 'download', 'delete', 'rm', 'remove', 'unload'].includes(sub)) {
      const r = await cliManageOllama(opts.rest, { yes: !!opts.yes });
      process.exit(r.ok ? 0 : 1);
    }
    if (sub && sub !== 'list' && sub !== 'ls') {
      console.error('Usage: comedy models [list | local | pull <name> | delete <name> | unload <name>] [--json]');
      process.exit(1);
    }
    const cat = await srv.modelCatalog();
    if (opts.format === 'json') realStdout(`${JSON.stringify(cat)}\n`);
    else {
      let last = '';
      for (const m of cat.models) {
        if (m.providerName !== last) { last = m.providerName; console.log(`${C.bold}${last}${C.reset}`); }
        const ref = `${m.provider}:${m.name}`;
        const sizeStr = m.provider === 'ollama' && m.size ? cliFmtBytes(m.size) : '';
        const loadStr = m.provider === 'ollama' ? (m.loaded ? ` · ${C.ok}loaded${C.reset}` : ` · ${C.dim}not loaded${C.reset}`) : '';
        const extra = [m.info, sizeStr].filter(Boolean).join(' · ');
        console.log(`  ${ref === cat.current ? `${C.accent}●${C.reset}` : ' '} ${ref}${m.label && m.label !== m.name ? ` ${C.muted}(${m.label})${C.reset}` : ''}${extra ? ` ${C.muted}${extra}${C.reset}` : ''}${loadStr}`);
      }
      if (!cat.models.length) console.log('No models yet: start Ollama or add a cloud key (comedy keys add <provider>).');
      for (const [p, e] of Object.entries(cat.errors || {})) console.log(`${C.muted}${providerDisplayName(p, srv.PROVIDER_MAP)}: ${e}${C.reset}`);
    }
    process.exit(0);
  }
  // comedy keys [list [--all] | add <provider> | remove <provider>]: manage sealed API keys without opening the app.
  if (cmd === 'keys') {
    const r = await cliManageKeys(opts.rest, { all: !!opts.all, yes: !!opts.yes });
    process.exit(r.ok ? 0 : 1);
  }
  // comedy providers [list | add <provider> | remove <provider> | check [provider[:model] …]]: manage provider API keys,
  // or run `check` (one real two-step turn per cloud provider that has a key, public/providercheck.js).
  if (cmd === 'providers') {
    const [sub = 'check', ...names] = opts.rest;
    if (['list', 'ls', 'add', 'set', 'set-key', 'remove', 'rm', 'delete', 'clear', 'clear-key'].includes(String(sub).toLowerCase())) {
      const r = await cliManageKeys([sub, ...names], { all: !!opts.all, yes: !!opts.yes });
      process.exit(r.ok ? 0 : 1);
    }
    const pc = await import('./public/providercheck.js');
    if (sub !== 'check') { console.log('Usage: comedy providers [list [--all] | add <provider> | remove <provider> | check [provider[:model] …]]'); process.exit(1); }
    if (opts.effort) cliEffortSet = opts.effort;
    const keyed = (id) => { const t = srv.cloudTarget(id); return !t.error && !t.p?.local && !t.p?.keyOptional; };
    const wanted = names.length
      ? names.map((n) => { const i = n.indexOf(':'); return { provider: i > 0 ? n.slice(0, i) : n, model: i > 0 ? n.slice(i + 1) : '' }; })
      : Object.keys(srv.PROVIDER_MAP).filter(keyed).map((provider) => ({ provider, model: '' }));
    const results = [];
    for (const w of wanted) {
      const t = srv.cloudTarget(w.provider);
      if (t.error) { results.push(pc.judgeCheck({ provider: w.provider, model: w.model || '?', error: t.error })); continue; }
      const name = w.model || pc.pickCheckModel(w.provider, t.p.models || []);
      const model = { ...((t.p.models || []).find((x) => x.id === name) || {}), ...modelFromRef(`${w.provider}:${name}`) };
      if (opts.format !== 'json') process.stdout.write(`${C.dim}Checking ${w.provider}:${name}…${C.reset}\n`);
      const step = async (n, call) => {
        let pieces = 0; const t0 = Date.now();
        try {
          const r = await callCliModel(model, pc.checkMessages(n, call, call?.thinking), [pc.CHECK_TOOL], { onText: () => { pieces++; } });
          return { text: r.content || '', pieces: pieces + (r.toolCalls?.length ? 1 : 0), reasoning: r.reasoning || '', toolCalls: (r.toolCalls || []).map((c, i) => (i === 0 && r.thinkingBlocks?.length ? { ...c, thinking: r.thinkingBlocks } : c)), usage: r.usage || null, stopReason: r.stopReason || '', effortDropped: !!model.noEffort, ms: Date.now() - t0 };
        } catch (e) { return { error: e.message, pieces, toolCalls: [], usage: null, ms: Date.now() - t0 }; }
      };
      const first = await step(1);
      if (first.error) { results.push(pc.judgeCheck({ provider: w.provider, model: name, error: first.error })); continue; }
      const second = first.toolCalls[0] ? await step(2, first.toolCalls[0]) : null;
      results.push(pc.judgeCheck({ provider: w.provider, model: name, first, second, cost: replyCost(model, first.usage) + replyCost(model, second?.usage) }));
    }
    if (opts.format === 'json') realStdout(`${JSON.stringify({ results })}\n`);
    else console.log(pc.checkReportText(results));
    process.exit(results.every((r) => r.ok) ? 0 : 1);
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

  if (cmd === 'mcp' && opts.rest[0] === 'serve') {
    if (opts.rules?.length) srv.setFlagRules(opts.rules); // --allow / --ask / --deny for this server's calls
    return mcpServe(workspace, opts.yes ? 'all' : normalizePerm(opts.perm));
  }
  if (cmd === 'mcp') { // MCP servers: the list, or connect (start one now; for a project's .mcp.json server, allow it)
    const [sub, ...rest] = opts.rest;
    const name = rest.join(' ').trim();
    if (['connect', 'allow', 'start'].includes(sub) && name) {
      let ok = true;
      if (srv.mcpWouldDownload({ action: 'connect', name }, workspace) && srv.settings.permissions?.askBeforeDownload !== false) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        ok = await askOn(rl)(`${C.bad}[DOWNLOAD DETECTED] Starting “${name}” may download it the first time. Connect? (y/N): ${C.reset}`);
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
      else if (sub === 'stop' || sub === 'kill') { stopBg(srv.DATA, id); console.log(`Stopped ${id}`); }
      else if (sub === 'rm' || sub === 'remove') { removeBg(srv.DATA, id); console.log(`Removed ${id}`); }
      else if (sub === 'respawn') { const r = await respawnBg(srv.DATA, id, { cli: self }); console.log(`Started again as ${r.id}`); }
      else console.log('Usage: comedy agents [list | logs <id> | attach <id> | stop <id> | respawn <id> | rm <id>]');
    } catch (e) { console.error(e.message); process.exitCode = 1; }
    srv.stopRea(); srv.stopMcp();
    process.exit(process.exitCode || 0);
  }
  // Redirect human-readable startup logs to stderr immediately so stream-json stdout stays strictly JSON lines.
  if ((cmd === 'run' || opts.print) && !opts.bg && opts.inputFormat === 'stream-json') useJsonOutput('stream-json');
  const askedMode = String(opts.mode || '').toLowerCase();
  let mode = ['agent', 'plan', 'goal', 'boost', 'chat'].includes(askedMode) || modeFor(workspace, askedMode) ? askedMode : 'agent';
  if (opts.mode && mode !== askedMode) console.log(`${C.warn}Unknown mode “${opts.mode}”: using agent (agent, plan, goal, boost, chat, or a custom mode from .comedy/modes/*.md).${C.reset}`);
  if (opts.effort) cliEffortSet = EFFORTS.includes(opts.effort) ? opts.effort : '';
  let perm = opts.yes ? 'all' : normalizePerm(opts.perm); // --yes: like Turbo (downloads still ask)
  CLI_PROFILE = opts.profile || '';
  PERM_TOOL = opts.permTool || '';
  cliStyle = OUTPUT_STYLES[srv.settings.outputStyle] ? srv.settings.outputStyle : ''; // Settings → General → Output Style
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
      if (list.length > 15) console.log(`  ${C.dim}The newest 15 of ${list.length}. Any number up to ${list.length} works; comedy sessions --all lists them.${C.reset}`);
      const rl0 = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ans = await askTextOn(rl0)('Continue which chat? (number, Enter for a new one) ');
      rl0.close();
      resumed = list[parseInt(ans, 10) - 1] || null;
    }
    if (!resumed) console.log(`${C.dim}No earlier chat to continue here: starting a new one.${C.reset}`);
    else {
      if (!opts.dir && resumed.workspace && fs.existsSync(resumed.workspace) && resumed.workspace !== workspace) { const oldCwd = workspace; workspace = resumed.workspace; cliHooks('CwdChanged', { session_id: resumed.id || 'cli', old_cwd: oldCwd, new_cwd: workspace }, workspace).catch(() => {}); }
      if (!opts.model && resumed.model?.name && resumed.model.provider !== 'studio') model = { provider: resumed.model.provider, name: resumed.model.name };
      if (!opts.mode && (['agent', 'plan', 'goal', 'boost', 'chat'].includes(resumed.mode) || modeFor(workspace, resumed.mode))) mode = resumed.mode;
    }
  }
  // --fork-session: go on in a copy; the original chat stays as it was.
  if (resumed && opts.fork) {
    resumed = { ...JSON.parse(JSON.stringify(resumed)), id: askedId && askedId !== resumed.id ? askedId : srv.newId(), title: `${resumed.title || 'Chat'} (fork)`, forkedFrom: resumed.id, created: Date.now(), source: 'cli' };
    console.log(`${C.dim}Forked into a new chat; the original is unchanged.${C.reset}`);
  }
  // A custom mode's defaults (lib/modes.js): its permission preset when no --perm / --yes said otherwise, and its
  // model for a new chat when no --model / resumed chat named one.
  const modeDef = modeFor(workspace, mode);
  if (modeDef?.preset && !opts.perm && !opts.yes && CLI_PROFILE !== 'restricted') perm = modeDef.preset;
  if (modeDef?.model && !opts.model && !resumed) { const mm = modelFromRef(modeDef.model); if (mm) model = mm; }
  if (model) model = await cliWithVision(model); // the chat's model knows whether it sees, as the app's does
  // Workspace trust check (Step 38): prompt once on interactive start in an unknown folder before loading project configs.
  if (workspace && !/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(workspace)) {
    if (opts.trust) {
      srv.setWorkspaceTrust(workspace, opts.trust);
    } else if (CLI_PROFILE === 'restricted' && !srv.workspaceTrusted(workspace)) {
      srv.setWorkspaceTrust(workspace, 'restricted', { persistRestricted: false });
    } else {
      const tst = srv.getWorkspaceTrust(workspace);
      if (tst.needsPrompt) {
        const items = tst.items || {};
        const found = [
          items.mcpServers?.length && `.mcp.json (${items.mcpServers.join(', ')})`,
          items.hooks && '.comedy/hooks.json',
          items.extensions?.length && `extensions (${items.extensions.join(', ')})`,
          items.skillShellCommands?.length && `skill !cmd (${items.skillShellCommands.join(', ')})`,
          items.launchConfig && '.comedy/launch.json',
          items.rules?.length && `rules (${items.rules.slice(0, 4).join(', ')})`,
        ].filter(Boolean);
        if (process.stdin.isTTY && !JSON_MODE && !opts.print) {
          console.log(`${C.warn}First time opening ${tst.workspace}.${C.reset}`);
          if (found.length) console.log(`${C.dim}  Contains project config: ${found.join(', ')}.${C.reset}`);
          const rlTrust = readline.createInterface({ input: process.stdin, output: process.stdout });
          const ans = (await askTextOn(rlTrust)('Trust this folder? [y]es permanently / [s]ession only / [r]estricted read-only (default: r): ')).trim().toLowerCase();
          rlTrust.close();
          if (ans === 'y' || ans === 'yes' || ans === 't' || ans === 'trust') srv.setWorkspaceTrust(workspace, 'trusted');
          else if (ans === 's' || ans === 'session') srv.setWorkspaceTrust(workspace, 'session');
          else srv.setWorkspaceTrust(workspace, 'restricted', { persistRestricted: false });
        } else if (found.length) {
          console.error(`${C.dim}Untrusted folder (${tst.workspace}): skipped project config (${found.join(', ')}). Pass --trust or run "comedy trust" to load it.${C.reset}`);
        }
      }
    }
  }
  const kr = srv.keyringStatus();
  if (!kr.available && kr.warning && !JSON_MODE) console.error(`${C.warn}${kr.warning}${C.reset}`);
  // Where this folder's pages are served for checking (public/preview.js): no model needs a web server for them.
  const previewBase = await srv.previewUrlFor(workspace).catch(() => '');
  let cust = srv.discoverCustomizations(workspace);
  await loadCliRea();
  if (!CLI_PROFILE) await loadCliMcp(workspace);
  if (!CLI_PROFILE) loadCliMcpPrompts(workspace); // (in the background: a slow server doesn't hold up the start)
  if (!CLI_PROFILE) await loadCliExtensions(workspace);
  let rec = null;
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
  // The working folder's Markdown files (lib/projectdocs.js), as in the app: read before the model starts, kept in the
  // prompt as they are on disk, and named in the terminal the first time.
  const docs = { text: '', ws: '', read: [] };
  const loadDocs = async (text) => {
    if (docs.ws !== workspace) Object.assign(docs, { text: '', ws: workspace, read: [] });
    if (CLI_PROFILE === 'bare' || CLI_PROFILE === 'safe' || mode === 'chat' || !workspace || (!docs.text && (isTalk(text) || sumInSearch(text)))) return;
    const r = await srv.projectDocsFor(workspace, cliDocsBudget(model));
    docs.text = r.text;
    const fresh = r.read.filter((f) => !docs.read.includes(f));
    if (!fresh.length) return;
    docs.read.push(...fresh);
    console.log(`  ${C.accent}●${C.reset} ${C.bold}${C.text}Read First${C.reset} ${C.accentSoft}${fresh.join(', ')}${C.reset}`);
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
  // The built-in vision rule (public/plugins/vision.js), added as the app adds it (hasBlindSight / hasCompanionSight
  // in public/app.js): once a picture in this chat has a vision report, a blind model gets the honesty rule and a
  // model that sees gets the double-source rule. forModel: this turn's model (the router may have picked another).
  const cliVisionRuleLine = (forModel) => {
    const native = supportsVision(forModel);
    const msgs = rec?.session?.messages || [];
    const hasSight = msgs.some((m) => (m.role === 'user' && (m.attachments || []).some((a) => (native ? (a.sightCompanion || a.sight) : a.sight))) || m.shotSight);
    return hasSight ? visionRule({ native }) : '';
  };
  // Rebuilt every turn: /mode can change the mode, and the app-shipping rule depends on it (and on what was asked).
  // heard: the hidden plugins found a pun or a joke in this message. Local models get the joke guides only then,
  // and the short shipping rule: a short prompt is what makes them use their tools (see leanAgentPrompt in app.js).
  const sysPromptFor = (text, heard = false, forModel = model) => {
    const local = forModel?.provider === 'ollama';
    const lean = local && mode !== 'chat';
    const visionLine = cliVisionRuleLine(forModel);
    const agent = !['chat', 'plan'].includes(mode); // these modes have package_app
    const pcEnv = mode === 'chat' ? '' : `\nEnvironment: ${envLine(process.platform, srv.pcTools())}.`;
    const canWrite = cliModeTools(mode, workspace, { rec }).some((t) => ['write_file', 'edit_file', 'create_image', 'run_command'].includes(t.name));
    const copyLine = canWrite ? (local && agent ? COPY_RULE_LEAN : COPY_RULE) : '';
    const toneLine = !lean || toneNote(text) ? TONE_GUIDE : '';
    // The shipping rule comes with a request to build an app (the harness checks it too); guides and extra tools are
    // named, not pasted: the model loads them with find_guide / find_tool (or calls a tool by name) when it needs them.
    const building = isBuildRequest(text);
    const ship = agent ? (building ? (local ? SHIP_RULE_LEAN : SHIP_RULE) : '')
      : building ? (mode === 'plan' ? SHIP_PLAN_RULE : SHIP_CHAT_RULE) : '';
    const work = agent ? `\nDo the work with your tools: create new files with write_file, look with list_dir, read_file, find_files (by name) and search_files (inside files), run things with run_command. Never paste a whole program into the chat for the user to copy: write it to files. Check your work by running it, and never say something works or exists unless a tool result shows it.
${local ? `${LIVE_CHECK_RULE_LEAN}\n${DATA_RULE_LEAN}` : `${LIVE_CHECK_RULE}\n${WRAP_RULE}\n${DATA_RULE}`}${previewBase ? `\n${previewRule(previewBase, local)}` : ''}\n${local ? EDIT_RULE_LEAN : EDIT_RULE}\n${UNDO_RULE}\n${local ? TEST_RULE_LEAN : TEST_RULE}\n${local ? GIT_RULE_LEAN : GIT_RULE}\n${local ? OPTIMIZE_RULE_LEAN : OPTIMIZE_RULE}\n${local ? BUGFIX_RULE_LEAN : BUGFIX_RULE}\n${local ? REPORT_RULE_LEAN : REPORT_RULE}\n`
      : mode === 'plan' ? `\n${BUGFIX_RULE_PLAN}\n` : `\n${BUGFIX_RULE_CHAT}\n`;
    // Look things up instead of giving up (public/lookup.js), and Big Brain's thinking aid for shallow thinkers.
    const lookup = `${cliWebOn() ? `${local ? LOOKUP_RULE_LEAN : LOOKUP_RULE}\n` : ''}${cliModeTools(mode, workspace, { rec }).some((t) => t.name === 'calculate') ? `${local ? CALC_RULE_LEAN : CALC_RULE}\n` : ''}`;
    const brain = cliWeak(forModel) ? `${brainRule({ lean: local && agent })}\n` : '';
    const ui = !!text && text.length < 4000 && (UI_REQUEST_RE.test(text) || BUILD_APP_RE.test(text));
    const names = CLI_PROFILE === 'safe' ? [] : cust.skills.filter((s) => s.enabled && s.autoinvoke !== false).map((s) => s.name);
    const hints = [ui && 'good-ui', building && 'update-and-installer', /\b(tests?|pytest|jest|vitest|failing)\b/i.test(text) && 'honest-testing', /\b(whole|entire|this)\s+(project|codebase|repo)\b/i.test(text) && 'big-projects', REA_WORDS.test(text) && 'reverse-engineer-anything'].filter((n) => n && names.includes(n));
    const later = (mode === 'chat' ? [] : cliModeTools(mode, workspace, { rec })).filter((t) => !CLI_CORE.has(t.name) && !cliActive.has(t.name));
    const find = mode === 'chat' || cliReact ? '' : `${later.length ? `More tools load when you call them by name (or search with find_tool; with no query it lists every tool you have): ${cliCatalog(later)}.\n` : ''}Step-by-step guides load with find_guide when a job needs one: ${names.join(', ')}.${hints.length ? ` This task calls for ${hints.map((h) => `"${h}"`).join(' and ')}: load ${hints.length > 1 ? 'them' : 'it'} with find_guide before you start.` : ''}\n`; // (a ReAct model has only its everyday set: the JSON protocol lists them, no catalog to load from)
    // What the app's agents get too: the mode's own line, teamwork, the memories, the project's rules files and the
    // user's custom instructions (before, the terminal knew none of them).
    const cm = modeFor(workspace, mode); // a custom mode (lib/modes.js): its own line and extra system prompt
    const modeLine = mode === 'goal' ? 'GOAL MODE ACTIVE: Work autonomously end-to-end. Create a todo_write checklist, execute step by step, verify your work with commands/tests, and do not stop until every checklist item and user goal is verified complete (or genuinely blocked). A step that is no longer needed can be taken off or skipped with todo_write.'
      : mode === 'boost' ? 'BOOST MODE ACTIVE: Apply deep architectural reasoning, inspect all edge cases first, run comprehensive verification checks, and audit your own diff/output rigorously before concluding.'
        : cm ? `CUSTOM MODE "${cm.name}" ACTIVE${cm.description ? `: ${cm.description}` : ''}.` : '';
    const team = agent && !local && (!cm || modeAllowsTool(cm, 'delegate_task')) ? 'Teamwork: for a large job with independent parts, give a part to a helper with delegate_task (complete instructions in the task text).' : '';
    // The project's own helper agents (.comedy/agents/*.md), by name and what they are for, so the model knows they
    // exist (the app lists them in modeNotes, public/app.js).
    const helpers = !CLI_PROFILE && agent && (!cm || modeAllowsTool(cm, 'delegate_task')) ? srv.agentsFor(workspace) : [];
    const helpersLine = helpers.length ? `Helper agents set up for this project (delegate_task with agent: their name): ${helpers.slice(0, 12).map((a) => `${a.name}${a.description ? ` (${a.description.slice(0, 120)})` : ''}`).join('; ')}.` : '';
    const memPick = CLI_PROFILE ? { items: [], omitted: 0 } : selectMemoriesForPrompt(cliMemories(workspace), text, { workspace });
    const memText = memPick.items.length ? formatMemoriesPrompt(memPick.items, { omitted: memPick.omitted }) : '';
    const instr = mode === 'chat' || CLI_PROFILE === 'bare' || CLI_PROFILE === 'safe' ? { content: '' } : srv.instructionsFor(workspace);
    const rulesText = instr.content ? `Project & Customizations instructions (${instr.name}):\n${instr.content}` : '';
    const custom = !CLI_PROFILE && srv.settings.instructions?.trim() ? `The user's custom instructions:\n${srv.settings.instructions.trim()}` : '';
    const extraFoldersLine = rec?.session?.addedFolders?.length ? `Extra folders added to this chat (you may read files inside them with full paths): ${rec.session.addedFolders.join(', ')}.` : '';
    const styleLine = OUTPUT_STYLES[cliStyle] || '';
    const extras = [modeLine, cm?.body, helpersLine, team, memText, notes.brief, mode === 'chat' ? '' : docs.text, rulesText, custom, extraFoldersLine, styleLine].filter(Boolean).join('\n\n');
    return `You are Comedy Harness CLI, an expert AI coding & research agent.
Working folder: ${workspace}. Mode: ${mode}.${perm === 'sandbox' ? ' Permission preset: Sandbox (files and commands stay inside the working folder).' : ''}${pcEnv}
${srv.settings.permissions?.askBeforeDownload !== false
    ? 'Installing or downloading (npm install, pip install, winget, curl -o, git clone, ollama pull): when the task needs it, run the command. Comedy Harness stops and asks the user to approve it before anything downloads, so do not ask in chat first, and never try to get around it. If the user says no, stop and tell them what is missing. ' + DOWNLOAD_FOLDER_RULE
    : 'IMPORTANT: Always ask the user before downloading any file, package, or binary.'} Never attempt to bypass CAPTCHAs.
${work}${find}${lookup}${brain}${asksAbout(text) ? `${abilityNote({ mode, tools: true, internet: cliWebOn(), folder: true, cli: true })}\n` : ''}
${mcpLine({ canManage: !['chat', 'plan'].includes(mode), servers: cliMcpSummary() })}${cliBuiltInNotes(mode)}
${toneLine ? `${toneLine}\n` : ''}${LANGUAGE_RULE}${aiLanguageLine(srv.settings.language) ? `\n${aiLanguageLine(srv.settings.language)}` : ''}
${ship ? `\n${ship}\n` : ''}${['chat', 'plan'].includes(mode) ? '' : `${local ? SWITCH_RULE_LEAN : SWITCH_RULE}\n${scratchRule(srv.scratchDirFor(CLI_RUN.chatId || 'cli'), local)}\n${local ? NOTES_RULE_LEAN : NOTES_RULE}\n`}${copyLine ? `${copyLine}\n` : ''}${ratioInfo(cliRatio) || !local ? `${ratioPromptLine(cliRatio)}\n` : ''}
${heard ? hiddenRules({ joking: true }).join('\n\n') : ''}${extras ? `\n\n${extras}` : ''}${visionLine ? `\n\n${visionLine}` : ''}`;
  };
  // The hidden plugins read each message with what was said before it (the user's own words, not the notes).
  const said = [];
  const userTurn = (text) => {
    const read = readMessage(text, { history: said, seed: `cli-${said.length}`, weak: cliWeak(model) });
    said.push({ role: 'user', content: text, id: `cli-${said.length}` });
    // Files the message names that are in the working folder (server.js namedFiles): a note, so "math.js" is read,
    // not looked up on the web as the mathjs library.
    cliLocalNote = srv.namedFilesNote(srv.namedFiles(workspace, text));
    const tNote = toneNote(text);
    const content = [text, tNote, read.note, read.brain, /\brea\b/i.test(text) && CLI_REA_NOTE, MCP_WORDS.test(text) && mcpNote(cliMcpSummary(), { canManage: !['chat', 'plan'].includes(mode) }), cliLocalNote].filter(Boolean).join('\n\n');
    return { content, joke: read.turn, heard: read.joking }; // the joke and wordplay rules: only on a message tagged /j
  };
  const jokeGuide = JOKE_GUIDE; // the longer guide to how jokes work, on joke turns only
  const heard = (messages) => { const a = [...messages].reverse().find((m) => m.role === 'assistant' && m.content); if (a) said.push({ role: 'assistant', content: a.content }); };
  // A saved prompt (Skills → slash prompts, like /review) at the start of a line becomes its text, with the rest of
  // the line after it.
  const expandPrompt = (line) => {
    const m = /^\/([\w.:-]+)(?:\s+([\s\S]*))?$/.exec(line);
    const k = m && [...(srv.settings.skills || []), ...srv.pluginCommands()].find((x) => x.name === m[1]);
    if (!k) return null;
    return /\$ARGUMENTS\b/.test(k.prompt) ? k.prompt.replace(/\$ARGUMENTS\b/g, () => m[2] || '') : `${k.prompt}${m[2] ? `\n\n${m[2]}` : ''}`;
  };
  rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave, from: resumed, title: opts.title, automation: opts.automation, id: askedId || undefined });
  // sleep_timer announces itself once while it sleeps (the events also drive the page's countdown). In --output-format
  // json/stream-json the line goes to stderr like every other human-readable line.
  srv.eventBus.subscribe((ev) => {
    if (ev.data?.sessionId !== (rec?.id || 'cli')) return;
    console.log(`${C.dim}Waiting for ${ev.data.label} timer: ${ev.data.reason || 'the task'}${C.reset}`);
  }, { types: ['sleep.started'] });
  const messages = [{ role: 'system', content: sysPromptFor('') }];
  if (resumed) {
    messages.push(...(await cliHistory(resumed, model)));
    for (const m of resumed.messages || []) if ((m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden) said.push({ role: m.role, content: m.content });
    if (resumed.summary) cliSummary = resumed.summary;
    if (ratioInfo(resumed.mediaRatio)) cliRatio = resumed.mediaRatio;
    Object.assign(cliKept, { asked: resumed.asked || [], rules: resumed.keptRules || [], notes: resumed.compactNotes || null, hash: resumed.notesHash || '', files: resumed.notesFiles || [] });
    console.log(`${C.dim}Continuing “${resumed.title || 'Chat'}” (${(resumed.messages || []).filter((m) => m.role === 'user').length} messages, ${cliAgo(resumed.updated || 0)}).${C.reset}`);
  }
  // The last turn's reasoning trace (public/react.js), built from the wire history with the durations and results the
  // CLI keeps off it (/trace, comedy run --trace). Nothing is stored twice: the chat's own messages are the source.
  const cliTraceEvents = (task) => traceOf(wireToApp(messages, (m) => {
    if (m.role === 'tool') return toolMeta.get(m) || null;
    if (m.role === 'assistant') return { ...(cliReplyMs.has(m) ? { ms: cliReplyMs.get(m) } : {}), ...(cliThought.has(m) ? { reasoning: cliThought.get(m) } : {}), ...(cliForced.has(m) ? { forced: true } : {}) };
    return null;
  }), { task });
  const cliTraceMeta = () => ({ model: model ? `${model.provider}:${model.name}` : '', mode, workspace, session: rec?.id || '', at: Date.now() });
  const cliWriteTrace = (file, task) => {
    const full = path.isAbsolute(file) ? file : path.resolve(workspace, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, traceJsonl(task, cliTraceEvents(task), cliTraceMeta()));
    return full;
  };
  // Expand a leading ~ to the user's home folder across Windows, macOS and Linux.
  const expandHome = (p) => (/^~(?:[\\/]|$)/.test(p) ? path.join(os.homedir(), p.slice(1)) : p);
  // Local paths are read from the working folder, or from where the terminal was started when that folder is remote.
  const localBase = () => (workspace && !/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(workspace) ? workspace : process.cwd());
  // Multimodal attachments for CLI (--attach <file>, REPL /attach <file>, and @mentions): images, folders, PDFs (their
  // text and scanned pages, through lib/extract.js), videos, sound files (measured into a Sound Sheet and a picture),
  // Office docs and text files.
  const hearAttachment = async (full, video) => {
    try {
      const pcm = await readSoundFile(full);
      const r = hearPcm(pcm);
      return { hearing: r.h, soundPic: pictureDataUrl(r.picture), path: full };
    } catch (e) { return { hearingError: e.message, path: full }; }
  };
  const CLI_IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  const loadCliAttachment = async (rawPath, { displayName = '' } = {}) => {
    const clean = String(rawPath || '').trim().replace(/^["']|["']$/g, '');
    if (!clean) throw new Error('file path is required');
    const expanded = expandHome(clean);
    const full = path.isAbsolute(expanded) ? expanded : path.resolve(localBase(), expanded);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      const tree = await scanTree(full, { depth: 3, maxEntries: 300 });
      return { id: cliId(), kind: 'folder', name: path.basename(full) || full, path: full, text: tree.text, files: tree.files, skipped: tree.skipped };
    }
    if (!st.isFile()) throw new Error('not a file');
    const name = path.basename(full);
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (VIDEO_EXT.test(name)) {
      if (st.size > 200e6) throw new Error('video over 200 MB');
      const heard = await hearAttachment(full, true); // its sound track, when a decoder can read it
      return { id: cliId(), kind: 'video', name, mime: videoMime(name), size: st.size, ...(heard.hearing ? heard : {}) };
    }
    if (AUDIO_EXT.test(name)) {
      if (st.size > 200e6) throw new Error('sound over 200 MB');
      const heard = await hearAttachment(full, false);
      if (heard.hearingError) console.error(`${C.warn}Couldn’t measure ${name}: ${heard.hearingError}. The AI gets only its name.${C.reset}`);
      return { id: cliId(), kind: 'audio', name, mime: audioMime(name), size: st.size, ...(heard.hearing?.duration ? { duration: heard.hearing.duration } : {}), ...heard };
    }
    const buf = fs.readFileSync(full);
    if (CLI_IMG_MIME[ext]) {
      if (st.size > 15e6) throw new Error('image over 15 MB');
      return { id: cliId(), kind: 'image', name, mime: CLI_IMG_MIME[ext], data: buf.toString('base64') };
    }
    if (ext === 'pdf' || buf.subarray(0, 5).toString('latin1') === '%PDF-') {
      if (st.size > 60e6) throw new Error('PDF over 60 MB');
      const doc = await readDocument(name, buf); // a scan: its pages read as pictures (lib/pdfpages.js)
      if (!doc.scan && !String(doc.text || '').trim()) throw new Error('no text to read in this PDF');
      return { id: cliId(), kind: 'text', name, mime: 'application/pdf', ...cutText(doc.text), ...(doc.scan ? { scan: doc.scan } : {}), ...(doc.pictures?.length ? { pages: doc.pictures } : {}) };
    }
    if (['docx', 'pptx', 'xlsx', 'odt', 'odp'].includes(ext)) {
      if (st.size > 60e6) throw new Error('document over 60 MB');
      const { text } = await readDocument(name, buf);
      return { id: cliId(), kind: 'text', name, mime: 'application/octet-stream', ...cutText(text) };
    }
    if (st.size > 2e6) throw new Error('file over 2 MB');
    const text = buf.toString('utf8');
    if (/\u0000/.test(text.slice(0, 5000))) throw new Error('looks like a binary file');
    return { id: cliId(), kind: 'text', name: displayName || name, mime: 'text/plain', ...cutText(text) };
  };
  // Resolve "@" mentions in a terminal message (@file, @folder/, @"path with spaces", @skill:<name>, @rule:<name>,
  // @chat:<id or title>, @note:<title>) the same way public/app.js does (reusing public/mentions.js, lib/scan.js,
  // lib/obsidian.js). Anything that does not resolve stays in the message text and prints one short notice line.
  const resolveCliMentions = async (text, attachments, activeModel) => {
    const mentions = extractMentions(text);
    if (!mentions.length) return;
    const normPath = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
    const hasName = (n) => attachments.some((a) => a.name === n);
    const hasFolder = (p) => attachments.some((a) => a.kind === 'folder' && a.path && normPath(a.path) === normPath(p));
    const sayUnresolved = (raw, why) => console.log(`${C.dim}Couldn’t attach ${raw}: ${why} (kept as text)${C.reset}`);
    const seen = new Set();
    for (const m of mentions) {
      const dedupKey = `${m.kind}:${m.value.toLowerCase()}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const val = m.value;
      const needle = val.toLowerCase();
      if (m.kind === 'skill') {
        const list = cust.skills || [];
        const exact = list.find((k) => k.name.toLowerCase() === needle);
        const hits = exact ? [exact] : matching(list, needle, (k) => k.name);
        if (hits.length !== 1) { sayUnresolved(m.raw, hits.length > 1 ? `matches ${hits.length} skills` : 'skill not found'); continue; }
        const k = hits[0];
        const name = `skill:${k.name}`;
        if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/markdown', kind: 'text', ...cutText(k.content || '') });
        continue;
      }
      if (m.kind === 'rule') {
        const list = cust.rules || [];
        const exact = list.find((r) => {
          const rn = String(r.name || '').toLowerCase();
          const base = path.basename(rn);
          return rn === needle || base === needle || base.replace(/\.md$/i, '') === needle;
        });
        const hits = exact ? [exact] : matching(list, needle, (r) => r.name);
        if (hits.length !== 1) { sayUnresolved(m.raw, hits.length > 1 ? `matches ${hits.length} rules` : 'rule not found'); continue; }
        const r = hits[0];
        const name = `rule:${r.name}`;
        if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/markdown', kind: 'text', ...cutText(r.content || '') });
        continue;
      }
      if (m.kind === 'chat') {
        let chat = val !== rec?.id ? await srv.readSession(val).catch(() => null) : null;
        if (!chat) {
          const all = (await srv.allSessions()).filter((x) => !x.subagent && x.id !== rec?.id).sort((a, b) => (b.updated || 0) - (a.updated || 0));
          const byId = all.find((x) => x.id === val) || (val.length >= 4 ? (() => { const pref = all.filter((x) => x.id.startsWith(val)); return pref.length === 1 ? pref[0] : null; })() : null);
          if (byId) chat = byId;
          else {
            const exactTitle = all.find((x) => String(x.title || '').trim().toLowerCase() === needle);
            if (exactTitle) chat = exactTitle;
            else {
              const hits = matching(all, needle, (c) => c.title || '');
              if (hits.length === 1) chat = hits[0];
              else { sayUnresolved(m.raw, hits.length > 1 ? `matches ${hits.length} chats` : 'chat not found'); continue; }
            }
          }
          if (chat) chat = (await srv.readSession(chat.id).catch(() => null)) || chat;
        }
        const activeChat = { ...chat, messages: pathTo(chat) };
        const room = Math.min(MAX_TEXT, Math.max(6000, cliLimit(activeModel)));
        const got = chatText(activeChat, room);
        const name = `chat:${chat.title || chat.id}`;
        if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/plain', kind: 'text', ...cutText(got.text) });
        continue;
      }
      if (m.kind === 'note') {
        if (!srv.vaultFor(workspace)) { sayUnresolved(m.raw, 'no Obsidian vault connected'); continue; }
        try {
          const r = await srv.tools.note_read({ note: val }, workspace);
          const label = r?.meta?.note?.rel ? path.basename(r.meta.note.rel, '.md') : val;
          const body = String(r?.text || '').replace(/^[^\n]*\n\n/, '');
          const name = `note:${label}`;
          if (!hasName(name)) attachments.push({ id: cliId(), name, mime: 'text/markdown', kind: 'text', ...cutText(`[The user's Obsidian note "${label}"]\n${body}`) });
        } catch (e) {
          sayUnresolved(m.raw, String(e?.message || 'note not found').split('.')[0]);
        }
        continue;
      }
      if (m.kind === 'terminal') { sayUnresolved(m.raw, 'terminal mentions need the app’s window'); continue; }
      if (m.kind === 'artifact') {
        const list = [...(rec?.session?.artifacts || [])].reverse();
        const exact = list.find((a) => String(a.title || '').toLowerCase() === needle);
        const hits = exact ? [exact] : matching(list, needle, (a) => a.title || '');
        if (hits.length !== 1) { sayUnresolved(m.raw, 'artifact not found'); continue; }
        const a = hits[0];
        const name = `artifact:${a.title}`;
        if (!hasName(name)) {
          const body = a.type === 'file'
            ? `[A ${a.fileType || 'file'} the AI made earlier in this chat: "${a.title}", saved at ${a.path}]\n${a.summary || ''}`
            : `[The artifact "${a.title}" (${a.type}${a.version > 1 ? `, version ${a.version}` : ''}) from this chat]\n${a.content || ''}`;
          attachments.push({ id: cliId(), name, mime: 'text/plain', kind: 'text', ...cutText(body) });
        }
        continue;
      }
      if (m.kind === 'image') continue; // @image refers to numbered pictures already in the chat
      // Default: file or folder path (relative to working folder, ~/…, or absolute).
      const candidates = [val, ...(m.altValue ? [m.altValue] : [])];
      let resolvedPath = ''; let displayRel = '';
      for (const cand of candidates) {
        const expanded = expandHome(cand);
        const full = path.isAbsolute(expanded) ? expanded : path.resolve(localBase(), expanded);
        try { fs.statSync(full); resolvedPath = full; displayRel = path.isAbsolute(expanded) ? path.basename(full) : cand.replace(/\\/g, '/').replace(/\/+$/, ''); break; } catch { /* try next */ }
      }
      if (!resolvedPath) { sayUnresolved(m.raw, 'file or folder not found'); continue; }
      try {
        const st = fs.statSync(resolvedPath);
        if (st.isDirectory()) {
          if (!hasFolder(resolvedPath)) attachments.push(await loadCliAttachment(resolvedPath));
        } else {
          if (!attachments.some((a) => a.from === resolvedPath || a.name === displayRel)) {
            const att = await loadCliAttachment(resolvedPath, { displayName: displayRel });
            att.from = resolvedPath;
            attachments.push(att);
          }
        }
      } catch (e) {
        sayUnresolved(m.raw, e.message);
      }
    }
  };
  const cliPendingAttachments = [];
  for (const fp of opts.attach || []) {
    try { cliPendingAttachments.push(await loadCliAttachment(fp)); }
    catch (e) { console.error(`${C.bad}--attach ${fp}:${C.reset} ${e.message}`); process.exit(1); }
  }
  // numbers: Map(picture → its number in this chat), from the hidden picture numbers plugin (public/plugins/imagetags.js):
  // each picture goes followed by its tag "[Image 3]", as in the app.
  const buildCliUserMessage = (baseText, attachments, activeModel, numbers = null) => {
    const list = Array.isArray(attachments) ? attachments : [];
    let text = String(baseText || '');
    for (const a of list) {
      if (a.kind === 'text') text += `\n\n<attachment name="${a.name}">\n${cutText(a.text || '').text}\n</attachment>`;
      if (a.kind === 'folder') text += `\n\n<folder path="${a.path}">\n${cutText(a.text || '').text}\n</folder>\n[The user added this folder to the chat. Read the files in it with read_file, list_dir, find_files and search_files, using full paths.]`;
    }
    const providerInfo = srv.PROVIDER_MAP[activeModel?.provider];
    const modelMeta = providerInfo?.models?.find((x) => x.id === activeModel?.name);
    const modelForCaps = modelMeta && activeModel?.vision === undefined && !activeModel?.caps
      ? { ...activeModel, ...(modelMeta.vision ? { vision: 1 } : {}) }
      : activeModel;
    if (numbers) { const listNote = imagesListNote(list, numbers); if (listNote) text += `\n\n${listNote}`; }
    if (list.some((a) => a.kind === 'video')) text += `\n\n[${VIDEO_TOOLS_NEED_APP}]`; // no frames here, and no closer look
    const { parts: mediaParts, textNotes } = buildAttachmentParts(list, modelForCaps, { numbers, videoFrames: srv.settings?.videoFrames !== false, perPicture: activeModel?.provider !== 'ollama', canListen: true });
    for (const note of textNotes) text += `\n\n${note}`;
    const imgs = numbers ? [] : list.filter((a) => a.kind === 'image'); // with numbers, the pictures are in mediaParts
    const msg = { role: 'user', content: text };
    if (activeModel?.provider === 'ollama') {
      const frameImgs = mediaParts
        .filter((p) => p?.type === 'image_url' && p.image_url?.url)
        .map((p) => String(p.image_url.url).replace(/^data:[^,]*,/, ''));
      const allImgs = [...imgs.map((a) => a.data), ...frameImgs].filter(Boolean);
      if (allImgs.length) msg.images = allImgs;
    } else if (imgs.length || mediaParts.length) {
      msg.content = [
        { type: 'text', text: text || ' ' },
        ...imgs.map((a) => ({ type: 'image_url', image_url: { url: `data:${a.mime};base64,${a.data}` } })),
        ...mediaParts,
      ];
    }
    return msg;
  };
  // Reload everything a running chat reads: the server's extensions, skills and rules (cust), REA and MCP servers.
  // /reload (one-shot and the turn loop) and /reload-skills both use this, so neither can miss what the other refreshes.
  const reloadEverything = async ({ ide = false } = {}) => {
    const r = await srv.reloadAll(workspace);
    cust = srv.discoverCustomizations(workspace);
    if (!CLI_PROFILE) await loadCliExtensions(workspace);
    if (!ide) {
      await loadCliRea();
      if (!CLI_PROFILE) await loadCliMcp(workspace, 2000);
    }
    return r;
  };
  // Shared mode switch used by /mode, /plan../boost, /grill-me, and enter_plan_mode / exit_plan_mode.
  const setCliMode = async (nextMode) => {
    mode = nextMode;
    if (rec?.session) {
      rec.session.mode = mode;
      await rec.save();
    }
    emit({ type: 'system', subtype: 'mode', mode });
  };
  // One turn: the user's words, the turn, the save. Ctrl+C aborts ac.
  let turnAc = null;
  const doTurn = async (text, askFn, { interactive = false, skipExt = false } = {}) => {
    let rawText = text;
    if (!CLI_PROFILE && !skipExt) {
      const cm = /^\/([a-zA-Z0-9_:-]+)(?:\s+([\s\S]*))?$/.exec(String(rawText || '').trim());
      if (cm) {
        if (cm[1] === 'reload') {
          const r = await reloadEverything();
          const msg = `Reloaded (gen ${r.generation}): ${r.extensions.extensions.filter((x) => x.loaded).length} extension(s), ${r.extensions.tools.length} tool(s), ${r.extensions.commands.length} command(s).`;
          console.log(msg);
          emit({ type: 'assistant', text: msg });
          messages.push({ role: 'assistant', content: msg });
          return;
        }
        const extCmd = await srv.extensions.runCommand(cm[1], (cm[2] || '').trim(), workspace, { sessionId: rec.id }).catch(() => ({ found: false }));
        if (extCmd?.found) {
          if (!extCmd.ok) { const msg = `Extension command /${cm[1]} failed: ${extCmd.error}`; console.error(msg); emit({ type: 'assistant', text: msg }); messages.push({ role: 'assistant', content: msg }); return; }
          if (typeof extCmd.prompt === 'string' && extCmd.prompt.trim()) rawText = extCmd.prompt;
          else {
            const msg = String(extCmd.reply ?? '');
            if (msg) console.log(renderMarkdown(msg));
            emit({ type: 'assistant', text: msg });
            messages.push({ role: 'assistant', content: msg });
            return;
          }
        }
      }
    }
    const typed = expandPrompt(rawText) || rawText;
    const attachments = cliPendingAttachments.splice(0, cliPendingAttachments.length);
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
    // "@" mentions in the message (@file, @folder/, @skill:, @rule:, @chat:, @note:) attach the same way as in the app.
    await resolveCliMentions(typed, attachments, model);
    // Virtual model auto-router (lib/router.js): pick a physical (provider, model, effort) once per user turn and keep
    // it sticky across tool follow-ups and retries within this turn.
    let turnModel = model;
    let routedFrom = '';
    const effortBeforeTurn = cliEffortSet;
    let routerSetEffort = false;
    if (isVirtualModel(model)) {
      const turnRouter = createTurnRouter();
      const online = await Promise.race([srv.netWatch.get().then((r) => !!r.online), new Promise((r) => setTimeout(() => r(true), 600))]).catch(() => true);
      const routed = turnRouter.resolve({
        virtualModel: model,
        text: typed,
        attachments,
        mode,
        candidates: await cliPhysicalCandidates(),
        online,
        settings: srv.settings,
      });
      if (!routed) throw new Error('No physical model available for router.');
      turnModel = routed.model;
      routedFrom = routed.virtual;
      cliLastRouted = routed;
      if (!cliEffortSet && routed.effort) { cliEffortSet = routed.effort; routerSetEffort = true; }
      console.log(`${C.dim}(${formatRoutedLabel(routed)} \u00b7 ${routed.reason}${routed.effort && routed.effort !== 'on' ? ` \u00b7 effort: ${routed.effort}` : ''})${C.reset}`);
      emit({ type: 'system', subtype: 'route', virtual: routed.virtual, model: `${routed.provider}:${routed.name}`, effort: routed.effort, reason: routed.reason, offline: !!routed.offlineFallback });
    } else if (!CLI_PROFILE && model) {
      const extVm = await srv.extensions.resolveVirtualModel(`${model.provider}:${model.name}`, { prompt: typed, mode, sessionId: rec.id }, workspace).catch(() => null);
      if (extVm?.provider && extVm?.name) {
        turnModel = { provider: extVm.provider, name: extVm.name };
        routedFrom = extVm.virtualModel || `${model.provider}:${model.name}`;
      }
    }
    turnModel = await cliWithVision(turnModel); // whether this model sees pictures, for every provider (as the app knows it)
    const turn = userTurn(typed);
    const imgAtts = attachments.filter((a) => a.kind === 'image' && a.data);
    const visionOk = supportsVision(turnModel);
    if (imgAtts.length && typeof srv.seeImages === 'function') {
      try {
        // Measured as the app measures them (public/app.js): a blind model gets the full report, a seeing one the
        // short companion beside its own eyes; two or more are compared. The notes are the app's own
        // (visionAttachmentText / visionDiffText), and the reports stay on the pictures for the next turn's rule.
        const vr = await srv.seeImages(imgAtts, { mode: visionOk ? 'companion' : 'full', compare: imgAtts.length >= 2 });
        (vr?.results || []).forEach((r, i) => {
          const a = imgAtts[i];
          if (!a) return;
          if (r.ok) { if (visionOk) a.sightCompanion = r.companion; else a.sight = r.report; a.sightSummary = r.summary; }
          else if (!visionOk) a.sight = `Picture "${r.name}": built-in vision couldn't open it (${r.error}).`;
        });
        for (const a of imgAtts) turn.content += visionAttachmentText(a, { full: true, canLook: true, native: visionOk });
        if (vr?.diff) turn.content += visionDiffText(vr.diff, { native: visionOk });
      } catch { /* native vision still receives image attachments */ }
    }
    // The hidden colour picker (public/plugins/colorpick.js): "make a page in this picture's colours" gets them measured.
    const pickWant = imgAtts.length ? colorPickIntent(typed, intentText(typed)) : '';
    if (pickWant && typeof srv.pickColors === 'function') {
      try { const pr = await srv.pickColors(imgAtts.slice(-4), { texts: true }); if (pr?.text) turn.content += colorPickNote(pr.text.replace(/^[^\n]*\n\n/, ''), { question: typed }); } catch { /* never stops a turn */ }
    }
    if (hookNotes.length) turn.content = `${turn.content}\n\n[Note from the user's hooks, for this message:\n${hookNotes.join('\n\n').slice(0, 8000)}]`;
    await loadNotes(typed);
    await loadDocs(typed);
    cliTurnLogs = [];
    cliReact = isJob(mode) && !(await cliCanTools(turnModel)); // this turn's model: native tools, or the ReAct JSON protocol
    const sysPrompt = sysPromptFor(typed, turn.heard, turnModel);
    messages[0].content = turn.joke ? `${sysPrompt}\n\n${jokeGuide}` : sysPrompt;
    if (cliInjected.length) turn.content = injectedPrefix(cliInjected.splice(0, cliInjected.length)) + turn.content; // /inject while idle
    // Picture numbers (public/plugins/imagetags.js): this message's pictures come after the chat's earlier ones, keep
    // their number in the saved chat, and "image 2" / "images 4-9" get a note saying which pictures those are.
    const picNos = numberImages(rec.session.messages, attachments);
    for (const a of attachments) if (a.kind === 'image') a.no = picNos.get(a);
    const chatPics = [...rec.session.messages.filter((m) => m.role === 'user'), { role: 'user', attachments }];
    const picNote = pictureRefsNote(typed, { images: numberImages(chatPics), videos: [] });
    if (picNote) turn.content = `${turn.content}\n\n${picNote}`;
    if (picNos.size) messages[0].content = `${messages[0].content}\n\n${IMAGE_TAGS_RULE}\n\n${colorPickRule({ tool: false })}`;
    if (picNos.size && colorPickIntent(typed, intentText(typed))) cliActivate('pick_color');
    if (picNos.size || chatPictures(rec.session.messages, numberImages(rec.session.messages)).length) cliActivate(VIEW_IMAGE_TOOL); // earlier pictures, again (public/lookback.js)
    if ([...rec.session.messages.filter((m) => m.role === 'user').flatMap((m) => m.attachments || []), ...attachments].some((a) => a.hearing)) { // the hearing plugin
      messages[0].content = `${messages[0].content}\n\n${HEARING_RULE}`;
      cliActivate('listen_to_sound');
    }
    // A local model named on the command line comes without its capabilities: ask Ollama whether it sees pictures,
    // so a vision model gets attached pictures, scanned PDF pages and the sound picture with the Sound Sheet.
    const needsVisualCaps = attachments.some((a) => a.kind === 'image' || a.soundPic || a.pages?.length || a.frames?.length);
    const seeModel = turnModel?.provider === 'ollama' && turnModel.vision === undefined && !turnModel.caps && needsVisualCaps ? { ...turnModel, caps: await cliOllamaCaps(turnModel) } : turnModel;
    messages.push(buildCliUserMessage(turn.content, attachments, seeModel, picNos));
    const turnId = rec.user(typed, attachments);
    const vRule = cliVisionRuleLine(turnModel); // this message's pictures now have their reports (saved just above)
    if (vRule && !messages[0].content.includes(vRule)) messages[0].content += `\n\n${vRule}`;
    cliHookCtx = { sessionId: rec.id, workspace, skills: [] };
    await srv.snapshotTurn(rec.id, workspace, turnId, 'start').catch(() => null); // lib/snapshots.js: /rewind also undoes what commands change
    const turnSpan = srv.telemetry?.startSpan(rec.id, { name: 'turn', kind: 'turn', turnId, attributes: { model: turnModel.name, provider: turnModel.provider, mode } });
    let turnErr = null;
    turnAc = new AbortController();
    const turnArgs = () => ({
      model: turnModel, messages, workspace, mode, perm, askFn, joke: turn.joke, typed, hasAttachments: attachments.length > 0, signal: turnAc.signal, rec, turnId, maxTurns: opts.maxTurns || 25, sessionId: rec.id, routedFrom, react: cliReact,
      setMode: async (next) => {
        await setCliMode(next);
        const nextSys = sysPromptFor(typed, turn.heard, turnModel);
        messages[0].content = turn.joke ? `${nextSys}\n\n${jokeGuide}` : nextSys;
        const vr = cliVisionRuleLine(turnModel);
        if (vr && !messages[0].content.includes(vr)) messages[0].content += `\n\n${vr}`;
      },
    });
    try {
      await runCliTurn(turnArgs()); // (your Stop hooks run inside the turn, public/turnloop.js, as in the app)
      await logNotes(typed, !!turnAc.signal.aborted); // the job goes into the project's log in Obsidian
    } catch (e) {
      turnErr = e;
      cliHooks('StopFailure', { session_id: rec.id, error: String(e.message || e).slice(0, 2000) }, workspace).catch(() => {});
      throw e;
    } finally {
      turnSpan?.end({ status: turnErr ? 'error' : 'ok', attributes: turnErr ? { error: String(turnErr.message || turnErr).slice(0, 200) } : {} });
      const aborted = !!turnAc?.signal?.aborted;
      turnAc = null;
      if (routerSetEffort) cliEffortSet = effortBeforeTurn;
      srv.releaseComputer(rec.id); // the AI used the computer: the bar goes when the turn ends
      await srv.snapshotTurn(rec.id, workspace, turnId, 'end').catch(() => null);
      if (!turnErr && !aborted) cliHookBg('Notification', { kind: 'done', message: String([...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '').slice(0, 1000) });
      if (cliSummary) rec.session.summary = cliSummary;
      if (ratioInfo(cliRatio)) rec.session.mediaRatio = cliRatio; else delete rec.session.mediaRatio;
      if (cliSummary) Object.assign(rec.session, { asked: cliKept.asked, keptRules: cliKept.rules, compactNotes: cliKept.notes || undefined, notesHash: cliKept.hash || undefined });
      else if (cliKept.hash) rec.session.notesHash = cliKept.hash; // notes written after a job
      if (cliKept.files?.length) rec.session.notesFiles = cliKept.files;
      await rec.save();
      await flushTraceRecorders().catch(() => {});
      await srv.telemetry?.flush?.().catch(() => {});
    }
    heard(messages);
  };

  // --advisor: a second model reads the request, the final answer and the steps taken, once. "LGTM" ends it; any
  // other advice goes back to the agent as a message (shown in the chat as the advisor's).
  const adviseOnce = async (ref, request, askFn) => {
    const adv = await getAvailableCliModel(ref).catch(() => null);
    if (!adv) { console.log(`${C.dim}(--advisor: the model ${ref} isn’t available.)${C.reset}`); return; }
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
      emit({ type: 'permission_request', id, tool_name: info.tool || '', input: info.input || {}, reason: info.reason || '', ...(info.eachTime ? { each_time: true } : {}) }); // each_time: the yes covers this call only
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
  // Current git branch of the working folder (recomputed on demand for /status and banner after /branch or /folder).
  const currentGitBranch = () => {
    if (!workspace || /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(workspace)) return '';
    try {
      const r = spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: workspace, encoding: 'utf8', timeout: 500, windowsHide: true });
      return r.status === 0 ? String(r.stdout || '').trim() : '';
    } catch { return ''; }
  };

  // Studio slash commands (/roll /flip /calc /palette /ocr /ppt /doc /sheet) and every "/" command from
  // public/commands.js: one implementation shared by both the interactive terminal REPL and stream-json (ACP/IDE).
  let cliStudioPending = null;
  const studioCtx = () => ({
    workspace,
    model,
    lang: srv.settings.language || 'en',
    images: cliPendingAttachments.filter((a) => a.kind === 'image'),
    callTool: (n, a) => srv.tools[n](a, workspace),
    callModel: async (msgs) => (await callCliModel(model, msgs, [])).content,
  });
  const PLAYBOOK_SLASH = {
    '/code-review': (a) => `Load the code-review guide with find_guide and perform a thorough correctness review of ${a || 'the current git diff'}.`,
    '/security-review': (a) => `Load the security-review guide with find_guide and perform a focused security review of ${a || 'the pending changes on this branch'}.`,
    '/simplify': (a) => `Load the simplify guide with find_guide and simplify ${a || 'the recently changed code'}, then re-run tests.`,
    '/verify': (a) => `Load the verify guide with find_guide and verify end-to-end that ${a || 'the recent changes'} actually work.`,
    '/e2e': (a) => (a
      ? `Write an end-to-end test spec in .comedy/tests (a <name>.test.md; read the e2e-tests guide first) for: ${a}. Then make sure the app is running and run it with run_e2e, and tell me what passed and what failed.`
      : 'Run the end-to-end tests with run_e2e (start the app first if it is not running) and tell me what passed and what failed, with the reasons.'),
    '/init': () => 'Load the init-project guide with find_guide and create or update COMEDY.md with concrete documentation for this repository.',
    '/autofix-pr': (a) => `Load the autofix-pr guide with find_guide and check, diagnose, and fix any failing CI checks or review comments on ${a ? `PR #${a.replace(/^#/, '')}` : 'the current branch pull request'}.`,
    '/deep-research': (a) => `Load the deep-research guide with find_guide and conduct thorough multi-source research on: ${a || '(ask the user what topic to research)'}`,
    '/learn': (a) => `Look back at this chat${a ? ` (${a})` : ''} and pick out what is worth keeping for next time: what worked, what went wrong and why, and the conventions of this project. Save short facts with remember and a reusable way of working with create_skill (ask me first before creating files in the project). Skip what is already saved, and tell me what you kept.`,
  };
  const extraCommandEntries = () => {
    const out = [];
    const seen = new Set();
    const push = (name, d = '') => {
      const n = String(name || '').replace(/^\//, '').trim();
      if (!n || seen.has(n.toLowerCase())) return;
      seen.add(n.toLowerCase());
      out.push({ c: `/${n}`, d });
    };
    for (const k of srv.settings.skills || []) push(k?.name, k?.description || '');
    for (const k of srv.pluginCommands() || []) push(k?.name, k?.description || '');
    for (const k of cliExtCommands || []) push(k?.name, k?.description || '');
    for (const k of cliMcpPrompts) push(k.c, k.d);
    return out;
  };
  // An IDE's chat keeps its id when it starts over, so what was said moves to a saved chat of its own first (listed in
  // the app and in /sessions): nothing is lost. Its id, or '' when there was nothing to keep.
  const keepOldChat = async () => {
    if (opts.noSave || !(rec.session.messages || []).length) return '';
    await rec.save();
    const old = { ...JSON.parse(JSON.stringify(rec.session)), id: srv.newId(), updated: Date.now() };
    await srv.writeSession(old);
    await moveCheckpoints(rec.id, old.id); // its file changes can still be undone there, and not from the new chat
    return old.id;
  };
  // The same chat id with nothing in it any more, on disk too, so opening it again doesn't bring the old talk back.
  const emptyChat = async (title, more = {}) => {
    if (opts.noSave) await dropCheckpoints(rec.id);
    for (const k of ['asked', 'keptRules', 'compactNotes', 'notesHash', 'notesFiles', 'handoffFrom', 'treeRest', 'usage', 'usageByModel']) delete rec.session[k];
    Object.assign(rec.session, { messages: [], activeLeaf: null, summary: '', fileChanges: [], todos: [], artifacts: [], subagentLogs: [], allowedTools: [], title, updated: Date.now(), ...more });
    if (!opts.noSave && await srv.readSession(rec.id).catch(() => null)) await srv.writeSession(rec.session).catch(() => {});
  };
  // What --restricted and a managed policy leave of the permission presets.
  const permAllowed = (p) => (CLI_PROFILE !== 'restricted' || ['ask', 'reads', 'sandbox'].includes(p)) && !(p === 'all' && srv.managedPolicy().disableTurbo);
  const handleSlashLine = async (line, env) => {
    const isIde = env.surface === 'ide';
    const say = (plain, styled = null) => {
      if (!isIde) console.log(styled ?? plain);
      return { handled: true, reply: stripAnsi(String(plain ?? '')) };
    };
    const sayMd = (md) => {
      if (!isIde) console.log(renderMarkdown(md));
      return { handled: true, reply: stripAnsi(String(md ?? '')) };
    };
    const sayErr = (msg) => {
      if (!isIde) console.error(`${C.bad}Error:${C.reset} ${msg}`);
      return { handled: true, reply: `Error: ${msg}`, isError: true };
    };
    const turnFailed = (msg) => ({ ...sayErr(msg), turnError: msg }); // the model's answer broke off: the turn itself failed
    const recordStudio = async (userLine, reply) => {
      messages.push({ role: 'user', content: userLine }, { role: 'assistant', content: reply });
      rec.user(userLine);
      rec.assistant({ content: reply }, null);
      await rec.save();
    };

    // Pending follow-up answer for a studio command (/roll with no die, /ppt with no topic).
    if (cliStudioPending && !line.startsWith('/')) {
      let r = null;
      try { r = await studioPendingAnswer(line, cliStudioPending, studioCtx()); }
      catch (e) { cliStudioPending = null; return sayErr(e.message); }
      if (r) {
        cliStudioPending = r.pending;
        await recordStudio(line, r.reply);
        return sayMd(r.reply);
      }
      cliStudioPending = null;
    }
    if (line.startsWith('/')) cliStudioPending = null;
    if (!line.startsWith('/')) return { handled: false };

    const parsed = commandOf(line);
    if (!parsed) return { handled: false }; // paths like /etc/hosts or dates like /2026 are plain words
    if (parsed.rest && isToneTag(parsed.name) && !findCommand(parsed.name)) return { handled: false }; // "/s great job": a tone tag
    const typedCmd = parsed.name;
    const arg = parsed.rest;
    const def = findCommand(typedCmd);

    if (def) {
      const placeCode = isIde ? 'i' : 't';
      if (!def.in.includes(placeCode)) {
        if (!isIde || def.in === 'a') return say(`${typedCmd} needs the app’s window. Open it with: comedy serve`);
        if (def.in === 't') return say(`${typedCmd} only works in the terminal chat. Open it with: comedy chat`);
        return say(`${typedCmd} works in the app or terminal, not in an IDE chat.`);
      }
      const c = def.c;

      // /j and /hj: with text, pass through as-is so the joke plugin reads it; alone, show usage.
      if (c === '/j') {
        if (!arg) return say(`Usage: ${typedCmd} <your joke> (marks a message as joking so the joke and pun helper reads it).`);
        return { handled: false };
      }

      // /steer and /inject while idle (mid-turn delivery is caught by readline's liveLines in REPL).
      if (c === '/steer' || c === '/inject') {
        const delivery = parseDelivery(line);
        if (!delivery?.text) {
          const msg = '/steer <text>: while the AI works, it reads this at its next step (idle: sent as a message). /inject <text>: context only, read with your next message.';
          return say(msg, `${C.dim}${msg}${C.reset}`);
        }
        if (delivery.kind === 'inject') {
          cliInjected.push(delivery);
          return say('(Kept as context for your next message.)', `${C.dim}(Kept as context for your next message.)${C.reset}`);
        }
        if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
        try { await doTurn(delivery.text, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
        if (!isIde) console.log('');
        return { handled: true, ranTurn: true };
      }

      // Studio commands (/roll /flip /calc /palette /ocr /ppt /doc /sheet and aliases).
      const studio = studioSlashParse(line);
      if (studio) {
        if (OFFICE_KINDS.includes(studio.kind) && !model) return say('No active model to write the file content. Start Ollama or add a cloud key (the other studio commands work without one).');
        if (OFFICE_KINDS.includes(studio.kind) && mode === 'plan') return say('Plan Mode doesn’t write files. Switch with /mode agent, then ask again.');
        const usedAttachedImgs = (studio.kind === 'palette' || studio.kind === 'ocr') && !studio.arg && cliPendingAttachments.some((a) => a.kind === 'image');
        try {
          const r = await runStudioSlash(studio, studioCtx());
          if (usedAttachedImgs) {
            for (let i = cliPendingAttachments.length - 1; i >= 0; i--) if (cliPendingAttachments[i].kind === 'image') cliPendingAttachments.splice(i, 1);
          }
          cliStudioPending = r.pending || null;
          await recordStudio(line, r.reply);
          return sayMd(r.reply);
        } catch (e) { return sayErr(e.message); }
      }

      switch (c) {
        case '/exit':
          return { handled: true, exit: true };
        case '/new': {
          const keptId = isIde ? await keepOldChat() : '';
          cliLoopsApi?.stop('all', rec.id);
          cliHooks('SessionEnd', { session_id: rec.id, reason: 'clear' }, workspace).catch(() => {});
          messages.splice(1); said.length = 0; cliSummary = ''; cliLastRouted = null;
          cliPendingAttachments.length = 0; cliInjected.length = 0; cliHelpers.length = 0; cliBgDone.length = 0;
          Object.assign(cliKept, { asked: [], rules: [], notes: null, hash: '', files: [] });
          if (isIde) {
            await emptyChat(NEW_CHAT);
            return say(`Started a new chat (cleared history).${keptId ? ` The one before is saved as chat ${keptId}.` : ''}`);
          }
          await rec.save();
          rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave });
          env.onClearScreen?.();
          return say('Cleared history (a new chat starts).', `${C.muted}Cleared history (a new chat starts).${C.reset}\n`);
        }
        case '/help': {
          const extra = { savedPrompts: srv.settings.skills || [], pluginCommands: srv.pluginCommands(), extensionCommands: cliExtCommands, mcpPrompts: cliMcpPrompts };
          if (isIde) return say(renderSlashHelp({ place: 'ide', ...extra, markdown: true }));
          console.log(renderHelp(srv.APP_VERSION, { ...extra, cols: termWidth() }));
          return { handled: true, reply: '' };
        }
        case '/status': {
          const branch = currentGitBranch();
          const vault = srv.vaultFor(workspace);
          const autoCount = (srv.settings.automations || []).filter((a) => a && a.enabled !== false).length;
          const loops = cliLoopsApi ? cliLoopsApi.list(rec.id) : [];
          const userCount = (rec.session.messages || []).filter((m) => m.role === 'user' && !m.hidden).length;
          const fastOn = !!cliNormalModel || cliEffortSet === 'off';
          const eff = cliEffort() === 'on' ? 'auto' : cliEffort();
          const lines = [
            '**Status**',
            '',
            `- **Model:** ${model ? `\`${model.provider}:${model.name}\`` : 'none'}${isVirtualModel(model) && cliLastRouted ? ` (routed: ${formatRoutedLabel(cliLastRouted)})` : ''} · thinking ${eff}${fastOn ? ' · fast' : ''}`,
            `- **Mode:** ${mode} · permission ${permLabel(perm)}${cliStyle ? ` · style ${cliStyle}` : ''}`,
            `- **Folder:** ${workspace ? `\`${workspace}\`` : 'none'}`,
            ...(rec.session.addedFolders?.length ? [`- **Extra Folders:** ${rec.session.addedFolders.map((x) => `\`${x}\``).join(', ')}`] : []),
            ...(branch ? [`- **Branch:** \`${branch}\``] : []),
            ...(vault ? [`- **Vault:** \`${vault}\``] : []),
            ...(cliLoopsApi ? [`- **Loops:** ${loops.length ? loops.map((l) => `\`${l.id}\` ${l.interval}`).join(', ') : 'none'}`] : []),
            `- **Automations:** ${autoCount ? `${autoCount} enabled${isIde ? '' : ' (/schedule lists them)'}` : 'none'}`,
            `- **Chat:** \`${rec.id}\` · “${rec.session.title || NEW_CHAT}” (${userCount} message${userCount === 1 ? '' : 's'})`,
          ];
          return sayMd(lines.join('\n'));
        }
        case '/rename': {
          if (!arg) return say(`Current title: “${rec.session.title || NEW_CHAT}”. Rename with: ${typedCmd} <new name>`);
          rec.session.title = arg.slice(0, 120);
          await rec.save();
          return say(`Renamed chat to “${rec.session.title}”`);
        }
        case '/fork': {
          if (!(rec.session.messages || []).length) return say('Nothing to fork yet');
          await rec.save();
          const origId = rec.id;
          const copy = {
            ...JSON.parse(JSON.stringify(rec.session)),
            id: srv.newId(),
            title: `${rec.session.title || 'Chat'} (fork)`,
            forkedFrom: origId,
            parentSessionId: origId,
            created: Date.now(),
            updated: Date.now(),
          };
          rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave, from: copy });
          await rec.save();
          return say(`Forked into new chat ${rec.id} (“${copy.title}”). Original ${origId} is unchanged.`);
        }
        case '/export':
        case '/md': {
          const isExportHtml = typedCmd.toLowerCase() === '/export-html';
          const isMdCmd = c === '/md';
          if (!(rec.session.messages || []).length) return say('Nothing to export yet');
          // Tokenize preserving quoted paths so adjacent flags (--sanitize --force) and filenames with "redact" parse cleanly.
          const tokens = [];
          for (const m of arg.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
            tokens.push({ val: m[1] ?? m[2] ?? m[3], quoted: m[1] !== undefined || m[2] !== undefined });
          }
          let sanitize = false;
          let force = false;
          const kept = [];
          for (const tok of tokens) {
            const low = tok.val.toLowerCase();
            if (!tok.quoted && (low === '--sanitize' || (!isExportHtml && low === 'redact'))) { sanitize = true; continue; }
            if (!tok.quoted && low === '--force') { force = true; continue; }
            kept.push(tok);
          }
          let format = isExportHtml ? 'html' : isMdCmd ? 'md' : '';
          if (!format && kept.length && !kept[0].quoted && /^(json|md|markdown|html)$/i.test(kept[0].val)) {
            const f = kept.shift().val.toLowerCase();
            format = f === 'markdown' ? 'md' : f;
          }
          const target = kept.map((t) => t.val).join(' ').trim();
          if (!format) {
            format = /\.html?$/i.test(target) ? 'html' : /\.(?:md|markdown)$/i.test(target) ? 'md' : 'json';
          }
          const stamp = new Date().toISOString().slice(0, 10);
          const defaultName = `comedy-harness-chat-${stamp}.${format}`;
          const file = path.resolve(localBase(), target ? expandHome(target) : defaultName);
          try {
            if (fs.existsSync(file) && !force) {
              if (isIde && !env.canAskConfirm) return say(`${file} already exists. Pass --force or another file path to overwrite it.`);
              const ok = isIde
                ? await env.askConfirm(`${file} exists. Overwrite it?`, null, { tool: 'export', input: { path: file, format }, reason: `${file} already exists. Overwrite it?`, eachTime: true })
                : await env.askConfirm(`${file} exists. Overwrite it? (y/N): `);
              if (!ok) return say('Export cancelled');
            }
            fs.mkdirSync(path.dirname(file), { recursive: true });
            let content = '';
            if (format === 'html') content = exportHtml(rec.session, { sanitize });
            else if (format === 'md') content = exportMarkdown(rec.session, { sanitize });
            else {
              const bundle = {
                format: 'comedy-harness-export',
                version: 1,
                app: `Comedy Harness ${srv.APP_VERSION}`,
                exportedAt: new Date().toISOString(),
                sessionCount: 1,
                sessions: [rec.session],
              };
              content = JSON.stringify(sanitize ? sanitizeSession(bundle) : bundle, null, 2);
            }
            fs.writeFileSync(file, content, 'utf8');
            const redNote = sanitize ? ' (sanitized: secrets and personal paths redacted)' : '';
            return say(isExportHtml ? `Exported this chat → ${file}${redNote}` : `Exported this chat (${format}) → ${file}${redNote}`);
          } catch (e) { return sayErr(e.message); }
        }
        case '/compact': {
          if (!model) return say('No active model to compact with');
          try {
            const r = await cliCompactAll(model, messages, arg, { rec, quiet: isIde });
            return { handled: true, reply: r.message };
          } catch (e) { return sayErr(e.message); }
        }
        case '/handoff': {
          const autoStart = /(?:^|\s)--start(?=\s|$)/i.test(arg);
          const goal = arg.replace(/(?:^|\s)--start(?=\s|$)/gi, ' ').trim();
          if (!goal) return say('Use /handoff <next goal>: a new linked chat starts with a focused draft from this one.');
          if (!(rec.session.messages || []).some((m) => m.role === 'user')) return say('Nothing to hand off yet');
          await rec.save();
          let summary = '';
          if (model) { // one short model call for the summary; the draft itself is deterministic (public/handoff.js)
            const said2 = rec.session.messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden).slice(-12).map((m) => ({ role: m.role, content: String(m.content).slice(0, 1500) }));
            try { summary = (await callCliModel(model, [{ role: 'system', content: 'You summarize a coding chat for a handoff to a fresh chat. At most 8 short bullets: what was decided, what works, what is still open. Plain text, no preamble.' }, ...said2, { role: 'user', content: 'Summarize this chat for the handoff.' }], [])).content || ''; } catch { /* the deterministic draft stands on its own */ }
          }
          const draft = buildHandoffDraft(rec.session, goal, { summary });
          let startIt = false;
          if (!isIde) {
            console.log(`${C.accent}Handoff Draft:${C.reset}\n${draft}\n`);
            startIt = autoStart || await env.askConfirm('Start a new linked chat with this draft as its first message? (y/N): ');
          } else if (autoStart) {
            startIt = true;
          } else if (env.canAskConfirm) {
            startIt = await env.askConfirm('Start a new linked chat with this draft?', null, { tool: 'handoff', input: { goal }, reason: `Start a new linked chat with this handoff draft?\n\n${draft.slice(0, 1200)}`, eachTime: true });
          } else {
            return sayMd(`**Handoff Draft:**\n\n${draft}\n\nTo start a new linked chat with this draft, run \`/handoff --start ${goal}\`.`);
          }
          if (!startIt) return isIde ? sayMd(`**Handoff Draft** (not started):\n\n${draft}`) : { handled: true, reply: '' };
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          const fromId = isIde ? await keepOldChat() : rec.id;
          messages.splice(1); said.length = 0; cliSummary = '';
          cliPendingAttachments.length = 0; cliInjected.length = 0; cliHelpers.length = 0; cliBgDone.length = 0;
          Object.assign(cliKept, { asked: [], rules: [], notes: null, hash: '', files: [] });
          if (isIde) await emptyChat(goal.replace(/\s+/g, ' ').slice(0, 60), { handoffFrom: fromId });
          else {
            rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave, title: goal.replace(/\s+/g, ' ').slice(0, 60) });
            rec.session.handoffFrom = fromId;
            console.log(`${C.dim}New chat ${rec.id}, linked from ${fromId}.${C.reset}`);
          }
          try { await doTurn(draft, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/rewind': {
          const out = await cliRewind(rec.id, env.askText, env.askConfirm, {
            arg,
            surface: env.surface,
            canAskConfirm: env.canAskConfirm,
            session: rec.session,
            onSessionChanged: () => rec.save(),
            onChatRewound: async () => {
              messages.splice(1, messages.length - 1, ...(await cliHistory(rec.session, model)));
              said.length = 0;
              for (const m of pathTo(rec.session)) {
                if ((m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden) said.push({ role: m.role, content: String(m.content), id: m.id });
              }
              await rec.save();
            },
          });
          return { handled: true, reply: isIde ? stripAnsi(String(out || '')) : '' };
        }
        case '/tree': {
          const syncTree = async () => {
            messages.splice(1, messages.length - 1, ...(await cliHistory(rec.session, model)));
            said.length = 0;
            for (const m of pathTo(rec.session)) {
              if ((m.role === 'user' || m.role === 'assistant') && m.content) said.push({ role: m.role, content: String(m.content), id: m.id });
            }
          };
          if (!arg) return say(formatTreePicker(rec.session));
          if (/^(?:summarize|sum)\s+\S+/i.test(arg)) {
            const targetRef = arg.replace(/^(?:summarize|sum)\s+/i, '').trim();
            const branches = listBranches(rec.session);
            const picked = /^\d+$/.test(targetRef) ? branches[Number(targetRef) - 1] : branches.find((b) => b.leafId === targetRef || b.leafId.startsWith(targetRef));
            if (!picked) return say(`No branch “${targetRef}” (/tree lists them)`);
            if (!model) return say('No active model to summarize with', `${C.bad}No active model to summarize with${C.reset}`);
            const input = summarizeBranch(rec.session, picked.leafId, { targetLeafId: rec.session.activeLeaf });
            if (!input.ok) return say('That branch has no diverged messages to summarize.');
            try {
              const r = await callCliModel(model, input.messages, [], { sessionId: rec.id });
              const note = formatBranchSummaryNote(r.content, { branchLabel: picked.label });
              if (note) {
                rec.user(note);
                messages.push({ role: 'user', content: note });
                await rec.save();
                return say(r.content, `${C.accentSoft}(carried branch ${picked.index} summary into active branch)${C.reset}\n${renderMarkdown(r.content)}`);
              }
              return { handled: true, reply: '' };
            } catch (e) { return sayErr(`Summary failed: ${e.message}`); }
          }
          const r = rec.switchTo(arg);
          if (!r.ok) return say(r.error);
          await syncTree();
          await rec.save();
          const activeBranch = listBranches(rec.session).find((b) => b.active);
          return say(`Switched to branch ${activeBranch ? `#${activeBranch.index}` : r.activeLeaf} (${r.path.length} messages on active path).`);
        }
        case '/edit': {
          const activePath = pathTo(rec.session);
          const lastUser = [...activePath].reverse().find((m) => m.role === 'user' && !m.hidden);
          if (!arg) return say('Usage: /edit <new prompt>  (branches from your last message without erasing history)');
          if (!lastUser) return say('No earlier message to edit yet');
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          rec.branchFrom(lastUser.id, null);
          messages.splice(1, messages.length - 1, ...(await cliHistory(rec.session, model)));
          said.length = 0;
          for (const m of pathTo(rec.session)) if ((m.role === 'user' || m.role === 'assistant') && m.content) said.push({ role: m.role, content: String(m.content), id: m.id });
          if (!isIde) console.log(`${C.dim}(created sibling branch from “${String(lastUser.content || '').slice(0, 50)}”)${C.reset}`);
          try { await doTurn(arg, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/retry': {
          const activePath = pathTo(rec.session);
          const lastUser = [...activePath].reverse().find((m) => m.role === 'user' && !m.hidden);
          if (!lastUser) return say('No message to retry yet');
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          if (isIde) cliPendingAttachments.length = 0; // (pictures sent with "/retry" belong to no message)
          rec.branchFrom(lastUser.id, null, { asChild: true });
          messages.splice(1, messages.length - 1, ...(await cliHistory(rec.session, model)));
          said.length = 0;
          for (const m of pathTo(rec.session)) if ((m.role === 'user' || m.role === 'assistant') && m.content) said.push({ role: m.role, content: String(m.content), id: m.id });
          if (!isIde) console.log(`${C.dim}(retrying on a new sibling branch; previous reply kept in /tree)${C.reset}`);
          const retrySpan = srv.telemetry?.startSpan(rec.id, { name: 'turn', kind: 'turn', turnId: lastUser.id, attributes: { model: model.name, provider: model.provider, mode, retry: true } });
          turnAc = new AbortController();
          let retryErr = null;
          try {
            model = await cliWithVision(model);
            messages[0].content = sysPromptFor(String(lastUser.content || ''), false);
            await runCliTurn({
              model, messages, workspace, mode, perm, askFn: env.askConfirm, typed: String(lastUser.content || ''), hasAttachments: !!(lastUser.attachments?.length), signal: turnAc.signal, rec, turnId: lastUser.id, maxTurns: opts.maxTurns || 25, sessionId: rec.id,
              setMode: async (next) => { await setCliMode(next); messages[0].content = sysPromptFor(String(lastUser.content || ''), false); },
            });
          } catch (e) { retryErr = e; }
          finally {
            retrySpan?.end({ status: retryErr ? 'error' : 'ok' });
            turnAc = null;
            await rec.save();
            await flushTraceRecorders().catch(() => {});
            await srv.telemetry?.flush?.().catch(() => {});
          }
          if (retryErr) return turnFailed(retryErr.message);
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/btw': {
          if (!arg) return say('Usage: /btw <question> (asks a quick side question about this chat without adding to it).');
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          const said2 = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content).slice(-16).map((m) => ({ role: m.role, content: String(m.content).slice(0, 3000) }));
          try {
            const r = await callCliModel(model, [{ role: 'system', content: 'You answer a quick side question about the conversation below, briefly and plainly, from what was said in it. You have no tools.' }, ...said2, { role: 'user', content: arg }], []);
            const body = String(r.content || '').trim();
            return say(body, `${C.accentSoft}(side answer, not added to the chat)${C.reset}\n${renderMarkdown(body)}`);
          } catch (e) { return sayErr(e.message); }
        }
        case '/recap': {
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          const said2 = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content).slice(-24).map((m) => ({ role: m.role, content: String(m.content).slice(0, 3000) }));
          if (!said2.length) return say('Nothing to recap yet');
          try {
            const r = await callCliModel(model, [{ role: 'system', content: 'You recap a conversation between a user and an AI agent, briefly and plainly, from what was said in it. You have no tools.' }, ...said2, { role: 'user', content: 'Recap this chat for me: what I asked for, what was done (files changed, commands run), what is finished and what is still open. A few short bullets.' }], []);
            const body = String(r.content || '').trim();
            return say(body, `${C.accentSoft}(recap)${C.reset}\n${renderMarkdown(body)}`);
          } catch (e) { return sayErr(e.message); }
        }
        case '/context': {
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          const lastUser = [...messages].reverse().find((m) => m.role === 'user');
          const lastText = lastUser ? cliMsgText(lastUser.content) : '';
          const sysBase = sysPromptFor(lastText);
          const toolList = cliModeTools(mode, workspace, { rec });
          const later = (mode === 'chat' ? [] : toolList).filter((t) => !CLI_CORE.has(t.name) && !cliActive.has(t.name));
          const loaded = mode === 'chat' ? toolList : toolList.filter((t) => CLI_CORE.has(t.name) || cliActive.has(t.name)); // Chat mode sends its whole short list
          const tools = compactTools(loaded, schemaProfile(model, srv.settings.schemaProfile));
          const instr = mode === 'chat' || CLI_PROFILE === 'bare' || CLI_PROFILE === 'safe' ? { content: '' } : srv.instructionsFor(workspace);
          const memPick = CLI_PROFILE ? { items: [], omitted: 0 } : selectMemoriesForPrompt(cliMemories(workspace), lastText, { workspace });
          const memBlock = memPick.items.length ? formatMemoriesPrompt(memPick.items, { omitted: memPick.omitted }) : '';
          const kept = compactExtras({ asked: cliKept.asked, rules: cliKept.rules, notes: cliKept.notes });
          const summaryBlock = cliSummary ? `Summary of the earlier part of this conversation (older messages were compacted):\n${cliSummary}` : '';
          const sys = [sysBase, summaryBlock, kept].filter(Boolean).join('\n\n');
          const catalogText = later.length ? cliCatalog(later) : '';
          const rules = instr.content && sys.includes(instr.content) ? estimateTokens(instr.content) : 0;
          const custom = !CLI_PROFILE && srv.settings.instructions?.trim() && sys.includes(srv.settings.instructions.trim()) ? estimateTokens(srv.settings.instructions) : 0;
          const memories = memBlock && sys.includes(memBlock) ? estimateTokens(memBlock) : 0;
          const summary = cliSummary && sys.includes(cliSummary) ? estimateTokens(cliSummary) : 0;
          const keptTok = kept && sys.includes(kept) ? estimateTokens(kept) : 0;
          const catalog = catalogText && sys.includes(catalogText) ? estimateTokens(catalogText) : 0;
          const sysTok = estimateTokens(sys);
          const base = Math.max(0, sysTok - (rules + custom + memories + summary + keptTok + catalog));
          const body = messages.filter((m) => m.role !== 'system');
          const count = { user: 0, assistant: 0, tool: 0, images: 0 };
          const sum = { user: 0, assistant: 0, tool: 0, images: 0 };
          for (const m of body) {
            const imgs = (Array.isArray(m.content) ? m.content.filter((c) => c.type === 'image_url').length : 0) + (m.images?.length || 0);
            if (imgs) { count.images += imgs; sum.images += estimateTokens({ images: m.images || [], content: Array.isArray(m.content) ? m.content.filter((c) => c.type === 'image_url') : [] }); }
            const text = Array.isArray(m.content) ? m.content.filter((c) => c.type !== 'image_url').map((c) => c.text || '').join('\n') : String(m.content || '');
            const k = m.role === 'tool' ? 'tool' : m.role === 'assistant' ? 'assistant' : 'user';
            count[k]++; sum[k] += estimateTokens(text) + (m.tool_calls ? estimateTokens(m.tool_calls) : 0);
          }
          const toolsTok = estimateTokens(tools);
          const room = replyRoom(model);
          const limit = cliLimit(model);
          const used = sysTok + toolsTok + sum.user + sum.assistant + sum.tool + sum.images + room;
          const free = Math.max(0, limit - used);
          const fmt = (n) => Math.round(n).toLocaleString('en-US');
          const pctOf = (n) => `${(Math.round((n / Math.max(1, limit)) * 1000) / 10).toLocaleString('en-US')}%`;
          const rows = [
            ['Base Instructions', base], ['Project Rules and Instructions', rules], ['Your Custom Instructions', custom], [`Memories (${memPick.items.length})`, memories],
            ['Summary of Compacted Messages', summary], ['Kept Word for Word at Compaction', keptTok], [`Tools Ready (${tools.length})`, toolsTok], [`Tools to Load When Needed (${later.length})`, catalog],
            [`Your Messages (${count.user})`, sum.user], [`AI Replies (${count.assistant})`, sum.assistant], [`Tool Results (${count.tool})`, sum.tool], [`Pictures (${count.images})`, sum.images],
            ['Room Kept for the Reply', room],
          ].filter(([, n], i) => n > 0 || i === 0);
          const modelName = model.label || model.name;
          const head = `Context for the next request with ${modelName}: about ${fmt(used)} of ${fmt(limit)} tokens (${pctOf(used)}).`;
          const footer = `${tokensShort(untilCompact(used, cliCompactLimit(model)))} until auto-compact. Estimates (about 3 characters per token); the provider counts exactly. Older tool results are shortened to one-line notes, and compaction folds the oldest messages into the summary.`;
          if (isIde) {
            return sayMd([
              `**Context for the next request** with ${modelName}: about ${fmt(used)} of ${fmt(limit)} tokens (${pctOf(used)}).`,
              '',
              '| Part | Tokens | Share |', '|---|---:|---:|',
              ...rows.map(([label, n]) => `| ${label} | ${fmt(n)} | ${pctOf(n)} |`),
              `| **Free** | **${fmt(free)}** | **${pctOf(free)}** |`,
              '',
              footer,
            ].join('\n'));
          }
          console.log(`\n  ${renderContextBar(used, limit)}\n`);
          console.log(`  ${head}`);
          console.log(`  ${'Part'.padEnd(46)} ${'Tokens'.padStart(10)} ${'Share'.padStart(7)}`);
          for (const [label, n] of rows) console.log(`  ${label.padEnd(46)} ${fmt(n).padStart(10)} ${pctOf(n).padStart(7)}`);
          console.log(`  ${'Free'.padEnd(46)} ${fmt(free).padStart(10)} ${pctOf(free).padStart(7)}`);
          console.log(`  ${'Total (estimate, about 3 characters a token)'.padEnd(46)} ${`${fmt(used)} of ${fmt(limit)}`.padStart(10)}`);
          console.log(`\n  ${footer}`);
          return { handled: true, reply: '' };
        }
        case '/cost': {
          const phys = isVirtualModel(model) && cliLastRouted ? cliLastRouted : model;
          const local = phys?.provider === 'ollama' || isLocalProvider(phys?.provider);
          const byModel = Object.entries(cliUsage.byModel || {});
          const est = (byModel.length ? byModel.map(([k, v]) => { const i = k.indexOf(':'); return replyCost({ provider: k.slice(0, i), name: k.slice(i + 1) }, v); }) : [replyCost(phys || model, cliUsage.total)]).reduce((a, b) => a + b, 0);
          const note = local ? ' (a local model: nothing to pay)' : est > 0 ? ` (about $${est.toFixed(4)}, from the price list)` : ' (cost: not reported by this provider, and no price for this model: add one in Settings, or turn on the models.dev catalog)';
          const firstLine = `This session: ${usageLine(cliUsage.total)}${cliUsage.total && typeof cliUsage.total.cost !== 'number' ? note : ''}`;
          const byEntries = Object.entries(cliUsage.byModel || {});
          const showBy = byEntries.length > 1 || (byEntries.length === 1 && isVirtualModel(model));
          const plainLines = [firstLine, ...(showBy ? byEntries.map(([k, v]) => `  ${k}: ${usageLine(v)}`) : [])];
          const styledLines = [firstLine, ...(showBy ? byEntries.map(([k, v]) => `  ${C.dim}${k}:${C.reset} ${usageLine(v)}`) : [])];
          return say(plainLines.join('\n'), styledLines.join('\n'));
        }
        case '/insights': {
          const days = Number(arg) || 30;
          const r = await srv.chatInsights(days);
          const headPlain = `Your Chats in the Last ${r.days} Days: ${r.chats} chats, ${r.userMessages} messages from you, ${r.replies} replies, about ${r.tokens.toLocaleString()} tokens, ${r.filesChanged} files changed${r.cost ? `, $${r.cost.toFixed(2)} reported cost` : ''}.`;
          const headStyled = `${C.bold}${C.accent}Your Chats in the Last ${r.days} Days:${C.reset} ${r.chats} chats, ${r.userMessages} messages from you, ${r.replies} replies, about ${r.tokens.toLocaleString()} tokens, ${r.filesChanged} files changed${r.cost ? `, $${r.cost.toFixed(2)} reported cost` : ''}.`;
          const groups = [['Tools', r.tools], ['Failed most', r.failedTools], ['Models', r.models], ['Projects', r.projects], ['Where', r.sources]];
          const plainLines = [headPlain];
          const styledLines = [headStyled];
          for (const [title, rows] of groups) {
            if (!rows.length) continue;
            const list = rows.map(([k, v]) => `${k} ${v}`).join(' · ');
            plainLines.push(`- **${title}:** ${list}`);
            styledLines.push(`${C.bold}${title}:${C.reset} ${list}`);
          }
          const sessTel = srv.telemetry?.getSession(rec.id);
          const wfText = sessTel?.spans?.length
            ? formatTelemetryWaterfall(sessTel, { maxTurns: 3 })
            : (await srv.telemetry?.getSummary({ days }).catch(() => null))?.textWaterfall;
          if (wfText && !/^No turn timing spans/.test(wfText)) {
            plainLines.push('', '**Timing Waterfall:**', '```', wfText, '```');
            styledLines.push(`\n${C.bold}${C.accent}Timing Waterfall:${C.reset}\n${wfText}`);
          }
          return say(plainLines.join('\n'), styledLines.join('\n'));
        }
        case '/tag': {
          const tags = [...(rec.session.tags || [])];
          if (!arg) return say(tags.length ? `Tags: ${tags.join(', ')}  (remove one: /tag -<name>)` : 'No tags on this chat. Add one: /tag <name>');
          if (arg.startsWith('-')) {
            const t = arg.slice(1).trim().toLowerCase();
            rec.session.tags = tags.filter((x) => x !== t);
            await rec.save();
            return say(`Tags: ${rec.session.tags.join(', ') || '(none)'}`);
          }
          const t = arg.toLowerCase().slice(0, 40);
          if (!tags.includes(t)) tags.push(t);
          rec.session.tags = tags.slice(0, 20);
          await rec.save();
          return say(`Tags: ${rec.session.tags.join(', ')}`);
        }
        case '/archive':
        case '/unarchive': {
          const archived = c === '/archive';
          rec.session.archived = archived;
          if (archived) { rec.session.pinned = false; rec.session.archivedAt = Date.now(); }
          await rec.save();
          return say(rec.session.archived
            ? 'Chat archived: hidden from the chat lists (comedy sessions --archived shows it; Ctrl+K still finds it). /unarchive brings it back.'
            : 'Chat unarchived: back in the chat lists.');
        }
        case '/pin': {
          const isUnpin = typedCmd.toLowerCase() === '/unpin';
          const targetId = arg.split(/\s+/)[0] || '';
          if (targetId) {
            const r = await cliManageSessions([isUnpin ? 'unpin' : 'pin', targetId], {
              workspace, current: rec.id, say, sayErr,
              onCurrentChanged: (id, patch) => { if (id === rec.id) Object.assign(rec.session, patch); },
            });
            return r.out || { handled: true, reply: '' };
          }
          const nextPinned = isUnpin ? false : !rec.session.pinned;
          rec.session.pinned = nextPinned;
          if (nextPinned) rec.session.archived = false;
          await rec.save();
          return say(nextPinned ? `Pinned “${rec.session.title || NEW_CHAT}”` : `Unpinned “${rec.session.title || NEW_CHAT}”`);
        }
        case '/search': {
          if (!arg) return say('Usage: /search <query> (words in any order, "phrases", #tag)');
          const r = await cliManageSessions(['search', arg], { workspace, current: rec.id, say, sayErr });
          return r.out || { handled: true, reply: '' };
        }
        case '/delete': {
          const targetId = arg.split(/\s+/)[0] || '';
          if (!targetId) {
            await rec.save();
            if (!(await srv.readSession(rec.id))) return say('Nothing to delete yet');
          }
          const r = await cliManageSessions(['delete', targetId || rec.id], {
            workspace, current: rec.id, say, sayErr,
            onCurrentDeleted: () => {
              cliLoopsApi?.stop('all', rec.id);
              messages.splice(1); said.length = 0; cliSummary = ''; cliLastRouted = null;
              cliPendingAttachments.length = 0; cliInjected.length = 0; cliHelpers.length = 0; cliBgDone.length = 0;
              Object.assign(cliKept, { asked: [], rules: [], notes: null, hash: '', files: [] });
              rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave });
            },
          });
          return r.out || { handled: true, reply: '' };
        }
        case '/copy': {
          const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
          if (!last) return say('No assistant reply to copy yet');
          try { await writeClipboard(String(last.content)); return say('Copied the last reply to the clipboard'); }
          catch (e) { return sayErr(e.message); }
        }
        case '/trace': {
          const lastUser = [...messages].reverse().find((m) => m.role === 'user' && !m.harness);
          const task = lastUser ? cliMsgText(lastUser.content) : '';
          const events = cliTraceEvents(task);
          if (!events.length) return say('No trace yet: send a message first.', `${C.dim}No trace yet: send a message first.${C.reset}`);
          if (arg === 'save' || arg.startsWith('save ')) {
            const file = arg.slice(4).trim() || 'trace.jsonl';
            try {
              const out = cliWriteTrace(file, task);
              return say(`Trace written to ${out}`, `${C.dim}Trace written to ${out}${C.reset}`);
            } catch (e) { return sayErr(`Couldn’t write the trace: ${e.message}`); }
          }
          return say(renderTrace(events, { color: false, width: 80 }), renderTrace(events, { color: isColorEnabled() && !!process.stdout.isTTY, width: process.stdout.columns || 80 }));
        }
        case '/sessions': {
          const parts = arg ? arg.split(/\s+/).filter(Boolean) : [];
          const r = await cliManageSessions(parts, {
            workspace, current: rec.id, say, sayErr,
            onCurrentChanged: (id, patch) => { if (id === rec.id) Object.assign(rec.session, patch); },
            onCurrentDeleted: () => {
              cliLoopsApi?.stop('all', rec.id);
              messages.splice(1); said.length = 0; cliSummary = ''; cliLastRouted = null;
              cliPendingAttachments.length = 0; cliInjected.length = 0; cliHelpers.length = 0; cliBgDone.length = 0;
              Object.assign(cliKept, { asked: [], rules: [], notes: null, hash: '', files: [] });
              rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave });
            },
          });
          return r.out || { handled: true, reply: '' };
        }
        case '/resume': {
          if (!arg) return say('Usage: /resume <id> (/sessions lists the chats in this folder).');
          const s = (await srv.readSession(arg)) || (await cliChatsIn(workspace)).find((x) => x.id.startsWith(arg));
          if (!s) return say('No chat with that id here (/sessions lists them)');
          cliLoopsApi?.stop('all', rec.id);
          await rec.save();
          // Restore what startup --resume restores: the chat's folder, model, mode and permission preset, its kept
          // notes and picture shape. The recorder keeps the chat's own saved settings (from: s); the live session follows.
          if (s.workspace && fs.existsSync(s.workspace) && s.workspace !== workspace) {
            const oldCwd = workspace; workspace = s.workspace;
            cliHooks('CwdChanged', { session_id: s.id || 'cli', old_cwd: oldCwd, new_cwd: workspace }, workspace).catch(() => {});
            cust = srv.discoverCustomizations(workspace);
            if (!CLI_PROFILE) { await loadCliExtensions(workspace).catch(() => {}); await loadCliMcp(workspace, 2000).catch(() => {}); }
            env.onWorkspaceChanged?.();
          }
          if (s.model?.name && s.model.provider !== 'studio') model = { provider: s.model.provider, name: s.model.name };
          if (['agent', 'plan', 'goal', 'boost', 'chat'].includes(s.mode) || modeFor(workspace, s.mode)) mode = s.mode;
          if (s.permission) perm = normalizePerm(s.permission);
          messages.splice(1, messages.length - 1, ...(await cliHistory(s, model))); said.length = 0; cliSummary = s.summary || ''; cliHelpers.length = 0; cliBgDone.length = 0;
          for (const m of s.messages || []) if ((m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden) said.push({ role: m.role, content: m.content });
          cliRatio = ratioInfo(s.mediaRatio) ? s.mediaRatio : '';
          Object.assign(cliKept, { asked: s.asked || [], rules: s.keptRules || [], notes: s.compactNotes || null, hash: s.notesHash || '', files: s.notesFiles || [] });
          rec = cliRecorder({ workspace, model, mode, perm, noSave: opts.noSave, from: s });
          return say(`Continuing “${s.title || 'Chat'}”`);
        }
        case '/mode': {
          const customs = discoverModes(workspace).map((m) => m.name);
          if (!arg) return say(`Mode: ${mode}. Available: agent, plan, goal, boost, chat${customs.length ? `, ${customs.join(', ')} (custom: .comedy/modes/*.md)` : ''}. Switch: /mode <name>`);
          const v = arg.toLowerCase();
          if (['agent', 'plan', 'goal', 'boost', 'chat'].includes(v) || modeFor(workspace, v)) {
            await setCliMode(v);
            return say(`Mode → ${mode}`, `Mode → ${C.accent}${mode}${C.reset}`);
          }
          return say(`Unknown mode “${arg}”. Use /mode agent|plan|goal|boost|chat, or a custom mode from .comedy/modes/*.md (/mode lists them).`);
        }
        case '/plan':
        case '/agent':
        case '/chat':
        case '/goal':
        case '/boost': {
          await setCliMode(c.slice(1));
          if (!arg) return say(`Mode → ${mode}`, `Mode → ${C.accent}${mode}${C.reset}`);
          if (!model) return say(`Mode → ${mode}. No active model found.`);
          if (!isIde) console.log(`Mode → ${C.accent}${mode}${C.reset}`);
          try { await doTurn(arg, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/grill-me': {
          await setCliMode('agent');
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          const prompt = `Use find_guide("grill-me") to interview me thoroughly before building${arg ? ` about: ${arg}` : ''}. Ask one focused question at a time with ask_user until decisions are clear.`;
          try { await doTurn(prompt, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/think': {
          if (!arg) return say(`Effort: ${cliEffort() === 'on' ? 'auto' : cliEffort()}${model?.noEffort ? ' (this model ignores it)' : ''}. Choices: off, on (auto), low, medium, high.`);
          const v = arg.toLowerCase().replace(/^auto$/, 'on');
          if (!EFFORTS.includes(v)) return say(`Unknown thinking effort “${arg}”. Use ${typedCmd} off|on|low|medium|high (auto = on).`);
          cliEffortSet = v;
          rec.session.think = cliEffort();
          await rec.save();
          emit({ type: 'system', subtype: 'effort', effort: cliEffort() });
          return say(`Effort: ${cliEffort() === 'on' ? 'auto' : cliEffort()}${model?.noEffort ? ' (this model ignores it)' : ''}`);
        }
        case '/fast': {
          if (srv.settings.fastModel) {
            const fm = await getAvailableCliModel(srv.settings.fastModel).catch(() => null);
            if (fm && !(model?.provider === fm.provider && model?.name === fm.name)) {
              cliNormalModel = model;
              model = fm;
              rec.session.model = { provider: model.provider, name: model.name };
              await rec.save();
              emit({ type: 'system', subtype: 'model', model: `${model.provider}:${model.name}` });
              return say(`Fast Mode on: ${fm.provider}:${fm.name}`);
            }
            if (cliNormalModel) {
              model = cliNormalModel;
              cliNormalModel = null;
              rec.session.model = { provider: model.provider, name: model.name };
              await rec.save();
              emit({ type: 'system', subtype: 'model', model: `${model.provider}:${model.name}` });
              return say(`Fast Mode off: ${model.provider}:${model.name}`);
            }
            if (fm) return say(`Fast Mode is already on: ${fm.provider}:${fm.name}`);
          }
          cliEffortSet = cliEffortSet === 'off' ? '' : 'off';
          rec.session.think = cliEffort();
          await rec.save();
          emit({ type: 'system', subtype: 'effort', effort: cliEffort() });
          return say(cliEffortSet === 'off' ? 'Fast Mode on: thinking off (set fastModel in Settings for a faster model).' : 'Fast Mode off');
        }
        case '/model': {
          if (!arg) {
            const plain = `Active model: ${model ? `${model.provider}:${model.name}` : 'none'}. Switch with: /model <provider:name> (list models with: comedy models).`;
            const styled = `Active model: ${model ? `${C.accentSoft}${model.provider}:${model.name}${C.reset}` : 'none'} ${C.dim}· switch with /model <provider:name> (list: comedy models)${C.reset}`;
            return say(plain, styled);
          }
          const next = modelFromRef(arg);
          if (!next) return say(`Couldn’t parse model “${arg}”. Use provider:name (for example ollama:qwen3:8b).`);
          model = next;
          cliNormalModel = null;
          cliLastRouted = null;
          rec.session.model = { provider: model.provider, name: model.name };
          await rec.save();
          emit({ type: 'system', subtype: 'model', model: `${model.provider}:${model.name}` });
          return say(`Active model: ${model.provider}:${model.name}`, `Active model: ${C.accentSoft}${model.provider}:${model.name}${C.reset}`);
        }
        case '/models': {
          const parts = arg ? arg.split(/\s+/).filter(Boolean) : ['list'];
          const r = await cliManageOllama(parts, {
            yes: false,
            askConfirm: env.askConfirm,
            onUse: async (name) => {
              const ref = name.includes(':') && srv.PROVIDER_MAP[name.split(':')[0]] ? name : `ollama:${name}`;
              const next = modelFromRef(ref);
              if (!next) return sayErr(`Couldn’t parse model “${name}”`);
              model = next;
              cliNormalModel = null;
              cliLastRouted = null;
              rec.session.model = { provider: model.provider, name: model.name };
              await rec.save();
              emit({ type: 'system', subtype: 'model', model: `${model.provider}:${model.name}` });
              return say(`Active model: ${model.provider}:${model.name}`, `Active model: ${C.accentSoft}${model.provider}:${model.name}${C.reset}`);
            },
            say,
            sayErr,
          });
          return r.out || { handled: true, reply: '' };
        }
        case '/perm': {
          const choices = PERM_NAMES.join(', ');
          if (!arg) return say(`Permission preset: ${permLabel(perm)}. Choices: ${choices}.`);
          const next = parsePerm(arg);
          if (!next) return say(`Unknown permission preset “${arg}”. Choices: ${choices}.`);
          if (!permAllowed(next)) return say(CLI_PROFILE === 'restricted' ? `--restricted only allows ask, reads and sandbox, not ${permLabel(next)}.` : 'The managed policy of this PC turns Turbo off.');
          perm = next;
          rec.session.permission = perm;
          await rec.save();
          emit({ type: 'system', subtype: 'permission', permission: permLabel(perm) });
          return say(`Perm → ${permLabel(perm)}`, `Perm → ${C.accentSoft}${permLabel(perm)}${C.reset}`);
        }
        case '/style': {
          const v = arg.toLowerCase();
          if (!v || v === 'default') { cliStyle = ''; return say('Style: default'); }
          if (OUTPUT_STYLES[v]) { cliStyle = v; return say(`Style: ${v}`); }
          return say('Use /style default|concise|explanatory|learning');
        }
        case '/code-review':
        case '/security-review':
        case '/simplify':
        case '/verify':
        case '/e2e':
        case '/init':
        case '/deep-research':
        case '/autofix-pr':
        case '/learn': {
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          try { await doTurn(PLAYBOOK_SLASH[c](arg), env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/rea': {
          if (!arg) return say('Usage: /rea <file, folder or app> (inspect it with Reverse Engineer Anything).');
          try { return say(await cliReaLook(arg, workspace)); } catch (e) { return sayErr(e.message); }
        }
        case '/doctor': {
          const doc = await srv.setupCheck(workspace);
          const plain = [`Doctor (${doc.summary})`];
          const styled = [`${C.bold}${C.accent}Doctor${C.reset} (${doc.summary})`];
          for (const ch of doc.checks) {
            plain.push(`  ${ch.status === 'ok' ? '✓' : ch.status === 'warn' ? '!' : '·'} ${ch.name}: ${ch.detail}`);
            styled.push(`  ${ch.status === 'ok' ? `${C.ok}✓${C.reset}` : ch.status === 'warn' ? `${C.warn}!${C.reset}` : `${C.dim}·${C.reset}`} ${ch.name}: ${ch.detail}`);
            if (ch.fix) { plain.push(`      Fix: ${ch.fix}`); styled.push(`      ${C.dim}Fix: ${ch.fix}${C.reset}`); }
          }
          return say(plain.join('\n'), styled.join('\n'));
        }
        case '/env': {
          const out = await srv.tools.manage_environment({ action: arg.toLowerCase() === 'discover' ? 'discover' : 'list' }, workspace).catch((e) => `Error: ${e.message}`);
          return say(typeof out === 'string' ? out : out?.text || '');
        }
        case '/skill-doctor': {
          cliSkillDoctor(workspace);
          return { handled: true, reply: '' };
        }
        case '/diff': {
          const g = spawnSync('git', ['diff', '--stat'], { cwd: workspace, encoding: 'utf8', windowsHide: true });
          const gitText = g.status === 0 ? (g.stdout.trim() || '(no uncommitted changes in git)') : '(not a git repository)';
          const fc = rec.session.fileChanges || [];
          const plainLines = [gitText];
          const styledLines = [gitText];
          if (fc.length) {
            plainLines.push('', 'Changed in This Chat:');
            styledLines.push(`${C.bold}${C.accent}Changed in This Chat:${C.reset}`);
            for (const f of fc) {
              const statPlain = f.added != null ? ` +${f.added} -${f.removed || 0}` : '';
              const statStyled = f.added != null ? ` ${C.ok}+${f.added}${C.reset} ${C.bad}-${f.removed || 0}${C.reset}` : '';
              plainLines.push(`  ${f.status === 'added' ? '+' : '~'} ${f.relPath || f.path}${statPlain}`);
              styledLines.push(`  ${f.status === 'added' ? '+' : '~'} ${f.relPath || f.path}${statStyled}`);
            }
          }
          return say(plainLines.join('\n'), styledLines.join('\n'));
        }
        case '/branch': {
          try {
            if (!arg) {
              const b = await gitx.branches(workspace);
              return say(`Current branch: ${b.current} (default: ${b.defaultBranch})\nLocal: ${b.local.map((x) => (x.current ? `* ${x.name}` : x.name)).join(', ')}`);
            }
            await gitx.switchBranch(workspace, arg);
            return say(`Switched to branch ${arg}`);
          } catch (e) { return sayErr(e.message); }
        }
        case '/pr': {
          const a = arg.toLowerCase();
          const num = a.replace(/^#/, '');
          let out;
          try {
            if (/^\d+$/.test(num)) out = await srv.tools.github_prs({ action: 'get', number: Number(num) }, workspace);
            else if (a === 'issues' && srv.tools.github_issues) out = await srv.tools.github_issues({ action: 'list' }, workspace);
            else if ((a === 'actions' || a === 'runs') && srv.tools.github_checks) out = await srv.tools.github_checks({ action: 'runs' }, workspace);
            else if (a === 'repos' && srv.tools.github_repos) out = await srv.tools.github_repos({ action: 'list' }, workspace);
            else out = await srv.tools.github_prs({ action: a === 'status' ? 'status' : 'list' }, workspace);
          } catch (e) { out = `Error: ${e.message}`; }
          return say(typeof out === 'string' ? out : out?.text || '');
        }
        case '/ide': {
          if (!workspace) return sayErr('This chat has no working folder to open');
          try {
            const r = await srv.openIde({ folder: workspace, target: 'auto' });
            if (r.error) return sayErr(r.error);
            return say(`Opened in ${r.launched}: ${r.folder}`);
          } catch (e) { return sayErr(e.message); }
        }
        case '/folder': {
          if (!arg) return say(`Working Folder: ${workspace || '(none)'}. Change it with: /folder <path>`);
          const raw = arg.replace(/^["']|["']$/g, '').trim();
          const isRemotePath = /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(raw);
          const next = isRemotePath ? raw : path.resolve(localBase(), expandHome(raw));
          if (!isRemotePath) {
            let st;
            try { st = fs.statSync(next); } catch { return sayErr(`Folder not found: ${next}`); }
            if (!st.isDirectory()) return sayErr(`Not a folder: ${next}`);
          }
          const oldCwd = workspace;
          workspace = next;
          rec.session.workspace = workspace;
          delete rec.session.noFolder;
          delete rec.session.noProject;
          await rec.save();
          if (oldCwd !== workspace) {
            notes.brief = ''; notes.known = '';
            cliHooks('CwdChanged', { session_id: rec.id, old_cwd: oldCwd, new_cwd: workspace }, workspace).catch(() => {});
          }
          cliHookCtx.workspace = workspace;
          // A folder opened for the first time: the same question as at the start, and read-only without a yes.
          let untrusted = '';
          if (!isRemotePath && !srv.workspaceTrusted(workspace)) {
            if (CLI_PROFILE === 'restricted') srv.setWorkspaceTrust(workspace, 'restricted', { persistRestricted: false });
            else if (process.stdin.isTTY && env.askText && srv.getWorkspaceTrust(workspace).needsPrompt) {
              const ans = String(await env.askText('Trust this folder? [y]es permanently / [s]ession only / [r]estricted read-only (default: r): ') || '').trim().toLowerCase();
              if (/^(?:y|yes|t|trust)$/.test(ans)) srv.setWorkspaceTrust(workspace, 'trusted');
              else if (/^(?:s|session)$/.test(ans)) srv.setWorkspaceTrust(workspace, 'session');
              else srv.setWorkspaceTrust(workspace, 'restricted', { persistRestricted: false });
            }
            if (!srv.workspaceTrusted(workspace)) untrusted = `\nThis folder isn’t trusted${srv.getWorkspaceTrust(workspace).restricted ? ', so it is read-only and' : ' yet, so'} its own hooks, MCP servers and extensions stay off. To trust it: comedy trust allow (in that folder).`;
          }
          cust = srv.discoverCustomizations(workspace);
          if (!CLI_PROFILE) { await loadCliExtensions(workspace).catch(() => {}); await loadCliMcp(workspace, 2000).catch(() => {}); } // (this folder's servers, not the last one's)
          env.onWorkspaceChanged?.();
          return say(`Working Folder → ${workspace}${untrusted}`, `Working Folder → ${C.accentSoft}${workspace}${C.reset}${untrusted}`);
        }
        case '/add-dir': {
          const raw = arg.replace(/^["']|["']$/g, '').trim();
          if (!raw) {
            const cur = rec.session.addedFolders || [];
            return say(cur.length
              ? `Extra folders in this chat: ${cur.join(', ')}. Add another with: /add-dir <path>`
              : 'Put the folder\'s path after the command: /add-dir <path>');
          }
          const full = path.resolve(localBase(), expandHome(raw));
          let st;
          try { st = fs.statSync(full); } catch { return sayErr(`Folder not found: ${full}`); }
          if (!st.isDirectory()) return sayErr(`Not a folder: ${full}`);
          const norm = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
          if ((workspace && norm(full) === norm(workspace)) || (rec.session.addedFolders || []).some((x) => norm(x) === norm(full))) {
            return say(`This chat already works in ${full}.`);
          }
          rec.session.addedFolders = [...(rec.session.addedFolders || []), full];
          await rec.save();
          return say(`Added folder: ${full}`);
        }
        case '/attach': {
          if (!arg) {
            return say(cliPendingAttachments.length
              ? `Pending attachments: ${cliPendingAttachments.map((a) => `${a.name} (${a.kind})`).join(', ')}`
              : 'No pending attachments. Use /attach <file> (image, PDF, audio, video, doc or text) or /attach clear.');
          }
          if (arg === 'clear') {
            cliPendingAttachments.length = 0;
            return say('Cleared pending attachments');
          }
          try {
            const att = await loadCliAttachment(arg);
            cliPendingAttachments.push(att);
            return say(`Attached ${att.name} (${att.kind}${att.hearing ? `, measured: ${att.hearing.duration.toFixed(1)} s${att.hearing.loud?.integrated != null ? `, ${att.hearing.loud.integrated.toFixed(1)} LUFS` : ''}` : ''}${att.scan ? `, a scan of ${att.scan.pages} page${att.scan.pages === 1 ? '' : 's'}, read as pictures` : ''}${att.cut ? `, ${cutNote(att, (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[i]))}` : ''}) for the next message.${att.kind === 'video' ? ' The terminal has no browser, so the AI gets no frames of it here and can’t look closer at it (inspect_frame, scrub_clip, diff_frames): for that, attach it in the Comedy Harness app.' : ''}`);
          } catch (e) { return sayErr(`Couldn’t attach ${arg}: ${e.message}`); }
        }
        case '/fetch': {
          if (!arg) return say('Usage: /fetch <url> (read a web page as Markdown with numbered links).');
          try { return say((await srv.browserInteract({ action: 'navigate', url: arg }, 'cli')).text); }
          catch (e) { return sayErr(e.message); }
        }
        case '/click': {
          if (!arg) return say('Usage: /click <number or text> (open a link from the page you fetched last).');
          try { return say((await srv.browserInteract({ action: 'click', target: arg }, 'cli')).text); }
          catch (e) { return sayErr(e.message); }
        }
        case '/ratio': {
          const list = RATIOS.map((r) => `  ${r.id.padEnd(5)} ${r.name} (${r.use})`).join('\n');
          if (!arg) return say(`Picture and Video Shape: ${ratioInfo(cliRatio) ? `${cliRatio} (${ratioInfo(cliRatio).name})` : 'default (the AI picks the shape that fits each picture or video)'}\n${list}\nUse /ratio 16:9, /ratio portrait or /ratio default.`);
          if (/^(default|auto|off|none)$/i.test(arg)) { cliRatio = ''; rec.session.mediaRatio = ''; await rec.save(); return say('Pictures and videos: the AI picks the shape.'); }
          if (ratioInfo(parseRatio(arg))) {
            cliRatio = parseRatio(arg);
            rec.session.mediaRatio = cliRatio;
            await rec.save();
            return say(`Pictures and videos in this chat: ${cliRatio} (${ratioInfo(cliRatio).name}).`, `Pictures and videos in this chat: ${C.accent}${cliRatio}${C.reset} (${ratioInfo(cliRatio).name}).`);
          }
          return say(`Pick one of: default, ${RATIOS.map((r) => r.id).join(', ')}`);
        }
        case '/memory': {
          const parts = arg ? [...arg.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]) : ['list'];
          const r = await cliManageMemory(parts, { workspace: localBase(), yes: false, askConfirm: env.askConfirm, say, sayErr });
          return r.out || { handled: true, reply: '' };
        }
        case '/note': {
          const v = srv.vaultFor(workspace);
          if (!v) return say('No Obsidian vault is connected yet. Set one in the app (Settings → Obsidian; open with: comedy serve), or run /vault to see vaults on this PC.');
          if (!arg) return say('What should the note be about? Use /note <topic>, /note add "text" to <note>, /note link A and B, or /note search <word>.');
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          for (const n of Object.keys(NOTE_TOOL_DEFS)) cliActivate(n);
          const prompt = /^(add|append|put|insert|link|connect|search|find|look|which|list|show|read|open|summari[sz]e|what|update)\b/i.test(arg)
            ? `In my Obsidian vault: ${arg}`
            : `Create an Obsidian note about ${arg}`;
          try { await doTurn(prompt, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/vault': {
          const raw = String(arg || '').replace(/^["']|["']$/g, '').trim();
          if (!raw) {
            const v = srv.vaultFor(workspace);
            if (v) {
              const info = vaultInfo(v);
              const note = info && !info.ok ? ` (${info.error})` : info && !info.linked ? ' (not in Obsidian’s vault list yet)' : '';
              return say(`Connected Obsidian vault: ${info?.name || path.basename(v)} (${info?.path || v})${note}. Change it in the app (Settings → Obsidian; open with: comedy serve).`);
            }
            const found = knownVaults();
            const lines = ['No Obsidian vault is connected yet.'];
            if (found.length) lines.push(`Vaults found on this PC: ${found.map((x) => `${x.name} (${x.path})`).join(', ')}.`);
            lines.push('Set one in the app (Settings → Obsidian; open with: comedy serve), or set "obsidianVault" in settings.json.');
            return say(lines.join('\n'));
          }
          const prev = srv.settings.obsidianVault || '';
          if (raw.toLowerCase() === 'off') {
            srv.settings.obsidianVault = '';
            try { await srv.saveSettings(); } catch (e) { srv.settings.obsidianVault = prev; return sayErr(e.message); }
            return say('Obsidian vault disconnected');
          }
          const plain = !/[\\/]/.test(raw) && !/^[A-Za-z]:/.test(raw) && !raw.startsWith('~');
          const named = plain ? knownVaults().find((x) => x.name.toLowerCase() === raw.toLowerCase()) : null;
          const target = named ? named.path : path.resolve(localBase(), expandHome(raw));
          if (target.split(/[\\/]+/).some((seg) => PRIVATE_DIR.test(seg))) return sayErr('Comedy Harness never opens a folder called DO NOT READ: pick another one');
          const info = vaultInfo(target);
          if (!info || !info.ok) return sayErr(info?.error || 'That folder no longer exists.');
          if (!info.isVault) return sayErr(`That folder isn’t an Obsidian vault (no .obsidian folder): ${info.path}`);
          srv.settings.obsidianVault = info.path;
          try { await srv.saveSettings(); } catch (e) { srv.settings.obsidianVault = prev; return sayErr(e.message); }
          const note = info.linked ? '' : ' (not in Obsidian’s vault list yet)';
          return say(`Connected Obsidian vault: ${info.name} (${info.path})${note}. Change it in the app (Settings → Obsidian; open with: comedy serve).`);
        }
        case '/bg': {
          if (!arg) return say('Usage: /bg <task> (hand a task to a background agent; follow it with: comedy agents).');
          if (CLI_PROFILE === 'restricted') return say('/bg is off with --restricted: a background agent wouldn’t be restricted.');
          try {
            const r = await startBg({ data: srv.DATA, cli: toPath(import.meta.url), prompt: arg, workspace, model: model ? `${model.provider}:${model.name}` : '', perm: permLabel(perm), title: '' });
            return say(`Started background agent ${r.id} (“${r.title}”). Follow it: comedy agents attach ${r.id}`);
          } catch (e) { return sayErr(e.message); }
        }
        case '/loop': {
          if (!cliLoopsApi) return say('Recurring loops need an open interactive chat (comedy chat)');
          const [first = '', ...more] = arg.split(/\s+/).filter(Boolean);
          const sub = first.toLowerCase();
          if (!sub || sub === 'list') {
            const loops = cliLoopsApi.list(rec.id);
            if (!loops.length) return say('No loops in this chat. Start one: /loop 5m prompt');
            const body = `**Loops in This Chat**\n\n${loops.map((l) => `- \`${l.id}\` · ${l.interval} · ${l.runs}/${l.maxRuns} — ${l.prompt.replace(/\s+/g, ' ').slice(0, 120)}`).join('\n')}\n\nStop one with /loop stop id, or all with /loop stop all.`;
            return sayMd(body);
          }
          if (sub === 'stop') {
            const n = cliLoopsApi.stop(more[0] || 'all', rec.id);
            return say(n ? (n === 1 ? 'Stopped 1 loop' : `Stopped ${n} loops`) : 'No loop to stop');
          }
          let prompt = more.join(' ').trim();
          if (!parseLoopInterval(first) || !prompt) return say('Use it like this: /loop 5m check the build');
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          if (prompt.startsWith('/') && !prompt.startsWith('/loop')) {
            const subCmd = commandOf(prompt);
            const subDef = subCmd && findCommand(subCmd.name);
            if (subDef && PLAYBOOK_SLASH[subDef.c]) prompt = PLAYBOOK_SLASH[subDef.c](subCmd.rest);
            else prompt = expandPrompt(prompt) || prompt;
          }
          let e;
          try { e = cliLoopsApi.start(rec.id, first, prompt); } catch (err) { return sayErr(err.message); }
          if (!isIde) console.log(`${C.ok}Loop ${e.id} started:${C.reset} every ${e.interval}`);
          try { await doTurn(prompt, env.askConfirm, { interactive: env.interactive }); } catch (err) { return turnFailed(err.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/schedule': {
          const parts = arg ? [...arg.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]) : ['list'];
          const r = await cliManageAutomations(parts, { yes: false, askConfirm: env.askConfirm, say, sayErr });
          return r.out || { handled: true, reply: '' };
        }
        case '/workflow': {
          const wl = listWorkflows(workspace ? srv.resolveIn(workspace, '.') : '');
          const [wname = '', ...wrest] = arg.split(/\s+/).filter(Boolean);
          if (!wname || !wl.some((w) => w.name === wname)) {
            const body = wl.length
              ? `${wname ? `No workflow named "${wname}".\n\n` : ''}**Workflows**\n\n${wl.map((w) => `- \`/workflow ${w.name}\`${w.description ? ` — ${w.description}` : ''}`).join('\n')}`
              : 'No workflows yet. Save one as .comedy/workflows/name.js in the project (JavaScript that calls tools, like run_code).';
            return sayMd(body);
          }
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          const prompt = `Run the workflow "${wname}" with run_code (workflow: "${wname}"${wrest.length ? `, input: { "text": ${JSON.stringify(wrest.join(' '))} }` : ''}) and tell me what it did.`;
          try { await doTurn(prompt, env.askConfirm, { interactive: env.interactive }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        case '/projects': {
          const list = srv.settings.projects || [];
          if (!list.length) return say('No saved projects yet');
          return say(list.map((p) => `  - ${p.name}: ${p.path}`).join('\n'));
        }
        case '/tools': { // the list the AI gets from find_tool (public/toollist.js): everything, or the ones with these words
          const list = cliFindTool(arg ? `all ${arg}` : '', cliModeTools(mode, workspace, { rec }));
          const text = String(list || '').replace(/(?:,| \()?\(all of them: find_tool with "all ([^"]+)"[^)]*\)/g, (_, g) => `(all of them: /tools ${g})`).replace(/ Call any of them by name: one that is not marked \(ready\) loads by itself\./, ' The ones marked (ready) go with every message; the others load when the AI needs them.').replace(/^You have /, 'The AI has ');
          return say(text, text);
        }
        case '/skills': {
          const lines = [];
          for (const s of srv.discoverCustomizations(workspace).skills) lines.push(`  - ${s.name}: ${s.description}`);
          for (const s of srv.settings.skills || []) lines.push(`  - /${s.name}: ${s.description || ''}`);
          for (const s of srv.pluginCommands() || []) lines.push(`  - /${s.name}: ${s.description || ''}`);
          for (const s of cliExtCommands || []) lines.push(`  - /${s.name}: ${s.description || ''}`);
          return say(lines.length ? lines.join('\n') : 'No skills or saved prompts found');
        }
        case '/reload-skills': {
          try {
            const r = await reloadEverything({ ide: isIde });
            emit({ type: 'system', subtype: 'reloaded', generation: r.generation });
            const summary = `(gen ${r.generation}): ${r.extensions.extensions.filter((x) => x.loaded).length} extension(s), ${r.extensions.tools.length} ext tool(s), ${r.extensions.commands.length} ext command(s), ${r.customizations.skills.length} skill(s), ${r.customizations.rules.length} rule(s).`;
            return say(`Reloaded ${summary}`, `${C.ok}Reloaded${C.reset} ${summary}`);
          } catch (e) { return sayErr(`Reload failed: ${e.message}`); }
        }
        case '/offline': {
          await cliOfflineNote(true);
          return { handled: true, reply: '' };
        }
        case '/update': {
          try {
            const askUpdate = (q) => {
              if (opts.yes) return Promise.resolve(true);
              if (!process.stdin.isTTY) { console.log(`${q}${C.dim}(no input to read: no)${C.reset}`); return Promise.resolve(false); }
              return env.askConfirm(q);
            };
            const r = await cliUpdateAll(workspace, askUpdate);
            if (r) { await loadCliRea(); await loadCliMcp(workspace, 2000); }
            return { handled: true, reply: '' };
          } catch (e) { return sayErr(e.message); }
        }
        case '/keys': {
          const parts = arg ? arg.split(/\s+/).filter(Boolean) : ['list'];
          const r = await cliManageKeys(parts, {
            yes: false,
            askConfirm: env.askConfirm,
            readSecret: (q) => (env.askText ? env.askText(q, null, { silent: true, pipe: true }) : Promise.resolve('')),
            say,
            sayErr,
          });
          return r.out || { handled: true, reply: '' };
        }
        case '/login':
        case '/logout': {
          const signOut = c === '/logout';
          const id = arg.split(/\s+/)[0] || '';
          const all = srv.oauthStatusAll();
          if (!id) {
            const ids = Object.keys(all);
            if (!ids.length) {
              const msg = 'No provider sign-in is set up. Add your own OAuth app in Comedy Harness (Settings → Models & Keys → Sign In to a Provider), then /login <provider>.';
              return say(msg, `${C.dim}${msg}${C.reset}`);
            }
            const plain = ids.map((pid) => `  ${pid}: ${all[pid].signedIn ? 'signed in' : all[pid].configured ? 'not signed in' : 'no OAuth app'}`);
            const styled = ids.map((pid) => `  ${pid}: ${all[pid].signedIn ? `${C.ok}signed in${C.reset}` : all[pid].configured ? 'not signed in' : 'no OAuth app'}`);
            return say(plain.join('\n'), styled.join('\n'));
          }
          try {
            if (signOut) {
              const r = await srv.providerOAuth.logout(id);
              return say(r.hadToken ? `Signed out of ${id}: its tokens are deleted from this PC.` : `${id} had no sign-in.`);
            }
            await srv.providerLogin(id, { onInfo: (run) => console.log(run.flow === 'device' ? `Open ${C.accent}${run.url}${C.reset} and enter the code ${C.bold}${run.userCode}${C.reset}. Waiting…` : `Sign in in your browser (it opened): ${run.url}\nWaiting…`) });
            return say(`Signed in to ${id}`, `${C.ok}Signed in to ${id}${C.reset}`);
          } catch (e) { return say(e.message, `${C.bad}${e.message}${C.reset}`); }
        }
        case '/statusline': {
          srv.settings.cliStatusLine = arg === 'off' ? '' : arg;
          await srv.saveSettings();
          return say(arg && arg !== 'off' ? `Status line: ${arg}` : 'Status line off.');
        }
        case '/vim': {
          const next = !(env.vimRef?.get?.());
          env.vimRef?.set?.(next);
          return say(next ? 'Vim keys on (Esc for normal mode).' : 'Vim keys off.');
        }
        case '/block-cascade': {
          const line = await cliBlockCascade();
          return say(line);
        }
        case '/joke':
          return say(plainJoke(srv.settings.language));
      }
    }

    // Extension slash command (loaded from extensions/).
    if (!CLI_PROFILE) {
      const extCmd = await srv.extensions.runCommand(typedCmd.slice(1), arg, workspace, { sessionId: rec.id }).catch(() => ({ found: false }));
      if (extCmd?.found) {
        if (!extCmd.ok) return sayErr(`Extension command ${typedCmd} failed: ${extCmd.error}`);
        if (typeof extCmd.prompt === 'string' && extCmd.prompt.trim()) {
          if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
          try { await doTurn(extCmd.prompt, env.askConfirm, { interactive: env.interactive, skipExt: true }); } catch (e) { return turnFailed(e.message); }
          if (!isIde) console.log('');
          return { handled: true, ranTurn: true };
        }
        return sayMd(String(extCmd.reply || ''));
      }
    }

    // An MCP server's prompt (/mcp__<server>__<prompt> and its arguments): its server fills it in, and what comes back
    // is sent as your message, as in the app (mcpPromptText in public/app.js). Missing arguments are asked for here.
    const mcpLine = CLI_PROFILE ? null : mcpPromptLine(line);
    if (mcpLine) {
      const p = (await loadCliMcpPrompts(workspace)).find((x) => x.c === mcpLine[0]);
      if (!p) return say(`There is no MCP prompt called ${mcpLine[0]} here (/help lists them)`);
      const params = p.arguments || [];
      const args = mcpPromptArgs(mcpLine[1], params);
      for (const a of mcpPromptMissing(params, args)) {
        if (isIde || !env.interactive || !env.askText) return say(`${p.c} needs ${a.name}: ${p.c} ${params.map((x) => `${x.name}=…`).join(' ')}`);
        const v = String(await env.askText(`${a.name}${a.description ? ` (${a.description})` : ''}: `) || '').trim();
        if (!v) return say(`Not sent: ${a.name} is needed`);
        args[a.name] = v;
      }
      let text = '';
      try { text = await (await import('./lib/mcpservers.js')).mcpGetPrompt(srv.settings, workspace, p.server, p.name, args); } catch (e) { return sayErr(`The MCP prompt didn’t load: ${e.message}`); }
      if (!text) return sayErr('The MCP prompt didn’t load: it was empty');
      if (!model) return say('No active model found', `${C.bad}No active model found${C.reset}`);
      try { await doTurn(text, env.askConfirm, { interactive: env.interactive, skipExt: true }); } catch (e) { return turnFailed(e.message); }
      if (!isIde) console.log('');
      return { handled: true, ranTurn: true };
    }

    // Saved prompt or plugin command: let doTurn expand and send it.
    if (expandPrompt(line)) return { handled: false };
    // The name of a guide ("/web-research solar panels"): the AI knows its guides and loads it.
    if ((cust.skills || []).some((k) => k.enabled !== false && `/${k.name}`.toLowerCase() === typedCmd.toLowerCase())) return { handled: false };

    // Unknown command: suggest the closest commands with didYouMean.
    const known = [...commandsFor(isIde ? 'ide' : 'terminal'), ...extraCommandEntries()];
    const hits = didYouMean(typedCmd, known);
    const msg = hits.length === 1
      ? `Unknown command ${typedCmd}. Did you mean ${hits[0].c}?`
      : hits.length > 1
        ? `Unknown command ${typedCmd}. Did you mean ${hits.slice(0, -1).map((h) => h.c).join(', ')} or ${hits.at(-1).c}?`
        : `Unknown command ${typedCmd} (/help lists them).`;
    return say(msg);
  };

  // --input-format stream-json: messages come as JSON lines on stdin, one turn each, until stdin ends; events go
  // out as stream-json. Also: {"type":"control","subtype":"interrupt"} stops the answer, and permission_response
  // lines answer permission requests (--permission-prompt-tool stdio).
  if (oneShot && opts.inputFormat === 'stream-json') {
    if (!model) { console.error('No model yet: start Ollama or add a cloud key in Comedy Harness (Settings → Models & Keys).'); process.exit(1); }
    useJsonOutput('stream-json');
    cliElicitMode = 'stream';
    emit({ type: 'system', subtype: 'init', session_id: rec.id, model: `${model.provider}:${model.name}`, workspace, mode, permission: perm === 'all' ? 'turbo' : perm, input: 'stream-json' });
    const askFn = permAsk || (async () => false);
    const pendingQuestions = new Map();
    if (opts.questionTool === 'stdio') {
      // Each question with its choices; answered by {"type":"question_response","id",…,"answers":["…"]}, one per question
      // (answers null: no pick, the user wants to say it in their own words).
      cliAskOver = async (specs, signal) => {
        const own = { ok: false, output: 'The user has no pick for this here. Ask it in your reply instead, with the choices, and end your turn: they answer with their next message.' };
        if (specs.some((sp) => !sp.options.length)) return own;
        const id = `ask_${cliId()}`;
        emit({ type: 'question_request', id, questions: specs.map((sp) => ({ header: sp.header, question: sp.question, multi: sp.multi, options: sp.options.map((o) => ({ label: o.label, description: o.description, recommended: !!o.recommended })) })) });
        const answers = await new Promise((resolve) => { pendingQuestions.set(id, resolve); signal?.addEventListener('abort', () => { pendingQuestions.delete(id); resolve(null); }, { once: true }); });
        if (signal?.aborted) return { ok: false, output: 'The user did not answer (stopped).' };
        return answers?.some(Boolean) ? { ok: true, output: askAnswersText(specs, specs.map((_, i) => answers[i] || '')) } : own;
      };
    }
    const queue = []; let wake = null; let ended = false; let mcpSync = Promise.resolve();
    const lines = readline.createInterface({ input: process.stdin });
    lines.on('line', (line) => {
      let j; try { j = JSON.parse(line); } catch { emit({ type: 'system', subtype: 'error', error: 'not a JSON line' }); return; }
      if (j.type === 'permission_response') {
        const r = pendingPerms.get(j.id);
        if (r) {
          pendingPerms.delete(j.id);
          const beh = String(j.behavior || j.decision || '').toLowerCase();
          r(beh === 'always' || beh === 'allow_always' ? 'always' : (beh === 'allow' || j.allow === true));
        }
        return;
      }
      if (j.type === 'acp_response') {
        const p = acpPending.get(j.id);
        if (p) { acpPending.delete(j.id); if (j.ok) p.resolve(j.result || {}); else p.reject(new Error(j.error || 'ACP client request failed')); }
        return;
      }
      if (j.type === 'question_response') { const r = pendingQuestions.get(j.id); if (r) { pendingQuestions.delete(j.id); r(Array.isArray(j.answers) ? j.answers.map((x) => String(x ?? '')) : null); } return; }
      if (j.type === 'control' && j.subtype === 'interrupt') { turnAc?.abort(); return; }
      if (j.type === 'control' && j.subtype === 'steer') {
        const c = String(j.content ?? j.message ?? '').trim();
        if (c) {
          if (turnAc) { cliSteerQueue.push(j.kind === 'message' ? { kind: 'message', text: c } : c); srv.sleeper?.wake(rec?.id || 'cli', '', 'message'); emit({ type: 'system', subtype: 'steered', content: c }); }
          else { queue.push({ text: c, images: [] }); wake?.(); }
        }
        return;
      }
      if (j.type === 'control' && j.subtype === 'reload') {
        srv.reloadAll(workspace).then(() => (CLI_PROFILE ? null : loadCliExtensions(workspace))).then(() => {
          emit({ type: 'system', subtype: 'reloaded', generation: srv.extensions.generation });
        }).catch((e) => emit({ type: 'system', subtype: 'error', error: e.message }));
        return;
      }
      // Changes for the next turn, without a restart (lib/acp.js: an IDE's model, effort and mode pickers).
      if (j.type === 'control' && j.subtype === 'set_model') { const m = modelFromRef(j.model); if (m) { model = m; cliNormalModel = null; cliLastRouted = null; rec.session.model = { provider: model.provider, name: model.name }; } emit({ type: 'system', subtype: 'model', model: `${model.provider}:${model.name}` }); return; }
      if (j.type === 'control' && j.subtype === 'set_effort') { cliEffortSet = EFFORTS.includes(j.effort) ? j.effort : ''; rec.session.think = cliEffort(); emit({ type: 'system', subtype: 'effort', effort: cliEffort() }); return; }
      if (j.type === 'control' && j.subtype === 'set_mode') { if (['agent', 'plan', 'goal', 'boost', 'chat'].includes(j.mode) || modeFor(workspace, j.mode)) { mode = j.mode; rec.session.mode = mode; } emit({ type: 'system', subtype: 'mode', mode }); return; }
      if (j.type === 'control' && j.subtype === 'client_caps') {
        acpCaps.fsRead = !!j.fs?.readTextFile;
        acpCaps.fsWrite = !!j.fs?.writeTextFile;
        acpCaps.terminal = !!j.terminal;
        return;
      }
      if (j.type === 'control' && j.subtype === 'set_mcp_servers') {
        srv.setSessionMcpServers?.(Array.isArray(j.servers) ? j.servers : []);
        mcpSync = loadCliMcp(workspace, 3000).catch(() => []);
        return;
      }
      if (j.type === 'elicitation_response') { srv.answerElicitation(j.id, { action: j.action, content: j.content }); return; }
      if (j.type === 'user') {
        const c = j.message?.content ?? j.content;
        const text = Array.isArray(c) ? c.map((x) => x.text || '').join('\n') : String(c || '');
        const imgs = Array.isArray(j.images) ? j.images.filter((x) => x && x.data).slice(0, 8) : [];
        queue.push({ text, images: imgs });
        wake?.();
      }
    });
    lines.on('close', () => { ended = true; wake?.(); });
    if (startPrompt) queue.push({ text: startPrompt, images: [] });
    let failures = 0;
    for (;;) {
      if (!queue.length) { if (ended) break; await new Promise((r) => { wake = r; }); wake = null; continue; }
      const item = queue.shift();
      const text = String(item?.text || '').trim();
      const imgs = Array.isArray(item?.images) ? item.images : [];
      if (!text && !imgs.length) continue;
      for (const img of imgs) cliPendingAttachments.push({ id: cliId(), kind: 'image', name: img.name || 'image.png', mime: img.mime || 'image/png', data: img.data });
      await mcpSync;
      let turnErr = '';
      let cmdRes = null;
      if (text) {
        try {
          cmdRes = await handleSlashLine(text, {
            surface: 'ide',
            askConfirm: askFn,
            askText: null,
            canAskConfirm: !!permAsk,
            interactive: false,
          });
        } catch (e) { failures++; turnErr = e.message; emit({ type: 'system', subtype: 'error', error: e.message }); cmdRes = { handled: true, reply: '', isError: true }; }
      }
      if (cmdRes?.handled && !cmdRes.ranTurn) {
        // Attachments sent alongside a direct slash command belong only to this turn and must not leak to the next one.
        cliPendingAttachments.length = 0;
        const replyText = stripAnsi(String(cmdRes.reply ?? '')).trimEnd();
        const isErr = !!turnErr || !!cmdRes.isError;
        // An answer that broke off is an error of the turn, as without a command: an IDE shows it even after half a reply.
        if (cmdRes.turnError) { failures++; emit({ type: 'system', subtype: 'error', error: cmdRes.turnError }); }
        else if (replyText) emit({ type: 'assistant', text: replyText });
        emit({ type: 'result', subtype: 'turn', is_error: isErr, ...(isErr ? { error: turnErr || replyText } : {}), result: replyText, session_id: rec.id, usage: cliUsage.total || null });
        continue;
      }
      if (!cmdRes?.handled) {
        try {
          await doTurn(text || 'Look at the attached image(s).', askFn);
          while (cliUnread.length) await doTurn(cliUnread.splice(0).join('\n\n'), askFn); // sent too late for that turn: answered before this one counts as done
        } catch (e) { failures++; turnErr = e.message; emit({ type: 'system', subtype: 'error', error: e.message }); }
      }
      const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
      emit({ type: 'result', subtype: 'turn', is_error: !!turnErr, ...(turnErr ? { error: turnErr } : {}), result: last?.content || '', session_id: rec.id, usage: cliUsage.total || null });
    }
    await waitCliHelpers();
    await rec.save();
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
    // A studio slash command (comedy run "/roll 2d6+3"): the harness answers it directly, no model pass
    // (Office files still need a model to write the content, as in the app).
    const studioOne = studioSlashParse(prompt);
    if (studioOne) {
      const jsonOutOne = ['json', 'stream-json'].includes(opts.format) ? opts.format : '';
      if (jsonOutOne) useJsonOutput(jsonOutOne);
      if (OFFICE_KINDS.includes(studioOne.kind) && !model) { console.error('No model to write the file content: start Ollama or add a cloud key in Comedy Harness (Settings → Models & Keys).'); process.exit(1); }
      let failedOne = null; let replyOne = '';
      try {
        const r = await runStudioSlash(studioOne, { workspace, model, lang: srv.settings.language || 'en', callTool: (n, a) => srv.tools[n](a, workspace), callModel: async (msgs) => (await callCliModel(model, msgs, [])).content });
        replyOne = r.reply;
        rec.user(prompt); rec.assistant({ content: replyOne }, null);
      } catch (e) { failedOne = e; console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
      finally { srv.stopRea(); srv.stopMcp(); await rec.save(); }
      if (jsonOutOne === 'json') realStdout(`${JSON.stringify({ type: 'result', subtype: failedOne ? 'error' : 'success', is_error: !!failedOne, result: replyOne, session_id: rec.id, ...(failedOne ? { error: failedOne.message } : {}) })}\n`);
      else if (!failedOne) console.log(renderMarkdown(replyOne));
      process.exit(failedOne ? 1 : 0);
    }
    if (!model) { console.error('No model yet: start Ollama or add a cloud key in Comedy Harness (Settings → Models & Keys).'); process.exit(1); }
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
      // Wait for any background helpers started during this one-shot run so none are left orphaned.
      await waitCliHelpers();
      await rec.save();
    } catch (e) { failed = e; console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
    finally { rl.close(); await cliHooks('SessionEnd', { session_id: rec.id, reason: 'exit' }, workspace).catch(() => null); srv.stopRea(); srv.stopMcp(); }
    const left = cliCountdown(model, messages);
    if (!jsonOut && (cliUsage.total || left)) console.log(`${C.dim}(${[cliUsage.total && `usage: ${usageLine(cliUsage.total)}`, left].filter(Boolean).join(' · ')})${C.reset}`);
    const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
    const result = { type: 'result', subtype: failed ? 'error' : 'success', is_error: !!failed, result: last?.content || '', ...(failed ? { error: failed.message } : {}), ...(structured ? { structured_output: structured } : {}), session_id: rec.id, model: `${model.provider}:${model.name}`, usage: cliUsage.total || null, ...(CLI_RUN.spent ? { total_cost_usd: Number(CLI_RUN.spent.toFixed(6)) } : {}) };
    if (jsonOut === 'json') realStdout(`${JSON.stringify(result)}\n`);
    else emit(result);
    if (opts.trace) { // --trace <file.jsonl>: the turn's reasoning trace, written into the working folder (or the path given)
      try { console.log(`${C.dim}Trace written to ${cliWriteTrace(opts.trace, prompt)}${C.reset}`); }
      catch (e) { console.error(`${C.bad}--trace:${C.reset} ${e.message}`); }
    }
    process.exit(failed ? 1 : 0);
  }

  // Interactive REPL
  const replTty = !!process.stdout.isTTY && !!process.stdin.isTTY;
  const bannerModel = () => {
    if (!model) return null;
    if (model.providerName) return model;
    const localMatch = isLocalProvider(model.provider)
      ? configuredLocalTargets({ localEngines: srv.settings.localEngines, ollamaUrl: srv.settings.ollamaUrl }).find((t) => t.id === model.provider)
      : null;
    return localMatch?.name ? { ...model, providerName: localMatch.name } : model;
  };
  const showBanner = (resumedTitle = '') => {
    console.log(renderBanner({
      version: srv.APP_VERSION,
      model: bannerModel(),
      workspace,
      mode,
      perm,
      effort: cliEffort(),
      gitBranch: currentGitBranch(),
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

  // Tab: every terminal command from public/commands.js (commands with next/need like '/steer ', '/inject ' get a trailing space),
  // saved prompts, plugin commands, extension commands, and @paths in the working folder.
  const completer = (lineNow) => {
    if (/^\/\S*$/.test(lineNow)) {
      const all = slashCompletions({ savedPrompts: srv.settings.skills || [], pluginCommands: srv.pluginCommands(), extensionCommands: cliExtCommands, mcpPrompts: cliMcpPrompts });
      const q = lineNow.toLowerCase();
      const hits = all.filter((c) => c.toLowerCase().startsWith(q));
      return [hits.length ? hits : all, lineNow];
    }
    const at = mentionAt(lineNow);
    if (at) {
      const { kind, needle } = mentionKind(at.q);
      const sub = lineNow.slice(at.start);
      if (kind === 'skill') {
        const hits = matching(cust.skills || [], needle, (k) => k.name).map((k) => mentionText('skill', k.name));
        return [hits.slice(0, 60), sub];
      }
      if (kind === 'rule') {
        const hits = matching(cust.rules || [], needle, (r) => r.name).map((r) => mentionText('rule', r.name));
        return [hits.slice(0, 60), sub];
      }
      if (kind === 'note' || kind === 'chat') return [[], sub];
      const typed = at.q.replace(/\\/g, '/');
      const dir = typed.includes('/') ? typed.slice(0, typed.lastIndexOf('/') + 1) : '';
      let names = [];
      try {
        names = fs.readdirSync(path.join(localBase(), dir), { withFileTypes: true })
          .filter((d) => !['node_modules', '.git'].includes(d.name))
          .map((d) => mentionText('file', `${dir}${d.name}${d.isDirectory() ? '/' : ''}`));
      } catch { /* no such folder */ }
      const prefixes = !dir ? ['@skill:', '@rule:', '@chat:', '@note:'].filter((p) => p.toLowerCase().startsWith(`@${typed}`.toLowerCase())) : [];
      const hits = [...names.filter((n) => n.toLowerCase().startsWith(sub.toLowerCase()) || n.replace(/"/g, '').toLowerCase().startsWith(`@${typed}`.toLowerCase())), ...prefixes];
      return [hits.slice(0, 60), sub];
    }
    return [[], lineNow];
  };
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: promptString(), completer });
  // /vim: a small vim on the input line. Esc goes to normal mode; i a A I go back to typing.
  // Plus Shift+Tab cycles mode and Alt+P cycles all seven permission presets live in the status bar.
  let vim = false; let vimNormal = false; let vimPending = '';
  let atPrompt = false;
  let framed = false;
  const MODES = ['agent', 'plan', 'goal', 'boost', 'chat'];
  const PERMS = PERM_CYCLE.filter(permAllowed);
  const statusState = () => ({
    mode,
    perm,
    model,
    routedLabel: isVirtualModel(model) && cliLastRouted ? formatRoutedLabel(cliLastRouted) : '',
    effort: cliEffort(),
    countdown: model ? cliCountdown(model, messages) : '',
    vim,
    vimNormal,
    fast: !!cliNormalModel || cliEffortSet === 'off',
  });
  const turnRuns = () => !!turnAc && !turnAc.signal.aborted;
  process.stdin.on('keypress', (ch, key) => {
    if (replTty && !atPrompt && !cliAsking && key?.ctrl && key.name === 't' && turnRuns()) { cliBlockCascade(turnRuns).then((line) => { if (line && !line.startsWith('Block Cascade:')) console.log(`\n${C.dim}${line}${C.reset}`); }); return; }
    if (atPrompt && replTty && key?.name === 'tab' && key?.shift) {
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      rec.session.mode = mode;
      if (framed) updateStatusBarInPlace(statusState());
      return;
    }
    if (atPrompt && replTty && key?.meta && key?.name === 'p') {
      perm = PERMS[(PERMS.indexOf(perm) + 1) % PERMS.length];
      rec.session.permission = perm;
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
  cliInteractive = true;
  // Piped input can end while a reply is still being written: the lines already read are still answered, and the
  // prompt is not shown again on a closed readline (that threw ERR_USE_AFTER_CLOSE and lost the rest).
  let inputClosed = false;
  rl.on('close', () => { inputClosed = true; atPrompt = false; });
  // While a turn runs, /steer and /inject reach it at once (public/steering.js), and so does a message typed at a
  // terminal while a job runs (joinsJob): the AI finishes its step, then reads it. Commands, a message over several
  // lines (""" or a \ at the end) and piped lines wait for the turn to end and are sent then (the queue).
  const liveLines = []; // lines already handled mid-turn: the loop below skips them
  const typedLive = process.stdin.isTTY || process.env.COMEDY_STDIN_LIVE === '1'; // (the switch is for checks: they have no terminal)
  let longText = false; let goesOn = false;
  rl.on('line', (l) => {
    if (!turnAc || turnAc.signal.aborted) { longText = false; goesOn = false; return; }
    const part = longText || goesOn;
    if (l.trim() === '"""') { longText = !longText; return; }
    if (!part && replTty && l.trim() === '/block-cascade') { liveLines.push(l); cliBlockCascade(turnRuns); return; }
    goesOn = !longText && /\\$/.test(l);
    if (part || goesOn) return;
    const d = parseDelivery(l) || (typedLive && joinsJob({ text: l, mode, when: srv.settings.midJobSend }) ? { kind: 'message', text: l.trim() } : null);
    if (!d?.text) return;
    liveLines.push(l);
    cliSteerQueue.push({ kind: d.kind, text: d.text });
    if (d.kind !== 'inject') srv.sleeper?.wake(rec?.id || 'cli', '', 'message'); // the user wrote: a sleeping model wakes (it may already be done)
    process.stdout.write(`\n${C.dim}(${d.kind === 'message' ? 'Sent: the AI reads this after the step it is on' : d.kind === 'steer' ? 'Steering: the AI reads this at its next step' : 'Added as context for its next step'}.)${C.reset}\n`);
  });
  // Sent while a turn ran, but the turn ended first: they are the next message.
  const sendUnread = async () => {
    while (cliUnread.length && model && !inputClosed) {
      const text = cliUnread.splice(0).join('\n\n');
      console.log(`\n${C.accent}\u276f${C.reset} ${text}`);
      try { await doTurn(text, askConfirm, { interactive: true }); } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
    }
  };
  const promptNext = () => {
    if (inputClosed || replClosed) return;
    statusLine();
    framed = replTty ? openPromptFrame(statusState()) : false;
    atPrompt = true;
    rl.prompt();
  };
  const finishPromptFrame = () => {
    atPrompt = false;
    if (framed) { closePromptFrame(); framed = false; }
  };
  // Session-scoped recurring loops (/loop and cron_create/cron_list/cron_delete): active while this interactive
  // chat stays open, serialized so a loop tick never overlaps another turn (waits for it), and stopped when the chat ends.
  const replLoops = new Map();
  const pendingLoopTicks = new Set();
  let replClosed = false;
  let turnBusy = false;
  const turnWaiters = [];
  const acquireTurn = async () => {
    if (!turnBusy) { turnBusy = true; return; }
    await new Promise((r) => turnWaiters.push(r));
  };
  const releaseTurn = () => {
    const next = turnWaiters.shift();
    if (next) { next(); return; }
    turnBusy = false;
    if (pendingLoopTicks.size && !replClosed) setImmediate(() => { drainLoopTicks().catch(() => {}); });
  };
  const drainLoopTicks = async () => {
    if (replClosed || turnBusy || !pendingLoopTicks.size) return;
    await acquireTurn();
    let ranAny = false;
    try {
      while (pendingLoopTicks.size && !replClosed && !turnWaiters.length) {
        const id = pendingLoopTicks.values().next().value;
        pendingLoopTicks.delete(id);
        const entry = replLoops.get(id);
        if (!entry || entry.chatId !== rec.id || !model) continue;
        if (entry.runs >= entry.maxRuns) { cliLoopsApi.stop(id); continue; }
        entry.runs++;
        ranAny = true;
        finishPromptFrame();
        console.log(`\n${C.accent}\u21bb${C.reset} ${C.dim}[Loop ${entry.id} · run ${entry.runs}/${entry.maxRuns}]${C.reset} ${entry.prompt}`);
        try {
          await doTurn(`[Loop ${entry.id} · run ${entry.runs}/${entry.maxRuns}] ${entry.prompt}`, askConfirm, { interactive: true });
          const left = cliCountdown(model, messages);
          if (left) console.log(`${C.dim}(${left})${C.reset}`);
        } catch (e) {
          console.error(`${C.bad}Error:${C.reset} ${e.message}`);
        }
        await sendUnread();
        console.log('');
        if (entry.runs >= entry.maxRuns) cliLoopsApi.stop(id);
      }
    } finally {
      releaseTurn();
      if (ranAny && !turnBusy && !inputClosed && !replClosed) promptNext();
    }
  };
  // Test-only override: COMEDY_LOOP_TICK_MS caps the loop timer interval in ms so automated checks don't wait 15s+ for a tick.
  const loopTickOverrideMs = Number(process.env.COMEDY_LOOP_TICK_MS) > 0 ? Math.max(20, Math.round(Number(process.env.COMEDY_LOOP_TICK_MS))) : 0;
  cliLoopsApi = {
    start(chatId, intervalStr, prompt, maxRuns = 20) {
      const ms = parseLoopInterval(intervalStr);
      if (!ms) throw new Error(`Invalid interval "${intervalStr}". Use formats like 30s, 5m, 15m, or 1h.`);
      const id = `loop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const max = Math.min(Math.max(Number(maxRuns) || 20, 1), 200);
      const waitMs = loopTickOverrideMs ? Math.min(ms, loopTickOverrideMs) : ms;
      const entry = { id, chatId, interval: String(intervalStr || '5m'), ms, prompt: String(prompt), runs: 0, maxRuns: max, createdAt: Date.now(), timer: null };
      entry.timer = setInterval(() => {
        if (replClosed || entry.chatId !== rec.id) { cliLoopsApi?.stop(id); return; }
        if (entry.runs >= entry.maxRuns) { cliLoopsApi?.stop(id); return; }
        pendingLoopTicks.add(id);
        if (!turnBusy) drainLoopTicks().catch(() => {});
      }, waitMs);
      replLoops.set(id, entry);
      return entry;
    },
    stop(id, chatId = '') {
      if (id === 'all') {
        let n = 0;
        for (const [k, v] of [...replLoops.entries()]) {
          if (!chatId || v.chatId === chatId) { clearInterval(v.timer); replLoops.delete(k); pendingLoopTicks.delete(k); n++; }
        }
        return n;
      }
      const e = replLoops.get(id);
      if (!e || (chatId && e.chatId !== chatId)) return 0;
      clearInterval(e.timer);
      replLoops.delete(id);
      pendingLoopTicks.delete(id);
      return 1;
    },
    list(chatId = '') {
      return [...replLoops.values()].filter((v) => !chatId || v.chatId === chatId).map(({ timer: _t, ...rest }) => rest);
    },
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
    await acquireTurn();
    try {
      console.log(`${C.accent}\u276f${C.reset} ${startPrompt}`);
      try { await doTurn(startPrompt, askConfirm, { interactive: true }); } catch (e) { console.error(`${C.bad}Error:${C.reset} ${e.message}`); }
      await sendUnread();
      console.log('');
    } finally { releaseTurn(); }
  }
  promptNext();
  let multi = ''; let block = false;
  for await (const rawLine of rl) {
    if (liveLines.length && liveLines[0] === rawLine) { liveLines.shift(); continue; } // went to the running turn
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
    let line = text.trim();
    if (!line) { promptNext(); continue; }
    let exitRepl = false;
    await acquireTurn();
    try {
      // 1 or 2 right after a next-step box with answers: that answer is the message.
      if (cliNextActions.length && /^[12]$/.test(line) && cliNextActions[Number(line) - 1]) { line = cliNextActions[Number(line) - 1]; console.log(`${C.dim}\u2192 ${line}${C.reset}`); }
      cliNextActions = [];
      // !command: run it in the working folder through the same guards as run_command, show a compact shell card,
      // and leave the output as a note the next model turn reads. Zero model calls for this line.
      const shellCmd = parseShellEscape(line);
      if (shellCmd) {
        cliStudioPending = null;
        turnAc = new AbortController();
        let r = null;
        try { r = await cliShellEscape(shellCmd.command, { workspace, perm, sessionId: rec.id, askFn: askConfirm, signal: turnAc.signal }); }
        finally { turnAc = null; }
        if (r) {
          console.log(`${C.accent}$ ${shellCmd.command}${C.reset}`);
          const out = [r.stdout, r.stderr].map((x) => String(x || '').trim()).filter(Boolean).join('\n');
          if (out) console.log(`${C.dim}${out.slice(0, 4000)}${out.length > 4000 ? '\n…[truncated]' : ''}${C.reset}`);
          console.log(`${r.code === 0 ? C.ok : C.bad}exit ${r.timedOut ? 'timeout' : r.code ?? 'error'}${C.reset} ${C.dim}(${r.ms}ms)${C.reset}`);
          const note = shellContextNote({ command: shellCmd.command, ...r });
          messages.push({ role: 'user', content: note });
          rec.user(note);
          rec.session.messages.at(-1).shell = true;
          await rec.save();
        }
      } else {
        const cmdRes = await handleSlashLine(line, {
          surface: 'terminal',
          askConfirm,
          askText: cliAskText,
          canAskConfirm: true,
          interactive: true,
          vimRef: { get: () => vim, set: (v) => { vim = v; vimNormal = false; } },
          onClearScreen: () => { if (replTty && isColorEnabled()) process.stdout.write('\x1b[2J\x1b[H'); showBanner(); },
          onWorkspaceChanged: () => { if (replTty) setTerminalTitle(`Comedy Harness \u00b7 ${path.basename(workspace) || workspace}`); },
        });
        if (cmdRes.exit) { exitRepl = true; replClosed = true; cliLoopsApi?.stop('all'); }
        else if (cmdRes.handled) { await sendUnread(); }
        else if (!model) {
          console.log(`${C.bad}No active model found.${C.reset} Start Ollama or add a cloud key in Comedy Harness (Settings → Models & Keys).`);
        } else {
          try {
            await doTurn(line, askConfirm, { interactive: true });
            const left = cliCountdown(model, messages);
            if (left) console.log(`${C.dim}(${left})${C.reset}`);
          } catch (e) {
            console.error(`${C.bad}Error:${C.reset} ${e.message}`);
          }
          await sendUnread();
          console.log('');
        }
      }
    } finally {
      releaseTurn();
    }
    if (exitRepl) break;
    if (!turnBusy) promptNext();
  }
  replClosed = true;
  cliLoopsApi?.stop('all');
  cliLoopsApi = null;
  if (turnBusy) { turnAc?.abort(); await acquireTurn(); releaseTurn(); }
  rl.close();
  await rec.save();
  await cliHooks('SessionEnd', { session_id: rec.id, reason: 'exit' }, workspace).catch(() => null);
  srv.stopRea(); srv.stopMcp();
}
// /sessions and comedy sessions: the chats in this folder (--archived: the archived ones instead).
async function cliListChats(workspace, current, { archived = false, all = false } = {}) {
  const list = await cliChatsIn(workspace, { archived });
  if (!list.length) { console.log(archived ? 'No archived chats in this folder' : 'No chats in this folder yet'); return; }
  for (const s of all ? list : list.slice(0, 25)) console.log(`  ${s.id === current ? `${C.accent}*${C.reset}` : ' '} ${C.accentSoft}${s.id}${C.reset}  ${s.title || 'Chat'} ${C.dim}· ${cliAgo(s.updated || 0)} · ${(s.messages || []).filter((m) => m.role === 'user').length} messages${s.pinned ? ' · pinned' : ''}${s.source === 'cli' ? ' · terminal' : ''}${s.archived ? ' · archived' : ''}${(s.tags || []).length ? ` · tags: ${s.tags.join(', ')}` : ''}${C.reset}`);
  if (!all && list.length > 25) console.log(`${C.dim}The newest 25 of ${list.length}. All of them: ${current ? '/sessions all' : 'comedy sessions --all'}${C.reset}`);
  console.log(`${C.dim}Continue one with: comedy --resume <id>  (or /resume <id>)${C.reset}`);
}
// Shared chat management for `comedy sessions` and `/sessions`, `/search`, `/pin`, `/delete`.
async function cliFindSession(ref, workspace) {
  const raw = String(ref || '').trim();
  if (!raw) return { session: null, error: 'A chat id is required.' };
  const exact = await srv.readSession(raw).catch(() => null);
  if (exact) return { session: exact };
  const all = (await srv.allSessions()).filter((s) => !s.subagent);
  const key = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const hits = all.filter((s) => s.id.startsWith(raw));
  if (hits.length === 1) return { session: hits[0] };
  const inWs = hits.filter((s) => key(s.workspace) === key(workspace));
  if (inWs.length === 1) return { session: inWs[0] };
  if (hits.length > 1) return { session: null, error: `More than one chat starts with “${raw}”: give a longer id.` };
  return { session: null, error: `No chat with id “${raw}”` };
}
async function cliManageSessions(args, { workspace, current = null, all = false, archived = false, onCurrentChanged = null, onCurrentDeleted = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
  const [rawSub = '', ...rest] = args;
  const sub = String(rawSub || '').toLowerCase();

  if (!sub || sub === 'list' || sub === 'ls' || sub === 'all' || sub === 'archived') {
    await cliListChats(workspace, current, { archived: archived || sub === 'archived', all: all || sub === 'all' });
    return { ok: true };
  }

  if (sub === 'search' || sub === 'find') {
    const query = rest.map((x) => (/\s/.test(x) && !/^".*"$/.test(x) ? `"${x.replace(/"/g, '')}"` : x)).join(' ').trim();
    if (!query) return { ok: false, out: sayErr('Usage: comedy sessions search <query> (words in any order, "phrases", #tag)') };
    const r = await srv.searchSessions(query, { limit: 50 });
    if (!r.results.length) return { ok: true, out: say(`No chats matched “${query}”`) };
    const plain = [`Found ${r.total} chat${r.total === 1 ? '' : 's'}${r.total > r.results.length ? ` (showing ${r.results.length})` : ''}:`];
    const styled = [`${C.bold}${C.accent}Found ${r.total} chat${r.total === 1 ? '' : 's'}${r.total > r.results.length ? ` (showing ${r.results.length})` : ''}:${C.reset}`];
    for (const s of r.results) {
      const meta = [cliAgo(s.updated || 0), s.pinned && 'pinned', s.archived && 'archived', (s.tags || []).length && `tags: ${s.tags.join(', ')}`].filter(Boolean).join(' · ');
      plain.push(`  ${s.id}  ${s.title || 'Chat'} · ${meta}${s.snippet ? `\n    ${s.snippet}` : ''}`);
      styled.push(`  ${C.accentSoft}${s.id}${C.reset}  ${s.title || 'Chat'} ${C.dim}· ${meta}${C.reset}${s.snippet ? `\n    ${C.muted}${s.snippet}${C.reset}` : ''}`);
    }
    return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
  }

  if (sub === 'trash' || sub === 'deleted') {
    const list = await srv.listTrash();
    if (!list.length) return { ok: true, out: say('Recently Deleted is empty') };
    const plain = ['Recently Deleted (kept for 30 days):'];
    const styled = [`${C.bold}${C.accent}Recently Deleted${C.reset} ${C.dim}(kept for 30 days):${C.reset}`];
    for (const t of list) {
      const daysLeft = Math.max(1, Math.ceil((t.until - Date.now()) / 864e5));
      const meta = `deleted ${cliAgo(t.deletedAt)} · ${daysLeft}d left · ${t.messages} message${t.messages === 1 ? '' : 's'}`;
      plain.push(`  ${t.id}  ${t.title || 'Chat'} · ${meta}`);
      styled.push(`  ${C.accentSoft}${t.id}${C.reset}  ${t.title || 'Chat'} ${C.dim}· ${meta}${C.reset}`);
    }
    plain.push('Restore one with: comedy sessions restore <id>');
    styled.push(`${C.dim}Restore one with: comedy sessions restore <id>${C.reset}`);
    return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
  }

  if (sub === 'restore') {
    const ref = rest[0] || '';
    if (!ref) return { ok: false, out: sayErr('Usage: comedy sessions restore <id> (comedy sessions trash lists them)') };
    const list = await srv.listTrash();
    const hits = list.filter((t) => t.id === ref || t.id.startsWith(ref));
    const exact = hits.find((t) => t.id === ref);
    const hit = exact || (hits.length === 1 ? hits[0] : null);
    if (!hit) return { ok: false, out: sayErr(hits.length > 1 ? `More than one deleted chat starts with “${ref}”: give a longer id.` : `No deleted chat with id “${ref}”`) };
    try {
      const chat = await srv.restoreSession(hit.id);
      return { ok: true, out: say(`Restored “${chat.title || 'Chat'}” (${chat.id})`, `${C.ok}Restored “${chat.title || 'Chat'}” (${chat.id})${C.reset}`) };
    } catch (e) { return { ok: false, out: sayErr(e.message) }; }
  }

  if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
    const ref = rest[0] || current || '';
    if (!ref) return { ok: false, out: sayErr('Usage: comedy sessions delete <id>') };
    const { session, error } = await cliFindSession(ref, workspace);
    if (!session) return { ok: false, out: sayErr(error) };
    const ok = await srv.trashSession(session.id);
    if (!ok) return { ok: false, out: sayErr(`Couldn’t delete “${session.id}”`) };
    if (session.id === current) onCurrentDeleted?.();
    return { ok: true, out: say(`Moved “${session.title || 'Chat'}” (${session.id}) to Recently Deleted (kept for 30 days). Restore it with: comedy sessions restore ${session.id}`) };
  }

  if (sub === 'pin' || sub === 'unpin') {
    const ref = rest[0] || current || '';
    if (!ref) return { ok: false, out: sayErr(`Usage: comedy sessions ${sub} <id>`) };
    const { session, error } = await cliFindSession(ref, workspace);
    if (!session) return { ok: false, out: sayErr(error) };
    const pinned = sub === 'pin';
    const out = await srv.setSessionPinned(session.id, pinned);
    if (!out) return { ok: false, out: sayErr(`No chat with id “${session.id}”`) };
    onCurrentChanged?.(session.id, { pinned: out.pinned, archived: out.archived });
    return { ok: true, out: say(pinned ? `Pinned “${out.title || 'Chat'}” (${out.id})` : `Unpinned “${out.title || 'Chat'}” (${out.id})`) };
  }

  if (sub === 'archive' || sub === 'unarchive') {
    const ref = rest[0] || current || '';
    if (!ref) return { ok: false, out: sayErr(`Usage: comedy sessions ${sub} <id>`) };
    const { session, error } = await cliFindSession(ref, workspace);
    if (!session) return { ok: false, out: sayErr(error) };
    const arch = sub === 'archive';
    const out = await srv.setSessionArchived(session.id, arch);
    if (!out) return { ok: false, out: sayErr(`No chat with id “${session.id}”`) };
    onCurrentChanged?.(session.id, { archived: out.archived, pinned: out.pinned });
    return { ok: true, out: say(arch ? `Archived “${out.title || 'Chat'}” (${out.id})` : `Unarchived “${out.title || 'Chat'}” (${out.id})`) };
  }

  return { ok: false, out: sayErr('Usage: comedy sessions [list | search <query> | delete <id> | trash | restore <id> | pin <id> | unpin <id> | archive <id> | unarchive <id>]') };
}
// Shared long-term memory management for `comedy memory` and `/memory` in chat.
async function cliManageMemory(args, { workspace, category = '', project = false, yes = false, useStdin = false, askConfirm = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
  const [rawSub = 'list', ...rest] = args;
  const sub = String(rawSub || 'list').toLowerCase();
  const baseDir = workspace && !/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(workspace) ? workspace : process.cwd();
  const expandTilde = (p) => (/^~(?:[\\/]|$)/.test(p) ? path.join(os.homedir(), p.slice(1)) : p);
  const askOnce = async (q) => {
    if (askConfirm) return askConfirm(q);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ok = await askOn(rl)(q);
    rl.close();
    return ok;
  };

  if (sub === 'list' || sub === 'ls' || sub === 'search' || sub === 'find') {
    const q = rest.join(' ').trim();
    if ((sub === 'search' || sub === 'find') && !q) return { ok: false, out: sayErr('Usage: comedy memory search <query>') };
    const items = srv.listMemories({ q, kind: category, where: project && workspace ? workspace : '' });
    if (!items.length) {
      return { ok: true, out: say(q ? `No memories matched “${q}”` : 'No memories yet. Add one with: comedy memory add "<fact or preference>"') };
    }
    const plain = [q ? `Matching Memories (${items.length}):` : `Memories (${items.length}):`];
    const styled = [`${C.bold}${C.accent}${q ? `Matching Memories (${items.length}):` : `Memories (${items.length}):`}${C.reset}`];
    for (const m of items) {
      const src = m.source === 'auto' ? 'saved by auto-memory' : m.source === 'agent' ? 'saved by the agent' : 'saved by you';
      const meta = [m.category, src, m.muted && 'paused', m.project && `only ${path.basename(m.project)}`].filter(Boolean).join(' · ');
      plain.push(`  ${m.id}  ${m.text} · ${meta}`);
      styled.push(`  ${C.accentSoft}${m.id}${C.reset}  ${m.text} ${C.dim}· ${meta}${C.reset}`);
    }
    return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
  }

  if (sub === 'add') {
    let cat = category;
    let scoped = project;
    const words = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--category' && rest[i + 1]) { cat = String(rest[++i]).toLowerCase(); continue; }
      if (rest[i] === '--project') { scoped = true; continue; }
      words.push(rest[i]);
    }
    const text = words.join(' ').trim();
    if (!text) return { ok: false, out: sayErr('Usage: comedy memory add "<text>" [--category preference|fact|project|rule|note] [--project]') };
    const r = await srv.addMemoryItem({ text, category: cat || 'note', source: 'you', project: scoped ? baseDir : '' });
    if (!r.ok) return { ok: false, out: sayErr(`Couldn’t save memory: ${r.error}`) };
    return { ok: true, out: say(`${r.action === 'updated' ? 'Updated' : 'Saved'} memory (${r.entry.id}): ${r.entry.text}`, `${C.ok}${r.action === 'updated' ? 'Updated' : 'Saved'} memory (${r.entry.id}):${C.reset} ${r.entry.text}`) };
  }

  if (sub === 'delete' || sub === 'rm' || sub === 'remove' || sub === 'forget') {
    const ref = rest[0] || '';
    if (!ref) return { ok: false, out: sayErr('Usage: comedy memory delete <id>') };
    const list = srv.settings.memories || [];
    const hits = list.filter((m) => m.id === ref || String(m.id || '').startsWith(ref));
    const hit = hits.find((m) => m.id === ref) || (hits.length === 1 ? hits[0] : null);
    if (!hit) return { ok: false, out: sayErr(hits.length > 1 ? `More than one memory starts with “${ref}”: give a longer id.` : `No memory with id “${ref}”`) };
    const preview = hit.text.length > 80 ? `${hit.text.slice(0, 79)}…` : hit.text;
    const ok = yes || await askOnce(`Delete memory “${preview}”? (y/N): `);
    if (!ok) return { ok: true, out: say('Cancelled') };
    await srv.deleteMemoryItem(hit.id);
    return { ok: true, out: say(`Deleted memory ${hit.id}`, `${C.ok}Deleted memory ${hit.id}${C.reset}`) };
  }

  if (sub === 'export') {
    const payload = srv.exportMemoriesPayload();
    const target = rest.join(' ').trim() || (useStdin ? '-' : '');
    if (target === '-') {
      realStdout(`${JSON.stringify(payload, null, 2)}\n`);
      return { ok: true };
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const file = path.resolve(baseDir, target ? expandTilde(target) : `comedy-harness-memory-${stamp}.json`);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
      const n = payload.memories.length;
      return { ok: true, out: say(`Exported ${n} ${n === 1 ? 'memory' : 'memories'} → ${file}`, `${C.ok}Exported ${n} ${n === 1 ? 'memory' : 'memories'} → ${file}${C.reset}`) };
    } catch (e) { return { ok: false, out: sayErr(`Couldn’t export memories: ${e.message}`) }; }
  }

  if (sub === 'import') {
    const target = rest.join(' ').trim() || (useStdin ? '-' : '');
    if (!target) return { ok: false, out: sayErr('Usage: comedy memory import <file>') };
    let raw = '';
    try {
      if (target === '-') {
        raw = await new Promise((resolve) => {
          let buf = '';
          process.stdin.setEncoding('utf8');
          process.stdin.on('data', (c) => { buf += c; });
          process.stdin.on('end', () => resolve(buf));
          process.stdin.resume();
        });
      } else {
        raw = fs.readFileSync(path.resolve(baseDir, expandTilde(target)), 'utf8');
      }
      const r = await srv.importMemoriesText(raw);
      const msg = r.added || r.updated
        ? `Imported memories: ${r.added} new, ${r.updated} updated, ${r.skipped} skipped`
        : 'No new memories in that file';
      return { ok: true, out: say(msg, `${C.ok}${msg}${C.reset}`) };
    } catch (e) { return { ok: false, out: sayErr(`Couldn’t import memories: ${e.message}`) }; }
  }

  return { ok: false, out: sayErr('Usage: comedy memory [list | search <query> | add "<text>" | delete <id> | export [file] | import <file>]') };
}
// Shared automation management for `comedy schedule` / `comedy automations` and `/schedule` in chat.
async function cliManageAutomations(args, { yes = false, askConfirm = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
  const [rawSub = 'list', ...rest] = args;
  const sub = String(rawSub || 'list').toLowerCase();
  const list = srv.automationsView();
  const askOnce = async (q) => {
    if (askConfirm) return askConfirm(q);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ok = await askOn(rl)(q);
    rl.close();
    return ok;
  };
  const findAuto = (ref) => {
    const q = String(ref || '').trim();
    if (!q) return { hit: null, error: 'An automation id or name is required.' };
    const exactId = list.find((a) => a.id === q);
    if (exactId) return { hit: exactId };
    const exactName = list.filter((a) => String(a.name || '').toLowerCase() === q.toLowerCase());
    if (exactName.length === 1) return { hit: exactName[0] };
    const pref = list.filter((a) => String(a.id || '').startsWith(q));
    if (pref.length === 1) return { hit: pref[0] };
    if (pref.length > 1 || exactName.length > 1) return { hit: null, error: `More than one automation matches “${q}”: give its full id.` };
    return { hit: null, error: `No automation matching “${q}”` };
  };

  if (sub === 'list' || sub === 'ls') {
    if (!list.length) return { ok: true, out: say('No scheduled automations yet. Create one in the app (open with: comedy serve).') };
    const lines = ['Scheduled automations:'];
    for (const a of list) {
      const on = a.enabled !== false;
      const sched = a.every === 'cron' ? `cron "${a.cron || ''}"` : a.every === 'daily' ? `daily at ${a.time || '09:00'}` : a.every === 'once' ? `once at ${a.at || '?'}` : `every ${Number(a.every) || 60}m`;
      let nextText = 'paused';
      if (on) {
        if (a.cronError) nextText = `invalid cron (${a.cronError})`;
        else nextText = a.nextRun ? new Date(a.nextRun).toLocaleString() : 'finished';
      }
      const last = a.running ? ' · running' : a.lastResult?.status ? ` · last: ${a.lastResult.status}` : '';
      const label = a.name || String(a.prompt || '').replace(/\s+/g, ' ').slice(0, 50) || a.id;
      lines.push(`  - ${label} [${on ? 'on' : 'paused'}] · ${sched} · next: ${nextText}${last} (id: ${a.id})`);
    }
    lines.push('Manage: on|off|run|delete <id> (or create/edit in the app with: comedy serve).');
    return { ok: true, out: say(lines.join('\n')) };
  }

  if (sub === 'on' || sub === 'enable' || sub === 'resume' || sub === 'off' || sub === 'disable' || sub === 'pause') {
    const ref = rest.join(' ').trim();
    const { hit, error } = findAuto(ref);
    if (!hit) return { ok: false, out: sayErr(error) };
    const enabled = sub === 'on' || sub === 'enable' || sub === 'resume';
    await srv.setAutomationEnabled(hit.id, enabled);
    return { ok: true, out: say(`Automation “${hit.name || hit.id}” is ${enabled ? 'on' : 'off'}.`, `${C.ok}Automation “${hit.name || hit.id}” is ${enabled ? 'on' : 'off'}.${C.reset}`) };
  }

  if (sub === 'run') {
    const ref = rest.join(' ').trim();
    const { hit, error } = findAuto(ref);
    if (!hit) return { ok: false, out: sayErr(error) };
    console.log(`${C.dim}Running automation “${hit.name || hit.id}”…${C.reset}`);
    const r = await srv.runAutomationNow(hit.id, { wait: true });
    if (!r.ok) return { ok: false, out: sayErr(`Automation “${hit.name || hit.id}” failed: ${r.error || 'unknown error'}`) };
    const chatPart = r.result?.sessionId ? ` (chat ${r.result.sessionId})` : '';
    const sumPart = r.result?.summary ? `\n  ${r.result.summary}` : '';
    return { ok: true, out: say(`Automation “${hit.name || hit.id}” finished${chatPart}.${sumPart}`, `${C.ok}Automation “${hit.name || hit.id}” finished${chatPart}.${C.reset}${sumPart}`) };
  }

  if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
    const ref = rest.join(' ').trim();
    const { hit, error } = findAuto(ref);
    if (!hit) return { ok: false, out: sayErr(error) };
    const ok = yes || await askOnce(`Delete automation “${hit.name || hit.id}”? It won’t run anymore. The chats from its earlier runs stay. (y/N): `);
    if (!ok) return { ok: true, out: say('Cancelled') };
    await srv.deleteAutomation(hit.id);
    return { ok: true, out: say(`Deleted automation “${hit.name || hit.id}”`, `${C.ok}Deleted automation “${hit.name || hit.id}”${C.reset}`) };
  }

  return { ok: false, out: sayErr('Usage: comedy schedule [list | on <id> | off <id> | run <id> | delete <id>]') };
}
// /rewind and comedy rewind: three modes matching the app (public/app.js openRewind):
//   --both (Code and Chat, default when files changed), --code (Code Only), --chat (Chat Only, default when no files
//   changed). File restores use lib/checkpoints.js (keeping the pre-rewind state as "Before an earlier rewind");
//   chat rewinds branch via public/sessiontree.js branchFrom so earlier messages stay reachable in /tree.
async function cliRewind(sessionId, askText, askYes, { arg = '', surface = 'terminal', canAskConfirm = true, session = null, onChatRewound = null, onSessionChanged = null } = {}) {
  const isIde = surface === 'ide';
  const out = [];
  const log = (plain, styled = null) => {
    out.push(plain);
    if (!isIde) console.log(styled ?? plain);
  };
  const list = await srv.listCheckpoints(sessionId);
  const s = session || await srv.readSession(sessionId);
  const active = s ? pathTo(s) : [];
  const order = new Map(active.map((m, i) => [m.id, i]));
  const turnCps = list.filter((c) => c.kind !== 'rewind');
  const undos = list.filter((c) => c.kind === 'rewind').slice().reverse();
  const shortWords = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60) || '(attachments only)';

  // Build entries the same way openRewind does: user messages newest first, any orphan turn checkpoints, then earlier undos.
  const entries = [];
  const userRows = active.map((m, i) => ({ m, i })).filter(({ m }) => m.role === 'user' && !m.hidden).reverse();
  for (const { m, i } of userRows) {
    const ownFiles = turnCps.filter((c) => c.turn === m.id).flatMap((c) => c.files || []);
    const startCp = turnCps.find((c) => (order.get(c.turn) ?? -1) >= i) || null;
    const text = shortWords(m.content);
    entries.push({ kind: 'message', msg: m, at: m.ts || startCp?.at || s?.updated || Date.now(), label: `“${text}”`, shortLabel: text, ownFiles, cp: startCp, hasCode: !!startCp });
  }
  for (const cp of turnCps.slice().reverse()) {
    if (order.has(cp.turn)) continue;
    const m = s?.messages?.find((x) => x.id === cp.turn);
    const text = m ? shortWords(m.content) : 'A message';
    entries.push({ kind: 'checkpoint', msg: null, at: cp.at, label: m ? `“${text}”` : 'A message', shortLabel: text, ownFiles: cp.files || [], cp, hasCode: true });
  }
  for (const cp of undos) {
    entries.push({ kind: 'undo', msg: null, at: cp.at, label: 'Before an earlier rewind', shortLabel: 'Before an earlier rewind', ownFiles: cp.files || [], cp, hasCode: true });
  }
  if (!entries.length) { log('No file changes to undo in this chat.'); return out.join('\n'); }

  // Parse flags: --force, --both / --code-and-chat, --code / --code-only, --chat / --chat-only.
  const tokens = String(arg || '').trim().split(/\s+/).filter(Boolean);
  let forceFlag = false;
  const modeFlags = new Set();
  const rest = [];
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === '--force') { forceFlag = true; continue; }
    if (low === '--both' || low === '--code-and-chat') { modeFlags.add('both'); continue; }
    if (low === '--code' || low === '--code-only') { modeFlags.add('code'); continue; }
    if (low === '--chat' || low === '--chat-only') { modeFlags.add('chat'); continue; }
    rest.push(tok);
  }
  if (modeFlags.size > 1) {
    log('Choose one mode: --both, --code or --chat.');
    return out.join('\n');
  }
  const modeFlag = [...modeFlags][0] || '';
  const numArg = rest.join(' ').trim();
  let n = /^\d+$/.test(numArg) ? Number(numArg) : NaN;
  if (numArg && !Number.isInteger(n)) {
    log(`No checkpoint “${numArg}” (/rewind lists them)`);
    return out.join('\n');
  }
  const pickedInteractively = !Number.isInteger(n);
  if (pickedInteractively) {
    entries.forEach((e, i) => {
      const files = e.ownFiles.length
        ? `${e.ownFiles.length} file${e.ownFiles.length === 1 ? '' : 's'}: ${e.ownFiles.slice(0, 3).map((f) => path.basename(f.path)).join(', ')}${e.ownFiles.length > 3 ? ', …' : ''}`
        : e.hasCode ? 'file changes in later turns' : 'no file changes';
      log(
        `  ${i + 1}. ${e.label} · ${cliAgo(e.at)} · ${files}`,
        `  ${i + 1}. ${e.label} ${C.dim}· ${cliAgo(e.at)} · ${files}${C.reset}`,
      );
    });
    if (isIde || !askText) {
      log('Type /rewind <number> [--both|--code|--chat] (for example /rewind 1) to rewind.');
      return out.join('\n');
    }
    n = parseInt(await askText('Rewind to which point? (number, Enter to cancel) '), 10);
  }
  const entry = entries[n - 1];
  if (!entry) {
    if (numArg) log(`No checkpoint #${numArg} (/rewind lists them)`);
    return out.join('\n');
  }

  // Decide mode: explicit flag, interactive choice (when a message has file changes), or the app's default (Code and Chat if files changed, else Chat Only).
  let mode = modeFlag;
  if (!mode) {
    if (entry.kind !== 'message') mode = 'code';
    else if (!entry.hasCode) mode = 'chat';
    else if (pickedInteractively && !isIde && askText) {
      const pick = String(await askText('How to rewind? [1] Code and Chat (default) / [2] Code Only / [3] Chat Only: ') || '').trim().toLowerCase();
      if (!pick || /^(1|both|code\s*(and|&)\s*chat)$/.test(pick)) mode = 'both';
      else if (/^(2|code(\s*only)?)$/.test(pick)) mode = 'code';
      else if (/^(3|chat(\s*only)?)$/.test(pick)) mode = 'chat';
      else { log('Rewind cancelled'); return out.join('\n'); }
    } else {
      mode = 'both';
    }
  }
  if ((mode === 'code' || mode === 'both') && !entry.hasCode) {
    log(`No file changes to undo from that message on (use /rewind ${n} --chat for Chat Only).`);
    return out.join('\n');
  }
  if ((mode === 'chat' || mode === 'both') && entry.kind !== 'message') {
    log(`That entry only has file changes (use /rewind ${n} --code).`);
    return out.join('\n');
  }

  const rewindChatHistory = async () => {
    if (!s || !entry.msg) return;
    branchFrom(s, entry.msg.id, null, { idGen: cliId });
    if (onChatRewound) await onChatRewound();
    else await srv.writeSession(s);
    log(`Rewound chat to before “${entry.shortLabel}” (earlier branch kept in /tree).`);
  };

  if (mode === 'chat') {
    const askMsg = `Rewind chat to before “${entry.shortLabel}”? Earlier messages stay in /tree; files aren’t changed. (y/N): `;
    if (!isIde) {
      if (!(await askYes(askMsg))) return out.join('\n');
    } else if (canAskConfirm && askYes) {
      const ok = await askYes(askMsg, null, {
        tool: 'rewind',
        input: { turn: entry.msg.id, checkpoint: n, mode: 'chat' },
        reason: `Rewind chat to before “${entry.shortLabel}”? Earlier messages stay in /tree; files aren’t changed.`,
        eachTime: true,
      });
      if (!ok) { log('Rewind cancelled'); return out.join('\n'); }
    }
    await rewindChatHistory();
    return out.join('\n');
  }

  const cp = entry.cp;
  const plan = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, dryRun: true });
  const planLines = [];
  for (const x of plan.items) {
    const act = x.action === 'delete' ? 'delete ' : x.action === 'restore' ? 'restore' : 'skip (too big to have been copied)';
    const plain = `  ${act} ${x.path}${x.changedSince ? ' (changed since)' : ''}`;
    planLines.push(plain);
    log(plain, `  ${act} ${x.path}${x.changedSince ? ` ${C.warn}(changed since)${C.reset}` : ''}`);
  }
  const filesWord = plan.items.length === 1 ? 'this file' : `these ${plan.items.length} files`;
  const askMsg = mode === 'both'
    ? `Put ${filesWord} back and rewind chat to before “${entry.shortLabel}”? (y/N): `
    : `Put ${filesWord} back? (y/N): `;
  if (!isIde) {
    if (!(await askYes(askMsg))) return out.join('\n');
  } else if (canAskConfirm && askYes) {
    const ok = await askYes(askMsg, null, {
      tool: 'rewind',
      input: { turn: cp.turn, checkpoint: n, mode, files: plan.items.map((x) => x.path) },
      reason: `${mode === 'both' ? `Put ${filesWord} back and rewind chat to before “${entry.shortLabel}”?` : `Put ${filesWord} back?`}\n${planLines.join('\n')}`,
      eachTime: true,
    });
    if (!ok) { log('Rewind cancelled'); return out.join('\n'); }
  }
  let r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: forceFlag });
  if (!r.done && r.conflicts?.length) {
    const conflictMsg = `${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI’s last change (by you or a command). Overwrite anyway? (y/N): `;
    if (!isIde) {
      if (!(await askYes(conflictMsg))) return out.join('\n');
      r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: true });
    } else if (canAskConfirm && askYes) {
      const ok = await askYes(conflictMsg, null, {
        tool: 'rewind',
        input: { turn: cp.turn, checkpoint: n, mode, force: true, conflicts: r.conflicts },
        reason: `${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI's last change (${r.conflicts.map((f) => path.basename(f)).join(', ')}). Overwrite anyway?`,
        eachTime: true,
      });
      if (!ok) { log('Rewind cancelled: files were changed since.'); return out.join('\n'); }
      r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: true });
    } else {
      log(`${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI’s last change (${r.conflicts.map((f) => path.basename(f)).join(', ')}). Run /rewind ${n} ${mode === 'code' ? '--code ' : ''}--force to overwrite them.`);
      return out.join('\n');
    }
  }
  if (s && Array.isArray(s.fileChanges) && r.restored?.length && entry.kind !== 'undo') {
    const normF = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
    const gone = new Set(r.restored.map(normF));
    s.fileChanges = s.fileChanges.filter((c) => !gone.has(normF(c.path)));
    if (onSessionChanged) await onSessionChanged();
    else await srv.writeSession(s);
  }
  log(`Put back ${r.restored.length} file${r.restored.length === 1 ? '' : 's'}${r.failed.length ? `; ${r.failed.length} couldn’t be: ${r.failed.map((f) => `${path.basename(f.path)} (${f.why})`).join(', ')}` : ''}. (/rewind again shows “Before an earlier rewind”, to undo this.)`);
  if (mode === 'both') await rewindChatHistory();
  return out.join('\n');
}

// !command in the terminal: the same guards as run_command (permission rules, denylist, Sandbox, Download Guard),
// then the command itself with structured output. No model call. Returns { stdout, stderr, code, ms } or null.
async function cliShellEscape(command, { workspace, perm, sessionId, askFn, signal }) {
  if (!workspace) { console.log(`${C.bad}Not run:${C.reset} no working folder: open a project first.`); return null; }
  const args = { command };
  const lim = srv.toolLimits('run_command', args, workspace, { preset: perm });
  if (lim?.refuse) { console.log(`${C.bad}Not run:${C.reset} ${lim.refuse}`); return null; }
  const decision = srv.serverApproval('run_command', args, workspace, { preset: perm, hook: '', mode: 'agent' });
  if (decision === 'deny') { console.log(`${C.bad}Not run:${C.reset} ${DONTASK_DENIED}`); return null; }
  if (lim?.ask || decision === 'ask' || decision === 'check') { // 'check' (Auto) asks the user here: a shell escape never calls a model
    const why = lim?.ask || (srv.isDownloadCommand(command, workspace) ? 'Download detected. Explicit user confirmation is required before downloading anything.' : 'This command needs your OK under the current permission preset.');
    if (!(await askFn(`${why} Run it? (y/N): `))) { console.log('Not run'); return null; }
    srv.approvals.issue({ sessionId, tool: 'run_command', args, decision: 'once', by: 'cli' });
  }
  try { return await srv.tools.run_command(args, workspace, { sessionId, preset: perm, structured: true, signal }); }
  catch (e) { console.log(`${C.bad}Not run:${C.reset} ${e.message}`); return null; }
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
