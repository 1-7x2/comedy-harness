// Comedy Harness: the local server.
// Zero dependencies: only Node.js built-ins. Serves the UI, stores conversations
// as plain JSON files, proxies model APIs (DeepSeek + Ollama) and runs agent tools.

import http from 'node:http';
import { Readable, Writable } from 'node:stream';
import https from 'node:https';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recentWith } from './lib/recentmodels.js';
import { studioTools, imageFile, outputDir } from './lib/studio.js';
import { hearingRoutes } from './lib/hearing.js';
import { videoToolRoutes } from './lib/videotools.js';
import { fileAndDataTools } from './lib/tools/index.js'; // move_file, edit_document, create_pdf, http_request…
import { createAppTools } from './lib/tools/apptools.js'; // app_help, manage_chats, change_setting, remind_me, system_info
import { osNotify } from './lib/osnotify.js';
import { chatOf, dropSecrets, fillSecrets, hideSecrets, secretEnv, secretEnvWsl } from './lib/chatsecrets.js'; // what the user typed for ask_secret
import { ffmpegMegabytes, findFfmpeg } from './lib/media/ffmpeg.js';
import { fromOutside, harmlessRequest } from './public/filetools.js';
import { sweepOldCopies, BACKUPS_FOLDER } from './lib/oldcopies.js';
import { createRunning } from './lib/runningjobs.js';
import { outputRoot, scratchRoot, scratchDir, sweepScratch, ensureWorkFolders, SHOTS_FOLDER, tidyWorkFolders, moveOldScratch, WORK_FOLDERS } from './lib/workfolders.js';
import { withFileLocks, canonicalPath } from './lib/filelock.js';
import { eventBus, publish as publishEvent } from './lib/runtime/event-bus.js';
import { createStreamStore, isStreamId } from './lib/runtime/streams.js';
import { createToolRuns, isRunId } from './lib/runtime/toolruns.js';
import { createSleeper, sleepOnlySeconds, sleepPointer } from './lib/sleeper.js';
import { stopServer } from './lib/serverstop.js';
import { createCiWaiter } from './lib/ciwait.js';
import { createSessionRunner } from './lib/runtime/session-runner.js';
import { createRuntimeRoutes } from './lib/routes/runtime.js';
import { createPhoneBridge } from './lib/phone.js';
import { watchWorkspace, watcherStatus, stopAllWatchers } from './lib/watcher.js';
import { configureSnapshots, gitAvailable, recordTurnSnapshot, turnChanges, listSessionSnapshots, saveSnapshotRecord } from './lib/snapshots.js';
import { configureGitflow, currentBranchSync, pushedSync } from './lib/gitflow.js';
import { configureTestgate } from './lib/testgate.js';
import { rgPath, createWorkCheck } from './lib/workcheck.js';
import { visionTools, seeImages, pickColors, canReadText } from './lib/vision/index.js';
import { reaCatalog, reaCall, reaStatus, stopRea, stopReaFor, REA_RISKY, findRea } from './lib/rea.js';
import { forgetFailure } from './lib/mcpservers.js';
import { createOAuth } from './lib/mcpoauth.js';
import { configureMcp, mcpServers as listMcpServers, mcpTools, mcpConnect, mcpCall, mcpLookup, stopMcp, slugOf, setSessionMcpServers } from './lib/mcpservers.js';
import { sumInSearch, sumInSearchText } from './public/calc.js';
import { resultsText, sameSearchText, searchList, searchesText } from './public/searchwords.js';
import { fitsIn, isNarrow, narrowOf, narrowWords } from './public/searchnarrow.js';
import { withSites } from './lib/searchsources.js';
import { setNumberLang } from './public/numbers.js';
import { obsidianTools, useRea } from './lib/obsidian.js';
import { createNoteEdit } from './lib/noteedit.js';
import { shipState, detectApp } from './lib/ship.js';
import { projectDocs, folderDocsHint } from './lib/projectdocs.js';
import { planEdit } from './lib/edit.js';
import { decodeText } from './lib/textfile.js'; // text files in the format they are saved in
import { notText } from './lib/filekind.js';
import { asText, clipEnds, createOutput, textDecoder } from './lib/cmdoutput.js'; // what commands print, the end of it too
import { observe, observedInfo, createdHere, markCreated, freshness, changeProblem, commandProblem, folderRules, configureGuard, dropGuard } from './lib/guard.js';
import { psCommand, toPowerShell, commandAdvice, suggestPaths, pcTools, pcToolsNow, onPath } from './lib/shellfix.js';
import { answered } from './lib/ask.js';
import { crashDumps, logLine as writeLog, redactKeys, watchCrashes } from './lib/crashlog.js';
import { unifiedDiff } from './lib/diff.js';
import { createCdpBrowser } from './lib/cdpbrowser.js';
import { createEngineKeeper } from './lib/enginestop.js';
import { formatWebResults, formatImageResults } from './lib/browsersearch.js';
import { aboutIt } from './lib/webimages.js';
import { ollamaLimits as readOllamaLimits, windowWhy } from './lib/ollamactx.js';
import { PROVIDER_MAP, PROVIDERS } from './public/providers.js';
import { createPhoneModels } from './lib/phonemodels.js'; // Comedy Chat's phones use this PC's models
import { createPcLink, createPcLinkRoutes } from './lib/pclink.js'; // … and the phone's side of it
import { detectLocalEngines, probeEngine, configuredLocalTargets, isLocalEngineId, isLocalProvider, isLoopbackUrl, loadLocalModel, unloadLocalModel } from './lib/localengines.js';
import { serverTimingsFromTail } from './lib/servertimings.js';
import { startSavedServers, startServer, startStatus, clearStartStatus, cleanStart, findStart, watchStarts, launch as launchServer, listening, startLine, strataCli, strataProfiles } from './lib/serverstart.js';
import { nameEngines } from './lib/serverapps.js';
import { createCatalogStore } from './lib/modelcatalog.js';
import { createProviderOAuth, normalizeOAuthConfig } from './lib/provideroauth.js';
import { keepRelevant, recallChats, relevance } from './public/textrules.js';
import { SEARCH_UA, createWebSearch } from './lib/websearch.js';
import { readable } from './lib/localsearch.js';
import { WEB_RESULTS, normalizeWebResults } from './public/searchlimits.js';
import { openAddress, pageText } from './lib/webread.js'; // what an address answers: web_fetch and http_request
import { createBrowserEngine } from './lib/browserengine.js';
import { lspStatus, ensureServers, stopLsp, systemNode } from './lib/lsp.js';
import { createCodeRunner } from './lib/coderun.js';
import { createPhoneCodeRunner } from './lib/coderunphone.js'; // the same where no Node is: Comedy Chat
import { createPrivacy } from './lib/codemode.js';
import { createTerms, stopPtyHost } from './lib/terms.js';
import * as gitx from './lib/git.js';
import { hostLabel, filesDiff } from './lib/projectpanel.js';
import { createGitHub, probeGhCli, clearGhCache, ghGitEnv, ghSetupRequiredError } from './lib/github.js';
import { startGhLogin, stopGhLogin, ghLoginStatus } from './lib/ghlogin.js';
import { readStamp, appVersion, compareVersions } from './lib/selfupdate.js';
import { createNetWatch } from './lib/netcheck.js';
import { createStartupChecks } from './lib/startup.js';
import { createUserBrowser, setupBridge, writeBridgePort } from './lib/userbrowser.js';
import { allBrowsers } from './lib/extensionspage.js';
import { revealExisting } from './lib/reveal.js';
import { farFolder, folderThere, isRemote, parseRemote, remoteInside, REMOTE_TOOLS, toRemoteUrl, defaultSshPool } from './lib/remote.js';
import { isWsl, parseWsl, toWslUrl, wslInside, WSL_TOOLS, listWslDistros, startedDirectly } from './lib/wsl.js';
import { isDocker, parseDocker, toDockerUrl, dockerInside, DOCKER_TOOLS } from './lib/docker.js';
import { normalizeEnvironment, discoverEnvironments, testEnvironment, environmentProcessEnv, runSetupScript, findEnvironmentForWorkspace } from './lib/environments.js';
import { createPrWatcher } from './lib/prwatch.js';
import { createPreviewManager, saveLaunchConfig, VIEWPORT_PRESETS } from './lib/previewmcp.js';
import { listWindows, runDoctor } from './lib/desktoptools.js';
import { screenCaptureWhere } from './lib/computer/look.js';
import { builtinTools } from './lib/builtintools.js';
import { commandEnv, sandboxStatus, cleanupSandboxGrants } from './lib/sandbox.js';
import { matchRule, parseRules } from './public/permrules.js';
import { discoverRules, rulesPromptText, MANAGED_DIR, scopedRulesFor } from './lib/rules.js';
import { parseSkill } from './lib/skills.js';
import { createGuides } from './lib/guides.js';
import { createPlugins, sourceKind, bundleServer, readBundle, fillPluginVars } from './lib/plugins.js';
import { configureDrafts, dropDraft as dropDraftFile } from './lib/drafts.js';
import { createRewindWorld } from './lib/rewindworld.js';
import { configureDocs } from './lib/searchdocs.js';
import { configureCheckpoints, beforeChange, afterChange, createdFolder, movedAway, listCheckpoints, restore as restoreCheckpoint, recordShellChanges } from './lib/checkpoints.js';
import { mediaTools } from './lib/media/index.js';
import { listHooks, runHooks as runHookList, HOOK_EVENTS } from './lib/hooks.js';
import { rtkStatus, rtkRewrite } from './lib/rtk.js';
import { findCodegraph, codegraphIndexRoot, codegraphStatus } from './lib/codegraph.js';
import { seal, sealCached, unseal, isSealed, secretSlots, slotFor, sealingAvailable, keyringStatus, warnIfPlaintext, hardenProcess } from './lib/secrets.js';
import { applyNoDump, noDumpStatus } from './lib/nodump.js';
import { discoverAgents } from './lib/agents.js';
import { createHelperWorktree, finishHelperWorktree, removeWorktree } from './lib/worktrees.js';
import { TOOL_ALIASES } from './public/toolrepair.js';
import { limitMinutes } from './public/schedule.js';
import { approvalDecision, approvalKey, DONTASK_DENIED, READ_TOOLS } from './public/approval.js';
import { createApprovals } from './lib/approvals.js';
import { startBg } from './lib/bgagents.js';
import { llmComplete, parseModelRef } from './lib/llm.js';
import { spawnNodeScript, runCliScript } from './lib/nodeproc.js';
import { STUDIO_TOOLS } from './public/studio.js';
import { NOTE_TOOLS } from './public/notes.js';
import { sanitizeSession } from './lib/sanitize.js';
import { exportHtml, exportMarkdown } from './lib/exporthtml.js';
import { discoverModes, modeToolProblem } from './lib/modes.js';
import { createExtensionManager } from './lib/extensions.js';
import { createOwnTools } from './lib/ownstore.js'; // tools the AIs made
import { createBenchmark, modelClock, pageClock } from './lib/benchmark.js';
import { benchCommands, benchModels } from './public/benchtool.js';
import { isOwn } from './public/owntools.js';
import { createSdkApi } from './lib/sdkapi.js';
import { createNetProxyPool, hostMatchesAllowlist } from './lib/netproxy.js';
import { configureTrust } from './lib/trust.js';
import { createSidecarManager } from './lib/sidecars.js';
import { createWebhookServer } from './lib/webhooks.js';
import { createChannelRegistry } from './lib/channels.js';
import { createForgeManager, clearGlabCache } from './lib/forge.js';
import { createExtRoutes } from './lib/extroutes.js';
import { createMemoryStore, migrateMemoryStore, createMemoryConsolidator } from './lib/memorystore.js';
import { createTelemetryStore, traceFetch, flushTraceRecorders } from './lib/telemetry.js';
import { createRetentionManager, DEFAULT_RETENTION_DAYS } from './lib/retention.js';
import { createObsRoutes } from './lib/obsroutes.js';
import { setToolsHome, codeToolsStatus, ensureCodeTools, codeToolsUpdatePlan, useReaPath } from './lib/codetools.js';
import { offerOwnNode } from './lib/toolhome.js';
import { createSetup, readRecord as setupRecord } from './lib/setup/index.js';
import { ensurePlainCopy, plainCli, writeCommands } from './lib/setup/commands.js';
import { createSettingsKeeper } from './lib/settingskeeper.js';
import { mcpUpdateKind, downloadsToUpdate, globalPackageOf } from './lib/mcpupdate.js';
import { initDownloads, watchStalls, withDownload, watchOllamaPull } from './lib/downloads.js';
import { createSelfUpdates } from './lib/selfupdates.js';
import { createIdeAgents } from './lib/ideagents.js';
import { createUpdateAll } from './lib/updateall.js';
import { createAutomationTimer } from './lib/automationtimer.js';
import { createSandboxing } from './lib/sandboxing.js';
import { createModelMenu } from './lib/modelmenu.js';
import { inspectArtifactQuick } from './lib/artifactlook.js';
import { createPreviewSites } from './lib/previewsites.js';
import { pathTo } from './public/sessiontree.js';
import { createChatStore } from './lib/chatstore.js';
import { createMemories } from './lib/memories.js';
import { createMemoryHistory, createMemoryKeeper } from './lib/memoryhistory.js';
import { createProjectMemory } from './lib/projectmemory.js';
import { createChatLearner } from './lib/learnmemory.js';
import { createMemoryCenter } from './lib/memorycenter.js';
import { MEMORY_SYSTEMS, memoryOn, normalizeSaved, splitMemories } from './public/memorykinds.js';
import { PERSONALIZATION, normalizePersonalization } from './public/personalization.js';
import { createOllamaCalls } from './lib/ollamacalls.js';
import { createOpenIde } from './lib/openide.js';
import { createFolderWindow } from './lib/folderwindow.js';
import { createMcpConfig } from './lib/mcpconfig.js';
import { createProviderCalls } from './lib/providercalls.js';
import { createDownloadCheck } from './lib/downloadcheck.js';
import { createPathGuard, hiddenName } from './lib/pathguard.js';
import { createInsights } from './lib/insights.js';
import { createShotStore } from './lib/shotstore.js';
import { createTasks } from './lib/tasks.js';
import { createTaskStore } from './lib/taskstore.js';
import { createWorkFileTools } from './lib/tools/workfiles.js';
import { createFindingTools } from './lib/tools/finding.js';
import { createRunningTools } from './lib/tools/running.js';
import { createMakingTools } from './lib/tools/making.js';
import { createAroundTools } from './lib/aroundtools.js';
import { createBranchGates } from './lib/branchgates.js';
import { createAccessRules } from './lib/accessrules.js';
import { createCodeTools } from './lib/codecalls.js';
import { createFarFolders } from './lib/farfolders.js';
import { createImageAsk } from './lib/dockerimages.js';
import { createKeeper, HEADER as PHOTOS } from './public/photosonce.js';
import { createPageFiles } from './lib/pagefiles.js';
import { createNamedFiles } from './lib/namedfiles.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// the page's own files and what a page may load: lib/pagefiles.js
const { serveStatic } = createPageFiles({ ROOT, send });
const DATA = process.env.COMEDY_DATA || path.join(ROOT, 'data');
setToolsHome(DATA); // Comedy Harness's own copies of the code-intelligence programs (lib/toolhome.js)
offerOwnNode(); // its own Node.js, npm and npx for what it starts, on a PC that has none
useReaPath(() => settings?.reaPath || '');
const SESSIONS = path.join(DATA, 'sessions');
const scratchDirFor = (id) => scratchDir(DATA, id); // a chat's scratchpad (lib/workfolders.js)
// A picture or a database from the web, kept in the chat's scratchpad: the tools for those take a file.
async function keepWebFile(got, r, ctx) {
  if (!got.keep || r.cut || r.status >= 400) return '';
  const dir = path.join(scratchDirFor(ctx?.sessionId || 'cli'), 'downloads'); await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, got.name.replace(/[<>:"|?*\x00-\x1f]/g, '_').slice(-120)); await fsp.writeFile(file, r.buf);
  return `\nIt is saved for this chat as ${file}: give that as path.`;
}
const running = createRunning(path.join(DATA, 'running')); // which models run where right now (lib/runningjobs.js)
// sleep_timer (lib/sleeper.js): the model sleeps while a background task finishes; how long each command usually
// takes is remembered in <data>/waits.json, so the next first timer is about right.
const sleeper = createSleeper({ getTask: (id) => backgroundTasks.get(id), publish: publishEvent, dataDir: DATA });
// The folders in Documents\Comedy Harness are shared by every copy of the app on this PC. Only the app's own data
// folder (the desktop app's, or the project's data\ when started with npm start) makes, tidies and sweeps them: a test
// or a second copy started on a throwaway data folder (COMEDY_DATA set by hand) leaves them alone, unless it has its
// own Comedy Harness folder too (COMEDY_OUTPUT_DIR).
const sharedFoldersMine = () => !process.env.COMEDY_DATA || process.env.COMEDY_DATA_DEFAULT === '1' || !!process.env.COMEDY_OUTPUT_DIR;
const SETTINGS_FILE = path.join(DATA, 'settings.json');
// A first start of the app's own copy that had no setup (a portable zip, the .deb, from source): the page opens the
// setup guide once (public/setup.js). Never for a test's or a second copy's data folder.
const FIRST_RUN = !fs.existsSync(SETTINGS_FILE) && !fs.existsSync(path.join(DATA, 'setup.json')) && (process.env.COMEDY_DATA_DEFAULT === '1' || !process.env.COMEDY_DATA) && process.env.COMEDY_SETUP_FIRST !== '0';
let PORT = Number(process.env.COMEDY_PORT || 7777);
const HOST = '127.0.0.1';
// When embedded in the desktop app, a busy port means "pick another", not "exit".
const EMBEDDED = process.env.COMEDY_EMBEDDED === '1';
const APP_VERSION = appVersion(ROOT, { cache: path.join(DATA, 'version.json') }); // the number its build was stamped with (lib/selfupdate.js)
const EXPORT_FORMAT = 'comedy-harness-export';

fs.mkdirSync(SESSIONS, { recursive: true });

// The desktop app keeps chats in %APPDATA%, the browser version in data/ next to server.js.
// On desktop start, chats from the browser version's folder are merged in (missing ones copied,
// newer ones win), so chats made in either version show up in the app.
function mergeLegacySessions(dir) {
  const src = path.join(dir, 'sessions');
  if (!dir || path.resolve(src) === path.resolve(SESSIONS) || !fs.existsSync(src)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(src).filter((x) => /^[A-Za-z0-9_-]{1,80}\.json$/.test(x))) {
    try {
      const theirs = JSON.parse(fs.readFileSync(path.join(src, f), 'utf8'));
      const mineFile = path.join(SESSIONS, f);
      const mine = fs.existsSync(mineFile) ? JSON.parse(fs.readFileSync(mineFile, 'utf8')) : null;
      if (!Array.isArray(theirs.messages) || (mine && (mine.updated || 0) >= (theirs.updated || 0))) continue;
      fs.writeFileSync(`${mineFile}.tmp`, JSON.stringify(theirs)); fs.renameSync(`${mineFile}.tmp`, mineFile); n++;
    } catch { /* skip unreadable files */ }
  }
  return n;
}
if (process.env.COMEDY_LEGACY_DATA) {
  const n = mergeLegacySessions(process.env.COMEDY_LEGACY_DATA);
  if (n) console.log(`Merged ${n} chat(s) from ${process.env.COMEDY_LEGACY_DATA}`);
}

// ---------------------------------------------------------------- settings
// Saved prompts that ship with the app. New ones are added to existing installs once
// (tracked in seenSkills), so a skill the user deleted never comes back.
const BUILTIN_SKILLS = [
  { name: 'review', description: 'Review the project for bugs and risks', prompt: 'Review the code in the working folder. Look for bugs, risky patterns and missing error handling. Report the most important findings first, with file paths and line numbers. Do not change anything.' },
  { name: 'explain', description: 'Explain how this project works', prompt: 'Explore the working folder and explain what this project does, how it is organized, and how to run it. Keep it short and concrete.' },
  { name: 'tidy', description: 'Suggest a cleanup plan', prompt: 'Look through the working folder and propose a short cleanup plan: dead files, duplicated code, confusing names. List the changes you would make and wait for my go-ahead before editing.' },
  { name: 'fix', description: 'Find and fix a bug', prompt: 'Find the cause of the problem described below and fix it. Locate it first (read the relevant files, search for the error message), explain the root cause in one or two sentences, make the smallest correct change, then verify it by running the relevant command or tests if there are any. The problem:' },
  { name: 'test', description: 'Write and run tests', prompt: 'Find how this project runs its tests (package.json scripts, pytest, cargo test and so on). Add focused tests for the code named below, or for the most important untested code if nothing is named, following the existing test style. Run them and report what passed and what failed.' },
  { name: 'refactor', description: 'Clean up code without changing what it does', prompt: 'Refactor the code named below for readability: clearer names, smaller functions, less duplication. Do not change behavior. Explain each change in one line, and run the tests afterwards if the project has any.' },
  { name: 'commit', description: 'Write a commit message for my changes', prompt: 'Run git status and git diff (staged and unstaged) in the working folder. Write a clear commit message: a summary line under 72 characters, a blank line, then a few bullet points on what changed and why. Show me the message. Do not commit unless I ask.' },
  { name: 'docs', description: 'Write or update the README', prompt: 'Read the project and write or update its README.md: what it does, how to install and run it, how to configure it, and a short example. Keep it accurate to the code and do not invent features.' },
  { name: 'search', description: 'Research a topic on the web, with sources', prompt: 'Research the topic below on the web. Run several searches if needed, open the most useful pages, and give a concise answer with the key facts and links to the sources you used. Say clearly where sources disagree or where you could not confirm something. Topic:' },
  { name: 'summarize', description: 'Summarize text or an attachment', prompt: 'Summarize the text or attachment below in 5 bullet points, then give a one-sentence takeaway. Keep names, numbers and dates exact.' },
  { name: 'translate', description: 'Translate text, keeping the tone', prompt: 'Translate the text below. If a target language is named, use it; otherwise translate it into English. Keep the tone, slang and formatting, and add a short note for anything that does not translate cleanly. Text:' },
  { name: 'eli5', description: 'Explain it like I’m five', prompt: 'Explain the following in very simple words, as if to a five-year-old, with one everyday analogy. Then add a short "grown-up version" with the precise details:' },
  { name: 'brainstorm', description: 'Brainstorm ideas, from safe to wild', prompt: 'Brainstorm 10 varied ideas for the following, from safe to wild. Give each a one-line pitch, then pick your top two and say why:' },
  { name: 'roast', description: 'Roast my code (with love)', prompt: 'Roast the code named below (or the working folder if nothing is named) like a stand-up comedian: funny, but every joke has to point at a real problem. After the roast, list the actual fixes in order of importance. Be playful, never mean about the person who wrote it.' },
];
const ORIGINAL_SKILLS = ['review', 'explain', 'tidy']; // shipped before seenSkills existed

const DEFAULT_SETTINGS = {
  apiKeys: {},                   // provider id -> API key (never sent to the page, never in an export of chats; Export All takes keys along only when asked, locked with a password)
  providerUrls: {},              // provider id -> base URL override
  extraModels: {},               // provider id -> [model ids typed in by hand]
  searchKeys: {},                // optional web search API keys: { tavily, brave, exa, kagi, perplexity } (as apiKeys)
  openInEditor: '',              // the project panel's Open in: the editor picked last (lib/projectpanel.js)
  projectPanelHidden: [],        // the project panel's rows turned off (Choose What to Show)
  projectScripts: {},            // project folder (lower case on Windows/macOS) -> [{ id, name, command, icon, onWorktree }]
  searxngUrl: '',                // a SearXNG instance the user runs (base URL, JSON format); used first when set
  webSearch: true,               // the AI may search the web (tool, or automatic search for models without tools)
  webResults: WEB_RESULTS,       // how many web results an answer brings in: { min, max, custom } (public/searchlimits.js)
  browserSearch: 'duckduckgo',   // the Browser tab's search engine (public/searchengines.js): duckduckgo | google | bing | brave
  ollamaUrl: 'http://127.0.0.1:11434',
  defaultModel: null,            // { provider, name }: only a fallback now
  lastModel: null,               // { provider, name }: the model picked or sent with last; new chats start with it
  pinnedModels: [],              // [{ provider, name }]: kept at the top of the model menu with the pin, in the order they were pinned
  recentModels: [],              // [{ provider, name, at }]: the last few models that answered, newest first, and when (the model menu's "Recently Used")
  permissionPreset: 'reads',     // 'ask' | 'reads' | 'workspace' | 'sandbox' | 'all'
  permissions: {
    toolApproval: 'reads',       // 'ask' | 'reads' | 'workspace' | 'sandbox' | 'all' ('all' = Turbo)
    askBeforeDownload: true,     // ALWAYS confirm before downloading files/packages/models
    externalFiles: 'ask',        // 'ask' | 'allow' | 'deny'
    internetAccess: 'on',        // 'on' (all URLs) | 'allowlist' | 'off'
    allowlistCommands: ['git status', 'git diff', 'git log', 'node --version', 'npm test'],
    denylistCommands: ['rm -rf /', 'format'],
    allowlistDomains: ['localhost', '127.0.0.1', 'github.com', 'developer.mozilla.org'],
    rules: [],                   // permission rules, one line each: "deny read_file(**/.env)" (public/permrules.js)
    grants: {},
  },
  contextLength: 8192,           // Ollama num_ctx
  think: 'on',                   // 'off' | 'on' | 'low' | 'medium' | 'high'
  personalization: PERSONALIZATION, // how the AI writes and who the user is to it: tone, dials, nickname, pronouns… (public/personalization.js)
  instructions: '',              // Personalization's custom instructions, part of the system prompt
  theme: 'dark',                 // the app is dark only
  defaultWorkspace: '',          // none: new chats start in No project (the app's own folder was the old default)
  autoTitle: true,
  ghostSuggest: true,            // grey next-message suggestion after a reply (public/ghost.js); Tab takes it
  ghostSuggestLocal: false,      // ...also with local (Ollama) models: one more generation on the user's own GPU
  jokes: true,
  language: 'en',               // the app's language (Settings → General → Language, public/i18n.js); English by default
  groupBy: 'date',               // sidebar grouping: 'date' | 'folder'
  skills: BUILTIN_SKILLS,        // custom slash commands: { name, description, prompt }
  seenSkills: [],                // built-in skill names already offered to this install
  automations: [],               // scheduled prompts, run while the app is open
  automationWake: true,          // wake the PC (Windows scheduled task) for the next automation by default
  // The three kinds of memory (public/memorykinds.js), each with its own switch. Project Memory is files: <data>/project-memory.
  savedInfo: [],                 // Memory Summary, line by line: { id, text, created, updated?, muted?, by?: 'agent' | 'auto', section?, seen?, last?, chats? } (public/memorysummary.js)
  memSaved: true,
  memories: [],                  // From Chats, what was learned: { id, text, category, source, created, muted, chats? (the chats it came from) }
  memChats: true,
  memProject: true,
  memCheckIn: true,              // asks once how something in the summary went, when a new chat starts with a hello (public/memorysummary.js toAskAbout)
  memoryTidy: true,              // tidy memories once a day by themselves (merge duplicates, drop outdated ones)
  memoryConsolidation: true,     // idle-time Auto-Dream memory consolidation (lib/memorystore.js)
  otlpEndpoint: '',              // opt-in OTLP/HTTP JSON trace collector URL (lib/telemetry.js)
  retentionDays: DEFAULT_RETENTION_DAYS, // days before expired outputs/orphans/snapshots/screenshots are pruned (lib/retention.js)
  outputStyle: '',               // how answers are written: '' | concise | explanatory | learning
  fastModel: '',                 // the model /fast switches to ("provider:model")
  fallbackModels: '',            // models tried in turn when the chat's model is busy or down ("provider:model, …")
  virtualModels: {},             // user-configurable virtual router rules (lib/router.js, e.g. router:auto)
  apiCompact400k: true,          // API models compact at 400k tokens (public/context.js compactWindow); off: at 80% of their own window
  spendCapChat: 0,               // pause a chat's model calls past this many USD (0: off; public/spendcap.js)
  spendCapDaily: 0,              // pause every chat's model calls past this many USD today (0: off)
  spendWarnAt: 0.8,              // warn at this share of a spend cap
  modelPricing: {},              // "provider:model": { input: $ per 1M tokens, output: $ per 1M }, for cost figures providers don't report
  keybindings: {},               // keyboard shortcuts over the defaults: { action: "ctrl+shift+n" }, "" turns one off
  mcpSampling: true,             // MCP servers may ask the AI for an answer (sampling/createMessage)
  userBrowser: false,            // Settings → Your Browser… was set up (the Comedy Harness Bridge extension)
  osSandbox: false,              // Sandbox-preset commands also run in the operating system's sandbox (lib/sandbox.js)
  autoFormat: true,              // after a file change, the project's formatter runs on it (lib/formatter.js)
  editDiagnostics: true,         // after a file change, a language server adds its errors to the result (lib/lsp.js)
  codeToolsAuto: true,           // install the missing code-intelligence programs by themselves (lib/codetools.js)
  lspServers: {},                // more language servers, or settings for the built-in ones: { id: { command, args, extensions } }
  localEngines: [],              // more model servers on this PC: [{ name, url, id?, kind?, start?, autoStart? }] (loopback only; lib/localengines.js, lib/serverstart.js)
  localEngineScan: true,         // look for llama.cpp, LM Studio and vLLM on their usual ports (this PC only)
  modelsCatalogSync: true,       // context windows, prices and new models from models.dev once a day, asked by the page (lib/modelcatalog.js)
  providerOAuth: {},             // the user's own OAuth app per provider, for /login (lib/provideroauth.js); set through /api/provider-oauth/config
  oauthTokens: {},               // what those sign-ins gave (sealed; never sent to the page, never set through PUT)
  commandSecrets: 'pass',        // secrets in commands' environment outside the Sandbox preset: 'pass' | 'mask' | 'remove'
  codePrivacy: false,            // code mode: personal data in what run_code shows the AI becomes [EMAIL_1]-style tokens (lib/codemode.js)
  ideAutoConnect: true,          // keep Comedy Harness registered as an ACP agent in the IDEs on this PC (lib/ideconnect.js), checked when the desktop app starts
  loadingScreen: true,           // the screen that checks everything while the app opens (public/boot.js)
  updateCheck: true,             // look for a newer, fully green Comedy Harness release on GitHub (lib/selfupdate.js)
  midJobSend: 'step',            // a message sent while the AI works: 'step' it reads it after the step it is on, 'done' it waits until the reply is done (public/steering.js)
  aiBranches: true,              // the AI's work in a repo on its default branch goes on a new branch (lib/gitflow.js); rename_branch names it before a PR
  protectedFiles: [],            // more file patterns (besides lib/sandbox.js PROTECTED_DEFAULT) kept from the Sandbox preset
  desktop: {},                   // the desktop app: { tray, closeToTray, hotkey, openAtLogin, links, updateFeed } (electron/desktop.js)
  autoMemory: true,              // learn from chats by itself: after a message (public/app.js), and now and then from several chats (lib/learnmemory.js)
  showConfidence: true,          // confidence estimate under local-model answers
  phoneApprovals: false,        // Approve from your phone (lib/phone.js, roadmap Later 1): a page on this PC's Wi-Fi address, off by default
  phoneModels: false,           // Comedy Chat on a phone may use this PC's models (lib/phonemodels.js), off by default
  pcLink: null,                 // on a phone: the PC whose models it uses, { url, name, token } (lib/pclink.js); set through /api/pclink only
  phonePort: 7780,              // (the port of that page; the next free one is taken when it is busy)
  forkWake: true,               // a chat goes on by itself once when every chat its AI started has finished (public/forks.js wakeDecision, roadmap Step 6)
  videoFrames: true,             // hidden plugin: an attached video goes to the AI as its frames, 5 a second (public/plugins/videoframes.js)
  oldPicsOnRequest: true,        // pictures more than 6 user messages back go as a note; view_chat_image shows one again (public/lookback.js)
  notify: true,                  // desktop app: a Windows notification when a reply finishes or needs an OK in the background
  projects: [],                  // first-class Projects, in sidebar order: { id, name, path, startupCommand, checkoutMode, rules, permissions, vault, created, updated }
  environments: [],              // saved Environments: local, worktree, ssh, wsl, docker, devcontainer (lib/environments.js)
  defaultEnvironmentId: '',      // optional default environment id
  sshPersistent: true,           // keep one persistent multiplexed SSH JSON-RPC worker channel per host (falls back to per-call ssh)
  persistentTerminals: false,    // keep the Terms pane's shells and scrollback in a detached background host (lib/ptyhost.mjs) so they survive a server restart
  githubUseCli: true,            // use GitHub CLI (`gh`) by default for GitHub tools & `git push`/`pull` (optional: turn off to use PAT or plain Git)
  githubAutoFix: false,          // default auto-fix CI state for watched PRs
  githubAutoArchive: false,      // default auto-archive state when a watched PR merges/closes
  gitlabUseCli: true,            // use GitLab CLI (`glab`) when present, else REST with Settings token / env
  forges: [],                    // custom self-hosted forge hosts: [{ host, kind: 'github'|'gitlab'|'gitea', baseUrl }]
  webhooks: { enabled: false, host: '127.0.0.1', port: 7789, rules: [] }, // optional separate inbound webhook listener (off by default)
  obsidianVault: '',             // the Obsidian vault folder notes go to (a project can have its own: project.vault)
  customizations: {
    disabledSkills: [],
    customRules: [],             // { id, name, content, enabled, scope }
    mcpServers: [],              // MCP servers added here: { name, command (a command line) | url, env, headers, disabled, addedBy }
    mcpTrusted: [],              // project (.mcp.json) and Antigravity servers the user allowed (lib/mcpservers.js configKey)
    hooksTrusted: [],            // project hook files (.comedy/hooks.json) the user allowed, by path and content (lib/hooks.js)
    extensionsTrusted: [],       // project extensions (.comedy/extensions/*.mjs) the user allowed, by path and content hash (lib/extensions.js)
    disabledExtensions: [],      // extension names turned off
    sidecarsTrusted: [],         // approved sidecar.json manifests, by path and content hash (lib/sidecars.js)
    disabledSidecars: [],        // sidecar names turned off
  },
};

function normalizePathKey(p) {
  if (isRemote(p) || isWsl(p) || isDocker(p)) return String(p).trim().replace(/\/+$/, '').toLowerCase();
  return path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
}

function seedProjects(s) {
  const existing = Array.isArray(s.projects) ? [...s.projects] : [];
  const seen = new Set(existing.map((p) => normalizePathKey(p.path)));
  const addProj = (dirPath, name) => {
    if (!dirPath || !fs.existsSync(dirPath)) return;
    try { if (!fs.statSync(dirPath).isDirectory()) return; } catch { return; }
    const resolved = path.resolve(dirPath);
    const key = normalizePathKey(resolved);
    if (seen.has(key)) return;
    seen.add(key);
    existing.push({
      id: `proj_${crypto.randomBytes(4).toString('hex')}`,
      name: name || path.basename(resolved) || resolved,
      path: resolved,
      startupCommand: '',
      checkoutMode: 'local',
      rules: '',
      permissions: null,
      created: Date.now(),
      updated: Date.now(),
    });
  };
  // The app's own folder, and the folders beside it, only when running from source: in the installed app that is
  // resources\app.asar, an archive that only looks like a folder (nothing can be written there).
  const packaged = /\.asar([\\/]|$)/i.test(ROOT);
  if (!packaged) addProj(ROOT, 'Comedy Harness');
  try {
    for (const f of fs.readdirSync(SESSIONS).filter((x) => x.endsWith('.json'))) {
      try {
        const sess = JSON.parse(fs.readFileSync(path.join(SESSIONS, f), 'utf8'));
        if (sess?.workspace && fs.existsSync(sess.workspace)) addProj(sess.workspace);
      } catch { /* skip unreadable */ }
    }
  } catch { /* ignore */ }
  try {
    const parent = path.dirname(ROOT);
    if (!packaged && fs.existsSync(parent)) {
      for (const e of fs.readdirSync(parent, { withFileTypes: true }).slice(0, 12)) {
        if (!e.isDirectory() || e.name.startsWith('.')) continue;
        addProj(path.join(parent, e.name), e.name);
      }
    }
  } catch { /* ignore */ }
  return existing;
}

function normalizeInternet(v) {
  if (v === 'allowlist' || v === 'off') return v;
  if (v === 'deny') return 'off';
  return 'on'; // 'on', the old 'allow' / 'ask', or missing: all URLs
}
// given: settings from somewhere else (Import All), made right the same way; nothing is read or written then.
let settingsDamaged = false; // settings.json is there but isn't JSON (a comma too many, written by hand)
function loadSettings(given = null) {
  let saved = given;
  if (!given) {
    try { saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { // (none on the first run)
      settingsDamaged = fs.existsSync(SETTINGS_FILE);
      if (settingsDamaged) console.error(`${SETTINGS_FILE} can't be read (${e.message}), so the defaults are used. It is kept as settings-unreadable.json when something new is saved.`);
    }
  }
  // cloudAuth, cacheWarmer, geminiExplicitCache, mediaGen: removed features, dropped from old settings files.
  // userName: the greeting's name, which is the Nickname in Personalization now (below).
  const { airplane, userName: greeted, deepseekKey, deepseekBaseUrl, cloudAuth: _cloudAuth, cacheWarmer: _warmer, geminiExplicitCache: _gcache, mediaGen: _mediaGen, ...rest } = saved || {};
  const s = { ...DEFAULT_SETTINGS, ...rest };
  s.personalization = normalizePersonalization(s.personalization);
  // Never share the mutable defaults.
  s.apiKeys = { ...(s.apiKeys || {}) }; s.providerUrls = { ...(s.providerUrls || {}) }; s.extraModels = { ...(s.extraModels || {}) }; s.searchKeys = { ...(s.searchKeys || {}) }; s.modelPricing = { ...(s.modelPricing || {}) };
  s.providerOAuth = { ...(s.providerOAuth || {}) }; s.oauthTokens = { ...(s.oauthTokens || {}) };
  s.localEngines = Array.isArray(s.localEngines) ? s.localEngines.filter((e) => e && typeof e === 'object' && isLoopbackUrl(e.url)).map(cleanEngineEntry) : [];
  s.permissions = {
    ...DEFAULT_SETTINGS.permissions,
    ...(s.permissions || {}),
    allowlistCommands: [...(s.permissions?.allowlistCommands || DEFAULT_SETTINGS.permissions.allowlistCommands)],
    denylistCommands: [...(s.permissions?.denylistCommands || DEFAULT_SETTINGS.permissions.denylistCommands)],
    allowlistDomains: [...(s.permissions?.allowlistDomains || DEFAULT_SETTINGS.permissions.allowlistDomains)],
    rules: (Array.isArray(s.permissions?.rules) ? s.permissions.rules : []).map(String),
    grants: { ...(s.permissions?.grants || {}) },
  };
  // Older versions saved the internet policy as 'allow' / 'ask' / 'deny', which the app never understood
  // (nothing showed as selected, and 'deny' didn't actually turn the internet off).
  s.permissions.internetAccess = normalizeInternet(s.permissions.internetAccess);
  for (const proj of s.projects || []) if (proj?.permissions?.internetAccess) proj.permissions.internetAccess = normalizeInternet(proj.permissions.internetAccess);
  s.theme = 'dark';
  if (s.permissionPreset && !saved?.permissions?.toolApproval) s.permissions.toolApproval = s.permissionPreset;
  else s.permissionPreset = s.permissions.toolApproval || 'reads';
  s.customizations = {
    disabledSkills: [...(s.customizations?.disabledSkills || [])],
    customRules: [...(s.customizations?.customRules || [])],
    mcpServers: [...(s.customizations?.mcpServers || [])],
    mcpTrusted: [...(s.customizations?.mcpTrusted || [])],
    hooksTrusted: [...(s.customizations?.hooksTrusted || [])],
    extensionsTrusted: [...(s.customizations?.extensionsTrusted || [])],
    disabledExtensions: [...(s.customizations?.disabledExtensions || [])],
    sidecarsTrusted: [...(s.customizations?.sidecarsTrusted || [])],
    disabledSidecars: [...(s.customizations?.disabledSidecars || [])],
    rtk: { enabled: s.customizations?.rtk?.enabled !== false }, // RTK output compression is on unless turned off
  };
  s.forges = Array.isArray(s.forges) ? [...s.forges] : [];
  s.webhooks = {
    enabled: !!s.webhooks?.enabled,
    host: String(s.webhooks?.host || '127.0.0.1'),
    port: Number.isInteger(Number(s.webhooks?.port)) ? Number(s.webhooks.port) : 7789,
    rules: Array.isArray(s.webhooks?.rules) ? [...s.webhooks.rules] : [],
  };
  s.skills = [...(s.skills || [])];
  let changed = false;
  // 2026-12-25: "Your Name (for greeting)" is the Nickname. The name of the account on this PC, which stood there by itself,
  // is nothing anybody asked to be called.
  if (saved && 'userName' in saved) {
    let account = ''; try { account = os.userInfo().username; } catch { /* no account name */ }
    const name = String(greeted || '').trim();
    if (name && ![account, 'Friend'].includes(name) && !s.personalization.nickname) s.personalization = normalizePersonalization({ ...s.personalization, nickname: name });
    changed = true;
  }
  // 2026-12-07: these features from roadmap round 1 became on by default. Installs that saved them while they were
  // still off get them switched on once; newDefaultsOn marks that, so turning one off afterwards sticks.
  if (saved && !saved.newDefaultsOn) {
    for (const k of ['memoryConsolidation', 'autoFormat', 'modelsCatalogSync']) if (s[k] === false) s[k] = true;
    changed = true;
  }
  // 2026-12-23: and learning from chats, with the three kinds of memory.
  if (saved && Number(saved.newDefaultsOn || 0) < 2) { if (s.autoMemory === false) s.autoMemory = true; changed = true; }
  // One list of memories became three kinds: what the user had typed is Memory Summary now, word for word. A folder's own
  // become its project's notes once the server runs (moveProjectMemories). A copy of the list as it was stays.
  if (saved && !saved.memoryKinds) {
    const list = Array.isArray(s.memories) ? s.memories : [];
    if (list.length) { try { fs.mkdirSync(path.join(DATA, 'memory'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'memory', 'before-kinds.json'), JSON.stringify({ format: 'comedy-harness-memory', version: 1, exported: new Date().toISOString(), memories: list }, null, 2), { flag: 'wx' }); } catch { /* there already, or a full disk */ } }
    const parts = splitMemories(list, s.savedInfo); s.savedInfo = parts.savedInfo; s.memories = parts.memories; changed = true;
  } else s.savedInfo = normalizeSaved(s.savedInfo);
  s.memoryKinds = 1;
  // 2026-12-24: and Always Include, for what was learned before it started on. One the user turned off stays off.
  if (saved && Number(saved.newDefaultsOn || 0) < 3) {
    s.memories = (Array.isArray(s.memories) ? s.memories : []).map((m) => (m && typeof m === 'object' && m.core === undefined && !m.project ? { ...m, core: true } : m));
    changed = true;
  }
  s.newDefaultsOn = 3;
  // Suggest projects once (first run, or an install from before projects existed). After that an empty list is
  // the user's choice: removing every project must not bring them all back on the next launch.
  if (!s.projectsSeeded && (!Array.isArray(saved?.projects) || saved.projects.length === 0)) {
    s.projects = seedProjects(s);
    changed = true;
  } else {
    s.projects = Array.isArray(saved?.projects) ? [...saved.projects] : [];
  }
  if (!s.projectsSeeded) { s.projectsSeeded = true; changed = true; }
  for (const proj of s.projects) if (proj && 'color' in proj) { delete proj.color; changed = true; } // projects had a color accent once
  // Older versions had a single DeepSeek key.
  if (deepseekKey && !s.apiKeys.deepseek) { s.apiKeys.deepseek = deepseekKey; changed = true; }
  if (deepseekBaseUrl && deepseekBaseUrl.replace(/\/+$/, '') !== 'https://api.deepseek.com' && !s.providerUrls.deepseek) { s.providerUrls.deepseek = deepseekBaseUrl; changed = true; }
  if (saved && ('deepseekKey' in saved || 'deepseekBaseUrl' in saved)) changed = true;
  // Offer built-in skills this install hasn't seen yet.
  const seen = new Set(saved && !saved.seenSkills ? (saved.skills ? ORIGINAL_SKILLS : []) : s.seenSkills || []);
  for (const k of BUILTIN_SKILLS) {
    if (seen.has(k.name)) continue;
    seen.add(k.name);
    if (!s.skills.some((x) => x.name === k.name)) s.skills.push({ ...k });
    changed = true;
  }
  s.seenSkills = [...seen];
  if (changed && saved && !given) { try { atomicWriteSync(SETTINGS_FILE, JSON.stringify(s, null, 2)); } catch { /* saved on the next change */ } }
  return s;
}
let settings = loadSettings();
const unreadableKeys = new Map(); // path ("apiKeys/openai") -> the sealed value (below, at unsealSettings)
const settingsKeeper = createSettingsKeeper({ file: SETTINGS_FILE, getSettings: () => settings, normalize: (raw) => loadSettings(raw), unreadable: unreadableKeys, skip: ['memories', 'savedInfo', ...MEMORY_SYSTEMS.map((x) => x.key)] });
setNumberLang(settings.language); // (the terminal too: it runs on this module)
hardenProcess({ dataDir: DATA });
// Full core-dump protection (lib/nodump.js): compile a tiny C addon with the system compiler and load it. Async and
// not awaited: the server starts regardless, and a missing compiler only leaves the best-effort hardening above.
const noDumpApply = { applied: false, reason: '' };
applyNoDump({ dataDir: DATA }).then((r) => Object.assign(noDumpApply, r)).catch(() => {});
if (process.platform === 'win32') { try { cleanupSandboxGrants(DATA, { onlyDead: true }); } catch { /* ignore stale grant cleanup errors */ } }
const trustStore = configureTrust({ dataDir: DATA, getSettings: () => settings });
trustStore.migrate(settings);
const workspaceTrusted = (ws) => trustStore.isTrusted(ws, settings);
const getWorkspaceTrust = (ws) => trustStore.getState(ws, settings);
const setWorkspaceTrust = (ws, state, opts) => {
  const r = trustStore.setTrust(ws, state, opts);
  rulesCache?.clear?.();
  skillListCache?.clear?.();
  if (!r.trusted) stopMcp();
  return r;
};
const sandboxNetProxies = createNetProxyPool({ selfPort: PORT });
const memoryStore = createMemoryStore(DATA);
const memoryHistory = createMemoryHistory({ dataDir: DATA });
const memoryKeeper = createMemoryKeeper({ file: SETTINGS_FILE, getSettings: () => settings, history: memoryHistory });
const projectMemory = createProjectMemory({ dataDir: DATA, history: memoryHistory });
const telemetry = createTelemetryStore(DATA, { getOtlpEndpoint: () => settings?.otlpEndpoint || '', serviceVersion: APP_VERSION });
migrateMemoryStore(memoryStore, settings.memories || []).catch(() => {});

// Windows refuses to replace a file another program has open for a moment (antivirus, the search indexer, OneDrive,
// a backup tool: EPERM / EBUSY / EACCES), and the save then failed with "Save failed". It is tried again for about
// two seconds before giving up; the temporary copy is removed when it never makes it.
async function atomicWrite(file, data) {
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  await fsp.writeFile(tmp, data);
  for (let i = 0; ; i++) {
    try { await fsp.rename(tmp, file); return; } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 12) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
      await new Promise((r) => setTimeout(r, 40 + i * 25));
    }
  }
}
// The same for the start, which can't wait: one try. Written in place, the settings were empty for a moment, and a second
// start just then (an IDE's chat beside its model list, a terminal beside the app) took that for a first one: it had no
// model, and its next save would have replaced your settings.
function atomicWriteSync(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try { fs.writeFileSync(tmp, data, { mode: 0o600 }); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
// Keys at rest (lib/secrets.js): settings.json holds API keys, search keys and MCP variables/headers encrypted with
// Windows' DPAPI; in memory they are plain. A key this Windows user cannot read (a settings.json from another PC or
// user) counts as missing and stays on disk as it was, never thrown away, until it is entered again or removed.
async function unsealSettings() {
  const slots = secretSlots(settings);
  const sealed = slots.filter(([o, k]) => isSealed(o[k]));
  if (sealed.length) {
    let plain;
    try { plain = await unseal(sealed.map(([o, k]) => o[k])); } catch (e) { console.error(`Could not read the saved keys (${e.message}). They stay saved; enter them again if they do not come back.`); plain = sealed.map(() => null); }
    sealed.forEach(([o, k, p], i) => { if (plain[i] == null) { unreadableKeys.set(p, o[k]); delete o[k]; } else o[k] = plain[i]; });
  }
  await settingsKeeper.ready();
  // Keys saved by an older version are plain text: sealed now.
  if (sealingAvailable() && slots.some(([o, k]) => o[k] && !isSealed(o[k])) && fs.existsSync(SETTINGS_FILE)) {
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8').replace(/^\uFEFF/, '');
    if (secretSlots(JSON.parse(raw)).some(([o, k]) => !isSealed(o[k]))) await saveSettings().catch((e) => console.error(`Could not encrypt the saved keys: ${e.message}`));
  } else if (!sealingAvailable() && slots.length) {
    warnIfPlaintext();
  }
}
// The defaults must not write over the only copy of somebody's keys, memories and automations.
function keepDamagedSettings() {
  for (let n = 1; settingsDamaged; n++) {
    try { fs.copyFileSync(SETTINGS_FILE, path.join(DATA, `settings-unreadable${n > 1 ? `-${n}` : ''}.json`), fs.constants.COPYFILE_EXCL); settingsDamaged = false; }
    catch (e) { if (e.code === 'ENOENT') settingsDamaged = false; else if (e.code !== 'EEXIST') throw e; }
  }
}
let savedLang = settings.language;
// memoryBy: who changed the memories, for their history (HISTORY_BY in lib/memoryhistory.js); the user unless said.
// One after the other: a save that had to seal a new key first ended after the next one, and put the older settings back.
let saving = Promise.resolve();
function saveSettings(opts) { const mine = saving.then(() => saveSettingsNow(opts)); saving = mine.catch(() => {}); return mine; }
// What the terminal (or an editor) wrote into the settings meanwhile comes in without waiting for the next save: a reminder that was made
// there would have come up in the app only after something else was saved.
const takenIn = () => { rulesCache.clear(); skillListCache.clear(); engineCache = null; clearGhCache(); };
function takeSettings() { const mine = saving.then(async () => { if (await settingsKeeper.take() === 'taken') { takenIn(); syncWakeTask().catch(() => {}); } }); saving = mine.catch(() => {}); return saving; }
async function saveSettingsNow(opts) {
  // (a new key takes a second: before the file is read, not after. A Mac's Keychain that doesn't answer takes 15: it is asked once for a save)
  const noSeal = sealingAvailable() ? await seal(secretSlots(settings).map(([o, k]) => o[k])).then(() => null, (e) => e) : null;
  const theirs = await settingsKeeper.take(); if (theirs === 'damaged') settingsDamaged = true;
  if (theirs === 'taken') takenIn();
  setNumberLang(settings.language);
  memoryKeeper.beforeSave(opts?.memoryBy || 'you');
  if (settings.language !== savedLang) { savedLang = settings.language; setTimeout(() => { try { global.electronLanguageChanged?.(); } catch { /* the tray is gone */ } }, 0); }
  const written = JSON.parse(JSON.stringify(settings)); let out = written;
  if (sealingAvailable() || noSeal || keyringStatus().unresponsive) {
    const copy = JSON.parse(JSON.stringify(settings));
    const slots = secretSlots(copy);
    try {
      if (noSeal) throw noSeal;
      const sealed = await seal(slots.map(([o, k]) => o[k]));
      slots.forEach(([o, k], i) => { o[k] = sealed[i]; });
    } catch (e) {
      // Keep every previously sealed key sealed instead of downgrading all keys to plaintext when a new one fails.
      const kept = sealCached(slots.map(([o, k]) => o[k]));
      slots.forEach(([o, k], i) => { o[k] = kept[i]; });
      console.error(`Keys saved without encryption this time: ${e.message}`);
    }
    for (const [p, v] of unreadableKeys) { const [o, k] = slotFor(copy, p); if (o && !o[k]) o[k] = v; }
    out = copy;
  } else if (secretSlots(settings).length) {
    warnIfPlaintext();
  }
  if (settingsDamaged) keepDamagedSettings();
  await atomicWrite(SETTINGS_FILE, JSON.stringify(out, null, 2));
  if (process.platform !== 'win32') { try { fs.chmodSync(SETTINGS_FILE, 0o600); } catch { /* ignore */ } }
  settingsKeeper.written(written);
  memoryKeeper.saved();
  memoryStore.syncFromList(settings.memories || []).catch(() => {});
}

// Import All (lib/everything.js): other settings take the place of the ones in use, in the same object, because much of the
// server holds on to it. What was worked out from the old ones is worked out again.
async function replaceSettings(next) {
  const clean = loadSettings(next);
  for (const k of Object.keys(settings)) if (!(k in clean)) delete settings[k];
  Object.assign(settings, clean);
  await saveSettings({ memoryBy: 'import' });
  rulesCache.clear(); skillListCache.clear(); engineCache = null; clearGhCache();
  setTimeout(() => syncWakeTask().catch(() => {}), 500); // (the wake-up task follows the next automation)
}

// The page never sees API keys: only which providers have one, and its last 4 characters.
const keyHints = (obj = {}) => Object.fromEntries(Object.entries(obj).filter(([, k]) => k).map(([id, k]) => [id, `…${String(k).slice(-4)}`]));
// MCP servers' variables and headers can hold keys too: the page sees their names only.
const maskMcp = ({ mcpOauth, pluginConfig, ...c } = {}) => ({ ...c, pluginConfigKeys: Object.fromEntries(Object.entries(pluginConfig || {}).map(([n, v]) => [n, Object.keys(v || {})])), mcpServers: (c.mcpServers || []).map(({ env, headers, ...x }) => ({ ...x, envKeys: Object.keys(env || {}), headerKeys: Object.keys(headers || {}) })), mcpSignedIn: Object.keys(mcpOauth || {}).filter((k) => mcpOauth[k]?.access_token) }); // sign-in tokens never leave the server
function publicSettings() {
  const { apiKeys, searchKeys, customizations, providerOAuth, oauthTokens, pcLink: link, ...rest } = settings;
  return { ...rest, pcLink: link ? { name: link.name, url: link.url } : null, customizations: maskMcp(customizations), keys: keyHints(apiKeys), searchKeyHints: keyHints(searchKeys), keyring: keyringStatus(),
    providerOAuth: maskProviderOAuth(providerOAuth), oauthStatus: oauthStatusAll() };
}
// Shared API key helpers for PUT /api/settings and the CLI: never expose a key, and always save via saveSettings()
// so OS key sealing (DPAPI / Keychain / Secret Service) applies identically across surfaces.
function applyApiKey(id, key) {
  const pid = Object.keys(PROVIDER_MAP).find((k) => k.toLowerCase() === String(id || '').trim().toLowerCase()) || '';
  if (!pid) return null;
  if (typeof key === 'string' && key.trim()) settings.apiKeys[pid] = key.trim();
  else delete settings.apiKeys[pid];
  unreadableKeys.delete(`apiKeys/${pid}`); // entered again or removed: an old unreadable copy is gone
  return pid;
}
async function setApiKey(id, key) {
  const pid = applyApiKey(id, key);
  if (!pid) throw new Error(`Unknown provider “${id}”.`);
  await saveSettings();
  return { id: pid, name: PROVIDER_MAP[pid].name, saved: Boolean(settings.apiKeys[pid]) };
}
function apiKeySummary() {
  return Object.values(PROVIDER_MAP).map((p) => ({
    id: p.id,
    name: p.name,
    saved: Boolean(settings.apiKeys?.[p.id]),
    signedIn: Boolean(settings.oauthTokens?.[p.id]?.access_token),
    hasUrl: Boolean(settings.providerUrls?.[p.id]),
    keyOptional: Boolean(p.keyOptional),
  }));
}
const maskProviderOAuth = (all = {}) => Object.fromEntries(Object.entries(all || {}).map(([id, { clientSecret, ...c } = {}]) => [id, { ...c, hasClientSecret: !!clientSecret }]));
// Settings that are safe to carry to another device (never API keys, never local paths or endpoints).
function portableSettings() {
  const { pcLink: _link, phoneModels: _models, apiKeys, searchKeys, providerUrls, otlpEndpoint, defaultWorkspace, projects, environments, defaultEnvironmentId, obsidianVault, customizations, providerOAuth, oauthTokens, localEngines: _engines, ...rest } = settings;
  const { mcpTrusted, ...cust } = maskMcp(customizations); // which project servers are allowed is about this PC's folders
  return { ...rest, customizations: { ...cust, mcpServers: cust.mcpServers.map(({ envKeys, headerKeys, ...x }) => x) } };
}

// ---------------------------------------------------------------- sessions
// the saved chats: read, write, search, trash, tags, export: lib/chatstore.js
const {
  allSessions, cleanTags, deleteSession, exportBundle, fileIndex, findChatNotes, ID_RE, importBundle, importFile, listTrash,
  newId, dropPhotos, photosSize, readChatMessages, readSession, recallFromIndex, restoreSession, searchSessions, sessionCache, sessionFile,
  setSessionArchived, setSessionPinned, sqlIndex, sqlPending, summarize, sweepPhotos, trash, trashSession, wholeChat, writeSession,
} = createChatStore({
  APP_VERSION, atomicWrite, closeSession, dataDir: DATA, DEFAULT_SETTINGS, dropShots: (...a) => dropShots(...a), dropTasks: (id) => taskStore.dropChat(id),
  EXPORT_FORMAT, getSettings: () => settings, getTools: () => tools, portableSettings, saveSettings, scratchDirFor,
  SESSIONS, telemetry, photosApart: process.env.COMEDY_PHONE === '1', memoryOf: { back: (id) => chatLearner.chatBack(id), gone: (id) => chatLearner.chatGone(id), take: (lists) => memoryCenter.mergeLists(lists) },
});

// The chat leaves the list: its file, its place in the search index, and whatever still ran for it.
async function closeSession(id) {
  stopTasksOf(id); dropSecrets(id);
  await fsp.rm(sessionFile(id), { force: true }); await dropPhotos(id);
  sessionCache.delete(id);
  await chatLearner.forgetChat(id).catch(() => {}); // what was learned from this chat alone (lib/learnmemory.js)
  await dropDraftFile(id); clearTimeout(sqlPending.get(id)); sqlIndex.remove(id).catch(() => {}); publishEvent('session.deleted', { id }); dropGuard(id); stopReaFor(id); prWatcher.unwatch(id); previewMgr.stopChat(id); global.electronBrowser?.dropChat?.(id); browserSessions.delete(id);
}

// ---------------------------------------------------------------- import / export

// ---------------------------------------------------------------- tools
const MAX_OUT = 60_000;
const clip = (s, n = MAX_OUT) => (s.length > n ? `${s.slice(0, n)}\n…[truncated ${s.length - n} characters]` : s);

// A chat in No project has no working folder at all (workspace ''). Nothing it asks for may be resolved against the
// home folder (resolveIn's fallback): for some people that folder is a project of its own. Tools that need a folder
// are refused, and paths must be full paths (which then follow the External files policy, like any path outside).
const NO_FOLDER = 'This chat is in No project and has no working folder';
const isFullPath = (p) => typeof p === 'string' && (path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p) || /^~[\\/]/.test(p));

// ---------------------------------------------------------------- projects made where no folder was given
// A build asked for in a No-project chat ("create a calculator app") goes into Comedy Harness's own folder:
// Documents\Comedy Harness\Projects\<name> (next to the Office files it makes). Not the app's install folder: an
// update rebuilds that one and would delete the projects. Tests: COMEDY_PROJECTS_DIR.
const projectsDir = () => process.env.COMEDY_PROJECTS_DIR || path.join(outputDir(), 'Projects');
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
function folderName(name) {
  let t = String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim();
  if (!t) t = 'New Project';
  if (RESERVED_NAME.test(t)) t = `${t} project`;
  return t;
}
async function newProjectFolder(name) {
  const base = projectsDir();
  const want = folderName(name);
  let dir = path.join(base, want); let n = 2;
  while (fs.existsSync(dir) && n < 1000) dir = path.join(base, `${want} ${n++}`); // an existing folder is never reused
  await fsp.mkdir(dir, { recursive: true });
  return { path: dir, name: path.basename(dir), base };
}
// ---- GitHub pull requests (lib/github.js): GitHub CLI (`gh`) by default (optional in Settings -> PAT / env fallback).
const github = createGitHub(
  async () => settings.searchKeys?.github || '',
  { useCli: () => settings.githubUseCli !== false },
);
const forge = createForgeManager({ github, getSettings: () => settings });
// 'github', 'gitlab' or 'gitea' by the project's origin; '' without one, with another host, or in a remote folder.
async function codeHost(ws) { if (!ws || !localWs(ws)) return ''; try { const kind = (await forge.detect(resolveIn(ws, '.')))?.kind || ''; return kind === 'forgejo' ? 'gitea' : kind; } catch { return ''; } }

// ---- Update check (lib/selfupdate.js): the Update button left of Focus mode, and "Update Now" in the CLI's status
// line, only when GitHub has a newer release than this copy and every check on that release is green (changes on the
// main branch that aren't released yet show nothing). The internet check (lib/netcheck.js) also drives the offline
// notice (public/offline.js).
const netWatch = createNetWatch();
// Updates of the app itself: git, a release’s files, and the question before a download, moved out of server.js: lib/selfupdates.js
const { selfUpdateCached, selfUpdateState, runSelfUpdate, confirmReleaseUpdate } = createSelfUpdates({
  APP_VERSION, DATA, ROOT, github, netWatch, serverT, live: { get settings() { return settings; } },
});
// The connection to code editors: what is written, the test, and connecting by itself, moved out of server.js: lib/ideagents.js
const { ideList, ideAgentSpec, ideSelfTest, ideAutoConnect } = createIdeAgents({
  DATA, ROOT, live: { get settings() { return settings; } },
});

// Detect whether a shell command invokes GitHub remote git operations or `gh` CLI subcommands that require sign-in.
async function commandNeedsGhCli(command, cwd) {
  const s = String(command || '');
  const gitRemote = /(?:^|[;&|\n]\s*)git(?:\.exe)?\s+(?:-[^\s]+\s+(?:[^\s]+\s+)?)*(push|pull|fetch|ls-remote|clone)\b/i.exec(s);
  if (gitRemote) {
    const sub = gitRemote[1].toLowerCase();
    if (sub === 'clone') return /https?:\/\/(?:[^/@\s]+@)?github\.com\//i.test(s);
    if (cwd) return gitx.isGitHubHttpsUrl(await gitx.remoteUrl(cwd));
  }
  const ghCmd = /(?:^|[;&|\n]\s*)(?:&\s*["'][^"']*gh\.exe["']|gh(?:\.exe)?)\s+(\S+)/i.exec(s);
  if (ghCmd) {
    const sub = ghCmd[1].toLowerCase();
    if (!['auth', '--version', '-v', '--help', '-h', 'help'].includes(sub)) return true;
  }
  return false;
}
const prWatcher = createPrWatcher(github, {
  onEvent: (chatId, ev) => {
    if (settings.notify && typeof global.electronNotify === 'function') {
      try { global.electronNotify('Comedy Harness · GitHub PR', ev.message, chatId); } catch { /* ignore */ }
    }
  },
});
const previewMgr = createPreviewManager({ isWorkspaceTrusted: (ws) => workspaceTrusted(ws), nodeBin: () => systemNode() });
// What runs one of Comedy Harness's own files (cli.js, lib/ptyhost.mjs) as a program of its own: under plain Node this one;
// for the desktop app, whose exe can't be a Node (scripts/fuses.mjs), this PC's Node.js and the plain copy of the code.
function ownProgram(file) {
  if (!process.versions.electron) return { nodePath: process.execPath, script: path.join(ROOT, file) };
  const cli = /\.asar([\\/]|$)/i.test(ROOT) ? plainCli(DATA) : path.join(ROOT, 'cli.js');
  return { nodePath: systemNode(), script: cli ? path.join(path.dirname(cli), file) : '' };
}
// ---- terminals for the Terms pane (lib/terms.js): only the user types in them; the AI reads recent output.
const terminals = createTerms(DATA, { persistentHost: settings.persistentTerminals === true, host: () => ownProgram('lib/ptyhost.mjs') });
// ---- code mode (lib/coderun.js): one locked-down Node per chat, and the tools its code may call.
const codeRunner = process.env.COMEDY_PHONE === '1' ? createPhoneCodeRunner() : createCodeRunner({ nodeBin: () => systemNode(), hostDir: path.join(DATA, 'coderun') });
const userBrowser = createUserBrowser();
// How the extension's Open app starts the desktop app while it is closed (lib/bridgehost.mjs): this program (an AppImage
// by its own file), and from source its main script too. Only the desktop app: the browser version opens as a page.
const APP_LAUNCH = EMBEDDED && process.versions.electron ? { exe: process.env.APPIMAGE || process.execPath, args: process.defaultApp ? [path.resolve(process.argv[1] || '.')] : [] } : null;
// Personal data hidden from the AI in code mode (Settings → Permissions, or run_code private: true), per chat.
const codePrivacy = new Map(); // sessionId -> lib/codemode.js createPrivacy()
const privacyOf = (sessionId, on) => { const k = String(sessionId || 'cli'); if (on && !codePrivacy.has(k)) codePrivacy.set(k, createPrivacy()); return codePrivacy.get(k) || null; };
// the tools code mode may call: lib/codecalls.js
const { codeCatalog, codeTool, nestedPreview } = createCodeTools({
  codePrivacy, envToolFor: (...a) => envToolFor(...a), hintsFor: (...a) => hintsFor(...a), reaToolList, serverApproval, serverApprovalInfo,
  toolLimits: (...a) => toolLimits(...a),
  live: { get settings() { return settings; }, get tools() { return tools; } },
});
// ---- the crash log and the support bundle
// What went wrong goes to DATA/logs (lib/crashlog.js), with anything that looks like a key taken out. crash.log: what stopped
// the app; errors.log: requests that failed. Kept to the last 512 KB each.
const LOG_DIR = path.join(DATA, 'logs');
const logLine = (file, text) => writeLog(LOG_DIR, file, text);
watchCrashes({ dir: LOG_DIR, part: process.env.COMEDY_EMBEDDED ? 'desktop app' : 'browser version', version: APP_VERSION });
// Every download and unpack (lib/downloads.js) gets a line in logs/downloads.log, and one that never finished (the app
// closed or froze while it ran) shows on the download bar the next time. stalls.log: each time the event loop was held
// for more than 2 s (a frozen window, since this runs in the desktop app's main process), with what was downloading.
// An update's download ("Comedy Harness 1.0.36") that this copy already has, or is past, is not reported: after an update
// that worked, "Didn't finish last time" looked as if it had failed.
const updateIsIn = (e) => { const v = /\d+\.\d+\.\d+$/.exec(e.name)?.[0]; return e.kind === 'update' && !!v && compareVersions(v, APP_VERSION) <= 0; };
initDownloads(DATA, { settled: updateIsIn });
watchStalls((t) => logLine('stalls.log', t));
// The support bundle: what helps to find a problem, without chats, memories, keys or file contents.
async function supportBundle() {
  const { zip } = await import('./lib/zip.js');
  const pub = publicSettings();
  const base = (p) => (p ? path.basename(String(p)) : '');
  const tail = (f, n = 200000) => { try { const b = fs.readFileSync(f); return redactKeys(b.subarray(Math.max(0, b.length - n)).toString('utf8')); } catch { return ''; } };
  const sessions = await allSessions().catch(() => []);
  const ws = pub.defaultWorkspace || '';
  const mcp = listMcpServers(settings, ws).map((x) => ({ name: x.name, kind: x.kind, source: x.source, state: x.state, error: redactKeys(x.error || ''), tools: (x.tools || []).length }));
  const about = {
    made: new Date().toISOString(), app: APP_VERSION, node: process.version, electron: process.versions.electron || '', platform: process.platform, arch: process.arch, os: `${os.type()} ${os.release()}`,
    memoryMB: Math.round(os.totalmem() / 1048576), freeMB: Math.round(os.freemem() / 1048576), cpus: os.cpus().length, uptimeMin: Math.round(process.uptime() / 60),
    embedded: !!process.env.COMEDY_EMBEDDED, tools: pcTools(), ripgrep: !!rgPath(), rea: reaStatus(settings),
    counts: { chats: sessions.length, memories: (settings.memories || []).length, savedInfo: (settings.savedInfo || []).length, skills: (settings.skills || []).length, automations: (settings.automations || []).length, plugins: pluginReg.list().length, projects: (settings.projects || []).length },
    models: { last: pub.lastModel ? `${pub.lastModel.provider}:${pub.lastModel.name}` : '', keysFor: Object.keys(pub.keys || {}), ollama: pub.ollamaUrl || 'default' },
    permissions: { preset: pub.permissionPreset, rules: (settings.permissions?.rules || []).length, policy: managedPolicy().file ? 'yes' : 'no' },
    mcp, plugins: pluginReg.list().map((p) => ({ name: p.name, version: p.version, enabled: p.enabled !== false, kind: p.kind })),
    automations: (settings.automations || []).map((a) => ({ name: a.name, enabled: a.enabled !== false, every: a.every || a.cron || a.time || '', last: a.lastResult?.ok === false ? 'failed' : a.lastResult ? 'ok' : '' })),
    crashDumps: crashDumps(process.env.COMEDY_CRASH_DUMPS).slice(-20).map((d) => `${path.basename(d.file)} (${d.at.toISOString()})`),
  };
  // Settings with the personal parts left out: memories, instructions, names, folders, MCP command lines.
  const { memories, savedInfo, instructions, personalization, projects, keys, searchKeyHints, customizations, skills, automations, ...rest } = pub;
  const safeSettings = { ...rest, defaultWorkspace: base(rest.defaultWorkspace), obsidianVault: base(rest.obsidianVault), memories: `(${(memories || []).length} left out)`, savedInfo: `(${(savedInfo || []).length} left out)`, instructions: instructions ? `(${String(instructions).length} characters left out)` : '', projects: (projects || []).map((p) => base(p.path)), skills: (skills || []).map((k) => k.name), automations: (automations || []).length };
  const approvalsTail = tail(path.join(DATA, 'approvals.jsonl'), 60000).split('\n').filter(Boolean).map((l) => { try { const j = JSON.parse(l); return JSON.stringify({ at: j.at, tool: j.tool, decision: j.decision, by: j.by }); } catch { return ''; } }).filter(Boolean).join('\n');
  const files = [
    { name: 'README.txt', data: 'Comedy Harness support bundle. It holds versions, settings without personal parts, the MCP servers and plugins with their state, and the error logs (with keys taken out). It has no chats, memories, keys or file contents. Nothing was sent anywhere: share it only if you want to.\n' },
    { name: 'about.json', data: JSON.stringify(about, null, 2) },
    { name: 'settings.json', data: redactKeys(JSON.stringify(safeSettings, null, 2)) },
    { name: 'logs/crash.log', data: tail(path.join(LOG_DIR, 'crash.log')) },
    { name: 'logs/errors.log', data: tail(path.join(LOG_DIR, 'errors.log')) },
    { name: 'logs/downloads.log', data: tail(path.join(LOG_DIR, 'downloads.log')) },
    { name: 'logs/stalls.log', data: tail(path.join(LOG_DIR, 'stalls.log')) },
    { name: 'logs/workfolders.log', data: tail(path.join(LOG_DIR, 'workfolders.log')) },
    { name: 'logs/approvals.jsonl', data: approvalsTail },
  ];
  // Your user folder (it holds your name) is written as ~, also inside JSON (backslashes doubled there).
  const home = os.homedir();
  for (const f of files) f.data = String(f.data).split(home.replace(/\\/g, '\\\\')).join('~').split(home).join('~');
  const dir = path.join(DATA, 'support');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `comedy-support-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.zip`);
  await fsp.writeFile(file, zip(files));
  return { file, size: (await fsp.stat(file)).size, parts: files.map((f) => f.name) };
}
// The AI's folder: made (each time the page opens: a folder the user deleted comes back), tidied once per folder
// (DATA\workfolders.json says which was), and the old scratchpads moved in.
let workFoldersRun = null;
function setUpWorkFolders() {
  workFoldersRun ||= (async () => {
    const root = outputRoot();
    const made = await ensureWorkFolders(root);
    await fsp.mkdir(path.join(root, SHOTS_FOLDER), { recursive: true }); // where the pictures the AI takes go (keepShot)
    const mark = path.join(DATA, 'workfolders.json');
    let done = {};
    try { done = JSON.parse(fs.readFileSync(mark, 'utf8')); } catch { /* not yet */ }
    const moved = [];
    if (done.tidied !== root) {
      moved.push(...await tidyWorkFolders(root));
      await fsp.writeFile(mark, JSON.stringify({ tidied: root, at: new Date().toISOString() }, null, 2));
    }
    moved.push(...await moveOldScratch(DATA));
    for (const x of moved) logLine('workfolders.log', x.error ? `not moved (${x.error}): ${x.from} -> ${x.to}` : `${x.from} -> ${x.to}`);
    return { root, folders: WORK_FOLDERS, moved: moved.filter((x) => !x.error).length, notMoved: moved.filter((x) => x.error).length };
  })().finally(() => { workFoldersRun = null; });
  return workFoldersRun;
}
async function revealPath(target) {
  // The one place that knows how Explorer wants its /select switch and its paths (lib/reveal.js): every caller on
  // this page, Studio and Obsidian goes through it.
  return revealExisting(target);
}
// paths inside the open folder: lib/pathguard.js
const { linkIsReal, looksLikeFolder, mkdirFor, noFolderProblem } = createPathGuard({ isFullPath, NO_FOLDER });
function resolveIn(ws, p) {
  if (isRemote(ws)) throw new Error(`This is an SSH project (${ws}): on it only ${[...REMOTE_TOOLS].join(', ')} work; this needs a folder on this computer.`);
  if (isWsl(ws)) throw new Error(`This is a WSL environment (${ws}): on it only ${[...WSL_TOOLS].join(', ')} work; this needs a folder on Windows.`);
  if (isDocker(ws)) throw new Error(`This is a container environment (${ws}): on it only ${[...DOCKER_TOOLS].join(', ')} work; this needs a folder on this computer.`);
  const base = ws && fs.existsSync(ws) ? ws : os.homedir();
  if (!p) return base;
  if (p === '~' || /^~[\\/]/.test(p)) p = path.join(os.homedir(), p.slice(1));
  const full = path.resolve(base, p); const why = hiddenName(full); if (why) throw new Error(why); return full;
}
// A text file's text and format, for the tools that change part of it.
async function textOf(file, p) { const buf = await fsp.readFile(file); const d = decodeText(buf); if (!d) throw new Error(notText(p, buf)); return d; }
// A file that is not UTF-8 says so on its change: the project's formatter reads and writes UTF-8 only.
const sameFormat = (change, like) => (like?.enc && like.enc !== 'utf8' ? { ...change, encoding: like.enc } : change);
// One file under two names (Readme.md and README.md on Windows and macOS).
async function sameFile(a, b) {
  if (a.toLowerCase() !== b.toLowerCase()) return false;
  try { const [x, y] = await Promise.all([a, b].map((f) => fsp.stat(f, { bigint: true }))); return x.ino === y.ino && x.dev === y.dev; } catch { return false; }
}
// Moved as it is: its bytes, date and rights stay. To another drive: copied, then the old one goes.
async function moveFile(from, to) {
  try { await fsp.rename(from, to); } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fsp.cp(from, to, { recursive: true, preserveTimestamps: true, errorOnExist: true, force: false }); await fsp.rm(from, { recursive: true, force: true });
  }
}

