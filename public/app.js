// Comedy Harness — browser app.
import { PROVIDERS, PROVIDER_MAP, GUESS_VISION, providerDisplayName } from '/providers.js';
import { turnLog, turnReads, turnReportFacts, turnNotesHint, turnRecallLatest, turnRecall, turnEvidence, searchedThisTurn, turnSearchEmpty, turnSearchResults, turnLinkPages } from '/ui/turnlog.js'; // what this turn did, read from the chat
import { RUNNER, runtimeBegin, runtimeBeat, runtimeEnd, runtimeStop, runtimeDetach, runtimeStatus, runtimeAdoptable, runtimeAdopt, inboxAdd, inboxTake, durableHeaders, runIdFor, replayStream, rememberChat, reloadedChat } from '/ui/turnhost.js';
import { openLocalEnginesModal, openProviderSignInModal, openPricesModal, openProviderCheckModal } from '/modelsources.js';
import { CHECK_TOOL, checkMessages, judgeCheck } from '/providercheck.js';
import { openStorageModal, openWebhooksModal, openTrustModal } from '/settingsmore.js';
import { parseShellEscape, shellContextNote } from '/shellescape.js';
import { EMOJI } from '/emoji.js';
import { fileTitle } from '/filename.js';
import { osWords, hasWsl, joinIn, envLine as formatEnvLine } from '/os.js';
import { forVision } from '/topng.js';
import { MAC, mainKey, heldKeys, keyName, keyCaps, macKeys } from '/keys.js';
import { initByKeys, sayAloud, cursorLater } from '/bykeys.js';
import { ageOf, SHORT_UNIT } from '/age.js';
import { ctxText } from '/ctxtext.js';
import { findJokeTags, TONE_GUIDE, toneNote as sharedToneNote, stripToneTags as sharedStripToneTags } from '/tonetag.js';
import { HEAVY_TURN, needsDate, dateNote } from '/datenote.js';
import { docsBudget, isTalk } from '/projectdocs.js';
import { CHAT_MODE_BASE, CHAT_MODE_DESKTOP, CHAT_MODE_MEDIA } from '/toolparity.js';
import { FILE_TOOL_NAMES, callFiles } from '/filetools.js';
import { CORE, REMEMBER_PARAMS } from '/coretools.js';
import { OLD_TOOLS, heldBack } from '/toolchoice.js';
import { TOOL_HINTS, foundText, searchTools } from '/findtool.js';
import { AUTOMATION_READS, howOften, manageAutomations, scheduleOf } from '/automationtool.js';
import { callDetail, fileToolDoing, shownCommand, toolIcon, wantsTo } from '/toolwords.js';
import { askSecretCard } from '/secretcard.js';
import { titleFromMessages, firstAsked, isUnnamed, NEW_CHAT } from '/chattitle.js';
import { fold } from '/chatsearch.js';
import { readSettings, findSettings } from '/settingsfind.js';
import { modelSelect, modelList, mountModelLists } from '/modelpick.js';
import { filterMemories, memoryProjects, alwaysIncluded, toggleAlways } from '/memorylist.js';
import { byDate } from '/chatgroups.js';
import { moreList, earlierList, nameList } from '/morelist.js';
import { openTrash, trashCall } from '/trashview.js';
import { plainJoke } from '/plugins/jokes.js';
import { toolListing, listAsked, moreLike } from '/toollist.js';
import { COMMAND_GROUPS, commandsFor, findCommand, groupCommands, searchCommands, didYouMean, commandOf, isToneTag } from '/commands.js';
import { mentionAt, mentionKind, mentionText, putMention, matching, chatText } from '/mentions.js';
import { deliverablesOf, deliverablesHtml, mountNetChanges, mountScratch, openBranchDiff, mergeBranch } from '/filesmore.js';
import { usageCostUsd, spendStatus, spendLine } from '/spendcap.js';
import { bootPart, bootGone } from '/boot.js';
import { branchOf, refreshBranch, forgetBranch, chipTitle, openBranchMenu } from '/branchchip.js';
import { mountSleepBar, wake } from '/sleepbar.js';
import { prAskDue, prQuestion } from '/prflow.js';
import { isCiWait } from '/ciresult.js';
import { traceOf, traceSummary, renderTrace, traceJsonl } from '/react.js';
import { traceHtml, traceTime } from '/traceview.js';
import { cleanLeaks, splitThink } from '/leaks.js';
import { searchRule } from '/searchengines.js';
import { LINE_TOOLS, LINE_EVENTS, messageSteps, joinReads, lineHtml } from '/thoughtline.js';
import { fromTree, toTree } from '/sessiontree.js';
import { MEM_CATS, memSimilar, memoryGate, vetMemory, parseMemoryReply, canReplace, canForget, MEMORY_PROMPT, REMEMBER_TOOL_DESCRIPTION, selectMemoriesForPrompt, formatMemoriesPrompt, topicForMemory } from '/memory.js';
import { STUDIO_TOOLS, STUDIO_READ, STUDIO_MAKE, studioToolDefs, STUDIO_PROMPT, STUDIO_MAKE_PROMPT, STUDIO_RESULT_RULE, NO_FILES_RULE, coinIntent, diceIntent, paletteIntent, readTextIntent, officeIntent, reviseIntent, specPrompt, extractJson, VISION_TOOLS, studioCard, STUDIO_WORKING, DICE_TYPES, CANCEL, diceAnswer, officeTopic, OFFICE_NAME, OFFICE_ASK, studioReply, studioToolCard, docLanguage, askedLanguage, langName as docLangName, HARNESS_ACTIONS, HARNESS_RULE_LEAN } from '/studio.js';
import { isStaticServer, previewNote, previewRule, previewForFileUrl } from '/preview.js';
import { asksAbout, abilityNote } from '/abilities.js';
import { langInfo, sortedLangs, setLanguage, availablePacks, aiLanguageLine, lang as uiLang, t as T, tl as Tl, tr as trUi, tIn, num, dec, many, spanText, dateLocale, useMacKeys, ago, shortTime, htmlLang, ensureLang, localize } from '/i18n.js';
import { detectLang, isStopword } from '/plugins/lang.js';
import { openImageViewer, viewerActs } from '/annotate.js';
import { copyPicture, savePicture, lightPicture } from '/picacts.js';
import { saveFile } from '/savefile.js';
import { createNotices, recentHtml } from '/notices.js';
import { MAX_TEXT, cutText, cutNote } from '/cuttext.js';
import { UI_RULE, UI_RULE_LEAN, UI_NOTE, asksForUi, withoutUi } from '/genui.js'; // interactive replies: ```ui blocks
import { setupUiView, withMessage, paintCarousels, learnPictures, learnFromChat, pictureInfo, pictureSheet } from '/genuiview.js';
import { FIND_IMAGES_TOOL, FIND_IMAGES_DESCRIPTION, FIND_IMAGES_PARAMS, PICTURES_RULE, PICTURES_RULE_LEAN, WITH_PICTURES_NOTE, picturesForEach, wantsPictures, pictureQuery, finishPictures, pictureNames, plainPictures, picturesNote } from '/webpics.js';
import { buildRequest as asksToBuild, projectNameFrom, cleanModelName, fallbackName, NAME_PROMPT } from '/projects.js';
import { userRules, plainFacts, logEntry, replyGist, loggable } from '/projectnotes.js';
import { NOTE_TOOLS, NOTE_READ, NOTE_WRITE, NOTE_TOOL_DEFS, NOTE_GUIDE, noteIntent, noteTopic, messagePath, notePrompt, appendPrompt, noteReply, NOTE_WORKING, NOTE_ERRORS, NOTE_ASK, EXISTS_CHOICES, existsChoice, asksForNote, vaultLabels } from '/notes.js';
import { solveAll, readAsNote, CALC_RULE, CALC_RULE_LEAN } from '/calc.js';
import { showCalc } from '/calclang.js';
import { fixNames, NAMES_RULE, SEARCH_RULE, RECALL_RULE, SEARCH_CHATS_DESCRIPTION, READ_CHAT_DESCRIPTION, needsFacts, FACTS_RULE, NO_RESULTS_RULE, HONESTY_RULE, UNDERSTAND_RULE, FOCUS_RULE, SWITCH_RULE, SWITCH_RULE_LEAN, LANGUAGE_RULE, SHIP_RULE, SHIP_RULE_LEAN, SHIP_PLAN_RULE, SHIP_CHAT_RULE, BUILD_APP_RE, UI_REQUEST_RE } from '/textrules.js';
import { repairToolCall, rescueTextCalls, TOOL_TRIGGERS, craftGuidesFor, parseLooseJson, signature, reaDefs, wordsNeedTool, REA_WORDS, mcpDefs, mcpWanted } from '/toolrepair.js';
import { openModelView, keepModelViews } from '/modelview.js';
import { turnFlags, EDIT_RULE, TEST_RULE, EDIT_RULE_LEAN, TEST_RULE_LEAN, gitRule } from '/integrity.js';
import { UNDO_RULE } from '/undo.js';
import { taskGoal, crumb, doneSoFar, anchorNote, LIVE_CHECK_RULE, LIVE_CHECK_RULE_LEAN, LOOK_TOOLS } from '/steer.js';
import { outputLine, mapScratch, scratchDirOf, scratchRule } from '/scratchpad.js';
import { NOTES_RULE, NOTES_RULE_LEAN, READ_NOTES_DESCRIPTION, ruleBlocks, keepRules, keepAsked, compactExtras, notesForSummary, notesDraft, notesFiles, notesState, notesHaveContent, textHash, keepLimits, fitNotes } from '/chatnotes.js';
import { RATIOS, ratioInfo, parseRatio, chatShape, ratioPromptLine } from '/mediaratio.js';
import { hiddenRules, readMessage, redoNote, weakModel, brainRule } from '/plugins/index.js';
import { VISION_TEXT, visionRule, VISION_WORDS, VISION_PRECISION_WORDS, VISION_ASK, visionOn, visionAttachmentText, visionDiffText, shotVisionText, noVisionText, visionFocus } from '/plugins/vision.js';
import { videoFramesOn, frameTimes, sameFrame, FRAME_SIDE, FRAME_QUALITY, SIG_W, SIG_H, OLD_VIDEO_FRAMES, sheetBudget, sheetPlan, SHEET_SIDE, SHEET_GAP, SHEET_LABEL, tileLabel, tileTime, frameTag, numberedFrames, framesForModel, VIDEO_FRAMES_RULE } from '/plugins/videoframes.js';
import { numberImages, pictureRefs, pictureRefsNote, imagesListNote, IMAGE_TAGS_RULE } from '/plugins/imagetags.js';
import { colorPickIntent, colorPartAsk, colorPickRule, colorPickNote } from '/plugins/colorpick.js'; // the hidden colour picker
import { VIDEO_TOOLS, VIDEO_TOOL_DEFS, chatVideos, findVideo, momentOf, zoomPlan, boxText, scrubPlan, scrubGrid, scrubLabel, scrubTime, secs, goneText, NO_VIDEO, videoList, videoToolsRule, shotNoteFor, pictureNext, ZOOM_SIDE, DIFF_SIDE, SCRUB_TILE_SIDE } from '/plugins/videotools.js';
import { HEARING_RULE, LISTEN_TOOL_DEF, SOUND_QUESTION, findSound, listenWindow, listenHeading, compareText, soundSheet } from '/plugins/hearing.js';
import { hearFile, hearPcm, hearPair, keptSound, keepSound } from '/hearing/page.js';
import { intentText, intentLang } from '/plugins/intents.js';
import { REPORT_RULE, REPORT_RULE_LEAN, BUGFIX_RULE, BUGFIX_RULE_LEAN, BUGFIX_RULE_PLAN, BUGFIX_RULE_CHAT, OPTIMIZE_RULE, OPTIMIZE_RULE_LEAN, COPY_RULE } from '/report.js';
import { LOOKUP_RULE, LOOKUP_RULE_LEAN, resultsMention, lookupNote, MCP_WORDS, mcpNote, mcpLine } from '/lookup.js';
import { compactTools, schemaProfile } from '/schema.js';
import { parseArgs, toAnthropic, toResponses, effortParams, isEffortError, fitThinking, stabilizePayload, AUDIO_EXT, audioMime, VIDEO_EXT, videoMime, videoFrameTimestamps, fitFrameSize, buildAttachmentParts } from '/wire.js';
import { isVirtualModel, virtualModelsFromSettings, routeTurn, createTurnRouter, formatRoutedLabel } from '/lib/router.js';
import { matchRule } from '/permrules.js';
import { astIsDownload } from '/shellast.js';
import { needsApproval as sharedNeeds, approvalKey, approvalDecision, DONTASK_DENIED, isWebAct, asksEachTime, oneCallOnly } from '/approval.js';
import { initBrowserPane, renderBrowser, syncBrowserView, loadBrowserState, browserEngineOn, browserSite, leaveBrowserPane, toAddress } from '/browserpane.js';
import { classifyCall } from '/classify.js';
import { quickAsk, quickMath } from '/quickask.js';
import { createMods, chatView, callView } from '/mods.js';
import { Term, ansiToHtml } from '/term.js';
import { renderGit, openGitHubModal, openGhSetupModal, openBranches, openNewPr, unifiedHtml, sideBySideHtml } from '/gitpane.js';
import { projectPanelBox, renderProjectPanel, forgetProjectPanel, worktreeScripts } from '/projectpanel.js';
import { openEnvironmentsModal, openDoctorModal } from '/envpane.js';
import { NEEDS_INTERNET, WORKS_OFFLINE } from '/offline.js';
import { mountDownloads } from '/downloads.js';
import { waitForNet } from '/netretry.js';
// One turn loop for every surface (roadmap Step 19): the decisions the app and the CLI share.
import { WRITE_TOOLS, prepareTurn, findLinks, LINK_RE, pagesNote, needsWeb, searchFirstQuery, resultsText, searchNote, recallWanted, recallIsAnswer, recallYes, formatRecall, recallAnswer, recallNote } from '/turnloop.js';
import { appRequest as sharedAppRequest, shipRequest, buildsInOtherWords, reviewVerdict, withReport, guardedRun, pageAt, runTurnLoop, BUSY_BUDGET_MS, factRedoNote } from '/turnloop.js';
import { reactTools, REACT_MORE, REACT_RULE, REACT_RULE_LEAN, REACT_REPAIR_NOTE, reactSystem, reactMessages, parseReact, reactStreamView } from '/react.js'; // ReAct: the JSON protocol for models without native tools, and thinking out loud
import { steerNote, hasSteer, parseDelivery, joinsJob } from '/steering.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS, parseLoopInterval } from '/extra-tools.js';
import { testCounts } from '/checks.js';
import { START_SESSION_DESCRIPTION, START_SESSION_PARAMS, MAX_FORKS, othersNote, startBrief, startedText, HERE_TEXT, DISMISSED_TEXT, NO_CHAINS_TEXT, wakeDecision, wakeNote } from '/forks.js';
import { DATA_RULE, DATA_RULE_LEAN, BROWSER_TOOLS, isBrowserAct, refLabel, browserActRisk, NEVER_TEXT, ASK_NOTE, isFileFetch, DOWNLOAD_FOLDER_RULE } from '/safety.js';
import { WRAP_UP_DESCRIPTION, WRAP_UP_PARAMS, WRAP_UP_DONE, WRAP_RULE, normalizeWrapUp, harnessRecap, recapSentences, newHeartbeat, ASK_USER_DESCRIPTION, ASK_USER_PARAMS, askSpec, askSpecs, askAnswerText, askAnswersText, MARK_CHAPTER_DESCRIPTION, MARK_CHAPTER_PARAMS, chapterTitle, chapterSummary, CHAPTER_DONE, HAND_OFF_DESCRIPTION, HAND_OFF_PARAMS, handOffBrief, HANDED_TEXT, KEPT_TEXT, STEER_HANDOFF_HINT, PROOF_RULE } from '/turnend.js';
import { createChatLinks } from '/chatlinks.js';
import { CHAT_PICTURES, createViewers } from '/viewers.js';
import { createPrWatch } from '/prwatch.js';
import { MUST_ASK_TEXT, planNotesMessage, createAskCards } from '/askcards.js';
import { createNotesFlow } from '/notesflow.js';
import { createStudioFlow } from '/studioflow.js';
import { createSettingsPanes } from '/settingspanes.js';
import { createRewind } from '/rewind.js';
import { MAX_QUOTES, cleanQuote, quoteLabel, quotesNote, queueRowsHtml } from '/messagebox.js';
import { railSpot } from '/railspot.js';
import { VIEW_IMAGE_TOOL, VIEW_IMAGE_DESCRIPTION, VIEW_IMAGE_PARAMS, chatPictures, findPicture, pictureListText, viewedNote } from '/lookback.js';
import { mcpPromptCmd, mcpPromptLine, mcpPromptArgs, mcpPromptMissing } from '/mcpprompts.js'; // MCP prompts as "/" commands, read as the terminal reads them
import { ghostWanted, ghostMessages, cleanGhost } from '/ghost.js';
import { screenPixels, centerInk } from '/center.js'; // text and icons in the middle of their boxes
import { setupChess, chessCardHtml, wakeChess, chessRefresh } from '/chessview.js'; // a chess board in a chat, against the chat's model
import * as CG from '/chess/game.js';
import { setupBlockCascade, blockCascadeButton, openBlockCascade } from '/blockcascadeview.js'; // a game while a reply is being written
import { estimateTokens, resultBudget, fitText, planCompaction, planOverflowCompaction, stepCrumbs, SUMMARY_PROMPT, summaryPrompt, transcriptText, summaryBudget, digestText, cleanSummary, mergeSummary, usageFrom, speedMeter, addUsage, addModelUsage, usageLine, createHooks, COMPACT_AT, COMPACT_TO, requestNeed, untilCompact, countdownText, replyRoom, tokensShort, compactWindow, API_COMPACT_TOKENS } from '/context.js';
import { changeSteps, isOpen, openSteps, stepCounts, stepsAnswer, TODO_TOOL } from '/tasklist.js';
import { createAutomationsUi } from '/automationsui.js';
import { createConfidence } from '/confidence.js';
import { createPhoneUi } from '/phoneui.js';
import { createTrustGate } from '/trustgate.js';
import { createPermMenu } from '/permmenu.js';
import { createTreeUi } from '/treeui.js';
import { createElicitationUi } from '/elicitationui.js';
import { createPluginsUi } from '/pluginsui.js';
import { createCustomizationsUi } from '/customizationsui.js';
import { createOpenLinks } from '/openlinks.js';
// Hooks for anything that follows the agent (public/context.js): turn:start, usage, tool:start, tool:end, compact,
// turn:end. Plugins can listen through window.comedyHooks.
const hooks = createHooks();
// Mods (public/mods.js): each in a worker of its own, fed the app's events; what they may do comes back here.
const mods = createMods({
  api: (...a) => api(...a),
  onToast: (name, text) => toast(`${name}: ${text}`),
  onStatus: (name, text) => { (state.modStatus ||= new Map()); if (text) state.modStatus.set(name, text); else state.modStatus.delete(name); renderModStatus(); },
  onPane: (name, title, html) => { (state.modPanes ||= new Map()).set(name, { title, html, url: '' }); $('#aux-mods-tab')?.classList.remove('hidden'); if (state.auxTab === 'mods') renderAuxPane(); },
  onNote: (name, text) => { (state.modNotes ||= []).push(`[A note from the mod ${name} (the user's own add-on, not the user's words): ${text}]`); },
  onCommand: (name, cmd, description) => { (state.modCommands ||= new Map()).set(cmd, { mod: name, description }); },
  chatInfo: () => chatView(state.current),
  onError: (name, text) => console.warn(`Comedy Harness mod ${name}: ${text}`),
});
for (const ev of ['turn:start', 'turn:end', 'tool:start', 'tool:end', 'usage', 'compact']) {
  hooks.on(ev, (d) => { if (mods.count) mods.emit(ev, { ...d, chat: chatView(d.chat), ...(d.call ? { call: callView(d.call) } : {}) }); });
}
function renderModStatus() {
  const el = $('#mod-status'); if (!el) return;
  const text = [...(state.modStatus || new Map())].map(([n, t]) => `${n}: ${t}`).join(' · ');
  el.textContent = text; el.classList.toggle('hidden', !text);
}
window.comedyHooks = hooks;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = window.escapeHtml;
window.EMOJI_NAMES = EMOJI; // (:warning: and the like, public/markdown.js)
const md = window.renderMarkdown;
// Text the AI wrote reads the same everywhere it shows (thinking, helpers' answers, plan steps, questions, its
// summaries): Markdown like a reply. mdi is for one-line places.
const mdi = window.renderInline;
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// ------------------------------------------------------------------ fun bits
const TAGLINES = [
  'Like a real harness, minus the safety certification.',
  'No sign-in. No account. No idea what it’s doing (it does, mostly).',
  'Your chats travel by file, like it’s 1999.',
  'Now with 40% more punchlines per token.',
  'Approved by zero safety inspectors.',
  'Runs locally. Laughs globally.',
  'Hand-crafted artisanal tokens, locally sourced.',
  'Your data stays home. It’s grounded.',
  'Keep arms and legs inside the harness at all times.',
  'Don’t operate heavy machinery while using this harness.',
  'Warning: may contain traces of sarcasm.',
  'Free hand warmer included (it’s your GPU).',
  'Works on my machine. Now your machine is the cloud.',
  'The rubber duck got promoted.',
  'No airbags. Plenty of punchlines.',
  'Has an undo button. Life doesn’t.',
];
const LOADING = [
  'Warming up the punchline…', 'Asking the rubber duck…', 'Consulting the clown council…', 'Rehearsing in the mirror…',
  'Tuning the laugh track…', 'Juggling tokens…', 'Inflating balloon animals…', 'Honking thoughtfully…',
];
const pick = (arr, seed) => arr[seed === undefined ? Math.floor(Math.random() * arr.length) : Math.abs(hash(seed)) % arr.length];
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

// ------------------------------------------------------------------ internet tone tags & slang
// The system prompt explains tone tags in general; on top of that, every user message that uses one
// gets a short reading note, so even small local models don't take "/s" literally.
// Kept here for the composer highlighter and scripts/checks (commands.test.mjs, message-box.test.mjs); SLANG,
// TONE_GUIDE, stripToneTags and toneNote live in public/tonetag.js (shared with cli.js).
const TONE_TAGS = {
  s: 'sarcastic', sarc: 'sarcastic', j: 'joking', hj: 'half-joking', srs: 'serious', nsrs: 'not serious', lh: 'lighthearted',
  gen: 'genuine', g: 'genuine', genq: 'genuine question', pos: 'positive tone', neg: 'negative tone', neu: 'neutral tone',
  nm: 'not mad', nbh: 'not directed at anyone here', nay: 'not at you', ay: 'at you', rh: 'rhetorical', rt: 'rhetorical',
  t: 'teasing', ij: 'inside joke', p: 'platonic', r: 'romantic', c: 'copypasta', l: 'song lyrics', ly: 'song lyrics',
  li: 'literally', m: 'metaphorically', hyp: 'hyperbole', ex: 'exaggerating', f: 'fake', th: 'threat (usually a joking one)',
  cb: 'clickbait', q: 'quoting someone', ot: 'off-topic', lu: 'a little upset', nf: 'not forced', nbr: 'not being rude',
  npa: 'not passive-aggressive', pa: 'passive-aggressive', pc: 'positive connotation', nc: 'negative connotation', ref: 'a reference',
};
const TONE_RE = /(^|[\s(“"'])\/([a-z]{1,5})(?=\s*(?:$|[).,!?;:…”"'*~]|\/[a-z]|[A-Z](?![:\\/])|\p{Extended_Pictographic}))/gmu;
// Lines that look like shell commands: their /s, /q, /f are switches, not tone tags.
const CMD_LINE = /^\s*(?:[>$#]\s*)?(cmd|del|erase|rd|rmdir|dir|copy|xcopy|robocopy|move|shutdown|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|reg|wmic|format|start|choice|timeout|ping|tracert|net|sc|bcdedit|dism|diskpart|msiexec|powershell|pwsh|setx|where|tree|type|ren|cipher|takeown|runas|gpupdate|certutil|cscript|wscript)\b|\b(cmd|del|rd|rmdir|xcopy|robocopy|shutdown|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|wmic|bcdedit|dism|diskpart|msiexec|setx|takeown|gpupdate|certutil|cscript|wscript)(\.exe)?\s+\S*\/[a-z]/i;

// Tone tags in prose (not in code, not in command lines), with their positions. /j and /hj count anywhere in a message,
// also in the middle of a sentence or straight after a word (public/tonetag.js); the others end a sentence.
function findToneTags(text) {
  const out = []; let offset = 0; let fence = false;
  for (const line of String(text || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !CMD_LINE.test(line)) {
      const masked = line.replace(/`[^`]*`/g, (x) => ' '.repeat(x.length));
      for (const mt of masked.matchAll(TONE_RE)) {
        const tag = mt[2].toLowerCase();
        if (!TONE_TAGS[tag] || tag === 'j' || tag === 'hj') continue;
        const start = offset + mt.index + mt[1].length;
        out.push({ start, end: start + 1 + mt[2].length, tag, meaning: TONE_TAGS[tag] });
      }
    }
    offset += line.length + 1;
  }
  for (const x of findJokeTags(text)) out.push({ ...x, meaning: TONE_TAGS[x.tag] });
  return out.sort((a, b) => a.start - b.start);
}
const stripToneTags = (text) => sharedStripToneTags(text, findToneTags);
const toneNote = (text) => sharedToneNote(text, findToneTags);
// ------------------------------------------------------------------ links, local paths and file references (public/chatlinks.js)
const { linkState, checkLinks, linkClass, paintLinks, paintPaths, revealPath } = createChatLinks({
  api: (...a) => api(...a), $$, getState: () => state, toast: (...a) => toast(...a),
  baseName: (p) => baseName(p), renderInputMirror: () => renderInputMirror(), openFileAt: (...a) => openFileAt(...a),
});
const { openFileAt, pictureItem, viewPicture } = createViewers({
  api: (...a) => api(...a), $, $$, esc, ic: (...a) => ic(...a), getState: () => state,
  toast: (...a) => toast(...a), openModal: (...a) => openModal(...a), closeModal: (...a) => closeModal(...a),
  baseName: (p) => baseName(p), revealPath, isRunning: (...a) => isRunning(...a),
  rewindChat: (...a) => rewindChat(...a), touch: (...a) => touch(...a),
  renderMessages: () => renderMessages(), renderAuxPane: () => renderAuxPane(),
});
// Interactive replies and web pictures (public/genuiview.js): an answer picked there goes out as your next message,
// and waits its turn while a reply is being written. What you were typing in the box stays.
// Chess boards in chats (public/chessview.js): where a board's chat is, saving it, and asking the model for its move
// (a request of its own, outside the chat's turns: public/chess/game.js says what it is asked).
setupChess({
  chatOf: (mid) => { for (const c of [state.current, ...state.loaded.values()]) { const m = c?.messages?.find((x) => x.id === mid && x.kind === 'chess'); if (m) return { s: c, m }; } return null; },
  save: (s) => touch(s),
  askModel: (s, messages, o = {}) => chessAsk(chessModel(s, o.game), messages, o),
  readyModel: (s, messages, o = {}) => chessReady(chessModel(s, o.game), messages, o),
  modelName: (s, g) => chessName(s, g || chessMsgOf(s)?.chess),
  model: (s) => { const m = physicalModelFor(s); return m ? { provider: m.provider, name: m.name } : null; },
  langLine: (s) => aiLanguageLine(sayLangs.get(s.id) || uiLang()),
  toast, confirm: (title, body, ok) => confirmDialog(title, body, ok, T('Cancel')), say: sayAloud,
  busy: (s) => isRunning(s.id),
  newBoard: (s, game) => { const m = postChessBoard(s); m.chess = game; touch(s, true); if (state.current?.id === s.id) { renderMessages(); showChessBoard(m); } return m; },
});
setupBlockCascade({ T, esc, num: (n) => num(n), chat: () => state.current?.id || '', status: (id) => (id && isRunning(id) ? (state.running.get(id)?.pending?.size ? 'ask' : 'running') : 'idle') });
setupUiView({
  md, inline: window.renderInline, T, lang: htmlLang, paintRange, toast, view: viewPicture, save: (s) => touch(s, false, true),
  send: (s, text) => { if (!s || state.current?.id !== s.id) return false; send({ text, queue: true }); return true; },
});
// User bubble text: links (red once they're confirmed real, like links in answers) and tone tags as small hints.
function userTextHtml(text) {
  const links = findLinks(text);
  const tags = findToneTags(text).filter((x) => !links.some((l) => x.start < l.end && x.end > l.start));
  const marks = [...links.map((l) => ({ ...l, kind: 'link' })), ...tags.map((t) => ({ ...t, kind: 'tone' }))].sort((a, b) => a.start - b.start);
  if (!marks.length) return esc(text);
  let h = ''; let at = 0;
  for (const x of marks) {
    h += esc(text.slice(at, x.start));
    h += x.kind === 'link'
      ? `<a class="ulink${linkClass(x.href)}" data-href="${esc(x.href)}" href="${esc(x.href)}" target="_blank" rel="noopener">${esc(x.raw)}</a>`
      : `<abbr class="tone" title="Tone Tag: ${esc(x.meaning)}">${esc(text.slice(x.start, x.end))}</abbr>`;
    at = x.end;
  }
  return h + esc(text.slice(at));
}
// Composer: a mirror layer behind the text box draws the same text, with links colored. The text box's own
// text turns transparent only while there is a link to color, so the caret and selection stay native.
function renderInputMirror() {
  const input = $('#input'); const mirror = $('#input-mirror');
  if (!input || !mirror) return;
  const text = input.value;
  const links = findLinks(text);
  const hint = commandHint(text); // after "/calc ": what comes next, in grey
  input.classList.toggle('has-links', links.length > 0 || !!hint);
  if (!links.length && !hint) { mirror.textContent = ''; return; }
  if (links.length) checkLinks(links.map((l) => l.href));
  let h = ''; let at = 0;
  for (const l of links) { h += esc(text.slice(at, l.start)) + `<span class="mlink${linkClass(l.href)}">${esc(l.raw)}</span>`; at = l.end; }
  mirror.innerHTML = `${h}${esc(text.slice(at))}${hint ? `<span class="mhint">${esc(hint)}</span>` : ''}​`;
  mirror.style.width = `${input.clientWidth}px`;
  mirror.style.height = `${input.clientHeight}px`;
  mirror.scrollTop = input.scrollTop;
}

// ------------------------------------------------------------------ state
const state = {
  info: {}, settings: {}, sessions: [], current: null,
  models: { ollama: [], cloud: [], engines: [], ollamaOk: false, errors: {} },
  loaded: new Map(),     // id -> full session object
  running: new Map(),    // id -> { ac, pending: Map(toolCallId -> resolve) }
  attachments: [], editing: null, search: '', searchResults: null, instructions: new Map(),
  drafts: new Map(),     // chat id -> { text, attachments }: what was typed in each chat and not sent yet
  projects: [], expandedProjects: new Set(), activeProjectId: null, projectFilter: '',
  customizations: null, tasks: [], browserState: null, auxTab: 'todo',
  navHistory: [], navIndex: -1, navJumping: false,
};

// ------------------------------------------------------------------ API
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'x-comedy': '1', ...(opts.body && typeof opts.body === 'string' ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) },
  });
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try { const j = await res.json(); msg = j.error?.message || j.error || msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  const type = res.headers.get('content-type') || '';
  return type.includes('json') ? res.json() : res.text();
}
const ollama = (path, payload, method = 'POST') => api('/api/llm/ollama', { method: 'POST', body: JSON.stringify({ path, method, payload }) });

// The messages in the corner (public/notices.js): they wait while the mouse is on them, can be closed and looked at again.
const copyPlain = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
const notices = createNotices({ box: () => $('#toasts'), esc, T, ic: (n) => ic(n), copy: copyPlain });
function toast(text, bad = false) { return notices.toast(text, bad); }
function undoToast(text, undo) { return notices.undoToast(text, undo); }
function openRecentNotices() {
  const list = notices.recent(); const time = (at) => new Date(at).toLocaleTimeString(timeLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  openModal(`<h2>${esc(T('Recent Messages'))}</h2><p class="sub">${esc(T('The last {0} messages that came up in the corner, newest first. They are gone when Comedy Harness closes.', 20))}</p>${recentHtml(list, { esc, T, time })}
    <div class="modal-actions">${list.length ? `<button class="btn" data-x="copy">${esc(T('Copy All'))}</button>` : ''}<button class="btn primary" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    const c = el.querySelector('[data-x=copy]'); if (c) c.onclick = async () => { const ok = await copyPlain([...el.querySelectorAll('.notice-row')].map((r) => [...r.children].map((x) => x.textContent).join('  ')).join('\n')); toast(ok ? 'Copied' : T('Couldn’t copy'), !ok); };
  });
}
// Takes item i out of a list in the settings (a saved prompt, a memory) and offers to put it back where it was.
async function deleteWithUndo(key, i, name, page, draw) {
  const item = state.settings[key][i];
  await putSettings({ [key]: state.settings[key].filter((_, j) => j !== i) });
  draw();
  undoToast(T('Deleted “{0}”', String(name || '').replace(/\s+/g, ' ').slice(0, 60)), async () => {
    const now = [...(state.settings[key] || [])];
    now.splice(Math.min(i, now.length), 0, item);
    await putSettings({ [key]: now });
    if (modalShows(page)) draw();
  });
}

// ------------------------------------------------------------------ boot
let downloadsBar = { poke() {} }; // the download bar, once it is on the page (public/downloads.js)
let sleepBar = { label: () => '', checks: () => '', draw() {} }; // the timer row (public/sleepbar.js)
const isAsleep = (id) => { const tc = state.running.get(id)?.tool; return tc?.name === 'sleep_timer' || isCiWait(tc); }; // (waiting for CI: public/ciresult.js)
async function init() {
  [state.info, state.settings] = await Promise.all([api('/api/info'), api('/api/settings')]);
  state.projects = state.settings.projects || [];
  keepBootChoice();
  if (MAC) useMacKeys(); // "Ctrl+N" in a text is ⌘N
  await setLanguage(state.settings.language || 'en'); // the app's language (Settings → General); English unless changed
  bootPart('app', 'ok', state.info.version ? T('Version {0}', state.info.version) : '');
  if (state.projects[0]) state.expandedProjects.add(state.projects[0].id);
  applyTheme();
  if (localStorage.getItem('ch-side') === '1') $('#app').classList.add('side-collapsed');
  try { if (localStorage.getItem('ch.focusMode') === '1') setFocusMode(true, false); } catch { /* storage blocked */ }
  setInterval(watchAutomations, 30000); // the server runs automations; the page only follows them
  setTimeout(watchAutomations, 4000);
  // The offline notice and the Update button (the server keeps each answer for a while).
  setTimeout(() => checkNet(), 1500);
  setInterval(() => checkNet(), 60000);
  setTimeout(() => refreshUpdateButton(), 6000);
  // models.dev: context windows and prices, at most once a day while the sync is on (lib/modelcatalog.js)
  setTimeout(() => { if (state.settings.modelsCatalogSync !== false) api('/api/models-catalog/refresh', { method: 'POST', body: JSON.stringify({ auto: true }) }).catch(() => {}); }, 8000);
  // The download bar (public/downloads.js): what downloads, unpacks or installs now, and what didn't finish last time.
  downloadsBar = mountDownloads($('#downloads-bar'), { api, onError: (m) => toast(m, true) });
  // The timer the AI sleeps on (public/sleepbar.js, lib/sleeper.js).
  sleepBar = mountSleepBar($('#sleep-bar'), {
    api, T, esc, ic, chat: () => state.current?.id || '', asleep: () => isAsleep(state.current?.id),
    redraw: () => { const s = state.current; const m = s && s.messages.find((x) => x.id === state.running.get(s.id)?.active); if (m) scheduleUpdate(s, m); },
  });
  // The AI's folder (Documents\Comedy Harness, lib/workfolders.js): its folders made, and what is loose in it tidied once.
  // The page asks rather than the server at its start, so the servers the tests start leave Documents alone.
  setTimeout(() => api('/api/workfolders/ensure', { method: 'POST', body: '{}' }).catch(() => {}), 2500);
  // Code intelligence: the missing language servers, formatters, CodeGraph and RTK come by themselves (lib/codetools.js).
  // The page asks rather than the server at its start, so the servers the tests start stay offline.
  setTimeout(() => { if (state.settings.codeToolsAuto !== false) api('/api/codetools/install', { method: 'POST', body: JSON.stringify({ auto: true }) }).then(() => { downloadsBar.poke(); if (!REA_NAMES.length) waitForRea(); }).catch(() => {}); }, 4000);
  setInterval(() => refreshUpdateButton(), 10 * 60000);
  // The setup guide once, on the first start of a copy that had no setup (lib/setup/index.js: a portable zip, the .deb),
  // after the loading screen.
  bootGone.then(() => api('/api/setup/first')).then((r) => { if (r.show) openSetupGuide(); }).catch(() => {});
  bindEvents();
  // Menus, pop-ups and the chat list without a mouse (public/bykeys.js).
  initByKeys({ closePop, rename: (id) => renameSession(id) });
  // The Browser tab (public/browserpane.js): this chat's tabs, the live page and its controls.
  initBrowserPane({
    api, esc, ic, T, toast, popMenu, confirmDialog, openModal, closeModal,
    chat:() => (state.current ? (state.current.subagent ? chatOf(state.current.id) || state.current : state.current) : null),
    shown: () => state.auxTab === 'browser' && !!state.current && !$('#side-panel')?.classList.contains('hidden'),
    openPane: () => { state.auxTab = 'browser'; $('#side-panel')?.classList.remove('hidden'); renderAuxPane(); },
    stop: (id) => { stopRun(id); if (state.current) stopRun(state.current.id); },
    searchEngine: () => state.settings.browserSearch,
    setSearchEngine: (id) => { state.settings.browserSearch = id; api('/api/settings', { method: 'PUT', body: JSON.stringify({ browserSearch: id }) }).catch((e) => toast(e.message, true)); },
    putInMessage: (text) => { const input = $('#input'); input.value = `${input.value ? `${input.value}\n` : ''}${text}`; autosize(); updateComposer(); input.focus(); },
    attachText: (name, text) => {
      state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', ...cutText(text) });
      renderAttachments(); keepDraft(); $('#input').focus(); toast(T('Attached “{0}”', name));
    },
    attachImage: (name, dataUrl) => {
      const m = /^data:([^;,]+);base64,(.*)$/.exec(String(dataUrl || '')); if (!m) return;
      state.attachments.push({ id: uid(), name, mime: m[1], kind: 'image', data: m[2] });
      renderAttachments(); keepDraft(); $('#input').focus();
    },
    grants: (s) => s?.allowedTools || [],
    dropGrants: (s, keys) => { if (!s) return; s.allowedTools = (s.allowedTools || []).filter((k) => !keys.includes(k)); touch(s); },
  });
  const [, , cust, tasksRes] = await Promise.all([
    refreshSessions().finally(() => bootPart('chats')), // (each row of the loading screen, public/boot.js)
    loadModels().finally(() => bootPart('models')),
    api('/api/customizations').catch(() => null),
    api('/api/tasks').catch(() => ({ tasks: [] })),
    loadStudioGuides(),
  ]);
  recentFromChats();
  loadReaTools(); // in the background: the first time it starts REA once to read its tool list (about 5 s)
  loadMcpTools(state.settings.defaultWorkspace); // and the other MCP servers' tools (from the cache on disk)
  mods.start(); // your mods and the plugins' (public/mods.js)
  state.customizations = cust;
  state.tasks = tasksRes?.tasks || [];
  bootPart('tools');
  loadPrWatches(); // PRs this app is watching (GitHub checks, reviews, merges): polled while any is active
  await loadDrafts();
  newChat({ anyDraft: true }); // the app opens on the home page (with what you were typing there); earlier chats are in the sidebar
  // A window opened for one chat (desktop: Open in New Window) shows that chat.
  const startChat = new URLSearchParams(location.search).get('chat');
  if (startChat && /^[\w-]{1,80}$/.test(startChat)) openSession(startChat).catch(() => {});
  else { const back = reloadedChat(); if (back && state.sessions.some((x) => x.id === back)) openSession(back).catch(() => {}); } // reloaded: the chat it was on
  // Turns another window left running on the server (or this one, before a reload): picked up and driven from here.
  adoptTurns(); setInterval(adoptTurns, 8000);
  setupDesktopPage();
  // Ollama not up yet: the server starts it with the app (ensureOllama); its models show as soon as it answers.
  if (!state.models.ollamaOk) {
    for (let i = 0; i < 16 && !state.models.ollamaOk; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      await loadModels();
      if (state.models.ollamaOk) { renderModelButton(); if (state.current && !state.current.messages.length) { state.current.model ||= newChatModel(); renderMessages(); } }
    }
  }
  preloadModel(); // the model used last starts loading now, so the first question does not wait for it
}

// The loading screen is decided before the settings are read (the small script in index.html), so the choice is kept
// in the window's own storage too.
function keepBootChoice() { try { if (state.settings.loadingScreen === false) localStorage.setItem('ch-boot', '0'); else localStorage.removeItem('ch-boot'); } catch { /* storage blocked */ } }

// The app is dark only (there is no theme setting).
function applyTheme() {
  document.documentElement.dataset.theme = 'dark';
}

screenPixels(); // --g2, --dp and --dp2 for the styles (public/center.js)

// ---- Tooltips drawn by the app. The Windows tooltip (title attribute) can't be styled and its text sits
// off-centre, so a title moves to data-tip as soon as the pointer reaches it and shows in our own box.
// An icon-only control keeps its name for screen readers through aria-label.
const tip = { el: null, target: null, timer: 0, hiddenAt: 0, watch: 0 };
function tipTarget(node) {
  const t = node instanceof Element ? node.closest('[title], [data-tip]') : null;
  if (!t || !(t instanceof HTMLElement)) return null;
  if (t.hasAttribute('title')) {
    const v = t.getAttribute('title').trim();
    t.removeAttribute('title');
    if (v) {
      t.dataset.tip = v;
      if (!t.hasAttribute('aria-label') && !t.textContent.trim()) t.setAttribute('aria-label', v);
    } else delete t.dataset.tip;
  }
  return t.dataset.tip ? t : null;
}
function hideTip() {
  clearTimeout(tip.timer); clearInterval(tip.watch);
  if (tip.el?.classList.contains('show')) { tip.el.classList.remove('show'); tip.hiddenAt = Date.now(); }
  tip.target = null;
}
function showTip(t) {
  if (!tip.el) { tip.el = document.createElement('div'); tip.el.className = 'tip'; tip.el.setAttribute('role', 'tooltip'); document.body.append(tip.el); }
  const el = tip.el;
  el.textContent = t.dataset.tip;
  el.style.left = '0px'; el.style.top = '0px';
  el.classList.add('show');
  // Below the control, centred on it; above when there's no room, or inside [data-tip-up] (the Browser tab's head:
  // below it is the live page, which is drawn over everything). Snapped to whole screen pixels.
  const dpr = window.devicePixelRatio || 1, snap = (v) => Math.round(v * dpr) / dpr;
  const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  const x = Math.max(6, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 6));
  let y = r.bottom + 6;
  if (y + h > innerHeight - 6 || (t.closest('[data-tip-up]') && r.top - h - 6 >= 6)) y = Math.max(6, r.top - h - 6);
  el.style.left = `${snap(x)}px`; el.style.top = `${snap(y)}px`;
  clearInterval(tip.watch);
  tip.watch = setInterval(() => { if (!t.isConnected || t.hasAttribute('title')) hideTip(); }, 250);
}
document.addEventListener('mouseover', (e) => {
  const t = tipTarget(e.target);
  if (t === tip.target) return;
  const warm = tip.el?.classList.contains('show') || Date.now() - tip.hiddenAt < 400;
  hideTip();
  if (!t) return;
  tip.target = t;
  tip.timer = setTimeout(() => { if (tip.target === t && t.isConnected) showTip(t); }, warm ? 40 : 550);
}, true);
document.addEventListener('mouseout', (e) => { if (tip.target && !tip.target.contains(e.relatedTarget)) hideTip(); }, true);
for (const ev of ['mousedown', 'wheel', 'keydown', 'dragstart']) document.addEventListener(ev, hideTip, true);
addEventListener('scroll', hideTip, true);
addEventListener('blur', hideTip);

// ---- Optical centring, left to right. Layout centres a label by its advance width, but letters have uneven side
// bearings ("R" and "B" start about a pixel in, "y" and "f" end flush, trailing letter-spacing adds space) and an
// icon's drawing doesn't fill its box, so "Retry" or "Back" sat a pixel off to one side. For every centred button,
// tab and pill the ink is measured (canvas text metrics, icon drawing bounds) and the padding is shifted so the ink
// itself is in the middle. The box keeps its size. Runs for new and changed elements.
const OPTICAL = '.btn, .new-btn, .ctx-btn, .seg button, .tabs button, .cust-tabs button, .aux-tabs button, .aux-mini, .chip, .badge, .count, .cust-badge, .skill-tag, .pp-rec, .conf, .proj-closed-pill, .msg .meta button, .ev-open, .brand-name .tag, .task-num, .task-ring span, .die, .coin-face, .starter, .code-wrap .code-head .icon-btn, .tip, .quick-opts button, .note-tags span, .note-links span, .made-ic i, .ctx-stops span, #keys-modal .key-cap kbd, .pr-pill, .up-pill, .gh-badge, .gh-label, .env-default-badge, .doctor-badge, .g-conflict-badge, .g-note-count, .br-dev-btn, .pf-reveal, .cs-review';
centerInk(OPTICAL);

// Range sliders: color the part of the track left of the thumb. --p is how far along the thumb is (0 to 1); the CSS
// turns it into the thumb's centre, so the color ends exactly under the thumb.
function paintRange(r) {
  const min = Number(r.min || 0), max = Number(r.max || 100), p = max > min ? (Number(r.value) - min) / (max - min) : 0;
  r.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
}
document.addEventListener('input', (e) => { if (e.target.matches?.('input[type=range]')) paintRange(e.target); });

// Settings → Context Length snaps to Ollama's stops (its own settings page offers the same fixed list, 4k to 256k).
// A saved value between stops (the old slider moved in 2k steps) shows on the nearest stop and is only replaced
// when the slider is moved.
const CTX_STOPS = [4096, 8192, 16384, 32768, 65536, 131072, 262144];
const ctxStop = (n) => Math.max(0, Math.min(CTX_STOPS.length - 1, Math.round(Math.log2((Number(n) || 8192) / 4096))));
const ctxLabel = (n) => `${Math.round(n / 1024)}k`;
function mountCtxSlider(el) {
  const r = $('#s-ctx', el); if (!r) return;
  const show = () => {
    const i = Number(r.value);
    r.setAttribute('aria-valuetext', ctxLabel(CTX_STOPS[i]));
    el.querySelectorAll('.ctx-stops span').forEach((s, k) => s.classList.toggle('on', k === i));
    paintRange(r);
  };
  r.addEventListener('input', show);
  el.querySelectorAll('.ctx-stops span').forEach((s, k) => s.addEventListener('click', () => { r.value = String(k); show(); r.focus(); }));
  show();
  // Every stop on a whole screen pixel. Chromium rounds the thumb's position to the pixel grid (after truncating it
  // to its 1/64 layout grid) but places the labels at the exact fraction, so in a dialog that sits half a pixel off
  // the grid a label landed a pixel beside its thumb. Instead the slider starts on a whole pixel (moved left by the
  // fraction, under a pixel) and is trimmed so the distance between two stops is whole pixels too (at most
  // 5 px shorter than its column): then the thumb and its label are exactly where the layout puts them.
  const box = r.closest('.ctx-slider'), set = r.closest('.ctx-set');
  const snap = () => {
    if (!r.isConnected) { removeEventListener('resize', snap); return; }
    box.style.marginLeft = ''; box.style.width = '';
    const d = devicePixelRatio || 1, n = CTX_STOPS.length - 1;
    const full = parseFloat(getComputedStyle(box).width) * d; // the column, in screen pixels (not the rect: the dialog opens with a scale)
    const t = (parseFloat(getComputedStyle(r).getPropertyValue('--t')) || 16) * d;
    const left = Math.round(box.getBoundingClientRect().left * d * 64) / 64, f = left - Math.floor(left);
    const step = Math.floor((full + f - t) / n);
    if (!(step > 0)) return;
    box.style.marginLeft = `${-f / d}px`;
    box.style.width = `${(t + step * n) / d}px`;
  };
  addEventListener('resize', snap);
  new ResizeObserver(snap).observe(set);
  $('#modal')?.addEventListener('animationend', snap, { once: true });
  setTimeout(snap, 250);
}

// ------------------------------------------------------------------ models
// Cloud providers with a saved key (or a sign-in, or for the custom endpoint a saved URL).
const configuredProviders = () => PROVIDERS.filter((p) => state.settings.keys?.[p.id] || state.settings.oauthStatus?.[p.id]?.signedIn || (p.keyOptional && state.settings.providerUrls?.[p.id]));
// Runs on this PC: Ollama, or another model server here (LM Studio, llama.cpp, vLLM: lib/localengines.js). Free, and
// nothing leaves the machine.
const isLocalModel = (m) => !!m && (m.provider === 'ollama' || !!PROVIDER_MAP[m.provider]?.local);
const providerName = (id) => (id === 'router' ? T('Auto Router') : providerDisplayName(id, PROVIDER_MAP));
const CLOUD_COUNT = PROVIDERS.filter((p) => !p.keyOptional).length; // named providers, not counting Custom
const cloudCache = new Map(); // provider id -> { at, models, error }
const GUESS_THINK = /reason|think|(^|[-/:])r1\b|(^|\/)o[134](-|$)|qwq|deepseek-v4|kimi-k2\.5|glm-4\.[5-9]|gpt-5/i;
// (GUESS_VISION, the same name guess for images, is shared with the CLI: public/providers.js)

// Asks the provider for its model list (through the local server, which adds the key).
// Falls back to the built-in list when the provider can't list models.
async function providerModels(p, force) {
  const hit = cloudCache.get(p.id);
  if (!force && hit && Date.now() - hit.at < 10 * 60000) return hit;
  let found = []; let error = '';
  if (p.discover !== false) {
    try { const r = await api('/api/llm/models', { method: 'POST', body: JSON.stringify({ provider: p.id }) }); found = r.models || []; error = r.error || ''; }
    catch (e) { error = e.message; }
  }
  const known = new Map(p.models.map((x) => [x.id, x]));
  const extra = (state.settings.extraModels?.[p.id] || []).map((id) => ({ id }));
  const seen = new Set(); const models = [];
  for (const x of [...extra, ...(found.length ? found : p.models)]) {
    if (!x.id || seen.has(x.id)) continue;
    seen.add(x.id);
    const k = known.get(x.id) || {};
    const think = !!(k.think || x.think || (!known.has(x.id) && GUESS_THINK.test(x.id)));
    const vision = !!(k.vision || x.vision || (!known.has(x.id) && x.vision === undefined && GUESS_VISION.test(x.id)));
    models.push({
      provider: p.id, name: x.id, label: k.name || x.name || x.id, wire: p.wire,
      caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(think ? ['thinking'] : []), ...(vision ? ['vision'] : [])],
      ctx: k.ctx || x.ctx || 128000, echo: !!(k.echo || (p.echo && think)), noUsage: !!k.noUsage, maxOut: k.maxOut,
    });
  }
  const out = { at: Date.now(), models, error: error && found.length === 0 && p.models.length ? `Couldn’t list models (${error}). Showing the built-in list.` : error };
  cloudCache.set(p.id, out);
  return out;
}
async function loadModels(force = false, { fast = false } = {}) {
  const m = state.models;
  const provs = configuredProviders();
  const [, lists] = await Promise.all([
    ollama('/api/tags', undefined, 'GET').then((tags) => {
      m.ollama = (tags.models || []).map((x) => ({
        provider: 'ollama', name: x.name, size: x.size,
        params: x.details?.parameter_size, quant: x.details?.quantization_level, family: x.details?.family,
        ctx: x.details?.context_length || null, caps: x.capabilities || ['completion'],
      })).sort((a, b) => a.name.localeCompare(b.name));
      m.ollamaOk = true;
      m.limitsReady = ollamaLimits(m.ollama, force);
    }).catch(() => { m.ollama = []; m.ollamaOk = false; }),
    Promise.all(provs.map((p) => providerModels(p, force))),
    // Model servers on this PC besides Ollama: each is a provider of its own (OpenAI-style, no key), listed after Ollama.
    api(`/api/local-engines${force ? `?force=1${fast ? '&fast=1' : ''}` : ''}`).then((r) => {
      const list = [];
      for (const e of r.engines || []) {
        PROVIDER_MAP[e.id] = { id: e.id, name: e.name, wire: 'openai', local: true, keyOptional: true, discover: false, engine: e.kind, models: [] };
        for (const x of e.models || []) list.push({ provider: e.id, name: x.id, label: x.name || x.id, wire: 'openai', local: true, loaded: x.loaded !== false, caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(x.think ? ['thinking'] : []), ...(x.vision ? ['vision'] : [])], ctx: x.ctx || 8192 });
      }
      m.engines = list; m.engineList = r.engines || [];
      // If any saved local server (Strata, llama.cpp, vLLM, LM Studio…) is still starting up, refresh once it comes online.
      clearTimeout(loadModels._engineWarmTimer);
      if ((r.configured || []).some((t) => t.starting)) {
        loadModels._engineWarmTimer = setTimeout(() => { loadModels(true, { fast: true }).catch(() => {}); }, 3500);
      }
    }).catch(() => { m.engines = []; m.engineList = []; }),
  ]);
  m.cloud = lists.flatMap((l) => l.models);
  m.errors = Object.fromEntries(provs.map((p, i) => [p.id, lists[i].error]).filter(([, e]) => e));
  renderModelButton();
  renderStatus();
}
// Each local model's context window on this PC (server: lib/ollamactx.js). The model's own limit and size, its KV
// cache cost per token and the GPU come from Ollama; the window is what fits there (see ollamaCap). Asked in the
// background: until it answers, the old rule (up to 32k) stands.
async function ollamaLimits(list, force) {
  try {
    const r = await api(`/api/ollama/limits${force ? '?force=1' : ''}`);
    state.models.device = r.device || null;
    for (const x of list) {
      const l = r.models?.[x.name];
      if (!l || l.error) continue;
      if (l.max) x.ctx = l.max;
      if (l.auto) Object.assign(x, { autoCtx: l.auto, ctxWhy: l.why || '', ctxWhere: l.where || '', ctxBy: l.by || '' });
      if (l.params) x.paramCount = l.params;
    }
    renderTokenMeter();
  } catch { /* the old rule stands */ }
}
const physicalModels = () => [...state.models.cloud, ...state.models.ollama, ...(state.models.engines || [])];
const virtualModels = () => (physicalModels().length ? virtualModelsFromSettings(state.settings) : []);
const allModels = () => [...physicalModels(), ...virtualModels()];
const modelKey = (m) => (m ? `${m.provider}:${m.name}` : '');
function modelInfo(ref) {
  if (!ref) return null;
  return allModels().find((x) => x.provider === ref.provider && x.name === ref.name) || null;
}
function physicalModelFor(s, fallbackText = '') {
  const m = modelInfo(s?.model) || activeModel();
  if (!m) return null;
  if (!isVirtualModel(m)) return m;
  const run = s?.id ? state.running.get(s.id) : null;
  if (run?.routed?.model && !isVirtualModel(run.routed.model)) return run.routed.model;
  if (s?.lastRouted?.provider && s?.lastRouted?.name) {
    const prev = physicalModels().find((x) => x.provider === s.lastRouted.provider && x.name === s.lastRouted.name);
    if (prev) return prev;
  }
  return routeTurn({ virtualModel: m, text: fallbackText, mode: s?.mode || 'chat', candidates: physicalModels(), online: netState.online, settings: state.settings })?.model || physicalModels()[0] || null;
}
function activeModel() {
  const s = state.current;
  const candidates = [s?.model, state.settings.defaultModel];
  for (const c of candidates) if (c && modelInfo(c)) return modelInfo(c);
  return allModels()[0] || null;
}
const hasCap = (m, c) => !!m && (m.caps || []).includes(c);
function contextLimit(m) {
  if (!m) return 8192;
  if (m.provider === 'ollama') return ollamaCap(m);
  return m.ctx || 128000;
}
// Where auto-compaction counts from (public/context.js compactWindow): API models stop at 400k unless the user turned
// that off in Settings → Models & Keys → Prices & Spending.
const compactLimit = (m) => compactWindow(contextLimit(m), { api: !!m && !isLocalModel(m), on: state.settings.apiCompact400k !== false });
// ---- Ollama's context window (num_ctx). Ollama silently drops the start of a prompt that does not fit, and the
// start is where the instructions and the tool list are: the model then stops using its tools mid-task. With the
// Settings value alone (8k by default) that happened after a few file writes, since an agent turn already starts
// near 5k tokens. So the window grows with the prompt, in 8k steps, up to what this PC holds for the model (autoCtx,
// worked out from what Ollama reports: lib/ollamactx.js; 32k until that answer is in), or more when Settings asks for
// more, never past the model's own limit, and never shrinks again in the same chat: every change reloads the model.
function ollamaCap(m) {
  const base = state.settings.contextLength || 8192;
  const cap = Math.max(base, m?.autoCtx || Math.min(m?.ctx || 32768, 32768));
  return m?.ctx ? Math.min(m.ctx, cap) : cap;
}
// The window a request starts from: small, then it grows with the prompt up to ollamaCap. A bigger number in
// Settings raises how far it may grow, not where it starts: started there, every chat ("1+1" too) loaded and ran
// with it. Measured on an RTX 4050 (6 GB) with gemma4:e4b: a 128k window took 18.5 s to load and ran at 19 tok/s,
// 16k took 14 s and ran at 49 tok/s.
const CTX_START = 16384; // an agent turn's first request (prompt and tools) fits, with room for the reply
const startCtx = () => Math.min(state.settings.contextLength || 8192, CTX_START);
const ctxForChars = (model, chars, floor = 0) => Math.min(ollamaCap(model), Math.max(startCtx(), Math.ceil((Math.ceil(chars / 3) + 4096) / 8192) * 8192, floor));
function ollamaCtx(s, model, messages, tools) {
  const chars = JSON.stringify(messages).length + (tools?.length ? JSON.stringify(tools).length : 0);
  // (about 3 characters a token, code and JSON run denser, plus room for the reply)
  // A helper agent runs with its chat's window while that is loaded, so the model is not reloaded between the agent
  // and its helpers. (A chat's own old window is not kept: a model loaded again later loads at what the chat needs
  // now, which also brings chats saved with a huge window back down.)
  const floor = s?.subagent ? (state.loaded.get(s.id)?.ollamaCtx || 0) : 0;
  const cap = ollamaCap(model);
  let ctx = ctxForChars(model, chars, floor);
  // Already loaded with a window this request fits in (another chat, a title, the preload while typing): use it.
  // A different size makes Ollama reload the model: measured on this PC, about 4 s before the first word against
  // 0.1 s with the same size.
  const loaded = ollamaLoaded.get(model.name);
  if (loaded && loaded > ctx && loaded <= cap) ctx = loaded;
  if (s && !s.subagent) s.ollamaCtx = ctx;
  ollamaLoaded.set(model.name, ctx);
  return ctx;
}
// What Ollama has loaded now: model name -> its window (num_ctx). Updated from every request sent, and from Ollama's
// own list (/api/ps) at the start of each turn and before a preload, in case something else loaded or unloaded it.
const ollamaLoaded = new Map();
async function refreshOllamaLoaded() {
  try {
    const ps = await ollama('/api/ps', undefined, 'GET');
    ollamaLoaded.clear();
    for (const x of ps.models || []) if (x.context_length) ollamaLoaded.set(x.name || x.model, x.context_length);
  } catch { /* Ollama unreachable: keep what we know */ }
}
// Loading the model before the user sends: a local model that is not loaded yet starts loading (Ollama loads a
// model when sent no messages) at the window the next turn will use, so the reply does not wait for the load. That
// wait looked like "Thinking" for 15-20 s on a cold start (gemma4:e4b, 6 GB on a 6 GB GPU). Asked when the app opens
// and Ollama answers, when a chat is opened or started, when the window comes back to the front, when a model is
// picked and while typing. At most once a minute per model, never while a reply is running.
// A model stays loaded for OLLAMA_KEEP after its last use. (The Ollama that Comedy Harness starts closes with it.)
const OLLAMA_KEEP = '30m';
const preloaded = new Map(); // model name -> when it was last asked for
const preloading = new Map(); // model name -> the load still running (a turn sent meanwhile says "Loading")
async function preloadModel() {
  const s = state.current; const m = activeModel();
  if (!s || !m || m.provider !== 'ollama' || state.running.size || !state.models.ollamaOk) return;
  if (Date.now() - (preloaded.get(m.name) || 0) < 60000) return;
  preloaded.set(m.name, Date.now());
  await refreshOllamaLoaded();
  // The window the next turn will use, or a little more (a turn that fits a bigger loaded window uses it instead of
  // reloading, ollamaCtx): the chat's messages plus about 20,000 characters of instructions, tools and new message.
  const want = ctxForChars(m, (s.messages.length ? JSON.stringify(s.messages).length : 0) + 20000);
  if ((ollamaLoaded.get(m.name) || 0) >= want || state.running.size) return; // loaded big enough already
  ollamaLoaded.set(m.name, want);
  const p = ollama('/api/chat', { model: m.name, messages: [], keep_alive: OLLAMA_KEEP, options: { num_ctx: want } })
    .catch(() => ollamaLoaded.delete(m.name)).finally(() => { if (preloading.get(m.name) === p) preloading.delete(m.name); });
  preloading.set(m.name, p);
}
function fmtBytes(n) { if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return `${dec(n, i > 2 ? 1 : 0)} ${u[i]}`; }

function renderStatus() {
  const m = state.models;
  const parts = [`<span><i class="led ${m.ollamaOk ? 'ok' : 'off'}"></i>Ollama · ${esc(m.ollamaOk ? many(m.ollama.length, '1 model', '{0} models') : T('offline'))}</span>`];
  const provs = configuredProviders();
  if (provs.length) {
    const bad = provs.filter((p) => m.errors[p.id] && !m.cloud.some((x) => x.provider === p.id));
    const tip = provs.map((p) => `${p.name}${m.errors[p.id] ? ` (${m.errors[p.id]})` : ''}`).join('\n');
    parts.push(`<span title="${esc(tip)}"><i class="led ${bad.length === provs.length ? 'off' : 'ok'}"></i>${provs.length === 1 ? esc(provs[0].name) : `${provs.length} cloud providers`}</span>`);
  }
  $('#brand-sub').innerHTML = parts.join('<span class="sep"></span>');
}
const EFFORTS = [['off', 'Off'], ['on', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const effortOf = () => { const e = state.current?.think || state.settings.think || 'on'; return EFFORTS.some(([k]) => k === e) ? e : 'on'; };
// The effort control works for local thinking models and for cloud models that think (public/wire.js sends it on
// each provider's wire); a cloud model that refused the setting once has none (noEffort).
const canThink = (m) => hasCap(m, 'thinking') && !m.noEffort && m.provider !== 'deepseek';
// The chat's effort for a cloud request ('on' = Auto; helpers and automations use their chat's).
const effortFor = (s) => {
  if (!s?.id) return EFFORTS.some(([k]) => k === s?.think) ? s.think : 'on'; // titles, summaries and other short jobs with no chat: the provider's default (the provider check: the user's setting)
  const chat = s.subagent ? chatOf(s.id) : s;
  const routedEffort = !chat?.think && !s.think ? state.running.get(chat?.id || s.id)?.routed?.effort : '';
  const e = chat?.think || s.think || routedEffort || state.settings.think || 'on';
  return EFFORTS.some(([k]) => k === e) ? e : 'on';
};
// A request that failed on the effort setting is sent again without it, and the model is remembered as not taking one.
async function withEffort(model, payload, extra, send) {
  if (!Object.keys(extra).length) return send(payload);
  try { return await send(Object.assign(payload, extra)); } catch (e) {
    if (!isEffortError(e.message)) throw e;
    for (const k of Object.keys(extra)) delete payload[k];
    model.noEffort = true;
    const known = allModels().find((x) => x.provider === model.provider && x.name === model.name); if (known) known.noEffort = true;
    return send(payload);
  }
}

function renderModelButton() {
  const m = activeModel();
  $('#model-label').textContent = m ? (m.label || m.name) : T('No Model');
  $('#model-btn').title = m ? `${m.provider === 'ollama' ? 'Ollama' : providerName(m.provider)} · ${m.name}` : 'Model and Effort';
  const bits = [];
  if (canThink(m)) bits.push(EFFORTS.find(([k]) => k === effortOf())[1]);
  const routed = isVirtualModel(m) && state.current?.lastRouted?.name ? state.current.lastRouted : null; // Auto: where it sent the last turn
  if (routed) { bits.unshift(`→ ${routed.name}`); $('#model-btn').title = `${formatRoutedLabel(routed)}${routed.reason ? ` · ${routed.reason}` : ''}`; }
  $('#effort-label').textContent = bits.join(' · ');
  renderTokenMeter();
}

function renderModelMenu() {
  const menu = $('#model-menu');
  const prevFilter = $('#mm-filter', menu);
  const filterText = prevFilter?.value || '';
  const hadFocus = prevFilter && document.activeElement === prevFilter;
  const at = $('.mm-list', menu)?.scrollTop || 0; // drawn again while open (a pin, an effort): the list stays where it was
  const m = activeModel();
  const cur = modelKey(m);
  const pins = (state.settings.pinnedModels || []).map((r) => allModels().find((x) => x.provider === r?.provider && x.name === r?.name)).filter(Boolean); const isPinned = new Set(pins.map(modelKey));
  // where: 'pinned' (with the filled pin that takes it off), 'recent' (with an x that takes it off), or '' in its
  // provider's list. A model that isn't pinned has a plain pin button that pins it, shown as the pointer is on its row
  // like a chat's (a right-click pins it too: contextmenu below).
  const pinBtn = (x) => (isPinned.has(modelKey(x)) ? '' : `<button type="button" class="m-pin m-pin-add" data-pin-model="${esc(modelKey(x))}" title="${esc(T('Pin to the Top'))}" aria-label="${esc(T('Pin to the Top'))}">${ic('pin')}</button>`);
  const row = (x, where = '') => {
    const caps = (x.caps || []).filter((c) => ['vision', 'tools', 'thinking'].includes(c)).map((c) => `<span class="badge ${c}">${esc(Tl(c))}</span>`).join(' ');
    const info = x.provider === 'ollama' ? [x.params, fmtBytes(x.size)].filter(Boolean).join(' · ') : [ctxText(x.ctx, num), x.local && x.loaded === false ? T('not loaded') : ''].filter(Boolean).join(' · ');
    const find = `${x.label || ''} ${x.name} ${x.provider === 'ollama' ? 'ollama local' : `${providerName(x.provider)}${x.local ? ' local' : ''}`}`.toLowerCase();
    const side = where === 'pinned' ? `<button type="button" class="m-pin on" data-pin-model="${esc(modelKey(x))}" title="${esc(T('Unpin'))}" aria-label="${esc(T('Unpin'))}">${pinIcon(true)}</button>`
      : where === 'recent' ? `<button type="button" class="m-pin" data-recent-x="${esc(modelKey(x))}" title="${esc(T('Remove from Recently Used'))}" aria-label="${esc(T('Remove from Recently Used'))}">${ic('x')}</button>${pinBtn(x)}` : pinBtn(x);
    const tip = x.name;
    return `<div class="m-item ${modelKey(x) === cur ? 'sel' : ''}" data-key="${esc(modelKey(x))}" data-find="${esc(find)}"${where ? ' data-recent="1"' : ''} title="${esc(tip)}" data-keep="title"><span class="notranslate">${esc(x.label || x.name)}</span> ${caps}<small>${esc(where ? `${x.provider === 'ollama' ? 'Ollama' : providerName(x.provider)}${info ? ` · ${info}` : ''}` : info)}</small>${side}</div>`;
  };
  const item = (x) => row(x); // one argument: it is used with .map
  const provs = configuredProviders();
  let h = allModels().length > 8 ? `<div class="mm-search"><input type="search" id="mm-filter" placeholder="Filter Models…" autocomplete="off" value="${esc(filterText)}"></div>` : '';
  h += '<div class="mm-list">';
  // Recently used (noteModelUsed): shown once there are enough models to scroll through, from the first model that
  // answered (it used to wait for a second one, so it never showed for someone who mostly uses one). A filter hides it,
  // so a search lists each model once.
  const recent = allModels().length > 6 ? (state.settings.recentModels || []).map((r) => allModels().find((x) => x.provider === r?.provider && x.name === r?.name)).filter(Boolean) : [];
  if (pins.length) h += `<div class="m-group">${esc(T('Pinned'))}</div>${pins.map((x) => row(x, 'pinned')).join('')}`; // the ones you keep, in the order you pinned them
  if (recent.length) h += `<div class="m-group mm-recent"><span>${esc(T('Recently Used'))}</span><button type="button" class="m-clear" data-recent-clear>${esc(T('Clear'))}</button></div>${recent.map((x) => row(x, 'recent')).join('')}`;
  const vms = virtualModels(); // Auto Router (lib/router.js): picks a model for each turn
  if (vms.length) h += `<div class="m-group">${esc(T('Auto Router'))}</div>${vms.map(item).join('')}`;
  if (!provs.length) h += `<div class="m-group">Cloud Models</div><div class="m-item" data-action="settings"><span>Add an API key in Settings → (${CLOUD_COUNT} providers)</span></div>`;
  for (const p of provs) {
    h += `<div class="m-group notranslate">${esc(p.name)}</div>`;
    h += state.models.cloud.filter((x) => x.provider === p.id).map(item).join('');
    if (state.models.errors[p.id]) h += `<div class="m-item muted m-note" data-action="settings"><span>${ic('alert', 'inl')} ${esc(state.models.errors[p.id])}</span></div>`;
  }
  h += '<div class="m-group">Ollama · On This Computer</div>';
  h += state.models.ollamaOk ? (state.models.ollama.map(item).join('') || '<div class="m-item" data-action="models"><span>No local models yet. Get one →</span></div>')
    : `<div class="m-item muted" data-action="models"><span>Ollama isn’t reachable at ${esc(state.settings.ollamaUrl)}</span></div>`;
  for (const e of state.models.engineList || []) {
    h += `<div class="m-group"><span class="notranslate">${esc(e.name)}</span> · ${esc(Tl('on this computer'))}</div>`;
    h += state.models.engines.filter((x) => x.provider === e.id).map(item).join('') || `<div class="m-item muted" data-action="engines"><span>${esc(T('No models loaded'))}</span></div>`;
  }
  h += `<div class="mm-none muted hidden">${esc(T('No matching models'))}</div></div>`;
  h += `<div class="mm-row effort"><span>Effort${canThink(m) ? '' : '<small>This model has no thinking control</small>'}</span><div class="seg">${EFFORTS.map(([k, l]) => `<button data-effort="${k}" class="${k === effortOf() && canThink(m) ? 'on' : ''}" ${canThink(m) ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>`;
  h += `<label class="mm-row"><span>Web Search<small>Let the AI look things up online when it helps</small></span><input type="checkbox" class="switch" id="web-switch" ${state.settings.webSearch !== false ? 'checked' : ''}></label>`;
  // The model above belongs to this chat only; new chats start with the one used last (newChatModel).
  h += '<div class="mm-row"><span>New Chats<small>Start with the model you used last</small></span></div>';
  h += '<div class="m-sep"></div><div class="m-item" data-action="keys"><span>API Keys and Providers…</span></div><div class="m-item" data-action="models"><span>Manage Local Models…</span></div>';
  menu.innerHTML = h;
  if (at) $('.mm-list', menu).scrollTop = at;
  reserveBold(menu);
  const f = $('#mm-filter', menu);
  if (f) { filterModelMenu(f.value); if (hadFocus) { f.focus(); f.selectionStart = f.selectionEnd = f.value.length; } }
}
// The model menu opens upward from the model button; on the home screen there may not be room above, so it
// opens downward instead, and its height is capped to the room it has (it scrolls rather than being cut off).
function placeModelMenu() {
  const menu = $('#model-menu'); const r = $('#model-btn').getBoundingClientRect(); const b = menuBounds();
  menu.style.maxHeight = '';
  const h = menu.scrollHeight;
  const roomUp = r.top - 8 - b.top; const roomDown = b.bottom - (r.bottom + 6);
  const down = h > roomUp && roomDown > roomUp;
  menu.classList.toggle('down', down);
  menu.style.maxHeight = `${Math.max(140, down ? roomDown : roomUp)}px`;
}
function filterModelMenu(q) {
  const menu = $('#model-menu');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  for (const el of $$('.mm-list .m-item', menu)) {
    const hay = el.dataset.find;
    el.classList.toggle('hidden', !!words.length && (hay === undefined || el.dataset.recent === '1' || !words.every((w) => hay.includes(w))));
  }
  // Hide group headings with nothing left under them.
  for (const g of $$('.mm-list .m-group', menu)) {
    let n = g.nextElementSibling; let any = false;
    while (n && !n.classList.contains('m-group')) { if (!n.classList.contains('hidden')) any = true; n = n.nextElementSibling; }
    g.classList.toggle('hidden', !any);
  }
  $('.mm-none', menu)?.classList.toggle('hidden', !words.length || $$('.mm-list .m-item', menu).some((el) => !el.classList.contains('hidden')));
}
// Every conversation keeps its own model: picking one here changes only this chat (other chats keep theirs). The
// next new chat starts with the model picked or sent with last (newChatModel); the default is only a fallback.
function selectModel(key) {
  const m = allModels().find((x) => modelKey(x) === key);
  if (!m) return;
  const ref = { provider: m.provider, name: m.name };
  if (state.current) { state.current.model = ref; touch(state.current, false, true); }
  noteModelPicked(ref);
  if (!modelInfo(state.settings.defaultModel)) setDefaultModel(ref);
  if ($('#input')?.value.trim()) preloadModel(); // text waiting in the box: load the newly picked model now
  renderModelButton();
  renderHeader();
  if (state.current && !state.current.messages.length) renderMessages(); // the welcome chip names the provider
}
function setDefaultModel(ref) {
  state.settings.defaultModel = ref;
  api('/api/settings', { method: 'PUT', body: JSON.stringify({ defaultModel: ref }) }).catch(() => {});
}

// ------------------------------------------------------------------ sessions
async function refreshSessions() {
  state.sessions = await api('/api/sessions');
  renderSidebar();
}

const normWs = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const projectForWs = (ws) => (state.projects || []).find((p) => normWs(p.path) === normWs(ws)) || null;
// Projects work like folders: a chat is listed in the project with its working folder, unless it was moved out
// to Conversations (noProject), and never in two places.
const chatProject = (s) => (s && !s.noProject ? projectForWs(s.workspace) : null);
// No project (2026-12-10): the chat works in the shared Comedy Harness folder (Documents\Comedy Harness, the same
// place on macOS and Linux: lib/workfolders.js outputRoot), so commands and files work there. It still shows as No
// project, an app it builds still gets its own folder in Projects, and it has no project notes in the vault. (From
// 2026-11-20 it meant no folder at all, s.noFolder: such a chat moves to the shared folder when it is opened.)
const noProjectDir = () => state.info?.noProjectDir || '';
const isNoProjectWs = (ws) => !!ws && !!noProjectDir() && normWs(ws) === normWs(noProjectDir());
const isNoProject = (s) => !!s?.noFolder || (!!s?.noProject && isNoProjectWs(s.workspace));
const chatOf = (id) => state.loaded.get(id) || state.sessions.find((x) => x.id === id);

function pushNavHistory(id) {
  if (!id || state.navJumping) return;
  if (state.navHistory[state.navIndex] === id) return;
  state.navHistory = state.navHistory.slice(0, state.navIndex + 1);
  state.navHistory.push(id);
  if (state.navHistory.length > 50) state.navHistory.shift();
  state.navIndex = state.navHistory.length - 1;
}
async function navStep(delta) {
  const nextIdx = state.navIndex + delta;
  if (nextIdx < 0 || nextIdx >= state.navHistory.length) return;
  state.navIndex = nextIdx;
  state.navJumping = true;
  try { await openSession(state.navHistory[nextIdx]); }
  finally { state.navJumping = false; renderHeader(); }
}

// New chats start with the model used last, in any chat (picked or sent with), so the home page never switches to
// another model by itself. Before anything was used: the newest chat's model, then the default, then the first one.
function newChatModel() {
  const newest = [...state.sessions].sort((a, b) => (b.updated || 0) - (a.updated || 0)).find((x) => x.model?.name)?.model;
  for (const c of [state.settings.lastModel, newest, state.settings.defaultModel]) if (c?.name && modelInfo(c)) return { provider: c.provider, name: c.name };
  const c = state.settings.lastModel || newest || state.settings.defaultModel; // the list isn't loaded yet
  return c?.name ? { provider: c.provider, name: c.name } : null;
}
// The model menu's "Recently Used": the last few models that answered you, newest first, so a model used a moment ago
// is one click away instead of a search or a scroll through every provider. Only picking one doesn't put it there.
const RECENT_MODELS = 5;
// The pin in the model menu: keeps a model at its top (settings.pinnedModels).
function pinModel(key) {
  const m = allModels().find((x) => modelKey(x) === key); if (!m) return;
  const list = (state.settings.pinnedModels || []).filter((x) => x?.name); const rest = list.filter((x) => !(x.provider === m.provider && x.name === m.name));
  state.settings.pinnedModels = rest.length < list.length ? rest : [...list, { provider: m.provider, name: m.name }];
  api('/api/settings', { method: 'PUT', body: JSON.stringify({ pinnedModels: state.settings.pinnedModels }) }).catch((e) => toast(e.message, true));
  renderModelMenu();
}
// The x beside a recently used model, and Clear for all of them. One that is used again comes back.
function forgetRecent(key) {
  state.settings.recentModels = key ? (state.settings.recentModels || []).filter((x) => modelKey(x) !== key) : [];
  api('/api/settings', { method: 'PUT', body: JSON.stringify({ recentModels: state.settings.recentModels }) }).catch((e) => toast(e.message, true));
  renderModelMenu();
}
// Picked or sent with: the next new chat starts with it (newChatModel).
function noteModelPicked(m) {
  if (!m?.name || m.provider === 'studio') return;
  const was = state.settings.lastModel; if (was?.provider === m.provider && was?.name === m.name) return;
  state.settings.lastModel = { provider: m.provider, name: m.name };
  api('/api/settings', { method: 'PUT', body: JSON.stringify({ lastModel: state.settings.lastModel }) }).catch(() => {});
}
// It answered (runTurn); with Auto, the model Auto chose.
function noteModelUsed(m) {
  if (!m?.name || m.provider === 'studio') return;
  const recent = Array.isArray(state.settings.recentModels) ? state.settings.recentModels : [];
  if (recent[0]?.at && recent[0].provider === m.provider && recent[0].name === m.name) return;
  state.settings.recentModels = [{ provider: m.provider, name: m.name, at: Date.now() }, ...recent.filter((x) => x && !(x.provider === m.provider && x.name === m.name))].slice(0, RECENT_MODELS);
  // The server adds it to its own list (each window has a copy: writing the whole copy lost what another window added).
  api('/api/settings/recent-model', { method: 'POST', body: JSON.stringify({ provider: m.provider, name: m.name }) })
    .then((r) => { if (Array.isArray(r?.recentModels)) state.settings.recentModels = r.recentModels; }).catch(() => {});
}
// The menu's Pinned and Recently used as they are now (another window may have changed them).
async function refreshModelLists() {
  try { const r = await api('/api/settings/recent-model'); if (Array.isArray(r?.recentModels)) state.settings.recentModels = r.recentModels; if (Array.isArray(r?.pinnedModels)) state.settings.pinnedModels = r.pinnedModels; } catch { /* the copy here */ }
}
// Up to 1.0.22 the list held every model that was picked (without a time, `at`): made new once, from the chats that
// have an answer.
function recentFromChats() {
  if (!(state.settings.recentModels || []).some((x) => x && !x.at)) return;
  const used = new Map();
  for (const c of [...state.sessions].sort((a, b) => (b.updated || 0) - (a.updated || 0))) {
    if (!c.model?.name || c.model.provider === 'studio' || isVirtualModel(c.model) || !(c.messageCount > 1) || used.has(modelKey(c.model))) continue;
    used.set(modelKey(c.model), { provider: c.model.provider, name: c.model.name, at: c.updated || 1 });
  }
  state.settings.recentModels = [...used.values()].slice(0, RECENT_MODELS);
  api('/api/settings', { method: 'PUT', body: JSON.stringify({ recentModels: state.settings.recentModels }) }).catch(() => {});
}
// The folder a new chat starts in: none (No Project), unless Settings → General names a real default folder. The
// home folder is not one (even when a project points at it, like the VICTUS project: launch picked that), and
// neither is the app's own folder, an old default.
function startFolder() {
  const d = String(state.settings.defaultWorkspace || '').trim();
  if (!d || normWs(d) === normWs(state.info.home)) return '';
  if (state.info.rootDir && (normWs(d) === normWs(state.info.rootDir) || /\.asar(\\|$)/i.test(d))) return '';
  return d;
}
// ---- branches: Edit and Retry keep what they replace, to go back to (‹ 1/2 › on the first message after the split).
// A branch lives on the message right before the split (s.rootBranch when the chat split at its start):
// { tails: [[messages], …], cur }; the live one is in s.messages and its place in tails is null.
function keepBranch(s, i) {
  const tail = s.messages.slice(i);
  if (!tail.length) return;
  const owner = i > 0 ? s.messages[i - 1] : null;
  const b = (owner ? owner.branch : s.rootBranch) || { tails: [null], cur: 0 };
  b.tails[b.cur] = tail;
  b.tails.push(null); b.cur = b.tails.length - 1;
  if (owner) owner.branch = b; else s.rootBranch = b;
}
function switchBranch(s, ownerId, j) {
  if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return; }
  const k = ownerId === 'root' ? 0 : s.messages.findIndex((m) => m.id === ownerId) + 1;
  if (ownerId !== 'root' && k <= 0) return;
  const b = ownerId === 'root' ? s.rootBranch : s.messages[k - 1].branch;
  if (!b || j === b.cur || !Array.isArray(b.tails[j])) return;
  b.tails[b.cur] = s.messages.slice(k);
  s.messages.splice(k, Infinity, ...b.tails[j]);
  b.tails[j] = null; b.cur = j;
  touch(s); renderMessages();
}
// The branch switch for a message: when it is the first one (after any events) following a split.
function branchNav(s, m) {
  const k = s.messages.indexOf(m);
  if (k < 0 || m.role === 'event') return '';
  let j = k - 1;
  while (j >= 0 && s.messages[j].role === 'event') j--;
  const b = j < 0 ? s.rootBranch : s.messages[j].branch;
  if (!b || b.tails.length < 2) return '';
  const owner = j < 0 ? 'root' : s.messages[j].id;
  return `<span class="branch-nav" title="${esc(T('Earlier versions kept by Edit and Retry'))}"><button data-branch="${esc(owner)}" data-to="${b.cur - 1}" ${b.cur === 0 ? 'disabled' : ''}>‹</button><span class="notranslate">${b.cur + 1}/${b.tails.length}</span><button data-branch="${esc(owner)}" data-to="${b.cur + 1}" ${b.cur === b.tails.length - 1 ? 'disabled' : ''}>›</button></span>`;
}
// The chat’s tree and handing a chat over, moved out of public/app.js: public/treeui.js
const { openHandoff, openTree } = createTreeUi({
  $, activeModel, autosize, closeModal, complete, esc, isRunning, modelInfo, newChat, openModal, rel, renderMessages,
  send, state, toast, touch, live: { get shownTitle() { return shownTitle; } },
});
// Fork: a new chat with this chat's messages (all of them, up to a message index, or to the end of the turn a
// message id belongs to) and its setup (folder, environment, checkout, model, mode, extra folders); the original stays.
function forkChat(s, upTo = null) {
  if (!s) return;
  let end = s.messages.length;
  if (typeof upTo === 'number' && upTo >= 0) end = Math.min(s.messages.length, upTo + 1);
  else if (typeof upTo === 'string') {
    const i = s.messages.findIndex((m) => m.id === upTo);
    if (i < 0) return;
    end = s.messages.findIndex((m, k) => k > i && m.role === 'user');
    if (end < 0) end = s.messages.length;
  }
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const copy = clone(s.messages.slice(0, end)).map((m) => { delete m.branch; delete m.streaming; delete m.checking; return m; });
  const setup = {
    workspace: s.workspace, noFolder: !!s.noFolder, noProject: !!s.noProject,
    environmentId: s.environmentId, environmentName: s.environmentName, environmentWs: s.environmentWs,
    checkoutMode: s.checkoutMode, model: s.model ? { ...s.model } : s.model, mode: s.mode, think: s.think, permission: s.permission,
    addedFolders: clone(s.addedFolders || []), envFolders: clone(s.envFolders || []), summary: s.summary || '', todos: clone(s.todos || []),
    asked: clone(s.asked || []), keptRules: clone(s.keptRules || []), compactNotes: s.compactNotes ? clone(s.compactNotes) : undefined, notesFiles: s.notesFiles ? [...s.notesFiles] : undefined, mediaRatio: s.mediaRatio || undefined, // what compaction kept (public/chatnotes.js), the files the jobs touched, and the picture shape
  };
  for (const k of Object.keys(setup)) if (setup[k] === undefined) delete setup[k];
  newChat({ ...setup, title: `${shownTitle(s.title)} (${T('fork')})`, forkedFrom: s.id });
  const f = state.current;
  f.messages = copy;
  touch(f); renderMessages(); renderSidebar();
  toast(T('Forked chat'));
}

// ---- Git, GitHub and environments (public/gitpane.js, public/envpane.js): what those panes need from the app.
function gitCtx(s) {
  return {
    ws: s?.noFolder ? '' : (s?.workspace || ''), chatId: () => s?.id || state.current?.id || '',
    api, esc, T, toast, confirmDialog, formDialog, openModal, closeModal, putSettings, md,
    rerender: () => { forgetProjectPanel(); if (!s || state.current?.id === s.id) { renderAuxPane(); schedulePrPill(); } },
    attachText: (name, text) => attachTextToComposer(name, text),
    setInput: (text) => setComposerText(text),
    onWatchChange: (w) => syncWatchState(s?.id || state.current?.id, w),
    onProjectAdded: (proj) => refreshProjectsAndRender(proj),
  };
}
function envCtx(s) {
  return {
    ws: s?.noFolder ? '' : (s?.workspace || ''), platform: state.info.platform,
    api, esc, T, toast, confirmDialog, formDialog, openModal, closeModal, putSettings,
    pickFolder: async (start) => {
      const p = await pickFolderNative(start || '', 'folder');
      if (p === undefined) { toast(T('The folder picker isn’t available here. Type the path instead.'), true); return null; }
      return p || null;
    },
    ...(s ? { applyEnvironment: (env) => applyEnvironmentToChat(s, env) } : {}),
    openGhSetup: (guide, onDone) => openGhSetupModal(gitCtx(s), guide, { onDone }),
  };
}
function attachTextToComposer(name, text) {
  text = String(text || '');
  state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', ...cutText(text) });
  renderAttachments(); keepDraft(); $('#input').focus(); toast(T('Attached “{0}”', name));
}
function setComposerText(text) {
  const input = $('#input');
  input.value = String(text || '');
  autosize(); updateComposer(); keepDraft(); input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}
async function refreshProjectsAndRender(proj) {
  try { const st = await api('/api/settings'); state.settings = st; state.projects = st.projects || []; } catch { /* keep what we have */ }
  if (proj?.id) state.expandedProjects.add(proj.id);
  renderSidebar(); renderHeader();
}
// The environment picked in Environments → Use Here: its folder, checkout and permission become this chat's.
async function applyEnvironmentToChat(s, env) {
  if (!s || !env) return;
  if (isRunning(s.id)) throw new Error(T('Wait for the current run to finish.'));
  const ws = String(env.workspace || env.path || '').trim();
  if (!ws) throw new Error(T('{0} has no folder to work in yet. Edit it and set one.', env.name || T('This environment')));
  s.environmentId = env.id; s.environmentName = env.name; s.environmentWs = ws;
  s.workspace = ws; s.noFolder = false;
  const proj = projectForWs(ws);
  if (proj) { s.noProject = false; state.activeProjectId = proj.id; state.expandedProjects.add(proj.id); }
  s.checkoutMode = env.type === 'worktree' ? 'worktree' : 'local';
  // The environment's other folders become this chat's added folders (in place of the last environment's; ones
  // added by hand with /add-dir stay).
  const before = new Set((s.envFolders || []).map(normWs));
  const byHand = (s.addedFolders || []).filter((f) => !before.has(normWs(f)));
  s.envFolders = (Array.isArray(env.folders) ? env.folders : []).filter((f) => f && normWs(f) !== normWs(ws));
  s.addedFolders = [...new Map([...s.envFolders, ...byHand].map((f) => [normWs(f), f])).values()];
  const preset = env.permissionPreset || env.defaultPermission;
  if (preset && preset !== 'inherit' && PERMS[preset]) s.permission = preset;
  touch(s, false, true);
  if (state.current?.id === s.id) state.gitStatus = await api(`/api/git-status?workspace=${encodeURIComponent(ws)}`).catch(() => null);
  renderHeader(); renderSidebar(); renderAuxPane();
  schedulePrPill(true);
}
// The environment this chat works in, when its folder is still that environment's.
function chatEnvironment(s) {
  if (!s?.environmentId || s.noFolder) return null;
  const env = (state.settings.environments || []).find((e) => e.id === s.environmentId);
  const ws = env?.workspace || s.environmentWs;
  if (ws && normWs(ws) !== normWs(s.workspace)) return null;
  return env || (s.environmentName ? { id: s.environmentId, name: s.environmentName } : null);
}
function renderEnvChip() {
  const btn = $('#env-btn'); if (!btn) return;
  const s = state.current;
  const env = chatEnvironment(s);
  const extra = (s?.addedFolders || []).length;
  btn.querySelector('.env-label').textContent = env ? env.name : T('Environments');
  btn.querySelector('.env-label').classList.toggle('notranslate', !!env);
  const more = btn.querySelector('.env-more');
  more.textContent = extra ? `+${extra}` : '';
  more.hidden = !extra;
  btn.classList.toggle('on', !!env);
  btn.title = env ? T('Environment: {0}', env.name) + (extra ? ` · ${many(extra, '1 extra folder', '{0} extra folders')}` : '') : T('Environments: folders, worktrees and remote machines');
  btn.setAttribute('data-keep', 'title data-tip'); // already in the app's language, and may hold a name
}
function openEnvironments(s = state.current) {
  Promise.resolve().then(() => openEnvironmentsModal(envCtx(s))).catch((e) => toast(e.message, true));
}
function openDoctor(s = state.current) {
  Promise.resolve().then(() => openDoctorModal(envCtx(s))).catch((e) => toast(e.message, true));
}

// ---- The PR pill (topbar) and PR watches (public/prwatch.js)
const { prCache, schedulePrPill, notePrBranch, loadPrWatches, syncWatchState } = createPrWatch({
  api: (...a) => api(...a), $, esc, ic: (...a) => ic(...a), getState: () => state,
  normWs: (...a) => normWs(...a), toast: (...a) => toast(...a),
  ensureLoaded: (...a) => ensureLoaded(...a), sendPromptTo: (...a) => sendPromptTo(...a),
  archiveChat: (...a) => archiveChat(...a),
});
// An archived chat is unpinned and marked archived (kept in its file); the chat list hides it until Show archived.
async function archiveChat(chatId) {
  const s = await ensureLoaded(chatId);
  if (!s) return;
  s.pinned = false; s.archived = true; s.archivedAt = Date.now();
  patchChatMeta(chatId, { pinned: false, archived: true });
  touch(s, true, true);
  renderSidebar();
}
// Tree sessions (public/sessiontree.js fromTree/toTree): the CLI keeps every branch in one list (parentId,
// activeLeaf). The page works on the active path; the other branches wait in s.treeRest and go back into the file
// on every save.
// A chat that may not be open yet, loaded and tidied the way openSession does it (without switching to it).
async function ensureLoaded(id) {
  let s = state.loaded.get(id);
  if (s) return s;
  try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); } catch { return null; }
  if (!s || typeof s !== 'object') return null;
  if (!Array.isArray(s.messages)) s.messages = [];
  fromTree(s);
  for (const m of s.messages) {
    delete m.streaming; delete m.checking; delete m.review;
    if (m.attachments != null && !Array.isArray(m.attachments)) m.attachments = typeof m.attachments === 'object' && m.attachments.kind ? [m.attachments] : [];
    if (m.toolCalls != null && !Array.isArray(m.toolCalls)) m.toolCalls = [];
  }
  for (const k of ['todos', 'artifacts', 'fileChanges', 'subagentLogs', 'allowedTools']) if (!Array.isArray(s[k])) s[k] = [];
  s.mode ||= 'agent'; s.checkoutMode ||= 'local';
  settleStale(s);
  state.loaded.set(id, s);
  return s;
}
// Sends a prompt into a chat without the composer (PR auto-fix, /loop): queued when that chat is busy.
function sendPromptTo(s, text, extra = {}) {
  if (!s || !String(text || '').trim()) return;
  if (isRunning(s.id)) {
    state.autoQueued ||= new Map();
    const q = state.autoQueued.get(s.id) || [];
    q.push(text); state.autoQueued.set(s.id, q);
    return;
  }
  if (!s.model?.name) { const m = activeModel(); if (!m) { toast('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', true); return; } s.model = { provider: m.provider, name: m.name }; }
  s.messages.push({ id: uid(), role: 'user', content: text, attachments: [], ts: Date.now(), ...extra });
  touch(s, true);
  if (state.current?.id === s.id) { follow.on = true; renderMessages(); updateComposer(); }
  runTurn(s);
}

// ---- Focus mode (Alt+Shift+F, /focus): just the conversation; the sidebar and extra chrome step aside.
function setFocusMode(on, save = true) {
  document.body.classList.toggle('focus-mode', on);
  const b = $('#focus-btn');
  if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  if (save) { try { localStorage.setItem('ch.focusMode', on ? '1' : '0'); } catch { /* storage blocked */ } }
  hideTip();
  syncBrowserView?.();
}
function toggleFocusMode() {
  const on = !document.body.classList.contains('focus-mode');
  setFocusMode(on);
  toast(on ? T('Focus Mode on') : T('Focus Mode off'));
}

// ---- Update button (lib/selfupdate.js), left of Focus mode: only when GitHub has a newer release than this copy and
// every check on that release is green. Changes on the main branch that aren't released yet, and failed or still
// running checks, keep it hidden.
let updateInfo = null;
let updating = false; // Update was pressed: a second press does nothing until the first is done
async function refreshUpdateButton(force = false) {
  const btn = $('#update-btn');
  if (!btn) return;
  if (state.settings?.updateCheck === false) { btn.classList.add('hidden'); return; }
  let st = null;
  try { st = await api(`/api/self-update${force ? '?force=1' : ''}`); } catch { return; } // the server is busy: keep it as it is
  updateInfo = st?.state === 'available' ? st : null;
  btn.classList.toggle('hidden', !updateInfo);
  if (updateInfo && !btn.disabled) btn.title = T('Comedy Harness {0} is ready on GitHub Releases', releaseName(updateInfo));
}
const releaseName = (st) => st.plan?.version || st.remote?.version || st.plan?.tag || st.remote?.tag || '';
async function startSelfUpdate() {
  if (!updateInfo || updating) return;
  updating = true;
  try { await runUpdateButton(); } finally { updating = false; }
}
async function runUpdateButton() {
  // Ask again now: a newer release may be out, or the folder's changes were committed since the button last checked.
  const now = await api('/api/self-update?force=1').catch(() => null);
  if (now && now.state !== 'available') { refreshUpdateButton(); toast(now.state === 'current' ? T('Already up to date') : T('No update is ready: a newer release on GitHub needs every check green first.')); return; }
  const st = now || updateInfo;
  updateInfo = st;
  if (st.mode === 'release' && st.plan) {
    const a = st.plan.asset || {};
    const mb = a.size ? dec(a.size / 1048576) : '?';
    if (!await confirmDialog(T('Update to {0}?', st.plan.version || st.plan.tag), `${T('Download {0} ({1} MB) from GitHub Releases and verify its SHA-256 checksum before installing.', a.name || '', mb)}${window.comedyDesktop ? ` ${T('Comedy Harness then closes, installs it and opens again. Your chats stay.')}` : ''}`, T('Download and Install'), T('Cancel'))) return;
    const btn = $('#update-btn');
    btn.disabled = true; btn.title = T('Downloading {0}…', a.name || ''); // (it stays gray until the app closes, or it didn't work)
    toast(btn.title);
    const r = await api('/api/self-update/confirm', { method: 'POST', body: JSON.stringify({ confirm: true, tag: st.plan.tag }) }).catch((e) => ({ error: e.message }));
    if (!r?.closing) { btn.disabled = false; btn.title = T('Comedy Harness {0} is ready on GitHub Releases', releaseName(st)); }
    if (r?.error || r?.ok === false) { toast(r.error || T('It didn’t work.'), true); refreshUpdateButton(true); return; }
    if (r.applied) {
      toast(T('Downloaded and checked. Comedy Harness closes now, installs it and opens again.'));
      return;
    }
    if (r.file) {
      const dir = String(r.file).replace(/[\\/][^\\/]*$/, '');
      // Not put in place by itself: the folder belongs to the system or can't be written to, or it is one AppImage file.
      toast(r.applyReason === 'appimage' ? T('Downloaded and checked: {0}. Put it in place of your AppImage file.', r.file)
        : ['system-package', 'read-only', 'deb-package', 'protected-dir'].includes(r.applyReason) ? T('Downloaded and checked: {0}. Install it yourself: Comedy Harness may not write to the folder it is in.', r.file)
          : r.applyReason === 'shared-dir' ? T('Downloaded and checked: {0}. Install it yourself: the folder Comedy Harness is in also holds other files, and an update replaces the whole folder.', r.file)
            : T('Downloaded and checked: {0}. Run it to install the new version.', r.file));
      api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: dir, target: 'explorer' }) }).catch(() => {});
    } else toast(T('Updated'));
    return;
  }
  if (st.blocker) {
    const why = st.blocker === 'not-main' ? T('The source folder is on the branch “{0}”. Switch it to main first, then update.', st.local?.sourceBranch || st.local?.branch || '')
      : st.blocker === 'dirty' ? T('The source folder has changes that aren’t committed. Commit or stash them first, then update.')
        : T('This copy has no source folder with Git next to it, so it can’t update itself. Get the newest version from GitHub.');
    const files = st.blocker === 'dirty' ? (st.blockerFiles || []).filter((f) => f !== '?') : [];
    await confirmDialog(T('Update Comedy Harness'), files.length ? `${why} ${T('Files: {0}', nameList(files))}` : why, T('OK'), null);
    return;
  }
  const n = st.remote?.behind || 1;
  const body = `${n === 1 ? T('The newest release on GitHub has 1 change you don’t have yet, and every check on it passed.') : T('The newest release on GitHub has {0} changes you don’t have yet, and every check on it passed.', n)} ${window.comedyDesktop ? T('Comedy Harness closes, gets them, rebuilds itself and opens again. Your chats stay.') : T('A window gets them and rebuilds the desktop app. Start this browser version again afterwards. Your chats stay.')}`;
  if (!await confirmDialog(T('Update to {0}?', releaseName(st)), body, T('Update Now'), T('Not Now'))) return;
  const r = await api('/api/self-update/run', { method: 'POST' }).catch((e) => ({ error: e.message }));
  if (r?.error) { toast(r.error, true); refreshUpdateButton(); return; }
  if (r?.restart) {
    toast(r.window ? T('Updating in its own window… Start Comedy Harness again when it is done.') : T('Updating in the background… Start Comedy Harness again when it is done.'));
  } else {
    toast(window.comedyDesktop ? T('Updating… Comedy Harness will close and open again.') : T('Updating in its own window…'));
  }
}

// ---- Offline notice (public/offline.js): only while there's no internet connection or no Wi-Fi. The server's check
// (/api/net, lib/netcheck.js) decides, and asks more than once before it says no. The browser's own flag only says when
// to ask: it can be wrong (a VPN, a virtual network, waking from sleep). While the notice shows, it asks every 10 seconds.
const netState = { online: true, hidden: false, again: 0 };
function setOffline(off) {
  netState.online = !off;
  if (!off) netState.hidden = false; // the next time it goes offline, the notice shows again
  $('#offline-note')?.classList.toggle('hidden', !off || netState.hidden);
  if ($('#offline-badge')) $('#offline-badge').hidden = !off; // "Offline" next to the HARNESS tag
  clearTimeout(netState.again); if (off) netState.again = setTimeout(() => checkNet(true), 10000);
}
async function checkNet(force = false) {
  try { const r = await api(`/api/net${force ? '?force=1' : ''}`); setOffline(r?.online === false); }
  catch { if (!navigator.onLine || !netState.online) setOffline(true); } // no server to ask (a phone that lost its Wi-Fi), or a busy one: as it is
}
function openOfflineList() {
  const items = NEEDS_INTERNET.map((f) => `<li><b>${esc(T(f.name))}</b><span class="muted">${esc(T(f.note))}</span></li>`).join('');
  const works = WORKS_OFFLINE.map((w) => esc(T(w))).join(' · ');
  openModal(`<h2>${esc(T('What Won’t Work Offline'))}</h2><p class="sub">${esc(T('These need the internet. Everything else keeps working on this PC.'))}</p><ul class="offline-list">${items}</ul><p class="offline-works"><b>${esc(T('Still works:'))}</b> ${works}</p><div class="modal-actions"><button class="btn primary" data-x="ok">${esc(T('OK'))}</button></div>`, (el) => {
    el.querySelector('[data-x=ok]').onclick = () => closeModal();
  });
  backdropCloses();
}
function makeSession(over = {}) {
  const opts = over && !(over instanceof Event) ? over : {};
  const ws = opts.noFolder ? '' : opts.workspace || state.settings.defaultWorkspace || state.info.home;
  const proj = projectForWs(ws);
  return {
    id: uid(), title: NEW_CHAT, created: Date.now(), updated: Date.now(),
    model: newChatModel(), mode: 'agent', think: state.settings.think,
    permission: proj?.permissions?.toolApproval || permOf(null),
    checkoutMode: proj?.checkoutMode || 'local',
    workspace: ws, messages: [], todos: [], artifacts: [], fileChanges: [], subagentLogs: [],
    allowedTools: [], pinned: false, ...opts,
  };
}
function newChat(over = {}) {
  clearGhost();
  const opts = over && !(over instanceof Event) ? over : {};
  // A new chat starts in No project (the app opening, + New Conversation, Ctrl+N, the + on Conversations), or in the
  // folder it was started for: a project's own + or its right-click menu, or a default folder set in Settings. It
  // no longer takes the folder of the chat you were in: that is how the home folder came back as "Home".
  // It also starts on its own: the model used last, Agent mode and the project's permission, with an empty box.
  let ws = opts.noFolder ? noProjectDir() : opts.workspace || startFolder() || noProjectDir(); // No project: the shared Comedy Harness folder
  // What you had typed in a chat you never sent, in this folder (or, as the app opens, in any folder) comes back:
  // the same chat, with its folder, model and mode (drafts on disk, lib/drafts.js).
  const { anyDraft, noFolder: _noFolder, ...rest } = opts; // (noFolder: chosen below, only when there is no shared folder to work in)
  stashDraft();
  const orphan = rest.id ? null : orphanDraft(anyDraft ? undefined : ws, !ws);
  const was = orphan?.d.chat;
  if (orphan && anyDraft) ws = was.noFolder ? noProjectDir() : was.workspace || '';
  const s = makeSession({
    ...rest,
    ...(orphan ? { id: orphan.id, ...(was.model?.name && modelInfo(was.model) ? { model: { provider: was.model.provider, name: was.model.name } } : {}), ...(was.mode ? { mode: was.mode } : {}) } : {}),
    ...(ws ? { workspace: ws, ...(isNoProjectWs(ws) ? { noProject: true } : {}) } : { noFolder: true, noProject: true, workspace: '' }),
  });
  state.loaded.set(s.id, s);
  state.current = s;
  state.activeProjectId = chatProject(s)?.id || null;
  state.editing = null; state.browserState = null;
  restoreDraft(s);
  state.auxTab = 'todo'; // a new chat starts on its own (empty) plan, not on the last chat's tab
  pushNavHistory(s.id);
  renderAll();
  // The app opening (anyDraft) never takes the cursor from where you already are: Find, a field of the Settings.
  const at = document.activeElement;
  if (!anyDraft || !at || at === document.body || at.closest?.('#boot')) $('#input').focus();
  closeSidebarMobile();
  preloadModel();
}
// A chat as it came from disk, made ready to draw and to run (openSession, and turns picked up from the server).
function prepareChat(s) {
  // Lists that came back as something else (a hand-edited or imported chat file) would stop the chat from being
  // drawn, and the chat open before it would stay on screen under this one's title.
  if (!Array.isArray(s.messages)) s.messages = [];
  fromTree(s); // a chat with branches (the CLI's /tree): the one shown
  for (const m of s.messages) {
    delete m.streaming; delete m.checking; delete m.review; // (old answer-check results)
    if (m.attachments != null && !Array.isArray(m.attachments)) m.attachments = typeof m.attachments === 'object' && m.attachments.kind ? [m.attachments] : [];
    if (m.toolCalls != null && !Array.isArray(m.toolCalls)) m.toolCalls = [];
  }
  for (const k of ['todos', 'artifacts', 'fileChanges', 'subagentLogs', 'allowedTools']) if (!Array.isArray(s[k])) s[k] = [];
  s.mode ||= 'agent'; s.checkoutMode ||= 'local';
  // No project works in the shared Comedy Harness folder again (2026-12-10): a chat from when it meant no folder at
  // all moves there.
  if (s.noFolder && noProjectDir()) { delete s.noFolder; s.noProject = true; s.workspace = noProjectDir(); }
  settleStale(s);
  return s;
}
async function openSession(id) {
  clearGhost();
  let s = state.loaded.get(id);
  if (!s) {
    try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); }
    catch (e) { toast(`Couldn’t open chat: ${e.message}`, true); return; }
    if (state.loaded.has(id)) s = state.loaded.get(id); // (loaded meanwhile: a turn picked up from the server)
    else prepareChat(s);
    // Saved while a turn was running (turnState, set by runTurn): the app closed or crashed in the middle of it. The
    // chat says so at its end, once, instead of looking finished.
    // (Unless the server still holds the turn: another window drives it, or it waits there to be picked up.)
    const held = s.turnState === 'running' && !state.running.has(id) ? await runtimeStatus(id) : null;
    if (held && ['running', 'detached', 'stopping'].includes(held.state)) { if (held.runner !== RUNNER) setTimeout(adoptTurns, 0); }
    else if (s.turnState === 'running' && !state.running.has(id)) {
      s.turnState = 'interrupted';
      if (s.messages.at(-1)?.kind !== 'interrupted') s.messages.push({ id: uid(), role: 'event', kind: 'interrupted', content: 'This reply stopped when Comedy Harness closed. Send “continue” to let it go on.', ts: Date.now() });
    }
    state.loaded.set(id, s);
  }
  const switching = state.current?.id !== s.id;
  if (switching) stashDraft();
  state.current = s;
  state.editing = null; state.browserState = null;
  if (switching) restoreDraft(s);
  pushNavHistory(s.id);
  const proj = chatProject(s);
  state.activeProjectId = proj?.id || null;
  if (proj) state.expandedProjects.add(proj.id);
  renderAll();
  if (s.messages.length && isUnnamed(s.title) && !isRunning(s.id)) touch(s, true, true); // (from before chats were named without a model)
  closeSidebarMobile();
  // Queued here, but you were in another chat when the reply finished (or the app closed first): the first waits in
  // the box when it is empty, the rest stay queued above it.
  const later = state.queuedLater?.get(s.id);
  if (later?.length) {
    state.queuedLater.delete(s.id);
    const box = $('#input');
    if (!box.value.trim()) { box.value = later.shift(); toast('Your queued message is in the box: press Enter to send it.'); }
    if (later.length) (state.queued ||= new Map()).set(s.id, [...later, ...(state.queued.get(s.id) || [])]);
    queueChanged(s.id);
  }
  preloadModel();
  api(`/api/browser?sessionId=${encodeURIComponent(s.id)}`).then((st) => {
    if (state.current?.id === s.id && st?.url) { state.browserState = st; renderAuxPane(); }
  }).catch(() => {});
}

// ---- drafts: what you type, attach, quote and queue in a conversation stays in that conversation, and on disk
// (server.js /api/drafts, lib/drafts.js), so it survives closing the app, a crash, a restart or the computer
// shutting down, like Claude's and T3 Code's message boxes. Switching chats puts each chat's own back in the box.
// The text also goes to this browser's storage right away, so a crash between two saves loses nothing typed. A chat
// that was never sent (a new one) keeps its folder, model and mode with its draft: the next new chat in the same
// folder, and the app's next start, open it again as it was.
const DRAFTS_KEY = 'comedy-drafts';
const draftSent = new Map(); // chat id -> the attachments last written to disk (they are big: sent only when changed)
const attSig = (atts) => (atts || []).map((a) => `${a.id}:${a.loading ? 1 : 0}:${a.vision ? 1 : 0}:${a.frames?.length || 0}`).join(',');
const draftEmpty = (d) => !d || (!String(d.text || '').trim() && !d.attachments?.length && !d.quotes?.length && !d.queued?.length);
async function loadDrafts() {
  let saved = [];
  try { saved = (await api('/api/drafts')).drafts || []; } catch { /* server too old or down: this browser's copy below */ }
  for (const d of saved) {
    if (!d?.id) continue;
    state.drafts.set(d.id, { text: d.text || '', attachments: d.attachments || [], quotes: d.quotes || [], queued: d.queued || [], at: d.at || 0, chat: d.chat || null });
    draftSent.set(d.id, attSig(d.attachments));
  }
  try {
    const local = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}');
    for (const [id, v] of Object.entries(local)) {
      const text = typeof v === 'string' ? v : v?.text; const at = typeof v === 'string' ? 0 : Number(v?.at) || 0;
      if (typeof text !== 'string') continue;
      const d = state.drafts.get(id);
      if (!d) { if (text.trim()) state.drafts.set(id, { text, attachments: [], quotes: [], queued: [], at }); } // (older builds kept only the text here)
      else if (at > (d.at || 0)) { d.text = text; d.at = at; } // typed after the last save reached the disk
    }
  } catch { /* no storage here */ }
  // Messages that were queued when the app closed: they wait for you in their chat (nothing runs after a start).
  for (const [id, d] of state.drafts) if (d.queued?.length) (state.queuedLater ||= new Map()).set(id, [...d.queued]);
}
function writeLocalDrafts() {
  try {
    const out = {};
    for (const [id, d] of [...state.drafts].slice(-100)) if (String(d.text || '').trim()) out[id] = { text: d.text.slice(0, 20000), at: d.at || 0 };
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(out));
  } catch { /* storage full or blocked */ }
}
let draftsTimer = null;
const draftDirty = new Set();
function saveDrafts(id) {
  if (id) draftDirty.add(id);
  if (!draftsTimer) draftsTimer = setTimeout(() => flushDrafts(), 400);
}
// Writes the changed drafts now (the window hiding or closing calls it through flushSaves).
function flushDrafts({ keepalive = false } = {}) {
  clearTimeout(draftsTimer); draftsTimer = null;
  writeLocalDrafts();
  const ids = [...draftDirty]; draftDirty.clear();
  return Promise.all(ids.map((id) => {
    const d = state.drafts.get(id);
    const url = `/api/drafts/${encodeURIComponent(id)}`;
    if (draftEmpty(d)) { draftSent.delete(id); return api(url, { method: 'DELETE', keepalive }).catch(() => {}); }
    const sig = attSig(d.attachments);
    const body = { text: d.text || '', quotes: d.quotes || [], queued: d.queued || [], at: d.at || Date.now(), chat: d.chat || null };
    if (sig !== draftSent.get(id)) body.attachments = (d.attachments || []).filter((a) => !a.loading).map(({ loading, progress, ...a }) => a);
    const json = JSON.stringify(body);
    return api(url, { method: 'PUT', body: json, keepalive: keepalive && json.length < 60000 })
      .then((r) => { if (body.attachments) draftSent.set(id, sig); if (r?.dropped) toast(T('Your attachments are too big to keep if the app closes; the text is kept.'), true); })
      .catch(() => { draftDirty.add(id); }); // tried again with the next save
  }));
}
// A chat not sent yet keeps how it was set up, so it can be opened again after a restart.
const chatSetup = (s) => (s.messages.length ? null : { workspace: s.workspace || '', noFolder: !!s.noFolder, noProject: !!s.noProject, model: s.model || null, mode: s.mode || 'agent' });
// Remembers what is in the box for the current chat (call it whenever the text, the attachments or the quotes change).
function keepDraft() {
  const s = state.current;
  if (!s || state.editing) return; // the text of an old message being edited is not a draft
  putDraftOf(s, { text: $('#input').value, attachments: state.attachments, quotes: state.quotes });
}
function putDraftOf(s, { text, attachments, quotes }) {
  const queued = [...(state.queuedLater?.get(s.id) || []), ...(state.queued?.get(s.id) || [])];
  const had = state.drafts.has(s.id);
  const d = { text: text || '', attachments: attachments || [], quotes: quotes || [], queued, at: Date.now(), chat: chatSetup(s) };
  if (draftEmpty(d)) state.drafts.delete(s.id); else state.drafts.set(s.id, d);
  saveDrafts(s.id);
  if (had !== state.drafts.has(s.id)) renderSidebar(); // its Draft tag
}
// The queue of a chat changed (queued, sent, edited, removed): kept with its draft, and shown above the box.
function queueChanged(id) {
  const s = state.loaded.get(id) || (state.current?.id === id ? state.current : null);
  if (!s) return;
  const d = state.drafts.get(id);
  if (state.current?.id === id && !state.editing) keepDraft();
  else putDraftOf(s, { text: d?.text || '', attachments: d?.attachments || [], quotes: d?.quotes || [] });
  if (state.current?.id === id) renderQueue();
}
const stashDraft = keepDraft; // before leaving a chat
function restoreDraft(s) {
  const d = state.drafts.get(s.id);
  state.attachments = d?.attachments || [];
  state.quotes = d?.quotes || [];
  $('#input').value = d?.text || '';
  renderAttachments(); renderQuotes(); renderQueue();
}
// The chat was sent or deleted: what is left of its box (queued messages stay) is kept.
function dropDraft(id) {
  const d = state.drafts.get(id);
  if (!d) return;
  const queued = [...(state.queuedLater?.get(id) || []), ...(state.queued?.get(id) || [])];
  if (queued.length && state.loaded.has(id)) state.drafts.set(id, { text: '', attachments: [], quotes: [], queued, at: Date.now(), chat: null });
  else state.drafts.delete(id);
  saveDrafts(id); flushDrafts(); // at once: a sent message must not come back in the box after a crash
  renderSidebar();
}
const hasDraft = (id) => !draftEmpty(state.drafts.get(id));
// "Draft" in the sidebar: a chat with unsent text, files, quotes or queued messages in its box (not the open one).
const draftTag = (id) => (id !== state.current?.id && hasDraft(id) ? `<span class="s-draft">${esc(T('Draft'))}</span>` : '');
// A new chat in the same folder takes back the newest draft of a chat that was never sent (one you left, or the one
// open when the app closed), instead of starting empty.
function orphanDraft(ws, noFolder) {
  const key = (x) => String(x || '').replace(/[\\/]+$/, '').toLowerCase();
  let best = null;
  for (const [id, d] of state.drafts) {
    if (!d.chat || draftEmpty(d) || state.sessions.some((x) => x.id === id) || state.loaded.get(id)?.messages?.length) continue;
    const dNone = !!d.chat.noFolder && !noProjectDir(); const dWs = d.chat.noFolder ? noProjectDir() : d.chat.workspace; // (an old no-folder draft belongs to the shared folder now)
    if (ws !== undefined && (dNone !== !!noFolder || (!noFolder && key(dWs) !== key(ws)))) continue;
    if (!best || (d.at || 0) > (best.d.at || 0)) best = { id, d };
  }
  return best;
}

// ---- quotes ("Ask About This", public/messagebox.js): select text in a message and press the button that comes up,
// or press Quote under a message. The quote waits above the box as a chip, goes with your next message (shown above
// it, like a reply: click it to see where it came from), and the AI reads it right before your words.
function renderQuotes() {
  const box = $('#quotes'); if (!box) return;
  box.innerHTML = (state.quotes || []).map((q, i) => `<div class="quote-chip">${ic('reply')}<span class="qc-text notranslate" title="${esc(q.text)}" data-keep="title">${esc(quoteLabel(q))}</span><button class="icon-btn" data-quote-x="${i}" title="Remove">${ic('x')}</button></div>`).join('');
}
function addQuote(q) {
  if (!state.current || !String(q?.text || '').trim()) return;
  state.quotes = [...(state.quotes || []).filter((x) => x.text !== q.text), q].slice(-MAX_QUOTES);
  renderQuotes(); keepDraft();
  const input = $('#input'); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
}
// The plain text of a whole message, for Quote under it.
const messageQuoteText = (m) => (m.role === 'user' ? userWords(m) : String(m.content || '')).trim();
// The button over a selection: only for text inside one message's words (your bubble or an answer's text).
const selBtn = { el: null, q: null };
function hideSelQuote() { selBtn.el?.remove(); selBtn.el = null; selBtn.q = null; }
function selectionQuote() {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  const host = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest?.('.msg.user .bubble, .msg.assistant .md.body');
  const a = host(r.startContainer); const b = host(r.endContainer);
  if (!a || a !== b) return null;
  const msgEl = a.closest('.msg'); const id = msgEl?.id?.replace(/^m-/, '');
  const text = cleanQuote(sel.toString());
  if (!id || !text) return null;
  return { q: { text, msg: id, role: msgEl.classList.contains('user') ? 'user' : 'assistant' }, rect: r.getBoundingClientRect() };
}
function showSelQuote() {
  const got = selectionQuote();
  if (!got) { hideSelQuote(); return; }
  if (!selBtn.el) {
    selBtn.el = document.createElement('button');
    selBtn.el.type = 'button'; selBtn.el.className = 'sel-quote';
    selBtn.el.innerHTML = `${ic('reply')}<span>${esc(T('Ask About This'))}</span>`;
    selBtn.el.addEventListener('mousedown', (e) => e.preventDefault()); // the selection stays while the button is pressed
    selBtn.el.addEventListener('click', () => { const q = selBtn.q; hideSelQuote(); getSelection()?.removeAllRanges(); addQuote(q); });
    document.body.append(selBtn.el);
  }
  selBtn.q = got.q;
  const w = selBtn.el.offsetWidth || 140; const h = selBtn.el.offsetHeight || 34;
  const x = Math.max(8, Math.min(innerWidth - w - 8, got.rect.left));
  const below = got.rect.bottom + 8 + h < innerHeight - 8;
  selBtn.el.style.left = `${Math.round(x)}px`;
  selBtn.el.style.top = `${Math.round(below ? got.rect.bottom + 8 : Math.max(8, got.rect.top - h - 8))}px`;
}
let selTimer = 0;
document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(() => { if (!document.querySelector('#messages')?.matches(':active')) showSelQuote(); }, 120); });
document.addEventListener('mouseup', (e) => { if (!e.target.closest?.('.sel-quote')) setTimeout(showSelQuote, 0); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selBtn.el) hideSelQuote(); });
// A quote above a sent message: back to where it came from, the quoted words lit for a moment.
function goToQuote(msgId, i) {
  const m = state.current?.messages.find((x) => x.id === msgId); const q = m?.quotes?.[i]; if (!q) return;
  const el = q.msg && document.getElementById(`m-${q.msg}`);
  if (!el) { toast(T('That message isn’t in this chat any more.')); return; }
  follow.on = false;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const range = !q.whole && findTextRange(el.querySelector('.bubble, .md.body') || el, q.text);
  if (range && window.CSS?.highlights) {
    CSS.highlights.set('quote-flash', new Highlight(range));
    setTimeout(() => CSS.highlights.delete('quote-flash'), 2200);
  } else { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); }
}
// The first place inside root where text (whitespace ignored) shows, as a Range, or null.
function findTextRange(root, text) {
  const want = String(text || '').replace(/\s+/g, '').replace(/…$/, '');
  if (!root || !want) return null;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; let flat = ''; const at = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const v = n.nodeValue; nodes.push(n);
    for (let k = 0; k < v.length; k++) if (!/\s/.test(v[k])) { flat += v[k]; at.push([nodes.length - 1, k]); }
  }
  const i = flat.indexOf(want.slice(0, 400));
  if (i < 0) return null;
  const [sn, so] = at[i]; const [en, eo] = at[Math.min(at.length - 1, i + Math.min(want.length, 400) - 1)];
  const r = document.createRange(); r.setStart(nodes[sn], so); r.setEnd(nodes[en], eo + 1);
  return r;
}

// ---- the queue (public/messagebox.js queueRowsHtml): what you typed while the AI works, above the box.
function renderQueue() {
  const box = $('#queue-list'); if (!box) return;
  const s = state.current;
  const list = s ? state.queued?.get(s.id) || [] : [];
  const sent = goingIn(s).map((x) => x.text); // on their way to the running job, not read yet
  box.classList.toggle('hidden', !list.length && !sent.length);
  if (!list.length && !sent.length) { box.innerHTML = ''; return; }
  const running = isRunning(s.id);
  box.innerHTML = (sent.length ? `<div class="q-head">${esc(T('Sent: the AI reads it after the step it is on'))}</div>${queueRowsHtml(sent, { sent: true, esc, ic, T })}` : '')
    + (list.length ? `<div class="q-head">${esc(running ? T('Queued: sends when this reply is done') : T('Queued: not sent yet'))}</div>${queueRowsHtml(list, { running, esc, ic, T })}` : '');
}
// What you sent while the AI works and it has not read yet (run.steer, public/steering.js), the context left out.
const goingIn = (s) => (s && state.running.get(s.id)?.steer || []).filter((x) => x.kind !== 'inject');
// Taken back before it was read: out of the turn, and off the server's copy (a window that picks the turn up reads that).
function takeBackSent(s, item) {
  const run = state.running.get(s.id); if (!run?.steer?.includes(item)) return false;
  run.steer = run.steer.filter((x) => x !== item);
  if (run.durable) inboxTake(s.id).then(() => { for (const x of run.steer || []) inboxAdd(s.id, x); });
  return true;
}
function sentAction(act, i) {
  const s = state.current; const item = goingIn(s)[i]; if (!item || !takeBackSent(s, item)) return;
  if (act === 'edit') {
    const input = $('#input');
    input.value = input.value.trim() ? `${input.value.replace(/\s+$/, '')}\n\n${item.text}` : item.text;
    autosize(); input.focus(); keepDraft();
  } else if (act === 'wait') (state.queued ||= new Map()).set(s.id, [...(state.queued.get(s.id) || []), item.text]);
  updateComposer(); queueChanged(s.id);
}
function queueAction(act, i) {
  const s = state.current; if (!s) return;
  const list = state.queued?.get(s.id) || [];
  const text = list[i]; if (text == null) return;
  list.splice(i, 1);
  if (!list.length) state.queued.delete(s.id);
  if (act === 'edit') {
    const input = $('#input');
    input.value = input.value.trim() ? `${input.value.replace(/\s+$/, '')}\n\n${text}` : text;
    autosize(); updateComposer(); input.focus();
  } else if (act === 'send') {
    const run = state.running.get(s.id);
    if (run) { (run.steer ||= []).push({ kind: 'steer', text }); if (isAsleep(s.id)) wake(api, s.id, 'message'); if (run.durable) inboxAdd(s.id, { kind: 'steer', text }); toast('Steering: the AI reads it at its next step.'); updateComposer(); }
    else setTimeout(() => sendQueued(s, text), 0);
  }
  queueChanged(s.id);
}

const saveTimers = new Map();
// keepTime: a settings-only change (model, mode, pin, rename…) saves the chat without moving it to the top.
// A chat without a name gets one from what is in it (public/chattitle.js). s.autoNamed is the name the app gave: the
// model's, or a chess opponent's, may still take its place, and one you wrote never changes.
const unnamed = (s) => ['New Chat', 'New Conversation', 'New chat'].includes(s.title) || (!!s.autoNamed && s.title === s.autoNamed);
function nameChat(s) {
  if (!state.settings.autoTitle || s.subagent || !unnamed(s)) return;
  const name = titleFromMessages(s.messages, T);
  if (!name || name === s.title) return;
  s.title = name; s.autoNamed = name; if (state.current?.id === s.id) renderHeader();
}
function touch(s, immediate = false, keepTime = false) {
  if (!keepTime || !s.updated) s.updated = Date.now();
  if (!s.messages.length || s.gone) { renderSidebar(); return; } // don't persist empty chats, or one that was just deleted
  nameChat(s);
  const summary = { id: s.id, title: s.title, created: s.created, updated: s.updated, pinned: !!s.pinned, model: s.model, mode: s.mode, workspace: s.workspace, noProject: !!s.noProject, noFolder: !!s.noFolder, workspaceExists: true, messageCount: s.messages.filter((m) => m.role !== 'tool').length };
  const i = state.sessions.findIndex((x) => x.id === s.id);
  // "(missing)" belongs to the folder it was found for: a chat moved to another folder (or to No project) drops it, and
  // the save below says whether the new folder exists.
  const was = state.sessions[i];
  const sameFolder = was && (was.workspace || '') === (s.workspace || '') && !!was.noFolder === !!s.noFolder;
  if (i >= 0) state.sessions[i] = { ...was, ...summary, workspaceExists: sameFolder ? was.workspaceExists : true }; else state.sessions.unshift(summary);
  if (was && !sameFolder && state.current?.id === s.id) renderHeader();
  renderSidebar();
  if (immediate) return saveNow(s);
  clearTimeout(saveTimers.get(s.id));
  pendingSave.set(s.id, s);
  saveTimers.set(s.id, setTimeout(() => saveNow(s), 500));
}
// Saves go out one after another per chat, so an older copy can never overwrite a newer one.
const pendingSave = new Map(); const saveChain = new Map();
function saveNow(s) {
  clearTimeout(saveTimers.get(s.id)); saveTimers.delete(s.id); pendingSave.delete(s.id);
  if (!s.messages?.length || s.subagent || s.gone) return Promise.resolve(); // (gone: it is in Recently deleted)
  const { treeRest, ...saved } = s;
  const body = JSON.stringify({ ...saved, ...toTree(s, s.messages.map(({ streaming, checking, ...m }) => m)) });
  const p = (saveChain.get(s.id) || Promise.resolve())
    .then(() => api(`/api/sessions/${encodeURIComponent(s.id)}`, { method: 'PUT', body, keepalive: body.length < 60000 }))
    .then((r) => { // the saved folder deleted or back: "(missing)" follows it
      const sum = state.sessions.find((x) => x.id === s.id);
      if (!sum || typeof r?.workspaceExists !== 'boolean' || (r.workspace || '') !== (sum.workspace || '') || sum.workspaceExists === r.workspaceExists) return;
      sum.workspaceExists = r.workspaceExists;
      if (state.current?.id === s.id) renderHeader();
    })
    .catch((e) => toast(`Save failed: ${e.message}`, true));
  saveChain.set(s.id, p);
  return p;
}
// Writes every unsaved chat (including replies still streaming). Called when the window hides or closes.
function flushSaves() {
  const chats = new Set([...pendingSave.values(), ...[...state.running.keys()].map((id) => state.loaded.get(id)).filter(Boolean)]);
  keepDraft(); // what is in the box right now, too (lib/drafts.js)
  return Promise.all([...[...chats].map(saveNow), flushDrafts({ keepalive: true })]);
}
window.__flushSaves = flushSaves; // the desktop shell calls this before the window closes
addEventListener('pagehide', () => {
  flushSaves();
  runtimeDetach(); // this window's turns go on on the server; the next window (or this one, reloaded) picks them up
  rememberChat(state.current?.id || '');
  // The replies this window was writing stop with it (the agent runs in the page): off the running list now, so no
  // other window shows them as "Running in another window" for the next 90 seconds (lib/runningjobs.js).
  for (const id of state.running.keys()) fetch('/api/running', { method: 'POST', keepalive: true, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ id, end: true }) }).catch(() => {});
});
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

// Deleting a chat puts it in "Recently Deleted" for 30 days (lib/trash.js). Nothing is asked, as it can come back: the bar
// at the bottom has Undo. A reply still being written is stopped first, and what it wrote so far is saved with the chat.
async function deleteSession(id) {
  const s = state.sessions.find((x) => x.id === id) || state.loaded.get(id);
  if (isRunning(id) && !(await confirmDialog(T('Delete this chat?'), T('The AI is still working in it. Deleting the chat stops it.'), T('Delete')))) return;
  const { gone, error } = await trashChats([id]);
  if (!gone.size) { toast(error || T('It didn’t work.'), true); return; }
  undoToast(T('“{0}” is in Recently Deleted', shownTitle(s?.title).slice(0, 60)), () => restoreChats([id], true));
}
async function trashChats(ids) {
  for (const id of ids) {
    stopRun(id); for (let i = 0; i < 40 && isRunning(id); i++) await new Promise((r) => setTimeout(r, 75));
    const live = state.loaded.get(id);
    if (live?.messages?.length) { await runHooksFor(live, 'SessionEnd', { reason: 'deleted' }); await saveNow(live); live.gone = true; } // gone: nothing saves it again
  }
  const r = await trashCall(trashCtx(), 'put', ids); if (r.error) { for (const id of ids) delete state.loaded.get(id)?.gone; return { gone: new Set(), error: r.error }; }
  // (one the server never had, an empty new chat, just leaves the list)
  const gone = new Set((r.results || []).filter((x) => x.ok || x.error === 'not found').map((x) => x.id)); const wasCurrent = gone.has(state.current?.id);
  for (const x of r.results || []) if (!gone.has(x.id)) delete state.loaded.get(x.id)?.gone;
  if (wasCurrent) { $('#input').value = ''; state.attachments = []; state.quotes = []; } // its draft goes with it
  for (const id of gone) { state.loaded.delete(id); state.queued?.delete(id); state.queuedLater?.delete(id); dropDraft(id); }
  state.sessions = state.sessions.filter((x) => !gone.has(x.id)); if (state.searchResults) state.searchResults = state.searchResults.filter((x) => !gone.has(x.id));
  state.trashCount = (state.trashCount || 0) + (r.results || []).filter((x) => x.ok).length;
  if (wasCurrent) { const next = state.sessions[0]; if (next) await openSession(next.id); else newChat(); }
  renderSidebar();
  return { gone, error: (r.results || []).find((x) => !gone.has(x.id))?.error || '' };
}
async function restoreChats(ids, show = false) {
  const r = await trashCall(trashCtx(), 'restore', ids); const back = (r.results || []).filter((x) => x.ok).map((x) => x.chat);
  const bad = r.error || (r.results || []).find((x) => !x.ok)?.error; if (bad) toast(bad, true);
  chatsRestored(back); if (show && back.length === 1) await openSession(back[0].id);
}
function chatsRestored(chats) {
  if (!chats.length) return;
  const ids = new Set(chats.map((c) => c.id)); state.sessions = [...state.sessions.filter((x) => !ids.has(x.id)), ...chats].sort((a, b) => b.updated - a.updated);
  state.trashCount = Math.max(0, (state.trashCount || 0) - chats.length); renderSidebar();
}
const trashCtx = () => ({ api, esc, ic, T, many, openModal, closeModal, confirmDialog, toast, agoText, shownTitle, restored: (chats) => chatsRestored(chats), changed: (n) => { if (state.trashCount !== n) { state.trashCount = n; renderSidebar(); } } });
const countTrash = () => api('/api/trash').then((r) => trashCtx().changed((r.chats || []).length)).catch(() => {});

// Tags and archive (server.js /api/sessions/tag, /archive, /bulk). The chat list and an open chat get the same
// fields, so the chat's next save keeps them.
function patchChatMeta(id, patch) {
  const sum = state.sessions.find((x) => x.id === id); if (sum) Object.assign(sum, patch);
  const live = state.loaded.get(id); if (live && live !== sum) Object.assign(live, patch);
}
async function setArchived(ids, archived) {
  const r = ids.length === 1
    ? await api('/api/sessions/archive', { method: 'POST', body: JSON.stringify({ id: ids[0], archived }) }).catch((e) => ({ error: e.message }))
    : await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids, action: archived ? 'archive' : 'unarchive' }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return false; }
  for (const id of ids) patchChatMeta(id, { archived });
  renderSidebar();
  toast(ids.length === 1 ? T(archived ? 'Archived' : 'Unarchived') : T(archived ? 'Archived {0} chats' : 'Unarchived {0} chats', ids.length));
  return true;
}
const parseTags = (v) => String(v || '').split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
async function editTags(id) {
  const cur = state.sessions.find((x) => x.id === id)?.tags || [];
  const v = await formDialog(T('Tags'), [{ key: 'tags', label: T('Tags, separated by commas'), value: cur.join(', '), placeholder: 'work, bug, idea' }], T('Save'));
  if (!v) return;
  const r = await api('/api/sessions/tag', { method: 'POST', body: JSON.stringify({ id, tags: parseTags(v.tags) }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return; }
  patchChatMeta(id, { tags: r.tags || [] }); renderSidebar();
}
// Takes one tag off these chats, or every tag (tag ''). With Undo: what each chat had.
async function removeTags(ids, tag = '') {
  const before = ids.map((id) => [id, [...(state.sessions.find((x) => x.id === id)?.tags || [])]]).filter(([, t]) => t.length);
  const r = await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids: before.map(([id]) => id), action: 'untag', ...(tag ? { tag } : {}) }) }).catch((e) => ({ error: e.message, results: [] }));
  if (r.error) { toast(r.error, true); return false; }
  for (const x of r.results || []) if (x.ok) patchChatMeta(x.id, { tags: x.tags || [] });
  renderSidebar();
  undoToast(tag ? T('Removed #{0}', tag) : T('Removed all tags'), async () => {
    for (const [id, tags] of before) { const b = await api('/api/sessions/tag', { method: 'POST', body: JSON.stringify({ id, tags }) }).catch(() => null); if (b?.tags) patchChatMeta(id, { tags: b.tags }); }
    renderSidebar();
  });
  return true;
}
// Fork from the list: the whole chat, read from disk when it isn't open.
async function forkById(id) {
  let s = state.loaded.get(id);
  if (!s) { const r = await api(`/api/sessions/${encodeURIComponent(id)}`).catch((e) => ({ error: e.message })); if (r.error) { toast(r.error, true); return; } s = prepareChat(r); }
  forkChat(s);
}
// The tools over a list of chats to tick: a filter by title or #tag, Select all (of the ones the filter shows), Select none,
// and how many are ticked. One per row: .cp-row with data-text and a checkbox.
const pickRow = (s, on = false) => `<label class="check cp-row" data-text="${esc(fold(`${shownTitle(s.title)} ${(s.tags || []).map((t) => `#${t}`).join(' ')}`))}"><input type="checkbox" value="${esc(s.id)}" ${on ? 'checked' : ''}> <span><span class="notranslate">${esc(shownTitle(s.title))}</span>${s.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${(s.tags || []).map((t) => `<span class="s-tag notranslate">#${esc(t)}</span>`).join('')}</span></label>`;
const pickTools = () => `<div class="field cp-tools"><input type="text" id="cp-filter" placeholder="${esc(T('Filter by Title or #tag'))}" aria-label="${esc(T('Filter by Title or #tag'))}"><button type="button" class="btn small" data-cp="all">${esc(T('Select All'))}</button><button type="button" class="btn small" data-cp="none">${esc(T('Select None'))}</button></div>`;
function wirePicker(el, onCount) {
  const rows = $$('.cp-row', el); const boxes = rows.map((r) => r.querySelector('input')); const ids = () => boxes.filter((c) => c.checked).map((c) => c.value);
  const count = () => { const n = ids().length; $('#cp-count', el).textContent = n ? T('{0} selected', num(n)) : ''; el.querySelector('[data-cp=none]').disabled = !n; onCount?.(n); };
  for (const c of boxes) c.onchange = count;
  $('#cp-filter', el).oninput = (e) => { const words = fold(e.target.value).split(/\s+/).filter(Boolean); rows.forEach((r) => { r.hidden = !words.every((w) => r.dataset.text.includes(w)); }); };
  el.querySelector('[data-cp=all]').onclick = () => { rows.forEach((r, i) => { if (!r.hidden) boxes[i].checked = true; }); count(); };
  el.querySelector('[data-cp=none]').onclick = () => { for (const c of boxes) c.checked = false; count(); };
  count(); return ids;
}
// Several chats at once: archive, tag, export or delete them.
function openChatPicker(preselect = []) {
  const picked = new Set(preselect);
  const rows = [...state.sessions].sort((a, b) => b.updated - a.updated).map((s) => pickRow(s, picked.has(s.id))).join('');
  openModal(`<h2>${esc(T('Select Chats'))}</h2>
    ${pickTools()}
    <div class="cp-list">${rows || `<p class="empty-note">${esc(T('No chats yet'))}</p>`}</div>
    <div class="modal-actions cp-actions"><span class="muted" id="cp-count"></span><div class="spacer"></div>
      <button class="btn" data-b="archive">${esc(T('Archive Selected'))}</button><button class="btn" data-b="unarchive">${esc(T('Unarchive Selected'))}</button><button class="btn" data-b="tag">${esc(T('Tag Selected…'))}</button><button class="btn" data-b="untag">${esc(T('Remove Tag…'))}</button><button class="btn" data-b="export">${esc(T('Export Selected'))}</button><button class="btn danger" data-b="delete">${esc(T('Delete Selected'))}</button><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    const ids = wirePicker(el, (n) => el.querySelectorAll('[data-b]').forEach((b) => { b.disabled = !n; }));
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('[data-b]').forEach((b) => b.onclick = async () => {
      const list = ids(); if (!list.length) return;
      const act = b.dataset.b;
      if (act === 'archive' || act === 'unarchive') { if (await setArchived(list, act === 'archive')) openChatPicker(list); return; }
      if (act === 'export') { await exportSessions(list, false); return; }
      if (act === 'tag') {
        const v = await formDialog(T('Tag Selected Chats'), [{ key: 'tag', label: T('Tag'), required: true, placeholder: 'work' }], T('Add'));
        if (v && parseTags(v.tag)[0]) {
          const r = await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids: list, action: 'tag', tag: parseTags(v.tag)[0] }) }).catch((e) => ({ error: e.message, results: [] }));
          if (r.error) toast(r.error, true);
          for (const x of r.results || []) if (x.ok) patchChatMeta(x.id, { tags: x.tags || [] });
          renderSidebar();
        }
        openChatPicker(list); return;
      }
      if (act === 'untag') {
        const tags = [...new Set(list.flatMap((id) => state.sessions.find((x) => x.id === id)?.tags || []))].sort((a, b) => a.localeCompare(b));
        if (!tags.length) { toast(T('None of these chats has a tag')); return; }
        const v = await formDialog(T('Remove Tag'), [{ key: 'tag', label: T('Tag'), type: 'select', options: [...tags.map((t) => [t, `#${t}`]), ...(tags.length > 1 ? [['', T('Every Tag')]] : [])] }], T('Remove'));
        if (v) await removeTags(list, v.tag);
        openChatPicker(list); return;
      }
      if (act === 'delete') {
        if (!(await confirmDialog(many(list.length, 'Delete 1 chat?', 'Delete {0} chats?'), T('They wait in Recently Deleted for 30 days, where you can bring them back.'), T('Delete')))) { openChatPicker(list); return; }
        closeModal(); const { gone, error } = await trashChats(list); if (error) toast(error, true); if (!gone.size) return;
        undoToast(many(gone.size, 'Deleted 1 chat', 'Deleted {0} chats'), () => restoreChats([...gone]));
      }
    });
  });
}
async function renameSession(id) {
  const s = state.loaded.get(id) || fromTree(await api(`/api/sessions/${encodeURIComponent(id)}`));
  state.loaded.set(id, s);
  const name = await promptDialog('Rename Chat', s.title, 'Rename');
  if (name == null || !name.trim()) return;
  s.title = name.trim().slice(0, 120);
  touch(s, true, true);
  if (state.current?.id === id) renderHeader();
}

async function togglePin(id) {
  const s = state.loaded.get(id) || fromTree(await api(`/api/sessions/${encodeURIComponent(id)}`));
  state.loaded.set(id, s);
  s.pinned = !s.pinned;
  touch(s, true, true);
}

// ------------------------------------------------------------------ rendering: sidebar & header
const ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
// The one pin, wherever something can be pinned (chats, models, environments): filled and in the accent colour when it is.
const pinIcon = (on = true) => ic(on ? 'pin-fill' : 'pin', on ? 'pin' : '');
// Clock times in the app's language (the system's format in English).
const timeLocale = () => (uiLang() === 'en' ? [] : htmlLang());
function rel(ts) {
  const [n, unit] = ageOf(ts); // weeks, then calendar months, then years (public/age.js)
  if (n < 1) return T('now');
  return shortTime(n, unit) || `${n}${SHORT_UNIT[unit]}`; // "5m", or the app's language's short form ("5 mnt", "5分")
}
// 678, 2.1k, 12k: tokens in short, in the app's language.
const shortK = (n) => (n >= 9950 ? `${num(Math.round(n / 1000))}k` : n >= 1000 ? `${dec(n / 1000)}k` : num(Math.max(0, Math.round(n))));
// What a chat used, in the app's language (the terminal has usageLine, public/context.js).
function usageWords(u) {
  if (!u?.calls) return T('nothing used yet');
  const digits = u.cost < 0.01 ? 4 : 2;
  return [`${T('{0} in', shortK(u.prompt || 0))}${u.cached ? ` (${T('{0} from the cache', shortK(u.cached))})` : ''}`, T('{0} out', shortK(u.completion || 0)), many(u.calls, '1 model call', '{0} model calls'),
    ...(typeof u.cost === 'number' ? [`$${num(u.cost, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`] : [])].join(' · ');
}
// How long ago a reply came, in words, beside Retry ("just now", "5 minutes ago", "yesterday"). Kept current by a
// timer below (every 30 s, only the visible labels).
function agoText(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return T('just now');
  const [v, unit] = s < 3570 ? [Math.max(1, Math.round(s / 60)), 'minute'] : ageOf(Math.min(ts, Date.now() - 3600000));
  return ago(v, unit) || (unit === 'day' && v === 1 ? 'yesterday' : `${v} ${unit}${v === 1 ? '' : 's'} ago`); // the app's language: "5 menit yang lalu", "kemarin"
}
setInterval(() => { for (const el of document.querySelectorAll('.msg-age[data-ts]')) { const t = agoText(Number(el.dataset.ts)); if (el.textContent !== t) el.textContent = t; } }, 30000);
const wsName = (ws) => (!ws || ws === state.info.home ? 'Home' : ws.split(/[\\/]/).filter(Boolean).pop());

function renderPinned() {
  const el = $('#pinned-list'); if (!el) return;
  const pinned = state.sessions.filter((s) => s.pinned && !s.archived && !chatProject(s)); // project chats are pinned inside their project
  el.innerHTML = pinned.map((s) => sessionItem(s)).join('');
}

function renderProjects() {
  const el = $('#project-tree'); if (!el) return;
  const q = state.projectFilter.trim().toLowerCase();
  const projs = (state.projects || []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
  if (!projs.length) {
    el.innerHTML = `<div class="proj-empty">${q ? 'No matching projects' : 'No projects yet. Click + to add a folder.'}</div>`;
    return;
  }
  el.innerHTML = projs.map((p) => {
    const open = !!q || state.expandedProjects.has(p.id);
    const chats = state.sessions.filter((s) => chatProject(s)?.id === p.id && !s.archived).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updated - a.updated);
    const active = state.activeProjectId === p.id || chatProject(state.current)?.id === p.id;
    const children = open ? `<div class="proj-children">${chats.length
      ? chats.map((c) => `<div class="proj-chat ${state.current?.id === c.id ? 'on' : ''}" draggable="true" data-open-id="${esc(c.id)}" title="${esc(shownTitle(c.title))}" data-keep="title">${runDot(c.id)}<span class="t">${esc(shownTitle(c.title))}${c.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${draftTag(c.id)}${tagsHtml(c, 2)}</span><span class="age">${c.pinned ? pinIcon() : ''}${rel(c.updated)}</span><button class="icon-btn pc-del" data-chat-del title="Delete Chat">${ic('x')}</button></div>`).join('')
      : '<div class="proj-empty">No chats yet. Drag one here.</div>'}</div>` : '';
    return `<div class="proj-item ${active ? 'active' : ''} ${open ? 'open' : 'closed'} ${chats.length ? 'has-items' : ''}" data-proj="${esc(p.id)}">
      <div class="proj-head" draggable="true" title="${esc(p.path)} (${open ? 'Click to collapse' : 'Closed — click to expand'}. Drag to reorder.)">
        <span class="proj-ico">${ic(open ? 'folder' : 'folder-closed')}</span>
        <span class="proj-name">${esc(p.name)}</span>
        ${!open && chats.length ? `<span class="proj-closed-pill" title="${chats.length} hidden chat${chats.length === 1 ? '' : 's'}">${chats.length}</span>` : ''}
        <span class="proj-actions">
          <button class="icon-btn" data-pact="new" title="New Chat in ${esc(p.name)}">${ic('plus')}</button>
          <button class="icon-btn" data-pact="settings" title="Project Settings">${ic('sliders')}</button>
          <button class="icon-btn" data-pact="remove" title="Remove from Projects">${ic('x')}</button>
        </span>
      </div>
      ${children}
    </div>`;
  }).join('');
}

// The archive: above Recently deleted, closed. Open, its chats are right under it, newest first (a chat of a project says
// which), and nowhere else in the lists.
function renderArchive() {
  const el = $('#archive-slot'); if (!el) return;
  const list = state.sessions.filter((s) => s.archived).sort((a, b) => b.updated - a.updated);
  if (!list.length) state.showArchived = false;
  el.innerHTML = list.length ? `<button type="button" class="sb-archived" id="toggle-archived" aria-expanded="${!!state.showArchived}">${ic('box', 'inl')} ${esc(state.showArchived ? T('Hide Archived') : T('Show Archived ({0})', num(list.length)))}</button>${state.showArchived ? `<div class="arch-list">${moreList(list.map((s) => sessionItem(s, chatProject(s)?.name || '')), 8, 'archive')}</div>` : ''}` : '';
}
function renderSidebar() {
  renderArchive();
  // Recently deleted: at the top, above Pinned, so a chat deleted a moment ago comes back without scrolling past every
  // conversation (it used to be the last thing in the list).
  const trash = $('#trash-slot');
  if (trash) trash.innerHTML = state.trashCount ? `<button type="button" class="sb-archived sb-trash" id="open-trash">${ic('trash', 'inl')} ${esc(T('Recently Deleted ({0})', num(state.trashCount)))}</button>` : '';
  renderPinned();
  renderProjects();
  const list = $('#session-list');
  const byFolder = state.settings.groupBy === 'folder';
  $('#group-btn').title = byFolder ? 'Grouped by folder. Click to group by date' : 'Grouped by date. Click to group by folder';
  $('#group-btn').style.color = byFolder ? 'var(--accent)' : '';
  $('#sidebar').classList.toggle('searching', !!state.searchResults);
  if (state.searchResults) {
    const { total = state.searchResults.length } = state.searchInfo || {}; const more = total - state.searchResults.length;
    list.innerHTML = total
      ? `<div class="group-label">${esc(T('Results'))} · ${esc(many(total, '1 chat', '{0} chats'))}</div>${state.searchResults.map((r) => sessionItem(r, r.snippet, r.at)).join('')}${more > 0 ? `<button type="button" class="sb-archived" id="search-more">${esc(T('Show {0} More', num(Math.min(more, SEARCH_PAGE))))}</button>` : ''}`
      : '<p class="muted" style="padding:8px 10px">Nothing found. Not even a knock-knock joke.</p>';
    return;
  }
  const items = state.sessions.filter((s) => !chatProject(s) && (byFolder || !s.pinned) && !s.archived); // project chats live in their project, archived ones in the archive
  let h = '';
  if (byFolder) {
    const groups = new Map();
    for (const s of items) { const k = isNoProject(s) ? '' : s.workspace || state.info.home; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    for (const [ws, g] of groups) {
      g.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updated - a.updated);
      h += ws ? `<div class="group-label" title="${esc(ws)}">${ic('folder')} <span class="notranslate">${esc(wsName(ws) === 'Home' ? T('Home') : wsName(ws))}</span></div>${g.map((s) => sessionItem(s)).join('')}`
        : `<div class="group-label" title="${esc(noProjectDir())}">${ic('folder-off')} ${esc(T('No Project'))}</div>${g.map((s) => sessionItem(s)).join('')}`; // no folder: not "Home"
    }
  } else {
    for (const g of byDate(items, { T, lang: uiLang() })) h += `<div class="group-label${g.month ? ' notranslate' : ''}">${esc(g.label)}</div>${g.items.map((s) => sessionItem(s)).join('')}`;
  }
  list.innerHTML = (h || `<p class="muted" style="padding:8px 10px">${state.sessions.some((s) => chatProject(s)) ? 'Every chat is in a project. Drag one here to take it out.' : 'No chats yet'}</p>`);
}
// Chats running somewhere else right now: another window of the app, the terminal, an automation (lib/runningjobs.js,
// GET /api/running), looked at every 5 seconds while the window shows. A dot on each in the sidebar, and on the card of
// a chat a model started (forkState).
let remoteRuns = new Map(); // chat id -> its running-list entry
async function pollRunning() {
  if (document.hidden) return;
  let list;
  try { list = (await api('/api/running')).running || []; } catch { return; }
  const next = new Map(list.filter((e) => e?.id && !state.running.has(e.id)).map((e) => [e.id, e]));
  const key = (m) => [...m.keys()].sort().join(',');
  const changed = key(next) !== key(remoteRuns);
  remoteRuns = next;
  if (changed) { renderSidebar(); if (next.size) ensureForkTicker(); }
}
setInterval(pollRunning, 5000);
// A chat read from disk that runs nowhere now: whatever said "in progress" when it was saved stopped then (the app
// closed or crashed). Statuses follow: a search or page still "opening", a !command still "running", a helper still
// "running" in the Agents tab, a compaction that never finished. (Studio steps already hide themselves.)
function settleStale(s) {
  if (!s || state.running.has(s.id) || remoteRuns.has(s.id)) return;
  s.messages = s.messages.filter((m) => !(m.role === 'event' && m.kind === 'compact' && m.pending)); // nothing was folded
  for (const m of s.messages) {
    if (m.role === 'event' && m.pending) delete m.pending;
    if (m.shell?.running) { m.shell.running = false; m.shell.error = 'Stopped when Comedy Harness closed.'; }
  }
  for (const l of s.subagentLogs || []) if (l.status === 'running') { l.status = 'stopped'; l.ok = false; }
}
const remoteWhere = (r) => T(r.by === 'cli' ? 'Running in the terminal' : r.by === 'automation' ? 'Automation running' : 'Running in another window');
function runDot(id) {
  if (state.running.has(id)) return `<span class="dot" title="${esc(T('Working…'))}"></span>`;
  const r = remoteRuns.get(id);
  return r ? `<span class="dot remote" title="${esc(remoteWhere(r))}"></span>` : '';
}
// A chat's tags in a list: the first few, each a click away from every chat with it, and how many more it has.
function tagsHtml(s, most) {
  const tags = s.tags || []; const rest = tags.slice(most);
  return tags.slice(0, most).map((t) => `<button type="button" class="s-tag notranslate" data-tag="${esc(t)}" title="${esc(T('Every Chat with #{0}', t))}" data-keep="title">#${esc(t)}</button>`).join('')
    + (rest.length ? `<span class="s-tag notranslate" title="${esc(rest.map((t) => `#${t}`).join(' '))}">+${rest.length}</span>` : '');
}
function sessionItem(s, snippet, at) {
  const active = state.current?.id === s.id ? 'active' : '';
  const running = runDot(s.id);
  const actions = s.draft ? '' : `<span class="s-time">${s.pinned ? pinIcon() : ''}${rel(s.updated)}</span><span class="s-actions">
      <button class="icon-btn" data-act="pin" title="${s.pinned ? 'Unpin' : 'Pin'}">${pinIcon(!!s.pinned)}</button>
      <button class="icon-btn" data-act="rename" title="Rename">${ic('pencil')}</button>
      <button class="icon-btn" data-act="export" title="Export This Chat">${ic('download')}</button>
      <button class="icon-btn" data-act="delete" title="Delete">${ic('x')}</button></span>`;
  return `<div class="session-item ${active}" draggable="true" data-id="${esc(s.id)}"${at === undefined ? '' : ` data-at="${esc(at)}"`}>${running}<div class="s-title">${esc(shownTitle(s.title))}${s.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${draftTag(s.id)}${tagsHtml(s, 3)}${snippet ? `<span class="s-snippet">${esc(snippet)}</span>` : ''}</div>${actions}</div>`;
}
const MODES = {
  agent: { label: 'Agent', badge: 'Recommended', desc: 'Reads, writes, browses and runs commands with your policy' },
  goal: { label: 'Goal Mode', desc: 'Autonomous multi-step goal loop with verification until complete' },
  boost: { label: 'Boost Mode', desc: 'Deep planning, rigor, self-critique & high-effort execution' },
  plan: { label: 'Plan Mode', desc: 'Read-only investigation, then a plan you approve' },
  chat: { label: 'Chat Mode', desc: 'Just talk (plus web lookup if enabled). No file edits or commands' },
};
const PERMS = {
  all: { short: 'Turbo', label: 'Turbo · Auto-Run', desc: 'Runs commands & edits automatically. Still confirms downloads first.' },
  workspace: { short: 'Workspace', label: 'Workspace Write', desc: 'Reads & edits inside the working folder freely. Commands & downloads ask first.' },
  reads: { short: 'Auto-Read', label: 'Auto-Read (recommended)', desc: 'Reading, searching & browsing run freely. Writes & commands ask first.' },
  ask: { short: 'Ask', label: 'Ask Every Time', desc: 'Every tool action waits for your approval.' },
  sandbox: { short: 'Sandbox', label: 'Sandbox · Workspace Only', desc: 'Files and commands stay inside the project, and commands run without your keys. Commands & downloads ask.' },
  auto: { short: 'Auto', label: 'Auto · Safety Check', desc: 'Workspace rules, but a safety check looks at anything that would ask: safe steps run, dangerous ones are refused, unclear ones ask you. Downloads ask.' },
  dontask: { short: "Don’t Ask", label: "Don’t Ask · Never Waits", desc: 'Workspace rules, but anything that would ask is refused instead. For runs with nobody watching.' },
};
// Internet policy: 'on' (all URLs, the default) | 'allowlist' | 'off'. Old saves used 'allow' / 'ask' / 'deny'.
const normInternet = (v) => (v === 'allowlist' || v === 'off' ? v : v === 'deny' ? 'off' : 'on');
function effectivePerm(s) {
  const gp = state.settings.permissions || {};
  const proj = projectForWs(s?.workspace);
  const pp = proj?.permissions || {};
  let preset = (s?.permission && PERMS[s.permission]) ? s.permission
    : (pp.toolApproval && PERMS[pp.toolApproval]) ? pp.toolApproval
      : (PERMS[state.settings.permissionPreset] ? state.settings.permissionPreset : 'reads');
  if (preset === 'all' && extraPermsFor(s?.workspace)?.policy?.disableTurbo) preset = 'workspace'; // the managed policy turns Turbo off
  const env = chatEnvironment(s);
  const envNet = env?.internetPolicy === 'all' ? 'on' : env?.internetPolicy === 'allowlist' || env?.internetPolicy === 'off' ? env.internetPolicy : '';
  return {
    preset,
    askBeforeDownload: pp.askBeforeDownload ?? gp.askBeforeDownload ?? true,
    externalFiles: pp.externalFiles || gp.externalFiles || 'ask',
    internetAccess: normInternet(envNet || pp.internetAccess || gp.internetAccess),
    allowlistCommands: pp.allowlistCommands || gp.allowlistCommands || [],
    denylistCommands: [...(gp.denylistCommands || []), ...(pp.denylistCommands || [])],
    allowlistDomains: pp.allowlistDomains || gp.allowlistDomains || [],
    hasProjectOverride: !!proj?.permissions,
    project: proj,
  };
}
const permOf = (s) => effectivePerm(s).preset;
const CHECKOUT_MODES = {
  local: 'Local Checkout',
  worktree: 'Git Worktree',
  branch: 'Git Branch',
};

// A chat's title as it shows: the user's (or the AI's) own words as they are; only the app's own placeholder
// titles ("New Chat", "Untitled") follow Settings → Language.
const shownTitle = (t) => (!t || t === 'Untitled' ? T('Untitled') : isUnnamed(t) ? T(NEW_CHAT) : t);
function renderHeader() {
  const s = state.current;
  const title = s?.title || NEW_CHAT;
  $('#chat-title').textContent = shownTitle(title);
  document.title = `${title && !isUnnamed(title) ? `${title} · ` : ''}Comedy Harness`;
  const cmode = customMode(s);
  if (s?.mode && !MODES[s.mode] && !customModes.has(wsKey(s.workspace || ''))) loadCustomModes(s.noFolder ? '' : s.workspace).then(() => renderHeader());
  const mode = MODES[s?.mode] ? s.mode : 'agent';
  $('#mode-label').textContent = cmode ? cmode.name : MODES[mode].label;
  $('#mode-label').classList.toggle('notranslate', !!cmode);
  $('#mode-btn').dataset.mode = cmode ? 'custom' : mode;
  renderRatioChip();
  const noFolder = isNoProject(s); // No project: the shared Comedy Harness folder
  const ws = s?.noFolder ? '' : s?.workspace || state.info.home;
  const proj = s?.noProject || noFolder ? null : projectForWs(ws);
  const summary = state.sessions.find((x) => x.id === s?.id);
  const missing = !noFolder && summary && summary.workspaceExists === false;
  const chip = $('#workspace-chip');
  const wsTitle = noFolder ? T('No Project') : proj ? proj.name : wsName(ws) === 'Home' ? T('Home') : wsName(ws);
  $('#workspace-label').textContent = missing ? T('{0} (missing)', wsTitle) : wsTitle;
  chip.querySelector('use')?.setAttribute('href', noFolder ? '#i-folder-off' : '#i-folder');
  chip.classList.toggle('warn', !!missing);
  chip.title = noFolder ? T('No Project: this chat works in the shared Comedy Harness folder ({0}). Commands and files go there, and an app gets its own folder in Projects. Pick a folder to work on a project.', noProjectDir() || ws)
    : missing ? `This folder doesn’t exist on this device: ${ws}. Click to choose another.` : `Working Folder: ${ws}`;
  chip.style.display = mode === 'chat' ? 'none' : '';
  const coBtn = $('#checkout-btn');
  if (coBtn) {
    const co = s?.checkoutMode || proj?.checkoutMode || 'local';
    coBtn.style.display = mode === 'chat' || noFolder ? 'none' : ''; // nothing to check out without a folder
    const br = mode === 'chat' || noFolder ? null : branchOf(ws);
    const label = $('#checkout-label');
    label.textContent = br ? br.branch : CHECKOUT_MODES[co] || 'Local Checkout';
    label.classList.toggle('notranslate', !!br);
    coBtn.title = chipTitle(br, T);
    coBtn.querySelector('use')?.setAttribute('href', br ? '#i-git-branch' : '#i-laptop');
    if (mode !== 'chat' && !noFolder) refreshBranch(ws, api, { onNew: () => { if (state.current?.id === s?.id) { renderHeader(); notePrBranch(ws, branchOf(ws)?.branch || ''); } } });
  }
  const eff = effectivePerm(s);
  const permBtn = $('#perm-btn');
  permBtn.style.display = '';
  $('#perm-label').textContent = PERMS[eff.preset].short;
  permBtn.dataset.perm = eff.preset;
  permBtn.title = `Permission: ${PERMS[eff.preset].label} · Download Guard: ${eff.askBeforeDownload !== false ? 'Always Ask' : 'Off'}`;
  if ($('#nav-back')) $('#nav-back').disabled = state.navIndex <= 0;
  if ($('#nav-fwd')) $('#nav-fwd').disabled = state.navIndex >= state.navHistory.length - 1;
  $('#auto-count').textContent = (state.settings.automations || []).filter((a) => a.enabled).length || '';
  const envBtn = $('#env-btn');
  if (envBtn) { envBtn.style.display = mode === 'chat' ? 'none' : ''; renderEnvChip(); }
  renderModelButton();
  renderAuxPane();
  schedulePrPill();
}
function renderTokenMeter() {
  const s = state.current; const m = activeModel();
  const last = [...(s?.messages || [])].reverse().find((x) => x.role === 'assistant' && x.usage);
  const used = last ? (last.usage.prompt || 0) + (last.usage.completion || 0) : 0;
  const limit = contextLimit(m);
  const pct = Math.min(100, (used / limit) * 100);
  $('#token-fill').style.width = `${pct}%`;
  $('#token-fill').style.background = pct > 90 ? 'var(--bad)' : pct > 70 ? 'var(--warn)' : 'var(--ok)';
  $('#token-label').textContent = used ? `${dec(used / 1000)}k` : '0';
  // "18.2k until auto-compact": what the next request would cost against where compaction starts (80% of the window),
  // the same sum autoCompact makes, so it reaches 0 right when the next request is compacted.
  const est = compactEstimate(s, m);
  const left = est ? untilCompact(est.need, compactLimit(m)) : null;
  $('#compact-left').textContent = left === null ? '' : T('{0} until auto-compact', shortK(left));
  const why = m?.provider === 'ollama' && m.ctxWhy ? T('Window on this PC: {0}', m.ctxWhy) : '';
  $('#token-meter').title = [
    T('Context: {0} / {1} tokens', num(used), num(limit)),
    left === null ? '' : `${T('Next request: about {0} tokens.', num(est.need))} ${left ? T('{0} more before older messages are compacted automatically', num(left)) : T('No room left before older messages are compacted automatically')} (${compactLimit(m) < limit ? T('at {0} tokens for API models', num(API_COMPACT_TOKENS)) : T('at {0}% of the window', Math.round(COMPACT_AT * 100))}; ${T('/compact does it now')}).`,
    why, s?.usage?.calls ? `${T('This chat:')} ${usageWords(s.usage)}` : '',
  ].filter(Boolean).join('\n');
}
// What this chat's next request would cost, built the way the agent loop builds it. Memoized on what changes it
// (messages, summary, model, mode, loaded tools), so typing or redrawing never rebuilds it.
const estMemo = new WeakMap();
const instrSeen = new Map(); // chat id -> its project instructions from the last turn (not saved with the chat)
function compactEstimate(s, model) {
  if (!s || !model || !(s.messages || []).some((m) => m.role === 'user')) return null;
  const last = s.messages.at(-1);
  const key = [modelKey(model), contextLimit(model), s.mode, s.messages.length, last?.id, String(last?.content || '').length, (last?.toolCalls || []).length, String(s.summary || '').length, (s.activeTools || []).join(','), webOn()].join('|');
  const hit = estMemo.get(s);
  if (hit?.key === key) return hit.value;
  let value = null;
  try {
    const tools = toolsFor(s, model);
    const later = laterTools(s, model);
    tools.later = later;
    const messages = buildMessages(s, model, systemPrompt(s, model, tools, instrSeen.get(s.id) || null, later));
    value = { need: requestNeed(model, messages, tools.length ? wireTools(tools, model) : []) };
  } catch { value = null; }
  estMemo.set(s, { key, value });
  return value;
}

function renderTodos() { renderAuxPane(); }

// ---- Tasks pane: the agent's checklist with progress, then the skills it can use in this chat.
// Skills the agent loaded (use_skill) or the user attached (@skill:name) in this chat. used.now: the ones the job
// running right now loaded (since your last message): only those are "In Use"; the rest were used earlier.
function skillsUsedIn(s) {
  const used = new Set(); const now = new Set();
  const msgs = s?.messages || [];
  const from = state.running.has(s?.id) ? msgs.map((m) => m.role).lastIndexOf('user') : Infinity;
  msgs.forEach((m, i) => {
    const add = (n) => { used.add(n); if (i >= from) now.add(n); };
    for (const tc of m.toolCalls || []) if (['use_skill', 'find_guide'].includes(tc.name) && (tc.args?.name || tc.args?.query)) add(String(tc.args.name || tc.args.query));
    for (const a of m.attachments || []) if (/^skill:/.test(a.name || '')) add(a.name.slice(6));
  });
  used.now = now;
  return used;
}
// ---- The Tasks button's dot: something new in the side panel since you last had it open (a plan made, changed or
// all done, an artifact, changed files, a helper or a background task that started or ended). Having the panel open
// clears it, and it never comes back for what you have already seen. A step ticked off is not "new": the list under
// the answer shows it. What you saw is kept per chat in this browser's storage.
const AUX_SEEN_KEY = 'comedy-aux-seen';
let auxSeenMap = null;
function auxSeen() {
  if (!auxSeenMap) { try { auxSeenMap = new Map(Object.entries(JSON.parse(localStorage.getItem(AUX_SEEN_KEY) || '{}'))); } catch { auxSeenMap = new Map(); } }
  return auxSeenMap;
}
const strHash = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
function auxKey(s) {
  if (!s) return '';
  const todos = s.todos || [];
  const plan = todos.length ? `${strHash(todos.map((t) => t.content).join('\u0001'))}${todos.every((t) => !isOpen(t)) ? '!' : ''}` : '';
  return [plan, (s.artifacts || []).length, (s.fileChanges || []).length, (s.subagentLogs || []).map((x) => (x.status === 'running' ? 'r' : 'e')).join(''), chatTasks(s).map((t) => `${t.id}:${t.status === 'running' ? 'r' : 'e'}`).join(',')].join('|');
}
function auxSaw(s, key) {
  const m = auxSeen();
  if (m.get(s.id) === key) return;
  m.delete(s.id); m.set(s.id, key);
  while (m.size > 300) m.delete(m.keys().next().value);
  try { localStorage.setItem(AUX_SEEN_KEY, JSON.stringify(Object.fromEntries(m))); } catch { /* storage full or blocked */ }
}
function auxNew(s, key) {
  if (!s || !key) return false;
  const seen = auxSeen().get(s.id);
  if (seen === undefined) { auxSaw(s, key); return false; } // first look at this chat: what it has now counts as seen (a new chat: nothing)
  if (key === '|0|0||') return false; // nothing there at all
  return seen !== key;
}
let skillsLoading = null;
async function loadSkillsFor(s, force = false) {
  const ws = s?.workspace || '';
  if (!force && (state.customizations && state.custWs === ws)) return;
  if (skillsLoading) return;
  skillsLoading = api(`/api/customizations?workspace=${encodeURIComponent(ws)}`).catch(() => null);
  const cust = await skillsLoading;
  skillsLoading = null;
  state.custWs = ws; // set even on failure, so a broken request isn't retried on every redraw
  if (cust) state.customizations = cust; else state.customizations ||= { skills: [], rules: [] };
  if (state.auxTab === 'todo' && state.current?.id === s?.id) renderAuxPane();
}
function tasksPaneHtml(s, icon) {
  const todos = s?.todos || [];
  const counts = stepCounts(todos);
  const now = todos.find((t) => t.status === 'in_progress');
  const allDone = counts.open === 0;
  const pct = allDone ? 100 : Math.round((counts.done / counts.total) * 100);
  const skipped = counts.skipped ? esc(T('{0} skipped', counts.skipped)) : '';
  const doneLine = [counts.total ? `${counts.total} step${counts.total === 1 ? '' : 's'} completed` : '', skipped].filter(Boolean).join(' · ');
  const running = state.running.has(s?.id);
  let h = `${projectPanelBox(s)}<div class="aux-section"><span class="aux-section-title">Plan</span>`;
  h += todos.length ? `<span class="aux-section-meta">${counts.done}/${counts.total} done${skipped ? ` · ${skipped}` : ''}</span></div>` : '</div>';
  if (todos.length) {
    h += `<div class="task-sum${allDone ? ' all-done' : ''}">
      <div class="task-ring" style="--p:${pct}"><span>${pct}%</span></div>
      <div class="task-sum-text"><b>${allDone ? 'All steps done' : now && running ? 'Working On' : now ? 'Stopped At' : running ? 'In Progress' : 'Up Next'}</b>
        <small>${allDone ? doneLine : mdi((now || todos.find((t) => t.status === 'pending') || {}).content || '')}</small></div>
    </div>
    <ol class="task-list">${todos.map((t, i) => `<li class="task ${esc(t.status)}">
      <span class="task-ico">${t.status === 'in_progress' && running ? '<span class="task-spin"></span>' : t.status === 'completed' ? ic('circle-check') : t.status === 'skipped' ? '<span class="task-num"><i class="dash"></i></span>' : `<span class="task-num">${i + 1}</span>`}</span>
      <span class="task-text">${mdi(t.content)}${t.status === 'skipped' && t.reason ? `<small class="task-reason">${esc(t.reason)}</small>` : ''}</span></li>`).join('')}</ol>`;
  } else {
    h += `<div class="aux-empty">${ic('check', 'big')}<b>No plan yet</b><span>When a job takes several steps, the agent lists them here and checks them off as it goes.</span></div>`;
  }
  void icon;
  const skills = state.customizations?.skills || [];
  const used = skillsUsedIn(s);
  const on = skills.filter((k) => k.enabled !== false);
  h += `<div class="aux-section"><span class="aux-section-title">Skills</span><span class="aux-section-meta">${on.length} available</span>
    <button class="icon-btn aux-section-btn" id="skills-refresh" title="Reload Skills">${ic('refresh')}</button></div>`;
  if (!skills.length) {
    h += `<div class="aux-empty">${ic('zap', 'big')}<b>${state.customizations ? 'No skills found' : 'Loading skills…'}</b><span>Skills are SKILL.md playbooks in <code>skills/</code> or <code>.agents/skills</code>.</span></div>`;
  } else {
    const now = used.now || new Set();
    const sorted = [...skills].sort((a, b) => (now.has(b.name) - now.has(a.name)) || (used.has(b.name) - used.has(a.name)) || ((b.enabled !== false) - (a.enabled !== false)) || a.name.localeCompare(b.name));
    // A list, not buttons: the AI loads a skill by itself (find_guide) when a task needs it. "In Use" only while the
    // job that loaded it runs; afterwards "Used" (it was used in this chat).
    h += `<div class="skill-list">${sorted.map((k) => `<div class="skill-row static${used.has(k.name) ? ' used' : ''}${now.has(k.name) ? ' inuse' : ''}${k.enabled === false ? ' off' : ''}" title="${k.enabled === false ? 'Turned off in Customizations' : now.has(k.name) ? 'The AI is using this skill in this job' : used.has(k.name) ? 'The AI used this skill earlier in this chat' : 'The AI loads this skill by itself when a task needs it'}">
      <span class="skill-ico">${ic(used.has(k.name) ? 'circle-check' : 'zap')}</span>
      <span class="skill-text"><b class="notranslate">${esc(k.name)}</b>${k.description ? `<small class="notranslate">${esc(k.description)}</small>` : '<small>No description</small>'}</span>
      <span class="skill-tag">${now.has(k.name) ? 'In Use' : used.has(k.name) ? 'Used' : k.enabled === false ? 'Off' : esc(Tl(sourceLabel(k.source)))}</span>
    </div>`).join('')}</div>`;
  }
  return h;
}

// The Browser tab shows this chat's page as the server has it now (a page the agent fetched, then loaded for real).
// Ask again every 2 seconds while the page's screenshot is on its way (up to about 40 seconds).
const shotWaits = new Map(); // chat id -> timer
function waitForShot(s, tries = 20) {
  clearTimeout(shotWaits.get(s.id));
  shotWaits.set(s.id, setTimeout(async () => {
    await refreshBrowser(s);
    if (state.current?.id === s.id && state.browserState?.loading && tries > 1) waitForShot(s, tries - 1); else shotWaits.delete(s.id);
  }, 2000));
}
async function refreshBrowser(s = state.current) {
  if (!s) return;
  try {
    const st = await api(`/api/browser?sessionId=${encodeURIComponent(s.id)}`);
    if (state.current?.id !== s.id) return;
    state.browserState = st?.url ? st : null;
    if (state.auxTab === 'browser') renderAuxPane();
  } catch { /* keep what is shown */ }
}
// Background tasks belong to the chat that started them (the server keeps one list for every chat).
const chatTasks = (s) => (state.tasks || []).filter((t) => s && t.sessionId === s.id);
// A side panel tab the person asked for: it stays open, in a chat with no messages yet too.
function openAux(tab) { state.auxTab = tab; state.auxPinned = true; $('#side-panel').classList.remove('hidden'); renderAuxPane(); }
async function renderAuxPane() {
  try { return await renderAuxPaneInner(); } finally { setTimeout(syncBrowserView, 0); } // the live page follows the pane (browserpane.js)
}
async function renderAuxPaneInner() {
  const body = $('#aux-body'); if (!body) return;
  const s = state.current;
  if (!s?.messages?.length && !terminalsOpen.size && !state.auxPinned) { // (an open terminal keeps the pane, even in a new chat; so does a tab the person opened)
    $('#side-panel')?.classList.add('hidden');
    $('#toggle-panel')?.classList.remove('on');
    return;
  }
  const isOpen = !$('#side-panel')?.classList.contains('hidden');
  $('#toggle-panel')?.classList.toggle('on', isOpen);
  const seenKey = auxKey(s);
  if (isOpen && s) auxSaw(s, seenKey);
  $('#aux-dot')?.classList.toggle('hidden', isOpen || !auxNew(s, seenKey));
  $$('#aux-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.aux === state.auxTab));
  if (state.auxTab !== 'browser') leaveBrowserPane(); // (the Browser tab's wide panel and its live page go)
  const icon = { completed: 'circle-check', in_progress: 'circle-dot', pending: 'circle' };

  if (state.auxTab === 'todo') {
    body.innerHTML = tasksPaneHtml(s, icon);
    renderProjectPanel(projectCtx(s)); // (public/projectpanel.js: fills #proj-panel, now from what it knows, then fresh)
    body.querySelector('#skills-refresh')?.addEventListener('click', () => loadSkillsFor(s, true));
    loadSkillsFor(s);
    return;
  }

  if (state.auxTab === 'artifacts') {
    const arts = [...(s?.artifacts || [])].reverse();
    if (!arts.length) {
      body.innerHTML = `<div class="aux-empty">${ic('sparkles', 'big')}<b>No artifacts yet</b><span>Plans, reports, HTML prototypes, diagrams and the PowerPoint, Word and Excel files the AI builds show up here.</span></div>`;
      return;
    }
    body.innerHTML = arts.map((a, idx) => {
      if (a.type === 'file') return `<div class="aux-card" data-art="${idx}"><div class="aux-card-head"><span class="notranslate">${esc(a.title)}</span><span class="cust-badge">${esc(a.fileType || T('File'))}</span></div><div class="muted notranslate">${esc(a.summary || '')}</div><div class="muted made-path" title="${esc(a.path)}">${esc(a.path)}</div><div class="aux-actions"><button class="aux-mini" data-made-open="${esc(a.path)}">Open</button><button class="aux-mini" data-made-show="${esc(a.path)}">Show in Folder</button></div></div>`;
      const framed = ['html', 'chart', 'table', 'slides'].includes(a.type);
      const v = artVer.get(artKey(a));
      const view = framed
        ? `<div class="artifact-view"><iframe sandbox="allow-scripts allow-forms allow-popups${a.type === 'slides' ? ' allow-fullscreen' : ''}" class="${a.type === 'html' ? '' : 'art-tall'}" data-art-html="${idx}" title="${esc(a.title)}" data-keep="title"></iframe></div>`
        : a.type === 'mermaid' // drawn by the same diagram code as replies (public/markdown.js)
          ? `<div class="artifact-view md">${md(`\`\`\`mermaid\n${String(shownContent(a)).replace(/^\s*```(?:mermaid)?\s*\n?|\n?```\s*$/g, '')}\n\`\`\``)}</div>`
          : `<div class="artifact-view md">${md(shownContent(a))}</div>`;
      const ARTIFACT_TYPES = { markdown: 'Markdown', html: 'HTML', mermaid: 'Mermaid', chart: 'Chart', table: 'Table', slides: 'Slides' };
      const ARTIFACT_NAMES = new Set(['markdown', 'html', 'mermaid']);
      const artType = ARTIFACT_TYPES[a.type];
      const artBadge = artType
        ? (ARTIFACT_NAMES.has(a.type) ? `<span class="cust-badge notranslate">${esc(artType)}</span>` : `<span class="cust-badge">${esc(T(artType))}</span>`)
        : `<span class="cust-badge">${esc(Tl(String(a.type || '')))}</span>`;
      return `<div class="aux-card" data-art="${idx}">
        <div class="aux-card-head"><span class="notranslate">${esc(a.title)}</span>${artBadge}</div>
        ${a.summary ? `<div class="muted notranslate">${esc(a.summary)}</div>` : ''}
        ${view}
        <div class="aux-actions">
          ${a.version > 1 ? `<span class="art-ver"><button class="aux-mini" data-art-ver="${idx}" data-d="-1" ${v && v.i <= 0 ? 'disabled' : ''}>‹</button>${esc(T('v{0} of {1}', v ? v.list[v.i].version : a.version, a.version))}<button class="aux-mini" data-art-ver="${idx}" data-d="1" ${!v || v.i >= v.list.length - 1 ? 'disabled' : ''}>›</button></span>` : ''}
          <button class="aux-mini" data-art-copy="${idx}">Copy</button>
          <button class="aux-mini" data-art-dl="${idx}">Save File</button>
          ${framed ? `<button class="aux-mini" data-art-app="${idx}">${esc(T(a.type === 'slides' ? 'Present' : 'Open as App'))}</button>` : ''}
          <button class="aux-mini" data-art-pdf="${idx}">${esc(T('Save as PDF'))}</button>
          <button class="aux-mini" data-art-comment="${idx}">${esc(T('Comment'))}</button>
        </div>
      </div>`;
    }).join('');
    body.onclick = (e) => { studioClick(e); };
    // HTML artifacts run on the preview server's address (another origin): the app's security policy stays strict,
    // and their own scripts and CDN links still work.
    body.querySelectorAll('[data-art-html]').forEach(async (f) => {
      try { const a = arts[+f.dataset.artHtml]; const r = await api('/api/artifact-view', { method: 'POST', body: JSON.stringify(artViewBody(a)) }); if (f.isConnected) f.src = r.url; } catch { /* left empty */ }
    });
    // Versions: the earlier ones from .comedy/artifacts/.versions (shown here; the file keeps the newest).
    body.querySelectorAll('[data-art-ver]').forEach((b) => b.onclick = async () => {
      const a = arts[+b.dataset.artVer];
      let v = artVer.get(artKey(a));
      const ext = String(a.path || '').split(/[\\/]/).pop().slice(String(a.slug).length + 1); // "slides.md" of "<slug>.slides.md": the versions of this kind only
      if (!v) { const r = await api(`/api/artifacts/versions?workspace=${encodeURIComponent(s.workspace || '')}&slug=${encodeURIComponent(a.slug)}&ext=${encodeURIComponent(ext)}`).catch(() => ({ versions: [] })); v = { list: [...r.versions, { version: a.version, content: a.content }], i: r.versions.length }; }
      v.i = Math.max(0, Math.min(v.list.length - 1, v.i + Number(b.dataset.d)));
      artVer.set(artKey(a), v); renderAuxPane();
    });
    body.querySelectorAll('[data-art-app]').forEach((b) => b.onclick = async () => {
      const a = arts[+b.dataset.artApp];
      const r = await api('/api/artifact-view', { method: 'POST', body: JSON.stringify(artViewBody(a)) }).catch(() => null);
      if (!r?.url) return;
      if (window.comedyDesktop?.openApp) window.comedyDesktop.openApp(r.url, a.title, a.type === 'slides'); else window.open(r.url, '_blank', 'noopener');
    });
    // Copy, Save file and Save as PDF take the version on screen, not always the newest.
    body.querySelectorAll('[data-art-pdf]').forEach((b) => b.onclick = () => { const a = arts[+b.dataset.artPdf]; const text = String(shownContent(a) || ''); saveAsPdf(a.title, ['html', 'chart', 'table', 'slides'].includes(a.type) ? artViewBody(a) : { kind: 'document', title: a.title, content: md(a.type === 'mermaid' ? `\`\`\`mermaid\n${text}\n\`\`\`` : text) }); });
    body.querySelectorAll('[data-art-comment]').forEach((b) => b.onclick = () => addToBox(`${T('About the artifact “{0}”:', arts[+b.dataset.artComment].title)} `));
    body.querySelectorAll('[data-art-copy]').forEach((b) => b.onclick = async () => { if (await copyPlain(String(shownContent(arts[+b.dataset.artCopy]) || ''))) toast(T('Copied artifact')); else toast(T('Couldn’t copy'), true); });
    body.querySelectorAll('[data-art-dl]').forEach((b) => b.onclick = () => { const a = arts[+b.dataset.artDl]; const text = String(shownContent(a) || ''); const v = artVer.get(artKey(a)); const old = v && v.i < v.list.length - 1 ? `_v${v.list[v.i].version}` : ''; const ext = { html: 'html', mermaid: 'mmd', chart: 'json', table: /^\s*[[{]/.test(text) ? 'json' : 'csv', slides: 'md' }[a.type] || 'md'; download(new Blob([text], { type: 'text/plain' }), `${fileTitle(a.title, 'artifact')}${old}.${ext}`); });
    return;
  }

  if (state.auxTab === 'subagents') {
    const logs = [...(s?.subagentLogs || [])].reverse();
    // Background agents (lib/bgagents.js), the same list as "comedy agents" in the terminal.
    const bg = state.bgAgents || [];
    if (!state.bgLoading && Date.now() - (state.bgAt || 0) > 4000) { state.bgLoading = true; api('/api/bg').then((r) => { state.bgAgents = r.agents || []; state.bgAt = Date.now(); }).catch(() => {}).finally(() => { state.bgLoading = false; if (state.auxTab === 'subagents') renderAuxPane(); }); }
    const bgHtml = bg.length ? `<div class="group-label">${esc(T('Background Agents'))}${bg.length > 12 ? ` (${num(bg.length)})` : ''}</div>${moreList(bg.map((b) => `<div class="aux-card ${b.status === 'running' ? 'running' : ''}" data-bg="${esc(b.id)}">
        <div class="aux-card-head"><span class="notranslate">${esc(b.title)}</span><span class="t-status ${b.status === 'running' ? 'wait' : b.status === 'done' ? 'ok' : 'bad'}">${esc(Tl(b.status))}</span></div>
        <div class="muted" style="font-size:12px">${esc(agoText(b.started))}${b.branch ? ` · <span class="notranslate">${esc(b.branch)}</span>` : ''}${b.status === 'running' && !b.outlivesApp ? ` · ${esc(T('stops when Comedy Harness closes'))}` : ''}</div>
        ${b.result ? `<div class="muted notranslate" style="font-size:12px">${esc(b.result.split('\n')[0].slice(0, 160))}</div>` : ''}
        <div class="aux-actions"><button class="aux-mini" data-bg-act="log">${esc(T('Log'))}</button>${b.sessionId ? `<button class="aux-mini" data-bg-act="open">${esc(T('Open Chat'))}</button>` : ''}${b.status === 'running' ? `<button class="aux-mini danger" data-bg-act="stop">${esc(T('Stop'))}</button>` : `<button class="aux-mini" data-bg-act="respawn">${esc(T('Run Again'))}</button><button class="aux-mini danger" data-bg-act="remove">${esc(T('Remove'))}</button>`}</div>
      </div>`), 12, 'bg')}` : '';
    body.onclick = async (e) => {
      const btn = e.target.closest('[data-bg-act]'); if (!btn) return;
      const id = btn.closest('[data-bg]').dataset.bg; const act = btn.dataset.bgAct;
      const b = (state.bgAgents || []).find((x) => x.id === id);
      if (act === 'log') { const r = await api(`/api/bg/log?id=${encodeURIComponent(id)}`); openModal(`<h2 class="notranslate">${esc(b?.title || id)}</h2><pre class="mono notranslate" style="max-height:60vh;overflow:auto;white-space:pre-wrap;font-size:12px">${esc(r.text || T('Nothing yet'))}</pre><div class="modal-actions"><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => { el.querySelector('[data-x=close]').onclick = closeModal; }); return; }
      if (act === 'open') { await refreshSessions().catch(() => {}); openSession(b.sessionId); return; }
      const r = await api('/api/bg/act', { method: 'POST', body: JSON.stringify({ id, action: act }) }).catch((er) => ({ ok: false, error: er.message }));
      if (r.ok === false) toast(r.error, true);
      state.bgAt = 0; renderAuxPane();
    };
    body.innerHTML = bgHtml + (logs.length
      ? logs.map((l) => `<div class="aux-card subagent-card ${l.status === 'running' ? 'running' : ''}">
          <div class="aux-card-head">${l.role ? `<span class="notranslate">${esc(l.role)}</span>` : '<span>Helper Agent</span>'}<span class="t-status ${l.status === 'running' ? 'wait' : l.ok === false ? 'bad' : 'ok'}">${esc(Tl(l.status))}</span></div>
          <div class="muted notranslate">${mdi(String(l.task || '').slice(0, 180))}</div>
          ${l.steps?.length ? `<div class="task-log">${earlierList(l.steps.map((x, i) => esc(`${x}${i < l.steps.length - 1 ? '\n' : ''}`)), 6, `steps:${l.id || l.task}`)}</div>` : ''}
        </div>`).join('')
      : bg.length ? '' : `<div class="aux-empty">${ic('cpu', 'big')}<b>No helper agents yet</b><span>For a big job the agent hands parts to helper agents, and a reviewer checks changed files before it finishes. They show up here.</span></div>`);
    return;
  }

  if (state.auxTab === 'tasks') {
    const mine = chatTasks(s); // only this chat's: a new chat starts with an empty list
    if (!state.termStatus) api('/api/terms').then((r) => { state.termStatus = r.status || {}; if (state.auxTab === 'tasks' && r.status?.pty === false) renderAuxPane(); }).catch(() => {});
    const ts = state.termStatus || {};
    body.innerHTML = `<div class="aux-actions" style="margin-top:0">
        <button class="aux-mini" id="term-new">+ ${esc(T('Terminal'))}</button>
        ${ts.pty === false ? `<button class="aux-mini" id="term-install" title="${esc(T('Installs node-pty (about 10 MB) so terminals run full-screen programs and colors.'))}">${esc(T('Install Terminal Support'))}</button>` : ''}
        <button class="aux-mini" id="tasks-refresh">Refresh</button>
        <button class="aux-mini" id="tasks-new">+ Run Command</button>
        <button class="aux-mini" id="tasks-clear">Clear Finished</button>
      </div>
      ${mine.length ? mine.map((t) => `<div class="aux-card" data-tid="${esc(t.id)}">
        <div class="aux-card-head"><span class="mono">${esc(t.id)}</span><span class="t-status ${t.status === 'running' ? 'wait' : t.exitCode === 0 ? 'ok' : 'bad'}">${esc(Tl(t.status))}${t.exitCode != null ? ` (${t.exitCode})` : ''}</span></div>
        <div class="mono" style="font-size:11.5px;word-break:break-word">${esc(t.command)}</div>
        ${t.output ? `<pre class="task-log">${ansiToHtml(t.output.slice(-1500))}</pre>` : ''}
        <div class="aux-actions">
          <button class="aux-mini" data-tact="status">Tail</button>
          ${t.status === 'running' ? `<button class="aux-mini" data-tact="stdin">Send stdin</button><button class="aux-mini danger" data-tact="kill">Kill</button>` : ''}
        </div>
      </div>`).join('') : `<div class="aux-empty">${ic('terminal', 'big')}<b>No background tasks</b><span>Commands the agent leaves running show up here.</span></div>`}`;
    // Terminals (lib/terms.js): each keeps its screen between renders; they are the user's own, not the AI's.
    const termBox = document.createElement('div');
    for (const [id, tm] of terminalsOpen) {
      const card = document.createElement('div'); card.className = 'aux-card term-card';
      card.innerHTML = `<div class="aux-card-head"><span class="mono">${esc(tm.title)}</span><span class="t-status ${tm.exited ? 'bad' : 'ok'}">${esc(Tl(tm.exited ? 'ended' : tm.kind === 'pty' ? 'terminal' : 'simple shell'))}</span><button class="aux-mini danger" data-term-kill="${esc(id)}">${esc(T('Close'))}</button></div>`;
      card.appendChild(tm.el);
      termBox.appendChild(card);
    }
    body.querySelector('.aux-actions')?.after(termBox);
    for (const tm of terminalsOpen.values()) requestAnimationFrame(() => tm.term.fit()); // placed (again): its size in rows and columns
    termBox.querySelectorAll('[data-term-kill]').forEach((b) => b.onclick = async () => { const id = b.dataset.termKill; await api('/api/terms/kill', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {}); closeTerminal(id); renderAuxPane(); });
    $('#term-new', body).onclick = () => openTerminal(s);
    const ib = $('#term-install', body);
    if (ib) ib.onclick = async () => {
      if (!(await confirmDialog(T('Download terminal support?'), T('This downloads node-pty from npm (about 10 MB, with ready-made binaries) into Comedy Harness’s data folder, for real terminals.'), T('Download')))) return;
      toast(T('Installing terminal support…'));
      const r = await api('/api/terms/install', { method: 'POST', body: '{}' }).catch((e) => ({ ok: false, output: e.message }));
      state.termStatus = (await api('/api/terms').catch(() => ({}))).status || state.termStatus;
      toast(r.ok ? T('Terminal support installed: new terminals are real ones.') : T('Installing failed: {0}', String(r.output || '').split('\n').filter(Boolean).pop() || ''), !r.ok);
      renderAuxPane();
    };
    $('#tasks-refresh', body).onclick = async () => { const r = await api('/api/tasks'); state.tasks = r.tasks || []; renderAuxPane(); };
    $('#tasks-clear', body).onclick = async () => { await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'clear' }) }); state.tasks = (await api('/api/tasks')).tasks || []; renderAuxPane(); };
    $('#tasks-new', body).onclick = async () => {
      const cmd = await promptDialog('Run Background Command', '', 'Run');
      if (!cmd) return;
      let confirmed = false;
      try {
        await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'start', command: cmd, workspace: s?.workspace, sessionId: s?.id, confirmed, preset: permOf(s) }) });
      } catch (e) {
        if (/download/i.test(e.message) && await confirmDialog('Download Confirmation', `${T('This command looks like a download:')}\n${cmd}`, 'Run & Download')) {
          await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'start', command: cmd, workspace: s?.workspace, sessionId: s?.id, confirmed: true, preset: permOf(s) }) });
        } else { toast(e.message, true); return; }
      }
      state.tasks = (await api('/api/tasks')).tasks || []; renderAuxPane();
    };
    body.querySelectorAll('[data-tact]').forEach((b) => b.onclick = async () => {
      const id = b.closest('[data-tid]').dataset.tid;
      const act = b.dataset.tact;
      if (act === 'kill') await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'kill', task_id: id }) });
      else if (act === 'stdin') {
        const txt = await promptDialog(`Send stdin to ${id}`, '', 'Send');
        if (txt != null) await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'send_input', task_id: id, input: `${txt}\n` }) });
      } else await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'status', task_id: id }) });
      state.tasks = (await api('/api/tasks')).tasks || []; renderAuxPane();
    });
    return;
  }

  if (state.auxTab === 'files') {
    const fc = s?.fileChanges || [];
    const git = state.gitStatus || null;
    body.innerHTML = `<div class="aux-actions" style="margin-top:0">
        <button class="aux-mini" id="files-git-refresh">Refresh Git Status</button>
        ${fc.length && !isRunning(s.id) ? '<button class="aux-mini" id="files-undo-all">Undo All File Changes</button>' : ''}
      </div>
      <div id="files-net"></div>
      ${fc.length ? `<div class="group-label" style="padding:2px 0">Edited in This Chat (${fc.length})</div>` + fc.map((f, idx) => `<div class="aux-card">
        <div class="aux-card-head"><span class="mono" style="overflow:hidden;text-overflow:ellipsis">${esc(f.relPath || baseName(f.path))}</span><span class="diff-badge"><span class="diff-add">+${f.additions || 0}</span><span class="diff-del">-${f.deletions || 0}</span></span></div>
        ${f.preview ? `<details><summary class="muted" style="cursor:pointer">Diff Preview</summary><pre class="task-log">${f.diff ? diffHtml(f.preview) : esc(f.preview)}</pre></details>` : ''}
        ${f.path && !isRunning(s.id) ? `<div class="aux-actions"><button class="aux-mini" data-revert="${idx}">Revert</button></div>` : ''}
      </div>`).join('') : ''}
      ${git?.isRepo ? '<div id="git-box"></div>' : (!fc.length ? `<div class="aux-empty">${ic('file', 'big')}<b>No changed files yet</b><span>Files the agent edits in this chat are listed here.</span></div>` : '')}`;
    // Git (public/gitpane.js): stage, unstage or throw away whole files or parts, commit, pull, push, pull requests.
    const gitBox = $('#git-box', body);
    if (gitBox && s?.workspace) renderGit(gitBox, gitCtx(s))
      .then((st) => { if (st?.isRepo) notePrBranch(s.workspace, st.branch); })
      .catch((e) => { gitBox.innerHTML = `<div class="err">${esc(e.message)}</div>`; });
    $('#files-git-refresh', body).onclick = async () => {
      state.gitStatus = s?.noFolder ? null : await api(`/api/git-status?workspace=${encodeURIComponent(s?.workspace || '')}`).catch(() => null);
      state.helperBranches = state.gitStatus?.isRepo ? await api(`/api/worktrees?workspace=${encodeURIComponent(s?.workspace || '')}`).catch(() => null) : null;
      renderAuxPane();
    };
    // Helpers that worked in their own Git copy leave a branch each (lib/worktrees.js): its changes (View Diff), merged
    // into the current branch (Merge; conflicts go to the AI or stay open), or deleted (public/filesmore.js).
    const fctx = filesCtx(s);
    const hb = state.helperBranches?.branches || [];
    if (git?.isRepo && hb.length) {
      body.insertAdjacentHTML('beforeend', `<div class="group-label" style="padding:4px 0 0">${esc(T('Helper Branches ({0})', hb.length))}</div>${hb.map((b) => `<div class="aux-card hb-row"><span class="mono notranslate hb-name" title="${esc(b.name)}" data-keep="title">${esc(b.name)}</span><span class="hb-btns"><button class="aux-mini" data-diff-branch="${esc(b.name)}">${esc(T('View Diff'))}</button>${isRunning(s.id) ? '' : `<button class="aux-mini" data-merge-branch="${esc(b.name)}">${esc(T('Merge'))}</button>`}<button class="aux-mini danger" data-del-branch="${esc(b.name)}">${esc(T('Delete'))}</button></span></div>`).join('')}`);
      body.querySelectorAll('[data-diff-branch]').forEach((x) => x.onclick = () => openBranchDiff(fctx, s, x.dataset.diffBranch));
      body.querySelectorAll('[data-merge-branch]').forEach((x) => x.onclick = () => mergeBranch(fctx, s, x.dataset.mergeBranch));
      body.querySelectorAll('[data-del-branch]').forEach((x) => x.onclick = async () => {
        const name = x.dataset.delBranch;
        if (!(await confirmDialog(T('Delete {0}?', name), T('This helper branch and its changes are deleted. Merge it first if you want them (git merge {0}).', name), 'Delete'))) return;
        try { state.helperBranches = await api('/api/worktrees/remove', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, branch: name, worktree: (state.helperBranches.worktrees || []).find((w) => w.branch === name)?.path }) }); } catch (e) { toast(e.message, true); }
        renderAuxPane();
      });
    }
    // Revert one file, or undo every change the AI's file tools made in this chat (lib/checkpoints.js).
    body.querySelectorAll('[data-revert]').forEach((b) => b.onclick = () => revertFile(s, fc[+b.dataset.revert]));
    const undoAll = $('#files-undo-all', body);
    if (undoAll) undoAll.onclick = () => rewindChat(s);
    // What changed since the last message, part by part, and the chat's scratchpad (public/filesmore.js).
    if (s) {
      body.insertAdjacentHTML('beforeend', '<div id="files-scratch"></div>');
      fctx.onFound = () => body.querySelector(':scope > .aux-empty')?.remove();
      mountNetChanges($('#files-net', body), fctx, s);
      mountScratch($('#files-scratch', body), fctx, s);
    }
    return;
  }

  if (state.auxTab === 'mods') {
    const panes = [...(state.modPanes || new Map())];
    body.innerHTML = panes.length ? panes.map(([name, p]) => `<div class="mod-pane"><h4 class="notranslate">${esc(p.title || name)}</h4><iframe sandbox="allow-scripts" data-mod-pane="${esc(name)}" title="${esc(p.title || name)}" data-keep="title"></iframe></div>`).join('') : `<div class="aux-empty">${esc(T('No mod has shown anything here yet.'))}</div>`;
    // Each pane on the preview server's origin, with no network (like an MCP App page).
    body.querySelectorAll('[data-mod-pane]').forEach(async (f) => {
      const p = state.modPanes.get(f.dataset.modPane); if (!p) return;
      try { p.url ||= (await api('/api/artifact-view', { method: 'POST', body: JSON.stringify({ content: p.html, mcpApp: { csp: null } }) })).url; if (f.isConnected) f.src = p.url; } catch { /* left empty */ }
    });
    return;
  }
  if (state.auxTab === 'browser') {
    // A real browser with tabs when there is an engine (browserpane.js); otherwise the one-page view below.
    if (!browserEngineOn() && s) await loadBrowserState(s.id);
    if (state.auxTab !== 'browser' || state.current !== s) return; // (moved on while asking)
    if (browserEngineOn()) { await renderBrowser(body); return; }
    leaveBrowserPane();
    const st = state.browserState || {};
    body.innerHTML = `<div class="browser-bar">
        <input id="aux-url" type="text" value="${esc(st.url || '')}" placeholder="Search or type a web address" spellcheck="false">
        <button class="aux-mini" id="br-go">Go</button>
      </div>
      <div class="aux-actions" style="margin-top:0">
        <button class="aux-mini" id="br-back" ${st.url ? '' : 'disabled'}>Back</button>
        <button class="aux-mini" id="br-extract" ${st.url ? '' : 'disabled'} title="The page’s main text in full, without its menus, header and footer">Extract</button>
        <button class="aux-mini" id="br-shot" ${st.url ? '' : 'disabled'}>Screenshot</button>
      </div>
      ${st.captchaBlocked ? '<div class="err">Anti-bot / CAPTCHA gate detected. Don’t attempt to bypass; ask the user to sign in or pass the check manually.</div>' : ''}
      ${st.title ? `<div class="notranslate" style="font-weight:600;font-size:12.5px">${esc(st.title)}</div>` : ''}
      ${st.screenshot ? `<img class="browser-shot" src="${esc(/^data:/.test(st.screenshot) ? st.screenshot : `data:image/png;base64,${st.screenshot}`)}" alt="Browser Preview">` : ''}
      ${st.extracted ? `<div class="br-extract"><div class="br-ex-head"><b>Main Text</b><span>${esc(many(st.extracted.words, '1 word', '{0} words'))}</span>
          <button class="aux-mini" id="br-ex-copy">Copy</button><button class="aux-mini" id="br-ex-add" title="Attach it to your message, so you can ask about it">Add to Chat</button><button class="aux-mini" id="br-ex-close" title="Back to the Page View">Close</button></div>
          <div class="browser-frame br-ex-text">${esc(st.extracted.text)}</div></div>`
        : st.text ? `<div class="browser-frame">${esc(st.text.slice(0, 3500))}</div>` : `<div class="aux-empty">${ic('globe', 'big')}<b>No page open</b><span>Enter a URL above, or let the agent browse with <code>web_interact</code> or <code>web_fetch</code>.</span></div>`}
      ${(st.links || []).length ? `<div class="group-label" style="padding:2px 0">Clickable Links (${st.links.length})</div><div class="aux-actions">${moreList(st.links.map((l) => `<button class="aux-mini" data-br-click="${l.index}" title="${esc(l.href)}">[${l.index}] ${esc((l.text || l.href).slice(0, 28))}</button>`), 12, `links:${st.url}`)}</div>` : ''}`;
    const runBrowser = async (payload) => {
      try {
        const r = await api('/api/browser', { method: 'POST', body: JSON.stringify({ ...payload, sessionId: s?.id || 'default' }) });
        state.browserState = r.state;
        renderAuxPane();
      } catch (e) { toast(`Browser: ${e.message}`, true); }
    };
    $('#br-go', body).onclick = () => { const u = toAddress($('#aux-url', body).value); if (u) runBrowser({ action: 'navigate', url: u }); };
    $('#aux-url', body).onkeydown = (e) => { if (e.key === 'Enter') $('#br-go', body).click(); };
    $('#br-back', body).onclick = () => runBrowser({ action: 'back' });
    $('#br-extract', body).onclick = () => runBrowser({ action: 'extract' });
    $('#br-shot', body).onclick = () => runBrowser({ action: 'screenshot' });
    const ex = st.extracted;
    if (ex) {
      $('#br-ex-copy', body).onclick = async () => { try { await navigator.clipboard.writeText(ex.text); toast(many(ex.words, 'Copied 1 word', 'Copied {0} words')); } catch { toast('Couldn’t copy here', true); } };
      $('#br-ex-add', body).onclick = () => {
        const name = `${String(ex.title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'page'}.txt`;
        state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', ...cutText(`${ex.url}\n\n${ex.text}`) });
        renderAttachments(); keepDraft(); $('#input').focus(); toast(`Attached “${name}”`);
      };
      $('#br-ex-close', body).onclick = () => { state.browserState = { ...st, extracted: null }; renderAuxPane(); };
    }
    body.querySelectorAll('[data-br-click]').forEach((b) => b.onclick = () => runBrowser({ action: 'click', target: b.dataset.brClick }));
  }
}

function renderAll() { renderSidebar(); renderHeader(); renderMessages(); renderAttachments(); updateComposer(); syncKeyTips(); }

// ------------------------------------------------------------------ following the reply
// While a reply is written the chat follows it, but only while you're at the bottom. Scrolling up (wheel, touch,
// keys, the scrollbar, Ctrl+Home) lets go, so you can read further up while it writes; coming back to the bottom,
// Jump to latest, or sending a message follows again. (Before, every frame snapped back to the bottom whenever you
// were within 140 px of it, and one wheel step is only about 100 px, so you could never get away.)
const follow = { on: true, chat: null };
function toBottom(box = $('#messages'), force = false) {
  if (!box) return;
  if (force) follow.on = true;
  if (follow.on) box.scrollTop = box.scrollHeight;
}
function wireFollow() {
  const box = $('#messages'); if (!box) return;
  const letGo = () => { follow.on = false; };
  const nearEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 40; // the reply grows a little every frame
  // Scrolling yourself lets go of the rail row you clicked (railActive): the lit row follows the scroll again.
  const own = () => { if (rail.pick) { rail.pick = ''; updateRail(); } };
  box.addEventListener('wheel', own, { passive: true });
  box.addEventListener('touchmove', own, { passive: true });
  box.addEventListener('pointerdown', (e) => { if (e.offsetX > box.clientWidth) own(); });
  document.addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(e.key) && !e.target.closest?.('textarea, input, select, [contenteditable]')) own(); });
  box.addEventListener('wheel', (e) => { if (e.deltaY < 0) letGo(); else if (nearEnd()) follow.on = true; }, { passive: true });
  box.addEventListener('touchmove', letGo, { passive: true });
  box.addEventListener('pointerdown', (e) => { if (e.offsetX > box.clientWidth) letGo(); }); // grabbing the scrollbar
  document.addEventListener('keydown', (e) => { if (['PageUp', 'ArrowUp', 'Home'].includes(e.key) && !e.target.closest?.('textarea, input, select, [contenteditable]')) letGo(); });
  // Moving down to the end follows again (moving up near the end, slowly with a touchpad, must not snap back).
  let lastTop = box.scrollTop;
  box.addEventListener('scroll', () => { if (box.scrollTop > lastTop && nearEnd()) follow.on = true; lastTop = box.scrollTop; });
}

// ------------------------------------------------------------------ rendering: messages
function renderMessages() {
  const box = $('#messages');
  const s = state.current;
  const visible = (s?.messages || []).filter((m) => m.role !== 'tool');
  learnFromChat(s); // the web pictures its answers show
  $('#main').classList.toggle('is-empty', !visible.length);
  if (!visible.length) { box.innerHTML = emptyState(); $('#starters').innerHTML = startersHtml(); updateComposer(); return; }
  $('#starters').innerHTML = '';
  const keep = box.scrollTop;
  box.innerHTML = visible.map((m) => `<div class="msg ${m.wake ? 'event' : m.role}${m.hidden ? ' hidden-msg' : ''}" id="m-${m.id}">${messageInner(s, m)}</div>`).join('');
  $$('.msg', box).forEach(placeCaret);
  paintLinks(box); paintPaths(box); paintCarousels(box);
  for (const m of visible) if (m.kind === 'chess') wakeChess(m.id);
  // Another chat opens at its latest message; a redraw of this one stays where you were reading.
  if (follow.chat !== s.id) { follow.chat = s.id; toBottom(box, true); } else if (follow.on) toBottom(box); else box.scrollTop = keep;
  renderRail();
  updateJumpButtons();
  refreshChatFind(); // Find in this chat: its matches again in the redrawn chat
}

// ------------------------------------------------------------------ jump to the first / latest message
// Each button shows only when you're more than about a screen away from that end of the chat.
function updateJumpButtons() {
  const box = $('#messages'); if (!box) return;
  const far = Math.max(240, box.clientHeight * 0.6);
  const fromTop = box.scrollTop;
  const fromBottom = box.scrollHeight - box.clientHeight - box.scrollTop;
  $('#jump-first')?.classList.toggle('show', fromTop > far);
  $('#jump-latest')?.classList.toggle('show', fromBottom > far);
  updateRail();
}

// ------------------------------------------------------------------ prompt rail (after Qwen Chat's)
// One dash per message you sent, down the right edge of the chat; the one you're reading is lit. Hovering the dashes
// opens the list of your messages beside them, and a click scrolls the chat to that message. Rows are the same
// height open or closed, so the dashes never move when the list opens.
const rail = { key: '', active: '', pick: '' }; // pick: the row you clicked (railActive)
function railLabel(m) {
  const text = String(m.content || '').replace(/\s+/g, ' ').trim();
  if (text) return text.slice(0, 160);
  return [...(m.attachments || []).map((a) => a.name), ...(m.quotes || []).map((q) => `↪ ${quoteLabel(q, 60)}`)].filter(Boolean).join(', ').slice(0, 160);
}
// Chapters (mark_chapter, public/turnend.js) are rows of their own among your messages: a small square instead of a
// dash, the chapter's title in the open list. Each row holds the id of the element it jumps to.
function railItems() {
  const out = [];
  for (const m of state.current?.messages || []) {
    if (m.role === 'user' && !m.wake && document.getElementById(`m-${m.id}`)) out.push({ el: `m-${m.id}`, label: railLabel(m), ch: false });
    else if (m.role === 'assistant') for (const tc of m.toolCalls || []) if (tc.name === 'mark_chapter' && document.getElementById(`ch-${tc.id}`)) out.push({ el: `ch-${tc.id}`, label: chapterTitle(tc.args || {}), ch: true, sum: chapterSummary(tc.args || {}) });
  }
  return out;
}
function renderRail() {
  const nav = $('#prompt-rail'); const list = $('#pr-list'); if (!nav || !list) return;
  const items = railItems();
  const key = items.map((x) => `${x.el}\u0001${x.label}`).join('\u0002');
  if (key !== rail.key) {
    rail.key = key; rail.active = ''; rail.pick = '';
    list.innerHTML = items.map((x) => `<button class="pr-row${x.ch ? ' pr-ch' : ''}" data-pr="${esc(x.el)}"${x.sum ? ` title="${esc(x.sum)}" data-keep="title"` : ''}><span class="pr-text notranslate">${esc(x.label)}</span><i class="pr-dash"></i></button>`).join('');
  }
  nav.classList.toggle('hidden', items.length < 2); // one dash has nowhere to jump
}
// Where an element starts inside the scrolled chat (a chapter's divider sits inside its message).
const topIn = (box, el) => el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
// Which row is lit. Each message lights once its top passes the upper third of the view. Messages near the end can
// never get that far (the chat stops scrolling), and short ones used to be skipped or lit wrongly: those light one
// after another over the last stretch of scrolling instead, so every row is reached and the last one at the very
// end (public/railspot.js). A row you clicked stays lit until you scroll yourself.
function railActive(box, rows) {
  const pickEl = rail.pick && document.getElementById(rail.pick);
  if (pickEl && rows.some((r) => r.dataset.pr === rail.pick)) return rail.pick;
  const tops = rows.map((r) => { const el = document.getElementById(r.dataset.pr); return el ? topIn(box, el) : null; });
  const i = railSpot(tops, { scrollTop: box.scrollTop, view: box.clientHeight, max: box.scrollHeight - box.clientHeight });
  return rows[Math.max(0, i)].dataset.pr;
}
function updateRail() {
  const nav = $('#prompt-rail'); const box = $('#messages');
  if (!nav || !box || nav.classList.contains('hidden')) return;
  const rows = $$('.pr-row', nav); if (!rows.length) return;
  const active = railActive(box, rows);
  if (active !== rail.active) {
    rail.active = active;
    rows.forEach((r) => r.classList.toggle('on', r.dataset.pr === active));
  }
  // A long list scrolls inside the rail: keep the lit dash in sight, unless you're browsing the open list.
  const list = $('#pr-list'); const on = rows.find((r) => r.dataset.pr === active);
  if (on && list.scrollHeight > list.clientHeight && !list.matches(':hover, :focus-within')) {
    if (on.offsetTop < list.scrollTop) list.scrollTop = on.offsetTop;
    else if (on.offsetTop + on.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = on.offsetTop + on.offsetHeight - list.clientHeight;
  }
  // Narrow chats: the dashes would sit on top of your messages, so they step aside.
  const msg = $('.msg', box);
  if (msg) {
    const right = msg.getBoundingClientRect().right - parseFloat(getComputedStyle(msg).paddingRight || '0');
    const dash = $('.pr-dash', list);
    if (dash) nav.classList.toggle('cramped', right > dash.getBoundingClientRect().left - 10);
  }
}
// Same feel as the jump buttons: straight to near it, then a short glide, landing with the message near the top.
function jumpToPrompt(id) {
  const box = $('#messages'); const el = document.getElementById(id); if (!box || !el) return;
  const target = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, topIn(box, el) - 16));
  const glide = Math.min(600, box.clientHeight);
  follow.on = false;
  rail.pick = id; // lit until you scroll yourself, even when the chat can't bring it to the top
  updateRail();
  if (Math.abs(box.scrollTop - target) > glide * 2) box.scrollTo({ top: target + (target > box.scrollTop ? -glide : glide), behavior: 'instant' });
  box.scrollTo({ top: target, behavior: 'smooth' });
}
// Long chats: jump straight to near the target, then glide the last bit, so it's quick but you can see where you landed.
function jumpTo(where) {
  const box = $('#messages');
  rail.pick = '';
  const target = where === 'first' ? 0 : box.scrollHeight - box.clientHeight;
  const glide = Math.min(600, box.clientHeight);
  follow.on = where !== 'first';
  if (Math.abs(box.scrollTop - target) > glide * 2) box.scrollTo({ top: where === 'first' ? target + glide : target - glide, behavior: 'instant' });
  box.scrollTo({ top: target, behavior: 'smooth' });
}

const HEROES = ['What are we breaking today?', 'Ready when you are', 'Tell me the bit', 'What’s the plan, boss?', 'Let’s make something'];
function emptyState() {
  const m = activeModel();
  const seed = state.current?.id || '';
  const noModels = !allModels().length;
  const who = state.settings.userName?.trim() ? `, ${state.settings.userName.trim()}` : '';
  const heading = `Good to see you${who}. What’s next?`;
  const chipIsLocal = !!m && isLocalModel(m);
  const chipIsVirtual = !!m && isVirtualModel(m);
  const chipText = !m ? T('No Model') : chipIsLocal ? Tl('local') : chipIsVirtual ? T('Auto Router') : providerName(m.provider);
  const chipTitle = chipIsVirtual ? T('Picks a model per turn by task, vision, tools and offline state') : (m && !chipIsLocal ? T('Answers come from {0}', providerName(m.provider)) : T('Runs on this computer'));
  const chipNoTr = !!(m && !chipIsLocal && !chipIsVirtual);
  return `<div class="empty">
    <div class="ag-hero">
      <img src="/icon.png" alt="" class="ag-mark">
      <h2>${esc(heading)}</h2>
      <div class="ag-sub">
        <span class="chip${chipNoTr ? ' notranslate' : ''}" title="${esc(chipTitle)}" data-keep="title">${esc(chipText)}</span>
        ${state.settings.jokes ? ` · ${esc(pick(TAGLINES, `${seed}t`))}` : ''}
      </div>
    </div>
    ${noModels ? `<p class="err">${esc(T('No models available yet'))} ${esc(T(state.models.ollamaOk ? 'Ollama is running but has no models. Open **Local Models** to get one, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.' : 'Start Ollama, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.', CLOUD_COUNT - 5)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>` : ''}
  </div>`;
}
function startersHtml() {
  const starters = [
    ['Tour this project', 'Look around the working folder, read key files, and explain the architecture.'],
    ['Inspect link / site', 'Use web_interact to open a webpage, extract its main content and links, and summarize it.'],
    ['Reverse engineer (REA)', 'Use REA (Reverse Engineer Anything) on an app or file: ask me which one, then explain what it is built with and how it works.'],
    ['Switch to /goal', '/goal Look through this project for bugs or improvements and fix them cleanly.'],
  ].filter(([t]) => !(isNoProject(state.current) && ['Tour this project', 'Switch to /goal'].includes(t))); // No project: nothing to tour or fix
  return starters.map(([t, p]) => `<button class="starter" data-prompt="${esc(p)}">${esc(t)}</button>`).join('');
}
// A !command the user ran (runShellEscape): the command, its exit code and its output, open while short.
function shellCardHtml(sh) {
  const out = [sh.stdout, sh.stderr].filter(Boolean).join('\n');
  const status = sh.running ? '<span class="t-status"><span class="spin"></span></span>'
    : sh.error ? `<span class="t-status bad">${esc(Tl('not run'))}</span>`
    : `<span class="t-status ${sh.code === 0 ? 'ok' : 'bad'}">${esc(sh.timedOut ? Tl('timed out') : Tl('exit {0}', sh.code ?? '?'))} <span class="muted">${esc(T('({0}ms)', sh.ms || 0))}</span></span>`;
  const open = sh.running || sh.error || out.length < 2000 ? 'open' : '';
  return `<details class="tool shell-card" ${open}><summary>${ic('terminal', 'inl')}<span class="t-name">${esc(T('Shell'))}</span><span class="t-arg notranslate">$ ${esc(sh.command)}</span>${status}</summary>${sh.error ? `<div class="sub-list">${esc(sh.error)}</div>` : out ? `<pre class="notranslate">${esc(out)}</pre>` : ''}</details>`;
}
// The reasoning trace (public/react.js): the turn an answer ends, from the message before it that you sent.
const traceOpen = new Set(); // answers whose trace is open
function turnRange(s, m) {
  const to = s.messages.indexOf(m);
  let from = to; while (from > 0 && s.messages[from].role !== 'user') from--;
  return { from: from + 1, to: to + 1, ask: s.messages[from]?.role === 'user' ? s.messages[from] : null };
}
// Offered on a turn's last answer once it is over, when there was something on the way to it.
function hasTrace(s, m) {
  const i = s.messages.indexOf(m);
  const next = s.messages.slice(i + 1).find((x) => x.role === 'user' || (x.role === 'assistant' && !x.nudge));
  if (next?.role === 'assistant' || (!next && state.running.has(s.id))) return false;
  const { from, to } = turnRange(s, m);
  return s.messages.slice(from, to).some((x) => x.role === 'assistant' && (x.reasoning || x.toolCalls?.some((t) => !t.harness)));
}
function turnTrace(s, m) {
  const { from, to, ask } = turnRange(s, m);
  const task = ask ? userWords(ask) : '';
  const events = traceOf(s.messages, { from, to, task });
  return { task, events, get html() { return traceHtml(events, traceSummary(events), { esc, T, ic, md: lineMd, iconOf: toolIcon, more: (id) => lineMore.has(id), clean: (t) => cleanLeaks(t, leakNames()) }); } };
}
// ---- Thinking and Search (public/thoughtline.js): thoughts and web look-ups that follow each other are one block, drawn
// by the last message they are in; the messages before it that hold nothing else draw nothing (an empty .msg is not
// shown). A thought, its search, the pages read and the next thought so read as one line, while they come in too.
const lineOpen = new Map(); // a block (the id of its first message) -> opened or closed by you
const lineMore = new Set(); // searches whose sites are all listed
const lineMds = new Map(); // a thought's text -> its HTML: the block is drawn again many times a second
function lineMd(text) {
  if (!lineMds.has(text)) { if (lineMds.size > 300) lineMds.clear(); lineMds.set(text, md(text)); }
  return lineMds.get(text);
}
const leakNames = () => [...Object.keys(TOOL_DEFS), ...MCP_INFO.keys()];
// An answer as it is shown: the thinking a server left inside it apart, made-up tags out (public/leaks.js).
function answerParts(m) {
  const typing = isTyping(m) || (!!m.streaming && typed.has(m));
  const { think, text } = splitThink(shownText(m));
  return { think, text: cleanLeaks(text, leakNames(), { hold: typing }) };
}
const spinNow = () => `<span class="spin" style="animation-delay:-${Math.round(performance.now() % 800)}ms"></span>`;
// A web call that is a step of the line: not one that waits for your OK, or that brought files or a page of its own.
function inLine(s, tc) {
  if (!LINE_TOOLS.has(tc.name) || tc.harness || state.running.get(s.id)?.pending.has(tc.id)) return false;
  const r = toolResult(s, tc);
  return !(r?.media?.length || r?.presentedFiles?.length || r?.mcpApp || r?.inlineArt);
}
// What a message adds to the line: head (before its answer), tail (look-ups after an answer), whole (nothing else in it).
// Kept while nothing in the message changes, so the steps of earlier messages are worked out once.
const lineOwns = new WeakMap(); const stepHtmls = new WeakMap();
function lineOwn(s, m) {
  if (m.role === 'event' ? !LINE_EVENTS.has(m.kind) : m.role !== 'assistant' || m.nudge) return null;
  const calls = (m.toolCalls || []).map((tc) => { const r = toolResult(s, tc); return `${tc.id}:${inLine(s, tc)}:${r ? `${r.ok}${String(r.content || '').length}` : ''}`; });
  const stamp = [state.running.has(s.id), m.pending, m.ok, m.content, String(m.summary || '').length, shownThink(m).length, (m.reasoning || '').length, typed.get(m), m.streaming, m.error, m.stopped, !!m.nextStep, !!m.deliverables, !!m.proof, m.quick?.length, traceOpen.has(m.id), uiLang(), ...calls].join('|');
  const was = lineOwns.get(m);
  if (was?.stamp === stamp) return was.own;
  const own = lineOwnNow(s, m); lineOwns.set(m, { stamp, own });
  return own;
}
function lineOwnNow(s, m) {
  const running = state.running.has(s.id);
  if (m.role === 'event') return LINE_EVENTS.has(m.kind) ? { head: messageSteps(m, { running }), tail: [], whole: true } : null;
  if (m.role !== 'assistant' || m.nudge) return null;
  const calls = m.toolCalls || []; const web = calls.length > 0 && calls.every((tc) => inLine(s, tc));
  const { think, text } = answerParts(m);
  // The sentence a model writes before it searches says what the search is for: a thought, not an answer.
  const told = web && !!text && text.length <= 280 && !/\n\s*\n|```|^\s*(?:[-*#|]|\d+\.)\s/m.test(text) && !m.heartbeat && !m.harnessAnswer;
  const thought = [shownThink(m), think, told ? text : ''].filter((x) => String(x || '').trim()).join('\n\n');
  const o = { running, result: (tc) => toolResult(s, tc), thought };
  const flagged = (tc, steps) => { const f = dataFlagHtml(toolResult(s, tc)); if (f && steps.length) steps[steps.length - 1].flag = f; return steps; };
  const thoughts = messageSteps({ ...m, toolCalls: [] }, o);
  const looks = calls.filter((tc) => inLine(s, tc)).flatMap((tc) => flagged(tc, messageSteps({ role: 'assistant', toolCalls: [tc] }, { ...o, thought: '' })));
  const answer = !!text && !told;
  return {
    head: answer ? thoughts : [...thoughts, ...looks], tail: answer ? looks : [], answer,
    whole: web && !answer && !m.error && !m.stopped && !m.nextStep && !m.deliverables && !m.proof && !m.quick?.length && !traceOpen.has(m.id),
  };
}
// The block a message draws: { hidden } when the next message draws its steps, { steps, key } otherwise.
function lineOf(s, m) {
  const own = lineOwn(s, m); if (!own) return null;
  const list = s.messages; const i = list.indexOf(m);
  if (own.whole && i >= 0) {
    const next = list.slice(i + 1).find((x) => x.role !== 'tool');
    if (next && !!next.hidden === !!m.hidden && lineOwn(s, next)) return { ...own, hidden: true };
  }
  let key = m.id; let steps = own.head;
  for (let j = i - 1; j >= 0; j--) {
    const p = list[j]; if (p.role === 'tool') continue;
    const o = !!p.hidden === !!m.hidden ? lineOwn(s, p) : null;
    if (!o?.whole) break;
    steps = [...o.head, ...steps]; key = p.id;
  }
  return { ...own, key, steps: joinReads(steps) };
}
function lineBlock(steps, key, { live = false, typing = false } = {}) {
  if (!steps.length) return '';
  if (live && typing && steps.at(-1).kind === 'thought') steps = [...steps.slice(0, -1), { ...steps.at(-1), typing: true, state: 'run' }];
  return lineHtml(steps, { key, live, cache: stepHtmls, open: lineOpen.get(key) ?? live, esc, T, ic, md: lineMd, time: traceTime, more: (id) => lineMore.has(id), spin: spinNow });
}
// After a message came or went: the ones before it draw their steps, or leave them to it.
function syncLine(s) {
  if (!s || state.current?.id !== s.id) return;
  for (const m of s.messages.slice(-16)) {
    if (m.role === 'tool' || m.role === 'user') continue;
    const el = document.getElementById(`m-${m.id}`); if (!el) continue;
    if (!!lineOf(s, m)?.hidden !== !el.childElementCount) updateMessageEl(s, m);
  }
}
function dropMessageEl(id) { document.getElementById(`m-${id}`)?.remove(); syncLine(state.current); }
document.addEventListener('click', (e) => {
  const head = e.target.closest?.('.tl > summary');
  if (head) { const d = head.parentElement; lineOpen.set(d.dataset.tl, !d.open); return; }
  const more = e.target.closest?.('[data-tl-more]'); if (!more) return;
  e.preventDefault(); lineMore.add(more.dataset.tlMore);
  const s = state.current; const m = s?.messages.find((x) => `m-${x.id}` === more.closest('.msg')?.id);
  if (m) updateMessageEl(s, m);
});
function messageInner(s, m) {
  if (m.unseen) return ''; // (harnessNudge: only the model reads it)
  if (m.role === 'event') {
    const line = lineOf(s, m);
    if (line) return line.hidden ? '' : lineBlock(line.steps, line.key, { live: !!m.pending && state.running.has(s.id) });
    if (m.kind === 'chess') return chessCardHtml(m, s);
    if (m.kind === 'interrupted') return `<div class="muted ev-line">${ic('alert', 'inl')} ${esc(T(m.content))}</div>`;
    if (m.kind === 'fork') return `<div class="muted ev-line fork-done" data-fork="${esc(m.forkId || '')}">${ic('git-branch', 'inl')} ${esc(T('The chat “{0}” finished', m.content))}</div>`;
    if (m.kind === 'spendcap') return `<div class="ev-line spend-line">${ic('alert', 'inl')} ${esc(T(m.content))}${m.detail ? ` <span class="muted notranslate">${esc(m.detail)}</span>` : ''}</div>`;
    // A message sent while the AI worked, where it read it: your words, so it looks like one of yours.
    if (m.kind === 'steer' && m.steer === 'message') return `<div class="sent-mid"><div class="bubble">${userTextHtml(m.content)}</div><div class="meta"><span>${esc(T('Sent while it worked'))} · ${new Date(m.ts).toLocaleTimeString(timeLocale(), { hour: '2-digit', minute: '2-digit' })}</span></div></div>`;
    if (m.kind === 'steer') return `<div class="steer-ev">${ic(m.steer === 'inject' ? 'plus' : 'compass', 'inl')}<b>${esc(T(m.steer === 'inject' ? 'Added Context' : 'Steered'))}</b><span class="steer-text">${esc(m.content)}</span></div>`;
    if (m.kind === 'studio') {
      if (m.pending && !state.running.has(s.id)) return ''; // the app closed mid-step
      if (m.pending) { const w = STUDIO_WORKING[m.what] || NOTE_WORKING[m.what] || ['Working', '']; return `<div class="status-line"><span class="spin"></span><b class="shimmer">${esc(w[0])}</b><span class="st-detail">${esc(m.detail || w[1])}</span></div>`; }
      return studioCard(m.studio);
    }
    if (m.kind === 'compact' && m.pending) return '<div class="status-line"><span class="spin"></span><b class="shimmer">Compacting</b><span class="st-detail">folding older messages into a summary to free context</span></div>';
    // (a summary of folded messages is the AI's own words, shown as Markdown; anything else as it is)
    return `<details class="think"><summary>${ic('layers', 'inl')} ${esc(m.content)}</summary>${m.kind === 'compact' ? `<div class="think-body md">${md(m.summary || '')}</div>` : `<div class="think-body">${esc(m.summary || '')}</div>`}</details>`;
  }
  if (m.role === 'user' && m.shell) return shellCardHtml(m.shell);
  if (m.role === 'user' && m.wake) return `<div class="muted ev-line wake-ev">${ic('git-branch', 'inl')} ${esc(T('Carrying on with what those chats found'))}</div>`;
  if (m.role === 'user') {
    // Each picture with its number under it (Image 1, Image 2… in the order they were attached in this chat: the
    // hidden picture numbers plugin, public/plugins/imagetags.js); a video read frame by frame opens its frames.
    const nums = (m.attachments || []).some((a) => a.kind === 'image') ? numberImages(s.messages) : null;
    const imgs = (m.attachments || []).filter((a) => a.kind === 'image').map((a) => `<figure class="att-fig"><img src="data:${esc(a.mime)};base64,${a.data}" alt="${esc(a.name)}" title="${esc(a.name)}">${nums?.get(a) ? `<figcaption>${esc(T('Image {0}', nums.get(a)))}</figcaption>` : ''}</figure>`).join('');
    const files = (m.attachments || []).filter((a) => a.kind !== 'image').map((a) => `<span class="file-pill">${ic(a.kind === 'video' ? 'film' : a.kind === 'audio' ? 'music' : 'file', 'inl')} <span class="notranslate">${esc(a.name)}</span>${a.kind === 'video' && a.duration > 0 ? ` · ${fmtClock(mediaLen(a.duration))}` : ''}${a.kind === 'audio' ? soundInfo(a) : ''}${a.kind === 'text' ? textInfo(a) : ''}${a.kind === 'video' && a.fps && a.frames?.length ? ` · <button type="button" class="pill-link" data-frames="${esc(m.id)}|${esc(a.id || '')}">${esc(many(numberedFrames(a).length, '1 frame', '{0} frames'))}</button>` : ''}${a.soundPic ? ` · <button type="button" class="pill-link" data-soundpic="${esc(m.id)}|${esc(a.id || '')}">${esc(T('Sound Picture'))}</button>` : ''}</span>`).join('');
    // What it quoted (Ask about this / Quote): a line above it, like a reply; a click goes back to where it came from.
    const quotes = (m.quotes || []).map((q, i) => `<button type="button" class="msg-quote" data-quote-go="${esc(m.id)}|${i}" title="${esc(T('Show Where This Is From'))}">${ic('reply')}<span class="notranslate">${esc(quoteLabel(q, 90))}</span></button>`).join('');
    return `${quotes}${imgs || files ? `<div class="attach-thumbs">${imgs}${files}</div>` : ''}
      ${m.content ? `<div class="bubble">${userTextHtml(m.content)}</div>` : ''}
      <div class="meta"><span>${new Date(m.ts).toLocaleTimeString(timeLocale(), { hour: '2-digit', minute: '2-digit' })}</span>
        <button data-act="copy">Copy</button><button data-act="quote" title="Ask about this message in your next one">Quote</button>${state.running.has(s.id) ? '' : '<button data-act="edit">Edit</button><button data-act="fork" title="New chat with everything up to here">Fork</button>'}${branchNav(s, m)}</div>`;
  }
  // assistant
  let h = '';
  // While the model is still sending, the text stays "being typed" even when the typewriter has caught up: switching
  // in and out of it between bursts made the caret, the height and the optical fixes flicker many times a second.
  const thinkTyping = isThinkTyping(m) || (!!m.streaming && !m.content && typedThink.has(m) && !!m.reasoning);
  const thinkingNow = (m.streaming && !m.content && !(m.toolCalls || []).length) || thinkTyping;
  const line = lineOf(s, m);
  if (line?.hidden) return '';
  const shown = thinkTyping || (line && !line.answer) ? '' : answerParts(m).text;
  const typingNow = isTyping(m) || (!!m.streaming && typed.has(m) && !!shown);
  const lineLive = state.running.has(s.id) && !shown && !m.error && !m.stopped && s.messages.findLast((x) => x.role !== 'tool') === m;
  if (line) h += lineBlock(line.steps, line.key, { live: lineLive, typing: thinkingNow });
  if (shown) h += `<div class="md body${typingNow ? ' typing-live' : ''}">${withMessage(s, m, typingNow, () => md(typingNow ? holdOpenFence(shown) : shown))}</div>`; // a half-typed closing ``` would show as one more code line
  if (m.quick?.length && s.messages.at(-1)?.id === m.id && !state.running.has(s.id)) h += `<div class="quick-opts">${m.quick.map((o) => `<button class="btn small" data-quick-send="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  if (line?.tail.length) h += lineBlock(joinReads(line.tail), `${m.id}-after`, { live: false });
  for (const tc of m.toolCalls || []) if (!line || !inLine(s, tc)) h += toolCard(s, tc) + dataFlagHtml(toolResult(s, tc));
  const live = liveStatus(s, m);
  if (live) h += `<div class="status-line"><span class="spin" style="animation-delay:-${Math.round(performance.now() % 800)}ms"></span><b class="shimmer" style="animation-delay:-${Math.round(performance.now() % 1600)}ms">${esc(live[0])}</b>${live[1] ? `<span class="st-detail">${esc(live[1])}</span>` : ''}</div>`;  if (m.error) h += `<div class="err">${ic('alert', 'inl')} ${esc(m.error)}</div>`;
  if (m.stopped) h += `<div class="muted" style="font-size:13px">${ic('stop', 'inl')} Stopped. Heckled off stage.</div>`;
  h += turnTasksHtml(s, m); // the task list, pinned under the newest answer
  if (m.deliverables && !m.streaming && !typingNow) h += deliverablesHtml(m.deliverables, { esc, T, ic, undo: !m.deliverables.undone && !state.running.has(s.id) && s.messages.filter((x) => x.deliverables).at(-1)?.id === m.id });
  if (!m.streaming && !typingNow) h += proofHtml(m) + nextStepHtml(s, m);
  if (!m.streaming && !typingNow && traceOpen.has(m.id)) h += turnTrace(s, m).html;
  if (!m.streaming && !typingNow) {
    const isLast = s.messages.filter((x) => x.role === 'assistant').at(-1)?.id === m.id;
    const tokens = m.usage ? ` · ${num((m.usage.prompt || 0) + (m.usage.completion || 0))} tokens${m.usage.tps ? ` · ${m.usage.tps} tok/s` : ''}`.replace(/[\d.]+(?= tok\/s)/, (x) => num(x)) : ''; // (42.5 tok/s, or 42,5)
    const at = m.ts;
    const age = at ? `<span class="msg-age" data-ts="${at}" title="${esc(new Date(at).toLocaleString(timeLocale()))}">${agoText(at)}</span>` : '';
    h += `<div class="meta"><span><span class="notranslate">${esc(!m.model?.provider || m.model.provider === 'studio' ? T(m.model?.name || '') : m.model?.name || '')}</span>${tokens}</span>${confBadge(m)}<button data-act="copy">Copy</button>${m.content ? '<button data-act="quote" title="Ask about this message in your next one">Quote</button>' : ''}${m.content && !state.running.has(s.id) ? '<button data-act="saveas">Save As…</button>' : ''}${hasTrace(s, m) ? `<button data-act="trace" aria-expanded="${traceOpen.has(m.id)}" title="${esc(T('What the AI thought, did and saw, step by step'))}">${esc(T('Trace'))}</button>` : ''}${isLast && !state.running.has(s.id) ? `<button data-act="regen">Retry</button><button class="meta-chev" data-act="regen-with" data-pop title="Retry with Another Model" aria-label="Retry with Another Model">${ic('chev')}</button>` : ''}${state.running.has(s.id) ? '' : '<button data-act="fork" title="New chat with everything up to here">Fork</button>'}${branchNav(s, m)}${age}</div>`;
  }
  return h;
}

const READ_TOOLS = new Set(['lsp', 'repo_map', 'read_database', 'list_dir', 'read_file', 'search_files', 'find_files', 'web_fetch', 'web_search', 'web_interact', FIND_IMAGES_TOOL, 'batch_tools', 'use_skill', 'find_guide', 'find_tool', 'search_chats', 'read_chat', 'read_chat_notes', 'roll_dice', 'flip_coin', 'calculate', 'detect_palette', 'read_image_text', 'look_at_image', 'pick_color', 'listen_to_sound', VIEW_IMAGE_TOOL, ...VIDEO_TOOLS]);
// (The video tools only read the chat's own attachments again: never asked about, like search_chats.)
const CLIENT_TOOLS = new Set(['start_session', 'wrap_up', 'mark_chapter', 'hand_off_task', 'todo_write', 'ask_user', 'submit_plan', 'remember', 'schedule_task', 'search_chats', 'read_chat', 'read_chat_notes', 'find_tool', 'memory_list', 'memory_read', 'memory_write', 'memory_forget', 'send_message', 'task_board', 'schedule_wakeup', 'manage_automations', VIEW_IMAGE_TOOL, ...VIDEO_TOOLS]);
const VIDEO_TOOL_SET = new Set(VIDEO_TOOLS); // the hidden video tools (public/plugins/videotools.js, runVideoTool)
// (Updates download too: npm update, git pull, cargo update… A script that downloads, like an update.bat that runs
// npm install, is caught by the server, which reads the script, and then asked about the same way.)
const DOWNLOAD_RE = /\b(Invoke-WebRequest|Invoke-RestMethod|iwr|wget|Start-BitsTransfer|aria2c|axel|youtube-dl|yt-dlp)\b|\bcurl(\.exe)?\b[^\n]*(\s-[oO]\s|\s--output|\s--remote-name|\|\s*(sh|bash|pwsh|powershell|iex))|\b(npm|pnpm|yarn|bun)\s+(install|i|add|dlx|create|update|upgrade|up)\b|\bnpx\s|\bpip3?\s+(install|download)\b|\bpython\s+-m\s+pip\s+install\b|\b(winget|choco|scoop)\s+install\b|\bollama\s+pull\b|\bgit\s+(clone|pull|fetch)\b|\bcargo\s+(install|update|fetch|add)\b|\bdotnet\s+(restore|add\s+package|tool\s+install)\b|\bgo\s+(get|install|mod\s+download)\b|\bflutter\s+pub\s+(get|upgrade)\b|\bcomposer\s+(install|update|require)\b|\bgem\s+install\b|\bconda\s+install\b/i;
function isDownloadToolCall(tc) {
  if (!tc) return false;
  if (tc.needs) return true; // the program it works with has to be downloaded first (FFmpeg for edit_media)
  const a = tc.args || {};
  if (tc.name === 'run_command' || (tc.name === 'manage_task' && a.action === 'start')) {
    const cmd = String(a.command || '');
    return astIsDownload(cmd) || DOWNLOAD_RE.test(cmd);
  }
  if (tc.name === 'manage_mcp' && a.action === 'add') {
    const line = [a.command, ...(Array.isArray(a.args) ? a.args : [])].filter(Boolean).join(' ');
    return !/\bmcp-remote(?:@|\s|$)/i.test(line) && (astIsDownload(line) || DOWNLOAD_RE.test(line)); // mcp-remote is kept as a direct URL server: nothing runs
  }
  return false;
}

function toolResult(s, tc) { return s.messages.find((x) => x.role === 'tool' && x.toolCallId === tc.id); }

// A video tool's call in a few words: "clip.mp4 #12 top half", "clip.mp4 #10 → #14", "clip.mp4 2.00 s → 3.00 s".
function videoArgPreview(tc) {
  const a = tc.args || {};
  const at = (f, t) => (f != null && String(f).trim() !== '' ? `#${String(f).replace(/^#/, '')}` : t != null && String(t).trim() !== '' ? secs(parseFloat(t) || 0) : '');
  const when = tc.name === 'inspect_frame' ? at(a.frame, a.time) : [at(a.from_frame, a.from_time), at(a.to_frame, a.to_time)].filter(Boolean).join(' → ');
  return [a.video, when, a.region].filter((x) => x != null && String(x).trim() !== '').join(' ');
}
function argPreview(tc) {
  const a = tc.args || {};
  if (VIDEO_TOOL_SET.has(tc.name)) return videoArgPreview(tc);
  return a.command || a.command_args || a.dice || a.expression || a.deck?.title || a.document?.title || a.workbook?.title || a.image || a.path || a.title || a.name || a.pattern || a.query || a.url || a.action || a.question || a.text || (a._raw ? String(a._raw).slice(0, 80) : '') || '';
}

// The tool calls a run_code script made (server.js run_code, meta.nestedCalls): one line each, under its card.
const fmtMs = (ms) => spanText(Math.max(0, Math.round(ms || 0))) || spanText(0);
function nestedCallsHtml(list, running) {
  const rows = list.map((c) => {
    const st = c.state !== 'done' ? `<span class="t-status wait">${esc(Tl(running ? 'running…' : 'stopped'))}</span>`
      : c.ok === false ? `<span class="t-status bad">${esc(Tl('failed'))}</span>` : `<span class="t-status ok">${esc(fmtMs(c.ms))}</span>`;
    const arg = c.ok === false && c.error ? `${c.preview ? `${c.preview} · ` : ''}${c.error}` : c.preview || '';
    return `<div class="sub-line"><span class="t-name">${esc(c.name)}</span><span class="t-arg" title="${esc(arg)}">${esc(arg)}</span>${st}</div>`;
  }).join('');
  return `<div class="sub-list nested-calls"><div class="nested-head">${esc(list.length === 1 ? T('1 tool call inside') : T('{0} tool calls inside', list.length))}</div>${rows}</div>`;
}
// ---- Chats a model starts (start_session, public/forks.js) and models running at the same time.
// The started chat runs in this window like any chat (sendPromptTo); its card in the parent shows its state live.
function forkSetup(s) {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const setup = {
    workspace: s.workspace, noFolder: !!s.noFolder, noProject: !!s.noProject,
    environmentId: s.environmentId, environmentName: s.environmentName, environmentWs: s.environmentWs,
    checkoutMode: s.checkoutMode, model: s.model ? { ...s.model } : s.model, mode: s.mode, think: s.think, permission: s.permission,
    addedFolders: clone(s.addedFolders || []), envFolders: clone(s.envFolders || []), summary: s.summary || '', todos: clone(s.todos || []),
    asked: clone(s.asked || []), keptRules: clone(s.keptRules || []), compactNotes: s.compactNotes ? clone(s.compactNotes) : undefined, notesFiles: s.notesFiles ? [...s.notesFiles] : undefined, mediaRatio: s.mediaRatio || undefined,
  };
  for (const k of Object.keys(setup)) if (setup[k] === undefined) delete setup[k];
  return setup;
}
async function startSessionTool(s, tc, run, asst) {
  const a = tc.args || {};
  if (s.startedBy || s.subagent) return { ok: false, output: NO_CHAINS_TEXT };
  if (lastUserMsg(s)?.wake) return { ok: false, output: 'Not started: this turn is the one Comedy Harness started by itself after your chats finished, and it starts no chats. Do the work here, or tell the user it could run separately.' };
  const title = String(a.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const task = String(a.task || '').trim();
  if (!title || !task) return { ok: false, output: 'Error: start_session needs a title and a task (the complete brief).' };
  const fork = String(a.context || '') === 'fork';
  const live = (s.forks || []).filter((id) => isRunning(id));
  if (live.length >= MAX_FORKS) return { ok: false, output: `Not started: ${live.length} chats you started are still running (at most ${MAX_FORKS} at a time). Wait for one to finish, or do this here.` };
  // The user's OK: a "Suggested Task" card, unless the chat's permission is Turbo (the same rule as the other tools
  // that act on their own; "Always allow start_session in this chat" from earlier counts too).
  const ctx = approvalContext(s, tc);
  if (!(ctx.preset === 'all' || (ctx.grants || []).includes('start_session') || ctx.rule?.decision === 'allow')) {
    if (ctx.preset === 'dontask') return { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` };
    const answer = await waitFor(s, tc, run, asst);
    if (answer === 'here') { tc.choice = 'here'; return { ok: true, output: HERE_TEXT }; }
    if (answer !== 'once') { tc.choice = 'dismissed'; return { ok: false, denied: true, output: DISMISSED_TEXT }; }
  }
  const child = makeSession({ ...forkSetup(s), mode: ['agent', 'goal', 'boost'].includes(s.mode) ? s.mode : 'agent', title, forkedFrom: fork ? s.id : undefined, startedBy: { id: s.id, title: shownTitle(s.title) } });
  if (!child.forkedFrom) delete child.forkedFrom;
  if (fork) {
    const upTo = s.messages.lastIndexOf(asst); // the conversation up to this reply, without the call that starts it
    child.messages = JSON.parse(JSON.stringify(s.messages.slice(0, upTo < 0 ? s.messages.length : upTo))).map((m) => { delete m.branch; delete m.streaming; delete m.checking; return m; });
  } else child.summary = '';
  state.loaded.set(child.id, child);
  s.forks = [...(s.forks || []), child.id];
  tc.forkId = child.id;
  touch(s);
  sendPromptTo(child, startBrief({ parentTitle: shownTitle(s.title), task, fork }));
  ensureForkTicker();
  return { ok: true, output: startedText(title, fork ? 'fork' : 'fresh') };
}
// hand_off_task (public/turnend.js): the user asked something unrelated while the job ran (a steer), so the job moves
// to its own chat: a fork of this one up to the moment the message came, with the remaining plan and the open tasks.
// The same OK as start_session (a card, unless Turbo), the same limits (3 at a time, none from a started chat).
async function handOffTool(s, tc, run, asst) {
  const a = tc.args || {};
  if (s.startedBy || s.subagent) return { ok: false, output: NO_CHAINS_TEXT };
  const title = String(a.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const plan = String(a.remaining_plan || a.plan || '').trim();
  if (!title || !plan) return { ok: false, output: 'Error: hand_off_task needs a title and remaining_plan (what is left of the job).' };
  const live = (s.forks || []).filter((id) => isRunning(id));
  if (live.length >= MAX_FORKS) return { ok: false, output: `Not moved: ${live.length} chats you started are still running (at most ${MAX_FORKS} at a time). Answer the new message briefly, then go on with the job here.` };
  const ctx = approvalContext(s, tc);
  if (!(ctx.preset === 'all' || (ctx.grants || []).includes('hand_off_task') || ctx.rule?.decision === 'allow')) {
    if (ctx.preset === 'dontask') return { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` };
    const answer = await waitFor(s, tc, run, asst);
    if (answer === 'here') { tc.choice = 'kept'; return { ok: true, output: KEPT_TEXT }; }
    if (answer !== 'once') { tc.choice = 'kept'; return { ok: true, output: KEPT_TEXT }; }
  }
  // Up to the user's new message (the first one this turn read while it worked), so the new chat does not answer it.
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const steerAt = s.messages.findIndex((m, i) => i > lastUser && m.role === 'event' && m.kind === 'steer');
  const upTo = steerAt > 0 ? steerAt : s.messages.lastIndexOf(asst);
  const open = openSteps(s.todos || []);
  const child = makeSession({ ...forkSetup(s), todos: JSON.parse(JSON.stringify(open)), mode: ['agent', 'goal', 'boost'].includes(s.mode) ? s.mode : 'agent', title, forkedFrom: s.id, startedBy: { id: s.id, title: shownTitle(s.title) }, handedOver: true });
  child.messages = JSON.parse(JSON.stringify(s.messages.slice(0, upTo < 0 ? s.messages.length : upTo))).map((m) => { delete m.branch; delete m.streaming; delete m.checking; delete m.nextStep; return m; });
  state.loaded.set(child.id, child);
  s.forks = [...(s.forks || []), child.id];
  tc.forkId = child.id;
  s.todos = []; // the job's tasks went with it
  touch(s); renderAuxPane();
  sendPromptTo(child, handOffBrief({ parentTitle: shownTitle(s.title), plan, todos: open }));
  ensureForkTicker();
  return { ok: true, output: HANDED_TEXT(title) };
}
// What a started chat is doing: [state, text] for its card.
function forkState(id) {
  const c = state.loaded.get(id);
  const away = !state.running.has(id) && remoteRuns.get(id); // running in another window or the terminal
  if (away) return ['run', remoteWhere(away)];
  if (!c) return state.sessions.some((x) => x.id === id) ? ['done', T('Finished')] : ['gone', T('Not open in this window')]; // after a reload: its saved summary
  const run = state.running.get(id);
  if (run) {
    const last = [...c.messages].reverse().find((m) => m.role === 'assistant');
    const st = last ? liveStatus(c, last) : null;
    if (run.pending.size) return ['wait', T('Waiting for your OK')];
    return ['run', st ? `${T(st[0])} ${T(st[1] || '')}`.trim() : T('Working')];
  }
  const answer = [...c.messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
  const first = String(answer).replace(/[#*_`>]/g, '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  return ['done', first ? first.slice(0, 140) : T('Finished')];
}
function forkCardInner(id, fallbackTitle = '') {
  const c = state.loaded.get(id) || state.sessions.find((x) => x.id === id); // open in this window, or its saved summary
  const [st, text] = forkState(id);
  const model = c ? (modelInfo(c.model)?.label || c.model?.name || '') : '';
  return `<span class="fk-main"><b class="notranslate">${esc(c ? shownTitle(c.title) : fallbackTitle || T('Untitled'))}</b><span class="fk-status${st === 'done' ? ' notranslate' : ''}">${esc(text)}</span></span><span class="fk-model notranslate">${esc(model)}</span><span class="fk-dot ${st}"></span>${ic('chev', 'fk-chev')}`;
}
function sessionCard(s, tc, res, pending) {
  const a = tc.args || {};
  const handoff = tc.name === 'hand_off_task';
  if (pending) {
    const fork = handoff || String(a.context || '') === 'fork';
    return `<div class="suggest-card" data-tc="${esc(tc.id)}"><div class="sg-head">${esc(T(handoff ? 'Move this job to its own chat?' : 'Suggested Task'))}${handoff ? '' : `<button class="sg-x" data-approve="deny" title="${esc(T('Dismiss'))}">${ic('x')}</button>`}</div>
      <div class="sg-title notranslate">${esc(String(a.title || ''))}</div><div class="sg-task notranslate">${esc(String((handoff ? a.remaining_plan : a.task) || '').slice(0, 600))}</div>
      <div class="sg-actions"><span class="sg-kind">${esc(T(fork ? 'Forks this chat' : 'Starts fresh'))}</span><span class="sg-grow"></span><button class="btn small" data-approve="here">${esc(T(handoff ? 'Keep It Here' : 'Do It Here'))}</button><button class="btn primary small" data-approve="once">${esc(T(handoff ? 'Move It' : 'Start Session'))}</button></div></div>`;
  }
  if (tc.forkId) return `<div class="fork-card" data-fork="${esc(tc.forkId)}" data-fork-title="${esc(String(a.title || ''))}" role="button" tabindex="0" title="${esc(T('Open This Chat'))}">${forkCardInner(tc.forkId, String(a.title || ''))}</div>`;
  const said = tc.choice === 'kept' ? T('Kept in this chat') : tc.choice === 'here' ? T('You chose to do it here') : tc.choice === 'dismissed' ? T('Dismissed') : res?.ok === false ? T('Not started') : '';
  return `<div class="sub-line fork-note">${ic('git-branch', 'inl')} <span class="t-name notranslate">${esc(String(a.title || ''))}</span>${said ? `<span class="t-status ${tc.choice === 'here' ? 'ok' : 'bad'}">${esc(said)}</span>` : ''}</div>`;
}
// The cards follow their chats while any of them runs.
let forkTicker = 0;
function ensureForkTicker() {
  if (forkTicker) return;
  forkTicker = setInterval(() => {
    const cards = document.querySelectorAll('.fork-card[data-fork]');
    for (const el of cards) { const html = forkCardInner(el.dataset.fork, el.dataset.forkTitle || ''); if (el.innerHTML !== html) el.innerHTML = html; }
    if (!cards.length && ![...state.running.keys()].some((id) => state.loaded.get(id)?.startedBy) && !remoteRuns.size) { clearInterval(forkTicker); forkTicker = 0; }
  }, 1500);
}
// Each step of a turn says what runs where, and gets the others in this project (lib/runningjobs.js).
const othersRunning = new Map(); // chat id -> [entries]
async function beatRunning(s, run, model) {
  if (s.subagent) return;
  const open = (s.todos || []).find((t) => t.status === 'in_progress')?.content;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const what = open || (run.tool ? `using ${run.tool.name}` : '') || (lastUser ? taskGoal([userWords(lastUser).replace(/^\[Started by the AI[^\]]*\]\s*/, '')]) : ''); // a started chat: its task, not the header of its brief
  try {
    const r = await api('/api/running', { method: 'POST', body: JSON.stringify({ id: s.id, title: shownTitle(s.title), workspace: s.noFolder ? '' : s.workspace || '', model: model?.label || model?.name || '', what, startedBy: s.startedBy?.title || '' }) });
    othersRunning.set(s.id, Array.isArray(r?.others) ? r.others : []);
  } catch { othersRunning.delete(s.id); }
}
function endRunning(s) {
  if (s.subagent) return;
  othersRunning.delete(s.id);
  api('/api/running', { method: 'POST', body: JSON.stringify({ id: s.id, end: true }) }).catch(() => {});
  // A chat a model started: its parent hears that it finished (shown, and read by its model at its next step).
  if (s.startedBy?.id) {
    const parent = state.loaded.get(s.startedBy.id);
    const answer = [...s.messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
    if (parent) {
      (parent.forksDone ||= []).push({ title: shownTitle(s.title), output: String(answer).slice(0, 3000) });
      const ev = { id: uid(), role: 'event', kind: 'fork', content: shownTitle(s.title), forkId: s.id, ts: Date.now() };
      parent.messages.push(ev);
      if (state.current?.id === parent.id) appendMessageEl(parent, ev);
      touch(parent);
      setTimeout(() => wakeParent(parent), 0); // every one of them done and the parent idle: it goes on by itself (Step 6)
    }
  }
}
// The task list (todo_write), pinned under the chat's newest answer while the job runs, and under its last answer once
// the turn that wrote it is done: each step with its state, ticking off as it goes. A long list, or a long answer,
// shows only the step it is on; a click opens the whole list (remembered per chat until the app restarts).
const tasksOpen = new Map(); // chat id -> true (opened) / false (closed by you)
// The answer the turn's cards hang under: while it runs, the newest answer; once it is done, its last answer with the
// next-step box or with words (the reviewer's card can come after it), so the box, the task list and the files card
// stay together under the answer you read.
function cardAnchor(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const turn = s.messages.slice(lastUser + 1).filter((m) => m.role === 'assistant' && !m.nudge);
  if (state.running.has(s.id)) return turn.at(-1) || null;
  return [...turn].reverse().find((m) => m.nextStep) || [...turn].reverse().find((m) => String(m.content || '').trim()) || turn.at(-1) || null;
}
function turnTasksHtml(s, m) {
  const todos = (s.todos || []).filter((t) => t?.content);
  if (!todos.length || s.subagent) return '';
  if (cardAnchor(s)?.id !== m.id) return '';
  const lastUser = s.messages.map((x) => x.role).lastIndexOf('user');
  const wrote = s.messages.slice(lastUser + 1).some((x) => (x.toolCalls || []).some((t) => t.name === 'todo_write'));
  if (!state.running.has(s.id) && !wrote) return '';
  const counts = stepCounts(todos);
  const cur = todos.find((t) => t.status === 'in_progress') || todos.find((t) => isOpen(t));
  const auto = todos.length <= 6 && String(m.content || '').length < 1500 && state.running.has(s.id);
  const open = tasksOpen.has(s.id) ? tasksOpen.get(s.id) : auto;
  const row = (t) => `<div class="tt-row st-${esc(t.status || 'pending')}"><span class="tt-mark">${t.status === 'completed' ? ic('tick') : t.status === 'skipped' ? '<i class="dash"></i>' : ''}</span><span class="tt-text notranslate">${esc(t.content)}${t.status === 'skipped' && t.reason ? ` <small class="tt-reason">· ${esc(t.reason)}</small>` : ''}</span></div>`;
  const rows = open ? todos.map(row).join('') : cur ? row(cur) : '';
  const skippedNote = counts.skipped ? ` · ${T('{0} skipped', counts.skipped)}` : '';
  return `<div class="turn-tasks${open ? ' open' : ''}"><button type="button" class="tt-head" data-tasks-toggle><b>${esc(T('Tasks'))}</b><span class="tt-count">${esc(T('{0} of {1} done', counts.done, counts.total) + skippedNote)}</span>${ic('chev', 'tt-chev')}</button>${rows ? `<div class="tt-list">${rows}</div>` : ''}</div>`;
}
document.addEventListener('click', (e) => {
  const head = e.target.closest?.('[data-tasks-toggle]'); if (!head || !state.current) return;
  const s = state.current;
  const box = head.closest('.turn-tasks');
  tasksOpen.set(s.id, !box.classList.contains('open'));
  const msg = head.closest('.msg'); const m = msg && s.messages.find((x) => `m-${x.id}` === msg.id);
  if (m) box.outerHTML = turnTasksHtml(s, m);
});
// ask_user cards, safety data-flag banner, sleep timer card and plan note annotations (public/askcards.js)
const { dataFlagHtml, askPicks, askMany, askManyState, askManyAnswer, askCard, askCardClick, sleepCard, planWithNotes, planClick } = createAskCards({
  $, $$, esc, ic: (...a) => ic(...a), mdi, getState: () => state,
  toolResult: (...a) => toolResult(...a), touch: (...a) => touch(...a), updateMessageEl: (...a) => updateMessageEl(...a),
});
// What a card for a call that changes something this page keeps says: the memory or automation itself, not its id.
function keptThing(s, tc) {
  const a = tc.args || {};
  if (['remember', 'memory_write', 'memory_forget'].includes(tc.name)) { const old = (state.settings.memories || []).find((x) => x.id === a.id)?.text; return [old && `- ${old}`, tc.name !== 'memory_forget' && `+ ${a.text || ''}`].filter(Boolean).join('\n'); }
  if (tc.name === 'manage_automations') { const it = (state.settings.automations || []).find((x) => x.id === a.id); const { action: _a, id: _i, ...rest } = a; return [it?.name || a.id, Object.keys(rest).length && JSON.stringify(rest, null, 2)].filter(Boolean).join('\n'); }
  if (tc.name === 'exit_worktree' && s.worktree) return [s.worktree.branch, s.worktree.path].filter(Boolean).join('\n');
  return '';
}
function toolCard(s, tc) {
  const res = toolResult(s, tc);
  const run = state.running.get(s.id);
  const pending = run?.pending.get(tc.id);
  const a = tc.args || {};
  if (tc.ghAsk && run) return ghAskCard(tc); // GitHub CLI is missing for this step (askGitHubCli)
  if (tc.name === 'start_session' || tc.name === 'hand_off_task') return sessionCard(s, tc, res, pending);
  if (tc.name === 'wrap_up') return ''; // drawn as the next-step box under the job's last answer
  if (tc.name === 'start_chess') return ''; // the board itself is the card
  if (tc.name === 'mark_chapter') { const t = chapterTitle(a); return t ? `<div class="chapter-div" id="ch-${esc(tc.id)}"><span class="ch-line"></span><span class="ch-title notranslate">${esc(t)}</span><span class="ch-line"></span></div>` : ''; }

  if (tc.name === 'todo_write') return ''; // the list itself is pinned under the newest answer (turnTasksHtml) and in the side panel
  if (tc.name === VIEW_IMAGE_TOOL) return lookBackCard(s, tc, res);
  if (tc.name === 'ask_user') return askCard(tc, res, pending);
  if (tc.name === 'remember' && !pending) {
    return `<div class="tool-line">${ic('bookmark', 'inl')}<span>${res?.ok === false ? 'Couldn’t save a memory' : `Remembered: ${mdi(String(a.text || '').slice(0, 160))}`}</span></div>`;
  }
  if (tc.name === 'sleep_timer' && !pending) return sleepCard(tc, res);
  if (tc.name === 'schedule_task' && !pending) {
    return `<div class="tool-line">${ic('clock', 'inl')}<span>${res?.ok === false ? 'Couldn’t schedule task' : `Scheduled automation: ${esc(String(a.name || ''))}`}</span></div>`;
  }
  if (tc.name === 'delegate_task') {
    const subs = tc.subCalls || [];
    const st = res ? (res.ok === false ? `<span class="t-status bad">${esc(Tl('failed'))}</span>` : `<span class="t-status ok">${esc(Tl('done'))}</span>`) : run ? `<span class="t-status wait">${esc(Tl('working…'))}</span>` : `<span class="t-status bad">${esc(Tl('stopped'))}</span>`;
    const lines = subs.map((c) => (run?.pending.get(c.id) ? toolCard(s, c)
      : `<div class="sub-line"><span class="t-name">${esc(c.name)}</span><span class="t-arg">${esc(c.preview || '')}</span>${c.done ? (c.ok === false ? `<span class="t-status bad">${esc(Tl('failed'))}</span>` : `<span class="t-status ok">${esc(Tl('done'))}</span>`) : '<span class="t-status wait">…</span>'}</div>`)).join('');
    return `<details class="tool team" ${res ? '' : 'open'}><summary>${ic('cpu', 'inl')} <span class="t-name">${esc(T(a.review ? 'reviewer' : 'helper agent'))}</span><span class="t-arg">${esc(a.review ? T('checking the changed files before the agent finishes') : a.task || '')}</span>${st}</summary>
      <div class="sub-list">${lines || '<div class="sub-line muted">Getting started…</div>'}</div>${res ? `<div class="md team-answer">${md(res.content)}</div>` : ''}</details>`;
  }
  if (tc.name === 'submit_plan') {
    const lastPlan = [...s.messages].reverse().flatMap((x) => (x.toolCalls || []).filter((t) => t.name === 'submit_plan'))[0];
    const actionable = lastPlan?.id === tc.id && !s.planApproved?.includes(tc.id) && !state.running.has(s.id);
    const notes = actionable ? (s.planNotes?.[tc.id] || []) : [];
    return `<div class="plan-card${actionable ? ' pn-on' : ''}" data-plan="${esc(tc.id)}"><div class="md">${actionable ? planWithNotes(md(a.plan || ''), notes) : md(a.plan || '')}</div>${actionable ? `<div class="pn-hint muted">${esc(T('Click any part of the plan to add a note to it.'))}</div><div class="a-actions" style="display:flex;gap:8px;margin-top:8px"><button class="btn primary small" data-plan-approve="${esc(tc.id)}">${ic('circle-check', 'inl')} Approve & Build It</button>${notes.length ? `<button class="btn small" data-plan-notes="${esc(tc.id)}">${ic('note', 'inl')} ${esc(T('Send My Notes ({0})', notes.length))}</button>` : ''}<button class="btn small" data-plan-revise>${ic('pencil', 'inl')} Suggest Changes</button></div>` : (s.planApproved?.includes(tc.id) ? '<div class="muted" style="font-size:13px">Approved</div>' : '')}</div>`;
  }

  if (FILE_TOOL_NAMES.includes(tc.name) && !pending && res?.studio) return studioCard(res.studio); // the file edit_document or create_pdf saved
  if ((STUDIO_TOOLS.has(tc.name) || VISION_TOOLS.includes(tc.name) || NOTE_TOOLS.has(tc.name)) && !pending) return res?.studio ? studioCard(res.studio) : studioToolCard(tc.name, res ? (res.ok === false ? 'bad' : '') : run ? 'run' : 'stop', res ? res.content : '');

  let status = `<span class="t-status wait">${esc(Tl('running…'))}</span>`;
  if (pending) status = `<span class="t-status wait">${esc(Tl('needs approval'))}</span>`;
  if (res) status = res.notNeeded ? `<span class="t-status ok">${esc(Tl('not needed'))}</span>` : res.skipped ? `<span class="t-status bad">${esc(Tl('skipped'))}</span>` : res.ok === false ? `<span class="t-status bad">${esc(Tl('failed'))}</span>` : `<span class="t-status ok">${esc(Tl('done'))}</span>`;
  if (!res && !run) status = `<span class="t-status bad">${esc(Tl('not run'))}</span>`;
  // manage_mcp waiting for an OAuth sign-in in the user's browser (server.js mcpOAuthConnect streams the link).
  const signIn = !res && run && tc.name === 'manage_mcp' ? /^Sign in to "([^"]+)" in your browser[^:]*: (https?:\/\/\S+)/m.exec(tc.live || '') : null;
  if (signIn) status = `<span class="t-status wait">${esc(T('Waiting for you to sign in to {0} in your browser', signIn[1]))}</span>`;
  const icon = toolIcon(tc.name);
  const iconHtml = ic(icon, 'inl');

  let detail = '';
  if (tc.name === 'edit_file') detail = `<pre>${esc(`${a.path}${a.start_line != null && !a.old_string ? `  (lines ${a.start_line}-${a.end_line ?? a.start_line})` : ''}\n${a.old_string ? `${String(a.old_string).split('\n').map((l) => `- ${l}`).join('\n')}\n` : ''}${String(a.new_string || '').split('\n').map((l) => `+ ${l}`).join('\n')}`)}</pre>`;
  else if (tc.name === 'write_file') detail = `<pre>${esc(`${a.path}\n\n${String(a.content || '').slice(0, 4000)}${String(a.content || '').length > 4000 ? '\n…' : ''}`)}</pre>`;
  else if (tc.name === 'run_command') detail = `<pre>${esc(shownCommand(a))}</pre>`;
  else if (tc.name === 'manage_mcp' && a.action === 'add') detail = `<pre>${esc(`${a.url ? `URL ${a.url}` : `> ${[a.command, ...(Array.isArray(a.args) ? a.args : [])].filter(Boolean).join(' ')}`}${a.env && typeof a.env === 'object' ? `\nvariables: ${Object.keys(a.env).join(', ')}` : ''}`)}</pre>`;
  else if (tc.name === 'manage_mcp' && a.action === 'connect') { const sv = mcpServersOf(s).find((x) => x.name === a.name); detail = `<pre>${esc(sv ? `${sv.kind === 'stdio' ? '> ' : 'URL '}${sv.command}${sv.source === 'workspace' ? `\n(from ${sv.file})` : ''}` : JSON.stringify(a, null, 2))}</pre>`; }
  else detail = `<pre>${esc(callDetail(tc.name, a) || keptThing(s, tc) || JSON.stringify(a, null, 2))}</pre>`;

  if (pending) {
    const dlWarn = isDownloadToolCall(tc);
    const what = wantsTo(tc.name, a, MCP_INFO.get(tc.name));
    // An OK given because of the External files policy covers that reaching outside the folder (see grantKey).
    const grant = grantKey(s, tc);
    const outside = grant.endsWith(':external');
    // The Browser tab acts on a site: asked once per site in this chat (public/approval.js WEB_ACTS).
    const site = /^(web_interact(:js)?|http_request)@/.test(grant) ? grant.replace(/^[^@]*@/, '') : '';
    const siteName = site && site !== '?' ? site : 'this site';
    const wants = grant.startsWith('http_request@') ? what : site ? (grant.startsWith('web_interact:js@') ? `run its own JavaScript on ${siteName}` : `click and type on ${siteName}`)
      : grant === 'rea:external' ? `look outside the working folder with REA’s ${tc.name.slice(4)}` : outside ? `${what} outside the working folder` : what;
    const always = site ? T('Allow on {0} in This Chat', siteName) : grant === 'rea:external' ? T('Always Allow REA Outside the Folder in This Chat') : T(outside ? 'Always Allow {0} Outside the Folder in This Chat' : 'Always Allow {0} in This Chat', tc.name);
    return `<div class="approval" data-tc="${esc(tc.id)}"><div class="a-title">${dlWarn ? `${ic('alert', 'inl')} Download / Install Confirmation Required` : `${iconHtml} The agent wants to ${wants}`}</div>
      ${dlWarn ? '<div class="muted" style="font-size:12px;margin-bottom:6px">Download Guard is enabled: external downloads or package installs always require your explicit OK.</div>' : ''}
      ${dlWarn && tc.needs ? `<div class="a-why">${ic('download', 'inl')}<span>${esc(T('This needs FFmpeg, a free program for sound and video. It is downloaded once (about {0} MB) and kept in Comedy Harness’s folder.', tc.needs.megabytes))}</span></div>` : ''}
      ${dlWarn && isFileFetch(a.command) ? `<div class="a-why">${ic('folder', 'inl')}<span>${esc(T('What it downloads goes into a new folder of its own in this chat’s scratchpad, not into your project.'))}</span></div>` : ''}
      ${tc.mustAsk ? `<div class="a-why">${ic('alert', 'inl')}<span>${esc(T(MUST_ASK_TEXT[tc.mustAsk] || MUST_ASK_TEXT.form))}</span></div>` : ''}
      ${detail}
      <div class="a-actions"><button class="btn primary small" data-approve="once">Allow Once</button>
      ${dlWarn || site === '?' || tc.mustAsk || oneCallOnly(tc.name, a) || asksEachTime(tc.name, permOf(s)) ? '' : `<button class="btn small" data-approve="always">${esc(always)}</button>`}
      <button class="btn small danger" data-approve="deny">Deny</button></div></div>`;
  }
  // A command still running shows what it has printed so far; a finished change shows the real diff of the file
  // (lib/diff.js) instead of what the model asked for.
  const live = signIn ? `<p class="muted" style="font-size:12.5px;margin:6px 0">${esc(T('The sign-in page opened in your browser. When you are done there, the server connects by itself.'))} <a href="${esc(signIn[2])}" target="_blank" rel="noopener">${esc(T('Open It Again'))}</a></p>`
    : !res && tc.live ? `<pre class="live-out">${ansiToHtml(tc.live.replace(/\r/g, '').split('\n').slice(-18).join('\n'))}</pre>` : ''; // the newest lines (the box would show the oldest)
  const shownDetail = res?.diff ? `<pre class="diff">${diffHtml(res.diff)}</pre>` : ['run_command', 'edit_file', 'write_file'].includes(tc.name) ? detail : '';
  const nestedHtml = tc.name === 'run_code' && tc.nested?.length ? nestedCallsHtml(tc.nested, !res && !!run) : '';
  const appView = res?.mcpApp ? `<div class="mcp-app"><iframe sandbox="allow-scripts allow-forms" data-mcp-app="${esc(tc.id)}" title="${esc(`${res.mcpApp.server}: ${res.mcpApp.tool}`)}" data-keep="title"></iframe></div>` : res?.inlineArt && res.ok !== false ? inlineArtHtml(tc.id, res.inlineArt) : '';
  return `<details class="tool"${live || (nestedHtml && !res) ? ' open' : ''}><summary>${iconHtml} <span class="t-name">${esc(tc.name)}</span><span class="t-arg">${esc(argPreview(tc))}</span>${status}</summary>
    ${shownDetail}${live}${nestedHtml}
    ${res?.shot && VIDEO_TOOL_SET.has(tc.name) ? `<img class="tool-shot" src="${esc(res.shot)}" alt="${esc(videoArgPreview(tc) || tc.name)}">` : ''}
    ${res ? `<pre>${esc(res.content)}</pre>` : ''}</details>${checksHtml(tc, res)}${appView}${presentedFilesHtml(res?.presentedFiles)}${mediaCardsHtml(res?.media)}`;
}
// "12 passing · 1 failing · 0 pending" under a test run (public/checks.js reads what the test runner printed).
function checksHtml(tc, res) {
  if (!res || !['run_command', 'manage_task', 'monitor'].includes(tc.name)) return '';
  const c = testCounts(res.content);
  return c ? checksBadges(c) : '';
}
const checksBadges = (c) => `<div class="checks-sum">${ic(c.failed ? 'alert' : 'circle-check', 'inl')}<span class="${c.passed ? 'ok' : ''}">${esc(T('{0} passing', c.passed))}</span><span class="sep">·</span><span class="${c.failed ? 'bad' : ''}">${esc(T('{0} failing', c.failed))}</span><span class="sep">·</span><span>${esc(T('{0} pending', c.pending))}</span></div>`;
// present_files: the files the AI handed over, as cards under its tool block (open the folder they are in).
// Pictures, sounds, videos and 3D models the media tools made (lib/media): a picture to open, a player in the app's
// colours, or a model's four views that turn into the model itself, to drag around (modelview.js).
// Each file comes from the server once (/api/media/file, only files the tools wrote) and plays from memory; a player
// keeps playing when the chat redraws.
const MEDIA_ICON = { image: 'image', audio: 'music', video: 'film', model: 'box' };
const mediaLen = (d) => (d > 0 ? Math.max(1, Math.round(d)) : 0); // a clip's length in whole seconds (3.008 s is 0:03)
const fmtClock = (sec) => { const v = Math.max(0, Math.floor(Number(sec) || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
function mediaCardsHtml(list) {
  if (!Array.isArray(list) || !list.length) return '';
  const shown = list.filter((m) => m?.path && !list.some((o) => o !== m && o.preview === m.path)); // an icon set shows once
  return `<div class="md-list">${shown.map(mediaCardHtml).join('')}</div>`;
}
function mediaCardHtml(m) {
  const p = String(m.path); const ext = (p.split('.').pop() || '').toUpperCase();
  const meta = [m.width && m.height ? `${m.width}×${m.height}` : '', m.duration ? fmtClock(mediaLen(m.duration)) : '', ext, fmtBytes(Number(m.size) || 0)].filter(Boolean).join(' · ');
  const bar = `<div class="md-bar">${ic(MEDIA_ICON[m.kind] || 'file', 'md-ic')}<div class="pf-text"><span class="pf-name notranslate" title="${esc(p)}" data-keep="title data-tip">${esc(m.name || baseName(p))}</span><span class="pf-meta notranslate">${esc(meta)}</span></div>${m.kind === 'model' ? `<button class="pf-reveal md-turn" type="button" data-md-turn="${esc(p)}">${ic('box')}<span>${esc(T('View in 3D'))}</span></button>` : ''}<button class="pf-reveal" type="button" data-pf-reveal="${esc(p)}">${ic('folder')}<span>${esc(T('Show in Folder'))}</span></button></div>`;
  const src = esc(m.preview || p);
  if (m.kind === 'model') return `<div class="md-card md-image md-model"><div class="md-3d" data-md-3d="${esc(p)}"><button class="md-pic" type="button" data-md-view data-md-name="${esc(m.name || baseName(p))}" title="${esc(T('Open'))}"><img alt="" data-md-src="${src}" style="aspect-ratio:1/1"></button></div>${bar}</div>`;
  if (m.kind === 'image') return `<div class="md-card md-image"><button class="md-pic" type="button" data-md-view${ext === 'SVG' && m.width && m.height ? ` data-md-size="${Number(m.width)}x${Number(m.height)}"` : ''} data-md-name="${esc(m.name || baseName(p))}" title="${esc(T('Open'))}"><img alt="" data-md-src="${src}" style="aspect-ratio:${Number(m.width) || 1}/${Number(m.height) || 1}"></button>${bar}</div>`;
  const mute = (cls) => `<button class="${cls}" type="button" data-md-mute title="${esc(T('Mute'))}">${ic('md-vol')}</button>`;
  const rate = (cls) => `<button class="${cls} md-rate notranslate" type="button" data-md-rate title="${esc(T('Playback Speed'))}" aria-label="${esc(T('Playback Speed'))}: 1×" data-keep="aria-label">1×</button>`;
  const seekBar = `data-md-seek role="slider" tabindex="0" aria-label="${esc(T('Position'))}" aria-valuemin="0" aria-valuemax="${mediaLen(m.duration)}" aria-valuenow="0"`;
  const controls = `<div class="md-player"><button class="md-btn md-play" type="button" data-md-toggle title="${esc(T('Play'))}">${ic('md-play')}</button><div class="md-track" ${seekBar}>${m.kind === 'audio' ? '<canvas class="md-wave"></canvas>' : '<div class="md-rail"><div class="md-fill"></div></div>'}</div><span class="md-time notranslate">0:00 / ${fmtClock(mediaLen(m.duration))}</span>${rate('md-btn')}${mute('md-btn')}${m.kind === 'video' ? `<button class="md-btn" type="button" data-md-full title="${esc(T('Full Screen'))}">${ic('md-full')}</button>` : ''}</div>`;
  if (m.kind === 'audio') return `<div class="md-card md-audio"><audio preload="auto" data-md-src="${src}"></audio>${controls}${bar}</div>`;
  // Full screen is this screen, not the bare video (which brings the browser's own controls): the app's player.
  const fs = `<div class="mdf-ui"><div class="mdf-top"><span class="mdf-name notranslate">${esc(m.name || baseName(p))}</span></div><button class="mdf-big" type="button" data-md-toggle title="${esc(T('Play'))}">${ic('md-play')}</button><div class="mdf-bottom"><div class="mdf-seek" data-md-seek><div class="mdf-rail"><div class="mdf-fill"></div></div><div class="mdf-knob"></div></div><div class="mdf-row"><button class="mdf-btn mdf-play" type="button" data-md-toggle title="${esc(T('Play'))}">${ic('md-play')}</button>${mute('mdf-btn')}<div class="mdf-vol" data-md-vol title="${esc(T('Volume'))}"><div class="mdf-vol-rail"><div class="mdf-vol-fill"></div></div><div class="mdf-vol-knob"></div></div><span class="mdf-time notranslate">0:00 / ${fmtClock(mediaLen(m.duration))}</span><span class="mdf-gap"></span>${rate('mdf-btn')}<button class="mdf-btn" type="button" data-md-full title="${esc(T('Exit Full Screen'))}">${ic('md-exitfull')}</button></div></div></div>`;
  return `<div class="md-card md-video"><div class="md-screen" data-md-toggle><video playsinline preload="auto" data-md-src="${src}" style="aspect-ratio:${Number(m.width) || 16}/${Number(m.height) || 9}"></video>${fs}</div>${controls}${bar}</div>`;
}
const mediaBlobs = new Map(); // path -> { url, blob }: its bytes and their object URL (the 60 used last)
const mediaEls = new Map(); // path -> its <audio>/<video>, moved into the redrawn card so it keeps playing
const mediaPeaks = new Map(); // path -> the loudness of 400 slices of the sound, for its waveform
async function mediaUrl(p) {
  if (mediaBlobs.has(p)) { const b = mediaBlobs.get(p); mediaBlobs.delete(p); mediaBlobs.set(p, b); return b.url; }
  const r = await fetch('/api/media/file', { method: 'POST', headers: { 'content-type': 'application/json', 'x-comedy': '1' }, body: JSON.stringify({ path: p }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  const blob = await r.blob(); const u = URL.createObjectURL(blob);
  mediaBlobs.set(p, { url: u, blob });
  while (mediaBlobs.size > 60) { const [k, v] = mediaBlobs.entries().next().value; mediaBlobs.delete(k); if (!mediaEls.get(k)?.isConnected) URL.revokeObjectURL(v.url); }
  return u;
}
function loadMediaCards() {
  keepModelViews();
  for (const el of document.querySelectorAll('[data-md-src]:not([data-md-on])')) {
    el.dataset.mdOn = '1';
    const p = el.dataset.mdSrc;
    if (el.matches('audio, video')) {
      const old = mediaEls.get(p);
      if (old && old !== el && !old.isConnected) { el.replaceWith(old); syncPlayer(old); drawWave(old); continue; }
      if (!old || !old.isConnected) mediaEls.set(p, el);
    }
    mediaUrl(p).then((u) => {
      el.src = u;
      if (!el.matches('audio, video')) return;
      for (const ev of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'seeked', 'volumechange']) el.addEventListener(ev, () => syncPlayer(el));
      el.addEventListener('play', () => { const tick = () => { syncPlayer(el); if (!el.paused) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
      if (el.matches('audio')) loadPeaks(p).then(() => drawWave(el)).catch(() => {});
    }).catch((e) => { const c = el.closest('.md-card'); if (c) { c.classList.add('gone'); c.title = String(e.message || e); } });
  }
}
async function loadPeaks(p) {
  const blob = mediaBlobs.get(p)?.blob;
  if (mediaPeaks.has(p) || !blob) return;
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const buf = await ac.decodeAudioData(await blob.arrayBuffer()); // (the page may not fetch blob: URLs)
    const n = 400; const peaks = new Float32Array(n); const chs = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i));
    const step = Math.max(1, Math.floor(buf.length / n));
    for (let i = 0; i < n; i++) { let m = 0; for (const ch of chs) for (let j = i * step, e = Math.min(buf.length, j + step); j < e; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; } peaks[i] = m; }
    mediaPeaks.set(p, peaks);
  } finally { ac.close().catch(() => {}); }
}
// The waveform, drawn on whole screen pixels: bars two pixels wide with a pixel between, played part in the accent.
function drawWave(el) {
  const cv = el.closest('.md-card')?.querySelector('.md-wave'); const peaks = mediaPeaks.get(el.dataset.mdSrc);
  if (!cv || !peaks) return;
  const dpr = window.devicePixelRatio || 1; const W = Math.round(cv.clientWidth * dpr); const H = Math.round(cv.clientHeight * dpr);
  if (!W || !H) return;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d'); g.clearRect(0, 0, W, H);
  const cs = getComputedStyle(cv); const on = cs.getPropertyValue('--md-on').trim() || '#ed2553'; const off = cs.getPropertyValue('--md-off').trim() || '#555';
  const bars = Math.floor((W + 1) / 3); const done = el.duration ? (el.currentTime / el.duration) * bars : 0;
  const mid = H % 2 ? (H - 1) / 2 : H / 2; const top = Math.max(...peaks) || 1;
  for (let i = 0; i < bars; i++) {
    const v = peaks[Math.min(peaks.length - 1, Math.floor((i / bars) * peaks.length))] / top;
    const half = Math.max(1, Math.round(v * (mid - 1)));
    g.fillStyle = i < done ? on : off;
    g.fillRect(i * 3, mid - half, 2, half * 2 + (H % 2));
  }
}
function syncPlayer(el) {
  const card = el.closest('.md-card'); if (!card) return;
  const want = el.paused ? 'play' : 'pause';
  for (const btn of card.querySelectorAll('.md-play, .mdf-play, .mdf-big')) if (btn.dataset.state !== want) { btn.dataset.state = want; btn.innerHTML = ic(`md-${btn.matches('.mdf-big') ? 'play' : want}`); btn.title = T(el.paused ? 'Play' : 'Pause'); }
  const frac = el.duration ? Math.max(0, Math.min(1, el.currentTime / el.duration)) : 0;
  for (const fill of card.querySelectorAll('.md-fill, .mdf-fill')) fill.style.width = `${frac * 100}%`;
  const knob = card.querySelector('.mdf-knob'); if (knob) knob.style.left = `${frac * 100}%`;
  for (const tm of card.querySelectorAll('.md-time, .mdf-time')) tm.textContent = `${fmtClock(el.currentTime)} / ${fmtClock(mediaLen(el.duration))}`;
  const quiet = el.muted || el.volume === 0;
  for (const mute of card.querySelectorAll('[data-md-mute]')) if (mute.dataset.state !== String(quiet)) { mute.dataset.state = String(quiet); mute.innerHTML = ic(quiet ? 'md-mute' : 'md-vol'); mute.title = T(quiet ? 'Unmute' : 'Mute'); }
  for (const b of card.querySelectorAll('[data-md-rate]')) { const r = `${el.playbackRate}×`; if (b.textContent !== r) { b.textContent = r; b.setAttribute('aria-label', `${T('Playback Speed')}: ${r}`); b.classList.toggle('on', el.playbackRate !== 1); } }
  const bar = card.querySelector('[data-md-seek][role=slider]'); const now = String(Math.floor(el.currentTime || 0));
  if (bar && bar.getAttribute('aria-valuenow') !== now) { bar.setAttribute('aria-valuenow', now); bar.setAttribute('aria-valuetext', `${fmtClock(el.currentTime)} / ${fmtClock(mediaLen(el.duration))}`); }
  const vf = card.querySelector('.mdf-vol-fill'); const vk = card.querySelector('.mdf-vol-knob'); const vol = quiet ? 0 : el.volume;
  if (vf) vf.style.width = `${vol * 100}%`; if (vk) vk.style.left = `${vol * 100}%`;
  card.classList.toggle('playing', !el.paused);
  if (card.querySelector('.md-screen.mdf-on')) mdfWake(card.querySelector('.md-screen'), false);
  if (el.matches('audio')) drawWave(el);
}
// The speeds a click on "1×" goes through, and the keys of a player that has the focus (its Play button after a click
// counts): ← and → jump 5 seconds.
const MEDIA_RATES = [1, 1.5, 2];
const nextRate = (r) => MEDIA_RATES[(MEDIA_RATES.indexOf(r) + 1) % MEDIA_RATES.length];
document.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || document.fullscreenElement) return;
  const el = e.target.closest?.('.md-audio, .md-video')?.querySelector('audio, video');
  if (!el || !Number.isFinite(el.duration)) return;
  e.preventDefault();
  el.currentTime = Math.max(0, Math.min(el.duration, el.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
  syncPlayer(el);
});
document.addEventListener('click', (e) => {
  const full = e.target.closest?.('[data-md-full]');
  if (full) { mdfToggle(full.closest('.md-card')?.querySelector('.md-screen')); return; }
  const mute = e.target.closest?.('[data-md-mute]');
  if (mute) { const el = mute.closest('.md-card')?.querySelector('video, audio'); if (el) { el.muted = !(el.muted || el.volume === 0); if (!el.muted && el.volume === 0) el.volume = 1; syncPlayer(el); } return; }
  const rt = e.target.closest?.('[data-md-rate]');
  if (rt) { const el = rt.closest('.md-card')?.querySelector('video, audio'); if (el) { el.playbackRate = nextRate(el.playbackRate); syncPlayer(el); } return; }
  if (e.target.closest?.('[data-md-seek], [data-md-vol], .mdf-top, .mdf-bottom') && !e.target.closest?.('.mdf-bottom [data-md-toggle]')) return; // the bars (a drag that ends in a click) and the empty parts of the panels
  const tg = e.target.closest?.('[data-md-toggle]');
  if (tg) {
    const el = tg.closest('.md-card')?.querySelector('audio, video'); if (!el?.src) return;
    e.preventDefault();
    if (el.paused) { for (const o of mediaEls.values()) if (o !== el && !o.paused) o.pause(); el.play().catch(() => {}); } else el.pause();
    return;
  }
  const turn = e.target.closest?.('[data-md-turn]');
  if (turn) { turnModel(turn); return; }
  const pic = e.target.closest?.('[data-md-view]');
  if (pic) { const img = pic.querySelector('img'); if (img?.src) viewPicture(img); }
});
// "View in 3D" on a model's card: its four views become the model, to drag around.
async function turnModel(btn) {
  const card = btn.closest('.md-card'); const slot = card?.querySelector('[data-md-3d]');
  if (!slot || card.classList.contains('turning')) return;
  const p = btn.dataset.mdTurn;
  card.classList.add('turning');
  try {
    await mediaUrl(p);
    const bytes = await mediaBlobs.get(p).blob.arrayBuffer(); // (the page may not fetch blob: URLs)
    await openModelView(slot, { path: p, bytes, ext: p.split('.').pop(), hint: T('Drag to turn it, scroll to zoom') });
  } catch (e) { card.classList.remove('turning'); card.title = String(e.message || e); }
}
document.addEventListener('pointerdown', (e) => {
  const vb = e.target.closest?.('[data-md-vol]');
  if (vb && e.button === 0) {
    const el = vb.closest('.md-card')?.querySelector('video, audio'); if (!el) return;
    const set = (ev) => { const r = vb.getBoundingClientRect(); el.volume = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); el.muted = el.volume === 0; syncPlayer(el); };
    set(e); vb.setPointerCapture(e.pointerId);
    const up = () => { vb.removeEventListener('pointermove', set); vb.removeEventListener('pointerup', up); };
    vb.addEventListener('pointermove', set); vb.addEventListener('pointerup', up);
    return;
  }
  const tr = e.target.closest?.('[data-md-seek]'); if (!tr || e.button !== 0) return;
  const el = tr.closest('.md-card')?.querySelector('audio, video'); if (!el || !Number.isFinite(el.duration)) return;
  const seek = (ev) => { const r = tr.getBoundingClientRect(); el.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * el.duration; syncPlayer(el); };
  seek(e); tr.setPointerCapture(e.pointerId);
  const up = () => { tr.removeEventListener('pointermove', seek); tr.removeEventListener('pointerup', up); };
  tr.addEventListener('pointermove', seek); tr.addEventListener('pointerup', up);
});
// The full-screen player (a video card's screen in full screen): the app's own controls over the picture. They hide
// after a few seconds of playing with the mouse still (and the pointer with them), and come back when it moves.
// Keys: Space or K play and pause, arrows seek 5 s and change the volume, J and L seek 10 s, M mutes, F leaves.
function mdfToggle(screen) {
  if (!screen) return;
  if (document.fullscreenElement === screen) document.exitFullscreen?.().catch(() => {});
  else screen.requestFullscreen?.().catch(() => {});
}
const mdfTimers = new WeakMap(); // screen -> its pending hide timer
// moved: the mouse moved or a key was pressed (show the controls, hide them again later). From syncPlayer (moved
// false): paused keeps them shown; playing starts the countdown if none is running.
function mdfWake(screen, moved = true) {
  if (!screen) return;
  const el = screen.querySelector('video');
  if (!el || el.paused) { clearTimeout(mdfTimers.get(screen)); mdfTimers.delete(screen); screen.classList.remove('mdf-idle'); return; }
  if (!moved && (mdfTimers.has(screen) || screen.classList.contains('mdf-idle'))) return;
  clearTimeout(mdfTimers.get(screen));
  screen.classList.remove('mdf-idle');
  mdfTimers.set(screen, setTimeout(() => {
    mdfTimers.delete(screen);
    if (!el.paused && !screen.querySelector('.mdf-bottom:hover, .mdf-top:hover')) screen.classList.add('mdf-idle');
  }, 2600));
}
document.addEventListener('fullscreenchange', () => {
  for (const sc of document.querySelectorAll('.md-screen.mdf-on')) if (sc !== document.fullscreenElement) { sc.classList.remove('mdf-on', 'mdf-idle'); clearTimeout(mdfTimers.get(sc)); }
  const sc = document.fullscreenElement;
  if (sc?.matches?.('.md-screen')) { sc.classList.add('mdf-on'); const el = sc.querySelector('video'); if (el) syncPlayer(el); mdfWake(sc); }
});
document.addEventListener('pointermove', (e) => { const sc = document.fullscreenElement; if (sc?.matches?.('.md-screen.mdf-on') && (e.movementX || e.movementY)) mdfWake(sc); });
document.addEventListener('keydown', (e) => {
  const sc = document.fullscreenElement;
  if (!sc?.matches?.('.md-screen') || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = sc.querySelector('video'); if (!el) return;
  const k = e.key.toLowerCase();
  const seek = (d) => { if (Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration, el.currentTime + d)); };
  const vol = (d) => { el.volume = Math.max(0, Math.min(1, Math.round((el.volume + d) * 20) / 20)); el.muted = el.volume === 0; };
  const acts = { ' ': () => (el.paused ? el.play().catch(() => {}) : el.pause()), k: () => (el.paused ? el.play().catch(() => {}) : el.pause()), arrowleft: () => seek(-5), arrowright: () => seek(5), j: () => seek(-10), l: () => seek(10), arrowup: () => vol(0.1), arrowdown: () => vol(-0.1), m: () => { el.muted = !el.muted; }, f: () => mdfToggle(sc), home: () => seek(-1e9), end: () => seek(1e9) };
  if (!acts[k]) return;
  e.preventDefault(); e.stopPropagation();
  acts[k](); syncPlayer(el); mdfWake(sc);
}, true);
document.addEventListener('dblclick', (e) => { const sc = e.target.closest?.('.md-screen'); if (sc && !e.target.closest('.mdf-bottom, .mdf-top, .mdf-big')) mdfToggle(sc); });
function presentedFilesHtml(files) {
  if (!Array.isArray(files) || !files.length) return '';
  return `<div class="pf-list">${files.map((f) => {
    const p = String(f?.path || ''); const name = f?.name || baseName(p) || p;
    const gone = f?.exists === false;
    return `<div class="pf-card${gone ? ' gone' : ''}">${ic('file', 'pf-ic')}<div class="pf-text"><span class="pf-name notranslate" title="${esc(p)}" data-keep="title data-tip">${esc(name)}</span><span class="pf-meta">${gone ? esc(T('Not Found')) : esc(fmtBytes(Number(f?.size) || 0) || T('Empty File'))}</span></div>${gone ? '' : `<button class="pf-reveal" type="button" data-pf-reveal="${esc(p)}">${ic('folder')}<span>${esc(T('Show in Folder'))}</span></button>`}</div>`;
  }).join('')}</div>`;
}
// MCP Apps: a tool's own page (its ui:// resource), shown under its card. It runs on the preview server's origin in
// a sandboxed frame, with only the sites it declared (server.js mcpAppCsp), and talks to the app over postMessage
// (JSON-RPC): it is handed the tool's input and result, and may ask to run its server's tools (with your OK, like the
// AI's calls), to open a link (in your browser, once you agree) or to put a message in the box (you send it).
const mcpAppUrls = new Map(); // tool call id -> page address
const mcpAppMsg = (id) => state.current?.messages.find((m) => m.role === 'tool' && m.toolCallId === id && m.mcpApp) || null;
function loadMcpApps() {
  document.querySelectorAll('iframe[data-mcp-app]:not([data-on])').forEach(async (f) => {
    f.dataset.on = '1';
    const m = mcpAppMsg(f.dataset.mcpApp); if (!m) return;
    let url = mcpAppUrls.get(m.toolCallId);
    if (!url) { try { url = (await api('/api/artifact-view', { method: 'POST', body: JSON.stringify({ content: m.mcpApp.html, mcpApp: { csp: m.mcpApp.csp || null } }) })).url; mcpAppUrls.set(m.toolCallId, url); } catch { return; } }
    if (f.isConnected) f.src = url;
  });
}
// Inline widgets (create_artifact placement "inline", lib/artifactkit.js inlineWidget): an artifact shown right in the
// chat, in a sandboxed frame that reaches no network, as tall as its page says (at most INLINE_MAX px, the rest scrolls
// inside). Heights are kept per tool call, so a redrawn message doesn't jump.
const INLINE_MAX = 450;
const inlineArtUrls = new Map(); // tool call id -> page address
const inlineArtH = new Map(); // tool call id -> height (px)
const inlineArtMsg = (id) => state.current?.messages.find((m) => m.role === 'tool' && m.toolCallId === id && m.inlineArt) || null;
function inlineArtHtml(id, a) {
  const head = `<div class="art-inline-head"><span class="art-inline-title">${esc(a.title || '')}</span><button class="icon-btn" data-art-pane="${esc(id)}" data-tip="${esc(T('Open in the Artifacts Pane'))}">${ic('external')}</button></div>`;
  if (a.type === 'mermaid') return `<div class="art-inline">${head}<div class="md art-inline-md">${md(`\`\`\`mermaid\n${a.content}\n\`\`\``)}</div></div>`;
  const h = inlineArtH.get(id);
  return `<div class="art-inline">${head}<iframe sandbox="allow-scripts allow-forms" data-art-inline="${esc(id)}" title="${esc(a.title || '')}" data-keep="title"${h ? ` style="height:${h}px"` : ''}></iframe></div>`;
}
function loadInlineArts() {
  document.querySelectorAll('iframe[data-art-inline]:not([data-on])').forEach(async (f) => {
    f.dataset.on = '1';
    const id = f.dataset.artInline;
    const m = inlineArtMsg(id); if (!m) return;
    let url = inlineArtUrls.get(id);
    if (!url) {
      const a = m.inlineArt;
      try { url = (await api('/api/artifact-view', { method: 'POST', body: JSON.stringify({ content: a.content, kind: a.type === 'html' ? undefined : a.type, title: a.title, runtime: a.type === 'html', inline: true }) })).url; inlineArtUrls.set(id, url); } catch { return; }
    }
    if (f.isConnected) f.src = url;
  });
}
window.addEventListener('message', (ev) => {
  if (ev.data?.comedyInlineHeight !== 1) return;
  const f = [...document.querySelectorAll('iframe[data-art-inline]')].find((x) => x.contentWindow === ev.source);
  if (!f) return;
  const dpr = window.devicePixelRatio || 1;
  const border = 2 / dpr * Math.round(dpr); // the frame's two 1-screen-pixel borders
  const h = Math.round(Math.min(INLINE_MAX, Math.max(32, Number(ev.data.h) || 0) + border) * dpr) / dpr; // whole screen pixels
  f.style.height = `${h}px`;
  inlineArtH.set(f.dataset.artInline, h);
});
let mcpAppFrame = 0;
new MutationObserver(() => { if (!mcpAppFrame) mcpAppFrame = requestAnimationFrame(() => { mcpAppFrame = 0; loadMcpApps(); loadInlineArts(); loadMediaCards(); }); }).observe(document.body, { childList: true, subtree: true });
async function mcpAppTool(app, name, args) {
  const err = (text) => ({ isError: true, content: [{ type: 'text', text }] });
  const s = state.current;
  const exposed = [...MCP_INFO.entries()].find(([, i]) => i.server === app.server && i.tool === name)?.[0];
  if (!s || !exposed) return err(`There is no tool ${name} on the MCP server ${app.server}.`);
  const tc = { id: uid(), name: exposed, args };
  const rule = permRule(s, tc);
  if (rule?.decision === 'deny') return err(`Blocked by the permission rule ${rule.rule}.`);
  let approval = '';
  const decision = needsApproval(s, tc) ? approvalDecision({ name: exposed, args }, approvalContext(s, tc)) : 'run';
  if (decision === 'deny') return err(DONTASK_DENIED);
  if (decision !== 'run') {
    if (!(await confirmDialog(T('Allow this tool?'), T('The page from the MCP server “{0}” wants to run its tool {1} with: {2}', app.server, name, JSON.stringify(args).slice(0, 600)), T('Allow Once')))) return err('The user said no.');
    approval = await approveCall(s, tc, args, 'once');
  }
  const res = await toolPost(exposed, { args, workspace: s.workspace, sessionId: s.id, turn: turnFor(s), preset: permOf(s), addedFolders: addedFolders(s), grants: s.allowedTools || [], hook: '', mode: s.mode, approval });
  if (res.needsConfirmation) return err(String(res.output || ''));
  return res.meta?.mcpApp?.result || { isError: res.ok === false, content: [{ type: 'text', text: String(res.output || '') }] };
}
window.addEventListener('message', async (ev) => {
  const f = [...document.querySelectorAll('iframe[data-mcp-app]')].find((x) => x.contentWindow === ev.source);
  const msg = ev.data;
  if (!f || !msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return;
  const app = mcpAppMsg(f.dataset.mcpApp)?.mcpApp; if (!app) return;
  const reply = (body) => { if (msg.id != null) ev.source.postMessage({ jsonrpc: '2.0', id: msg.id, ...body }, '*'); };
  const notify = (method, params) => ev.source.postMessage({ jsonrpc: '2.0', method, params }, '*');
  const p = msg.params || {};
  try {
    switch (msg.method) {
      case 'ui/initialize': return reply({ result: { protocolVersion: p.protocolVersion || '2026-01-26', hostInfo: { name: 'Comedy Harness', version: '1' }, hostCapabilities: { openLinks: {}, serverTools: {}, logging: {} }, hostContext: { theme: 'dark', displayMode: 'inline', locale: state.settings.language || 'en', toolInfo: { tool: { name: app.tool } } } } });
      case 'ui/notifications/initialized': notify('ui/notifications/tool-input', { arguments: app.input || {} }); notify('ui/notifications/tool-result', app.result || {}); return;
      case 'ui/notifications/size-changed': if (Number(p.height) > 0) f.style.height = `${Math.min(Math.max(Number(p.height), 60), 900)}px`; return;
      case 'tools/call': return reply({ result: await mcpAppTool(app, String(p.name || ''), p.arguments || {}) });
      case 'ui/open-link': {
        const url = String(p.url || '');
        if (!/^https?:\/\//i.test(url)) return reply({ error: { code: -32602, message: 'Only http(s) links open.' } });
        if (await confirmDialog(T('Open this link?'), T('The page from the MCP server “{0}” wants to open {1} in your browser.', app.server, url), T('Open'))) { window.open(url, '_blank', 'noopener'); return reply({ result: {} }); }
        return reply({ result: { isError: true } });
      }
      case 'ui/message': {
        const text = (Array.isArray(p.content) ? p.content : [p.content]).filter((c) => c?.type === 'text').map((c) => String(c.text || '')).join('\n').slice(0, 8000);
        if (text) { const input = $('#input'); input.value = input.value ? `${input.value}\n${text}` : text; autosize(); updateComposer(); input.focus(); toast(T('The page put a message in the box: send it if you agree.')); }
        return reply({ result: {} });
      }
      case 'ping': return reply({ result: {} });
      case 'notifications/message': return;
      default: return reply({ error: { code: -32601, message: `${msg.method} is not supported here.` } });
    }
  } catch (e) { return reply({ error: { code: -32000, message: e.message } }); }
});
// MCP servers' questions for you (elicitation): a small form, or a page to open. They come while a reply runs (a
// server's tool asks in the middle of its work); the server waits for the answer, Decline or Cancel. Your
// Elicitation hooks may answer first, and ElicitationResult hooks see what was answered.
const elicitSeen = new Set();
let elicitBusy = false;
async function pollElicitations() {
  if (elicitBusy || !state.running?.size || !$('#modal-backdrop')?.classList.contains('hidden')) return;
  let list = [];
  try { list = (await api('/api/mcp/elicitations')).elicitations || []; } catch { return; }
  const e = list.find((x) => !elicitSeen.has(x.id));
  if (!e) return;
  elicitSeen.add(e.id); elicitBusy = true;
  if (e.kind === 'secret') { // ask_secret: a password or a key. No hook sees it, and it is not kept in the page.
    try { await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: e.id, ...(await askSecretCard(e, { esc, T, ic, openModal, closeModal })) }) }); } catch { /* the server cancels it after a while */ } finally { elicitBusy = false; }
    return;
  }
  const s = state.current && state.running.has(state.current.id) ? state.current : null;
  try {
    const h = s ? await runHooksFor(s, 'Elicitation', { mcp_server_name: e.server, message: e.message, requested_schema: e.schema, mode: e.mode, url: e.url }) : null;
    const answer = h?.decision === 'block' ? { action: 'decline' } : h?.updatedInput && typeof h.updatedInput === 'object' ? { action: 'accept', content: h.updatedInput } : await askElicitation(e);
    await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: e.id, ...answer }) });
    if (s) runHooksFor(s, 'ElicitationResult', { mcp_server_name: e.server, action: answer.action, content: answer.content || {} }).catch(() => {});
  } catch { /* the server cancels it after a while */ } finally { elicitBusy = false; }
}
setInterval(pollElicitations, 1500);
// The questions of MCP servers, moved out of public/app.js: public/elicitationui.js
const { askElicitation } = createElicitationUi({
  $, closeModal, esc, openModal, toast, live: { get onOutside() { return onOutside; } },
});
// A unified diff, line by line: added, removed, hunk headers and file names in their colours.
const diffHtml = (t) => String(t || '').split('\n').map((l) => {
  const c = /^(\+\+\+|---) /.test(l) ? 'd-meta' : l.startsWith('@@') || l.startsWith('… (diff cut off') ? 'd-meta' : l.startsWith('+') ? 'diff-add' : l.startsWith('-') ? 'diff-del' : '';
  return c ? `<span class="${c}">${esc(l)}</span>` : esc(l);
}).join('\n');

// ------------------------------------------------------------------ typewriter: replies are revealed smoothly
// Models send text in uneven bursts. Instead of pasting each burst in at once, the reply is revealed a few
// characters per frame, faster when it falls behind, with a soft caret at the writing point.
const typed = new WeakMap();   // assistant message -> characters revealed so far (only while animating)
const typedThink = new WeakMap(); // assistant message -> characters of its thinking revealed so far
const typingOwner = new Map(); // assistant message -> its session
let typeFrame = 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function shownText(m) {
  const n = typed.get(m);
  return n == null ? (m.content || '') : (m.content || '').slice(0, Math.floor(n));
}
const isTyping = (m) => typed.has(m) && Math.floor(typed.get(m)) < (m.content || '').length;
// While a reply is typed, a last line that is only the start of some Markdown is held back until it is whole: a closing
// fence that is one or two backticks so far (one more code line), "2" before its ". " (a new paragraph, then a list
// item), a lone "-" or "=" (turns the line above into a heading for a moment), and trailing blank lines (an empty
// code line). Drawn early, each made the reply grow and shrink again.
// So is a picture that is still being named ("![a frog](web:fro" is not shown as text on its way to being a picture), and
// an HTML tag that is still being written ("<span style="col"), but not in a code block.
const inFence = (text) => (text.match(/^[ \t]*(?:`{3,}|~{3,})/gm) || []).length % 2 === 1;
const holdOpenFence = (text) => text.replace(/\n[ \t]*(?:`{1,2}|\d{1,3}[.)]?|[-*+=]{1,3}|-#|:{1,3})$/, '\n').replace(/!\[[^\]\n]*(?:\](?:\([^)\n]*)?)?$/, '').replace(/<\/?[a-z][^<>\n]{0,200}$/i, (tag) => (inFence(text) ? tag : '')).replace(/[ \t]*\n+$/, '');
function shownThink(m) {
  const n = typedThink.get(m);
  return n == null ? (m.reasoning || '') : (m.reasoning || '').slice(0, Math.floor(n));
}
const isThinkTyping = (m) => typedThink.has(m) && Math.floor(typedThink.get(m)) < (m.reasoning || '').length;
function startTyping(s, m) {
  if (reduceMotion.matches || m.role !== 'assistant' || !m.streaming) return false;
  if (!typed.has(m)) typed.set(m, 0);
  if (!typedThink.has(m)) typedThink.set(m, 0);
  typingOwner.set(m, s);
  if (!typeFrame) typeFrame = requestAnimationFrame(typeTick);
  return true;
}
function typeTick(now) {
  typeFrame = 0;
  const box = $('#messages');
  const dt = Math.min(64, now - (typeTick.last || now)) || 16;
  typeTick.last = now;
  for (const [m, s] of typingOwner) {
    // The thinking text is written out first, then the reply, each with the same pacing.
    const thinkTotal = (m.reasoning || '').length;
    const thinkAt = typedThink.get(m) ?? thinkTotal;
    const thinkLeft = thinkTotal - thinkAt;
    const total = (m.content || '').length;
    const at = typed.get(m) ?? total;
    const backlog = total - at;
    if (backlog <= 0 && thinkLeft <= 0 && !m.streaming) { typed.delete(m); typedThink.delete(m); typingOwner.delete(m); updateMessageEl(s, m); continue; }
    if (backlog <= 0 && thinkLeft <= 0) continue;
    // About 90 characters a second at rest, speeding up smoothly so it never lags far behind the model.
    if (thinkLeft > 0) typedThink.set(m, Math.min(thinkTotal, thinkAt + Math.max(0.09, thinkLeft / (m.streaming && !total ? 900 : 250)) * dt));
    else if (backlog > 0) typed.set(m, Math.min(total, at + Math.max(0.09, backlog / (m.streaming ? 900 : 350)) * dt));
    updateMessageEl(s, m);
  }
  toBottom(box);
  updateJumpButtons(); // the reply grows while you may be reading further up
  if (typingOwner.size) typeFrame = requestAnimationFrame(typeTick);
  else typeTick.last = 0;
}

let rafPending = new Set();
let rafQueued = false;
function scheduleUpdate(s, m) {
  if (m.detached) return;
  if (m.role === 'assistant' && (m.streaming || typingOwner.has(m)) && startTyping(s, m) && !(m.toolCalls || []).length && !m.error) {
    // Text changes (the thinking and the reply) are drawn by the typewriter.
    return;
  }
  if (state.current?.id !== s.id) return;
  rafPending.add(m);
  if (rafQueued) return;
  rafQueued = true;
  requestAnimationFrame(() => {
    rafQueued = false;
    const box = $('#messages');
    const list = rafPending; rafPending = new Set();
    for (const msg of list) updateMessageEl(state.current, msg);
    syncLine(state.current);
    toBottom(box);
    if ([...list].some((x) => (x.toolCalls || []).some((t) => t.name === 'mark_chapter'))) renderRail(); // a new chapter's row
    updateJumpButtons();
    refreshChatFind();
  });
}

function updateMessageEl(s, m) {
  if (state.current?.id !== s.id) return;
  const el = document.getElementById(`m-${m.id}`);
  if (!el) { renderMessages(); return; }
  const openDetails = $$('details', el).map((d) => d.open);
  const thinkBody = $('.tl-list', el) || $('.think-body', el);
  const thinkScroll = thinkBody?.scrollTop;
  const thinkPinned = thinkBody ? thinkBody.scrollHeight - thinkBody.scrollTop - thinkBody.clientHeight < 24 : false;
  const picked = saveSelection(el);
  // Pictures and interactive parts that did not change keep their own elements: drawn anew many times a second they
  // would flicker, and lose what is being typed or moved in them.
  const parts = new Map($$('[data-nk]', el).map((x) => [x.dataset.nk, x]));
  const active = parts.size && el.contains(document.activeElement) ? document.activeElement : null;
  el.innerHTML = messageInner(s, m);
  if (parts.size) {
    const track = new Map([...parts.values()].flatMap((x) => $$('.gu-track', x)).map((t) => [t, t.scrollLeft])); // (a carousel taken out of the page forgets where it was)
    for (const x of $$('[data-nk]', el)) { const was = parts.get(x.dataset.nk); if (was && !x.parentElement.closest('[data-nk]')) x.replaceWith(was); }
    for (const [t, left] of track) if (left && t.isConnected) t.scrollLeft = left;
    if (active?.isConnected && active !== document.activeElement) active.focus({ preventScroll: true });
  }
  paintCarousels(el);
  $$('details', el).forEach((d, i) => { if (openDetails[i] && !d.matches('.think, .tl')) d.open = true; });
  const tb = $('.tl-list', el) || $('.think-body', el);
  if (tb && thinkPinned && tb.closest('.tl.live')) tb.scrollTop = tb.scrollHeight; // follow the thinking as it is written
  else if (tb && thinkScroll) tb.scrollTop = thinkScroll;
  placeCaret(el);
  restoreSelection(el, picked);
  paintLinks(el); paintPaths(el);
  renderLiveHint(s);
}
// A message is redrawn many times a second while it is being written, which would wipe out any text the user
// has highlighted in it (the highlight flickers or vanishes). The selection is remembered as character
// positions inside the message before the redraw and put back after it.
function textOffset(root, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(root);
  try { r.setEnd(node, offset); } catch { return null; }
  return r.toString().length;
}
function nodeAtOffset(root, chars) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = chars; let last = null;
  while (walker.nextNode()) {
    const n = walker.currentNode; last = n;
    if (left <= n.nodeValue.length) return [n, left];
    left -= n.nodeValue.length;
  }
  return last ? [last, last.nodeValue.length] : [root, 0];
}
function saveSelection(el) {
  const sel = document.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const inA = el.contains(sel.anchorNode); const inF = el.contains(sel.focusNode);
  if (!inA && !inF) return null;
  return {
    anchor: inA ? textOffset(el, sel.anchorNode, sel.anchorOffset) : null, anchorNode: sel.anchorNode, anchorOffset: sel.anchorOffset,
    focus: inF ? textOffset(el, sel.focusNode, sel.focusOffset) : null, focusNode: sel.focusNode, focusOffset: sel.focusOffset,
  };
}
function restoreSelection(el, p) {
  if (!p) return;
  try {
    const [an, ao] = p.anchor != null ? nodeAtOffset(el, p.anchor) : [p.anchorNode, p.anchorOffset];
    const [fn, fo] = p.focus != null ? nodeAtOffset(el, p.focus) : [p.focusNode, p.focusOffset];
    if (an?.isConnected && fn?.isConnected) document.getSelection().setBaseAndExtent(an, ao, fn, fo);
  } catch { /* the text changed too much to put the selection back */ }
}
// The caret goes right after the last character written, inside whatever block it is in (paragraph, list, code).
function placeCaret(el) {
  const body = $('.md.body.typing-live', el) || $('.tl .typing-live', el);
  if (!body) return;
  // After a picture or an interactive part the caret stands on its own line: inside, it would stay there when the part
  // is kept from one redraw to the next.
  if (body.lastElementChild?.matches('[data-nk], .gu')) { const c = document.createElement('span'); c.className = 'tw-caret'; body.append(c); return; }
  // (not inside math's hidden copy for screen readers, a diagram, or the code block's header)
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('.code-head, .katex-mathml, .diagram, svg, [data-nk], .gu') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  let last = null;
  while (walker.nextNode()) last = walker.currentNode;
  const caret = document.createElement('span');
  caret.className = 'tw-caret';
  if (last) last.parentNode.insertBefore(caret, last.nextSibling); else body.append(caret);
}

// ------------------------------------------------------------------ tools & prompts
const TOOL_DEFS = {
  list_dir: { ...CORE.list_dir },
  read_file: { ...CORE.read_file },
  find_files: { description: 'Find files by name: a name, a part of one, or a pattern (*.test.js, src/**/*.ts, {a,b}.json), newest first, with size and date. Use it instead of listing folders one by one or running dir/find. Skips generated folders and says which.', parameters: { type: 'object', properties: { pattern: { type: 'string', description: 'A file name, part of one, or a pattern' }, path: { type: 'string', description: 'Folder to look in, default "."' }, type: { type: 'string', enum: ['file', 'folder', 'any'], description: 'Default file' }, sort: { type: 'string', enum: ['newest', 'name', 'size'] }, limit: { type: 'integer', description: 'Default 100' }, offset: { type: 'integer', description: 'Skip this many (the next page)' } }, required: ['pattern'] } },
  search_files: { description: 'Search inside files (regex, like grep), recursively. Returns path:line: text. context shows the lines around each hit; output "files" gives only the file names, "count" the hits per file. Skips generated folders, lockfiles, minified, binary and very large files, and says what it left out and how to go on. To find files by name use find_files. mode "ast": a code-shaped pattern ($NAME for one node, $$$ for any number), like console.log($$$) or function $F($$$) { $$$ }, matched structurally (lang: js, ts, py, go, rust…).', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string', description: 'Folder or file to search, default "."' }, glob: { type: 'string', description: 'Only these files: *.js, or several like "*.js, !*.test.js"' }, context: { type: 'integer', description: 'Lines to show before and after each hit (0-20)' }, case_sensitive: { type: 'boolean', description: 'Exact capital letters (default false)' }, output: { type: 'string', enum: ['lines', 'files', 'count'], description: 'Default lines' }, multiline: { type: 'boolean', description: 'The pattern may go over several lines' }, limit: { type: 'integer', description: 'Hits to show (default 200)' }, offset: { type: 'integer', description: 'Skip this many hits (the next page)' }, mode: { type: 'string', enum: ['regex', 'ast'], description: 'regex (default) or ast (structural)' }, lang: { type: 'string', description: 'ast mode: the language of the pattern' } }, required: ['pattern'] } },
  repo_map: { description: 'A map of a project you have not seen (when CodeGraph is not set up): its most-used source files, each with the functions, classes and types it defines and their line numbers, in a few thousand characters. focus puts the files about the task first; path maps one subfolder.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Folder to map, default "."' }, focus: { type: 'string', description: 'Words of the task, like "auth login"' }, budget: { type: 'integer', description: 'Size of the map in characters (default 6000, at most 20000)' } } } },
  write_file: { ...CORE.write_file },
  edit_file: { ...CORE.edit_file },
  notebook_edit: { ...CORE.notebook_edit },
  multi_edit: { ...CORE.multi_edit },
  apply_patch: { ...CORE.apply_patch },
  batch_tools: { ...CORE.batch_tools },
  manage_mcp: { description: 'MCP (Model Context Protocol) servers: list them (with their tools and state), add one (url alone is enough: the server\'s address, like "https://mcp.context7.com/mcp"; or command: the command line from the server\'s README, like "npx -y @modelcontextprotocol/server-memory". name is optional: derived from the url or package when missing. env/headers for its variables), connect (start or restart one; with a url for a server not added yet, it adds it; also allows a project .mcp.json server), or remove one. A server that signs in with OAuth opens the user\'s browser automatically and waits for the sign-in. The user approves before a server starts, and a download asks first. Its tools then work as mcp_<server>_<tool>.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'connect', 'remove'] }, name: { type: 'string', description: 'Short server name, like memory or github (optional: derived from the url or command)' }, command: { type: 'string', description: 'add: the command line that starts it' }, args: { type: 'array', items: { type: 'string' }, description: 'add: arguments, if not in command' }, url: { type: 'string', description: 'add or connect: the server\'s address (Streamable HTTP or SSE); alone it is enough' }, env: { type: 'object', description: 'add: variables, like {"API_KEY": "..."}; only values the user gave you' }, headers: { type: 'object', description: 'add: HTTP headers for a url server, like {"Authorization": "Bearer ..."}; only values the user gave you' } }, required: ['action'] } },
  find_tool: { description: 'Every tool you have, and loading one. With no query (or "all"): the complete list by group, built-in ones and those of REA, MCP servers, plugins and extensions; "all github" or "all <server>" gives one group with what each does. Use that when the user asks what you can do or which tools you have. With words for what you want to do ("apply a patch to several files", "run a server in the background", "make an installer") or exact names separated by commas: the matching tools are added for the rest of this chat, and the result shows how to call them.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Leave out for the whole list' } } } },
  run_e2e: { description: "Run the project's end-to-end tests: plain-language specs in .comedy/tests/<name>.test.md, each step a line like - open /login, - type \"ada@example.com\" into \"Email\", - click \"Sign in\", - see \"Welcome\", - not see \"Error\", - url contains /home, - press Enter, - select \"Red\" in \"Colour\", - check \"I agree\", - wait for \"Done\", - screenshot, - js <expression that must be true>. Header lines: base: http://localhost:PORT, allow: hosts the page may reach (only this PC by default), viewport: 390x844; ## Name starts another test. They run in a headless Chrome or Edge with a throwaway profile; a failed step gives the reason and a screenshot. Start the dev server first (manage_task).", parameters: { type: 'object', properties: { spec: { type: 'string', description: 'One spec (its name, or its file); default: all' }, base: { type: 'string', description: 'Where relative addresses go, when the spec has no base:' }, headed: { type: 'boolean', description: 'Show the browser window' } } } },
  user_browser: { description: "Use the user's own browser (Chrome, Edge, Brave or Vivaldi with the Comedy Harness Bridge extension), where they are signed in. The user is asked before every call. action: tabs (list open tabs), open (url in a new tab), navigate (tab to url), back, read (a tab's text and its numbered elements), click (index from read, or selector, or target_text), type (text into index/selector/target_text; submit: true sends the form), scroll (amount in pixels), screenshot (for a model that can see images), eval (JavaScript in the page; returns its value), close. tab: the tab id (default: the active tab). It never types into password fields: the user signs in.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'navigate', 'back', 'read', 'click', 'type', 'scroll', 'screenshot', 'eval', 'close'] }, tab: { type: 'number', description: 'Tab id from tabs or open (default: the active tab)' }, url: { type: 'string' }, index: { type: 'number', description: 'Element number from read' }, selector: { type: 'string', description: 'CSS selector' }, target_text: { type: 'string', description: 'Visible text of the element' }, text: { type: 'string', description: 'What to type' }, submit: { type: 'boolean' }, amount: { type: 'number' }, code: { type: 'string', description: 'JavaScript for eval' }, max: { type: 'number', description: 'Most characters of text for read (default 12000)' } }, required: ['action'] } },
  run_code: { description: "Code mode: JavaScript that does many steps in one go by calling tools; big results stay in the code and only what you console.log or return comes back to you. The app's tools: `await tools.read_file({ path })` (also list_dir, search_files, find_files, write_file, edit_file, multi_edit, apply_patch, run_command, lsp, web_search, web_fetch, look_at_image, github_prs…; they return text). Every MCP and REA tool: `await servers.<server>.<tool>(input)` (JSON answers come back as objects to filter). Find tools without loading them all: `await listServers()`, `await searchTools('spreadsheet', 'name' | 'description' | 'full')`, `await describeTool(name)`, or `await fs.ls('servers/<server>')` and `await fs.read('servers/<server>/<tool>.js')`. Keep files between runs in workspace/ (`fs.write`, `fs.read`, `fs.readJson`, `fs.ls`), small values with `store(key, value)` / `load(key)`, and reusable functions with `saveSkill(name, code, description)` then `const m = await importSkill(name)`. A call that needs the user's OK fails inside code (call that tool directly), but MCP tools the code names are asked once for the whole run. No file, network or program access except through these. The last expression (or what code with await returns) is the result; names stay between runs in this chat; reset: true starts fresh. private: true shows emails, phone and card numbers to you as tokens like [EMAIL_1] (pass a token to a tool as it is). workflow: run a saved workflow (.comedy/workflows/<name>.js) with input; workflow 'list' lists them.", parameters: { type: 'object', properties: { code: { type: 'string', description: 'JavaScript to run' }, workflow: { type: 'string', description: 'A saved workflow to run instead of code ("list" lists them)' }, input: { type: 'object', description: 'The workflow\'s input (it sees it as input)' }, timeout: { type: 'number', description: 'Seconds before it is stopped (default 60, at most 300)' }, private: { type: 'boolean', description: 'Hide personal data (emails, phone and card numbers) from you as tokens' }, reset: { type: 'boolean', description: 'Forget the variables of earlier runs' } } } },
  lsp: { ...CORE.lsp },
  find_guide: { ...CORE.find_guide },
  run_command: { ...CORE.run_command },
  manage_task: { ...CORE.manage_task },
  package_app: { description: 'Finish an app you built: writes update.bat in its folder (one double-click updates everything: git pull, dependencies, rebuild, installer) and the installer scripts. Then run "update.bat nopause": it makes installer\\<name>-Setup-<version>.exe (Start menu shortcut, uninstaller). Details: find_guide update-and-installer.', parameters: { type: 'object', properties: {
    name: { type: 'string', description: 'The app\'s name as the user sees it' },
    folder: { type: 'string', description: 'The app\'s folder, relative to the working folder (default ".")' },
    launch: { type: 'string', description: 'What the shortcut opens, inside what gets installed: "index.html", "main.py", "index.js", "My App.exe"' },
    version: { type: 'string', description: 'Default: package.json version or 1.0.0' },
    update: { type: 'array', items: { type: 'string' }, description: 'Commands that update the dependencies ("call" before npm/npx). Default: from package.json or requirements.txt' },
    build: { type: 'array', items: { type: 'string' }, description: 'Commands that build the app. Default: npm run build if package.json has it' },
    output: { type: 'string', description: 'The build output folder to install. Default: the app folder itself' },
    files: { type: 'array', items: { type: 'string' }, description: 'Or: the files and folders to install, inside the app folder ("index.html", not "my-app/index.html")' },
    exe: { type: 'string', description: 'The app\'s .exe, closed before updating' },
    desktop: { type: 'boolean', description: 'Desktop shortcut too (default true)' },
    overwrite: { type: 'boolean', description: 'Replace an existing update.bat (read it first)' },
  }, required: ['name', 'launch'] } },
  create_artifact: { description: "Save an artifact and show it in the Artifacts pane. type: markdown (a report), html (an interactive page; it can keep data with window.comedy.store.get/set and ask the AI with window.comedy.ask), mermaid (a diagram), chart (content is a Chart.js config in JSON: { \"type\": \"bar\", \"data\": { \"labels\": [...], \"datasets\": [{ \"label\": \"...\", \"data\": [...] }] } }), table (CSV with a header line, or JSON rows; sortable and searchable), slides (Markdown, one slide per part between lines with only ---). The same title again saves a new version. placement: inline shows a small widget right in the chat (html, chart, table or mermaid; at most 450 px tall, so design it compact: a slider, a calculator, a small chart); pane (default) opens the Artifacts pane.", parameters: { type: 'object', properties: { title: { type: 'string' }, type: { type: 'string', enum: ['markdown', 'html', 'mermaid', 'chart', 'table', 'slides'] }, content: { type: 'string' }, summary: { type: 'string' }, placement: { type: 'string', enum: ['pane', 'inline'] } }, required: ['title', 'content'] } },
  use_skill: { description: 'Older name of find_guide: load a guide by name.', parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  create_skill: { ...CORE.create_skill },
  web_fetch: { ...CORE.web_fetch },
  web_interact: { ...CORE.web_interact },
  todo_write: { ...TODO_TOOL },
  ask_user: { description: ASK_USER_DESCRIPTION, parameters: ASK_USER_PARAMS }, // public/turnend.js: details, previews, a recommendation, several picks, several questions
  [VIEW_IMAGE_TOOL]: { description: VIEW_IMAGE_DESCRIPTION, parameters: VIEW_IMAGE_PARAMS }, // public/lookback.js: a picture from earlier in the chat again
  [FIND_IMAGES_TOOL]: { description: FIND_IMAGES_DESCRIPTION, parameters: FIND_IMAGES_PARAMS },
  web_search: { ...CORE.web_search },
  search_chats: { description: SEARCH_CHATS_DESCRIPTION, parameters: { type: 'object', properties: { query: { type: 'string', description: 'Key words of what the user is referring to, e.g. "Lua inventory script"' }, queries: { type: 'array', items: { type: 'string' }, description: '2-4 wordings of the same thing, also in the user\'s other languages' }, project: { type: 'string', description: 'Only this project (its folder or name)' }, tag: { type: 'string', description: 'Only chats with this tag' }, archived: { type: 'boolean', description: 'true: only archived chats; false: only chats not archived' }, from: { type: 'string', description: 'Only chats from this date (YYYY-MM-DD)' }, to: { type: 'string', description: 'Only chats up to this date (YYYY-MM-DD)' } }, required: ['query'] } },
  read_chat: { ...CORE.read_chat, description: READ_CHAT_DESCRIPTION },
  read_chat_notes: { ...CORE.read_chat_notes, description: READ_NOTES_DESCRIPTION },
  remember: { description: REMEMBER_TOOL_DESCRIPTION, parameters: REMEMBER_PARAMS },
  memory_list: { ...CORE.memory_list },
  memory_read: { ...CORE.memory_read },
  memory_write: { description: 'Older name of remember: save a long-term memory, or rewrite one (give its id).', parameters: REMEMBER_PARAMS },
  memory_forget: { ...CORE.memory_forget },
  schedule_task: { ...CORE.schedule_task },
  delegate_task: { description: 'Hand a self-contained sub-task to a helper agent with its own fresh context. Give it complete instructions in the task text. agent: one of the project\'s custom helper agents, when one fits. isolation "worktree": the helper works in its own Git copy of the project (on a branch), so helpers working at the same time never touch the same files; its changes come back as a branch to merge.', parameters: { type: 'object', properties: { task: { type: 'string', description: 'Complete instructions for the helper' }, agent: { type: 'string', description: 'Optional: the name of a custom helper agent' }, isolation: { type: 'string', enum: ['none', 'worktree'] }, background: { type: 'boolean', description: 'true: you go on while it works; its report comes back as a note when it is done' } }, required: ['task'] } },
  monitor: { ...CORE.monitor },
  schedule_wakeup: { ...CORE.schedule_wakeup },
  send_message: { description: 'Send a short message to a teammate (a helper working at the same time, by name) or to "lead" (the agent that handed out the work). It arrives on their next step.', parameters: { type: 'object', properties: { to: { type: 'string' }, message: { type: 'string' } }, required: ['to', 'message'] } },
  task_board: { description: 'The team\'s shared task list: list it, add a task, claim one (so nobody else does it), or mark one done with its result.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'claim', 'done'] }, task: { type: 'string', description: 'add: the task' }, id: { type: 'string', description: 'claim / done: the task id' }, result: { type: 'string', description: 'done: what came of it' } }, required: ['action'] } },
  enter_worktree: { ...CORE.enter_worktree },
  exit_worktree: { ...CORE.exit_worktree },
  submit_plan: { description: 'Present your finished plan (Markdown) to the user for approval. Only in plan mode.', parameters: { type: 'object', properties: { plan: { type: 'string' } }, required: ['plan'] } },
};
// Studio tools (dice, coin, calculator, palettes, text in images, Office files). The layout guides come from the server.
let studioGuides = {};
Object.assign(TOOL_DEFS, studioToolDefs(studioGuides), NOTE_TOOL_DEFS, Object.fromEntries(EXTRA_TOOL_DEFS.map((t) => [t.name, { description: t.description, parameters: t.parameters }])));
TOOL_DEFS.listen_to_sound = { description: LISTEN_TOOL_DEF.function.description, parameters: LISTEN_TOOL_DEF.function.parameters }; // the hidden hearing plugin
Object.assign(TOOL_DEFS, VIDEO_TOOL_DEFS); // the hidden video tools: in the catalog only while the chat has a video (toolCatalog)
const EXTRA_TOOL_NAMES = EXTRA_TOOL_DEFS.map((t) => t.name);
TOOL_DEFS.start_session = { description: START_SESSION_DESCRIPTION, parameters: START_SESSION_PARAMS }; // public/forks.js
// The end of a job and what goes with it (public/turnend.js): the next-step box, chapters, handing the job over.
TOOL_DEFS.wrap_up = { description: WRAP_UP_DESCRIPTION, parameters: WRAP_UP_PARAMS };
TOOL_DEFS.mark_chapter = { description: MARK_CHAPTER_DESCRIPTION, parameters: MARK_CHAPTER_PARAMS };
TOOL_DEFS.hand_off_task = { description: HAND_OFF_DESCRIPTION, parameters: HAND_OFF_PARAMS };
const EXTRA_PLAN_NAMES = [...EXTRA_PLAN_TOOLS];
async function loadStudioGuides() {
  try { studioGuides = await api('/api/studio/guides'); Object.assign(TOOL_DEFS, studioToolDefs(studioGuides)); } catch { /* the tools still work without the long descriptions */ }
}
// What "REA" in a message means, added next to it for every model (they would guess otherwise).
const reaNote = () => `[REA means Reverse Engineer Anything: the reverse-engineering toolkit built into Comedy Harness (${REA_NAMES.length ? `its tools are rea_*, found with find_tool, and its guide is reverse-engineer-anything` : 'it is not installed on this computer, so its tools are not available'}).]`;
// REA (Reverse Engineer Anything), built in: every tool of the installed REA becomes rea_<name> in the catalog (found
// with find_tool, or loaded by the user's words). The ones that run programs, touch devices or write files ask first.
let REA_NAMES = [];
const REA_RISKY_SET = new Set();
async function loadReaTools(refresh = false) {
  try {
    const r = await api(`/api/rea/tools${refresh ? '?refresh=1' : ''}`);
    for (const n of REA_NAMES) delete TOOL_DEFS[n];
    REA_RISKY_SET.clear();
    const defs = reaDefs(r.tools || []);
    for (const d of defs) { TOOL_DEFS[d.name] = { description: d.description, parameters: d.parameters }; if (d.risky) REA_RISKY_SET.add(d.name); }
    REA_NAMES = defs.map((d) => d.name);
    state.reaTools = REA_NAMES;
    return r;
  } catch { return null; }
}
// The setup guide (public/setup.html in a frame): how to use Ollama, Obsidian and GitHub in Comedy Harness
// (public/useguides.js), each installed from there when it is missing. A card about half as big as the window, like a note
// on top of the app, which stays in sight around it.
function openSetupGuide(page = '') {
  if (document.getElementById('setup-overlay')) return;
  const box = document.createElement('div');
  box.id = 'setup-overlay';
  box.innerHTML = `<div class="guide-card"><iframe title="${esc(T('Setup Guide'))}" src="/setup.html?in=app${page ? `&page=${page}` : ''}"></iframe></div>`;
  box.onclick = (e) => { if (e.target === box) box.querySelector('iframe').contentWindow?.postMessage({ type: 'ch-setup-esc' }, location.origin); }; // beside the card: closed, as a dialog is
  document.body.append(box);
  const onMsg = async (e) => {
    if (e.origin !== location.origin) return;
    if (e.data?.type === 'ch-setup-close') { box.remove(); removeEventListener('message', onMsg); }
    // The guide's "Try" (a question for the message box) and its Settings buttons (public/setup.js, renderUse).
    if (e.data?.type === 'ch-setup-try' && typeof e.data.text === 'string') { const input = $('#input'); if (input) { input.value = e.data.text.slice(0, 500); autosize(); input.focus(); } }
    if (e.data?.type === 'ch-setup-settings' && ['general', 'models', 'permissions', 'obsidian', 'about'].includes(e.data.tab)) openSettings(e.data.tab);
    // The guide saved it in the settings (lib/setup/index.js, setLanguage): the app shows it too.
    if (e.data?.type === 'ch-setup-language' && typeof e.data.language === 'string') { state.settings.language = await setLanguage(e.data.language); renderAll(); renderStatus(); }
  };
  addEventListener('message', onMsg);
}
document.addEventListener('click', async (e) => {
  if (e.target.closest?.('#s-setup')) { closeModal(); openSetupGuide('guides'); return; }
  if (!e.target.closest?.('#s-uninstall')) return;
  if (!await confirmDialog(T('Uninstall Comedy Harness?'), T('Comedy Harness closes and the uninstaller opens. It shows what it removes and what you keep before it does anything.'), T('Open the Uninstaller'), T('Cancel'))) return;
  api('/api/setup/uninstall-window', { method: 'POST', body: '{}' }).catch((err) => toast(err.message, true));
});
// REA still installs in the background on a PC that had none: its tools join as soon as it is there. Half an hour of
// waiting, and on a slow line as long as the install runs.
function waitForRea(tries = 90) {
  setTimeout(async () => {
    const st = await api('/api/rea/status').catch(() => null);
    if (st?.found) { await loadReaTools(true); return; }
    if (tries <= 1 && !(await api('/api/lsp/status').catch(() => null))?.tools?.running) return;
    if (!REA_NAMES.length) waitForRea(Math.max(1, tries - 1));
  }, 20000);
}
// Other MCP servers (lib/mcpservers.js): the ones added in Customizations → MCP or by an AI with manage_mcp, and a
// project's .mcp.json once the user allowed it. Their tools join the catalog as mcp_<server>_<tool>, per working
// folder (a project's .mcp.json only counts in that project). Every one of them asks before it runs (not in Turbo).
const MCP_INFO = new Map(); // tool name -> { server, label, tool, readOnly } (label: the server's name as a person reads it)
const mcpByWs = new Map(); // folder -> { at, names, servers }
const wsKey = (ws) => String(ws || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
async function loadMcpTools(ws, { refresh = false, wait = 25000 } = {}) {
  try {
    const r = await api(`/api/mcp/tools?workspace=${encodeURIComponent(ws || '')}&wait=${wait}${refresh ? '&refresh=1' : ''}`);
    const defs = mcpDefs(r.servers || []);
    for (const d of defs) { TOOL_DEFS[d.name] = { description: d.description, parameters: d.parameters }; MCP_INFO.set(d.name, { server: d.server, label: d.label, tool: d.tool, readOnly: d.readOnly, prefix: `mcp_${(r.servers || []).find((x) => x.name === d.server)?.slug || ''}` }); }
    // A server set up with "alwaysLoad": true has its tools loaded from the start (not found with find_tool first).
    const always = new Set(defs.filter((d) => (r.servers || []).find((x) => x.name === d.server)?.alwaysLoad).map((d) => d.name));
    mcpByWs.set(wsKey(ws), { at: Date.now(), names: defs.map((d) => d.name), servers: r.servers || [], always });
    return r;
  } catch { return null; }
}
// Loaded at the start of a turn (from the cache on disk: quick), at most every 20 seconds per folder.
const EXT_TOOL_INFO = new Map(); // tool name -> { extension, readOnly }
const extByWs = new Map(); // folder -> { at, tools, commands, panels, virtualModels }
async function loadExtensions(ws) {
  try {
    const r = await api(`/api/extensions?workspace=${encodeURIComponent(ws || '')}`);
    const k = wsKey(ws);
    const prev = extByWs.get(k);
    if (prev) for (const n of prev.tools) { delete TOOL_DEFS[n]; EXT_TOOL_INFO.delete(n); }
    const names = [];
    for (const t of r.tools || []) {
      if (!t?.name || TOOL_DEFS[t.name]) continue;
      TOOL_DEFS[t.name] = { description: t.description || t.name, parameters: t.parameters || { type: 'object', properties: {} } };
      EXT_TOOL_INFO.set(t.name, { extension: t.extension, readOnly: !!t.readOnly });
      names.push(t.name);
    }
    extByWs.set(k, { at: Date.now(), tools: names, commands: r.commands || [], panels: r.panels || [], virtualModels: r.virtualModels || [], compactorsCount: (r.compactors || []).length });
    return r;
  } catch { return null; }
}
const extToolNames = (s) => extByWs.get(wsKey(s?.workspace))?.tools || [];
const extCommandsOf = (s) => extByWs.get(wsKey(s?.workspace))?.commands || [];
async function ensureMcp(s) {
  await ensureCodeHost(s.workspace);
  const have = mcpByWs.get(wsKey(s.workspace));
  if (!have || Date.now() - have.at > 20000) await loadMcpTools(s.workspace, { wait: have ? 3000 : 8000 });
  const extHave = extByWs.get(wsKey(s.workspace));
  if (!extHave || Date.now() - extHave.at > 20000) await loadExtensions(s.workspace);
}
// Where a project's repository is hosted ('github', 'gitlab', 'gitea', or '' when there is none or it is another one): the
// chat gets the tools for that one (public/toolchoice.js).
const codeHosts = new Map();
async function ensureCodeHost(ws) {
  const key = wsKey(ws); const have = codeHosts.get(key); if (have && Date.now() - have.at < 60000) return;
  const r = ws ? await api(`/api/git/host?workspace=${encodeURIComponent(ws)}`).catch(() => null) : null;
  codeHosts.set(key, { host: r ? r.host || '' : have?.host || '', at: Date.now() });
}
const mcpNames = (s) => mcpByWs.get(wsKey(s.workspace))?.names || [];
const mcpServersOf = (s) => mcpByWs.get(wsKey(s.workspace))?.servers || [];
// The servers with tools, for the notes: { name, tools, prefix }.
const mcpSummary = (s) => mcpServersOf(s).filter((x) => (x.toolDefs || []).length).map((x) => ({ name: x.label || x.name, tools: x.toolDefs.length, prefix: `mcp_${x.slug}_*` }));
const webOn = () => state.settings.webSearch !== false && effectivePerm(state.current).internetAccess !== 'off';
const WEB_TOOLS = ['web_search', 'web_fetch', 'web_interact', FIND_IMAGES_TOOL];
// Plain conversation on a local model ("tell me a joke", "what does lowkey mean") does not need 30 tool descriptions
// in front of it: that is thousands of tokens the PC has to read before the first word comes out. Anything that
// smells like work on files, code, the web or the PC keeps the full agent (HEAVY_TURN is shared in public/datenote.js).
function lightTurn(s, model) {
  // Talk while a chess game is on the board ("go easy on me", "nice move!"): a chat, not a job, for every model (no
  // job nudges: "I'll play fair" is not a step it forgot to take).
  if (s.mode === 'agent' && !s.subagent && !s.automation && chessLive(s)) { const lu = lastUserMsg(s); const w = lu ? userWords(lu) : ''; if (lu && !(lu.attachments || []).length && w.length <= 240 && CG.gameTalk(w, intentText(w))) return true; }
  if (model.provider !== 'ollama' || s.mode !== 'agent' || s.subagent || s.automation) return false;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || (lastUser.attachments || []).length) return false;
  const text = String(lastUser.content || '');
  if (text.length > 240 || HEAVY_TURN.test(text) || HEAVY_TURN.test(intentText(text))) return false; // (any language: "buatkan aplikasi…", "アプリを作って")
  if (wordsNeedTool(text, intentText(text))) return false; // "draw a red balloon", "say it out loud": the tool for it stays within reach
  if (!hasCap(model, 'vision') && VISION_WORDS.test(text) && chatHasImages(s)) return false; // about a picture this model can't see: built-in vision stays within reach
  if (hasCap(model, 'vision') && (VISION_PRECISION_WORDS.test(text) || VISION_PRECISION_WORDS.test(intentText(text))) && chatHasImages(s)) return false; // precision measurement / diff / zoom on a picture: look_at_image stays within reach
  if (colorPickIntent(text, intentText(text)) && chatHasImages(s)) return false; // a picture's colours: the colour picker stays within reach
  if (chatVideos(s.messages).length) return false; // a chat with a video is about the video: the video tools stay within reach
  if (MCP_WORDS.test(text) || mcpWanted(text, mcpServersOf(s)).length) return false; // MCP, or a server's name: its tools are the point (gemma4:e4b got only web tools and made one up)
  return !s.messages.slice(-8).some((m) => m.role === 'assistant' && (m.toolCalls || []).length); // not in the middle of a job
}
// screen_capture sees this PC's screen wherever the server can (lib/computer/look.js; /api/info says): the desktop app,
// and the browser version on Windows, macOS and Linux with a display. It asks every time, in every mode.
const screenVisible = () => !!window.comedyDesktop || !!state.info?.screenCapture;
// Tools that only make sense in a working folder: a chat in No project is not offered them (the server refuses them
// too: noFolderProblem in server.js).
const NEEDS_FOLDER = new Set(['run_command', 'manage_task', 'package_app', 'apply_patch', 'create_artifact', 'batch_tools', 'test_copy', 'rename_symbol']);
// Every tool this chat's mode allows, loaded or not.
function toolCatalog(s, model, skip, light, notes) {
  if (!hasCap(model, 'tools')) {
    // ReAct (public/react.js): a model that cannot call tools natively still works in the agent modes, with the small
    // everyday set driven by one JSON decision per reply (the request builders send no tools array; streamReact parses).
    if (!['agent', 'goal', 'boost'].includes(s.mode) || light) return []; // (a "hello" is answered in plain words)
    let names = [...reactTools(s.mode), ...REACT_MORE.filter((n) => (s.activeTools || []).includes(n))].filter((n) => TOOL_DEFS[n]);
    if (!webOn()) names = names.filter((n) => !WEB_TOOLS.includes(n));
    if (s.noFolder) names = names.filter((n) => !NEEDS_FOLDER.has(n));
    const cmode = customMode(s);
    if (cmode?.tools) names = names.filter((n) => modeAllowsTool(cmode, n));
    if (skip?.size) names = names.filter((n) => !skip.has(n));
    return names;
  }
  const web = webOn() ? WEB_TOOLS : [];
  // Obsidian note tools only for a message about notes (run.noteTurn), and never for local models: the harness does those steps (autoNotes).
  const noteNames = notes && model.provider !== 'ollama' && s.mode !== 'plan' ? [...NOTE_READ, ...NOTE_WRITE] : notes && s.mode === 'plan' && model.provider !== 'ollama' ? NOTE_READ : [];
  let names = s.mode === 'chat' ? [...web, ...CHAT_MODE_BASE, ...(chatHasImages(s) ? VISION_TOOLS : []), ...CHAT_MODE_DESKTOP, 'computer', 'screen_capture', ...CHAT_MODE_MEDIA]
    : s.mode === 'plan'
      ? ['list_dir', 'read_file', 'search_files', 'find_files', 'find_tool', 'find_guide', 'batch_tools', 'lsp', 'repo_map', ...web, 'search_chats', 'read_chat', 'read_chat_notes', ...STUDIO_READ, ...VISION_TOOLS, ...EXTRA_PLAN_NAMES, 'ask_user', 'submit_plan']
      : ['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'run_command', 'find_tool', 'find_guide', 'todo_write', 'ask_user', 'multi_edit', 'apply_patch', 'notebook_edit', 'lsp', 'repo_map', 'run_code', 'run_e2e', ...(state.settings.userBrowser ? ['user_browser'] : []), 'batch_tools', 'manage_task', 'package_app', 'create_artifact', 'create_skill', 'schedule_task', ...web, 'search_chats', 'read_chat', 'read_chat_notes', ...STUDIO_READ, 'start_chess', ...STUDIO_MAKE, ...VISION_TOOLS, 'remember', 'memory_list', 'memory_read', 'memory_write', 'memory_forget', 'enter_worktree', 'exit_worktree', 'monitor', 'schedule_wakeup', ...EXTRA_TOOL_NAMES];

  // The hidden video tools, in every mode, while the chat has a video (a chat from before videos were kept too: the
  // tools then say the original is gone). A sheet of frames is no use to a model that can't see.
  if (chatVideos(s.messages).length) names.push('inspect_frame', 'diff_frames', ...(hasCap(model, 'vision') ? ['scrub_clip'] : []));
  if (chatSounds(s).length) names.push('listen_to_sound'); // the hidden hearing plugin: a sound in this chat to look closer at
  if (picturesOf(s).length) names.push(VIEW_IMAGE_TOOL); // a picture from earlier in the chat, again (public/lookback.js)
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent) names.push('delegate_task'); // teamwork is always on
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent && !s.startedBy && !lastUserMsg(s)?.wake) names.push('start_session'); // a separate chat at the same time (public/forks.js); none from a started chat, none in a wake-up turn
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent) names.push('wrap_up', 'mark_chapter'); // the next-step box and chapters (public/turnend.js)
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent && !s.startedBy && s.handOffOffered && !lastUserMsg(s)?.wake) names.push('hand_off_task'); // only once the user asked something while it worked (deliverSteer)
  if (s.team) names.push('send_message', 'task_board'); // a helper on a team, or the lead while the team exists
  // REA's tools in every agent mode; Plan mode gets the ones that only look (no programs run, no files written).
  if (s.mode !== 'chat') names.push(...(s.mode === 'plan' ? REA_NAMES.filter((n) => !REA_RISKY_SET.has(n)) : REA_NAMES));
  // Other MCP servers' tools (Plan Mode: the ones their server marks read-only), and manage_mcp to add and connect servers.
  if (s.mode !== 'chat') names.push(...(s.mode === 'plan' ? mcpNames(s).filter((n) => MCP_INFO.get(n)?.readOnly) : mcpNames(s)));
  if (s.mode !== 'chat') names.push(...(s.mode === 'plan' ? extToolNames(s).filter((n) => EXT_TOOL_INFO.get(n)?.readOnly) : extToolNames(s)));
  if (!['chat', 'plan'].includes(s.mode)) names.push('manage_mcp');
  // Local models get Office files built by the harness (autoStudioOffice), so the long file-building tool descriptions stay out of their small context.
  // (The same goes for dice, coins, palettes and text in images: autoStudioQuick does them, exactly.) Dice, the coin and
  // the chess board stay within reach when the chat is about them ("again" after a roll: harnessWanted). The calculator
  // always does: a sum inside a story ("a $40 shirt at 25% off") is not worked out beforehand, and it was searched on the web.
  if (model.provider === 'ollama') names = names.filter((n) => (!STUDIO_TOOLS.has(n) && n !== 'start_chess') || n === 'calculate' || (HARNESS_ACTIONS.includes(n) && harnessWanted(s, n)));
  if (chessLive(s)?.chess.phase === 'play') names = names.filter((n) => n !== 'start_chess'); // one game at a time
  if (light) names = names.filter((n) => (WEB_TOOLS.includes(n) && (n !== FIND_IMAGES_TOOL || wantsPictures(userWords(lastUserMsg(s))))) || n === 'search_chats' || n === 'read_chat' || n === 'remember' || n === VIEW_IMAGE_TOOL || (n === 'calculate' && /\d/.test(userWords(lastUserMsg(s) || {}))) || (HARNESS_ACTIONS.includes(n) && harnessWanted(s, n)));
  if (s.noFolder) names = names.filter((n) => !NEEDS_FOLDER.has(n)); // No project: nothing that needs a working folder
  if (!screenVisible()) names = names.filter((n) => n !== 'screen_capture'); // (no screen to see from here: Linux with no display, another OS)
  const cmode = customMode(s);
  if (cmode?.tools) names = names.filter((n) => modeAllowsTool(cmode, n)); // a custom mode's own tools list
  names.push(...noteNames);
  if (skip?.size) names = names.filter((n) => !skip.has(n));
  return names;
}
// What an agent turn starts with: the everyday tools. The rest of the catalog is found with find_tool (or called by
// name) and then stays loaded for the chat. That is OpenCode's partial tool catalog with a search function, and what
// keeps the prompt small enough for local models (who used to lose multi_edit, patches and the rest altogether).
const CORE_TOOLS = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'run_command', 'todo_write', 'ask_user', 'find_tool', 'find_guide', 'web_search', 'web_fetch', 'calculate', 'submit_plan', 'delegate_task']);
const MAX_ACTIVE = 8; // loaded extras kept per chat (oldest dropped first), so a long chat does not regrow the prompt
function loadedHere(s, model, n) {
  if (n === 'listen_to_sound' || n === VIEW_IMAGE_TOOL) return true; // only in the catalog when the chat has a sound / pictures
  if (VIDEO_TOOL_SET.has(n)) return true; // only in the catalog while the chat has a video
  if (n === 'hand_off_task') return true; // only in the catalog once the user asked something while it worked
  if (n === 'sleep_timer' && (state.tasks || []).some((t) => t.sessionId === s.id && t.status === 'running')) return true; // a background task runs here: waiting is everyday
  if (n === FIND_IMAGES_TOOL) return !isLocalModel(model) || (s.activeTools || []).includes(n); // local models: when the message asks to see something (TOOL_TRIGGERS)
  if (n === 'wrap_up' || n === 'mark_chapter') return !isLocalModel(model) || (s.activeTools || []).includes(n); // small local models: found by name (the harness writes their recap)
  if (CORE_TOOLS.has(n) || NOTE_TOOLS.has(n) || (s.activeTools || []).includes(n) || mcpByWs.get(wsKey(s.workspace))?.always?.has(n) || EXT_TOOL_INFO.has(n)) return true;
  if (HARNESS_ACTIONS.includes(n)) return true; // (a local model has them only when the chat is about them: toolCatalog)
  return model.provider !== 'ollama' && STUDIO_TOOLS.has(n); // cloud models keep the studio tools they were tuned with
}
// The order stays put from one request to the next: the everyday tools in catalog order, then the loaded extras in
// the order they were loaded (a new one goes at the end). The tool list is the start of every prompt, so a tool
// slotted into its middle made the model (and a provider's prompt cache) read everything after it again.
function toolsFor(s, model, skip, light, notes) {
  const every = toolCatalog(s, model, skip, light, notes); const held = heldTools(s, every); const all = every.filter((n) => !held.has(n));
  const def = (name) => ({ type: 'function', function: { name, ...TOOL_DEFS[name] } });
  const lazy = s.mode !== 'chat' && !light && all.includes('find_tool');
  if (!lazy) return all.map(def);
  const extra = (s.activeTools || []).filter((n) => all.includes(n));
  const late = new Set(extra);
  return [...all.filter((n) => !late.has(n) && loadedHere(s, model, n)), ...extra].map(def);
}
// The tools of this chat that are kept back for one that does the same (public/toolchoice.js), each with that one.
const heldTools = (s, all) => heldBack(all, { host: codeHosts.get(wsKey(s.workspace))?.host || '' });
// The catalog's tools that are not loaded yet. The older names of a pair come along marked old: a call to one runs, but
// it is neither listed nor loaded.
function laterTools(s, model, skip, light, notes) {
  const all = toolCatalog(s, model, skip, light, notes); const held = heldTools(s, all);
  const lazy = s.mode !== 'chat' && !light && all.includes('find_tool');
  return all.filter((n) => held.has(n) || (lazy && !loadedHere(s, model, n))).map((name) => ({ type: 'function', function: { name, ...TOOL_DEFS[name], ...(held.has(name) ? { old: held.get(name) } : {}) } }));
}
// The tools a chat's turn has called so far (runToolCall): never dropped from the loaded extras in that turn.
const turnUsed = new WeakMap();
// When each loaded extra was last used (chat -> Map name -> tick): the one used longest ago goes first when there
// are too many. A tool that is used again keeps its place in the list (see toolsFor).
const toolUse = new WeakMap();
let toolTick = 0;
function activateTools(s, names) {
  const act = (s.activeTools ||= []);
  const use = toolUse.get(s) || toolUse.set(s, new Map(act.map((n, i) => [n, i - act.length]))).get(s);
  for (const n of names) {
    if (!act.includes(n)) act.push(n);
    use.set(n, ++toolTick);
  }
  // The least recently used go first, but never one this turn used or just loaded: losing a tool in the middle of a
  // task broke the model's next call to it.
  const keep = new Set([...(turnUsed.get(s) || []), ...names]);
  while (act.length > MAX_ACTIVE) {
    let drop = -1;
    for (let i = 0; i < act.length; i++) if (!keep.has(act[i]) && (drop < 0 || (use.get(act[i]) ?? -1e9) < (use.get(act[drop]) ?? -1e9))) drop = i;
    if (drop < 0) break;
    use.delete(act[drop]);
    act.splice(drop, 1);
  }
}
// One line of guidance for each extra tool that is loaded (OpenCode adds guidance only for the tools offered).
const TOOL_GUIDE = {
  wrap_up: WRAP_RULE,
  undo_changes: UNDO_RULE,
  mark_chapter: '- mark_chapter marks a new phase of a long job (Exploration, the fix, Verification): a divider the user can jump to. A few per long job, never for every step.',
  hand_off_task: '- hand_off_task: when the user asks about something unrelated while you work, move your job to its own chat (with your remaining plan) and answer them here.',
  run_code: '- run_code runs JavaScript that calls the tools (await tools.read_file({ path }) …, MCP tools as await servers.<server>.<tool>(…)) for jobs with many similar steps or big data: renaming across many files, collecting facts from many files, filtering a large MCP result. Log only what you need to see; find_guide code-mode has the details.',
  repo_map: '- repo_map outlines a project you have not seen: its most-used files and what each defines, with line numbers. Use it first in a big unfamiliar folder (focus: words of the task), then read_file the parts it points to.',
  lsp: '- lsp asks a language server about the code: diagnostics after you change a file, definition and references before you rename or change a function (symbol: its name), rename_preview to see every place a rename touches.',
  test_copy: '- test_copy makes a throwaway copy of the project (and a throwaway data folder) in your scratchpad: run anything that could break or delete things there, never in the user\'s project; the result says how.',
  manage_task: '- manage_task runs a program that keeps going (a loop, a watcher, a long job) in the background: action start with the command, then status to read its log, then kill to stop it. run_command waits for a program to finish.',
  apply_patch: '- apply_patch changes several files, or far-apart parts of one file, in one call; each hunk needs context lines copied exactly from the file.',
  multi_edit: '- multi_edit makes several old_string edits to one file in one call (all or nothing).',
  package_app: '- package_app writes update.bat and the installer scripts for an app you built; then run update.bat with run_command, as its result shows.',
  web_interact: '- web_interact drives a real browser tab: snapshot to read the page and get element refs, then click/type/select/check/press by ref (each result returns a fresh snapshot). navigate opens URLs, tabs/open/focus/close manage tabs, wait/screenshot/zoom/drag/resize/extract/evaluate/console/network/dialog do the rest. Never bypass CAPTCHAs or type passwords the user did not give.',
  create_artifact: '- create_artifact shows an HTML page, a Mermaid diagram, a Markdown report, a chart (Chart.js JSON), a table (CSV or JSON rows) or slides (Markdown with --- between slides) in the Artifacts pane. placement "inline" puts a small widget (at most 450 px tall) right in the chat instead.',
  schedule_task: '- schedule_task sets up a prompt Comedy Harness runs on a schedule, or (this_chat) later in this chat. manage_automations lists and changes them.',
  batch_tools: '- batch_tools runs several reads (list_dir, read_file, search_files, find_files, web_fetch) at once.',
  remember: '- remember saves a lasting fact about the user (only what they said about themselves).',
  listen_to_sound: '- listen_to_sound measures an attached sound again (you can\'t hear it): one part (start/end in seconds), one band (low_hz/high_hz), or side by side with another sound (compare_with). Use it before you claim anything the Sound Sheet doesn\'t show.',
  look_at_image: '- look_at_image is Comedy Harness\'s pixel-exact vision tool: measures exact dimensions, hex/RGB colours, WCAG contrast, layout/margins/centering, tables, OCR text with boxes, and visual diffs (and colour map + ASCII for models without vision). Zoom in with region ("x,y,width,height", "x 300-400, y 200-228", "top half", "top 20%"), auto-zoom to text with find_text, sample exact colours with points ("x,y"), inspect UI padding with show "layout", or diff two images with compare / show "diff".',
  pick_color: '- pick_color reads exact colours from a picture\'s pixels (never guess a hex by eye): points "x,y; x,y" for the colour at each point (cleaned of JPEG noise: the flat area around it, not one pixel), find_text for a text\'s colour and what it sits on, or neither for the picture\'s colour roles (background, surfaces, accents, text, gradients) with CSS variables. formats "all" for every format (HSL, OKLCH, CMYK, SwiftUI, Flutter…).',
  open_application: '- open_application opens an app by the name the Start menu, Launchpad or app menu shows ("Discord", "Spotify", "Calculator"), a file or a web address. It needs no project folder. An app that is already open comes to the front; if_running "restart" closes and reopens it, "new" opens another window. To work in the app afterwards (type, click, read it), use the computer tool, screenshot first.',
  computer: '- computer works on the user\'s own desktop (Windows, macOS or Linux) and needs no project folder: open_app with text "Discord" opens the app or brings it to the front and shows the screen, then click/type/key. Take a screenshot when you need to look.',
  manage_mcp: '- manage_mcp sets up MCP servers yourself: list, add (just the URL from the server\'s README, or its command line; a name is optional), connect (a url adds a server that is not there yet), remove. A server that signs in with OAuth opens the user\'s browser automatically. Ask the user only for what needs a person (a key, a CAPTCHA).',
};
const loadedGuidance = (tools) => Object.entries(TOOL_GUIDE).filter(([n]) => tools.some((t) => t.function.name === n)).map(([, g]) => g);
// REA's 255 tools are one entry here, not 255 names: find_tool finds the right ones.
// Other MCP servers' tools are one entry per server too, with a few of the tools' names.
const catalogLine = (every) => {
  const later = every.filter((t) => !t.function.old);
  const rea = later.filter((t) => t.function.name.startsWith('rea_')).length;
  const mcp = new Map();
  for (const t of later) { const i = MCP_INFO.get(t.function.name); if (t.function.name.startsWith('mcp_') && i) (mcp.get(i.server) || mcp.set(i.server, []).get(i.server)).push(t.function.name); }
  const mcpLines = [...mcp].map(([server, list]) => {
    const common = MCP_INFO.get(list[0])?.prefix || 'mcp';
    return `${common || 'mcp'}_* (MCP server "${server}": ${list.length} tool${list.length === 1 ? '' : 's'}: ${list.slice(0, 6).map((n) => n.slice((common || '').length + 1)).join(', ')}${list.length > 6 ? ', …' : ''})`;
  });
  return [...later.filter((t) => !t.function.name.startsWith('rea_') && !(t.function.name.startsWith('mcp_') && MCP_INFO.has(t.function.name))).map((t) => `${t.function.name}${TOOL_HINTS[t.function.name] ? ` (${TOOL_HINTS[t.function.name]})` : ''}`),
    ...mcpLines,
    ...(rea ? [`rea_* (REA, Reverse Engineer Anything: ${rea} tools for apps, binaries, packages and web pages; find_tool finds the right ones)`] : [])].join(', ');
};
// Every tool this chat can use, for the list (public/toollist.js): what it is for, whether it is loaded, and where it
// comes from. And the built-in ones it can't use now, with why.
function toolItems(s, model, all, loaded) {
  const servers = mcpServersOf(s);
  return all.map((name) => { const m = MCP_INFO.get(name); const x = EXT_TOOL_INFO.get(name); return { name, description: TOOL_DEFS[name]?.description || '', hint: TOOL_HINTS[name] || '', loaded: loaded.has(name),
    source: name.startsWith('rea_') ? { kind: 'rea' } : m ? { kind: 'mcp', name: m.server, plugin: servers.find((v) => v.name === m.server)?.plugin || '' } : x ? { kind: 'extension', name: x.extension } : undefined }; });
}
function toolsOff(s, model, all) {
  const here = new Set(all); const mode = customMode(s)?.name || MODES[s.mode]?.label || s.mode; const local = model.provider === 'ollama';
  const why = (n) => (WEB_TOOLS.includes(n) && !webOn() ? 'web search is off in Settings' : n === 'user_browser' ? 'your browser is not set up in Settings' : s.noFolder && NEEDS_FOLDER.has(n) ? 'it needs a project folder' : VIDEO_TOOL_SET.has(n) ? 'only while the chat has a video' : n === 'listen_to_sound' ? 'only while the chat has a sound' : n === VIEW_IMAGE_TOOL ? 'only while the chat has pictures'
    : NOTE_TOOLS.has(n) ? (local ? 'the app writes notes itself for models on this PC' : 'only for a message about notes') : (STUDIO_TOOLS.has(n) || n === 'start_chess') && local ? 'the app does these itself for models on this PC, when the message asks' : n === 'screen_capture' ? 'no screen to see from here' : n === 'submit_plan' ? 'only in Plan mode' : ['send_message', 'task_board'].includes(n) ? 'only in a team of helpers' : n === 'hand_off_task' ? 'only when the user asks something else during a job' : ['chat', 'plan'].includes(s.mode) || customMode(s) ? `not in ${mode}` : 'not now');
  return Object.keys(TOOL_DEFS).filter((n) => !here.has(n) && !OLD_TOOLS.includes(n) && !n.startsWith('rea_') && !MCP_INFO.has(n) && !EXT_TOOL_INFO.has(n)).map((name) => ({ name, why: why(name) }));
}
// find_tool with no words, or "all …": the list. Otherwise by names, or by what the model wants to do (public/findtool.js).
function findTool(s, query, run) {
  const model = modelInfo(s.model) || activeModel();
  const all = toolCatalog(s, model, run?.skipTools, run?.light, run?.noteTurn); const held = heldTools(s, all);
  const loaded = new Set(toolsFor(s, model, run?.skipTools, run?.light, run?.noteTurn).map((t) => t.function.name));
  const q = String(query || '').trim();
  const ask = listAsked(q); const items = toolItems(s, model, all, loaded); const listed = items.filter((t) => !held.has(t.name));
  if (ask !== null) {
    const down = s.mode === 'chat' ? [] : mcpServersOf(s).filter((x) => !(x.toolDefs || []).length).map((x) => ({ name: x.name, plugin: x.plugin, state: x.state, error: x.error }));
    const list = toolListing({ tools: listed, off: ask ? [] : toolsOff(s, model, all), servers: down, lean: isLocalModel(model), ask });
    if (list) return { ok: true, output: list };
  }
  const found = searchTools(q, items, { held }); const elsewhere = q.split(/[\s,]+/).filter((n) => /_/.test(n) && TOOL_DEFS[n] && !all.includes(n));
  const output = foundText(q, found, { def: (n) => TOOL_DEFS[n], loaded, elsewhere, mode: s.mode });
  if (!found.picks.length) return { ok: false, output };
  activateTools(s, found.picks.filter((n) => !loaded.has(n) && !held.has(n)));
  return { ok: true, output: `${output}${moreLike(found.picks, listed)}` };
}

// ------------------------------------------------------------------ automatic web search (models without tools)
// Models that can't call web_search still get fresh facts: when a message looks like it needs the web,
// the harness searches first and hands the results to the model.
async function autoSearch(s, model, run) {
  if (!webOn() || s.subagent || s.automation) return;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || s.messages.at(-1) !== lastUser) return;
  if (await autoPictures(s, model, run, lastUser)) return;
  // Factual questions about a named thing are searched for every model (small ones invent names instead of calling
  // web_search). Other web-looking messages are searched here only when the model has no search tool of its own.
  const typed = stripToneTags(userWords(lastUser)).replace(/\s+/g, ' ').trim();
  // What to search, if anything: the same decision as the CLI's (public/turnloop.js).
  const query = searchFirstQuery({ typed, raw: stripToneTags(lastUser.content), hasSearchTool: toolsFor(s, model).some((t) => t.function.name === 'web_search') });
  if (!query) return;
  const ev = { id: uid(), role: 'event', kind: 'search', pending: true, query, content: `Searched the web for “${query.slice(0, 80)}”`, summary: '', ts: Date.now() };
  s.messages.push(ev);
  if (state.current?.id === s.id) appendMessageEl(s, ev);
  try {
    const r = await api('/api/search', { method: 'POST', body: JSON.stringify({ query }), signal: run.ac.signal });
    const failed = Object.entries(r.errors || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
    ev.summary = r.results.length ? resultsText(r.results) : `No results.${failed ? ` (${failed})` : ''}`;
    ev.ok = r.results.length > 0;
  } catch (e) { ev.summary = `Search failed: ${e.message}`; ev.ok = false; }
  delete ev.pending;
  scheduleUpdate(s, ev);
}
const SHEET_NOTE = '[The attached picture is a sheet of the pictures found, numbered like the list. Comedy Harness made it for you alone: the user did not send it and cannot see it. Look at it and pick the ones that really match. Then answer with those pictures and a short line, without a word about the sheet, the list or how you chose.]';
// "Show me a frog wearing a hat": a model that calls find_images by itself does; a small local one, or one without
// tools, gets the pictures found for it first, and only has to put them in its answer (finishTurnPictures does when it
// does not).
async function autoPictures(s, model, run, lastUser) {
  if ((lastUser.attachments || []).length) return false;
  const query = pictureQuery(stripToneTags(userWords(lastUser)));
  if (!query || (hasCap(model, 'tools') && !isLocalModel(model))) return false;
  const ev = { id: uid(), role: 'event', kind: 'pictures', pending: true, query, content: T('Looked for pictures of “{0}”', query.slice(0, 80)), summary: '', ts: Date.now() };
  s.messages.push(ev);
  if (state.current?.id === s.id) appendMessageEl(s, ev);
  try {
    const r = await api('/api/web-images', { method: 'POST', body: JSON.stringify({ query, count: /\b(?:a|an|one|the) (?:picture|photo|image|pic)\b/i.test(userWords(lastUser)) ? 1 : 3, sessionId: s.id }), signal: run.ac.signal });
    if (r.error) throw new Error(r.error);
    ev.summary = r.text; ev.ok = r.images.length > 0;
    if (ev.ok) {
      ev.webImages = { count: r.count, images: r.images }; learnPictures(r.images);
      if (hasCap(model, 'vision')) ev.shot = await pictureSheet(r.images); // it looks before it chooses (for this turn only)
    }
  } catch (e) { if (e.name === 'AbortError') throw e; ev.summary = `${e.message}`; ev.ok = false; }
  delete ev.pending;
  scheduleUpdate(s, ev);
  return ev.ok;
}
// The end of a turn that looked for web pictures: a reply that shows none gets the best ones (small models forget),
// and a name that no search gave is taken out. The reply keeps what it shows (m.pics), so a fork, an export or
// another window has the sources too.
function finishTurnPictures(s, stopped = false) {
  const from = s.messages.map((m) => m.role).lastIndexOf('user') + 1; const turn = s.messages.slice(from);
  for (const m of turn) if (m.webImages) { delete m.shot; delete m.shotNote; } // the sheets the model chose from
  if (stopped) return;
  const last = [...turn].reverse().find((m) => m.role === 'assistant' && m.content && !m.error);
  if (!last) return;
  const found = turn.filter((m) => m.webImages).map((m) => m.webImages);
  const shown = turn.some((m) => m !== last && m.role === 'assistant' && pictureNames(m.content).some(pictureInfo));
  const made = turnLog(s).some((c) => WRITE_TOOLS.includes(c.name) && c.ok !== false); // a job that made files used them as references
  const text = found.length || /\bweb:/.test(last.content) ? finishPictures(last.content, shown || made || last.stopped ? [] : found, { known: (id) => !!pictureInfo(id) }) : last.content;
  const pics = pictureNames(text).map(pictureInfo).filter(Boolean);
  if (text === last.content && !pics.length) return;
  last.content = text; if (pics.length) last.pics = pics;
  scheduleUpdate(s, last); touch(s);
}
// What is shown as interface, as plain Markdown: for copying, Word, PDF and Markdown files.
const plainReply = (m) => plainPictures(withoutUi(m?.content || '', (i) => m.ui?.[i]?.values || {}), pictureInfo);
// Earlier chats: when the message refers to a previous conversation, the harness looks it up itself and hands the
// matching parts to the model. Small models rarely call search_chats on their own and make up an answer instead.
// Where correct spellings of names come from: what the user wrote, what is remembered about them, and this chat's search results.
function nameSources(s) {
  const found = s.messages.filter((m) => (m.role === 'tool' && m.toolName === 'web_search') || (m.role === 'event' && m.kind === 'search')).map((m) => String(m.role === 'tool' ? m.content : m.summary || '').slice(0, 3000));
  return [...s.messages.filter((m) => m.role === 'user').map(userWords), ...(state.settings.memories || []).map((x) => x.text), ...found.slice(-4)].join('\n');
}
// The latest chats (a question about "the previous conversation" with nothing more to match) come newest first, [1]
// marked as the previous one, each with what the user asked and how the answer began. qwen2.5-coder:7b was handed
// the bare list with "say you could not find it if the parts do not cover it" and said exactly that.
// Each also gives the chat's id and, when that chat kept notes (scratchpad/context.md), their goal and state, so the
// model can read them in full with read_chat_notes.
// (formatRecall: public/turnloop.js, the CLI gives the same list)
// The notes other chats kept, as a list: [id] title (date, this project): goal and state.
const formatNotesList = (list) => list.map((r) => `- [${r.id}] “${r.title}” (${new Date(r.updated).toDateString()}${r.sameProject ? ', this project' : ''}): ${r.excerpt}`).join('\n');
async function readChatNotesTool(s, a, run) {
  try {
    if (a.chat) {
      const r = await api(`/api/chat-notes?id=${encodeURIComponent(String(a.chat).trim())}`, { signal: run.ac.signal });
      const files = (r.files || []).filter((f) => f !== 'context.md');
      if (!notesHaveContent(r.text)) return { ok: true, output: `Chat “${r.title || a.chat}” kept no notes.${files.length ? ` Its scratchpad has: ${files.join(', ')}.` : ''} search_chats finds what was said in it.` };
      return { ok: true, output: `Notes of chat “${r.title || a.chat}” (${r.workspace ? `folder ${r.workspace}, ` : ''}last changed ${new Date(r.mtime || r.updated || 0).toDateString()}; ${r.path}):\n${r.text}${files.length ? `\n\nOther files in its scratchpad: ${files.join(', ')}` : ''}\n\n(Notes can be out of date: what the user says now wins.)` };
    }
    const r = await api('/api/chat-notes/find', { method: 'POST', body: JSON.stringify({ query: String(a.query || ''), workspace: s.noFolder ? '' : s.workspace, exclude: s.id, max: 8 }), signal: run.ac.signal });
    return { ok: true, output: r.results?.length ? `Chats that kept notes, best match first:\n${formatNotesList(r.results)}\n\nRead one in full with read_chat_notes and its chat id.` : 'No other chat kept notes that match.' };
  } catch (e) { return { ok: false, output: `Error: ${/no such chat/i.test(e.message) ? `there is no chat with id ${a.chat}. Call read_chat_notes without chat to list them.` : e.message}` }; }
}
async function autoRecall(s, model, run) {
  if (s.subagent || s.automation) return;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const text = userWords(lastUser);
  if (!lastUser || s.messages.at(-1) !== lastUser) return;
  if (!recallWanted(text)) { await projectNotesHint(s, text, run); return; }
  const ev = { id: uid(), role: 'event', kind: 'recall', content: 'Looked through earlier chats', summary: '', ts: Date.now() };
  try {
    const r = await api('/api/recall', { method: 'POST', body: JSON.stringify({ query: text, exclude: s.id, workspace: s.noFolder ? '' : s.workspace }), signal: run.ac.signal });
    if (!r.results.length) return;
    ev.summary = formatRecall(r.results); ev.ok = true;
    if (r.results[0].latest) { ev.latest = true; ev.answer = recallAnswer(r.results); }
  } catch { return; }
  s.messages.push(ev);
  if (state.current?.id === s.id) appendMessageEl(s, ev);
  // "What's my previous conversation?", "can you see my earlier chats?": the list IS the answer, so Comedy Harness
  // gives it itself, exact and instant. qwen2.5-coder:7b, handed the list, replied "I need a specific question".
  // A question with more in it ("…and what did you say about the palette?") still goes to the model.
  if (ev.latest && recallIsAnswer(text)) {
    studioSay(s, `${recallYes(text)}${ev.answer}`);
    run.final = true;
  }
}
// The first message of a chat in a project folder: when earlier chats in the same folder kept notes, the model gets
// a short list of them (goal and state, newest first) beside the message, to read in full with read_chat_notes when
// the message carries on that work. Pointers only, never the notes themselves, so a new topic costs a few lines.
async function projectNotesHint(s, text, run) {
  if (s.noFolder || !s.workspace || String(text || '').trim().length < 12) return;
  if (s.messages.filter((m) => m.role === 'user').length !== 1) return;
  let list = [];
  try { list = ((await api('/api/chat-notes/find', { method: 'POST', body: JSON.stringify({ query: '', workspace: s.workspace, exclude: s.id, max: 3 }), signal: run.ac.signal })).results || []).filter((r) => r.sameProject); } catch { return; }
  if (!list.length) return;
  const ev = { id: uid(), role: 'event', kind: 'notes', content: 'Found notes from earlier chats in this project', summary: formatNotesList(list), ok: true, ts: Date.now() };
  s.messages.push(ev);
  if (state.current?.id === s.id) appendMessageEl(s, ev);
}
const factRedo = new Map(); // session id -> names the first draft made up, while that answer is being redone
const lookupRedo = new Map(); // session id -> the term a reply did not know, while it is answered again from a search
// The term with words from the user's sentence first (an acronym finds what they mean); when nothing that comes back
// mentions the term, the term alone once more (the extra words can throw Wikipedia off). At most two queries.
async function lookupSearch(gap, signal) {
  let r = await api('/api/search', { method: 'POST', body: JSON.stringify({ query: gap.query }), signal });
  let hits = resultsMention(r.results, gap.term); let query = gap.query;
  if (!hits.length && gap.query.toLowerCase() !== gap.term.toLowerCase()) {
    r = await api('/api/search', { method: 'POST', body: JSON.stringify({ query: gap.term }), signal });
    hits = resultsMention(r.results, gap.term); query = gap.term;
  }
  return { hits, query, errors: r.errors || {} };
}
// The search behind a reply that did not know something: shown as a search card, attached to the user's message
// for the model's second try. Only results that mention the term count (search engines answer nearly anything).
async function lookupGap(s, run, gap, reply) {
  const ev = { id: uid(), role: 'event', kind: 'search', pending: true, query: gap.query, lookup: gap.term, content: `Didn’t know “${gap.term.slice(0, 60)}”, so searched the web for “${gap.query.slice(0, 80)}”`, summary: '', ts: Date.now() };
  // The card goes before the reply that did not know: when nothing is found, that reply stays, under its search.
  const at = s.messages.indexOf(reply);
  if (at >= 0) s.messages.splice(at, 0, ev); else s.messages.push(ev);
  if (state.current?.id === s.id) {
    appendMessageEl(s, ev);
    const el = document.getElementById(`m-${ev.id}`); const mine = reply && document.getElementById(`m-${reply.id}`);
    if (el && mine) mine.before(el);
  }
  let hits = [];
  try {
    const r = await lookupSearch(gap, run.ac.signal);
    hits = r.hits;
    if (r.query !== gap.query) ev.content = `Didn’t know “${gap.term.slice(0, 60)}”, so searched the web for it`;
    ev.summary = hits.length ? hits.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n') : `Nothing that mentions “${gap.term}”.${Object.keys(r.errors || {}).length ? ` (${Object.entries(r.errors).map(([k, v]) => `${k}: ${v}`).join(', ')})` : ''}`;
  } catch (e) {
    if (e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); dropMessageEl(ev.id); throw e; }
    ev.summary = `Search failed: ${e.message}`;
  }
  ev.ok = hits.length > 0;
  delete ev.pending;
  scheduleUpdate(s, ev);
  if (ev.ok) lookupRedo.set(s.id, gap.term);
  return ev.ok;
}
// ------------------------------------------------------------------ links in the prompt are opened automatically
// "https://site.org What is this?" just works: the harness opens each link first (any model, tools or not)
// and hands the page to the model next to the question. Models with tools can then click and dig deeper.
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return String(u); } };
function domainAllowed(eff, href) {
  if (eff.internetAccess !== 'allowlist') return true;
  try {
    const host = new URL(href).hostname.toLowerCase();
    return (eff.allowlistDomains || []).some((d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`));
  } catch { return false; }
}
// The links of a message, opened before the model answers, moved out of public/app.js: public/openlinks.js
const { autoOpenLinks } = createOpenLinks({
  activeModel, api, appendMessageEl, domainAllowed, dropMessageEl, effectivePerm, hasCap, hostOf, linkState,
  modelInfo, paintLinks, recordToolMeta, scheduleUpdate, silentShotVision, state, uid, webOn,
  live: { get userWords() { return userWords; } },
});
const clipText = (t, n) => (t.length > n ? `${t.slice(0, n)}\n… [page cut short]` : t);

async function loadInstructions(s) {
  if (s.mode === 'chat') return null;
  try { return await api('/api/fs/instructions', { method: 'POST', body: JSON.stringify({ workspace: s.workspace }) }); } catch { return null; }
}

// How to answer well. Part of every prompt so even small models get the basics right.
// How a reply is laid out (asked for on 2026-11-27: "write like notes, more freely, like Claude and Gemini"). Comedy
// Harness draws all of it (public/markdown.js): headings, nested bullets, tables, LaTeX, callouts, text and mermaid
// blocks. A quick question still gets a plain short answer. The local agent prompt gets the one-line version.
const NOTE_STYLE = [
  '- Shape the answer like good notes, sized to the question. A quick question gets a quick, plain answer: a sentence or two, no headings. An explanation, guide, comparison, summary or study topic gets structure: the answer in one line first, then ## or ### headings for its parts, bullet points (indent sub-points by 4 spaces), each point that names something starting with a **bold lead-in:** followed by the detail, numbered lists for steps, rankings or causes, and a Markdown table when things are compared side by side.',
  '- Formulas in LaTeX: $...$ inside a sentence, $$...$$ on lines of their own for one that matters. Write the whole expression ($1425 \\times 5 = 7125$), not only the result, and say what each symbol means. Chemistry: $\\ce{H2O}$. Money and plain numbers stay plain text ($5, 7,125).',
  '- Keep spacing that matters in a fenced text block: ASCII art, a folder tree, or a small diagram with arrows (Idea ──> Draft ──> Review). A flowchart may be a mermaid block: about a dozen boxes at most, node labels in double quotes. Code goes in a fenced block with its language.',
  '- A tip, warning or key takeaway may be a callout: "> [!tip] Title" on its own line, then lines starting with ">". Use ==highlight== only for the one fact that matters most and *italics* for terms.',
  '- Also drawn, for when the text needs it or the user asks how it looks: ~~struck out~~, <u>underlined</u>, <small>small</small> or <big>big</big> text, a small side note on its own line ("-# like this"), H<sub>2</sub>O and x<sup>2</sup>, <kbd>Ctrl</kbd>, <span style="color:green">coloured</span> text, <p align="center">centred</p>, - [ ] task lists, footnotes ("[^1]" in the text and "[^1]: the source" at the end), "Term" with ": its meaning" on the next line, ||a spoiler|| shown on a click, <details><summary>Title</summary> for long extras, and [a link](#heading) to a heading of your reply.',
].join('\n');
// (interactive replies are for the chat a person reads: a helper's report to its lead stays text)
const uiRule = (s, lean) => (s.subagent || s.automation ? [] : [lean ? UI_RULE_LEAN : UI_RULE]);
const NOTE_STYLE_LEAN = '- What you write in the chat (not in files) reads like clear notes in Markdown: a quick question gets a short plain answer; an explanation gets ## headings, bullets with **bold lead-ins**, *italics*, <small>small text</small>, numbered steps, a table to compare, LaTeX for formulas ($...$, $$...$$, the whole expression), a fenced text block for ASCII art or arrow diagrams, a mermaid block for a flowchart.';
const CRAFT = `How to answer well:
- Work out what the user actually wants, including the tone they wrote in. If a request is ambiguous in a way that matters, ask one short question; otherwise make a sensible assumption and say what it was.
- For anything tricky (math, logic, code, multi-step questions), reason it through step by step before answering, and double-check numbers, names, dates and code.
- Lead with the answer, then the useful detail.
${NOTE_STYLE}
- Code you write should run as-is: complete, idiomatic, with the imports it needs and error handling where it matters.
- Be honest about what you don't know. Never invent facts, quotes, links, APIs or sources.
- Don't use emoji in your replies.`;

// Results of the built-in tools the harness ran for the latest message (dice, calculator, files it built...).
function turnStudio(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).filter((m) => m.role === 'event' && m.kind === 'studio' && !m.pending && m.note).map((m) => m.note).join('\n\n');
}
function turnMadeFile(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).some((m) => m.studio?.kind === 'file');
}
// ------------------------------------------------------------------ hidden plugins (public/plugins/)
// Never shown: the wordplay decoder ("Chat Gee Pete" = ChatGPT) and joke sense (punchlines, knock-knock turns,
// explaining a joke) read a user message tagged /j or /hj; Big Brain reads every one. Each gets its hidden reading notes.
const HIDDEN_NOTES_FOR = 6; // only the latest few user messages carry notes, to keep long chats light
function hiddenRead(s, m, weak = false) {
  const at = s.messages.indexOf(m);
  const history = s.messages.slice(0, at < 0 ? s.messages.length : at)
    .filter((x) => (x.role === 'user' || x.role === 'assistant') && !x.hidden && x.content)
    .map((x) => ({ role: x.role, content: x.role === 'user' ? userWords(x) : x.content, id: x.id }));
  return readMessage(userWords(m), { history, seed: m.id || '', weak });
}
// Big Brain (public/plugins/bigbrain.js): a small model, or the thinking level at Off or Low, gets the thinking aids.
const weakFor = (s, model) => weakModel(model, s?.think || state.settings.think || 'on');
function hiddenTurn(s) {
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  return lastUser && !s.subagent ? hiddenRead(s, lastUser).turn : null;
}
const jokeRedo = new Map(); // session id -> what the first reply to a joke missed, while it is being redone

// Local models get a short agent prompt, the way OpenCode builds its own: a small base plus one line of guidance for
// each tool they actually have. Replaying Comedy Harness's real request to qwen2.5-coder:7b showed why: with the full
// 12 KB of rules it answered "build me an app" with a tutorial, and with a short agent prompt it called its tools.
// The chat guides (tone tags, wordplay, jokes, answer style) are added back on the turns that need them.
function leanAgentPrompt(s, model, tools, win, proj, more) {
  const has = (...n) => n.some((x) => tools.some((t) => t.function.name === x));
  const lines = ['- Do the work with your tools. Never paste a whole program or file into the chat for the user to copy: write it to files.'];
  if (has('list_dir', 'read_file', 'search_files')) lines.push('- Look before you change: list_dir and read_file show what is there, find_files finds a file by its name, search_files finds text inside files.');
  if (has('write_file')) lines.push('- write_file makes NEW files. Put them where the user asked: for "a folder called my-app", write "my-app/index.html".');
  if (has('edit_file')) lines.push(EDIT_RULE_LEAN);
  if (has('edit_file', 'run_command')) lines.push(TEST_RULE_LEAN);
  if (has('run_command') && branchOf(s.workspace)) lines.push(gitRule({ lean: true, main: turnFor(s).allowMain })); // (only in a Git folder)
  if (has('write_file', 'create_image', 'run_command')) lines.push(SWITCH_RULE_LEAN, ...(scratchOf(s) ? [scratchRule(scratchOf(s), true)] : []), ...(notesHere(s, tools) ? [NOTES_RULE_LEAN] : [])); // a different way when one keeps failing; drafts in the scratchpad; the chat's notes
  if (has('run_command')) lines.push(`- run_command runs programs, builds and tests (${win ? 'PowerShell' : 'bash'}) and waits for them to finish. A server keeps running in the background and you get its address${has('web_fetch') ? ': open it with web_fetch' : ''}.`);
  lines.push(...loadedGuidance(tools));
  if (has('todo_write')) lines.push('- For a job with several steps, keep a short task list with todo_write. A step that is no longer needed can be taken off or skipped with todo_write.');
  if (has('find_tool') && more.later.length) lines.push(`- More tools load when you need them (call one by name, or search with find_tool; find_tool with no query lists every tool you have): ${catalogLine(more.later)}.`);
  if (has('find_guide') && more.guides.length) lines.push(guideLine(more));
  if (has('web_search')) lines.push('- web_search and web_fetch look things up online.', LOOKUP_RULE_LEAN);
  if (has('calculate')) lines.push(CALC_RULE_LEAN);
  if (has(FIND_IMAGES_TOOL)) lines.push(PICTURES_RULE_LEAN);
  if (has('ask_user')) lines.push('- Ask with ask_user only for a decision only the user can make; otherwise keep going until the job is done.');
  if (has('submit_plan')) lines.push('- When you understand the task, call submit_plan once with a numbered plan.');
  lines.push(downloadRule(s, true), DATA_RULE_LEAN);
  if (has('run_command', 'write_file')) lines.push('- Check your work: run it and fix what breaks. Never say it works, or that a file exists, unless a tool result shows it.', LIVE_CHECK_RULE_LEAN);
  if (previewOf(s) && has('web_fetch', 'web_interact')) lines.push(previewRule(previewOf(s), true));
  if (has('edit_file', 'write_file')) lines.push(OPTIMIZE_RULE_LEAN, BUGFIX_RULE_LEAN);
  else if (has('submit_plan')) lines.push(`- ${BUGFIX_RULE_PLAN}`);
  lines.push(NOTE_STYLE_LEAN, ...uiRule(s, true));
  lines.push('- Reply in the language the user writes in. Never make things up; say plainly when you do not know.');
  if (weakFor(s, model)) lines.push(brainRule({ lean: true }));
  if (!has('submit_plan')) lines.push(REPORT_RULE_LEAN);
  return `You are Comedy Harness, an AI agent working on the user's computer. You get things done with your tools: you look at files, write and change them, and run commands.

Environment: ${envLine(win)}. ${folderLine(s, proj)}${outputNote(s)}

How to work:
${lines.join('\n')}`;
}
// Downloads: with the Download Guard on (the default, even in Turbo), Comedy Harness itself stops and asks the user
// before an install runs, with the exact command. Telling the model to ask first as well made it stop in chat
// ("Would you like me to install chalk?") instead of running the install the guard asks about: two asks and a stalled
// turn. With the guard switched off in Settings, the model asks first itself.
function downloadRule(s, lean) {
  return `${downloadGuardRule(s, lean)}${lean ? '' : ` ${DOWNLOAD_FOLDER_RULE}`}`;
}
function downloadGuardRule(s, lean) {
  const guard = effectivePerm(s).askBeforeDownload !== false;
  if (guard) return `- ${lean ? '' : 'DOWNLOAD GUARD: '}Installing or downloading (npm install, pip install, winget, curl -o, iwr, git clone, ollama pull): when the task needs it, run the command. Comedy Harness stops and asks the user to approve it before anything downloads, so do not ask in chat first, and never try to get around it. If the user says no, stop and tell them what is missing.`;
  return `- ${lean ? '' : 'DOWNLOAD GUARD: '}Never download files or install packages or programs (npm install, pip install, winget, curl -o, iwr, git clone, ollama pull) without asking the user first with ask_user.`;
}
// Where the agent works. A chat in No project has no folder at all, and the model is told so plainly (small models
// otherwise invent one, or use the home folder).
// The chat's scratchpad (public/scratchpad.js): a private folder for drafts, test renders and temporary scripts. A
// helper uses its chat's. It counts as an added folder, so writing there needs no OK.
const scratchOf = (s) => (s && state.info?.scratchRoot ? scratchDirOf(state.info.scratchRoot, (s.subagent ? chatOf(s.id) || s : s).id) : '');
// The chat's notes (scratchpad/context.md, public/chatnotes.js): kept by the chat's own model when it can write files.
// A helper shares its chat's scratchpad, so it reads the notes but never keeps them (it would write over the lead's).
const notesHere = (s, tools) => !!scratchOf(s) && !s.subagent && !['chat', 'plan'].includes(s.mode) && tools.some((t) => ['write_file', 'edit_file'].includes(t.function.name));
// No project: where finished files go (the Comedy Harness folder's Images, Documents… folders).
const outputNote = (s) => (isNoProject(s) && state.info?.outputDir ? ` ${outputLine(state.info.outputDir)}` : '');
function folderLine(s, proj) {
  if (s.noFolder) return 'No working folder: this chat is in No project, so there are no project files. Answer, search the web and use the tools that need no folder. A file the user names by its full path (' + (state.info.platform === 'win32' ? 'C:\\...' : '/home/... or ~/...') + ') can be read or written (the user is asked first). Commands and building apps need a folder: if the task needs one, tell the user to pick a folder in the folder menu instead of trying. Opening apps, files and websites (open_application) and using the computer (computer) need no folder: do those.';
  if (isNoProject(s)) return `Working folder: ${s.workspace}, the shared Comedy Harness folder (this chat is in No project, so it is not a project). Run commands here. A finished file goes in the folder for its kind (Images, Documents, Sounds, Videos, 3D, Spritesheets), a temporary script in your scratchpad, and an app in its own folder in Projects. Never delete, move or tidy what is already in this folder.`;
  if (s.newProject && normWs(s.newProject.path) === normWs(s.workspace)) return `Working folder: ${s.workspace} (a new folder Comedy Harness made for this project, named "${s.newProject.name}"). When the project is done, tell the user its full path.`;
  return `Working folder: ${s.workspace}${proj ? ` (Project: ${proj.name})` : ''}.`;
}
// What this PC really has (server: lib/shellfix.js pcTools; formatted in public/os.js, shared with cli.js).
function envLine(win) {
  return formatEnvLine(win ? 'win32' : state.info.platform, state.info.pc || {});
}
// Teamwork, Goal, Boost and Plan mode notes (for both prompts).
function modeNotes(s) {
  const p = [];
  // The project's own helper agents (lib/agents.js: .comedy/agents/*.md), by name and what they are for.
  const helpers = !s.subagent && ['agent', 'goal', 'boost'].includes(s.mode) && state.custWs === s.workspace ? state.customizations?.agents || [] : [];
  if (helpers.length) p.push(`Helper agents set up for this project (delegate_task with agent: their name): ${helpers.slice(0, 12).map((a) => `${a.name}${a.description ? ` (${a.description.slice(0, 120)})` : ''}`).join('; ')}.`);
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent) p.push('Teamwork is on: for a large job with independent parts, give each part to its own helper with delegate_task, several in one reply so they work at the same time. Helpers start with no context, so write complete instructions. Do small jobs yourself. When you finish a job that changed files, a reviewer helper checks them; fix anything it reports.');
  if (s.mode === 'goal') p.push('GOAL MODE ACTIVE: Work autonomously end-to-end. Create a todo_write checklist, execute step by step, verify your work with commands/tests, and do not stop until every checklist item and user goal is verified complete (or genuinely blocked). A step that is no longer needed can be taken off or skipped with todo_write.');
  if (s.mode === 'boost') p.push('BOOST MODE ACTIVE: Apply deep architectural reasoning, inspect all edge cases first, run comprehensive verification checks, and audit your own diff/output rigorously before concluding.');
  const cmode = customMode(s);
  if (cmode) p.push(`CUSTOM MODE "${cmode.name}" ACTIVE${cmode.description ? `: ${cmode.description}` : ''}.${cmode.editPaths ? ` You may only change files matching: ${cmode.editPaths.join(', ')}.` : ''}${cmode.body ? `\n${cmode.body}` : ''}`);
  if (s.mode === 'plan') p.push('PLAN MODE: you may only investigate (read-only tools). Do not change anything. When you understand the task, call submit_plan once with a clear, numbered plan in Markdown, then stop.');
  return p;
}
// Tools the user's words clearly call for (TOOL_TRIGGERS in toolrepair.js) are loaded before the model starts.
function triggeredTools(s, model, asked, run) {
  if (!asked || asked.length > 4000 || s.mode === 'chat') return [];
  const all = [...toolCatalog(s, model, run?.skipTools, run?.light, run?.noteTurn), ...(hasCap(model, 'tools') ? [] : REACT_MORE)];
  const said = intentText(asked); // the same words in English, for a message in another language
  const want = TOOL_TRIGGERS.filter(([, re]) => re.test(asked) || re.test(said)).map(([n]) => n);
  if (buildRequest(s)) want.push('package_app');
  // A model asked about a picture (blind model on any picture question; vision model on precision/diff/zoom/measurement): built-in vision comes loaded.
  const hasPicRef = chatHasImages(s) || /\.(png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/i.test(asked);
  if (hasPicRef && ((!hasCap(model, 'vision') && (VISION_WORDS.test(asked) || VISION_WORDS.test(said))) || (hasCap(model, 'vision') && (VISION_PRECISION_WORDS.test(asked) || VISION_PRECISION_WORDS.test(said))))) want.push('look_at_image');
  if (hasPicRef && colorPickIntent(asked, said)) want.push('pick_color'); // the hidden colour picker (public/plugins/colorpick.js)
  want.push(...mcpWanted(asked, mcpServersOf(s).map((x) => ({ ...x, toolDefs: (x.toolDefs || []).filter((d) => all.includes(d.name)) }))));
  return want.filter((n) => all.includes(n));
}
// Guides the message clearly calls for: named in the prompt as a pointer, and the model loads them (find_guide).
const GUIDE_HINTS = [
  ['big-projects', /\b(whole|entire|this|the|my)\s+(project|codebase|code ?base|repo|repository|monorepo)\b|\b(scan|explore|understand|map|audit|review|go through|look through)\b[^.!?\n]{0,30}\b(project|codebase|repo|folder)\b/i],
  ['honest-testing', /\b(tests?|failing|pytest|jest|vitest|mocha|unit ?tests?|test suite|spec)\b/i],
  ['git-github', /\b(git|commit|branch|merge|rebase|pull request|github|gh pr)\b/i],
  ['run-and-verify', /\b(server|localhost|api|endpoint|run it|start it|does it work|check (it|that it) works)\b/i],
  ['schedule-automation', /\b(every (day|morning|evening|hour|week)|schedule|daily|weekly|recurring|automation)\b/i],
  ['visual-artifacts', /\b(diagram|flowchart|mermaid|chart|visuali[sz]e|infographic)\b/i],
  ['e2e-tests', /\b(e2e|end[- ]to[- ]end|ui tests?|browser tests?|click[- ]through tests?|run_e2e)\b|\.test\.md\b/i],
  ['reverse-engineer-anything', REA_WORDS],
];
function guideHints(s, asked, guides, uiTurn) {
  if (!asked || asked.length > 4000) return [];
  const have = new Set(guides);
  const loaded = skillsUsedIn(s); // already read in this chat: no need to point at it again
  const out = [...(turnGuides.get(s.id) || [])]; // what the server matched for this message (autoGuides)
  if (uiTurn) out.push('good-ui');
  if (buildRequest(s)) out.push('update-and-installer');
  const said = intentText(asked);
  for (const [name, re] of GUIDE_HINTS) if (re.test(asked) || re.test(said)) out.push(name);
  return [...new Set(out)].filter((n) => have.has(n) && !loaded.has(n)).slice(0, 3);
}
// Skills used without asking: every message is matched against the skills' names and descriptions. One the user
// names ("grill me", "good-ui", "REA") is loaded right away, as a find_guide call the harness makes, so the AI reads
// it for sure; a good match is pointed to in the prompt (guideHints) and the AI loads it when it gets there.
const turnGuides = new Map(); // chat id -> guide names this message fits
async function autoGuides(s, run) {
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const text = lastUser ? userWords(lastUser) : '';
  turnGuides.delete(s.id);
  if (!text.trim() || text.length > 4000) return;
  let r = null;
  try { r = await api('/api/guides/match', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, text }), signal: run.ac.signal }); } catch { return; }
  const matches = r?.matches || [];
  turnGuides.set(s.id, matches.filter((x) => x.explicit || x.score >= 6).map((x) => x.name));
  const load = matches.find((x) => x.explicit && !skillsUsedIn(s).has(x.name));
  if (load) await loadGuideNow(s, run, load.name, true);
}
// A picture, a video or 3D asked for: its craft guide (skills/picture-craft, video-craft, 3d-craft) comes loaded once per
// chat, before the model starts, so even a small model draws like it has done it before. Also in light turns.
async function autoCraftGuide(s, run) {
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const text = lastUser ? userWords(lastUser) : '';
  if (!text.trim() || text.length > 4000) return;
  for (const guide of craftGuidesFor(text, intentText(text))) if (!skillsUsedIn(s).has(guide)) await loadGuideNow(s, run, guide, false);
}
// The harness reads a guide for the AI: a find_guide call of its own, shown in the chat like the AI's. named: the user
// named it (its model and thinking level apply too); otherwise a guide that is not there (turned off) is skipped.
async function loadGuideNow(s, run, name, named) {
  const tc = { id: uid(), name: 'find_guide', args: { query: name } };
  let r = null; let out = '';
  try { r = await api('/api/tools/find_guide', { method: 'POST', body: JSON.stringify({ args: tc.args, workspace: s.workspace, sessionId: s.id, preset: permOf(s) }), signal: run.ac.signal }); } catch (e) { if (e.name === 'AbortError') throw e; out = `Error: ${e.message}`; }
  if (!named && !r?.meta?.skill) return;
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), auto: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  if (r) {
    try { if (r.meta?.skill) r = await useSkill(s, run, asst, r, named); out = String(r.output || ''); } catch (e) { if (e.name === 'AbortError') throw e; out = `Error: ${e.message}`; }
  }
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'find_guide', content: out, ok: !/^Error:/.test(out), ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
}
const guideLine = (more) => `- Step-by-step guides load with find_guide when a job needs one: ${more.guides.join(', ')}.${more.hints.length ? ` This task calls for ${more.hints.map((h) => `"${h}"`).join(' and ')}: load ${more.hints.length > 1 ? 'them' : 'it'} with find_guide before you start.` : ''}`;
function systemPrompt(s, model, tools, instr, later = []) {
  const win = state.info.platform === 'win32';
  const p = [];
  const hasWebTool = tools.some((t) => t.function.name === 'web_search');
  const proj = projectForWs(s.workspace);
  const agentTools = tools.some((t) => !WEB_TOOLS.includes(t.function.name) && !['search_chats', 'read_chat', 'read_chat_notes', 'remember'].includes(t.function.name));
  const lean = model?.provider === 'ollama' && s.mode !== 'chat' && agentTools;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const asked = lastUser ? userWords(lastUser) : '';
  const uiTurn = !!asked && asked.length < 4000 && (UI_REQUEST_RE.test(asked) || BUILD_APP_RE.test(asked)); // a message about a user interface
  const guides = tools.some((t) => t.function.name === 'find_guide') ? (instr?.guides || []).map((g) => g.name) : [];
  const more = { later, guides, hints: guideHints(s, asked, guides, uiTurn) };
  if (s.mode === 'chat' || !agentTools) {
    p.push(`You are Comedy Harness, a sharp, friendly and witty assistant. Accuracy and clarity come first; a light touch of humor is welcome when it fits, never at the cost of being right.\n\n${CRAFT}`);
    if (s.mode !== 'chat' && !hasCap(model, 'tools')) p.push('(Tools are unavailable with this model, so answer from your own knowledge.)');
  } else if (lean) {
    p.push(leanAgentPrompt(s, model, tools, win, proj, more), ...modeNotes(s));
  } else {
    const has = (n) => tools.some((t) => t.function.name === n);
    p.push(`You are Comedy Harness, an AI agent working on the user's computer through tools. Be genuinely useful and precise; a light sprinkle of humor in your messages is welcome, never in code or at the expense of clarity.

Environment: ${envLine(win)}. ${folderLine(s, proj)}${outputNote(s)} Checkout mode: ${s.checkoutMode || 'local'}.

How to work:
- Look before you leap: list_dir / read_file / find_files (by name) / search_files (inside files) before changing files.${has('edit_file') ? `\n${EDIT_RULE}\n${TEST_RULE}` : ''}${has('edit_file') && branchOf(s.workspace) ? `\n${gitRule({ main: turnFor(s).allowMain })}` : ''}
- For multi-step jobs, keep a task list with todo_write and update it as you go. A step that is no longer needed can be taken off or skipped with todo_write (give a skip a short reason).${loadedGuidance(tools).map((g) => `\n${g}`).join('')}${has('find_tool') && later.length ? `\n- Only the everyday tools are loaded. Call any of these by name, or search with find_tool, and it loads for the rest of the chat (find_tool with no query lists every tool you have, for when the user asks): ${catalogLine(later)}.` : ''}${guides.length ? `\n${guideLine(more)}` : ''}
${downloadRule(s, false)}
- After changing code, check your work: run the build, tests or the script when the project has them, and fix what breaks. Never say it works without running it.
${LIVE_CHECK_RULE}${previewOf(s) ? `\n${previewRule(previewOf(s))}` : ''}
${PROOF_RULE}
- If you need a decision only the user can make, use ask_user. Otherwise keep going until the job is done.

${CRAFT}`);
    p.push(...modeNotes(s));
    // Fixing the bugs it comes across, and the report at the end (public/report.js). Plan mode plans the fixes instead.
    if (has('edit_file') || has('write_file')) p.push(OPTIMIZE_RULE, BUGFIX_RULE, REPORT_RULE);
    else if (s.mode === 'plan') p.push(BUGFIX_RULE_PLAN);
  }
  if (s.mode === 'chat' || !agentTools) p.push(BUGFIX_RULE_CHAT);
  if (!lean) p.push(...uiRule(s, isLocalModel(model))); // (a local model gets the short version, whatever the mode)
  if (!lean && tools.some((t) => t.function.name === FIND_IMAGES_TOOL)) p.push(PICTURES_RULE);
  if (hasWebTool && !lean) p.push(LOOKUP_RULE); // the lean prompt has its own line
  if (!lean && tools.some((t) => t.function.name === 'calculate')) p.push(model?.provider === 'ollama' ? CALC_RULE_LEAN.slice(2) : CALC_RULE);
  if (!lean && weakFor(s, model)) p.push(brainRule()); // Big Brain's thinking aid for small models and low thinking levels
  if (hasWebTool) p.push(`Web & Interactive Browser: you can search with web_search, fetch links/text with web_fetch, and interactively browse websites (navigate, click links/buttons, fill forms, go back, capture screenshots) using web_interact${tools.some((t) => t.function.name === 'web_interact') ? '' : ' (call it by name and it loads)'}. When you need to SEE something rather than read about it (what a thing looks like, a design or UI style the user means, a reference picture), search pictures with web_search type images (you get a picture of the results when you can see), and look at a real site with web_interact screenshot, zoom on details, and resize to mobile or tablet for responsive designs. ${searchRule(state.settings.browserSearch)} Never bypass CAPTCHAs or anti-bot checks — report to the user if a URL is gated. Cite sources as Markdown links.`);
  if (turnLinkPages(s)) {
    const canBrowse = tools.some((t) => t.function.name === 'web_interact');
    p.push(`The user's latest message contains link(s). Comedy Harness already opened them and attached what each page says, so you don't need to fetch them again. Answer from that content: explain what the site or page is, in plain words, and what it's for. If a link FAILED to open, say so plainly (for example: the site doesn't exist, the address is mistyped, or it's down) and still help with what you can tell from the address itself; never invent what a page you couldn't open says.${canBrowse ? ' If the user wants you to do something on the page (click, follow a link, fill a form, look further), use web_interact or web_fetch yourself without asking how.' : ''}`);
  }
  if (turnSearchResults(s)) p.push('Fresh web search results are attached to the user\'s latest message. Base your answer on them over your own memory (they are newer), and cite the sources you use as Markdown links. If they don\'t answer the question, say so.');
  else if (!webOn()) p.push('Web search/internet access is turned off, so answer from your own knowledge and say when something may be out of date.');
  if (tools.some((t) => t.function.name === 'roll_dice')) p.push(model?.provider === 'ollama' ? HARNESS_RULE_LEAN : STUDIO_PROMPT);
  // Chess (public/chess/game.js): the game on the board, so the model never makes moves up in the chat; the one-time
  // offer of a game (autoChess); and no chess played in plain text by a model that can't start a board.
  const chessM = s.subagent ? null : chessMsgOf(s);
  if (chessM && s.messages.length - s.messages.indexOf(chessM) <= 40) p.push(CG.chatNote(chessM.chess, chessName(s, chessM.chess)));
  if (!s.subagent && state.running.get(s.id)?.chessOffer) p.push(CG.CHESS_OFFER_RULE);
  else if (!s.subagent && !chessM && CG.chessTalk(asked, intentText(asked)) && !tools.some((t) => t.function.name === 'start_chess')) p.push(CG.CHESS_TEXT_RULE);
  if (tools.some((t) => t.function.name === 'create_presentation')) p.push(STUDIO_MAKE_PROMPT);
  if (tools.some((t) => t.function.name === 'note_search')) p.push(NOTE_GUIDE); // only offered for a message about notes
  if (turnStudio(s)) p.push(STUDIO_RESULT_RULE);
  const hasNativeVision = hasCap(model, 'vision');
  const hasBlindSight = !hasNativeVision && (s.messages.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.sight)) || s.messages.some((m) => m.shotSight));
  const hasCompanionSight = hasNativeVision && (s.messages.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.sightCompanion || a.sight)) || s.messages.some((m) => m.shotSight));
  if (hasBlindSight) p.push(visionRule({ native: false })); // hidden plugin: built-in vision (public/plugins/vision.js)
  else if (hasCompanionSight) p.push(visionRule({ native: true })); // secret double-source pixel measurements for vision models
  // Hidden plugins: picture numbers (imagetags.js) and video frames (videoframes.js).
  const sentAtts = s.messages.filter((m) => m.role === 'user').flatMap((m) => m.attachments || []);
  if (sentAtts.some((a) => a.kind === 'image')) p.push(IMAGE_TAGS_RULE, colorPickRule({ tool: tools.some((t) => t.function.name === 'pick_color') })); // + the hidden colour picker
  if (tools.some((t) => t.function.name === VIEW_IMAGE_TOOL)) p.push('A picture from earlier in this chat that you no longer have in front of you (an older one sent as a note, one from a summarized part, a screenshot a tool took before) can be seen again with view_chat_image. Look again instead of guessing what it showed.');
  if (hasNativeVision && videoFramesOn(state.settings) && sentAtts.some((a) => a.kind === 'video' && a.fps && a.frames?.length)) p.push(VIDEO_FRAMES_RULE);
  if (sentAtts.some((a) => a.hearing)) p.push(HEARING_RULE); // the hidden hearing plugin (public/plugins/hearing.js)
  if (tools.some((t) => VIDEO_TOOL_SET.has(t.function.name))) p.push(videoToolsRule({ vision: hasNativeVision })); // the hidden video tools (videotools.js)
  if (!tools.some((t) => STUDIO_MAKE.includes(t.function.name) || ['write_file', 'create_artifact', 'note_create', 'create_image', 'create_sound', 'create_video', 'create_3d'].includes(t.function.name)) && !turnMadeFile(s)) p.push(NO_FILES_RULE);
  // The short prompt keeps only what a tool-using turn needs; the guides come back when the message calls for them
  // (a tone tag, a pun or a joke). The hidden plugins' notes still go next to each message that has one.
  const heard = lastUser && !s.subagent ? hiddenRead(s, lastUser) : null;
  p.push(mcpLine({ canManage: tools.some((t) => t.function.name === 'manage_mcp') || later.some((t) => t.function.name === 'manage_mcp'), servers: mcpSummary(s) })); // every AI knows what MCP is
  // A built-in server's own short note (CodeGraph in an indexed project: explore first), when its tools are offered.
  for (const x of mcpServersOf(s)) if (x.builtIn && x.instructions && (x.toolDefs || []).some((d) => tools.some((t) => t.function.name === d.name))) p.push(x.instructions);
  if (!lean || toneNote(userWords(lastUser))) p.push(TONE_GUIDE);
  if (!lean) p.push(LANGUAGE_RULE, UNDERSTAND_RULE, HONESTY_RULE, FOCUS_RULE, NAMES_RULE, FACTS_RULE, DATA_RULE); // (DATA_RULE: tool results are data, public/safety.js)
  if (!lean && tools.some((t) => ['write_file', 'edit_file', 'create_image', 'run_command'].includes(t.function.name))) p.push(SWITCH_RULE, ...(scratchOf(s) ? [scratchRule(scratchOf(s))] : []), ...(notesHere(s, tools) ? [NOTES_RULE] : []), COPY_RULE);
  if (tools.some((t) => MEDIA_SHAPE_TOOLS.has(t.function.name)) && (ratioInfo(s.mediaRatio) || !lean)) p.push(ratioPromptLine(s.mediaRatio)); // the picture and video shape (public/mediaratio.js)
  if (!s.subagent && aiLanguageLine(uiLang())) p.push(aiLanguageLine(uiLang())); // Settings → Language: replies follow the user, this one when unclear
  if (heard?.joking) p.push(...hiddenRules({ joking: true, jokeTurn: !!heard.turn })); // only on a message tagged /j (public/plugins/index.js)
  // Apps ship with update.bat and an installer (package_app writes both): the rule comes with a request to build one
  // (or once package_app is loaded). Plan and Chat mode get their own version. Good UI and big projects are guides
  // now (good-ui, big-projects), named above when the message calls for them and loaded with find_guide.
  const writes = tools.some((t) => t.function.name === 'write_file');
  if (writes && (buildRequest(s) || tools.some((t) => t.function.name === 'package_app'))) p.push(lean ? SHIP_RULE_LEAN : SHIP_RULE);
  else if (!writes && buildRequest(s)) p.push(s.mode === 'plan' ? SHIP_PLAN_RULE : SHIP_CHAT_RULE);
  if (turnSearchEmpty(s)) p.push(NO_RESULTS_RULE);
  if (hasWebTool || turnSearchResults(s)) p.push(SEARCH_RULE);
  // A question about the AI itself ("can you see my earlier chats?", "what tools do you have?"): what Comedy Harness
  // lets it do, so it doesn't answer from its training that it can't (public/abilities.js).
  if (lastUser && !s.subagent && asksAbout(userWords(lastUser))) p.push(abilityNote({ mode: s.mode, tools: hasCap(model, 'tools'), vision: hasCap(model, 'vision'), internet: webOn() && effectivePerm(s).internetAccess !== 'off', folder: !s.noFolder }));
  if (turnRecallLatest(s)) p.push('The user\'s latest earlier chats are attached to their latest message, newest first: [1] is their previous conversation. You can see them, so answer from them: say what [1] was about first (its title and what they asked), then the others if useful. Do not say you cannot see or find earlier chats. Never make up what was said.');
  else if (turnRecall(s)) p.push('Parts of the user\'s earlier chats are attached to their latest message. Answer what they are asking about from those parts. If the parts do not cover it, say you could not find it in earlier chats. Never make up what was said before.');
  else if (tools.some((t) => t.function.name === 'search_chats')) p.push(RECALL_RULE);
  const memPick = selectMemoriesForPrompt(memoriesFor(s), lastUser ? userWords(lastUser) : '', { workspace: s.noFolder ? '' : s.workspace });
  if (memPick.items.length) p.push(formatMemoriesPrompt(memPick.items, { omitted: memPick.omitted }));
  if (!s.subagent && vaultBriefs.get(s.id)) p.push(vaultBriefs.get(s.id)); // the project's notes in Obsidian (loadProjectBrief)
  if (agentTools && !s.noFolder && projectDocs.get(s.id)) p.push(projectDocs.get(s.id)); // the folder's Markdown files (loadProjectDocs)
  // The project's own rules (COMEDY.md / AGENTS.md, project and custom rules). Skills are not listed here: the guide
  // line above names them, and a sub-folder's own AGENTS.md arrives with the first tool result inside that folder.
  const instrText = instr?.content;
  if (instrText) p.push(`Project & Customizations instructions (${instr.name}):\n${instrText}`);
  if (state.settings.instructions?.trim()) p.push(`The user's custom instructions:\n${state.settings.instructions.trim()}`);
  if (OUTPUT_STYLES[state.settings.outputStyle]) p.push(OUTPUT_STYLES[state.settings.outputStyle]); // Settings → General → Output Style (the CLI's /style)
  if (s.summary) p.push(`Summary of the earlier part of this conversation (older messages were compacted):\n${s.summary}`);
  // Kept word for word at the compactions: the user's own words, the rules handed over in tool results, the chat's
  // notes (public/chatnotes.js). Only a compaction changes them, so the prompt stays the same between compactions.
  const kept = compactExtras({ asked: s.asked || [], rules: s.keptRules || [], notes: s.compactNotes || null });
  if (kept) p.push(kept);
  // ReAct (public/react.js): a model without native tool calling gets the JSON decision protocol for its everyday
  // set; a tool-calling model with no thinking mode turned on gets one line to think out loud before each call.
  if (!hasCap(model, 'tools') && ['agent', 'goal', 'boost'].includes(s.mode) && tools.length) p.push(reactSystem(tools));
  else if (tools.length && hasCap(model, 'tools') && ['agent', 'goal', 'boost'].includes(s.mode) && !(canThink(model) && effortFor(s) !== 'off')) p.push(lean ? REACT_RULE_LEAN : REACT_RULE);
  return p.join('\n\n');
}

// ------------------------------------------------------------------ pictures and video frames for the model
// The hidden picture numbers plugin (public/plugins/imagetags.js) and the video frames plugin (videoframes.js).
// Contact sheets are drawn in the page before each request (prepareVideoSheets) and kept here, not in the chat:
// key: video, how many sheets this model gets for it, and its frame count.
const sheetCache = new Map();
const sheetKey = (a, allowed) => `${a.id || a.name}|${allowed}|${(a.frames || []).length}`;
// What buildAttachmentParts needs for one message (recent: one of the latest few user messages).
function mediaOpts(model, recent, numbers) {
  const allowed = sheetBudget(contextLimit(model), { recent });
  return {
    numbers,
    // Settings → General: pictures more than 6 messages back go as a note; view_chat_image shows one again.
    oldPics: !recent && state.settings.oldPicsOnRequest !== false && hasCap(model, 'tools') && !state.current?.subagent,
    videoFrames: videoFramesOn(state.settings),
    perPicture: model?.provider !== 'ollama', // Ollama's pictures can't have text between them
    sheetsAllowed: allowed,
    sheets: (a) => sheetCache.get(sheetKey(a, allowed)) || null,
  };
}
// Which user messages are "recent" (they get every frame that fits; older ones one sheet): the same ones buildMessages
// gives hidden notes to.
function recentUsers(s) {
  const users = s.messages.filter((m) => m.role === 'user' && !m.hidden);
  return new Set(users.slice(-HIDDEN_NOTES_FOR));
}
// Draw the contact sheets this model will get for the chat's videos (a few ms a sheet; kept while the app is open).
async function prepareVideoSheets(s, model) {
  if (!videoFramesOn(state.settings) || !hasCap(model, 'vision')) return;
  const recent = recentUsers(s);
  for (const m of s.messages) {
    if (m.role !== 'user' || m.hidden) continue;
    for (const a of m.attachments || []) {
      if (a?.kind !== 'video' || !a.fps || !(a.frames || []).some((f) => f?.data)) continue;
      const allowed = sheetBudget(contextLimit(model), { recent: recent.has(m) });
      const key = sheetKey(a, allowed);
      if (sheetCache.has(key)) { const v = sheetCache.get(key); sheetCache.delete(key); sheetCache.set(key, v); continue; }
      try {
        const plan = sheetPlan(a, allowed);
        const images = [];
        for (const page of plan.pages) images.push(await drawSheet(a, page, plan.grid));
        sheetCache.set(key, { plan, images });
      } catch (e) { console.warn('Could not draw the video sheets:', e); }
      while (sheetCache.size > 24) sheetCache.delete(sheetCache.keys().next().value);
    }
  }
}
const loadPic = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('frame did not load')); img.src = src; }); // (not img.decode(): it never settles in a hidden window)
// One sheet: the frames side by side on a dark ground, each with its tag and time on a black strip under it.
// The video tools (runVideoTool) draw theirs with it too: a tile can bring its own tag (label) and right-hand text
// (right), and opts can make the sheet bigger (side), set the JPEG quality, and draw over each tile (overlay).
async function drawSheet(a, page, [cols, rows], { side = SHEET_SIDE, quality = 0.82, overlay = null } = {}) {
  const pics = await Promise.all(page.map((f) => loadPic(`data:${f.mime || 'image/jpeg'};base64,${String(f.data).replace(/^data:[^,]*,/, '')}`)));
  const fw = pics[0].naturalWidth || 512; const fh = pics[0].naturalHeight || 288;
  const usedRows = Math.min(rows, Math.ceil(page.length / cols));
  const usedCols = page.length < cols ? page.length : cols;
  let tw = fw; let th = fh;
  const fit = Math.min(1, (side - (cols + 1) * SHEET_GAP) / (cols * fw), (side - (rows + 1) * SHEET_GAP - rows * SHEET_LABEL) / (rows * fh));
  tw = Math.floor(fw * fit); th = Math.floor(fh * fit);
  const canvas = document.createElement('canvas');
  canvas.width = usedCols * tw + (usedCols + 1) * SHEET_GAP;
  canvas.height = usedRows * (th + SHEET_LABEL) + (usedRows + 1) * SHEET_GAP;
  const g = canvas.getContext('2d');
  g.fillStyle = '#3c3c3c'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.font = 'bold 14px "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  g.textBaseline = 'middle';
  const clip = (text, maxW) => { if (g.measureText(text).width <= maxW) return text; let s = text; while (s.length > 4 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1); return `${s}…`; };
  page.forEach((f, i) => {
    const x = SHEET_GAP + (i % cols) * (tw + SHEET_GAP);
    const y = SHEET_GAP + Math.floor(i / cols) * (th + SHEET_LABEL + SHEET_GAP);
    g.drawImage(pics[i], x, y, tw, th);
    g.fillStyle = '#000'; g.fillRect(x, y + th, tw, SHEET_LABEL);
    g.fillStyle = '#fff';
    const time = f.right ?? tileTime(f.t); const timeW = g.measureText(time).width;
    g.textAlign = 'right'; g.fillText(time, x + tw - 6, y + th + SHEET_LABEL / 2);
    g.textAlign = 'left';
    // The tag keeps its end ("#12 frame"); a long file name gives way first.
    const name = String(a.name || 'video.mp4');
    const tag = f.label || tileLabel(name, f); const room = tw - timeW - 18;
    const tail = tag.startsWith(name) ? tag.slice(name.length) : '';
    const label = g.measureText(tag).width <= room || !tail ? tag : `${clip(name, Math.max(24, room - g.measureText(tail).width))}${tail}`;
    g.fillText(clip(label, room), x + 6, y + th + SHEET_LABEL / 2);
    if (overlay) { g.save(); overlay(g, i, x, y, tw, th); g.restore(); }
  });
  return String(canvas.toDataURL('image/jpeg', quality)).split(',')[1];
}

// ------------------------------------------------------------------ the video tools (public/plugins/videotools.js)
// inspect_frame, scrub_clip and diff_frames read an attached video again, with the same video element and canvas as
// when it was attached (extractVideoFrames, drawSheet). The file comes from this page while it is open (videoFiles),
// else from the copy the app keeps (a.soundId: the hearing plugin's store of attached sounds, lib/hearing.js, which
// keeps the videos too). A video with a sound track is kept when its sound is measured (hearFile); one without, or
// one too long to measure, by keepVideo, when it is attached.
const videoFiles = new Map(); // attachment id -> the File itself (the newest 8), so a tool needn't wait for the server
const videoBlobs = new Map(); // kept id -> a kept video read back from the server (the newest 2)
function rememberVideoFile(id, file) {
  videoFiles.set(id, file);
  while (videoFiles.size > 8) videoFiles.delete(videoFiles.keys().next().value);
}
async function keepVideo(a, file) {
  if (a.soundId) return;
  const id = await keepSound(file, file.name);
  if (id) { a.soundId = id; delete a.keepError; } else a.keepError = 'the app could not keep a copy of it';
}
// The video's bytes: { blob } or { why, detail } when the original is gone (videotools.js goneText).
async function videoSource(a) {
  const live = videoFiles.get(a.id);
  if (live) return { blob: live };
  const id = a.soundId;
  if (!id) return a.keepError ? { why: 'failed', detail: a.keepError } : { why: 'old' };
  if (videoBlobs.has(id)) { const b = videoBlobs.get(id); videoBlobs.delete(id); videoBlobs.set(id, b); return { blob: b }; }
  const r = await fetch(`/api/sounds/${encodeURIComponent(id)}`, { headers: { 'x-comedy': '1' } });
  if (r.status === 404) return { why: 'gone' };
  if (!r.ok) throw new Error(`the kept copy of ${a.name} couldn’t be read (${r.status})`);
  const blob = new Blob([await r.blob()], { type: videoMime(a.name, a.mime) });
  videoBlobs.set(id, blob);
  while (videoBlobs.size > 2) videoBlobs.delete(videoBlobs.keys().next().value);
  return { blob };
}
async function runVideoTool(s, tc, run) {
  const args = tc.args || {};
  const vids = chatVideos(s.messages);
  if (!vids.length) return { ok: false, output: NO_VIDEO };
  const hit = findVideo(vids, args.video);
  if (!hit) return { ok: false, output: `Error: no video "${args.video}" in this chat. The videos here: ${videoList(vids)}.` };
  const a = hit.a;
  const sees = hasCap(physicalModelFor(s), 'vision');
  if (tc.name === 'scrub_clip' && !sees) return { ok: false, output: 'Error: this model can\'t see pictures, so a sheet of frames is no use to it. Use inspect_frame (built-in vision\'s report of one frame) or diff_frames (what changed between two frames) instead.' };
  // The arguments first (cheap), then the file.
  const one = tc.name === 'inspect_frame' ? momentOf(a, { frame: args.frame, time: args.time }) : null;
  const pair = tc.name === 'diff_frames' ? [momentOf(a, { frame: args.from_frame, time: args.from_time }), momentOf(a, { frame: args.to_frame, time: args.to_time })] : null;
  const plan = tc.name === 'scrub_clip' ? scrubPlan(a, args) : null;
  const err = one?.error || pair?.find((m) => m.error)?.error || plan?.error;
  if (err) return { ok: false, output: `Error: ${err}` };
  if (pair && Math.abs(pair[0].t - pair[1].t) < 0.01) return { ok: false, output: `Error: those are the same moment (${secs(pair[0].t)}): give two different frames.` };
  try {
    const src = await videoSource(a);
    if (!src.blob) return { ok: true, output: goneText(a, src.why, src.detail) }; // (not a failure to retry: the answer is to say so)
    const unread = (what) => ({ ok: false, output: `Error: the browser could not read ${a.name || 'the video'} ${what}.` });
    if (tc.name === 'inspect_frame') return await inspectFrame(a, src.blob, one, args.region, sees, run, unread);
    if (tc.name === 'scrub_clip') return await scrubClip(a, src.blob, plan, unread);
    return await diffFrames(a, src.blob, pair, args.region, sees, run, unread);
  } catch (e) {
    if (run?.ac?.signal.aborted || e.name === 'AbortError') throw e;
    return { ok: false, output: `Error: ${e.message}` };
  }
}
// One frame at full size, or a region enlarged. A model that can't see gets built-in vision's report of it instead.
async function inspectFrame(a, blob, m, region, sees, run, unread) {
  let zoom = null;
  const got = await extractVideoFrames(blob, {
    quality: 0.92, type: sees ? 'image/jpeg' : 'image/png',
    pick: (w, h) => {
      zoom = zoomPlan(w, h, region); // a region enlarged here for built-in vision too: its reader misreads small text at 1×
      return zoom.error ? zoom : { times: [m.t], box: zoom.box, width: zoom.width, height: zoom.height };
    },
  });
  if (got.error) return { ok: false, output: `Error: ${got.error}` };
  const f = got.frames?.[0];
  if (!f) return unread(`at ${secs(m.t)}`);
  const size = `${got.width}×${got.height}`;
  if (!sees) {
    // Built-in vision measures the frame, or the region as drawn here (enlarged like the picture a seeing model gets: in
    // the live check its reader got an 11 px line right that way, and garbled it at 1×). Its positions are in that
    // picture, so the answer says how to turn them into the video's pixels.
    const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: [{ name: m.tag, mime: 'image/png', data: f.data }], show: 'summary', mode: 'full' }), signal: run?.ac?.signal });
    const k = zoom.scale; const by = k !== 1 ? ` ÷ ${k}` : '';
    const how = region
      ? ` Built-in vision measured ${boxText(zoom.box)} of it${k !== 1 ? `, enlarged ${k}× to ${zoom.width}×${zoom.height}` : ''}: the positions in its report are in that picture; in the video's pixels, x = ${zoom.box.x} + x${by} and y = ${zoom.box.y} + y${by}.`
      : k < 1 ? ` Built-in vision measured it at ${zoom.width}×${zoom.height}, so its pixel positions are ${Math.round(1 / k * 100) / 100}× smaller than the video's.` : '';
    return { ok: true, output: `${m.tag}, ${secs(m.t)} (the frame is ${size}).${how}\n\n${r.text}` };
  }
  const where = region ? `${boxText(zoom.box)} of the ${size} frame${zoom.scale > 1 ? `, enlarged ${zoom.scale}×` : ''}` : `the whole ${size} frame${zoom.scale < 1 ? `, shown at ${zoom.width}×${zoom.height}` : ' at full size'}`;
  const pic = await drawSheet(a, [{ t: m.t, data: f.data, label: region ? `${m.tag}, ${boxText(zoom.box)}` : m.tag, right: scrubTime(m.t) }], [1, 1], { side: ZOOM_SIDE + 2 * SHEET_GAP, quality: 0.9 });
  return { ok: true, output: `${m.tag}, ${secs(m.t)}: ${where}. ${pictureNext}`, shot: `data:image/jpeg;base64,${pic}`, shotNote: shotNoteFor('inspect_frame', `${m.tag} at ${secs(m.t)}, ${where}; its tag and time are written under it`) };
}
// A short stretch at a higher rate, on one sheet, each tile's tag and time under it.
async function scrubClip(a, blob, plan, unread) {
  let grid = plan.grid;
  const got = await extractVideoFrames(blob, {
    quality: 0.8,
    pick: (w, h) => { grid = scrubGrid(plan.times.length, w || a.width, h || a.height); const d = fitFrameSize(w, h, SCRUB_TILE_SIDE); return { times: plan.times, width: d.width, height: d.height }; },
  });
  if (got.error) return { ok: false, output: `Error: ${got.error}` };
  const frames = got.frames || [];
  if (!frames.length) return unread(`from ${secs(plan.from)}`);
  const page = frames.map((f) => ({ t: f.t, data: f.data, label: scrubLabel(a, f.t), right: scrubTime(f.t) }));
  const pic = await drawSheet(a, page, grid);
  const name = a.name || 'video.mp4';
  const to = frames.at(-1).t;
  const text = [
    `Scrub of ${name} from ${secs(plan.from)} to ${secs(to)}, ${plan.fps} frames a second: ${frames.length} frame${frames.length === 1 ? '' : 's'} on one sheet (${grid[0]}×${grid[1]}), read left to right, then top to bottom.`,
    a.fps ? `Under each tile: its tag (a tile on one of the frames you were given keeps that frame's tag, "${name} #11 frame"; one between them says which frame it comes after, "${name} after #11") and its time (m:ss.cc).` : 'Under each tile: its time (m:ss.cc).',
    frames.length < plan.times.length ? `Reading stopped early: the sheet ends at ${secs(to)}.` : plan.cut ? `The stretch was cut to fit one sheet at this rate: scrub again from ${secs(to)} for the rest, or ask for fewer frames a second.` : '',
    pictureNext,
  ].filter(Boolean).join(' ');
  return { ok: true, output: text, shot: `data:image/jpeg;base64,${pic}`, shotNote: shotNoteFor('scrub_clip', `${name} from ${secs(plan.from)} to ${secs(to)} at ${plan.fps} frames a second, ${frames.length} tiles read left to right then top to bottom, each with its tag and time under it`) };
}
// What changed between two frames (built-in vision's compare, lib/vision compareFrames); a model that sees also gets
// the two side by side, the changed areas outlined and numbered like the list.
async function diffFrames(a, blob, [A, B], region, sees, run, unread) {
  let zoom = null; let k = 1;
  const got = await extractVideoFrames(blob, {
    type: 'image/png',
    pick: (w, h) => {
      zoom = zoomPlan(w, h, region);
      if (zoom.error) return zoom;
      k = Math.min(1, DIFF_SIDE / Math.max(zoom.box.w, zoom.box.h));
      return { times: [A.t, B.t], box: zoom.box, width: Math.max(1, Math.round(zoom.box.w * k)), height: Math.max(1, Math.round(zoom.box.h * k)) };
    },
  });
  if (got.error) return { ok: false, output: `Error: ${got.error}` };
  const [fa, fb] = got.frames || [];
  if (!fa || !fb) return unread(`at ${secs(fa ? B.t : A.t)}`);
  const r = await api('/api/videos/compare', { method: 'POST', body: JSON.stringify({ a: { name: A.tag, data: fa.data }, b: { name: B.tag, data: fb.data }, offset: { x: zoom.box.x, y: zoom.box.y }, scale: k }), signal: run?.ac?.signal });
  const where = region ? ` in ${boxText(zoom.box)} of the ${got.width}×${got.height} frame` : '';
  const head = `${A.tag} (${secs(A.t)}) → ${B.tag} (${secs(B.t)})${where}. Positions are in the video's own pixels.`;
  if (!sees) return { ok: true, output: `${head}\n\n${r.text}` };
  const regions = r.diff?.regions || [];
  const overlay = (g, i, x, y, tw, th) => {
    const sx = tw / zoom.box.w; const sy = th / zoom.box.h;
    g.lineWidth = 3; g.font = 'bold 16px "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'top';
    regions.forEach((reg, j) => {
      const bx = x + (reg.box.x - zoom.box.x) * sx; const by = y + (reg.box.y - zoom.box.y) * sy;
      const bw = Math.max(4, reg.box.w * sx); const bh = Math.max(4, reg.box.h * sy);
      g.strokeStyle = '#ff2d55'; g.strokeRect(bx, by, bw, bh);
      const tag = String(j + 1); const lw = g.measureText(tag).width + 8;
      g.fillStyle = '#ff2d55'; g.fillRect(bx, Math.max(y, by - 20), lw, 20);
      g.fillStyle = '#fff'; g.fillText(tag, bx + 4, Math.max(y, by - 20) + 2);
    });
  };
  const pic = await drawSheet(a, [{ t: A.t, data: fa.data, mime: 'image/png', label: A.tag, right: scrubTime(A.t) }, { t: B.t, data: fb.data, mime: 'image/png', label: B.tag, right: scrubTime(B.t) }], [2, 1], { overlay, quality: 0.88 });
  const marks = regions.length ? '; the changed areas are outlined on both and numbered as in its list of changed areas (1 is the largest)' : '';
  return { ok: true, output: `${head}\n\n${r.text}\n\n${pictureNext}`, shot: `data:image/jpeg;base64,${pic}`, shotNote: shotNoteFor('diff_frames', `${A.tag} (left) and ${B.tag} (right) side by side${where}${marks}`) };
}

// recent: one of the latest few user messages, which carry the whole built-in vision report of their pictures.
// media: mediaOpts for this message (the chat's picture numbers and the video sheets); without it, as before.
function attachmentText(m, model, recent = true, media = null) {
  let text = m.content || '';
  const nativeVision = hasCap(model, 'vision');
  const skipParts = new Set();
  for (const a of m.attachments || []) {
    if (a.kind === 'text') text += `\n\n<attachment name="${a.name}">\n${a.text}\n</attachment>`;
    if (a.kind === 'image') {
      if (!nativeVision) text += a.sight ? visionAttachmentText(a, { full: recent, canLook: hasCap(model, 'tools'), native: false }) : noVisionText(a);
      else if (a.sightCompanion || a.sight) text += visionAttachmentText(a, { full: recent, canLook: hasCap(model, 'tools'), native: true });
    }
    if (a.kind === 'video' && !nativeVision && a.sight) {
      skipParts.add(a);
      const dur = Number(a.duration);
      const durAttr = Number.isFinite(dur) && dur > 0 ? ` duration="${dur.toFixed(1)}s"` : '';
      const body = recent
        ? `[Video “${a.name}” attached; ${a.hearing ? 'its sound track is measured in the Sound Sheet that follows' : 'the sound track is not included'}. This model can’t see images or video, so Comedy Harness’s built-in vision inspected ${a.frames?.length || 'its'} still frame(s):\n${a.sight}\n]`
        : `[Video “${a.name}” attached earlier; built-in vision summary: ${a.sightSummary || 'see the earlier report'}.]`;
      text += `\n\n<attachment name="${a.name}" kind="video"${durAttr}>\n${body}\n</attachment>`;
      if (a.hearing) text += `\n\n${soundSheet(a.name, a.hearing, { kind: 'video', full: recent, canListen: hasCap(model, 'tools') })}`;
    }
    if (a.kind === 'folder') text += `\n\n<folder path="${a.path}">\n${a.text || ''}\n</folder>\n[The user added this folder to the chat. Read the files in it with read_file, list_dir, find_files and search_files, using full paths.]`;
  }
  if (media?.numbers && !media.oldPics) { const list = imagesListNote(m.attachments, media.numbers); if (list) text += `\n\n${list}`; }
  const { textNotes } = buildAttachmentParts((m.attachments || []).filter((a) => !skipParts.has(a)), model, { ...(media || {}), recent, canListen: hasCap(model, 'tools') });
  for (const note of textNotes) text += `\n\n${note}`;
  if (recent && m.imageDiff) text += visionDiffText(m.imageDiff, { native: nativeVision });
  if (m.hookNote) text += `\n\n[Note from the user's hooks, for this message:\n${m.hookNote}]`; // (lib/hooks.js: UserPromptSubmit, SessionStart)
  if (m.localNote) text += `\n\n${m.localNote}`; // files in the working folder the message names (server.js namedFiles)
  return text;
}

// Turns stored messages into the provider's wire format.
function buildMessages(s, model, sys) {
  const msgs = s.messages.filter((m) => !m.hidden && m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
  const lastUser = msgs.map((m) => m.role).lastIndexOf('user');
  const out = [{ role: 'system', content: sys }];
  const answered = new Set(msgs.filter((m) => m.role === 'tool').map((m) => m.toolCallId));
  const found = turnSearchResults(s); // automatic search results go right next to the question
  const pages = turnLinkPages(s); // so do the pages behind links the user pasted
  const recalled = turnRecall(s); // and matching parts of earlier chats
  const studio = turnStudio(s); // and what the built-in tools worked out
  const notesHint = turnNotesHint(s); // and, in a new chat in a project, the notes earlier chats there kept (projectNotesHint)
  const userIdx = msgs.map((m, i) => (m.role === 'user' ? i : -1)).filter((i) => i >= 0);
  const hiddenFrom = userIdx.length > HIDDEN_NOTES_FOR ? userIdx[userIdx.length - HIDDEN_NOTES_FOR] : 0;
  const weak = !s.subagent && weakFor(s, model);
  const shown = toolResultsShown(s, model, msgs); // tool call id -> the full result, or a breadcrumb (public/steer.js)
  // No single result bigger than its share of the window (public/context.js); the newest step's results get the most.
  const budget = resultBudget(model, contextLimit(model));
  const latestBudget = resultBudget(model, contextLimit(model), { latest: true });
  const newest = new Set(([...msgs].reverse().find((m) => m.role === 'assistant' && (m.toolCalls || []).length)?.toolCalls || []).map((t) => t.id));
  const numbers = numberImages(s.messages); // Image 1, Image 2… (public/plugins/imagetags.js)
  msgs.forEach((m, idx) => {
    if (m.role === 'user' && m.shell) { if (m.content && !m.shell.running) out.push({ role: 'user', content: m.content }); return; } // a !command: its note, nothing added
    if (m.role === 'user') {
      const note = toneNote(m.content);
      const read = idx >= hiddenFrom ? hiddenRead(s, m, weak) : null; // wordplay and joke notes, Big Brain's facts (hidden plugins)
      const heard = [read?.note, read?.brain].filter(Boolean).join('\n');
      const media = mediaOpts(model, idx >= hiddenFrom, numbers);
      let text = attachmentText(m, model, idx >= hiddenFrom, media) + (note ? `\n\n${note}` : '') + (heard ? `\n\n${heard}` : '');
      if (m.quotes?.length) text = `${quotesNote(m.quotes)}\n\n${text}`; // what the user quoted, right before their words (public/messagebox.js)
      // "image 2", "images 4-9", "frame 12": which pictures and frames those are, counting only what came before.
      if (idx >= hiddenFrom) {
        const upTo = s.messages.slice(0, s.messages.indexOf(m) + 1).filter((x) => x.role === 'user');
        // Frame numbers only while the video frames plugin is on: off, a video is 8 untagged still frames.
        const vids = videoFramesOn(state.settings) ? upTo.flatMap((x) => (x.attachments || []).filter((a) => a.kind === 'video' && a.fps)) : [];
        const picNote = pictureRefsNote(userWords(m), { images: numberImages(upTo), videos: vids });
        if (picNote) text += `\n\n${picNote}`;
      }
      if (/\brea\b/i.test(userWords(m))) text += `\n\n${reaNote()}`; // "REA" is Reverse Engineer Anything, for every model
      if (MCP_WORDS.test(userWords(m))) text += `\n\n${mcpNote(mcpSummary(s), { canManage: !['chat', 'plan'].includes(s.mode) && !s.subagent })}`; // and "MCP" is the Model Context Protocol
      // Today's date goes with the newest message, not in the system prompt, so the prompt stays the same from turn to
      // turn (and from day to day) and a provider's prompt cache keeps hitting.
      // Only when the answer may need it, and said to be from the app: a model answered "hi" with the date (public/datenote.js).
      const said = idx === lastUser ? stripToneTags(userWords(m)) : '';
      const talk = s.mode === 'chat' || (said.length <= 240 && !(m.attachments || []).length && !HEAVY_TURN.test(said) && !HEAVY_TURN.test(intentText(said)));
      if (idx === lastUser && (s.subagent || s.automation || needsDate(said, { chat: talk }))) text += `\n\n${dateNote()}`;
      if (idx === lastUser && lookupRedo.has(s.id)) text += `\n\n${lookupNote(lookupRedo.get(s.id))}`;
      if (idx === lastUser && jokeRedo.has(s.id)) text += `\n\n${redoNote(jokeRedo.get(s.id))}`;
      if (pages && idx === lastUser) text += `\n\n${pagesNote(pages)}`;
      if (idx === lastUser && !s.subagent && asksForUi(userWords(m))) text += `\n\n${UI_NOTE}`; // "a calculator right here in the chat"
      if (idx === lastUser && webOn() && hasCap(model, 'tools') && picturesForEach(userWords(m))) text += `\n\n${WITH_PICTURES_NOTE}`; // "… with a photo of each"
      if (found && idx === lastUser) text += `\n\n${searchNote(found)}`;
      if (idx === lastUser) for (const ev of s.messages.slice(s.messages.indexOf(m) + 1)) if (ev.kind === 'pictures' && ev.ok) text += `\n\n${picturesNote(ev.summary)}${ev.shot && hasCap(model, 'vision') ? `\n${SHEET_NOTE}` : ''}`;
      if (idx === lastUser && factRedo.has(s.id)) text += `\n\n${factRedoNote(factRedo.get(s.id))}`;
      if (recalled && idx === lastUser) text += `\n\n${recallNote(recalled, !!turnRecallLatest(s))}`;
      if (studio && idx === lastUser) text += `\n\n[Comedy Harness ran its built-in tools for this message. These results are real and final:\n${studio}\n]`;
      if (notesHint && idx === lastUser) text += `\n\n[Comedy Harness: earlier chats in this project kept notes, newest first. If this message carries on that work, read the right one with read_chat_notes before you start; if it is about something new, ignore this note.\n${notesHint}\n]`;
      // Built-in vision: the report lines that answer a question about the pictures, right next to the question
      // (for blind models on visual questions, and silently for native vision models on visual/precision questions).
      const nativeVis = hasCap(model, 'vision');
      const uWords = userWords(m); const uSaid = intentText(uWords);
      if (idx === lastUser && (VISION_ASK.test(uWords) || VISION_ASK.test(uSaid) || (nativeVis && (VISION_PRECISION_WORDS.test(uWords) || VISION_PRECISION_WORDS.test(uSaid))))) {
        const seen = msgs.filter((x) => x.role === 'user').flatMap((x) => (x.attachments || []).filter((a) => (nativeVis ? (a.sightCompanion || a.sight) : a.sight))).reverse();
        if (seen.length) text += visionFocus(uWords, seen, { native: nativeVis });
      }
      if (m.colorPick && idx >= hiddenFrom) text += colorPickNote(m.colorPick, { latest: idx === lastUser, question: userWords(m) }); // the hidden colour picker
      const at = idx === lastUser ? s.messages.indexOf(m) : -1;
      const shots = at >= 0 ? s.messages.slice(at + 1).filter((x) => x.role === 'event' && x.kind === 'fetch' && x.shot) : [];
      if (shots.length) {
        const anySight = shots.some((x) => x.shotSight);
        text += `\n\n[Comedy Harness took a screenshot of ${shots.map((x) => x.url).join(', ')} and shows it to the user in the Browser tab. ${nativeVis ? 'It is attached to this message: look at it to say what the page looks like.' : anySight ? 'Built-in vision measured the screenshot below (not 100% accurate).' : 'This model cannot see images: describe the page from its text, and say you could not see the picture.'}]`;
        for (const x of shots) if (x.shotSight) text += shotVisionText(x.shotSight, { native: nativeVis, source: `page screenshot of ${x.url}` });
      }
      const msg = { role: 'user', content: text };
      // The pictures (each followed by its tag) and the videos' frames come from buildAttachmentParts; the Browser
      // tab's screenshots for this turn go after them.
      const sheets = at >= 0 ? s.messages.slice(at + 1).filter((x) => x.kind === 'pictures' && x.shot) : [];
      const imgs = hasCap(model, 'vision') ? [...shots, ...sheets].map((x) => ({ kind: 'image', mime: /^data:([^;,]+)/.exec(x.shot)?.[1] || 'image/png', data: String(x.shot).replace(/^data:[^,]*,/, '') })) : [];
      const { parts: mediaParts } = buildAttachmentParts(m.attachments || [], model, media);
      if (model.provider === 'ollama') {
        const frameImgs = mediaParts
          .filter((p) => p?.type === 'image_url' && p.image_url?.url)
          .map((p) => String(p.image_url.url).replace(/^data:[^,]*,/, ''));
        const allImgs = [...frameImgs, ...imgs.map((a) => a.data)].filter(Boolean);
        if (allImgs.length) msg.images = allImgs;
      } else if (imgs.length || mediaParts.length) {
        msg.content = [
          { type: 'text', text: msg.content || ' ' },
          ...mediaParts,
          ...imgs.map((a) => ({ type: 'image_url', image_url: { url: `data:${a.mime};base64,${a.data}` } })),
        ];
      }
      out.push(msg);
    } else if (m.role === 'assistant') {
      if (!m.content && !(m.toolCalls || []).length) return;
      const msg = { role: 'assistant', content: m.content || '' };
      if ((m.toolCalls || []).length) {
        msg.tool_calls = model.provider === 'ollama'
          ? m.toolCalls.map((t) => ({ function: { name: t.name, arguments: t.args || {} } }))
          : m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args || {}) } }));
      }
      // Some thinking models (DeepSeek, Kimi, Xiaomi…) want their reasoning sent back on assistant messages.
      if (model.echo) msg.reasoning_content = (m.model?.provider === model.provider && m.model?.name === model.name && m.reasoning) || '';
      // Anthropic's thinking blocks go back with the reply they came with (same model only: they are signed).
      if (m.thinkingBlocks?.length && PROVIDER_MAP[model.provider]?.wire === 'anthropic' && m.model?.provider === model.provider && m.model?.name === model.name) msg.thinking_blocks = m.thinkingBlocks;
      void idx; void lastUser;
      out.push(msg);
      for (const t of m.toolCalls || []) {
        const res = msgs.find((x) => x.role === 'tool' && x.toolCallId === t.id);
        const content = res ? fitText(shown.get(t.id) ?? res.content, newest.has(t.id) ? latestBudget : budget) : 'Not run (the user stopped the agent).';
        out.push(model.provider === 'ollama' ? { role: 'tool', content, tool_name: t.name } : { role: 'tool', tool_call_id: t.id, content });
      }
      // view_chat_image (public/lookback.js): the picture it looked at again, in this turn only (later, it asks again).
      if (hasCap(model, 'vision') && idx > lastUser) {
        for (const t of m.toolCalls || []) {
          if (t.name !== VIEW_IMAGE_TOOL) continue;
          const r = msgs.find((x) => x.role === 'tool' && x.toolCallId === t.id && x.viewImage);
          const pic = r && viewedPicture(s, r);
          if (!pic) continue;
          const note = `[${viewedNote(r.viewImage)}. Look at it for what it shows.]`;
          out.push(model.provider === 'ollama' ? { role: 'user', content: note, images: [pic.data] } : { role: 'user', content: [{ type: 'text', text: note }, { type: 'image_url', image_url: { url: `data:${pic.mime};base64,${pic.data}` } }] });
        }
      }
      const shotMsgs = hasCap(model, 'vision') ? (m.toolCalls || []).map((t) => msgs.find((x) => x.role === 'tool' && x.toolCallId === t.id && x.shot)).filter(Boolean) : [];
      for (const shotMsg of shotMsgs.filter((x, i) => !i || x.webImages).slice(0, 4)) { // (one screenshot; every sheet of pictures found in this step)
        // A picture a tool drew (the video tools' frames, sheets and diffs) says what it is; a screenshot says so.
        const note = shotMsg.shotNote ? `[${shotMsg.shotNote}]`
          : shotMsg.soundShot
          ? '[The picture of the sound that listen_to_sound drew just now, from Comedy Harness, not typed by the user: waveform, spectrogram with the pitch line, loudness over time, times along the bottom.]'
          : `[The screenshot ${shotMsg.toolName || 'web_interact'} took just now, from Comedy Harness, not typed by the user. Look at it for what it shows. The user sees it under your answer by itself: write no tag, file name or placeholder for it.]${shotMsg.shotSight ? shotVisionText(shotMsg.shotSight, { native: true, source: shotMsg.toolName || 'screenshot' }) : ''}`;
        const b64 = String(shotMsg.shot).replace(/^data:[^,]*,/, '');
        out.push(model.provider === 'ollama' ? { role: 'user', content: note, images: [b64] } : { role: 'user', content: [{ type: 'text', text: note }, { type: 'image_url', image_url: { url: shotMsg.shot } }] });
      }
    }
  });
  void answered;
  // Working memory pinned last: the task, what this turn did, what is still open (public/steer.js).
  const pin = turnAnchor(s, msgs);
  if (pin && out.at(-1)?.role === 'tool') out[out.length - 1] = { ...out.at(-1), content: `${out.at(-1).content}\n\n${pin}` };
  // Other models running in this project right now (public/forks.js othersNote), last, so the prompt before it stays
  // the same for the provider's cache.
  const others = !s.subagent && !isNoProject(s) ? othersNote(othersRunning.get(s.id)) : '';
  if (others) out[out.length - 1] = withNote(out.at(-1), others);
  return out;
}
// A message with a note added at its end (text, or a list of parts).
function withNote(msg, note) {
  if (!msg) return msg;
  if (Array.isArray(msg.content)) return { ...msg, content: [...msg.content, { type: 'text', text: note }] };
  return { ...msg, content: `${msg.content || ''}\n\n${note}` };
}

// Which tool results the model sees in full: the latest few (4 for a local model, 10 for a cloud one) and any
// short one. Older long results become breadcrumbs, and a file read before a later edit is marked stale. The chat
// on screen keeps everything; only what is sent to the model is pruned.
const WRITES_PATH = new Set(['write_file', 'edit_file', 'multi_edit', 'edit_document', 'delete_file', 'move_file']);
function toolResultsShown(s, model, msgs) {
  const local = model?.provider === 'ollama';
  const keep = local ? 4 : 10;
  const small = local ? 400 : 1500;
  const calls = new Map(); // id -> { name, args, order }
  let order = 0;
  for (const m of msgs) for (const t of m.toolCalls || []) calls.set(t.id, { name: t.name, args: t.args || {}, order: order++ });
  const results = msgs.filter((m) => m.role === 'tool' && calls.has(m.toolCallId));
  const recent = new Set(results.slice(-keep).map((m) => m.toolCallId));
  const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  const editedAfter = (path, at) => [...calls.values()].some((c) => c.order > at && (WRITES_PATH.has(c.name) && norm(c.args.path) === norm(path) || (c.name === 'apply_patch' && String(c.args.patch || '').toLowerCase().includes(norm(path)))));
  const shown = new Map();
  for (const r of results) {
    const c = calls.get(r.toolCallId);
    const content = String(r.content ?? '');
    if (c.name === 'read_file' && editedAfter(c.args.path, c.order)) { shown.set(r.toolCallId, crumb(c.name, c.args, content, r.ok, true)); continue; }
    if (recent.has(r.toolCallId) || content.length <= small || r.studio) continue;
    if (/^SYSTEM:|Comedy Harness check:/m.test(content)) continue; // the harness's own notes stay readable
    shown.set(r.toolCallId, crumb(c.name, c.args, content, r.ok));
  }
  return shown;
}
// What the user wrote while this turn worked and the AI has read (deliverSteer), the context left out.
const sentMeanwhile = (s) => s.messages.slice(s.messages.map((m) => m.role).lastIndexOf('user') + 1).filter((m) => m.role === 'event' && m.kind === 'steer' && m.steer !== 'inject').map((m) => String(m.content || ''));
// The anchor for this turn, once it has tool results (agent work in progress).
function turnAnchor(s, msgs) {
  if (s.mode === 'chat') return '';
  if (msgs.map((m) => m.role).lastIndexOf('user') < 0) return '';
  // Steps folded by compaction (hidden) still count as done: the anchor reads the whole turn, not only what is sent.
  const all = s.messages.filter((m) => m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
  const after = all.slice(all.map((m) => m.role).lastIndexOf('user') + 1);
  const ids = new Map(after.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const calls = after.flatMap((m) => (m.toolCalls || []).filter((t) => ids.has(t.id) && !t.harness).map((t) => ({ name: t.name, args: t.args, content: ids.get(t.id).content, ok: ids.get(t.id).ok })));
  if (!calls.length) return '';
  const words = all.filter((m) => m.role === 'user').map((m) => userWords(m));
  // A helper's brief can be a long checklist (the reviewer's): quoted whole after a 10-byte file, gemma4 took it for
  // the file's content. Its first line keeps it on task; the whole brief is its first message anyway.
  const goal = s.subagent ? (String(words[0] || '').split('\n').map((l) => l.trim()).find(Boolean) || '').slice(0, 200) : taskGoal(words);
  const open = openSteps(s.todos || []).map((t) => t.content);
  return anchorNote({ goal, done: doneSoFar(calls), open, plan: s.mode === 'plan', also: s.subagent ? [] : sentMeanwhile(s) });
}

// ------------------------------------------------------------------ streaming
async function* readLines(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) yield line; }
  }
  if (buf.trim()) yield buf.trim();
}

async function postStream(url, body, signal, extraHeaders = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json', ...extraHeaders }, body: JSON.stringify(body), signal });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { const t = await res.text(); try { const j = JSON.parse(t); msg = j.error?.message || j.error || t; } catch { msg = t || msg; } } catch { /* ignore */ }
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    err.status = res.status;
    throw err;
  }
  return res;
}

// ---- cloud providers. Three wire formats cover every provider in providers.js (OpenAI, Anthropic, Responses).
// replay: the id of a reply the server kept (an adopted turn): read again instead of asked for.
async function streamCloud(s, m, model, messages, tools, signal, replay = '', opts = {}) {
  // A model server that is up without its model in memory (Strata, LM Studio) loads it now, which can take minutes: the
  // chat says so until the first words come, as for Ollama.
  const cold = !replay && isLocalModel(model) && model.loaded === false;
  if (cold) { m.loadingModel = model.label || model.name; if (!m.detached) { updateMessageEl(s, m); renderLiveHint(s); } }
  const wire = PROVIDER_MAP[model.provider]?.wire || 'openai';
  try {
    if (wire === 'anthropic') await streamAnthropic(s, m, model, messages, tools, signal, replay, opts);
    else if (wire === 'responses') await streamResponses(s, m, model, messages, tools, signal, replay, opts);
    else await streamOpenAI(s, m, model, messages, tools, signal, replay, opts);
  } finally { delete m.loadingModel; }
  if (cold) loadModels(true, { fast: true }).catch(() => {}); // the model menu says it is loaded now
  noteUsage(s, m, model);
}
// A reply's tokens added to its chat (a helper's count for the chat that sent it) and to the running turn. Titles
// and summaries (complete(), no chat id) are not counted.
function noteUsage(s, m, model) {
  if (!m.usage || !s?.id) return;
  const chat = s.subagent ? chatOf(s.id) || s : s;
  chat.usage = addUsage(chat.usage, m.usage);
  chat.usageByModel = addModelUsage(chat.usageByModel, model, m.usage);
  const run = state.running.get(chat.id);
  if (run) run.usage = addUsage(run.usage, m.usage);
  hooks.emit('usage', { chat, usage: m.usage, total: chat.usage, model: { provider: model.provider, name: model.name } });
}
// A tool call the provider sent without an id gets one from its reply and its place in it: the same every time the
// reply is read, so a turn picked up from the server (which reads it again) finds the run it already started.
const callIdFor = (m, n) => `${m.id}.c${n}`;
const cloudPost = (model, path, payload, signal, extra = {}) => postStream('/api/llm/cloud', { provider: model.provider, path, payload }, signal, { ...(state.current?.id ? telemetryHeaders(state.current) : {}), ...extra });
// A turn's model request whose reply the server keeps (public/ui/turnhost.js): its chat, message and stream id.
function durableFor(s, m) {
  const run = s?.id && !s.subagent && !m?.detached ? state.running.get(s.id) : null;
  if (!run?.durable) return {};
  const d = durableHeaders(s.id, m);
  if (!d.id) return {};
  run.streamId = d.id;
  return { ...telemetryHeaders(s), ...d.headers };
}

// The tools as they go on the wire: schemas compacted for the model (public/schema.js: tiny for local models, lean
// for cloud ones). Everything else (call repair, find_tool, the prompt's catalog) keeps the full definitions.
const wireTools = (tools, model) => compactTools(tools, schemaProfile(model, state.settings.schemaProfile));
async function* sseData(res) {
  for await (const line of readLines(res)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return;
    try { yield JSON.parse(data); } catch { /* keep-alive or partial line */ }
  }
}

// OpenAI Chat Completions: DeepSeek, OpenAI, Gemini, Groq, OpenRouter, Mistral, xAI and most others.
async function streamOpenAI(s, m, model, messages, tools, signal, replay = '', opts = {}) {
  let raw = ''; const put = (t) => { if (opts.reactView) { raw += t; opts.reactView(raw); } else m.content += t; }; // ReAct: show the thought/final, not the raw JSON
  const payload = { model: model.name, messages, stream: true };
  if (!model.noUsage) payload.stream_options = { include_usage: true };
  if (tools.length) payload.tools = wireTools(tools, model);
  stabilizePayload('openai', payload);
  const post = async (p) => {
    try { return await cloudPost(model, '/chat/completions', p, signal, durableFor(s, m)); }
    catch (e) {
      // A few endpoints reject stream_options; retry once without it. (An error about the effort setting goes to
      // withEffort instead.)
      if (!p.stream_options || /reasoning|thinking|effort/i.test(e.message) || !/stream_options|include_usage|extra (inputs|fields)|unrecognized|unknown (field|param)|not permitted/i.test(e.message)) throw e;
      delete p.stream_options; model.noUsage = true;
      return cloudPost(model, '/chat/completions', p, signal, durableFor(s, m));
    }
  };
  const res = replay ? await replayStream(replay, signal) : await withEffort(model, payload, effortParams('openai', model, effortFor(s)), post);
  const calls = [];
  // A server on this PC (Strata, llama.cpp, LM Studio, vLLM…): the reply shows its writing speed, as Ollama's replies
  // do, never the prompt's reading speed (speedMeter in public/context.js).
  const meter = isLocalModel(model) ? speedMeter({ measure: !replay }) : null;
  for await (const j of sseData(res)) {
    if (j.error) throw new Error(j.error.message || (typeof j.error === 'string' ? j.error : 'API error'));
    meter?.chunk(j);
    const ch = j.choices?.[0];
    const d = ch?.delta || {};
    if (ch?.finish_reason) m.stopReason = ch.finish_reason;
    for (const f of ['reasoning_content', 'reasoning', 'reasoning_text']) if (typeof d[f] === 'string') { m.reasoning += d[f]; break; }
    if (typeof d.content === 'string') put(d.content);
    for (const tc of d.tool_calls || []) {
      let c = Number.isInteger(tc.index) ? calls[tc.index] : (tc.id ? calls.find((x) => x?.id === tc.id) : calls.at(-1));
      if (!c) { c = { id: tc.id || callIdFor(m, Number.isInteger(tc.index) ? tc.index : calls.length), name: '', argsText: '' }; if (Number.isInteger(tc.index)) calls[tc.index] = c; else calls.push(c); }
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.argsText += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments);
    }
    if (m.loadingModel && (d.content || d.tool_calls?.length || d.reasoning_content || d.reasoning || d.reasoning_text)) { m.loadingModel = ''; model.loaded = true; } // loaded: from here on it is thinking or writing
    if (j.usage) m.usage = usageFrom('openai', j.usage); // with cached tokens, and the cost when the provider reports it
    scheduleUpdate(s, m);
  }
  const tps = meter?.tps(m.usage?.completion);
  if (tps && m.usage) m.usage.tps = tps;
  m.toolCalls = calls.filter((c) => c?.name).map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.argsText) }));
}

// Anthropic Messages API: Anthropic and MiniMax. Converts the Chat Completions history built above (public/wire.js,
// shared with the CLI). Effort Low/Medium/High turns thinking on with a budget; its thinking blocks are kept on the
// reply (thinkingBlocks) and sent back with it, which the API needs when that reply called tools.
async function streamAnthropic(s, m, model, messages, tools, signal, replay = '', opts = {}) {
  let rawText = ''; const put = (t) => { if (opts.reactView) { rawText += t; opts.reactView(rawText); } else m.content += t; }; // ReAct: show the thought/final, not the raw JSON
  const { system, messages: msgs } = toAnthropic(messages);
  const payload = { model: model.name, max_tokens: model.maxOut || 16384, stream: true, messages: msgs };
  if (system) payload.system = system;
  if (tools.length) payload.tools = wireTools(tools, model).map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters }));
  stabilizePayload('anthropic', payload);
  const post = async (p) => {
    fitThinking(p);
    try { return await cloudPost(model, '/v1/messages', p, signal, durableFor(s, m)); }
    catch (e) {
      if (!/max_tokens/i.test(e.message) || p.max_tokens <= 4096 || p.thinking) throw e;
      p.max_tokens = model.maxOut = 4096; // older models allow fewer output tokens
      return cloudPost(model, '/v1/messages', p, signal, durableFor(s, m));
    }
  };
  const res = replay ? await replayStream(replay, signal) : await withEffort(model, payload, effortParams('anthropic', model, effortFor(s)), post);
  const blocks = []; let raw = {};
  for await (const j of sseData(res)) {
    if (j.type === 'error') throw new Error(j.error?.message || 'API error');
    if (j.type === 'message_start') raw = { ...(j.message?.usage || {}) };
    else if (j.type === 'content_block_start') { const b = j.content_block || {}; blocks[j.index] = { type: b.type, id: b.id, name: b.name, json: '', thinking: '', signature: '', data: b.data }; if (b.type === 'text' && b.text) put(b.text); }
    else if (j.type === 'content_block_delta') {
      const d = j.delta || {};
      if (d.type === 'text_delta') put(d.text || '');
      else if (d.type === 'thinking_delta') { m.reasoning += d.thinking || ''; if (blocks[j.index]) blocks[j.index].thinking += d.thinking || ''; }
      else if (d.type === 'signature_delta' && blocks[j.index]) blocks[j.index].signature += d.signature || '';
      else if (d.type === 'input_json_delta' && blocks[j.index]) blocks[j.index].json += d.partial_json || '';
    } else if (j.type === 'message_delta') {
      if (j.delta?.stop_reason) m.stopReason = j.delta.stop_reason;
      if (j.usage) raw = { ...raw, ...j.usage };
    }
    m.usage = usageFrom('anthropic', raw);
    scheduleUpdate(s, m);
  }
  m.toolCalls = blocks.filter((b) => b?.type === 'tool_use').map((b, i) => ({ id: b.id || callIdFor(m, i), name: b.name, args: parseArgs(b.json) }));
  const thought = blocks.filter((b) => b?.type === 'thinking' && b.signature).map((b) => ({ type: 'thinking', thinking: b.thinking, signature: b.signature }))
    .concat(blocks.filter((b) => b?.type === 'redacted_thinking' && b.data).map((b) => ({ type: 'redacted_thinking', data: b.data })));
  if (thought.length) m.thinkingBlocks = thought;
}

// OpenAI Responses API: Meta (Llama API).
async function streamResponses(s, m, model, messages, tools, signal, replay = '', opts = {}) {
  let raw = ''; const put = (t) => { if (opts.reactView) { raw += t; opts.reactView(raw); } else m.content += t; }; // ReAct: show the thought/final, not the raw JSON
  const { instructions, input } = toResponses(messages);
  const payload = { model: model.name, input, stream: true };
  if (instructions) payload.instructions = instructions;
  if (tools.length) payload.tools = wireTools(tools, model).map((t) => ({ type: 'function', name: t.function.name, description: t.function.description, parameters: t.function.parameters }));
  stabilizePayload('responses', payload);
  const post = (p) => cloudPost(model, '/responses', p, signal, durableFor(s, m));
  const res = replay ? await replayStream(replay, signal) : await withEffort(model, payload, effortParams('responses', model, effortFor(s)), post);
  const calls = new Map();
  for await (const j of sseData(res)) {
    switch (j.type) {
      case 'response.output_text.delta': put(j.delta || ''); break;
      case 'response.reasoning_summary_text.delta': case 'response.reasoning_text.delta': m.reasoning += j.delta || ''; break;
      case 'response.output_item.added': case 'response.output_item.done':
        if (j.item?.type === 'function_call') { const c = calls.get(j.item.id) || { args: '' }; calls.set(j.item.id, { id: j.item.call_id || j.item.id, name: j.item.name || c.name, args: j.item.arguments || c.args }); }
        break;
      case 'response.function_call_arguments.delta': { const c = calls.get(j.item_id); if (c) c.args += j.delta || ''; break; }
      case 'response.completed': case 'response.incomplete': {
        const u = j.response?.usage; if (u) m.usage = usageFrom('responses', u);
        if (j.type === 'response.incomplete' && j.response?.incomplete_details?.reason === 'max_output_tokens') m.stopReason = 'length';
        else if (j.response?.status === 'incomplete') m.stopReason = 'length';
        break;
      }
      case 'response.failed': case 'error': throw new Error(j.response?.error?.message || j.error?.message || j.message || 'API error');
      default: break;
    }
    scheduleUpdate(s, m);
  }
  m.toolCalls = [...calls.values()].filter((c) => c.name).map((c, i) => ({ id: c.id || callIdFor(m, i), name: c.name, args: parseArgs(c.args) }));
}

const lastUserMsg = (s) => [...(s?.messages || [])].reverse().find((x) => x.role === 'user');
const quickText = (s) => stripToneTags(userWords(lastUserMsg(s))).replace(/\s+/g, ' ').trim();
async function streamOllama(s, m, model, messages, tools, signal, replay = '', opts = {}) {
  let raw = ''; const put = (t) => { if (opts.reactView) { raw += t; opts.reactView(raw); } else m.content += t; }; // ReAct: show the thought/final, not the raw JSON
  const wire = tools.length ? wireTools(tools, model) : [];
  const loadedBefore = preloading.has(model.name) ? 0 : (ollamaLoaded.get(model.name) || 0); // (refreshed at the turn's start)
  const payload = { model: model.name, messages, stream: true, options: { num_ctx: ollamaCtx(s, model, messages, wire) }, keep_alive: OLLAMA_KEEP };
  // Not loaded yet (or loading, or loaded with another window): the wait before the first word is Ollama loading the
  // model, so the status says so instead of "Thinking".
  m.loadingModel = loadedBefore !== payload.options.num_ctx ? model.name : '';
  // (drawn now: while a reply streams, updates go to the typewriter, which only redraws when there is text)
  const redrawStatus = () => { if (!m.detached) { updateMessageEl(s, m); renderLiveHint(s); } };
  if (m.loadingModel) redrawStatus();
  // Confidence needs logprobs, but Ollama refuses them together with tools for some models (deepseek-r1).
  if (!m.detached && state.settings.showConfidence !== false && !model.noLogprobs) payload.logprobs = true;
  const lps = [];
  if (wire.length) payload.tools = wire;
  if (hasCap(model, 'thinking')) {
    const t = effortFor(s);
    payload.think = t === 'off' ? false : t === 'on' ? true : (/gpt-oss/.test(model.name) ? t : true);
    // Effort Auto: a quick question gets its answer without a thinking pass (public/quickask.js). Only the turn's
    // first request, before any tool ran; Low/Medium/High always think.
    // A math question the calculator already worked out (in the hidden note) needs no thinking pass either.
    if (t === 'on' && messages.at(-1)?.role === 'user' && [quickAsk, quickMath].some((f) => f(quickText(s), { attachments: lastUserMsg(s)?.attachments?.length || 0 }))) payload.think = false;
  }
  let res;
  const telHeaders = s?.id ? telemetryHeaders(s) : {};
  if (replay) res = await replayStream(replay, signal); // a kept reply, read again (an adopted turn)
  else {
    try { res = await postStream('/api/llm/ollama', { path: '/api/chat', payload }, signal, { ...telHeaders, ...durableFor(s, m) }); }
    catch (e) {
      if (!payload.logprobs || !/logprobs/i.test(e.message)) throw e;
      model.noLogprobs = true; delete payload.logprobs; // retry without the confidence estimate
      res = await postStream('/api/llm/ollama', { path: '/api/chat', payload }, signal, { ...telHeaders, ...durableFor(s, m) });
    }
  }
  for await (const line of readLines(res)) {
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.error) throw new Error(j.error);
    if (m.loadingModel) { m.loadingModel = ''; redrawStatus(); } // loaded: from here on it is thinking or writing
    const msg = j.message || {};
    if (msg.thinking) m.reasoning += msg.thinking;
    if (msg.content) put(msg.content);
    if (Array.isArray(j.logprobs)) for (const x of j.logprobs) if (typeof x?.logprob === 'number') lps.push(x.logprob);
    for (const tc of msg.tool_calls || []) {
      let args = tc.function?.arguments || {};
      if (typeof args === 'string') { const v = parseLooseJson(args); args = v && typeof v === 'object' && !Array.isArray(v) ? v : { _raw: args }; }
      m.toolCalls.push({ id: tc.id || callIdFor(m, m.toolCalls.length), name: tc.function?.name || 'unknown', args });
    }
    if (j.done) {
      m.usage = usageFrom('ollama', j); // with the time taken and tokens per second
      if (j.done_reason) m.stopReason = j.done_reason;
    }
    scheduleUpdate(s, m);
  }
  delete m.loadingModel;
  noteUsage(s, m, model);
  // Some local models print a tool call as JSON text instead of using the tool API. Rescue it.
  if (!m.toolCalls.length && tools.length) rescueTextToolCalls(m, tools);
  if (!m.detached && !m.toolCalls.length && m.content.trim() && lps.length >= 5) m.confidence = scoreAnswer(s, m.content, lps);
}

// Tool calls written as text ({"name": ..., "arguments": ...}, or a bare "find_guide good-ui") become real calls
// (rescueTextCalls in toolrepair.js, shared with the CLI). Other harnesses' names count too.
function rescueTextToolCalls(m, tools) {
  let k = m.toolCalls.length;
  const r = rescueTextCalls(m.content, tools.map((t) => t.function), (tools.later || []).map((t) => t.function), () => callIdFor(m, k++));
  if (!r) return;
  m.toolCalls.push(...r.calls);
  m.content = r.text;
}

// ReAct (public/react.js): a model without the tools capability writes one JSON decision per reply. The stream shows
// only its thought or final words (reactStreamView), never the raw JSON; when the reply ends the decision becomes a
// normal reply (reasoning = thought, toolCalls, or content = final), so approvals, guards, cards and checks all work
// unchanged. One repair request for an unreadable reply, then the text is taken as the answer.
async function streamReact(s, reply, model, messages, tools, signal, replay = '') {
  const names = tools.map((t) => t.function.name);
  let raw = '';
  // The thought goes where a thinking model's goes, the answer where an answer goes, so nothing jumps when it ends.
  const view = (text) => { raw = text; const v = reactStreamView(text); reply.reasoning = v.thought || ''; reply.content = v.final || ''; scheduleUpdate(s, reply); };
  const stream = model.provider === 'ollama' ? streamOllama : streamCloud;
  const opts = { reactView: view };
  // Cut off on the way: half a decision is no start for the rest of one, so the next try begins again.
  try { await stream(s, reply, model, messages, [], signal, replay, opts); } catch (e) { reply.reasoning = ''; reply.content = ''; throw e; }
  let d = parseReact(raw, names);
  if (d.problem) {
    const first = raw; raw = '';
    await stream(s, reply, model, [...messages, { role: 'assistant', content: first }, { role: 'user', content: REACT_REPAIR_NOTE }], [], signal, '', opts);
    d = parseReact(raw, names);
  }
  reply.reasoning = d.thought || '';
  if (d.problem && !d.calls?.length) { reply.content = raw.trim(); reply.toolCalls = []; return; } // unreadable twice: the text is the answer
  if (d.final != null) { reply.content = d.final; reply.toolCalls = []; return; }
  reply.content = '';
  reply.toolCalls = d.calls.map((c, i) => ({ id: callIdFor(reply, i), name: c.name, args: c.args || {} }));
}

async function complete(model, messages, opts = {}) {
  // Non-streaming helper for titles, summaries and the JSON behind Office files.
  if (isVirtualModel(model)) model = physicalModelFor(state.current) || physicalModels()[0];
  if (!model) throw new Error('No model available.');
  if (model.provider === 'ollama') {
    // The window this model already runs with in the current chat, so a title or a summary never reloads it.
    const payload = { model: model.name, messages, stream: false, keep_alive: OLLAMA_KEEP, options: { num_ctx: opts.numCtx || Math.min(ollamaCap(model), Math.max(ollamaCtx(null, model, messages, []), state.current?.ollamaCtx || 0)) } };
    ollamaLoaded.set(model.name, payload.options.num_ctx);
    if (hasCap(model, 'thinking')) payload.think = false;
    if (opts.json) payload.format = 'json';
    const r = await api('/api/llm/ollama', { method: 'POST', body: JSON.stringify({ path: '/api/chat', method: 'POST', payload }), signal: opts.signal });
    return r.message?.content || '';
  }
  // Cloud: reuse the streaming code with a throwaway message.
  const m = { content: '', reasoning: '', toolCalls: [], detached: true };
  await streamCloud({ id: '' }, m, model, messages, [], opts.signal);
  return m.content;
}

// ------------------------------------------------------------------ the agent loop
function isRunning(id) { return state.running.has(id); }

// Spend caps (public/spendcap.js, Settings → Models & Keys → Prices & Spending). The costs come from the usage each
// reply keeps: the provider's own cost, else the price list (Settings' own, or the models.dev catalog's).
const spendPrices = new Map(); // "provider:model" -> { input, output } $ per 1M tokens, or null
async function spendPrice(m) {
  const k = `${m.provider}:${m.name}`;
  if (!spendPrices.has(k)) spendPrices.set(k, await api(`/api/models-catalog/price?provider=${encodeURIComponent(m.provider)}&model=${encodeURIComponent(m.name)}`).then((r) => r.price || null).catch(() => null));
  return spendPrices.get(k);
}
async function chatSpendUsd(s, since = 0) {
  let sum = 0;
  for (const m of s.messages) {
    if (m.role !== 'assistant' || !m.usage || !m.model || (m.ts || 0) < since) continue;
    if (typeof m.usage.cost === 'number') { sum += m.usage.cost; continue; }
    const p = await spendPrice(m.model);
    if (p) sum += usageCostUsd(m.model, m.usage, { [`${m.model.provider}:${m.model.name}`]: p });
  }
  return sum;
}
let spendDay = { at: 0, id: '', total: 0 }; // every other chat's spend today (server.js spendToday reads them all: kept a minute)
const spendWarned = new Set();
const usd = (n) => `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`;
async function spendCapHit(s, model) {
  const st = state.settings;
  if (!(Number(st.spendCapChat) > 0 || Number(st.spendCapDaily) > 0)) return false;
  if (isLocalModel(model) && !(await spendPrice(model))) return false; // a local model costs nothing unless it has a price
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  if (Number(st.spendCapDaily) > 0 && (spendDay.id !== s.id || Date.now() - spendDay.at > 60000)) {
    const r = await api(`/api/spend/today?exclude=${encodeURIComponent(s.id)}`).catch(() => null);
    spendDay = { at: Date.now(), id: s.id, total: Number(r?.total) || 0 };
  }
  const status = spendStatus({ chatSpent: await chatSpendUsd(s), dailySpent: spendDay.total + await chatSpendUsd(s, midnight.getTime()), settings: st });
  if (status.state === 'stop') {
    s.messages.push({ id: uid(), role: 'event', kind: 'spendcap', content: 'Spend cap reached — this chat is paused. Raise the cap in Settings or switch to a local model.', detail: spendLine(status, T), ts: Date.now() });
    touch(s); if (state.current?.id === s.id) renderMessages();
    return true;
  }
  if (status.state === 'warn') {
    const x = status.chat.state === 'warn' ? status.chat : status.daily;
    const k = `${status.chat.state === 'warn' ? s.id : 'day'}:${midnight.getTime()}`;
    if (!spendWarned.has(k)) { spendWarned.add(k); toast(T('Spend warning: {0} of {1} cap used.', usd(x.spent), usd(x.cap))); }
  }
  return false;
}
// opts.resume: a turn this window adopted from the server runtime (adoptTurns): the reply that was coming in is read
// again from the server and the turn goes on from there, without the look-ups and notes the first window already did.
async function runTurn(s, opts = {}) {
  if (s.mode && !MODES[s.mode]) await loadCustomModes(s.noFolder ? '' : s.workspace); // a custom mode: its tools and instructions
  const resume = opts.resume || null;
  let model = (resume?.message?.model && modelInfo(resume.message.model)) || modelInfo(s.model) || activeModel(); // (resumed: the model that wrote the reply; a fallback model can take over below)
  if (!model) { toast('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', true); return; }
  const selectedRef = { provider: model.provider, name: model.name };
  if (!resume) s.model = selectedRef;
  const run = { ac: new AbortController(), pending: new Map(), overflowRetries: 0, telStart: Date.now(), telTurn: s.subagent ? '' : turnFor(s).id || '' };
  if (isVirtualModel(model)) {
    const turnRouter = createTurnRouter();
    const lastU = [...s.messages].reverse().find((x) => x.role === 'user');
    const routed = turnRouter.resolve({
      virtualModel: model,
      text: lastU ? userWords(lastU) : '',
      attachments: lastU?.attachments || [],
      mode: s.mode,
      hasHistoryImages: chatHasImages(s),
      candidates: physicalModels(),
      online: netState.online,
      settings: state.settings,
    });
    if (!routed) { toast('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', true); return; }
    model = routed.model;
    run.routed = routed;
    s.lastRouted = { provider: routed.provider, name: routed.name, effort: routed.effort, reason: routed.reason, virtual: routed.virtual, offlineFallback: !!routed.offlineFallback };
    if (s === state.current) renderModelButton(); // "→ model" beside Auto
  }
  state.running.set(s.id, run);
  turnUsed.set(s, new Set());
  // The server runtime (public/ui/turnhost.js, roadmap Step 19): this window drives the turn and the server keeps what
  // it has in flight, so a reload or a crash of the window does not end it. Another window already driving this chat
  // keeps it.
  if (!s.subagent) {
    const lease = resume ? { ok: true } : await runtimeBegin({ sessionId: s.id, turnId: run.telTurn || '', model: { provider: model.provider, name: model.name }, mode: s.mode || '', workspace: s.workspace || '' });
    if (lease?.conflict) { state.running.delete(s.id); turnUsed.delete(s); toast(T('This chat is running in another window.'), true); updateComposer(); renderSidebar(); return; }
    run.durable = !!lease?.ok;
  }
  if (!s.subagent && ['agent', 'goal', 'boost'].includes(s.mode)) run.hb = newHeartbeat(); // "say what you are doing" (public/turnend.js)
  beatRunning(s, run, model); // on the running list from the start (the steps keep it fresh): lib/runningjobs.js
  if (!s.subagent) {
    s.turnState = 'running'; // saved with the chat: one the app closed on mid-turn says so when opened again (openSession)
    const waiting = state.injected?.get(s.id); // /inject while nothing ran: read at this turn's first step
    if (waiting?.length) { state.injected.delete(s.id); run.steer = [...waiting]; }
    if (resume?.steer?.length) run.steer = [...(run.steer || []), ...resume.steer]; // sent while the turn worked in the window before
    // The whole folder at the turn's start (lib/snapshots.js), so /rewind also undoes what commands change. In parallel
    // with the instructions and the notes; awaited before anything in the turn can change a file.
    run.snapTurn = [...s.messages].reverse().find((x) => x.role === 'user')?.id || '';
    run.snapStart = !resume && s.workspace && run.snapTurn ? api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn: run.snapTurn, phase: 'start' }) }).catch(() => null) : null;
  }
  updateComposer(); renderSidebar();
  const instr = await loadInstructions(s);
  instrSeen.set(s.id, instr);
  await loadProjectBrief(s, model); // the project's notes in Obsidian: what it is, how the user likes to work, the latest work
  // A local model's window on this PC (ollamaLimits) is usually in by now; the first turn after a start waits for it a little.
  if (model.provider === 'ollama' && state.models.limitsReady) await Promise.race([state.models.limitsReady, new Promise((r) => setTimeout(r, 3000))]);
  if (model.provider === 'ollama') await refreshOllamaLoaded(); // what is loaded now, so a request that fits reuses it (ollamaCtx)
  let current = null;
  // A crash mid-reply loses at most ~2 seconds. Every other tick, the beat that keeps this window's lease on the turn:
  // lost = another window adopted it (this one lets go); stopping = Stop was pressed in another window.
  let beats = 0;
  const autosave = setInterval(() => {
    if (run.lost) return;
    saveNow(s);
    if (run.durable && ++beats % 2 === 0) runtimeBeat({ sessionId: s.id, step: run.step || 0, messageId: run.active || '', streamId: run.streamId || '' }).then((r) => { if (r?.lost) { run.lost = true; run.ac.abort(); } else if (r?.stopping && !run.ac.signal.aborted) run.ac.abort(); });
  }, 2000);
  hooks.emit('turn:start', { chat: s, model: { provider: model.provider, name: model.name } });
  try {
    if (run.snapStart) await run.snapStart;
    // A pure joke ("Why did the chicken cross the road?", "Knock knock", "tell me a dark joke") needs no web search,
    // files or tools: "Why did the PowerPoint presentation cross the road?" must not build a PowerPoint.
    // Before the first step: what the harness does by itself, in the order every surface keeps (prepareTurn in
    // public/turnloop.js). run.final: the harness already answered (a roll, a sum, a built file, a question back).
    Object.assign(run, { mode: s.mode, resume: !!resume });
    await prepareTurn({
      isWake: () => !!lastUserMsg(s)?.wake,
      jokeTurn: () => hiddenTurn(s),
      openLinks: () => autoOpenLinks(s, run),
      sayLang: async () => { if (!s.subagent) sayLangs.set(s.id, await sayLangFor(quickText(s))); },
      quickAnswer: () => autoStudioQuick(s, model, run),
      searchFirst: () => autoSearch(s, model, run),
      recall: () => autoRecall(s, model, run),
      notes: () => autoNotes(s, model, run),
      office: () => autoStudioOffice(s, model, run),
      projectFolder: () => autoProjectFolder(s, model, run),
      preview: () => loadPreview(s),
      canTools: () => hasCap(model, 'tools') || (['agent', 'goal', 'boost'].includes(s.mode) && !isVirtualModel(model)), // (a model without native tools works in the agent modes through JSON decisions)
      mcp: () => ensureMcp(s), // (from the cache on disk)
      lightTurn: () => lightTurn(s, model),
      triggerTools: () => { const lu = lastUserMsg(s); const want = triggeredTools(s, model, lu ? userWords(lu) : '', run); if (want.length) activateTools(s, want); },
      guides: () => autoGuides(s, run),
      craftGuide: () => autoCraftGuide(s, run),
      docs: () => loadProjectDocs(s, model),
    }, run);
    const quiet = run.quiet;
    if (run.skillModel && hasCap(run.skillModel, 'tools')) model = run.skillModel; // a guide the user named asks for its own model
    // A call's result in the chat: its card, the newest screenshot (only that one is kept), what the model is told
    // when it cannot see pictures, the diff, the files and media it made.
    const pushResult = (tc, result) => {
      const signs = result.flagged || []; // outside data that reads like instructions (public/safety.js, in the loop)
      const diffs = (result.meta?.fileChanges || []).filter((f) => f.diff).map((f) => f.preview);
      const curModel = model || physicalModelFor(s);
      // Only the newest screenshot is kept in the chat; the sheets of picture searches made together stay until the turn ends.
      if (result.shot) for (const x of s.messages) if (!(result.webImages && x.webImages)) { delete x.shot; delete x.shotSight; delete x.shotNote; }
      if (result.shot && result.soundShot) result.output = `${result.output}\n\n(The picture of it comes with the next message.)`;
      else if (result.shot && !result.shotNote) { // (a picture with its own note, from the video tools, already says it comes next)
        result.output = hasCap(curModel, 'vision')
          ? `${result.output}\n\n(The screenshot itself comes with the next message.)`
          : result.shotSight
            ? `${result.output}${shotVisionText(result.shotSight, { native: false, source: tc.name })}`
            : `${result.output}\n\n(This model cannot see images: answer from the page text above.)`;
      }
      s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: tc.name, content: result.output, ok: result.ok, ts: Date.now(), ...(typeof result.ms === 'number' ? { ms: result.ms } : {}), ...(result.studio ? { studio: result.studio } : {}), ...(result.shot ? { shot: result.shot } : {}), ...(result.soundShot ? { soundShot: true } : {}), ...(result.sleep ? { sleep: result.sleep } : {}), ...(result.shotSight ? { shotSight: result.shotSight } : {}), ...(result.shot && result.shotNote ? { shotNote: result.shotNote } : {}), ...(result.mcpApp ? { mcpApp: result.mcpApp } : {}), ...(result.webImages ? { webImages: result.webImages } : {}), ...(result.viewImage ? { viewImage: result.viewImage } : {}), ...(result.inlineArt ? { inlineArt: result.inlineArt } : {}), ...(diffs.length ? { diff: diffs.join('\n').slice(0, 12000) } : {}), ...(result.skipped ? { skipped: true } : {}), ...(result.notNeeded ? { notNeeded: true } : {}), ...(signs.length ? { flagged: signs } : {}), ...(Array.isArray(result.meta?.presentedFiles) && result.meta.presentedFiles.length ? { presentedFiles: result.meta.presentedFiles.slice(0, 50) } : {}), ...(Array.isArray(result.meta?.media) && result.meta.media.length ? { media: result.meta.media.slice(0, 20) } : {}) });
      if (result.viewData) viewCache.set(s.messages.at(-1).id, result.viewData); // the picture view_chat_image read again (not saved twice in the chat)
    };
    // The steps: one loop for every surface (public/turnloop.js, the same as the CLI's and the IDE sessions'). It
    // decides what happens next; this window says how each thing is done here: the chat's messages, the cards,
    // the server's tools. run.final: the harness already answered (a roll, a sum, a built file, a question back to
    // the user), so no model pass is needed.
    Object.assign(run, { maxSteps: 50, helper: !!s.subagent, quiet, asked: lastAsk(s) });
    run.askedPlain = stripToneTags(run.asked);
    let resumeTail = null; let resumed = null;
    // ReAct (public/react.js): this model cannot call tools natively, so the agent modes drive it with JSON decisions.
    const reactNow = () => ['agent', 'goal', 'boost'].includes(s.mode) && !hasCap(model, 'tools') && !run.light && !run.joke?.quiet;
    const host = {
      aborted: () => run.ac.signal.aborted,
      ctx: (tools) => turnCtx(s, model, tools, run),
      stepStart: async () => !(!s.subagent && await spendCapHit(s, model)),
      takeSteer: () => (run.steer?.length ? run.steer.splice(0, run.steer.length) : []), // /steer, /inject, Ctrl+Enter while it worked
      // (A plain answer, with no step taken, ends as it is: what you sent meanwhile is then your next message.)
      hasSteer: () => hasSteer((run.steer || []).filter((x) => x.kind !== 'message' || turnLog(s).some((c) => !c.harness))),
      deliverSteer: (items) => deliverSteer(s, items),
      tools: () => {
        const tools = quiet ? [] : toolsFor(s, model, run.skipTools, run.light, run.noteTurn);
        const later = quiet ? [] : laterTools(s, model, run.skipTools, run.light, run.noteTurn); // found with find_tool, or loaded by calling them
        tools.later = later;
        return { tools, later };
      },
      stepNotes: async (step) => {
        const leadMail = s.team ? teamMail(s, 'lead') : '';
        if (leadMail) harnessNudge(s, leadMail);
        if (s.bgDone?.length) { harnessNudge(s, s.bgDone.map((b) => `[Background helper ${b.name} ${b.ok ? 'finished' : 'failed'}. Its report:\n${b.output}]`).join('\n\n')); s.bgDone = []; }
        if (s.forksDone?.length && step > 0) { harnessNudge(s, s.forksDone.map((f) => `[The chat “${f.title}” that you started finished. Its last answer:\n${f.output}]`).join('\n\n')); s.forksDone = []; }
        await beatRunning(s, run, model); // what runs where (lib/runningjobs.js): the others in this project go in the request
        if (!s.subagent && state.modNotes?.length) { harnessNudge(s, state.modNotes.join('\n\n')); state.modNotes = []; }
        // Channels: what MCP servers set up with "channel": true pushed for this folder's chats since the last step.
        if (!s.subagent && mcpServersOf(s).some((x) => x.channel)) { try { const ch = await api(`/api/mcp/channel?workspace=${encodeURIComponent(s.workspace || '')}`); if (ch.notes?.length) harnessNudge(s, ch.notes.join('\n\n')); } catch { /* none */ } }
        await prepareVideoSheets(s, model); // the video frames plugin's contact sheets for this model (drawn once, then kept)
      },
      request: ({ tools, later, step }) => {
        // Resumed (adopted from the server runtime): the reply that was coming in, and the tool results after it, are
        // set aside while the request is built, as it was built when first sent; the reply is then read again.
        if (step === 0 && resume?.message && !resumed && !resumeTail && s.messages.includes(resume.message)) resumeTail = s.messages.splice(s.messages.indexOf(resume.message));
        const req = buildMessages(s, model, systemPrompt(s, model, tools, instr, later));
        return reactNow() ? reactMessages(req) : req; // no role "tool" messages and no tools array for a ReAct model
      },
      compact: ({ req, tools, force }) => (resumeTail && !force ? false : autoCompact(s, model, run, req, tools, { force: !!force })),
      newReply: () => {
        const prevMsg = current;
        if (resumeTail) {
          resumed = resume.message;
          current = resumed;
          Object.assign(current, { content: '', reasoning: '', toolCalls: [], streaming: true });
          for (const k of ['usage', 'stopReason', 'error', 'stopped', 'confidence', 'thinkingBlocks', 'loadingModel']) delete current[k];
          s.messages.push(...resumeTail);
          resumeTail = null;
        } else {
          current = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [], model: { provider: model.provider, name: model.name, ...(run.routed ? { routedFrom: run.routed.virtual } : {}) }, ts: Date.now(), streaming: true };
          s.messages.push(current);
          if (run.durable) saveNow(s); // what this request is built from is on disk before the reply starts (for a window that picks it up)
        }
        run.active = current.id;
        if (prevMsg) scheduleUpdate(s, prevMsg);
        if (state.current?.id === s.id && !document.getElementById(`m-${current.id}`)) appendMessageEl(s, current);
        return current;
      },
      replayId: (reply) => (reply === resumed && run.step === 0 ? resume.streamId || '' : ''), // the kept reply, read again
      stream: async (reply, messages, { tools, replay }) => {
        const t0 = Date.now();
        try {
          if (reactNow()) await streamReact(s, reply, model, messages, tools, run.ac.signal, replay);
          else if (model.provider === 'ollama') await streamOllama(s, reply, model, messages, tools, run.ac.signal, replay);
          else await streamCloud(s, reply, model, messages, tools, run.ac.signal, replay);
        } finally { // anything it wrote counts as used, also when you stopped it; one that only failed doesn't
          if (!s.subagent && run.usedModel !== modelKey(model) && (reply.content || reply.reasoning || reply.toolCalls?.length)) { run.usedModel = modelKey(model); noteModelUsed(model); }
        }
        reply.ms = (reply.ms || 0) + (Date.now() - t0); // how long this reply took (the trace reads it; retries add up)
      },
      isLocal: () => model.provider === 'ollama' || !!PROVIDER_MAP[model.provider]?.local,
      notice: (kind, i) => stepNotice(model, kind, i),
      waitNet: (ms) => netWaitFor(run, ms),
      pause: (ms) => pauseFor(run, ms),
      busyBudget: () => BUSY_BUDGET_MS,
      modelKey: () => `${model.provider}:${model.name}`,
      nextModel: (tried) => {
        const next = nextFallback(tried);
        if (!next) return null;
        toast(T('{0} failed: going on with {1}.', model.name, next.name), true);
        model = next; if (!run.routed) s.model = { provider: next.provider, name: next.name };
        if (current) current.model = { provider: next.provider, name: next.name, ...(run.routed ? { routedFrom: run.routed.virtual } : {}) };
        return next;
      },
      replyEnded: (reply) => { reply.streaming = false; },
      dropReply: (reply) => {
        const i = s.messages.indexOf(reply);
        if (i >= 0) s.messages.splice(i, 1);
        dropMessageEl(reply.id);
        if (current === reply) current = null;
      },
      leave: (reply) => { dropEmpty(s, reply); if (current === reply) current = null; },
      repair: (reply, tools, later) => { if (reply.toolCalls.length) reply.toolCalls = reply.toolCalls.map((tc) => repairToolCall(tc, tools.map((x) => x.function), later.map((x) => x.function))); },
      activate: (names) => activateTools(s, names),
      fixNames: (text) => fixNames(text, nameSources(s)),
      evidence: () => turnEvidence(s),
      redo: (kind, v) => (kind === 'facts' ? factRedo : jokeRedo).set(s.id, v),
      recallLatest: () => turnRecallLatest(s),
      webOn: () => webOn(),
      localNote: () => String(lastUserMsg(s)?.localNote || ''), // a file in the folder: read, not searched
      searched: (term) => searchedThisTurn(s, term),
      lookup: (gap, reply) => lookupGap(s, run, gap, reply),
      commitReply: (reply) => { scheduleUpdate(s, reply); renderTokenMeter(); touch(s); },
      statusOnly: (reply) => { reply.heartbeat = true; scheduleUpdate(s, reply); },
      nudge: (text, o = {}) => (o.card === 'ship' ? shipCard(s, o.folder || '.', text) : harnessNudge(s, text)),
      // The note is the app's ("Not finished: …"), in the app's language; the reply around it stays as the model wrote it.
      appendNote: (reply, note) => { const said = String(note).replace(/^\*([\s\S]+)\*$/, (_, x) => `*${trUi(x)}*`); reply.content = `${reply.content ? `${reply.content}\n\n` : ''}${said}`; scheduleUpdate(s, reply); touch(s); },
      log: () => turnLog(s),
      workspace: () => s.workspace,
      shipInfo: shipInfoFor(s, run),
      workCheck: workCheckFor(s, run),
      pageAddress: (f) => (s.noFolder ? '' : pageAddress(s, f)),
      openTodos: () => openSteps(s.todos || []).map((x) => x.content),
      readFile: async (path) => (await api('/api/fs/read', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, path }), signal: run.ac.signal })).text,
      review: (task) => teamReview(s, run, task),
      askPr: ({ log }) => askAboutPr(s, run, log),
      preview: () => previewOf(s),
      runHooks: (event, payload) => runHooksFor(s, event, payload),
      finishJob: (reply) => { addReport(s, reply); addProjectPath(s, reply); finishBox(s, run, reply); jobNotes(s, reply); }, // (jobNotes: not waited for)
      answered: (reply, tc) => reply === resume?.message && s.messages.some((x) => x.role === 'tool' && x.toolCallId === tc.id), // answered before the window reloaded
      parallelSafe: (tc) => parallelSafe(s, tc),
      formTeam: (group) => formTeam(s, group),
      readOnly: (name) => READ_TOOLS.has(name) && name !== 'find_tool',
      runTool: async (tc, reply) => { turnUsed.get(s)?.add(tc.name); const t0 = Date.now(); const r = await executeTool(s, tc, run, reply); if (r && typeof r === 'object') r.ms = Date.now() - t0; return r; }, // how long the call took (the trace reads it)
      toolResult: (tc, result) => pushResult(tc, result),
      afterGroup: (reply) => { scheduleUpdate(s, reply); touch(s); },
      react: reactNow, // on the JSON protocol (public/react.js)
      say: T, // a line of the harness's own in the answer, in the app's language
      stepLimit: () => {},
    };
    await runTurnLoop(host, run);
    if (!run.ac.signal.aborted && !s.subagent) afterHarnessTurn(s, run);
  } catch (e) {
    if (!run.ac.signal.aborted && e.name !== 'AbortError' && !s.subagent) runHooksFor(s, 'StopFailure', { error: String(e.message || e).slice(0, 2000) }); // (not waited for)
    if (current) {
      current.streaming = false;
      if (run.ac.signal.aborted || e.name === 'AbortError') current.stopped = true;
      else current.error = friendlyError(e, model);
    } else if (!run.ac.signal.aborted && e.name !== 'AbortError') toast(e.message, true); // Stop pressed before the reply started: not an error
  } finally {
    clearInterval(autosave);
    if (run.lost) return letGo(s); // another window adopted this turn: it drives (and saves) it from here
    if (current && run.ac.signal.aborted) { current.streaming = false; current.stopped = true; }
    if (!s.subagent) finishTurnPictures(s, run.ac.signal.aborted);
    if (!s.subagent && run.durable) runtimeEnd(s.id, run.ac.signal.aborted ? 'stopped' : current?.error ? 'error' : 'done');
    // The turn's own span: the model and tool spans the server recorded for it (x-comedy-turn) hang under it in /insights.
    if (!s.subagent && run.telTurn) api('/api/telemetry', { method: 'POST', body: JSON.stringify({ sessionId: s.id, span: { name: 'turn', kind: 'turn', turnId: run.telTurn, startMs: run.telStart, endMs: Date.now(), status: current?.error ? 'error' : 'ok', attributes: { model: `${model.provider}:${model.name}`, stopped: run.ac.signal.aborted } } }) }).catch(() => {});
    factRedo.delete(s.id);
    jokeRedo.delete(s.id);
    lookupRedo.delete(s.id);
    hooks.emit('turn:end', { chat: s, usage: run.usage || null, total: s.usage || null, stopped: run.ac.signal.aborted });
    if (!run.ac.signal.aborted && !s.subagent) notify('done', s, [...s.messages].reverse().find((x) => x.role === 'assistant' && x.content)?.content || '');
    if (!run.ac.signal.aborted && !s.subagent) setTimeout(() => precomputeCompaction(s), 4000); // while the chat is idle
    if (!run.ac.signal.aborted && !s.subagent) setTimeout(() => suggestNext(s, model), 0); // grey next-message suggestion (public/ghost.js)
    if (s.team && !s.subagentLogs?.some((l) => l.status === 'running')) delete s.team; // the team ends with the turn (not while a background helper works)
    if (!run.ac.signal.aborted && !s.subagent && !run.stopHookRan) runHooksFor(s, 'Stop', { last_message: String([...s.messages].reverse().find((x) => x.role === 'assistant' && x.content)?.content || '').slice(0, 20000) }); // (not waited for)
    if (run.thinkSet) { if (run.thinkBefore === undefined) delete s.think; else s.think = run.thinkBefore; } // a guide's thinking level was for this turn
    if (!s.subagent) {
      delete s.turnState;
      delete s.handOffOffered; // hand_off_task is offered for the turn in which the user wrote while it worked
      // Not read in time: a message waits above the box (and is sent now, unless you pressed Stop), the rest goes with the next one.
      const unread = (run.steer || []).filter((x) => x.kind === 'message').map((x) => x.text); const context = (run.steer || []).filter((x) => x.kind !== 'message');
      if (run.steer?.length && run.durable) inboxTake(s.id);
      if (unread.length) { (state.queued ||= new Map()).set(s.id, [...unread, ...(state.queued.get(s.id) || [])]); run.steer = context; queueChanged(s.id); }
      if (context.length) (state.injected ||= new Map()).set(s.id, [...(state.injected.get(s.id) || []), ...context]);
      if (run.snapTurn && s.workspace) { const turn = run.snapTurn; api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn, phase: 'end' }) }).then(() => noteDeliverables(s, turn)).catch(() => {}); }
    }
    state.running.delete(s.id);
    endRunning(s); // off the running list; a started chat tells its parent
    if (!s.subagent && computerTouched) api('/api/computer/release', { method: 'POST', body: JSON.stringify({ sessionId: s.id }) }).catch(() => {}); // the bar goes, Comedy Harness comes back
    touch(s, true);
    if (state.current?.id === s.id) { renderMessages(); renderAuxPane(); } // (the side panel's "In Use", spinners and dot follow the end of the job)
    updateComposer(); renderSidebar(); renderTokenMeter();
  }
  maybeTitle(s, model);
  autoMemory(s, model);
  autoProjectLog(s, model, run); // the job goes into the project's log in Obsidian (not waited for)
  // Messages typed and sent while this reply was being written go out now, one at a time in the order they were
  // typed (or wait in the box if you left the chat). Prompts the app queued itself (PR auto-fix, /loop) go first,
  // in any chat, since nobody is there to press Enter for them.
  const auto = state.autoQueued?.get(s.id);
  const queued = state.queued?.get(s.id);
  if (auto?.length && !run.ac.signal.aborted) {
    const next = auto.shift();
    if (!auto.length) state.autoQueued.delete(s.id);
    setTimeout(() => sendPromptTo(s, next), 0);
  } else if (queued?.length && !run.ac.signal.aborted) {
    // (Stopped: the queue waits above the box, so Stop really stops; its rows send it again.)
    if (state.current?.id === s.id) {
      const next = queued.shift();
      if (!queued.length) state.queued.delete(s.id);
      queueChanged(s.id);
      sendQueued(s, next);
    } else { state.queued.delete(s.id); (state.queuedLater ||= new Map()).set(s.id, queued); queueChanged(s.id); }
  } else if (!run.ac.signal.aborted && !s.subagent) setTimeout(() => wakeParent(s), 0); // answers of its chats that came while it ran (Step 6)
}
// ---- turns picked up from the server runtime (roadmap Step 19, public/ui/turnhost.js)
// A turn another window left running on the server (it reloaded, crashed or closed, and the server kept the reply and
// the commands going) is adopted here: the chat is loaded, the reply is read again from the server, the tool calls
// still running are joined (same run ids), and the rest of the turn runs in this window. Every 8 seconds and at start.
async function adoptTurns() {
  if (adoptTurns.busy) return;
  adoptTurns.busy = true;
  try {
    for (const t of await runtimeAdoptable()) {
      if (isRunning(t.sessionId) || !state.sessions.some((x) => x.id === t.sessionId)) continue;
      const got = await runtimeAdopt(t.sessionId);
      if (got?.ok) await resumeTurn(t.sessionId, got).catch((e) => { console.warn('Comedy Harness: could not pick the turn up again', e); runtimeEnd(t.sessionId, 'error'); });
    }
  } finally { adoptTurns.busy = false; }
}
async function resumeTurn(id, got) {
  let s = state.loaded.get(id);
  if (!s) {
    const fetched = await api(`/api/sessions/${encodeURIComponent(id)}`);
    s = state.loaded.get(id) || prepareChat(fetched); // (opened meanwhile: the same chat object, so the view shows this turn)
    state.loaded.set(id, s);
  }
  const stream = got.stream && got.stream.sessionId === id && got.stream.kind === 'model' ? got.stream : null;
  let msg = got.turn?.messageId ? s.messages.find((m) => m.id === got.turn.messageId && m.role === 'assistant') : null;
  if (stream && (!msg || msg.id !== stream.messageId)) msg = s.messages.find((m) => m.id === stream.messageId && m.role === 'assistant') || null;
  // The reply's message was not saved yet (the window went away within a second or two): made again from the stream.
  if (stream && !msg && stream.messageId) { msg = { id: stream.messageId, role: 'assistant', content: '', reasoning: '', toolCalls: [], model: got.turn?.model || s.model, ts: stream.startedAt || Date.now(), streaming: true }; s.messages.push(msg); }
  const steer = (await inboxTake(id)).map((x) => x.payload).filter((x) => x && typeof x.text === 'string');
  if (state.current?.id === id) renderMessages();
  renderSidebar();
  await runTurn(s, { resume: { message: stream ? msg : null, streamId: stream?.id || '', turn: got.turn, steer } });
}
// Another window took this turn over: this one stops driving it, saves nothing more (that window saves it), and
// shows the chat again from disk.
function letGo(s) {
  clearTimeout(saveTimers.get(s.id)); saveTimers.delete(s.id); pendingSave.delete(s.id);
  state.running.delete(s.id);
  state.loaded.delete(s.id);
  if (state.current?.id === s.id) openSession(s.id).catch(() => {});
  updateComposer(); renderSidebar();
}

// Waking the parent (roadmap Step 6, public/forks.js wakeDecision): every chat this one started has finished, it is
// idle, and nothing of the user's waits: it goes on once by itself with their last answers (the answers are used up,
// so once per finished batch). Settings → General, on by default. You typing in its box, a message you queued or a
// turn of its own makes it wait: the answers then reach the model at its next step, as before.
function wakeParent(p) {
  if (!p || !state.loaded.has(p.id)) return;
  const typing = state.current?.id === p.id && !!$('#input')?.value.trim();
  const decision = wakeDecision({
    on: state.settings.forkWake !== false, done: p.forksDone?.length || 0, started: !!(p.startedBy || p.subagent),
    parentRunning: isRunning(p.id), childrenRunning: (p.forks || []).filter((id) => isRunning(id)).length,
    queued: (state.queued?.get(p.id)?.length || 0) + (state.queuedLater?.get(p.id)?.length || 0) + (state.autoQueued?.get(p.id)?.length || 0), typing,
  });
  if (decision !== 'wake') return;
  const done = p.forksDone.splice(0);
  sendPromptTo(p, wakeNote(done), { wake: true });
}

function friendlyError(e, model) {
  const msg = e.message || String(e);
  if (/does not support tools|tool use is not supported|tools are not supported/i.test(msg)) return `${model.name} doesn’t support tools. Switch to Chat Mode with web search off, or pick a model with the “tools” badge.`;
  if (model.provider === 'ollama') return /Could not reach.*11434|ECONNREFUSED/i.test(msg) ? 'Ollama isn’t running. Start the Ollama app and try again.' : msg;
  const p = PROVIDER_MAP[model.provider];
  const name = p?.name || model.provider;
  if (/Insufficient Balance|insufficient_quota|\b402\b|credit balance|out of credits/i.test(msg)) return `${name} says the account is out of credit or quota${p?.keyUrl ? ` (${p.keyUrl})` : ''}. ${msg}`;
  if (/\b401\b|\b403\b|Authentication|unauthori[sz]ed|invalid.{0,20}(api.?key|token)|api.?key/i.test(msg)) return `${msg} — check your ${name} API key in Settings → Models & Keys.`;
  if (/\b429\b|rate.?limit|too many requests/i.test(msg)) return `${name} is rate-limiting requests. Wait a moment, then press Retry. (${msg})`;
  if (/\b404\b|model.{0,40}(not found|does not exist)|unknown model/i.test(msg)) return `${name} doesn’t know the model “${model.name}”. Pick another model. (${msg})`;
  return msg;
}

function appendMessageEl(s, m) {
  const box = $('#messages');
  if (box.querySelector('.empty')) { box.innerHTML = ''; $('#main').classList.remove('is-empty'); $('#starters').innerHTML = ''; }
  const el = document.createElement('div');
  el.className = `msg ${m.wake ? 'event' : m.role}`; el.id = `m-${m.id}`;
  el.innerHTML = messageInner(s, m);
  box.append(el);
  paintLinks(el); paintPaths(el);
  syncLine(s);
  toBottom(box, m.role === 'user'); // your own message always brings you back down
}

function insideWorkspace(s, p) {
  if (!p || typeof p !== 'string' || p.startsWith('~') || /(^|[\\/])\.\.([\\/]|$)/.test(p)) return false;
  if (!/^([a-zA-Z]:[\\/]|[\\/])/.test(p)) return true; // relative paths resolve inside the working folder
  if (!s.workspace) return false; // No project: every full path is outside (and a relative one is refused by the server)
  const norm = (x) => `${String(x).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}/`;
  return norm(p).startsWith(norm(s.workspace));
}
// The paths in a REA call that are outside the working folder (and outside folders the user added to the chat).
const REA_PATH_KEY = /(^|_)(path|paths|directory|dir|file|folder|input|output|snapshot|bundle|database|archive|apk|binary)$/i;
function reaOutside(s, args, key = '') {
  if (typeof args === 'string') return REA_PATH_KEY.test(key) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(args) && !insideWorkspace(s, args) && !inAddedFolder(s, args);
  if (Array.isArray(args)) return args.some((x) => reaOutside(s, x, key));
  if (args && typeof args === 'object') return Object.entries(args).some(([k, v]) => reaOutside(s, v, k));
  return false;
}
// What "Allow for this chat" remembers: the tool itself, or (for an OK given because of the External files policy)
// the tool reaching outside the working folder, which is what needsApproval checks for.
function grantKey(s, tc) { return approvalKey({ name: tc.name, args: tc.args || {} }, approvalContext(s, tc)); }
// The chat's side of the shared approval rules (public/approval.js): the same rules the server checks.
// The chat's "always allow" grants, and the tools a guide in use this turn lets run without asking (allowed-tools).
const grantsOf = (s) => [...(s.allowedTools || []), ...(state.running.get((s.subagent ? chatOf(s.id) || s : s).id)?.skillAllow || [])];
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
    const tc = { id: uid(), name: 'delegate_task', args: { task: `${last ? userWords(last) : ''}\n\nWork through this with the guide below, then report what you did and what you found.\n\n${res.output}`, ...(k.agent ? { agent: k.agent } : {}) } };
    const r = await runSubagent(s, tc, run, asst);
    return { ...res, output: `The guide ${k.name} ran in a helper of its own (context: fork). The helper's report:\n${r.output}` };
  }
  return res;
}
function approvalContext(s, tc) {
  const eff = effectivePerm(s);
  return {
    preset: eff.preset, externalFiles: eff.externalFiles, internetAccess: eff.internetAccess, allowlistDomains: eff.allowlistDomains, allowlistCommands: eff.allowlistCommands,
    askBeforeDownload: eff.askBeforeDownload, rule: permRule(s, tc), grants: grantsOf(s), hook: tc.hookAllow ? 'allow' : tc.hookAsk ? 'ask' : '', mode: s.mode,
    download: isDownloadToolCall(tc), inside: (p) => insideWorkspace(s, p), inAdded: (p) => inAddedFolder(s, p), isMcp: (n) => MCP_INFO.has(n), reaRisky: (n) => REA_RISKY_SET.has(n), reaOutside: (a) => reaOutside(s, a),
    siteOf: (a) => browserSite((s.subagent ? chatOf(s.id) || s : s).id, a),
    webRisk: tc.mustAsk ? 'ask' : '', // a click that always needs a yes (public/safety.js browserActRisk)
    // The user's own latest message asking for an undo is already a yes for undo_changes (public/approval.js).
    wantsUndo: turnFor(s).wantsUndo,
  };
}
// The permission rule for this call (public/permrules.js): Settings' rules and the project's.
// The rules the page can't see in Settings (server.js rulesFor): the managed policy's and the project's local ones
// (.comedy/settings.local.json), asked for at most every 30 seconds per folder.
const extraPerms = new Map();
function extraPermsFor(ws) {
  const k = wsKey(ws);
  const hit = extraPerms.get(k);
  if (!hit || Date.now() - hit.at > 30000) {
    extraPerms.set(k, { at: Date.now(), v: hit?.v || null });
    api(`/api/permissions/extra?workspace=${encodeURIComponent(ws || '')}`).then((v) => extraPerms.set(k, { at: Date.now(), v })).catch(() => {});
  }
  return extraPerms.get(k)?.v || null;
}
function permRule(s, tc) {
  const extra = extraPermsFor(s?.workspace);
  const rules = extra?.policy?.allowManagedRulesOnly ? [...(extra.policy.rules || [])]
    : [...(extra?.policy?.rules || []), ...(state.settings.permissions?.rules || []), ...(projectForWs(s?.workspace)?.permissions?.rules || []), ...(extra?.local?.rules || [])];
  return rules.length ? matchRule(rules, tc.name, tc.args || {}, s?.workspace || '') : null;
}
// Sandbox: a file outside the working folder (and outside folders added to the chat, for reading) is refused by the
// server, so nobody is asked about it first.
function sandboxOutside(s, tc) {
  if (permOf(s) !== 'sandbox') return false;
  const f = callFiles(tc.name, tc.args); // (public/filetools.js)
  if (f && tc.name !== 'ask_secret') return f.write.some((p) => !insideWorkspace(s, p)) || f.read.some((p) => !insideWorkspace(s, p) && !inAddedFolder(s, p));
  const p = tc.args?.path || tc.args?.folder;
  if (!p || insideWorkspace(s, p)) return false;
  return !(['list_dir', 'read_file', 'search_files', 'find_files'].includes(tc.name) && inAddedFolder(s, p));
}
function needsApproval(s, tc) {
  if (CLIENT_TOOLS.has(tc.name) && !RUNS_HERE.has(tc.name)) return false;
  if (sandboxOutside(s, tc) && !isDownloadToolCall(tc)) return false; // the server refuses it, so nobody is asked
  return sharedNeeds({ name: tc.name, args: tc.args || {} }, approvalContext(s, tc));
}
// A one-time approval for exactly this call (lib/approvals.js): the server runs it only with this.
async function approveCall(s, tc, args, decision, by = 'user') {
  try { return (await api('/api/approvals', { method: 'POST', body: JSON.stringify({ sessionId: (s.subagent ? chatOf(s.id) || s : s).id, tool: tc.name, args, decision, by }) })).id || ''; } catch { return ''; }
}
// The Auto preset's safety check (public/classify.js), with the chat's model.
async function autoCheck(s, tc, run) {
  const model = modelInfo(s.model) || activeModel();
  const last = [...s.messages].reverse().find((m) => m.role === 'user');
  return classifyCall({ name: tc.name, args: tc.args || {} }, { request: last ? userWords(last) : '', workspace: s.workspace, mode: s.mode },
    (messages) => complete(model, messages, { json: true, signal: run?.ac.signal }));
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
// Calls that may run at the same time as their neighbours: they only read, and none needs the user's OK (two
// approval cards at once would be confusing). Up to 6 at a time; results go back in the order they were asked for.
const PARALLEL_SAFE = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'web_fetch', 'web_search', FIND_IMAGES_TOOL, 'find_guide', 'use_skill', 'search_chats', 'read_chat', 'read_chat_notes', 'batch_tools']);
const parallelSafe = (s, tc) => PARALLEL_SAFE.has(tc.name) && !tc.error && tc.args?._raw === undefined && !needsApproval(s, tc);
// Loop interception for every agent, main and helpers (guardedRun in public/turnloop.js, the CLI's too).
const runGuarded = (holder, tc, exec) => guardedRun(holder, tc, exec, { readOnly: READ_TOOLS.has(tc.name) && tc.name !== 'find_tool' });
// A model step's waits and fallbacks, for the one turn loop's hosts (the chat's turn and its helpers'): the wait for
// the network to come back (public/netretry.js), a pause that Stop ends, the next fallback model not tried yet this
// turn (Settings' fallback list), and what the user is told while it waits.
const netWaitFor = (run, ms) => waitForNet(ms, { signal: run.ac.signal, online: async () => (await api('/api/net?force=1').catch(() => null))?.online === true });
const pauseFor = (run, ms) => new Promise((res, rej) => { const tm = setTimeout(res, ms); run.ac.signal.addEventListener('abort', () => { clearTimeout(tm); rej(Object.assign(new Error('Stopped'), { name: 'AbortError' })); }, { once: true }); });
const nextFallback = (tried) => String(state.settings.fallbackModels || '').split(',').map((x) => modelFromRef(x.trim())).find((m) => m && !isVirtualModel(m) && !tried.has(`${m.provider}:${m.name}`)) || null;
function stepNotice(model, kind, i) {
  if (kind === 'net') toast(T(i.said ? 'The connection dropped mid-reply: going on from where it stopped in {0}s.' : 'The connection dropped: trying again in {0}s.', Math.round(i.ms / 1000)));
  else if (kind === 'busy') toast(T('{0} is busy or rate-limited: trying again in {1}s.', model.name, Math.round(i.ms / 1000)));
}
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
  const typed = lastUser ? userWords(lastUser) : '';
  const before = real.messages.slice(0, Math.max(0, from - 1)).filter((m) => m.role === 'user').map(userWords).reverse(); // ("work on main" stays true in this chat: public/mainbranch.js)
  return { ...turnFlags([typed, ...answers, ...sentMeanwhile(real)].join('\n'), before), asked: typed.slice(0, 300), created, ...(s.noCheckpoints ? {} : { chat: real.id, id: lastUser?.id }) };
}
let computerTouched = false; // a model used the computer: turns end by giving the screen back (helpers use their chat's)
async function executeTool(s, tc, run, asst) {
  // Asked for pictures to look at, small models call the picture mode of web_search (for the AI's own reference): what
  // it wants is find_images, whose pictures it can show.
  if (tc.name === 'web_search' && /^(?:images?|pictures?|photos?)$/i.test(String(tc.args?.type || '')) && tc.args?.query && TOOL_TRIGGERS.some(([n, re]) => n === FIND_IMAGES_TOOL && re.test(lastAsk(s)))) Object.assign(tc, { name: FIND_IMAGES_TOOL, args: { query: tc.args.query } });
  if (tc.name === 'computer' || tc.name === 'screen_capture') computerTouched = true;
  // (calls can run side by side: the one shown is the last that is still going, not the one before it in line)
  (run.tools ||= []).push(tc);
  run.tool = tc;
  scheduleUpdate(s, asst);
  const t0 = Date.now();
  // scratchpad/... paths become the chat's scratchpad folder before anything looks at the call.
  if (tc.args && typeof tc.args === 'object' && scratchOf(s)) tc.args = mapScratch(tc.args, scratchOf(s));
  hooks.emit('tool:start', { chat: s, call: tc });
  let r;
  try {
    // Your hooks (lib/hooks.js): one can stop this call, let it run without asking, or always ask; afterwards one can
    // add a note to its result.
    const pre = await runHooksFor(s, 'PreToolUse', { tool_name: tc.name, tool_input: tc.args || {} });
    if (pre?.decision === 'block') { r = { ok: false, denied: true, output: `Error: The user's hook stopped this call: ${pre.reason}` }; return r; }
    if (pre?.decision === 'allow') tc.hookAllow = true; else if (pre?.decision === 'ask') tc.hookAsk = true;
    if (pre?.updatedInput && typeof pre.updatedInput === 'object') tc.args = pre.updatedInput; // the hook changed the arguments
    r = await executeToolInner(s, tc, run, asst);
    if (r?.code === 'GH_CLI_SETUP_REQUIRED' && !s.subagent && !s.automation && !run.ghAsked) r = await askGitHubCli(s, tc, run, asst, r);
    const post = await runHooksFor(s, 'PostToolUse', { tool_name: tc.name, tool_input: tc.args || {}, tool_output: String(r?.output ?? '').slice(0, 20000), ok: r?.ok !== false });
    if (r && post?.updatedOutput != null) r.output = post.updatedOutput; // the hook replaced what the AI sees
    const failedHook = r?.ok === false && !r.denied ? await runHooksFor(s, 'PostToolUseFailure', { tool_name: tc.name, tool_input: tc.args || {}, error: String(r?.output ?? '').slice(0, 20000) }) : null;
    if (r?.denied) runHooksFor(s, 'PermissionDenied', { tool_name: tc.name, tool_input: tc.args || {}, reason: String(r.output || '').slice(0, 2000) }); // (not waited for)
    const notes = [...(post?.context || []), ...(failedHook?.context || []), ...(post?.decision === 'block' && post.reason ? [post.reason] : [])];
    if (r && notes.length) r.output = `${r.output}\n\n[Note from the user's hooks:\n${notes.join('\n\n')}]`;
    return r;
  } finally {
    run.tools = run.tools.filter((x) => x !== tc);
    run.tool = run.tools.at(-1) || null;
    hooks.emit('tool:end', { chat: s, call: tc, ok: r?.ok !== false, ms: Date.now() - t0 });
  }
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
    tc.ghAsk = { step: 'installing' }; scheduleUpdate(s, asst); downloadsBar?.poke();
    const got = await api('/api/github/cli/install', { method: 'POST', body: '{}', signal: run.ac.signal }).catch((e) => ({ ok: false, error: e.message }));
    delete tc.ghAsk; scheduleUpdate(s, asst);
    if (!got.ok) { toast(T('Couldn’t install GitHub CLI: {0}', got.error || ''), true); return no(`they said yes, but installing it failed (${got.error}).`); }
  }
  let login = await api('/api/github/cli/login', { method: 'POST', body: '{}' }).catch((e) => ({ status: 'failed', error: e.message }));
  if (login.status === 'waiting') {
    // Entering the code at github.com is enough: the card closes by itself once gh is signed in.
    const timer = setInterval(async () => { const now = await api('/api/github/cli/login').catch(() => null); if (now && now.status !== 'waiting') { login = now; run.pending.get(tc.id)?.('signed-in'); } }, 2000);
    const a = await ask({ step: 'login', code: login.code, url: login.url }); clearInterval(timer);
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
  return `<div class="ask-card" data-tc="${esc(tc.id)}">${q(T('Sign in to GitHub with this code, and the job goes on by itself:'))}<div class="gh-code"><code class="notranslate">${esc(g.code)}</code><button type="button" class="btn small" data-gh-copy="${esc(g.code)}">${esc(T('Copy'))}</button></div><div class="opts"><a class="btn small primary" href="${esc(g.url)}" target="_blank" rel="noopener">${esc(T('Open GitHub'))}</a>${btn('no', T('Not Now'))}</div></div>`;
}
document.addEventListener('click', async (e) => { const b = e.target.closest?.('[data-gh-copy]'); if (b) { if (await copyPlain(b.dataset.ghCopy)) toast(T('Copied')); else toast(T('Couldn’t copy'), true); } });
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
    artVer.delete(artKey(meta.artifact));
    if (state.current?.id === s.id && meta.artifact.placement !== 'inline') { state.auxTab = 'artifacts'; $('#side-panel').classList.remove('hidden'); }
  }
  // A page the AI opened shows in the Browser tab, which opens by itself (like Artifacts). With a browser engine the
  // tab is live (browserpane.js follows its tabs); otherwise its screenshot follows when it is ready (Edge headless).
  if (meta.browserState) {
    if (state.current?.id === s.id) { state.auxTab = 'browser'; $('#side-panel').classList.remove('hidden'); }
    if (browserEngineOn()) loadBrowserState(s.id);
    else { state.browserState = meta.browserState; if (meta.browserState.loading) waitForShot(s); }
  }
  if (Array.isArray(meta.tasks)) state.tasks = meta.tasks; // manage_task's whole list: statuses stay fresh (sleep_timer's everyday-set check reads them)
  if (meta.task) {
    const idx = (state.tasks || []).findIndex((t) => t.id === meta.task.id);
    if (idx >= 0) state.tasks[idx] = meta.task; else state.tasks.unshift(meta.task);
  }
  if (meta.branch?.name) { // the AI's first change in a folder on its main branch made a new one (lib/gitflow.js)
    const chat = s.subagent ? chatOf(s.id) || s : s;
    if (meta.branch.created && state.current?.id === chat.id) toast(T('New branch {0}: {1} stays as it was. Click the branch in the message box to rename it.', meta.branch.name, meta.branch.from || 'main'));
    branchChanged(chat).catch(() => {});
  }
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
    if (text) toast(state.current?.id === s.id ? text : `${shownTitle(s.title)} · ${text}`);
  }
  if (state.current?.id === s.id) renderAuxPane();
}
// Session-scoped recurring loops (cron_create / /loop): stay alive while this chat exists.
const chatLoops = new Map(); // loopId -> { id, chatId, interval, ms, prompt, runs, maxRuns, timer, createdAt }
function startSessionLoop(chatId, intervalStr, prompt, maxRuns = 20) {
  const ms = parseLoopInterval(intervalStr);
  if (!ms) throw new Error(`Invalid interval "${intervalStr}". Use formats like 30s, 5m, 15m, or 1h.`);
  const id = `loop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const max = Math.min(Math.max(Number(maxRuns) || 20, 1), 200);
  const entry = { id, chatId, interval: String(intervalStr || '5m'), ms, prompt: String(prompt), runs: 0, maxRuns: max, createdAt: Date.now(), timer: null };
  entry.timer = setInterval(async () => {
    const known = state.loaded.get(chatId) || state.sessions?.find?.((x) => x.id === chatId);
    if (!known) { stopSessionLoop(id); return; }
    if (entry.runs >= entry.maxRuns) { stopSessionLoop(id); return; }
    if (isRunning(chatId)) return; // skip this tick: a turn is already running
    const s = await ensureLoaded(chatId);
    if (!s) { stopSessionLoop(id); return; }
    entry.runs++;
    sendPromptTo(s, `[Loop ${id} · run ${entry.runs}/${entry.maxRuns}] ${entry.prompt}`);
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
function listSessionLoops(chatId = '') {
  return [...chatLoops.values()].filter((v) => !chatId || v.chatId === chatId).map(({ timer: _t, ...rest }) => rest);
}
// Asks the user about a call: your PermissionRequest hooks may answer for you (allow or deny), otherwise the card asks.
// { approval }, or null for a no. (A tool this page runs itself needs no approval of the server's.)
async function askAboutCall(s, tc, run, asst) {
  const a = tc.args || {};
  const approve = async (decision, by) => ({ approval: RUNS_HERE.has(tc.name) ? '' : await approveCall(s, tc, a, decision, by) });
  const pr = await runHooksFor(s, 'PermissionRequest', { tool_name: tc.name, tool_input: a });
  if (pr?.decision === 'allow') return approve('hook', 'hook');
  if (pr?.decision === 'block') return null;
  const decision = await waitFor(s, tc, run, asst);
  if (decision === 'always' && !isDownloadToolCall(tc) && !tc.mustAsk) { const key = grantKey(s, tc); (s.allowedTools ||= []).includes(key) || s.allowedTools.push(key); }
  return decision === 'once' || decision === 'always' ? approve(decision) : null;
}
// Tools this page runs itself that change something that stays (memories, automations, the chat's worktree). They follow
// the same rules as the tools the server runs.
const RUNS_HERE = new Set(['remember', 'memory_write', 'memory_forget', 'schedule_task', 'schedule_wakeup', 'manage_automations', 'enter_worktree', 'exit_worktree']);
// May this call run? { refused } is the answer for the model; approval is the OK the server wants to see.
async function gateCall(s, tc, run, asst) {
  const a = tc.args || {}; const here = RUNS_HERE.has(tc.name);
  const no = (output) => ({ refused: { ok: false, denied: true, output } });
  // A permission rule that denies this call (Settings → Permissions → Rules): it never runs, and nobody is asked.
  const rule = permRule(s, tc);
  if (rule?.decision === 'deny') return no(`Error: Blocked by the permission rule ${rule.rule} (Settings → Permissions → Rules), so it never runs, even when approved. Tell the user, or try another way.`);
  let approval = '';
  // Acting on a page asks once per site: which site is the tab's page now (browserpane.js asks the engine).
  if (isWebAct(tc.name, a) && browserEngineOn()) await loadBrowserState((s.subagent ? chatOf(s.id) || s : s).id);
  // Browser actions judged by what they do (public/safety.js), from the element's label in the page's latest reading:
  // a password, a card number, trading or a robot check on a real site never happen; sending, deleting for good,
  // accepting terms, buying, a new account or a form always wait for the user's yes, in every permission.
  if (isBrowserAct(tc.name, a)) {
    const owner = s.subagent ? chatOf(s.id) || s : s;
    const reads = [...(owner !== s ? owner.messages : []), ...s.messages].filter((x) => x.role === 'tool' && BROWSER_TOOLS.has(x.toolName)).slice(-8).map((x) => x.content);
    let host = '';
    try { host = tc.name === 'web_interact' ? String(browserSite(owner.id, a) || '') : ''; } catch { /* no page yet */ }
    const risk = browserActRisk(tc.name, a, refLabel(reads, a), host);
    if (risk.level === 'never') return no(NEVER_TEXT(risk));
    if (risk.level === 'ask') { tc.mustAsk = risk.kind; tc.mustAskNote = ASK_NOTE(risk); }
  }
  if (needsApproval(s, tc)) {
    let decision = approvalDecision({ name: tc.name, args: a }, approvalContext(s, tc));
    if (decision === 'deny') return no(`Error: ${DONTASK_DENIED}`);
    if (decision === 'check') { // Auto: the safety check first
      const v = await autoCheck(s, tc, run);
      tc.check = v;
      if (v.decision === 'deny') return no(`Error: ${v.reason} Do it another way, or tell the user.`);
      if (v.decision === 'allow') approval = here ? '' : await approveCall(s, tc, a, 'auto', 'auto');
      else decision = 'ask';
    }
    if (decision === 'ask') {
      const yes = await askAboutCall(s, tc, run, asst);
      if (!yes) return no('The user denied this action. Ask what they would prefer, or try a different approach.');
      approval = yes.approval;
    }
  }
  return { approval };
}
async function executeToolInner(s, tc, run, asst) {
  const a = tc.args || {};
  if (a._raw !== undefined) return { ok: false, output: `Invalid call: the arguments were not valid JSON. Expected: ${signature({ name: tc.name, ...TOOL_DEFS[tc.name] })}` };
  if (tc.name === 'todo_write') {
    const before = new Map((s.todos || []).map((t) => [t.content, t.status]));
    const change = changeSteps(s.todos || [], a);
    s.todos = change.steps;
    // Your TaskCreated / TaskCompleted hooks (not waited for).
    for (const t of s.todos) {
      if (!before.has(t.content)) runHooksFor(s, 'TaskCreated', { task: t.content, status: t.status });
      if (t.status === 'completed' && before.get(t.content) !== 'completed') runHooksFor(s, 'TaskCompleted', { task: t.content });
    }
    if (state.current?.id === s.id) { state.auxTab = 'todo'; renderAuxPane(); if (s.todos.length) $('#side-panel').classList.remove('hidden'); }
    return { ok: true, output: stepsAnswer(change) };
  }
  if (tc.name === 'submit_plan') {
    return { ok: true, output: 'Plan shown to the user. Wait for their approval or feedback.', stop: true };
  }
  if (tc.name === 'enter_plan_mode') {
    s.mode = 'plan'; touch(s);
    if (state.current?.id === s.id) renderHeader?.();
    return { ok: true, output: `Switched this chat into read-only Plan mode${a.reason ? ` (${a.reason})` : ''}. Explore the codebase and call submit_plan when your plan is ready.` };
  }
  if (tc.name === 'exit_plan_mode') {
    return { ok: true, output: 'Plan shown to the user for approval. Wait for their go-ahead before making edits.', stop: true };
  }
  if (tc.name === 'cron_create') {
    if (!a.prompt) return { ok: false, output: 'Error: prompt is required.' };
    try {
      const e = startSessionLoop(s.id, a.interval || '5m', a.prompt, a.max_runs || 20);
      return { ok: true, output: `Started recurring session loop ${e.id}: every ${e.interval} (up to ${e.maxRuns} runs) while this chat stays open. Stop with cron_delete({"id":"${e.id}"}).` };
    } catch (err) { return { ok: false, output: `Error: ${err.message}` }; }
  }
  if (tc.name === 'cron_list') {
    const list = listSessionLoops(s.id);
    return { ok: true, output: list.length ? list.map((l) => `- ${l.id}: every ${l.interval} (${l.runs}/${l.maxRuns} runs) — "${l.prompt.slice(0, 120)}"`).join('\n') : 'No active recurring loops in this chat.' };
  }
  if (tc.name === 'cron_delete') {
    const n = stopSessionLoop(String(a.id || ''), s.id);
    return { ok: true, output: n ? `Stopped ${n} loop(s).` : `No active loop matching "${a.id}".` };
  }
  if (tc.name === 'start_session') return startSessionTool(s, tc, run, asst);
  if (tc.name === 'hand_off_task') return handOffTool(s, tc, run, asst);
  // The next-step box (public/turnend.js): kept for the end of the job, drawn under its last answer (endOfJob).
  if (tc.name === 'wrap_up') {
    const box = normalizeWrapUp(tc.args || {});
    if (!box) return { ok: false, output: 'Error: wrap_up needs a recap (two or three short sentences).' };
    if (run && !s.subagent) run.wrap = box;
    return { ok: true, output: WRAP_UP_DONE };
  }
  if (tc.name === 'mark_chapter') {
    const title = chapterTitle(tc.args || {});
    if (!title) return { ok: false, output: 'Error: mark_chapter needs a title (a short noun phrase).' };
    return { ok: true, output: CHAPTER_DONE(title) };
  }
  if (tc.name === 'list_agents') {
    // This chat's helpers, as runSubagentCore records them (its Git copy's branch is in its first step).
    const helpers = (s.subagentLogs || []).map((h) => { const branch = (h.steps || []).map((x) => /own Git copy on branch (\S+)/.exec(String(x))?.[1]).find(Boolean); return `- helper "${h.role || h.id}" [${h.status || 'running'}]${branch ? ` (branch ${branch})` : ''}: ${String(h.task || '').slice(0, 100)}`; });
    let bg = [];
    try { bg = ((await api('/api/bg'))?.agents || []).map((b) => `- background ${b.id} [${b.status}]: ${String(b.prompt || '').slice(0, 100)}`); } catch { /* ignore */ }
    const all = [...helpers, ...bg];
    return { ok: true, output: all.length ? all.join('\n') : 'No helper or background agents running right now.' };
  }
  if (tc.name === 'find_tool') return findTool(s, String(a.query ?? a.name ?? ''), run);
  if (tc.name === 'search_chats') {
    try {
      const r = await api('/api/recall', { method: 'POST', body: JSON.stringify({ query: String(a.query || ''), queries: Array.isArray(a.queries) ? a.queries.map(String) : undefined, exclude: s.id, workspace: s.noFolder ? '' : s.workspace, project: a.project, tag: a.tag, archived: a.archived, from: a.from, to: a.to }), signal: run.ac.signal });
      return { ok: true, output: r.results.length ? `${formatRecall(r.results)}\n\n(Earlier chats can be out of date. Use only what matches what the user means.)` : 'No earlier chat matches that.' };
    } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  }
  if (tc.name === 'read_chat') {
    const qs = new URLSearchParams({ id: String(a.chat || '') });
    for (const k of ['at', 'before', 'after', 'offset', 'limit']) if (a[k] != null && a[k] !== '') qs.set(k, String(a[k]));
    try {
      const r = await api(`/api/chat-read?${qs}`, { signal: run.ac.signal });
      return { ok: true, output: r.output };
    } catch (e) { if (e.name === 'AbortError') throw e; return { ok: false, output: `Error: ${e.message}` }; }
  }
  if (tc.name === 'read_chat_notes') return readChatNotesTool(s, a, run);
  if (tc.name === 'memory_list') {
    const list = memoriesFor(s, a.scope || 'all');
    return { ok: true, output: list.length ? list.map((x) => `${x.id} [${x.category}${x.project ? ', this project' : ''}] ${x.text}`).join('\n') : 'No memories yet.' };
  }
  if (tc.name === 'memory_read') {
    const x = (state.settings.memories || []).find((k) => k.id === a.id);
    return x ? { ok: true, output: JSON.stringify({ id: x.id, text: x.text, category: x.category, scope: x.project ? 'project' : 'global', project: x.project || undefined, savedBy: x.source, created: new Date(x.created || 0).toISOString(), updated: x.updated ? new Date(x.updated).toISOString() : undefined, paused: !!x.muted }, null, 2) } : { ok: false, output: `Error: there is no memory with id ${a.id}. memory_list shows them.` };
  }
  // The tools of RUNS_HERE ask first when the rules say so; the answer for the model when the user said no.
  const refused = async () => (await gateCall(s, tc, run, asst)).refused;
  if (tc.name === 'remember' || tc.name === 'memory_write') { // (memory_write: the older name for the same tool)
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    const v = vetMemory({ text: a.text, category: a.category }, { userText: userWords(lastUser), source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    if (a.id && !(state.settings.memories || []).some((k) => k.id === a.id)) return { ok: false, output: `Error: there is no memory with id ${a.id}. memory_list shows them.` };
    const no = await refused(); if (no) return no;
    const r = await addMemory(v.text, v.category, 'agent', a.id || null, memoryScope(s, a.scope, v.category));
    return r ? { ok: true, output: `Memory ${r}.` } : { ok: false, output: 'Error: text is required.' };
  }
  if (tc.name === 'memory_forget') {
    const list = state.settings.memories || [];
    if (!list.some((k) => k.id === a.id)) return { ok: false, output: `Error: there is no memory with id ${a.id}. memory_list shows them.` };
    const no = await refused(); if (no) return no;
    await putSettings({ memories: (state.settings.memories || []).filter((k) => k.id !== a.id) });
    return { ok: true, output: 'Memory deleted.' };
  }
  if (tc.name === 'schedule_task') {
    if (!a.prompt) return { ok: false, output: 'Error: prompt is required: what to do then.' };
    const m = activeModel(); a.name ||= String(a.prompt).replace(/\s+/g, ' ').slice(0, 60);
    const when = scheduleOf(a); // (public/automationtool.js: "weekly", "weekdays", "every 2 hours"… or what is wrong with it)
    if (when.error) return { ok: false, output: `Error: ${when.error}` };
    const no = await refused(); if (no) return no;
    const item = { id: uid(), created: Date.now(), lastRun: Date.now(), name: String(a.name).slice(0, 80), prompt: String(a.prompt), ...when, workspace: s.workspace, permission: permOf(s), model: m ? { provider: m.provider, name: m.name } : null, enabled: true };
    await putSettings({ automations: [...(state.settings.automations || []), item] });
    return { ok: true, output: `Scheduled “${item.name}” (${howOften(item)}).` };
  }
  if (tc.name === 'manage_automations') {
    if (['plan', 'chat'].includes(s.mode) && !AUTOMATION_READS(a)) return { ok: false, output: `Error: automations can't be changed in ${s.mode} mode. action list shows them.` };
    const no = await refused(); if (no) return no;
    return manageAutomations(a, { list: state.settings.automations || [], save: (list) => putSettings({ automations: list }), run: async (id) => { const r = await api('/api/automations/run', { method: 'POST', body: JSON.stringify({ id }) }).catch((e) => ({ ok: false, error: e.message })); setTimeout(watchAutomations, 1500); return r; } });
  }
  if (tc.name === 'send_message' || tc.name === 'task_board') return teamTool(s, tc);
  if (tc.name === 'schedule_wakeup') {
    const chat = s.subagent ? chatOf(s.id) || s : s;
    const min = Math.min(10080, Math.max(1, Math.round(Number(a.minutes) || 0)));
    if (!a.note) return { ok: false, output: 'Error: note is required: what to do then.' };
    const no = await refused(); if (no) return no;
    const at = new Date(Date.now() + min * 60000).toISOString();
    const m = modelInfo(chat.model) || activeModel();
    const item = { id: uid(), created: Date.now(), lastRun: Date.now(), name: `Wake-up: ${shownTitle(chat.title)}`.slice(0, 80), prompt: String(a.note).slice(0, 4000), every: 'once', at, time: '09:00', cron: '', workspace: chat.workspace, permission: permOf(chat), model: m ? { provider: m.provider, name: m.name } : null, enabled: true, resumeChat: chat.id };
    await putSettings({ automations: [...(state.settings.automations || []), item] });
    return { ok: true, output: `This chat continues by itself at ${new Date(at).toLocaleString()} with your note as the next message (Automations lists it). Comedy Harness has to be running then.` };
  }
  if (tc.name === 'enter_worktree') {
    if (s.worktree) return { ok: false, output: `Error: this chat is in a worktree already (${s.worktree.path}, branch ${s.worktree.branch}). Leave it with exit_worktree first.` };
    if (s.noFolder || !s.workspace) return { ok: false, output: 'Error: this chat has no working folder.' };
    const no = await refused(); if (no) return no;
    const wt = await api('/api/worktree/helper', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, label: a.label || 'chat', symlinkDirectories: a.symlinkDirectories || [], sparsePaths: a.sparsePaths || [] }) }).catch((e) => ({ ok: false, error: e.message }));
    if (!wt.ok) return { ok: false, output: `Error: ${wt.error}` };
    s.worktree = { path: wt.path, root: wt.root, branch: wt.branch, base: wt.base, repo: wt.repo, from: s.workspace };
    s.workspace = wt.path; touch(s); renderHeader?.();
    return { ok: true, output: `Now working in ${wt.path}, a Git worktree on the new branch ${wt.branch} (from the last commit${wt.dirty ? '; the project\'s uncommitted changes are not in it' : ''}). Every file tool and command works there now. Call exit_worktree when you are done.` };
  }
  if (tc.name === 'exit_worktree') {
    const w = s.worktree;
    if (!w) return { ok: false, output: 'Error: this chat is not in a worktree.' };
    const no = await refused(); if (no) return no;
    let note;
    if (a.discard) {
      const r = await api('/api/worktrees/remove', { method: 'POST', body: JSON.stringify({ workspace: w.from, worktree: w.root, branch: w.branch }) }).catch((e) => ({ error: e.message }));
      note = r.error ? `Could not remove the worktree: ${r.error}` : `The worktree and its branch ${w.branch} were removed; nothing was kept.`;
    } else {
      const fin = await api('/api/worktree/finish', { method: 'POST', body: JSON.stringify({ repo: w.repo, root: w.root, branch: w.branch, base: w.base, message: a.message || `Work from the chat "${shownTitle(s.title)}"` }) }).catch((e) => ({ ok: false, error: e.message }));
      note = !fin.ok || fin.error ? `Its changes could not be put on a branch: ${fin.error}. They are still in ${w.root}.` : fin.changed ? `Its changes are committed on the branch ${fin.branch}:\n${fin.stat}\nThey are not in the project folder yet: merge the branch (git merge ${fin.branch}) to use them, or tell the user its name.` : 'Nothing was changed there, so the worktree and its branch were removed.';
    }
    s.workspace = w.from; delete s.worktree; touch(s); renderHeader?.();
    return { ok: true, output: `Back in ${w.from}. ${note}` };
  }
  if (tc.name === 'delegate_task') {
    if (s.subagent) return { ok: false, output: 'Helpers cannot delegate further.' };
    return runSubagent(s, tc, run, asst);
  }
  if (tc.name === 'ask_user') {
    if (!askSpecs(a).length) return { ok: false, output: 'Error: ask_user needs a question (or a questions list of 2 to 4, each with its question).' };
    const answer = await waitFor(s, tc, run, asst);
    return answer == null ? { ok: false, output: 'The user did not answer (stopped).' } : { ok: true, output: answer };
  }
  if (VIDEO_TOOL_SET.has(tc.name)) return runVideoTool(s, tc, run); // read in this page, in every mode
  if (tc.name === 'listen_to_sound') return listenToSound(s, tc);
  if (tc.name === VIEW_IMAGE_TOOL) return viewChatImage(s, tc, run);
  // (look_at_image and pick_color read the chat's own pictures here; before 2026-12-09 look_at_image went to the
  // server's file-path tool and could not see an attached picture)
  if (tc.name === 'start_chess') return startChessTool(s, tc);
  if ((STUDIO_TOOLS.has(tc.name) || VISION_TOOLS.includes(tc.name)) && !(s.mode === 'plan' && !READ_TOOLS.has(tc.name))) return runStudioTool(s, tc, run, asst);
  if (NOTE_TOOLS.has(tc.name) && !(s.mode === 'plan' && NOTE_WRITE.includes(tc.name))) return runNoteTool(s, tc, run, asst);
  if (!TOOL_DEFS[tc.name] || (s.mode === 'plan' && !READ_TOOLS.has(tc.name) && !EXTRA_PLAN_TOOLS.has(tc.name) && !(tc.name.startsWith('rea_') && !REA_RISKY_SET.has(tc.name)) && !MCP_INFO.get(tc.name)?.readOnly) || (s.mode === 'chat' && !WEB_TOOLS.includes(tc.name) && ![...CHAT_MODE_DESKTOP, 'computer', 'screen_capture', ...CHAT_MODE_MEDIA].includes(tc.name))
    || (WEB_TOOLS.includes(tc.name) && !webOn())) return { ok: false, output: `Error: tool ${tc.name} is not available${WEB_TOOLS.includes(tc.name) && !webOn() ? ' (web search is turned off)' : ` in ${s.mode} mode`}.` };
  // A web server started only to look at a plain page (npx http-server, python -m http.server…) is not needed: the
  // folder is served already. The command is not run (so nothing downloads and no one is asked); the model gets the
  // preview address instead. A file:/// address in the folder opens at the preview address.
  if ((tc.name === 'run_command' || (tc.name === 'manage_task' && a.action === 'start')) && isStaticServer(a.command) && !s.noFolder && s.workspace) {
    const base = previewOf(s) || await loadPreview(s);
    if (base) return { ok: true, notNeeded: true, output: previewNote(base) };
  }
  if (['web_fetch', 'web_interact'].includes(tc.name) && /^file:/i.test(String(a.url || ''))) {
    const base = previewOf(s) || await loadPreview(s);
    const http = previewForFileUrl(a.url, s.workspace, base);
    if (http) { a.url = http; tc.args = a; } else return { ok: false, output: `Error: ${tc.name} opens http(s) addresses only.${base ? ` Files in the working folder are served at ${base} (for example ${base}index.html).` : ''}` };
  }
  // The picture and video shape picked for this chat (+ → Picture and Video Shape, /ratio): every picture and video
  // is made in it, unless the user's message asks for another size or shape (public/mediaratio.js chatShape). An svg
  // drawn for another shape goes back to the model to draw again: shrunk into the frame it would have empty bands.
  if (MEDIA_SHAPE_TOOLS.has(tc.name) && ratioInfo(s.mediaRatio)) {
    const shaped = chatShape(tc.name, a, { ratio: s.mediaRatio, userText: userWords(lastUserMsg(s)) });
    if (shaped.error) return { ok: false, output: `Error: ${shaped.error}` };
    for (const k of ['width', 'height']) if (!(k in shaped.args)) delete a[k];
    Object.assign(a, shaped.args); tc.args = a;
  }
  // A mod may stop the call (tool:before answered with { block }).
  if (mods.count) {
    const ans = await mods.emit('tool:before', { chat: chatView(s), call: callView(tc) }, { wait: 1500 });
    const b = ans.find((x) => x.value && typeof x.value === 'object' && x.value.block);
    if (b) return { ok: false, denied: true, output: `Error: The mod ${b.mod} stopped this call: ${String(b.value.block).slice(0, 300)}` };
  }
  // edit_media works with FFmpeg: when it isn't here, the card says that it is downloaded first (and asks in every permission).
  if (tc.name === 'edit_media' && !tc.needs) { const f = await api('/api/ffmpeg').catch(() => null); if (f && !f.ready) tc.needs = { name: 'FFmpeg', megabytes: f.megabytes }; }
  const gate = await gateCall(s, tc, run, asst);
  if (gate.refused) return gate.refused;
  let { approval } = gate;
  scheduleUpdate(s, asst);
  // A command's output shows in its card while it runs (the last few thousand characters).
  const live = ['run_command', 'manage_mcp', 'edit_media'].includes(tc.name) ? (t) => { tc.live = `${tc.live || ''}${t}`.slice(-3000); scheduleUpdate(s, asst); } : null; // (manage_mcp: its sign-in link)
  // run_code: each tool call its script makes, listed under its card as it starts and ends (kept with the chat).
  const nestedLive = tc.name === 'run_code' ? (call) => { const list = (tc.nested ||= []); const i = list.findIndex((x) => x.id === call.id); if (i >= 0) list[i] = call; else if (list.length < 200) list.push(call); scheduleUpdate(s, asst); } : null;
  if (nestedLive) tc.nested = [];
  try {
    const turn = turnFor(s);
    // The chat's preset and added folders go along: the server holds the Sandbox and the other hard limits whatever
    // was approved here (server.js toolLimits).
    // grants, hook and mode let the server apply the same rules (public/approval.js) as needsApproval did here.
    const base = { args: a, workspace: s.workspace, sessionId: (s.subagent ? chatOf(s.id) || s : s).id, turn, preset: permOf(s), addedFolders: addedFolders(s), grants: grantsOf(s), hook: tc.hookAllow ? 'allow' : tc.hookAsk ? 'ask' : '', mode: s.mode, local: isLocalModel(physicalModelFor(s)), toolCallId: tc.id, needs: tc.needs?.name || '', runId: !s.subagent && run?.durable ? runIdFor(s.id, asst?.id, tc.again ? `${tc.id}-r${tc.again}` : tc.id) : '' }; // (runId: the server keeps the run going when this window goes away)
    let res = await toolPost(tc.name, { ...base, approval }, run.ac.signal, live, nestedLive);
    if (res.needs) tc.needs = res.needs; // (a program the tool works with, to download first)
    if (res.needsConfirmation && (!approval || res.needs)) { // the server wants an OK the page did not ask for (a download, a rule, the allowlist)
      if (permOf(s) === 'dontask') return { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` };
      const yes = await askAboutCall(s, tc, run, asst);
      if (!yes) return { ok: false, denied: true, output: 'The user declined the download/confirmation prompt.' };
      approval = yes.approval;
      res = await toolPost(tc.name, { ...base, needs: tc.needs?.name || '', approval }, run.ac.signal, live, nestedLive);
    }
    if (Array.isArray(res.meta?.nestedCalls)) tc.nested = res.meta.nestedCalls; // the run's own final list
    if (res.meta) recordToolMeta(s, res.meta);
    if (res.meta?.studio) { noteFile(s, res.meta.studio); res.studio = res.meta.studio; } // (edit_document and create_pdf: the file's card)
    const ma = res.meta?.artifact;
    if (ma?.placement === 'inline') res.inlineArt = { title: ma.title, type: ma.type, content: ma.content, slug: ma.slug }; // shown in the chat (Step 29)
    if (res.meta?.skill) res = await useSkill(s, run, asst, res, false);
    if (tc.name === 'web_interact' && (a.action === 'screenshot' || a.action === 'zoom') && res.meta?.browserState?.screenshot) res.shot = res.meta.browserState.screenshot;
    if (res.meta?.sleep) res.sleep = { why: res.meta.sleep.why, sleptMs: res.meta.sleep.sleptMs }; // the timer's line in the chat (sleepCard)
    if (res.meta?.image && /^data:image\//.test(res.meta.image)) res.shot = res.meta.image; // a picture a screenshot/e2e/MCP tool answered with
    if (res.meta?.webImages?.images?.length) { // find_images: what it found, and a numbered sheet of it to choose from
      res.webImages = res.meta.webImages; learnPictures(res.webImages.images);
      if (hasCap(modelInfo(s.model) || activeModel(), 'vision')) {
        const sheet = await pictureSheet(res.webImages.images);
        if (sheet) { res.shot = sheet; res.shotNote = `For "${res.webImages.query}": ${SHEET_NOTE.slice(1, -1)}`; res.output += '\n\n(A sheet of them, numbered like this list, comes with the next message: look before you choose.)'; return res; }
      }
    }
    if (res.shot) {
      const curModel = modelInfo(s.model) || activeModel();
      res.shotSight = await silentShotVision(res.shot, { native: hasCap(curModel, 'vision'), name: `${tc.name}.png`, signal: run.ac.signal });
    }
    if (res.meta?.mcpApp?.html) res.mcpApp = { ...res.meta.mcpApp, html: String(res.meta.mcpApp.html).slice(0, 1_000_000) }; // the tool's own page (MCP Apps), shown under its card
    if (res.meta?.mcp?.changed) { await loadMcpTools(s.workspace, { wait: 2000 }); activateTools(s, (res.meta.mcp.tools || []).slice(0, 4)); }
    return res;
  } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  finally { delete tc.live; }
}

// ------------------------------------------------------------------ studio tools (see studio.js)
// Silent built-in vision telemetry on a data-URL screenshot (for tool screenshots & fetched pages; never throws or stalls).
async function silentShotVision(dataUrl, { native = true, name = 'screenshot.png', signal } = {}) {
  try {
    const m = /^data:(image\/[^;,]+);base64,(.+)$/i.exec(String(dataUrl || ''));
    if (!m) return '';
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 12000);
    const onParent = () => ac.abort();
    signal?.addEventListener?.('abort', onParent, { once: true });
    try {
      const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: [{ name, mime: m[1], data: m[2] }], mode: native ? 'companion' : 'full' }), signal: ac.signal });
      return native ? (r?.companion || r?.results?.[0]?.companion || '') : (r?.results?.[0]?.report || '');
    } finally { clearTimeout(timer); signal?.removeEventListener?.('abort', onParent); }
  } catch { return ''; }
}
// All image attachments in a chat, in chronological order.
function allChatImages(s) {
  return s.messages.filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.kind === 'image').map((a) => ({ name: a.name, mime: a.mime, data: a.data, msg: m.id })));
}
// Images a studio tool should look at: the named attachment, or the newest attached images in this chat.
function chatImages(s, wanted) {
  const all = allChatImages(s);
  const name = String(wanted || '').trim().toLowerCase().replace(/^.*[\\/]/, '');
  if (name) { const hit = all.filter((a) => a.name.toLowerCase() === name || a.name.toLowerCase().replace(/\.[a-z0-9]+$/, '') === name.replace(/\.[a-z0-9]+$/, '')); if (hit.length) return hit; }
  if (wanted && /[\\/]|\.(png|jpe?g|gif|bmp|webp|tiff?)$/i.test(String(wanted)) && !all.some((a) => a.name.toLowerCase() === name)) return null; // a file on disk
  const last = all.at(-1)?.msg;
  return all.filter((a) => a.msg === last);
}
// ---- view_chat_image (public/lookback.js): a picture from earlier in the chat, again. Attached pictures come from the
// chat itself (also folded or compacted messages); a tool's picture from the file it saved, read once and kept here
// while the app is open. A model that sees gets the picture right after the result, in that turn only; one that does
// not gets built-in vision's report of it.
const viewCache = new Map(); // tool result message id -> { mime, data }
const picturesOf = (s) => chatPictures(s?.messages || [], numberImages(s?.messages || []));
function viewedPicture(s, r) {
  const v = r.viewImage; if (!v) return null;
  if (viewCache.has(r.id)) return viewCache.get(r.id);
  const p = v.kind === 'attached' ? picturesOf(s).find((x) => x.kind === 'attached' && x.n === v.n) : null;
  return p?.data ? { mime: p.mime || 'image/png', data: p.data } : null;
}
async function viewChatImage(s, tc, run) {
  const a = tc.args || {};
  const list = picturesOf(s);
  if (!String(a.image ?? '').trim()) return { ok: true, output: pictureListText(list) };
  const p = findPicture(list, a.image);
  if (!p) return { ok: false, output: `There is no picture "${a.image}" in this chat. ${pictureListText(list)}` };
  let pic = p.data ? { mime: p.mime || 'image/png', data: p.data } : null;
  if (!pic && p.path) {
    const read = async (file) => { const r = await api('/api/studio/image', { method: 'POST', body: JSON.stringify({ path: file }), signal: run?.ac?.signal }); return { mime: r.mime, data: r.data }; };
    try { pic = await read(p.path).catch((e) => { if (p.copy) return read(p.copy); throw e; }); } // (moved or deleted by the user: the chat's own copy)
    catch (e) { return { ok: false, output: `${p.ref} (${p.name}) could not be read again: ${e.message}. It may have been moved or deleted.` }; }
  }
  if (!pic?.data) return { ok: false, output: `${p.ref} (${p.name}) is no longer kept.` };
  const model = modelInfo(s.model) || activeModel();
  const view = { ref: p.ref, kind: p.kind, n: p.n, name: p.name, tool: p.tool || '', said: p.said || '', ...(p.path ? { path: p.path } : {}), msg: p.msg };
  const head = p.kind === 'attached' ? `${p.ref} (${p.name}), attached by the user${p.said ? ` with "${p.said}"` : ''}.` : `${p.ref} (${p.name}), from ${p.tool}.`;
  if (hasCap(model, 'vision')) return { ok: true, output: `${head} It is shown to you right after this result.`, viewImage: view, viewData: pic };
  // A model that can't see: built-in vision's report (measured when it was attached, or now).
  let sight = p.a?.sight || '';
  if (!sight) {
    try { const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: [{ name: p.name, mime: pic.mime, data: pic.data }] }), signal: run?.ac?.signal }); sight = r.text || r.report || ''; } catch { /* no report */ }
  }
  return { ok: true, output: `${head} This model can't see pictures, so here is Comedy Harness's built-in vision report of it (not 100% accurate). For a closer look, call look_at_image with image "${p.path || p.name}".\n\n${sight || '(built-in vision could not read it)'}`, viewImage: view };
}
// The card: "Looked again at" and the picture as a chip (its thumbnail and name); a click opens it.
function lookBackCard(s, tc, res) {
  const v = res?.viewImage;
  if (!v) {
    const st = !res ? '<span class="t-status"><span class="spin"></span></span>' : res.ok === false ? `<span class="t-status bad">${esc(Tl('not found'))}</span>` : '';
    return `<div class="look-back">${ic('image', 'inl')}<span>${esc(T(tc.args?.image ? 'Looking again at a picture' : 'Listed the pictures in this chat'))}</span>${st}</div>`;
  }
  const att = v.kind === 'attached' ? picturesOf(s).find((x) => x.kind === 'attached' && x.n === v.n) : null;
  const thumb = att?.data ? `<img src="data:${esc(att.mime)};base64,${att.data}" alt="">` : v.path ? `<img alt="" data-md-src="${esc(v.path)}">` : ic('image');
  return `<div class="look-back">${ic('eye', 'inl')}<span>${esc(T('Looked again at'))}</span><button type="button" class="lb-chip" data-lookback="${esc(v.msg || '')}" title="${esc(v.path || v.name)}" data-keep="title">${thumb}<span class="notranslate">${esc(v.kind === 'attached' ? `${T('Image {0}', v.n)} · ${v.name}` : v.name)}</span></button></div>`;
}
function noteFile(s, st) {
  if (st?.kind !== 'file') return;
  s.artifacts ||= [];
  if (st.changed) s.artifacts = s.artifacts.filter((x) => x.type !== 'file' || x.path !== st.path);
  s.artifacts.push({ id: uid(), type: 'file', fileType: st.type, title: st.title || st.name, summary: st.detail, path: st.path, updatedAt: Date.now() });
  if (state.current?.id === s.id) renderAuxPane();
}
// listen_to_sound (the hidden hearing plugin): an attached sound decoded again from what the server kept, one part or
// band of it measured, or two sounds side by side. Its picture goes to a vision model with the next message.
async function listenToSound(s, tc) {
  const a = tc.args || {};
  const sounds = chatSounds(s);
  if (!sounds.length) return { ok: false, output: 'There is no measured sound in this chat. Ask the user to attach one.' };
  const pick = findSound(sounds, a.sound);
  if (!pick) return { ok: false, output: `No sound "${a.sound}" in this chat. The sounds here: ${sounds.map((x, i) => `${i + 1}. ${x.name}`).join('; ')}.` };
  const other = a.compare_with != null && String(a.compare_with).trim() ? findSound(sounds, a.compare_with) : null;
  if (a.compare_with != null && String(a.compare_with).trim() && !other) return { ok: false, output: `No sound "${a.compare_with}" to compare with. The sounds here: ${sounds.map((x, i) => `${i + 1}. ${x.name}`).join('; ')}.` };
  const model = modelInfo(s.model) || activeModel();
  const vision = hasCap(model, 'vision');
  const load = async (x) => {
    if (!x.a.soundId) throw new Error(`${x.name} was not kept, so it can't be measured again (attach it again)`);
    return keptSound(x.a.soundId, { seconds: x.a.hearing?.duration });
  };
  try {
    const pcm = await load(pick);
    const w = listenWindow(a, pcm.channels[0].length / pcm.sampleRate);
    if (other) {
      const pcm2 = await load(other);
      const w2 = listenWindow(a, pcm2.channels[0].length / pcm2.sampleRate);
      const r = await hearPair({ pcm, w }, { pcm: pcm2, w: w2 }, { picture: vision, names: [pick.name, other.name] });
      const [ha, hb] = r.hearings;
      const text = [listenHeading(pick.name, w, pick.kind), listenHeading(other.name, w2, other.kind), compareText({ name: pick.name, h: ha }, { name: other.name, h: hb }), soundSheet(pick.name, ha, { kind: pick.kind, picture: !!r.picture }), soundSheet(other.name, hb, { kind: other.kind, picture: !!r.picture })].join('\n\n');
      return { ok: true, output: text, ...(r.picture ? { shot: r.picture, soundShot: true } : {}) };
    }
    const title = w.lo || w.hi ? `SPECTROGRAM (LOG Hz): ${w.lo ? `ABOVE ${Math.round(w.lo)} Hz` : ''}${w.lo && w.hi ? ', ' : ''}${w.hi ? `BELOW ${Math.round(w.hi)} Hz` : ''}` : undefined;
    const r = await hearPcm(pcm, { ...w, picture: vision, title, keep: true });
    return { ok: true, output: `${listenHeading(pick.name, w, pick.kind)}\n\n${soundSheet(pick.name, r.hearing, { kind: pick.kind, picture: !!r.picture })}`, ...(r.picture ? { shot: r.picture, soundShot: true } : {}) };
  } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
}
async function runStudioTool(s, tc, run, asst) {
  const a = tc.args || {};
  if (run.skipTools?.has(tc.name)) return { ok: false, output: 'Comedy Harness already did this for the latest message; the result is attached to it. Do not do it again: answer with that result.' };
  const eff = effectivePerm(s);
  const ask = async (as) => {
    if (!needsApproval(s, as)) return true;
    const decision = await waitFor(s, tc, run, asst);
    if (decision === 'always') { (s.allowedTools ||= []).includes(tc.name) || s.allowedTools.push(tc.name); }
    return decision === 'once' || decision === 'always';
  };
  try {
    if (tc.name === 'detect_palette' || tc.name === 'read_image_text' || tc.name === 'look_at_image') {
      let want = tc.name === 'look_at_image' ? (a.image ?? a.path ?? a.file) : (a.image ?? a.path);
      // A small model often calls these with no image at all: with none in the chat, the one image file the user's
      // message names is the one meant (qwen2.5:3b called look_at_image {} for "Look at settings-screen.png").
      if (!want && !chatImages(s).length) {
        const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
        const named = [...new Set(String(lastUser ? userWords(lastUser) : '').match(/(?:[A-Za-z]:[\\/][^\n"'<>|?*]*?|[\w.\\/-]*?)[\w-]+\.(?:png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/gi) || [])].map((x) => x.trim());
        if (named.length === 1) { want = named[0]; tc.args = { ...a, image: want }; }
      }
      let imgs = chatImages(s, want);
      const post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body), signal: run.ac.signal });
      const seeArgs = { region: a.region, points: a.points, show: a.show, findText: a.find_text || a.findText || '' };
      if (tc.name === 'look_at_image' && (a.compare || a.show === 'diff')) {
        // Comparing two images: each side can be a chat attachment or a file path on disk (or latest two chat images).
        const wantB = a.compare ? String(a.compare) : '';
        const aImgs = want ? chatImages(s, want) : null;
        const bImgs = wantB ? chatImages(s, wantB) : null;
        const payload = { ...seeArgs, compare: true };
        const baseList = [];
        const pathList = [];
        if (want) {
          if (aImgs === null) {
            if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: String(want) } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
            pathList.push(String(want));
          } else if (aImgs.length) baseList.push(aImgs[0]);
        }
        if (wantB) {
          if (bImgs === null) {
            if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: wantB } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
            pathList.push(wantB);
          } else if (bImgs.length) baseList.push(bImgs[0]);
        }
        if (!want && !wantB) {
          const two = allChatImages(s).slice(-2);
          baseList.push(...two);
        } else if (baseList.length === 1 && !pathList.length) {
          const other = allChatImages(s).filter((x) => x.name !== baseList[0].name).at(-1);
          if (other) baseList.push(other);
        }
        if (baseList.length + pathList.length < 2) return { ok: false, output: 'Need two images to compare: attach two images, or pass image and compare file paths.' };
        if (baseList.length) payload.images = await forVision(baseList, state.info.platform);
        if (pathList.length) { payload.paths = pathList; payload.workspace = s.workspace; }
        const r = await post('/api/studio/vision', payload);
        return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
      }
      if (imgs === null) { // an image file on disk: the same rules as reading any other file
        if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: String(want) } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
        if (tc.name === 'read_image_text') { const res = await post('/api/tools/read_image_text', { args: { path: String(want) }, workspace: s.workspace, sessionId: s.id }); return { ...res, studio: res.meta?.studio }; }
        if (tc.name === 'detect_palette') { const r = await post('/api/studio/palette', { path: String(want), workspace: s.workspace, count: a.count, method: a.method }); return { ok: true, output: r.text, studio: r.studio }; }
        const r = await post('/api/studio/vision', { path: String(want), workspace: s.workspace, ...seeArgs });
        return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
      }
      if (!imgs.length) return { ok: false, output: 'There is no image in this chat to look at. Ask the user to attach one, or give a file path.' };
      const pics = await forVision(imgs, state.info.platform);
      if (tc.name === 'detect_palette') { const r = await post('/api/studio/palette', { images: pics, count: a.count, method: a.method }); return { ok: true, output: r.text, studio: r.studio }; }
      if (tc.name === 'look_at_image') {
        const r = await post('/api/studio/vision', { images: pics.slice(-4), ...seeArgs, compare: pics.length >= 2 });
        return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
      }
      const r = await post('/api/studio/ocr', { images: pics });
      return { ok: true, output: r.text, studio: { kind: 'ocr', images: r.results } };
    }
    if (tc.name === 'pick_color') {
      // The colour picker (hidden plugin): a chat picture ("image 2", its name, or the newest) or an image file.
      let want = a.image ?? a.path ?? a.file;
      if (!want && !chatImages(s).length) {
        const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
        const named = [...new Set(String(lastUser ? userWords(lastUser) : '').match(/(?:[A-Za-z]:[\\/][^\n"'<>|?*]*?|[\w.\\/-]*?)[\w-]+\.(?:png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/gi) || [])].map((x) => x.trim());
        if (named.length === 1) { want = named[0]; tc.args = { ...a, image: want }; }
      }
      const imgs = chatImages(s, want);
      const args = { points: a.points, region: a.region, findText: a.find_text || a.findText || '', formats: a.formats };
      let r;
      if (imgs === null) {
        if (!s.allowedTools?.includes(tc.name) && !(await ask({ name: 'read_file', args: { path: String(want) } }))) return { ok: false, denied: true, output: 'The user denied reading that file.' };
        r = await api('/api/studio/pick', { method: 'POST', body: JSON.stringify({ path: String(want), workspace: s.workspace, ...args }), signal: run.ac.signal });
      } else {
        if (!imgs.length) return { ok: false, output: 'There is no image in this chat to pick colours from. Ask the user to attach one, or give a file path.' };
        r = await api('/api/studio/pick', { method: 'POST', body: JSON.stringify({ images: await forVision(imgs.slice(want ? 0 : -1).slice(-4), state.info.platform), ...args }), signal: run.ac.signal });
      }
      return { ok: true, output: r.text, studio: { kind: 'pick', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })) } };
    }
    if (STUDIO_MAKE.includes(tc.name)) {
      // Saving to the app's own Documents folder needs no OK (except in Ask mode); a chosen path follows the file-writing rules.
      const asWrite = a.path ? { name: 'write_file', args: { path: String(a.path) } } : null;
      if (!s.allowedTools?.includes(tc.name) && (asWrite ? !(await ask(asWrite)) : eff.preset === 'ask' && !(await ask({ name: tc.name, args: {} })))) return { ok: false, denied: true, output: 'The user denied saving that file. Ask what they would prefer.' };
    }
    scheduleUpdate(s, asst);
    const res = await api(`/api/tools/${tc.name}`, { method: 'POST', body: JSON.stringify({ args: a, workspace: s.workspace, sessionId: s.id, confirmed: true }), signal: run.ac.signal });
    if (res.meta?.studio) noteFile(s, res.meta.studio);
    // A roll or a flip a small model asked for ("again"): the harness says the result itself, exactly, and the
    // model's turn ends there (small models misread them: "Heads" under a card showing Tails).
    if (['roll_dice', 'flip_coin'].includes(tc.name) && res.ok !== false && res.meta?.studio && weakFor(s, physicalModelFor(s))) { run.sayAfter = studioReply(res.meta.studio); return { ...res, studio: res.meta.studio, stop: true }; }
    return { ...res, studio: res.meta?.studio };
  } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
}
// One studio step the harness runs itself, shown as a card in the chat.
async function studioStep(s, run, what, detail, work) {
  const ev = { id: uid(), role: 'event', kind: 'studio', what, detail, pending: true, ts: Date.now() };
  s.messages.push(ev);
  if (state.current?.id === s.id) appendMessageEl(s, ev);
  try {
    const r = await work();
    ev.studio = r.studio; ev.note = r.note; ev.ok = true;
    if (r.spec) ev.spec = r.spec;
    noteFile(s, r.studio);
  } catch (e) {
    if (run.ac.signal.aborted || e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); dropMessageEl(ev.id); throw e; }
    ev.ok = false;
    ev.studio = { kind: 'error', title: { pptx: 'Couldn’t build the presentation', docx: 'Couldn’t build the document', xlsx: 'Couldn’t build the spreadsheet', ocr: 'Couldn’t read the image', palette: 'Couldn’t scan the colors', vision: 'Built-in vision couldn’t look at the image', ...NOTE_ERRORS }[what] || 'That didn’t work.', message: e.message };
    ev.note = `${ev.studio.title}: ${e.message}. Tell the user plainly that it failed and why; do not pretend it worked.`;
  }
  delete ev.pending;
  scheduleUpdate(s, ev);
  return ev;
}
const studioTool = (name, args, s, run) => api(`/api/tools/${name}`, { method: 'POST', body: JSON.stringify({ args, workspace: s.workspace, sessionId: s.id, confirmed: true }), signal: run.ac.signal });
// A reply written by the harness itself: exact, instant, and nothing for a small model to get wrong.
function studioSay(s, text, extra = {}) {
  const m = { id: uid(), role: 'assistant', content: localize(text, sayLangs.get(s.id)), reasoning: '', toolCalls: [], model: { provider: 'studio', name: 'Comedy Harness' }, ts: Date.now(), streaming: false, direct: true, ...extra };
  s.messages.push(m);
  if (state.current?.id === s.id) appendMessageEl(s, m);
  return m;
}
// The language the harness writes its own replies in (studioSay: dice, notes, "which die?"): the one the user wrote
// in when the app has a dictionary for it ("lempar dadu" → Indonesian, "サイコロを振って" → Japanese), English for an
// English message, and the app's language (Settings → Language) when the message doesn't show one ("d20").
const sayLangs = new Map(); // chat id -> language code for this turn
async function sayLangFor(text) {
  const t = String(text || '');
  const ui = uiLang();
  const l = intentLang(t) || detectLang(t);
  let want = ui;
  if (l === 'en') { if ((t.toLowerCase().match(/[a-z']+/g) || []).some((w) => isStopword(w, 'en'))) want = 'en'; }
  else if (l === 'zh') want = 'zh-CN';
  else if (l) want = l;
  return want === 'en' || (await ensureLang(want)) ? want : ui;
}
// ---- the harness's own actions a model calls itself (public/studio.js HARNESS_ACTIONS: dice, coin, chess board)
// A local model's prompt is kept small, so it gets one only when the chat is about it: a roll or a flip in the last
// few messages ("again", "one more", "the same with two dice"), or chess in the message (or "yes" to the offer).
function harnessWanted(s, n) {
  if (n === 'start_chess') { const lu = lastUserMsg(s); const w = lu ? userWords(lu) : ''; return CG.chessTalk(w, intentText(w)) || chessOfferedLast(s); }
  const kind = n === 'roll_dice' ? 'dice' : 'coin';
  return s.messages.slice(-10).some((m) => (m.role === 'event' && m.kind === 'studio' && m.what === kind && !m.pending) || (m.role === 'tool' && m.toolName === n));
}
// "Again" right after a roll or a flip, for a model that can't call roll_dice / flip_coin (or a small one): the same roll or flip.
const AGAIN = /^\s*(again|one more( time)?|once more|do it again|(roll|flip|throw|toss)( it| them| that)? again|another( one| roll| flip)?|re-?roll|re-?flip|same again|lagi|sekali lagi|ulangi?|encore( une fois)?|otra vez|de nuevo|nochmal|noch einmal|de novo|outra vez|ещё( раз)?|еще( раз)?|もう一回|もう一度|다시|한 번 더|再来一次|再来|再一次)(?=$|[\s,.!?！。、~])/i;
function againStudio(s, text, said) {
  if (text.length > 40 || !(AGAIN.test(text) || AGAIN.test(said))) return null;
  const at = s.messages.findLastIndex((m) => m.role === 'user');
  for (let i = at - 1; i >= Math.max(0, at - 8); i--) {
    const m = s.messages[i];
    if (m.role === 'user') break;
    const st = (m.role === 'event' && m.kind === 'studio') || (m.role === 'tool' && ['roll_dice', 'flip_coin'].includes(m.toolName)) ? m.studio : null;
    if (st?.kind === 'dice' && st.expression) return { dice: st.expression };
    if (st?.kind === 'coin' && st.flips?.length) return { coins: st.flips.length };
  }
  return null;
}
// What the harness adds after the model's steps: the result of a roll or flip a small model asked for (said exactly),
// and under the reply that offered a chess game (once per chat), a /chess button.
function afterHarnessTurn(s, run) {
  if (run.sayAfter) studioSay(s, run.sayAfter);
  if (run.chessOffer && !chessLive(s)) {
    const reply = s.messages.at(-1);
    if (reply?.role === 'assistant' && reply.content) { reply.chessOffer = true; reply.quick = [...(reply.quick || []), '/chess']; }
  }
}

// ---- chess (the board: public/chessview.js; the rules, the game and what the model is asked: public/chess/)
// A board is a message of its own ({ role: 'event', kind: 'chess', chess: game }). The newest is the chat's game; one
// that is not over yet is the one going on (only one at a time, like a chess site).
const chessMsgOf = (s) => [...(s?.messages || [])].reverse().find((m) => m.kind === 'chess' && m.chess) || null;
const chessLive = (s) => { const m = chessMsgOf(s); return m && m.chess.phase !== 'over' ? m : null; };
const chessOfferedLast = (s) => { const at = s.messages.findLastIndex((m) => m.role === 'user'); return !!s.messages.slice(0, Math.max(0, at)).reverse().find((m) => m.role === 'assistant')?.chessOffer; };
// The model the board plays: the one the chat had when Play was pressed (the chat's own model before that).
function chessModel(s, g) { return (g?.opponent && modelInfo(g.opponent)) || physicalModelFor(s); }
// What a model is asked at the board. Its words are in o.reply as they come, so a move it named before its time was over
// still counts (public/chess/turn.js). A short answer is all it has room for.
const chessCtx = (model, messages) => Math.min(ollamaCap(model), Math.max(ollamaCtx(null, model, messages, []), state.current?.ollamaCtx || 0));
async function chessAsk(model, messages, { signal, reply = { content: '' } } = {}) {
  if (isVirtualModel(model)) model = physicalModelFor(state.current) || physicalModels()[0];
  if (!model) throw new Error('No model available.');
  if (model.provider !== 'ollama') {
    Object.assign(reply, { reasoning: '', toolCalls: [], detached: true });
    await streamCloud({ id: '' }, reply, model, messages, [], signal);
    return reply.content;
  }
  const payload = { model: model.name, messages, stream: true, keep_alive: OLLAMA_KEEP, options: { num_ctx: chessCtx(model, messages), num_predict: 400 }, ...(hasCap(model, 'thinking') ? { think: false } : {}) };
  ollamaLoaded.set(model.name, payload.options.num_ctx);
  for await (const line of readLines(await postStream('/api/llm/ollama', { path: '/api/chat', payload }, signal))) {
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.error) throw new Error(j.error);
    reply.content += j.message?.content || '';
  }
  return reply.content;
}
// Puts a model of this PC in memory first when it isn't there yet (15 to 60 seconds for a big one).
async function chessReady(model, messages, { signal } = {}) {
  if (model?.provider === 'ollama') {
    await preloading.get(model.name); await refreshOllamaLoaded();
    const num_ctx = chessCtx(model, messages); if ((ollamaLoaded.get(model.name) || 0) >= num_ctx) return;
    await api('/api/llm/ollama', { method: 'POST', body: JSON.stringify({ path: '/api/chat', method: 'POST', payload: { model: model.name, messages: [], keep_alive: OLLAMA_KEEP, options: { num_ctx } } }), signal });
    ollamaLoaded.set(model.name, num_ctx);
  } else if (model?.local && model.loaded === false) { await chessAsk(model, [{ role: 'user', content: 'Answer with: ok' }], { signal }); model.loaded = true; }
}
function chessName(s, g) { const m = chessModel(s, g); return m?.label || m?.name || g?.opponent?.name || 'AI'; }
// The time and colour asked for ("/chess black 5", "3+2", "no timer"; start_chess { color, minutes }), when said.
// loose: a bare number is the minutes (the slash command); in a sentence only "5 min" is.
function chessPick(words = '', args = {}, loose = false) {
  const t = String(words || '').toLowerCase();
  const pick = {};
  const color = String(args.color || (/\bblack\b/.test(t) ? 'black' : /\bwhite\b/.test(t) ? 'white' : /\brandom\b/.test(t) ? 'random' : '')).toLowerCase();
  if (['white', 'w'].includes(color)) pick.color = 'w'; else if (['black', 'b'].includes(color)) pick.color = 'b'; else if (color === 'random') pick.color = 'random';
  const inc = t.match(/\b(\d{1,2})\s*[+|]\s*(\d{1,2})\b/);
  const given = args.minutes != null && args.minutes !== '' && Number.isFinite(Number(args.minutes));
  const min = given ? Number(args.minutes) : Number((t.match(loose ? /(?:^|\s)(\d{1,3})(?:\s*(?:m|mins?|minutes?))?(?=\s|$)/ : /\b(\d{1,3})\s*-?\s*(?:m|mins?|minutes?)\b/) || [])[1] ?? NaN);
  if (/\b(no|without)\s+(timer|clock|time limit)\b|\b(untimed|unlimited)\b/.test(t) || min === 0) pick.time = '0';
  else if (inc && CG.timeOf(`${Number(inc[1])}|${Number(inc[2])}`)) pick.time = `${Number(inc[1])}|${Number(inc[2])}`;
  else if (min > 0) pick.time = Object.values(CG.TIME_CONTROLS).flat().filter((x) => x[1] && !x[2]).sort((a, b) => Math.abs(a[1] - min) - Math.abs(b[1] - min))[0][0];
  return pick;
}
// A new board at the end of the chat, waiting for the user's time and colour (and Play).
function postChessBoard(s, pick = {}, mercy = false) {
  const g = CG.newGame(pick);
  if (mercy) g.mercy = true;
  const m = { id: uid(), role: 'event', kind: 'chess', content: 'Chess game', chess: g, ts: Date.now() };
  s.messages.push(m);
  s.chessOffered = true; // (a board is here: no offer needed any more)
  if (state.current?.id === s.id) appendMessageEl(s, m);
  touch(s, true);
  return m;
}
const showChessBoard = (m) => document.getElementById(`m-${m.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
// start_chess: the model puts a board in the chat, and its turn ends there. The game is played on the board, where the
// model is asked for each of its moves; nothing it writes in the chat moves a piece.
function startChessTool(s, tc) {
  if (s.mode === 'plan' || s.subagent) return { ok: false, output: 'Error: start_chess is not available here.' };
  const live = chessLive(s);
  if (live?.chess.phase === 'play') return { ok: false, output: 'A chess game is already going on in this chat (the board above), so no new board was started. It goes on until it ends by the rules or the user presses End match. Tell the user that in one short line.' };
  if (live) { showChessBoard(live); return { ok: true, stop: true, output: 'A chess board is already waiting in the chat: the user picks the time and their colour on it and presses Play.' }; }
  const lu = lastUserMsg(s); const w = lu ? userWords(lu) : ''; const en = intentText(w);
  postChessBoard(s, chessPick(`${w} ${en}`, tc.args || {}), CG.mercyWords(w, en) === 'mercy');
  return { ok: true, stop: true, output: 'The chess board is in the chat now. The user picks the time and their colour on it and presses Play; then you are asked for each of your moves there. Never write moves in the chat.' };
}
// "/chess" (optional: colour, minutes, 3+2, no timer). One game at a time: a game going on is shown.
function chessSlash(s, arg) {
  const live = chessLive(s);
  if (live?.chess.phase === 'play') { toast(T('A game is already going on in this chat. Finish it or press End Match first.')); showChessBoard(live); return; }
  if (live) { const p = chessPick(arg, {}, true); Object.assign(live.chess.pick, p); chessRefresh(live.id); touch(s); showChessBoard(live); return; }
  postChessBoard(s, chessPick(arg, {}, true));
}
// Chess words in the user's message, before the model (what the harness does itself):
//  - during a game, "go easy on me" / "play for real now" sets how hard the model plays (and the board says so);
//  - a clear ask to play (or "yes" to the offer) for a model that can't start a board itself: the board, no model;
//  - the first time the chat talks about chess, the model offers a game once (CG.CHESS_OFFER_RULE, afterHarnessTurn).
const CHESS_YES = /^\s*(yes|yeah|yep|yup|sure|ok(ay)?|alright|let'?s (go|do it|play)|go|do it|please|ya|iya|yuk|ayo|boleh|oke|gas|mau|sí|si|claro|vamos|sim|bora|oui|carrément|ja|klar|gerne|да|давай|はい|うん|いいよ|네|응|좋아|好的|好|可以|行)(?=$|[\s,.!?！。、~])/i;
function autoChess(s, model, run, text, said) {
  const live = chessLive(s);
  if (live) {
    const w = CG.mercyWords(text, said);
    if (w && !!live.chess.mercy !== (w === 'mercy')) { live.chess.mercy = w === 'mercy'; chessRefresh(live.id); touch(s); }
    return false; // the model answers: its prompt says what is on the board (CG.chatNote)
  }
  const asks = CG.playAsk(text, said) || (chessOfferedLast(s) && text.length < 40 && CHESS_YES.test(text));
  if (asks && (!hasCap(model, 'tools') || weakFor(s, model))) { postChessBoard(s, chessPick(`${text} ${said}`), CG.mercyWords(text, said) === 'mercy'); run.final = true; return true; }
  if (!asks && CG.chessTalk(text, said) && !s.chessOffered && !s.messages.some((m) => m.kind === 'chess' || m.chessOffer)) { s.chessOffered = true; run.chessOffer = true; }
  return false;
}

// Studio quick answers, local-model Office file builder, and studio card click handlers (public/studioflow.js)
const { autoStudioQuick, autoStudioOffice, studioClick } = createStudioFlow({
  api: (...a) => api(...a), $, getState: () => state, getSayLangs: () => sayLangs,
  getStudioGuides: () => studioGuides, stripToneTags, userWords: (...a) => userWords(...a),
  studioSay: (...a) => studioSay(...a), autoChess: (...a) => autoChess(...a),
  hasCap: (...a) => hasCap(...a), weakFor: (...a) => weakFor(...a),
  againStudio: (...a) => againStudio(...a), studioStep: (...a) => studioStep(...a),
  studioTool: (...a) => studioTool(...a), chatImages: (...a) => chatImages(...a),
  allChatImages: (...a) => allChatImages(...a), effectivePerm: (...a) => effectivePerm(...a),
  attachmentText: (...a) => attachmentText(...a), complete: (...a) => complete(...a),
  toast: (...a) => toast(...a), isRunning: (...a) => isRunning(...a), send: (...a) => send(...a),
  pickFolderNative: (...a) => pickFolderNative(...a), connectVault: (...a) => connectVault(...a),
  copyPlain: (...a) => copyPlain(...a),
});

// ------------------------------------------------------------------ Obsidian notes (public/notesflow.js)
const { noteTool, clearVaultCache, vaultStatus, runNoteTool, connectVault, autoNotes } = createNotesFlow({
  api: (...a) => api(...a), getState: () => state, getSayLangs: () => sayLangs,
  effectivePerm: (...a) => effectivePerm(...a), waitFor: (...a) => waitFor(...a),
  scheduleUpdate: (...a) => scheduleUpdate(...a), putSettings: (...a) => putSettings(...a),
  studioStep: (...a) => studioStep(...a), dropMessageEl: (...a) => dropMessageEl(...a),
  stripToneTags, userWords: (...a) => userWords(...a), studioSay: (...a) => studioSay(...a),
  hasCap: (...a) => hasCap(...a), toast: (...a) => toast(...a), uid,
  appendMessageEl: (...a) => appendMessageEl(...a), complete: (...a) => complete(...a),
  attachmentText: (...a) => attachmentText(...a),
});

// Waiting for an OK, here or on the phone, and the phone’s part of Settings, moved out of public/app.js: public/phoneui.js
const { waitFor, mountPhone } = createPhoneUi({
  $, agoText, api, chatOf, esc, notify, scheduleUpdate, shownTitle, state, timeLocale, toast,
  live: { get computerTouched() { return computerTouched; } },
});
// Your hooks (lib/hooks.js) for a chat's folder, asked for at most every 15 seconds, so /api/hooks/run is only called
// for events that have hooks (and, for tool events, a matcher that fits).
const hookLists = new Map();
// (and the hooks.json of the guides in use in this chat)
const skillsInUse = (s) => [...skillsUsedIn(s?.subagent ? chatOf(s.id) || s : s)].map((n) => n.replace(/^\//, '')).slice(0, 30);
async function hooksHere(s) {
  const skills = skillsInUse(s);
  const k = `${wsKey(s?.workspace)}|${skills.join(',')}`;
  const hit = hookLists.get(k);
  if (hit && Date.now() - hit.at < 15000) return hit.list;
  let list = [];
  try { list = (await api(`/api/hooks?workspace=${encodeURIComponent(s?.workspace || '')}&skills=${encodeURIComponent(skills.join(','))}`)).hooks || []; } catch { /* no hooks */ }
  hookLists.set(k, { at: Date.now(), list });
  return list;
}
const hookFits = (h, tool) => { if (!h.matcher) return true; if (!tool) return false; try { return new RegExp(`^(?:${h.matcher})$`, 'i').test(tool); } catch { return h.matcher === tool; } };
async function runHooksFor(s, event, payload = {}) {
  if (!s || s.noFolder && !(await hooksHere(s)).length) return null;
  const list = (await hooksHere(s)).filter((h) => h.event === event && h.trusted && hookFits(h, payload.tool_name));
  if (!list.length) return null;
  const chat = s.subagent ? chatOf(s.id) || s : s;
  try {
    const r = await api('/api/hooks/run', { method: 'POST', body: JSON.stringify({ event, workspace: s.workspace || '', sessionId: chat.id, payload, skills: skillsInUse(s) }) });
    if (r.errors?.length) console.warn('Comedy Harness hooks:', r.errors.join(' | '));
    return r;
  } catch { return null; }
}
// A Windows notification while the window is in the background or not focused: a reply that finished, or the AI
// waiting for your OK or your answer. Clicking it brings the chat back. Only in the desktop app (the browser version
// would have to ask for permission first); Settings → General turns it off.
// A notification of the system, while Comedy Harness isn't the window you are in: the desktop app's own (with an Open
// button), or the browser's once you allowed it. A click opens the chat.
const plainNote = (t) => String(t || '').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
function showNotification({ title, body = '', chat = '', tag = '' }) {
  if (state.settings.notify === false || (document.hasFocus() && !document.hidden)) return;
  if (window.comedyDesktop?.notify) { window.comedyDesktop.notify({ title, body: plainNote(body), chat }); return; }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body: plainNote(body), tag: `ch-${tag || chat}`, icon: '/icon.png' });
    n.onclick = () => { window.focus(); if (chat && state.current?.id !== chat) refreshSessions().catch(() => {}).then(() => openSession(chat)); n.close(); };
  } catch { /* not supported here */ }
}
// The browser asks the user once whether Comedy Harness may notify: when an automation is saved, or from Settings.
// Resolves to 'granted' | 'denied' | 'default', or '' where there is nothing to ask (the desktop app).
async function askNotifications({ again = false } = {}) {
  if (window.comedyDesktop?.notify || typeof Notification === 'undefined') return '';
  if (Notification.permission !== 'default') return Notification.permission;
  try { if (!again && localStorage.getItem('ch.notifyAsked') === '1') return 'default'; localStorage.setItem('ch.notifyAsked', '1'); } catch { /* storage blocked */ }
  try { return await Notification.requestPermission(); } catch { return 'default'; }
}
function notify(kind, s, text) {
  if (s && !s.subagent) runHooksFor(s, 'Notification', { kind, message: String(text || '').slice(0, 1000) }); // your Notification hooks (not waited for)
  if (state.settings.notify === false) return;
  if (document.hasFocus() && !document.hidden) return;
  const chat = s?.subagent ? chatOf(s.id) || s : s;
  showNotification({ title: kind === 'ok' ? T('Needs your OK in “{0}”', shownTitle(chat?.title)) : T('Done in “{0}”', shownTitle(chat?.title)), body: text, chat: chat?.id || '', tag: `${chat?.id || ''}-${kind}` });
}

// ---- the desktop app's extras on the page (electron/desktop.js, preload.cjs)
function setupDesktopPage() {
  const desk = window.comedyDesktop;
  if (!desk?.onQuick) return;
  // Quick Entry: a new chat with the text, sent.
  desk.onQuick((text) => { newChat(); const input = $('#input'); input.value = String(text || ''); autosize(); updateComposer(); send(); });
  // comedy:// links: a chat to open, or a new chat with a prompt in the box (a link never sends anything itself).
  desk.onLink((l) => {
    if (l?.kind === 'settings') { openSettings(); return; } // (the Mac's menu)
    if (l?.kind === 'chat' && l.chat) { openSession(l.chat).catch(() => toast(T('That chat isn’t here.'), true)); return; }
    const proj = l?.folder ? (state.projects || []).find((p) => String(p.path).toLowerCase() === String(l.folder).toLowerCase()) : null;
    newChat(proj ? { workspace: proj.path } : {});
    if (l?.prompt) { const input = $('#input'); input.value = l.prompt; autosize(); updateComposer(); input.focus(); toast(T('The link put a message in the box: send it if you want.')); }
  });
  // The taskbar badge: how many chats wait for you (an approval or a question).
  let lastBadge = -1;
  setInterval(() => {
    const n = [...state.running.values()].filter((r) => r.pending?.size).length;
    if (n !== lastBadge) { lastBadge = n; desk.setBadge(n); }
  }, 1500);
  // (The live page in the Browser tab follows the pane by itself: browserpane.js.)
}
// ---- Find in this chat & Find in page (Ctrl+F): every match is lit with CSS Highlights (never webContents.findInPage
// or window.find, which steal focus from the search box on the first character and match inside the input itself).
// In a chat, Ctrl+F searches the open chat (and follows redraws); anywhere else (empty home, a modal or the side panel)
// it searches the visible page (or open modal). Enter / Shift+Enter / ↑ / ↓ step between matches,
// opening a folded <details> block when a match is inside it.
const chatFind = { scope: 'chat', q: '', ranges: [], at: -1, timer: 0 };
const CHAT_FIND_SKIP = '.meta, .copy-code, .jump-btns, svg, script, style';
const PAGE_FIND_SKIP = '#find-bar, #boot, svg, script, style, noscript, template, textarea, input, select, option, [hidden], .hidden';
function findRootFor(scope) {
  if (scope === 'chat') return $('#messages');
  const modalOpen = !$('#modal-backdrop')?.classList.contains('hidden');
  return modalOpen ? ($('#modal') || document.body) : document.body;
}
function findNodeVisible(el) {
  if (!el) return false;
  const det = el.closest('details:not([open])');
  const target = det || el;
  if (typeof target.checkVisibility === 'function') return target.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
  return target.getClientRects().length > 0 && getComputedStyle(target).visibility !== 'hidden';
}
function scrollFindMatch(r, scope, root) {
  if (scope === 'chat') {
    const box = $('#messages'); const rect = r.getBoundingClientRect(); const b = box.getBoundingClientRect();
    follow.on = false;
    box.scrollTo({ top: box.scrollTop + rect.top - b.top - box.clientHeight / 2, behavior: 'smooth' });
    return;
  }
  const el = r.startContainer.parentElement;
  for (let sc = el; sc && sc !== document.documentElement; sc = sc.parentElement) {
    const oy = getComputedStyle(sc).overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && sc.scrollHeight > sc.clientHeight + 1) {
      const rect = r.getBoundingClientRect(); const b = sc.getBoundingClientRect();
      sc.scrollTo({ top: sc.scrollTop + rect.top - b.top - sc.clientHeight / 2, behavior: 'smooth' });
      return;
    }
    if (sc === root) break;
  }
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function chatFindRun(keepAt = false) {
  const scope = chatFind.scope === 'page' ? 'page' : 'chat';
  const root = findRootFor(scope);
  const q = chatFind.q.toLowerCase();
  const prevAt = chatFind.at;
  const was = chatFind.ranges[chatFind.at];
  chatFind.ranges = [];
  if (q && root) {
    const skip = scope === 'chat' ? CHAT_FIND_SKIP : PAGE_FIND_SKIP;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const el = n.parentElement;
        if (!el || el.closest(skip)) return NodeFilter.FILTER_REJECT;
        if (scope === 'page' && !findNodeVisible(el)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n = walk.nextNode(); n && chatFind.ranges.length < 3000; n = walk.nextNode()) {
      const t = n.nodeValue.toLowerCase();
      for (let i = t.indexOf(q); i >= 0 && chatFind.ranges.length < 3000; i = t.indexOf(q, i + q.length)) {
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length); chatFind.ranges.push(r);
      }
    }
  }
  const n = chatFind.ranges.length;
  if (!n) chatFind.at = -1;
  else if (keepAt && was) {
    let i = -1;
    if (was.startContainer?.isConnected) {
      try { i = chatFind.ranges.findIndex((r) => r.compareBoundaryPoints(Range.START_TO_START, was) >= 0); } catch { i = -1; }
    } else if (prevAt >= 0) {
      i = Math.min(prevAt, n - 1);
    }
    chatFind.at = i >= 0 ? i : n - 1;
  } else { // the first match from where you are reading
    const top = scope === 'chat' ? root.getBoundingClientRect().top : 0;
    const i = chatFind.ranges.findIndex((r) => r.getBoundingClientRect().top >= top);
    chatFind.at = i >= 0 ? i : 0;
  }
  paintChatFind();
}
function paintChatFind() {
  const hl = window.CSS?.highlights;
  if (hl) {
    if (chatFind.ranges.length) hl.set('chat-find', new Highlight(...chatFind.ranges)); else hl.delete('chat-find');
    const on = chatFind.ranges[chatFind.at];
    if (on) hl.set('chat-find-on', new Highlight(on)); else hl.delete('chat-find-on');
  }
  const cnt = $('#find-n');
  if (cnt) cnt.textContent = !chatFind.q ? '' : chatFind.ranges.length ? `${chatFind.at + 1}/${chatFind.ranges.length}` : T('No results');
}
function chatFindStep(dir) {
  if (!chatFind.ranges.length && chatFind.q) chatFindRun(true);
  let n = chatFind.ranges.length; if (!n) return;
  let nextAt = (chatFind.at + dir + n) % n;
  if (!chatFind.ranges[nextAt]?.startContainer?.isConnected) {
    chatFindRun(true);
    n = chatFind.ranges.length; if (!n) return;
    nextAt = (chatFind.at + dir + n) % n;
  }
  chatFind.at = nextAt;
  const r = chatFind.ranges[chatFind.at];
  const scope = chatFind.scope === 'page' ? 'page' : 'chat';
  const root = findRootFor(scope);
  // a match inside a folded block (thinking, a tool's output, a details section): open it first
  for (let el = r.startContainer.parentElement; el && el !== root; el = el.parentElement) if (el.tagName === 'DETAILS' && !el.open && !r.startContainer.parentElement.closest('summary')) el.open = true;
  scrollFindMatch(r, scope, root);
  paintChatFind();
}
function closeChatFind() {
  clearTimeout(chatFind.timer);
  chatFind.q = ''; chatFind.ranges = []; chatFind.at = -1;
  window.CSS?.highlights?.delete('chat-find'); window.CSS?.highlights?.delete('chat-find-on');
  window.comedyDesktop?.stopFind?.();
}
// After the chat redraws, the matches are found again (the old ones pointed at the old text).
function refreshChatFind() { if ($('#find-bar.chat') && chatFind.q) { clearTimeout(chatFind.timer); chatFind.timer = setTimeout(() => chatFindRun(true), 120); } }
function openFindBar(scope) {
  const isChat = scope === 'chat';
  const other = $(isChat ? '#find-bar:not(.chat)' : '#find-bar.chat');
  if (other) other.querySelector('[data-find=close]')?.click();
  chatFind.scope = isChat ? 'chat' : 'page';
  let bar = $('#find-bar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'find-bar';
    if (isChat) bar.className = 'chat';
    bar.innerHTML = `${isChat ? ic('search', 'inl') : ''}<input type="text" id="find-q" spellcheck="false" placeholder="${esc(isChat ? T('Find in This Chat') : T('Find in Page'))}"><span class="find-count" id="find-n"></span><button class="aux-mini" data-find="prev" title="${esc(T('Previous (Shift+Enter)'))}">↑</button><button class="aux-mini" data-find="next" title="${esc(T('Next (Enter)'))}">↓</button><button class="aux-mini" data-find="close" title="${esc(T('Close (Esc)'))}">✕</button>`;
    document.body.appendChild(bar);
    const q = $('#find-q', bar);
    const close = () => { closeChatFind(); bar.remove(); };
    q.addEventListener('input', () => { chatFind.q = q.value; chatFindRun(); if (chatFind.ranges.length) chatFindStep(0); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); chatFindStep(e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    bar.addEventListener('click', (e) => { const b = e.target.closest('[data-find]'); if (!b) return; if (b.dataset.find === 'close') close(); else chatFindStep(b.dataset.find === 'next' ? 1 : -1); });
  }
  const q = $('#find-q', bar); q.focus(); q.select();
  if (q.value) { chatFind.q = q.value; chatFindRun(true); }
}
function openChatFind() { openFindBar('chat'); }
// ---- find in page / chat (Ctrl+F)
function openFind() {
  const existing = $('#find-bar');
  if (existing && document.activeElement?.closest?.('#find-bar')) {
    openFindBar(existing.classList.contains('chat') ? 'chat' : 'page');
    return;
  }
  const modalOpen = !$('#modal-backdrop')?.classList.contains('hidden');
  const inChat = !modalOpen && !!state.current?.messages?.some((m) => m.role !== 'tool') && !document.activeElement?.closest?.('#side-panel, #modal-backdrop, .modal');
  openFindBar(inChat ? 'chat' : 'page');
}
window.comedyFind = openFind;

// ---- terminals (lib/terms.js on the server, public/term.js here)
const terminalsOpen = new Map(); // id -> { el, term, title, kind, exited, ac }
// opts (the project panel's scripts): cwd, the folder; command, typed into the new shell; title, the tab's name.
async function openTerminal(s, { cwd = '', command = '', title = '' } = {}) {
  const st = await api('/api/terms').catch(() => ({}));
  state.termStatus = st.status || {};
  const r = await api('/api/terms', { method: 'POST', body: JSON.stringify({ workspace: cwd || s?.workspace || '', cols: 100, rows: 30 }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return; }
  const el = document.createElement('div');
  const send = (data) => api('/api/terms/input', { method: 'POST', body: JSON.stringify({ id: r.id, data }) }).catch(() => {});
  let resizeTimer = 0;
  const term = new Term(el, { onInput: send, onResize: (cols, rows) => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => api('/api/terms/resize', { method: 'POST', body: JSON.stringify({ id: r.id, cols, rows }) }).catch(() => {}), 150); } });
  const tm = { el, term, title: title ? `${title} · ${r.cwd.split(/[\\/]/).pop() || r.cwd}` : `${r.shell} · ${r.cwd.split(/[\\/]/).pop() || r.cwd}`, kind: r.kind, exited: false, ac: new AbortController() };
  terminalsOpen.set(r.id, tm);
  $('#main').classList.add('has-term');
  // The output, as long as the terminal lives.
  (async () => {
    try {
      const res = await fetch(`/api/terms/stream?id=${encodeURIComponent(r.id)}`, { headers: { 'x-comedy': '1' }, signal: tm.ac.signal });
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          let m; try { m = JSON.parse(line); } catch { continue; }
          if (m.type === 'data') term.write(m.data);
          else if (m.type === 'exit') { tm.exited = true; term.write(`\r\n\x1b[90m[${T('The shell ended.')}]\x1b[0m\r\n`); if (state.auxTab === 'tasks') renderAuxPane(); }
        }
      }
    } catch { /* closed */ }
  })();
  state.auxTab = 'tasks';
  $('#side-panel')?.classList.remove('hidden');
  await renderAuxPane();
  setTimeout(() => term.focus(), 80); // after the message box is done with the command
  if (command) setTimeout(() => send(`${command.replace(/\r?\n/g, '\r')}\r`), 600); // once the shell is ready for it
}
function closeTerminal(id) { const tm = terminalsOpen.get(id); if (!tm) return; tm.ac.abort(); tm.term.dispose(); tm.el.remove(); terminalsOpen.delete(id); $('#main').classList.toggle('has-term', terminalsOpen.size > 0); }

// ---- artifacts
const artVer = new Map(); // file path -> { list: [{ version, content }], i } while an earlier version is shown (a page and a report can share a title)
const artKey = (a) => a?.path || a?.slug || '';
// The version shown (an earlier one while you look back), never written into the chat.
const shownContent = (a) => { const v = artVer.get(artKey(a)); return v ? v.list[v.i].content : a.content; };
// Text a button puts in the message box goes under what is already there, with the cursor behind it.
function addToBox(text) {
  const input = $('#input'); const had = input.value.trimEnd();
  input.value = had ? `${had}\n\n${text}` : text;
  autosize(); updateComposer(); keepDraft(); input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}
const artViewBody = (a) => ({ content: String(shownContent(a) || ''), kind: a.type === 'html' ? 'html' : a.type, title: a.title, runtime: a.type === 'html' });
// A page as a PDF: the desktop app prints it to a file you choose; a browser opens it to print.
async function saveAsPdf(title, viewBody) {
  const r = await api('/api/artifact-view', { method: 'POST', body: JSON.stringify(viewBody) }).catch((e) => ({ error: e.message }));
  if (!r.url) { toast(r.error || T('Couldn’t make the page'), true); return; }
  if (window.comedyDesktop?.printPdf) {
    try {
      const out = await window.comedyDesktop.printPdf(r.url, String(title || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document');
      if (out) toast(T('Saved {0}', out));
    } catch { toast(T('It couldn’t be saved'), true); }
  }
  else { window.open(r.url, '_blank', 'noopener'); toast(T('Print it from the new tab (Ctrl+P) and choose “Save as PDF”.')); }
}
// window.comedy in HTML artifacts (lib/artifactkit.js): their data, asking the AI (you agree once per artifact),
// a comment for the AI. Only frames of the Artifacts pane are answered.
const artAskOk = new Set();
window.addEventListener('message', async (ev) => {
  const m = ev.data;
  if (!m || m.comedyArtifact !== 1) return;
  const f = [...document.querySelectorAll('iframe[data-art-html], iframe[data-art-inline]')].find((x) => x.contentWindow === ev.source);
  const s = state.current;
  const a = !f || !s ? null : f.dataset.artInline ? { ...inlineArtMsg(f.dataset.artInline)?.inlineArt } : [...(s.artifacts || [])].reverse()[+f.dataset.artHtml];
  if (!a || a.type !== 'html') return;
  const reply = (value, error) => ev.source.postMessage({ comedyArtifactReply: 1, id: m.id, value, error }, '*');
  try {
    const p = m.params || {};
    if (m.type === 'store.get' || m.type === 'store.all') { const r = await api(`/api/artifacts/data?workspace=${encodeURIComponent(s.workspace || '')}&slug=${encodeURIComponent(a.slug || '')}`); return reply(m.type === 'store.all' ? r.data : r.data?.[p.key]); }
    if (m.type === 'store.set') { await api('/api/artifacts/data', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, slug: a.slug, key: p.key, value: p.value }) }); return reply(true); }
    if (m.type === 'ask') {
      if (!artAskOk.has(a.slug) && !(await confirmDialog(T('Let “{0}” ask the AI?', a.title), T('The page wants to send this to the AI: {0}', String(p.prompt).slice(0, 300)), T('Allow')))) return reply(null, 'The user said no.');
      artAskOk.add(a.slug);
      const r = await api('/api/artifacts/ask', { method: 'POST', body: JSON.stringify({ prompt: p.prompt, title: a.title }) });
      return r.error ? reply(null, r.error) : reply(r.text);
    }
    if (m.type === 'comment') { addToBox(`${T('About the artifact “{0}”:', a.title)} ${String(p.text).slice(0, 4000)}`); toast(T('The page put a message in the box: send it if you agree.')); return reply(true); }
    reply(null, 'unknown');
  } catch (e) { reply(null, e.message); }
});
// Pictures in answers: a project's file is loaded at once; a picture on the web after a click.
function loadMdImages() {
  document.querySelectorAll('.md-img-wait:not([data-on])').forEach((el) => {
    el.dataset.on = '1';
    const src = el.dataset.img; const alt = el.dataset.alt || '';
    const show = async () => {
      const r = await api('/api/media/image', { method: 'POST', body: JSON.stringify({ workspace: state.current?.workspace || '', src }) }).catch((e) => ({ error: e.message }));
      if (r.dataUrl) { const img = document.createElement('img'); img.className = 'md-img'; img.alt = alt; img.src = r.dataUrl; el.replaceWith(img); }
      else el.textContent = `${alt || src} (${r.error || T('not shown')})`;
    };
    if (/^https?:\/\//i.test(src)) {
      let host = src; try { host = new URL(src).host; } catch { /* as written */ }
      el.innerHTML = `${esc(alt || T('Picture'))} <button class="aux-mini">${esc(T('Show Picture from {0}', host))}</button>`;
      el.querySelector('button').onclick = show;
    } else show();
  });
}
let mdImgFrame = 0;
new MutationObserver(() => { if (!mdImgFrame) mdImgFrame = requestAnimationFrame(() => { mdImgFrame = 0; loadMdImages(); }); }).observe(document.body, { childList: true, subtree: true });
// Save a reply as Word, PDF or Markdown (DocumentFunnel).
async function saveReplyAs(m, kind) {
  const title = fileTitle((String(m.content || '').match(/^#\s+(.+)$/m)?.[1] || '').replace(/[*_`~]+/g, '') || shownTitle(state.current?.title || ''), T('Reply'));
  const text = plainReply(m);
  if (kind === 'md') { download(new Blob([text], { type: 'text/markdown' }), `${title}.md`); return; }
  if (kind === 'pdf') { await saveAsPdf(title, { kind: 'document', title, content: md(text) }); return; }
  const r = await api('/api/funnel/docx', { method: 'POST', body: JSON.stringify({ title, markdown: text }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return; }
  download(new Blob([Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${title}.docx`);
}

function stopRun(id) {
  const run = state.running.get(id);
  if (run) run.ac.abort();
  // The server stops the reply and the commands too: they no longer stop when a window lets go of them.
  if (!run || run.durable) runtimeStop(id);
}

async function maybeTitle(s, model) {
  if (!unnamed(s) || !state.settings.autoTitle) return;
  const firstUser = firstAsked(s.messages);
  if (!firstUser) return;
  const fallback = titleFromMessages(s.messages, T) || 'Untitled';
  s.title = fallback; delete s.autoNamed; touch(s, true); if (state.current?.id === s.id) renderHeader();
  try {
    const reply = s.messages.find((m) => m.role === 'assistant' && m.content)?.content || '';
    const t = await complete(model, [
      { role: 'system', content: 'You write short chat titles. Reply with the title only: 2 to 6 words, no quotes, no trailing punctuation, in the language the user wrote in. Make it a little playful if it fits.' },
      { role: 'user', content: `User: ${firstUser.typed ? `${firstUser.typed}\n` : ''}${(firstUser.content || '').slice(0, 800)}\nAssistant: ${reply.slice(0, 600)}` },
    ]);
    const clean = t.replace(/<think>[\s\S]*?<\/think>/g, '').trim().split('\n')[0].replace(/[`*_#]/g, '').replace(/^(title:\s*)/i, '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/^["'“”\s]+|["'“”.\s]+$/g, '').slice(0, 60);
    if (clean && s.title === fallback) { s.title = clean; touch(s, true); if (state.current?.id === s.id) renderHeader(); }
  } catch { /* keep fallback */ }
}

// ------------------------------------------------------------------ undoing the AI's file changes (public/rewind.js)
const { revertFile, rewindChat, openRewind, noteDeliverables } = createRewind({
  api: (...a) => api(...a), esc, ic: (...a) => ic(...a), getState: () => state,
  baseName: (p) => baseName(p), isRunning: (...a) => isRunning(...a), toast: (...a) => toast(...a),
  confirmDialog: (...a) => confirmDialog(...a), openModal: (...a) => openModal(...a), closeModal: (...a) => closeModal(...a),
  touch: (...a) => touch(...a), renderAuxPane: () => renderAuxPane(), renderMessages: () => renderMessages(),
  renderAttachments: () => renderAttachments(), renderTokenMeter: () => renderTokenMeter(),
  setComposerText: (...a) => setComposerText(...a), keepBranch: (...a) => keepBranch(...a),
  userWords: (...a) => userWords(...a), agoText: (...a) => agoText(...a), uid,
});
// The Files tab's newer parts (public/filesmore.js).
const filesCtx = (s) => ({
  api, esc, T, ic, toast, confirmDialog, openModal, closeModal, backdropCloses, fmtBytes, diffHtml,
  branch: state.gitStatus?.branch || '',
  busy: () => isRunning(s.id),
  revealFolder: (dir) => api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: dir, target: 'explorer' }) }).catch((e) => toast(e.message, true)),
  rerender: async () => {
    state.gitStatus = s.noFolder ? null : await api(`/api/git-status?workspace=${encodeURIComponent(s.workspace || '')}`).catch(() => null);
    state.helperBranches = state.gitStatus?.isRepo ? await api(`/api/worktrees?workspace=${encodeURIComponent(s.workspace || '')}`).catch(() => null) : null;
    renderAuxPane();
  },
  // The AI gets the merge conflicts as your next message (sent at once when this chat is open and idle).
  askAi: (text) => { if (state.current?.id !== s.id) return toast(text); setComposerText(text); if (!isRunning(s.id)) send(); },
});

// ------------------------------------------------------------------ /context and /btw
// /context: what the next request would fill the context window with, part by part, built the way the agent loop
// builds it (systemPrompt, toolsFor, buildMessages). Estimates (about 3 characters per token): the provider counts
// exactly afterwards.
async function contextReport(s) {
  const model = modelInfo(s.model) || activeModel();
  if (!model) return T('No model available yet');
  const instr = s.mode === 'chat' ? null : await loadInstructions(s);
  const tools = toolsFor(s, model);
  const later = laterTools(s, model);
  tools.later = later;
  const sys = systemPrompt(s, model, tools, instr, later);
  const messages = buildMessages(s, model, sys);
  const wire = tools.length ? wireTools(tools, model) : [];
  const tok = (x) => (x ? estimateTokens(x) : 0);
  const lastUserForMem = [...(s.messages || [])].reverse().find((m) => m.role === 'user');
  const memPick = selectMemoriesForPrompt(memoriesFor(s), lastUserForMem ? userWords(lastUserForMem) : '', { workspace: s.noFolder ? '' : s.workspace });
  const memBlock = formatMemoriesPrompt(memPick.items, { omitted: memPick.omitted });
  const parts = {
    rules: sys.includes(instr?.content || '\u0000') ? tok(instr.content) : 0,
    custom: state.settings.instructions?.trim() && sys.includes(state.settings.instructions.trim()) ? tok(state.settings.instructions) : 0,
    memories: memBlock && sys.includes(memBlock) ? tok(memBlock) : 0,
    summary: s.summary && sys.includes(s.summary) ? tok(s.summary) : 0,
    kept: (() => { const k = compactExtras({ asked: s.asked || [], rules: s.keptRules || [], notes: s.compactNotes || null }); return k && sys.includes(k) ? tok(k) : 0; })(), // public/chatnotes.js
    catalog: later.length && sys.includes(catalogLine(later)) ? tok(catalogLine(later)) : 0,
  };
  const sysTok = tok(sys);
  const base = Math.max(0, sysTok - Object.values(parts).reduce((a, b) => a + b, 0));
  const body = messages.filter((m) => m.role !== 'system');
  const count = { user: 0, assistant: 0, tool: 0, images: 0 };
  const sum = { user: 0, assistant: 0, tool: 0, images: 0 };
  for (const m of body) {
    const imgs = (Array.isArray(m.content) ? m.content.filter((c) => c.type === 'image_url').length : 0) + (m.images?.length || 0);
    if (imgs) { count.images += imgs; sum.images += tok({ images: m.images || [], content: Array.isArray(m.content) ? m.content.filter((c) => c.type === 'image_url') : [] }); }
    const text = Array.isArray(m.content) ? m.content.filter((c) => c.type !== 'image_url').map((c) => c.text || '').join('\n') : String(m.content || '');
    const k = m.role === 'tool' ? 'tool' : m.role === 'assistant' ? 'assistant' : 'user';
    count[k]++; sum[k] += tok(text) + (m.tool_calls ? tok(m.tool_calls) : 0);
  }
  const toolsTok = tok(wire);
  const room = replyRoom(model);
  const limit = contextLimit(model);
  const used = sysTok + toolsTok + sum.user + sum.assistant + sum.tool + sum.images + room;
  const fmt = (n) => num(Math.round(n));
  const pct = (n) => `${num(Math.round((n / Math.max(1, limit)) * 1000) / 10)}%`;
  const rows = [
    [T('Base Instructions'), base], [T('Project Rules and Instructions'), parts.rules], [T('Your Custom Instructions'), parts.custom], [T('Memories ({0})', memPick.items.length), parts.memories],
    [T('Summary of Compacted Messages'), parts.summary], [T('Kept Word for Word at Compaction'), parts.kept], [T('Tools Ready ({0})', tools.length), toolsTok], [T('Tools to Load When Needed ({0})', later.length), parts.catalog],
    [T('Your Messages ({0})', count.user), sum.user], [T('AI Replies ({0})', count.assistant), sum.assistant], [T('Tool Results ({0})', count.tool), sum.tool], [T('Pictures ({0})', count.images), sum.images],
    [T('Room Kept for the Reply'), room],
  ].filter(([, n], i) => n > 0 || i === 0);
  const free = Math.max(0, limit - used);
  return [
    T('**Context for the next request** with {0}: about {1} of {2} tokens ({3}).', model.label || model.name, fmt(used), fmt(limit), pct(used)),
    '',
    `| ${T('Part')} | ${T('Tokens')} | ${T('Share')} |`, '|---|---:|---:|',
    ...rows.map(([label, n]) => `| ${label} | ${fmt(n)} | ${pct(n)} |`),
    `| **${T('Free')}** | **${fmt(free)}** | **${pct(free)}** |`,
    '',
    T('{0} until auto-compact. Estimates (about 3 characters per token); the provider counts exactly. Older tool results are shortened to one-line notes, and compaction folds the oldest messages into the summary.', shortK(untilCompact(used, compactLimit(model)))),
  ].join('\n');
}
// /btw: a side question about this chat, answered by its model from what was said, in a window. It is not added to
// the chat, and the chat's next request does not see it.
async function openBtw(s, question) {
  const model = modelInfo(s.model) || activeModel();
  if (!model) { toast('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', true); return; }
  const said = s.messages.filter((m) => (m.role === 'user' || (m.role === 'assistant' && m.content)) && !m.event).slice(-16)
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.role === 'user' ? userWords(m) : m.content).slice(0, 3000) || ' ' }));
  const sys = `You answer a quick side question about the conversation below, briefly and plainly. Use only what was said in it (and general knowledge); you have no tools. The side question is not part of the conversation.${s.summary ? `\n\nSummary of the earlier part of the conversation:\n${s.summary}` : ''}\n${aiLanguageLine(uiLang()) || ''}`;
  const ac = new AbortController();
  openModal(`<h2>Side Question</h2><p class="sub notranslate">${esc(question)}</p><div class="md btw-answer notranslate" id="btw-answer"><span class="muted i18n-ui">${esc(T('Thinking…'))}</span></div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Not added to the chat</p>
    <div class="modal-actions"><button class="btn" data-x="copy" disabled>Copy</button><button class="btn primary" data-x="close">Close</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { ac.abort(); closeModal(); };
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') { ac.abort(); closeModal(); } };
  let answer = '';
  try { answer = await complete(model, [{ role: 'system', content: sys }, ...said, { role: 'user', content: question }], { signal: ac.signal }); }
  catch (e) { if (ac.signal.aborted) return; answer = ''; const box = $('#btw-answer'); if (box) box.innerHTML = `<span class="i18n-ui">${esc(T('Couldn’t answer: {0}', e.message))}</span>`; return; }
  const box = $('#btw-answer');
  if (!box) return;
  box.innerHTML = md(String(answer || '').trim() || '…');
  const copy = $('#modal [data-x=copy]');
  if (copy) { copy.disabled = false; copy.onclick = async () => { if (await copyPlain(answer)) toast(T('Copied')); else toast(T('Couldn’t copy'), true); }; }
}

// ------------------------------------------------------------------ sending
// Whether a folder’s own hooks and servers may run, asked once, moved out of public/app.js: public/trustgate.js
const { trustGate } = createTrustGate({
  api, closeModal, esc, isNoProject, loadMcpTools, openModal, state, toast, wsKey,
});
// !command (public/shellescape.js): runs in the chat's folder through /api/shell-escape, which holds run_command's
// guards (the preset, the folders, Download Guard). No model call: the card shows the output, and the next turn
// reads it as a short note.
async function runShellEscape(s, command) {
  if (s.noFolder || !s.workspace) { toast(T('!command runs in the chat’s project folder. Pick a folder for this chat first.'), true); return; }
  const m = { id: uid(), role: 'user', content: '', shell: { command, running: true }, ts: Date.now() };
  s.messages.push(m);
  follow.on = true; renderMessages();
  const body = { sessionId: s.id, ws: s.workspace, command, preset: permOf(s), addedFolders: addedFolders(s), grants: grantsOf(s), turn: turnFor(s) };
  const post = (extra = {}) => api('/api/shell-escape', { method: 'POST', body: JSON.stringify({ ...body, ...extra }) }).catch((e) => ({ ok: false, error: e.message }));
  let r = await post();
  if (!r.ok && r.needsConfirmation) {
    if (permOf(s) !== 'dontask' && await confirmDialog(T('Run this command?'), `$ ${command}\n\n${r.error || ''}`, T('Run'))) {
      const a = await api('/api/approvals', { method: 'POST', body: JSON.stringify({ sessionId: s.id, tool: 'run_command', args: { command }, decision: 'once', by: 'user' }) }).catch(() => null);
      r = a?.id ? await post({ approval: a.id }) : { ok: false, error: T('It didn’t work.') };
    } else r = { ok: false, declined: true };
  }
  if (r.declined) { s.messages = s.messages.filter((x) => x !== m); $('#input').value = `!${command}`; autosize(); renderMessages(); return; }
  if (r.ok) {
    m.shell = { command, code: r.code ?? null, ms: r.ms || 0, ...(r.timedOut ? { timedOut: true } : {}), stdout: String(r.stdout || '').slice(0, 20000), stderr: String(r.stderr || '').slice(0, 20000) };
    m.content = shellContextNote({ command, stdout: r.stdout, stderr: r.stderr, code: r.code, timedOut: r.timedOut });
  } else {
    m.shell = { command, error: r.error || T('It didn’t work.') };
    m.content = `[Shell] $ ${command}\nnot run: ${m.shell.error}`;
  }
  touch(s, true); renderMessages();
}
// opts.queue: Enter or a pick from the / menu. While a reply is being written that never stops it: the message waits
// and is sent when the reply is done. Only the Stop button (or Esc) stops a reply.
async function send(opts = {}) {
  const s = state.current;
  if (!s) return;
  clearGhost();
  // A queued message (opts.text) goes as it is, with no attachments: the box, with what you are typing now, stays.
  const fromBox = typeof opts.text !== 'string';
  const input = fromBox ? $('#input') : { value: opts.text };
  const boxAtts = fromBox ? state.attachments : [];
  const boxQuotes = fromBox ? (state.quotes || []) : [];
  // A command that doesn't exist: the menu says so and offers the ones it may have meant; nothing is sent by itself.
  if (fromBox && !opts.anyway && !opts.steer && (!isRunning(s.id) || opts.queue === true) && looksUnknown(input.value) && await unknownCommand(s, input.value)) return;
  if (fromBox) noteCommand(commandOf(input.value)?.name);
  if (isRunning(s.id)) {
    if (opts.queue !== true && !opts.steer) { stopRun(s.id); return; }
    const waiting = input.value.trim();
    if (!waiting) return;
    // A question of the AI waits (ask_user): what you type here is your answer to it.
    if (!/^\//.test(waiting) && answerAsk(s, waiting)) { input.value = ''; hideSlash(); updateComposer(); keepDraft(); return; }
    // Files and quotes only go with a message of their own: they stay in the box with its text.
    if (boxAtts.length || boxQuotes.length) { toast(T('Files and quotes go along once this reply is done. Your message stays in the box: press Enter again then, or remove them to send only the text now.')); return; }
    // The pull request question waits under the answer: going on with something else is "Not Now".
    for (const [id, answer] of state.running.get(s.id)?.pending || []) if (s.messages.some((m) => m.prAsk && m.toolCalls?.[0]?.id === id)) answer('');
    // The AI sleeps on a timer: a message wakes it and reaches it at once, instead of waiting for the reply to end
    // (what it waits for may be done already).
    if (isAsleep(s.id) && !opts.steer && !/^\//.test(waiting)) {
      const run = state.running.get(s.id); const d = { kind: 'message', text: waiting };
      (run.steer ||= []).push(d);
      if (run.durable) inboxAdd(s.id, d);
      input.value = ''; hideSlash(); updateComposer(); keepDraft();
      wake(api, s.id, 'message');
      toast('Woke the AI up: it reads your message now.');
      return;
    }
    // Ctrl+Enter, "/steer …" or "/inject …" reach the running turn at its next step (public/steering.js): no Stop.
    // Plain Enter does the same for a job with steps (joinsJob): what it is doing is finished first, then it reads your
    // message, and something new goes on its task list. A plain reply, or Settings → General, keeps it for after the reply.
    const d = parseDelivery(waiting) || (opts.steer ? { kind: 'steer', text: waiting } : joinsJob({ text: waiting, mode: s.mode, when: state.settings.midJobSend }) ? { kind: 'message', text: waiting } : null);
    if (d) {
      if (!d.text) { toast(T('/steer or Ctrl+Enter: the AI reads it at its next step. /inject: context only.')); return; }
      const run = state.running.get(s.id);
      (run.steer ||= []).push(d);
      if (run.durable) inboxAdd(s.id, d); // (kept on the server too: a window that picks the turn up still has it)
      input.value = ''; hideSlash(); updateComposer(); keepDraft();
      if (isAsleep(s.id)) wake(api, s.id, 'message');
      if (d.kind === 'message') { if (run.pending.size) toast(T('The AI waits for your OK first. It reads your message after that.')); return; } // (the row above the box says the rest)
      toast(d.kind === 'inject' ? 'Added: the AI reads it as context at its next step.' : 'Steering: the AI reads it at its next step.');
      return;
    }
    const list = (state.queued ||= new Map()).get(s.id) || [];
    list.push(waiting);
    state.queued.set(s.id, list);
    input.value = ''; hideSlash(); updateComposer(); queueChanged(s.id);
    toast(list.length > 1 ? T('Queued ({0} waiting): they send one by one when this reply is done.', list.length) : 'Queued: it sends as soon as this reply is done.');
    return;
  }
  let text = input.value.trim();
  const idle = parseDelivery(text); // nothing runs: /inject waits for the next message, /steer is an ordinary one
  if (idle) {
    if (!idle.text) { toast(T('/steer or Ctrl+Enter: the AI reads it at its next step. /inject: context only.')); return; }
    if (idle.kind === 'inject') {
      (state.injected ||= new Map()).set(s.id, [...(state.injected.get(s.id) || []), idle]);
      input.value = ''; autosize(); hideSlash(); keepDraft(); updateComposer();
      toast('Kept as context for your next message.');
      return;
    }
    text = idle.text;
  }
  if (boxAtts.some((a) => a.loading)) { toast('Hold on, still reading your files…'); return; }
  if (!text && !boxAtts.length) return;
  const rawInput = text;
  const bang = boxAtts.length ? null : parseShellEscape(text);
  if (bang) { input.value = ''; autosize(); hideSlash(); keepDraft(); await runShellEscape(s, bang.command); return; }
  let memText; // what the user wrote themselves, when a skill or slash command expanded it (auto-memory reads only this)
  const viaStudio = studioSlash(text);
  if (viaStudio === '') return;
  if (viaStudio) text = viaStudio;
  const viaMod = await modCommand(s, text);
  if (viaMod === '') { input.value = ''; autosize(); hideSlash(); keepDraft(); return; }
  if (viaMod) { memText = rawInput.replace(/^\/\S*\s*/, ''); text = viaMod; }
  const viaExt = viaMod ? null : await extCommand(s, text);
  if (viaExt === '') { input.value = ''; autosize(); hideSlash(); keepDraft(); return; }
  if (viaExt) { memText = rawInput.replace(/^\/\S*\s*/, ''); text = viaExt; }
  const viaMcp = (viaMod || viaExt) ? null : await mcpPromptText(s, text);
  if (viaMcp === '') return;
  if (viaMcp) { memText = rawInput.replace(/^\/\S*\s*/, ''); text = viaMcp; }
  // What a mod, an extension or an MCP server answered is a message for the AI, also when it starts with "/": only you
  // can run a command (an MCP prompt that says "/perm turbo" changes nothing).
  const expanded = !!(viaMod || viaExt || viaMcp);
  const skill = expanded ? null : findSkill(text);
  if (skill) {
    const extra = text.slice(skill.name.length + 1).trim();
    // $ARGUMENTS in a command is what follows the command.
    text = /\$ARGUMENTS\b/.test(skill.prompt) ? skill.prompt.replace(/\$ARGUMENTS\b/g, () => extra) : extra ? `${skill.prompt}\n\n${extra}` : skill.prompt;
    memText = extra;
  } else if (!expanded && text.startsWith('/')) {
    if (/^\/(?:new|clear)\s*$/i.test(text)) input.value = ''; // (the chat you leave does not keep "/new" as its draft)
    const slashRes = await runSlash(text);
    if (slashRes === true) {
      input.value = ''; autosize(); hideSlash(); keepDraft();
      // A command that took no files leaves them in the box. A mode or a model is only a switch: they go with what you write next.
      if (boxAtts.length && state.current?.id === s.id && !/^\/(?:plan|agent|chat|goal|boost|mode|think|effort|fast|ratio|models?|perm|style|skills|offline|help|edit)\b/i.test(text)) toast(T('{0} doesn’t use attached files, so they are still in the message box.', text.split(/\s/)[0]));
      return;
    }
    if (typeof slashRes === 'string' && slashRes) { text = slashRes; memText = rawInput.replace(/^\/\S*\s*/, ''); }
  }
  if (!activeModel()) { toast('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', true); return; }

  if (await trustGate(s) === false) return; // a folder with its own hooks, MCP servers or extensions asks once (lib/trust.js)
  if (mods.count) mods.emit('message', { chat: chatView(s), text: rawInput.slice(0, 20000) });
  // Your hooks (lib/hooks.js): SessionStart on a chat's first message, UserPromptSubmit on every one. A hook can
  // stop the message (it stays in the box) or hand the AI a note that goes with it.
  const hookNote = [];
  // The chat's folder changed since its last message: your CwdChanged hooks first.
  if (s.hookCwd !== undefined && s.hookCwd !== (s.workspace || '')) await runHooksFor(s, 'CwdChanged', { old_cwd: s.hookCwd, new_cwd: s.workspace || '' });
  s.hookCwd = s.workspace || '';
  for (const ev of s.messages.some((m) => m.role === 'user') ? ['UserPromptSubmit'] : ['SessionStart', 'UserPromptSubmit']) {
    const h = await runHooksFor(s, ev, { prompt: text });
    if (h?.decision === 'block') { toast(T('A hook stopped this message: {0}', h.reason), true); return; }
    if (h?.context?.length) hookNote.push(...h.context);
  }
  // Files the message names that are in the working folder go with it as a note (server.js namedFiles): "math.js
  // has a bug" is this folder's math.js, not the mathjs library gemma4:e4b went looking for on the web.
  let localNote = '';
  if (s.workspace && !s.noFolder && /[\w-]\.[A-Za-z]/.test(text)) {
    try { localNote = (await api('/api/fs/named', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, text }) })).note || ''; } catch { /* no note */ }
  }
  const wasEditing = fromBox && !!state.editing;
  if (wasEditing) {
    const i = s.messages.findIndex((m) => m.id === state.editing);
    if (i >= 0) await rewindChat(s, state.editing, { offer: true }); // the files the old answers changed can go back too
    if (i >= 0) { keepBranch(s, i); s.messages.splice(i); } // the old version stays, as a branch
    state.editing = null;
  }
  const model = activeModel();
  const isBlindVisual = (a) => !hasCap(model, 'vision') && (a.kind === 'image' || (a.kind === 'video' && a.frames?.length));
  const atts = boxAtts.map(({ loading, progress, ...a }) => (isBlindVisual(a) ? { ...a, vision: visionOn(a, s) } : a));
  // Each picture keeps the number it is sent with (Image 1, Image 2…), whatever happens to earlier messages later.
  const picNos = numberImages(s.messages, atts);
  for (const a of atts) if (a.kind === 'image') a.no = picNos.get(a);
  if (atts.some(isBlindVisual)) {
    toast(atts.some((a) => isBlindVisual(a) && !a.vision)
      ? `${model.name} can’t see images. Turn on built-in vision on the attachment, or pick a model with the “vision” badge.`
      : `${model.name} can’t see images, so Comedy Harness’s built-in vision will describe them (not 100% accurate).`);
  }
  s.messages.push({ id: uid(), role: 'user', content: text, attachments: atts, ts: Date.now(), ...(memText !== undefined && memText !== text ? { memText, typed: rawInput.slice(0, 200) } : {}), ...(hookNote.length ? { hookNote: hookNote.join('\n\n').slice(0, 8000) } : {}), ...(localNote ? { localNote } : {}), ...(boxQuotes.length ? { quotes: boxQuotes.map((q) => ({ ...q })) } : {}) });
  s.model ||={ provider: model.provider, name: model.name };
  noteModelPicked(model); // the next new chat starts with it
  if (fromBox) {
    state.attachments = []; state.quotes = [];
    input.value = ''; autosize(); renderAttachments(); renderQuotes(); hideSlash();
    if (wasEditing) restoreDraft(s); else dropDraft(s.id); // sent: nothing left to keep (after an edit, your parked draft comes back)
  }
  touch(s, true);
  follow.on = true; // sending brings you back to the bottom, and the reply is followed from there
  renderMessages();
  await runTurn(s);
}
// One of your messages back in the box, to change it and send it again (the old version stays, as a branch). text: what
// to write instead, from "/edit new words".
function editMessage(s, m, text = '') {
  if (state.current !== s) return;
  const input = $('#input');
  keepDraft(); state.editing = m.id; input.value = text || m.content || ''; state.attachments = (m.attachments || []).map((a) => ({ ...a, id: uid() }));
  renderAttachments(); autosize(); input.focus(); updateComposer();
}
// ↑ in an empty box: the message you sent last in this chat, to send again or change. ↑ again: the one before it; ↓ goes
// back towards the newest and then to an empty box. It steps on only while the text is as it was brought back, so in a
// text you are changing the arrows move the cursor as always.
let sentWalk = null; // { id, back, text }
function walkSent(input, step) {
  const s = state.current; if (!s) return false;
  const on = sentWalk?.id === s.id && input.value === sentWalk.text && !!input.value;
  if (on ? input.selectionStart !== input.value.length || input.selectionEnd !== input.value.length : input.value || step < 0) return false;
  const sent = s.messages.filter((m) => m.role === 'user' && !m.wake && (!m.hidden || m.compacted)).map((m) => (m.shell ? `!${m.shell.command || ''}` : String(m.content || ''))).filter((t, i, all) => t.trim().length > 1 && t !== all[i + 1]);
  const back = on ? sentWalk.back + step : 0;
  if (back >= sent.length) return on;
  clearGhost();
  sentWalk = back < 0 ? null : { id: s.id, back, text: sent[sent.length - 1 - back] };
  input.value = sentWalk?.text || ''; input.selectionStart = input.selectionEnd = input.value.length;
  autosize(); updateComposer(); keepDraft();
  return true;
}
// The AI's question that waits for an answer (ask_user), answered with words typed in the message box: they count as
// your own answer, with what you had picked on its card. False when no question waits.
function answerAsk(s, text) {
  const run = state.running.get(s.id); if (!run?.pending?.size) return false;
  const tc = s.messages.filter((m) => !m.prAsk).flatMap((m) => m.toolCalls || []).find((t) => t.name === 'ask_user' && run.pending.has(t.id)); if (!tc) return false;
  const specs = askSpecs(tc.args || {}); const done = run.pending.get(tc.id);
  if (specs.length > 1) {
    const st = askManyState(tc, specs); const answers = specs.map((sp, i) => askManyAnswer(sp, st, i));
    askMany.delete(tc.id);
    if (answers.some(Boolean)) { tc.answers = answers; done(`${askAnswersText(specs, answers)}\nThe user also wrote: ${text}`); } else done(text);
    return true;
  }
  const picks = [...(askPicks.get(tc.id) || [])]; askPicks.delete(tc.id);
  done(askAnswerText(specs[0] || askSpec(tc.args || {}), picks, text));
  return true;
}
// A queued message goes out by itself, without touching what is in the box now.
function sendQueued(s, text) { if (state.current?.id === s.id && String(text || '').trim()) send({ text }); }
// Retry: the last answer again, the old one kept as a branch (< 1/2 >). With a model (Retry with…, the arrow beside
// Retry), the chat switches to that model first, so the new answer and the ones after it come from it.
function retryAnswer(s, model = null) {
  if (!s || isRunning(s.id)) return;
  // A message you were changing is let go of (your parked draft comes back): else the next thing you send would
  // replace it, and everything after it.
  if (state.current === s && state.editing) { state.editing = null; restoreDraft(s); updateComposer(); }
  if (model) { s.model = { provider: model.provider, name: model.name }; noteModelPicked(model); touch(s, false, true); renderModelButton(); }
  const lastUser = s.messages.map((x) => x.role).lastIndexOf('user');
  // The answer being replaced may have changed files: they can go back first, so the new one starts clean.
  (lastUser >= 0 ? rewindChat(s, s.messages[lastUser].id, { offer: true }) : Promise.resolve()).finally(() => {
    keepBranch(s, lastUser + 1); // the old answer stays, as a branch
    s.messages.splice(lastUser + 1);
    renderMessages(); runTurn(s);
  });
}
// The models to retry with: the recently used ones first, then the rest, without the one that wrote this answer.
function retryWithMenu(anchor, s, m) {
  const cur = m.model || s.model;
  const pool = [...(state.settings.recentModels || []).map((r) => physicalModels().find((x) => x.provider === r?.provider && x.name === r?.name)).filter(Boolean), ...physicalModels()];
  const seen = new Set(); const items = [];
  for (const x of pool) {
    const k = modelKey(x);
    if (seen.has(k) || (cur && x.provider === cur.provider && x.name === cur.name)) continue;
    seen.add(k);
    items.push({ model: x, label: x.label || x.name, desc: x.provider === 'ollama' ? 'Ollama' : providerName(x.provider), nt: true });
    if (items.length >= 14) break;
  }
  if (!items.length) { toast(T('There is no other model to retry with.')); return; }
  items.unshift({ head: T('Retry with Another Model') });
  anchor.id ||= `retry-with-${m.id}`; // (the menu knows its button by id: a second click closes it)
  popMenu(anchor, items, (it) => retryAnswer(s, it.model), { cls: 'retry-pop' });
}

// Next-message suggestion (public/ghost.js): grey text in the empty box after a reply; Tab puts it in the box.
const INPUT_PH = 'Ask anything, paste a link, @ to mention, / for actions';
var ghost = null; // { id: chat id, text, ac } (var: newChat may run before this line on start)
function clearGhost() {
  if (!ghost) return;
  ghost.ac?.abort();
  const input = $('#input');
  if (ghost.text && input) { input.setAttribute('placeholder', INPUT_PH); input.classList.remove('ghosting'); }
  ghost = null;
}
async function suggestNext(s, model) {
  clearGhost();
  if (!ghostWanted(state.settings, model) || s.subagent || state.current?.id !== s.id) return;
  const msgs = ghostMessages(s.messages);
  if (!msgs) return;
  const g = ghost = { id: s.id, text: '', ac: new AbortController() };
  const timer = setTimeout(() => g.ac.abort(), 20000);
  let text = '';
  try { text = cleanGhost(await complete(model, msgs, { signal: g.ac.signal }), [...s.messages].reverse().find((x) => x.role === 'user')?.content); } catch { /* no suggestion this time */ }
  clearTimeout(timer);
  const input = $('#input');
  if (ghost !== g) return;
  if (!text || !input || state.current?.id !== s.id || isRunning(s.id) || input.value || state.attachments?.length) { ghost = null; return; }
  g.text = text;
  input.setAttribute('placeholder', `${text}  ·  Tab`);
  input.classList.add('ghosting');
}

function updateComposer() {
  const s = state.current;
  const running = s && isRunning(s.id);
  const btn = $('#send-btn');
  btn.innerHTML = ic(running ? 'stop' : 'up');
  btn.title = running ? 'Stop (Esc)' : 'Send (Enter)';
  btn.classList.toggle('stop', !!running);
  blockCascadeButton(!!running);
  if (state.attachments.length) renderAttachments(); // warnings depend on the chosen model
  renderQueue(); // its rows say whether they send by themselves (a reply is running) or wait
  const queued = s && state.queued?.get(s.id);
  const firstQ = queued?.[0] || '';
  const shortQ = firstQ.length > 40 ? `${firstQ.slice(0, 40)}…` : firstQ;
  $('#hint-text').textContent = state.editing ? 'Editing a message: sending replaces it and everything after it · Esc to cancel'
    : running && queued?.length > 1 ? T('Queued: “{0}” and {1} more send when this reply is done · ↑ edits the last · Esc stops the reply', shortQ, queued.length - 1)
    : running && queued?.length ? T('Queued: “{0}” sends when this reply is done · ↑ edits it · Esc stops the reply', shortQ)
    : running && goingIn(s).at(-1)?.kind === 'message' ? T('“{0}” reaches the AI after this step · ↑ edits it · Esc stops the reply', shortText(goingIn(s).at(-1).text))
    : running && state.running.get(s.id)?.steer?.length ? T('Steering: “{0}” reaches the AI at its next step · Esc stops the reply', shortText(userSteerText(state.running.get(s.id).steer)))
    : running && joinsJob({ text: 'x', mode: s.mode, when: state.settings.midJobSend }) ? T('Working… Esc heckles it off stage · Enter sends it a message: it reads it after this step')
    : running ? 'Working… Esc heckles it off stage · Enter queues your next message · Ctrl+Enter steers it now'
    : s && state.injected?.get(s.id)?.length ? T('Context kept for your next message: “{0}”', shortText(userSteerText(state.injected.get(s.id))))
      : s?.messages.length ? 'Enter to send · Shift+Enter for a new line' : 'Enter to send · drop files anywhere · / for actions · @ for files, notes, skills, chats';
}

// ------------------------------------------------------------------ slash commands
// The commands themselves are listed in public/commands.js, for the app, the terminal and IDEs alike.
// Slash shortcuts for the AI's built-in tools. Returns the plain request to send, '' when something is missing, or null when it is not one of these.
function studioSlash(text) {
  const m = String(text || '').match(/^\/(roll|dice|flip|coin|calc|calculate|math|palette|colors|colours|ocr|readtext|ppt|pptx|slides|presentation|doc|docx|word|sheet|xlsx|excel|note|notes|obsidian)(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const cmd = m[1].toLowerCase(); const arg = (m[2] || '').trim();
  if (['note', 'notes', 'obsidian'].includes(cmd)) {
    if (!arg) return 'Create an Obsidian note';
    // "/note add "x" to Garden Plan", "/note link A and B", "/note search stakes": the same words as a sentence about the vault.
    if (/^(add|append|put|insert|link|connect|search|find|look|which|list|show|read|open|summari[sz]e|what|update)\b/i.test(arg)) return `In my Obsidian vault: ${arg}`;
    return `Create an Obsidian note about ${arg}`;
  }
  if (['roll', 'dice'].includes(cmd)) { const a = arg.replace(/^(?:a |an |the )?(?:dice|die)\b\s*/i, ''); return a ? `Roll ${/^\d+$/.test(a) ? `d${a}` : a}` : 'Roll a dice'; }
  if (['flip', 'coin'].includes(cmd)) { const n = arg.match(/\d+/)?.[0]; return n && Number(n) > 1 ? `Flip ${n} coins` : 'Flip a coin'; }
  if (['calc', 'calculate', 'math'].includes(cmd)) { if (!arg) { toast('Add what to calculate, like /calc 15% of 240'); return ''; } return `Calculate ${arg}`; }
  if (['palette', 'colors', 'colours'].includes(cmd)) return `Detect every color palette in the image${arg ? `. ${arg}` : ''}`;
  if (['ocr', 'readtext'].includes(cmd)) return `Read the text in this image (image to text)${arg ? `. ${arg}` : ''}`;
  if (['ppt', 'pptx', 'slides', 'presentation'].includes(cmd)) return arg ? `Create a presentation about ${arg}` : 'Create a presentation';
  if (['doc', 'docx', 'word'].includes(cmd)) return arg ? `Create a Word document about ${arg}` : 'Create a Word document';
  return arg ? `Create an Excel spreadsheet for ${arg}` : 'Create an Excel spreadsheet';
}
async function runSlash(text) {
  const [typed, ...rest] = text.split(/\s+/);
  const cmd = findCommand(typed)?.c || typed; // (/title is /rename, /effort is /think)
  const arg = rest.join(' ').trim();
  const s = state.current;
  switch (cmd) {
    case '/new': newChat(); return true;
    case '/chess': chessSlash(s, arg); return true;
    case '/block-cascade': openBlockCascade(); return true;
    case '/cli': openCli(); return true;
    case '/env': openEnvironments(s); return true;
    case '/skills': openSkills(); return true;
    case '/offline': openOfflineList(); return true;
    case '/update': updateEverything(); return true;
    case '/retry':
      if (!s.messages.some((m) => m.role === 'user')) { toast(T('Nothing to answer again yet')); return true; }
      setTimeout(() => retryAnswer(s)); return true; // (after this command has left the box)
    case '/edit': {
      const last = s.messages.filter((m) => m.role === 'user' && !m.hidden && !m.shell && !m.harness).pop();
      if (!last) { toast(T('There is no message of yours to change yet.')); return true; }
      setTimeout(() => editMessage(s, last, arg)); return true;
    }
    case '/trace': {
      const last = s.messages.filter((m) => m.role === 'assistant' && !m.hidden && !m.streaming).pop();
      if (!last) { toast(T('No answer to show the steps of yet.')); return true; }
      traceOpen.add(last.id); updateMessageEl(s, last);
      $(`#m-${CSS.escape(last.id)}`)?.scrollIntoView({ block: 'end' });
      return true;
    }
    case '/archive': case '/unarchive':
      if (!s.messages.length) { toast(T('This chat is still empty.')); return true; }
      await setArchived([s.id], cmd === '/archive'); return true;
    case '/tag': {
      if (!s.messages.length) { toast(T('This chat is still empty.')); return true; }
      if (!arg) { editTags(s.id); return true; }
      const now = state.sessions.find((x) => x.id === s.id)?.tags || [];
      const t = arg.replace(/^-/, '').trim().replace(/^#/, '').toLowerCase();
      const tags = arg.startsWith('-') ? now.filter((x) => x.toLowerCase() !== t) : [...new Set([...now, ...parseTags(arg)])];
      const r = await api('/api/sessions/tag', { method: 'POST', body: JSON.stringify({ id: s.id, tags }) }).catch((e) => ({ error: e.message }));
      if (r.error) { toast(r.error, true); return true; }
      patchChatMeta(s.id, { tags: r.tags || [] }); renderSidebar();
      toast((r.tags || []).length ? T('Tags: {0}', r.tags.join(', ')) : T('No tags on this chat now'));
      return true;
    }
    case '/perm': {
      const want = ({ turbo: 'all', 'dont-ask': 'dontask', dont_ask: 'dontask', 'auto-read': 'reads' })[arg.toLowerCase()] || arg.toLowerCase();
      if (!want) { toast(T('Permission now: {0}. Choose one of: {1}', T(PERMS[permOf(s)]?.label || permOf(s)), PERM_WORDS)); return true; }
      if (!PERMS[want]) { toast(T('There is no preset called {0}. Choose one of: {1}', arg, PERM_WORDS), true); return true; }
      s.permission = want; delete s.permissionByMode; // (this chat only; the Permissions menu also changes the default)
      touch(s, false, true); renderHeader();
      toast(T('Permission for this chat: {0}', T(PERMS[want].label)));
      return true;
    }
    case '/style': {
      const want = arg.toLowerCase();
      const words = ['default', ...Object.keys(OUTPUT_STYLES)].join(', ');
      if (!want) { toast(T('Style now: {0}. Choose one of: {1}', state.settings.outputStyle || 'default', words)); return true; }
      if (want !== 'default' && !OUTPUT_STYLES[want]) { toast(T('There is no style called {0}. Choose one of: {1}', arg, words), true); return true; }
      await putSettings({ outputStyle: want === 'default' ? '' : want });
      toast(T('Answers are written in this style now: {0}', want));
      return true;
    }
    case '/model': {
      if (!arg) { $('#model-btn').click(); return true; }
      const q = arg.toLowerCase(); const ref = (m) => `${m.provider}:${m.name}`.toLowerCase();
      const hits = allModels().filter((m) => [m.name.toLowerCase(), ref(m), String(m.label || '').toLowerCase()].includes(q));
      const near = hits.length ? hits : allModels().filter((m) => `${ref(m)} ${m.label || ''}`.toLowerCase().includes(q));
      if (near.length !== 1 && !hits.length) { toast(near.length ? T('{0} models match {1}. Type more of the name.', near.length, arg) : T('There is no model called {0}.', arg), true); return true; }
      const m = near[0];
      s.model = { provider: m.provider, name: m.name }; delete s.fastFrom; noteModelPicked(m); touch(s, false, true); renderModelButton();
      toast(T('Model: {0}', m.label || m.name));
      return true;
    }
    case '/doctor': openDoctor(s); return true;
    case '/focus': toggleFocusMode(); return true;
    case '/fork':
      if (!s.messages.length) { toast(T('Nothing to fork yet')); return true; }
      forkChat(s); return true;
    case '/pr': {
      if (s.noFolder || !s.workspace) { toast(T('Pick a folder with a GitHub repository first.')); return true; }
      const a = arg.toLowerCase();
      const n = Number(a.replace(/^#/, ''));
      if (Number.isInteger(n) && n > 0) openGitHubModal(gitCtx(s), 'prs', n);
      else openGitHubModal(gitCtx(s), ['issues', 'actions', 'repos'].includes(a) ? a : a === 'runs' ? 'actions' : 'prs');
      return true;
    }
    case '/autofix-pr': {
      const n = Number(arg.replace(/^#/, '')) || 0;
      const fallback = `Use find_guide("autofix-pr"), then use github_checks to look at the CI checks of ${n ? `pull request #${n}` : 'the pull request for this branch'} and fix what fails.`;
      if (s.noFolder || !s.workspace) return fallback;
      try {
        const was = state.prWatches?.get(s.id);
        const r = await api('/api/github/watch', { method: 'POST', body: JSON.stringify({ chatId: s.id, workspace: s.workspace, ...(n ? { number: n } : {}), autoFix: true, autoArchive: !!was?.autoArchive }) });
        syncWatchState(s.id, r.watch || null);
        toast(T('Watching PR #{0}: auto-fix is on', r.watch?.number || n));
        return true;
      } catch (e) { toast(e.message, true); return fallback; }
    }
    case '/loop': {
      const [first, ...more] = arg.split(/\s+/);
      const sub = (first || '').toLowerCase();
      if (!sub || sub === 'list') {
        const loops = listSessionLoops(s.id);
        if (!loops.length) { toast(T('No loops in this chat. Start one: /loop 5m prompt')); return true; }
        s.messages.push({ id: uid(), role: 'assistant', content: `**${T('Loops in This Chat')}**\n\n${loops.map((l) => `- \`${l.id}\` · ${l.interval} · ${l.runs}/${l.maxRuns} — ${l.prompt.replace(/\s+/g, ' ').slice(0, 120)}`).join('\n')}\n\n${T('Stop one with /loop stop id, or all with /loop stop all.')}`, toolCalls: [], model: { name: 'loop' }, ts: Date.now(), direct: true });
        touch(s); renderMessages(); return true;
      }
      if (sub === 'stop') {
        const n = stopSessionLoop(more[0] || 'all', s.id);
        toast(n ? many(n, 'Stopped 1 loop', 'Stopped {0} loops') : T('No loop to stop'));
        return true;
      }
      let prompt = more.join(' ').trim();
      if (!parseLoopInterval(first) || !prompt) { toast(T('Use it like this: /loop 5m check the build'), true); return true; }
      if (prompt.startsWith('/') && !prompt.startsWith('/loop')) { const x = await runSlash(prompt); if (typeof x === 'string' && x) prompt = x; else if (x === true) return true; }
      try {
        const e = startSessionLoop(s.id, first, prompt);
        toast(T('Loop {0} started: every {1}', e.id, e.interval));
      } catch (err) { toast(err.message, true); return true; }
      return prompt; // the first run is now
    }
    case '/branch': {
      if (!arg) { openAux('files'); return true; }
      if (s.noFolder || !s.workspace) { toast(T('Pick a folder with a Git repository first.')); return true; }
      if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return true; }
      try {
        await api('/api/git/switch-branch', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, branch: arg }) });
        prCache.delete(normWs(s.workspace));
        state.gitStatus = await api(`/api/git-status?workspace=${encodeURIComponent(s.workspace)}`).catch(() => state.gitStatus);
        toast(T('Switched to {0}', arg));
        renderHeader(); schedulePrPill(true);
      } catch (e) { toast(e.message, true); }
      return true;
    }
    case '/diff': openAux('files'); return true;
    case '/add-dir': {
      let p = arg.replace(/^["']|["']$/g, '');
      if (!p) {
        const picked = await pickFolderNative(s.workspace || '', 'folder');
        if (picked === undefined) { toast(T('Put the folder’s path after the command: /add-dir path')); return true; }
        if (!picked) return true;
        p = picked;
      }
      if (normWs(p) === normWs(s.workspace) || (s.addedFolders || []).some((x) => normWs(x) === normWs(p))) { toast(T('This chat already works in {0}.', p)); return true; }
      s.addedFolders = [...(s.addedFolders || []), p];
      touch(s, false, true); renderHeader();
      toast(T('Added {0}', baseName(p) || p));
      return true;
    }
    case '/code-review': return `Use find_guide("code-review") and review the changes${arg ? ` (${arg})` : ''}.`;
    case '/security-review': return `Use find_guide("security-review") and audit the changes${arg ? ` (${arg})` : ''}.`;
    case '/simplify': return `Use find_guide("simplify") and review the recently changed code for clarity and unnecessary complexity${arg ? ` (${arg})` : ''}.`;
    case '/verify': return `Use find_guide("verify") and verify the project end-to-end${arg ? ` (${arg})` : ''}.`;
    case '/init': return 'Use find_guide("init-project") to inspect this repository and create or update its project instructions file (COMEDY.md / AGENTS.md).';
    case '/deep-research': return `Use find_guide("deep-research") and investigate: ${arg || 'the current question'}.`;
    case '/copy': {
      const last = [...s.messages].reverse().find((m) => m.role === 'assistant' && String(m.content || '').trim());
      if (!last) { toast(T('No assistant reply to copy yet')); return true; }
      try { await navigator.clipboard.writeText(last.content); toast(T('Copied last reply')); } catch (e) { toast(e.message, true); }
      return true;
    }
    case '/status': {
      const m = modelInfo(s.model) || activeModel();
      const env = chatEnvironment(s);
      const watch = state.prWatches?.get(s.id);
      const loops = listSessionLoops(s.id);
      const branch = state.gitStatus?.isRepo ? state.gitStatus.branch : '';
      const lines = [
        `- **${T('Model')}:** ${m ? `\`${m.name}\`` : T('none yet')}${s.think ? ` · ${T('thinking')} ${s.think}` : ''}`,
        `- **${T('Mode')}:** ${T(MODES[s.mode]?.label || s.mode)} · ${T('permission')} ${T(PERMS[permOf(s)]?.label || permOf(s))}`,
        `- **${T('Folder')}:** ${s.noFolder || !s.workspace ? T('none') : `\`${s.workspace}\``}${env ? ` · ${T('environment')} ${env.name}` : ''}${s.checkoutMode && s.checkoutMode !== 'local' ? ` · ${T(CHECKOUT_MODES[s.checkoutMode] || s.checkoutMode)}` : ''}`,
        ...(s.addedFolders?.length ? [`- **${T('Extra Folders')}:** ${s.addedFolders.map((x) => `\`${x}\``).join(', ')}`] : []),
        ...(branch ? [`- **${T('Branch')}:** \`${branch}\``] : []),
        `- **${T('PR Watch')}:** ${watch ? `#${watch.number}${watch.autoFix ? ` · ${T('auto-fix')}` : ''}${watch.autoArchive ? ` · ${T('auto-archive')}` : ''}${{ pass: ` · ${T('Checks Passing')}`, fail: ` · ${T('Checks Failing')}`, pending: ` · ${T('Checks Running')}` }[watch.checks?.overall] || ''}` : T('off')}`,
        `- **${T('Loops')}:** ${loops.length ? loops.map((l) => `\`${l.id}\` ${l.interval}`).join(', ') : T('none')}`,
      ];
      s.messages.push({ id: uid(), role: 'assistant', content: `**${T('Status')}**\n\n${lines.join('\n')}`, toolCalls: [], model: { name: 'status' }, ts: Date.now(), direct: true });
      touch(s); renderMessages(); return true;
    }
    case '/reload-skills': {
      try {
        const [cfg] = await Promise.all([api('/api/settings'), loadSkillsFor(s, true), Promise.resolve(loadStudioGuides()).catch(() => {})]);
        state.settings = cfg; state.projects = cfg.projects || state.projects;
        toast(T('Reloaded skills and customizations'));
      } catch (e) { toast(e.message, true); }
      renderAuxPane();
      return true;
    }
    case '/compact': await compact(s, arg); return true;
    case '/handoff': openHandoff(s, arg); return true;
    case '/tree': openTree(s); return true;
    case '/cost': {
      const u = s.usage;
      const m = physicalModelFor(s) || modelInfo(s.model) || activeModel();
      const local = isLocalModel(m);
      // A price for the model (Settings' own, or the models.dev catalog's: server.js pricingFor), when the provider gives no cost.
      const price = !local && u?.calls && typeof u.cost !== 'number' && m ? (await api(`/api/models-catalog/price?provider=${encodeURIComponent(m.provider)}&model=${encodeURIComponent(m.name)}`).catch(() => null))?.price : null;
      const est = price ? usageCostUsd(m, u, { [`${m.provider}:${m.name}`]: price }) : 0;
      const noPrice = () => `${T('Cost: {0} doesn’t report it, and there is no price for this model.', PROVIDER_MAP[m?.provider]?.name || T('this provider'))} ${T('Add one, or turn on the models.dev catalog in Settings → Models & Keys → Prices & Spending. The provider’s own dashboard has the real figure.')}`;
      const cost = typeof u?.cost === 'number' ? '' : `\n\n${local ? T('A model on this PC: nothing to pay.') : est > 0 ? T('Cost: about ${0}, from the price list (Settings → Models & Keys → Prices & Spending).', num(est, { minimumFractionDigits: 4, maximumFractionDigits: 4 })) : noPrice()}`;
      const byModel = Object.entries(s.usageByModel || {});
      const lines = !u?.calls ? [`**${T('This chat:')}** ${T('no model calls yet (or they were made before usage was counted).')}`] : [
        `**${T('This chat:')}** ${usageWords(u)}`,
        `- ${T('Sent to the model: {0} tokens', num(u.prompt))}${u.cached ? ` (${T('{0} of them came from the provider’s cache', num(u.cached))})` : ''}`,
        `- ${T('Written by the model: {0} tokens', num(u.completion))}`,
        ...(byModel.length > 1 || (byModel.length === 1 && isVirtualModel(s.model)) ? [`- ${T('By model:')}`, ...byModel.map(([k, v]) => `  - \`${k}\`: ${usageWords(v)}`)] : []),
        `- ${T('Helpers count toward this chat. Titles and summaries aren’t counted.')}`];
      s.messages.push({ id: uid(), role: 'assistant', content: `${lines.join('\n')}${cost}`, toolCalls: [], model: { name: 'cost' }, ts: Date.now() });
      touch(s); renderMessages(); return true;
    }
    case '/mode': {
      const name = String(arg || '').trim().toLowerCase();
      const list = await loadCustomModes(s.noFolder ? '' : s.workspace, { force: true });
      if (!name) { toast(T('Modes: {0}', [...Object.keys(MODES), ...list.map((m) => m.name)].join(', '))); return true; }
      setMode(name); if (s.mode === name) toast(MODES[name] ? T(MODES[name].label) : T('Mode: {0}', name));
      return true;
    }
    case '/plan': case '/agent': case '/chat':
      setMode(cmd.slice(1)); toast(`${MODES[cmd.slice(1)].label}`); return arg ? arg : true;
    case '/goal':
      setMode('goal'); toast('Goal Mode enabled'); return arg ? arg : true;
    case '/boost':
      setMode('boost'); toast('Boost Mode enabled'); return arg ? arg : true;
    case '/grill-me':
      setMode('agent');
      return `Use find_guide("grill-me") to interview me thoroughly before building${arg ? ` about: ${arg}` : ''}. Ask one focused question at a time with ask_user until decisions are clear.`;
    case '/browser':
      state.auxTab = 'browser'; state.auxPinned = true; $('#side-panel').classList.remove('hidden');
      if (arg) { // an address or words to search for, in a new tab (or the one-page view without an engine)
        const url = toAddress(arg);
        try {
          await loadBrowserState(s.id);
          if (browserEngineOn()) await api('/api/browser/cmd', { method: 'POST', body: JSON.stringify({ chat: s.id, op: 'open', args: { url, focus: true } }) });
          else state.browserState = (await api('/api/browser', { method: 'POST', body: JSON.stringify({ action: 'navigate', url, sessionId: s.id }) })).state;
          await loadBrowserState(s.id);
        } catch (e) { toast(T('Browser: {0}', e.message), true); }
      }
      renderAuxPane(); return true;
    case '/learn':
      return `Look back at this chat${arg ? ` (${arg})` : ''} and pick out what is worth keeping for next time: what worked, what went wrong and why, and the conventions of this project. Save short facts with remember and a reusable way of working with create_skill (ask me first before creating files in the project). Skip what is already saved, and tell me what you kept.`;
    case '/schedule': openAutomations(arg ? -1 : undefined); return true;
    case '/customizations': openCustomizationsModal(arg || 'skills'); return true;
    case '/projects': openProjectModal(); return true;
    case '/rea':
      if (!arg) { openCustomizationsModal('rea'); return true; }
      return `Use REA (Reverse Engineer Anything, the rea_* tools) to inspect and explain: ${arg}`;
    case '/ide': await launchIde(s.workspace, 'auto'); return true;
    case '/vault': openSettings('obsidian'); return true;
    case '/rewind': openRewind(s); return true;
    case '/context': {
      const text = await contextReport(s);
      s.messages.push({ id: uid(), role: 'assistant', content: text, toolCalls: [], model: { name: 'context' }, ts: Date.now(), direct: true });
      touch(s); renderMessages(); return true;
    }
    case '/btw':
      if (!arg) { toast('Ask it like this: /btw what does this function return?'); return true; }
      openBtw(s, arg); return true;
    case '/fast': toggleFast(s); return true;
    case '/tools': toolsQuery = arg; openCustomizationsModal('tools'); return true;
    case '/recap': openBtw(s, RECAP_QUESTION); return true;
    case '/bg': {
      if (!arg) { toast(T('Say what it should do: /bg run the tests and fix what fails')); return true; }
      const m = activeModel();
      const r = await api('/api/bg', { method: 'POST', body: JSON.stringify({ prompt: arg, workspace: s.noFolder ? '' : s.workspace, model: m ? `${m.provider}:${m.name}` : '', permission: permOf(s) }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) { toast(r.error, true); return true; }
      toast(T('Background agent started: {0}', r.agent.title));
      openAux('subagents');
      return true;
    }
    case '/insights': {
      const r = await api(`/api/insights?days=${Number(arg) || 30}`).catch(() => null);
      if (!r) { toast('Couldn’t read the chats', true); return true; }
      let themes = '';
      const model = activeModel();
      if (model && r.titles.length >= 3) { try { themes = (await complete(model, [{ role: 'system', content: 'You summarize what a person used an AI assistant for, from the titles of their chats. Answer with 3 to 5 short bullet points, in the language of the titles. No preamble.' }, { role: 'user', content: r.titles.join('\n') }])).trim(); } catch { /* the counts are enough */ } }
      const tel = await api(`/api/telemetry?sessionId=${encodeURIComponent(s.id)}&limit=200`).catch(() => null);
      const waterfall = tel?.waterfall?.length ? `\n\n**${T('Timing Waterfall')}** (${T('this chat, its last turns')})\n\n\`\`\`\n${tel.textWaterfall}\n\`\`\`` : '';
      s.messages.push({ id: uid(), role: 'assistant', content: insightsReport(r, themes) + waterfall, toolCalls: [], model: { name: 'insights' }, ts: Date.now(), direct: true });
      touch(s); renderMessages(); return true;
    }
    case '/ratio': {
      const v = String(arg || '').trim();
      if (!v) { openRatioMenu($('#ratio-chip:not(.hidden)') || $('#attach-btn')); return true; }
      if (/^(default|auto|off|none)$/i.test(v)) { setRatio(s, ''); return true; }
      const id = parseRatio(v);
      if (ratioInfo(id)) setRatio(s, id); else toast(T('Pick one of: {0}', ['default', ...RATIOS.map((r) => r.id)].join(', ')), true);
      return true;
    }
    case '/think': if (['off', 'on', 'low', 'medium', 'high'].includes(arg)) { s.think = arg; renderModelButton(); toast(`Thinking: ${arg}`); } else toast('Use /think off|on|low|medium|high'); return true;
    case '/rename':
      if (arg) { s.title = arg.slice(0, 120); touch(s, true, true); renderHeader(); }
      else if (s.messages.length) renameSession(s.id);
      else toast(T('Use it like this: {0} New name', typed));
      return true;
    case '/export': {
      if (!s.messages.length) { toast('Nothing to export yet'); return true; }
      const words = String(arg || '').toLowerCase().split(/\s+/);
      const format = words.includes('html') || typed.toLowerCase() === '/export-html' ? 'html' : words.some((w) => w === 'md' || w === 'markdown') ? 'md' : 'json';
      await exportSessions([s.id], false, { format, sanitize: words.includes('redact') });
      return true;
    }
    case '/md': exportMarkdown(s); return true;
    case '/folder': chooseFolder(s); return true;
    case '/models': openModels(); return true;
    case '/joke': s.messages.push({ id: uid(), role: 'assistant', content: plainJoke(uiLang()), toolCalls: [], model: { name: 'the warm-up act' }, ts: Date.now() }); touch(s); renderMessages(); return true;
    case '/skill-doctor': await skillDoctor(s); return true;
    case '/terminal': await openTerminal(s); return true;
    case '/e2e': return arg
      ? `Write an end-to-end test spec in .comedy/tests (a <name>.test.md; read the e2e-tests guide first) for: ${arg}. Then make sure the app is running and run it with run_e2e, and tell me what passed and what failed.`
      : 'Run the end-to-end tests with run_e2e (start the app first if it is not running) and tell me what passed and what failed, with the reasons.';
    case '/workflow': { // a saved code-mode workflow (.comedy/workflows/<name>.js): the AI runs it with run_code
      const [wname, ...rest] = arg.split(/\s+/);
      const wl = (await api(`/api/workflows?workspace=${encodeURIComponent(s.workspace || '')}`).catch(() => ({ workflows: [] }))).workflows || [];
      if (!wname || !wl.some((w) => w.name === wname)) {
        s.messages.push({ id: uid(), role: 'assistant', content: wl.length ? `**${T('Workflows')}**\n\n${wl.map((w) => `- \`/workflow ${w.name}\`${w.description ? ` — ${w.description}` : ''}`).join('\n')}` : T('No workflows yet. Save one as .comedy/workflows/name.js in the project (JavaScript that calls tools, like run_code).'), toolCalls: [], model: { name: 'workflow' }, ts: Date.now() });
        touch(s); renderMessages(); return true;
      }
      return `Run the workflow "${wname}" with run_code (workflow: "${wname}"${rest.length ? `, input: { "text": ${JSON.stringify(rest.join(' '))} }` : ''}) and tell me what it did.`;
    }
    case '/help': { // written in the app's language (a reply's text is never translated afterwards)
      const groups = groupCommands(allCommands(), commandGroups()).map((g) => `**${T(g.title)}**\n\n${g.items.map((x) => `- \`${x.c}\`${x.also?.length ? ` (${x.also.map((a) => `\`${a}\``).join(', ')})` : ''} — ${x.own ? x.d : T(x.d)}`).join('\n')}`);
      s.messages.push({ id: uid(), role: 'assistant', content: `${groups.join('\n\n')}\n\n**${T('Mentions:')}** \`@file\`, \`@folder/\`, \`@image\`, \`@artifact:name\`, \`@note:name\`, \`@skill:name\`, \`@rule:name\`, \`@terminal\`, \`@chat:name\`\n\n**${T('Shortcuts:')}** ${[...Object.keys(KEY_ACTIONS).filter((a) => keyText(a)).map((a) => `\`${keyText(a)}\` ${T(KEY_ACTIONS[a].label)}`), `\`Esc\` ${T('Stop the Reply')}`].join(' · ')}\n\n${T('Every shortcut can be changed in Settings → General → Keyboard Shortcuts.')}`, toolCalls: [], model: { name: 'help' }, ts: Date.now() });
      touch(s); renderMessages(); return true;
    }
    default: return false;
  }
}
let mentionSeq = 0;
// Where a skill comes from, as the user reads it.
const SOURCE_LABEL = { builtin: 'built-in', 'built-in': 'built-in', workspace: 'project', antigravity: 'Antigravity', user: 'yours' };
const sourceLabel = (src) => SOURCE_LABEL[src] || src || '';
// /skill-doctor: the check-up of every guide here (lib/skills.js), written into the chat in the app's language.
// What a guide does beyond its text, in a few words for its card.
const skillTraits = (k) => [k.fork && T('runs in a helper'), k.paths?.length && T('for {0}', k.paths.join(', ')), k.allowedTools?.length && T('allows {0}', k.allowedTools.join(', ')), k.disallowedTools?.length && T('without {0}', k.disallowedTools.join(', ')), k.model && k.model, k.effort && T('thinking {0}', k.effort), k.hooksFile && T('hooks'), k.autoinvoke === false && T('only when named'), k.overridden && T('adjusted')].filter(Boolean).join(' · ');
async function skillDoctor(s) {
  let r;
  try { r = await api(`/api/skills/doctor?workspace=${encodeURIComponent(s.workspace || '')}&tools=${encodeURIComponent(Object.keys(TOOL_DEFS).join(','))}`); } catch (e) { toast(e.message, true); return; }
  const LEVEL = { problem: T('Problem'), warning: T('Warning'), note: T('Note') };
  const by = new Map();
  for (const f of r.findings || []) (by.get(f.skill) || by.set(f.skill, []).get(f.skill)).push(f);
  const problems = (r.findings || []).filter((f) => f.level === 'problem').length;
  const lines = [`**${T('Skill Check-Up')}**: ${`${many(r.skills, '1 skill', '{0} skills')}, ${many((r.findings || []).length, '1 finding', '{0} findings')} (${many(problems, '1 problem', '{0} problems')}).`}`, ''];
  for (const [name, list] of by) lines.push(`- \`${name}\``, ...list.map((f) => `  - **${LEVEL[f.level] || f.level}:** ${T(f.text, ...(f.args || []))}`));
  if (!by.size) lines.push(T('Every skill looks fine.'));
  s.messages.push({ id: uid(), role: 'assistant', content: lines.join('\n'), toolCalls: [], model: { name: 'skill-doctor' }, ts: Date.now() });
  touch(s); renderMessages();
}
const PERM_WORDS = 'ask, reads, workspace, sandbox, auto, dontask, turbo';
// Everything that runs as /name in this chat: the app's commands (public/commands.js), your saved prompts, and what
// plugins, mods, extensions and MCP servers add. own: its description is somebody's own words, never translated (the prompts that come with the app are).
const ARGS_RE = /\$ARGUMENTS\b/;
const savedCommand = (g) => (k) => ({ c: `/${k.name}`, g, d: k.description || (k.plugin ? T('A command from the plugin {0}', k.plugin) : T('Saved Prompt')), own: !!k.plugin, skill: true, ...(ARGS_RE.test(k.prompt || '') ? { need: true, next: 'what goes into the prompt' } : { next: 'anything to add' }) });
const allCommands = () => [...commandsFor('app'), ...(state.settings.skills || []).map(savedCommand('saved')),
  ...(state.customizations?.pluginCommands || []).map(savedCommand('plugins')),
  ...[...(state.modCommands || new Map())].map(([c, x]) => ({ c: `/${c}`, g: 'plugins', d: x.description || T('A command from the mod {0}', x.mod), own: true })),
  ...(state.current ? extCommandsOf(state.current).map((c) => ({ c: `/${c.name}`, g: 'plugins', d: c.description || '', own: true })) : []),
  ...(state.current ? mcpPromptList(state.current.workspace).map((p) => ({ c: mcpPromptCmd(p), g: 'mcp', d: p.description || T('A prompt from the MCP server {0}', p.server), own: true })) : [])];
const commandGroups = () => [...COMMAND_GROUPS, ['saved', 'Saved Prompts'], ['plugins', 'From Plugins, Mods and Extensions'], ['mcp', 'From MCP Servers']];
const commandText = (x) => (x.own ? x.d : T(x.d));
// How often each command was used, on this device: the ones you use most come first in the menu.
const CMD_USE_KEY = 'ch.commands';
let cmdUse = null;
const commandUse = () => { if (!cmdUse) { try { cmdUse = JSON.parse(localStorage.getItem(CMD_USE_KEY) || '{}') || {}; } catch { cmdUse = {}; } } return cmdUse; };
function noteCommand(name) {
  const x = name && findCommand(name, allCommands());
  if (!x) return;
  const u = commandUse(); u[x.c] = (Number(u[x.c]) || 0) + 1;
  try { localStorage.setItem(CMD_USE_KEY, JSON.stringify(u)); } catch { /* storage full or blocked */ }
}
// The two that reach the AI while it is still writing (public/steering.js): on top of the menu then.
const MID_REPLY = ['/steer', '/inject'];
// After "/calc " and nothing else yet: what can come next, shown in grey behind the caret.
function commandHint(text) {
  if (!/^\/\S+ $/.test(text)) return '';
  const x = findCommand(text.trim(), allCommands());
  return x?.next ? T(x.next) : '';
}
// "/cmopact …" is no command here: the menu says so, with the ones it may have meant and a way to send it as it is.
// Not for tone tags at the start (/s, /j), a path (/etc/hosts) or the name of one of your guides, which the AI knows.
function looksUnknown(text) {
  const cmd = commandOf(text);
  if (!cmd || cmd.name.startsWith('/mcp__') || isToneTag(cmd.name)) return false;
  return !findCommand(cmd.name, allCommands()) && !(state.customizations?.skills || []).some((k) => `/${k.name}`.toLowerCase() === cmd.name.toLowerCase());
}
async function unknownCommand(s, text) {
  const cmd = commandOf(text);
  if (!extByWs.get(wsKey(s.workspace))) { // an extension's command, not read yet
    await loadExtensions(s.workspace || '');
    if (state.current !== s || $('#input').value !== text) return true; // you went on meanwhile: nothing of this is sent
    if (!looksUnknown(text)) return false;
  }
  const elsewhere = findCommand(cmd.name); // in the list, but not for the app
  const near = elsewhere ? [] : didYouMean(cmd.name, allCommands(), { tr: T });
  mentionSeq++; menuOpen = null;
  const menu = $('#slash-menu');
  menu.innerHTML = `<div class="m-group">${esc(elsewhere ? T('{0} is a command of the terminal chat, not of this window.', cmd.name) : near.length ? T('There is no {0}. Did you mean one of these?', cmd.name) : T('There is no command called {0}.', cmd.name))}</div>`
    + near.map((x) => commandRow(x, cmd.rest)).join('')
    + `<div class="m-item" data-anyway="1"><span>${esc(T('Send it to the AI as it is'))}</span></div>`;
  $('.m-item', menu).classList.add('sel');
  menu.classList.remove('hidden');
  $('#input').focus();
  return true;
}
// MCP servers' prompts as commands: /mcp__<server>__<prompt> (lib/mcpservers.js mcpPrompts), per folder, read again
// every 30 seconds at most.
const mcpPromptCache = new Map(); // folder -> { at, list }
function mcpPromptList(ws) {
  const k = wsKey(ws); const have = mcpPromptCache.get(k);
  if (!have || Date.now() - have.at > 30000) {
    mcpPromptCache.set(k, { at: Date.now(), list: have?.list || [] });
    api(`/api/mcp/prompts?workspace=${encodeURIComponent(ws || '')}`).then((r) => {
      const list = r.prompts || []; const news = JSON.stringify(list) !== JSON.stringify(have?.list || []);
      mcpPromptCache.set(k, { at: Date.now(), list });
      // The open list is drawn again only for new prompts (your place in it stays), and never over the "did you mean" note.
      if (news && /^\/\S*$/.test($('#input').value) && !$('#slash-menu:not(.hidden) [data-anyway]')) showSlash();
    }).catch(() => {});
  }
  return have?.list || [];
}
// The prompt's text for "/mcp__server__prompt …": its arguments as key=value, or the words in order (the last one
// takes the rest); missing required ones are asked for. null: not an MCP prompt; '': nothing to send.
async function mcpPromptText(s, text) {
  const m = mcpPromptLine(text);
  if (!m) return null;
  const p = mcpPromptList(s.workspace).find((x) => mcpPromptCmd(x) === m[0]);
  if (!p) { toast(T('There is no MCP prompt called {0} here.', m[0]), true); return ''; }
  const params = p.arguments || [];
  const args = mcpPromptArgs(m[1], params);
  const missing = mcpPromptMissing(params, args);
  if (missing.length) {
    const v = await formDialog(m[0], missing.map((a) => ({ key: a.name, label: a.description ? `${a.name}: ${a.description}` : a.name, required: true })), T('Use'));
    if (!v) return '';
    Object.assign(args, v);
  }
  const r = await api('/api/mcp/prompt', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, server: p.server, name: p.name, args }) }).catch((e) => ({ error: e.message }));
  if (r.error || !r.text) { toast(T('The MCP prompt didn’t load: {0}', r.error || T('it was empty')), true); return ''; }
  return r.text;
}
function findSkill(text) {
  const cmd = text.split(/\s+/)[0];
  if (!cmd.startsWith('/')) return null;
  return (state.settings.skills || []).find((k) => `/${k.name}` === cmd) || (state.customizations?.pluginCommands || []).find((k) => `/${k.name}` === cmd) || null;
}
// One row of the "/" menu. rest: words that were already typed after the name, kept when it is picked.
const commandRow = (x, rest = '') => `<div class="m-item" data-cmd="${esc(x.c)}"${rest ? ` data-rest="${esc(rest)}"` : ''}><span class="notranslate"><b>${esc(x.c)}</b>${x.also?.length ? ` <i class="m-also">${esc(x.also.join(' '))}</i>` : ''}</span>${x.skill ? `<span class="badge skill">${x.g === 'saved' || x.g === 'plugins' ? esc(Tl('prompt')) : esc(Tl('skill'))}</span>` : ''}<small class="${x.own ? 'notranslate' : ''}">${esc(commandText(x))}</small></div>`;
// A mod's slash command: its answer is the prompt to send, or { reply } shown without the AI. null: not one.
async function modCommand(s, text) {
  const m = String(text).match(/^\/([\w-]+)(?:\s+([\s\S]*))?$/);
  const c = m && state.modCommands?.get(m[1]);
  if (!c) return null;
  const ans = await mods.emit(`command:${m[1]}`, { args: (m[2] || '').trim(), chat: chatView(s) }, { wait: 8000, only: c.mod });
  const v = ans[0]?.value;
  if (typeof v === 'string' && v.trim()) return v;
  if (v && typeof v === 'object' && v.reply) { s.messages.push({ id: uid(), role: 'assistant', content: String(v.reply).slice(0, 20000), toolCalls: [], model: { name: c.mod }, ts: Date.now() }); touch(s); renderMessages(); }
  return '';
}
// Server extension slash commands & /reload (Step 31, lib/extensions.js).
async function extCommand(s, text) {
  const m = String(text).match(/^\/([a-zA-Z0-9_:-]+)(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  if (m[1] === 'reload') {
    const r = await api('/api/reload', { method: 'POST', body: JSON.stringify({ workspace: s.workspace || '' }) }).catch(() => null);
    hookLists.clear();
    extByWs.clear();
    if (r?.customizations) state.customizations = r.customizations;
    await loadExtensions(s.workspace || '');
    return '';
  }
  const have = extByWs.get(wsKey(s.workspace));
  if (!have) await loadExtensions(s.workspace || '');
  const c = extCommandsOf(s).find((x) => x.name === m[1]);
  if (!c) return null;
  const r = await api('/api/extensions/command', { method: 'POST', body: JSON.stringify({ name: c.name, args: (m[2] || '').trim(), workspace: s.workspace || '', sessionId: s.id }) }).catch(() => null);
  if (!r?.found) return null;
  if (typeof r.prompt === 'string' && r.prompt.trim()) return r.prompt;
  if (r.reply) { s.messages.push({ id: uid(), role: 'assistant', content: String(r.reply).slice(0, 20000), toolCalls: [], model: { name: c.extension || 'extension' }, ts: Date.now() }); touch(s); renderMessages(); }
  return '';
}
function showSlash() {
  const input = $('#input');
  const v = input.value;
  const menu = $('#slash-menu');
  // (a name with spaces: the words after "@" count as long as the menu still found something for them, and after "@chat:")
  const at = state.current ? mentionAt(v, input.selectionStart) : null;
  const picked = at && pickedAt?.start === at.start && v.startsWith(pickedAt.text, at.start) && input.selectionStart >= at.start + pickedAt.text.length; // what follows a picked name is your sentence
  if (at && !picked && (!at.spaced || menuOpen?.start === at.start || mentionKind(at.q).kind)) { showMentions(at); return; }
  if (!/^\/\S*$/.test(v)) { hideSlash(); return; }
  mentionSeq++; menuOpen = null;
  const all = allCommands();
  const q = v.slice(1);
  if (q) {
    const items = searchCommands(all, q, { tr: T, used: commandUse() });
    if (!items.length) { hideSlash(); return; }
    menu.innerHTML = items.map((x) => commandRow(x)).join('');
  } else { // everything, in groups, with the ones you use most on top
    const used = all.filter((x) => commandUse()[x.c] > 0).sort((a, b) => commandUse()[b.c] - commandUse()[a.c]).slice(0, 5);
    const now = state.current && isRunning(state.current.id) ? MID_REPLY.map((c) => findCommand(c)) : [];
    const groups = [...(now.length ? [{ title: 'While the AI Works', items: now }] : []), ...(used.length ? [{ title: 'You use these most', items: used }] : []), ...groupCommands(all, commandGroups())];
    menu.innerHTML = groups.map((g) => `<div class="m-group"><span>${esc(T(g.title))}</span><small>${g.items.length}</small></div>${g.items.map((x) => commandRow(x)).join('')}`).join('');
  }
  menu.scrollTop = 0;
  $('.m-item', menu).classList.add('sel');
  menu.classList.remove('hidden');
}
// The "@" menu that is open: where its "@" is, what was typed, and how many of each group are shown (Show more).
let menuOpen = null;
let pickedAt = null; // the mention picked last: { start, text }
// How many of each group the "@" menu shows at first, and how many more each press of Show more brings.
const MENTION_STEP = { file: [10, 20], folder: [5, 10], image: [5, 10], artifact: [5, 10], note: [5, 10], skill: [5, 10], rule: [5, 10], terminal: [5, 10], chat: [5, 5] };
async function showMentions(at, grown = '') {
  const seq = ++mentionSeq;
  const menu = $('#slash-menu');
  const s = state.current;
  const { kind, needle } = mentionKind(at.q);
  if (!menuOpen || menuOpen.start !== at.start || menuOpen.q !== at.q) menuOpen = { start: at.start, q: at.q, shown: {} };
  const here = menuOpen;
  const most = (k) => here.shown[k] || (kind === k ? 20 : MENTION_STEP[k][0]);
  const want = (k) => !kind || kind === k;
  const wantTerms = kind === 'terminal' || (!kind && (!needle || 'terminal'.startsWith(needle)));
  const [fsRes, termRes, noteRes] = await Promise.all([
    !kind && s.mode !== 'chat' ? api('/api/fs/files', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, q: needle, files: most('file'), folders: most('folder') }) }).catch(() => null) : null,
    // @terminal: the last lines of one of your terminals (the Terms pane), ANSI codes removed (lib/terms.js recent).
    wantTerms ? api('/api/terms').catch(() => null) : null,
    want('note') ? api(`/api/obsidian/names?workspace=${encodeURIComponent(s.workspace || '')}&q=${encodeURIComponent(needle)}&limit=${most('note')}`).catch(() => null) : null,
  ]);
  if (seq !== mentionSeq) return;
  const cust = state.customizations || {};
  const listed = (k, list, nameOf) => { const hits = want(k) ? matching(list, needle, nameOf) : []; return { rows: hits.slice(0, most(k)), total: hits.length }; };
  const pics = [...numberImages(s.messages)].map(([a, no]) => ({ a, no })).sort((a, b) => b.no - a.no);
  const groups = [
    { k: 'folder', title: T('Folders'), rows: fsRes?.folders || [], total: fsRes?.folderCount || 0, row: (d) => ({ val: d, icon: 'folder', text: d }) },
    { k: 'file', title: T('Files in {0}', wsName(s.workspace)), rows: fsRes?.files || [], total: fsRes?.fileCount || 0, row: (f) => ({ val: f, text: f }) },
    { k: 'image', title: T('Pictures in This Chat (@image)'), ...listed('image', pics, (x) => `${x.no} image ${T('Image {0}', x.no)} ${x.a.name}`), row: (x) => ({ val: String(x.no), img: x.a, text: T('Image {0}', x.no), small: x.a.name }) },
    { k: 'artifact', title: T('Artifacts (@artifact:)'), ...listed('artifact', [...(s.artifacts || [])].reverse().map((a) => ({ a })), (x) => x.a.title), row: (x) => ({ val: String(s.artifacts.indexOf(x.a)), label: x.a.title, icon: 'sparkles', text: x.a.title, small: x.a.type === 'file' ? x.a.fileType || 'file' : x.a.type }) },
    { k: 'note', title: T('Notes in {0} (@note:)', noteRes?.vault || 'Obsidian'), rows: noteRes?.notes || [], total: noteRes?.total || 0, row: (n) => ({ val: n.rel, label: n.name, icon: 'note', text: n.name, small: n.folder }) },
    { k: 'skill', title: T('Skills (@skill:)'), ...listed('skill', cust.skills || [], (k) => k.name), row: (k) => ({ val: k.name, icon: 'zap', text: `skill:${k.name}`, small: k.description || '', tip: true }) },
    { k: 'rule', title: T('Rules (@rule:)'), ...listed('rule', cust.rules || [], (r) => r.name), row: (r) => ({ val: r.name, icon: 'bookmark', text: `rule:${r.name}` }) },
    { k: 'terminal', title: T('Terminals (@terminal)'), ...listed('terminal', wantTerms && !(kind || !needle) ? (termRes?.terms || []).map((t) => ({ ...t, any: true })) : termRes?.terms || [], (t) => (t.any ? needle : t.name || t.id)), row: (t) => ({ val: t.id, label: t.name || t.id, icon: 'terminal', text: `terminal:${t.name || t.id}`, small: t.cwd || '' }) },
    { k: 'chat', title: T('Past Chats (@chat:)'), ...listed('chat', (state.sessions || []).filter((x) => x.id !== s.id), (c) => shownTitle(c.title) || T('Untitled')), row: (c) => ({ val: c.id, label: shownTitle(c.title) || T('Untitled'), icon: 'layers', text: `chat:${shownTitle(c.title) || T('Untitled')}`, small: c.updated ? agoText(c.updated) : '' }) },
  ].filter((g) => g.rows.length);
  // "@app.js " typed to the end: that is the name, and the sentence goes on.
  const whole = !at.quoted && needle && /\s$/.test(at.q) && groups.some((g) => g.rows.some((x) => { const r = g.row(x); return [r.val, r.label, baseName(r.val)].some((v) => v && String(v).toLowerCase() === needle); }));
  if (!groups.length || whole) { menu.classList.add('hidden'); menuOpen = null; return; }
  const wasAt = grown ? menu.scrollTop : 0;
  const before = grown ? $$(`.m-item[data-mtype="${grown}"]`, menu).length : 0;
  menu.innerHTML = groups.map((g) => `<div class="m-group"><span class="notranslate">${esc(g.title)}</span><small class="notranslate">${esc(g.rows.length < g.total ? T('{0} of {1}', g.rows.length, g.total) : String(g.total))}</small></div>`
    + g.rows.map((x) => { const r = g.row(x); return `<div class="m-item" data-mtype="${g.k}" data-mval="${esc(r.val)}"${r.label ? ` data-mlabel="${esc(r.label)}"` : ''}><span class="notranslate">${r.img ? `<img class="m-pic" src="data:${esc(r.img.mime)};base64,${esc(r.img.data)}" alt=""> ` : r.icon ? `${ic(r.icon, 'inl')} ` : ''}${esc(r.text)}</span>${r.small ? `<small class="notranslate"${r.tip ? ` data-tip="${esc(r.small)}"` : ''}>${esc(r.small)}</small>` : ''}</div>`; }).join('')
    + (g.rows.length < g.total ? `<div class="m-item m-more" data-more="${g.k}"><span>${esc(T('Show {0} More', Math.min(MENTION_STEP[g.k][1], g.total - g.rows.length)))}</span></div>` : '')).join('');
  // After Show more, the first new one is marked and the list stays where it was.
  const sel = grown ? $$(`.m-item[data-mtype="${grown}"]`, menu)[before] : null;
  (sel || $('.m-item', menu)).classList.add('sel');
  menu.classList.remove('hidden');
  menu.scrollTop = wasAt;
  sel?.scrollIntoView({ block: 'nearest' });
}
function hideSlash() { mentionSeq++; menuOpen = null; $('#slash-menu').classList.add('hidden'); }
// Whether a row of the "@" menu still fits what is typed now: the list comes a moment after the letters, and a fast
// "@app.js please fix" + Enter is a message then, not a pick from the list for "@app.js".
function stillFits(it) {
  if (!it.dataset.mval) return true;
  const input = $('#input'); const at = mentionAt(input.value, input.selectionStart);
  if (!at) return false;
  const { kind, needle } = mentionKind(at.q);
  if (kind && kind !== it.dataset.mtype) return false;
  const name = `${it.dataset.mtype} ${it.dataset.mval} ${it.dataset.mlabel || ''} ${it.textContent}`.toLowerCase();
  return needle.split(/\s+/).every((w) => name.includes(w));
}
// What picking a row of the "/" or "@" menu does. how: 'enter', 'tab' or 'click'.
function pickMenuItem(it, how) {
  const input = $('#input');
  if (it.dataset.more) {
    const k = it.dataset.more; const at = mentionAt(input.value, input.selectionStart);
    if (!menuOpen || !at) { hideSlash(); return; }
    menuOpen.shown[k] = $$(`.m-item[data-mtype="${k}"]`).length + MENTION_STEP[k][1];
    showMentions(at, k); input.focus(); return;
  }
  if (it.dataset.anyway) { hideSlash(); send({ anyway: true, queue: true }); return; }
  if (it.dataset.mval) { pickMention(it); return; }
  const x = findCommand(it.dataset.cmd, allCommands());
  if (!x) return;
  // One that needs more words waits in the box with a grey hint of what comes next. So does every one picked with Tab,
  // or while a reply is being written (so nothing is stopped). The others run at once.
  if (how === 'tab' || x.need || it.dataset.rest || (state.current && isRunning(state.current.id))) {
    input.value = `${x.c} ${it.dataset.rest || ''}`; input.selectionStart = input.selectionEnd = input.value.length;
    hideSlash(); input.focus(); updateComposer(); keepDraft(); return;
  }
  input.value = x.c; hideSlash(); send({ queue: true });
}
// Files "@" attaches as they are, like the + button does: pictures, documents, sounds and videos. (An .svg is text.)
const PIC_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' };
const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(String(name || ''))?.[1] || '').toLowerCase();
const attachedAsIs = (name) => !!PIC_MIME[extOf(name)] || DOC_EXT.test(name) || VIDEO_EXT.test(name) || AUDIO_EXT.test(name);
async function pickMention(el) {
  const s = state.current;
  const mtype = el.dataset.mtype;
  const mval = el.dataset.mval;
  const label = el.dataset.mlabel || mval;
  const input = $('#input');
  const pos = input.selectionStart;
  const at = mentionAt(input.value, pos);
  // A picture of this chat is named by its number, as the AI knows it ("Image 3").
  const put = putMention(input.value, pos, at || { start: pos }, mtype === 'image' ? `Image ${mval}` : mentionText(mtype, label));
  input.value = put.text;
  input.selectionStart = input.selectionEnd = put.caret;
  const start = at ? at.start : pos; pickedAt = { start, text: put.text.slice(start, put.caret) };
  hideSlash(); input.focus(); autosize();
  const addText = (name, text, more = {}) => {
    if (state.current !== s) return; // you went to another chat before it was read
    state.attachments = state.attachments.filter((a) => a.name !== name); // the newest replaces an older copy
    state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', ...cutText(text || ''), ...more });
    renderAttachments();
  };
  if (mtype === 'image') { // one whose message was summarized away is out of the AI's sight: it goes along again
    const pic = [...numberImages(s.messages)].find(([, no]) => String(no) === mval)?.[0];
    const gone = s.messages.find((m) => (m.attachments || []).includes(pic))?.compacted;
    if (pic && gone && !state.attachments.some((a) => a.data === pic.data)) { const { no, ...copy } = pic; state.attachments.push({ ...copy, id: uid() }); renderAttachments(); }
    return;
  }
  if (mtype === 'artifact') {
    const a = s.artifacts?.[Number(mval)];
    if (a) addText(`artifact:${a.title}`, a.type === 'file' ? `[A ${a.fileType || 'file'} the AI made earlier in this chat: "${a.title}", saved at ${a.path}]\n${a.summary || ''}` : `[The artifact "${a.title}" (${a.type}${a.version > 1 ? `, version ${a.version}` : ''}) from this chat]\n${shownContent(a)}`);
    return;
  }
  if (mtype === 'note') {
    const r = await noteTool('note_read', { note: mval }, s).catch((e) => ({ ok: false, output: e.message }));
    if (!r.ok) { toast(T('Couldn’t attach {0}: {1}', label, String(r.output || '').slice(0, 200)), true); return; }
    addText(`note:${label}`, `[The user's Obsidian note "${label}"]\n${String(r.output).replace(/^[^\n]*\n\n/, '')}`, { mime: 'text/markdown' });
    return;
  }

  // @folder/: the folder's listing goes with the message (as with Add folder), not only its name.
  if (mtype === 'folder') {
    const s = state.current;
    if (s?.workspace && mval) await attachFolder(joinIn(s.workspace, mval, state.info.platform));
    return;
  }
  if (mtype === 'skill') {
    const k = (state.customizations?.skills || []).find((x) => x.name === mval);
    if (k && !state.attachments.some((a) => a.name === `skill:${mval}`)) {
      state.attachments.push({ id: uid(), name: `skill:${mval}`, mime: 'text/markdown', kind: 'text', ...cutText(k.content || '') });
      renderAttachments();
    }
    return;
  }
  if (mtype === 'rule') {
    const r = (state.customizations?.rules || []).find((x) => x.name === mval);
    if (r && !state.attachments.some((a) => a.name === `rule:${mval}`)) {
      state.attachments.push({ id: uid(), name: `rule:${mval}`, mime: 'text/markdown', kind: 'text', ...cutText(r.content || '') });
      renderAttachments();
    }
    return;
  }
  if (mtype === 'terminal') {
    const r = await api(`/api/terms/recent?id=${encodeURIComponent(mval)}&lines=120`).catch((e) => ({ ok: false, error: e.message }));
    if (!r.ok) { toast(r.error || T('That terminal has nothing to show yet.'), true); return; }
    const name = `terminal:${r.name || mval}`;
    state.attachments = state.attachments.filter((a) => a.name !== name); // the newest lines replace an older copy
    state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', ...cutText(`[The last ${r.returnedLines} of ${r.totalLines} lines of the user's terminal "${r.name || mval}"${r.cwd ? ` in ${r.cwd}` : ''}${r.truncated ? ', cut short' : ''}]\n${r.text}`) });
    renderAttachments();
    return;
  }
  if (mtype === 'chat') {
    try {
      const chat = state.loaded.get(mval) || fromTree(await api(`/api/sessions/${encodeURIComponent(mval)}`));
      // As much of it as fits: up to about a third of the model's window, the rest as a summary. The chip says how much.
      const got = chatText(chat, Math.min(MAX_TEXT, Math.max(6000, contextLimit(activeModel()))));
      addText(`chat:${chat.title || mval}`, got.text, { part: got.summary ? T('the newest {0} of {1} messages, the rest summarized', got.shown, got.total) : got.total === 1 ? T('the whole chat, 1 message') : T('the whole chat, {0} messages', got.total) });
    } catch (e) { toast(`Couldn’t attach chat: ${e.message}`, true); }
    return;
  }
  if (state.attachments.some((a) => a.name === mval || a.from === mval)) return;
  if (attachedAsIs(mval)) { // a picture, PDF, Office file, sound or video: the same way as with the + button
    try {
      const res = await fetch('/api/fs/bytes', { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ workspace: s.workspace, path: mval }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `${res.status}`);
      const file = new File([await res.blob()], baseName(mval), { type: PIC_MIME[extOf(mval)] || '' });
      if (state.current !== s) return; // you went to another chat meanwhile
      const done = addFiles([file]);
      const a = state.attachments.at(-1); if (a?.name === file.name) a.from = mval;
      await done;
    } catch (e) { toast(T('Couldn’t attach {0}: {1}', mval, e.message), true); }
    return;
  }
  try {
    const { text } = await api('/api/fs/read', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, path: mval }) });
    if (state.current !== s) return;
    state.attachments.push({ id: uid(), name: mval, mime: 'text/plain', kind: 'text', ...cutText(text) });
    renderAttachments();
  } catch (e) { toast(`Couldn’t attach ${mval}: ${e.message}`, true); }
}
// ---- compaction (public/context.js). /compact folds everything so far; during a turn, the agent loop folds the
// oldest part by itself once a request would pass 80% of the model's window. Folded messages stay on screen (dimmed)
// and in the chat file; only what is sent to the model changes.
// The chat's notes (scratchpad/context.md, public/chatnotes.js) at a compaction: { text, files, has, mine } or null.
// has: real content beyond the headings; mine: still exactly what Comedy Harness wrote (no model kept them since).
async function notesAt(s) {
  if (s.subagent || !scratchOf(s)) return null;
  try {
    const r = await api(`/api/chat-notes?id=${encodeURIComponent(s.id)}`);
    const text = String(r?.text || '');
    return { text, files: (r?.files || []).slice(0, 12), has: notesHaveContent(text), mine: !!s.notesHash && textHash(text) === s.notesHash };
  } catch { return { text: '', files: [], has: false, mine: false }; } // no notes yet (or the chat is not saved yet)
}
// What a compaction keeps besides the summary, word for word: what the user wrote in the folded part, the rules
// handed over in its tool results (a sub-folder's AGENTS.md comes only once: folded, it was gone for good), and the
// notes the model kept, as they are now. A local model gets smaller shares (keepLimits).
function keepFromFolded(s, folded, model, notes) {
  const lim = keepLimits(model?.provider === 'ollama');
  s.asked = keepAsked(s.asked || [], folded.filter((m) => m.role === 'user' && !m.harness && !m.shell).map((m) => userWords(m)), lim.asked);
  const found = folded.filter((m) => m.role === 'tool').flatMap((m) => ruleBlocks(m.content));
  if (found.length || s.keptRules?.length) s.keptRules = keepRules(s.keptRules || [], found, lim.rules);
  if (!notes) return;
  if (notes.has && !notes.mine) s.compactNotes = { text: fitNotes(notes.text, lim.notes), files: notes.files.filter((f) => f !== 'context.md'), at: Date.now() };
  else s.compactNotes = notes.files.length ? { text: '', files: notes.files.filter((f) => f !== 'context.md'), at: Date.now() } : null;
}
// Notes the model never kept are written by Comedy Harness after a compaction (the goal, the user's words, the
// summary) and after a job that changed files (jobNotes), so the next compaction and other chats (read_chat_notes)
// have them; rewritten each time for as long as nobody has changed them. Notes the model keeps itself are never touched.
async function draftNotes(s, notes, { after = 'compaction', state = '' } = {}) {
  if (!notes || (notes.has && !notes.mine)) return;
  const said = s.messages.filter((m) => m.role === 'user' && !m.harness && !m.shell).map((m) => userWords(m)).filter(Boolean);
  const goal = [said[0], said.length > 1 && taskGoal(said) !== said[0] ? `Latest: ${taskGoal(said)}` : ''].filter(Boolean).join(' | ');
  const asked = after === 'job' ? keepAsked([], said, keepLimits(false).asked) : s.asked || []; // after a job: everything the user said (nothing is folded yet)
  const text = notesDraft({ goal, asked, summary: s.summary || '', files: s.notesFiles || [], state, after });
  try {
    const r = await api('/api/chat-notes', { method: 'POST', body: JSON.stringify({ id: s.id, text, onlyIfMissing: !notes.mine }) });
    if (r?.written) { s.notesHash = textHash(text); touch(s); }
  } catch { /* the summary still has it */ }
}
// A job that changed files ends: its files go on the chat's list, and the notes are written when the model kept none
// (small models seldom do), so another chat finds this work (read_chat_notes) even if this one is never compacted.
async function jobNotes(s, current) {
  if (s.subagent || s.automation || !scratchOf(s)) return;
  const facts = turnReportFacts(s);
  const files = notesFiles(facts, s.notesFiles || []);
  if (!facts.added.size && !facts.changed.size) return;
  if (files.length) s.notesFiles = files;
  await draftNotes(s, await notesAt(s), { after: 'job', state: notesState(current?.content) });
}
// Messages as turns for the summarizer: { role, text, tools: [{ name, args, content, ok }] }.
function foldTurns(s, msgs, model) {
  const byId = new Map(s.messages.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  return msgs.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => (m.role === 'user'
    ? { role: 'user', text: attachmentText(m, model) }
    : { role: 'assistant', text: m.content || '', tools: (m.toolCalls || []).map((t) => { const r = byId.get(t.id); return { name: t.name, args: t.args || {}, content: String(r?.content || ''), ok: r?.ok }; }) }));
}
// A summary written by the model, merged with the one from before; if that fails or comes back useless, the same
// turns in brief without a model (digestText), so compaction never loses the thread.
async function summarizeTurns(model, turns, previous, signal, focus = '', notes = null) {
  const text = transcriptText(turns, summaryBudget(contextLimit(model)));
  const kept = notes?.has && !notes.mine ? notesForSummary({ text: fitNotes(notes.text, keepLimits(model?.provider === 'ollama').notes) }) : ''; // the notes the model kept: their goal carries over
  const ws = state.current?.workspace || '';
  if (extByWs.get(wsKey(ws))?.compactorsCount > 0) {
    try {
      const extComp = await api('/api/extensions/compact', { method: 'POST', body: JSON.stringify({ workspace: ws, sessionId: state.current?.id || '', messages: turns, summary: previous || '', focus: focus || '' }), signal });
      if (extComp?.handled && typeof extComp.summary === 'string' && extComp.summary.trim()) {
        return { text: extComp.summary.trim(), by: `extension:${extComp.extension || 'custom'}` };
      }
    } catch (e) { if (e.name === 'AbortError') throw e; }
  }
  try {
    const out = await complete(model, [
      { role: 'system', content: summaryPrompt(focus) },
      { role: 'user', content: `${kept}${previous ? `Summary of what came before (merge it in):\n${previous}\n\n` : ''}The conversation:\n${text}` },
    ], { signal });
    const clean = cleanSummary(out, text.length + String(previous || '').length + kept.length);
    if (clean) return { text: clean, by: 'model' };
  } catch (e) { if (e.name === 'AbortError') throw e; }
  return { text: mergeSummary(previous, digestText(turns)), by: 'digest' };
}
async function compact(s, focus = '') {
  const model = physicalModelFor(s);
  const msgs = s.messages.filter((m) => !m.hidden && m.role !== 'event');
  if (msgs.length < 4) { toast('Not much to compact yet'); return; }
  if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return; }
  toast('Compacting… squeezing the chat into a tiny clown car.');
  await runHooksFor(s, 'PreCompact', { trigger: 'manual', ...(focus ? { focus: String(focus).slice(0, 600) } : {}) });
  try {
    const notes = await notesAt(s);
    const r = await summarizeTurns(model, foldTurns(s, msgs, model), s.summary || '', undefined, focus, notes);
    keepFromFolded(s, msgs, model, notes);
    msgs.forEach((m) => { m.hidden = true; m.compacted = 'manual'; }); // compacted: earlier-chat search still finds them (recallChats)
    s.summary = r.text;
    draftNotes(s, notes); // (not waited for)
    s.messages.push({ id: uid(), role: 'event', kind: 'compact', content: `Compacted ${msgs.length} messages into a summary${r.by === 'digest' ? ' (the model could not write one, so this is a plain list of what happened)' : ''}`, summary: r.text, ts: Date.now() });
    runHooksFor(s, 'PostCompact', { trigger: 'manual', summary: String(r.text || '').slice(0, 8000) }); // (not waited for)
    hooks.emit('compact', { chat: s, auto: false, folded: msgs.length });
    touch(s, true); renderMessages(); renderTokenMeter();
  } catch (e) { toast(`Compaction failed: ${e.message}`, true); }
}
// Called by the agent loop (and helper loops) before each model request, or with { force: true } on overflow recovery.
// Returns true when it folded something (build the request again).
async function autoCompact(s, model, run, messages, tools, { force = false, logEntry = null } = {}) {
  if (s.automation && !force) return false;
  const limit = compactLimit(model); // the model's window, or 500k for an API model (compacts at 400k)
  const need = requestNeed(model, messages, tools.length ? wireTools(tools, model) : []); // messages, tools on the wire, room for the reply (the countdown makes the same sum)
  if (!force && need <= limit * COMPACT_AT) return false;
  const vis = s.messages.filter((m) => !m.hidden && m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
  const budget = resultBudget(model, limit);
  const items = vis.map((m) => ({
    role: m.role === 'user' ? 'user' : m.role === 'tool' ? 'tool' : 'assistant',
    harness: !!m.harness,
    calls: (m.toolCalls || []).map((t) => t.id), callId: m.toolCallId,
    tokens: estimateTokens(m.role === 'user' ? attachmentText(m, model) : m.role === 'tool' ? String(m.content || '').slice(0, budget) : `${m.content || ''}${JSON.stringify(m.toolCalls || [])}`),
  }));
  const plan = force
    ? planOverflowCompaction(items, { keepSteps: model.provider === 'ollama' ? 1 : 2 })
    : planCompaction(items, need - limit * COMPACT_TO, { keepSteps: model.provider === 'ollama' ? 3 : 4 });
  if (!plan.fold.length) return false;
  const folded = plan.fold.map((i) => vis[i]);
  const lastUser = items.map((m, i) => (m.role === 'user' && !m.harness ? i : -1)).filter((i) => i >= 0).at(-1) ?? vis.map((m) => m.role).lastIndexOf('user');
  const earlier = folded.filter((m) => vis.indexOf(m) < lastUser);
  const steps = folded.filter((m) => vis.indexOf(m) > lastUser);
  const ev = s.subagent ? null : { id: uid(), role: 'event', kind: 'compact', pending: true, content: 'Compacting', ts: Date.now() };
  if (ev) {
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
  }
  let summary = s.summary || ''; let by = 'model';
  // A summary written in advance (precomputeCompaction) for the same starting point is used at once: its messages
  // fold too, and only what came after it is summarized now.
  const pre = !s.subagent && s.precompact?.ids?.length && s.precompact.base === summary ? s.precompact : null;
  const notes = await notesAt(s); // the chat's notes (scratchpad/context.md): the summary keeps their goal
  try {
    if (earlier.length && pre) {
      const ids = new Set(pre.ids);
      for (const m of vis.slice(0, lastUser)) if (ids.has(m.id) && !folded.includes(m)) folded.push(m);
      const extra = earlier.filter((m) => !ids.has(m.id));
      summary = pre.text; by = pre.by;
      if (extra.length) ({ text: summary, by } = await summarizeTurns(model, foldTurns(s, extra, model), summary, run.ac.signal, '', notes));
    } else if (earlier.length) ({ text: summary, by } = await summarizeTurns(model, foldTurns(s, earlier, model), summary, run.ac.signal, '', notes));
    delete s.precompact;
    if (steps.length) {
      const calls = foldTurns(s, steps, model).flatMap((t) => t.tools || []);
      summary = mergeSummary(summary, `Earlier steps of the task in progress (their output was folded to free the context window; they ran as listed):\n${stepCrumbs(calls).join('\n')}`);
    }
  } catch (e) {
    if (ev) { s.messages.splice(s.messages.indexOf(ev), 1); dropMessageEl(ev.id); }
    throw e; // stopped by the user
  }
  keepFromFolded(s, folded, model, notes); // the user's own words, rules handed over in tool results, the notes
  folded.forEach((m) => { m.hidden = true; m.compacted = 'auto'; });
  s.summary = summary;
  draftNotes(s, notes); // (not waited for)
  const after = Math.max(0, need - plan.freed);
  if (s.subagent) {
    logEntry?.steps?.push(`→ compacted ${folded.length} older message${folded.length === 1 ? '' : 's'} into summary`);
    if (state.current?.id === s.id) renderAuxPane();
    return true;
  }
  ev.pending = false;
  ev.content = `Compacted automatically: ${folded.length} older message${folded.length === 1 ? '' : 's'} folded into a summary to free context (about ${Math.round(need / 1000)}k → ${Math.round(after / 1000)}k of ${Math.round(limit / 1000)}k tokens)${by === 'digest' ? '; the model couldn’t write a summary, so it is a plain list of what happened' : ''}`;
  ev.summary = summary;
  hooks.emit('compact', { chat: s, auto: true, folded: folded.length, before: need, after, phase: plan.phase, ...(force ? { overflow: true } : {}) });
  runHooksFor(s, 'PostCompact', { trigger: force ? 'overflow' : 'auto', summary: String(summary || '').slice(0, 8000) }); // (not waited for)
  scheduleUpdate(s, ev); touch(s);
  return true;
}

// Compaction written in advance: once a turn ends and the chat fills more than 60% of the model's window, the
// summary of the older turns is written while nothing else runs (and again when more turns pile up), so the
// compaction at 80% uses it at once instead of stopping the next turn to write it.
const precomputing = new Set();
async function precomputeCompaction(s) {
  if (!s || s.subagent || s.automation || precomputing.has(s.id) || isRunning(s.id)) return;
  const model = physicalModelFor(s);
  if (!model) return;
  const vis = s.messages.filter((m) => !m.hidden && m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
  const lastUser = vis.map((m) => m.role).lastIndexOf('user');
  const earlier = vis.slice(0, lastUser);
  if (earlier.filter((m) => m.role === 'user').length < 2) return;
  const budget = resultBudget(model, contextLimit(model));
  const used = vis.reduce((n, m) => n + estimateTokens(m.role === 'user' ? attachmentText(m, model) : m.role === 'tool' ? String(m.content || '').slice(0, budget) : `${m.content || ''}${JSON.stringify(m.toolCalls || [])}`), 4000);
  if (used < compactLimit(model) * 0.6) return;
  const ids = earlier.map((m) => m.id);
  if (s.precompact && s.precompact.ids.length === ids.length && s.precompact.ids.at(-1) === ids.at(-1)) return; // done already
  precomputing.add(s.id);
  try {
    const base = s.summary || '';
    const { text, by } = await summarizeTurns(model, foldTurns(s, earlier, model), base, undefined, '', await notesAt(s));
    if (!isRunning(s.id) && (s.summary || '') === base) { s.precompact = { ids, text, by, base, at: Date.now() }; touch(s); }
  } catch { /* it is only a head start: the compaction writes its own */ }
  finally { precomputing.delete(s.id); }
}

// Custom modes (lib/modes.js): Markdown files in a project's .comedy/modes or ~/.comedy/modes. The server enforces
// their tools and editPaths on every call (modeToolProblem); the page lists them, filters the tool list the same
// way (modeAllowsTool) and adds the mode's own instructions.
const customModes = new Map(); // folder -> { at, list }
async function loadCustomModes(ws, { force = false } = {}) {
  const k = wsKey(ws || '');
  const hit = customModes.get(k);
  if (!force && hit && Date.now() - hit.at < 30000) return hit.list;
  const list = await api(`/api/modes?ws=${encodeURIComponent(ws || '')}`).then((r) => r.modes || []).catch(() => hit?.list || []);
  customModes.set(k, { at: Date.now(), list });
  return list;
}
function customMode(s) {
  if (!s?.mode || MODES[s.mode]) return null;
  return customModes.get(wsKey(s.workspace || ''))?.list.find((m) => m.name === s.mode) || null;
}
const toolGlob = (g) => new RegExp(`^${String(g).replace(/[.+^$()|[\]\\{}]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
const modeAllowsTool = (mode, name) => !mode?.tools || mode.tools.some((t) => (/[*?]/.test(t) ? toolGlob(t).test(name) : t.toLowerCase() === String(name).toLowerCase()));
function setMode(mode) {
  const s = state.current; if (!s) return;
  const cm = MODES[mode] ? null : customModes.get(wsKey(s.workspace || ''))?.list.find((m) => m.name === mode);
  if (!MODES[mode] && !cm) { toast(T('There is no mode called {0} here.', mode), true); return; }
  // A custom mode's preset becomes the chat's permission, unless you chose one for this chat yourself.
  if (cm?.preset && PERMS[cm.preset] && (!s.permission || s.permissionByMode)) { s.permission = cm.preset; s.permissionByMode = true; }
  else if (!cm?.preset && s.permissionByMode) { delete s.permission; delete s.permissionByMode; }
  s.mode = mode; touch(s, false, true); renderHeader();
  const m = activeModel();
  if (mode !== 'chat' && m && !hasCap(m, 'tools')) toast(`${m.name} has no tool support, so it will just chat. Pick a model with the “tools” badge for ${mode} mode.`);
}

// ------------------------------------------------------------------ attachments (Ollama-style)
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|yaml|yml|toml|ini|cfg|conf|log|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cc|cs|php|swift|sh|bash|ps1|bat|cmd|sql|lua|r|m|vue|svelte|tex|env|gitignore|dockerfile)$/i;
const DOC_EXT = /\.(pdf|docx|pptx|xlsx|odt|odp|ods)$/i;

const fileToBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});

// Extract video metadata (duration, width, height) and up to 8 evenly spaced JPEG frames
// (longest side <= 768 px, quality 0.8) in the page using HTMLVideoElement + canvas.
// Gives up cleanly after ~15 s or when the browser cannot decode the container/codec.
// plugin: the video frames plugin (public/plugins/videoframes.js): a frame every 0.2 s (at most 300, spread over a
// longer video), 512 px, and a frame that looks the same as the last one kept is stored as { n, t, same } with no
// picture. Each kept frame has d, how much it changed. The time limit grows with the number of frames (seeking is
// about 6 ms a frame here); reading that stops early keeps what it has, and readTo says how far it got.
// pick: the video tools (runVideoTool): (width, height, duration) => { times, box?, width?, height? } or { error },
// once the video's size is known: which moments to read, which part of the picture (box, in the video's pixels) and
// at what size; frames come back { t, data } in that order, as `type` (image/png: built-in vision opens PNG on every
// system).
async function extractVideoFrames(file, { maxFrames = 8, maxSide = 768, quality = 0.8, timeoutMs = 15000, plugin = false, onProgress = null, pick = null, type = 'image/jpeg' } = {}) {
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') return { frames: [] };
  if (plugin) { maxSide = FRAME_SIDE; quality = FRAME_QUALITY; }
  let deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(0, deadline - Date.now());
  const waitEvent = (el, okEvents, errEvents, ms) => new Promise((resolve) => {
    if (ms <= 0) return resolve(false);
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      for (const ev of okEvents) el.removeEventListener(ev, onOk);
      for (const ev of errEvents) el.removeEventListener(ev, onErr);
      resolve(ok);
    };
    const onOk = () => finish(true);
    const onErr = () => finish(false);
    const timer = setTimeout(() => finish(false), ms);
    for (const ev of okEvents) el.addEventListener(ev, onOk, { once: true });
    for (const ev of errEvents) el.addEventListener(ev, onErr, { once: true });
  });

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(file);
  try {
    const metaReady = waitEvent(video, ['loadedmetadata', 'loadeddata'], ['error'], remaining());
    video.src = url;
    if (!(await metaReady)) return { frames: [] };

    let rawDur = Number(video.duration);
    if ((!Number.isFinite(rawDur) || rawDur <= 0) && video.seekable?.length) {
      const end = video.seekable.end(video.seekable.length - 1);
      if (Number.isFinite(end) && end > 0) rawDur = end;
    }
    const duration = Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur * 10) / 10 : undefined;
    const width = video.videoWidth > 0 ? Math.round(video.videoWidth) : undefined;
    const height = video.videoHeight > 0 ? Math.round(video.videoHeight) : undefined;

    const chosen = pick ? pick(width, height, Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0) : null;
    if (chosen?.error) return { duration, width, height, frames: [], error: chosen.error };
    const box = chosen?.box || null;
    const dims = chosen?.width ? { width: chosen.width, height: chosen.height } : fitFrameSize(box ? box.w : width, box ? box.h : height, maxSide);
    if (!dims.width || !dims.height) return { duration, width, height, frames: [] };

    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { duration, width, height, frames: [] };
    if (chosen) ctx.imageSmoothingQuality = 'high'; // a region enlarged for a closer look

    const frames = [];
    const plan = plugin && !chosen ? frameTimes(rawDur) : null;
    const timestamps = chosen ? chosen.times : plan ? plan.times : videoFrameTimestamps(rawDur, maxFrames);
    if (plan) deadline = Date.now() + Math.min(120000, timeoutMs + 150 * timestamps.length);
    // The grey copy the duplicate check compares (sameFrame); the last kept frame's copy and number.
    const sig = plan ? Object.assign(document.createElement('canvas'), { width: SIG_W, height: SIG_H }) : null;
    const sigCtx = sig ? sig.getContext('2d', { willReadFrequently: true }) : null;
    let lastSig = null; let lastKept = 0;
    const grey = () => {
      sigCtx.drawImage(canvas, 0, 0, SIG_W, SIG_H);
      const px = sigCtx.getImageData(0, 0, SIG_W, SIG_H).data;
      const out = new Uint8Array(SIG_W * SIG_H);
      for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
      return out;
    };
    for (const [idx, t] of timestamps.entries()) {
      if (remaining() <= 0) break;
      if (video.readyState < 2 || Math.abs((video.currentTime || 0) - t) > 0.02) {
        const waitSeek = waitEvent(video, ['seeked', ...(t === 0 ? ['loadeddata', 'canplay'] : [])], ['error'], remaining());
        // A chosen moment (the video tools) is read 4 ms in: a seek to the very start of a frame can show the one
        // before it. 4 ms is under half a frame even at 120 frames a second.
        try { video.currentTime = chosen ? t + 0.004 : t; } catch { break; }
        if (!(await waitSeek)) break;
      }
      if (video.readyState < 2 && remaining() > 0) {
        if (!(await waitEvent(video, ['loadeddata', 'canplay'], ['error'], remaining()))) break;
      }
      if (video.readyState < 2) break;
      try {
        if (box) ctx.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, dims.width, dims.height);
        else ctx.drawImage(video, 0, 0, dims.width, dims.height);
        if (chosen) {
          const b64 = String(canvas.toDataURL(type, quality) || '').split(',')[1];
          if (!b64) break;
          frames.push({ t: Math.round(t * 100) / 100, data: b64 });
          continue;
        }
        if (plan) {
          const n = idx + 1;
          const now = grey();
          if (lastSig && sameFrame(now, lastSig)) frames.push({ n, t: Math.round(t * 100) / 100, same: lastKept });
          else {
            let d = 255;
            if (lastSig) { let sum = 0; for (let i = 0; i < now.length; i++) sum += Math.abs(now[i] - lastSig[i]); d = Math.round((sum / now.length) * 10) / 10; }
            const b64 = String(canvas.toDataURL('image/jpeg', quality) || '').split(',')[1];
            if (!b64) break;
            frames.push({ n, t: Math.round(t * 100) / 100, data: b64, d });
            lastSig = now; lastKept = n;
          }
          if (onProgress && (n % 10 === 0 || n === timestamps.length)) onProgress(n, timestamps.length);
          continue;
        }
        const b64 = String(canvas.toDataURL('image/jpeg', quality) || '').split(',')[1];
        if (b64) frames.push({ t: Math.round(t * 10) / 10, data: b64 });
      } catch {
        break;
      }
    }
    if (plan) {
      const out = { duration, width, height, frames, fps: plan.fps, spread: timestamps.length > 1 && plan.fps < 4.99 };
      if (frames.length && frames.length < timestamps.length) out.readTo = frames.at(-1).t; // stopped early
      return out;
    }
    return { duration, width, height, frames };
  } finally {
    try { video.pause(); } catch { /* ignore */ }
    video.removeAttribute('src');
    try { video.load(); } catch { /* ignore */ }
    URL.revokeObjectURL(url);
  }
}

async function addFiles(files) {
  const list = state.attachments; // this chat's attachments, even if you switch chats while they are read
  const shown = () => { if (list === state.attachments) renderAttachments(); };
  for (const file of files) {
    const a = { id: uid(), name: file.name, mime: file.type || 'application/octet-stream', loading: true };
    list.push(a); shown(); keepDraft();
    try {
      if (file.type.startsWith('image/')) {
        if (file.size > 15e6) throw new Error('image over 15 MB');
        a.kind = 'image'; a.data = await fileToBase64(file);
      } else if (file.type.startsWith('video/') || (!file.type.startsWith('audio/') && VIDEO_EXT.test(file.name))) {
        if (file.size > 200e6) throw new Error('video over 200 MB');
        a.kind = 'video';
        a.mime = videoMime(file.name, file.type);
        a.size = file.size;
        rememberVideoFile(a.id, file); // for the video tools while this page is open (and kept below)
        shown();
        // The video frames plugin (Settings → General): a frame every 0.2 s; off, 8 still frames as before.
        let drawn = 0;
        const progress = (done, total) => { a.progress = [done, total]; if (Date.now() - drawn > 250) { drawn = Date.now(); shown(); } };
        const plugin = videoFramesOn(state.settings);
        const meta = await extractVideoFrames(file, plugin ? { plugin: true, onProgress: progress } : {}).catch(() => ({ frames: [] }));
        delete a.progress;
        if (meta.duration > 0) a.duration = meta.duration;
        if (meta.width > 0) a.width = meta.width;
        if (meta.height > 0) a.height = meta.height;
        if (meta.frames?.length) a.frames = meta.frames;
        if (meta.frames?.length && meta.fps) {
          a.fps = meta.fps;
          if (meta.spread) a.spread = true;
          if (meta.readTo) a.readTo = meta.readTo;
        }
        // Its sound track, measured (the hidden hearing plugin); a video without one just has no Sound Sheet.
        a.progress = 'sound'; shown();
        const heard = await hearFile(file, { video: true, seconds: a.duration });
        if (heard.hearing) Object.assign(a, heard);
        await keepVideo(a, file); // the hidden video tools look at it again later (kept with its sound, else here)
      } else if (file.type.startsWith('audio/') || AUDIO_EXT.test(file.name)) {
        // No model here hears sound: the hidden hearing plugin measures it into a Sound Sheet and a picture of it.
        if (file.size > 200e6) throw new Error('sound over 200 MB');
        a.kind = 'audio';
        a.size = file.size;
        if (!a.mime.startsWith('audio/')) a.mime = audioMime(file.name);
        a.progress = 'sound'; shown();
        Object.assign(a, await hearFile(file));
        if (a.hearing?.duration > 0) a.duration = a.hearing.duration;
        if (a.hearingError) toast(T('Couldn’t measure {0}: {1}', file.name, trUi(a.hearingError)), true);
      } else if (DOC_EXT.test(file.name) || file.type === 'application/pdf') {
        if (file.size > 60e6) throw new Error('document over 60 MB');
        const { text, scan, found, pictures } = await api('/api/extract', { method: 'POST', body: JSON.stringify({ name: file.name, data: await fileToBase64(file) }) });
        if (!scan && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) && !String(text || '').trim()) throw new Error('no text to read in it');
        a.kind = 'text'; Object.assign(a, cutText(text));
        // A scan (lib/pdfpages.js): its pages go along as pictures too, made light enough for a chat.
        if (scan) a.scan = { ...scan, found };
        if (pictures?.length) a.pages = await Promise.all(pictures.map(async (p) => ({ page: p.page, ...(await lightPicture(p.data, p.mime).catch(() => ({ mime: p.mime, data: p.data }))) })));
      } else if (file.type.startsWith('text/') || TEXT_EXT.test(file.name) || file.size < 2e6) {
        const text = await file.text();
        if (/\u0000/.test(text.slice(0, 5000))) throw new Error('looks like a binary file');
        a.kind = 'text'; Object.assign(a, cutText(text));
      } else throw new Error('unsupported file type');
      a.loading = false; delete a.progress;
    } catch (e) {
      if (list.includes(a)) list.splice(list.indexOf(a), 1);
      toast(T('Couldn’t attach {0}: {1}', file.name, trUi(e.message)), true);
    }
    shown();
  }
}
// "Add Folder" in the + menu: the folder goes with your message as a list of what is in it (big generated folders
// such as node_modules left out), and the AI may read the files in it for the rest of this chat without asking.
async function addFolder() {
  const s = state.current; if (!s) return;
  const picked = await pickFolderNative(s.workspace, 'attach');
  if (picked === undefined) { toast('The folder picker isn’t available here. Type @ and pick a folder instead.', true); return; }
  if (!picked) return;
  await attachFolder(picked);
}
// What was dropped or pasted: files go along as files, a folder the way Add folder does it. (The list has to be read
// before anything waits: the browser empties it.)
function takeFiles(dt) {
  const files = []; const folders = [];
  for (const it of [...(dt?.items || [])]) {
    if (it.kind !== 'file') continue;
    const entry = it.webkitGetAsEntry?.(); const file = it.getAsFile();
    if (entry?.isDirectory) folders.push({ name: entry.name, entry, file }); else if (file) files.push(file);
  }
  if (!files.length && !folders.length) files.push(...(dt?.files || []));
  if (files.length) addFiles(files);
  (async () => { for (const f of folders) await addDroppedFolder(f); })();
  return files.length + folders.length > 0;
}
// The desktop app knows where the folder is. A browser doesn't say, so the server looks for it on this PC by its name and
// what is in it (lib/findfolder.js); not found, or more than one: you pick it.
async function addDroppedFolder({ name, entry, file }) {
  const at = file ? window.comedyDesktop?.pathOf?.(file) : '';
  if (at) { await attachFolder(at); return; }
  const names = await new Promise((ok) => { const all = []; const r = entry.createReader(); const more = () => r.readEntries((l) => { if (!l.length || all.length >= 200) ok(all); else { all.push(...l.map((x) => x.name)); more(); } }, () => ok(all)); more(); });
  const found = await api('/api/fs/find-folder', { method: 'POST', body: JSON.stringify({ name, names, workspace: state.current?.workspace || '' }) }).catch(() => null);
  if (found?.paths?.length === 1) { await attachFolder(found.paths[0]); return; }
  toast(T('A browser doesn’t say where “{0}” is. Pick it in the window that opens.', name));
  await addFolder();
}
// A folder goes with the message as its listing (the + menu's Add folder, and @folder/ in the box).
async function attachFolder(picked) {
  const list = state.attachments;
  if (list.some((x) => x.kind === 'folder' && x.path === picked)) return;
  const a = { id: uid(), kind: 'folder', name: picked.split(/[\\/]/).filter(Boolean).pop() || picked, path: picked, loading: true };
  list.push(a); if (list === state.attachments) renderAttachments(); keepDraft();
  try {
    const r = await api('/api/fs/tree', { method: 'POST', body: JSON.stringify({ path: picked }) });
    Object.assign(a, { text: r.text, files: r.files, skipped: r.skipped, loading: false });
  } catch (e) {
    if (list.includes(a)) list.splice(list.indexOf(a), 1);
    toast(`Couldn’t add ${a.name}: ${e.message}`, true);
  }
  if (list === state.attachments) renderAttachments();
}
// The measured sounds of this chat, in order (sound files and videos' sound tracks; the hidden hearing plugin), for
// listen_to_sound: { name, kind, a }.
const chatSounds = (s) => (s?.messages || []).filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.hearing && (a.kind === 'audio' || a.kind === 'video')).map((a) => ({ name: a.name, kind: a.kind === 'video' ? 'video' : 'sound', a })));
// Pictures anywhere in this chat (attached ones, and ones waiting in the message box).
const chatHasImages = (s) => !!s && (s.messages.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.kind === 'image')) || (s === state.current && state.attachments.some((a) => a.kind === 'image')));
// Folders added to this chat with "Add Folder", /add-dir or its environment's other folders: the AI can read inside
// them without being asked each time. (/add-dir and environment folders used to be counted on the chip but never
// sent with the tool calls, so they didn't actually open anything.)
const addedFolders = (s) => [...new Set([...(s.addedFolders || []), ...(scratchOf(s) ? [scratchOf(s)] : []), ...s.messages.filter((m) => m.role === 'user').flatMap((m) => (m.attachments || []).filter((a) => a.kind === 'folder' && a.path).map((a) => a.path))])];
function inAddedFolder(s, p) {
  if (!p || typeof p !== 'string' || !/^([a-zA-Z]:[\\/]|[\\/])/.test(p) || /(^|[\\/])\.\.([\\/]|$)/.test(p)) return false;
  const norm = (x) => `${String(x).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}/`;
  return addedFolders(s).some((f) => norm(p).startsWith(norm(f)));
}
// Why the chosen model can't make full use of an attachment, or '' when it can.
function attachmentWarning(a, model) {
  if (!model || a.loading) return '';
  if (a.kind === 'image') return hasCap(model, 'vision') ? '' : 'This model doesn’t support images.';
  if (a.kind === 'audio') return a.hearingError ? T('Not measured ({0}): the AI gets only its name', trUi(a.hearingError)) : '';
  if (a.kind === 'video') {
    if (hasCap(model, 'vision')) return '';
    return a.frames?.length ? 'This model doesn’t support images.' : '';
  }
  if (a.kind === 'text') {
    const tokens = Math.ceil((a.text || '').length / 3.5); // rough: a token is 3 to 4 characters
    const limit = contextLimit(model);
    if (a.scan && !a.scan.found && !hasCap(model, 'vision')) return T('No text was found in this scan, and this model can’t see pictures');
    if (tokens > limit) return T('Too long for this model (about {0}k of {1}k tokens); the end will be cut off', num(Math.round(tokens / 1000)), num(Math.round(limit / 1000)));
    if (tokens > limit * 0.7) return 'Nearly fills this model’s context; answers may miss parts of it';
  }
  return '';
}
// A picture for a model that can't see: the warning, then the offer of the built-in vision (hidden plugin, plugins/vision.js).
function visionChipNote(a) {
  const on = visionOn(a, state.current);
  return on
    ? `<div class="attach-warn seen">${esc(VISION_TEXT.cant)}. ${esc(VISION_TEXT.on)} <button class="attach-act" data-vision-off="${a.id}">${esc(VISION_TEXT.off)}</button></div>`
    : `<div class="attach-warn">${esc(VISION_TEXT.cant)}. <button class="attach-act" data-vision="${a.id}">${esc(VISION_TEXT.offer)}</button> ${esc(VISION_TEXT.caution)}</div>`;
}
function renderAttachments() {
  const model = activeModel();
  const nums = numberImages(state.current?.messages || [], state.attachments); // the number each picture will be sent with
  $('#attachments').innerHTML = state.attachments.map((a) => {
    const warn = attachmentWarning(a, model); const blind = warn && (a.kind === 'image' || a.kind === 'video');
    return `<div class="attach-chip ${a.loading ? 'loading' : ''}${warn ? (blind && visionOn(a, state.current) ? ' warn seen' : ' warn') : ''}" data-id="${a.id}"${warn && !blind ? ` title="${esc(warn)}"` : ''}>`
    + (blind ? visionChipNote(a) : warn ? `<div class="attach-warn">${esc(warn)}</div>` : '') + `<div class="attach-row">` + attachChipInner(a, nums.get(a)) + '</div></div>'; }).join('');
  keepDraft(); // whatever added or removed an attachment, the chat's draft follows
}
// A sound's length and loudness, as measured (the hearing plugin): " · 3:12 · -9.1 LUFS".
const soundInfo = (a) => (a.hearing ? `${a.hearing.duration > 0 ? ` · ${fmtClock(mediaLen(a.hearing.duration))}` : ''}${a.hearing.loud?.integrated != null ? ` · ${a.hearing.loud.integrated.toFixed(1)} LUFS` : ''}` : '');
// A video's frames, as the AI gets them (the video frames plugin): "62 frames".
const framesInfo = (a) => (a.kind === 'video' && a.fps && a.frames?.length ? ` · ${many(numberedFrames(a).length, '1 frame', '{0} frames')}` : '');
// What a text attachment says about itself: its size, or how much of it fits; and how many pages a scan has.
const textInfo = (a) => `${a.scan ? ` · ${esc(many(a.scan.pages, '1 scanned page', '{0} scanned pages'))}${a.scan.read < a.scan.pages ? ` (${esc(T('the first {0} are read', num(a.scan.read)))})` : ''}` : ''}${a.cut ? ` · <b class="cut-note">${esc(cutNote(a, T))}</b>` : ''}`;
function attachChipInner(a, no = 0) {
  const info = a.loading ? (a.progress === 'sound' ? ` (${T('measuring the sound…')})` : a.progress ? ` (${T('reading frames {0} of {1}…', a.progress[0], a.progress[1])})` : ' (reading…)') : a.kind === 'audio' ? soundInfo(a) : a.part ? ` · ${esc(a.part)}` : a.kind === 'text' ? textInfo(a) || ` · ${(a.text.length / 1000).toFixed(1)}k chars` : a.kind === 'folder' ? ` · ${a.files || 0} file${a.files === 1 ? '' : 's'}` : a.kind === 'video' && a.duration > 0 ? ` · ${fmtClock(mediaLen(a.duration))}${framesInfo(a)}` : '';
  return `
    ${a.kind === 'image' ? `<img src="data:${esc(a.mime)};base64,${a.data}" alt="">` : ic(a.kind === 'folder' ? 'folder' : a.kind === 'video' ? 'film' : a.kind === 'audio' ? 'music' : 'file')}
    ${a.kind === 'image' && no ? `<b class="img-no">${esc(T('Image {0}', no))}</b>` : ''}<span title="${esc(a.path || a.name)}" data-keep="title"><span class="notranslate">${esc(a.name)}</span>${info}</span>
    <button class="icon-btn" data-remove="${a.id}" title="Remove">${ic('x')}</button>`;
}

// ------------------------------------------------------------------ import / export
// ```mermaid sources in a message. The offline HTML export draws them in the page first and posts the SVGs, so the
// file holds pictures and never needs mermaid itself. (Only backtick fences: that is what the exporter reads.)
function mermaidFences(text) {
  const out = [];
  const re = /^[ \t]*```[ \t]*mermaid\b[^\n]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*$/gm;
  let m;
  while ((m = re.exec(String(text || '')))) { const src = m[1].trim(); if (src) out.push(src); }
  return out;
}
async function diagramSvgsForExport(ids) {
  const chats = [];
  const wanted = ids?.length ? ids : (state.sessions || []).map((s) => s.id);
  for (let i = 0; i < wanted.length; i += 6) {
    const batch = wanted.slice(i, i + 6).map(async (id) => {
      const live = state.loaded.get(id);
      if (live?.messages) return live;
      try { return fromTree(await api(`/api/sessions/${encodeURIComponent(id)}`)); } catch { return null; }
    });
    chats.push(...(await Promise.all(batch)).filter(Boolean));
  }
  const sources = [...new Set(chats.flatMap((s) => (s.messages || [])
    .filter((m) => !m.hidden && (m.role === 'user' || m.role === 'assistant'))
    .flatMap((m) => mermaidFences(m.content))))];
  if (!sources.length) return null;
  let svgs = {};
  try { svgs = window.diagramSvgs?.(sources) || {}; } catch { svgs = {}; }
  const missing = sources.filter((src) => !svgs[src]);
  if (missing.length) {
    try { Object.assign(svgs, (await window.drawDiagramSources?.(missing, 8000)) || {}); } catch { /* best effort */ }
  }
  return Object.keys(svgs).length ? svgs : null;
}
async function exportSessions(ids, withSettings, { format = 'json', sanitize = false } = {}) {
  const q = new URLSearchParams();
  if (ids?.length) q.set('ids', ids.join(','));
  if (withSettings && format === 'json') q.set('settings', '1');
  if (format !== 'json') q.set('format', format);
  if (sanitize) q.set('sanitize', '1');
  // An HTML export carries the diagrams the app has already drawn. A GET cannot hold that much, so it is a POST with
  // the same parameters as the query; every other format keeps the plain GET.
  let res;
  if (format === 'html') {
    const diagrams = await diagramSvgsForExport(ids);
    res = await fetch('/api/export', {
      method: 'POST',
      headers: { 'x-comedy': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ ids: ids || [], settings: !!withSettings, format, sanitize, diagrams }),
    });
  } else {
    res = await fetch(`/api/export?${q}`, { headers: { 'x-comedy': '1' } });
  }
  if (!res.ok) { toast('Export failed', true); return; }
  const name = (res.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'comedy-harness-export.json';
  const blob = await res.blob();
  const r = await download(blob, name);
  if (r.saved) toast(ids?.length ? many(ids.length, 'Exported 1 chat → {1}', 'Exported {0} chats → {1}', r.name) : T('Exported every chat → {0}', r.name));
}
// Saves a file of the page. A notice that it was saved comes after this, and only when `saved` is true.
async function download(blob, name) {
  const r = await saveFile(blob, name);
  if (r.failed) toast(T('It couldn’t be saved'), true);
  return r;
}
function exportMarkdown(s) {
  const lines = [`# ${s.title}`, '', `_${T('Exported from Comedy Harness on {0}', new Date().toLocaleString(dateLocale()))}_`, ''];
  for (const m of s.messages) {
    if (m.role === 'user') lines.push(`## ${T('You')}`, '', m.content || '', ...(m.attachments || []).map((a) => `- ${T('Attachment: {0}', a.name)}`), '');
    else if (m.role === 'assistant') {
      lines.push(`## ${m.model?.name || 'Assistant'}`, '');
      if (m.content) lines.push(plainReply(m), '');
      for (const t of m.toolCalls || []) {
        const r = s.messages.find((x) => x.role === 'tool' && x.toolCallId === t.id);
        lines.push(`<details><summary>${T('Tool: {0}', `${t.name} ${argPreview(t)}`)}</summary>`, '', '```', (r?.content || T('(no result)')).slice(0, 3000), '```', '</details>', '');
      }
    } else if (m.role === 'event' && m.kind === 'chess' && m.chess) lines.push('```pgn', CG.pgn(m.chess, chessName(s, m.chess)), '```', '');
    else if (m.role === 'event') lines.push(`> ${m.content}`, '');
  }
  download(new Blob([lines.join('\n')], { type: 'text/markdown' }), `${fileTitle(shownTitle(s.title), 'chat')}.md`);
}
async function importFiles(files, applySettings) {
  const totals = { added: 0, updated: 0, skipped: 0, invalid: 0 };
  for (const f of files) {
    try {
      const bundle = JSON.parse(await f.text());
      const r = await api('/api/import', { method: 'POST', body: JSON.stringify({ bundle, applySettings }) });
      for (const k of Object.keys(totals)) totals[k] += r[k] || 0;
    } catch (e) { toast(`${f.name}: ${e.message}`, true); }
  }
  state.loaded.clear(); if (state.current?.messages.length) state.loaded.set(state.current.id, state.current);
  if (applySettings) { state.settings = await api('/api/settings'); applyTheme(); await loadModels(true); }
  await refreshSessions();
  return totals;
}

// ------------------------------------------------------------------ dialogs
// Wraps tab/segment labels so each reserves its bold width: a selected (bold) tab then never pushes its neighbours.
function reserveBold(root) {
  for (const b of $$('.seg button, .tabs button, .cust-tabs button', root)) {
    for (const n of [...b.childNodes]) {
      if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
      const span = document.createElement('span');
      span.className = 'lbl'; span.dataset.t = n.nodeValue.trim(); span.textContent = n.nodeValue.trim();
      b.replaceChild(span, n);
    }
  }
}
// Esc and a click outside close every dialog (the Esc key clicks the backdrop). onClose: for one that waits for an
// answer. A form you typed in asks first, in the dialog itself, so nothing typed is lost to a slip of the mouse.
const typedIn = new Set(); // the text fields typed in since the dialog opened
let pressedInside = false; // a drag that starts in the dialog and ends outside (selecting text) is not a click outside
document.addEventListener('pointerdown', (e) => { pressedInside = !!e.target.closest?.('#modal'); }, true);
$('#modal').addEventListener('input', (e) => {
  const f = e.target;
  if (!f.matches?.('textarea, input:not([type]), input[type=text], input[type=password], input[type=url], input[type=email], input[type=number]')) return;
  if (/search|filter/i.test(`${f.id} ${f.className}`)) return; // only narrows a list
  typedIn.add(f);
});
const unsavedText = () => !!$('#modal .modal-actions .primary') && [...typedIn].some((f) => f.isConnected && f.value.trim() !== String(f.defaultValue || '').trim());
const onOutside = (leave) => (e) => {
  if (e.target.id !== 'modal-backdrop') return;
  if (e.isTrusted && pressedInside) { pressedInside = false; return; }
  if (!unsavedText()) { leave(); return; }
  let bar = $('#modal .modal-ask');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'modal-ask'; bar.setAttribute('role', 'alert');
    bar.innerHTML = `<span>${esc(T('What you typed isn’t saved yet.'))}</span><div class="spacer"></div><button class="btn small" data-ask="leave">${esc(T('Close Without Saving'))}</button><button class="btn small primary" data-ask="stay">${esc(T('Keep Writing'))}</button>`;
    const back = [...typedIn].find((f) => f.isConnected);
    bar.querySelector('[data-ask=stay]').onclick = () => { bar.remove(); back?.focus(); };
    bar.querySelector('[data-ask=leave]').onclick = leave;
    $('#modal').append(bar);
  }
  bar.scrollIntoView({ block: 'nearest' });
  bar.querySelector('[data-ask=stay]').focus();
};
function openModal(html, onMount, { onClose = null } = {}) {
  const was = $('#modal').querySelector('h2')?.textContent || '';
  typedIn.clear(); delete $('#modal').dataset.page;
  $('#modal-backdrop').onclick = onOutside(() => { closeModal(); onClose?.(); });
  $('#modal').innerHTML = html;
  // Another dialog starts at its top (one opened from a scrolled Settings page kept that scroll); the same dialog
  // drawn again (a list that changed, a tab) keeps its place.
  if (($('#modal').querySelector('h2')?.textContent || '') !== was) $('#modal').scrollTop = 0;
  reserveBold($('#modal'));
  if ($('#modal-backdrop').classList.contains('hidden')) $('#find-q')?.blur(); // a dialog that opens takes the cursor from Find; after that Find keeps it (cursorLater)
  $('#modal-backdrop').classList.remove('hidden');
  onMount?.($('#modal'));
  cursorLater(() => $('#modal').querySelector('input:not([type=checkbox]):not([type=radio]),textarea,button.primary')?.focus({ preventScroll: true }), 30);
}
function closeModal() { $('#modal-backdrop').classList.add('hidden'); $('#modal-backdrop').onclick = null; typedIn.clear(); $('#modal').classList.remove('wide', 'lang-modal'); $('#modal').innerHTML = ''; }
// Which list a dialog shows (set by the page that drew it), so Undo can draw it again while it is still open.
const modalShows = (page) => !$('#modal-backdrop').classList.contains('hidden') && $('#modal').dataset.page === page;

// Dialog buttons get their own handlers. A listener on the shared #modal would also catch the click that opened
// the dialog (still bubbling up from a button of the modal it replaced) and stay behind for later modals.
// (Every confirm's main button is the accent one, deletes included: the old "danger" switch drew the same either way.)
function confirmDialog(title, body, okText = 'OK', noText = 'Cancel') {
  return new Promise((resolve) => {
    // noText null: a notice with only the one button
    openModal(`<h2>${esc(title)}</h2><p class="sub">${esc(body)}</p><div class="modal-actions">${noText == null ? '' : `<button class="btn" data-x="no">${esc(noText)}</button>`}<button class="btn primary" data-x="yes">${esc(okText)}</button></div>`, (el) => {
      for (const b of $$('[data-x]', el)) b.onclick = () => { closeModal(); resolve(b.dataset.x === 'yes'); };
    });
    $('#modal-backdrop').onclick = onOutside(() => { closeModal(); resolve(false); });
  });
}
// okText: what the button does (Rename, Run, Create…).
function promptDialog(title, value = '', okText = 'Save') {
  return new Promise((resolve) => {
    openModal(`<h2>${esc(title)}</h2><div class="field" style="margin-top:12px"><input type="text" id="prompt-val" value="${esc(value)}"></div><div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(T(okText))}</button></div>`, (el) => {
      const inp = $('#prompt-val', el);
      cursorLater(() => { inp.focus(); inp.select(); }, 40);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { closeModal(); resolve(inp.value); } });
      for (const b of $$('[data-x]', el)) b.onclick = () => { const v = inp.value; closeModal(); resolve(b.dataset.x === 'yes' ? v : null); };
    });
    $('#modal-backdrop').onclick = onOutside(() => { closeModal(); resolve(null); });
  });
}

// One form instead of a row of one-line questions: fields [{ key, label, value, multiline, placeholder, required,
// options: [[value, label]] }]. Resolves to { key: value } or null (cancelled). A required field left empty is pointed out.
function formDialog(title, fields, okText = 'Save') {
  return new Promise((resolve) => {
    const input = (f, i) => (f.options
      ? `<select id="fd-${i}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : f.multiline ? `<textarea id="fd-${i}" class="${f.mono ? 'mono notranslate' : 'notranslate'}" spellcheck="false" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`
        : f.browse ? `<div class="with-browse"><input type="text" id="fd-${i}" class="notranslate" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" spellcheck="false"><button type="button" class="btn" data-browse="#fd-${i}" data-purpose="${esc(f.browse)}"${f.under ? ` data-under="${esc(f.under)}"` : ''}>${esc(T('Browse…'))}</button></div>`
          : `<input type="text" id="fd-${i}" class="notranslate" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" spellcheck="false">`);
    openModal(`<h2>${esc(title)}</h2>${fields.map((f, i) => `<div class="field" style="margin-top:12px"><label for="fd-${i}">${esc(f.label)}</label>${input(f, i)}</div>`).join('')}
      <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(okText)}</button></div>`, (el) => {
      const get = () => Object.fromEntries(fields.map((f, i) => [f.key, $(`#fd-${i}`, el).value]));
      cursorLater(() => $('#fd-0', el)?.focus(), 40);
      el.querySelector('[data-x=no]').onclick = () => { closeModal(); resolve(null); };
      el.querySelector('[data-x=yes]').onclick = () => {
        const v = get();
        const missing = fields.findIndex((f) => f.required && !String(v[f.key] || '').trim());
        if (missing >= 0) { $(`#fd-${missing}`, el).focus(); toast(T('Fill in “{0}” first.', T(fields[missing].label))); return; }
        closeModal(); resolve(v);
      };
      // Enter saves from a one-line field (a multi-line one keeps Enter for new lines).
      el.querySelectorAll('input[id^=fd-]').forEach((x) => x.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-x=yes]').click(); }));
    });
    $('#modal-backdrop').onclick = onOutside(() => { closeModal(); resolve(null); });
  });
}

// Settings each tab's "Reset to Defaults" puts back. Saved API keys are kept; "Remove" clears one.
const RESETTABLE = {
  // everything the General page saves but your name (checked by scripts/checks/roadmap-part1.test.mjs)
  general: ['defaultWorkspace', 'instructions', 'autoTitle', 'ghostSuggest', 'ghostSuggestLocal', 'showConfidence', 'jokes', 'webSearch', 'notify', 'updateCheck', 'loadingScreen', 'aiBranches', 'midJobSend', 'videoFrames', 'oldPicsOnRequest', 'forkWake', 'ideAutoConnect', 'outputStyle', 'fastModel', 'fallbackModels', 'persistentTerminals'],
  models: ['providerUrls', 'extraModels', 'ollamaUrl', 'contextLength', 'githubUseCli'],
};
let settingsProvider = null; // provider shown in the Models & Keys form
const {
  providerFormHtml, providerPatch, saveProvider, removeProvider,
  obsidianTabHtml, mountObsidianTab, openLanguagePicker,
  mountNotifyState, mountSettingsSearch, openCli, updateEverything,
  mountGitHubSettings, mountIdeSettings, mountSandbox,
} = createSettingsPanes({
  api: (...a) => api(...a), $, $$, esc, ic: (...a) => ic(...a), getState: () => state,
  getProvider: () => settingsProvider, setProvider: (v) => { settingsProvider = v; },
  configuredProviders: () => configuredProviders(), providerName: (...a) => providerName(...a),
  CTX_STOPS, ctxStop, ctxLabel, cloudCache, loadModels: (...a) => loadModels(...a),
  renderAll: () => renderAll(), renderStatus: () => renderStatus(), toast: (...a) => toast(...a),
  autosize: () => autosize(), openModal: (...a) => openModal(...a), closeModal: (...a) => closeModal(...a),
  confirmDialog: (...a) => confirmDialog(...a), putSettings: (...a) => putSettings(...a),
  openSettings: (...a) => openSettings(...a), saveSettingsFrom: (...a) => saveSettingsFrom(...a),
  askNotifications: (...a) => askNotifications(...a), getSettingsTabs: () => SETTINGS_TABS,
  mcpByWs, loadReaTools: () => loadReaTools(), gitCtx: (...a) => gitCtx(...a),
});
// ------------------------------------------------------------------ teams: helpers handed out together
// Each gets a name, the others' names and tasks, send_message and task_board. The lead (the agent that handed out the
// work) can use them too while the team exists; messages to "lead" arrive on its next step.
function formTeam(s, group) {
  s.team ||= { mailbox: {}, board: [] };
  const used = new Set();
  const names = group.map((tc, i) => { let n = String(tc.args?.agent || tc.args?.role || `helper-${i + 1}`).toLowerCase().replace(/[^a-z0-9_-]+/g, '-'); while (used.has(n)) n = `${n}-${i + 1}`; used.add(n); return n; });
  s.team.names = [...new Set([...(s.team.names || []), ...names])];
  group.forEach((tc, i) => { tc.team = { name: names[i], mates: group.map((o, j) => (j === i ? null : { name: names[j], task: String(o.args?.task || '').split('\n')[0].slice(0, 160) })).filter(Boolean) }; });
}
function teamTool(s, tc) {
  const chat = s.subagent ? chatOf(s.id) || s : s;
  const team = chat.team;
  if (!team) return { ok: false, output: 'Error: there is no team now: these tools are for helpers handed out together (and their lead).' };
  const me = s.teamName || 'lead';
  const a = tc.args || {};
  if (tc.name === 'send_message') {
    const to = String(a.to || '').toLowerCase().trim();
    const known = new Set(['lead', ...(team.names || [])]);
    if (!to || !known.has(to)) return { ok: false, output: `Error: "${a.to}" is not on the team. Send to: ${[...known].filter((n) => n !== me).join(', ')}.` };
    (team.mailbox[to] ||= []).push({ from: me, text: String(a.message || '').slice(0, 4000), at: Date.now() });
    return { ok: true, output: `Sent to ${to}.` };
  }
  const act = String(a.action || 'list');
  if (act === 'add') { const id = `t${team.board.length + 1}`; team.board.push({ id, task: String(a.task || '').slice(0, 500), status: 'open', by: me }); return { ok: true, output: `Added ${id}.` }; }
  const item = team.board.find((x) => x.id === a.id);
  if (act === 'claim') { if (!item) return { ok: false, output: `Error: no task ${a.id}.` }; if (item.status !== 'open') return { ok: false, output: `${a.id} is ${item.status} by ${item.owner || item.by}.` }; item.status = 'claimed'; item.owner = me; return { ok: true, output: `${a.id} is yours.` }; }
  if (act === 'done') { if (!item) return { ok: false, output: `Error: no task ${a.id}.` }; item.status = 'done'; item.owner ||= me; item.result = String(a.result || '').slice(0, 2000); return { ok: true, output: `${a.id} marked done.` }; }
  return { ok: true, output: team.board.length ? team.board.map((x) => `${x.id} [${x.status}${x.owner ? ` by ${x.owner}` : ''}] ${x.task}${x.result ? ` → ${x.result}` : ''}`).join('\n') : 'The task board is empty.' };
}
// Messages waiting for someone on the team, as one note (and taken out of the mailbox).
function teamMail(chat, name) {
  const box = chat.team?.mailbox?.[name];
  if (!box?.length) return '';
  chat.team.mailbox[name] = [];
  return box.map((m) => `[Message from ${m.from}: ${m.text}]`).join('\n');
}

// ------------------------------------------------------------------ /recap and /insights
const RECAP_QUESTION = 'Recap this chat for me: what I asked for, what was done (files changed, commands run), what is finished and what is still open. A few short bullets.';
function insightsReport(r, themes = '') {
  const n = (x) => num(x);
  const table = (head, rows) => (rows.length ? `| ${head[0]} | ${head[1]} |\n|---|---:|\n${rows.map(([k, v]) => `| ${String(k).replace(/\|/g, '\\|')} | ${n(v)} |`).join('\n')}\n` : '');
  return [
    `**${many(r.days, 'Your Chats in the Last Day', 'Your Chats in the Last {0} Days')}**: ${[many(r.chats, '1 chat', '{0} chats'), many(r.userMessages, '1 message from you', '{0} messages from you'), many(r.replies, '1 reply', '{0} replies'), T('about {0} tokens', n(r.tokens)), many(r.filesChanged, '1 file changed', '{0} files changed')].join(' · ')}${r.cost ? ` ${T('Cost reported by providers: ${0}', num(r.cost, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}` : ''}`,
    themes ? `**${T('What They Were About')}**\n${themes}` : '',
    table([T('Tool'), T('Calls')], r.tools), r.failedTools.length ? table([T('Tool That Failed Most'), T('Failures')], r.failedTools) : '',
    table([T('Model'), T('Replies')], r.models), table([T('Project'), T('Chats')], r.projects), table([T('Where'), T('Chats')], r.sources),
    r.busiestDays.length ? `${T('Busiest Days')}: ${r.busiestDays.map(([d, c]) => `${d} (${c})`).join(', ')}` : '',
  ].filter(Boolean).join('\n\n');
}

// ------------------------------------------------------------------ output style, fast mode, keyboard shortcuts
const OUTPUT_STYLES = {
  concise: 'Output style: concise. Short answers: the result and what matters, no preamble, no recap of what you did beyond the report.',
  explanatory: 'Output style: explanatory. As you work, briefly explain why you chose each approach and what the code you write does, so the user learns the codebase. Keep explanations short and next to the work.',
  learning: 'Output style: learning. Help the user learn by doing: for small, meaningful pieces (a few lines of logic), leave a clearly marked TODO(user) with a hint instead of writing it, and explain what they will learn. Do the rest yourself.',
};
// /fast: the fast model from Settings for this chat (again: the model before), or thinking off when there is none.
function toggleFast(s) {
  const fast = state.settings.fastModel ? modelFromRef(state.settings.fastModel) : null;
  if (fast) {
    if (s.fastFrom) { s.model = s.fastFrom; delete s.fastFrom; toast(T('Fast Mode off: {0}', s.model.name)); }
    else { s.fastFrom = { ...s.model }; s.model = { provider: fast.provider, name: fast.name }; toast(T('Fast Mode on: {0}', fast.name)); }
  } else if (s.think === 'off' && s.fastThink) { s.think = s.fastThink; delete s.fastThink; toast(T('Fast Mode off')); }
  else { s.fastThink = s.think || 'on'; s.think = 'off'; toast(T('Fast Mode on: thinking off')); }
  touch(s); renderModelButton();
}
// The modes in the order a shortcut goes through them (your own modes are in the mode menu).
function nextMode() {
  const s = state.current; if (!s) return;
  const order = Object.keys(MODES); const next = order[(order.indexOf(s.mode) + 1) % order.length];
  setMode(next); toast(T(MODES[next].label));
}
async function copyLastReply() {
  const m = [...(state.current?.messages || [])].reverse().find((x) => x.role === 'assistant' && String(x.content || '').trim());
  if (!m) { toast(T('No reply to copy yet')); return; }
  if (await copyPlain(m.content)) toast(T('Copied')); else toast(T('Couldn’t copy'), true);
}
// A tab of the side panel: shows it, and closes the panel when it is the one that shows already.
const sideTab = (tab) => () => { const panel = $('#side-panel'); if (state.auxTab === tab && panel && !panel.classList.contains('hidden')) $('#toggle-panel')?.click(); else { panel?.classList.remove('hidden'); $(`[data-aux="${tab}"]`)?.click(); } };
// Keyboard shortcuts: settings.keybindings { action: "ctrl+shift+n" } over the defaults; "" turns one off.
const KEY_ACTIONS = {
  newChat: { label: 'New Chat', key: 'ctrl+n', run: () => newChat() },
  search: { label: 'Search Chats', key: 'ctrl+k', run: () => $('#search').focus() },
  focusInput: { label: 'Focus the Message Box', key: 'ctrl+l', run: () => $('#input')?.focus() },
  toggleSidebar: { label: 'Show or Hide the Sidebar', key: 'ctrl+b', run: () => $('#open-sidebar')?.click() },
  togglePane: { label: 'Show or Hide the Side Pane', key: 'ctrl+j', run: () => $('#toggle-panel')?.click() },
  settings: { label: 'Open Settings', key: 'ctrl+,', run: () => openSettings() },
  prevChat: { label: 'Previous Chat', key: 'alt+arrowleft', run: () => $('#nav-back')?.click() },
  nextChat: { label: 'Next Chat', key: 'alt+arrowright', run: () => $('#nav-fwd')?.click() },
  rewind: { label: 'Undo File Changes (rewind)', key: 'alt+shift+z', run: () => state.current && openRewind(state.current) },
  fast: { label: 'Fast Mode On or Off', key: 'ctrl+shift+f', run: () => state.current && toggleFast(state.current) },
  focusMode: { label: 'Focus Mode On or Off', key: 'alt+shift+f', run: () => toggleFocusMode() },
  findInPage: { label: 'Find in Page', key: 'ctrl+f', run: () => window.comedyFind?.() },
  modelMenu: { label: 'Open the Model Menu', key: 'alt+shift+m', run: () => $('#model-btn')?.click() },
  switchMode: { label: 'Switch to the Next Mode', key: 'alt+m', run: () => nextMode() },
  copyReply: { label: 'Copy the Last Reply', key: 'alt+shift+c', run: () => copyLastReply() },
  // (without keys of their own until you pick some)
  paneTasks: { label: 'Side Pane: Tasks', key: '', run: sideTab('todo') },
  paneArtifacts: { label: 'Side Pane: Artifacts', key: '', run: sideTab('artifacts') },
  paneAgents: { label: 'Side Pane: Agents', key: '', run: sideTab('subagents') },
  paneTerms: { label: 'Side Pane: Terms', key: '', run: sideTab('tasks') },
  paneFiles: { label: 'Side Pane: Files', key: '', run: sideTab('files') },
  paneBrowser: { label: 'Side Pane: Browser', key: '', run: sideTab('browser') },
};
// A Mac's usual keys for back and forward; Option with an arrow moves by a word there.
if (MAC) { KEY_ACTIONS.prevChat.key = 'ctrl+['; KEY_ACTIONS.nextChat.key = 'ctrl+]'; }
const keysNow = () => Object.fromEntries(Object.entries(KEY_ACTIONS).map(([a, v]) => [a, (state.settings.keybindings && a in state.settings.keybindings ? state.settings.keybindings[a] : v.key) || '']));
// The keys of an action as they are now, for tooltips, menus and /help: "Ctrl+N", "⌘N", or '' when it has none.
const keyText = (action) => { const k = keysNow()[action]; return k ? keyCaps(k).join(MAC ? '' : '+') : ''; };
// The buttons whose tooltip names a shortcut: the one you have now, not the one it came with.
const KEY_TIPS = { newChat: ['#new-chat', 'New Chat'], search: ['#nav-search', 'Search Chats'], focusMode: ['#focus-btn', 'Focus Mode'], prevChat: ['#nav-back', 'Previous Chat'], nextChat: ['#nav-fwd', 'Next Chat'], toggleSidebar: ['#open-sidebar', 'Toggle Sidebar'], togglePane: ['#toggle-panel', 'Tasks, Artifacts, Subagents, Terminals, Files & Browser'] };
function syncKeyTips() {
  for (const [action, [sel, name]] of Object.entries(KEY_TIPS)) {
    const el = $(sel); if (!el) continue;
    const keys = keyText(action); el.dataset.keep = 'title'; el.title = keys ? `${T(name)} (${keys})` : T(name);
  }
  const box = $('#search'); const k = keysNow().search; // (the search box names its keys too)
  if (box) { box.dataset.keep = 'placeholder'; box.placeholder = k ? `${T('Search Chats')}  ·  ${keyCaps(k).join(' ')}` : T('Search Chats'); }
}
function keyAction(e) {
  if (['control', 'shift', 'alt', 'meta'].includes(String(e.key).toLowerCase())) return '';
  const name = keyName(e);
  // A plain key or Shift+key in a text box is typing, not a shortcut.
  if (!e.ctrlKey && !e.altKey && !e.metaKey && e.target.closest?.('textarea, input, select, [contenteditable]')) return '';
  const keys = Object.entries(keysNow()); const hit = keys.find(([, k]) => k && k === name)?.[0] || '';
  if (hit || !MAC || !e.ctrlKey || e.metaKey) return hit;
  // A Mac with Ctrl as elsewhere: that works too. In a text box Ctrl+N, K, B… move and cut there, so only Find does.
  const same = keys.find(([, k]) => k && k === keyName(e, false))?.[0] || '';
  return same === 'findInPage' || !e.target.closest?.('textarea, input, select, [contenteditable]') ? same : '';
}
// The shortcuts editor: one row per action with its keys drawn as key caps. Clicking the keys records new ones:
// the modifiers held so far show as you press them, Backspace/Delete turns the shortcut off, Esc (or clicking away)
// keeps the old one. A changed row gets a reset button; two actions on the same keys are marked red.
function openKeys() {
  const vals = keysNow();
  let rec = ''; let held = ''; let setAt = 0;
  const capsHtml = (k) => keyCaps(k).map((p) => `<kbd class="notranslate">${esc(p)}</kbd>`).join('<span class="key-plus">+</span>');
  const capHtml = (a) => {
    if (rec === a) return held ? `${capsHtml(held)}<span class="key-plus">+</span><span class="key-wait">…</span>` : '<span class="key-wait">Press the keys…</span>';
    return vals[a] ? capsHtml(vals[a]) : '<span class="key-off">Off</span>';
  };
  openModal(`<div id="keys-modal"><h2>Keyboard Shortcuts</h2><p class="sub">Click a shortcut and press the new keys. Backspace turns it off, Esc cancels.</p>
    <div class="keys-list">${Object.entries(KEY_ACTIONS).map(([a, v]) => `<div class="key-row" data-row="${a}"><span class="key-label">${esc(v.label)}</span><button type="button" class="key-cap" data-key="${a}"></button><button type="button" class="icon-btn key-reset" data-reset="${a}" title="Reset to Default">${ic('undo')}</button></div>`).join('')}</div>
    <div class="help" id="keys-dupes"></div>
    <div class="modal-actions"><button class="btn" data-x="reset">Reset to Defaults</button><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div></div>`, (el) => {
    const paint = () => {
      const seen = {}; for (const k of Object.values(vals)) if (k) seen[k] = (seen[k] || 0) + 1;
      const twice = Object.keys(seen).filter((k) => seen[k] > 1);
      el.querySelectorAll('.key-row').forEach((r) => {
        const a = r.dataset.row; const cap = r.querySelector('.key-cap');
        cap.innerHTML = capHtml(a);
        cap.classList.toggle('rec', rec === a);
        r.classList.toggle('clash', twice.includes(vals[a]));
        r.classList.toggle('changed', vals[a] !== KEY_ACTIONS[a].key);
      });
      $('#keys-dupes', el).textContent = twice.length ? T('Used twice: {0}', twice.map((k) => keyCaps(k).join('+')).join(', ')) : '';
    };
    const stop = () => { rec = ''; held = ''; paint(); };
    el.querySelectorAll('.key-cap').forEach((cap) => {
      const a = cap.dataset.key;
      cap.addEventListener('click', (e) => {
        if (rec === a || (e.detail === 0 && Date.now() - setAt < 400)) return; // the Space or Enter that was just recorded also "clicks"
        rec = a; held = ''; cap.focus(); paint();
      });
      cap.addEventListener('blur', () => { if (rec === a) stop(); });
      cap.addEventListener('keyup', (e) => { if (rec === a) { held = heldKeys(e); paint(); } });
      cap.addEventListener('keydown', (e) => {
        if (rec !== a) return; // Tab, Enter and Space work as on any button until recording starts
        const key = String(e.key || '').toLowerCase();
        if (key === 'tab') { stop(); return; }
        e.preventDefault(); e.stopPropagation();
        if (['control', 'shift', 'alt', 'meta'].includes(key)) { held = heldKeys(e); paint(); return; }
        if (key === 'escape') { stop(); return; }
        vals[a] = key === 'backspace' || key === 'delete' ? '' : keyName(e);
        setAt = Date.now(); stop();
      });
    });
    el.querySelectorAll('[data-reset]').forEach((b) => { b.onclick = () => { vals[b.dataset.reset] = KEY_ACTIONS[b.dataset.reset].key; stop(); }; });
    paint();
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=reset]').onclick = () => { for (const a of Object.keys(KEY_ACTIONS)) vals[a] = KEY_ACTIONS[a].key; stop(); };
    el.querySelector('[data-x=save]').onclick = async () => { await putSettings({ keybindings: { ...vals } }); syncKeyTips(); toast(T('Saved')); closeModal(); };
  });
}
// A chat the terminal (or an automation) is writing: shown as it grows, while this page is not running it.
async function tailOutsideChat() {
  const s = state.current;
  if (!s || document.hidden || isRunning(s.id) || !['cli', 'automation'].includes(s.source)) return;
  const recent = Date.now() - (s.updated || 0) < 120000;
  if (!recent && Date.now() - (s.tailAt || 0) < 15000) return;
  s.tailAt = Date.now();
  let fresh;
  try { fresh = await api(`/api/sessions/${encodeURIComponent(s.id)}`); } catch { return; }
  if (!fresh || (fresh.updated || 0) <= (s.updated || 0) || state.current?.id !== s.id || isRunning(s.id)) return;
  for (const k of ['messages', 'updated', 'title', 'todos', 'fileChanges', 'summary', 'artifacts']) if (k in fresh) s[k] = fresh[k];
  renderMessages(); renderSidebar();
}
setInterval(tailOutsideChat, 2000);

// What the model lists of settings and forms are made of (public/modelpick.js): the models of the model menu.
const pickModels = () => physicalModels().map((m) => ({ provider: m.provider, name: m.name }));
const pickOpts = (none) => ({ none, groupName: (p) => (p === 'ollama' ? 'Ollama' : providerName(p)), gone: T('not available now') });
const SETTINGS_TABS = [['general', 'General'], ['models', 'Models & Keys'], ['permissions', 'Permissions'], ['obsidian', 'Obsidian'], ['about', 'About']];
// find: the id of a setting to go to once the page is drawn (the search box above the tabs).
function openSettings(tab = 'general', find = null) {
  const st = state.settings;
  const pConf = st.permissions || {};
  const tabs = SETTINGS_TABS;
  const body = {
    general: `
      <div class="field"><label>Language</label><button class="btn lang-current" id="s-lang" type="button">${ic('globe')}<span class="notranslate">${esc(langInfo(uiLang()).native)}</span>${ic('chev', 'sm')}</button>
        <div class="help">Menus, buttons and messages. Every AI replies in the language you write to it in, and in this one when it can’t tell.</div></div>
      <div class="field"><label>Your Name (for greeting)</label><input type="text" id="s-user" value="${esc(st.userName || '')}" placeholder="e.g. badak"></div>
      <div class="field"><label>Default Working Folder for New Chats</label><div style="display:flex;gap:8px"><input type="text" id="s-ws" value="${esc(st.defaultWorkspace || '')}" placeholder="None: new chats start in No Project"><button class="btn" data-browse="#s-ws">Browse…</button></div>
        <div class="help">Leave it empty (or your home folder) and new chats start in No Project. A project’s own + starts a chat in that project.</div></div>
      ${state.info.outputDir ? `<div class="field"><label>${esc(T('Comedy Harness Folder'))}</label><div class="wf-line"><code class="notranslate" title="${esc(state.info.outputDir)}">${esc(state.info.outputDir)}</code><button type="button" class="btn small" id="s-workfolder-open">${esc(T('Open'))}</button></div>
        <div class="help">${esc(T('Files a chat in No Project makes go here, sorted into Images, Documents, Videos, Sounds, 3D and Projects. Drafts stay in each chat’s scratchpad until you keep them.'))}</div></div>` : ''}
      <div class="field"><label>Custom Instructions</label><textarea id="s-instr" placeholder="${esc(T('e.g. Answer briefly. I use {0} and VS Code. Puns are mandatory.', osWords(state.info.platform).name))}">${esc(st.instructions || '')}</textarea>
        <div class="help">Added to every chat. <code>AGENTS.md</code>, <code>COMEDY.md</code>, active Project rules and Customizations are loaded automatically.</div></div>
      <label class="check"><input type="checkbox" id="s-web" ${st.webSearch !== false ? 'checked' : ''}> <span>Let the AI search &amp; browse the web when it helps (DuckDuckGo, Wikipedia, Interactive Browser).</span></label>
      <label class="check"><input type="checkbox" id="s-title" ${st.autoTitle ? 'checked' : ''}> <span>Auto-name chats with the model</span></label>
      <label class="check"><input type="checkbox" id="s-ghost" ${st.ghostSuggest !== false ? 'checked' : ''}> <span>${esc(T('Suggest my next message'))} <span class="muted">${esc(T('Gray text in the empty box after a reply. Tab puts it in the box. One short extra model call.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-ghost-local" ${st.ghostSuggestLocal ? 'checked' : ''}> <span>${esc(T('Also with local models'))} <span class="muted">${esc(T('Off by default: your own computer writes one more short reply after every answer.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-forkwake" ${st.forkWake !== false ? 'checked' : ''}> <span>${esc(T('Go on by itself when the chats it started finish'))} <span class="muted">${esc(T('When every chat the AI started has finished and nothing of yours waits, its chat carries on once with their answers. It starts no new chats then.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-vframes" ${st.videoFrames !== false ? 'checked' : ''}> <span>${esc(T('Show videos to the AI frame by frame (5 per second)'))} <span class="muted">${esc(T('Each frame gets a tag like “clip.mp4 #12 frame”. Frames that look the same are sent once, and the rest are packed into a few pictures, so it stays light. Off: 8 still frames.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-oldpics" ${st.oldPicsOnRequest !== false ? 'checked' : ''}> <span>${esc(T('Send older pictures only when the AI asks for them'))} <span class="muted">${esc(T('Pictures more than 6 of your messages back go as a one-line note; the AI looks at one again when it needs it. Saves a lot of room, most of all on local models. Off: every picture goes with every request.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-conf" ${st.showConfidence !== false ? 'checked' : ''}> <span>Show a confidence estimate under answers from local models</span></label>
      <label class="check"><input type="checkbox" id="s-jokes" ${st.jokes ? 'checked' : ''}> <span>Comedy flavor (taglines and loading jokes). Turn off if you’re having a serious day.</span></label>
      <label class="check"><input type="checkbox" id="s-boot" ${st.loadingScreen !== false ? 'checked' : ''}> <span>${esc(T('Show the loading screen when Comedy Harness opens: it checks that everything is loaded and works, and you can skip it.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-midjob" ${st.midJobSend !== 'done' ? 'checked' : ''}> <span>${esc(T('Read what I send while it works right after its current step'))} <span class="muted">${esc(T('The AI finishes what it is doing, then reads your message and puts new requests on its task list. Off: your message waits until the whole reply is done.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-ai-branches" ${st.aiBranches !== false ? 'checked' : ''}> <span>${esc(T('In a Git project, the AI works on a new branch instead of main. It gives the branch a fitting name before a pull request, and you can rename it in the message box.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-update-check" ${st.updateCheck !== false ? 'checked' : ''}> <span>${esc(T('Check GitHub for a newer release of Comedy Harness. The Update button shows only when every check on that release passed.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-pty" ${st.persistentTerminals ? 'checked' : ''}> <span>${esc(T('Keep terminals running when the app reloads'))} <span class="muted">${esc(T('The Terms pane’s shells and what they printed live in a small background program, so they survive a restart. Turning it off closes them.'))}</span></span></label>
      <div class="field" style="margin-top:14px"><label>${esc(T('IDE Connection (ACP)'))}</label>
        <div class="help" style="margin:0 0 6px">${esc(T('Your IDE can use Comedy Harness as its AI agent, with the same chats, models and approvals.'))}</div>
        <label class="check"><input type="checkbox" id="s-ide-auto" ${st.ideAutoConnect !== false ? 'checked' : ''}> <span>${esc(T('Keep Comedy Harness connected to the IDEs on this PC (checked when the app starts)'))}</span></label>
        <div class="ide-list" id="s-ide-list"><span class="muted">${esc(T('Looking for IDEs…'))}</span></div>
        <div class="aux-actions ide-actions"><button type="button" class="btn small" id="s-ide-test">${esc(T('Check the Connection'))}</button><span class="muted" id="s-ide-test-out" style="font-size:12px"></span></div>
      </div>
      <div class="field-row"><div class="field"><label>Output Style</label><select id="s-style">${[['', 'Default'], ['concise', 'Concise'], ['explanatory', 'Explanatory'], ['learning', 'Learning']].map(([k, l]) => `<option value="${k}" ${(st.outputStyle || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Fast Model (for /fast)</label>${modelSelect('s-fast', pickModels(), st.fastModel || '', pickOpts(T('None: thinking off instead')))}</div></div>
      <div class="field"><label>Fallback Models</label>${modelList('s-fallback', st.fallbackModels)}</div>
      <div class="help">${esc(T('How every AI writes its answers: Concise keeps them short; Explanatory explains its choices as it works; Learning leaves small parts for you to write, marked TODO(user). /fast switches to the fast model (or turns thinking off when there is none) and back. Fallback models take over, in order, when the chat’s model fails before it answers.'))}</div>
      <div class="aux-actions" style="margin:6px 0 10px"><button class="btn small" id="s-keys">Keyboard Shortcuts…</button><button class="btn small" id="s-notices">${esc(T('Recent Messages…'))}</button>${window.comedyDesktop?.applyDesktop ? '<button class="btn small" id="s-desktop">Desktop…</button>' : ''}<button class="btn small" id="s-lsp">Code Intelligence…</button><button class="btn small" id="s-ubrowser">Your Browser…</button><button class="btn small" id="s-storage">${esc(T('Storage & Traces…'))}</button><button class="btn small" id="s-webhooks">${esc(T('Webhooks…'))}</button><button class="btn small" id="s-support" title="A zip with versions, settings without personal parts and the error logs, to share if you want help. Nothing is sent.">Save a Support Bundle</button><button class="btn small" id="s-setup">${esc(T('Setup Guide…'))}</button>${window.comedyDesktop ? `<button class="btn small" id="s-uninstall">${esc(T('Uninstall Comedy Harness…'))}</button>` : ''}</div>
      <label class="check"><input type="checkbox" id="s-notify" ${st.notify !== false ? 'checked' : ''}> <span>${esc(T('Notify me when a reply or an automation finishes, or something needs my OK, while Comedy Harness is in the background'))} <span class="muted" id="s-notify-state"></span></span></label>`,
    models: tab === 'models' ? providerFormHtml(st) : '',
    obsidian: obsidianTabHtml(st),
    permissions: `
      <p class="sub">Global defaults. Tip: you can adjust the live preset and Download Guard anytime from the <b style="display:inline-flex;align-items:center;gap:4px;vertical-align:-2px">${ic('shield')} Permissions pill right next to the chat box</b>.</p>
      ${[['ask', 'Ask Every Time', 'Every file read, search, edit and command waits for your OK.'], ['reads', 'Auto-Read (recommended)', 'Reading, searching and browsing run freely. Writes and commands ask first.'], ['workspace', 'Workspace Write', 'Reading & editing inside the working folder run freely. Commands & external files ask.'], ['sandbox', 'Sandbox · Workspace Only', 'Edits inside workspace run freely; external paths, downloads & commands require confirmation.'], ['all', 'Turbo · Auto-Run', 'Runs commands & edits automatically. Still asks before downloading when Download Guard is on.']]
        .map(([v, t, d]) => `<label class="check"><input type="radio" name="perm" value="${v}" ${st.permissionPreset === v ? 'checked' : ''}> <span><b>${t}</b><br><span class="muted">${d}</span></span></label>`).join('')}
      <label class="check" style="margin-top:8px"><input type="checkbox" id="s-dl-guard" ${pConf.askBeforeDownload !== false ? 'checked' : ''}> <span><b>Download Guard</b>: Always ask for explicit confirmation before downloading anything or installing packages.</span></label>
      <div class="field-row" style="margin-top:8px">
        <div class="field"><label>External Files Policy</label><select id="s-ext-files">${[['ask', 'Ask Outside Workspace'], ['allow', 'Allow Reading Outside']].map(([k, l]) => `<option value="${k}" ${(pConf.externalFiles || 'ask') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Internet / Browser Policy</label><select id="s-net-policy">${[['on', 'On (All URLs)'], ['allowlist', 'Allowlisted Domains Only'], ['off', 'Off']].map(([k, l]) => `<option value="${k}" ${normInternet(pConf.internetAccess) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="s-os-sbx" ${st.osSandbox ? 'checked' : ''}> <span><b>${esc(T('Operating System Sandbox'))}</b> <span class="cust-badge warn">${ic('alert')} ${esc(T('Changes how commands run'))}</span> ${esc(T('in the Sandbox preset, commands also run in the operating system’s own sandbox (Windows: a separate user with few rights; Linux: bubblewrap; macOS: sandbox-exec), so they can’t reach your own files or the project’s keys and .env files.'))}</span></label>
      <div class="aux-actions" id="s-sbx-actions" style="margin:4px 0 0 26px;align-items:center"></div>
      <div class="sbx-note" id="s-sbx-note"></div>
      <div class="field" style="margin-top:10px"><label>${esc(T('Secrets in Commands (outside the Sandbox preset)'))}</label><select id="s-cmd-secrets">${[['pass', T('Passed On as They Are')], ['mask', T('Masked (the name stays, the value is hidden)')], ['remove', T('Removed')]].map(([k, l]) => `<option value="${k}" ${(st.commandSecrets || 'pass') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="help">${esc(T('Environment variables that look like keys, tokens or passwords. In the Sandbox preset they are always removed.'))}</div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="s-code-privacy" ${st.codePrivacy ? 'checked' : ''}> <span><b>${esc(T('Hide personal data in code mode'))}</b> ${esc(T('Emails, phone numbers, card numbers, IBANs and SSNs that code mode’s tools return reach the AI as tokens like [EMAIL_1]. The tools still get the real values.'))}</span></label>
      <div class="field" style="margin-top:14px"><label>${esc(T('Project Folders'))}</label>
        <div class="help" style="margin:0 0 6px">${esc(T('A folder’s own hooks, MCP servers, extensions and settings run only after you trust it.'))}</div>
        <div class="aux-actions"><button type="button" class="btn small" id="s-trust">${esc(T('Trusted Folders…'))}</button></div></div>
      <div class="field" style="margin-top:14px"><label>${esc(T('Approve from Your Phone'))}</label>
        <div class="help" style="margin:0 0 6px">${esc(T('Pair your phone like a TV remote app: it scans a QR code, then it can press Allow or Deny for the AI’s requests and read the chat they come from, on the same Wi-Fi. No account, and nothing goes through the internet.'))}</div>
        <label class="check"><input type="checkbox" id="s-phone" ${st.phoneApprovals ? 'checked' : ''}> <span><b>${esc(T('Approve from Your Phone'))}</b> <span class="cust-badge warn">${ic('alert')} ${esc(T('Opens a port on your home network'))}</span></span></label>
        <div id="s-phone-box"></div></div>`,
    about: `
      <p><b>Comedy Harness ${esc(state.info.version)}</b> — local &amp; cloud AI workspace harness with Projects, Customizations, Near-Chat Permissions, Interactive Browser, Reverse Engineer Anything (REA) &amp; CLI runner.</p>
      <p class="muted">No accounts. Your chats &amp; settings live in plain JSON files on this computer:<br><code>${esc(state.info.dataDir)}</code></p>
      <p class="muted">The terminal CLI is built in: click ${ic('terminal')} at the bottom of the sidebar, type <code>/cli</code>, or run <code>comedy</code>. It shares these chats and settings.</p>
      <p><button class="btn small" id="about-cli">${ic('terminal')} Open Terminal CLI</button></p>`,
  };
  openModal(`<h2>Settings</h2><div class="set-find">${ic('search')}<input type="text" id="s-find" placeholder="${esc(T('Search Settings'))}" aria-label="${esc(T('Search Settings'))}" spellcheck="false" autocomplete="off"></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="s-found" class="set-found hidden"></div><div id="s-body">${body[tab]}</div>
    <div class="modal-actions">${RESETTABLE[tab] ? '<button class="btn danger" data-x="reset" title="Put this tab back to how it was on first launch">Reset to Defaults</button><div class="spacer"></div>' : ''}<button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
    el.querySelectorAll('[data-tab]').forEach((b) => b.onclick = async () => { await saveSettingsFrom(el, tab, true); openSettings(b.dataset.tab); });
    mountSettingsSearch(el, tab, body, find);
    mountNotifyState(el);
    mountModelLists(el, { models: pickModels(), groupName: pickOpts().groupName, T, ic });
    mountCtxSlider(el);
    mountSandbox(el);
    mountPhone(el);
    mountIdeSettings(el);
    // Storage, webhooks and trusted folders (public/settingsmore.js).
    for (const [id, open] of [['#s-storage', openStorageModal], ['#s-webhooks', openWebhooksModal], ['#s-trust', openTrustModal]]) {
      const b = $(id, el); if (b) b.onclick = async () => { await saveSettingsFrom(el, tab, true); open(settingsMoreCtx(tab)); };
    }
    const wf = $('#s-workfolder-open', el);
    if (wf) wf.onclick = () => api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: state.info.outputDir, target: 'explorer' }) }).catch((err) => toast(err.message, true));
    const reset = el.querySelector('[data-x=reset]');
    if (reset) reset.onclick = async () => {
      if (!reset.dataset.armed) {
        reset.dataset.armed = '1'; reset.textContent = 'Click again to reset';
        setTimeout(() => { if (reset.isConnected) { delete reset.dataset.armed; reset.textContent = 'Reset to Defaults'; } }, 4000);
        return;
      }
      const defaults = await api('/api/settings/defaults');
      const patch = Object.fromEntries(RESETTABLE[tab].map((k) => [k, defaults[k]]));
      state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
      applyTheme();
      if (tab === 'models') { cloudCache.clear(); await loadModels(true); }
      renderAll();
      openSettings(tab);
      toast(`${tabs.find(([k]) => k === tab)[1]} reset to defaults`);
    };
    if (tab === 'models') {
      $('#s-prov', el).onchange = async (e) => { await saveSettingsFrom(el, 'models', true); settingsProvider = e.target.value; openSettings('models'); };
      $('#s-prov-save', el).onclick = async () => {
        const b = $('#s-prov-save', el); b.disabled = true; $('#s-prov-status', el).textContent = 'Checking models…';
        try { await saveProvider(el); } catch (e) { toast(e.message, true); }
        openSettings('models');
      };
      const clearSearch = $('#s-search-clear', el);
      if (clearSearch) clearSearch.onclick = async (e) => { e.preventDefault(); await putSettings({ searchKeys: { tavily: '', brave: '', exa: '', kagi: '', perplexity: '' } }); openSettings('models'); toast('Search keys removed'); };
      // The model sources beside API keys (public/modelsources.js): each dialog comes back here when it closes.
      for (const [id, open] of [['#s-ms-local', openLocalEnginesModal], ['#s-ms-signin', openProviderSignInModal], ['#s-ms-prices', openPricesModal], ['#s-ms-check', openProviderCheckModal]]) {
        const b = $(id, el); if (b) b.onclick = async () => { await saveSettingsFrom(el, 'models', true); open(modelSourcesCtx()); };
      }
      mountGitHubSettings(el);
      el.querySelectorAll('[data-prov] [data-pv]').forEach((b) => b.onclick = async () => {
        const id = b.closest('[data-prov]').dataset.prov;
        if (b.dataset.pv === 'edit') { settingsProvider = id; openSettings('models'); return; }
        if (b.dataset.pv === 'check') { await saveSettingsFrom(el, 'models', true); openProviderCheckModal(modelSourcesCtx(), { only: id }); return; }
        if (!(await confirmDialog(`Remove ${providerName(id)}?`, 'Its saved API key, base URL and extra models are deleted from this computer. Chats that used its models stay.', 'Remove'))) { openSettings('models'); return; }
        await removeProvider(id); openSettings('models');
      });
    }
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=save]').onclick = async () => { await saveSettingsFrom(el, tab); closeModal(); };
    $('#about-cli', el)?.addEventListener('click', openCli);
    $('#s-lang', el)?.addEventListener('click', async () => { await saveSettingsFrom(el, 'general', true); openLanguagePicker(() => openSettings('general')); });
    if (tab === 'obsidian') mountObsidianTab(el);
  });
  backdropCloses();
}
async function saveSettingsFrom(el, tab, quiet = false) {
  const v = (id) => $(`#${id}`, el);
  const patch = {};
  if (tab === 'general') patch.midJobSend = v('s-midjob').checked ? 'step' : 'done';
  if (tab === 'general') Object.assign(patch, { userName: v('s-user').value.trim(), defaultWorkspace: v('s-ws').value.trim(), instructions: v('s-instr').value, webSearch: v('s-web').checked, autoTitle: v('s-title').checked, ghostSuggest: v('s-ghost').checked, ghostSuggestLocal: v('s-ghost-local').checked, jokes: v('s-jokes').checked, showConfidence: v('s-conf').checked, videoFrames: v('s-vframes')?.checked ?? true, oldPicsOnRequest: v('s-oldpics')?.checked ?? true, forkWake: v('s-forkwake')?.checked ?? true, updateCheck: v('s-update-check')?.checked ?? true, loadingScreen: v('s-boot')?.checked ?? true, aiBranches: v('s-ai-branches')?.checked ?? true, ideAutoConnect: v('s-ide-auto')?.checked ?? true, outputStyle: v('s-style')?.value || '', fastModel: (v('s-fast')?.value || '').trim(), fallbackModels: (v('s-fallback')?.value || '').trim(), ...(v('s-notify') ? { notify: v('s-notify').checked } : {}), ...(v('s-pty') && v('s-pty').checked !== !!state.settings.persistentTerminals ? { persistentTerminals: v('s-pty').checked } : {}) });
  if (tab === 'obsidian' && v('s-vault').value.trim() !== (state.settings.obsidianVault || '')) { patch.obsidianVault = v('s-vault').value.trim(); clearVaultCache(); }
  if (tab === 'models') {
    const ollamaUrl = v('s-ollama').value.trim() || 'http://127.0.0.1:11434';
    if (ollamaUrl !== state.settings.ollamaUrl) patch.ollamaUrl = ollamaUrl;
    const ctx = v('s-ctx'); // a stop index; only a moved slider changes the saved number
    if (ctx && ctx.value !== ctx.dataset.start) { const contextLength = CTX_STOPS[Number(ctx.value)]; if (contextLength && contextLength !== state.settings.contextLength) patch.contextLength = contextLength; }
    const sk = Object.fromEntries([['tavily', v('s-tavily').value.trim()], ['brave', v('s-brave').value.trim()], ['exa', v('s-exa')?.value.trim() || ''], ['kagi', v('s-kagi')?.value.trim() || ''], ['perplexity', v('s-pplx')?.value.trim() || ''], ['github', v('s-gh-token')?.value.trim() || '']].filter(([, k]) => k));
    if (Object.keys(sk).length) patch.searchKeys = sk;
    const sx = v('s-searxng'); if (sx && sx.value.trim() !== (state.settings.searxngUrl || '')) patch.searxngUrl = sx.value.trim();
    const ghCliEl = v('s-gh-cli');
    if (ghCliEl && ghCliEl.checked !== (state.settings.githubUseCli !== false)) patch.githubUseCli = ghCliEl.checked;
    if (providerPatch(el)) await saveProvider(el);
  }
  if (tab === 'permissions') {
    const r = el.querySelector('input[name=perm]:checked');
    const dl = v('s-dl-guard')?.checked ?? true;
    const ext = v('s-ext-files')?.value || 'ask';
    const net = v('s-net-policy')?.value || 'on';
    if (r) patch.permissionPreset = r.value;
    patch.permissions = { toolApproval: r?.value || state.settings.permissionPreset, askBeforeDownload: dl, externalFiles: ext, internetAccess: net };
    if (v('s-os-sbx')) patch.osSandbox = v('s-os-sbx').checked;
    if (v('s-cmd-secrets')) patch.commandSecrets = v('s-cmd-secrets').value;
    if (v('s-code-privacy')) patch.codePrivacy = v('s-code-privacy').checked;
  }
  if (!Object.keys(patch).length) { if (tab === 'models') renderAll(); return; }
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
  if ('updateCheck' in patch) refreshUpdateButton();
  if ('loadingScreen' in patch) keepBootChoice();
  applyTheme();
  if (tab === 'models') await loadModels();
  renderAll();
  if (!quiet) toast('Settings saved');
}

function openTransfer(tab = 'export') {
  const tabs = `<div class="tabs"><button data-tab="export" class="${tab === 'export' ? 'on' : ''}">${ic('download')} Export</button><button data-tab="import" class="${tab === 'import' ? 'on' : ''}">${ic('upload')} Import</button></div>`;
  const exportBody = `
    <p class="sub">Save your chats to a file. Copy it to another device (USB, email, cloud drive…) and import it there. No sign-in needed.</p>
    <label class="check"><input type="radio" name="scope" value="all" checked> <span>All Chats (${state.sessions.length})</span></label>
    <label class="check"><input type="radio" name="scope" value="pick"> <span>Choose Chats…</span></label>
    <div class="hidden" id="pick-list">${state.sessions.length ? `${pickTools()}<div class="pick-list">${[...state.sessions].sort((a, b) => b.updated - a.updated).map((s) => pickRow(s)).join('')}</div><div class="help" id="cp-count"></div>` : '<p class="muted">No chats yet</p>'}</div>
    <div class="field" style="margin-top:10px"><label for="x-format">${esc(T('Format'))}</label><select id="x-format"><option value="json">${esc(T('JSON (to import here or on another PC)'))}</option><option value="html">${esc(T('Export as HTML (offline)'))}</option><option value="md">${esc(T('Export as Markdown'))}</option></select></div>
    <label class="check"><input type="checkbox" id="x-settings"> <span>Include settings (instructions, permissions, skills, memory). API keys and provider URLs are never exported.</span></label>
    <label class="check"><input type="checkbox" id="x-redact" checked> <span><b>${esc(T('Redact secrets & personal paths'))}</b> ${esc(T('Keys, tokens, passwords, emails and your user folder are replaced before the file is saved.'))}</span></label>
    <div class="modal-actions"><button class="btn" data-x="md" ${state.current?.messages.length ? '' : 'disabled'}>Current Chat as Markdown</button><button class="btn primary" data-x="export">Export</button></div>`;
  const importBody = `
    <p class="sub">Import a Comedy Harness export file. Chats you already have are kept; if both versions exist, the newer one wins.</p>
    <div class="drop-zone" id="drop-zone">Drop <b>.json</b> export files here, or click to choose</div>
    <input type="file" id="import-input" accept=".json,application/json" multiple hidden>
    <label class="check"><input type="checkbox" id="i-settings"> <span>Also apply settings from the file (if it has them)</span></label>
    <div id="import-result"></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button></div>`;
  openModal(`<h2>Import / Export</h2>${tabs}${tab === 'export' ? exportBody : importBody}`, (el) => {
    el.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => openTransfer(b.dataset.tab));
    if (tab === 'export') {
      if (state.sessions.length) wirePicker(el);
      el.querySelectorAll('input[name=scope]').forEach((r) => r.onchange = () => $('#pick-list', el).classList.toggle('hidden', r.value !== 'pick' || !r.checked));
      el.querySelector('[data-x=md]').onclick = () => exportMarkdown(state.current);
      $('#x-format', el).onchange = (e) => { const c = $('#x-settings', el); c.disabled = e.target.value !== 'json'; if (c.disabled) c.checked = false; };
      el.querySelector('[data-x=export]').onclick = async () => {
        const pickMode = el.querySelector('input[name=scope]:checked').value === 'pick';
        const ids = pickMode ? $$('#pick-list input:checked', el).map((c) => c.value) : [];
        if (pickMode && !ids.length) { toast('Pick at least one chat'); return; }
        await exportSessions(ids, $('#x-settings', el).checked, { format: $('#x-format', el).value, sanitize: $('#x-redact', el).checked });
        closeModal();
      };
    } else {
      const zone = $('#drop-zone', el), inp = $('#import-input', el);
      const go = async (files) => {
        $('#import-result', el).innerHTML = '<p class="muted">Importing…</p>';
        const r = await importFiles([...files], $('#i-settings', el).checked);
        $('#import-result', el).innerHTML = `<p>${ic('circle-check', 'inl')} ${esc(T('{0} new, {1} updated, {2} already up to date.', num(r.added), num(r.updated), num(r.skipped)))}${r.invalid ? ` ${esc(T('Not valid: {0}.', num(r.invalid)))}` : ''}</p>`;
      };
      zone.onclick = () => inp.click();
      inp.onchange = () => inp.files.length && go(inp.files);
      zone.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); };
      zone.ondragleave = () => zone.classList.remove('over');
      zone.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.remove('over'); if (e.dataTransfer.files.length) go(e.dataTransfer.files); };
      el.querySelector('[data-x=close]').onclick = closeModal;
    }
  });
  backdropCloses();
}

async function openModels() {
  let ps = [];
  try { ps = (await ollama('/api/ps', undefined, 'GET')).models || []; } catch { /* ignore */ }
  const running = new Set(ps.map((p) => p.name));
  const rows = state.models.ollama.map((m) => `<div class="model-row" data-name="${esc(m.name)}">
      <div class="grow"><div class="mr-name"><span class="notranslate">${esc(m.name)}</span> ${running.has(m.name) ? `<span class="badge tools">${esc(Tl('loaded'))}</span>` : ''}</div>
      <div class="mr-info">${[m.params, m.quant, fmtBytes(m.size), ctxText(m.ctx, num)].filter(Boolean).map(esc).join(' · ')} ${(m.caps || []).filter((c) => c !== 'completion').map((c) => `<span class="badge ${esc(c)}">${esc(Tl(c))}</span>`).join(' ')}</div></div>
      <button class="btn small" data-m="use">Use</button>
      ${running.has(m.name) ? '<button class="btn small" data-m="unload" title="Free Memory">Unload</button>' : ''}
      <button class="btn small danger" data-m="delete">Delete</button></div>`).join('');
  openModal(`<h2>Local Models</h2>
    <p class="sub">${state.models.ollamaOk ? `Ollama is running at ${esc(state.settings.ollamaUrl)}.` : `${ic('alert', 'inl')} Can’t reach Ollama at ${esc(state.settings.ollamaUrl)}. Start the Ollama app, then reopen this.`}</p>
    ${rows || '<p class="muted">No local models installed</p>'}
    <div class="field" style="margin-top:16px"><label>Get a model from the Ollama library</label>
      <div style="display:flex;gap:8px"><input type="text" id="pull-name" placeholder="e.g. qwen3:8b, gemma3:4b, deepseek-r1:8b" style="flex:1"><button class="btn primary" id="pull-btn" ${!state.models.ollamaOk ? 'disabled' : ''}>Download</button></div>
      <div class="help">You’ll be asked to confirm before anything downloads. Models are usually several GB.</div>
      <div id="pull-status"></div></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('.model-row').forEach((row) => {
      const name = row.dataset.name;
      row.querySelector('[data-m=use]').onclick = () => { selectModel(`ollama:${name}`); closeModal(); toast(`Now using ${name}`); };
      row.querySelector('[data-m=unload]')?.addEventListener('click', async () => { await ollama('/api/generate', { model: name, keep_alive: 0 }); toast(T('{0} unloaded', name)); openModels(); });
      row.querySelector('[data-m=delete]').onclick = async () => {
        if (!(await confirmDialog(`Delete ${name}?`, 'The model files will be removed from this computer. You can download it again later.', 'Delete'))) { openModels(); return; }
        try { await ollama('/api/delete', { model: name }, 'DELETE'); toast(T('{0} deleted', name)); } catch (e) { toast(e.message, true); }
        await loadModels(); openModels();
      };
    });
    $('#pull-btn', el).onclick = () => pullModel($('#pull-name', el).value.trim());
    $('#pull-name', el).onkeydown = (e) => { if (e.key === 'Enter') pullModel(e.target.value.trim()); };
  });
  backdropCloses();
}

async function pullModel(name) {
  if (!name) return;
  // Always ask before downloading anything.
  if (!(await confirmDialog(`Download “${name}”?`, `This downloads the model from the Ollama library (ollama.com) onto this computer. It can be several gigabytes and take a while.`, 'Yes, Download It'))) { openModels(); return; }
  await openModels();
  const status = $('#pull-status');
  status.innerHTML = `<p class="muted" id="pull-text">Starting download of ${esc(name)}…</p><div class="progress"><span id="pull-bar"></span></div><button class="btn small" id="pull-cancel" style="margin-top:8px">Cancel</button>`;
  const ac = new AbortController();
  $('#pull-cancel').onclick = () => ac.abort();
  try {
    const res = await postStream('/api/llm/ollama', { path: '/api/pull', payload: { model: name, stream: true } }, ac.signal);
    downloadsBar.poke(); // on the download bar too, at once
    for await (const line of readLines(res)) {
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.error) throw new Error(j.error);
      const txt = $('#pull-text'); const bar = $('#pull-bar');
      if (!txt) continue;
      txt.textContent = j.total ? `${j.status} — ${fmtBytes(j.completed || 0)} / ${fmtBytes(j.total)}` : j.status;
      if (j.total) bar.style.width = `${((j.completed || 0) / j.total) * 100}%`;
    }
    toast(`${name} is ready.`);
    await loadModels();
    openModels();
  } catch (e) {
    if ($('#pull-text')) $('#pull-text').textContent = ac.signal.aborted ? 'Download cancelled' : `Failed: ${e.message}`;
  }
}

async function openWorkspacePicker(startPath) {
  const s = state.current;
  let data;
  try { data = await api('/api/fs/dirs', { method: 'POST', body: JSON.stringify({ path: startPath || s?.workspace }) }); }
  catch { data = await api('/api/fs/dirs', { method: 'POST', body: JSON.stringify({ path: state.info.home }) }); }
  openModal(`<h2>Working Folder</h2><p class="sub">The agent reads, writes and runs commands here.</p>
    <div class="field" style="display:flex;gap:8px"><input type="text" id="ws-path" value="${esc(data.path)}"><button class="btn" id="ws-go">Go</button></div>
    <div class="dir-list">${data.parent ? `<div data-dir="${esc(data.parent)}">${ic('up', 'inl')} ..</div>` : ''}${data.dirs.map((d) => `<div data-dir="${esc(`${data.path.replace(/[\\/]$/, '')}${state.info.platform === 'win32' ? '\\' : '/'}${d}`)}">${ic('folder', 'inl')} ${esc(d)}</div>`).join('') || '<div class="muted">(no subfolders)</div>'}</div>
    <div class="modal-actions"><button class="btn" id="ws-new">New Folder…</button><button class="btn" data-x="close">Cancel</button><button class="btn primary" id="ws-use">Use This Folder</button></div>`, (el) => {
    el.querySelectorAll('[data-dir]').forEach((d) => d.onclick = () => openWorkspacePicker(d.dataset.dir));
    $('#ws-go', el).onclick = () => openWorkspacePicker($('#ws-path', el).value);
    $('#ws-path', el).onkeydown = (e) => { if (e.key === 'Enter') openWorkspacePicker(e.target.value); };
    el.querySelector('[data-x=close]').onclick = closeModal;
    $('#ws-new', el).onclick = async () => {
      const name = await promptDialog('New Folder Name', '', 'Create');
      if (!name) { openWorkspacePicker(data.path); return; }
      const r = await api('/api/fs/mkdir', { method: 'POST', body: JSON.stringify({ path: `${data.path}${state.info.platform === 'win32' ? '\\' : '/'}${name}` }) });
      openWorkspacePicker(r.path);
    };
    $('#ws-use', el).onclick = () => {
      if (!s) return;
      s.workspace = $('#ws-path', el).value.trim() || data.path; delete s.noFolder;
      const sum = state.sessions.find((x) => x.id === s.id); if (sum) sum.workspaceExists = true;
      touch(s, false, true); renderHeader(); closeModal(); toast(`Working Folder: ${s.workspace}`);
    };
  });
  backdropCloses();
}

// ------------------------------------------------------------------ popover menus
function closePop() { $('#pop')?.remove(); }
// Space a menu can use: below the top bar (in the desktop app that's also the window's title bar) down to the window bottom.
function menuBounds() { return { top: ($('#topbar')?.getBoundingClientRect().bottom || 0) + 6, bottom: innerHeight - 8 }; }
// Puts a fixed popover next to its button on the side with more room (preferring `prefer`) and caps its height
// to that room, so it scrolls instead of being cut off — e.g. on the home screen, where the composer sits mid-window.
function placePop(el, anchor, prefer = 'down', align = 'left') {
  const r = anchor.getBoundingClientRect(); const b = menuBounds();
  el.style.maxHeight = ''; el.style.overflowY = 'auto';
  const h = el.scrollHeight;
  const roomUp = r.top - 8 - b.top; const roomDown = b.bottom - (r.bottom + 6);
  const up = prefer === 'up' ? (h <= roomUp || roomUp >= roomDown) : !(h <= roomDown || roomDown >= roomUp);
  const room = Math.max(120, up ? roomUp : roomDown);
  const shown = Math.min(h, room);
  el.style.maxHeight = `${room}px`;
  // whole screen pixels, so the icons inside are drawn evenly (see "Rows on whole screen pixels" in style.css)
  const dpr = window.devicePixelRatio || 1, px = (v) => Math.round(v * dpr) / dpr;
  el.style.top = `${px(up ? r.top - 8 - shown : r.bottom + 6)}px`;
  const w = el.offsetWidth;
  el.style.left = `${px(Math.max(8, Math.min(align === 'right' ? r.right - w : r.left, innerWidth - w - 8)))}px`;
}
function popMenu(anchor, items, onPick, { cls = '' } = {}) {
  const wasOpen = $('#pop')?.dataset.for === anchor.id;
  closePop();
  if (wasOpen) return;
  const el = document.createElement('div');
  el.className = `menu pop${cls ? ` ${cls}` : ''}`; el.id = 'pop'; el.dataset.for = anchor.id;
  el.innerHTML = items.map((it, i) => (it.sep ? '<div class="m-sep"></div>'
    : it.head ? `<div class="m-head">${esc(it.head)}</div>` // a group's name (the project panel's Run on, Workspace…)
    : `<div class="m-item${it.disabled ? ' dis' : ''}${it.danger ? ' danger' : ''}" data-i="${i}">${it.icon ? `<span class="mi-ico">${it.icon}</span>` : ''}<div class="mi-text">${it.badge ? `<span class="mi-title"><b>${esc(it.label)}</b><span class="pp-rec">${esc(it.badge)}</span></span>` : `<b${it.nt ? ' class="notranslate"' : ''}>${esc(it.label)}</b>`}${it.desc ? `<small${it.nt ? ' class="notranslate"' : ''}>${esc(it.desc)}</small>` : ''}</div>${it.side ? `<button type="button" class="mi-side" data-side title="${esc(it.side.title || '')}" aria-label="${esc(it.side.title || '')}">${it.side.icon}</button>` : ''}${it.sel ? '<span class="mi-check">✓</span>' : ''}</div>`)).join(''); // nt: a name or a command, never translated
  document.body.append(el);
  placePop(el, anchor, 'down', 'left');
  // (side: the small button on the right of an item, like a script's Edit)
  el.onclick = (e) => { const it = e.target.closest('[data-i]'); if (it && !it.classList.contains('dis')) { const side = !!e.target.closest('[data-side]'); closePop(); onPick(items[+it.dataset.i], side ? 'side' : ''); } };
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
window.addEventListener('resize', closePop);

// ------------------------------------------------------------------ picture and video shape (public/mediaratio.js)
// Per chat, from + → Picture and Video Shape, the chip beside + once one is picked, or /ratio. Default: the AI picks
// the shape that fits each picture or video (an icon square, a car wide, a phone wallpaper tall); a picked one is
// used for every picture and video in the chat, unless the user's message asks for another size or shape.
const MEDIA_SHAPE_TOOLS = new Set(['create_image', 'create_video', 'create_3d']);
// The shape drawn small in the 24-unit icon box: 18 units on its long side (a square 15, so it does not look bigger).
function ratioIcon(id) {
  const r = ratioInfo(id); if (!r) return ic('sparkles');
  const a = r.w / r.h;
  const w = a === 1 ? 15 : a > 1 ? 18 : Math.round(18 * a); const h = a === 1 ? 15 : a > 1 ? Math.round(18 / a) : 18;
  return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="${(24 - w) / 2}" y="${(24 - h) / 2}" width="${w}" height="${h}" rx="2"/></svg>`;
}
function setRatio(s, id) {
  if (!s) return;
  const next = ratioInfo(id)?.id || '';
  if ((ratioInfo(s.mediaRatio)?.id || '') === next) return;
  if (next) s.mediaRatio = next; else delete s.mediaRatio;
  touch(s, false, true);
  renderRatioChip();
  toast(next ? T('Pictures and videos in this chat: {0}', `${next} · ${T(ratioInfo(next).name)}`) : T('Pictures and videos: the AI picks the shape'));
}
function openRatioMenu(anchor) {
  const s = state.current; if (!s || !anchor) return;
  const cur = ratioInfo(s.mediaRatio)?.id || '';
  const items = [{ key: '', icon: ic('sparkles'), label: T('Default'), desc: T('The AI picks the shape that fits each picture or video'), sel: !cur, nt: true }, { sep: true },
    ...RATIOS.map((r) => ({ key: r.id, icon: ratioIcon(r.id), label: `${r.id} · ${T(r.name)}`, desc: T(r.use), sel: cur === r.id, nt: true }))];
  popMenu(anchor, items, (it) => setRatio(s, it.key), { cls: 'ratio-pop' });
}
// The chip beside + (only once a shape is picked) and the value in the + menu.
function renderRatioChip() {
  const r = ratioInfo(state.current?.mediaRatio);
  const val = $('#attach-ratio-val'); if (val) val.textContent = r ? r.id : T('Default');
  const chip = $('#ratio-chip'); if (!chip) return;
  chip.classList.toggle('hidden', !r);
  if (!r) return;
  chip.innerHTML = `${ratioIcon(r.id)}<span class="notranslate">${esc(r.id)}</span>`;
  chip.title = T('Pictures and videos in this chat: {0}', `${r.id} · ${T(r.name)}`);
  chip.setAttribute('aria-label', chip.title);
}

async function openModeMenu(anchor) {
  const s = state.current; if (!s) return;
  const custom = s.noFolder ? await loadCustomModes('') : await loadCustomModes(s.workspace);
  const items = Object.entries(MODES).map(([key, v]) => ({ key, label: v.label, desc: v.desc, badge: v.badge, sel: s.mode === key }));
  if (custom.length) items.push({ sep: true }, ...custom.map((m) => ({ key: m.name, label: m.name, desc: m.description || '', badge: T('Custom'), sel: s.mode === m.name })));
  items.push({ sep: true }, { key: '', hint: true, label: T('Add Modes'), desc: T('A Markdown file in .comedy/modes (this project) or ~/.comedy/modes (every project).') });
  popMenu(anchor, items, (it) => (it.hint ? openCustomizationsModal('rules') : setMode(it.key)));
}

// The permission menu beside the message box, and the list of allowed sites, moved out of public/app.js: public/permmenu.js
const { openPermMenu } = createPermMenu({
  $, $$, PERMS, api, backdropCloses, closeModal, closePop, effectivePerm, esc, extraPermsFor, ic, openModal,
  placePop, putSettings, renderHeader, reserveBold, state, toast, touch,
});

function openWorkspaceMenu(anchor) {
  const s = state.current; if (!s) return;
  const projItems = (state.projects || []).map((p) => ({ ws: p.path, label: p.name, desc: p.path, sel: !s.noProject && !s.noFolder && normWs(s.workspace) === normWs(p.path), icon: ic('folder') }));
  const projPaths = new Set(projItems.map((x) => normWs(x.ws)));
  const noProjDir = state.info.noProjectDir || '';
  const recent = [...new Set([state.settings.defaultWorkspace, ...state.sessions.map((x) => x.workspace)].filter((w) => w && !projPaths.has(normWs(w)) && normWs(w) !== normWs(s.workspace) && normWs(w) !== normWs(noProjDir)))].slice(0, 4);
  const items = [
    ...projItems,
    ...recent.map((w) => ({ ws: w, label: wsName(w), desc: w, icon: ic('folder') })),
    // Last in the list: No project. Really none: no folder, no path. The chat moves to Conversations and the agent has
    // no project files to read or change (the server refuses relative paths and commands for it: noFolderProblem).
    { none: true, label: 'No Project', sel: isNoProject(s), icon: ic('folder-off') }, // (the shared Comedy Harness folder)
    { sep: true },
    { browse: true, label: 'Choose Folder…', icon: ic('plus') },
    { ssh: true, label: 'SSH Folder…', icon: ic('globe') },
    { addProj: true, label: 'Add / Manage Projects…', icon: ic('box') },
    { sep: true },
    { env: true, label: 'Environments…', icon: ic('server') },
    { doctor: true, label: 'Setup Check…', icon: ic('pulse') },
  ];
  popMenu(anchor, items, async (it) => {
    if (it.env) { openEnvironments(s); return; }
    if (it.doctor) { openDoctor(s); return; }
    if (it.addProj) { openProjectModal(); return; }
    if (it.ssh) { openSshFolder(s); return; }
    if (it.browse) { chooseFolder(s); return; }
    if (it.none) {
      if (noProjectDir()) { s.workspace = noProjectDir(); delete s.noFolder; } else { s.workspace = ''; s.noFolder = true; }
      s.noProject = true; state.activeProjectId = null;
      touch(s, false, true); renderHeader(); renderSidebar();
      if (!s.messages.length) $('#starters').innerHTML = startersHtml(); // no project to tour
      return;
    }
    const wasNone = isNoProject(s);
    s.workspace = it.ws; delete s.noFolder;
    const proj = projectForWs(it.ws);
    if (proj) { delete s.noProject; state.activeProjectId = proj.id; state.expandedProjects.add(proj.id); } // picking a project puts the chat in it
    touch(s, false, true); renderHeader(); renderSidebar();
    if (wasNone && !s.messages.length) $('#starters').innerHTML = startersHtml();
  });
}

// A folder on another computer over SSH (lib/remote.js): added as a project ssh://user@host/path. The file and
// command tools work there; ssh's questions (password, passphrase, a new host) come up as a form in the app.
function openSshFolder(s) {
  openModal(`<h2>${esc(T('SSH Folder'))}</h2>
    <p class="sub">${esc(T('Work on a folder on another computer over SSH, with this PC’s own ssh and your keys. The AI can read, search and change files there and run commands there. When ssh needs a password or passphrase, it is asked here and not kept.'))}</p>
    <div class="field"><label for="ssh-path">${esc(T('Where (user@host:/path/to/project)'))}</label><input id="ssh-path" type="text" class="mono notranslate" placeholder="ada@devbox:/home/ada/app" spellcheck="false"></div>
    <p class="muted" id="ssh-res" style="font-size:12px;min-height:18px;margin:6px 0 0"></p>
    <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn" data-x="check">${esc(T('Check'))}</button><button class="btn primary" data-x="add">${esc(T('Add'))}</button></div>`, (el) => {
    const input = $('#ssh-path', el); const res = $('#ssh-res', el);
    input.focus();
    el.querySelector('[data-x=no]').onclick = closeModal;
    el.querySelector('[data-x=check]').onclick = async () => {
      if (!input.value.trim()) { input.focus(); return; }
      res.textContent = T('Connecting…');
      const r = await api('/api/ssh/check', { method: 'POST', body: JSON.stringify({ path: input.value.trim() }) }).catch((e) => ({ error: e.message }));
      res.textContent = r.ok ? T('It answers: {0}', r.info) : (r.error || T('It didn’t answer.'));
    };
    el.querySelector('[data-x=add]').onclick = async () => {
      if (!input.value.trim()) { input.focus(); return; }
      const proj = await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: input.value.trim(), ssh: true }) }).catch((e) => ({ error: e.message }));
      if (proj.error) { res.textContent = proj.error; return; }
      state.projects = await api('/api/projects').catch(() => [...(state.projects || []), proj]);
      s.workspace = proj.path; delete s.noFolder; delete s.noProject;
      state.activeProjectId = proj.id; state.expandedProjects.add(proj.id);
      closeModal(); touch(s, false, true); renderHeader(); renderSidebar();
      toast(T('Added {0}', proj.name));
    };
  });
}

// The folder's branch changed (the AI made one, a rename, a switch): the chip, the Files tab and the PR pill follow.
async function branchChanged(s) {
  if (!s?.workspace) return;
  await refreshBranch(s.workspace, api, { force: true });
  if (state.current?.id !== s.id) return;
  if (state.auxTab === 'files') state.gitStatus = await api(`/api/git-status?workspace=${encodeURIComponent(s.workspace)}`).catch(() => state.gitStatus);
  renderHeader(); schedulePrPill(true);
}
function openCheckoutMenu(anchor) {
  const s = state.current; if (!s) return;
  const items = [
    { key: 'local', label: 'Local Checkout', desc: 'Work directly in the selected project folder', sel: (s.checkoutMode || 'local') === 'local' },
    { key: 'worktree', label: 'Git Worktree (isolated)', desc: 'Creates a dedicated git worktree + branch in temp for parallel isolation', sel: s.checkoutMode === 'worktree' },
    { key: 'branch', label: 'New Git Branch', desc: 'Creates and switches to a new git branch inside this workspace', sel: s.checkoutMode === 'branch' },
    { sep: true },
    { env: true, label: 'Environments…', desc: hasWsl(state.info.platform) ? 'Saved setups: local folder, worktree, SSH or WSL' : 'Saved setups: local folder, worktree or SSH' },
  ];
  const pick = async (it) => {
    if (it.env) { openEnvironments(s); return; }
    try { await applyCheckout(s, it.key); await branchChanged(s); } catch (e) { toast(e.message, true); }
  };
  const br = s.noFolder ? null : branchOf(s.workspace);
  if (!br) { popMenu(anchor, items, pick); return; }
  openBranchMenu(anchor, br, {
    ws: s.workspace, mainOk: turnFor(s).allowMain, api, T, esc, ic, toast, confirmDialog, closePop, placePop, ago: agoText, items, onItem: pick, changed: () => branchChanged(s),
    prOf: async () => (await api(`/api/git/prs/branch?workspace=${encodeURIComponent(s.workspace)}`))?.pr || null,
    allBranches: async (st) => { const now = await api(`/api/git/status?workspace=${encodeURIComponent(s.workspace)}`).catch(() => null); openBranches({ ...gitCtx(s), rerender: () => { branchChanged(s); renderAuxPane(); } }, now?.isRepo ? now : { ...st, files: [] }); },
  });
}
// Local Checkout, Git Worktree or New Git Branch for a chat (the checkout menu, and the project panel's Workspace).
// A new worktree then runs the project scripts marked "Run it in every new worktree", each in a terminal there.
const CHECKOUT_LABEL = { local: 'Local Checkout', worktree: 'Git Worktree (isolated)', branch: 'New Git Branch' };
async function applyCheckout(s, key) {
  const label = CHECKOUT_LABEL[key] || key;
  if (key === 'local') { s.checkoutMode = 'local'; touch(s, false, true); renderHeader(); return; }
  const branchName = await promptDialog(`Branch Name for ${label}`, `comedy-${Date.now().toString(36).slice(-4)}`, 'Create');
  if (!branchName) return;
  const before = s.workspace;
  const r = await api('/api/workspace/checkout', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, mode: key, branchName }) });
  s.checkoutMode = r.mode;
  if (r.workspace) { s.workspace = r.workspace; delete s.noFolder; }
  touch(s, false, true); renderHeader(); renderSidebar();
  toast(`Switched to ${label}${r.branch ? ` (${r.branch})` : ''}`);
  // A new worktree starts from the last commit: uncommitted changes in the folder stay behind.
  if (r.dirty && key === 'worktree') setTimeout(() => toast(many(r.dirty, 'The new copy starts from the last commit: 1 uncommitted change in the folder isn’t in it.', 'The new copy starts from the last commit: {0} uncommitted changes in the folder aren’t in it.')), 1800);
  if (key === 'worktree' && r.workspace && normWs(r.workspace) !== normWs(before)) {
    const setup = await worktreeScripts(api, r.workspace).catch(() => []);
    for (const sc of setup.slice(0, 4)) await openTerminal(s, { cwd: r.workspace, command: sc.command, title: sc.name });
  }
}
// The project panel's context (public/projectpanel.js): what it reads and the app's own actions it uses.
function projectCtx(s) {
  return {
    s, api, esc, T, ic, toast, popMenu, openModal, closeModal, confirmDialog, putSettings, unifiedHtml, sideBySideHtml,
    settings: () => state.settings || {},
    host: () => state.info?.host || '',
    redraw: (force = false) => { if (state.auxTab === 'todo' && state.current?.id === s.id) renderProjectPanel(projectCtx(s), { force }); },
    prLinks: (repo) => chatPrNumbers(s, repo),
    openBranches: (st) => openBranches(gitCtx(s), st),
    openPr: (n) => openGitHubModal(gitCtx(s), 'prs', n),
    openNewPr: () => openNewPr(gitCtx(s)),
    openEnvironments: () => openEnvironments(s),
    applyEnvironment: (env) => applyEnvironmentToChat(s, env),
    useThisPc: () => useThisPc(s),
    checkout: (key) => applyCheckout(s, key),
    runInTerminal: (o) => openTerminal(s, o),
    openFilesTab: () => { state.auxTab = 'files'; $('#side-panel')?.classList.remove('hidden'); renderAuxPane(); },
  };
}
// The pull requests a chat linked to or opened: their GitHub addresses in its messages and tool results, for this
// repository ("owner/repo"), the newest first.
function chatPrNumbers(s, repo) {
  const re = new RegExp(`github\\.com/${String(repo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/pull/(\\d+)`, 'gi');
  const seen = new Set(); const out = [];
  for (const m of [...(s?.messages || [])].slice(-400).reverse()) {
    const text = typeof m.content === 'string' ? m.content : '';
    const found = [...text.matchAll(re)].map((x) => Number(x[1])).reverse();
    for (const n of found) if (n > 0 && !seen.has(n)) { seen.add(n); out.push(n); }
    if (out.length >= 20) break;
  }
  return out;
}
// "This PC" in the project panel's Run on: the chat leaves its saved environment and works on this computer again,
// in the project's folder (or the default folder when the environment's was on another machine).
async function useThisPc(s) {
  if (!s) return;
  if (isRunning(s.id)) throw new Error(T('Wait for the current run to finish.'));
  if (!s.environmentId && !/^(ssh|wsl):/i.test(String(s.workspace || ''))) return;
  delete s.environmentId; delete s.environmentName; delete s.environmentWs;
  if (/^(ssh|wsl):/i.test(String(s.workspace || ''))) s.workspace = state.settings?.defaultWorkspace || state.info?.home || '';
  s.checkoutMode = 'local';
  touch(s, false, true);
  renderHeader(); renderSidebar(); renderAuxPane(); schedulePrPill(true);
}

async function launchIde(folder, target = 'auto') {
  if (!folder) { toast('No Project: this chat has no folder to open. Pick one in the folder menu first.'); return; }
  try {
    const r = await api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder, target }) });
    toast(`Opened in ${r.launched}: ${wsName(r.folder)}`);
  } catch (e) { toast(`Open IDE failed: ${e.message}`, true); }
}

// The chat's folder menu: a right-click on the chat title or the folder chip (contextmenu below).
function openTopbarMenu(anchor, at = null) {
  const items = topbarItems();
  if (at) popAt(at.x, at.y, items, (it) => it.run()); else popMenu(anchor, items, (it) => it.run());
}
function topbarItems() {
  const s = state.current;
  const ws = s?.noFolder ? '' : s?.workspace || state.info.home; // No project: no folder to open or copy
  return [
    { label: 'Open in Antigravity IDE', run: () => launchIde(ws, 'antigravity') },
    { label: 'Open in VS Code', run: () => launchIde(ws, 'vscode') },
    { label: state.info.platform === 'win32' ? T('Open Folder in Explorer') : T('Open Folder in {0}', T(osWords(state.info.platform).files)), run: () => launchIde(ws, 'explorer') },
    { sep: true },
    { label: 'Copy Working Folder Path', run: async () => { if (!ws) { toast('No Project: this chat has no working folder.'); return; } if (await copyPlain(ws)) toast(T('Copied path')); else toast(T('Couldn’t copy'), true); } },
    { label: 'Open Customizations…', run: () => openCustomizationsModal() },
    { label: 'Add Project…', run: () => openProjectModal() },
    { label: 'Environments…', run: () => openEnvironments(s) },
    ...(ws && !/^(ssh|wsl):/i.test(ws) ? [{ label: 'GitHub…', run: () => openGitHubModal(gitCtx(s), 'prs') }] : []),
    { label: 'Setup Check…', run: () => openDoctor(s) },
    ...(s?.messages.length ? [{ sep: true }, { label: 'Export Chat as Markdown', run: () => exportMarkdown(s) }, { label: 'Fork Chat', run: () => forkChat(s) }, { label: 'Rewind…', run: () => openRewind(s) }] : []),
  ];
}

function openProjectModal(prefillPath = '') {
  openModal(`<h2>Add Project</h2><p class="sub">Pin a folder under <b>Projects</b> with nested chats, rules, and per-project permissions.</p>
    <div class="field"><label>Folder Path</label><div style="display:flex;gap:8px"><input type="text" id="pr-path" value="${esc(prefillPath || state.current?.workspace || '')}" placeholder="${esc(osWords(state.info.platform).path)}"><button class="btn" data-browse="#pr-path">Browse…</button></div></div>
    <div class="field"><label>Project Name (optional)</label><input type="text" id="pr-name" placeholder="Defaults to folder name"></div>
    <div class="modal-actions"><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Add Project</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=save]').onclick = async () => {
      const p = $('#pr-path', el).value.trim();
      if (!p) { toast('Enter or browse to a folder first.', true); return; }
      try {
        const proj = await api('/api/projects', { method: 'POST', body: JSON.stringify({ path: p, name: $('#pr-name', el).value.trim() }) });
        state.projects = await api('/api/projects');
        state.activeProjectId = proj.id;
        state.expandedProjects.add(proj.id);
        closeModal(); renderSidebar(); renderHeader();
        toast(`Project “${proj.name}” added`);
      } catch (e) { toast(e.message, true); }
    };
  });
  backdropCloses();
}

function openProjectSettings(projId) {
  const p = state.projects.find((x) => x.id === projId); if (!p) return;
  openModal(`<h2>Project Settings · ${esc(p.name)}</h2>
    <div class="field-row"><div class="field"><label>Name</label><input type="text" id="ps-name" value="${esc(p.name)}"></div>
    <div class="field"><label>Default Checkout Mode</label><select id="ps-co">${Object.entries(CHECKOUT_MODES).map(([k, l]) => `<option value="${k}" ${(p.checkoutMode || 'local') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="field"><label>Folder Path</label><div style="display:flex;gap:8px"><input type="text" id="ps-path" value="${esc(p.path)}"><button class="btn" data-browse="#ps-path">Browse…</button></div></div>
    <div class="field"><label>Project Rules (injected automatically in chats for this project)</label><textarea id="ps-rules" placeholder="e.g. Never touch prod configs. Always run tests before finishing.">${esc(p.rules || '')}</textarea></div>
    <div class="field"><label>Startup / Test Command</label><input type="text" id="ps-cmd" value="${esc(p.startupCommand || '')}" placeholder="npm test"></div>
    <div class="field"><label>Obsidian Vault for This Project (optional)</label><div style="display:flex;gap:8px"><input type="text" id="ps-vault" value="${esc(p.vault || '')}" placeholder="${esc(state.settings.obsidianVault ? `Uses the one in Settings: ${state.settings.obsidianVault}` : 'Uses the one in Settings → Obsidian')}"><button class="btn" data-browse="#ps-vault" data-purpose="vault">Browse…</button></div>
      <div class="help">Notes asked for in this project’s chats go here instead of the vault in Settings.</div></div>
    <div class="modal-actions"><button class="btn danger" data-x="del">Remove Project</button><div class="spacer"></div><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=del]').onclick = async () => { if (!(await removeProject(projId))) openProjectSettings(projId); };
    el.querySelector('[data-x=save]').onclick = async () => {
      let updated;
      try {
        updated = await api(`/api/projects/${encodeURIComponent(p.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ name: $('#ps-name', el).value.trim(), path: $('#ps-path', el).value.trim(), checkoutMode: $('#ps-co', el).value, rules: $('#ps-rules', el).value, startupCommand: $('#ps-cmd', el).value.trim(), vault: $('#ps-vault', el).value.trim() }),
        });
        clearVaultCache();
      } catch (e) { toast(e.message, true); return; }
      state.projects = state.projects.map((x) => (x.id === p.id ? updated : x));
      closeModal(); renderSidebar(); renderHeader();
      toast(`Saved ${updated.name}`);
    };
  });
  backdropCloses();
}

// Takes a project off the sidebar. Resolves true once it's gone. The folder and its conversations stay.
async function removeProject(pid) {
  const p = state.projects.find((x) => x.id === pid); if (!p) return false;
  if (!(await confirmDialog(`Remove “${p.name}” from Projects?`, 'Nothing is deleted. Its chats move back to Chats.', 'Remove'))) return false;
  try { await api(`/api/projects/${encodeURIComponent(pid)}`, { method: 'DELETE' }); }
  catch (e) { toast(`Couldn’t remove the project: ${e.message}`, true); return false; }
  state.projects = state.projects.filter((x) => x.id !== pid);
  state.expandedProjects.delete(pid);
  if (state.activeProjectId === pid) state.activeProjectId = null;
  renderSidebar(); renderHeader();
  toast(`Removed “${p.name}” from Projects`);
  return true;
}
// Moves a project in the sidebar list, in front of the project `beforeId` (null: to the end).
async function reorderProject(pid, beforeId) {
  const moved = state.projects.find((x) => x.id === pid); if (!moved) return;
  const list = state.projects.filter((x) => x.id !== pid);
  const at = beforeId ? list.findIndex((x) => x.id === beforeId) : -1;
  list.splice(at < 0 ? list.length : at, 0, moved);
  if (list.every((x, i) => x === state.projects[i])) return;
  state.projects = list; renderProjects();
  try { state.projects = await api('/api/projects', { method: 'PUT', body: JSON.stringify({ order: list.map((x) => x.id) }) }); }
  catch (e) { toast(`Couldn’t save the new order: ${e.message}`, true); state.projects = await api('/api/projects').catch(() => state.projects); }
  renderProjects();
}
function moveProjectBy(pid, delta) {
  const i = state.projects.findIndex((x) => x.id === pid); const j = i + delta;
  if (i < 0 || j < 0 || j >= state.projects.length) return;
  reorderProject(pid, delta < 0 ? state.projects[j].id : (state.projects[j + 1]?.id ?? null));
}
async function chatForMove(chatId) {
  if (state.running.has(chatId)) { toast('Wait for this chat to finish before moving it.', true); return null; }
  const s = state.loaded.get(chatId);
  if (s) return s;
  try { return await api(`/api/sessions/${encodeURIComponent(chatId)}`); }
  catch (e) { toast(`Couldn’t move the chat: ${e.message}`, true); return null; }
}
// Into a project: the chat now works in the project's folder.
async function moveChatToProject(chatId, pid) {
  const proj = state.projects.find((x) => x.id === pid); if (!proj) return;
  const s = await chatForMove(chatId); if (!s || chatProject(s)?.id === pid) return;
  s.workspace = proj.path; delete s.noProject; delete s.noFolder;
  const sum = state.sessions.find((x) => x.id === chatId); if (sum) sum.workspaceExists = true;
  state.expandedProjects.add(pid);
  if (state.current?.id === chatId) state.activeProjectId = pid;
  touch(s, true, true); renderHeader();
  toast(`Moved “${s.title || 'Untitled'}” to ${proj.name}`);
}
// Out of its project, into Conversations. It keeps its working folder; only where it's listed changes.
async function moveChatOutOfProjects(chatId) {
  const s = await chatForMove(chatId); if (!s || !chatProject(s)) return;
  s.noProject = true;
  if (state.current?.id === chatId) state.activeProjectId = null;
  touch(s, true, true); renderHeader();
  toast(`Moved “${s.title || 'Untitled'}” to Chats`);
}

// The Customizations window: guides, rules, plugins, MCP servers, hooks and tools, moved out of public/app.js: public/customizationsui.js
const { openCustomizationsModal } = createCustomizationsUi({
  $, DOWNLOAD_RE, MODES, TOOL_DEFS, activeModel, agoText, api, backdropCloses, closeModal, confirmDialog, ensureMcp,
  esc, formDialog, heldTools, hookLists, loadMcpTools, loadReaTools, makeSession, mcpServersOf, modalShows,
  modelInfo, mods, openModal, openModels, openSkills, physicalModelFor, physicalModels, putSettings, skillDoctor,
  skillTraits, sourceLabel, state, toast, toolCatalog, toolItems, toolsFor, toolsOff, undoToast, wireRemovals,
  wsName,
  live: { get toolsQuery() { return toolsQuery; }, set toolsQuery(v) { toolsQuery = v; }, get installPlugin() { return installPlugin; }, get addMarketplace() { return addMarketplace; }, get pluginsChanged() { return pluginsChanged; }, get browseMarketplace() { return browseMarketplace; } },
});

// The tools of this chat's model and mode, for Customizations → Tools and /tools (public/toolsview.js).
let toolsQuery = '';

// The removals of the Customizations window (a marketplace, an MCP server): each asks first.
function wireRemovals(el, ws, post) {
  el.querySelectorAll('[data-market-remove]').forEach((b) => b.onclick = async () => { if (await confirmDialog(T('Remove {0}?', b.dataset.marketRemove), T('Its plugins are no longer listed. Plugins you installed from it stay.'), T('Remove'))) await api('/api/plugins/market/remove', { method: 'POST', body: JSON.stringify({ name: b.dataset.marketRemove }) }); openCustomizationsModal('plugins'); });
  el.querySelectorAll('[data-mcp-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmDialog(T('Remove {0}?', b.dataset.mcpDel), T('Its settings and the keys saved for it are deleted. You can add it again later.'), T('Remove')))) { openCustomizationsModal('mcp'); return; }
    await post({ action: 'save_mcp', name: b.dataset.mcpDel, remove: true });
    await loadMcpTools(ws, { wait: 1000 });
    openCustomizationsModal('mcp');
  });
}

// Plugins: get one, show what it holds and asks for, install it, and the marketplaces, moved out of public/app.js: public/pluginsui.js
const { installPlugin, addMarketplace, pluginsChanged, browseMarketplace } = createPluginsUi({
  $, api, confirmDialog, esc, loadMcpTools, loadSkillsFor, mods, openCustomizationsModal, openModal, state, toast,
});

// What Settings → Models & Keys' extra dialogs need from the app (public/modelsources.js).
// The dialogs in public/settingsmore.js; back returns to the Settings tab they were opened from.
function settingsMoreCtx(tab) {
  return {
    api, esc, T, toast, confirmDialog, openModal, closeModal, putSettings, fmtBytes,
    getSettings: () => state.settings,
    refreshSettings: async () => { state.settings = await api('/api/settings'); },
    fmtDate: (ts) => new Date(ts).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }),
    back: () => openSettings(tab),
  };
}
// The provider check (public/providercheck.js, roadmap Step 20) through this page's own stream readers: the same code
// every chat's replies go through. Its numbers are not counted in any chat.
async function checkProvider(provider, name) {
  const model = { ...((PROVIDER_MAP[provider]?.models || []).find((x) => x.id === name) || {}), ...(modelFromRef(`${provider}:${name}`) || { provider, name }) };
  const s = { id: '', think: state.settings.think };
  const step = async (n, call) => {
    let text = ''; let pieces = 0;
    const m = { id: uid(), reasoning: '', toolCalls: [], detached: true };
    Object.defineProperty(m, 'content', { enumerable: true, get: () => text, set: (v) => { if (v !== text) pieces++; text = v; } }); // (each piece that streams in)
    const t0 = Date.now();
    try { await streamCloud(s, m, model, checkMessages(n, call, call?.thinking), [{ type: 'function', function: CHECK_TOOL }]); }
    catch (e) { return { error: e.message, pieces, toolCalls: [], usage: null }; }
    return { text, pieces: pieces + (m.toolCalls.length ? 1 : 0), reasoning: m.reasoning, toolCalls: m.toolCalls.map((c, i) => (i === 0 && m.thinkingBlocks?.length ? { ...c, thinking: m.thinkingBlocks } : c)), usage: m.usage || null, effortDropped: !!model.noEffort, ms: Date.now() - t0 };
  };
  const first = await step(1);
  if (first.error) return judgeCheck({ provider, model: name, error: first.error });
  const second = first.toolCalls[0] ? await step(2, first.toolCalls[0]) : null;
  const price = await spendPrice(model);
  const costOf = (u) => (!u ? 0 : typeof u.cost === 'number' ? u.cost : price ? usageCostUsd(model, u, { [`${provider}:${name}`]: price }) : 0);
  return judgeCheck({ provider, model: name, first, second, cost: costOf(first.usage) + costOf(second?.usage) });
}
function modelSourcesCtx() {
  return {
    api, esc, T, toast, confirmDialog, openModal, closeModal, putSettings, formDialog, providers: PROVIDERS,
    getSettings: () => state.settings,
    checkProvider,
    refreshSettings: async () => { state.settings = await api('/api/settings'); },
    reloadModels: async () => { state.settings = await api('/api/settings'); cloudCache.clear(); await loadModels(true); renderAll(); },
    back: () => openSettings('models'),
  };
}
async function putSettings(patch) {
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
  renderHeader();
}
function backdropCloses() { $('#modal-backdrop').onclick = onOutside(closeModal); } // (what openModal sets too)

// ------------------------------------------------------------------ skills (saved prompts as slash commands)
function openSkills(edit) {
  const skills = state.settings.skills || [];
  if (edit !== undefined) {
    const k = skills[edit] || { name: '', description: '', prompt: '' };
    openModal(`<h2>${skills[edit] ? 'Edit Skill' : 'New Skill'}</h2><p class="sub">A skill is a saved prompt you run with a slash command.</p>
      <div class="field-row"><div class="field"><label>Command</label><input type="text" id="k-name" value="${esc(k.name)}" placeholder="standup"><div class="help">Letters, numbers and dashes. You’ll type <code>/name</code>.</div></div>
      <div class="field"><label>Description</label><input type="text" id="k-desc" value="${esc(k.description || '')}" placeholder="What it does"></div></div>
      <div class="field"><label>Prompt</label><textarea id="k-prompt" style="min-height:150px" placeholder="What should the agent do?">${esc(k.prompt)}</textarea><div class="help k-args"><span>${esc(T('What you type after the command is added to the end of this prompt. To put it somewhere else, write $ARGUMENTS there.'))}</span><button class="btn small" type="button" data-x="args">${esc(T('Add $ARGUMENTS'))}</button></div></div>
      <div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn primary" data-x="save">Save Skill</button></div>`, (el) => {
      el.querySelector('[data-x=back]').onclick = () => openSkills();
      el.querySelector('[data-x=args]').onclick = () => { // where the caret is, with a space around it where one is missing
        const box = $('#k-prompt', el); const a = box.selectionStart; const b = box.selectionEnd;
        const before = box.value.slice(0, a); const after = box.value.slice(b);
        const put = `${before && !/\s$/.test(before) ? ' ' : ''}$ARGUMENTS${after && !/^\s/.test(after) ? ' ' : ''}`;
        box.setRangeText(put, a, b, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); box.focus();
      };
      el.querySelector('[data-x=save]').onclick = async () => {
        const name = $('#k-name', el).value.trim().replace(/^\//, '').toLowerCase();
        const prompt = $('#k-prompt', el).value.trim();
        if (!/^[a-z0-9-]{1,24}$/.test(name)) { toast('Use 1 to 24 letters, numbers or dashes for the command.', true); return; }
        if (findCommand(`/${name}`)) { toast(`/${name} is a built-in command. Pick another name.`, true); return; }
        if (skills.some((x, i) => x.name === name && i !== edit)) { toast(`You already have a /${name} skill.`, true); return; }
        if (!prompt) { toast('The prompt is empty.', true); return; }
        const next = [...skills];
        const item = { name, description: $('#k-desc', el).value.trim(), prompt };
        if (skills[edit]) next[edit] = item; else next.push(item);
        await putSettings({ skills: next });
        openSkills();
      };
    });
    backdropCloses();
    return;
  }
  const rows = skills.map((k, i) => `<div class="model-row" data-i="${i}" data-sk="/${esc(k.name)}"><div class="grow"><div class="mr-name mono">/${esc(k.name)}</div><div class="mr-info">${esc(k.description || k.prompt.slice(0, 90))}</div></div>
    <button class="btn small" data-k="use">Use</button><button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>`).join('');
  // Every other command, from the same list as the "/" menu: they can't be edited or deleted here, only used.
  const all = allCommands();
  const cmds = groupCommands(all.filter((x) => x.g !== 'saved'), commandGroups()).map((g) => `<section data-sk-group><h3 class="set-h">${esc(T(g.title))} <span class="muted">· ${g.items.length}</span></h3>${g.items.map((x) => `<div class="model-row" data-sk="${esc(x.c)}"><div class="grow"><div class="mr-name mono notranslate">${esc(x.c)}${x.also?.length ? ` <i class="m-also">${esc(x.also.join(' '))}</i>` : ''}</div><div class="mr-info${x.own ? ' notranslate' : ''}">${esc(commandText(x))}</div></div>
    <button class="btn small" data-use-cmd="${esc(x.c)}">Use</button></div>`).join('')}</section>`).join('');
  const books = (state.customizations?.skills || []).filter((k) => k.enabled !== false).length;
  openModal(`<h2>Skills</h2><p class="sub">Everything you can run from a chat by typing <code>/name</code>. Your saved prompts travel with your settings when you export.</p>
    <div class="field"><input type="text" id="sk-find" placeholder="${esc(T('Find a command by its name or what it does'))}" autocomplete="off" spellcheck="false"></div>
    <section data-sk-group><h3 class="set-h">Saved Prompts <span class="muted">· ${skills.length}</span></h3>${rows || '<p class="empty-note">No saved prompts yet</p>'}</section>
    ${cmds}<p class="empty-note hidden" id="sk-none">${esc(T('No command like that. Try another word.'))}</p>
    <h3 class="set-h">Playbooks <span class="muted">· ${books}</span></h3>
    <div class="model-row"><div class="grow"><div class="mr-info">SKILL.md playbooks the agent loads when a job needs one (Obsidian notes, running and checking apps, Git and GitHub, scheduled automations…). Attach one to a message with <code>@skill:name</code>.</div></div><button class="btn small" data-x="books">Manage</button></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="new">New Saved Prompt</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=new]').onclick = () => openSkills(-1);
    el.querySelector('[data-x=books]').onclick = () => openCustomizationsModal('skills');
    el.querySelectorAll('[data-use-cmd]').forEach((b) => { b.onclick = () => { closeModal(); const inp = $('#input'); inp.value = `${b.dataset.useCmd} `; inp.focus(); }; });
    $('#sk-find', el).oninput = (e) => {
      const q = e.target.value.trim();
      const hits = new Set(searchCommands(all, q, { tr: T }).map((x) => x.c));
      el.querySelectorAll('[data-sk]').forEach((r) => r.classList.toggle('hidden', !!q && !hits.has(r.dataset.sk)));
      el.querySelectorAll('[data-sk-group]').forEach((g) => g.classList.toggle('hidden', !!q && !g.querySelector('[data-sk]:not(.hidden)')));
      $('#sk-none', el).classList.toggle('hidden', !q || hits.size > 0);
    };
    el.querySelectorAll('.model-row[data-i]').forEach((row) => {
      const i = +row.dataset.i;
      row.querySelector('[data-k=use]').onclick = () => { closeModal(); const inp = $('#input'); inp.value = `/${skills[i].name} `; inp.focus(); };
      row.querySelector('[data-k=edit]').onclick = () => openSkills(i);
      row.querySelector('[data-k=del]').onclick = () => deleteWithUndo('skills', i, `/${skills[i].name}`, 'skills', () => openSkills());
    });
  });
  $('#modal').dataset.page = 'skills';
  backdropCloses();
}

// ------------------------------------------------------------------ automations (scheduled prompts)
// The Automations page, when one runs in words, and running one now, moved out of public/app.js: public/automationsui.js
const { openAutomations, autoWhy } = createAutomationsUi({
  $, $$, EFFORTS, PERMS, activeModel, agoText, api, askNotifications, backdropCloses, closeModal, confirmDialog, esc,
  ic, modelFromRef, openModal, openSession, pickFolderNative, pickModels, pickOpts, putSettings, refreshSessions,
  state, timeLocale, toast, uid, watchAutomations, wsName,
});
let autoSeen = '';
async function watchAutomations() {
  let list;
  try { list = (await api('/api/automations')).automations || []; } catch { return; }
  const sig = list.map((x) => `${x.id}:${x.lastResult?.status}:${x.lastResult?.at}`).join('|');
  if (autoSeen && sig !== autoSeen) {
    for (const x of list) {
      const before = autoSeen.split('|').find((p) => p.startsWith(`${x.id}:`));
      if (before && before !== `${x.id}:${x.lastResult?.status}:${x.lastResult?.at}` && ['done', 'failed'].includes(x.lastResult?.status)) {
        const ok = x.lastResult.status === 'done'; const title = ok ? T('Automation “{0}” finished.', x.name) : T('Automation “{0}” failed: {1}', x.name, autoWhy(x));
        toast(title, !ok);
        // A real notification too, when you are not looking at Comedy Harness: a click opens the run's chat.
        showNotification({ title: ok ? T('“{0}” finished', x.name) : T('“{0}” failed', x.name), body: ok ? x.lastResult.summary : autoWhy(x), chat: x.lastResult.sessionId || '', tag: `auto-${x.id}` });
      }
    }
    await refreshSessions().catch(() => {}); renderSidebar();
  }
  autoSeen = sig;
  state.settings.automations = list.map(({ nextRun: _n, running: _r, cronError: _c, folderGone: _g, ...x }) => x);
  $('#auto-count').textContent = list.filter((x) => x.enabled).length || '';
  // While one runs, look every 5 seconds instead of 30, so its chat shows up as soon as it is done.
  if (list.some((x) => x.running) && !autoSoon) autoSoon = setTimeout(() => { autoSoon = null; watchAutomations(); }, 5000);
}
let autoSoon = null;

// ------------------------------------------------------------------ teamwork: helper agents
// ---- teamwork review (see runTurn)
const lastAsk = (s) => userWords([...s.messages].reverse().find((m) => m.role === 'user'));
// The turn's context for the shared checks (public/turnloop.js).
const turnCtx = (s, model, tools, run = {}) => ({ mode: s.mode, helper: !!s.subagent, automation: !!s.automation, folder: !isNoProject(s), canTools: hasCap(model, 'tools') || tools.length > 0, tools: tools.map((t) => t.function.name), weak: weakFor(s, model), light: !!run.light, quiet: !!run.joke?.quiet, final: !!run.final, asked: lastAsk(s) }); // (tools.length: a ReAct model without native tools still has its everyday set)
const workCheckFor = (s, run) => (files, renames) => api('/api/work/check', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, files, renames }), signal: run.ac.signal });

// ---- a project made where no folder was given (No Project): its own folder in Comedy Harness's Projects folder,
// named with the name the user gave, or the one the model thinks fits (public/projects.js). Before the model starts,
// so every model, small local ones too, works in a real folder; the job ends with the project's path (a link).
async function autoProjectFolder(s, model, run) {
  if (!isNoProject(s) || s.subagent || s.automation || !['agent', 'goal', 'boost'].includes(s.mode)) return;
  const at = s.messages.map((m) => m.role).lastIndexOf('user');
  if (at < 0 || s.messages.slice(at + 1).some((m) => m.role === 'assistant')) return;
  const text = stripToneTags(userWords(s.messages[at])).replace(/\s+/g, ' ').trim();
  if (asksForUi(text) || (!asksToBuild(text) && !buildsInOtherWords(text))) return;
  let name = projectNameFrom(text); let by = name ? 'you' : '';
  if (!name) { // the model names it: one short answer
    // A local model answers with the window it is loaded with now, and the turn starts from that window, so Ollama
    // does not reload the model twice (it took 17 s when the name used 8k, the loaded model 24k and the turn 16k).
    let numCtx = 0;
    if (model.provider === 'ollama') {
      try { numCtx = (await ollama('/api/ps', undefined, 'GET')).models?.find((x) => x.name === model.name || x.model === model.name)?.context_length || 0; } catch { /* not loaded */ }
      numCtx = Math.min(ollamaCap(model), numCtx || 16384); // not loaded: about what a first agent turn needs
      s.ollamaCtx = Math.max(s.ollamaCtx || 0, numCtx);
    }
    try { name = cleanModelName(await complete(model, [{ role: 'system', content: NAME_PROMPT }, { role: 'user', content: text.slice(0, 600) }], { signal: run.ac.signal, numCtx })); if (name) by = 'model'; }
    catch (e) { if (run.ac.signal.aborted || e.name === 'AbortError') throw e; }
  }
  if (!name) { name = fallbackName(text); by = 'request'; }
  let r;
  try { r = await api('/api/fs/new-project', { method: 'POST', body: JSON.stringify({ name }), signal: run.ac.signal }); }
  catch (e) { if (run.ac.signal.aborted || e.name === 'AbortError') throw e; toast(T('Couldn’t make a project folder: {0}', e.message), true); return; }
  s.workspace = r.path; delete s.noFolder; s.noProject = true; // listed under Conversations; the folder menu offers it again later
  s.newProject = { path: r.path, name: r.name, by, shown: false };
  const ev = { id: uid(), role: 'event', kind: 'studio', what: 'project', ok: true, ts: Date.now(), studio: { kind: 'project-folder', path: r.path, name: r.name, by },
    note: `No folder was picked, so Comedy Harness made a new folder for this project: ${r.path} (named "${r.name}"${by === 'you' ? ', the name the user gave' : ''}). It is your working folder now: create every file there (relative paths are fine). Don't ask the user where to put it.` };
  s.messages.push(ev);
  if (state.current?.id === s.id) { appendMessageEl(s, ev); renderHeader(); $('#starters').innerHTML = ''; }
  touch(s, false, true); renderSidebar();
}
// ---- project notes in Obsidian (lib/projectnotes.js, public/projectnotes.js). Every AI knows the project it works
// on, the way Jarvis knows the suit: before the model starts, the harness finds the project's folder in the connected
// vault (by the working folder, a name the user gives, or, with no folder or the home folder, the project the
// message names or describes) and puts a short brief in the prompt. After each job that used tools on the project,
// it writes the log entry, adds the rules the user stated to "Working With Me" and makes the notes when there were
// none. All in code, so small local models get it too. No vault connected: nothing happens.
// The working folder's Markdown files (lib/projectdocs.js): read before the model starts, for every model, and kept in the
// prompt for the whole chat, as they are on disk at the start of each turn. The chat shows which ones were read.
const projectDocs = new Map(); // chat id -> the text for the prompt
async function loadProjectDocs(s, model) {
  if (s.noFolder || !s.workspace || (!projectDocs.has(s.id) && isTalk(stripToneTags(userWords(lastUserMsg(s) || {}))))) return;
  try {
    const r = await api('/api/fs/project-docs', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, chars: docsBudget(isLocalModel(model) ? Math.min(contextLimit(model), 32000) : contextLimit(model), { helper: !!s.subagent }) }) });
    projectDocs.set(s.id, r.text || '');
    const at = normWs(s.workspace); const before = s.docsRead?.ws === at ? s.docsRead.files : [];
    const fresh = (r.read || []).filter((f) => !before.includes(f));
    if (!fresh.length) return;
    s.docsRead = { ws: at, files: [...before, ...fresh] };
    const ev = { id: uid(), role: 'event', kind: 'docs', ok: true, ts: Date.now(), summary: fresh.join('\n'), content: fresh.length === 1 ? T('Read {0} before starting', fresh[0]) : T('Read {0} Markdown files before starting', fresh.length) };
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
  } catch { /* the model can still read them itself */ }
}
const vaultBriefs = new Map(); // chat id -> this turn's brief (not saved with the chat)
const vaultOn = () => !!(state.settings.obsidianVault || (state.projects || []).some((p) => p.vault));
const projectHint = (s) => { const users = s.messages.filter((m) => m.role === 'user'); return [...new Set([users[0], users.at(-1)].filter(Boolean))].map((m) => stripToneTags(userWords(m))).join('\n').slice(0, 2000); };
const projectNames = (s) => [projectForWs(s.workspace)?.name, s.newProject?.name].filter(Boolean);
const knownProject = (s) => (s.vaultProject && s.vaultProject.ws === (isNoProject(s) ? '' : normWs(s.workspace)) ? s.vaultProject.rel : '');
async function loadProjectBrief(s, model) {
  vaultBriefs.delete(s.id);
  if (s.subagent || !vaultOn() || !lastUserMsg(s)) return;
  try {
    const ws = isNoProject(s) ? '' : s.workspace || ''; // (No Project: the message says which project, if any)
    const r = await api('/api/obsidian/project', { method: 'POST', body: JSON.stringify({ workspace: ws, hint: projectHint(s), names: projectNames(s), known: knownProject(s), lean: model?.provider === 'ollama' }) });
    if (r.brief) vaultBriefs.set(s.id, r.brief);
    if (r.project) s.vaultProject = { rel: r.project.rel, ws: ws ? normWs(ws) : '' };
  } catch { /* no brief this turn */ }
}
async function autoProjectLog(s, model, run) {
  if (s.subagent || isNoProject(s) || !s.workspace || !vaultOn()) return;
  const at = s.messages.map((m) => m.role).lastIndexOf('user');
  if (at < 0) return;
  const facts = plainFacts(turnReportFacts(s)); const reads = turnReads(s);
  const asked = stripToneTags(userWords(s.messages[at])).trim();
  const rules = userRules(asked); // a rule said in passing counts even when the reply used no tools
  const worked = loggable(facts, reads);
  if (!worked && !rules.length) return;
  const reply = s.messages.slice(at + 1).filter((m) => m.role === 'assistant' && m.content).at(-1)?.content || '';
  const d = new Date(); const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const first = s.messages.find((m) => m.role === 'user');
  const entry = worked ? logEntry({ time, asked, done: replyGist(reply), facts, reads, model: model?.name || s.model?.name || '', mode: s.mode, chat: s.title && !/^New (chat|conversation)$/i.test(s.title) ? s.title : '', stopped: !!run?.ac.signal.aborted }) : '';
  try {
    const r = await api('/api/obsidian/project/log', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, hint: projectHint(s), names: projectNames(s), known: knownProject(s), firstAsk: first ? stripToneTags(userWords(first)).slice(0, 600) : '', entry, rules, model: model?.name || '' }) });
    if (r.project) { s.vaultProject = { rel: r.project.rel, ws: normWs(s.workspace) }; touch(s); }
    if (r.created) toast(T('Started notes for {0} in Obsidian.', r.project.name));
  } catch { /* best-effort: the job itself is done */ }
}
// ---- previews (public/preview.js, server.js startPreviewServer): the address where Comedy Harness serves a chat's
// folder, so a plain page is checked with web_interact / web_fetch and no model downloads a web server for it.
const previewBases = new Map(); // folder -> its preview address (for this run of the server; asked each turn)
async function loadPreview(s) {
  if (s.noFolder || !s.workspace) return '';
  try { const r = await api('/api/preview', { method: 'POST', body: JSON.stringify({ workspace: s.workspace }) }); previewBases.set(normWs(s.workspace), r.url); return r.url; } catch { return ''; }
}
const previewOf = (s) => (s?.workspace && !s.noFolder ? previewBases.get(normWs(s.workspace)) || '' : '');
// The first job that writes files in that folder ends with its full path (red and clickable: paintPaths).
function addProjectPath(s, current) {
  const np = s.newProject;
  if (!current || !np || np.shown || normWs(s.workspace) !== normWs(np.path)) return;
  const f = turnReportFacts(s);
  if (!f.added.size && !f.changed.size) return; // nothing made yet (a question back, say): the next job shows it
  np.shown = true;
  if (!String(current.content || '').replace(/\//g, '\\').toLowerCase().includes(np.path.toLowerCase())) current.content = `${String(current.content || '').trimEnd()}\n\n**${T('Project Folder:')}** \`${np.path}\``;
  scheduleUpdate(s, current); touch(s);
}
function addReport(s, current) {
  if (!current) return;
  const text = withReport(current.content, turnReportFacts(s));
  if (text === String(current.content || '')) return;
  current.content = text;
  scheduleUpdate(s, current); touch(s);
}
// The end of a job (public/turnend.js): the next-step box under its last answer (the model's wrap_up, or a recap the
// harness writes from the tool log when it gave none) and, as proof, the newest screenshot the job took of what it
// built. Only the last few answers keep their screenshot, so long chats stay small.
const PROOFS_KEPT = 4;
function finishBox(s, run, current) {
  if (!current || s.subagent) return;
  const box = run.wrap || harnessRecap(turnReportFacts(s));
  if (box) current.nextStep = box;
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const shot = s.messages.slice(lastUser + 1).reverse().find((m) => m.role === 'tool' && m.shot && LOOK_TOOLS.has(m.toolName));
  if (shot) {
    const call = s.messages.flatMap((m) => m.toolCalls || []).find((t) => t.id === shot.toolCallId);
    current.proof = { shot: shot.shot, tool: shot.toolName, where: String(call?.args?.url || state.browserState?.url || '').slice(0, 300), ts: Date.now() };
    const withProof = s.messages.filter((m) => m.proof);
    for (const m of withProof.slice(0, Math.max(0, withProof.length - PROOFS_KEPT))) delete m.proof;
  }
  if (box || shot) { scheduleUpdate(s, current); touch(s); }
}
// The box: the recap (the model's words, or the harness's sentences in the app's language), then the question and its
// answers. The answers are buttons only under the chat's latest answer while nothing runs; a click sends one as your
// next message.
function nextStepHtml(s, m) {
  const b = m.nextStep; if (!b) return '';
  const recap = b.by === 'harness' ? recapSentences(b, T).join(' ') : b.recap;
  if (!recap && !b.ask) return '';
  const latest = cardAnchor(s)?.id === m.id;
  const live = latest && !state.running.has(s.id);
  const acts = live && b.ask ? (b.actions || []).map((a, i) => `<button class="btn small${i === 0 ? ' primary' : ''} notranslate" data-quick-send="${esc(a)}">${esc(a)}</button>`).join('') : '';
  return `<div class="next-box${b.by === 'harness' ? ' by-harness' : ''}">${recap ? `<div class="nb-recap${b.by === 'harness' ? '' : ' notranslate'}">${esc(recap)}</div>` : ''}${b.ask ? `<div class="nb-ask${latest ? '' : ' past'}"><span class="nb-q notranslate">${esc(b.ask)}</span>${acts ? `<span class="nb-acts">${acts}</span>` : ''}</div>` : ''}</div>`;
}
// The screenshot under the answer: what the job looked at last, to click open.
function proofHtml(m) {
  const p = m.proof; if (!p?.shot) return '';
  return `<figure class="proof-card"><figcaption>${ic('eye', 'inl')}<span>${esc(T('What It Looks Like Now'))}</span>${p.where ? `<span class="pf-where notranslate">${esc(p.where)}</span>` : ''}</figcaption><img class="tool-shot" src="${esc(p.shot)}" alt="${esc(T('What It Looks Like Now'))}"></figure>`;
}
// A page in the chat's folder at its preview address (Comedy Harness serves the folder: public/preview.js), or ''.
const pageAddress = (s, file) => pageAt(previewOf(s), s.workspace, file);

// What the user sent while the AI worked (/steer, /inject, Ctrl+Enter): shown in the chat where it was read, and read
// by the model as a harness note in the tool flow (so the turn, its report and its checks stay one turn).
function deliverSteer(s, items) {
  if (!s.subagent && state.running.get(s.id)?.durable) inboxTake(s.id); // delivered: off the server's inbox
  for (const x of items) s.messages.push({ id: uid(), role: 'event', kind: 'steer', steer: ['inject', 'message'].includes(x.kind) ? x.kind : 'steer', content: x.text, ts: Date.now() });
  if (state.current?.id === s.id) for (const m of s.messages.slice(-items.length)) appendMessageEl(s, m);
  // A message typed while the job runs may be about something else: the job can move to its own chat
  // (hand_off_task, public/turnend.js), offered for the rest of this turn.
  const canHand = items.some((x) => x.kind !== 'inject') && ['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent && !s.startedBy && hasCap(physicalModelFor(s) || activeModel(), 'tools');
  if (canHand) s.handOffOffered = true;
  harnessNudge(s, canHand ? `${steerNote(items)}\n${STEER_HANDOFF_HINT}` : steerNote(items), { unseen: true });
  if (state.current?.id === s.id) updateComposer(); // (its row above the box is gone: it is in the chat now)
}
const userSteerText = (items) => (items || []).map((x) => x.text).join(' · ');
const shortText = (t) => (String(t).length > 40 ? `${String(t).slice(0, 40)}…` : String(t));
// The nudge reaches the model as a harness note in the tool flow (the same way the ship check talks to it).
// unseen: nothing of it shows (what you sent shows as your own message already).
function harnessNudge(s, text, { unseen = false } = {}) {
  const tc = { id: uid(), name: 'list_dir', args: { path: '.' }, harness: true };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), nudge: true, ...(unseen ? { unseen } : {}) };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'list_dir', content: text, ok: true, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
}
// Some local models end a pass with an empty reply. When the harness carries the turn on (a check, a review), that
// empty reply would sit in the middle of the chat as a gap, and go back to the model as a blank turn: it is removed.
function dropEmpty(s, m) {
  if (!m || String(m.content || '').trim() || m.toolCalls?.length || String(m.reasoning || '').trim() || m.error) return;
  const i = s.messages.indexOf(m);
  if (i >= 0) s.messages.splice(i, 1);
  dropMessageEl(m.id);
}
// ---- apps ship ready to use (SHIP_RULE): update.bat and an installer (the checks: public/turnloop.js)
// The user asked for an app to be built in their latest message (buildRequest: and didn't say to leave out the installer).
const appRequest = (s) => sharedAppRequest(lastAsk(s));
const buildRequest = (s) => shipRequest(lastAsk(s));
// What /api/fs/ship sees in a folder (the build and ship checks in public/turnloop.js).
const shipInfoFor = (s, run) => (folder) => api('/api/fs/ship', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, folder }), signal: run.ac.signal });
// The build and ship checks' extra pass, the same way the teamwork reviewer works: a look at the folder, and what is missing.
function shipCard(s, folder, content) {
  const tc = { id: uid(), name: 'list_dir', args: { path: folder } };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), ship: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'list_dir', content, ok: true, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
}

// The question at the end of a job that changed a repository: a pull request, only a commit, or nothing for now
// (public/prflow.js says when and what). The harness asks it itself, so it comes with every model, as the same card
// ask_user draws. Returns null when it is not due, else { choice, info, note }: the picked option's index (-1: the
// user typed something else, in note). A message sent meanwhile answers "Not Now" and goes out as usual (send).
async function askAboutPr(s, run, log) {
  if (s.noFolder || !s.workspace) return null;
  const lu = lastUserMsg(s); const asked = lu ? `${userWords(lu)}\n${intentText(userWords(lu))}` : '';
  const c = { mode: s.mode, helper: !!s.subagent, automation: !!s.automation, canTools: true, asked };
  const info = await refreshBranch(s.workspace, api, { force: true });
  if (!prAskDue(c, log, info, asked) || run.ac.signal.aborted) return null;
  const pr = info.pushed ? (await api(`/api/git/prs/branch?workspace=${encodeURIComponent(s.workspace)}`).catch(() => null))?.pr || null : null;
  const about = { ...info, pr: pr && !pr.merged && pr.state !== 'closed' ? pr : null };
  const q = prQuestion(about);
  const labels = q.options.map((o) => T(o.label));
  const tc = { id: uid(), name: 'ask_user', harness: 'pr', args: { question: about.pr ? T('Push these changes to pull request #{0}?', about.pr.number) : T(q.question), options: labels, descriptions: q.options.map((o) => T(o.description)), recommended: labels[0] } };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), prAsk: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  const was = run.tool; run.tool = tc; run.active = asst.id;
  const answer = await waitFor(s, tc, run, asst);
  run.tool = was;
  const said = answer == null ? '' : String(answer);
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'ask_user', content: said || T(q.options[2].label), ok: true, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
  const [first, ...more] = said.split('\nAlso: ');
  const choice = said ? labels.indexOf(first) : 2;
  return { choice, info: about, note: (choice < 0 ? said : more.join('\n')).trim() };
}

// The teamwork reviewer (the task and its verdict: public/turnloop.js), as a helper card in the chat.
async function teamReview(s, run, task) {
  const tc = { id: uid(), name: 'delegate_task', args: { role: 'Reviewer', task, review: true } };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), team: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  const r = await executeTool(s, tc, run, asst);
  const v = reviewVerdict(r, Object.keys(TOOL_DEFS));
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'delegate_task', content: v.text, ok: r.ok, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
  return v;
}
// A helper: a general one, or one of the project's custom helper agents (lib/agents.js: its instructions, tools, model
// and step limit), and optionally in its own Git worktree (lib/worktrees.js) so helpers working at the same time never
// write the same files; its changes are committed on a branch the agent can merge.
function modelFromRef(ref) {
  const r = String(ref || '').trim();
  if (!r) return null;
  const i = r.indexOf(':');
  const tries = i > 0 ? [{ provider: r.slice(0, i), name: r.slice(i + 1) }, { provider: 'ollama', name: r }] : [{ provider: 'ollama', name: r }];
  for (const t of tries) { const m = modelInfo(t); if (m) return m; }
  return null;
}
async function runSubagent(s, tc, run, asst) {
  const task = String(tc.args?.task || '').trim();
  if (!task) return { ok: false, output: 'Error: task is required.' };
  // A background helper (delegate_task background, or its agent file's "background: true"): the agent goes on, and
  // the helper's report comes back as a note on its next step (or with the next message, after the turn ended).
  if (tc.args?.background && !tc.bgStarted) {
    tc.bgStarted = true;
    const name = String(tc.args?.agent || tc.args?.role || 'helper');
    runSubagent(s, tc, run, asst).then((r) => {
      (s.bgDone ||= []).push({ name, ok: r?.ok !== false, output: String(r?.output || '').slice(0, 12000) });
      s.messages.push({ id: uid(), role: 'event', kind: 'helper', content: T('Background helper {0} finished', name), summary: String(r?.output || '').slice(0, 20000), ts: Date.now() });
      touch(s); if (state.current?.id === s.id) renderMessages();
    }).catch(() => {});
    return { ok: true, output: `Started the background helper "${name}". It works while you go on; its report comes back as a note when it is done. Do not wait for it or start it again.` };
  }
  let def = null;
  const wanted = String(tc.args?.agent || '').trim();
  if (wanted && !tc.args?.review) {
    const defs = (await api(`/api/agents?workspace=${encodeURIComponent(s.workspace || '')}`).catch(() => ({ agents: [] }))).agents || [];
    def = defs.find((a) => a.name === wanted.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')) || null;
    if (!def) return { ok: false, output: `Error: there is no helper agent called "${wanted}".${defs.length ? ` This project has: ${defs.map((a) => a.name).join(', ')}.` : ' This project sets up none (.comedy/agents/*.md): leave agent out for a general helper.'}` };
  }
  if (def?.background && !tc.args?.background && !tc.bgStarted) { tc.args = { ...tc.args, background: true }; return runSubagent(s, tc, run, asst); }
  const own = def?.model ? modelFromRef(def.model) : null;
  const model = (own && !isVirtualModel(own)) ? own : (physicalModelFor(s, task) || physicalModels()[0]);
  const isolate = !tc.args?.review && (tc.args?.isolation === 'worktree' || def?.isolation === 'worktree');
  let wt = null;
  if (isolate) {
    if (isNoProject(s) || !s.workspace) return { ok: false, output: 'Error: this chat is in No project (the shared Comedy Harness folder, not a project), so a helper cannot get its own copy of one. Leave isolation out.' };
    wt = await api('/api/worktree/helper', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, label: def?.name || tc.args?.role || 'helper', sparsePaths: def?.sparsePaths || [], symlinkDirectories: def?.symlinkDirectories || [] }) }).catch((e) => ({ ok: false, error: e.message }));
    if (!wt.ok) return { ok: false, output: `Error: ${wt.error}` };
    tc.isolated = true; // its changes go to a branch: the reviewer and the checks before done do not look for them here
  }
  let r; let note = '';
  await runHooksFor(s, 'SubagentStart', { agent_type: def?.name || tc.args?.role || 'helper', task: String(tc.args?.task || '').slice(0, 4000), isolated: !!wt });
  try { r = await runSubagentCore(s, tc, run, asst, { def, model, wt, modelNote: def?.model && !own ? ` (its model ${def.model} is not available here, so it used ${model.name})` : '' }); }
  finally {
    if (wt) {
      const fin = await api('/api/worktree/finish', { method: 'POST', body: JSON.stringify({ repo: wt.repo, root: wt.root, branch: wt.branch, base: wt.base, message: `Helper${def ? ` (${def.name})` : ''}: ${task.split('\n')[0].slice(0, 120)}` }) }).catch((e) => ({ ok: false, error: e.message }));
      note = !fin.ok || fin.error ? `[The helper worked in its own Git copy (${wt.root}), but its changes could not be put on a branch: ${fin.error}. They are still in that folder.]`
        : fin.changed ? `[The helper worked in its own Git copy of the project. Its changes are committed on the branch ${fin.branch}:\n${fin.stat}\nThey are NOT in the working folder yet. To use them, merge the branch with run_command "git merge ${fin.branch}" (it asks the user first), or tell the user the branch name.]`
          : '[The helper worked in its own Git copy and changed nothing; the copy was removed.]';
    }
    runHooksFor(s, 'SubagentStop', { agent_type: def?.name || tc.args?.role || 'helper', ok: r?.ok !== false, result: String(r?.output || '').slice(0, 8000) }); // (not waited for)
  }
  return note ? { ...r, output: `${r.output}\n\n${note}` } : r;
}
async function runSubagentCore(s, tc, run, asst, { def = null, model = modelInfo(s.model) || activeModel(), wt = null, modelNote = '' } = {}) {
  const task = String(tc.args?.task || '').trim();
  const logEntry = { id: tc.id, role: def?.name || tc.args?.role || 'Helper Agent', task, status: 'running', ok: null, steps: [...(wt ? [`→ own Git copy on branch ${wt.branch}`] : []), ...(modelNote ? [`→${modelNote}`] : [])] };
  (s.subagentLogs ||= []).push(logEntry);
  if (state.current?.id === s.id) renderAuxPane();
  // (A helper in its own Git copy works there, and its files are not checkpointed: the copy is removed afterwards.)
  const RANK = { ask: 0, reads: 1, sandbox: 2, workspace: 3, auto: 3, dontask: 3, all: 4 };
  const chatPerm = permOf(s);
  const perm = def?.permissionMode && (RANK[def.permissionMode] ?? 9) <= (RANK[chatPerm] ?? 0) ? def.permissionMode : s.permission;
  const sub = { id: s.id, subagent: true, teamName: tc.team?.name || '', teamMates: tc.team?.mates || [], team: !!tc.team, mode: 'agent', workspace: wt ? wt.path : s.workspace, mediaRatio: s.mediaRatio || '', noCheckpoints: !!wt, think: def?.effort || s.think, permission: perm, allowedTools: (s.allowedTools ||= []), model: { provider: model.provider, name: model.name }, messages: [{ id: uid(), role: 'user', content: task, ts: Date.now() }] };
  const review = !!tc.args?.review; // the teamwork reviewer looks and runs, it never edits
  const mcpSlug = (x) => String(x).toLowerCase().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const allowedByDef = (n) => (!def?.tools || def.tools.includes(n) || (n === 'find_tool' && def.tools.length > 3)) && !(def?.disallowedTools || []).includes(n)
    && (!n.startsWith('mcp_') || !def?.mcpServers?.length || def.mcpServers.some((x) => n.startsWith(`mcp_${mcpSlug(x)}_`)));
  const pick = (list) => list.filter((t) => !['todo_write', 'ask_user'].includes(t.function.name) && allowedByDef(t.function.name) && (!review || READ_TOOLS.has(t.function.name) || ['run_command', 'manage_task'].includes(t.function.name)));
  const later0 = pick(laterTools(sub, model));
  const where = wt ? `Your working folder is ${wt.path}: your own Git copy of the project, on the branch ${wt.branch}, made from its last commit${wt.dirty ? ' (the project has uncommitted changes that are not in your copy)' : ''}. Change files only there; when you finish, your changes are committed on that branch for the other agent to merge.` : folderLine(s);
  const helperMems = def?.memory && def.memory !== 'none' ? selectMemoriesForPrompt(memoriesFor(s, def.memory === 'user' ? 'global' : 'all'), task, { workspace: s.noFolder ? '' : s.workspace }).items : [];
  const sys = `You are ${def ? `the "${def.name}" helper agent` : 'a helper agent'} inside Comedy Harness. Another agent gave you one task. ${where} ${state.info.platform === 'win32' ? 'run_command uses PowerShell.' : 'run_command uses bash.'}
Do exactly that task with your tools, then reply with a short, factual report of what you found or did, including file paths. You cannot ask questions; make sensible choices and say what you assumed.
${review ? '' : `${model.provider === 'ollama' ? EDIT_RULE_LEAN : EDIT_RULE}\n${model.provider === 'ollama' ? TEST_RULE_LEAN : TEST_RULE}\n${OPTIMIZE_RULE_LEAN}\n${BUGFIX_RULE_LEAN}\n${REPORT_RULE_LEAN}\n`}${webOn() ? `${LOOKUP_RULE_LEAN}\n` : ''}${allowedByDef('calculate') ? `${CALC_RULE_LEAN}\n` : ''}${weakFor(s, model) ? `${brainRule({ lean: true })}\n` : ''}${later0.length ? `More tools load when you call them by name (or search with find_tool): ${catalogLine(later0)}.\n` : ''}If your task is to build a whole app, finish it with package_app (update.bat, which updates everything in one double-click, and a setup installer) and run "update.bat nopause" to check it.
${mcpLine({ servers: mcpSummary(s) })}
${def?.body ? `\n\nYour own instructions as the "${def.name}" helper:\n${def.body}` : ''}${tc.team ? `\n\nYou are "${tc.team.name}" on a team working at the same time: ${tc.team.mates.map((m) => `"${m.name}" (${m.task})`).join('; ')}. Message a teammate (or "lead", the agent that sent you) with send_message when your work affects theirs, and use task_board for shared to-dos.` : ''}${helperMems.length ? `\n\nWhat is remembered about the user${def.memory === 'project' ? ' and this project' : ''}:\n${helperMems.map((x) => `- ${x.text}`).join('\n')}` : ''}`; // a helper's task comes from the agent, so local models skip the joke guides and keep their prompt short
  tc.subCalls = [];
  const stepSys = () => (sub.summary ? `${sys}\n\nSummary of earlier steps in this helper task (older messages were compacted):\n${sub.summary}` : sys);
  const live = () => { if (state.current?.id === s.id) renderAuxPane(); };
  const asModel = () => ({ provider: model.provider, name: model.name });
  // A note from the harness (a check, a teammate's message, search results) comes as a call of its own on the
  // helper's messages, as the chat's agent gets them (harnessNudge): the helper's turn still runs from its task.
  const note = (text) => {
    const c = { id: uid(), name: 'list_dir', args: { path: '.' }, harness: true };
    sub.messages.push({ id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [c], detached: true, model: asModel(), nudge: true },
      { id: uid(), role: 'tool', toolCallId: c.id, toolName: 'list_dir', content: text, ok: true });
  };
  // The steps: the same loop as the chat's own turns, the CLI's and the IDE sessions' (public/turnloop.js), on the
  // helper's own messages. A helper skips what is the user's: messages sent while it works, the build, ship, sweep
  // and review checks, Stop hooks and the next-step box. Its calls show on its card and in the side panel's log.
  const t = { maxSteps: def?.steps || 20, helper: true, mode: 'agent', quiet: false, asked: task, askedPlain: task };
  let said = ''; let final = null; let finalSaid = false; // its last words, its last reply, and whether that one had words
  const host = {
    aborted: () => run.ac.signal.aborted,
    ctx: (tools) => turnCtx(sub, model, tools, t),
    stepStart: async () => true,
    takeSteer: () => [],
    hasSteer: () => false,
    deliverSteer: () => {},
    tools: () => { // tools the helper loaded (find_tool, or by calling them) join on the next step
      const tools = pick(toolsFor(sub, model));
      const later = pick(laterTools(sub, model));
      tools.later = later;
      return { tools, later };
    },
    stepNotes: async () => {
      const mail = tc.team ? teamMail(s, tc.team.name) : '';
      if (mail) note(mail);
      await prepareVideoSheets(sub, model);
    },
    request: () => {
      const react = !hasCap(model, 'tools'); // a helper on a ReAct model: the JSON protocol, its everyday set
      const sys = react ? `${stepSys()}\n\n${reactSystem(pick(toolsFor(sub, model)))}` : stepSys();
      const req = buildMessages(sub, model, sys);
      return react ? reactMessages(req) : req;
    },
    compact: ({ req, tools, force }) => autoCompact(sub, model, run, req, tools, { force: !!force, logEntry }), // rolling compaction inside the helper (public/context.js)
    newReply: () => ({ id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [], detached: true, model: asModel() }),
    replayId: () => '',
    stream: async (reply, messages, { tools }) => {
      const t0 = Date.now();
      if (!hasCap(model, 'tools')) await streamReact(sub, reply, model, messages, tools, run.ac.signal);
      else if (model.provider === 'ollama') await streamOllama(sub, reply, model, messages, tools, run.ac.signal);
      else await streamCloud(sub, reply, model, messages, tools, run.ac.signal);
      reply.ms = (reply.ms || 0) + (Date.now() - t0);
    },
    isLocal: () => model.provider === 'ollama' || !!PROVIDER_MAP[model.provider]?.local,
    notice: (kind, i) => stepNotice(model, kind, i),
    waitNet: (ms) => netWaitFor(run, ms),
    pause: (ms) => pauseFor(run, ms),
    busyBudget: () => BUSY_BUDGET_MS,
    modelKey: () => `${model.provider}:${model.name}`,
    nextModel: (tried) => {
      const next = nextFallback(tried);
      if (!next) return null;
      toast(T('{0} failed: going on with {1}.', model.name, next.name), true);
      model = next; sub.model = asModel();
      return next;
    },
    replyEnded: () => {},
    dropReply: (reply) => { const i = sub.messages.indexOf(reply); if (i >= 0) sub.messages.splice(i, 1); },
    leave: (reply) => dropEmpty(sub, reply),
    repair: (reply, tools, later) => { if (reply.toolCalls.length) reply.toolCalls = reply.toolCalls.map((c) => repairToolCall(c, tools.map((x) => x.function), later.map((x) => x.function))); },
    activate: (names) => activateTools(sub, names),
    fixNames: (text) => fixNames(text, nameSources(sub)),
    evidence: () => turnEvidence(sub),
    redo: (kind, v) => note(kind === 'facts' ? factRedoNote(v) : redoNote(v)),
    recallLatest: () => null,
    webOn: () => webOn(),
    localNote: () => '',
    searched: (term) => searchedThisTurn(sub, term),
    // A helper that gives up for lack of knowledge gets the same one-time lookup as the agent (public/lookup.js).
    lookup: async (gap) => {
      logEntry.steps.push(`→ didn't know "${gap.term}": web search "${gap.query}"`);
      live();
      let hits = [];
      try { hits = (await lookupSearch(gap, run.ac.signal)).hits; } catch (e) { if (e.name === 'AbortError') throw e; }
      if (!hits.length) return false;
      sub.messages.push({ id: uid(), role: 'event', kind: 'search', ok: true, query: gap.query, lookup: gap.term, summary: resultsText(hits) }); // for the fact check (events are not sent to the model)
      note(`[Web search results fetched just now by Comedy Harness:\n${resultsText(hits)}\n]\n\n${lookupNote(gap.term)}`);
      return true;
    },
    commitReply: (reply) => {
      reply.model = asModel();
      sub.messages.push(reply);
      final = reply; finalSaid = !!reply.content.trim();
      if (finalSaid) said = reply.content.trim();
    },
    statusOnly: () => {},
    nudge: (text) => note(text),
    appendNote: (reply, text) => { reply.content = `${reply.content ? `${reply.content}\n\n` : ''}${text}`; },
    log: () => turnLog(sub),
    workspace: () => sub.workspace,
    shipInfo: shipInfoFor(sub, run),
    workCheck: workCheckFor(sub, run),
    pageAddress: (f) => (s.noFolder || wt ? '' : pageAddress(s, f)), // (a helper's own Git copy is not served)
    openTodos: () => [],
    readFile: async () => '',
    review: async () => null,
    preview: () => (wt ? '' : previewOf(s)),
    runHooks: (event, payload) => runHooksFor(sub, event, payload),
    // What it changed and ran, for the agent that sent it (not on the reviewer's verdict, which is read as LGTM or problems).
    finishJob: (reply) => { if (!review) reply.content = withReport(reply.content, turnReportFacts(sub)); },
    answered: () => false,
    parallelSafe: (c) => parallelSafe(sub, c),
    formTeam: () => {},
    readOnly: (name) => READ_TOOLS.has(name) && name !== 'find_tool',
    runTool: async (c) => {
      c.preview = argPreview(c);
      logEntry.steps.push(`→ ${c.name} ${c.preview}`.trim());
      tc.subCalls.push(c); scheduleUpdate(s, asst);
      live();
      const t0 = Date.now(); const r = await executeTool(sub, c, run, asst); if (r && typeof r === 'object') r.ms = Date.now() - t0; return r;
    },
    toolResult: (c, r) => {
      sub.messages.push({ id: uid(), role: 'tool', toolCallId: c.id, toolName: c.name, content: r.output, ok: r.ok, ...(typeof r.ms === 'number' ? { ms: r.ms } : {}) });
      c.done = true; c.ok = r.ok; scheduleUpdate(s, asst);
      if (c.name === 'write_file' && r.ok && /^Created /.test(String(r.output || ''))) c.created = true; // a new file (see createdThisTurn)
    },
    afterGroup: () => {},
    react: () => !hasCap(model, 'tools'),
    say: T,
    stepLimit: () => {},
  };
  try {
    const { done } = await runTurnLoop(host, t);
    if (!done) {
      logEntry.status = 'stopped'; logEntry.ok = false;
      return { ok: false, output: `The helper stopped before finishing.${said ? ` Its last note: ${said}` : ''}` };
    }
    logEntry.status = 'done'; logEntry.ok = true;
    const out = String(final?.content || '').trim(); // (an empty last reply: its earlier words, then the note that says so)
    return { ok: true, output: (finalSaid ? out : [said, out].filter(Boolean).join('\n\n')) || '(the helper returned nothing)' };
  } catch (e) {
    logEntry.status = 'failed'; logEntry.ok = false;
    if (run.ac.signal.aborted || e.name === 'AbortError') throw e;
    return { ok: false, output: `The helper failed: ${e.message}` };
  } finally {
    tc.subCalls = tc.subCalls.map(({ id, name, preview, done, ok }) => ({ id, name, preview, done, ok }));
    live();
  }
}
// ------------------------------------------------------------------ live status (Thinking / Analyzing / Working …)
const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
function liveStatus(s, m) {
  const run = state.running.get(s.id);
  if (!run || run.active !== m.id) return null;
  const t = run.tool;
  if (run.pending.size) return ['Waiting', t?.name === 'ask_user' ? 'for your answer' : 'for your approval'];
  if (t) {
    const a = t.args || {};
    if (t.name.startsWith('rea_')) return ['Analyzing', `REA ${t.name.slice(4).replace(/_/g, ' ')}`];
    if (MCP_INFO.has(t.name)) return ['Working', `${MCP_INFO.get(t.name).label}: ${MCP_INFO.get(t.name).tool}`];
    if (t.name === 'manage_mcp') return ['Working', `MCP servers${a.name ? `: ${a.name}` : ''}`];
    if (FILE_TOOL_NAMES.includes(t.name)) return fileToolDoing(t.name, a) || ['Working', t.name];
    switch (t.name) {
      case 'read_file': return ['Analyzing', `reading ${baseName(a.path)}`];
      case 'list_dir': return ['Analyzing', `looking in ${baseName(a.path) || 'the folder'}`];
      case 'find_files': return ['Analyzing', `finding “${String(a.pattern || '').slice(0, 40)}”`];
      case 'search_files': return ['Analyzing', `searching for “${String(a.pattern || '').slice(0, 40)}”`];
      case 'batch_tools': return ['Analyzing', `running ${(a.calls || []).length} checks in parallel`];
      case 'use_skill': return ['Loading', `skill ${a.name || ''}`];
      case 'find_guide': return ['Loading', `guide ${a.query || a.name || ''}`];
      case 'find_tool': return ['Loading', listAsked(a.query ?? a.name) === null ? `tools for ${a.query || ''}` : 'the list of tools'];
      case 'web_search': return ['Searching', `the web for “${String(a.query || '').slice(0, 50)}”`];
      case FIND_IMAGES_TOOL: return ['Looking for pictures', `“${String(a.query || '').slice(0, 50)}”`];
      case 'remember': return ['Remembering', ''];
      case 'search_chats': return ['Looking', `through earlier chats for “${String(a.query || '').slice(0, 50)}”`];
      case 'read_chat': return ['Reading', a.at ? `an earlier chat around message ${a.at}` : 'an earlier chat'];
      case 'read_chat_notes': return a.chat ? ['Reading', 'the notes another chat kept'] : ['Looking', a.query ? `through the notes other chats kept for “${String(a.query).slice(0, 50)}”` : 'through the notes other chats kept'];
      case 'schedule_task': return ['Scheduling', a.name || 'automation'];
      case 'web_fetch': { let host = ''; try { host = new URL(a.url).host; } catch { /* ignore */ } return ['Browsing', host]; }
      case 'web_interact': return ['Browsing', `${a.action || 'interact'}${a.url ? ` ${a.url}` : ''}`];
      case 'write_file': return ['Working', `creating ${baseName(a.path)}`];
      case 'package_app': return ['Packaging', 'writing update.bat and the installer'];
      case 'edit_file': case 'multi_edit': return ['Working', `editing ${baseName(a.path)}`];
      case 'apply_patch': return ['Working', 'applying multi-file patch'];
      case 'create_artifact': return ['Creating', `artifact ${a.title || ''}`];
      case 'create_skill': return ['Creating', `skill ${a.name || ''}`];

      case 'manage_task': return ['Terminal', `${a.action || 'task'} ${a.task_id || a.command || ''}`.slice(0, 55)];
      case 'run_command': return ['Running', String(a.command || '').split('\n')[0].slice(0, 70)];
      case 'github_checks': case 'forge_checks': return isCiWait(t) ? [T('Waiting for CI'), sleepBar.checks()] : ['Working', t.name];
      case 'sleep_timer': { const l = sleepBar.label(); return l ? [T('Waiting for {0} timer', l), ''] : ['Waiting', 'for a timer']; }
      case 'rename_branch': return ['Working', 'naming the branch'];
      case 'undo_changes': return ['Working', 'undoing changes'];
      case 'todo_write': case 'submit_plan': return ['Planning', ''];
      case 'delegate_task': return ['Delegating', 'a helper agent is on it'];
      case 'roll_dice': return ['Rolling', String(a.dice || 'dice')];
      case 'flip_coin': return ['Flipping', 'a coin'];
      case 'calculate': return ['Calculating', String(a.expression || '').slice(0, 60)];
      case 'detect_palette': return ['Scanning', 'colors'];
      case 'read_image_text': return ['Reading', 'text in the image'];
      case 'look_at_image': return ['Looking', a.region ? `closer at ${String(a.region).slice(0, 40)}` : 'at the image'];
      case 'view_chat_image': return ['Looking', a.image ? 'again at an earlier picture' : 'at the pictures in this chat'];
      case 'pick_color': return ['Picking', 'colors from the image'];
      case 'inspect_frame': case 'scrub_clip': case 'diff_frames': return ['Looking', `closer at ${videoArgPreview(t).slice(0, 60)}`];
      case 'listen_to_sound': return ['Listening', String(a.sound || 'to the sound').slice(0, 50)];
      case 'create_presentation': return ['Building', `presentation ${a.deck?.title || ''}`];
      case 'create_document': return ['Writing', `document ${a.document?.title || ''}`];
      case 'create_spreadsheet': return ['Building', `spreadsheet ${a.workbook?.title || ''}`];
      default: return ['Working', t.name];
    }
  }
  if (m.streaming) return m.content ? ['Writing', ''] : m.loadingModel ? ['Loading', `${m.loadingModel} into memory`] : ['Thinking', ''];
  return ['Working', ''];
}
function renderLiveHint(s) {
  if (state.current?.id !== s.id || state.editing) return;
  const run = state.running.get(s.id);
  const m = run && s.messages.find((x) => x.id === run.active);
  const live = m && liveStatus(s, m);
  if (live) $('#hint-text').textContent = `${trUi(live[0])}${live[1] ? ` ${trUi(live[1])}` : ''}… · Esc to stop`;
}

// Copy picture, Save picture and Copy link address: the same in the picture viewer and the right-click menu.
const copyPic = async (src, size) => { try { await copyPicture(src, size); toast(T('Picture copied')); } catch (e) { toast(T('The picture couldn’t be copied: {0}', trUi(e.message)), true); } };
const savePic = async (src, name) => { try { const r = await savePicture(src, name, download); if (r.saved) toast(T('Saved {0}', r.name)); } catch (e) { toast(T('The picture couldn’t be saved: {0}', trUi(e.message)), true); } };
const copyLink = async (url) => toast(...((await copyPlain(url)) ? [T('Link copied')] : [T('Couldn’t copy'), true]));
Object.assign(viewerActs, { copy: copyPic, save: savePic, link: copyLink });
// The picture under the mouse: in the chat, in the message box, in an answer, or open in the viewer.
function pictureAt(t) {
  const el = t.closest?.(`${CHAT_PICTURES}, .attach-chip img, .iv-img, .md img, .browser-shot`); if (!el) return null;
  const it = el.matches(CHAT_PICTURES) ? pictureItem(el) : el.src ? { src: el.src, name: el.alt || '' } : null;
  return it?.src ? it : null;
}
// ------------------------------------------------------------------ app-style right-click menu
function popAt(x, y, items, onPick) {
  closePop();
  const el = document.createElement('div');
  el.className = 'menu pop ctx'; el.id = 'pop';
  el.innerHTML = items.map((it, i) => (it.sep ? '<div class="m-sep"></div>' : `<div class="m-item ${it.dis ? 'dis' : ''}" data-i="${i}"><div class="mi-text"><b>${esc(it.label)}</b></div>${it.key ? `<small>${esc(MAC ? macKeys(it.key) : it.key)}</small>` : ''}</div>`)).join('');
  document.body.append(el);
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8))}px`;
  el.onmousedown = (e) => e.preventDefault(); // keep focus and selection where they are
  el.onclick = (e) => { const it = e.target.closest('[data-i]'); if (it && !it.classList.contains('dis')) { closePop(); onPick(items[+it.dataset.i]); } };
}
document.addEventListener('contextmenu', (e) => {
  e.preventDefault(); // never show the browser's own menu
  const t = e.target;
  const field = t.closest('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), textarea');
  const selected = field ? field.value.slice(field.selectionStart, field.selectionEnd) : String(getSelection());
  const sessionEl = t.closest('.session-item, .proj-chat');
  const projHead = t.closest('.proj-head');
  const modelEl = t.closest('#model-menu .m-item[data-key]');
  const msgEl = t.closest('.msg');
  const items = [];
  if (field) {
    items.push({ label: 'Cut', key: 'Ctrl+X', dis: !selected, run: async () => { if (!(await copyPlain(selected))) { toast(T('Couldn’t copy'), true); return; } field.setRangeText('', field.selectionStart, field.selectionEnd, 'start'); field.dispatchEvent(new Event('input', { bubbles: true })); } });
    items.push({ label: 'Copy', key: 'Ctrl+C', dis: !selected, run: async () => { if (!(await copyPlain(selected))) toast(T('Couldn’t copy'), true); } });
    items.push({ label: 'Paste', key: 'Ctrl+V', run: async () => { try { const text = await navigator.clipboard.readText(); field.focus(); field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end'); field.dispatchEvent(new Event('input', { bubbles: true })); } catch { toast('Paste was blocked. Use Ctrl+V instead.', true); } } });
    items.push({ sep: true }, { label: 'Select All', key: 'Ctrl+A', run: () => { field.focus(); field.select(); } });
  } else if (sessionEl && state.sessions.some((x) => x.id === (sessionEl.dataset.id || sessionEl.dataset.openId))) {
    const id = sessionEl.dataset.id || sessionEl.dataset.openId;
    const pinned = state.sessions.find((x) => x.id === id)?.pinned;
    const inProject = chatProject(chatOf(id));
    // Its tags, each one click away from gone: only the one under the mouse, else the first five, and all at once.
    const tags = state.sessions.find((x) => x.id === id)?.tags || []; const onTag = t.closest('[data-tag]')?.dataset.tag;
    const tagItems = [...(onTag ? [onTag] : tags.slice(0, 5)).map((x) => ({ label: T('Remove #{0}', x), run: () => removeTags([id], x) })), ...(tags.length > 1 && !onTag ? [{ label: T('Remove All Tags'), run: () => removeTags([id]) }] : [])];
    items.push({ label: 'Open', run: () => openSession(id) }, ...(window.comedyDesktop?.newWindow ? [{ label: 'Open in New Window', run: () => window.comedyDesktop.newWindow(id) }] : []), { label: 'Rename…', run: () => renameSession(id) }, { label: pinned ? 'Unpin' : 'Pin', run: () => togglePin(id) },
      ...(inProject ? [{ label: 'Move to Chats', run: () => moveChatOutOfProjects(id) }] : []),
      { label: state.sessions.find((x) => x.id === id)?.archived ? 'Unarchive' : 'Archive', run: () => setArchived([id], !state.sessions.find((x) => x.id === id)?.archived) },
      { label: 'Fork', run: () => forkById(id) }, { label: 'Tags…', run: () => editTags(id) }, ...tagItems, { label: 'Select Several Chats…', run: () => openChatPicker([id]) },
      { label: 'Export This Chat', run: () => exportSessions([id], false) }, { sep: true }, { label: 'Delete…', run: () => deleteSession(id) });
  } else if (projHead && state.projects.some((x) => x.id === projHead.parentElement.dataset.proj)) {
    const pid = projHead.parentElement.dataset.proj;
    const i = state.projects.findIndex((x) => x.id === pid); const proj = state.projects[i];
    items.push({ label: 'New Chat', run: () => newChat({ workspace: proj.path, checkoutMode: proj.checkoutMode || 'local' }) }, { sep: true },
      { label: 'Move Up', dis: i === 0, run: () => moveProjectBy(pid, -1) },
      { label: 'Move Down', dis: i === state.projects.length - 1, run: () => moveProjectBy(pid, 1) }, { sep: true },
      { label: 'Project Settings…', run: () => openProjectSettings(pid) },
      { label: 'Remove from Projects…', run: () => removeProject(pid) });
  } else if (modelEl) {
    const key = modelEl.dataset.key; const pinned = (state.settings.pinnedModels || []).some((x) => x?.name && modelKey(x) === key);
    items.push({ label: pinned ? 'Unpin' : 'Pin to the Top', run: () => pinModel(key) }, ...($('[data-recent-x]', modelEl) ? [{ label: 'Remove from Recently Used', run: () => forgetRecent(key) }] : []));
  } else if (t.closest('#chat-title, #workspace-chip') && state.current) {
    openTopbarMenu(null, { x: e.clientX, y: e.clientY });
    return;
  } else {
    const pic = pictureAt(t); const link = t.closest('a[href]'); const to = link?.dataset.href || link?.href || pic?.source?.url || '';
    if (pic) items.push({ label: 'Copy Picture', run: () => copyPic(pic.src, pic.size) }, { label: 'Save Picture', run: () => savePic(pic.src, pic.name) });
    if (/^(?:https?|mailto):/i.test(to)) items.push(...(link ? [{ label: 'Open Link', run: () => link.click() }] : []), { label: 'Copy Link Address', run: () => copyLink(to.replace(/^mailto:/i, '')) });
    if (items.length && (selected || msgEl)) items.push({ sep: true });
    if (selected) items.push({ label: 'Copy', key: 'Ctrl+C', run: async () => { if (!(await copyPlain(selected))) toast(T('Couldn’t copy'), true); } });
    if (msgEl && state.current) {
      const m = state.current.messages.find((x) => `m-${x.id}` === msgEl.id);
      if (m?.content) items.push({ label: 'Copy Whole Message', run: async () => { if (await copyPlain(m.content)) toast(T('Copied')); else toast(T('Couldn’t copy'), true); } });
      // The AI's file changes since one of your messages can be undone from it (lib/checkpoints.js).
      if (m?.role === 'user' && state.current.fileChanges?.length && !isRunning(state.current.id)) items.push({ label: 'Undo File Changes from Here…', run: () => rewindChat(state.current, m.id) });
      if (m && m.role !== 'event') items.push({ label: 'Fork Chat from Here', run: () => forkChat(state.current, m.id) });
    }
    if (items.at(-1)?.sep) items.pop();
    if (state.current?.messages.length && !t.closest('#img-viewer')) items.push(...(items.length ? [{ sep: true }] : []), { label: 'New Chat', key: keyText('newChat'), run: newChat }, { label: 'Export This Chat', run: () => exportSessions([state.current.id], false) });
  }
  if (items.length) popAt(e.clientX, e.clientY, items, (it) => it.run());
  else closePop();
});
// Browser-only shortcuts make no sense in an app.
document.addEventListener('keydown', (e) => { if (mainKey(e) && !e.shiftKey && ['s', 'p', 'u', 'g'].includes(e.key.toLowerCase())) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (e.target.tagName === 'IMG' || e.target.tagName === 'A') e.preventDefault(); });
if (/Electron/.test(navigator.userAgent)) document.documentElement.classList.add('desktop', ...(MAC ? ['mac'] : []));
// Window buttons (desktop app only): drawn by the page so their symbols sit exactly in the middle.
// They go to the window through the desktop app's bridge (electron/preload.cjs), which reports maximize/restore back.
// A Mac has its own three, at the top left (style.css leaves them room): none are drawn there.
(() => {
  const ctl = $('#win-ctl');
  const desk = window.comedyDesktop;
  if (!ctl || MAC || !document.documentElement.classList.contains('desktop') || !desk) return;
  ctl.hidden = false;
  ctl.addEventListener('click', (e) => { const b = e.target.closest('[data-win]'); if (b) desk.win(b.dataset.win); });
  desk.onWinState((max) => {
    ctl.classList.toggle('max', !!max);
    const b = $('[data-win="max"]', ctl); b.dataset.tip = max ? 'Restore' : 'Maximize'; b.setAttribute('aria-label', b.dataset.tip);
  });
  // Like Windows' own buttons, the symbols dim while the window is in the background.
  const sync = () => setTimeout(() => ctl.classList.toggle('inactive', !document.hasFocus()), 0);
  addEventListener('blur', sync); addEventListener('focus', sync);
})();
// ------------------------------------------------------------------ folder choosing (Windows folder picker)
const PICK_TITLE = { folder: 'Choose a Working Folder', vault: 'Choose Your Obsidian Vault Folder', attach: 'Add a Folder to This Chat', clone: 'Choose Where to Put It', key: 'Choose Your SSH Key File' };
async function pickFolderNative(start, purpose) {
  // The desktop app opens Windows' own folder picker directly (electron/preload.cjs). A key is a file, not a folder.
  if (purpose === 'key' && window.comedyDesktop?.pickFile) {
    try { const p = await window.comedyDesktop.pickFile(start || '', T(PICK_TITLE.key)); return p || null; } catch { /* the server's picker below */ }
  } else if (purpose !== 'key' && window.comedyDesktop?.pickFolder) {
    try { const p = await window.comedyDesktop.pickFolder(start || '', T(PICK_TITLE[purpose] || PICK_TITLE.folder)); return p || null; } catch { /* the server's picker below */ }
  }
  try {
    const r = await api('/api/fs/pick', { method: 'POST', body: JSON.stringify({ start, purpose }) });
    return r.cancelled ? null : r.path;
  } catch { return undefined; } // undefined = no system picker available
}
async function chooseFolder(s) {
  const picked = await pickFolderNative(s.workspace);
  if (picked === undefined) { openWorkspacePicker(); return; }
  if (!picked) return;
  s.workspace = picked; delete s.noFolder;
  const sum = state.sessions.find((x) => x.id === s.id); if (sum) sum.workspaceExists = true;
  touch(s, false, true); renderHeader(); renderSidebar();
  toast(`Working Folder: ${picked}`);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-browse]'); if (!b) return;
  const inp = $(b.dataset.browse);
  const picked = await pickFolderNative(inp?.value, b.dataset.purpose);
  if (picked === undefined) toast('The folder picker isn’t available here. Type the path instead.', true);
  else if (picked && inp) { // (data-under: a new folder with this name goes inside the one you picked)
    inp.value = b.dataset.under ? `${picked.replace(/[\\/]+$/, '')}${picked.includes('\\') ? '\\' : '/'}${b.dataset.under}` : picked;
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  }
});

// ------------------------------------------------------------------ long-term memory
// What gets remembered is decided in memory.js (rules modeled on Gemini's agent memory).
const userWords = (m) => String(m?.memText ?? m?.content ?? '');
// Adds a memory, or updates the one it replaces (by id) or the existing one that says the same thing.
// The memories a chat sees: every project's, and the ones saved for its own folder.
const sameFolder = (a, b) => String(a || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === String(b || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
function memoriesFor(s, scope = 'all') {
  return (state.settings.memories || []).filter((x) => !x.muted && (x.project ? sameFolder(x.project, s?.workspace) && scope !== 'global' : scope !== 'project'));
}
// Where a new memory belongs: this folder ("project", or a project-kind memory), else every chat.
const memoryScope = (s, scope, category) => (s?.workspace && !s.noFolder && (scope === 'project' || (!scope && category === 'project')) ? s.workspace : '');
async function addMemory(text, category, source, replaceId, project = '') {
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (text.length < 4) return null;
  const list = [...(state.settings.memories || [])];
  let at = replaceId ? list.findIndex((x) => x.id === replaceId) : -1;
  if (at < 0) at = list.findIndex((x) => memSimilar(x.text, text) >= 0.75 && sameFolder(x.project, project));
  const item = { id: uid(), text, category: MEM_CATS.includes(category) ? category : 'note', source: source || 'you', created: Date.now(), muted: false, ...(project ? { project } : {}) };
  item.topic = topicForMemory(item);
  if (at >= 0) list[at] = { ...list[at], text, category: item.category, topic: item.topic, updated: Date.now() }; else list.push(item);
  await putSettings({ memories: list.slice(-200) });
  return at >= 0 ? 'updated' : 'added';
}
// After a reply: save what the user's latest message says about them, if anything.
// Questions, searches and one-off tasks are dropped by memoryGate() before any model call.
async function autoMemory(s, model) {
  if (!state.settings.autoMemory || s.subagent || s.automation || String(s.title).startsWith('\u23F1')) return; // \u23F1 = automation chats from older versions
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || lastUser.memChecked) return;
  lastUser.memChecked = true;
  const userText = userWords(lastUser).slice(0, 2000);
  const gate = memoryGate(userText);
  if (!gate.ok) return;
  try {
    const list = state.settings.memories || [];
    const known = list.map((x, i) => `${i + 1}. ${x.text}`).join('\n') || '(none)';
    const out = await complete(model, [
      { role: 'system', content: MEMORY_PROMPT },
      { role: 'user', content: `Known memories:\n${known}\n\nThe user's latest message:\n"""\n${userText}\n"""` },
    ]);
    for (const it of parseMemoryReply(out).slice(0, 2)) {
      const forget = list[Math.trunc(Number(it.forget)) - 1];
      if (it.forget !== undefined) {
        if (forget && canForget(forget.text, gate)) {
          await putSettings({ memories: (state.settings.memories || []).filter((x) => x.id !== forget.id) });
          toast(T('Forgot: {0}', forget.text.slice(0, 80)));
        }
        continue;
      }
      const v = vetMemory(it, { userText, gate, source: 'auto' });
      if (!v.ok) continue;
      const old = list[Math.trunc(Number(it.replaces)) - 1];
      const r = await addMemory(v.text, v.category, 'auto', old && canReplace(old.text, v.text) ? old.id : undefined);
      if (r) toast(T(r === 'added' ? 'Remembered: {0}' : 'Updated memory: {0}', v.text.slice(0, 80)));
    }
  } catch { /* memory is best-effort */ }
}
// Memory files: a small JSON file with just the memories, so they can move between devices or be backed up
// without exporting chats or settings.
const MEMORY_FORMAT = 'comedy-harness-memory';
async function exportMemories() {
  const memories = (state.settings.memories || []).map(({ text, category, source, created, updated, muted, project, topic, core }) => ({ text, category, source, created, ...(updated ? { updated } : {}), ...(muted ? { muted: true } : {}), ...(project ? { project } : {}), ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}) }));
  const name = `comedy-harness-memory-${new Date().toISOString().slice(0, 10)}.json`;
  const r = await download(new Blob([JSON.stringify({ format: MEMORY_FORMAT, version: 1, exported: new Date().toISOString(), memories }, null, 2)], { type: 'application/json' }), name);
  if (r.saved) toast(many(memories.length, 'Exported 1 memory → {1}', 'Exported {0} memories → {1}', r.name));
}
// Accepts a memory file, a full Comedy Harness export that includes settings, a JSON list, or plain text (one memory per line).
// Merges: nothing is removed, and a memory that says the same as an existing one is skipped.
async function importMemories(raw) {
  let items;
  try {
    const j = JSON.parse(raw);
    items = Array.isArray(j) ? j : Array.isArray(j?.memories) ? j.memories : Array.isArray(j?.settings?.memories) ? j.settings.memories : null;
    if (!items) throw new Error('this file has no memories in it');
  } catch (e) {
    if (/^\s*[[{]/.test(raw)) throw e.message.includes('no memories') ? e : new Error('the file isn’t valid JSON');
    items = raw.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter((l) => l && !l.startsWith('#'));
  }
  const list = [...(state.settings.memories || [])];
  const totals = { added: 0, updated: 0, skipped: 0 };
  for (const it of items.slice(0, 500)) {
    const text = String(typeof it === 'string' ? it : it?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
    if (text.length < 4 || !vetMemory({ text }, { source: 'you', gate: { explicit: true } }).ok) { totals.skipped++; continue; } // vetMemory here only refuses secrets
    const project = typeof it === 'object' && it?.project ? String(it.project) : '';
    const at = list.findIndex((x) => memSimilar(x.text, text) >= 0.75 && sameFolder(x.project, project));
    const category = MEM_CATS.includes(it?.category) ? it.category : 'note';
    const topic = typeof it === 'object' && it?.topic ? it.topic : undefined;
    const core = typeof it === 'object' && typeof it?.core === 'boolean' ? it.core : undefined;
    if (at < 0) { const entry = { id: uid(), text, category, source: ['you', 'agent', 'auto'].includes(it?.source) ? it.source : 'you', created: Number(it?.created) || Date.now(), muted: !!it?.muted, ...(project ? { project } : {}), ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}) }; entry.topic = topicForMemory(entry); list.push(entry); totals.added++; }
    else if (list[at].text !== text && Number(it?.updated || it?.created) > Number(list[at].updated || list[at].created)) { list[at] = { ...list[at], text, category, ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}), updated: Number(it.updated || it.created) }; list[at].topic = topicForMemory(list[at]); totals.updated++; }
    else totals.skipped++;
  }
  if (totals.added || totals.updated) await putSettings({ memories: list.slice(-200) });
  return totals;
}
const memView = { q: '', kind: '', where: '' }; // what the memory window is narrowed down to (kept while it redraws)
function openMemory(edit) {
  const list = state.settings.memories || [];
  if (edit !== undefined) {
    const k = list[edit] || { text: '', category: 'preference' };
    openModal(`<h2>${list[edit] ? 'Edit Memory' : 'New Memory'}</h2><p class="sub">One fact, preference or rule per memory works best.</p>
      <div class="field"><label>What should be remembered?</label><textarea id="mem-text" placeholder="${esc(T('I use {0} and prefer short answers.', osWords(state.info.platform).name))}">${esc(k.text)}</textarea></div>
      <div class="field-row"><div class="field"><label>Kind</label><select id="mem-cat">${MEM_CATS.map((c) => `<option ${k.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div class="field"><label>For</label><select id="mem-scope"><option value="">${esc(T('Every Chat'))}</option>${[...new Set([k.project, state.current?.workspace].filter(Boolean))].map((w) => `<option value="${esc(w)}" ${sameFolder(k.project, w) ? 'selected' : ''} class="notranslate">${esc(T('Only {0}', wsName(w)))}</option>`).join('')}</select></div></div>
      <div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
      el.querySelector('[data-x=back]').onclick = () => openMemory();
      el.querySelector('[data-x=save]').onclick = async () => {
        const text = $('#mem-text', el).value.replace(/\s+/g, ' ').trim();
        if (!text) { toast('Write something to remember.', true); return; }
        const project = $('#mem-scope', el).value;
        if (list[edit]) await putSettings({ memories: list.map((x, i) => { if (i !== edit) return x; const y = { ...x, text, category: $('#mem-cat', el).value, updated: Date.now() }; if (project) y.project = project; else delete y.project; return y; }) });
        else await addMemory(text, $('#mem-cat', el).value, 'you', null, project);
        openMemory();
      };
    });
    backdropCloses();
    return;
  }
  const day = (k) => { const at = Number(k.updated || k.created); return at ? new Date(at).toLocaleDateString(timeLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
  const rowHtml = (i) => { const k = list[i]; const always = alwaysIncluded(k); return `<div class="model-row" data-i="${i}" style="${k.muted ? 'opacity:.55' : ''}"><button type="button" class="icon-btn mem-pin" data-k="core" aria-pressed="${always}" title="${esc(always ? T('Always included. Click: only when it fits the chat.') : T('Included when it fits the chat. Click: always include it.'))}">${ic(always ? 'pin-fill' : 'pin', always ? 'pin' : '')}</button><div class="grow"><div class="mr-name notranslate" style="font-weight:500;white-space:normal">${esc(k.text)}</div>
      <div class="mr-info">${esc([day(k), T(k.category), T(k.source === 'auto' ? 'saved by auto-memory' : k.source === 'agent' ? 'saved by the agent' : 'saved by you'), k.muted ? T('paused') : ''].filter(Boolean).join(' · '))}${k.project ? ` · <span class="notranslate">${esc(T('only {0}', wsName(k.project)))}</span>` : ''}</div></div>
    <input type="checkbox" class="switch" data-k="on" ${k.muted ? '' : 'checked'} title="Use This Memory">
    <button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>`; };
  const projects = memoryProjects(list); const kinds = [...new Set([...MEM_CATS, ...list.map((k) => k.category)])].filter((c) => c && list.some((k) => k.category === c));
  if (memView.kind && !kinds.includes(memView.kind)) memView.kind = '';
  if (memView.where && memView.where !== 'every' && !projects.some((w) => sameFolder(w, memView.where))) memView.where = '';
  // Searching and filtering once there is something to look through.
  const tools = list.length > 4 ? `<div class="field mem-tools"><input type="text" id="mem-q" value="${esc(memView.q)}" placeholder="${esc(T('Search Memories'))}" aria-label="${esc(T('Search Memories'))}" spellcheck="false">
      <select id="mem-kind" aria-label="${esc(T('Kind'))}"><option value="">${esc(T('Every Kind'))}</option>${kinds.map((c) => `<option value="${c}" ${memView.kind === c ? 'selected' : ''}>${esc(Tl(c))}</option>`).join('')}</select>
      <select id="mem-where" aria-label="${esc(T('For'))}"><option value="">${esc(T('Every Project'))}</option><option value="every" ${memView.where === 'every' ? 'selected' : ''}>${esc(T('Every Chat'))}</option>${projects.map((w) => `<option value="${esc(w)}" ${sameFolder(w, memView.where) ? 'selected' : ''} class="notranslate">${esc(wsName(w))}</option>`).join('')}</select></div><div class="mem-count muted" id="mem-count"></div>` : '';
  const rows = list.length ? `${tools}<div id="mem-rows"></div>` : '';
  openModal(`<h2>Memory</h2><p class="sub">Things Comedy Harness remembers about you across chats. They are added to every chat and travel with your settings when you export.</p>
    <label class="mm-row" style="border:0;padding:0 0 12px"><span>Tidy by themselves once a day<small>A model merges memories that say the same thing and drops ones that are out of date. Tidy up shows what it would change first.</small></span><input type="checkbox" class="switch" id="mem-tidy" ${state.settings.memoryTidy ? 'checked' : ''}></label>
    <label class="mm-row" style="border:0;padding:0 0 12px"><span>${esc(T('Consolidate memories while idle (Auto-Dream)'))}<small>${esc(T('After 15 minutes with nothing running, at most every 6 hours: merges memories that say the same thing, keeps the newer of two that disagree and drops expired ones. No model call.'))}</small></span><input type="checkbox" class="switch" id="mem-dream" ${state.settings.memoryConsolidation ? 'checked' : ''}></label>
    <label class="mm-row" style="border:0;padding:0 0 12px"><span>Auto-Memory<small>Saves lasting things you tell it about yourself: facts, preferences and standing rules (“always…”, “from now on…”). Questions, searches and one-off tasks are never saved and don’t cost an extra model call.</small></span><input type="checkbox" class="switch" id="mem-auto" ${state.settings.autoMemory ? 'checked' : ''}></label>
    ${rows || '<p class="empty-note">Nothing remembered yet. Add something, turn on auto-memory, or just tell the agent “remember that…”.</p>'}
    <input type="file" id="mem-file" accept=".json,.txt,.md,application/json,text/plain" hidden>
    <div class="modal-actions"><button class="btn" id="mem-more" data-x="more" data-pop aria-haspopup="menu">${esc(T('More'))} ${ic('chev')}</button><span class="spacer"></span><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="new">Add Memory</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    const file = $('#mem-file', el);
    const more = el.querySelector('[data-x=more]');
    more.onclick = () => popMenu(more, [
      ...(list.length >= 3 ? [{ key: 'tidy', icon: ic('sparkles'), label: T('Tidy Up…'), desc: T('A model merges what says the same thing. You see it first.') }] : []),
      ...(list.length >= 2 ? [{ key: 'dream', icon: ic('layers'), label: T('Consolidate Now'), desc: T('The same without a model: repeats, disagreements, expired ones.') }] : []),
      ...(list.length >= 2 ? [{ sep: true }] : []),
      { key: 'import', icon: ic('upload'), label: T('Import…'), desc: T('Add memories from a memory file. Nothing you have is removed.') },
      ...(list.length ? [{ key: 'export', icon: ic('download'), label: T('Export…'), desc: T('Save your memories to a file.') }, { sep: true }, { key: 'clear', icon: ic('trash'), label: T('Forget Everything'), danger: true }] : []),
    ], (it) => ({ import: () => file.click(), export: () => exportMemories(), dream, tidy, clear }[it.key]()), { cls: 'mem-menu' });
    file.onchange = async () => {
      if (!file.files.length) return;
      try {
        const r = await importMemories(await file.files[0].text());
        toast(r.added || r.updated ? T('Imported memories: {0} new, {1} updated, {2} skipped', num(r.added), num(r.updated), num(r.skipped || 0)) : 'No new memories in that file');
      } catch (e) { toast(`Couldn’t import: ${e.message}`, true); }
      openMemory();
    };
    el.querySelector('[data-x=new]').onclick = () => openMemory(-1);
    $('#mem-auto', el).onchange = (e) => putSettings({ autoMemory: e.target.checked });
    $('#mem-tidy', el).onchange = (e) => putSettings({ memoryTidy: e.target.checked });
    $('#mem-dream', el).onchange = (e) => putSettings({ memoryConsolidation: e.target.checked });
    const dream = async () => {
      more.disabled = true;
      // First what it would change (nothing is written), then the same pass for real.
      const r = await api('/api/memories/consolidate', { method: 'POST', body: JSON.stringify({ dryRun: true }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) { toast(r.skipped === 'already_running' ? T('Consolidation is already running.') : r.error || T('It didn’t work.'), true); openMemory(); return; }
      if (!r.changed) { toast(T('Nothing to consolidate: no repeats, disagreements or expired memories.')); openMemory(); return; }
      const lines = [...(r.merges || []).map((g) => `${T('Merge')}: ${g.from.map((t) => `“${t}”`).join(' + ')} → “${g.text}”`),
        ...(r.contradictions || []).map((c) => `${T('Keep the newer')}: “${c.keptText}” · ${T('Delete')}: “${c.droppedText}”`),
        ...(r.pruned || []).map((d) => `${T('Delete')}: “${d.text}”${d.why ? ` (${d.why})` : ''}`)];
      if (await confirmDialog(T('Consolidate memories?'), lines.join('\n\n'), T('Apply'))) {
        const a = await api('/api/memories/consolidate', { method: 'POST', body: JSON.stringify({ apply: true }) }).catch((e) => ({ ok: false, error: e.message }));
        if (!a.ok) toast(a.error || T('It didn’t work.'), true);
        state.settings = await api('/api/settings');
      }
      openMemory();
    };
    const tidy = async () => {
      more.disabled = true; more.textContent = T('Tidying…');
      const r = await api('/api/memories/tidy', { method: 'POST', body: JSON.stringify({ model: activeModel() ? `${activeModel().provider}:${activeModel().name}` : '' }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) { toast(r.error, true); openMemory(); return; }
      if (!r.merges.length && !r.drops.length) { toast(T('Nothing to tidy: no repeats or outdated memories found.')); openMemory(); return; }
      const body = [...r.merges.map((g) => `${T('Merge')}: ${g.from.map((t) => `“${t}”`).join(' + ')} → “${g.text}”`), ...r.drops.map((d) => `${T('Delete')}: “${d.text}”${d.why ? ` (${d.why})` : ''}`)].join('\n\n');
      if (await confirmDialog(T('Tidy memories?'), body, T('Apply'))) { await api('/api/memories/tidy', { method: 'POST', body: JSON.stringify({ apply: true, merges: r.merges, drops: r.drops }) }); state.settings = await api('/api/settings'); }
      openMemory();
    };
    const clear = async () => { if (await confirmDialog('Forget everything?', `All ${list.length} memories will be deleted. This can’t be undone.`, 'Forget Everything')) await putSettings({ memories: [] }); openMemory(); };
    const box = $('#mem-rows', el);
    const drawRows = () => {
      if (!box) return;
      const show = filterMemories(list, list.length > 4 ? memView : {});
      box.innerHTML = moreList(show.map(rowHtml), 40, 'memories') || `<p class="empty-note">${esc(T('No matching memories'))}</p>`;
      const n = $('#mem-count', el); if (n) n.textContent = show.length === list.length ? many(list.length, '1 memory', '{0} memories') : T('{0} of {1} memories', num(show.length), num(list.length));
    };
    drawRows();
    for (const [id, key] of [['#mem-q', 'q'], ['#mem-kind', 'kind'], ['#mem-where', 'where']]) $(id, el)?.addEventListener('input', (e) => { memView[key] = e.target.value; drawRows(); });
    if (box) {
      const at = (e) => +e.target.closest('[data-i]').dataset.i;
      box.onchange = async (e) => { if (!e.target.matches('[data-k=on]')) return; const i = at(e); await putSettings({ memories: list.map((x, j) => (j === i ? { ...x, muted: !e.target.checked } : x)) }); openMemory(); };
      box.onclick = async (e) => {
        const act = e.target.closest('button[data-k]')?.dataset.k; if (!act) return; const i = at(e);
        if (act === 'edit') openMemory(i);
        else if (act === 'del') deleteWithUndo('memories', i, list[i].text, 'memory', () => openMemory());
        else if (act === 'core') { await putSettings({ memories: list.map((x, j) => (j === i ? toggleAlways(x) : x)) }); openMemory(); }
      };
    }
  });
  $('#modal').dataset.page = 'memory';
  backdropCloses();
}

// ------------------------------------------------------------------ confidence estimate
// How sure an answer was: the score and its badge, moved out of public/app.js: public/confidence.js
const { confBadge, scoreAnswer } = createConfidence({
  esc, state,
});

// ------------------------------------------------------------------ events
// The height is rounded up to whole screen pixels, so the buttons below the box stay on the pixel grid (crisp, centred icons).
function autosize() { const t = $('#input'); const dpr = window.devicePixelRatio || 1; t.style.height = 'auto'; t.style.height = `${Math.ceil(Math.min(t.scrollHeight, 240) * dpr - 0.01) / dpr}px`; renderInputMirror(); }
function closeSidebarMobile() { $('#sidebar').classList.remove('open'); }

// The search box over your chats (public/chatsearch.js, on the server): state.searchResults is what the list shows,
// state.searchInfo what it was for: { q, limit, total, words }.
const SEARCH_PAGE = 50; let searchRun = 0;
async function runSearch(q, limit = SEARCH_PAGE) {
  const run = ++searchRun;
  if (!q) { state.searchResults = null; state.searchInfo = null; renderSidebar(); return; }
  const r = await api(`/api/search?count=1&limit=${limit}&q=${encodeURIComponent(q)}`).catch((e) => ({ error: e.message }));
  if (run !== searchRun) return; // you typed on
  if (r.error) { toast(r.error, true); return; }
  state.searchResults = r.results; state.searchInfo = { q, limit, total: r.total, words: r.words };
  renderSidebar();
}
// A click on a tag: every chat with it.
function searchFor(q) { const box = $('#search'); box.value = q; runSearch(q); box.focus(); }
// Opens a chat at the message a search found (or the one before it, when that one isn't drawn: what a tool returned),
// and lights the words up there for a few seconds.
async function openFound(id, at, words) {
  if (state.current?.id !== id) await openSession(id);
  const s = state.current; if (s?.id !== id || !at) return;
  let el = null; for (let i = s.messages.findIndex((m) => m.id === at); i >= 0 && !el; i--) { const x = document.getElementById(`m-${s.messages[i].id}`); if (x && !x.classList.contains('hidden-msg')) el = x; }
  if (!el) { toast(T('That part of the chat isn’t shown now (another branch, or it was folded away).')); return; }
  follow.on = false;
  const ranges = []; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && ranges.length < 300; n = walk.nextNode()) {
    const low = fold(n.nodeValue); for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); ranges.push(r); }
  }
  ranges.sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b));
  for (let d = ranges[0]?.startContainer.parentElement; d && d !== el; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true;
  const go = () => (ranges.length && ranges[0].startContainer.isConnected ? scrollFindMatch(ranges[0], 'chat', $('#messages')) : el.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  requestAnimationFrame(() => requestAnimationFrame(go)); // (the chat is drawn and at its end first)
  if (ranges.length && window.CSS?.highlights) { CSS.highlights.set('chat-found', new Highlight(...ranges)); clearTimeout(openFound.timer); openFound.timer = setTimeout(() => CSS.highlights.delete('chat-found'), 6000); } else { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); }
}
document.addEventListener('click', (e) => { // before the list opens the chat the tag is on
  const t = e.target.closest?.('[data-tag]'); if (!t) return;
  e.preventDefault(); e.stopPropagation(); searchFor(/\s/.test(t.dataset.tag) ? `#"${t.dataset.tag}"` : `#${t.dataset.tag}`);
}, true);

function handleSessionListClick(e) {
  if (e.target.closest('#search-more')) { runSearch(state.searchInfo.q, state.searchInfo.limit + SEARCH_PAGE); return; }
  const item = e.target.closest('.session-item'); if (!item) return;
  const id = item.dataset.id; const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'delete') return deleteSession(id);
  if (act === 'rename') return renameSession(id);
  if (act === 'pin') return togglePin(id);
  if (act === 'export') return exportSessions([id], false);
  if (state.searchInfo && item.dataset.at !== undefined) { openFound(id, item.dataset.at, state.searchInfo.words); return; }
  if (state.current?.id !== id) openSession(id);
}

function bindEvents() {
  $('#new-chat').onclick = () => newChat();
  $('#conv-new-btn').onclick = () => newChat({ noProject: true }); // the + on Conversations starts a chat outside projects
  $('#open-settings').onclick = () => openSettings();
  $('#open-customizations').onclick = () => openCustomizationsModal();
  $('#open-transfer').onclick = () => openTransfer();
  $('#open-cli').onclick = openCli;
  $('#update-all').onclick = updateEverything;
  $('#jump-first').onclick = () => jumpTo('first');
  $('#jump-latest').onclick = () => jumpTo('latest');
  wireFollow();
  $('#messages').addEventListener('scroll', updateJumpButtons, { passive: true });
  $('#pr-list').addEventListener('click', (e) => { const r = e.target.closest('.pr-row'); if (r) jumpToPrompt(r.dataset.pr); });
  new ResizeObserver(updateJumpButtons).observe($('#messages'));
  document.addEventListener('keydown', (e) => {
    // Ctrl+Home / Ctrl+End (⌘↑ / ⌘↓ on a Mac) jump through the chat, except while typing (there they move the caret).
    const [first, last] = MAC ? ['ArrowUp', 'ArrowDown'] : ['Home', 'End'];
    if (!mainKey(e) || (e.key !== first && e.key !== last) || e.target.closest?.('input, textarea, [contenteditable]')) return;
    if (!$('#messages').childElementCount || $('#main').classList.contains('is-empty')) return;
    e.preventDefault(); jumpTo(e.key === first ? 'first' : 'latest');
  });
  $('#open-models').onclick = openModels;
  $('#open-skills').onclick = () => openSkills();
  $('#open-memory').onclick = () => openMemory();
  $('#open-automations').onclick = () => openAutomations();
  $('#add-project-btn').onclick = () => openProjectModal();
  $('#proj-filter-btn').onclick = async () => {
    const q = await promptDialog('Filter projects (leave empty to show all)', state.projectFilter, 'Filter');
    if (q == null) return;
    state.projectFilter = q.trim();
    $('#proj-filter-btn').style.color = state.projectFilter ? 'var(--accent)' : '';
    renderProjects();
  };
  $('#group-btn').onclick = async () => { await putSettings({ groupBy: state.settings.groupBy === 'folder' ? 'date' : 'folder' }); renderSidebar(); };
  $('#open-sidebar').onclick = () => {
    if (matchMedia('(max-width: 860px)').matches) { $('#sidebar').classList.toggle('open'); return; }
    const collapsed = $('#app').classList.toggle('side-collapsed');
    localStorage.setItem('ch-side', collapsed ? '1' : '0');
  };
  $('#close-sidebar').onclick = closeSidebarMobile;
  $('#nav-back').onclick = () => navStep(-1);
  $('#nav-fwd').onclick = () => navStep(1);
  $('#nav-search').onclick = () => { $('#search').focus(); $('#search').select(); };
  $('#workspace-chip').onclick = (e) => openWorkspaceMenu(e.currentTarget);
  $('#checkout-btn').onclick = (e) => openCheckoutMenu(e.currentTarget);
  // Stage 2: environments, the PR pill and Focus mode.
  if ($('#env-btn')) $('#env-btn').onclick = () => openEnvironments(state.current);
  if ($('#open-environments')) $('#open-environments').onclick = () => { closeSidebarMobile(); openEnvironments(state.current); };
  if ($('#focus-btn')) $('#focus-btn').onclick = () => toggleFocusMode();
  if ($('#update-btn')) $('#update-btn').onclick = () => startSelfUpdate();
  if ($('#offline-more')) $('#offline-more').onclick = () => openOfflineList();
  if ($('#offline-x')) $('#offline-x').onclick = () => { netState.hidden = true; $('#offline-note').classList.add('hidden'); };
  window.addEventListener('offline', () => checkNet(true));
  window.addEventListener('online', () => { checkNet(true); refreshUpdateButton(); });
  if ($('#pr-pill')) $('#pr-pill').onclick = () => {
    const s = state.current; const n = Number($('#pr-pill').dataset.number) || null;
    if (s && n) openGitHubModal(gitCtx(s), 'prs', n);
  };
  $('#mode-btn').onclick = (e) => openModeMenu(e.currentTarget);
  $('#perm-btn').onclick = (e) => openPermMenu(e.currentTarget);
  document.addEventListener('click', (e) => { if (e.target.closest?.('#s-keys')) openKeys(); if (e.target.closest?.('#s-notices')) openRecentNotices(); });
  // Settings → Desktop (electron/desktop.js): the tray, the Quick Entry shortcut, start at login, comedy:// links,
  // the update feed. Applied as soon as they are saved.
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('#s-desktop')) return;
    const d = { tray: true, closeToTray: false, hotkey: 'Ctrl+Alt+Space', openAtLogin: false, links: true, updateFeed: '', ...(state.settings.desktop || {}) };
    const chk = (id, on, label) => `<label class="check"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> <span>${esc(T(label))}</span></label>`;
    openModal(`<h2>${esc(T('Desktop'))}</h2>
      ${chk('d-tray', d.tray, 'Show Comedy Harness in the tray (notification area)')}
      ${chk('d-close', d.closeToTray, 'Closing the window keeps it running in the tray')}
      ${chk('d-login', d.openAtLogin, 'Start at login (in the tray, without a window)')}
      ${chk('d-links', d.links, 'Open comedy:// links (from notifications and other apps) in Comedy Harness')}
      <div class="field" style="margin-top:12px"><label for="d-hotkey">${esc(T('Quick Entry Shortcut (works in every app; empty turns it off)'))}</label><input type="text" id="d-hotkey" class="mono notranslate" value="${esc(d.hotkey)}" placeholder="Ctrl+Alt+Space" spellcheck="false"></div>
      <div class="field" style="margin-top:12px"><label for="d-feed">${esc(T('Update Feed (an https address of a JSON file with version and url; empty: no checks)'))}</label><input type="text" id="d-feed" class="mono notranslate" value="${esc(d.updateFeed)}" placeholder="https://example.com/comedy-harness/latest.json" spellcheck="false"></div>
      <div class="modal-actions"><button class="btn" data-x="check">${esc(T('Check for Updates'))}</button><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">Save</button></div>`, (el) => {
      el.querySelector('[data-x=no]').onclick = closeModal;
      const read = () => ({ tray: $('#d-tray', el).checked, closeToTray: $('#d-close', el).checked, openAtLogin: $('#d-login', el).checked, links: $('#d-links', el).checked, hotkey: $('#d-hotkey', el).value.trim(), updateFeed: $('#d-feed', el).value.trim() });
      el.querySelector('[data-x=yes]').onclick = async () => {
        const v = read();
        if (v.updateFeed && !/^https:\/\//i.test(v.updateFeed)) { toast(T('The update feed must be an https address.'), true); return; }
        await putSettings({ desktop: v });
        const warn = await window.comedyDesktop.applyDesktop().catch((e) => e?.message || T('It didn’t work.'));
        closeModal(); toast(warn || T('Saved'), !!warn);
      };
      el.querySelector('[data-x=check]').onclick = async () => {
        await putSettings({ desktop: read() });
        const r = await window.comedyDesktop.checkUpdates().catch(() => null);
        if (!r?.ok) toast(r?.reason === 'no-feed' ? T('Set an update feed first.') : T('Couldn’t check: {0}', r?.reason || ''), true);
        else if (r.newer) { toast(T('Comedy Harness {0} is available (you have {1}).', r.latest, r.current)); if (r.url) window.open(r.url, '_blank', 'noopener'); }
        else toast(T('Comedy Harness is up to date ({0}).', r.current));
      };
    });
  });
  // Code intelligence (lib/lsp.js, lib/formatter.js, lib/codetools.js): every language server, formatter, CodeGraph and
  // RTK with its state. The missing ones are installed by themselves a few seconds after the app starts (codeToolsAuto)
  // or with Install missing; the list follows an install as it runs, without redrawing what the user is editing.
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('#s-lsp')) return;
    const ws = state.current && !state.current.noFolder ? state.current.workspace || '' : '';
    const load = () => api(`/api/lsp/status${ws ? `?workspace=${encodeURIComponent(ws)}` : ''}`).catch(() => ({ servers: {}, tools: { tools: [] } }));
    // Node.js, Go, the .NET SDK and Java last: the npm tools and REA, gopls, csharp-ls and jdtls run on them (and gofmt and dotnet format come with them).
    const GROUPS = [['server', 'Language Servers'], ['formatter', 'Formatters'], ['other', 'CodeGraph, RTK and REA'], ['toolchain', 'What They Run On', 'Downloaded only when something above needs it and this PC has none.']];
    const stateText = (t) => {
      if (t.state === 'ready') return T('{0} ({1})', [t.program, t.version].filter(Boolean).join(' ') || T('found'), T(t.where));
      if (t.state === 'installing') return T('Installing');
      if (t.state === 'queued') return T('Waiting to Install');
      if (t.state === 'needs') return T('Needs {0}', T(t.needs));
      if (t.state === 'comes-with') return T('Comes with {0}', T(t.comesWith));
      if (t.state === 'off') return T('off');
      if (t.state === 'not-needed') return T('Not Needed');
      if (t.state === 'optional') return T('not on this PC');
      if (t.state === 'failed') return T('Installing failed: {0}', t.error);
      return T('not on this PC');
    };
    const list = (st) => GROUPS.map(([g, title, note]) => {
      const rows = (st.tools?.tools || []).filter((t) => t.group === g);
      return rows.length ? `<h3 class="set-h">${esc(T(title))}</h3>${note ? `<p class="help">${esc(T(note))}</p>` : ''}<ul class="lsp-list">${rows.map((t) => `<li data-tool="${esc(t.id)}"><b class="notranslate">${esc(t.label === t.name || g !== 'server' ? t.label : T(t.label))}</b>: <span class="${t.state === 'ready' ? '' : 'muted'}">${esc(stateText(t))}</span></li>`).join('')}</ul>` : '';
    }).join('');
    const missingCount = (st) => (st.tools?.missing || []).length;
    const st = await load();
    const cfg = state.settings;
    // The project's formatters (lib/formatter.js): found by their config files.
    const fmts = (st.formatters || []).map((f) => `<li><b class="notranslate">${esc(f.label)}</b> <span class="muted notranslate">${esc(f.config)}</span>: ${esc(T(f.installed ? 'ready' : 'config found, program not installed'))}</li>`).join('');
    const custom = cfg.lspServers && Object.keys(cfg.lspServers).length ? JSON.stringify(cfg.lspServers, null, 2) : '';
    const installBtn = (s2) => `<button class="btn" data-x="install" ${s2.tools?.running || !missingCount(s2) ? 'disabled' : ''}>${esc(s2.tools?.running ? T('Installing') : T('Install Missing ({0})', missingCount(s2)))}</button>`;
    openModal(`<h2 data-lsp="1">${esc(T('Code Intelligence'))}</h2>
      <p class="sub">${esc(T('With language servers the AI can see a file’s errors, find where a name is defined and used, and preview a rename (the lsp tool).'))}</p>
      <div id="ci-tools">${list(st)}</div>
      ${st.node ? '' : `<p class="muted" style="font-size:12px">${esc(T('Language servers need Node.js on this PC (nodejs.org).'))}</p>`}
      <label class="check" style="margin-top:12px"><input type="checkbox" id="ci-auto" ${cfg.codeToolsAuto !== false ? 'checked' : ''}> <span><b>${esc(T('Install missing ones by themselves'))}</b> ${esc(T('A few seconds after the app starts, a program this PC is missing is downloaded into Comedy Harness’s data folder. One you installed yourself is used as it is. The Update button brings them all up to date.'))}</span></label>
      <label class="check"><input type="checkbox" id="ci-diag" ${cfg.editDiagnostics !== false ? 'checked' : ''}> <span><b>${esc(T('Check each changed file for errors'))}</b> ${esc(T('After the AI changes a file, the language server’s errors and warnings come back with the change, so it can fix them right away.'))}</span></label>
      <label class="check"><input type="checkbox" id="ci-fmt" ${cfg.autoFormat ? 'checked' : ''}> <span><b>${esc(T('Format changed files with the project’s formatter'))}</b> ${esc(T('When the project has a formatter’s config file, the project’s own copy of it runs, else yours, else Comedy Harness’s. A project can turn it on or off in .comedy/settings.local.json.'))}</span></label>
      ${ws ? `<div class="help" style="margin:2px 0 0 26px">${fmts ? `${esc(T('In this project:'))}<ul class="lsp-list" style="margin-top:2px">${fmts}</ul>` : esc(T('No formatter config in this project'))}${typeof st.autoFormat === 'boolean' && st.autoFormat !== !!cfg.autoFormat ? ` ${esc(T(st.autoFormat ? 'This project turns formatting on.' : 'This project turns formatting off.'))}` : ''}</div>` : ''}
      <div class="field" style="margin-top:12px"><label for="ci-servers">${esc(T('More Language Servers (JSON)'))}</label><textarea id="ci-servers" class="mono notranslate" rows="4" spellcheck="false" placeholder='{ "zig": { "command": "zls", "extensions": [".zig"] } }'>${esc(custom)}</textarea>
        <div class="help">${esc(T('A server on this PC for another language, or settings for a built-in one ({ "py": { "disabled": true } }). Comedy Harness never downloads these.'))}</div></div>
      <div class="modal-actions"><span id="ci-install">${installBtn(st)}</span><div class="spacer"></div><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
      el.querySelector('[data-x=close]').onclick = closeModal;
      // While something installs, the list and the button follow it (every 2.5 seconds, only while this dialog is open).
      let timer = 0;
      const follow = async () => {
        clearTimeout(timer);
        const now = await load();
        if (!el.isConnected || $('#modal h2')?.dataset.lsp !== '1') return;
        el.querySelector('#ci-tools').innerHTML = list(now);
        el.querySelector('#ci-install').innerHTML = installBtn(now);
        bindInstall();
        if (now.tools?.running) timer = setTimeout(follow, 2500);
      };
      const bindInstall = () => {
        const ib = el.querySelector('[data-x=install]');
        if (ib) ib.onclick = async () => {
          ib.disabled = true;
          await api('/api/codetools/install', { method: 'POST', body: '{}' }).catch((err) => toast(err.message, true));
          follow();
        };
      };
      bindInstall();
      if (st.tools?.running) timer = setTimeout(follow, 2500);
      el.querySelector('[data-x=save]').onclick = async () => {
        const raw = el.querySelector('#ci-servers').value.trim();
        let lspServers = {};
        if (raw) { try { lspServers = JSON.parse(raw); if (!lspServers || typeof lspServers !== 'object' || Array.isArray(lspServers)) throw new Error(); } catch { toast(T('More language servers: that isn’t a JSON object.'), true); return; } }
        const auto = el.querySelector('#ci-auto').checked;
        const turnedOn = auto && cfg.codeToolsAuto === false;
        await putSettings({ codeToolsAuto: auto, editDiagnostics: el.querySelector('#ci-diag').checked, autoFormat: el.querySelector('#ci-fmt').checked, lspServers });
        if (turnedOn) api('/api/codetools/install', { method: 'POST', body: JSON.stringify({ auto: true }) }).catch(() => {});
        clearTimeout(timer); closeModal(); toast(T('Saved'));
      };
    });
  });
  // Your browser (lib/userbrowser.js): the Comedy Harness Bridge extension, so the AI can use the user's own
  // signed-in browser (the user_browser tool; every call asks). Set up copies the extension and its helper into the
  // data folder and registers the helper with the browsers (the user's registry keys; no admin).
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('#s-ubrowser')) return;
    // The few clicks: "Set up in Chrome" sets the bridge up, copies the extension's folder and opens that browser on its
    // extensions page (lib/userbrowser.js findBrowsers, openExtensionsPage); the dialog turns green by itself when the
    // extension connects (the status every 2 seconds, only while this dialog is open).
    let browsers = null; let gen = 0;
    const show = async () => {
      const mine = ++gen;
      const [st, br] = await Promise.all([api('/api/userbrowser/status').catch(() => ({})), browsers || api('/api/userbrowser/browsers').catch(() => ({}))]);
      browsers = br;
      const found = br?.browsers || [];
      const needsRepair = !!st.manifest && !st.setup;
      const line = st.connected ? T('Connected: {0}', st.browsers.map((b) => `${b.browser}${b.version ? ` ${b.version}` : ''}`).join(', ')) : st.setup ? T('Set up, but no browser is connected yet.') : needsRepair ? T('The setup is out of date. Set up again to repair it.') : T('Not set up');
      const dir = `<div style="display:flex;align-items:center;gap:8px;margin:2px 0"><code class="notranslate" style="word-break:break-all;flex:1">${esc(st.extensionDir || '')}</code><button class="btn small" data-x="copy">${esc(T('Copy'))}</button></div>`;
      const steps = st.connected || !st.node ? '' : `<p style="margin:12px 0 4px"><b>${esc(T('Set it up in a few clicks'))}</b></p>
        <ol style="font-size:13px;line-height:1.7;margin:0 0 0 18px;padding:0">
          <li>${found.length ? found.map((b) => `<button class="btn small${found.length === 1 ? ' primary' : ''}" data-open="${esc(b.name)}">${esc(T('Set Up in {0}', b.name))}</button>`).join(' ') : `<button class="btn small primary" data-x="setup">${esc(st.setup ? T('Set Up Again') : T('Set Up'))}</button>`}
            <div class="help">${esc(found.length ? T('It sets the bridge up, copies the folder below and opens that browser’s extensions page.') : T('Open the browser’s extensions page (chrome://extensions, edge://extensions) and turn on Developer mode.'))}</div></li>
          ${found.length ? `<li>${esc(T('In that page, turn on Developer mode.'))}</li>` : ''}
          <li>${esc(T('Click “Load unpacked”, paste the folder (it is copied already) and choose it:'))} ${dir}</li></ol>
        <p class="muted" style="font-size:12px;margin:8px 0 0">${esc(T('This turns green by itself when the extension connects. If it doesn’t within a minute, restart the browser.'))}</p>`;
      openModal(`<h2 data-ub="1">${esc(T('Your Browser'))}</h2>
        <p class="sub">${esc(T('With the Comedy Harness Bridge extension the AI can use your own Chrome, Edge, Brave or Vivaldi, where you are signed in: read a tab, click, type, take a screenshot. You are asked before every action, and it never types passwords. You can pause it any time from the extension’s button.'))}</p>
        <p style="margin:8px 0"><span class="dot ${st.connected ? 'ok' : ''}"></span> ${esc(line)}</p>
        ${steps}
        ${st.node ? '' : `<p class="muted" style="font-size:12px">${esc(T('The bridge needs Node.js on this PC (nodejs.org) to run its small helper.'))}</p>`}
        <div class="modal-actions"><button class="btn" data-x="close">Close</button>${st.setup ? `<button class="btn" data-x="remove">${esc(T('Remove'))}</button><button class="btn" data-x="folder">${esc(T('Show Folder'))}</button>` : ''}${st.node && st.setup ? `<button class="btn" data-x="setup">${esc(T('Set Up Again'))}</button>` : ''}</div>`, (el) => {
        el.querySelector('[data-x=close]').onclick = closeModal;
        const on = (k, fn) => { el.querySelectorAll(`[data-x=${k}]`).forEach((b) => { b.onclick = fn; }); };
        const copyDir = () => navigator.clipboard.writeText(st.extensionDir || '').then(() => true, () => false);
        const setUp = async (again) => {
          if (st.setup && !again) return true;
          if (!st.setup && !(await confirmDialog(T('Set up the browser bridge?'), T('This copies the extension and a small helper into Comedy Harness’s data folder and registers the helper with the browsers on this PC that can use it (Chrome, Edge, Brave, Chromium, Vivaldi), in your own user settings; no admin.'), T('Set Up')))) { show(); return false; }
          const r = await api('/api/userbrowser/setup', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
          if (r.error) { toast(r.error, true); show(); return false; }
          state.settings.userBrowser = true;
          return true;
        };
        on('copy', async () => { if (await copyDir()) toast(T('Copied the folder')); });
        on('folder', () => api('/api/fs/reveal', { method: 'POST', body: JSON.stringify({ path: st.extensionDir }) }).catch(() => {}));
        on('setup', async () => {
          if (!(await setUp(true))) return;
          toast(T('Set up. Now load the extension in your browser.'));
          show();
        });
        el.querySelectorAll('[data-open]').forEach((b) => { b.onclick = async () => {
          const copied = copyDir(); // (while the click still counts as one)
          if (!(await setUp(false))) return;
          const r = await api('/api/userbrowser/open', { method: 'POST', body: JSON.stringify({ browser: b.dataset.open }) }).catch((err) => ({ error: err.message }));
          if (r.error) toast(r.error, true);
          else toast(T((await copied) ? 'Opened {0}. The folder is copied: turn on Developer mode there, then Load unpacked.' : 'Opened {0}. Turn on Developer mode there, then Load unpacked.', b.dataset.open));
          show();
        }; });
        on('remove', async () => {
          if (!(await confirmDialog(T('Remove the browser bridge?'), T('The AI can no longer use your browser. Remove the extension in the browser too.'), T('Remove')))) { show(); return; }
          await api('/api/userbrowser/remove', { method: 'POST', body: '{}' }).catch(() => {});
          state.settings.userBrowser = false;
          show();
        });
        if (!st.connected && st.setup) {
          const watch = async () => {
            await new Promise((r) => setTimeout(r, 2000));
            if (mine !== gen || !el.isConnected || $('#modal h2')?.dataset.ub !== '1') return;
            const now = await api('/api/userbrowser/status').catch(() => null);
            if (mine !== gen) return;
            if (now?.connected) { toast(T('The browser is connected.')); show(); } else watch();
          };
          watch();
        }
      });
    };
    show();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#toggle-archived')) return;
    state.showArchived = !state.showArchived; renderSidebar();
  });
  document.addEventListener('click', (e) => { if (e.target.closest?.('#open-trash')) openTrash(trashCtx()); });
  countTrash();
  // A support bundle (server.js supportBundle): saved in the data folder and shown in Explorer; nothing is sent.
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('#s-support')) return;
    const r = await api('/api/support/bundle', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
    if (r.error) { toast(r.error, true); return; }
    toast(T('Support bundle saved: {0}', r.file));
  });
  $('#toggle-panel').onclick = () => {
    $('#side-panel').classList.toggle('hidden');
    state.auxPinned = !$('#side-panel').classList.contains('hidden');
    $('#toggle-panel').classList.toggle('on', !$('#side-panel').classList.contains('hidden'));
    if (!$('#side-panel').classList.contains('hidden')) renderAuxPane();
  };
  $('#close-panel').onclick = () => {
    state.auxPinned = false;
    $('#side-panel').classList.add('hidden');
    $('#toggle-panel').classList.remove('on');
  };
  $('#aux-tabs').onclick = async (e) => {
    const b = e.target.closest('[data-aux]'); if (!b) return;
    state.auxTab = b.dataset.aux; state.auxPinned = true;
    $('#side-panel').classList.remove('hidden');
    if (state.auxTab === 'tasks') state.tasks = (await api('/api/tasks').catch(() => ({ tasks: [] }))).tasks || [];
    if (state.auxTab === 'files') state.gitStatus = state.current?.noFolder ? null : await api(`/api/git-status?workspace=${encodeURIComponent(state.current?.workspace || '')}`).catch(() => null);
    if (state.auxTab === 'files') state.helperBranches = state.gitStatus?.isRepo ? await api(`/api/worktrees?workspace=${encodeURIComponent(state.current?.workspace || '')}`).catch(() => null) : null;
    if (state.auxTab === 'browser') await refreshBrowser();
    renderAuxPane();
  };
  $('#chat-title').onclick = () => state.current && (state.current.messages.length ? renameSession(state.current.id) : null);
  $('#starters').onclick = (e) => { const b = e.target.closest('.starter'); if (b) { const inp = $('#input'); inp.value = b.dataset.prompt; autosize(); inp.focus(); } };

  $('#model-btn').onclick = () => {
    const menu = $('#model-menu');
    renderModelMenu(); menu.classList.toggle('hidden');
    if (!menu.classList.contains('hidden')) { placeModelMenu(); Promise.all([loadModels(), refreshModelLists()]).then(() => { if (!menu.classList.contains('hidden')) { renderModelMenu(); placeModelMenu(); } }); }
  };
  window.addEventListener('resize', () => { if (!$('#model-menu').classList.contains('hidden')) placeModelMenu(); });
  $('#model-menu').onclick = (e) => {
    const s = state.current;
    const eff = e.target.closest('[data-effort]');
    if (eff && s) { s.think = eff.dataset.effort; touch(s, false, true); renderModelMenu(); renderModelButton(); return; }
    if (e.target.id === 'web-switch') {
      putSettings({ webSearch: e.target.checked }).then(() => toast(e.target.checked ? 'Web search on' : 'Web search off'));
      return;
    }
    if (e.target.id === 'mm-filter') return;
    const pin = e.target.closest('[data-pin-model]'); if (pin) { e.stopPropagation(); pinModel(pin.dataset.pinModel); return; }
    const gone = e.target.closest('[data-recent-x], [data-recent-clear]'); if (gone) { e.stopPropagation(); forgetRecent(gone.dataset.recentX || ''); return; }
    const it = e.target.closest('.m-item'); if (!it) return;
    $('#model-menu').classList.add('hidden');
    if (it.dataset.key) selectModel(it.dataset.key);
    if (it.dataset.action === 'settings' || it.dataset.action === 'keys') openSettings('models');
    if (it.dataset.action === 'models') openModels();
    if (it.dataset.action === 'engines') openLocalEnginesModal(modelSourcesCtx());
  };
  $('#model-menu').oninput = (e) => { if (e.target.id === 'mm-filter') filterModelMenu(e.target.value); };
  $('#model-menu').onkeydown = (e) => {
    if (e.target.id !== 'mm-filter' || e.key !== 'Enter') return;
    const first = $$('.mm-list .m-item[data-key]:not(.hidden)', $('#model-menu'))[0];
    if (first) { $('#model-menu').classList.add('hidden'); selectModel(first.dataset.key); }
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.model-picker, #pop')) $('#model-menu').classList.add('hidden'); // (#pop: a model's right-click menu)
    if (!e.target.closest('#pop') && !e.target.closest('[data-pop]')) closePop();
  });
  // sidebar
  $('#pinned-list').onclick = handleSessionListClick;
  $('#archive-slot').onclick = handleSessionListClick;
  $('#session-list').onclick = handleSessionListClick;
  $('#project-tree').onclick = (e) => {
    const pactBtn = e.target.closest('[data-pact]');
    const projEl = e.target.closest('.proj-item');
    if (!projEl) return;
    const pid = projEl.dataset.proj;
    const proj = state.projects.find((x) => x.id === pid);
    if (pactBtn && proj) {
      e.stopPropagation();
      if (pactBtn.dataset.pact === 'new') newChat({ workspace: proj.path, checkoutMode: proj.checkoutMode || 'local' });
      if (pactBtn.dataset.pact === 'settings') openProjectSettings(pid);
      if (pactBtn.dataset.pact === 'remove') removeProject(pid);
      return;
    }
    const delBtn = e.target.closest('[data-chat-del]');
    if (delBtn) { deleteSession(delBtn.closest('[data-open-id]').dataset.openId); return; }
    const openChatBtn = e.target.closest('[data-open-id]');
    if (openChatBtn) { openSession(openChatBtn.dataset.openId); return; }
    if (e.target.closest('.proj-head') && proj) {
      if (state.expandedProjects.has(pid)) state.expandedProjects.delete(pid);
      else state.expandedProjects.add(pid);
      state.activeProjectId = pid;
      if (state.current && !state.current.messages.length && chatProject(state.current)?.id !== proj.id) {
        state.current.workspace = proj.path; delete state.current.noProject; delete state.current.noFolder;
        state.current.checkoutMode = proj.checkoutMode || 'local';
        renderHeader();
      }
      renderProjects();
    }
  };
  // Drag and drop: drag a project to reorder the list; drag a conversation onto a project to move it in,
  // or onto the Conversations list to take it out of its project.
  let dragged = null; // { kind: 'proj' | 'chat', id, el }
  const tree = $('#project-tree'); const convList = $('#session-list');
  const clearDropMarks = () => $$('.drop-before, .drop-after, .drop-into', $('#sidebar') || document).forEach((n) => n.classList.remove('drop-before', 'drop-after', 'drop-into'));
  document.addEventListener('dragstart', (e) => {
    const head = e.target.closest?.('.proj-head');
    const chat = e.target.closest?.('.session-item[data-id], .proj-chat[data-open-id]');
    if (head) dragged = { kind: 'proj', id: head.parentElement.dataset.proj, el: head.parentElement };
    else if (chat) dragged = { kind: 'chat', id: chat.dataset.id || chat.dataset.openId, el: chat };
    else return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-comedy-item', dragged.id); // a private type, so it can't be dropped as text
    dragged.el.classList.add('dragging');
    // On the dragged row itself: if the sidebar redraws mid-drag, the row is detached and the event never reaches document.
    dragged.el.addEventListener('dragend', endDrag, { once: true });
  });
  function endDrag() { dragged?.el.classList.remove('dragging'); dragged = null; clearDropMarks(); convList.classList.remove('drop-into'); }
  document.addEventListener('dragend', endDrag);
  tree.addEventListener('dragover', (e) => {
    if (!dragged) return;
    const item = e.target.closest('.proj-item');
    clearDropMarks();
    if (!item || (dragged.kind === 'proj' && item.dataset.proj === dragged.id)) return;
    if (dragged.kind === 'chat' && chatProject(chatOf(dragged.id))?.id === item.dataset.proj) return; // already in there
    if (dragged.kind === 'proj') {
      const r = item.querySelector('.proj-head').getBoundingClientRect();
      item.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
    } else item.classList.add('drop-into');
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
  });
  tree.addEventListener('dragleave', (e) => { if (!tree.contains(e.relatedTarget)) clearDropMarks(); });
  tree.addEventListener('drop', (e) => {
    const item = e.target.closest('.proj-item');
    if (!dragged || !item) return;
    e.preventDefault();
    const { kind, id } = dragged; const target = item.dataset.proj;
    const before = item.classList.contains('drop-before');
    clearDropMarks();
    if (kind === 'chat') { moveChatToProject(id, target); return; }
    if (before) { reorderProject(id, target); return; }
    const rest = state.projects.filter((x) => x.id !== id);
    reorderProject(id, rest[rest.findIndex((x) => x.id === target) + 1]?.id ?? null);
  });
  convList.addEventListener('dragover', (e) => {
    if (dragged?.kind !== 'chat' || !chatProject(chatOf(dragged.id))) return;
    convList.classList.add('drop-into');
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
  });
  convList.addEventListener('dragleave', (e) => { if (!convList.contains(e.relatedTarget)) convList.classList.remove('drop-into'); });
  convList.addEventListener('drop', (e) => {
    if (dragged?.kind !== 'chat') return;
    e.preventDefault(); convList.classList.remove('drop-into');
    moveChatOutOfProjects(dragged.id);
  });
  let searchTimer;
  $('#search').oninput = (e) => {
    clearTimeout(searchTimer);
    const q = e.target.value.trim();
    searchTimer = setTimeout(() => runSearch(q), 200);
  };

  // composer
  const input = $('#input');
  input.oninput = () => { if (ghost) clearGhost(); autosize(); showSlash(); keepDraft(); if (input.value.trim()) preloadModel(); }; // the model loads while you type
  window.addEventListener('focus', () => preloadModel()); // back to the app after a while: load the model again if Ollama let it go
  input.addEventListener('scroll', () => { const mr = $('#input-mirror'); if (mr) mr.scrollTop = input.scrollTop; });
  // Any code that sets the text (starters, Edit, Esc, mentions…) also resizes the box and recolors links.
  const valueProp = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(input, 'value', { configurable: true, get() { return valueProp.get.call(this); }, set(v) { valueProp.set.call(this, v); queueMicrotask(autosize); } });
  new ResizeObserver(() => renderInputMirror()).observe(input);
  input.onkeydown = (e) => {
    const menu = $('#slash-menu');
    const open = !menu.classList.contains('hidden');
    const items = open ? $$('.m-item', menu) : [];
    const i = Math.max(items.findIndex((x) => x.classList.contains('sel')), 0);
    if (open && items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      items[i].classList.remove('sel');
      const n = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      n.classList.add('sel'); n.scrollIntoView({ block: 'nearest' });
      return;
    }
    // ↑ in an empty box takes the last queued message back to change it (or to drop it: clear the box). With nothing
    // queued it brings back what you sent last (walkSent).
    if (!open && e.key === 'ArrowUp' && !input.value && state.current) {
      const q = state.queued?.get(state.current.id);
      if (q?.length) { e.preventDefault(); input.value = q.pop(); if (!q.length) state.queued.delete(state.current.id); updateComposer(); queueChanged(state.current.id); return; }
      if (goingIn(state.current).length) { e.preventDefault(); sentAction('edit', goingIn(state.current).length - 1); return; }
    }
    if (!open && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing && walkSent(input, e.key === 'ArrowUp' ? 1 : -1)) { e.preventDefault(); return; }
    if (open && items.length && e.key === 'Tab') { e.preventDefault(); if (stillFits(items[i])) pickMenuItem(items[i], 'tab'); return; }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && ghost?.text && !input.value && state.current?.id === ghost.id) {
      e.preventDefault();
      const text = ghost.text; clearGhost();
      input.value = text; updateComposer(); keepDraft();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.isComposing && state.current && isRunning(state.current.id)) { e.preventDefault(); hideSlash(); send({ steer: true }); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (open && items.length && stillFits(items[i])) { pickMenuItem(items[i], 'enter'); return; }
      if (open) hideSlash();
      send({ queue: true });
    }
  };
  $('#slash-menu').onclick = (e) => {
    const it = e.target.closest('.m-item');
    if (it) pickMenuItem(it, 'click');
  };
  $('#send-btn').onclick = () => send();
  // The + button opens a small menu: "Add Files or Photos" (the file picker) and "Add Folder".
  const attachMenu = $('#attach-menu');
  const closeAttachMenu = () => { attachMenu.classList.add('hidden'); $('#attach-btn').setAttribute('aria-expanded', 'false'); };
  $('#attach-btn').onclick = () => {
    const open = attachMenu.classList.toggle('hidden') === false;
    $('#attach-btn').setAttribute('aria-expanded', String(open));
    if (open) attachMenu.querySelector('.m-item')?.focus();
  };
  attachMenu.onclick = (e) => {
    const it = e.target.closest('[data-attach]'); if (!it) return;
    closeAttachMenu();
    if (it.dataset.attach === 'ratio') { openRatioMenu($('#attach-btn')); return; }
    if (it.dataset.attach === 'files') $('#file-input').click(); else addFolder();
  };
  $('#ratio-chip').onclick = () => openRatioMenu($('#ratio-chip'));
  attachMenu.onkeydown = (e) => {
    const items = $$('.m-item', attachMenu); const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); closeAttachMenu(); $('#attach-btn').focus(); }
  };
  document.addEventListener('click', (e) => { if (!e.target.closest('.attach-picker')) closeAttachMenu(); });
  $('#file-input').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
  $('#attachments').onclick = (e) => {
    // Built-in vision on or off: for this picture, and remembered for the rest of the chat.
    const yes = e.target.closest('[data-vision]')?.dataset.vision; const no = e.target.closest('[data-vision-off]')?.dataset.visionOff;
    if (yes || no) {
      const a = state.attachments.find((x) => x.id === (yes || no)); if (a) a.vision = !!yes;
      if (state.current) { state.current.builtinVision = !!yes; touch(state.current, false, true); }
      renderAttachments(); keepDraft(); return;
    }
    // A picture in the box: see it whole and mark it up (annotate.js); Save puts the marked-up picture in its place.
    const pic = e.target.closest('.attach-chip img');
    if (pic) {
      const a = state.attachments.find((x) => x.id === pic.closest('.attach-chip')?.dataset.id);
      if (a?.kind === 'image' && !a.loading) {
        const boxed = state.attachments.filter((x) => x.kind === 'image' && !x.loading);
        const list = boxed.map((x) => ({ src: `data:${x.mime};base64,${x.data}`, name: x.name, mime: x.mime, editable: true, onSave: ({ data, mime }) => {
          Object.assign(x, { data, mime, edited: true }); delete x.sight; delete x.sightCompanion; delete x.sightSummary; // built-in vision looks again at the new picture
          renderAttachments(); keepDraft(); toast('Saved your marks on the picture');
        } }));
        openImageViewer({ ...list[boxed.indexOf(a)], list, at: boxed.indexOf(a) });
      }
      return;
    }
    const id = e.target.closest('[data-remove]')?.dataset.remove; if (!id) return;
    const i = state.attachments.findIndex((a) => a.id === id);
    if (i >= 0) state.attachments.splice(i, 1); // in place: the chat's draft holds this same list
    renderAttachments(); keepDraft();
  };
  $('#quotes').onclick = (e) => {
    const x = e.target.closest('[data-quote-x]'); if (!x) return;
    state.quotes = (state.quotes || []).filter((_, i) => i !== +x.dataset.quoteX);
    renderQuotes(); keepDraft(); input.focus();
  };
  $('#queue-list').onclick = (e) => {
    const b = e.target.closest('[data-q-act]'); if (!b) return;
    const row = b.closest('[data-q]');
    if ('qSent' in row.dataset) sentAction(b.dataset.qAct, +row.dataset.q); else queueAction(b.dataset.qAct, +row.dataset.q);
  };
  $('#messages').addEventListener('scroll', hideSelQuote, { passive: true });
  input.addEventListener('paste', (e) => {
    if (e.clipboardData?.files?.length) { e.preventDefault(); takeFiles(e.clipboardData); }
  });

  // drag & drop anywhere
  let dragDepth = 0;
  const main = $('#main');
  main.addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; $('#drop-overlay').classList.remove('hidden'); } });
  main.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop-overlay').classList.add('hidden'); } });
  main.addEventListener('dragover', (e) => e.preventDefault());
  main.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('#drop-overlay').classList.add('hidden'); takeFiles(e.dataTransfer); });

  // message actions
  $('#messages').onclick = async (e) => {
    if (await studioClick(e)) return;
    const s = state.current;
    if (planClick(e, s)) return;
    if (e.target.closest('[data-art-pane]') && s) { state.auxTab = 'artifacts'; $('#side-panel').classList.remove('hidden'); renderAuxPane(); return; }
    const pnSend = e.target.closest('[data-plan-notes]');
    if (pnSend && s) {
      const notes = s.planNotes?.[pnSend.dataset.planNotes] || [];
      if (notes.length) { input.value = planNotesMessage(notes); delete s.planNotes[pnSend.dataset.planNotes]; send(); }
      return;
    }
    const starter = e.target.closest('.starter');
    if (starter) { input.value = starter.dataset.prompt; autosize(); input.focus(); return; }
    const copyCode = e.target.closest('.copy-code');
    if (copyCode) {
      if (await copyPlain(copyCode.closest('.code-wrap').querySelector('code').textContent)) { copyCode.textContent = T('Copied!'); setTimeout(() => { copyCode.textContent = T('Copy'); }, 1200); }
      else toast(T('Couldn’t copy'), true);
      return;
    }
    const run = s && state.running.get(s.id);
    const fk = e.target.closest('[data-fork]');
    if (fk && fk.dataset.fork && (state.loaded.has(fk.dataset.fork) || state.sessions.some((x) => x.id === fk.dataset.fork))) { openSession(fk.dataset.fork); return; }
    const approve = e.target.closest('[data-approve]');
    if (approve && run) { const tcId = approve.closest('[data-tc]').dataset.tc; run.pending.get(tcId)?.(approve.dataset.approve); return; }
    if (askCardClick(e, s, run)) return; // ask_user's list card (askCard)
    const ans = e.target.closest('[data-answer]');
    if (ans && run) { run.pending.get(ans.closest('[data-tc]').dataset.tc)?.(ans.dataset.answer); return; }
    if (e.target.closest('[data-answer-input]') && run) { const card = e.target.closest('[data-tc]'); const v = $('.ask-input', card).value.trim(); if (v) run.pending.get(card.dataset.tc)?.(v); return; }
    const planOk = e.target.closest('[data-plan-approve]');
    if (planOk) {
      s.planApproved = [...(s.planApproved || []), planOk.dataset.planApprove];
      s.mode = 'agent'; renderHeader();
      input.value = 'The plan is approved. Go ahead and implement it, step by step.';
      send(); return;
    }
    if (e.target.closest('[data-plan-revise]')) { input.value = 'Please revise the plan: '; input.focus(); autosize(); return; }
    const bn = e.target.closest('[data-branch]');
    if (bn) { switchBranch(s, bn.dataset.branch, Number(bn.dataset.to)); return; }
    const qg = e.target.closest('[data-quote-go]');
    if (qg) { const [mid, qi] = qg.dataset.quoteGo.split('|'); goToQuote(mid, +qi); return; }
    const lb = e.target.closest('[data-lookback]');
    if (lb && s) { // the picture view_chat_image looked at again, opened whole
      const img = lb.querySelector('img'); const src = img?.getAttribute('src');
      if (src) openImageViewer({ src, name: lb.textContent.trim() });
      return;
    }
    const traceDo = e.target.closest('[data-trace-do]')?.dataset.traceDo; // Copy and Save on a reasoning trace
    if (traceDo) {
      const tm = s.messages.find((x) => `m-${x.id}` === e.target.closest('.msg')?.id); if (!tm) return;
      const { task, events } = turnTrace(s, tm);
      if (traceDo === 'copy') { if (await copyPlain(renderTrace(events, {}))) toast(T('Copied')); else toast(T('Couldn’t copy'), true); }
      else download(new Blob([traceJsonl(task, events, { chat: s.id, model: tm.model || null, ...traceSummary(events) })], { type: 'application/x-ndjson' }), `trace-${new Date(tm.ts || Date.now()).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.jsonl`);
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const id = e.target.closest('.msg').id.slice(2);
    const m = s.messages.find((x) => x.id === id);
    if (act === 'copy') { if (await copyPlain(m.role === 'assistant' ? plainReply(m) : m.content || '')) toast(T('Copied')); else toast(T('Couldn’t copy'), true); }
    if (act === 'quote' && m) { const t = messageQuoteText(m); if (t) addQuote({ text: cleanQuote(t, 4000), msg: m.id, role: m.role === 'user' ? 'user' : 'assistant', whole: true }); return; }
    if (act === 'regen-with' && m) { retryWithMenu(e.target.closest('[data-act]'), s, m); return; }
    if (act === 'fork' && m) { forkChat(s, m.id); return; }
    if (act === 'trace' && m) { if (!traceOpen.delete(m.id)) traceOpen.add(m.id); updateMessageEl(s, m); return; }
    if (act === 'saveas') {
      openModal(`<h2>${esc(T('Save This Reply As'))}</h2><div class="aux-actions" style="margin-top:10px"><button class="btn" data-k="docx">${esc(T('Word Document'))}</button><button class="btn" data-k="pdf">PDF</button><button class="btn" data-k="md">Markdown</button></div><div class="modal-actions"><button class="btn" data-x="close">Cancel</button></div>`, (el) => {
        el.querySelector('[data-x=close]').onclick = closeModal;
        el.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => { closeModal(); saveReplyAs(m, b.dataset.k); });
      });
    }
    // Editing an old message: your unsent draft waits until the edit is sent or cancelled.
    if (act === 'edit') editMessage(s, m);
    if (act === 'regen') retryAnswer(s);
  };
  $('#messages').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('ask-input')) e.target.closest('[data-tc]').querySelector('[data-answer-input], [data-ask-send], [data-ask-next], [data-ask-all]')?.click();
  });
  // A card of several questions keeps what you type into each one while the chat redraws.
  $('#messages').addEventListener('input', (e) => {
    const card = e.target.closest?.('.ask-card.many[data-tc]'); if (!card || !e.target.classList.contains('ask-input')) return;
    const st = askMany.get(card.dataset.tc); if (st) st.typed[st.at] = e.target.value;
  });

  // Dropdowns are customizable selects (style.css), so their open list lives in the page. As with the native
  // list, Escape or a click outside only closes the list, not the modal or whatever is under the pointer.
  const openSelect = () => { try { return document.querySelector('select:open'); } catch { return null; } };
  let eatClick = false;
  document.addEventListener('pointerdown', (e) => { eatClick = !!openSelect() && !e.target.closest?.('select'); }, true);
  document.addEventListener('click', (e) => { if (eatClick) { eatClick = false; e.preventDefault(); e.stopPropagation(); } }, true);

  // shortcuts: yours (Settings → General → Keyboard Shortcuts), or the defaults
  document.addEventListener('keydown', (e) => {
    const action = keyAction(e);
    if (action && KEY_ACTIONS[action] && !(action === 'findInPage' && !window.comedyFind) && !(e.target.closest?.('#keys-modal'))) { e.preventDefault(); KEY_ACTIONS[action].run(); return; }
    if (!action && e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f' && keysNow().findInPage === 'ctrl+f' && !(e.target.closest?.('#keys-modal'))) { e.preventDefault(); openFind(); return; }
    if (e.key === 'Escape') {
      if (openSelect()) return;
      if ($('#setup-overlay')) { $('#setup-overlay iframe')?.contentWindow?.postMessage({ type: 'ch-setup-esc' }, location.origin); return; }
      if ($('#find-bar')) { $('#find-bar [data-find=close]')?.click(); return; }
      if (!$('#modal-backdrop').classList.contains('hidden')) { $('#modal-backdrop').click(); return; }
      if (!$('#model-menu').classList.contains('hidden')) { $('#model-menu').classList.add('hidden'); $('#model-btn').focus(); return; }
      if (!$('#attach-menu').classList.contains('hidden')) { $('#attach-menu').classList.add('hidden'); $('#attach-btn').focus(); return; }
      if (!$('#slash-menu').classList.contains('hidden')) { hideSlash(); return; }
      if (state.editing) { state.editing = null; restoreDraft(state.current); updateComposer(); return; }
      if (state.current && isRunning(state.current.id)) stopRun(state.current.id);
    }
  });
  // Coming back to the window: pick up chats made meanwhile (for example in the terminal CLI).
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderHeader(); refreshSessions().catch(() => {}); } });
  window.addEventListener('focus', () => refreshSessions().catch(() => {}));
  window.addEventListener('beforeunload', (e) => { if (state.running.size) { e.preventDefault(); e.returnValue = ''; } });
}

init().catch((e) => { document.body.innerHTML = `<pre style="padding:20px">Comedy Harness failed to start:\n${esc(e.stack || e.message)}\n\nClose it and open it again. In a browser, start it with “comedy serve” first.</pre>`; });