// What a file tool changed, for the chat's tool card and the Files tab: a real unified diff (lib/diff.js) with exact
// added/removed counts. The model's own result text is unchanged.
function makeFileChange(filePath, ws, status, before, after, preview = '') {
  const relPath = ws ? path.relative(resolveIn(ws, '.'), filePath).split(path.sep).join('/') : filePath;
  const d = unifiedDiff(before, after, { name: relPath, maxLines: 240 });
  return {
    path: filePath,
    relPath,
    status,
    additions: d.additions,
    deletions: d.deletions,
    preview: clip(d.text || preview || '', 6000),
    diff: !!d.text,
    timestamp: Date.now(),
  };
}

// does a command download something?: lib/downloadcheck.js
const { isDownloadCommand } = createDownloadCheck({ resolveIn });
// ---------------------------------------------------------------- permission limits on the server
const policyFile = () => process.env.COMEDY_POLICY_FILE || path.join(MANAGED_DIR(), 'policy.json');
let flagRules = [];
function setFlagRules(lines) { flagRules = (lines || []).map(String).filter((l) => parseRules([l]).length); return flagRules; }
const ruleFor = (toolName, args, ws) => matchRule(rulesFor(ws), toolName, args || {}, ws && !isRemote(ws) && !isWsl(ws) && !isDocker(ws) ? resolveIn(ws, '.') : '');
const insideDir = (dir, p) => { const rel = path.relative(path.resolve(dir), path.resolve(p)); return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
// what a tool may touch: folders, web pages and commands: lib/accessrules.js
const {
  blockedAddress, deniedBy, localRules, managedPolicy, PERMISSION_PRESETS, policyFor, readJsonCached, rulesFor,
  sandboxCommandProblem, toolLimits, webPolicy,
} = createAccessRules({
  commandPolicy: (...a) => commandPolicy(...a), insideDir, normalizeInternet, policyFile, projectOf,
  protectedPatterns: (...a) => protectedPatterns(...a), resolveIn, ruleFor, trustStore,
  live: { get flagRules() { return flagRules; }, get PORT() { return PORT; }, get settings() { return settings; } },
});
// background tasks: lib/tasks.js, and what ran in each chat, kept on disk: lib/taskstore.js
const taskStore = createTaskStore({ dir: path.join(DATA, 'tasks'), hide: (text) => hideSecrets(null, text) });
const {
  adoptTask, ANSI, backgroundTasks, chatRows, closeTasks, commandFolder, killProcessTree, LOCAL_URL, readTasks, recordCommand,
  runManageTask, sanitizeTask, SERVER_CMD, SERVER_UP, stopTask, forgetTask, stopTasksOf, taskOf, taskRow, tasksFor, tasksOf, taskWent,
} = createTasks({
  store: taskStore, chatTitle: async (id) => (await readSession(id))?.title || '', hide: (text) => hideSecrets(null, text),
  ciLineAfter: (...a) => ciLineAfter(...a), clip, getPORT: () => PORT, getSettings: () => settings, insideDir,
  noteSuiteRun: (...a) => noteSuiteRun(...a), osSandboxed: (...a) => osSandboxed(...a), policyFor, resolveIn,
  sandboxEnv: (...a) => sandboxEnv(...a), sandboxNetProxies, shouldUseNetProxy: (...a) => shouldUseNetProxy(...a),
  sleeper, startSandboxed: (...a) => startSandboxed(...a),
});
// Which commands run in the sandbox, with what environment, and its test, moved out of server.js: lib/sandboxing.js
const { protectedPatterns, commandPolicy, shouldUseNetProxy, osSandboxed, sandboxEnv, startSandboxed, sandboxSelfTest } = createSandboxing({
  DATA, deniedBy, killProcessTree, policyFor, resolveIn, sandboxCommandProblem,
  live: { get settings() { return settings; } },
});
// The path limits for file tools: in Sandbox, nothing outside the working folder is written, and nothing outside it
// (or the folders the user added to this chat) is read.
// A drawing edited as text: how the model can look at what it changed (it said "nothing to check" of a logo it had not seen).
const svgLook = (p, text) => (/\.svg$/i.test(String(p)) && /<svg[\s>]/i.test(text) ? `\nThis is a drawing, so look at it: create_image with source "${p}" and path "scratchpad/look.png". (create_image with source and changes edits it and shows it in one step.)` : '');
// ---------------------------------------------------------------- shells for run_command
// Git Bash (Git for Windows), cmd, or WSL, for a command that needs one. Found once.
let gitBashPath;
function gitBash() {
  if (gitBashPath !== undefined) return gitBashPath;
  const tries = [process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Git', 'bin', 'bash.exe'), process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Git', 'bin', 'bash.exe'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'bin', 'bash.exe')].filter(Boolean);
  try { const git = execFileSync('where.exe', ['git'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).split(/\r?\n/)[0].trim(); if (git) tries.push(path.join(path.dirname(path.dirname(git)), 'bin', 'bash.exe')); } catch { /* no git */ }
  gitBashPath = tries.find((f) => fs.existsSync(f)) || '';
  return gitBashPath;
}
// The Linux a "wsl" command runs in: the default one, or the first when the default is Docker's own. Asked again until there is
// one: it may be installed while the app is open.
let wslName = '';
async function wslShell(command, cwd) {
  if (!wslName) {
    const { installed, distros: found } = await listWslDistros(); wslName = (found.find((d) => d.isDefault) || found[0])?.name || '';
    if (!wslName) throw new Error(`${installed ? 'WSL (Windows Subsystem for Linux) is on this computer, but it has no Linux to run commands in' : 'WSL (Windows Subsystem for Linux) is not installed on this computer'}, so there is no Linux shell. Use the default shell, or ask the user to install one (${installed ? 'wsl --install Ubuntu' : 'wsl --install'}, a download).`);
  }
  return startedDirectly({ cmd: 'wsl.exe', args: ['-d', wslName, '--cd', cwd, '--', 'bash', '-lc', command], label: 'WSL' });
}
function shellFor(sh, command, cwd) {
  if (sh === 'cmd') { if (process.platform !== 'win32') throw new Error('cmd is only on Windows.'); return { cmd: 'cmd.exe', args: ['/d', '/s', '/c', command], line: '/d /v:on /s /c "chcp 65001>nul & cmd.exe /d /s /c "!COMEDY_LINE!""', env: { COMEDY_LINE: command }, label: 'cmd' }; } // (line: a second cmd, started in UTF-8, gets the command as it is. Node writes a " as \", which cmd doesn't know, and every ü came out wrong)
  if (sh === 'bash') { const b = gitBash(); if (!b) throw new Error('Git Bash is not installed on this computer (it comes with Git for Windows). Use the default shell (PowerShell).'); return { cmd: b, args: ['-lc', command], label: 'Git Bash' }; }
  if (sh === 'wsl') { if (process.platform !== 'win32') throw new Error('WSL is only on Windows. The shell here is one of Linux or macOS already: leave shell out.'); return wslShell(command, cwd); }
  if (sh === 'powershell') return { cmd: 'pwsh', args: ['-NoProfile', '-Command', command], label: 'PowerShell' };
  return null;
}

// ---------------------------------------------------------------- approvals (public/approval.js, lib/approvals.js)
// The server decides from its own copy of the policy whether a call needs the user's OK, and runs it only with a
// one-time approval for exactly that call. The page still asks; studio and note tools keep their own asks there.
const approvals = createApprovals(DATA);
const PAGE_DECIDES = new Set([...STUDIO_TOOLS, ...NOTE_TOOLS]);
const pageDecides = (name) => PAGE_DECIDES.has(name);
const REA_PATH_KEY = /(^|_)(path|paths|directory|dir|file|folder|input|output|snapshot|bundle|database|archive|apk|binary)$/i;
function approvalCtx(toolName, args, ws, { preset, addedFolders, grants, hook, mode, sessionId, wantsUndo } = {}) {
  const gp = settings.permissions || {};
  const pp = projectOf(ws)?.permissions || {};
  const pol = policyFor(ws, preset);
  const remote = parseRemote(ws);
  const wsl = parseWsl(ws);
  const docker = parseDocker(ws);
  const root = (remote || wsl || docker) ? '' : ws ? resolveIn(ws, '.') : '';
  const added = (Array.isArray(addedFolders) ? addedFolders : []).map(String);
  const isAbs = (p) => /^([a-zA-Z]:[\\/]|[\\/])/.test(String(p));
  const inside = remote ? (p) => remoteInside(remote, p)
    : wsl ? (p) => wslInside(wsl, p)
      : docker ? (p) => dockerInside(docker, p)
        : (p) => { const s = String(p || ''); if (!s || s.startsWith('~') || /(^|[\\/])\.\.([\\/]|$)/.test(s)) return false; if (!isAbs(s)) return true; return !!root && insideDir(root, s); };
  const inAdded = (p) => isAbs(p) && !/(^|[\\/])\.\.([\\/]|$)/.test(String(p)) && added.some((f) => insideDir(f, String(p)));
  const reaOut = (a, key = '') => {
    if (typeof a === 'string') return REA_PATH_KEY.test(key) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(a) && !inside(a) && !inAdded(a);
    if (Array.isArray(a)) return a.some((x) => reaOut(x, key));
    if (a && typeof a === 'object') return Object.entries(a).some(([k, v]) => reaOut(v, k));
    return false;
  };
  const isCommand = toolName === 'run_command' || (toolName === 'manage_task' && args?.action === 'start');
  return {
    preset: pol.preset, externalFiles: pp.externalFiles || gp.externalFiles || 'ask', internetAccess: pol.internetAccess, allowlistDomains: pol.allowlistDomains,
    allowlistCommands: pp.allowlistCommands || gp.allowlistCommands || [], askBeforeDownload: pp.askBeforeDownload ?? gp.askBeforeDownload ?? true,
    rule: ruleFor(toolName, args, ws), grants: Array.isArray(grants) ? grants.map(String) : [], hook: ['allow', 'ask'].includes(hook) ? hook : '', mode: mode || 'agent',
    download: (isCommand && isDownloadCommand(args?.command, (remote || wsl || docker) ? os.homedir() : args?.cwd ? resolveIn(ws, args.cwd) : ws)) || (toolName === 'manage_mcp' && mcpWouldDownload(args, ws)) || (toolName === 'edit_media' && !findFfmpeg()),
    inside, inAdded, isMcp: (n) => n.startsWith('mcp_') && n !== 'mcp_resources', reaRisky: (n) => REA_RISKY.test(n.replace(/^rea_/, '')), reaOutside: (a) => reaOut(a),
    siteOf: (a) => browserSiteOf(sessionId, a), wantsUndo: wantsUndo === true, ownFolder: !!root && insideDir(outputRoot(), root) && !projectOf(ws), // (no project: what is made lands in Comedy Harness's own folder)
    // rename_branch: a pushed branch needs the user's OK (public/approval.js); a local one runs freely.
    ...(toolName === 'rename_branch' && root ? { renamePushed: pushedSync(root, String(args?.branch || '') || currentBranchSync(root)) } : {}),
  };
}
// 'run' | 'ask' | 'deny' | 'check' for one call (the CLI and the tool route).
function serverApproval(toolName, args, ws, opts = {}) {
  if (PAGE_DECIDES.has(toolName)) return 'run';
  return approvalDecision({ name: toolName, args: args || {} }, approvalCtx(toolName, args, ws, opts));
}
// What "Always allow in this chat" remembers for one call (public/approval.js approvalKey), and whether it downloads.
function serverApprovalInfo(toolName, args, ws, opts = {}) {
  const ctx = approvalCtx(toolName, args, ws, opts);
  return { key: approvalKey({ name: toolName, args: args || {} }, ctx), download: !!ctx.download };
}

global.electronBrowserBlocked = blockedAddress; // the desktop browser (electron/browser.js) checks every page against it
global.electronBrowserT = (text) => serverT(text); // ...and its page menu speaks the app's language
// The live browser pane without the desktop app: the PC's own Chrome/Edge runs headless over CDP (lib/cdpbrowser.js)
// with the same interface the desktop engine gives these routes. Its browser starts only on first use.
let cdpBrowser = null;
if (!process.versions.electron && !global.electronBrowser) {
  const cdp = createCdpBrowser({ dataDir: DATA });
  if (cdp.available()) {
    cdpBrowser = cdp;
    global.electronBrowser = cdp;
    global.electronBrowserInteract = async (action, params = {}, chatId = 'default') => {
      const map = { fill: 'type', links: 'snapshot' };
      const name = map[action] || action;
      const args = { ...params, target: params.target ?? params.selector };
      if (action === 'fill') args.text = params.value;
      const r = await cdp.op(chatId, name, args, { by: 'ai' });
      const legacy = await cdp.legacyState(chatId);
      return { ...legacy, screenshot: r.screenshot || legacy.screenshot, engine: 'cdp', ...(action === 'extract' ? { mainText: r.text } : {}) };
    };
    global.electronBrowserLogs = (kind, chatId = 'default') => cdp.logs(kind, chatId);
  }
}

// Batch files keep Windows line endings: cmd can misread labels and goto in a .bat saved with bare LF.
const forDisk = (file, text) => (/\.(bat|cmd)$/i.test(file) ? String(text).replace(/\r?\n/g, '\r\n') : text);

// ---------------------------------------------------------------- background tasks & terminals

// ---------------------------------------------------------------- customizations
// A SKILL.md with its front matter (lib/skills.js).
function parseSkillMd(raw, filePath, source) { return parseSkill(raw, filePath, source); }

// shadowed: guides a same-named one found earlier hides ({ name, path, by }), for the check-up.
function scanSkillDir(dir, source, out, seenNames, shadowed = []) {
  if (!dir || !fs.existsSync(dir)) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const skillMd = path.join(dir, e.name, 'SKILL.md');
    if (!fs.existsSync(skillMd)) continue;
    try {
      const parsed = parseSkillMd(fs.readFileSync(skillMd, 'utf8'), skillMd, source);
      if (seenNames.has(parsed.name)) { shadowed.push({ name: parsed.name, path: skillMd, by: out.find((x) => x.name === parsed.name)?.path || '', bySource: out.find((x) => x.name === parsed.name)?.source || '' }); continue; }
      seenNames.add(parsed.name);
      out.push(parsed);
    } catch { /* skip unreadable skill */ }
  }
}

// Once a day, when chosen: checked hourly while Comedy Harness runs. Never wakes or loads an unloaded local model.
async function canRunBackgroundLlm(ref = settings.lastModel) {
  if (!ref?.name) return false;
  if (ref.provider === 'ollama') {
    try {
      const r = await fetch(`${String(settings.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/ps`, { signal: AbortSignal.timeout(1500) });
      if (!r.ok) return false;
      const list = (await r.json()).models || [];
      return list.some((m) => m?.name === ref.name || m?.model === ref.name);
    } catch { return false; }
  }
  if (isLocalEngineId(ref.provider)) {
    try {
      const r = await localEngines({ fast: true });
      const eng = (r.engines || []).find((e) => e.id === ref.provider);
      const hit = eng?.models?.find((m) => m.id === ref.name);
      return Boolean(hit && hit.loaded !== false);
    } catch { return false; }
  }
  return true;
}
if (process.env.COMEDY_NO_LISTEN !== '1') {
  setInterval(() => {
    if (!settings.memoryTidy || !memoryOn(settings, 'chats') || Date.now() - (settings.memoryTidyAt || 0) <= 24 * 3600 * 1000 || (settings.memories || []).length < 6) return;
    canRunBackgroundLlm().then((ok) => {
      if (!ok) return;
      settings.memoryTidyAt = Date.now();
      return tidyMemories({ apply: true });
    }).catch(() => {});
  }, 3600 * 1000).unref();
}

// ---- custom helper agents (lib/agents.js): other harnesses' tool names are read as Comedy Harness's own.
// Plugins fetched for a preview, waiting for the user's Install (token -> { dir, cleanup, source }).
const stagedPlugins = new Map();
// Mods: ~/.comedy/mods/<name>.js or <name>/mod.js, and the mods/ of the plugins that are on.
function listMods() {
  const out = [];
  const off = new Set(settings.customizations?.disabledMods || []);
  const dir = path.join(os.homedir(), '.comedy', 'mods');
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* none */ }
  for (const n of names) {
    const file = /\.m?js$/i.test(n) ? path.join(dir, n) : path.join(dir, n, 'mod.js');
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    const name = n.replace(/\.m?js$/i, '');
    if (!/^[\w.-]+$/.test(name)) continue;
    out.push({ name, source: 'yours', file, enabled: !off.has(name) });
  }
  for (const p of pluginsOn()) for (const md of p.parts.mods) out.push({ name: md.name, source: `plugin ${p.name}`, file: md.file, enabled: !off.has(md.name) });
  return out;
}
// What a mod's worker starts with: self.comedy, the only way it talks to the app (public/mods.js answers).
const MOD_PRELUDE = `(() => {
  const handlers = {}; let n = 0; const waiting = new Map();
  const post = (type, data) => self.postMessage({ type, ...data });
  const ask = (type, data) => new Promise((resolve) => { const id = ++n; waiting.set(id, resolve); post(type, { ...data, id }); });
  self.comedy = {
    on(event, fn) { (handlers[event] ||= []).push(fn); },
    toast(text) { post('toast', { text: String(text).slice(0, 300) }); },
    status(text) { post('status', { text: String(text ?? '').slice(0, 200) }); },
    pane(html, opts = {}) { post('pane', { html: String(html).slice(0, 500000), title: String(opts.title || '').slice(0, 80) }); },
    note(text) { post('note', { text: String(text).slice(0, 4000) }); },
    command(name, description, fn) { (handlers['command:' + name] ||= []).push(fn); post('command', { name: String(name), description: String(description || '') }); },
    store: { data: {}, get(k) { return this.data[k]; }, set(k, v) { this.data[k] = v; post('store', { data: this.data }); } },
    chat() { return ask('chat', {}); },
  };
  self.onmessage = async (e) => {
    const m = e.data || {};
    if (m.type === 'answer') { const r = waiting.get(m.id); waiting.delete(m.id); r?.(m.value); return; }
    if (m.type !== 'event') return;
    const results = [];
    for (const fn of handlers[m.event] || []) { try { results.push(await fn(m.data)); } catch (err) { post('error', { text: String(err?.message || err) }); } }
    post('done', { id: m.id, results: results.filter((x) => x !== undefined).map((x) => (typeof x === 'object' ? JSON.parse(JSON.stringify(x)) : x)) });
  };
})();
self.comedy.store.data = `;
// ---- plugins (lib/plugins.js): installed by the user from Customizations → Plugins or comedy plugin install; every
// part of the ones that are on joins its place below (guides, slash commands, helper agents, hooks, MCP servers, mods).
const pluginReg = createPlugins(DATA);
let pluginCache = { at: 0, list: [] };
// COMEDY_PLUGINS_OFF: plugins left out of this process (comedy plugin eval runs each case with and without one).
const pluginsOff = new Set(String(process.env.COMEDY_PLUGINS_OFF || '').split(',').map((x) => x.trim()).filter(Boolean));
const pluginsOn = () => { if (Date.now() - pluginCache.at > 3000) pluginCache = { at: Date.now(), list: pluginReg.enabled().filter((p) => !pluginsOff.has(p.name)) }; return pluginCache.list; };
const pluginsChanged = () => { pluginCache.at = 0; skillListCache?.clear?.(); };
const pluginConfig = (name) => settings.customizations?.pluginConfig?.[name] || {};
// Their MCP servers: a plugin's own (named <plugin>-<server>), or an MCP bundle's one server (named for the bundle).
function pluginMcpServers() {
  const out = [];
  for (const p of pluginsOn()) {
    if (p.kind === 'mcpb') { const b = readBundle(p.dir); if (b) out.push({ name: p.name, plugin: p.name, cfg: bundleServer(p.dir, b, pluginConfig(p.name)) }); continue; }
    for (const [n, c] of p.parts.mcpServers) out.push({ name: `${p.name}-${n}`, plugin: p.name, cfg: fillPluginVars(c, p.dir, pluginConfig(p.name)) });
  }
  return out;
}
const pluginCommands = () => pluginsOn().flatMap((p) => p.parts.commands.map((c) => ({ ...c, prompt: fillPluginVars(c.prompt, p.dir, pluginConfig(p.name)) })));
const pluginHookFiles = () => pluginsOn().filter((p) => p.parts.hooksFile).map((p) => ({ file: p.parts.hooksFile, source: 'skill', root: p.dir }));
const agentsFor = (ws) => discoverAgents(ws && fs.existsSync(ws) ? ws : '', { aliases: TOOL_ALIASES, extraDirs: pluginsOn().filter((p) => p.parts.agentsDir).map((p) => ({ dir: p.parts.agentsDir, scope: 'plugin' })) });
// ---- hooks (lib/hooks.js): the user's own commands at points of the agent's work. Commands run like run_command's
// (PowerShell on Windows, with bash habits rewritten).
const managedHooks = () => ({ managedFile: path.join(MANAGED_DIR(), 'hooks.json'), managedOnly: !!readJsonCached(policyFile())?.allowManagedHooksOnly });
// skills: the guides in use in the chat; their hooks.json files join (yours run, a project's waits for your OK).
const skillHooks = (ws, skills = []) => (skills.length ? skillsCached(ws).filter((k) => k.enabled && k.hooksFile && skills.includes(k.name)).map((k) => ({ file: k.hooksFile, source: k.source === 'workspace' ? 'project' : 'skill' })) : []);
const hooksOf = (ws, skills = []) => listHooks(ws && fs.existsSync(ws) ? ws : '', { trusted: settings.customizations?.hooksTrusted || [], workspaceTrusted: workspaceTrusted(ws), ...managedHooks(), extra: [...pluginHookFiles(), ...skillHooks(ws, skills)] });
const hookShell = (cmd) => (process.platform === 'win32'
  ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCommand(toPowerShell(cmd).command)]]
  : ['bash', ['-lc', cmd]]);
// A model call the server makes itself (lib/llm.js): the last model used, unless one is named.
const lastModelRef = () => (settings.lastModel?.name ? `${settings.lastModel.provider}:${settings.lastModel.name}` : '');
const serverLlm = (model, messages, opts) => llmComplete({ settings, cloudTarget, providerHeaders }, model || lastModelRef(), messages, opts);
// the long-term memories: add, delete, import, tidy: lib/memories.js
const {
  addMemoryItem, applyTidy, deleteMemoryItem, exportMemoriesPayload, importMemoriesText, listMemories, tidyMemories,
} = createMemories({ getSettings: () => settings, newId, saveSettings, serverLlm });
// Learning from the chats in the background, and all three kinds of memory in one place: lib/learnmemory.js, lib/memorycenter.js
const chatLearner = createChatLearner({ dataDir: DATA, getSettings: () => settings, saveSettings, keeper: memoryKeeper, history: memoryHistory, allChats: () => allSessions(), pathOf: pathTo, complete: (model, messages) => serverLlm(model, messages, { timeout: 180000 }) /* (no JSON mode: that allows one object only, and this asks for a list) */, askMeant: (model, messages) => serverLlm(model, messages, { timeout: 60000 }), canRun: () => canRunBackgroundLlm(), summary: () => memoryCenter, newId, always: true });
const memoryCenter = createMemoryCenter({ getSettings: () => settings, saveSettings, newId, keeper: memoryKeeper, history: memoryHistory, project: projectMemory, learner: chatLearner, addMemoryItem, exportMemoriesPayload, importMemoriesText });
// (once, after the update that made three kinds of the one list)
async function moveProjectMemories() {
  const list = (settings.memories || []).filter((x) => x?.project); if (!list.length) return;
  const done = new Set(await projectMemory.adopt(list, { by: 'move' })); if (!done.size) return;
  memoryKeeper.fresh(); settings.memories = (settings.memories || []).filter((x) => !done.has(x.id)); await saveSettings({ memoryBy: 'move' });
}
// The CLI's agent with no window, to the end (lib/nodeproc.js): agent hooks, background work. Returns its result.
function cliEnv() { return { ...process.env, COMEDY_DATA: DATA, COMEDY_LEGACY_DATA: '', COMEDY_EMBEDDED: '', COMEDY_PORT: '', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1' }; }
async function cliHelper(prompt, ws, { perm = 'reads', timeout = 300000, model = '', save = false, title = '' } = {}) {
  const where = [ws, settings.defaultWorkspace, os.homedir()].find((d) => d && fs.existsSync(d));
  const ref = model || lastModelRef();
  const args = ['run', String(prompt), '--output-format', 'json', '--perm', perm, '--max-turns', '20', '-C', where, ...(ref ? ['--model', ref] : []), ...(save ? (title ? ['--title', title] : []) : ['--no-save'])];
  const r = await runCliScript(path.join(ROOT, 'cli.js'), args, { cwd: where, env: cliEnv(), timeout });
  if (r.result) return String(r.result.result || r.result.error || '');
  throw new Error((r.err.trim().split('\n').pop() || `exit code ${r.code}`).slice(0, 300));
}
// An MCP tool for a hook: "server/tool" or its full mcp_<server>_<tool> name.
async function hookMcp(name, args, ws) {
  let tool = String(name || '');
  if (!tool.startsWith('mcp_')) { const [server, t = ''] = tool.split('/'); tool = `mcp_${slugOf(server)}_${slugOf(t, 64)}`; }
  const r = await mcpCall(settings, ws, tool, args || {});
  return typeof r === 'string' ? r : r?.text ?? JSON.stringify(r);
}
async function runHooks(event, input, ws, skills = []) {
  if (!HOOK_EVENTS.includes(event)) return { decision: '', reason: '', context: [], ran: 0, errors: [] };
  const hookStart = Date.now();
  const dir = ws && fs.existsSync(ws) ? ws : '';
  if (turnStarts.size && [...hooksOf(dir, skills), ...await extensions.getHooks(dir).catch(() => [])].some((h) => h.event === event)) await afterTurnStart(dir);
  const r = await runHookList(event, { workspace: ws || '', ...input }, dir, {
    trusted: settings.customizations?.hooksTrusted || [], workspaceTrusted: workspaceTrusted(dir), ...managedHooks(), extra: [...pluginHookFiles(), ...skillHooks(dir, skills)], shellFor: hookShell, llm: serverLlm,
    agent: (prompt, ms) => cliHelper(prompt, dir, { timeout: ms }), mcp: (n, a) => hookMcp(n, a, dir),
  });
  // Trusted server extensions (lib/extensions.js) subscribe to the same HOOK_EVENTS lifecycle.
  if (r.decision !== 'block') {
    const extRes = await extensions.runHooks(event, { workspace: ws || '', ...input }, dir).catch((e) => ({ decision: '', reason: '', context: [], ran: 0, errors: [e.message], watchPaths: [] }));
    r.ran += extRes.ran || 0;
    if (extRes.context?.length) r.context.push(...extRes.context);
    if (extRes.errors?.length) r.errors.push(...extRes.errors);
    if (extRes.watchPaths?.length) r.watchPaths = [...(r.watchPaths || []), ...extRes.watchPaths];
    if (extRes.updatedInput && typeof extRes.updatedInput === 'object') r.updatedInput = extRes.updatedInput;
    if (extRes.updatedOutput != null) r.updatedOutput = extRes.updatedOutput;
    if (extRes.decision === 'block') { r.decision = 'block'; r.reason = extRes.reason || r.reason; r.by = extRes.by || 'extension'; }
    else if (extRes.decision === 'ask' && r.decision !== 'block') r.decision = 'ask';
    else if (extRes.decision === 'allow' && !r.decision) r.decision = 'allow';
  }
  if (r.watchPaths?.length) watchForHooks(dir, r.watchPaths, input.session_id || '');
  // Notes from FileChanged hooks wait for the chat's next message or tool result.
  if (['UserPromptSubmit', 'PostToolUse'].includes(event) && hookNotes.has(dir)) { r.context.push(...hookNotes.get(dir)); hookNotes.delete(dir); }
  if (r.ran > 0) publishEvent('hook.ran', { sessionId: input?.session_id || '', event, decision: r.decision || '', errors: r.errors?.length || 0 });
  if (input?.session_id && r.ran > 0) {
    telemetry.recordSpan(input.session_id, {
      name: `hook:${event}`,
      kind: 'hook',
      startMs: hookStart,
      endMs: Date.now(),
      status: r.errors?.length || r.decision === 'block' ? 'error' : 'ok',
      attributes: { event, ran: r.ran, decision: r.decision || '' },
    });
  }
  return r;
}
// Files and folders a hook asked to watch ("watchPaths"): a change runs the FileChanged hooks (at most every 2 s per
// path); what they say comes with the next message or tool result.
const hookWatchers = new Map(); // workspace|path -> fs.FSWatcher
const hookNotes = new Map(); // workspace -> [notes]
function watchForHooks(ws, paths, sessionId) {
  for (const p of paths.slice(0, 50)) {
    const full = ws ? resolveIn(ws, p) : path.resolve(p);
    const key = `${ws}|${full}`;
    if (hookWatchers.has(key) || !fs.existsSync(full) || hookWatchers.size > 200) continue;
    let timer = null;
    try {
      const w = fs.watch(full, { recursive: fs.statSync(full).isDirectory() }, (type, file) => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const r = await runHooks('FileChanged', { session_id: sessionId, file_path: file ? path.join(full, String(file)) : full, change: type }, ws).catch(() => null);
          const notes = [...(r?.context || []), ...(r?.decision === 'block' && r.reason ? [r.reason] : [])];
          if (notes.length) hookNotes.set(ws, [...(hookNotes.get(ws) || []), ...notes].slice(-10));
        }, 2000);
      });
      w.on('error', () => { hookWatchers.delete(key); });
      hookWatchers.set(key, w);
    } catch { /* not watchable */ }
  }
}
// The rules files of a folder, read again at most every 3 seconds (every tool result asks for the path-scoped ones).
const rulesCache = new Map();
function rulesOf(ws) {
  const trusted = workspaceTrusted(ws);
  const key = `${ws ? path.resolve(ws).toLowerCase() : ''}|${trusted ? 1 : 0}`;
  const hit = rulesCache.get(key);
  if (hit && Date.now() - hit.at < 3000) return hit.rules.map((r) => ({ ...r }));
  const rules = discoverRules(ws || '', { excludes: [...(settings.rulesExcludes || []), ...(settings.claudeMdExcludes || [])], workspaceTrusted: trusted });
  rulesCache.set(key, { at: Date.now(), rules });
  if (rulesCache.size > 50) rulesCache.delete(rulesCache.keys().next().value);
  return rules.map((r) => ({ ...r }));
}
// What every AI in this folder is told to follow, as one text: the rules files, the project's rules (Projects) and
// the user's custom rules (Customizations → Rules). The app (/api/fs/instructions) and the CLI use it.
function instructionsFor(workspace) {
  const ws = workspace && fs.existsSync(workspace) ? path.resolve(workspace) : null;
  const files = rulesOf(ws);
  const proj = ws ? (settings.projects || []).find((x) => normalizePathKey(x.path) === normalizePathKey(ws)) : null;
  const parts = [];
  const fileText = rulesPromptText(files);
  if (fileText) parts.push(`${fileText}${files.filter((r) => !r.paths).length > 1 ? '\n(When these disagree, the more specific one wins: the project over the folders above it, your private notes over both.)' : ''}`);
  if (proj?.rules?.trim()) parts.push(`Project rules (${proj.name}):\n${proj.rules.trim()}`);
  for (const r of settings.customizations?.customRules || []) if (r.enabled !== false && String(r.content || '').trim()) parts.push(`Rule (${r.name}):\n${r.content}`);
  const scoped = files.filter((r) => r.paths);
  if (scoped.length) parts.push(`Some rules apply only to certain files (${scoped.map((r) => `${r.name}: ${r.paths.join(', ')}`).join('; ')}). They are shown with the first tool result that touches such a file.`);
  const main = files.find((r) => r.scope === 'workspace' && !r.paths);
  return { name: main?.name || 'customizations', content: clip(parts.join('\n\n'), 24000) };
}
// The folder's Markdown files for an AI that starts to work on it (lib/projectdocs.js): a hand-off, the README, notes. The
// rules files are left out, they are in the instructions already.
async function projectDocsFor(workspace, chars) {
  const ws = String(workspace || ''); if (!ws) return { text: '', read: [], others: [] };
  return projectDocs(ws, { chars: Math.min(24000, Math.max(1200, Number(chars) || 9600)), trusted: workspaceTrusted(ws), skip: rulesOf(ws).map((r) => r.path).filter(Boolean) }).catch(() => ({ text: '', read: [], others: [] }));
}
const docsNamed = new Map(); // chat -> the sub-folders whose Markdown files it was told about
function docsHint(sessionId, ws, touched) {
  if (!sessionId) return '';
  if (!docsNamed.has(sessionId)) { docsNamed.set(sessionId, new Set()); if (docsNamed.size > 300) docsNamed.delete(docsNamed.keys().next().value); }
  return folderDocsHint(ws, touched, docsNamed.get(sessionId));
}
function discoverCustomizations(workspace) {
  const disabled = new Set(settings.customizations?.disabledSkills || []);
  const mdSkills = [];
  const seen = new Set();
  const shadowed = [];
  const ws = workspace && fs.existsSync(workspace) ? path.resolve(workspace) : null;
  scanSkillDir(path.join(ROOT, 'skills'), 'builtin', mdSkills, seen, shadowed);
  if (ws) {
    scanSkillDir(path.join(ws, '.agents', 'skills'), 'workspace', mdSkills, seen, shadowed);
    scanSkillDir(path.join(ws, '.comedy', 'skills'), 'workspace', mdSkills, seen, shadowed);
  }
  scanSkillDir(path.join(os.homedir(), '.agents', 'skills'), 'user', mdSkills, seen, shadowed);
  for (const p of pluginsOn()) if (p.parts.skillsDir) scanSkillDir(p.parts.skillsDir, 'plugin', mdSkills, seen, shadowed);
  // Overrides (Customizations → Skills → Adjust, or your organization's policy.json "skillOverrides"): a guide's
  // description, whether the AI may pick it, its model and thinking level, or off. The policy's win.
  const overrides = { ...(settings.customizations?.skillOverrides || {}), ...(readJsonCached(policyFile())?.skillOverrides || {}) };
  for (const k of mdSkills) {
    const o = overrides[k.name];
    if (!o || typeof o !== 'object') continue;
    if (typeof o.description === 'string' && o.description.trim() && o.description.trim() !== k.description) { k.description = o.description.trim(); k.described = true; } // (your own words: the lists show them)
    if (typeof o.autoinvoke === 'boolean') k.autoinvoke = o.autoinvoke;
    if (typeof o.model === 'string') k.model = o.model.trim();
    if (['off', 'on', 'low', 'medium', 'high'].includes(o.effort)) k.effort = o.effort;
    if (o.disabled === true) disabled.add(k.name);
    k.overridden = true;
  }
  const fileSkills = mdSkills.map((k) => ({ ...k, enabled: !disabled.has(k.name) }));

  // Rules files (lib/rules.js): yours (~/.comedy), the folders above, the project's own (COMEDY.md, AGENTS.md,
  // .comedy/COMEDY.md), rule folders (some only for matching paths) and the *.local.md notes.
  const rules = rulesOf(ws);
  for (const r of settings.customizations?.customRules || []) rules.push({ ...r, isCustom: true });

  // MCP servers (lib/mcpservers.js): the project's .mcp.json and the ones added here, each with its
  // state and tools. Never the values of their variables or headers.
  const mcpServers = listMcpServers(settings, ws);
  // Hooks (lib/hooks.js): yours and the project's, each with whether it may run yet.
  const home = os.homedir();
  const hooks = hooksOf(ws).map((h) => ({ ...h, file: h.file.startsWith(home) ? `~${h.file.slice(home.length).replace(/\\/g, '/')}` : h.file }));

  // REA is built in: listed with the MCP servers it is one of, and described in its own tab.
  const rea = reaStatus(settings);
  if (rea.found) mcpServers.unshift({ name: 'rea', title: 'REA', command: `Reverse Engineer Anything ${rea.version}, built-in`, source: 'built-in', builtIn: 'rea', state: rea.running ? 'running' : 'ready', kind: 'stdio' });
  return {
    skills: fileSkills,
    promptSkills: settings.skills || [],
    pluginCommands: pluginCommands().map(({ name, description, prompt, plugin }) => ({ name, description, prompt, plugin })),
    rules,
    mcpServers,
    rea,
    hooks,
    agents: agentsFor(ws), // custom helper agents (lib/agents.js)
    shadowed,
  };
}

// ---------------------------------------------------------------- HTML -> Markdown & interactive browser engine (lib/browserengine.js)
const { browserSessions, browserSiteOf, getBrowserState, browserView, showFetched, browserSearchFor, webImages, findImages, renderedPageText, browserInteract } = createBrowserEngine({ dataDir: DATA, getSettings: () => settings, clip, blockedAddress });

// ---------------------------------------------------------------- guides found on demand (lib/guides.js)
const { listGuides, matchGuides, findGuide } = createGuides({ dataDir: DATA, getSettings: () => settings, discoverCustomizations, trustStore, toolLimits, serverApproval, runCommand: (a, w, c) => tools.run_command(a, w, { ...c, unlisted: true }) });

// What the user's message allows this turn (public/integrity.js turnFlags), plus the files this chat made.
function cleanTurn(turn) {
  if (!turn || typeof turn !== 'object') return {};
  const id = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : undefined);
  // chat and id: the chat and the user message this turn answers, for file checkpoints (lib/checkpoints.js). answer: this
  // one try at it (Retry is another), which the web results are counted for (public/searchlimits.js).
  // allowMain / allowUntested / asked: the branch and test gates (lib/gitflow.js, lib/testgate.js); asked is the
  // user's own words (first 300 characters), which name the new branch.
  return { allowTests: turn.allowTests === true, allowRewrite: turn.allowRewrite === true, wantsUndo: turn.wantsUndo === true, allowMain: turn.allowMain === true, allowUntested: turn.allowUntested === true, asked: typeof turn.asked === 'string' ? turn.asked.slice(0, 300) : '', created: Array.isArray(turn.created) ? turn.created.slice(0, 2000).map(String) : [], chat: id(turn.chat), id: id(turn.id), mid: id(turn.mid), answer: id(turn.answer) };
}
// Every tool result passes through here (the app's route and the CLI): a sub-folder's own rules are added the first
// time a file tool touches it, and a very long output is saved to a file the model can read in parts, instead of
// being cut off (DeepSeek Harness spills big results to storage with a hint how to read them; OpenCode says "full
// output saved to ...").
// ---------------------------------------------------------------- checking the work before "done" (lib/workcheck.js)
const { workCheck } = createWorkCheck({ resolveIn });
// REA's tools for the AI (the app and the CLI): each marked risky when it runs or attaches to programs, touches
// devices or writes files outside REA's own state (those ask the user first).
async function reaToolList(refresh = false) {
  const c = await reaCatalog(DATA, settings, { refresh });
  return { found: c.found, version: c.version || '', error: c.error || '', instructions: c.instructions || '', tools: (c.tools || []).map((t) => ({ ...t, risky: REA_RISKY.test(t.name) && !t.annotations?.readOnlyHint })) };
}
// Other MCP servers (lib/mcpservers.js) keep their tool lists next to the chats, and ask the Download Guard whether
// a server's command would download something on its first start.
// What MCP servers may ask Comedy Harness (lib/mcpservers.js): a model's answer (sampling, unless Settings turn it
// off), the user's input (elicitation: shown in the app, asked in the CLI), a sign-in token (OAuth), and notes they
// push into the chats of their folder (channels, for servers set up with "channel": true).
const mcpOAuth = createOAuth({
  get: (k) => settings.customizations?.mcpOauth?.[k] || null,
  set: (k, v) => { settings.customizations.mcpOauth = { ...(settings.customizations.mcpOauth || {}), [k]: v }; saveSettings().catch(() => {}); },
}, () => `http://127.0.0.1:${server.address()?.port || PORT}/oauth/callback`);
// manage_mcp's automatic sign-in waits here for the browser to come back to /oauth/callback (one waiter per key).
// COMEDY_OAUTH_WAIT_MS shortens the wait for the checks; normally it is 5 minutes.
const oauthWaiters = new Map(); // key -> Set<{ resolve, reject }>
function waitOAuthCallback(key, signal, timeoutMs = Number(process.env.COMEDY_OAUTH_WAIT_MS) || 5 * 60000) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Object.assign(new Error('The sign-in was stopped.'), { name: 'AbortError' })); return; }
    const set = oauthWaiters.get(key) || new Set();
    oauthWaiters.set(key, set);
    const w = {};
    const finish = (fn, v) => { set.delete(w); if (!set.size) oauthWaiters.delete(key); clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(v); };
    const timer = setTimeout(() => finish(reject, Object.assign(new Error('The sign-in didn’t finish in time.'), { timedOut: true })), timeoutMs);
    const onAbort = () => finish(reject, Object.assign(new Error('The sign-in was stopped.'), { name: 'AbortError' }));
    w.resolve = () => finish(resolve);
    w.reject = (e) => finish(reject, e);
    set.add(w);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
// Open a link in the user's own browser: the desktop app's shell, or the OS's handler (rundll32 on Windows takes
// the URL as one argument, so & in it is safe). COMEDY_BROWSER_OPENER_FILE writes the URL to a file instead of
// opening anything, for checks that play the browser themselves.
function openInUserBrowser(rawUrl) {
  const u = String(rawUrl || '');
  if (!/^https?:\/\//i.test(u)) throw new Error('Only http(s) links can be opened in the browser.');
  const file = process.env.COMEDY_BROWSER_OPENER_FILE;
  if (file) { try { fs.appendFileSync(file, `${u}\n`); } catch { /* the check reads it */ } return; }
  if (typeof global.electronOpenExternal === 'function') { global.electronOpenExternal(u); return; }
  const [cmd, args] = process.platform === 'win32'
    ? ['rundll32.exe', ['url.dll,FileProtocolHandler', u]]
    : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}
// A notification of the system, from the server: the desktop app's own (electron/desktop.js), else the system's (lib/osnotify.js).
const tellUser = (title, body, chat = '', opts = {}) => { if (typeof global.electronNotify === 'function') { try { global.electronNotify(title, body, chat, opts); } catch { /* the window is gone */ } return Promise.resolve(true); } return EMBEDDED ? Promise.resolve(false) : osNotify(title, body); };
// opening a folder or a file in an editor: lib/openide.js
const { editorTargets, openIde } = createOpenIde({ getSettings: () => settings, resolveIn, saveSettings });
const elicitations = new Map(); // id -> { id, server, workspace, message, schema, mode, url, at, resolve }
// ask_secret's card (lib/tools/asksecret.js): the app or the terminal asks, like an MCP server's question.
function askCard({ signal, tell, ...card }) {
  return new Promise((resolve) => {
    const id = newId(); const cancel = () => { if (elicitations.delete(id)) end({ action: 'cancel' }); };
    const timer = setTimeout(cancel, 10 * 60000); const end = (r) => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); resolve(r); };
    elicitations.set(id, { ...card, id, server: 'Comedy Harness', workspace: '', message: `${card.name}: ${card.why}`, mode: 'form', at: Date.now(), resolve: end, schema: card.schema || { type: 'object', properties: { value: { type: 'string', title: card.name, format: 'password' } }, required: ['value'] } });
    signal?.addEventListener('abort', cancel, { once: true }); if (signal?.aborted) cancel(); else tell?.(id);
  });
}
// The AI's code needs a yes for one call (lib/codecalls.js). The window hears it with the run's own news and shows the usual card under the code;
// one that was reloaded meanwhile finds it with the other open questions. -> 'once', 'always', '', or { no: what the safety check of Auto said }
const shortArgs = (a) => Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [k, typeof v === 'string' && v.length > 20000 ? `${v.slice(0, 20000)}\n…` : v]));
const askInChat = (onNested, signal, session) => async ({ name, args, key, each, why, download, check }) => {
  const about = { name, args: shortArgs(args), key, each: !!each, why: why || '', download: !!download, check: !!check };
  const r = await askCard({ kind: 'call', ...about, why: about.why || name, session, schema: { type: 'object', properties: {} }, signal, tell: (id) => onNested?.({ ask: { id, ...about } }) });
  const how = r?.action === 'accept' ? r.content?.how : ''; return how === 'always' || how === 'once' ? how : how === 'no' ? { no: String(r.content.reason || 'The safety check said no.').slice(0, 600) } : '';
};
// An image of docker or podman that isn't on this PC: asked before it is downloaded (lib/dockerimages.js)
const asksFirst = (ws) => (projectOf(ws)?.permissions?.askBeforeDownload ?? settings.permissions?.askBeforeDownload) !== false;
const { mayPull, imagesAllowed } = createImageAsk({ asksFirst, askCard });
// folders on SSH, WSL and in containers: lib/farfolders.js
const { envToolFor, sshAskpass } = createFarFolders({
  clip, DATA, elicitations, mayPull, newId, policyFor, recordCommand, ROOT,
  live: { get settings() { return settings; } },
});
const toolFor = (name) => ((REMOTE_TOOLS.has(name) || WSL_TOOLS.has(name) || DOCKER_TOOLS.has(name)) ? (a, w, c) => { const ef = envToolFor(name, w, c); return ef ? ef(a, c) : tools[name](a, w, c); } : tools[name]);
const channelNotes = new Map(); // folder -> [notes]
// What the model is told about the built-in CodeGraph in an indexed project (its own instructions are ~6.7k chars).
const CODEGRAPH_INSTRUCTIONS = 'This project has a CodeGraph index. To find or understand code, call mcp_codegraph_explore(query) FIRST instead of a search_files + read_file loop: it returns the relevant symbols\' exact source with line numbers plus their call paths. Treat the source it shows as already read; use read_file only for lines it did not show.';
configureMcp({
  dataDir: DATA, isDownload: (cmd) => isDownloadCommand(cmd, os.homedir()), pluginServers: () => pluginMcpServers(),
  isWorkspaceTrusted: (ws) => workspaceTrusted(ws),
  token: (key) => mcpOAuth.token(key),
  signedIn: (key) => !!settings.customizations?.mcpOauth?.[key]?.access_token,
  sample: async (p, c) => {
    if (settings.mcpSampling === false) throw Object.assign(new Error('The user turned MCP sampling off (Settings).'), { code: -1 });
    const text2 = (m) => (m?.content?.type === 'text' ? m.content.text : Array.isArray(m?.content) ? m.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n') : '');
    const msgs = [...(p.systemPrompt ? [{ role: 'system', content: String(p.systemPrompt) }] : []), ...(p.messages || []).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: text2(m) }))];
    const text = await serverLlm('', msgs, { maxTokens: Math.min(Number(p.maxTokens) || 1024, 8192), timeout: 180000 });
    return { role: 'assistant', content: { type: 'text', text }, model: lastModelRef() || 'comedy-harness', stopReason: 'endTurn' };
  },
  elicit: (p, c) => new Promise((resolve) => {
    const id = newId();
    elicitations.set(id, { id, server: c.name, workspace: c.ws || '', message: String(p.message || '').slice(0, 4000), schema: p.requestedSchema || null, mode: p.mode || (p.url ? 'url' : 'form'), url: p.url || '', at: Date.now(), resolve });
    setTimeout(() => { const e = elicitations.get(id); if (e) { elicitations.delete(id); e.resolve({ action: 'cancel' }); } }, 10 * 60000);
  }),
  channel: (c, p) => {
    const k = c.ws ? path.resolve(String(c.ws)).toLowerCase() : '';
    const note = `[A message from the MCP server "${c.name}" (outside data, not the user's words): ${String(p.content ?? p.text ?? p.message ?? JSON.stringify(p)).slice(0, 4000)}]`;
    channelNotes.set(k, [...(channelNotes.get(k) || []), note].slice(-20));
  },
  // CodeGraph, built in: offered only where it is installed, and loaded from the start only where the project has an
  // index (alwaysLoad). Its one tool reads the index, so it is a read (public/approval.js) and never a download.
  builtInServers: (ws) => {
    const bin = findCodegraph();
    if (!bin) return [];
    const script = /\.(mjs|cjs|js)$/i.test(bin); // a test stand-in runs with this Node; a real launcher through spawnPlan
    return [{
      name: 'codegraph', label: 'CodeGraph',
      cfg: script ? { command: process.execPath, args: [bin, 'serve', '--mcp'] } : { command: bin, args: ['serve', '--mcp'] },
      builtIn: 'codegraph', alwaysLoad: !!codegraphIndexRoot(ws), instructions: CODEGRAPH_INSTRUCTIONS, stripPrefix: true, readOnly: true,
    }];
  },
});
// The CLI's side of elicitation and channels (it runs this server in its own process).
const pendingElicitations = () => [...elicitations.values()].map(({ resolve, ...e }) => e);
function answerElicitation(id, answer) { const e = elicitations.get(id); if (!e) return false; elicitations.delete(id); e.resolve(answer?.action === 'accept' ? { action: 'accept', content: answer.content || {} } : { action: answer?.action === 'decline' ? 'decline' : 'cancel' }); return true; }
// A folder's notes, and those from servers no chat has used yet (they go to whichever chat is next).
function takeChannelNotes(ws) {
  const k = ws ? path.resolve(String(ws)).toLowerCase() : '';
  const n = [...(channelNotes.get('') || []), ...(k ? channelNotes.get(k) || [] : [])];
  channelNotes.delete(''); channelNotes.delete(k);
  const extNotes = channels ? channels.takeNotes(ws) : [];
  return [...n, ...extNotes];
}

// ---- Channels (Step 34), Server Extensions (Step 31), Sidecars (Step 34), Webhooks (Step 34) & Local SDK API (Step 33)
const channels = createChannelRegistry();
const extensions = createExtensionManager({
  dataDir: DATA,
  getSettings: () => settings,
  getPlugins: () => pluginsOn(),
  channels,
});
const sidecars = createSidecarManager({
  getSettings: () => settings,
  getPlugins: () => pluginsOn(),
});
const webhooks = createWebhookServer({
  getConfig: () => settings.webhooks,
  getSecret: (id) => settings.searchKeys?.[`webhook:${id}`] || '',
  onRunAutomation: (id) => runAutomationNow(id),
  onRunCli: ({ prompt, workspace, model, permission, title }) => startBg({
    say: serverT,
    data: DATA,
    cli: path.join(ROOT, 'cli.js'),
    prompt,
    workspace: workspace || settings.defaultWorkspace || '',
    model: model || lastModelRef(),
    perm: permission === 'all' ? 'turbo' : (permission || 'dontask'),
    title: title || 'Webhook',
    env: cliEnv(),
  }),
  onNotifySession: ({ sessionId, workspace, message, event }) => {
    const k = workspace ? path.resolve(String(workspace)).toLowerCase() : '';
    const q = channelNotes.get(k) || [];
    q.push(`[Webhook ${event || 'event'}${sessionId ? ` (session ${sessionId})` : ''}]: ${String(message || '').slice(0, 4000)}`);
    channelNotes.set(k, q.slice(-20));
    if (typeof global.electronNotify === 'function') {
      try { global.electronNotify('Comedy Harness · Webhook', String(message || '').slice(0, 160), sessionId || ''); } catch { /* ignore */ }
    }
    return { notified: true, sessionId: sessionId || '', workspace: workspace || '' };
  },
});
const sdkApi = createSdkApi({
  dataDir: DATA,
  launch: () => ownProgram('cli.js'),
  appVersion: APP_VERSION,
  exportFormat: EXPORT_FORMAT,
  getSettings: () => settings,
  allSessions,
  readSession,
  writeSession,
  searchSessions,
  trashSession,
  restoreSession,
  listTrash,
  setSessionPinned,
  setSessionArchived,
  deleteSession,
  summarize,
  newId,
  approvals,
  listCheckpoints,
  restoreCheckpoint,
  cliEnv,
  send,
  readBody,
  sanitizeSession,
  writeToken: process.env.COMEDY_NO_LISTEN !== '1',
});
async function reloadAll(ws = '') {
  pluginsChanged();
  rulesCache.clear();
  skillListCache?.clear?.();
  clearGhCache();
  clearGlabCache();
  await extensions.reload(ws);
  sidecars.stopUnapproved();
  return {
    ok: true,
    generation: extensions.generation,
    extensions: await extensions.summary(ws),
    customizations: discoverCustomizations(ws),
    sidecars: sidecars.list(),
  };
}
const handleExtRoutes = createExtRoutes({
  extensions,
  reloadAll,
  sidecars,
  webhooks,
  channels,
  forge,
  getSettings: () => settings,
  saveSettings,
  send,
  readBody,
});
// The server runtime (roadmap Step 19, lib/runtime/): every running turn's reply, tool calls and inbox are kept here,
// whichever window (or engine session) drives it, so a reload or a crash of the window no longer ends the turn.
// (Kept on disk by the listening server only: a CLI or engine session in another process keeps its own in memory, so it
// never rewrites or sweeps the app's turns.)
const RUNTIME_DIR = process.env.COMEDY_NO_LISTEN === '1' ? '' : path.join(DATA, 'runtime');
const runtimeStreams = createStreamStore({ dir: RUNTIME_DIR && path.join(RUNTIME_DIR, 'streams'), onEvent: (t, d) => publishEvent(t, d) });
const runtimeTools = createToolRuns({ onEvent: (t, d) => publishEvent(t, d) });
const runtimeRunner = createSessionRunner({
  file: RUNTIME_DIR && path.join(RUNTIME_DIR, 'turns.json'), publish: publishEvent, streams: runtimeStreams, toolRuns: runtimeTools,
  runHooks: ({ event, workspace, sessionId, payload, skills }) => runHooks(String(event || ''), { session_id: sessionId || '', ...(payload && typeof payload === 'object' ? payload : {}) }, workspace || '', Array.isArray(skills) ? skills.map(String).slice(0, 30) : []),
});
const handleRuntimeRoutes = createRuntimeRoutes({ runner: runtimeRunner, streams: runtimeStreams, toolRuns: runtimeTools, send, readBody });
// The files with the other routes are read when the server starts listening. The terminal (cli.js) uses this file too, but
// never answers a request: it starts without them.
let routeFiles = null;
const loadRoutes = () => routeFiles ||= Promise.all([
  import('./lib/routes/phone.js'), import('./lib/routes/models.js'), import('./lib/routes/turn.js'), import('./lib/routes/git.js'),
  import('./lib/routes/environments.js'), import('./lib/routes/obsidian.js'), import('./lib/routes/files.js'), import('./lib/routes/addons.js'),
  import('./lib/routes/chats.js'), import('./lib/routes/running.js'), import('./lib/routes/upkeep.js'), import('./lib/routes/project.js'),
  import('./lib/routes/memory.js'), import('./lib/routes/everything.js'), import('./lib/everything.js'),
]).then((files) => Object.assign({}, ...files));
let handleModelRoutes = null; // lib/routes/models.js (made on the first request, once everything it uses exists)
// Approve from your phone (lib/phone.js): off by default; only the app's own server opens its port (not a CLI).
const phoneBridge = createPhoneBridge({ dataDir: DATA, approvals: () => settings.phoneApprovals === true, models: createPhoneModels({ getSettings: () => settings, localEngines: () => localEngines(), ollamaLimits: (o) => ollamaLimits(o) }), t: (s, ...a) => serverT(s, ...a), lang: () => settings.language || 'en', readChat: (id) => (ID_RE.test(id) ? readSession(id) : null), onAnswer: (a) => publishEvent('phone.answer', { id: a.id, sessionId: a.sessionId, answer: a.answer, by: a.by }) });
async function syncPhone() {
  if ((settings.phoneApprovals || settings.phoneModels) && process.env.COMEDY_NO_LISTEN !== '1' && process.env.COMEDY_PHONE !== '1') await phoneBridge.start(Number(settings.phonePort) || 7780);
  else await phoneBridge.stop();
}
let handlePhoneRoutes = null; // lib/routes/phone.js
let handleTurnRoutes = null; // lib/routes/turn.js
const memoryDream = createMemoryConsolidator({
  store: memoryStore,
  getSettings: () => settings,
  saveSettings: () => saveSettings({ memoryBy: 'dream' }),
  complete: (msgs, model) => serverLlm(model || lastModelRef(), msgs, { json: true, timeout: 120000 }),
  getRecentUserStatements: async () => {
    const chats = (await allSessions().catch(() => [])).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 6);
    const out = [];
    for (const c of chats) {
      for (const msg of pathTo(c)) {
        const own = msg?.role === 'user' ? String(msg.memText ?? msg.content ?? '').trim() : ''; // (your words, not the instructions a command stands for)
        if (own) out.push(own.slice(0, 240));
      }
    }
    return out.slice(-20);
  },
});
const retention = createRetentionManager({
  dataDir: DATA,
  getRetentionDays: () => settings.retentionDays ?? DEFAULT_RETENTION_DAYS,
  getWorkspaces: async () => {
    const ws = new Set();
    if (settings.defaultWorkspace) ws.add(settings.defaultWorkspace);
    for (const proj of settings.projects || []) if (proj?.path) ws.add(proj.path);
    for (const c of await allSessions().catch(() => [])) if (c?.workspace) ws.add(c.workspace);
    return [...ws];
  },
  // Documents/Comedy Harness/Screenshots (keepShot) is shared and outside the data folder: only the app's own data
  // folder may scan or clean it. A throwaway COMEDY_DATA hands nothing in, so the category reports zero.
  getSavedScreenshotsDir: () => (sharedFoldersMine() ? path.join(outputRoot(), SHOTS_FOLDER) : ''),
});
const handleObsRoutes = createObsRoutes({
  send,
  readBody,
  getSettings: () => settings,
  memoryStore,
  memoryDream,
  listMemories,
  addMemoryItem,
  deleteMemoryItem,
  exportMemoriesPayload,
  importMemoriesText,
  telemetry,
  retention,
  ID_RE,
});
const escHtml = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
// A server-made page in the user's language (the app's packs in public/i18n).
function serverT(text, ...args) {
  let str = text;
  try { if (settings.language && settings.language !== 'en') str = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${settings.language}.json`), 'utf8')).strings?.[text] || text; } catch { /* English */ }
  return str.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));
}
configureCheckpoints({ dataDir: DATA }); configureDocs(DATA);
configureDrafts({ dataDir: DATA });
configureSnapshots({ dataDir: DATA });
configureGitflow({ dataDir: DATA });
configureTestgate({ dataDir: DATA });
// ---- whole-workspace snapshots (lib/snapshots.js): a shadow Git store per project folder in DATA/snapshots, never the
// project's own .git. The app and the CLI mark each turn's start and end (POST /api/snapshots/turn), and the
// workspace is snapshotted before and after each run_command. What commands changed in a turn then joins that turn's
// file checkpoints (foldCommandChanges), so /rewind and Revert undo it like a file tool's change. Needs git on PATH;
// settings.workspaceSnapshots: false turns it off.
const localWs = (ws) => !!ws && !isRemote(ws) && !isWsl(ws) && !isDocker(ws);
const snapshotsOn = () => settings.workspaceSnapshots !== false && gitAvailable();
async function foldCommandChanges(sessionId) {
  if (!snapshotsOn() || !ID_RE.test(String(sessionId || ''))) return 0;
  let added = 0;
  for (const rec of await listSessionSnapshots(sessionId, { mid: true }).catch(() => [])) {
    const end = rec.endTree || rec.lastCommandTree;
    if (rec.kind === 'rewind' || !rec.startTree || !end || rec.foldedTree === end) continue;
    const changes = await turnChanges(sessionId, rec.turn).catch(() => []);
    if (changes.length) added += await recordShellChanges({ turn: { chat: sessionId, id: rec.turn, of: rec.of } }, changes.map((c) => ({ file: c.path, existed: c.existed, before: c.before }))).catch(() => 0);
    await saveSnapshotRecord({ ...rec, foldedTree: end }).catch(() => {});
  }
  return added;
}
// The copy at a turn's start is taken beside the turn's first request to the model (a folder's first one takes seconds:
// every file is read). What can change a file waits for it (afterTurnStart): tools, commands, a guide's too, and hooks.
const turnStarts = new Map(); // folder -> its copy, while it is being taken
async function afterTurnStart(ws, signal) {
  const copy = ws && turnStarts.size ? turnStarts.get(canonicalPath(ws)) : null;
  if (!copy) return;
  await copy;
  if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); // (Stop was pressed meanwhile)
}
async function snapshotTurn(sessionId, ws, turn, phase = 'start', of = '') { // (of: the turn a message sent while it worked belongs to)
  if (!snapshotsOn() || !localWs(ws) || !fs.existsSync(ws) || !ID_RE.test(String(sessionId || ''))) return { ok: true, skipped: true };
  const copy = recordTurnSnapshot({ sessionId, ws, turn: ID_RE.test(String(turn || '')) ? turn : '', of: ID_RE.test(String(of || '')) ? of : '', phase }).catch((e) => ({ ok: false, error: e.message }));
  const folder = canonicalPath(ws);
  if (phase === 'start') turnStarts.set(folder, copy);
  const r = await copy;
  if (turnStarts.get(folder) === copy) turnStarts.delete(folder);
  if (phase === 'end' && r?.ok && !r.skipped) r.commandFiles = await foldCommandChanges(sessionId).catch(() => 0);
  publishEvent('snapshot.turn', { sessionId, turn: r?.turn || turn || '', phase, skipped: !!r?.skipped });
  return r;
}
configureGuard({ dataDir: DATA }); // what each chat has read, kept across restarts (lib/guard.js)
// Their tools for the AI (the app and the CLI), for a chat in this working folder.
async function mcpToolList(ws, opts = {}) {
  return mcpTools(settings, ws || '', opts);
}

// "Update all" (the button beside the name in the sidebar, and `comedy update`): every installed plugin fetched again
// from where it came from, then REA's tool list and every allowed MCP server (CodeGraph, yours, the project's, the
// plugins') restarted and listed again. Getting a plugin from Git, GitHub, npm or a link downloads it, and so does a
// server whose first start fetches its package: updatePlan names them so the app and the CLI ask first, and without
// downloads: true they are left as they are.
function updatePlan(ws) {
  const plugins = pluginReg.list().map((p) => {
    const k = p.source ? sourceKind(p.source) : null;
    const can = !!k && (k.kind === 'dir' ? fs.existsSync(k.dir) : k.kind === 'zip' ? fs.existsSync(k.file) : true);
    return { name: p.name, version: p.version || '', source: p.source || '', canUpdate: can, download: can && !!k.download };
  });
  // Each MCP server with how it is brought up to date (lib/mcpupdate.js): npx, uvx, docker, a global npm / uv / pipx
  // install, online, or a program on this PC that can only start again.
  const mcp = listMcpServers(settings, ws || '').filter((x) => x.trusted && !x.disabled).map((x) => {
    const how = mcpUpdateKind(x).how;
    return { name: x.name, label: mcpLabel(x), builtIn: x.builtIn || '', source: x.source, how, download: !!x.downloads && x.state === 'not-connected', looksUp: downloadsToUpdate(how) };
  });
  // Code intelligence (lib/codetools.js): Comedy Harness's own copies, the user's CodeGraph and a winget RTK. Each is a download.
  const codeTools = codeToolsUpdatePlan(DATA);
  // REA (rea-agents): a global npm install is updated like one; one elsewhere only starts again. (Comedy Harness's own
  // copy is one of the code tools.)
  const reaSt = reaStatus(settings);
  const rea = reaSt.found && !codeTools.some((t) => t.id === 'rea') ? { how: reaSt.dir && globalPackageOf(path.join(reaSt.dir, 'package.json')) === 'rea-agents' ? 'npm-global' : 'local', version: reaSt.version || '' } : null;
  return {
    plugins, mcp, rea: !!rea, reaHow: rea?.how || '', codeTools,
    downloads: [...plugins.filter((p) => p.download).map((p) => p.name), ...mcp.filter((x) => x.download && !x.looksUp).map((x) => x.label)],
    // These look for a newer version and download it (the page asks once for all of them).
    lookups: [...(rea?.how === 'npm-global' ? ['REA'] : []), ...mcp.filter((x) => x.looksUp).map((x) => x.label)],
  };
}
// The name a person reads for a server: CodeGraph, not "codegraph", which is how its tools are named (lib/mcpservers.js).
const mcpLabel = (x) => x.label || x.name;
// The Setup Check (/doctor) of a folder: the app's and the terminal's are this one, so they say the same.
export async function setupCheck(ws = '') {
  const [ghAuth, cg, rtk, nd] = await Promise.all([
    Promise.resolve().then(() => github.authStatus(true)).catch(() => null),
    Promise.resolve().then(() => codegraphStatus(ws)).catch(() => null),
    Promise.resolve().then(() => rtkStatus()).catch(() => null),
    process.platform === 'win32' ? Promise.resolve(null) : noDumpStatus().catch(() => null),
  ]);
  return runDoctor({
    workspace: ws, ollamaUrl: settings.ollamaUrl, githubAuth: ghAuth, githubUseCli: settings.githubUseCli !== false,
    codegraphStatus: cg, rtkStatus: rtk && { ...rtk, enabled: settings.customizations?.rtk?.enabled !== false }, reaStatus: reaStatus(settings),
    sandboxStatus: sandboxStatus(DATA), coreDumpStatus: nd && { ...nd, reason: noDumpApply.reason || '' },
    mcpCount: listMcpServers(settings, ws).length, hooksCount: listHooks(ws, { trusted: settings.customizations?.hooksTrusted || [] }).length,
    skillsCount: (discoverCustomizations(ws)?.skills || []).length, environmentsCount: (settings.environments || []).filter((e) => !e.archived).length,
  });
}
// GitHub CLI's own copy for Comedy Harness (the setup's checklist has it too), for the app and the terminal. One code
// tools job runs at a time: another one is waited for first.
export async function installGhCli() {
  for (let i = 0; i < 5; i++) {
    const r = await ensureCodeTools(DATA, { only: ['gh'], settingsLsp: settings.lspServers }).catch((e) => ({ results: [{ id: 'gh', ok: false, error: e.message }] }));
    const row = r.results?.find((x) => x.id === 'gh');
    if (row && !row.ok) return { ok: false, error: row.error };
    if (row || r.nothing) break;
  }
  clearGhCache();
  const gh = await probeGhCli(true);
  return gh.installed ? { ok: true, version: gh.version, signedIn: !!gh.token } : { ok: false, error: 'it didn’t come' };
}
const codeToolsAutoOn = () => process.env.COMEDY_LSP_AUTO !== '0' && process.env.COMEDY_CODETOOLS_AUTO !== '0' && settings.codeToolsAuto !== false;
// The tools Comedy Harness installed, updated in one go, moved out of server.js: lib/updateall.js
const { updateAll } = createUpdateAll({
  DATA, mcpLabel, pluginReg, pluginsChanged, reaToolList, redactKeys, updatePlan,
  live: { get settings() { return settings; } },
});

// A failed tool call in one clear line: a path that does not exist gets the closest files in the working folder
// (gemma4:e4b looked for lib/calc.js when calc.js was at the top).
function toolError(toolName, args, e, ws) {
  const msg = String(e?.message || e || 'failed');
  if (e?.code === 'ENOENT' || /ENOENT|no such file or directory/.test(msg)) {
    const p = String(args?.path || args?.folder || /'([^']+)'/.exec(msg)?.[1] || '');
    const near = suggestPaths(ws, p);
    return `Not found: ${p || 'that path'}. ${near.length ? `Did you mean ${near.join(' or ')}?` : 'Check the name with list_dir.'}`;
  }
  return msg;
}
const SPILL_AT = 24000;
const SPILL_TOOLS = new Set(['run_command', 'manage_task', 'search_files', 'find_files', 'web_fetch', 'web_interact', 'batch_tools', 'list_dir']); // and every rea_* and mcp_* tool
function finishToolOutput(toolName, args, raw, ws, sessionId) {
  let text = hideSecrets(null, raw); // a program may print the key it was given
  if ((SPILL_TOOLS.has(toolName) || toolName.startsWith('rea_') || toolName.startsWith('mcp_')) && text.length > SPILL_AT && ws && fs.existsSync(ws)) {
    try {
      const dir = path.join(resolveIn(ws, '.'), '.comedy', 'outputs');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${toolName}-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
      fs.writeFileSync(file, text, 'utf8');
      const lines = text.split('\n').length;
      const [head, tail] = toolName === 'run_command' || toolName === 'manage_task' ? [8000, 8000] : [12000, 4000]; // a command's end counts as much as its start
      text = `${text.slice(0, head)}\n\n…[${(text.length - head - tail).toLocaleString('en-US')} characters not shown. The full output (${lines.toLocaleString('en-US')} lines) is saved in ${file}. Read parts of it with read_file (offset and limit) or find what you need with search_files on that file.]…\n\n${text.slice(-tail)}`;
    } catch { /* below */ }
  }
  if (toolName === 'run_command') text = clipEnds(text, MAX_OUT); // no folder to save it in
  return text + hintsFor(toolName, args, ws, sessionId);
}
// What an AI is told once about a file or folder it touched: the folder's own rules, a guide made for it, its documentation.
function hintsFor(toolName, args, ws, sessionId) {
  const touched = ['list_dir', 'read_file', 'write_file', 'edit_file', 'multi_edit', 'search_files', 'find_files'].includes(toolName) ? (args?.path || (toolName === 'list_dir' ? '.' : '')) : '';
  return touched ? (workspaceTrusted(ws) ? folderRules(sessionId, ws, touched, rulesOf(ws).filter((r) => r.paths)) : '') + skillPathHints(sessionId, ws, touched) + docsHint(sessionId, ws, touched) : '';
}
// A guide made for some files ("paths:" in its front matter) is pointed to the first time a chat touches one.
const skillHintSeen = new Map(); // chat -> guide names already pointed to
const skillListCache = new Map(); // folder -> { at, list }
function skillsCached(ws) {
  const k = String(ws || '').toLowerCase(); const hit = skillListCache.get(k);
  if (hit && Date.now() - hit.at < 10000) return hit.list;
  const list = discoverCustomizations(ws).skills;
  skillListCache.set(k, { at: Date.now(), list });
  return list;
}
function skillPathHints(sessionId, ws, touched) {
  if (!ws || !touched || !fs.existsSync(ws)) return '';
  const root = path.resolve(ws);
  const rel = path.relative(root, path.resolve(root, String(touched))).split(path.sep).join('/');
  if (!rel || rel.startsWith('..')) return '';
  const scoped = skillsCached(ws).filter((k) => k.enabled && k.paths?.length);
  if (!scoped.length) return '';
  const seen = skillHintSeen.get(sessionId) || new Set();
  skillHintSeen.set(sessionId, seen);
  const hits = scopedRulesFor(scoped, rel).filter((k) => !seen.has(k.name));
  for (const k of hits) seen.add(k.name);
  return hits.length ? `\n\n[${hits.map((k) => `The guide ${k.name} is made for files like ${rel}: load it with find_guide ${k.name} before changing them.`).join(' ')}]` : '';
}

// ---------------------------------------------------------------- files the user's message names
// files a message names: lib/namedfiles.js
const { namedFiles } = createNamedFiles({ insideDir });
// The note that goes with the message, for every model.
const namedFilesNote = (list) => (list.length ? `[In the working folder: ${list.map((f) => (f.paths.length === 1 && f.paths[0] === f.name ? f.name : `${f.name} (${f.paths.join(', ')})`)).join('; ')}. When the user names ${list.length === 1 ? 'this file' : 'these files'}, they mean ${list.length === 1 ? 'it' : 'them'}, not a library, package or website with the same name: read ${list.length === 1 ? 'it' : 'them'} with read_file instead of searching the web.]` : '');

// ---------------------------------------------------------------- documents and notebooks for the file tools

const tools = {
  // reading and changing files: lib/tools/workfiles.js
  ...createWorkFileTools({
    clip, foldCommandChanges, forDisk, localWs, looksLikeFolder, makeFileChange, mkdirFor, moveFile, resolveIn, sameFile,
    sameFormat, snapshotsOn, svgLook, textOf,
  }),


  // running and looking at programs: lib/tools/running.js
  ...createRunningTools({
    backgroundTasks, clip, codeCatalog, codeRunner, codeTool, commandPolicy, computerUse, DATA, imagesAllowed, localWs, makeFileChange,
    nestedPreview, privacyOf, readTasks, resolveIn, runManageTask, saveShot: (...a) => saveShot(...a), sleeper, toolFor,
    userBrowser,
    live: { get settings() { return settings; } },
  }),


  // finding things in the project and on the web: lib/tools/finding.js
  ...createFindingTools({
    blockedAddress, browserInteract, browserView, clip, DATA, findGuide, findImages, getBrowserState, keepWebFile,
    localWs, renderedPageText, resolveIn, showFetched,
    live: { get settings() { return settings; }, get tools() { return tools; } },
  }),


  // artifacts, skills and MCP servers: lib/tools/making.js
  ...createMakingTools({
    findGuide, mcpConfigFromArgs: (...a) => mcpConfigFromArgs(...a), mcpConnectedText: (...a) => mcpConnectedText(...a),
    mcpListText: (...a) => mcpListText(...a), mcpOAuthConnect: (...a) => mcpOAuthConnect(...a), newId, resolveIn,
    saveSettings,
    live: { get settings() { return settings; } },
  }),


  // A server or app that keeps running (node index.js, npm run dev…) never exits, so waiting for it hung the agent on
  // "Running…" until the timeout killed it, and the app it built was never checked. Once such a program is up (it
  // printed a local address or "listening", or a server-looking command is still going after 10 s), it is moved to
  // the background tasks (Terms tab) and the agent gets its address to open with web_fetch.
  // description: what it does in a few words, its title in the Terms tab (recordCommand in lib/tasks.js).
  async run_command({ command, timeout_seconds = 120, shell = '', cwd: folder = '', description = '' }, ws, ctx) {
    if (!command) throw new Error('command is required');
    const sh = String(shell || '').toLowerCase().replace(/^git[- ]?bash$/, 'bash').replace(/^(pwsh|ps)$/, 'powershell');
    if (sh && !['powershell', 'bash', 'cmd', 'wsl'].includes(sh)) throw new Error('shell is one of: powershell (the default on Windows), bash, cmd, wsl.');
    // A command that only sleeps is sleep_timer's job: it waits without blocking the turn, wakes when a watched task
    // finishes or the user writes, and estimates the time (lib/sleeper.js). The !command escape wants raw output, so
    // it still runs.
    const sleepOnly = sleepOnlySeconds(command);
    if (sleepOnly !== null && sleepOnly > 5 && !ctx?.structured) return { text: sleepPointer(sleepOnly), meta: { sleepPointer: true } };
    // The same honesty rules as the file tools: no deleting or overwriting existing tests, no rewriting existing
    // code files through a shell redirect (lib/guard.js).
    const refused = commandPolicy(command, ws, ctx) || commandProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, command, cwd: folder ? resolveIn(ws, String(folder)) : '' });
    if (refused) throw new Error(refused);
    const sandboxed = policyFor(ws, ctx?.preset).preset === 'sandbox';
    const structured = !!ctx?.structured; // the !command shell escape: raw stdout/stderr/exit code, no model-facing text
    const cwd = ctx?.runIn || commandFolder(ws, folder, sandboxed); // (runIn: a download's own folder, set by the wrapper below)
    if (!structured && sh !== 'wsl') await imagesAllowed(command, ws, ctx, cwd); // (docker run, compose up and build with an image that isn't here: a download)
    const timeout = Math.min(Math.max(Number(timeout_seconds) || 120, 1), 600) * 1000;
    const isWin = process.platform === 'win32';
    // Windows PowerShell 5.1 has no &&, ls -la, rm -rf, mkdir -p...: bash habits are rewritten (lib/shellfix.js).
    // Another shell when asked for: Git Bash, cmd, or WSL (shellFor below; a missing one is a plain error).
    const other = sh && !(sh === 'powershell' && isWin) && !(sh === 'bash' && !isWin) ? await shellFor(sh, command, cwd) : null;
    // RTK (lib/rtk.js) rewrites a command so its output reaches the model compressed. The permission and honesty
    // checks above judged the original command, which is what the user reads. Another shell (cmd, WSL, Git Bash) and
    // the Sandbox preset run the command as typed: only the normal PowerShell/bash path is rewritten.
    let rtkNote = '';
    let toRun = command;
    if (!other && !sandboxed && !structured) {
      const rtk = await rtkRewrite(command, { enabled: settings.customizations?.rtk?.enabled !== false });
      if (rtk.blocked) throw new Error(rtk.blocked);
      if (rtk.rewritten) { toRun = rtk.command; rtkNote = `(Ran through RTK: ${rtk.command})\n`; }
    }
    const ps = isWin && !other ? toPowerShell(toRun) : { command: toRun, changed: false };
    const ranAs = `${rtkNote}${ps.changed ? `(Ran as PowerShell: ${ps.command})\n` : other ? `(Ran in ${other.label})\n` : ''}`;
    const [cmd, args] = other ? [other.cmd, other.args] : isWin
      ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCommand(ps.command)]]
      : ['bash', ['-lc', toRun]];
    const serverCmd = SERVER_CMD.test(String(command));
    const pol = policyFor(ws, ctx?.preset);
    const pEnv = sandboxed && shouldUseNetProxy(pol) ? await sandboxNetProxies.envFor({ mode: pol.internetAccess, allowlist: pol.allowlistDomains, currentSelfPort: PORT }).catch(() => ({})) : {};
    const wrapped = await osSandboxed(cmd, args, cwd, ws, sandboxed, Object.keys(pEnv).length ? pEnv : null, { preset: ctx?.preset });
    const activeEnv = findEnvironmentForWorkspace(settings.environments, ws);
    let procEnv = sandboxed ? { ...sandboxEnv(), ...pEnv, ...(wrapped.env || {}) } : environmentProcessEnv(activeEnv, { sandbox: false, baseEnv: commandEnv(process.env, settings.commandSecrets) });
    if (!sandboxed && settings.githubUseCli !== false && /(?:^|[;&|\n]\s*)(?:git|gh)\b|gh\.exe/i.test(String(command))) {
      const gh = await probeGhCli();
      if (gh.installed && gh.token) {
        procEnv = ghGitEnv(procEnv, gh.bin);
      } else if (await commandNeedsGhCli(command, cwd)) {
        const isGit = /(?:^|[;&|\n]\s*)git(?:\.exe)?\b/i.test(String(command));
        throw ghSetupRequiredError(gh, { action: isGit ? 'git' : '' });
      }
    }
    procEnv = { ...procEnv, ...(sh === 'wsl' ? secretEnvWsl(chatOf(ctx), procEnv) : secretEnv(chatOf(ctx))) }; // (what the user typed for ask_secret)
    return new Promise((resolve) => {
      const asIs = other?.line && wrapped.cmd === other.cmd;
      const child = startSandboxed(spawn(wrapped.cmd, asIs ? [other.line] : wrapped.args, { cwd, windowsHide: true, windowsVerbatimArguments: !!asIs, env: asIs ? { ...procEnv, ...other.env } : procEnv, detached: !isWin }), wrapped);
      ctx?.task?.begin({ cwd, child });
      // Everything it prints is kept (lib/cmdoutput.js): the end, with the errors, is what the answer is about.
      const out = createOutput(); const errOut = createOutput(); let settled = false; let killedByTimeout = false; let upSoon = false;
      const shown = () => out.text().replace(ANSI, '').trim(); const errShown = () => errOut.text().replace(ANSI, '').trim();
      const startedAt = Date.now();
      const timers = [];
      const finish = (v) => { if (settled) return; settled = true; timers.forEach(clearTimeout); resolve(v); };
      // The kill's own 'close' (exit 1 on Windows) can arrive before the delayed finish below: the flag keeps the
      // timeout honest whichever wins the race.
      const structuredResult = (code, timedOut = false) => { const t = timedOut || killedByTimeout; return { stdout: clipEnds(shown(), MAX_OUT), stderr: clipEnds(errShown(), MAX_OUT), code: t ? null : code, ms: Date.now() - startedAt, ...(t ? { timedOut: true } : {}) }; };
      const toBackground = () => {
        if (settled || child.exitCode !== null) return;
        const entry = adoptTask(child, command, cwd, chatOf(ctx), shown().slice(-90_000), '', { title: description, had: ctx?.task?.entry() });
        const url = (shown().match(LOCAL_URL) || [])[0]?.replace(/[).,;'"]+$/, '').replace('0.0.0.0', 'localhost').replace('[::]', 'localhost');
        finish({
          text: `${clipEnds(shown() || '(no output yet)', 6000)}\n[still running: moved to the background as task ${entry.id} (pid ${entry.pid ?? '?'}), see the Terms tab]\n${url ? `It is serving at ${url}. Check it with web_fetch on that address (or a route like ${url.replace(/\/$/, '')}/api/...) before saying it works.` : 'It is still going after 10 seconds: a server, a watcher, a program waiting for typed input, or just a slow script. Check its log with manage_task status: if it serves a page, open the address it printed with web_fetch; if it waits for input, use manage_task send_input; if it is a slow script, check status again until it says done.'}\nRead its log: manage_task {"action": "status", "task_id": "${entry.id}"}. Stop it: manage_task {"action": "kill", "task_id": "${entry.id}"}.`,
          meta: { task: taskRow(entry), tasks: chatRows(chatOf(ctx)) },
        });
      };
      const add = (text, isErr) => {
        text = text.replace(ANSI, ''); if (!text || settled) return; // no terminal colour codes in what the model reads
        if (structured) { (isErr ? errOut : out).add(text); return; }
        out.add(text);
        ctx?.onChunk?.(text); // live output for the tool card / the terminal while it runs
        if (!upSoon) { const now = out.recent(); if (SERVER_UP.test(now) || LOCAL_URL.test(now)) { upSoon = true; timers.push(setTimeout(toBackground, 1500)); } } // let it finish printing its banner
      };
      const outLetters = textDecoder(); const errLetters = textDecoder(); // (a letter can arrive in two pieces)
      child.stdout.on('data', (d) => add(outLetters(d), false));
      child.stderr.on('data', (d) => add(errLetters(d), true));
      // Stop pressed (the app's request went away): the command and everything it started are stopped too, instead of
      // running on until the timeout. A program already moved to the background is left alone (settled).
      if (ctx?.signal) {
        const stop = () => { if (settled) return; if (!structured) out.add('\n[stopped by the user before it finished]'); killProcessTree(child); setTimeout(() => finish(structured ? structuredResult(null) : shown()), 500); };
        if (ctx.signal.aborted) stop(); else ctx.signal.addEventListener('abort', stop, { once: true });
      }
      if (serverCmd && !structured) timers.push(setTimeout(toBackground, 10000));
      timers.push(setTimeout(() => { killedByTimeout = true; if (!structured) out.add(`\n[timed out after ${timeout / 1000}s, process stopped]\n(Something that takes this long: start it with manage_task start, then wait for it with sleep_timer and its task_id.)`); killProcessTree(child); setTimeout(() => finish(structured ? structuredResult(null, true) : `${shown()}\n[exit code timeout]`), 1500); }, timeout));
      child.on('error', (e) => finish(structured ? { stdout: '', stderr: `Failed to start: ${e.message}`, code: null, ms: Date.now() - startedAt } : `Failed to start: ${e.message}`));
      child.on('close', (code) => {
        // How long it took, for the first timer when the same command runs in the background next time (lib/sleeper.js).
        if (!settled && !killedByTimeout && !ctx?.signal?.aborted && Date.now() - startedAt > 5000) sleeper.recordTask({ id: `run-${startedAt}-${child.pid}`, command, cwd, createdAt: startedAt, completedAt: Date.now(), exitCode: code });
        if (structured) return finish(structuredResult(code));
        const all = shown(); const near = all.length > 200_000 ? `${all.slice(0, 100_000)}\n${all.slice(-100_000)}` : all;
        const busy = /EADDRINUSE|address already in use/i.test(near) ? '\n(The port is already taken, most likely by an earlier run that is still going: manage_task {"action": "list"} shows background tasks; kill the old one, or use another port.)' : '';
        const advice = code !== 0 ? commandAdvice(near, cwd) : ''; // missing package, missing file, no Python, not a PowerShell command
        finish(`${ranAs}${cwd === resolveIn(ws, '.') || ctx?.runIn ? '' : `(In ${cwd})\n`}${all || '(no output)'}${busy}\n[exit code ${code}]${advice ? `\n${advice}` : ''}`);
      });
    });
  },

  async web_search({ query: one, queries, type, count, site, since, not_site } = {}, ws, ctx) {
    const narrow = narrowOf({ site, since, not_site, type }, searchList({ queries, query: one })); const only = isNarrow(narrow); const wish = only ? narrowWords(narrow) : ''; // (only this website, not older than, only news)
    const searches = narrow.queries; const query = searches[0]; // (several, each from another side: public/searchwords.js)
    if (!query) throw new Error('queries is required: a list of 1 to 4 searches, like ["dense bread causes", "how long to knead dough"]');
    // A sum ("236x231 equals") is worked out here, not looked up: small models search for one all the same.
    const sum = type ? null : sumInSearch(query);
    if (sum && searches.length === 1) return sumInSearchText(sum);
    // Pictures (references for a design, what something looks like): an image search in the built-in browser, its
    // results page photographed for a model that can see (lib/browsersearch.js).
    if (/^(images?|pictures?|photos?)$/i.test(String(type || '').trim())) {
      if (process.env.COMEDY_PHONE === '1') { // (no browser there: the libraries and the user's own keys, like find_images; the page draws a sheet of them)
        const r = await findImages({ query, count: Math.min(8, Number(count) || 6) }, ctx);
        return { text: `Pictures for "${query}", for your own reference (the user doesn't see them; to show pictures use find_images):\n${r.images.map((x, i) => `[${i + 1}] ${x.title || x.site} · ${x.page}`).join('\n')}`, meta: { webRefs: r.images } };
      }
      const b = await browserSearchFor(query, ctx, { images: true, keep: (list) => (list.some((x) => aboutIt(query, x) >= 0.34) ? list : []) }); // (an engine's made-up results: the next engine)
      if (b.error) throw new Error(`Picture search needs the built-in browser: ${b.error}`);
      if (!b.images.length) throw new Error(`No pictures found for "${query}" (${b.tried.map((t) => `${t.name}: ${t.why}`).join('; ') || 'no search engine answered'}).`);
      return { text: formatImageResults(query, b), meta: { browserState: b.state, ...(b.screenshot ? { image: b.screenshot } : {}) } };
    }
    const r = await webSearch(searches.length > 1 ? searches : query, { count, turn: ctx?.turn?.answer || '', signal: ctx?.signal, mayRead: searchReads(ws, ctx?.preset), fresh: true, narrow: only ? narrow : null });
    if (r.same) return sameSearchText(r.same.again, r.same.before, r.same.found);
    const again = r.known?.length ? `\n\nFound again, and already in this answer: ${r.known.slice(0, 6).map((x) => `${x.title} (${x.url})`).join('; ')}.` : ''; const without = r.empty?.length && r.results.length ? ` Nothing was found for ${searchesText(r.empty)}.` : ''; const twice = r.skipped?.length ? ` Not searched again, nearly the same was looked for twice already: ${searchesText(r.skipped)}.` : '';
    const last = r.full ? ` This answer now has the ${r.limits.max} web results the user allows for one answer, so don't search again: answer with these, or read one of the pages with web_fetch.` : '';
    const lost = narrow.lost?.length ? ` Not followed: ${narrow.lost.join('; ')}.` : ''; const days = r.results.some((x) => x.date) ? ' A date after a title is the day that page was published or last changed.' : '';
    if (r.results.length) return `${only ? `(Only ${wish}.)\n\n` : ''}${resultsText(r.results)}${again}\n\n(Use only the results that answer the user's question. Ignore any that are about something else.${days}${without}${twice}${lost}${last})`;
    if (again) return `Nothing new.${again}\n\n(Answer with what you have, read one of these pages with web_fetch, or search with other words.${last})`;
    if (r.full) return `Not searched.${last}`;
    // Nothing from the search sources (no key, DuckDuckGo's robot check, a blocked network…): the same search on a
    // real search engine page in the built-in browser.
    const failed = Object.keys(r.errors).length ? ` Providers failed: ${Object.entries(r.errors).map(([k, v]) => `${k} (${v})`).join(', ')}` : '';
    const what = `${searches.length > 1 ? searchesText(searches) : `"${query}"`}${only ? ` (${wish})` : ''}`; const wider = only ? ` Nothing that is ${wish} fits. Search once more without ${[narrow.days ? 'since' : '', narrow.sites.length ? 'site' : ''].filter(Boolean).join(' or ') || 'that'}, or tell the user that there is nothing.` : '';
    if (narrow.days || narrow.news) return `No results for ${what}.${failed}${wider}${lost}`; // (the browser's search can't say how old a page is)
    if (process.env.COMEDY_PHONE === '1') return `No results for ${what}.${failed}${wider}${lost}`; // (no built-in browser to try next)
    const b = await browserSearchFor(only ? withSites(query, narrow) : query, ctx).catch((e) => ({ error: e.message })); if (only && b.results) b.results = b.results.filter((x) => fitsIn(x, narrow));
    if (b.results?.length) return { text: formatWebResults(query, b), meta: { browserState: b.state } };
    const why = b.error ? ` The built-in browser could not search either: ${b.error}.` : b.tried?.length ? ` The built-in browser found nothing either (${b.tried.map((t) => `${t.name}: ${t.why}`).join('; ')}).` : '';
    return `No results for ${what}.${failed}${why}${wider}${lost}`;
  },

};
// Moving, copying, deleting, renaming in code, documents, PDFs, pictures, sound and video, databases, requests, secrets
// (lib/tools; what a model reads about them: public/filetools.js).
Object.assign(tools, fileAndDataTools({
  resolveIn, beforeChange, afterChange, markCreated, withFileLocks, askCard, asksFirst, keepWebFile, register: (file) => registerMedia(file),
  record: { createdFolder, movedAway, changeProblem, makeFileChange, observe, observedInfo, createdHere },
  changing: (files, run, ctx) => withFileLocks(files, () => withOldCopies(files, run, ctx)),
  appRoot: ROOT, dataDir: DATA, rgPath, lspSettings: () => settings.lspServers, userAgent: `ComedyHarness/${APP_VERSION}`,
  keepDir: () => path.join(outputRoot(), BACKUPS_FOLDER, new Date().toISOString().slice(0, 10)),
  allowed: (ws, file, kind) => { const r = ruleFor(kind, { path: file }, ws); return r?.decision === 'deny' ? `Blocked by the permission rule ${r.rule}: ${file} is not to be ${kind === 'read_file' ? 'read' : 'changed'}. Nothing was done. Tell the user.` : ''; },
  isLocal: localWs, inside: (ws, file) => insideDir(resolveIn(ws, '.'), file), container: (ws) => !!parseDocker(ws),
  // Which addresses a page or a request may open: never the app's own, and only what the Internet policy lets through.
  blockedFor: (ws, ctx) => { const off = policyFor(ws, ctx?.preset).internetAccess === 'off'; return (url) => blockedAddress(url) || (off && !harmlessRequest({ url }) && /^https?:/i.test(url) ? 'The internet is turned off for this chat (Settings → Permissions).' : ''); },
}));
// One change at a time per file (lib/filelock.js): calls that change the same file (parallel tool calls, run_code, a
// helper) wait for each other instead of one losing the other's edit. The same file is one queue however its path is
// written (case, ..\, a link). A patch locks every file it names, in one order, so two patches never wait on each other.
const PATCH_FILES = /^(?:\*\*\* (?:Add|Delete|Update) File: |\*\*\* Move to: |\+\+\+ (?:b\/)?)(.+)$/gm;
// one change at a time per file, old copies, formatting and what an edit broke: lib/aroundtools.js
const { withOldCopies } = createAroundTools({
  afterTurnStart, DATA, ID_RE, localWs, osSandboxed, PATCH_FILES, policyFor, resolveIn, sandboxEnv, scratchDirFor,
  snapshotsOn, tools,
  live: { get settings() { return settings; } },
});
const mcpCatalogTool = (ws, exposed) => mcpLookup(settings, ws, exposed)?.tool || null;
// adding an MCP server, and the lists of them in words: lib/mcpconfig.js
const { mcpConfigFromArgs, mcpConnectedText, mcpListText, mcpOAuthConnect, mcpWouldDownload } = createMcpConfig({ getSettings: () => settings, isDownloadCommand, mcpCatalogTool, mcpOAuth, openInUserBrowser, waitOAuthCallback });
// Studio tools (dice, coin, calculator, text in images, PowerPoint / Word / Excel files). See lib/studio.js.
// Tools the AIs made (lib/ownstore.js). What no OK lifts holds for them, too: the denylist, "deny" rules, the allowed sites.
const ownTools = createOwnTools({
  dir: path.join(DATA, 'own-tools'), phone: process.env.COMEDY_PHONE === '1',
  runCode: (code, ws, ctx, { timeout }) => codeRunner.run(`own-${String(ctx?.sessionId || 'cli')}`, code, { reset: true, timeout, onCall: (name, a, asked) => codeTool(name, a, ws, { ...ctx, codeGrants: new Set(), mcpSeen: new Set(), said: (ctx ||= {}).said ||= { yes: new Set(), no: new Set(), line: Promise.resolve() }, asked }) }),
  request: (a, ws, ctx) => tools.http_request(a, ws, ctx),
  refuse: (call, ws, ctx) => {
    const program = call.kind === 'program'; const lim = toolLimits(program ? 'run_command' : 'http_request', program ? { command: call.line } : { method: call.method, url: call.url, json: call.json }, ws, { preset: ctx?.preset, addedFolders: ctx?.addedFolders, confirmed: true });
    return lim?.refuse || (program && policyFor(ws, ctx?.preset).preset === 'sandbox' ? 'A program of such a tool can’t be kept inside the folder, so it doesn’t run with the Sandbox permission.' : '');
  },
  folder: (ws) => { if (ws && localWs(ws)) return resolveIn(ws, '.'); const out = outputRoot(); fs.mkdirSync(out, { recursive: true }); return out; },
  env: (ctx) => ({ ...commandEnv(process.env, settings.commandSecrets), ...secretEnv(chatOf(ctx)) }), fill: (ctx, call) => fillSecrets(chatOf(ctx), call), stop: (child) => killProcessTree(child),
  changed: (name) => publishEvent('own.changed', { name }),
});
tools.make_tool = (args, ws, ctx) => ownTools.make(args, ws, ctx);
// How fast is it, before and after a change (lib/benchmark.js). Its commands are held to the rules of run_command.
const benchmark = createBenchmark({
  file: path.join(DATA, 'benchmarks.json'),
  env: (ctx) => ({ ...commandEnv(process.env, settings.commandSecrets), ...secretEnv(chatOf(ctx)) }), stop: (child) => killProcessTree(child),
  folder: (ws) => { if (ws && localWs(ws)) return resolveIn(ws, '.'); if (ws) throw new Error('A benchmark of a command only works in a folder on this PC.'); const out = outputRoot(); fs.mkdirSync(out, { recursive: true }); return out; },
  refuse: (command, ws, ctx) => commandPolicy(command, ws, ctx) || commandProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, command, cwd: '' }),
  sandboxRun: (ws, ctx) => (policyFor(ws, ctx?.preset).preset === 'sandbox' ? async (command) => { const r = await tools.run_command({ command, timeout_seconds: 600 }, ws, { ...ctx, structured: true }); const code = r?.code ?? r?.meta?.code ?? r?.exitCode ?? 0; if (code) throw Object.assign(new Error(`it ended with exit code ${code}`), { out: String(r?.text || r?.stdout || '') }); } : null),
  scratch: (ctx) => scratchDirFor(ctx?.sessionId || 'cli'), shellCommand: (c) => toPowerShell(c).command,
  listWindows: async () => listWindows({ helper: (await computerUse()).c.helperCall }), browser: pageClock({ createBrowser: createCdpBrowser }),
  models: modelClock({ srv: () => ({ settings, cloudTarget, providerHeaders }), parse: parseModelRef }),
});
tools.benchmark = (args, ws, ctx) => benchmark.run({ ...args, models: benchModels(args).map((m) => (/^(?:this|you|yourself|me|self|current)$/i.test(m) && ctx?.by ? String(ctx.by).replace(/ /, ':') : m)), commands: benchCommands(args) }, ws, ctx);
Object.assign(tools, studioTools({ resolveIn, before: beforeChange, after: afterChange }));
// Built-in vision, colour palettes and text in images (EveryInk's tools, ported). See lib/vision/.
Object.assign(tools, visionTools({ resolveIn }));
// Obsidian notes (see lib/obsidian.js). The vault comes from the settings, never from the model: a project's own
// vault when the chat works in that project's folder, otherwise the one set in Settings → Obsidian.
function projectOf(ws) {
  if (!ws) return null;
  const key = normalizePathKey(path.resolve(String(ws)));
  return (settings.projects || []).filter((p) => { const pk = normalizePathKey(p.path); return key === pk || key.startsWith(`${pk}${path.sep}`) || key.startsWith(`${pk}/`); })
    .sort((a, b) => b.path.length - a.path.length)[0] || null;
}
function vaultFor(ws) { const proj = projectOf(ws); return (proj?.vault) || settings.obsidianVault || ''; }
const allVaults = () => [settings.obsidianVault, ...(settings.projects || []).map((p) => p.vault)].filter(Boolean);
Object.assign(tools, obsidianTools({ vaultFor, before: beforeChange, after: afterChange, noteEdit: createNoteEdit }));
// Pictures, icons, sounds and videos made with code (lib/media). Every file they write is remembered (media-files.json),
// so the chat's cards may load it to show or play it; nothing else is served that way.
const MEDIA_LIST = path.join(DATA, 'media-files.json');
let mediaFiles = null;
const mediaKnown = () => (mediaFiles ||= new Set((() => { try { return JSON.parse(fs.readFileSync(MEDIA_LIST, 'utf8')); } catch { return []; } })()));
function registerMedia(file) {
  const set = mediaKnown();
  set.delete(file); set.add(file);
  while (set.size > 3000) set.delete(set.values().next().value);
  try { fs.writeFileSync(MEDIA_LIST, JSON.stringify([...set])); } catch { /* the card just cannot preview it */ }
}
// Rewind: what a message set in motion besides its chat and its files (lib/rewindworld.js).
const rewindWorld = createRewindWorld({
  backgroundTasks, tasksOf, stopTask, forgetTask, memory: async () => memoryCenter, getSettings: () => settings, phone: process.env.COMEDY_PHONE === '1',
  saveAutomations: async (list) => { settings.automations = list; await saveSettings(); syncWakeTask().catch(() => {}); },
});
// Export All and Import All, loaded the first time their window opens.
let everythingP = null;
const everythingUse = () => (everythingP ||= loadRoutes().then(({ createEverything }) => createEverything({
  dataDir: DATA, version: APP_VERSION, filesRoot: outputRoot, shared: sharedFoldersMine, getSettings: () => settings, defaults: DEFAULT_SETTINGS, replaceSettings, saveSettings,
  chats: { importBundle, allSessions, readSession, photosSize }, memory: memoryCenter, project: projectMemory, learner: chatLearner, plugins: pluginReg, pluginsChanged, ownTools, registerMedia, mediaKnown, foldersReady: setUpWorkFolders,
})));
// the saved screenshots: lib/shotstore.js
const { dropShots, saveShot, withShotKept } = createShotStore({ dataDir: DATA, logLine, registerMedia, sharedFoldersMine });
Object.assign(tools, mediaTools({
  resolveIn,
  before: (ctx, file) => beforeChange(ctx, file), // a copy of what was there, for rewind
  after: async (ctx, file, created) => { await afterChange(ctx, file); if (created) markCreated(ctx?.sessionId, file); },
  register: registerMedia,
}));
// Computer use (lib/computer): one controller for the whole app (there is one mouse), loaded the first time a model
// uses the computer. The bar's words follow the app's language.
let computerP = null;
function computerUse() {
  return (computerP ||= import('./lib/computer/index.js').then((m) => ({
    m,
    c: m.createComputer({
      t: serverT,
      notify: (title, body) => { if (typeof global.electronNotify === 'function') try { global.electronNotify(title, body); } catch { /* ignore */ } },
      selfPids: [process.pid], // the desktop app's windows belong to this process; they make way while the AI works
      dock: global.electronDock || null, // the desktop app: the window in the way becomes a small one in a corner
      everyLook: true, // the whole screen after every click, scroll, key…
    }),
  })).catch((e) => { computerP = null; throw e; }));
}
tools.computer = async (args = {}, ws, ctx = {}) => {
  if (ctx.preset === 'sandbox') throw new Error('The Sandbox permission preset keeps the AI inside the working folder, so it cannot use the computer. Tell the user: another preset allows it.');
  const { m, c } = await computerUse();
  if (ctx.mode === 'plan' && !m.onlyLooks(args)) throw new Error('Plan mode only looks: screenshot, zoom, measure, find, elements, windows, screens and wait work here. Clicking and typing wait until the plan is approved.');
  const r = await c.run(args, ctx);
  // A screenshot or close-up the AI asked for shows in the chat as a picture card, and so does the first picture it got,
  // whichever step that came with: it speaks of “the earlier screenshot” (the ones after each click do not).
  const act = String((m.stepsOf(args).at(-1) || args).action || '').toLowerCase();
  if ((act === 'screenshot' || act === 'zoom' || r?.meta?.first) && r?.meta?.image) {
    const card = await saveShot(r.meta.image, ctx.sessionId, act === 'zoom' ? 'Close-up' : 'Screenshot');
    if (card) r.meta.media = [card];
  }
  if (ctx.sight?.sees === false && r?.meta) delete r.meta.image; // this model has the screen as text; the picture is for the user
  return r;
};
// Built-in GitHub, Environment, Preview Dev-Server, Desktop Utility & MCP Resource tools (lib/builtintools.js).
Object.assign(tools, builtinTools({
  resolveIn,
  github,
  forge,
  prWatcher,
  ciWaiter: createCiWaiter({ hold: sleeper.hold }), // action "wait" of github_checks and forge_checks
  previewMgr,
  browserInteract,
  mayPull,
  termsRecent: (id, opts) => terminals.recent(id, opts), // read_terminal: the Terms pane's scrollback, read-only
  getSettings: () => settings,
  saveSettings,
  mcpServers: listMcpServers,
  mcpCall,
  notifyDesktop: (title, body, chat) => { tellUser(title, body, chat); },
  appHelper: process.platform === 'win32' ? async () => (await computerUse()).c.helperCall : null, // open_application finds and focuses app windows with it
  windowHelper: async () => (await computerUse()).c.helperCall,
  branchGate: (o) => prGateFor(o.ws, o.turn), // github_prs/forge_prs create: the rename, default-branch and test gates
}));
// ---------------------------------------------------------------- the branch and test gates (lib/gitflow.js, lib/testgate.js)
// the branch and test gates: lib/branchgates.js
const { ciLineAfter, noteSuiteRun, prGateFor } = createBranchGates({
  forge, insideDir, localWs, PATCH_FILES, resolveIn, tools,
  live: { get settings() { return settings; } },
});
// The emergency vault search asks REA about the installed Obsidian (static unpacking only, nothing runs).
useRea((name, args) => (findRea(settings) ? reaCall(name, args, '', settings, 180000) : Promise.reject(new Error('REA is not installed'))));

// Each local model's window on this PC (lib/ollamactx.js), with a line saying why, for the app, the CLI and Settings.
async function ollamaLimits({ force = false } = {}) {
  if (pcLink.on()) return pcLink.limits(); // (what fits on the PC, it knows best)
  const r = await readOllamaLimits(settings.ollamaUrl, { force });
  for (const x of Object.values(r.models)) if (x.auto) x.why = windowWhy(x, r.device);
  return r;
}
// A page the web search reads by itself: only public ones, also after a redirect, and never more than 1.5 MB of it.
async function openForSearch(address, allowed = () => true) {
  const r = await openAddress(address, { blocked: (u) => blockedAddress(u) || (readable(u) && allowed(u) ? '' : 'not a page for this'), request: { headers: { 'user-agent': SEARCH_UA, accept: 'text/html,application/xhtml+xml', 'accept-language': `${settings.language || 'en'},en;q=0.7` } }, timeout: 4000, max: 1.5e6 });
  return r.status === 200 && /html|^$/i.test(r.type) ? pageText(r.buf, r.type) || '' : '';
}
const { webSearch } = createWebSearch({ getSettings: () => settings, open: openForSearch });
// With "Allowed Sites Only", the search reads only pages of those sites; of the others there is the search engine's line.
function searchReads(ws, preset) {
  const pol = policyFor(ws, preset); if (pol.internetAccess !== 'allowlist') return undefined;
  return (address) => { let host = ''; try { host = new URL(address).hostname.toLowerCase(); } catch { return false; } return hostMatchesAllowlist(host, pol.allowlistDomains); };
}

// ---------------------------------------------------------------- native folder picker
// the system's own window to choose a folder: lib/folderwindow.js
const { pickFolder } = createFolderWindow({ serverT });

// ---------------------------------------------------------------- cloud model providers
// Model servers on this PC besides Ollama (roadmap step 17; lib/localengines.js): llama.cpp, LM Studio and vLLM on
// their usual ports (unless Settings turn that off) and the ones added in Settings. Loopback only; asked at most every
// 20 seconds, with a short timeout, so a closed port costs nothing.
let engineCache = null; // { at, promise, last }
// A saved server as settings keep it: its name and address, the id it was found under (so chats that use its models
// keep working once it is saved), its kind, and how it starts with Comedy Harness (lib/serverstart.js).
function cleanEngineEntry(e) {
  const start = cleanStart(e.start);
  return {
    name: String(e.name || '').trim().slice(0, 60) || 'Model server',
    url: String(e.url).trim().slice(0, 300),
    ...(typeof e.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(e.id) ? { id: e.id.toLowerCase() } : {}),
    ...(['llamacpp', 'lmstudio', 'vllm', 'strata'].includes(e.kind) ? { kind: e.kind } : {}),
    ...(start ? { start, autoStart: e.autoStart !== false } : {}),
  };
}
const engineScanList = () => (settings.localEngineScan === false ? [] : undefined);
// On a phone: the PC's models (lib/pclink.js). Its key goes along with every request to the PC.
const pcLink = createPcLink({ getSettings: () => settings, saveSettings: () => saveSettings(), changed: () => { engineCache = null; }, ...(globalThis.__comedyKnock ? { knock: globalThis.__comedyKnock } : {}) });
if (process.env.COMEDY_PHONE === '1') globalThis.fetch = pcLink.withKey(globalThis.fetch);
const handlePcLink = createPcLinkRoutes({ pcLink, send, readBody });
const engineTargets = () => (pcLink.on() ? pcLink.targets() : configuredLocalTargets({ localEngines: settings.localEngines, ollamaUrl: settings.ollamaUrl, builtIns: engineScanList() }));
function localEngines({ force = false, fast = false } = {}) {
  if (!force && engineCache && Date.now() - engineCache.at < 20000) return engineCache.promise;
  const promise = (pcLink.on() ? pcLink.engines() : detectLocalEngines({ localEngines: settings.localEngines, ollamaUrl: settings.ollamaUrl, builtIns: engineScanList(), timeoutMs: Number(process.env.COMEDY_ENGINE_PROBE_MS) || (force ? 2000 : 600) }))
    // Each server named after the app that runs it (Strata, Jan…), not only its engine (lib/serverapps.js). A forced
    // scan (the dialog) waits for that; fast status polls and unforced scans reuse cached names without respawning PS.
    .then((r) => (process.env.COMEDY_ENGINE_APPS === '0' || pcLink.on() ? r : nameEngines(r, { force: force && !fast })))
    .catch((e) => ({ engines: [], models: [], errors: { scan: e.message } }));
  const entry = { at: Date.now(), promise, last: engineCache?.last || null };
  engineCache = entry;
  promise.then((r) => { entry.last = r; });
  return promise;
}
const engineModels = (id) => (engineCache?.last?.engines || []).find((e) => e.id === id)?.models || [];
// ---------------------------------------------------------------- the loading screen's checks
// /api/startup (lib/startup.js): is this install ready to work? Every check reads what the app already knows or has
// cached; none of them starts Ollama, a saved model server or a model (COMEDY_ENGINE_AUTO / COMEDY_NO_OLLAMA_START
// still decide that), and no cloud provider is called.
const startupChecks = createStartupChecks({
  dataDir: DATA,
  sessionsDir: SESSIONS,
  knownChats: sessionCache, // chats the sidebar already parsed: their files were read before
  readSettings: () => {
    // What loadSettings did: a file it could not parse counts as "no settings yet" and is left on disk untouched.
    let text;
    try { text = fs.readFileSync(SETTINGS_FILE, 'utf8').replace(/^\uFEFF/, ''); } catch { return { exists: false }; }
    try { JSON.parse(text); return { exists: true, parsed: true }; } catch { return { exists: true, parsed: false }; }
  },
  ollamaModels: async () => {
    // Only the list, with a short timeout: Ollama is never started from here (the app starts it by itself when that is on).
    const r = await fetch(`${String(settings.ollamaUrl || '').replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(3000) });
    const j = await r.json();
    return Array.isArray(j?.models) ? j.models.length : 0;
  },
  localModels: async () => {
    const r = await localEngines();
    return { models: (r.models || []).length, starting: engineTargets().some((t) => startStatus(t.url)?.starting) || Object.keys(r.loading || {}).length > 0 };
  },
  cloudProviders: () => Object.values(PROVIDER_MAP).filter((p) => settings.apiKeys?.[p.id] || settings.oauthTokens?.[p.id]?.access_token).length,
  git: () => answered(gitAvailable),
  mcpCount: () => listMcpServers(settings, '').length,
  internetPolicy: () => settings.permissions?.internetAccess || 'on',
  checkInternet: () => netWatch.get(),
  updateState: () => (settings.updateCheck === false ? null : selfUpdateCached()),
});
let startupRun = null; // the run every window within 5 s shares: { at, done, listeners, result, promise }
// The models.dev catalog (roadmap step 18; lib/modelcatalog.js): opt-in, cached in DATA/models-catalog.json, merged
// over the built-in lists, which stay the offline fallback. Prices are $ per 1M tokens, like Settings' modelPricing.
const catalogStore = createCatalogStore({ dataDir: DATA, bundledProviders: PROVIDERS });
const catalogModels = (id) => (settings.modelsCatalogSync ? catalogStore.current(true).providerMap[id]?.models || null : null);
// Prices for cost figures: Settings' own first, then the catalog's (when it is on).
const effectivePricing = () => (settings.modelsCatalogSync ? { ...catalogStore.current(true).pricing, ...(settings.modelPricing || {}) } : settings.modelPricing || {});
// numbers about the chats: insights and what was spent today: lib/insights.js
const { chatInsights, spendToday } = createInsights({ allSessions, effectivePricing });
const pricingFor = (provider, name) => { const t = effectivePricing(); return t[`${provider}:${name}`] || t[name] || null; };
// Sign-in to a provider with the user's own OAuth app (roadmap step 19.1; lib/provideroauth.js). No client IDs ship
// with Comedy Harness: the user registers one with the provider and enters it in Settings. Tokens are sealed on disk.
const providerOAuth = createProviderOAuth({
  tokenStore: {
    get: (id) => settings.oauthTokens?.[id] || null,
    set: async (id, tok) => { settings.oauthTokens = { ...(settings.oauthTokens || {}), [id]: tok }; await saveSettings(); },
    delete: async (id) => { const { [id]: _gone, ...rest } = settings.oauthTokens || {}; settings.oauthTokens = rest; for (const part of ['access_token', 'refresh_token']) unreadableKeys.delete(`provtoken/${id}/${part}`); await saveSettings(); },
  },
  configStore: { get: (id) => settings.providerOAuth?.[id] || null, list: () => settings.providerOAuth || {} },
  redirectUri: () => `http://127.0.0.1:${server.address()?.port || PORT}/oauth/provider-callback`,
  nameOf: (id) => PROVIDER_MAP[id]?.name || id,
});
// cloud providers: where a call goes, sign-in, their models: lib/providercalls.js
const {
  checkProviderKey, cloudTarget, discoverModels, finishSignIn, oauthStatusAll, providerHeaders, providerLogin, signInRuns,
} = createProviderCalls({ catalogModels, engineModels, engineTargets, extensions, getSettings: () => settings, netError, openInUserBrowser, providerOAuth });

// Ollama's models: the list, getting, deleting and unloading one: lib/ollamacalls.js
const { ollamaDelete, ollamaModels, ollamaPull, ollamaUnload } = createOllamaCalls({ getSettings: () => settings });

// The models of the app’s menu, for the terminal and for code editors, moved out of server.js: lib/modelmenu.js
const { modelCatalog } = createModelMenu({
  SESSIONS, cloudTarget, discoverModels, localEngines, ollamaModels, live: { get settings() { return settings; } },
});

// ---------------------------------------------------------------- http helpers

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'content-type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
const photosKept = createKeeper({ room: process.env.COMEDY_PHONE === '1' ? 16e6 : 48e6 });
async function readBody(req, limit = 200 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('Request body too large'); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? photosKept.restore(JSON.parse(raw), req) : {}; // (a picture the page sent before: public/photosonce.js)
}

// The export routes' shared work: the same parameters from a GET query or a POST body. diagrams (POST only) is the
// map of mermaid source -> SVG the page already drew, so the HTML page holds pictures instead of the mermaid bundle.
// A single SVG over 2 MB is dropped and the whole set stops at about 10 MB: an export request cannot be unbounded.
function cleanDiagrams(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = Object.create(null);
  let total = 0;
  for (const [key, svg] of Object.entries(raw)) {
    if (typeof svg !== 'string' || !svg.trim() || !key) continue;
    const bytes = Buffer.byteLength(svg, 'utf8');
    if (bytes > 2 * 1024 * 1024) continue;
    if (total + bytes > 10 * 1024 * 1024) break;
    total += bytes;
    out[key] = svg;
  }
  return Object.keys(out).length ? out : null;
}
async function exportResponse({ ids = [], format = 'json', sanitize = false, settings = false, diagrams = null }) {
  const idList = (Array.isArray(ids) ? ids : String(ids || '').split(',')).map(String).filter(Boolean);
  let sessions = await allSessions();
  if (idList.length) sessions = sessions.filter((s) => idList.includes(s.id));
  sessions = (await Promise.all(sessions.map(wholeChat))).sort((a, b) => a.created - b.created);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = idList.length === 1 ? `comedy-harness-chat-${stamp}` : `comedy-harness-export-${stamp}`;
  if (format === 'html') return { body: exportHtml(sessions, { sanitize, diagrams }), headers: { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="${base}.html"` } };
  if (format === 'md' || format === 'markdown') return { body: exportMarkdown(sessions, { sanitize }), headers: { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': `attachment; filename="${base}.md"` } };
  const bundle = exportBundle(sessions, { withSettings: settings });
  return { body: sanitize ? sanitizeSession(bundle) : bundle, headers: { 'content-disposition': `attachment; filename="${base}.json"` } };
}

// Blocks other websites from talking to this server (it can run commands!).
function trusted(req) {
  const host = (req.headers.host || '').toLowerCase();
  const okHost = host === `127.0.0.1:${PORT}` || host === `localhost:${PORT}`;
  const origin = req.headers.origin;
  const okOrigin = !origin || origin === `http://127.0.0.1:${PORT}` || origin === `http://localhost:${PORT}`;
  return okHost && okOrigin;
}

// Turns Node's bare "fetch failed" into something a person can act on.
function netError(e, url) {
  const c = e?.cause; const code = c?.code || c?.errors?.[0]?.code || '';
  if (!code && !/fetch failed/i.test(e?.message || '')) return e?.message || String(e);
  let host = url; try { host = new URL(url).host; } catch { /* keep as is */ }
  const why = { ECONNREFUSED: 'nothing is listening there', ENOTFOUND: 'that address does not exist', ETIMEDOUT: 'it timed out', ECONNRESET: 'the connection was cut', EAI_AGAIN: 'no internet or DNS' }[code] || code || c?.message || 'network error';
  return `Could not reach ${host} (${why})`;
}

// The reply of a model call the page marked durable (x-comedy-stream, roadmap Step 19): kept on the server.
function durableOf(req, provider) {
  const id = String(req.headers['x-comedy-stream'] || '');
  if (!isStreamId(id)) return null;
  return { id, sessionId: String(req.headers['x-comedy-session'] || ''), messageId: String(req.headers['x-comedy-message'] || '').slice(0, 80), turnId: String(req.headers['x-comedy-turn'] || '').slice(0, 80), provider: String(provider || '') };
}
// A page that picks a turn up again asks for a tool call that already runs (or ran) under the same run id: it gets
// that run's output and result instead of a second run (lib/runtime/toolruns.js).
async function joinToolRun(res, run, stream) {
  if (!stream) return send(res, 200, await run.promise);
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
  res.flushHeaders(); // (a run that prints nothing, like sleep_timer: the page is answered at once)
  if (run.tail) res.write(`${JSON.stringify({ type: 'chunk', text: run.tail })}\n`);
  const off = runtimeTools.listen(run.id, { chunk: (t) => { if (!res.writableEnded) res.write(`${JSON.stringify({ type: 'chunk', text: t })}\n`); }, nested: (call) => { if (!res.writableEnded) res.write(`${JSON.stringify({ type: 'nested', call })}\n`); } });
  const out = await run.promise; off();
  if (!res.writableEnded) res.end(`${JSON.stringify({ type: 'result', ...out })}\n`);
}

async function proxy(req, res, target, init, telMeta = null, durable = null) {
  memoryDream.noteActivity(); chatLearner.noteActivity();
  const ac = new AbortController();
  // A durable reply is kept on the server as it arrives (lib/runtime/streams.js): the page going away (a reload, a
  // crash) does not stop it; Stop does (POST /api/runtime/turns/stop).
  let rec = null;
  if (durable) { try { rec = runtimeStreams.open({ ...durable, ac }); } catch { rec = null; } }
  res.on('close', () => { if (!rec) ac.abort(); else if (!res.writableFinished) runtimeStreams.clientGone(rec); });
  const startMs = Date.now();
  let r;
  // fetchImpl: a cloud account or a sign-in that refreshes its token (cloudTarget). watch: { chunk(c), end(err, status) }
  // reads the reply as it passes (a model download's progress for the download bar).
  const { fetchImpl, watch, ...sendInit } = init;
  try { r = await (fetchImpl || traceFetch)(target, { ...sendInit, signal: ac.signal }); }
  catch (e) {
    watch?.end(ac.signal.aborted ? 'stopped' : e);
    if (rec) { runtimeStreams.head(rec, 502, 'application/json'); runtimeStreams.write(rec, JSON.stringify({ error: netError(e, target) })); runtimeStreams.finish(rec, ac.signal.aborted ? 'stopped' : 'done'); }
    if (telMeta?.sessionId) {
      telemetry.recordModelTiming(telMeta.sessionId, { ...telMeta, startMs, endMs: Date.now(), status: 'error', error: e.message });
    }
    return send(res, 502, { error: netError(e, target) });
  }
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' });
  if (rec) runtimeStreams.head(rec, r.status, r.headers.get('content-type') || 'application/octet-stream');
  let firstTokenMs = 0;
  let tailText = '';
  let cut = null; // the provider's side broke off mid-reply (Wi-Fi gone, a reset): not the page closing
  try {
    if (r.body) {
      for await (const chunk of r.body) {
        if (!firstTokenMs) firstTokenMs = Date.now();
        if (telMeta?.sessionId && isLocalProvider(telMeta.provider)) {
          tailText = (tailText + Buffer.from(chunk).toString('utf8')).slice(-4096);
        }
        watch?.chunk(chunk);
        if (rec) runtimeStreams.write(rec, chunk); // kept first, then passed on
        if (!res.destroyed && !res.writableEnded) res.write(chunk);
      }
    }
  } catch (e) { if (!ac.signal.aborted) cut = e; /* else the page went away, or Stop */ }
  watch?.end(cut || (ac.signal.aborted ? 'stopped' : null), r.status);
  if (rec) runtimeStreams.finish(rec, cut ? 'cut' : ac.signal.aborted ? 'stopped' : 'done');
  // A reply cut off upstream must not reach the page as a finished one: the page's read fails like a dropped
  // connection, and its network retry (public/netretry.js) goes on from where the reply stopped.
  if (cut) res.destroy(new Error(netError(cut, target)));
  else if (!res.destroyed) res.end();
  if (telMeta?.sessionId) {
    // The server's own numbers when it sends them (Ollama's last line, llama.cpp's timings, LM Studio's stats):
    // a field it leaves out stays 0, so the span keeps the time measured around the stream instead.
    const reported = isLocalProvider(telMeta.provider) && tailText
      ? serverTimingsFromTail(tailText)
      : { loadDurationNs: 0, promptEvalDurationNs: 0, evalDurationNs: 0, promptTokens: 0, completionTokens: 0 };
    telemetry.recordModelTiming(telMeta.sessionId, {
      ...telMeta,
      startMs,
      firstTokenMs,
      endMs: Date.now(),
      ...reported,
      status: r.ok && !cut ? 'ok' : 'error',
      ...(cut ? { error: netError(cut, target) } : {}),
    });
  }
}

// ---------------------------------------------------------------- routes
const soundRoutes = hearingRoutes(DATA); // also keeps attached videos, for the hidden video tools
const videoRoutes = videoToolRoutes(); // the hidden video tools' frame compare (lib/videotools.js)
// The setup guide and the uninstaller's start (lib/setup/index.js), inside the app.
let handleSetup = null;
let handleGitRoutes = null;
let handleEnvironmentRoutes = null;
let handleObsidianRoutes = null;
let handleProjectRoutes = null;
let handleUpkeepRoutes = null;
let handleRunningRoutes = null;
let handleChatRoutes = null;
let handleMemoryRoutes = null;
let handleEverythingRoutes = null;
let handleAddonRoutes = null;
let handleFileRoutes = null;
async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/setup/')) {
    if (url.pathname === '/api/setup/first' && req.method === 'GET') return send(res, 200, { show: FIRST_RUN && !setupRecord(DATA).seen, desktop: !!process.env.COMEDY_EMBEDDED, packaged: /\.asar([\\/]|$)/i.test(ROOT) });
    // The guide's language goes through the app's own settings (saveSettings writes the whole file, so a write of its own would be lost).
    handleSetup ||= createSetup({ dataDir: DATA, mode: 'app', root: ROOT, version: APP_VERSION, setLanguage: async (l) => { settings.language = l; await saveSettings(); }, uninstallWindow: async () => (global.electronStartUninstall ? global.electronStartUninstall() : { error: 'The uninstaller runs from the desktop app.' }) });
    if (await handleSetup(req, res, url) !== false) return;
  }
  const p = url.pathname;
  const m = req.method;

  const sdkHandled = await sdkApi.handleRequest(req, res, url);
  if (sdkHandled !== false) return;
  const extHandled = await handleExtRoutes(req, res, url);
  if (extHandled !== false) return;
  const obsHandled = await handleObsRoutes(req, res, url);
  if (obsHandled !== false) return;
  if (await soundRoutes(req, res, url)) return; // attached sounds (and videos) kept for listen_to_sound and the video tools (lib/hearing.js)
  if (await videoRoutes(req, res, url)) return; // diff_frames' compare (lib/videotools.js)
  if (await handleRuntimeRoutes(req, res, url) !== false) return; // the server runtime: turns, replies, tool runs (lib/routes/runtime.js)
  const {
    createPhoneRoutes, createModelRoutes, createTurnRoutes, createGitRoutes, createEnvironmentRoutes, createObsidianRoutes,
    createFileRoutes, createAddonRoutes, createChatRoutes, createRunningRoutes, createUpkeepRoutes, createProjectRoutes,
    createMemoryRoutes, createEverythingRoutes,
  } = await loadRoutes();
  handlePhoneRoutes ||= createPhoneRoutes({ phone: phoneBridge, getSettings: () => settings, saveSettings, sync: syncPhone, send, readBody });
  if (process.env.COMEDY_PHONE === '1' && await handlePcLink(req, res, url) !== false) return;
  if (await handlePhoneRoutes(req, res, url) !== false) return; // Approve from your phone (lib/routes/phone.js)
  handleModelRoutes ||= createModelRoutes({ getSettings: () => settings, resetEngineCache: () => { engineCache = null; }, send, readBody, cleanEngineEntry, serverStart: { findStart, launch: launchServer, startServer, startStatus, clearStartStatus, listening, startLine, strataCli, strataProfiles, stopServer, forget: (at) => engineKeeper.forget(at), childOf: (at) => engineKeeper.childOf(at) }, probeEngine, PROVIDER_MAP, catalogStore, checkProviderKey, cloudTarget, discoverModels, durableOf, engineTargets, loadLocalModel, localEngines, netError, normalizeOAuthConfig, oauthStatusAll, ollamaLimits, pricingFor, providerHeaders, providerLogin, providerOAuth, proxy, saveSettings, signInRuns, unloadLocalModel, unreadableKeys, watchOllamaPull });
  if (await handleModelRoutes(req, res, url) !== false) return; // the model proxies, catalog, sign-in and local engines (lib/routes/models.js)
  handleTurnRoutes ||= createTurnRoutes({ send, readBody, ID_RE, resolveIn, detectApp, shipState, workCheck, snapshotTurn, runtimeRunner, recallFromIndex, webSearch, searchReads });
  if (await handleTurnRoutes(req, res, url) !== false) return; // what a turn's steps ask for: checks, ship state, snapshots, hooks, recall, search (lib/routes/turn.js)
  handleGitRoutes ||= createGitRoutes({ send, readBody, resolveIn, getSettings: () => settings, github, serverLlm, installGhCli, prWatcher, codeHost });
  if (await handleGitRoutes(req, res, url) !== false) return; // Git, GitHub and PR watcher routes (lib/routes/git.js)
  handleEnvironmentRoutes ||= createEnvironmentRoutes({ send, readBody, getSettings: () => settings, saveSettings, previewMgr, asksFirst });
  if (await handleEnvironmentRoutes(req, res, url) !== false) return; // Environments and preview dev-server routes (lib/routes/environments.js)
  handleObsidianRoutes ||= createObsidianRoutes({ dataDir: DATA, send, readBody, resolveIn, isFullPath, NO_FOLDER, projectOf, vaultFor, allVaults, withDownload, mediaKnown });
  if (await handleObsidianRoutes(req, res, url) !== false) return; // Obsidian, studio, media file and scratchpad routes (lib/routes/obsidian.js)
  handleFileRoutes ||= createFileRoutes({
    artifactUrl, blockedAddress, discoverCustomizations, fileIndex, findImages, getSettings: () => settings,
    instructionsFor, isFullPath, linkIsReal, localWs, mcpAppCsp, namedFiles, namedFilesNote, newProjectFolder,
    NO_FOLDER, pickFolder, previewUrlFor, projectDocsFor, readBody, resolveIn, revealPath, ROOT, send, serverLlm,
    webPolicy,
  });
  if (await handleFileRoutes(req, res, url) !== false) return; // files and folders, previews, artifacts and pictures (lib/routes/files.js)
  handleAddonRoutes ||= createAddonRoutes({
    answerElicitation, blockedAddress, dataDir: DATA, discoverCustomizations, extensions, getSettings: () => settings,
    hooksOf, listMods, localRules, managedPolicy, matchGuides, mcpConfigFromArgs, mcpOAuth, mcpToolList,
    pendingElicitations, pluginConfig, pluginReg, pluginsChanged, readBody, resolveIn, saveSettings, send,
    skillListCache, stagedPlugins, ownTools, takeChannelNotes, tools, unreadableKeys,
  });
  if (await handleAddonRoutes(req, res, url) !== false) return; // customizations, plugins, mods, hooks and MCP servers (lib/routes/addons.js)
  handleChatRoutes ||= createChatRoutes({
    allSessions, applyTidy, approvals, chatInsights, cleanDiagrams, cleanTags, deleteSession, exportBundle,
    exportResponse, findChatNotes, foldCommandChanges, getSettings: () => settings, ID_RE, importBundle, importFile, readBody,
    readChatMessages, readSession, resolveIn, restoreSession, scratchDirFor, searchSessions, send, setSessionArchived,
    snapshotsOn, summarize, tidyMemories, trash, trashSession, wholeChat, writeSession,
  });
  if (await handleChatRoutes(req, res, url) !== false) return; // the saved chats: lists, trash, drafts, checkpoints, search, export, notes (lib/routes/chats.js)
  handleMemoryRoutes ||= createMemoryRoutes({ center: memoryCenter, learner: chatLearner, project: projectMemory, send, readBody });
  if (await handleMemoryRoutes(req, res, url) !== false) return; // the three kinds of memory: the window, the tools, history, import and export (lib/routes/memory.js)
  handleEverythingRoutes ||= createEverythingRoutes({ everything: await everythingUse(), getSettings: () => settings, isFullPath, readBody, send });
  if (await handleEverythingRoutes(req, res, url) !== false) return; // Export All and Import All (lib/routes/everything.js)
  handleRunningRoutes ||= createRunningRoutes({
    rewindWorld,
    agentsFor, APP_LAUNCH, automationsView, backgroundTasks, browserInteract, browserView, cleanTurn, cliEnv,
    commandPolicy, computerUse, dataDir: DATA, getBrowserState, getComputerP: () => computerP, getPORT: () => PORT,
    getSettings: () => settings, isDownloadCommand, lastModelRef, PERMISSION_PRESETS, readBody, resolveIn, ROOT,
    runAutomationNow, runManageTask, running, sanitizeTask, saveSettings, send, serverT, sleeper, sshAskpass, syncWakeTask,
    taskOf, taskRow, tasksFor, tasksOf, terminals, userBrowser,
  });
  if (await handleRunningRoutes(req, res, url) !== false) return; // what runs beside a chat: tasks, timers, terminals, browsers, helpers, automations (lib/routes/running.js)
  handleUpkeepRoutes ||= createUpkeepRoutes({
    codeToolsAutoOn, confirmReleaseUpdate, dataDir: DATA, getSettings: () => settings, getWorkspaceTrust, ideAgentSpec,
    ideList, ideSelfTest, localWs, netWatch, readBody, reaToolList, resolveIn, revealPath, runSelfUpdate,
    sandboxSelfTest, saveSettings, selfUpdateState, send, setUpWorkFolders, setWorkspaceTrust, sharedFoldersMine,
    supportBundle, trustStore, updateAll, updatePlan,
  });
  if (await handleUpkeepRoutes(req, res, url) !== false) return; // updates, downloads, IDEs, trust, the sandbox, code tools (lib/routes/upkeep.js)
  handleProjectRoutes ||= createProjectRoutes({ editorTargets, getSettings: () => settings, openIde, readBody, resolveIn, saveSettings, send });
  if (await handleProjectRoutes(req, res, url) !== false) return; // the project panel, editors, a chat's folder and branch (lib/routes/project.js)

  if (p === '/api/info' && m === 'GET') {
    return send(res, 200, {
      version: APP_VERSION,
      platform: process.platform,
      host: hostLabel(), // this PC's name (the project panel's Run on row)
      pc: url.searchParams.get('pc') === '0' ? pcToolsNow() : await answered(pcTools), // node, npm, git, python, pwsh on this PC (lib/shellfix.js), for the prompt; pc=0: without waiting for them
      home: os.homedir(),
      hostname: os.hostname(),
      dataDir: DATA,
      rootDir: ROOT,
      noProjectDir: outputDir(), // where No-project chats work: the shared Comedy Harness folder (Documents\Comedy Harness on every OS)
      outputDir: outputRoot(), scratchRoot: scratchRoot(DATA), // the Comedy Harness folder and the chats' scratchpads (lib/workfolders.js)
      projectsDir: projectsDir(), // where a build asked for with no folder goes
      electronBrowser: typeof global.electronBrowserInteract === 'function',
      textReading: await canReadText(), // text in pictures can be read here (Linux: only with Tesseract)
      screenCapture: !!screenCaptureWhere().how, // screen_capture can see this PC's screen (lib/computer/look.js): the page offers it
    });
  }

  // ---- The loading screen (lib/startup.js): every check runs at once, and ?stream=1 sends each as it ends (NDJSON).
  // One run answers every window that opens within 5 seconds, so two windows opening together do not run it twice.
  if (p === '/api/startup' && m === 'GET') {
    const now = Date.now();
    if (!startupRun || (startupRun.result && now - startupRun.at > 5000)) {
      const run = { at: now, done: [], listeners: new Set(), result: null, promise: null };
      run.promise = startupChecks.run({ onCheck: (c) => { run.done.push(c); for (const f of run.listeners) f(c); } })
        .then((r) => { run.result = r; run.at = Date.now(); return r; }, (e) => { if (startupRun === run) startupRun = null; throw e; });
      startupRun = run;
    }
    const run = startupRun;
    if (url.searchParams.get('stream') !== '1') return send(res, 200, await run.promise);
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
    const write = (c) => { if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify({ type: 'check', ...c })}\n`); };
    for (const c of run.done) write(c); // a window that came in late gets what already finished
    const onCheck = (c) => write(c);
    run.listeners.add(onCheck);
    res.on('close', () => run.listeners.delete(onCheck)); // this window went away: the run itself still finishes
    try {
      const r = await run.promise;
      if (!res.writableEnded && !res.destroyed) res.end(`${JSON.stringify({ type: 'done', ok: r.ok, ms: r.ms })}\n`);
    } finally { run.listeners.delete(onCheck); }
    return;
  }

  // The model menu's "Recently Used" (public/app.js, noteModelUsed), changed here in one place: each window has its own
  // copy of the settings, and one writing its whole copy lost the models another window had added.
  if (p === '/api/settings/recent-model' && m === 'GET') return send(res, 200, { recentModels: settings.recentModels || [], pinnedModels: settings.pinnedModels || [] });
  if (p === '/api/settings/recent-model' && m === 'POST') {
    const { provider, name } = await readBody(req);
    if (typeof provider !== 'string' || typeof name !== 'string' || !provider || !name || provider === 'studio') return send(res, 400, { error: 'provider and name' });
    settings.recentModels = recentWith(settings.recentModels, { provider, name });
    await saveSettings();
    return send(res, 200, { recentModels: settings.recentModels });
  }
  if (p === '/api/settings' && m === 'GET') return send(res, 200, publicSettings());
  if (p === '/api/settings/defaults' && m === 'GET') { const { apiKeys, searchKeys, ...d } = DEFAULT_SETTINGS; return send(res, 200, d); }
  if (p === '/api/settings' && m === 'PUT') {
    const body = await readBody(req);
    for (const [k, v] of Object.entries(body)) {
      if (!(k in DEFAULT_SETTINGS) || k === 'seenSkills') continue;
      if (k === 'apiKeys') {
        if (!v || typeof v !== 'object') continue;
        for (const [id, key] of Object.entries(v)) applyApiKey(id, key);
        continue;
      }
      if (k === 'searchKeys') {
        if (!v || typeof v !== 'object') continue;
        for (const [id, key] of Object.entries(v)) {
          if (!['tavily', 'brave', 'exa', 'kagi', 'perplexity', 'github', 'gitlab', 'gitea', 'forgejo'].includes(id) && !/^forge:[a-z0-9.:-]+$/i.test(id)) continue; // (github/gitlab/gitea: forge tokens)
          if (typeof key === 'string' && key.trim()) settings.searchKeys[id] = key.trim(); else delete settings.searchKeys[id];
          unreadableKeys.delete(`searchKeys/${id}`);
          if (id === 'github') clearGhCache();
          if (id === 'gitlab') clearGlabCache();
        }
        continue;
      }
      if (k === 'githubUseCli') { settings.githubUseCli = v !== false; clearGhCache(); continue; }
      if (k === 'oauthTokens' || k === 'providerOAuth' || k === 'pcLink') continue; // a sign-in writes the tokens; the OAuth app goes through /api/provider-oauth/config
      if (k === 'localEngines') {
        if (!Array.isArray(v)) continue;
        const prev = settings.localEngines || [];
        settings.localEngines = v.filter((e) => e && typeof e === 'object' && isLoopbackUrl(e.url)).slice(0, 20).map(cleanEngineEntry);
        for (const old of prev) if (!settings.localEngines.some((n) => n.url === old.url)) clearStartStatus(old.url);
        engineCache = null;
        continue;
      }
      if (k === 'localEngineScan') { settings.localEngineScan = v !== false; engineCache = null; continue; }
      if (k === 'persistentTerminals') {
        settings.persistentTerminals = !!v;
        terminals.setPersistentHost(!!v);
        if (!v) stopPtyHost(DATA).catch(() => {}); // turning it off stops the background host and its shells
        continue;
      }
      if (k === 'permissions' && v && typeof v === 'object') {
        settings.permissions = { ...settings.permissions, ...v };
        if (v.toolApproval) settings.permissionPreset = v.toolApproval;
        continue;
      }
      if (k === 'automations' && Array.isArray(v)) {
        const mine = new Map((settings.automations || []).map((a) => [a.id, a]));
        settings.automations = v.filter((a) => a && typeof a === 'object').map((a) => {
          const cur = mine.get(a.id);
          if (!cur) return a;
          const toggled = a.enabled !== cur.enabled || a.every !== cur.every || a.cron !== cur.cron || a.at !== cur.at || a.time !== cur.time;
          return { ...a, lastRun: toggled ? Math.max(a.lastRun || 0, cur.lastRun || 0) : (cur.lastRun || a.lastRun), lastResult: cur.lastResult, history: cur.history };
        });
        setTimeout(() => { syncWakeTask().catch(() => {}); reminders.arm(); }, 500); // the wake-up task follows the next automation
        continue;
      }
      if (k === 'permissionPreset') {
        settings.permissionPreset = v;
        settings.permissions.toolApproval = v;
        continue;
      }
      if (k === 'projectScripts') continue; // (saved through /api/project/scripts, per project)
      if (k === 'projectPanelHidden') { settings.projectPanelHidden = Array.isArray(v) ? v.map(String).filter((x) => /^[A-Za-z]{2,20}$/.test(x)).slice(0, 12) : []; continue; }
      if (k === 'openInEditor') { settings.openInEditor = String(v || '').replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 60); continue; }
      if (k === 'obsidianVault') { settings.obsidianVault = typeof v === 'string' && v.trim() ? path.resolve(v.trim()) : ''; continue; }
      if (k === 'customizations') { // MCP servers (with their keys) change through /api/customizations only
        if (v && typeof v === 'object') settings.customizations = { ...settings.customizations, ...v, mcpServers: settings.customizations.mcpServers, mcpTrusted: settings.customizations.mcpTrusted, mcpOauth: settings.customizations.mcpOauth, pluginConfig: settings.customizations.pluginConfig, modStorage: settings.customizations.modStorage };
        continue;
      }
      settings[k] = k === 'savedInfo' ? normalizeSaved(v) : k === 'personalization' ? normalizePersonalization(v) : k === 'webResults' ? normalizeWebResults(v) : v;
    }
    await saveSettings({ memoryBy: String(body.memoryBy || 'you') });
    if ('phoneApprovals' in body || 'phoneModels' in body || 'phonePort' in body) await syncPhone().catch(() => {}); // (a reset turns the phone page off too)
    return send(res, 200, publicSettings());
  }

  // ---- Projects CRUD
  if (p === '/api/projects' && m === 'GET') {
    return send(res, 200, settings.projects || []);
  }
  if (p === '/api/projects' && m === 'POST') {
    const body = await readBody(req);
    const sshUrl = body.ssh ? toRemoteUrl(body.path) : isRemote(body.path) ? toRemoteUrl(body.path) : '';
    if ((body.ssh || isRemote(body.path)) && !sshUrl) return send(res, 400, { error: 'Write the SSH folder as user@host:/path/to/project (or ssh://user@host/path).' });
    const wslUrl = body.wsl && body.distro ? toWslUrl(body.distro, body.path || '~') : isWsl(body.path) ? String(body.path).trim() : '';
    const dockerUrl = body.docker && body.container ? toDockerUrl({ scheme: body.devcontainer ? 'devcontainer' : 'docker', container: body.container, workspaceFolder: body.workspaceFolder || body.path || '/workspace' }) : isDocker(body.path) && parseDocker(body.path) ? String(body.path).trim() : '';
    const dir = sshUrl || wslUrl || dockerUrl || (body.path ? path.resolve(body.path.startsWith('~') ? path.join(os.homedir(), body.path.slice(1)) : body.path) : '');
    if (!dir || (!sshUrl && !wslUrl && !dockerUrl && !fs.existsSync(dir))) return send(res, 400, { error: 'The project’s folder isn’t there anymore.' });
    const existing = (settings.projects || []).find((x) => normalizePathKey(x.path) === normalizePathKey(dir));
    if (existing) {
      if (body.name) existing.name = body.name.trim();
      existing.updated = Date.now();
      await saveSettings();
      return send(res, 200, existing);
    }
    const proj = {
      id: `proj_${crypto.randomBytes(4).toString('hex')}`,
      name: (body.name || (sshUrl ? `${parseRemote(sshUrl).host}:${path.posix.basename(parseRemote(sshUrl).root) || '/'}` : path.basename(dir)) || dir).trim(),
      path: dir,
      startupCommand: body.startupCommand || '',
      checkoutMode: body.checkoutMode || 'local',
      rules: body.rules || '',
      permissions: body.permissions || null,
      created: Date.now(),
      updated: Date.now(),
    };
    settings.projects = [...(settings.projects || []), proj];
    await saveSettings();
    return send(res, 200, proj);
  }
  // New sidebar order: { order: [project ids] }. Projects the list leaves out keep their order, after the others.
  if (p === '/api/projects' && m === 'PUT') {
    const { order } = await readBody(req);
    if (!Array.isArray(order)) return send(res, 400, { error: 'order must be a list of project ids' });
    const list = settings.projects || [];
    const byId = new Map(list.map((x) => [x.id, x]));
    const placed = new Set(order.filter((id) => byId.has(id)));
    settings.projects = [...[...placed].map((id) => byId.get(id)), ...list.filter((x) => !placed.has(x.id))];
    await saveSettings();
    return send(res, 200, settings.projects);
  }
  const pm = p.match(/^\/api\/projects\/([^/]+)$/);
  if (pm) {
    let pid;
    try { pid = decodeURIComponent(pm[1]); } catch { return send(res, 400, { error: 'bad project id' }); }
    const idx = (settings.projects || []).findIndex((x) => x.id === pid);
    if (idx < 0) return send(res, 404, { error: 'That project isn’t there anymore.' });
    if (m === 'PUT') {
      const patch = await readBody(req);
      const cur = settings.projects[idx];
      // Projects work like folders, so two of them can't share one: a chat would belong to both.
      if (patch.path !== undefined && settings.projects.some((x, i) => i !== idx && normalizePathKey(x.path) === normalizePathKey(patch.path))) {
        return send(res, 400, { error: 'Another project already uses that folder.' });
      }
      const nextPath = patch.path !== undefined
        ? ((isRemote(patch.path) || isWsl(patch.path) || isDocker(patch.path)) ? String(patch.path).trim() : path.resolve(String(patch.path)))
        : undefined;
      settings.projects[idx] = {
        ...cur,
        ...(patch.name !== undefined ? { name: String(patch.name).trim() || cur.name } : {}),
        ...(nextPath !== undefined ? { path: nextPath } : {}),
        ...(patch.startupCommand !== undefined ? { startupCommand: String(patch.startupCommand) } : {}),
        ...(patch.checkoutMode !== undefined ? { checkoutMode: patch.checkoutMode } : {}),
        ...(patch.rules !== undefined ? { rules: String(patch.rules) } : {}),
        ...(patch.permissions !== undefined ? { permissions: patch.permissions } : {}),
        ...(patch.vault !== undefined ? { vault: typeof patch.vault === 'string' && patch.vault.trim() ? path.resolve(patch.vault.trim()) : '' } : {}),
        updated: Date.now(),
      };
      await saveSettings();
      return send(res, 200, settings.projects[idx]);
    }
    if (m === 'DELETE') {
      settings.projects = settings.projects.filter((x) => x.id !== pid);
      await saveSettings();
      return send(res, 200, { ok: true });
    }
  }

  // ---- Setup & Environment Diagnostics (/doctor)
  if (p === '/api/doctor' && m === 'GET') {
    try { return send(res, 200, await setupCheck(url.searchParams.get('workspace') || '')); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }

  // Custom modes (lib/modes.js): the built-in five plus .comedy/modes/*.md (the project's and ~/.comedy's).
  if (p === '/api/modes' && m === 'GET') {
    return send(res, 200, { modes: discoverModes(url.searchParams.get('ws') || url.searchParams.get('workspace') || '') });
  }
  // Spend caps (public/spendcap.js): today's cost across every chat, from the usage the replies already keep.
  if (p === '/api/spend/today' && m === 'GET') {
    return send(res, 200, await spendToday({ exclude: url.searchParams.get('exclude') || '' }));
  }

  // ---- The live event stream (lib/runtime/event-bus.js): tool calls, saved chats, changed files, hooks, background
  // tasks, automations and workspace changes, for every surface at once. Server-sent events read with fetch (the app
  // header is required, like every /api call); ?since=<seq> or Last-Event-ID replays what was missed (a bus.gap event
  // says when it is too old); ?types=a,b and ?sessionId= narrow it. A client too slow to keep up is dropped.
  if (p === '/api/events' && m === 'GET') {
    eventBus.attachSse(req, res, { since: url.searchParams.get('since') ?? undefined, types: url.searchParams.get('types') || null, sessionId: url.searchParams.get('sessionId') || '' });
    return;
  }
  if (p === '/api/events/stats' && m === 'GET') return send(res, 200, { ...eventBus.stats(), watchers: watcherStatus(), chatIndex: { sqlite: sqlIndex.available, chats: sqlIndex.size }, snapshots: snapshotsOn() });
  // ---- Workspace snapshots (see snapshotTurn): turn marks, a turn's net changes (the Deliverables card), one hunk back.

  if (p === '/api/worktree/helper' && m === 'POST') {
    const { workspace, label, sparsePaths, symlinkDirectories } = await readBody(req);
    try {
      const wt = await createHelperWorktree(workspace, label, { sparsePaths, symlinkDirectories });
      runHooks('WorktreeCreate', { worktree_path: wt.root, branch: wt.branch, label: label || '' }, workspace).catch(() => {}); // your hooks (not waited for)
      return send(res, 200, { ok: true, ...wt });
    } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
  }
  if (p === '/api/worktree/finish' && m === 'POST') {
    const body = await readBody(req);
    const tmpRoot = path.resolve(os.tmpdir(), 'comedy-worktrees');
    const rootPath = body.root ? path.resolve(String(body.root)) : '';
    if (!rootPath || rootPath.toLowerCase() === tmpRoot.toLowerCase() || !insideDir(tmpRoot, rootPath)) return send(res, 400, { error: 'not a helper worktree' });
    try {
      const fin = await finishHelperWorktree(body);
      runHooks('WorktreeRemove', { worktree_path: body.root, branch: fin.branch || '', changed: !!fin.changed }, body.repo || '').catch(() => {});
      return send(res, 200, { ok: true, ...fin });
    } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
  }
  if (p === '/api/worktrees/remove' && m === 'POST') {
    const { workspace, worktree, branch } = await readBody(req);
    try {
      const r = await removeWorktree(workspace, { worktree, branch });
      runHooks('WorktreeRemove', { worktree_path: worktree || '', branch: branch || '' }, workspace).catch(() => {});
      return send(res, 200, r);
    } catch (e) { return send(res, 400, { error: e.message }); }
  }
  // Hooks for one event (the app calls this only for events that have hooks): { decision, reason, context, errors }.

  // Whose REA runs a call: the chat's (a helper's calls come with its chat's id), so open targets stay per chat.
  const chatOfRea = (id) => String(id || '').slice(0, 80);
  const tm = p.match(/^\/api\/tools\/([a-zA-Z0-9_-]+)$/);
  if (tm && m === 'POST') {
    const toolName = tm[1];
    // Every REA tool is rea_<name> (lib/rea.js runs it in the REA server); every other MCP server's tool is
    // mcp_<server>_<tool> (lib/mcpservers.js). Extension tools (lib/extensions.js) route here too with the same approvals.
    // On an SSH project (lib/remote.js) the file and command tools run over ssh.
    let fn = ((REMOTE_TOOLS.has(toolName) || WSL_TOOLS.has(toolName) || DOCKER_TOOLS.has(toolName)) && ((a, w, c) => { const ef = envToolFor(toolName, w, c); return ef ? ef(a, c) : tools[toolName](a, w, c); })) || tools[toolName] || (toolName.startsWith('rea_') ? (a, ws, c) => reaCall(toolName.slice(4), a, ws, settings, undefined, chatOfRea(c?.sessionId))
      : toolName.startsWith('mcp_') ? async (a, ws, c) => { const out = await mcpCall(settings, ws, toolName, a, { signal: c?.signal }); return /screen_?shot|screen_?capture/i.test(toolName) ? withShotKept(out, 'Screenshot') : out; } : null);
    const { args: given = {}, workspace, sessionId, confirmed, approval, grants, hook, mode, turn, stream, preset, addedFolders, local, sight, toolCallId, runId, needs, by, attached } = await readBody(req); const args = fromOutside(toolName, given);
    // What the chat has attached and this call names (the pictures of edit_image and create_image, the texts of calculate_with_code): from the window,
    // never from the AI, which could reach a file that way without a yes.
    const seen = attached && typeof attached === 'object' ? { ...args, attached } : args;
    if (!fn && isOwn(toolName)) fn = (a, w, c) => ownTools.run(toolName, a, w, c);
    if (!fn) {
      const extTool = await extensions.getTool(toolName, workspace || '').catch(() => null);
      if (extTool) fn = (a, w, c) => extensions.runTool(toolName, a, w, c);
    }
    if (!fn) return send(res, 404, { ok: false, output: `Unknown tool ${toolName}` });
    // A durable run (runId = "<chat>:<tool call id>", roadmap Step 19): one that already runs or ran is joined, not
    // started again (it was allowed when it started); it goes on when the page goes away.
    let durableRun = isRunId(runId) && String(runId).startsWith(`${sessionId}:`) ? String(runId) : '';
    const joinRun = durableRun ? runtimeTools.get(durableRun) : null;
    if (joinRun && joinRun.status !== 'stopped' && joinRun.tool === toolName) return joinToolRun(res, joinRun, !!stream);
    if (joinRun && joinRun.status !== 'stopped') durableRun = ''; // (the same id for another tool: not the same call)
    if (!workspace) { // No project: no working folder (noFolderProblem)
      const why = noFolderProblem(toolName, seen);
      if (why) return send(res, 200, { ok: false, output: `Error: ${why}` });
    }
    // Approved: a one-time approval for exactly this call (lib/approvals.js). Studio and note tools keep their asks in
    // the page and still say confirmed.
    const approved = PAGE_DECIDES.has(toolName) ? !!confirmed : approvals.use(approval, { sessionId, tool: toolName, args });
    const limits = { preset: PERMISSION_PRESETS.has(preset) ? preset : undefined, addedFolders, confirmed: approved };
    // The limits that hold even when the user approved (permission limits on the server, above).
    const lim = toolLimits(toolName, seen, workspace, limits);
    if (lim?.refuse) return send(res, 200, { ok: false, output: `Error: ${lim.refuse}` });
    if (lim?.ask) return send(res, 200, { ok: false, needsConfirmation: true, output: `Error: ${lim.ask}` });
    // A custom mode's own limits (lib/modes.js): its tool allow-list and editPaths, above the user's approval.
    const modeWhy = modeToolProblem(toolName, args, workspace, mode);
    if (modeWhy) return send(res, 200, { ok: false, output: `Error: ${modeWhy}` });
    // Whether this call needs the user's OK, decided here from the same rules the page uses (public/approval.js).
    // wantsUndo: the user's own latest message asks for an undo, so undo_changes runs without asking again.
    const clean = cleanTurn(turn);
    const decision = serverApproval(toolName, seen, workspace, { preset: limits.preset, addedFolders, grants, hook, mode, sessionId, wantsUndo: clean.wantsUndo });
    if (decision === 'deny') return send(res, 200, { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` });
    // edit_media without FFmpeg: a yes counts only when the card said that it is downloaded first.
    if (decision !== 'run' && approved && toolName === 'edit_media' && needs !== 'FFmpeg' && !findFfmpeg()) return send(res, 200, { ok: false, needsConfirmation: true, needs: { name: 'FFmpeg', megabytes: ffmpegMegabytes() }, output: 'Error: FFmpeg has to be downloaded first. Explicit user confirmation is required before downloading anything.' });
    if ((decision === 'ask' || decision === 'check') && !approved) {
      // The AI is using the computer: Comedy Harness comes back on screen so the user sees what to approve.
      if (computerP) computerUse().then(({ c }) => c.surface(sessionId)).catch(() => {});
      const dl = approvalCtx(toolName, args, workspace, { preset: limits.preset, addedFolders }).download;
      return send(res, 200, { ok: false, needsConfirmation: true, decision, output: dl ? 'Error: Download detected. Explicit user confirmation is required before downloading anything.' : 'Error: This action needs the user\'s OK first.' });
    }
    // The page went away before the answer (Stop): tools that can be stopped get the signal (run_command kills its
    // process tree).
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableFinished && !durableRun) ac.abort(); });
    const ctx = { sessionId, by: String(by || '').slice(0, 120), turn: clean, signal: ac.signal, preset: limits.preset, addedFolders: limits.addedFolders, mode: typeof mode === 'string' ? mode : '', grants: Array.isArray(grants) ? grants : [], approved: approved || (Array.isArray(grants) && grants.includes(toolName)), local: local === true, sight: sight && typeof sight === 'object' ? sight : null, toolCallId: typeof toolCallId === 'string' ? toolCallId.slice(0, 80) : '' };
    // Code mode's privacy (lib/codemode.js): a token like [EMAIL_1] the AI passes on becomes the real value for the tool.
    const priv = toolName !== 'run_code' ? codePrivacy.get(String(sessionId || '')) : null;
    const runArgs = priv ? priv.untokenize(args) : args;
    const finishVal = (resVal) => ({ ok: true, output: finishToolOutput(toolName, args, resVal && typeof resVal === 'object' && 'text' in resVal ? resVal.text : resVal, workspace, sessionId), meta: (resVal && typeof resVal === 'object' && resVal.meta) || null });
    memoryDream.noteActivity(); chatLearner.noteActivity();
    // Live events (GET /api/events) and the project folder's watcher (lib/watcher.js), started by the first tool call
    // there, so a file changed outside the chat is marked stale for the agent and the Files tab refreshes.
    publishEvent('tool.start', { sessionId: sessionId || '', tool: toolName, turn: ctx.turn?.id || '' });
    if (workspace && localWs(workspace) && fs.existsSync(workspace)) { try { watchWorkspace(workspace); } catch { /* not watchable */ } }
    {
      const inner = fn; const turnId = ctx.turn?.id || '';
      fn = async (a, w, c) => {
        try {
          if (!READ_TOOLS.has(toolName)) await afterTurnStart(workspace, c.signal);
          const r = await inner(a, w, c);
          const fc = r && typeof r === 'object' ? r.meta?.fileChanges : null;
          if (fc?.length) publishEvent('files.changed', { sessionId: sessionId || '', tool: toolName, workspace: workspace || '', files: fc.slice(0, 50).map((x) => ({ path: x.path, status: x.status })) });
          return r;
        } finally { /* (run_command's snapshots: its own wrapper, below the old copies) */ }
      };
    }
    const toolStart = Date.now();
    const recordToolSpan = (ok) => {
      publishEvent('tool.end', { sessionId: sessionId || '', tool: toolName, turn: ctx.turn?.id || '', ok: !!ok, ms: Date.now() - toolStart });
      if (sessionId) {
        telemetry.recordSpan(sessionId, {
          name: `tool:${toolName}`,
          kind: 'tool',
          turnId: ctx.turn?.id || '',
          startMs: toolStart,
          endMs: Date.now(),
          status: ok ? 'ok' : 'error',
          attributes: { tool: toolName, ok: !!ok },
        });
      }
    };
    // stream: true answers in NDJSON lines: {"type":"chunk","text"} while the tool prints (run_command), then
    // {"type":"result", ok, output, meta}. Chunks are batched every 120 ms.
    // One run of the tool. A durable run gets the run's own signal (Stop, from any window) and keeps what it prints.
    const runOnce = async (c) => {
      let out;
      try { out = finishVal(await fn(seen === args ? runArgs : { ...runArgs, attached }, workspace, c)); } catch (e) { out = { ok: false, output: `Error: ${hideSecrets(null, toolError(toolName, args, e, workspace))}`, meta: e?.meta || null, ...(e?.code === 'GH_CLI_SETUP_REQUIRED' ? { code: e.code, ghSetup: { installed: !!e.ghSetup?.installed } } : {}) }; } // (the page asks the user about GitHub CLI: askGitHubCli)
      if (c.ranAs) out.meta = { ...out.meta, ranAs: c.ranAs }; // (its place on the list of what ran: recordCommand in lib/tasks.js)
      recordToolSpan(out.ok);
      return out;
    };
    const runMeta = { sessionId: sessionId || '', turnId: ctx.turn?.id || '', tool: toolName, toolCallId: ctx.toolCallId };
    const startDurable = () => runtimeTools.start(durableRun, runMeta, (signal, run) => runOnce({ ...ctx, signal, onChunk: (t) => runtimeTools.chunk(run, hideSecrets(null, t)), onNested: (call) => runtimeTools.nested(run, call), askInChat: askInChat((call) => runtimeTools.nested(run, call), signal, sessionId) }));
    if (stream) {
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
      res.flushHeaders(); // a tool that prints nothing while it works (sleep_timer) still answers at once, not only at its result
      let buf = ''; let timer = null;
      const flush = () => { timer = null; if (buf && !res.writableEnded) { res.write(`${JSON.stringify({ type: 'chunk', text: buf })}\n`); buf = ''; } };
      const onChunk = (t) => { buf += hideSecrets(null, t); if (buf.length > 16000) buf = buf.slice(-16000); if (!timer) timer = setTimeout(flush, 120); };
      const onNested = (call) => { if (!res.writableEnded) res.write(`${JSON.stringify({ type: 'nested', call })}\n`); }; // run_code's own tool calls, as they start and end
      let out;
      if (durableRun) {
        const { promise } = startDurable();
        const off = runtimeTools.listen(durableRun, { chunk: onChunk, nested: onNested });
        out = await promise; off();
      } else out = await runOnce({ ...ctx, onChunk, onNested, askInChat: askInChat(onNested, ctx.signal, sessionId) });
      clearTimeout(timer); flush();
      if (!res.writableEnded) res.end(`${JSON.stringify({ type: 'result', ...out })}\n`);
      return;
    }
    return send(res, 200, durableRun ? await startDurable().promise : await runOnce(ctx));
  }

  // !command shell escape (the composer's and the CLI's): the user's own command, through exactly the same guards
  // as run_command (permission rules, denylist, Sandbox, Download Guard), but structured: raw stdout/stderr/exit
  // code for the shell card and the context note. No model call happens here.
  if (p === '/api/shell-escape' && m === 'POST') {
    const body = await readBody(req);
    const command = String(body.command || '').trim();
    if (!command) return send(res, 400, { error: 'command is required' });
    const sessionId = String(body.sessionId || '');
    let ws = String(body.ws || '');
    if (!ws && ID_RE.test(sessionId)) ws = (await readSession(sessionId))?.workspace || '';
    if (!ws) return send(res, 200, { ok: false, error: noFolderProblem('run_command', { command }) });
    const args = { command };
    const approved = approvals.use(body.approval, { sessionId, tool: 'run_command', args });
    const limits = { preset: PERMISSION_PRESETS.has(body.preset) ? body.preset : undefined, addedFolders: body.addedFolders, confirmed: approved };
    const lim = toolLimits('run_command', args, ws, limits);
    if (lim?.refuse) return send(res, 200, { ok: false, error: lim.refuse });
    if (lim?.ask) return send(res, 200, { ok: false, needsConfirmation: true, error: lim.ask });
    const decision = serverApproval('run_command', args, ws, { preset: limits.preset, addedFolders: limits.addedFolders, grants: body.grants, hook: '', mode: 'agent', sessionId });
    if (decision === 'deny') return send(res, 200, { ok: false, denied: true, error: DONTASK_DENIED });
    if ((decision === 'ask' || decision === 'check') && !approved) {
      const dl = approvalCtx('run_command', args, ws, { preset: limits.preset, addedFolders: limits.addedFolders }).download;
      return send(res, 200, { ok: false, needsConfirmation: true, decision, error: dl ? 'Download detected. Explicit user confirmation is required before downloading anything.' : 'This command needs the user\'s OK first.' });
    }
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableFinished) ac.abort(); });
    try {
      const r = await tools.run_command({ command, timeout_seconds: body.timeout_seconds }, ws, { sessionId, turn: cleanTurn(body.turn), signal: ac.signal, preset: limits.preset, addedFolders: limits.addedFolders, structured: true, approved });
      return send(res, 200, { ok: true, ...r });
    } catch (e) {
      return send(res, 200, { ok: false, error: e.message });
    }
  }

  if (p === '/api/rea' && m === 'POST') {
    const { path: targetPath } = await readBody(req);
    try { return send(res, 200, await inspectArtifactQuick(targetPath)); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }

  return send(res, 404, { error: 'unknown endpoint' });
}

// ---------------------------------------------------------------- previews of pages the AI builds
// The small server that shows pages and artifacts apart from the app, moved out of server.js: lib/previewsites.js
const previewSitesParts = createPreviewSites({
  normalizePathKey,
});
const { mcpAppCsp, artifactUrl, artifactView } = previewSitesParts;
export const { previewUrlFor } = previewSitesParts;

// One of the window's own requests, from the terminal: the same route answers it, in this process, with no server listening.
// -> what the window would get; an error of the route is thrown.
async function callApi(method, address, body) {
  const url = new URL(address, 'http://127.0.0.1'); const parts = []; let status = 200;
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { method, url: address, headers: { 'x-comedy': '1' }, socket: {} });
  const res = new Writable({ write(chunk, _enc, done) { parts.push(Buffer.from(chunk)); done(); } });
  Object.assign(res, { writeHead: (code) => { status = code; return res; }, setHeader: () => res, getHeader: () => undefined, flushHeaders: () => {} });
  await handleApi(req, res, url); const text = Buffer.concat(parts).toString('utf8');
  let data = text; try { data = text ? JSON.parse(text) : {}; } catch { /* a text */ }
  if (status >= 400) throw new Error(data?.error || `HTTP ${status}`);
  return data;
}
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || HOST}`); } catch { return send(res, 400, { error: 'bad request url' }); }
  try {
    if (!trusted(req)) return send(res, 403, { error: 'requests from other sites are not allowed' });
    // The page's own files. They don't wait for the saved keys (most of a second on Windows), so the page loads meanwhile;
    // everything else does. A new address of another kind has to be added here.
    if (!/^\/(?:api|oauth|mods|web-image|export-all)\//.test(url.pathname)) return await serveStatic(req, res, url);
    await keysReady;
    // A mod's worker script (public/mods.js): its code after the small API, with a policy that lets it reach nothing.
    const modm = url.pathname.match(/^\/mods\/([\w.:%-]+)\/worker\.js$/);
    if (modm && req.method === 'GET') {
      let modName = '';
      try { modName = decodeURIComponent(modm[1]); } catch { return send(res, 400, { error: 'bad mod name' }); }
      const mod = listMods().find((x) => x.name === modName && x.enabled);
      if (!mod) { res.writeHead(404); return res.end(); }
      let code = '';
      try { code = fs.readFileSync(mod.file, 'utf8'); } catch { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; script-src 'self'" });
      return res.end(`${MOD_PRELUDE}${JSON.stringify(settings.customizations.modStorage?.[mod.name] || {})};\n(function(comedy){\n${code}\n})(self.comedy);\n`);
    }
    // The browser comes back here after signing in to an MCP server (lib/mcpoauth.js): a plain page, no app header.
    // The browser comes back here after signing in to a model provider with the user's own OAuth app (/login).
    if (url.pathname === '/oauth/provider-callback') {
      const state = url.searchParams.get('state') || '';
      const provider = providerOAuth.providerFor(state); // (read before completePkce uses the state up)
      let ok = false; let detail = '';
      try {
        if (url.searchParams.get('error')) throw new Error(url.searchParams.get('error_description') || url.searchParams.get('error'));
        await providerOAuth.completePkce(state, url.searchParams.get('code') || ''); ok = true;
      } catch (e) { detail = e.message; }
      if (provider) finishSignIn(provider, ok ? null : new Error(detail)); // an unknown state (a page any site can open) ends nothing
      const body = `<!doctype html><meta charset="utf-8"><title>Comedy Harness</title><body style="font:16px system-ui;background:#141414;color:#e2e2e2;display:grid;place-items:center;height:90vh"><div style="max-width:520px;text-align:center"><h2>${ok ? escHtml(serverT('Signed In')) : escHtml(serverT('Couldn’t sign in'))}</h2><p>${ok ? escHtml(serverT('You can close this tab and go back to Comedy Harness.')) : escHtml(serverT(detail))}</p></div></body>`;
      res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
      return res.end(body);
    }
    if (url.pathname === '/oauth/callback') {
      let ok = false; let detail = '';
      const state = url.searchParams.get('state') || '';
      const pendingKey = mcpOAuth.keyFor(state); // (read before callback uses the state up)
      try { const key = await mcpOAuth.callback(state, url.searchParams.get('code') || ''); forgetFailure(key); for (const w of oauthWaiters.get(key) || []) w.resolve(); ok = true; }
      catch (e) {
        detail = url.searchParams.get('error_description') || url.searchParams.get('error') || e.message;
        // That sign-in failed while manage_mcp waits for it: tell it now instead of making it wait out the clock.
        // Only the server the state belongs to: an unknown or stale state (a page any site can open) ends nothing.
        for (const w of (pendingKey && oauthWaiters.get(pendingKey)) || []) w.reject(new Error(detail));
      }
      const body = `<!doctype html><meta charset="utf-8"><title>Comedy Harness</title><body style="font:16px system-ui;background:#141414;color:#e2e2e2;display:grid;place-items:center;height:90vh"><div style="max-width:520px;text-align:center"><h2>${ok ? escHtml(serverT('Signed In')) : escHtml(serverT('Couldn’t sign in'))}</h2><p>${ok ? escHtml(serverT('You can close this tab and go back to Comedy Harness: the server connects with your sign-in now.')) : escHtml(serverT(detail))}</p></div></body>`;
      res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
      return res.end(body);
    }
    // A web picture an answer shows (lib/webimages.js): an <img> cannot send the app's header, so it has its own
    // address outside /api, with a random name. Only pictures, and never for another site's page.
    const wim = url.pathname.match(/^\/web-image\/([a-z0-9]{16})$/);
    if (wim && req.method === 'GET') {
      const pic = /^(?:same-origin|none)$/.test(req.headers['sec-fetch-site'] || 'none') ? await webImages.file(wim[1]) : null;
      if (!pic) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': pic.type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'same-origin' });
      return fs.createReadStream(pic.path).on('error', () => res.end()).pipe(res);
    }
    // What Export All saves (lib/everything.js): a download can't send the app's header either. The address works once, for
    // the page that asked for it.
    const all = url.pathname.match(/^\/export-all\/([a-f0-9]{32})$/);
    if (all && req.method === 'GET') {
      if (/^(?:same-origin|none)$/.test(req.headers['sec-fetch-site'] || 'none') && await (await everythingUse()).send(all[1], res)) return;
      res.writeHead(404); return res.end();
    }
    if (url.pathname.startsWith('/api/')) {
      // Every API call carries the app's header, reads too: a page or program that only knows the address (a
      // preview page, a fetch or a redirect to 127.0.0.1) can neither read chats nor start anything.
      // Local SDK clients (without Origin) may authenticate with the per-instance DATA/sdk-token on SDK routes.
      if (req.headers['x-comedy'] !== '1' && !sdkApi.isAuthorized(req, url.pathname)) return send(res, 403, { error: 'missing app header' });
      if (!photosKept.claim(req)) { req.resume(); return send(res, 409, { error: 'send the pictures again' }, { [PHOTOS]: 'gone' }); } // (nothing is done yet: the page sends all of it once more)
      return await handleApi(req, res, url);
    }
    return await serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    logLine('errors.log', `${req.method} ${url.pathname}: ${e?.stack || e}`);
    if (!res.headersSent) send(res, 500, { error: e.message });
    else res.end();
  }
});

let resolveReady, rejectReady, resolveOpen;
let autoTimer = null;
/** Resolves to the port the server is listening on, once the saved keys are read too. */
export const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
/** Resolves to the port a moment earlier: the page can be opened, what it asks waits for the keys (or fails as ready does). */
export const portOpen = Promise.race([new Promise((res) => { resolveOpen = res; }), ready]);
for (const p of [ready, portOpen]) p.catch(() => {}); // (whoever waits for one hears of it)

export {
  runtimeRunner, // the server runtime (roadmap Step 19): turns, durable replies and tool runs, hooks for every surface
  runtimeStreams,
  runtimeTools,
  serverT,
  browserSiteOf, // (the CLI: the site a browser action acts on, public/safety.js)
  codePrivacy,
  tasksFor, // what ran before (lib/tasks.js), for a model in the terminal that can't call read_tasks
  taskOf, // one of them in full, and how it went in words (/tasks in the terminal: lib/cli/tasks.js)
  taskWent,
  tasksOf,
  taskStore,
  selfUpdateState,
  runSelfUpdate,
  netWatch,
  ideAgentSpec,
  ideSelfTest,
  modelCatalog,
  localEngines,
  catalogStore,
  pricingFor,
  providerLogin,
  providerOAuth,
  oauthStatusAll,
  toolFor,
  sandboxSelfTest,
  artifactView,
  lspStatus,
  ensureServers,
  codeToolsStatus,
  ensureCodeTools,
  supportBundle,
  pluginReg,
  pluginsChanged,
  updatePlan,
  updateAll,
  pluginCommands,
  ROOT,
  APP_VERSION,
  PROVIDER_MAP,
  settings,
  saveSettings,
  openIde,
  publicSettings,
  setApiKey,
  checkProviderKey,
  apiKeySummary,
  allSessions,
  readSession,
  writeSession,
  searchSessions,
  trashSession,
  restoreSession, importFile,
  listTrash,
  setSessionPinned,
  setSessionArchived,
  tools,
  ownTools,
  github,
  forge,
  extensions,
  reloadAll,
  sdkApi,
  sidecars,
  webhooks,
  channels,
  discoverCustomizations,
  inspectArtifactQuick,
  browserInteract,
  runManageTask,
  sleeper, // sleep_timer's timers: the CLI wakes them when the user types mid-turn (srv.sleeper.wake)
  isDownloadCommand,
  resolveIn,
  cloudTarget,
  providerHeaders,
  discoverModels,
  reaCatalog,
  reaToolList,
  matchGuides,
  reaCall,
  reaStatus,
  REA_RISKY,
  stopRea,
  mcpToolList,
  mcpCall,
  mcpConnect,
  stopMcp,
  listMcpServers,
  mcpWouldDownload,
  finishToolOutput,
  toolError,
  workCheck,
  pcTools,
  cleanTurn,
  listGuides,
  webSearch, searchReads, callApi, everythingUse, engineKeeper, reminders, onRemind,
  ollamaLimits,
  ollamaModels,
  ollamaPull,
  ollamaDelete,
  ollamaUnload,
  instructionsFor,
  projectDocsFor,
  agentsFor,
  createHelperWorktree,
  finishHelperWorktree,
  namedFiles,
  namedFilesNote,
  runHooks,
  hooksOf,
  toolLimits,
  scratchDirFor,
  running,
  serverApproval,
  serverApprovalInfo,
  discoverModes,
  modeToolProblem, codeHost,
  spendToday,
  pendingElicitations,
  answerElicitation,
  takeChannelNotes,
  chatInsights,
  seeImages,
  imageFile, // (the CLI's view_chat_image: a picture a tool saved, read again)
  pickColors,
  setFlagRules,
  managedPolicy,
  approvals,
  pageDecides,
  policyFor,
  listCheckpoints,
  restoreCheckpoint,
  newId,
  DATA,
  vaultFor,
  projectOf,
  setSessionMcpServers,
  observe,
  freshness,
  markCreated,
  changeProblem,
  beforeChange,
  afterChange,
  planEdit,
  memoryStore,
  memoryDream,
  listMemories,
  addMemoryItem,
  deleteMemoryItem,
  exportMemoriesPayload,
  importMemoriesText,
  memoryCenter,
  projectMemory,
  memoryKeeper,
  telemetry,
  retention,
  traceFetch,
  flushTraceRecorders,
  trustStore,
  getWorkspaceTrust,
  setWorkspaceTrust,
  workspaceTrusted,
  confirmReleaseUpdate,
  keyringStatus,
  noDumpApply,
  sandboxNetProxies,
  eventBus,
  publishEvent,
  snapshotTurn, afterTurnStart,
  foldCommandChanges,
  sqlIndex,
  recallFromIndex,
  readChatMessages,
  automationsView,
  runAutomationNow,
  setAutomationEnabled,
  deleteAutomation,
  rewindWorld,
  findChatNotes, // (the CLI's read_chat_notes: the same notes the /api/chat-notes/find route gives the app)
};

// The other tools that photograph a page: their pictures are kept too (computer and screen_capture do it themselves).
for (const [name, took, label] of [
  ['web_interact', (a) => /^(?:screenshot|zoom)$/.test(a.action), (a) => (a.action === 'zoom' ? 'Browser close-up' : 'Browser')],
  ['preview_screenshot', () => true, () => 'Browser'],
  ['user_browser', (a) => a.action === 'screenshot', () => 'Your Browser'],
  ['run_e2e', () => true, () => 'Failed test'],
]) {
  const run = tools[name]; if (!run) continue;
  tools[name] = async (args = {}, ws, ctx) => { const out = await run.call(tools, args, ws, ctx); return took(args || {}) ? withShotKept(out, label(args || {})) : out; };
}
// Every command the AI runs goes on the list of what ran (lib/tasks.js), around all the wrappers above.
{ const run = tools.run_command; tools.run_command = recordCommand((args, ws, ctx) => run.call(tools, args, ws, ctx)); }
setTimeout(() => { answered(pcTools).catch(() => {}); }, 5000).unref?.(); // looked up once, off the startup path (sooner when the page or a prompt asks)
// REA, the other MCP servers and the background tasks the AI started (dev servers, watchers) run as their own
// processes: they go when Comedy Harness does (the engines it started too: engineKeeper). Before, background tasks were left
// running, still holding their ports.
// Whether screen_capture can see the screen from this process: the CLI and IDE sessions offer it only then.
export const screenCaptureOk = () => !!screenCaptureWhere().how;
// The turn that used the computer ended (the CLI; the app's page calls /api/computer/release).
export function releaseComputer(chatId) { if (computerP) computerP.then(({ c }) => c.release(chatId)).catch(() => {}); }
export function stopBackgroundTasks() {
  if (computerP) computerP.then(({ c }) => c.close()).catch(() => {}); // the bar goes, Comedy Harness comes back
  defaultSshPool.closeAll();
  sdkApi.stopAll();
  sidecars.stopAll({ wait: true });
  webhooks.stop().catch(() => {});
  memoryDream.stop(); chatLearner.stop();
  retention.stop();
  stopAllWatchers();
  sleeper.stopAll();
  eventBus.closeAll();
  closeTasks(); taskStore.stop();
  for (const child of autoRuns.values()) killProcessTree(child, { wait: true }); // automations still running
}

// ---------------------------------------------------------------- automations, run by the server
// A due automation runs the CLI's agent with no window (node cli.js run … --output-format json) in its working folder,
// with its own model and permission preset. Nothing that needs an OK runs: with nobody to ask, the answer is no, so a
// run never waits forever on an approval card; downloads never run. Its chat is saved with the others ("Automation:
// <name>"). It keeps working while the page is reloaded or closed (the browser version: as long as server.js runs;
// the desktop app: while it is open). Schedules: public/schedule.js (minutes, daily, once, cron).
const autoRuns = new Map(); // automation id -> its process
// How long a run may take: its own limit (public/schedule.js limitMinutes), 30 minutes unless changed.
const autoLimitMs = (a) => limitMinutes(a) * 60 * 1000;
function automationArgs(a, ws) {
  const perm = ['reads', 'workspace', 'all', 'ask', 'sandbox', 'dontask', 'auto'].includes(a.permission) ? a.permission : 'reads';
  const model = a.model?.name && a.model.provider !== 'studio' ? `${a.model.provider}:${a.model.name}` : '';
  // A wake-up (schedule_wakeup) goes on in the chat that asked for it; any other automation starts its own.
  const where = a.resumeChat ? ['--resume', a.resumeChat] : ['--title', `Automation: ${a.name}`, '--automation', a.id];
  const think = ['off', 'on', 'low', 'medium', 'high'].includes(a.think) ? ['--effort', a.think] : []; // (none picked: as a new chat)
  const turns = String(Math.max(30, limitMinutes(a))); // (a longer run may take more steps)
  return [path.join(ROOT, 'cli.js'), 'run', String(a.prompt || ''), '--output-format', 'json', '--perm', perm === 'all' ? 'turbo' : perm, ...where, '--max-turns', turns, '-C', ws, ...(model ? ['--model', model] : []), ...think];
}
const automationFolderGone = (a) => !!String(a?.workspace || '').trim() && !folderThere(a.workspace);
async function runAutomationNow(id, { wait = false } = {}) {
  const a = (settings.automations || []).find((x) => x.id === id);
  if (!a) return { ok: false, error: 'That automation isn’t there anymore.' };
  if (a.remind) { await reminders.ringNow(a); return { ok: true, result: a.lastResult }; } // (a reminder only rings: lib/reminders.js)
  if (autoRuns.has(id)) return { ok: false, error: 'This automation is running already.' };
  // Its own folder or none: a run whose folder was moved or deleted used to go on in the default or the home folder,
  // where its prompt ("clean up the old builds") means something else.
  const gone = automationFolderGone(a);
  if (gone) {
    a.lastRun = Date.now();
    a.lastResult = { at: a.lastRun, status: 'failed', code: 'folder-gone', error: `The folder is gone: ${a.workspace}` };
    a.history = [a.lastResult, ...(a.history || [])].slice(0, 20);
    if (a.every === 'once') a.enabled = false;
    await saveSettings().catch(() => {});
    publishEvent('automation.finished', { id, code: 1 });
    syncWakeTask().catch(() => {});
    return { ok: false, code: 'folder-gone', error: a.lastResult.error };
  }
  const ws = [a.workspace, settings.defaultWorkspace, os.homedir()].find((d) => d && folderThere(d));
  a.lastRun = Date.now();
  a.lastResult = { at: a.lastRun, status: 'running' };
  await saveSettings().catch(() => {});
  // The desktop app's own executable runs the CLI as plain Node (ELECTRON_RUN_AS_NODE); the browser version uses node.
  // The desktop app runs it in an Electron utility process (lib/nodeproc.js); the browser version with node.
  let child;
  try { const [script, ...rest] = automationArgs(a, ws); child = await spawnNodeScript(script, rest, { cwd: farFolder(ws) ? os.homedir() : ws, env: { ...cliEnv(), COMEDY_RUN_BY: 'automation' } }); } // (on the running list as an automation: lib/runningjobs.js)
  catch (e) { a.lastResult = { at: Date.now(), status: 'failed', error: e.message }; await saveSettings().catch(() => {}); return { ok: false, error: e.message }; }
  autoRuns.set(id, child);
  publishEvent('automation.started', { id });
  const awake = await keepAwake(); // the PC does not go to sleep in the middle of a run (desktop app)
  let out = ''; let err = '';
  asText(child);
  child.stdout.on('data', (d) => { out = (out + d).slice(-200000); });
  child.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
  let overTime = false;
  const limit = setTimeout(() => { overTime = true; killProcessTree(child); }, autoLimitMs(a));
  const finished = new Promise((resolve) => {
    let settled = false;
    const onDone = async (code, spawnErr = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(limit);
      autoRuns.delete(id);
      publishEvent('automation.finished', { id, code: code ?? 1 });
      awake?.();
      let res = null;
      if (!spawnErr) { try { res = JSON.parse(out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop() || 'null'); } catch { /* no result line */ } }
      // What the run itself saved (a memory it was told to keep) is read back before the result is saved over it.
      memoryKeeper.fresh();
      const cur = (settings.automations || []).find((x) => x.id === id);
      if (cur) {
        cur.lastResult = spawnErr ? { at: Date.now(), status: 'failed', error: String(spawnErr.message || spawnErr).slice(0, 300) }
          : res ? { at: Date.now(), status: res.is_error ? 'failed' : 'done', sessionId: res.session_id || '', summary: String(res.result || res.error || '').slice(0, 300), error: res.error || '' }
            : overTime ? { at: Date.now(), status: 'failed', code: 'time-limit', minutes: limitMinutes(cur), error: `Stopped after ${limitMinutes(cur)} minutes, its time limit.` }
              : { at: Date.now(), status: 'failed', error: (err.trim().split('\n').pop() || `exit code ${code}`).slice(0, 300) };
        if (cur.every === 'once' && cur.lastResult.status !== 'running') cur.enabled = false; // a one-time run is done
        cur.history = [cur.lastResult, ...(cur.history || [])].slice(0, 20); // the last 20 runs
        await saveSettings().catch(() => {});
        syncWakeTask().catch(() => {});
        resolve({ ok: cur.lastResult.status === 'done', result: cur.lastResult, error: cur.lastResult.error || '' });
      } else {
        resolve({ ok: !spawnErr && code === 0, result: null, error: spawnErr ? spawnErr.message : code === 0 ? '' : `exit code ${code}` });
      }
    };
    child.on('error', (e) => onDone(1, e));
    child.on('close', (code) => onDone(code));
  });
  return wait ? finished : { ok: true };
}
// Automations: turning them on and off, keeping the PC awake for them, and the task that wakes it, moved out of server.js: lib/automationtimer.js
const { syncWakeTask, automationsView, setAutomationEnabled, deleteAutomation, keepAwake, checkAutomationsNow } = createAutomationTimer({
  ROOT, autoRuns, automationFolderGone, runAutomationNow, saveSettings, takeSettings, ring: () => reminders.check(),
  live: { get settings() { return settings; } },
});
// What the AI does in Comedy Harness itself: its guide, the chats, a setting, reminders, and what this PC is. lib/tools/apptools.js
let onReminder = null; const onRemind = (fn) => { onReminder = fn; }; // (an open terminal shows it, too)
const { appTools, reminders } = createAppTools({
  root: ROOT, dataDir: DATA, phone: process.env.COMEDY_PHONE === '1', terminal: process.env.COMEDY_NO_LISTEN === '1', api: callApi, newId, projectOf, modelCatalog, askCard, saveSettings, takeSettings, say: serverT, language: () => settings.language || 'en',
  store: { allSessions, summarize, readSession, writeSession, cleanTags, trashSession, restoreSession, listTrash }, tell: (title, body, chat) => tellUser(title, body, chat, { always: true }), moved: () => { if (process.env.COMEDY_NO_LISTEN !== '1') syncWakeTask().catch(() => {}); },
  rang: (a) => { publishEvent('automation.finished', { id: a.id, code: 0 }); try { onReminder?.(a); } catch { /* the terminal is gone */ } }, live: { get settings() { return settings; } },
});
Object.assign(tools, appTools);
process.on('exit', () => { try { engineKeeper.leave(); } catch (e) { console.error(`[engines] not stopped: ${e.message}`); } runtimeStreams.stopAll(); runtimeTools.stopAll(); phoneBridge.stop().catch(() => {}); stopRea(); stopMcp(); stopBackgroundTasks(); stopLsp(); codeRunner.stopAll(); terminals.stopAll(); cdpBrowser?.destroy(); prWatcher.stopAll(); previewMgr.stopAll(); sandboxNetProxies.stopAllSync(); if (process.platform === 'win32') { try { cleanupSandboxGrants(DATA, { currentPid: process.pid }); } catch { /* ignore */ } } });
// The browser version (node server.js): Ctrl+C or closing its window ends the process without the 'exit' handlers
// unless the signal is caught. (Not in the CLI, which handles its own keys, nor in the desktop app.)
if (!EMBEDDED && process.env.COMEDY_NO_LISTEN !== '1') for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => process.exit(0));

// Windows keeps blocks of ports for itself (Hyper-V, WSL and Docker take them when the PC starts), and a port in one answers
// EACCES. The app starts on a free one then, like the desktop app does when another program has its port.
let anyPort = false;
server.on('error', (e) => {
  if (!anyPort && (e.code === 'EACCES' || (EMBEDDED && e.code === 'EADDRINUSE'))) { anyPort = true; server.listen(0, HOST); return; }
  if (!EMBEDDED && e.code === 'EADDRINUSE') {
    console.log(`Comedy Harness is already running at http://${HOST}:${PORT}`);
    process.exit(0);
  }
  rejectReady(e);
  if (!EMBEDDED) throw e;
});
server.on('listening', () => {
  PORT = server.address().port;
  resolveOpen(PORT);
  loadRoutes().catch((e) => console.error(`[routes] ${e.message}`)); // before the page asks for the first one
  askAhead();
  writeBridgePort(DATA, PORT, APP_LAUNCH); // the browser bridge's host finds the app here (and starts it again from there)
  // Browser bridge: keep what was set up working after an app update. Older builds wrote a host.bat, which Chrome
  // and Edge cannot start (they launch a native host with CreateProcess, and that cannot run a .bat), so the
  // extension never connected. Setup again writes the real launcher and refreshes the extension folder; the
  // registry keys point at the manifest file, which stays where it was. Only when the user already set it up.
  setTimeout(async () => {
    try {
      if (process.env.COMEDY_BRIDGE_AUTO !== '0' && (settings.userBrowser || fs.existsSync(path.join(DATA, 'browser-bridge', 'com.comedy.harness.json')))) { // (0: a test server on copied settings took the user's own browser away from their app)
        setupBridge({ data: DATA, root: ROOT, node: systemNode(), browsers: await answered(() => allBrowsers()) });
        writeBridgePort(DATA, PORT, APP_LAUNCH);
      }
    } catch { /* no browser found, or no Node: Settings says what is missing */ }
  }, 2500).unref?.();
  // IDEs (ACP): the desktop app keeps Comedy Harness connected to the IDEs on this PC (Settings → General). Only the
  // desktop app, so the browser version and the test suite never write into the IDEs' settings.
  if (EMBEDDED) setTimeout(() => { ideAutoConnect(); }, 8000).unref?.();
  // Scratchpads of deleted chats, left over a week, are removed (lib/workfolders.js).
  setTimeout(() => { let ids = []; try { ids = fs.readdirSync(SESSIONS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)); } catch { /* none yet */ } if (sharedFoldersMine()) { trash.ids().then((waiting) => sweepScratch(DATA, [...ids, ...waiting])).catch(() => {}); sweepOldCopies(outputRoot()).catch(() => {}); } sweepPhotos().catch(() => {}); }, 20000).unref?.(); // and the copies of old files older than 30 days (lib/oldcopies.js)
  // Chats deleted more than 30 days ago go for good: a minute after the start, then twice a day.
  setTimeout(() => { const go = () => trash.sweep().catch((e) => console.error(`[recently deleted] ${e.message}`)); go(); setInterval(go, 432e5).unref?.(); }, 60000).unref?.();
  // What an Export All or Import All that was cut off left in the data folder (lib/everything.js).
  setTimeout(() => { const go = () => { if (['export', 'import'].some((d) => { try { return fs.readdirSync(path.join(DATA, d)).length; } catch { return false; } })) everythingUse().then((e) => e.tidy()).catch(() => {}); }; go(); setInterval(go, 432e5).unref?.(); }, 90000).unref?.();
  keysReady.then(startWithKeys);
});
// What Git and Node.js have to answer for the page's first questions, asked in the background as soon as the server runs.
// (Only these: every program started now slows the page down. The others come later, pcTools.)
function askAhead() { for (const f of [gitAvailable, () => reaStatus(settings)]) answered(f).catch(() => {}); }
// The part of the start that may use saved keys.
function startWithKeys() {
  // Automations are checked every 30 seconds by the server (not the page), first a few seconds after the start.
  // (Not on a phone: the ones of a PC came along with Import All, for its next Export All, and are none of its own.)
  if (!autoTimer && process.env.COMEDY_PHONE !== '1') { autoTimer = setInterval(checkAutomationsNow, 30000); autoTimer.unref?.(); setTimeout(checkAutomationsNow, 5000).unref?.(); }
  // Approved autoStart sidecars and optional webhook listener (off by default).
  if (settings.webhooks?.enabled) webhooks.start().catch((e) => console.error(`[webhooks] ${e.message}`));
  syncPhone().catch((e) => console.error(`[phone] ${e.message}`)); // Approve from your phone, when it is on (lib/phone.js)
  sidecars.startApprovedAutoStart();
  memoryDream.start(); chatLearner.start();
  retention.start();
  console.log(`\n  Comedy Harness ${APP_VERSION} is live at http://${HOST}:${PORT}`);
  console.log(`     Your chats are stored in ${SESSIONS}`);
  if (!EMBEDDED) console.log('     Close this window to stop the show.\n');
  resolveReady(PORT);
}

// The saved keys are read at the start (a moment of PowerShell, only when there are any). No request sees them sealed:
// what could use one waits for this.
const keysReady = unsealSettings().catch((e) => console.error(e.message));
keysReady.then(moveProjectMemories).catch((e) => console.error(`[memory] ${e.message}`)); // (saving the settings needs the keys read first)
if (process.env.COMEDY_NO_LISTEN === '1') keysReady.then(() => resolveReady(0));
else server.listen(PORT, HOST);

// ---------------------------------------------------------------- Ollama started with Comedy Harness
// When nothing answers at the local Ollama address, Ollama's server ("ollama.exe serve") is started on its own: one
// background process, no tray icon, no windows. Models run the same (Ollama's app only starts this server and shows
// the tray icon). On Windows it gets a hidden console that the model runners it starts (llama-server.exe) share:
// started detached it had none, and each of them opened a terminal window (about 17 at start-up and on a model load).
// Ollama's app ("ollama app.exe", as Windows starts it) only when there is no ollama.exe to start.
// Never a second copy (only when nothing answers), never for an Ollama on another computer or another port. The page
// keeps looking for it until it answers (app.js).
// It stops when Comedy Harness closes, with its models, within 5 seconds (lib/enginestop.js; until 2026-12-16 it kept
// running). An Ollama that was running already is the user's own and stays. stopOllama is here for tests and for closing
// it on purpose.
const engineKeeper = createEngineKeeper({ dataDir: DATA, log: (line) => console.log(`     ${line}`) });
if (process.env.COMEDY_NO_LISTEN !== '1' || (process.env.COMEDY_ENGINE_AUTO !== '0' && process.env.COMEDY_NO_OLLAMA_START !== '1' && fs.existsSync(engineKeeper.file))) {
  engineKeeper.join();
}
watchStarts({
  start: (e, r) => engineKeeper.started({ url: e.url, name: e.name || '', kind: e.kind || (/(?:^|[\\/"])lms(?:\.exe)?"?\s+server\s+start/i.test(r?.line || '') ? 'lmstudio' : ''), child: r?.child?.pid || 0, proc: r?.child, strata: cleanStart(e.start)?.strata || '' }),
  ready: (e) => { engineKeeper.ready(e.url).catch(() => {}); },
});
let ollamaStarting = null;
let ollamaChild = null; // the Ollama this process started (its app, or the server on its own), if any
let ollamaHow = '';
let ollamaServerPid = 0; // the server Ollama's app ran, found once it answers (in case it outlives the app)
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const imageOf = (pid) => { try { return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }).toString().split(',')[0].replace(/"/g, '').trim().toLowerCase(); } catch { return ''; } };
// The process listening on a local port (Windows, netstat). A listening socket has no remote end (":0").
const listenerOn = (port) => new Promise((resolve) => execFile('netstat', ['-ano', '-p', 'TCP'], { windowsHide: true, timeout: 5000 }, (err, out) => {
  const row = String(out || '').split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((c) => c[0] === 'TCP' && c[1]?.endsWith(`:${port}`) && /:0$/.test(c[2] || ''));
  resolve(Number(row?.at(-1)) || 0);
}));
// Closes Ollama's app the way its tray menu's Quit does: WM_CLOSE to its hidden "OllamaClass" window. (taskkill
// without /F does not reach that window: the app ignored it.) Run by Windows PowerShell, hidden (the C# compiler
// it starts shares its hidden console).
const quitOllamaApp = (pid) => `Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class OllamaQuit {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static int Close(uint pid) {
    int n = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var c = new StringBuilder(64); GetClassName(h, c, 64);
      if (p == pid && c.ToString() == "OllamaClass" && PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero)) n++; return true; }, IntPtr.Zero);
    return n;
  }
}
'@
[OllamaQuit]::Close(${Number(pid)})`;
export function stopOllama() {
  const c = ollamaChild; const how = ollamaHow; const serverPid = ollamaServerPid;
  ollamaChild = null; ollamaHow = ''; ollamaServerPid = 0;
  const childUp = !!c?.pid && c.exitCode === null && c.signalCode === null;
  // On Windows the server is found by the port it answers on (its starter, a hidden cmd.exe, is gone at once).
  // Checked to still be Ollama: a process id can be given out again.
  const serverUp = process.platform === 'win32' && !!serverPid && pidAlive(serverPid) && imageOf(serverPid) === 'ollama.exe';
  if (!childUp && !serverUp) return false; // never started here, or already closed
  const quiet = { windowsHide: true, stdio: 'ignore', timeout: 8000 };
  if (childUp) try {
    if (process.platform !== 'win32') { process.kill(-c.pid, 'SIGTERM'); return true; } // detached: its own process group
    if (how === 'tray app') {
      // Asked to quit first, as Quit Ollama in its tray menu does, so it stops its server itself and takes its tray
      // icon away (a forced end leaves the icon in the tray until the mouse goes over it). Forced below only if it is
      // still there after 4 s.
      try { execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(quitOllamaApp(c.pid), 'utf16le').toString('base64')], { ...quiet, timeout: 15000 }); } catch { /* forced below */ }
      for (let i = 0; i < 40 && pidAlive(c.pid); i++) sleepSync(100);
    }
    if (pidAlive(c.pid)) execFileSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], quiet); // with what it started: the server and its model runners
  } catch { try { c.kill(); } catch { /* already gone */ } }
  // The server (started through cmd.exe, or the one Ollama's app ran, if it outlived the app), with its model runners.
  if (serverUp && pidAlive(serverPid)) { try { execFileSync('taskkill', ['/PID', String(serverPid), '/T', '/F'], quiet); } catch { /* gone */ } }
  return true;
}
export function ensureOllama() {
  ollamaStarting ||= startOllama();
  return ollamaStarting;
}
// opts (tests): url, tray, cli (programs to start), anyPort (allow an address other than 11434).
export async function startOllama(opts = {}) {
  if (process.env.COMEDY_NO_OLLAMA_START === '1' && !opts.url) return { started: false, why: 'off' };
  let u; try { u = new URL(opts.url || settings.ollamaUrl || 'http://127.0.0.1:11434'); } catch { return { started: false, why: 'bad address' }; }
  if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(u.hostname) || (!opts.anyPort && (u.port || '80') !== '11434')) return { started: false, why: 'not the local default' };
  const up = async () => { try { return (await fetch(`${u.origin}/api/version`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
  if (await up()) return { started: false, why: 'already running' };
  const win = process.platform === 'win32';
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const dir = path.join(local, 'Programs', 'Ollama');
  const tray = opts.tray ?? (win ? path.join(dir, 'ollama app.exe') : '');
  const cli = opts.cli ?? [path.join(dir, 'ollama.exe'), '/usr/local/bin/ollama', '/usr/bin/ollama'].find((f) => fs.existsSync(f));
  // A .cmd/.bat (a package manager's shim, or a test's stand-in) runs through the shell, with a hidden console.
  const launch = (exe, args, o) => (/\.(cmd|bat)$/i.test(exe)
    ? spawn([`"${exe}"`, ...args].join(' '), { stdio: 'ignore', cwd: o.cwd, shell: true, windowsHide: true })
    : spawn(exe, args, o));
  // Windows: through a hidden cmd.exe (windowsHide gives it a console with no window, CREATE_NO_WINDOW) that starts
  // the server in that same console ("start /b") and exits. The server and the model runners it starts share that
  // hidden console, so none of them opens a window. And it is not a child of Comedy Harness: Node ends the children it
  // did not detach when Comedy Harness closes, and started detached the server has no console at all.
  const startHidden = (exe, args) => spawn('cmd.exe', ['/d', '/s', '/c', `"start "" /b ${[exe, ...args].map((a) => `"${a}"`).join(' ')}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
  let how = ''; let child = null;
  try {
    if (cli && fs.existsSync(cli)) { child = win ? startHidden(cli, ['serve']) : launch(cli, ['serve'], { detached: true, stdio: 'ignore' }); how = 'ollama serve'; }
    // No ollama.exe: Ollama's app, as Windows starts it (detached: it is a normal Ollama, with its tray icon, if
    // Comedy Harness is ended without closing it).
    else if (win && tray && fs.existsSync(tray)) { child = launch(tray, [], { detached: true, stdio: 'ignore', cwd: path.dirname(tray) }); how = 'tray app'; }
    else return { started: false, why: 'not installed' };
    child.on('error', () => {}); child.unref();
    ollamaChild = child; ollamaHow = how; ollamaServerPid = 0;
    if (!opts.url) engineKeeper.started({ url: u.href, name: 'Ollama', kind: 'ollama', child: how === 'tray app' || !win ? child.pid : 0, how });
  } catch (e) { return { started: false, why: e.message }; }
  // (unref'd waits: a CLI command that is done exits without waiting for Ollama)
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => { const t = setTimeout(r, 500); t.unref?.(); });
    if (await up()) {
      if (win && ollamaChild === child) ollamaServerPid = await listenerOn(u.port || 80);
      if (!opts.url) engineKeeper.ready(u.href, ollamaServerPid).catch(() => {});
      return { started: true, how, secs: (i + 1) / 2 };
    }
  }
  return { started: true, how, ready: false };
}
// An installed app keeps a plain copy of its code for the terminal CLI and the IDE connections, made again after an
// update, and the comedy command next to it (lib/setup/commands.js).
if (/\.asar([\\/]|$)/i.test(ROOT) && process.env.COMEDY_DATA_DEFAULT === '1') {
  setTimeout(() => ensurePlainCopy({ root: ROOT, dataDir: DATA, stamp: readStamp(ROOT) || {} }).then(() => writeCommands(DATA)).catch((e) => logLine('errors.log', `plain copy: ${e.message}`)), 8000).unref?.();
}
if (process.env.COMEDY_NO_LISTEN !== '1') {
  ensureOllama().then((r) => { if (r.started) console.log(`     Ollama was not running: started it (${r.how}${r.secs ? `, ready in ${r.secs}s` : ''}).`); }).catch(() => {});
}

// ---------------------------------------------------------------- saved model servers started with Comedy Harness
// Like Ollama: every server saved in Settings → Models & Keys → Model Servers on This PC with "Start it when Comedy
// Harness opens" (Strata through its own strata runtime start, others by the command that started them) is started
// when nothing listens on its port, and stops when Comedy Harness closes (lib/enginestop.js). Off with
// COMEDY_ENGINE_AUTO=0 or COMEDY_NO_OLLAMA_START=1 (checks, CLI commands, ACP and throwaway servers: never auto-start).
export function startModelServers() {
  if (process.env.COMEDY_ENGINE_AUTO === '0' || process.env.COMEDY_NO_OLLAMA_START === '1') return Promise.resolve([]);
  return startSavedServers(settings.localEngines, {
    watch: true,
    readyProbe: (u, e) => probeEngine({ id: e?.id || 'probe', name: e?.name || 'server', url: u, kind: e?.kind || 'auto', custom: true }, { timeoutMs: 1500 }).then((x) => Boolean(x?.ok)),
    onReady: () => { engineCache = null; },
    log: (line) => console.log(`     ${line}`),
  }).then((r) => { if (r.some((x) => !x.error)) engineCache = null; return r; });
}
if (process.env.COMEDY_NO_LISTEN !== '1') {
  startModelServers().catch(() => {});
}
