// Comedy Harness: the page.
import { PROVIDERS, PROVIDER_MAP, providerDisplayName } from '/providers.js';
import { turnLog, turnReportFacts, turnNotesHint, turnRecallLatest, turnRecall, turnPastTasks, turnEvidence, searchedThisTurn, turnSearchEmpty, turnSearchResults, turnLinkPages } from '/ui/turnlog.js'; // what this turn did, read from the chat
import { runtimeBegin, runtimeBeat, runtimeEnd, runtimeStop, inboxAdd, inboxTake, runIdFor, replayStream, reloadedChat } from '/ui/turnhost.js';
import { openLocalEnginesModal, openProviderSignInModal, openPricesModal, openProviderCheckModal } from '/modelsources.js';
import { openStorageModal, openWebhooksModal, openTrustModal } from '/settingsmore.js';
import { parseShellEscape } from '/shellescape.js';
import { EMOJI } from '/emoji.js';
import { readBench } from '/benchtool.js';
import { plainReplies } from '/emptyreport.js';
import { MAKE_TOOL, OWN, OWN_RULE, OWN_RULE_LEAN, OWN_RULE_PHONE, changesTools, isOwn, ownDetail, ownFor, ownName } from '/owntools.js';
import { searchList, searchesText } from '/searchwords.js';
import { hideFaces, showFaces } from '/faces.js';
import { fileTitle } from '/filename.js';
import { osWords, joinIn, envLine as formatEnvLine } from '/os.js';
import { MAC, mainKey, heldKeys, keyName, keyCaps } from '/keys.js';
import { topLayer, initByKeys, sayAloud, cursorLater } from '/bykeys.js';
import { chatOnPhone, onPhone, openOutside, phoneOwnMenu, phonePrompts, phoneSettings, phoneTools, phoneAbout, phoneStarters, setUpPhone, appName, phonePrompt, PHONE_ABILITIES, PHONE_NOTE, PHONE_TABS, PHONE_WEB } from '/phone.js';
import { getNewVersion, phoneFileButtons, phoneNotify, setUpPhoneWays, shareText } from '/phoneways.js';
import { phoneRule, phoneSaid } from '/phonetools.js';
import { createPcPane } from '/pcpane.js';
import { ctxText } from '/ctxtext.js';
import { findJokeTags, TONE_GUIDE, toneNote as sharedToneNote, stripToneTags as sharedStripToneTags } from '/tonetag.js';
import { HEAVY_TURN, needsDate, dateNote, momentFor } from '/datenote.js';
import { CHAT_MODE_BASE, CHAT_MODE_DESKTOP, CHAT_MODE_MEDIA } from '/toolparity.js';
import { FILE_TOOL_NAMES } from '/filetools.js';
import { CORE, REMEMBER_PARAMS } from '/coretools.js';
import { OLD_TOOLS, heldBack } from '/toolchoice.js';
import { foundText, searchTools } from '/findtool.js';
import { AUTOMATION_READS, howOften, manageAutomations, scheduleOf } from '/automationtool.js';
import { computerPreview, callDetail, fileToolDoing, onFile, shownCommand, toolDoing, toolIcon, wantsTo } from '/toolwords.js';
import { askSecretCard } from '/secretcard.js';
import { skillAbout } from '/toolabout.js';
import { titleFromMessages, firstAsked, isUnnamed, ownText, NEW_CHAT } from '/chattitle.js';
import { fold } from '/chatsearch.js';
import { readSettings, findSettings } from '/settingsfind.js';
import { modelSelect, modelList, mountModelLists } from '/modelpick.js';
import { MEMORY_TOOLS, createMemoryTurn } from '/memoryturn.js';
import { pastTasksNote, pastTasksWanted, ranBefore, wantsPastTasks } from '/pasttasks.js'; // what ran before (read_tasks)
import { changesProjectMemory } from '/memorykinds.js';
import { createMemoryWindow } from '/memorywindow.js';
import { byDate } from '/chatgroups.js';
import { moreList, earlierList, nameList } from '/morelist.js';
import { openTrash, trashCall } from '/trashview.js';
import { plainJoke } from '/plugins/jokes.js';
import { toolListing, listAsked, moreLike } from '/toollist.js';
import { COMMAND_GROUPS, findCommand, groupCommands, searchCommands, didYouMean, commandOf } from '/commands.js';
import { mentionAt, mentionText, putMention, chatText } from '/mentions.js';
import { deliverablesOf, deliverablesHtml, mountNetChanges, mountScratch, openBranchDiff, mergeBranch } from '/filesmore.js';
import { usageCostUsd, spendStatus, spendLine } from '/spendcap.js';
import { bootPart, bootGone } from '/boot.js';
import { branchOf, refreshBranch, forgetBranch, chipTitle } from '/branchchip.js';
import { mountSleepBar, wake } from '/sleepbar.js';
import { isCiWait } from '/ciresult.js';
import { traceSummary, renderTrace, traceJsonl } from '/react.js';
import { searchRule } from '/searchengines.js';
import { joinReads } from '/thoughtline.js';
import { fromTree } from '/sessiontree.js';
import { REMEMBER_TOOL_DESCRIPTION } from '/memory.js';
import { hasPersonal, keepToStyle, nicknameOf, personalizationNote, personalizationPrompt, whoRule, promptStyle } from '/personalization.js';
import { createPersonalizationWindow } from '/personalizationwindow.js';
import { createEverythingWindow } from '/everythingwindow.js';
import '/suretoggle.js'; // asks before a toggle or a checkbox changes
import { STUDIO_TOOLS, STUDIO_READ, STUDIO_MAKE, studioToolDefs, STUDIO_PROMPT, STUDIO_MAKE_PROMPT, STUDIO_RESULT_RULE, NO_FILES_RULE, coinIntent, diceIntent, paletteIntent, readTextIntent, officeIntent, reviseIntent, specPrompt, extractJson, VISION_TOOLS, studioCard, STUDIO_WORKING, DICE_TYPES, CANCEL, diceAnswer, officeTopic, OFFICE_NAME, OFFICE_ASK, studioToolCard, docLanguage, askedLanguage, langName as docLangName, HARNESS_ACTIONS, HARNESS_RULE_LEAN } from '/studio.js';
import { isStaticServer, previewNote, previewRule, previewForFileUrl } from '/preview.js';
import { asksAbout, abilityNote } from '/abilities.js';
import { langInfo, sortedLangs, setLanguage, availablePacks, aiLanguageLine, lang as uiLang, t as T, tl as Tl, tr as trUi, tIn, num, dec, byteUnit, inBrackets, many, spanText, dateLocale, useMacKeys, htmlLang } from '/i18n.js';
import { openImageViewer, viewerActs } from '/annotate.js';
import { copyPicture, savePicture, lightPicture } from '/picacts.js';
import { saveFile } from '/savefile.js';
import { markdownMark } from '/chatfile.js';
import { createNotices, recentHtml } from '/notices.js';
import { MAX_TEXT, cutText } from '/cuttext.js';
import { UI_RULE, UI_RULE_LEAN, UI_NOTE, asksForUi, withoutUi } from '/genui.js'; // interactive replies: ```ui blocks
import { setupUiView, withMessage, paintCarousels, learnPictures, learnFromChat, pictureInfo, pictureSheet } from '/genuiview.js';
import { FIND_IMAGES_TOOL, FIND_IMAGES_DESCRIPTION, FIND_IMAGES_PARAMS, PICTURES_RULE, PICTURES_RULE_LEAN, WITH_PICTURES_NOTE, picturesForEach, wantsPictures, plainPictures, picturesNote } from '/webpics.js';
import { NOTE_TOOLS, NOTE_READ, NOTE_WRITE, NOTE_TOOL_DEFS, NOTE_CHANGE, NOTE_EDIT_GUIDE, NOTE_GUIDE, noteIntent, noteTopic, messagePath, notePrompt, appendPrompt, noteReply, NOTE_WORKING, NOTE_ASK, EXISTS_CHOICES, existsChoice, asksForNote, vaultLabels } from '/notes.js';
import { solveAll, readAsNote, CALC_RULE, CALC_RULE_LEAN } from '/calc.js';
import { showCalc } from '/calclang.js';
import { fixNames, NAMES_RULE, SEARCH_RULE, RECALL_RULE, SEARCH_CHATS_DESCRIPTION, READ_CHAT_DESCRIPTION, needsFacts, FACTS_RULE, NO_RESULTS_RULE, HONESTY_RULE, UNDERSTAND_RULE, FOCUS_RULE, SWITCH_RULE, SWITCH_RULE_LEAN, LANGUAGE_RULE, SHIP_RULE, SHIP_RULE_LEAN, SHIP_PLAN_RULE, SHIP_CHAT_RULE, BUILD_APP_RE, UI_REQUEST_RE } from '/textrules.js';
import { repairToolCall, TOOL_TRIGGERS, parseLooseJson, signature, wordsNeedTool, mcpWanted } from '/toolrepair.js';
import { keepModelViews } from '/modelview.js';
import { EDIT_RULE, TEST_RULE, EDIT_RULE_LEAN, TEST_RULE_LEAN, gitRule } from '/integrity.js';
import { LIVE_CHECK_RULE, LIVE_CHECK_RULE_LEAN } from '/steer.js';
import { outputLine, mapScratch, scratchDirOf, scratchRule } from '/scratchpad.js';
import { NOTES_RULE, NOTES_RULE_LEAN, READ_NOTES_DESCRIPTION, compactExtras } from '/chatnotes.js';
import { RATIOS, ratioInfo, parseRatio, chatShape, ratioPromptLine } from '/mediaratio.js';
import { hiddenRules, redoNote, weakModel, brainRule } from '/plugins/index.js';
import { visionRule, VISION_WORDS, VISION_PRECISION_WORDS, VISION_ASK, visionOn, shotVisionText, shotHead, shotComes, visionFocus } from '/plugins/vision.js';
import { videoFramesOn, frameTimes, sameFrame, FRAME_SIDE, FRAME_QUALITY, SIG_W, SIG_H, OLD_VIDEO_FRAMES, SHEET_GAP, frameTag, numberedFrames, framesForModel, VIDEO_FRAMES_RULE } from '/plugins/videoframes.js';
import { numberImages, pictureRefs, pictureRefsNote, IMAGE_TAGS_RULE } from '/plugins/imagetags.js';
import { colorPickIntent, colorPartAsk, colorPickRule, colorPickNote } from '/plugins/colorpick.js'; // the hidden colour picker
import { VIDEO_TOOLS, VIDEO_TOOL_DEFS, chatVideos, findVideo, momentOf, zoomPlan, boxText, scrubPlan, scrubGrid, scrubLabel, scrubTime, secs, goneText, NO_VIDEO, videoList, videoToolsRule, shotNoteFor, pictureNext, ZOOM_SIDE, DIFF_SIDE, SCRUB_TILE_SIDE } from '/plugins/videotools.js';
import { HEARING_RULE, LISTEN_TOOL_DEF, SOUND_QUESTION } from '/plugins/hearing.js';
import { hearFile, keepSound } from '/hearing/page.js';
import { intentText } from '/plugins/intents.js';
import { REPORT_RULE, REPORT_RULE_LEAN, BUGFIX_RULE, BUGFIX_RULE_LEAN, BUGFIX_RULE_PLAN, BUGFIX_RULE_CHAT, OPTIMIZE_RULE, OPTIMIZE_RULE_LEAN, COPY_RULE } from '/report.js';
import { LOOKUP_RULE, LOOKUP_RULE_LEAN, lookupNote, MCP_WORDS, mcpNote, mcpLine } from '/lookup.js';
import { compactTools, schemaProfile } from '/schema.js';
import { fitTools, sightOf } from '/pointing.js';
import { parseArgs, effortParams, stabilizePayload, AUDIO_EXT, audioMime, VIDEO_EXT, videoMime, videoFrameTimestamps, fitFrameSize, buildAttachmentParts } from '/wire.js';
import { isVirtualModel, virtualModelsFromSettings, routeTurn, createTurnRouter } from '/lib/router.js';
import { astIsDownload } from '/shellast.js';
import { approvalKey, DONTASK_DENIED, asksEachTime, oneCallOnly, planProblem } from '/approval.js';
import { initBrowserPane, renderBrowser, syncBrowserView, loadBrowserState, browserEngineOn, leaveBrowserPane, toAddress } from '/browserpane.js';
import { cantNote, onlySaidNote } from '/onlysaid.js';
import { guideNote } from '/ownask.js';
import { CALC_CODE, attachedFor } from '/codebox.js';
import { picturesFor } from '/drawnpictures.js';
import { keepOffice, officeFor, officeOf } from '/attachedoffice.js';
import { COUNT_AND_SORT, countAndSort } from '/exactly.js';
import { listAgents, stopAgent } from '/helpers.js';
import { passwordClick } from '/madepassword.js';
import { quickAsk, quickMath } from '/quickask.js';
import { createMods, chatView, callView } from '/mods.js';
import { ansiToHtml } from '/term.js';
import { createTasksPane } from '/taskspane.js'; // the background tasks of the Terms tab
import { renderGit, openGitHubModal } from '/gitpane.js';
import { createToolsWindow } from '/toolswindow.js';
import { projectPanelBox, renderProjectPanel, worktreeScripts } from '/projectpanel.js';
import { openEnvironmentsModal, openDoctorModal } from '/envpane.js';
import { NEEDS_INTERNET, WORKS_OFFLINE } from '/offline.js';
import { createPhoneOffline } from '/phoneoffline.js';
import { mountDownloads } from '/downloads.js';
import { waitForNet } from '/netretry.js';
// One turn loop for every surface (roadmap Step 19): the decisions the app and the CLI share.
import { WRITE_TOOLS, prepareTurn, findLinks, LINK_RE, pagesNote, needsWeb, searchFirstQuery, resultsText, searchNote, recallWanted, recallIsAnswer, recallYes, formatRecall, recallAnswer, recallNote } from '/turnloop.js';
import { appRequest as sharedAppRequest, shipRequest, withReport, runTurnLoop, tidyAnswer, BUSY_BUDGET_MS, factRedoNote } from '/turnloop.js';
import { reactTools, REACT_MORE, REACT_RULE, REACT_RULE_LEAN, reactSystem, reactMessages } from '/react.js'; // ReAct: the JSON protocol for models without native tools, and thinking out loud
import { steerNote, hasSteer, parseDelivery, joinsJob } from '/steering.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS, parseLoopInterval } from '/extra-tools.js';
import { testCounts } from '/checks.js';
import { START_SESSION_DESCRIPTION, START_SESSION_PARAMS, MAX_FORKS, othersNote, startBrief, startedText, HERE_TEXT, DISMISSED_TEXT, NO_CHAINS_TEXT, wakeDecision, wakeNote } from '/forks.js';
import { DATA_RULE, DATA_RULE_LEAN, isFileFetch } from '/safety.js';
import { WRAP_UP_DESCRIPTION, WRAP_UP_PARAMS, WRAP_UP_DONE, normalizeWrapUp, newHeartbeat, ASK_USER_DESCRIPTION, ASK_USER_PARAMS, askSpecs, MARK_CHAPTER_DESCRIPTION, MARK_CHAPTER_PARAMS, chapterTitle, CHAPTER_DONE, HAND_OFF_DESCRIPTION, HAND_OFF_PARAMS, STEER_HANDOFF_HINT, PROOF_RULE } from '/turnend.js';
import { createChatLinks } from '/chatlinks.js';
import { CHAT_PICTURES, createViewers } from '/viewers.js';
import { createPrWatch } from '/prwatch.js';
import { MUST_ASK_TEXT, planNotesMessage, createAskCards } from '/askcards.js';
import { createNotesFlow } from '/notesflow.js';
import { createStudioFlow } from '/studioflow.js';
import { createSettingsPanes } from '/settingspanes.js';
import { mountWebSearch, webSearchPatch } from '/websearchset.js'; // Settings → Models & Keys → Web Search
import { createRewind } from '/rewind.js';
import { chatNow, createRewindAll } from '/rewindall.js';
import { cleanQuote, quoteLabel, quotesNote } from '/messagebox.js';
import { VIEW_IMAGE_TOOL, VIEW_IMAGE_DESCRIPTION, VIEW_IMAGE_PARAMS, viewedNote } from '/lookback.js';
import { READ_ATTACHMENT, READ_ATTACHMENT_DESCRIPTION, READ_ATTACHMENT_PARAMS, attachedHint, laterPlaces, longTexts, readAttachment } from '/attachedtext.js';
import { mcpPromptCmd, mcpPromptLine, mcpPromptArgs, mcpPromptMissing } from '/mcpprompts.js'; // MCP prompts as "/" commands, read as the terminal reads them
import { screenPixels, centerInk } from '/center.js'; // text and icons in the middle of their boxes
import { onWholeRows } from '/center.js';
import { setupChess, chessCardHtml, wakeChess } from '/chessview.js'; // a chess board in a chat, against the chat's model
import * as CG from '/chess/game.js';
import { setupBlockCascade, blockCascadeButton, openBlockCascade } from '/blockcascadeview.js'; // a game while a reply is being written
import { keepFitting } from '/fitrow.js';
import { estimateTokens, windowChars, resultBudget, fitText, SUMMARY_PROMPT, usageFrom, speedMeter, usageLine, createHooks, untilCompact, countdownText, replyRoom, tokensShort, compactWindow } from '/context.js';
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
import { createChatFind } from '/chatfind.js';
import { createDraftBox } from '/draftbox.js';
import { createCompaction } from '/compaction.js';
import { createAttachments } from '/attachments.js';
import { createProjectMenus } from '/projectmenus.js';
import { folderChanged, settleFolders } from '/extrafolders.js';
import { extraOn, extraRedoNote } from '/extraresponse.js';
import { guideUrl } from '/guidelink.js';
import { createPromptRail } from '/promptrail.js';
import { createStudioTools } from '/studiotools.js';
import { createQuotes } from '/quotes.js';
import { createProjectInfo } from '/projectinfo.js';
import { createFinishCards } from '/finishcards.js';
import { createCaret } from '/caret.js';
import { createTooltips } from '/tooltips.js';
import { createSliders } from '/sliders.js';
import { createModelInfo } from '/modelinfo.js';
import { createChatBranches } from '/chatbranches.js';
import { createChatEnv } from '/chatenv.js';
import { createSidebarBits } from '/sidebarbits.js';
import { createFollow } from '/follow.js';
import { cleanAnswer, cleanLeaks, joinBytes } from '/leaks.js';
import { createSidePanel } from '/sidepanel.js';
import { createWorkLine } from '/workline.js';
import { createForkCards } from '/forkcards.js';
import { createPlayerBar } from '/playerbar.js';
import { createTypewriter } from '/typewriter.js';
import { createToolLoad } from '/toolload.js';
import { createAutoLookup } from '/autolookup.js';
import { createPromptParts } from '/promptparts.js';
import { createModelPictures } from '/modelpictures.js';
import { createToolPermit } from '/toolpermit.js';
import { createToolCalls } from '/toolcalls.js';
import { askWords, createAppChanged } from '/appchanged.js';
import { createChessChat } from '/chesschat.js';
import { createSlashMenu } from '/slashmenu.js';
import { createModes } from '/modes.js';
import { createDialogs } from '/dialogs.js';
import { createTeams } from '/teams.js';
import { createModelsWindow } from '/modelswindow.js';
import { createContextMeter } from '/contextmeter.js';
import { createOpenChat } from '/openchat.js';
import { createSender } from '/photosonce.js';
import { createChatKeeping } from '/chatkeeping.js';
import { createDesktopPage } from '/desktoppage.js';
import { createChatExport } from '/chatexport.js';
import { createInlineApps } from '/inlineapps.js';
import { createSendingAids } from '/sendingaids.js';
import { createReplyStream } from '/replystream.js';
import { windowTurn } from './windowturn.js';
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
window.FACES = { hideFaces, showFaces }; // (kaomoji stay as they are, public/markdown.js)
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
keepFitting($('.composer-bar'), $('.composer'), $('#model-label'), () => autosize()); // Send and Stop stay inside the message box, however narrow it is
setupUiView({
  md, inline: window.renderInline, T, lang: htmlLang, paintRange: (...a) => paintRange(...a), toast, view: viewPicture, save: (s) => touch(s, false, true),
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
      : `<abbr class="tone" title="${esc(T('Tone Tag: {0}', T(x.meaning)))}">${esc(text.slice(x.start, x.end))}</abbr>`;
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
// big: what to send, with pictures in it that the server may have already (public/photosonce.js); again: the same as it is now, when it
// has to go a second time. keepalive 'small': only for what a closing page may still send.
const photos = createSender({ room: onPhone() ? 12e6 : 32e6 });
async function api(path, { big, again, keepalive, ...opts } = {}) {
  const go = (body = opts.body, more = {}) => fetch(path, {
    ...opts, ...(body === undefined ? {} : { body }), ...(keepalive ? { keepalive: keepalive !== 'small' || String(body || '').length < 60000 } : {}),
    headers: { 'x-comedy': '1', ...(body && typeof body === 'string' ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}), ...more },
  });
  const res = big === undefined ? await go() : await photos.send(go, big, again);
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
// Takes item i out of a list in the settings (a saved prompt, a memory) and offers to put it back where it was. (Memories
// are added on the server too, so the list is read again first, and the item found by its id.)
async function deleteWithUndo(key, i, name, page, draw) {
  const item = state.settings[key]?.[i]; if (!item) return;
  const fresh = async () => { if (item.id) state.settings = await api('/api/settings'); };
  await fresh(); await putSettings({ [key]: (state.settings[key] || []).filter((x, j) => (item.id ? x.id !== item.id : j !== i)) });
  draw();
  undoToast(T('Deleted “{0}”', String(name || '').replace(/\s+/g, ' ').slice(0, 60)), async () => {
    await fresh(); const now = [...(state.settings[key] || [])];
    now.splice(Math.min(i, now.length), 0, item);
    await putSettings({ [key]: now });
    if (modalShows(page)) draw();
  });
}

// ------------------------------------------------------------------ boot
let downloadsBar = { poke() {} }; // the download bar, once it is on the page (public/downloads.js)
let nowOpen; const opened = new Promise((r) => { nowOpen = r; }); // the chats are read and the first one is on the page
let sleepBar = { label: () => '', checks: () => '', draw() {} }; // the timer row (public/sleepbar.js)
const isAsleep = (id) => { const tc = state.running.get(id)?.tool; return tc?.name === 'sleep_timer' || isCiWait(tc); }; // (waiting for CI: public/ciresult.js)
async function init() {
  $('#input').value = ''; // (a browser puts back what was in it before a reload; that is the drafts' job)
  [state.info, state.settings] = await Promise.all([api('/api/info?pc=0'), api('/api/settings')]);
  if (!state.info.pc) pcKnown = bootGone.then(() => api('/api/info')).then((r) => { state.info.pc = r.pc; }, () => {});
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
  setUpPhone({ T, topLayer, newChat: () => { closeSidebarMobile(); newChat(); }, stopEditing, openTools: () => openTools(), toolCount: () => toolCount() });
  setUpPhoneWays({ ready: opened, state, toast, updateComposer, topbarItems, openFind, popAt, stopEditing, addFiles, newChat, openChat: openSession, plainReply, shownTitle, viewerActs });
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
  // The models may take their time: a PC that is asleep, a provider on a weak network. The app opens without them after a moment, with
  // the lists it knows, and takes the rest when it comes. (It waited for them, for 20 seconds and more, and looked as if it didn't start.)
  let modelsHere = false; const models = loadModels().finally(() => { modelsHere = true; bootPart('models'); });
  const [, , cust, tasksRes] = await Promise.all([
    refreshSessions().finally(() => bootPart('chats')), // (each row of the loading screen, public/boot.js)
    Promise.race([models, new Promise((r) => { setTimeout(() => { if (!modelsHere) bootPart('models', 'warn', T('Taking longer than usual')); r(); }, 3000); })]),
    api('/api/customizations').catch(() => null),
    api('/api/tasks?rows=1').catch(() => ({ tasks: [] })),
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
  // The buttons work while the rest still loads (Skip on the loading screen, a slow PC). A chat begun or opened meanwhile stays, and so
  // does what was typed before there was one. Until 2026-12-28 the home page came over it, and a message just sent seemed to be gone.
  for (let c, end = Date.now() + 15000; !state.current && Date.now() < end && (c = chatComing());) await Promise.race([c.catch(() => {}), new Promise((r) => { setTimeout(r, 15000); })]); // (one that was clicked and is still on its way)
  const quicker = !!state.current; const typed = { text: $('#input').value, attachments: state.attachments, quotes: state.quotes };
  if (quicker) { if (!state.current.messages.length) state.current.model ||= newChatModel(); renderAll(); }
  else if (typed.text.trim() || typed.attachments?.length) { newChat({ id: uid() }); putDraftOf(state.current, typed); restoreDraft(state.current); updateComposer(); autosize(); }
  else newChat({ anyDraft: true }); // the app opens on the home page (with what you were typing there); earlier chats are in the sidebar
  // A window opened for one chat (desktop: Open in New Window) shows that chat.
  const startChat = new URLSearchParams(location.search).get('chat');
  if (quicker) { /* they are somewhere already */ }
  else if (startChat && /^[\w-]{1,80}$/.test(startChat)) openSession(startChat).catch(() => {});
  else { const back = reloadedChat(); if (back && state.sessions.some((x) => x.id === back)) openSession(back).catch(() => {}); } // reloaded: the chat it was on
  // Turns another window left running on the server (or this one, before a reload): picked up and driven from here.
  adoptTurns(); setInterval(adoptTurns, 8000);
  setupDesktopPage(); nowOpen();
  if (!modelsHere) { // (a new chat nobody touched yet takes the model you used last, now that it is there)
    const first = state.current; const got = first && modelKey(first.model); await models.catch(() => {}); if (state.current === first && first && !first.messages.length && modelKey(first.model) === got) { first.model = newChatModel() || first.model; renderMessages(); }
    renderModelButton();
  }
  // Ollama not up yet: the server starts it with the app (ensureOllama); its models show as soon as it answers.
  if (!state.models.ollamaOk && !(onPhone() && !state.settings.pcLink)) { // (a phone without a PC has nobody to wait for)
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
// tooltips drawn by the app: public/tooltips.js
const { hideTip } = createTooltips({ tip });
document.addEventListener('mouseout', (e) => { if (tip.target && !tip.target.contains(e.relatedTarget)) hideTip(); }, true);
for (const ev of ['mousedown', 'wheel', 'keydown', 'dragstart']) document.addEventListener(ev, hideTip, true);
addEventListener('scroll', hideTip, true);
addEventListener('blur', hideTip);

// ---- Optical centring, left to right. Layout centres a label by its advance width, but letters have uneven side
// bearings ("R" and "B" start about a pixel in, "y" and "f" end flush, trailing letter-spacing adds space) and an
// icon's drawing doesn't fill its box, so "Retry" or "Back" sat a pixel off to one side. For every centred button,
// tab and pill the ink is measured (canvas text metrics, icon drawing bounds) and the padding is shifted so the ink
// itself is in the middle. The box keeps its size. Runs for new and changed elements.
const OPTICAL = '.btn, .new-btn, .ctx-btn, .seg button, .tabs button, .cust-tabs button, .aux-tabs button, .aux-mini, .chip, .badge, .cust-badge, .pp-rec, .conf, .proj-closed-pill, .msg .meta button, .ev-open, .brand-name .tag, .task-num, .task-ring span, .die, .coin-face, .starter, .code-wrap .code-head .icon-btn, .tip, .quick-opts button, .note-tags span, .note-links span, .made-ic i, .ctx-stops span, #keys-modal .key-cap kbd, .pr-pill, .up-pill, .gh-badge, .gh-label, .env-default-badge, .doctor-badge, .g-conflict-badge, .g-note-count, .br-dev-btn, .pf-reveal, .cs-review';
centerInk(OPTICAL); onWholeRows('.callout, .chess-card'); // (tip boxes in answers, the chess board)

// the sliders of Settings: public/sliders.js
const { CTX_STOPS, ctxLabel, ctxStop, mountCtxSlider, paintRange } = createSliders({ $ });

// ------------------------------------------------------------------ models
// Cloud providers with a saved key (or a sign-in, or for the custom endpoint a saved URL).
const configuredProviders = () => PROVIDERS.filter((p) => state.settings.keys?.[p.id] || state.settings.oauthStatus?.[p.id]?.signedIn || (p.keyOptional && state.settings.providerUrls?.[p.id]));
// Runs on this PC: Ollama, or another model server here (LM Studio, llama.cpp, vLLM: lib/localengines.js). Free, and
// nothing leaves the machine.
const isLocalModel = (m) => !!m && (m.provider === 'ollama' || !!PROVIDER_MAP[m.provider]?.local);
const providerName = (id) => (id === 'router' ? T('Auto Router') : providerDisplayName(id, PROVIDER_MAP));
const CLOUD_COUNT = PROVIDERS.filter((p) => !p.keyOptional).length; // named providers, not counting Custom
const cloudCache = new Map(); // provider id -> { at, models, error }
// (GUESS_VISION, the same name guess for images, is shared with the CLI: public/providers.js)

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
const hasCap = (m, c) => !!m && (m.caps || []).includes(c);
// Where auto-compaction counts from (public/context.js compactWindow): API models stop at 400k unless the user turned
// that off in Settings → Models & Keys → Prices & Spending.
const compactLimit = (m) => compactWindow(contextLimit(m), { api: !!m && !isLocalModel(m), on: state.settings.apiCompact400k !== false });
// ---- Ollama's context window (num_ctx). Ollama silently drops the start of a prompt that does not fit, and the
// start is where the instructions and the tool list are: the model then stops using its tools mid-task. With the
// Settings value alone (8k by default) that happened after a few file writes, since an agent turn already starts
// near 5k tokens. So the window grows with the prompt, in 8k steps, up to what this PC holds for the model (autoCtx,
// worked out from what Ollama reports: lib/ollamactx.js; 32k until that answer is in), or more when Settings asks for
// more, never past the model's own limit, and never shrinks again in the same chat: every change reloads the model.
const startCtx = () => Math.min(state.settings.contextLength || 8192, CTX_START);
const ctxForChars = (model, chars, floor = 0) => Math.min(ollamaCap(model), Math.max(startCtx(), Math.ceil((Math.ceil(chars / 3) + 4096) / 8192) * 8192, floor));
function ollamaCtx(s, model, messages, tools) {
  const chars = windowChars(messages, tools);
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
// Loading the model before the user sends: a local model that is not loaded yet starts loading (Ollama loads a
// model when sent no messages) at the window the next turn will use, so the reply does not wait for the load. That
// wait looked like "Thinking" for 15-20 s on a cold start (gemma4:e4b, 6 GB on a 6 GB GPU). Asked when the app opens
// and Ollama answers, when a chat is opened or started, when the window comes back to the front, when a model is
// picked and while typing. At most once a minute per model, never while a reply is running.
// A model stays loaded for OLLAMA_KEEP after its last use. (The Ollama that Comedy Harness starts closes with it.)
const OLLAMA_KEEP = '30m';
const preloading = new Map(); // model name -> the load still running (a turn sent meanwhile says "Loading")
function fmtBytes(n) { if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return `${dec(n, i > 2 ? 1 : 0)} ${byteUnit(u[i])}`; }

const EFFORTS = [['off', 'Off'], ['on', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const effortOf = () => { const e = state.current?.think || state.settings.think || 'on'; return EFFORTS.some(([k]) => k === e) ? e : 'on'; };
// The effort control works for local thinking models and for cloud models that think (public/wire.js sends it on
// each provider's wire); a cloud model that refused the setting once has none (noEffort).
const canThink = (m) => hasCap(m, 'thinking') && !m.noEffort && m.provider !== 'deepseek';

// ifNew: only when something in it changed (the lists that come in after it opened are mostly the same: drawn anew under the
// mouse, a click between press and release was lost).
function renderModelMenu(ifNew = false) {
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
    return `<div class="m-item ${modelKey(x) === cur ? 'sel' : ''}${(x.label || x.name).length > 32 ? ' long' : ''}" data-key="${esc(modelKey(x))}" data-find="${esc(find)}"${where ? ' data-recent="1"' : ''} title="${esc(tip)}" data-keep="title"><span class="notranslate">${esc(x.label || x.name)}</span> ${caps}<small>${esc(where ? `${x.provider === 'ollama' ? 'Ollama' : providerName(x.provider)}${info ? ` · ${info}` : ''}` : info)}</small>${side}</div>`;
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
  if (!provs.length) h += `<div class="m-group">Cloud Models</div><div class="m-item" data-action="settings"><span>Add an API key in Settings (${CLOUD_COUNT} providers)</span></div>`;
  for (const p of provs) {
    h += `<div class="m-group notranslate">${esc(p.name)}</div>`;
    h += state.models.cloud.filter((x) => x.provider === p.id).map(item).join('');
    if (state.models.errors[p.id]) h += `<div class="m-item muted m-note" data-action="settings"><span>${ic('alert', 'inl')} ${esc(state.models.errors[p.id])}</span></div>`;
  }
  if (!onPhone() || state.settings.pcLink) h += `<div class="m-group">${onPhone() ? `<span class="notranslate">${esc(state.settings.pcLink.name)}</span>` : 'Ollama · On This PC'}</div>`; else h += `<div class="m-group">${esc(T('Your PC'))}</div><div class="m-item" data-action="pc"><span>${esc(T('Connect Your PC…'))}</span></div>`;
  if (!onPhone() || state.settings.pcLink) h += state.models.ollamaOk ? (state.models.ollama.map(item).join('') || '<div class="m-item" data-action="models"><span>No local models yet. Get one →</span></div>')
    : `<div class="m-item muted" data-action="models"><span>${onPhone() ? esc(T('Your PC doesn’t answer')) : `Ollama isn’t reachable at ${esc(state.settings.ollamaUrl)}`}</span></div>`;
  for (const e of state.models.engineList || []) {
    h += `<div class="m-group"><span class="notranslate">${esc(e.name)}</span> · ${esc(Tl('on this PC'))}</div>`;
    h += state.models.engines.filter((x) => x.provider === e.id).map(item).join('') || `<div class="m-item muted" data-action="engines"><span>${esc(T('No models loaded'))}</span></div>`;
  }
  h += `<div class="mm-none muted hidden">${esc(T('No matching models'))}</div></div>`;
  h += `<div class="mm-row effort"><span>Effort${canThink(m) ? '' : '<small>This model has no thinking control</small>'}</span><div class="seg">${EFFORTS.map(([k, l]) => `<button data-effort="${k}" class="${k === effortOf() && canThink(m) ? 'on' : ''}" ${canThink(m) ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>`;
  h += `<label class="mm-row"><span>Web Search<small>Let the AI look things up online when it helps</small></span><input type="checkbox" class="switch" id="web-switch" ${state.settings.webSearch !== false ? 'checked' : ''}></label>`;
  // The model above belongs to this chat only; new chats start with the one used last (newChatModel).
  h += '<div class="mm-row"><span>New Chats<small>Start with the model you used last</small></span></div>';
  h += `<div class="m-sep"></div><div class="m-item" data-action="keys"><span>API Keys and Providers…</span></div>${onPhone() ? '' : '<div class="m-item" data-action="models"><span>Manage Local Models…</span></div>'}<div class="m-item" data-action="websearch"><span>Web Results per Answer…</span></div>`;
  if (ifNew === true && menu.drawnFrom === h) return;
  menu.innerHTML = menu.drawnFrom = h;
  if (at) $('.mm-list', menu).scrollTop = at;
  reserveBold(menu);
  const f = $('#mm-filter', menu);
  if (f) { filterModelMenu(f.value); if (hadFocus) { f.focus(); f.selectionStart = f.selectionEnd = f.value.length; } }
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
// to Conversations (noProject), and never in two places. A phone has no projects: a chat that Import All brought from
// one on the PC is in the list with the others.
const chatProject = (s) => (s && !s.noProject && !onPhone() ? projectForWs(s.workspace) : null);
// No project (2026-12-10): the chat works in the shared Comedy Harness folder (Documents\Comedy Harness, the same
// place on macOS and Linux: lib/workfolders.js outputRoot), so commands and files work there. It still shows as No
// project, an app it builds still gets its own folder in Projects, and it has no project notes in the vault. (From
// 2026-11-20 it meant no folder at all, s.noFolder: such a chat moves to the shared folder when it is opened.)
const noProjectDir = () => state.info?.noProjectDir || '';
const isNoProjectWs = (ws) => !!ws && !!noProjectDir() && normWs(ws) === normWs(noProjectDir());
const isNoProject = (s) => !!s?.noFolder || (!!s?.noProject && isNoProjectWs(s.workspace));
const chatOf = (id) => state.loaded.get(id) || state.sessions.find((x) => x.id === id);

// branches of a chat and going back and forward: public/chatbranches.js
const {
  branchNav, forkChat, keepBranch, navStep, pushNavHistory, switchBranch,
} = createChatBranches({
  esc, isRunning, newChat: (...a) => newChat(...a), openSession: (...a) => openSession(...a), renderHeader,
  renderMessages, renderSidebar, shownTitle: (...a) => shownTitle(...a), state, toast, touch,
});

// the models there are, and what each can take: public/modelinfo.js
const {
  activeModel, contextLimit, CTX_START, effortFor, filterModelMenu, loadModels, newChatModel, ollamaCap, placeModelMenu,
  preloadModel, refreshOllamaLoaded, renderModelButton, renderStatus, withEffort,
} = createModelInfo({
  $, $$, allModels, api, canThink, chatOf, cloudCache, configuredProviders, ctxForChars, effortOf, EFFORTS, esc,
  menuBounds, modelInfo, ollama, OLLAMA_KEEP, ollamaLoaded, preloading, providerName,
  renderTokenMeter: (...a) => renderTokenMeter(...a), state,
});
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
// ---- branches: Edit and Retry keep what they replace, to go back to (‹ 1/2 › on the first message after the split).
// The chat’s tree and handing a chat over, moved out of public/app.js: public/treeui.js
const { openHandoff, openTree } = createTreeUi({
  $, activeModel, autosize, closeModal, complete: (...a) => complete(...a), esc, isRunning, modelInfo, newChat: (...a) => newChat(...a), openModal, rel: (...a) => rel(...a), renderMessages,
  send, state, toast, touch, live: { get shownTitle() { return shownTitle; } },
});

// ---- Git, GitHub and environments (public/gitpane.js, public/envpane.js): what those panes need from the app.
// what the Git and Environments panes need from a chat: public/chatenv.js
const {
  applyEnvironmentToChat, chatEnvironment, envCtx, gitCtx, renderEnvChip, setComposerText,
} = createChatEnv({
  $, api, autosize, closeModal, esc, isRunning, keepDraft: (...a) => keepDraft(...a), md, normWs, openModal,
  pickFolderNative, projectForWs, putSettings, renderAttachments: (...a) => renderAttachments(...a), renderAuxPane,
  renderHeader, renderSidebar, schedulePrPill: (...a) => schedulePrPill(...a), state,
  syncWatchState: (...a) => syncWatchState(...a), toast, touch, uid, updateComposer,
  live: {
    get confirmDialog() { return confirmDialog; }, get formDialog() { return formDialog; }, get askImageDownload() { return askImageDownload; },
    get PERMS() { return PERMS; },
  },
});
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
const nameUpdate = (st) => { $('#update-btn').title = T('Comedy Harness {0} is ready on GitHub Releases', releaseName(st)); };
async function runUpdateButton() {
  // Ask again now: a newer release may be out, or the folder's changes were committed since the button last checked. (Comedy Chat didn't
  // until 2026-12-28, so 1.0.65 got 1.0.66 though 1.0.67 was out. When GitHub doesn't answer it within 5 seconds, it offers what it knows.)
  const known = updateInfo; const phone = known.mode === 'phone'; const asked = api('/api/self-update?force=1').catch(() => null);
  const now = await (phone ? Promise.race([asked, new Promise((r) => { setTimeout(r, 5000, null); })]) : asked);
  if (now && now.state !== 'available' && !(phone && now.state === 'unknown')) { refreshUpdateButton(); toast(now.state === 'current' ? T('Already up to date') : T('No update is ready: a newer release on GitHub needs every check green first.')); return; }
  const st = now?.state === 'available' ? now : known;
  updateInfo = st; nameUpdate(st);
  if (phone) { await getNewVersion(st, releaseName(st), { ask: confirmDialog, api, toast, openOutside, button: $('#update-btn'), poke: () => downloadsBar.poke(), busy: () => state.running.size > 0 }); return; }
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
function setOffline(off, reason = '') {
  netState.online = !off; if (onPhone()) { phoneOffline.say(off, reason); if (!off) phoneOffline.done(); }
  if (!off) netState.hidden = false; // the next time it goes offline, the notice shows again
  $('#offline-note')?.classList.toggle('hidden', !off || netState.hidden);
  if ($('#offline-badge')) $('#offline-badge').hidden = !off; // "Offline" next to the HARNESS tag
  clearTimeout(netState.again); if (off) netState.again = setTimeout(() => checkNet(true), 10000);
}
async function checkNet(force = false) {
  try { const r = await api(`/api/net${force ? '?force=1' : ''}`); setOffline(r?.online === false, r?.reason); }
  catch { if (!navigator.onLine || !netState.online) setOffline(true); } // no server to ask (a phone that lost its Wi-Fi), or a busy one: as it is
}
const phoneOffline = createPhoneOffline({ $, T, esc, ic: (...a) => ic(...a), state, openModal: (...a) => openModal(...a), closeModal: (...a) => closeModal(...a), checkNet: (...a) => checkNet(...a) });
function openOfflineList() {
  if (onPhone()) { phoneOffline.open(); return; }
  const items = NEEDS_INTERNET.map((f) => `<li><b>${esc(T(f.name))}</b><span class="muted">${esc(T(f.note))}</span></li>`).join('');
  const works = WORKS_OFFLINE.map((w) => esc(T(w))).join(' · ');
  openModal(`<h2>${esc(T('What Won’t Work Offline'))}</h2><p class="sub">${esc(T('These need the internet. Everything else keeps working on this PC.'))}</p><ul class="offline-list">${items}</ul><p class="offline-works"><b>${esc(T('Still works:'))}</b> ${works}</p><div class="modal-actions"><button class="btn primary" data-x="ok">${esc(T('OK'))}</button></div>`, (el) => {
    el.querySelector('[data-x=ok]').onclick = () => closeModal();
  });
  backdropCloses();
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
    if (m.role === 'assistant') tidyAnswer(m); // (saved before a leak was known: what you copy, quote and export is clean, too)
  }
  for (const k of ['todos', 'artifacts', 'fileChanges', 'subagentLogs', 'allowedTools']) if (!Array.isArray(s[k])) s[k] = [];
  s.mode ||= 'agent'; s.checkoutMode ||= 'local'; chatOnPhone(s);
  // No project works in the shared Comedy Harness folder again (2026-12-10): a chat from when it meant no folder at
  // all moves there.
  if (s.noFolder && noProjectDir()) { delete s.noFolder; s.noProject = true; s.workspace = noProjectDir(); }
  settleFolders(s);
  settleStale(s);
  return s;
}

// what was typed and not sent yet, kept for each chat: public/draftbox.js
const {
  draftTag, dropDraft, flushDrafts, keepDraft, loadDrafts, orphanDraft, putDraftOf, restoreDraft, stashDraft,
} = createDraftBox({
  $, api, esc, noProjectDir, renderAttachments: (...a) => renderAttachments(...a), renderQueue: (...a) => renderQueue(...a),
  renderQuotes: (...a) => renderQuotes(...a), renderSidebar, state, toast,
});

let selTimer = 0;
document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(() => { if (!document.querySelector('#messages')?.matches(':active')) showSelQuote(); }, 120); });
document.addEventListener('mouseup', (e) => { if (!e.target.closest?.('.sel-quote')) setTimeout(showSelQuote, 0); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selBtn.el) hideSelQuote(); });

// ---- the queue (public/messagebox.js queueRowsHtml): what you typed while the AI works, above the box.
// What you sent while the AI works and it has not read yet (run.steer, public/steering.js), the context left out.
const goingIn = (s) => (s && state.running.get(s.id)?.steer || []).filter((x) => x.kind !== 'inject');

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
const pendingSave = new Map();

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
const trashCtx = () => ({ api, esc, ic, T, many, openModal, closeModal, confirmDialog, toast, agoText, shownTitle, restored: (chats) => chatsRestored(chats), changed: (n) => { if (state.trashCount !== n) { state.trashCount = n; renderSidebar(); } } });
const countTrash = () => api('/api/trash').then((r) => trashCtx().changed((r.chats || []).length)).catch(() => {});

const parseTags = (v) => String(v || '').split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
// saving, archiving, tagging and deleting chats: public/chatkeeping.js
const {
  archiveChat, chatsRestored, deleteSession, editTags, forkById, lookAgain, patchChatMeta, removeTags, restoreChats, saveMeanwhile, saveNow,
  setArchived, takeFresh, togglePin,
} = createChatKeeping({
  api, confirmDialog: (...a) => confirmDialog(...a), ensureLoaded: (...a) => ensureLoaded(...a), flushDrafts, forkChat,
  formDialog: (...a) => formDialog(...a), isRunning, keepDraft, openSession: (...a) => openSession(...a), parseTags,
  pendingSave, photos, prepareChat, renderHeader, renderSidebar, saveTimers, shownTitle: (...a) => shownTitle(...a), state,
  toast, touch, trashChats, trashCtx, undoToast,
});
// The tools over a list of chats to tick: a filter by title or #tag, Select all (of the ones the filter shows), Select none,
// and how many are ticked. One per row: .cp-row with data-text and a checkbox.
const pickRow = (s, on = false) => `<label class="check cp-row" data-text="${esc(fold(`${shownTitle(s.title)} ${(s.tags || []).map((t) => `#${t}`).join(' ')}`))}"><input type="checkbox" value="${esc(s.id)}" ${on ? 'checked' : ''}> <span><span class="notranslate">${esc(shownTitle(s.title))}</span>${s.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${(s.tags || []).map((t) => `<span class="s-tag notranslate">#${esc(t)}</span>`).join('')}</span></label>`;
const pickTools = (hint = T('Filter by title or #tag')) => `<div class="field cp-tools"><input type="text" id="cp-filter" placeholder="${esc(hint)}" aria-label="${esc(hint)}"><button type="button" class="btn small" data-cp="all">${esc(T('Select All'))}</button><button type="button" class="btn small" data-cp="none">${esc(T('Select None'))}</button></div>`;
function wirePicker(el, onCount) {
  const rows = $$('.cp-row', el); const boxes = rows.map((r) => r.querySelector('input')); const ids = () => boxes.filter((c) => c.checked).map((c) => c.value);
  const count = () => { const n = ids().length; $('#cp-count', el).textContent = n ? many(n, '1 selected', '{0} selected') : ''; el.querySelector('[data-cp=none]').disabled = !n; onCount?.(n); };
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
      <button class="btn" data-b="archive">${esc(T('Archive Selected'))}</button><button class="btn danger" data-b="delete">${esc(T('Delete Selected'))}</button><button class="btn" id="cp-more" data-pop aria-haspopup="menu">${esc(T('More'))} ${ic('chev')}</button><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    const ids = wirePicker(el, (n) => el.querySelectorAll('[data-b]').forEach((b) => { b.disabled = !n; }));
    el.querySelector('[data-x=close]').onclick = closeModal;
    const run = async (act) => {
      const list = ids(); if (!list.length) return;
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
    };
    el.querySelectorAll('[data-b]').forEach((b) => b.onclick = () => run(b.dataset.b));
    el.querySelector('#cp-more').onclick = (e) => {
      const disabled = !ids().length;
      popMenu(e.currentTarget, [{ key: 'unarchive', label: T('Unarchive Selected'), disabled }, { key: 'tag', label: T('Tag Selected…'), disabled }, { key: 'untag', label: T('Remove Tag…'), disabled }, { sep: true },
        { key: 'export', label: T('Export Selected'), disabled }, { key: 'import', label: T('Import Chats…') }], (it) => (it.key === 'import' ? openTransfer('import') : run(it.key)));
    };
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

// ------------------------------------------------------------------ rendering: sidebar & header
const ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
// The one pin, wherever something can be pinned (chats, models, environments): filled and in the accent colour when it is.
const pinIcon = (on = true) => ic(on ? 'pin-fill' : 'pin', on ? 'pin' : '');
// Clock times in the app's language (English: in the style of the system's country).
const timeLocale = () => dateLocale();
// 678, 2.1k, 12k: tokens in short, in the app's language.
const shortK = (n) => (n >= 9950 ? `${num(Math.round(n / 1000))}k` : n >= 1000 ? `${dec(n / 1000)}k` : num(Math.max(0, Math.round(n))));
// small parts of the sidebar: public/sidebarbits.js
const {
  agoText, pollRunning, rel, renderArchive, renderPinned, runDot, settleStale, usageWords,
} = createSidebarBits({
  $, api, chatProject, ensureForkTicker: (...a) => ensureForkTicker(...a), esc, ic,
  remoteWhere: (...a) => remoteWhere(...a), renderSidebar, sessionItem, shortK, state,
  live: { get remoteRuns() { return remoteRuns; }, set remoteRuns(v) { remoteRuns = v; } },
});
setInterval(() => { for (const el of document.querySelectorAll('.msg-age[data-ts]')) { const t = agoText(Number(el.dataset.ts)); if (el.textContent !== t) el.textContent = t; } }, 30000);
const wsName = (ws) => (!ws || ws === state.info.home ? 'Home' : ws.split(/[\\/]/).filter(Boolean).pop());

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
      <div class="proj-head" draggable="true" title="${esc(p.path)} (${open ? 'Click to collapse' : 'Click to expand'}. Drag to reorder.)">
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

function renderSidebar() {
  renderArchive();
  // Recently deleted: at the top, above Pinned, so a chat deleted a moment ago comes back without scrolling past every
  // conversation (it used to be the last thing in the list).
  const trash = $('#trash-slot');
  if (trash) trash.innerHTML = state.trashCount ? `<button type="button" class="sb-archived sb-trash" id="open-trash">${ic('trash', 'inl')} ${esc(T('Recently Deleted ({0})', num(state.trashCount)))}</button>` : '';
  renderPinned();
  renderProjects();
  const list = $('#session-list');
  const byFolder = state.settings.groupBy === 'folder' && !onPhone(); // (switched on before, or on the PC the settings come from)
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
setInterval(pollRunning, 5000);
const remoteWhere = (r) => T(r.by === 'cli' ? 'Running in the terminal' : r.by === 'automation' ? 'Automation running' : 'Running in another window');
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
      <button class="icon-btn" data-act="delete" title="Delete">${ic('x')}</button></span>${onPhone() ? `<button class="icon-btn s-more" title="${esc(T('More'))}" aria-label="${esc(T('More'))}">${ic('more')}</button>` : ''}`;
  return `<div class="session-item ${active}" draggable="true" data-id="${esc(s.id)}"${at === undefined ? '' : ` data-at="${esc(at)}"`}>${running}<div class="s-title" title="${esc(shownTitle(s.title))}" data-keep="title">${esc(shownTitle(s.title))}${s.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${draftTag(s.id)}${tagsHtml(s, 3)}${snippet ? `<span class="s-snippet">${esc(snippet)}</span>` : ''}</div>${actions}</div>`;
}
const MODES = {
  agent: { label: 'Agent Mode', badge: 'Recommended', desc: 'Reads, writes, browses and runs commands with your policy' },
  goal: { label: 'Goal Mode', desc: 'Works on one goal step by step and checks it until it’s done' },
  boost: { label: 'Boost Mode', desc: 'Plans first, thinks longer and checks its own work' },
  plan: { label: 'Plan Mode', desc: 'Only looks around first, then shows a plan you approve' },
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
  if (onPhone()) return { preset: 'workspace', askBeforeDownload: true, externalFiles: 'ask', internetAccess: 'on', allowlistCommands: [], denylistCommands: [], allowlistDomains: [], hasProjectOverride: false, project: null }; // (what the AI makes goes into the app's own folder, and there is no menu to change this: chatOnPhone)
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
const shownTitle = (t) => (!t || t === 'Untitled' ? T('Untitled') : isUnnamed(t) ? T(NEW_CHAT) : joinBytes(t)); // (a name a model gave before its bytes were read)
function renderHeader() {
  const s = state.current;
  const title = s?.title || NEW_CHAT;
  $('#chat-title').textContent = shownTitle(title); $('#chat-title').title = onPhone() ? shownTitle(title) : `${shownTitle(title)}\n${T('Click to rename')}`; // (the page translator leaves a chat's title alone, its tooltip too)
  document.title = `${title && !isUnnamed(title) ? `${title} · ` : ''}${appName()}`;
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
const instrSeen = new Map(); // chat id -> its project instructions from the last turn (not saved with the chat)

function renderTodos() { renderAuxPane(); }

// ---- The Tasks button's dot: something new in the side panel since you last had it open (a plan made, changed or
// all done, an artifact, changed files, a helper or a background task that started or ended). Having the panel open
// clears it, and it never comes back for what you have already seen. A step ticked off is not "new": the list under
// the answer shows it. What you saw is kept per chat in this browser's storage.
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
        ${allDone ? `<small>${doneLine}</small>` : `<small class="notranslate">${mdi((now || todos.find((t) => t.status === 'pending') || {}).content || '')}</small>`}</div>
    </div>
    <ol class="task-list">${todos.map((t, i) => `<li class="task ${esc(t.status)}">
      <span class="task-ico">${t.status === 'in_progress' && running ? `<span class="task-spin"${spinOn()}></span>` : t.status === 'completed' ? ic('circle-check') : t.status === 'skipped' ? ic('circle-x') : `<span class="task-num">${i + 1}</span>`}</span>
      <span class="task-text">${mdi(t.content)}${t.status === 'skipped' && t.reason ? `<small class="task-reason">${esc(t.reason)}</small>` : ''}</span></li>`).join('')}</ol>`;
  } else {
    h += `<div class="aux-empty">${ic('check', 'big')}<b>No plan yet</b><span>When a job takes several steps, the agent lists them here and checks them off as it goes.</span></div>`;
  }
  void icon;
  const skills = state.customizations?.skills || [];
  const on = skills.filter((k) => k.enabled !== false); // (the ones that are turned off are in Customizations)
  h += `<div class="aux-section"><span class="aux-section-title">Skills</span><span class="aux-section-meta">${on.length} available</span>
    <button class="icon-btn aux-section-btn" id="skills-refresh" title="Reload Skills">${ic('refresh')}</button></div>`;
  if (!on.length) {
    h += `<div class="aux-empty">${ic('zap', 'big')}<b>${skills.length ? 'Turned off in Customizations' : state.customizations ? 'No skills found' : 'Loading skills…'}</b><span>Skills are SKILL.md playbooks in <code>skills/</code> or <code>.agents/skills</code>.</span></div>`;
  } else {
    // A list, not buttons: the AI loads a skill by itself (find_guide) when a task needs it. No status on them: all look the same.
    h += `<div class="skill-list">${[...on].sort((a, b) => a.name.localeCompare(b.name)).map((k) => `<div class="skill-row static" title="The AI loads this skill by itself when a task needs it">
      <span class="skill-ico">${ic('zap')}</span>
      <span class="skill-text"><b class="notranslate">${esc(k.name)}</b>${k.description ? `<small class="notranslate">${esc(skillAbout(k, T))}</small>` : '<small>No description</small>'}</span>
    </div>`).join('')}</div>`;
  }
  return h;
}

// Background tasks belong to the chat that started them (the server keeps one list for every chat).
const chatTasks = (s) => (state.tasks || []).filter((t) => s && t.sessionId === s.id);
const askCommand = async () => await promptDialog('Run Background Command', '', 'Run');
const askInput = async () => await promptDialog('Send Input', '', 'Send');
const tasksPane = createTasksPane({
  api, toast, copy: copyPlain, confirmDialog: (...a) => confirmDialog(...a), askCommand, askInput, working: (id) => state.running.has(id),
  onRows: (id, rows) => { state.tasks = [...(state.tasks || []).filter((t) => t.sessionId !== id), ...rows.filter((t) => t.kind !== 'command')]; },
});
// A side panel tab the person asked for: it stays open, in a chat with no messages yet too.
function openAux(tab) { state.auxTab = tab; state.auxPinned = true; $('#side-panel').classList.remove('hidden'); renderAuxPane(); }
// small parts of the side panel: public/sidepanel.js
const {
  askFilesTab, auxKey, auxNew, auxSaw, loadSkillsFor, refreshBrowser, skillsUsedIn, waitForShot,
} = createSidePanel({ api, chatTasks, renderAuxPane, state });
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
  body.onclick = null;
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
    const bgHtml = bg.length ? `<div class="group-label">${esc(T('Background Agents'))}${bg.length > 12 ? inBrackets(num(bg.length)) : ''}</div>${moreList(bg.map((b) => `<div class="aux-card ${b.status === 'running' ? 'running' : ''}" data-bg="${esc(b.id)}">
        <div class="aux-card-head"><span class="notranslate">${esc(b.title)}</span><span class="t-status ${b.status === 'running' ? 'wait' : b.status === 'done' ? 'ok' : 'bad'}">${esc(Tl(b.status))}</span></div>
        <div class="muted" style="font-size:12px">${esc(agoText(b.started))}${b.branch ? ` · <span class="notranslate">${esc(b.branch)}</span>` : ''}${b.status === 'running' && !b.outlivesApp ? ` · ${esc(T('stops when Comedy Harness closes'))}` : ''}</div>
        ${b.result ? `<div class="muted notranslate" style="font-size:12px">${esc(b.result.split('\n')[0].slice(0, 160))}</div>` : ''}
        <div class="aux-actions"><button class="aux-mini" data-bg-act="log">${esc(T('Log'))}</button>${b.sessionId ? `<button class="aux-mini" data-bg-act="open">${esc(T('Open Chat'))}</button>` : ''}${b.status === 'running' ? `<button class="aux-mini danger" data-bg-act="stop">${esc(T('Stop'))}</button>` : `<button class="aux-mini" data-bg-act="respawn">${esc(T('Run Again'))}</button><button class="aux-mini danger" data-bg-act="remove">${esc(T('Remove'))}</button>`}</div>
      </div>`), 12, 'bg')}` : '';
    body.onclick = async (e) => {
      const btn = e.target.closest('[data-bg-act]'); if (!btn) return;
      const id = btn.closest('[data-bg]').dataset.bg; const act = btn.dataset.bgAct;
      const b = (state.bgAgents || []).find((x) => x.id === id);
      if (act === 'log') { const still = windowTurn(); const r = await api(`/api/bg/log?id=${encodeURIComponent(id)}`).catch((er) => ({ error: er.message })); if (!still()) return; if (r.error) { toast(r.error, true); return; } openModal(`<h2 class="notranslate">${esc(b?.title || id)}</h2><pre class="mono notranslate" style="max-height:60vh;overflow:auto;white-space:pre-wrap;font-size:12px">${esc(r.text || T('Nothing yet'))}</pre><div class="modal-actions"><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => { el.querySelector('[data-x=close]').onclick = closeModal; }); return; }
      if (act === 'open') { if (!b?.sessionId) return; await refreshSessions().catch(() => {}); openSession(b.sessionId); return; }
      const r = await api('/api/bg/act', { method: 'POST', body: JSON.stringify({ id, action: act }) }).catch((er) => ({ ok: false, error: er.message }));
      if (r.ok === false) toast(r.error, true);
      state.bgAt = 0; renderAuxPane();
    };
    body.innerHTML = bgHtml + (logs.length
      ? logs.map((l) => `<div class="aux-card subagent-card ${l.status === 'running' ? 'running' : ''}">
          <div class="aux-card-head"><span class="notranslate">${esc(['', 'Helper Agent', 'Reviewer'].includes(l.role || '') ? T(l.role || 'Helper Agent') : l.role)}</span><span class="t-status ${l.status === 'running' ? 'wait' : l.ok === false ? 'bad' : 'ok'}">${esc(Tl(l.status))}</span></div>
          <div class="muted notranslate">${reviewed(l) ? esc(T('Checks the files that were changed: {0}', reviewed(l))) : mdi(String(l.task || '').slice(0, 180))}</div>
          ${l.steps?.length ? `<div class="task-log">${earlierList(l.steps.map((x, i) => esc(`${x}${i < l.steps.length - 1 ? '\n' : ''}`)), 6, `steps:${l.id || l.task}`)}</div>` : ''}
        </div>`).join('')
      : bg.length ? '' : `<div class="aux-empty">${ic('cpu', 'big')}<b>No helper agents yet</b><span>For a big job the agent hands parts to helper agents, and a reviewer checks changed files before it finishes. They show up here.</span></div>`);
    return;
  }

  if (state.auxTab === 'tasks') {
    // Two halves, one at a time: the background tasks (public/taskspane.js) and your terminals.
    const terms = state.termsView === 'terminals'; body.onclick = null;
    if (!$('#terms-view', body)) {
      body.innerHTML = '<div class="seg bt-switch"><button type="button" data-terms="tasks"></button><button type="button" data-terms="terminals"></button></div><div id="terms-view"></div>';
      $('.bt-switch', body).onclick = (e) => { const b = e.target.closest('[data-terms]'); if (b) { state.termsView = b.dataset.terms; renderAuxPane(); } };
    }
    const view = $('#terms-view', body);
    for (const [b, label, on] of [[$('[data-terms=tasks]', body), T('Background Tasks'), !terms], [$('[data-terms=terminals]', body), terminalsOpen.size ? T('Terminals · {0}', num(terminalsOpen.size)) : T('Terminals'), terms]]) {
      if (b.textContent !== label) b.textContent = label;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    }
    if (!terms) {
      if (tasksPane.el.parentNode !== view) view.replaceChildren(tasksPane.el);
      tasksPane.show({ id: s?.id || '', workspace: s?.workspace || '', preset: s ? permOf(s) : '' }); // only this chat's: a new chat starts with an empty list
      return;
    }
    if (!state.termStatus) api('/api/terms').then((r) => { state.termStatus = r.status || {}; if (state.auxTab === 'tasks' && r.status?.pty === false) renderAuxPane(); }).catch(() => {});
    const ts = state.termStatus || {};
    view.innerHTML = `<div class="aux-actions" style="margin-top:0">
        <button class="aux-mini" id="term-new">+ ${esc(T('Terminal'))}</button>
        ${ts.pty === false ? `<button class="aux-mini" id="term-install" title="${esc(T('Installs node-pty (about 10 MB) so terminals run full-screen programs and colors.'))}">${esc(T('Install Terminal Support'))}</button>` : ''}
      </div>${terminalsOpen.size ? '' : `<div class="aux-empty">${ic('terminal', 'big')}<b>${esc(T('No terminals open'))}</b><span>${esc(T('Open one to type commands in this chat’s folder yourself.'))}</span></div>`}`;
    // Terminals (lib/terms.js): each keeps its screen between renders; they are the user's own, not the AI's.
    const termBox = document.createElement('div'); termBox.className = 'term-list';
    for (const [id, tm] of terminalsOpen) {
      const card = document.createElement('div'); card.className = 'aux-card term-card';
      card.innerHTML = `<div class="aux-card-head"><span class="mono">${esc(tm.title)}</span><span class="t-status ${tm.exited ? 'bad' : 'ok'}">${esc(Tl(tm.exited ? 'ended' : tm.kind === 'pty' ? 'terminal' : 'simple shell'))}</span><button class="aux-mini danger" data-term-kill="${esc(id)}">${esc(T('Close'))}</button></div>`;
      card.appendChild(tm.el);
      termBox.appendChild(card);
    }
    if (terminalsOpen.size) view.append(termBox);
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
    $('#files-git-refresh', body).onclick = async () => { await askFilesTab(s); renderAuxPane(); };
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
      ${st.captchaBlocked ? '<div class="err">This page checks that you’re a person (CAPTCHA). Pass its check or sign in yourself; the AI doesn’t get around it.</div>' : ''}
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
        if (state.current !== s || state.auxTab !== 'browser') return;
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

// the chat's place on the screen while a reply is written: public/follow.js
const { cameIn, follow, openAtEnd, pinTo, showCard, toBottom, updateJumpButtons, wireFollow } = createFollow({
  $, updateRail: (...a) => updateRail(...a),
  live: { get rail() { return rail; } },
});

// ------------------------------------------------------------------ rendering: messages
function renderMessages() {
  const box = $('#messages');
  const s = state.current;
  const visible = (s?.messages || []).filter((m) => m.role !== 'tool');
  learnFromChat(s); // the web pictures its answers show
  $('#main').classList.toggle('is-empty', !visible.length);
  if (!visible.length) { follow.chat = s?.id || null; box.innerHTML = emptyState(); $('#starters').innerHTML = startersHtml(); updateComposer(); return; }
  $('#starters').innerHTML = '';
  const keep = box.scrollTop;
  // Already-shown messages in the same chat stay still on redraw instead of replaying the rise animation (+6px jump and opacity flash).
  const other = follow.chat !== s.id;
  const had = other ? null : new Set($$('.msg', box).map((e) => e.id));
  box.innerHTML = visible.map((m) => `<div class="msg ${esc(m.wake ? 'event' : m.role)}${m.hidden ? ' hidden-msg' : ''}${had?.has(`m-${m.id}`) ? ' no-rise' : ''}" id="m-${esc(m.id)}">${messageInner(s, m)}</div>`).join('');
  $$('.msg', box).forEach(placeCaret);
  paintLinks(box); paintPaths(box); paintCarousels(box);
  for (const m of visible) if (m.kind === 'chess') wakeChess(m.id);
  // Your message goes to the top; another chat opens at its latest one; a redraw of this one stays where you were reading.
  follow.chat = s.id;
  if (cameIn(visible.at(-1), isRunning(s.id), box) && !other) { /* what your command answered */ } else if (follow.pin && pinTo(follow.pin, box)) { /* it stands there now */ } else if (other) openAtEnd(box); else { toBottom(box); if (!follow.on) box.scrollTop = keep; }
  renderRail();
  updateJumpButtons();
  refreshChatFind(); // Find in this chat: its matches again in the redrawn chat
}

// ------------------------------------------------------------------ prompt rail (after Qwen Chat's)
// the rail of prompts beside a chat: public/promptrail.js
const { jumpTo, jumpToPrompt, rail, renderRail, updateRail } = createPromptRail({ $, $$, esc, follow, state });

const HEROES = ['What are we breaking today?', 'Ready when you are', 'Tell me the bit', 'What’s the plan, boss?', 'Let’s make something'];
function emptyState() {
  const m = activeModel();
  const seed = state.current?.id || '';
  const noModels = !allModels().length;
  const who = nicknameOf(state.settings) ? `, ${nicknameOf(state.settings)}` : '';
  const heading = `Good to see you${who}. What’s next?`;
  const chipIsLocal = !!m && isLocalModel(m);
  const chipIsVirtual = !!m && isVirtualModel(m);
  const chipText = !m ? T('No Model') : chipIsLocal ? Tl('local') : chipIsVirtual ? T('Auto Router') : providerName(m.provider);
  const chipTitle = chipIsVirtual ? T('Picks a model per turn by task, vision, tools and offline state') : (m && !chipIsLocal ? T('Answers come from {0}', providerName(m.provider)) : T('Runs on this PC'));
  const chipNoTr = !!(m && !chipIsLocal && !chipIsVirtual);
  return `<div class="empty">
    <div class="ag-hero">
      <img src="/icon.png" alt="" class="ag-mark">
      <h2>${esc(heading)}</h2>
      <div class="ag-sub">
        <span class="chip${chipNoTr ? ' notranslate' : ''}" title="${esc(chipTitle)}" data-keep="title">${esc(chipText)}</span>
        ${state.settings.jokes ? ` · ${esc(pick(onPhone() ? TAGLINES.filter((x) => !x.includes('GPU')) : TAGLINES, `${seed}t`))}` : ''}
      </div>
    </div>
    ${noModels ? `<p class="err">${esc(T('No models available yet'))}<br>${esc(T(state.models.ollamaOk ? 'Ollama is running but has no models. Open **Local Models** to get one, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.' : 'Start Ollama, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.', CLOUD_COUNT - 5)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>` : ''}
  </div>`;
}
// The reasoning trace (public/react.js): the turn an answer ends, from the message before it that you sent.
const traceOpen = new Set(); // answers whose trace is open
// ---- Thinking and Search (public/thoughtline.js): thoughts and web look-ups that follow each other are one block, drawn
// by the last message they are in; the messages before it that hold nothing else draw nothing (an empty .msg is not
// shown). A thought, its search, the pages read and the next thought so read as one line, while they come in too.
const spinOn = () => ` style="animation-delay:-${Math.round(performance.now() % 800)}ms"`; // (drawn anew in the middle of a turn, it goes on from where it was)

function dropMessageEl(id) { document.getElementById(`m-${id}`)?.remove(); syncLine(state.current); }
// The buttons under a message of yours, also one sent while the AI worked. Rewind is there while the AI works, too: it stops it first.
const ownActs = (s) => `<button data-act="copy">Copy</button><button data-act="quote" title="Ask about this message in your next one">Quote</button>${state.running.has(s.id) ? '' : '<button data-act="edit">Edit</button><button data-act="fork" title="New chat with everything up to here">Fork</button>'}<button data-act="rewind" title="${esc(T('Goes back to before this message: the chat, the files, and everything the AI started after it. You are asked first.'))}">${esc(T('Rewind'))}</button>`;
const isYours = (m) => m?.role === 'user' || (m?.role === 'event' && m.kind === 'steer');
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
    // Steering and added context keep their line. All of them have the buttons of your other messages.
    if (m.kind === 'steer') {
      const at = new Date(m.ts).toLocaleTimeString(timeLocale(), { hour: '2-digit', minute: '2-digit' }); const said = m.steer === 'message'; const row = `<div class="meta"><span>${said ? `${esc(T('Sent while it worked'))} · ` : ''}${at}</span>${ownActs(s)}${branchNav(s, m)}</div>`;
      if (said) return `<div class="sent-mid"><div class="bubble">${userTextHtml(m.content)}</div>${row}</div>`;
      return `<div class="steer-ev">${ic(m.steer === 'inject' ? 'plus' : 'compass', 'inl')}<b>${esc(T(m.steer === 'inject' ? 'Added Context' : 'Steered'))}</b><span class="steer-text notranslate">${esc(m.content)}</span></div>${row}`;
    }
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
    const imgs = (m.attachments || []).filter((a) => a.kind === 'image').map((a) => `<figure class="att-fig"><img src="data:${esc(a.mime)};base64,${esc(a.data || '')}" alt="${esc(a.name)}" title="${esc(a.name)}">${nums?.get(a) ? `<figcaption>${esc(T('Image {0}', nums.get(a)))}</figcaption>` : ''}</figure>`).join('');
    const files = (m.attachments || []).filter((a) => a.kind !== 'image').map((a) => `<span class="file-pill">${ic(a.kind === 'video' ? 'film' : a.kind === 'audio' ? 'music' : 'file', 'inl')} <span class="notranslate">${esc(a.name)}</span>${a.kind === 'video' && a.duration > 0 ? ` · ${fmtClock(mediaLen(a.duration))}` : ''}${a.kind === 'audio' ? soundInfo(a) : ''}${a.kind === 'text' ? textInfo(a) : ''}${a.kind === 'video' && a.fps && a.frames?.length ? ` · <button type="button" class="pill-link" data-frames="${esc(m.id)}|${esc(a.id || '')}">${esc(many(numberedFrames(a).length, '1 frame', '{0} frames'))}</button>` : ''}${a.soundPic ? ` · <button type="button" class="pill-link" data-soundpic="${esc(m.id)}|${esc(a.id || '')}">${esc(T('Sound Picture'))}</button>` : ''}</span>`).join('');
    // What it quoted (Ask about this / Quote): a line above it, like a reply; a click goes back to where it came from.
    const quotes = (m.quotes || []).map((q, i) => `<button type="button" class="msg-quote" data-quote-go="${esc(m.id)}|${i}" title="${esc(T('Show Where This Is From'))}">${ic('reply')}<span class="notranslate">${esc(quoteLabel(q, 90))}</span></button>`).join('');
    return `${quotes}${imgs || files ? `<div class="attach-thumbs">${imgs}${files}</div>` : ''}
      ${m.content ? `<div class="bubble"${ownText(m) !== m.content ? ` title="${esc(T('The AI reads: {0}', m.content.length > 600 ? `${m.content.slice(0, 600)}…` : m.content))}"` : ''}>${userTextHtml(ownText(m))}</div>` : ''}
      <div class="meta"><span>${new Date(m.ts).toLocaleTimeString(timeLocale(), { hour: '2-digit', minute: '2-digit' })}</span>
        ${ownActs(s)}${branchNav(s, m)}</div>`;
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
  const unfinished = typingNow || !!m.streaming; // (without the typewriter, too: a system set to "no animations")
  const lineLive = state.running.has(s.id) && !shown && !m.error && !m.stopped && s.messages.findLast((x) => x.role !== 'tool') === m;
  if (line) h += lineBlock(line.steps, line.key, { live: lineLive, typing: thinkingNow });
  if (shown) h += `<div class="md body${typingNow ? ' typing-live' : ''}">${withMessage(s, m, unfinished, () => md(unfinished ? holdOpenFence(shown) : shown))}</div>`; // a half-typed closing ``` would show as one more code line
  if (m.quick?.length && s.messages.at(-1)?.id === m.id && !state.running.has(s.id)) h += `<div class="quick-opts">${m.quick.map((o) => `<button class="btn small" data-quick-send="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  if (line?.tail.length) h += lineBlock(joinReads(line.tail), `${m.id}-after`, { live: false });
  for (const tc of m.toolCalls || []) if (!line || !inLine(s, tc)) h += toolCard(s, tc) + dataFlagHtml(toolResult(s, tc));
  const live = liveStatus(s, m);
  if (live) h += `<div class="status-line"><span class="spin" style="animation-delay:-${Math.round(performance.now() % 800)}ms"></span><b class="shimmer" style="animation-delay:-${Math.round(performance.now() % 1600)}ms">${esc(live[0])}</b>${live[1] ? `<span class="st-detail">${esc(live[1])}</span>` : ''}</div>`;  if (m.error) h += `<div class="err">${ic('alert', 'inl')} ${esc(m.error)}</div>`;
  if (m.stopped) h += `<div class="muted" style="font-size:13px">${ic('stop', 'inl')} Stopped. Heckled off stage.</div>`;
  h += turnTasksHtml(s, m); // the task list, pinned under the newest answer
  if (m.deliverables && !m.streaming && !typingNow) h += deliverablesHtml(m.deliverables, { esc, T, ic, view: !onPhone(), undo: !onPhone() && !m.deliverables.undone && !state.running.has(s.id) && s.messages.filter((x) => x.deliverables).at(-1)?.id === m.id });
  if (!m.streaming && !typingNow) h += proofHtml(m) + (onPhone() ? '' : nextStepHtml(s, m)); // (a chat from a PC: its next step is one there)
  if (!m.streaming && !typingNow && traceOpen.has(m.id)) h += turnTrace(s, m).html;
  if (!m.streaming && !typingNow) {
    const isLast = s.messages.filter((x) => x.role === 'assistant').at(-1)?.id === m.id;
    const speed = m.usage ? (m.usage.tps ? ` · ${m.usage.tps} tok/s` : '').replace(/· ([\d.]+) tok\/s/, (_, n) => T('· {0} tok/s', num(n))) : ''; // (42.5 tok/s, 42,5 Tok./s)
    const tokens = m.usage ? ` ${T('· {0} tokens{1}', num((m.usage.prompt || 0) + (m.usage.completion || 0)), speed)}` : '';
    const at = m.ts;
    const age = at ? `<span class="msg-age" data-ts="${at}" title="${esc(new Date(at).toLocaleString(timeLocale()))}">${agoText(at)}</span>` : '';
    h += `<div class="meta"><span><span class="notranslate">${esc(!m.model?.provider || m.model.provider === 'studio' ? T(m.model?.name || '') : m.model?.name || '')}</span>${tokens}</span>${confBadge(m)}<button data-act="copy">Copy</button>${m.content ? '<button data-act="quote" title="Ask about this message in your next one">Quote</button>' : ''}${m.content && !state.running.has(s.id) ? '<button data-act="saveas">Save As…</button>' : ''}${onPhone() && m.content ? `<button data-act="share">${esc(T('Share…'))}</button>` : ''}${hasTrace(s, m) ? `<button data-act="trace" aria-expanded="${traceOpen.has(m.id)}" title="${esc(T('What the AI thought, did and saw, step by step'))}">${esc(T('Trace'))}</button>` : ''}${isLast && !state.running.has(s.id) ? `<button data-act="regen">Retry</button><button class="meta-chev" data-act="regen-with" data-pop title="Retry with Another Model" aria-label="Retry with Another Model">${ic('chev')}</button>` : ''}${state.running.has(s.id) ? '' : '<button data-act="fork" title="New chat with everything up to here">Fork</button>'}${branchNav(s, m)}${age}</div>`;
  }
  return h;
}

const READ_TOOLS = new Set(['lsp', 'repo_map', 'check_packages', 'read_database', 'read_tasks', 'list_dir', 'read_file', 'search_files', 'find_files', 'web_fetch', 'web_search', 'web_interact', FIND_IMAGES_TOOL, 'batch_tools', 'use_skill', 'find_guide', 'find_tool', 'search_chats', 'read_chat', 'read_chat_notes', 'roll_dice', 'flip_coin', 'calculate', 'detect_palette', 'read_image_text', 'look_at_image', 'pick_color', 'listen_to_sound', VIEW_IMAGE_TOOL, READ_ATTACHMENT, COUNT_AND_SORT, CALC_CODE, ...VIDEO_TOOLS]);
// (The video tools only read the chat's own attachments again: never asked about, like search_chats.)
const CLIENT_TOOLS = new Set(['start_session', 'wrap_up', 'mark_chapter', 'hand_off_task', 'todo_write', 'ask_user', 'submit_plan', 'remember', 'schedule_task', 'search_chats', 'read_chat', 'read_chat_notes', 'find_tool', ...MEMORY_TOOLS, 'send_message', 'task_board', 'schedule_wakeup', 'manage_automations', VIEW_IMAGE_TOOL, READ_ATTACHMENT, COUNT_AND_SORT, ...VIDEO_TOOLS]);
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

// A video tool's call in a few words: "clip.mp4 #12 top half", "clip.mp4 #10 → #14", "clip.mp4 2.00s → 3.00s".
function videoArgPreview(tc) {
  const a = tc.args || {};
  const at = (f, t) => (f != null && String(f).trim() !== '' ? `#${String(f).replace(/^#/, '')}` : t != null && String(t).trim() !== '' ? secs(parseFloat(t) || 0).replace(' ', '') : '');
  const when = tc.name === 'inspect_frame' ? at(a.frame, a.time) : [at(a.from_frame, a.from_time), at(a.to_frame, a.to_time)].filter(Boolean).join(' → ');
  return [a.video, when, a.region].filter((x) => x != null && String(x).trim() !== '').join(' ');
}
function argPreview(tc) {
  const a = tc.args || {};
  if (VIDEO_TOOL_SET.has(tc.name)) return videoArgPreview(tc);
  if (tc.name === 'computer') return computerPreview(a);
  return a.command || a.command_args || a.dice || a.expression || a.deck?.title || a.document?.title || a.workbook?.title || a.image || a.path || a.title || a.name || a.pattern || a.query || (tc.name === 'web_search' && searchesText(searchList(a))) || a.url || a.action || a.question || a.text || (a._raw ? String(a._raw).slice(0, 80) : '') || '';
}

// The tool calls a run_code script made (lib/tools/running.js run_code, meta.nestedCalls): one line each, under its card.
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
    return ['run', st ? `${trUi(st[0])} ${trUi(st[1] || '')}`.trim() : T('Working')];
  }
  const answer = [...c.messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content || '';
  const first = String(answer).replace(/[#*_`>]/g, '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  return ['done', first ? first.slice(0, 140) : T('Finished')];
}
// Each step of a turn says what runs where, and gets the others in this project (lib/runningjobs.js).
const othersRunning = new Map(); // chat id -> [entries]
// chats a model starts: public/forkcards.js
const {
  beatRunning, cardAnchor, ensureForkTicker, forkSetup, handOffTool, sessionCard,
} = createForkCards({
  api, approvalContext: (...a) => approvalContext(...a), esc, forkState, ic, isRunning,
  makeSession: (...a) => makeSession(...a), modelInfo, othersRunning, renderAuxPane,
  sendPromptTo: (...a) => sendPromptTo(...a), shownTitle, state, touch, userWords: (...a) => userWords(...a),
  waitFor: (...a) => waitFor(...a),
  live: { get remoteRuns() { return remoteRuns; } },
});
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
  const running = state.running.has(s.id); // (a stopped turn's step keeps its ring, but doesn't turn)
  const row = (t) => `<div class="tt-row st-${esc(t.status || 'pending')}"><span class="tt-mark${t.status === 'in_progress' && running ? ` task-spin"${spinOn()}>` : '">'}${t.status === 'completed' ? ic('tick') : t.status === 'skipped' ? ic('x') : ''}</span><span class="tt-text notranslate">${esc(t.content)}${t.status === 'skipped' && t.reason ? ` <small class="tt-reason">· ${esc(t.reason)}</small>` : ''}</span></div>`;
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
  if (MEMORY_TOOLS.has(tc.name)) return memoryThing(s, tc);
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
  if ((tc.name === 'remember' || tc.name === 'project_memory') && !pending) { const line = memoryLine(tc, res); if (line) return line; }
  if (tc.name === 'sleep_timer' && !pending) return sleepCard(tc, res);
  if (tc.name === 'schedule_task' && !pending) {
    return `<div class="tool-line">${ic('clock', 'inl')}<span>${res?.ok === false ? 'Couldn’t schedule task' : `Scheduled automation: ${esc(String(a.name || ''))}`}</span></div>`;
  }
  if (tc.name === 'delegate_task') {
    const subs = tc.subCalls || [];
    const st = res ? (res.ok === false ? `<span class="t-status bad">${esc(Tl('failed'))}</span>` : `<span class="t-status ok">${esc(Tl('done'))}</span>`) : run ? `<span class="t-status wait">${esc(Tl('working…'))}</span>` : `<span class="t-status bad">${esc(Tl('stopped'))}</span>`;
    const lines = subs.map((c) => (run?.pending.get(c.id) || c.asks?.some((q) => run?.pending.get(q.id)) ? toolCard(s, c)
      : `<div class="sub-line"><span class="t-name">${esc(c.name)}</span><span class="t-arg">${esc(c.preview || '')}</span>${c.done ? (c.ok === false ? `<span class="t-status bad">${esc(Tl('failed'))}</span>` : `<span class="t-status ok">${esc(Tl('done'))}</span>`) : '<span class="t-status wait">…</span>'}</div>`)).join('');
    return `<details class="tool team" ${res ? '' : 'open'}><summary>${ic('cpu', 'inl')} <span class="t-name">${esc(T(a.review ? 'reviewer' : 'helper agent'))}</span><span class="t-arg">${esc(a.review ? T('checking the changed files before the agent finishes') : a.task || '')}</span>${st}</summary>
      <div class="sub-list">${lines || '<div class="sub-line muted">Getting started…</div>'}</div>${res ? `<div class="md team-answer">${md(res.content)}</div>` : ''}</details>`;
  }
  if (tc.name === 'submit_plan') {
    const lastPlan = [...s.messages].reverse().flatMap((x) => (x.toolCalls || []).filter((t) => t.name === 'submit_plan'))[0];
    const actionable = !onPhone() && lastPlan?.id === tc.id && !s.planApproved?.includes(tc.id) && !state.running.has(s.id);
    const notes = actionable ? (s.planNotes?.[tc.id] || []) : [];
    return `<div class="plan-card${actionable ? ' pn-on' : ''}" data-plan="${esc(tc.id)}"><div class="md">${actionable ? planWithNotes(md(a.plan || ''), notes) : md(a.plan || '')}</div>${actionable ? `<div class="pn-hint muted">${esc(T('Click any part of the plan to add a note to it.'))}</div><div class="a-actions" style="display:flex;gap:8px;margin-top:8px"><button class="btn primary small" data-plan-approve="${esc(tc.id)}">${ic('circle-check', 'inl')} Approve & Build It</button>${notes.length ? `<button class="btn small" data-plan-notes="${esc(tc.id)}">${ic('note', 'inl')} ${esc(T('Send My Notes ({0})', notes.length))}</button>` : ''}<button class="btn small" data-plan-revise>${ic('pencil', 'inl')} Suggest Changes</button></div>` : (s.planApproved?.includes(tc.id) ? '<div class="muted" style="font-size:13px">Approved</div>' : '')}</div>`;
  }

  if (FILE_TOOL_NAMES.includes(tc.name) && !pending && res?.studio) return studioCard(res.studio); // the file edit_document or create_pdf saved
  if ((STUDIO_TOOLS.has(tc.name) || VISION_TOOLS.includes(tc.name) || NOTE_TOOLS.has(tc.name) || tc.name === COUNT_AND_SORT || tc.name === 'make_password') && !pending) return res?.studio ? studioCard(res.studio) : studioToolCard(tc.name, res ? (res.ok === false ? 'bad' : '') : run ? 'run' : 'stop', res ? res.content : '');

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
  if (tc.name === 'edit_file') detail = `<pre>${esc(`${a.path}${a.start_line != null && !a.old_string ? `  ${T('(lines {0}-{1})', a.start_line, a.end_line ?? a.start_line)}` : ''}\n${a.old_string ? `${String(a.old_string).split('\n').map((l) => `- ${l}`).join('\n')}\n` : ''}${String(a.new_string || '').split('\n').map((l) => `+ ${l}`).join('\n')}`)}</pre>`;
  else if (tc.name === 'write_file') detail = `<pre>${esc(`${a.path}\n\n${String(a.content || '').slice(0, 4000)}${String(a.content || '').length > 4000 ? '\n…' : ''}`)}</pre>`;
  else if (tc.name === 'run_command') detail = `<pre>${esc(shownCommand(a))}</pre>`;
  else if (tc.name === 'manage_mcp' && a.action === 'add') detail = `<pre>${esc(`${a.url ? `URL ${a.url}` : `> ${[a.command, ...(Array.isArray(a.args) ? a.args : [])].filter(Boolean).join(' ')}`}${a.env && typeof a.env === 'object' ? `\n${T('Variables: {0}', Object.keys(a.env).join(', '))}` : ''}`)}</pre>`;
  else if (tc.name === 'manage_mcp' && a.action === 'connect') { const sv = mcpServersOf(s).find((x) => x.name === a.name); detail = `<pre>${esc(sv ? `${sv.kind === 'stdio' ? '> ' : 'URL '}${sv.command}${sv.source === 'workspace' ? `\n${T('From {0}', sv.file)}` : ''}` : JSON.stringify(a, null, 2))}</pre>`; }
  else detail = `<pre>${esc(ownDetail(tc.name, a, ownNow) || callDetail(tc.name, a) || keptThing(s, tc) || JSON.stringify(a, null, 2))}</pre>`;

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
    return `<div class="approval${tc.name === MAKE_TOOL || isOwn(tc.name) ? ' whole' : ''}" data-tc="${esc(tc.id)}"><div class="a-title">${dlWarn ? `${ic('alert', 'inl')} Download / Install Confirmation Required` : `${iconHtml} ${esc(T('The agent wants to {0}', wants))}`}</div>
      ${dlWarn ? '<div class="muted" style="font-size:12px;margin-bottom:6px">Download Guard is enabled: external downloads or package installs always require your explicit OK.</div>' : ''}
      ${dlWarn && tc.needs ? `<div class="a-why">${ic('download', 'inl')}<span>${esc(T('This needs FFmpeg, a free program for sound and video. It is downloaded once (about {0} MB) and kept in Comedy Harness’s folder.', tc.needs.megabytes))}</span></div>` : ''}
      ${dlWarn && isFileFetch(a.command) ? `<div class="a-why">${ic('folder', 'inl')}<span>${esc(T('What it downloads goes into a new folder of its own in this chat’s scratchpad, not into your project.'))}</span></div>` : ''}
      ${tc.fromCode ? `<div class="a-why">${ic('code', 'inl')}<span>${esc(T('The code above asks for this, and waits for your answer.'))}</span></div>` : ''}
      ${tc.mustAsk || isOwn(tc.name) ? `<div class="a-why">${ic('alert', 'inl')}<span>${esc(T(MUST_ASK_TEXT[tc.mustAsk || 'own'] || MUST_ASK_TEXT.form))}</span></div>` : ''}
      ${detail}
      <div class="a-actions"><button class="btn primary small" data-approve="once">Allow Once</button>
      ${dlWarn || site === '?' || tc.mustAsk || tc.each || oneCallOnly(tc.name, a) || asksEachTime(tc.name, permOf(s)) ? '' : `<button class="btn small" data-approve="always">${esc(always)}</button>`}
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
    ${res ? `<pre>${esc(res.content)}</pre>` : ''}</details>${codeAsks(s, tc, run)}${checksHtml(tc, res)}${appView}${presentedFilesHtml(res?.presentedFiles)}${mediaCardsHtml(res?.media)}`;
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
  const bar = `<div class="md-bar">${ic(MEDIA_ICON[m.kind] || 'file', 'md-ic')}<div class="pf-text"><span class="pf-name notranslate" title="${esc(p)}" data-keep="title data-tip">${esc(m.name || baseName(p))}</span><span class="pf-meta notranslate">${esc(meta)}</span></div>${m.kind === 'model' ? `<button class="pf-reveal md-turn" type="button" data-md-turn="${esc(p)}">${ic('box')}<span>${esc(T('View in 3D'))}</span></button>` : ''}${onPhone() ? phoneFileButtons(p) : `<button class="pf-reveal" type="button" data-pf-reveal="${esc(p)}">${ic('folder')}<span>${esc(T('Show in Folder'))}</span></button>`}</div>`;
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
// The speeds a click on "1×" goes through, and the keys of a player that has the focus (its Play button after a click
// counts): ← and → jump 5 seconds.
const MEDIA_RATES = [1, 1.5, 2];
// the controls of videos: public/playerbar.js
const { mdfToggle, mdfWake, syncPlayer } = createPlayerBar({
  drawWave, fmtClock, ic, MEDIA_RATES, mediaBlobs, mediaEls, mediaLen, mediaUrl, viewPicture,
});
document.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || document.fullscreenElement) return;
  const el = e.target.closest?.('.md-audio, .md-video')?.querySelector('audio, video');
  if (!el || !Number.isFinite(el.duration)) return;
  e.preventDefault();
  el.currentTime = Math.max(0, Math.min(el.duration, el.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
  syncPlayer(el);
});
document.addEventListener('pointermove', (e) => { const sc = document.fullscreenElement; if (sc?.matches?.('.md-screen.mdf-on') && (e.movementX || e.movementY)) mdfWake(sc); });
document.addEventListener('dblclick', (e) => { const sc = e.target.closest?.('.md-screen'); if (sc && !e.target.closest('.mdf-bottom, .mdf-top, .mdf-big')) mdfToggle(sc); });
let mcpAppFrame = 0;
new MutationObserver(() => { if (!mcpAppFrame) mcpAppFrame = requestAnimationFrame(() => { mcpAppFrame = 0; loadMcpApps(); loadInlineArts(); loadMediaCards(); }); }).observe(document.body, { childList: true, subtree: true });
// MCP servers' questions for you (elicitation): a small form, or a page to open. They come while a reply runs (a
// server's tool asks in the middle of its work); the server waits for the answer, Decline or Cancel. Your
// Elicitation hooks may answer first, and ElicitationResult hooks see what was answered.
// image: its name, or the names of several that are needed together (docker compose up, docker build: lib/dockerneeds.js)
const askImageDownload = (image) => (Array.isArray(image) && image.length > 1
  ? confirmDialog(T('Download these {0} images?', image.length), T('They aren’t on this PC yet: {0}. Together they can be several gigabytes and take a while.', image.join(', ')), T('Yes, Download Them'), T('Cancel'))
  : confirmDialog(T('Download “{0}”?', image), T('A container needs this image, and it isn’t on this PC yet. It can be several gigabytes and take a while.'), T('Yes, Download It'), T('Cancel')));
const elicitSeen = new Set();
let elicitBusy = false;
async function pollElicitations() {
  if (elicitBusy || !state.running?.size || !$('#modal-backdrop')?.classList.contains('hidden')) return;
  let list = [];
  try { list = (await api('/api/mcp/elicitations')).elicitations || []; } catch { return; }
  const e = list.find((x) => !elicitSeen.has(x.id) && (x.kind !== 'call' || (state.running.has(x.session) && Date.now() - x.at > 4000))); // ('call': the AI's code asks, askForCode; here only after a reload)
  if (!e) return;
  elicitSeen.add(e.id); elicitBusy = true;
  if (e.kind === 'secret') { // ask_secret: a password or a key. No hook sees it, and it is not kept in the page.
    try { await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: e.id, ...(await askSecretCard(e, { esc, T, ic, openModal, closeModal })) }) }); } catch { /* the server cancels it after a while */ } finally { elicitBusy = false; }
    return;
  }
  if (e.kind === 'image') { // a container needs an image that isn't here (lib/dockerimages.js)
    const yes = await askImageDownload(e.names || e.name);
    try { await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: e.id, action: yes ? 'accept' : 'decline' }) }); } catch { /* the server cancels it after a while */ } finally { elicitBusy = false; }
    return;
  }
  const own = e.kind === 'call' ? { title: T('The agent wants to {0}', wantsTo(e.name, e.args || {}, MCP_INFO.get(e.name))), body: (callDetail(e.name, e.args || {}) || JSON.stringify(e.args || {})).slice(0, 600), yes: T('Allow Once') } : askWords(e, T, many); // a setting, chats to delete, a file from the web (public/appchanged.js)
  if (own) {
    const yes = await confirmDialog(own.title, own.body, own.yes, T('Cancel'));
    try { await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: e.id, action: yes ? 'accept' : 'decline' }) }); } catch { /* the server cancels it after a while */ } finally { elicitBusy = false; }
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
const isTyping = (m) => typed.has(m) && Math.floor(typed.get(m)) < (m.content || '').length;
const holdOpenFence = (text) => text.replace(/\n[ \t]*(?:`{1,2}|\d{1,3}[.)]?|[-*+=]{1,3}|-#|:{1,3})$/, '\n').replace(/!\[[^\]\n]*(?:\](?:\([^)\n]*)?)?$/, '').replace(/<\/?[a-z][^<>\n]{0,200}$/i, (tag) => (inFence(text) ? tag : '')).replace(/[ \t]*\n+$/, '');
// the lines of thinking and searching above a reply: public/workline.js
const {
  answerParts, hasTrace, inLine, lineBlock, lineOf, shellCardHtml, startersHtml, syncLine, turnTrace,
} = createWorkLine({
  dataFlagHtml, esc, ic, isNoProject, isTyping, md, spinOn, state, toolResult, traceOpen, typed, typedThink,
  updateMessageEl: (...a) => updateMessageEl(...a), userWords: (...a) => userWords(...a),
  live: { get MCP_INFO() { return MCP_INFO; }, get TOOL_DEFS() { return TOOL_DEFS; } },
});
const isThinkTyping = (m) => typedThink.has(m) && Math.floor(typedThink.get(m)) < (m.reasoning || '').length;

// selected text kept while a reply is still being written: public/caret.js
const { restoreSelection, saveSelection } = createCaret();
// replies appear smoothly: public/typewriter.js
const { inFence, placeCaret, scheduleUpdate, updateMessageEl } = createTypewriter({
  $, $$, messageInner, paintLinks, paintPaths, refreshChatFind: (...a) => refreshChatFind(...a), renderLiveHint,
  renderMessages, renderRail, restoreSelection, saveSelection, state, syncLine, toBottom, typed, typedThink,
  updateJumpButtons, waitsForUser: (s, m) => { const run = state.running.get(s.id); return run?.active === m.id && run.pending.size > 0; },
});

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
  manage_mcp: { description: 'MCP (Model Context Protocol) servers: list them (with their tools and state), find one for a service on the official list (query: "notion"), add one (url alone is enough: the server\'s address, like "https://mcp.context7.com/mcp"; or command: the command line from the server\'s README, like "npx -y @modelcontextprotocol/server-memory". name is optional: derived from the url or package when missing. env/headers for its variables), connect (start or restart one; with a url for a server not added yet, it adds it; also allows a project .mcp.json server), or remove one. A server that signs in with OAuth opens the user\'s browser automatically and waits for the sign-in. The user approves before a server starts, and a download asks first. Its tools then work as mcp_<server>_<tool>.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'find', 'add', 'connect', 'remove'] }, query: { type: 'string', description: 'find: the service, like notion or postgres' }, name: { type: 'string', description: 'Short server name, like memory or github (optional: derived from the url or command)' }, command: { type: 'string', description: 'add: the command line that starts it' }, args: { type: 'array', items: { type: 'string' }, description: 'add: arguments, if not in command' }, url: { type: 'string', description: 'add or connect: the server\'s address (Streamable HTTP or SSE); alone it is enough' }, env: { type: 'object', description: 'add: variables, like {"API_KEY": "..."}; only values the user gave you' }, headers: { type: 'object', description: 'add: HTTP headers for a url server, like {"Authorization": "Bearer ..."}; only values the user gave you' } }, required: ['action'] } },
  find_tool: { description: 'Every tool you have, and loading one. With no query (or "all"): the complete list by group, built-in ones and those of REA, MCP servers, plugins and extensions; "all github" or "all <server>" gives one group with what each does. Use that when the user asks what you can do or which tools you have. With words for what you want to do ("apply a patch to several files", "run a server in the background", "make an installer") or exact names separated by commas: the matching tools are added for the rest of this chat, and the result shows how to call them.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Leave out for the whole list' } } } },
  run_e2e: { description: "Run the project's end-to-end tests: plain-language specs in .comedy/tests/<name>.test.md, each step a line like - open /login, - type \"ada@example.com\" into \"Email\", - click \"Sign in\", - see \"Welcome\", - not see \"Error\", - url contains /home, - press Enter, - select \"Red\" in \"Colour\", - check \"I agree\", - wait for \"Done\", - screenshot, - js <expression that must be true>. Header lines: base: http://localhost:PORT, allow: hosts the page may reach (only this PC by default), viewport: 390x844; ## Name starts another test. They run in a headless Chrome or Edge with a throwaway profile; a failed step gives the reason and a screenshot. Start the dev server first (manage_task).", parameters: { type: 'object', properties: { spec: { type: 'string', description: 'One spec (its name, or its file); default: all' }, base: { type: 'string', description: 'Where relative addresses go, when the spec has no base:' }, headed: { type: 'boolean', description: 'Show the browser window' } } } },
  user_browser: { description: "Use the user's own browser (Chrome, Edge, Brave, Opera, Vivaldi or another one based on Chromium, with the Comedy Harness Bridge extension), where they are signed in. The user is asked before every call. action: tabs (list open tabs), open (url in a new tab), navigate (tab to url), back, read (a tab's text and its numbered elements), click (index from read, or selector, or target_text), type (text into index/selector/target_text; submit: true sends the form), scroll (amount in pixels), screenshot (for a model that can see images), eval (JavaScript in the page; returns its value), close. tab: the tab id (default: the active tab). It never types into password fields: the user signs in.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'navigate', 'back', 'read', 'click', 'type', 'scroll', 'screenshot', 'eval', 'close'] }, browser: { type: 'string', description: 'Chrome, Edge…: only when more than one is connected (default: the one used last)' }, tab: { type: 'number', description: 'Tab id from tabs or open (default: the active tab)' }, url: { type: 'string' }, index: { type: 'number', description: 'Element number from read' }, selector: { type: 'string', description: 'CSS selector' }, target_text: { type: 'string', description: 'Visible text of the element' }, text: { type: 'string', description: 'What to type' }, submit: { type: 'boolean' }, amount: { type: 'number' }, code: { type: 'string', description: 'JavaScript for eval' }, max: { type: 'number', description: 'Most characters of text for read (default 12000)' } }, required: ['action'] } },
  run_code: { description: "Code mode: JavaScript that does many steps in one go by calling tools; big results stay in the code and only what you console.log or return comes back to you. The app's tools: `await tools.read_file({ path })` (also list_dir, search_files, find_files, write_file, edit_file, multi_edit, apply_patch, run_command, lsp, web_search, web_fetch, look_at_image, github_prs…; they return text). Every MCP and REA tool: `await servers.<server>.<tool>(input)` (JSON answers come back as objects to filter). Find tools without loading them all: `await listServers()`, `await searchTools('spreadsheet', 'name' | 'description' | 'full')`, `await describeTool(name)`, or `await fs.ls('servers/<server>')` and `await fs.read('servers/<server>/<tool>.js')`. Keep files between runs in workspace/ (`fs.write`, `fs.read`, `fs.readJson`, `fs.ls`), small values with `store(key, value)` / `load(key)`, and reusable functions with `saveSkill(name, code, description)` then `const m = await importSkill(name)`. A call that needs the user's OK asks them, and the code waits for the answer; a no is an error in the code. MCP tools the code names are asked once for the whole run. No file, network or program access except through these. The last expression (or what code with await returns) is the result; names stay between runs in this chat; reset: true starts fresh. private: true shows emails, phone and card numbers to you as tokens like [EMAIL_1] (pass a token to a tool as it is). workflow: run a saved workflow (.comedy/workflows/<name>.js) with input; workflow 'list' lists them.", parameters: { type: 'object', properties: { code: { type: 'string', description: 'JavaScript to run' }, workflow: { type: 'string', description: 'A saved workflow to run instead of code ("list" lists them)' }, input: { type: 'object', description: 'The workflow\'s input (it sees it as input)' }, timeout: { type: 'number', description: 'Seconds before it is stopped (default 60, at most 300)' }, private: { type: 'boolean', description: 'Hide personal data (emails, phone and card numbers) from you as tokens' }, reset: { type: 'boolean', description: 'Forget the variables of earlier runs' } } } },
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
  make_tool: { ...CORE.make_tool },
  web_fetch: { ...CORE.web_fetch },
  web_interact: { ...CORE.web_interact },
  todo_write: { ...TODO_TOOL },
  ask_user: { description: ASK_USER_DESCRIPTION, parameters: ASK_USER_PARAMS }, // public/turnend.js: details, previews, a recommendation, several picks, several questions
  [READ_ATTACHMENT]: { description: READ_ATTACHMENT_DESCRIPTION, parameters: READ_ATTACHMENT_PARAMS }, // public/attachedtext.js: more of a long attached file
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
  project_memory: { ...CORE.project_memory },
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
// The setup guide (public/setup.html in a frame): how to use Ollama, Obsidian and GitHub in Comedy Harness
// (public/useguides.js), each installed from there when it is missing. A card about half as big as the window, like a note
// on top of the app, which stays in sight around it.
function openSetupGuide(page = '') {
  if (document.getElementById('setup-overlay')) return;
  const box = document.createElement('div');
  box.id = 'setup-overlay';
  box.innerHTML = `<div class="guide-card"><iframe title="${esc(T('Setup Guide'))}" src="/setup.html?in=app${page ? `&page=${esc(encodeURIComponent(page))}` : ''}"></iframe></div>`;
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
// Other MCP servers (lib/mcpservers.js): the ones added in Customizations → MCP & Local Models or by an AI with manage_mcp, and a
// project's .mcp.json once the user allowed it. Their tools join the catalog as mcp_<server>_<tool>, per working
// folder (a project's .mcp.json only counts in that project). Every one of them asks before it runs (not in Turbo).
const MCP_INFO = new Map(); // tool name -> { server, label, tool, readOnly } (label: the server's name as a person reads it)
const mcpByWs = new Map(); // folder -> { at, names, servers }
const wsKey = (ws) => String(ws || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
// Loaded at the start of a turn (from the cache on disk: quick), at most every 20 seconds per folder.
const EXT_TOOL_INFO = new Map(); // tool name -> { extension, readOnly }
const extByWs = new Map(); // folder -> { at, tools, commands, panels, virtualModels }
const extToolNames = (s) => extByWs.get(wsKey(s?.workspace))?.tools || [];
const OWN_TOOLS = new Map(); // own_<name> -> the tool an AI made (public/owntools.js)
const ownNames = () => [...OWN_TOOLS].filter(([, t]) => t.on !== false).map(([n]) => n);
const ownNow = (name) => OWN_TOOLS.get(`${OWN}${name}`) || null;
// Where a project's repository is hosted ('github', 'gitlab', 'gitea', or '' when there is none or it is another one): the
// chat gets the tools for that one (public/toolchoice.js).
const codeHosts = new Map();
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
    let names = [...reactTools(s.mode), ...REACT_MORE.filter((n) => (s.activeTools || []).includes(n) || (n === 'read_tasks' && ranHere(s)) || (n === READ_ATTACHMENT && longTexts(s.messages, contextLimit(model)).length > 0)), ...(hasNotes(s) ? ['project_memory'] : [])].filter((n) => TOOL_DEFS[n]);
    names.push(...ownNames().filter((n) => ownHere(s).has(n)));
    if (!webOn()) names = names.filter((n) => !WEB_TOOLS.includes(n));
    if (s.noFolder) names = names.filter((n) => !NEEDS_FOLDER.has(n));
    const cmode = customMode(s);
    if (cmode?.tools) names = names.filter((n) => modeAllowsTool(cmode, n));
    if (skip?.size) names = names.filter((n) => !skip.has(n));
    return names;
  }
  const web = webOn() ? WEB_TOOLS : [];
  // Obsidian note tools only for a message about notes (run.noteTurn), and never for local models: the harness does those steps (autoNotes).
  // (Changing a note is the one thing they do themselves: what to put where is in the user's words.)
  const noteNames = !notes ? [] : model.provider === 'ollama' ? (notes === 'edit' && s.mode !== 'plan' ? NOTE_CHANGE : []) : [...NOTE_READ, ...(s.mode !== 'plan' ? NOTE_WRITE : [])];
  let names = s.mode === 'chat' ? [...web, ...CHAT_MODE_BASE, ...memoryNames(s), ...(ranHere(s) || wantsPastTasks(s.messages, userWords(lastUserMsg(s) || {})) ? ['read_tasks'] : []), ...(chatHasImages(s) ? VISION_TOOLS : []), ...CHAT_MODE_DESKTOP, 'computer', 'screen_capture', ...CHAT_MODE_MEDIA]
    : s.mode === 'plan'
      ? ['list_dir', 'read_file', 'search_files', 'find_files', 'find_tool', 'find_guide', 'batch_tools', 'lsp', 'repo_map', ...web, 'search_chats', 'read_chat', 'read_chat_notes', ...memoryNames(s), ...STUDIO_READ, ...VISION_TOOLS, ...EXTRA_PLAN_NAMES, 'ask_user', 'submit_plan']
      : ['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'run_command', 'find_tool', 'find_guide', 'todo_write', 'ask_user', 'multi_edit', 'apply_patch', 'notebook_edit', 'lsp', 'repo_map', 'run_code', 'run_e2e', ...(state.settings.userBrowser ? ['user_browser'] : []), 'batch_tools', 'manage_task', 'package_app', 'create_artifact', 'create_skill', 'schedule_task', ...web, 'search_chats', 'read_chat', 'read_chat_notes', ...STUDIO_READ, 'start_chess', ...STUDIO_MAKE, ...VISION_TOOLS, ...memoryNames(s), 'enter_worktree', 'exit_worktree', 'monitor', 'schedule_wakeup', ...EXTRA_TOOL_NAMES];

  // The hidden video tools, in every mode, while the chat has a video (a chat from before videos were kept too: the
  // tools then say the original is gone). A sheet of frames is no use to a model that can't see.
  if (chatVideos(s.messages).length) names.push('inspect_frame', 'diff_frames', ...(hasCap(model, 'vision') ? ['scrub_clip'] : []));
  if (chatSounds(s).length) names.push('listen_to_sound'); // the hidden hearing plugin: a sound in this chat to look closer at
  if (longTexts(s.messages, contextLimit(model)).length) names.push(READ_ATTACHMENT); // a long attached file: more of it than the model was shown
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
  if (s.mode !== 'plan') names.push(MAKE_TOOL, ...ownNames()); // what the AIs made themselves, and making one: in every mode that does something
  if (!['chat', 'plan'].includes(s.mode)) names.push('manage_mcp');
  // Local models get Office files built by the harness (autoStudioOffice), so the long file-building tool descriptions stay out of their small context.
  // (The same goes for dice, coins, palettes and text in images: autoStudioQuick does them, exactly.) Dice, the coin and
  // the chess board stay within reach when the chat is about them ("again" after a roll: harnessWanted). The calculator
  // always does: a sum inside a story ("a $40 shirt at 25% off") is not worked out beforehand, and it was searched on the web.
  if (model.provider === 'ollama') names = names.filter((n) => (!STUDIO_TOOLS.has(n) && n !== 'start_chess') || n === 'calculate' || (HARNESS_ACTIONS.includes(n) && harnessWanted(s, n)));
  if (chessLive(s)?.chess.phase === 'play') names = names.filter((n) => n !== 'start_chess'); // one game at a time
  if (!canSaveAny()) names = names.filter((n) => n !== 'remember'); // (Memory Summary and From Chats both turned off)
  const kept = light ? memoryNames(s, { light }) : []; if (light) names = names.filter((n) => (WEB_TOOLS.includes(n) && (n !== FIND_IMAGES_TOOL || wantsPictures(userWords(lastUserMsg(s))))) || n === 'search_chats' || n === 'read_chat' || kept.includes(n) || n === VIEW_IMAGE_TOOL || n === READ_ATTACHMENT || (n === 'calculate' && /\d/.test(userWords(lastUserMsg(s) || {}))) || (HARNESS_ACTIONS.includes(n) && harnessWanted(s, n)));
  if (s.noFolder) names = names.filter((n) => !NEEDS_FOLDER.has(n)); // No project: nothing that needs a working folder
  names = phoneTools(names);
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
// Something ran in this chat before the message that is answered now (the user can start a command on the Terms tab too).
const ranHere = (s) => ranBefore(s.messages) || chatTasks(s).some((t) => t.createdAt < (lastUserMsg(s)?.ts || 0));
// The made ones a chat has in front of it: all, as long as there are a few; then those its message is about.
const ownHere = (s) => new Set(ownFor([...OWN_TOOLS.values()], userWords(lastUserMsg(s) || {})).map((t) => `${OWN}${t.name}`));
function loadedHere(s, model, n) {
  if (n === 'listen_to_sound' || n === VIEW_IMAGE_TOOL || n === READ_ATTACHMENT) return true; // only in the catalog when the chat has a sound / pictures
  if (VIDEO_TOOL_SET.has(n)) return true; // only in the catalog while the chat has a video
  if (n === 'hand_off_task') return true; // only in the catalog once the user asked something while it worked
  if (n === 'sleep_timer' && (state.tasks || []).some((t) => t.sessionId === s.id && t.status === 'running')) return true; // a background task runs here: waiting is everyday
  if (n === 'read_tasks' && ranHere(s)) return true;
  if (n === FIND_IMAGES_TOOL) return !isLocalModel(model) || (s.activeTools || []).includes(n); // local models: when the message asks to see something (TOOL_TRIGGERS)
  if (n === 'wrap_up' || n === 'mark_chapter') return !isLocalModel(model) || (s.activeTools || []).includes(n); // small local models: found by name (the harness writes their recap)
  if (n === 'project_memory' && (!isLocalModel(model) || hasNotes(s))) return true; // (a small model gets it once the project has notes, or when the words ask for it)
  if (CORE_TOOLS.has(n) || NOTE_TOOLS.has(n) || (s.activeTools || []).includes(n) || mcpByWs.get(wsKey(s.workspace))?.always?.has(n) || EXT_TOOL_INFO.has(n)) return true;
  if (OWN_TOOLS.has(n)) return ownHere(s).has(n);
  if (HARNESS_ACTIONS.includes(n)) return true; // (a local model has them only when the chat is about them: toolCatalog)
  return model.provider !== 'ollama' && STUDIO_TOOLS.has(n); // cloud models keep the studio tools they were tuned with
}
// The tools of this chat that are kept back for one that does the same (public/toolchoice.js), each with that one.
const heldTools = (s, all) => heldBack(all, { host: codeHosts.get(wsKey(s.workspace))?.host || '', app: true });
// The tools a chat's turn has called so far (runToolCall): never dropped from the loaded extras in that turn.
const turnUsed = new WeakMap();
// loading tools from REA, MCP servers and extensions: public/toolload.js
const {
  activateTools, catalogLine, ensureMcp, laterTools, loadExtensions, loadMcpTools, loadOwn, loadReaTools, TOOL_GUIDE, toolItems,
  toolsFor, waitForRea,
} = createToolLoad({
  api, codeHosts, OWN_TOOLS, EXT_TOOL_INFO, extByWs, heldTools, loadedHere, MCP_INFO, mcpByWs, mcpServersOf, REA_RISKY_SET, state,
  TOOL_DEFS, toolCatalog, turnUsed, wsKey,
  live: { get REA_NAMES() { return REA_NAMES; }, set REA_NAMES(v) { REA_NAMES = v; } },
});
const loadedGuidance = (tools) => Object.entries(TOOL_GUIDE).filter(([n]) => tools.some((t) => t.function.name === n)).map(([, g]) => g);
function toolsOff(s, model, all) {
  const here = new Set(all); const mode = customMode(s)?.name || MODES[s.mode]?.label || s.mode; const local = model.provider === 'ollama';
  const why = (n) => (WEB_TOOLS.includes(n) && !webOn() ? 'web search is off in Settings' : n === 'user_browser' ? 'your browser is not set up in Settings' : s.noFolder && NEEDS_FOLDER.has(n) ? 'it needs a project folder' : VIDEO_TOOL_SET.has(n) ? 'only while the chat has a video' : n === 'listen_to_sound' ? 'only while the chat has a sound' : n === VIEW_IMAGE_TOOL ? 'only while the chat has pictures'
    : n === 'read_tasks' ? 'once something ran in this chat, or when the message asks about it' : NOTE_TOOLS.has(n) ? (local ? 'the app writes notes itself for models on this PC' : 'only for a message about notes') : (STUDIO_TOOLS.has(n) || n === 'start_chess') && local ? 'the app does these itself for models on this PC, when the message asks' : n === 'screen_capture' ? 'no screen to see from here' : n === 'submit_plan' ? 'only in Plan mode' : ['send_message', 'task_board'].includes(n) ? 'only in a team of helpers' : n === 'hand_off_task' ? 'only when the user asks something else during a job' : ['chat', 'plan'].includes(s.mode) || customMode(s) ? `not in ${mode}` : 'not now');
  return Object.keys(TOOL_DEFS).filter((n) => !here.has(n) && !OLD_TOOLS.includes(n) && !n.startsWith('rea_') && !MCP_INFO.has(n) && !EXT_TOOL_INFO.has(n) && !OWN_TOOLS.has(n)).map((name) => ({ name, why: why(name) }));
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
const SHEET_NOTE = '[The attached picture is a sheet of the pictures found, numbered like the list. Comedy Harness made it for you alone: the user did not send it and cannot see it. Look at it and pick the ones that really match. Then answer with those pictures and a short line, without a word about the sheet, the list or how you chose.]';
// What is shown as interface, as plain Markdown: for copying, Word, PDF and Markdown files.
const plainReply = (m) => plainPictures(withoutUi(m?.content || '', (i) => m.ui?.[i]?.values || {}), pictureInfo);
const factRedo = new Map(); // session id -> names the first draft made up, while that answer is being redone
const answerIds = new Map(); // session id -> the answer being written (its web results are counted: public/searchlimits.js)
// A search of the harness's own, counted for that answer like the model's.
const searchWeb = (s, query, signal) => api('/api/search', { method: 'POST', body: JSON.stringify({ ...(Array.isArray(query) ? { queries: query } : { query }), answer: answerIds.get(s.id), workspace: s.workspace || '', preset: effectivePerm(s).preset }), signal });
const lookupRedo = new Map(); // session id -> the term a reply did not know, while it is answered again from a search
// looking things up before a model answers: public/autolookup.js
const {
  autoRecall, autoSearch, chatSearches, domainAllowed, finishTurnPictures, lookupGap, lookupSearch, nameSources, readChatNotesTool,
} = createAutoLookup({
  contextLimit, api, appendMessageEl, complete: (...a) => complete(...a), dropMessageEl, hasCap, isLocalModel, lookupRedo, memoryWords: (...a) => memoryWords(...a),
  ranHere, scheduleUpdate, searchWeb, state, stripToneTags, studioSay: (...a) => studioSay(...a), toolsFor, touch, uid,
  webOn,
  live: { get userWords() { return userWords; } },
});
// ------------------------------------------------------------------ links in the prompt are opened automatically
// "https://site.org What is this?" just works: the harness opens each link first (any model, tools or not)
// and hands the page to the model next to the question. Models with tools can then click and dig deeper.
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return String(u); } };
// The links of a message, opened before the model answers, moved out of public/app.js: public/openlinks.js
const { autoOpenLinks } = createOpenLinks({
  activeModel, api, appendMessageEl, domainAllowed, dropMessageEl, effectivePerm, hasCap, hostOf, linkState,
  modelInfo, paintLinks, recordToolMeta: (...a) => recordToolMeta(...a), scheduleUpdate, silentShotVision, state, uid, webOn,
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
const uiRule = (s, lean) => (s.subagent || s.automation || promptStyle(state.settings).plain ? [] : [lean ? UI_RULE_LEAN : UI_RULE]);
const NOTE_STYLE_LEAN = '- What you write in the chat (not in files) reads like clear notes in Markdown: a quick question gets a short plain answer; an explanation gets ## headings, bullets with **bold lead-ins**, *italics*, <small>small text</small>, numbered steps, a table to compare, LaTeX for formulas ($...$, $$...$$, the whole expression), a fenced text block for ASCII art or arrow diagrams, a mermaid block for a flowchart.';
// Headings and Lists: Less, in Personalization. The rest of the prompt can't ask for headings then.
const NOTE_STYLE_PLAIN = '- Write in plain paragraphs, sized to the question: a quick question gets a sentence or two. No headings and no bullet points, except when the user asks for a list or needs steps in order. Formulas in LaTeX ($...$, $$...$$), code in a fenced block with its language.';
// What it asks for follows what the user chose in Personalization (public/personalization.js promptStyle).
const craft = (w = promptStyle(state.settings)) => `How to answer well:
- Work out what the user actually wants, including the tone they wrote in. If a request is ambiguous in a way that matters, ask one short question; otherwise make a sensible assumption and say what it was.
- For anything tricky (math, logic, code, multi-step questions), reason it through step by step before answering, and double-check numbers, names, dates and code.
- Lead with the answer, then the useful detail.
${w.paragraphs ? NOTE_STYLE_PLAIN : NOTE_STYLE}
- Code you write should run as-is: complete, idiomatic, with the imports it needs and error handling where it matters.
- Be honest about what you don't know. Never invent facts, quotes, links, APIs or sources.${w.emoji ? '' : "\n- Don't use emoji in your replies."}`;

// parts of what a model is told: public/promptparts.js
const {
  autoCraftGuide, autoGuides, downloadRule, folderLine, guideHints, hiddenRead, modeNotes, triggeredTools, turnStudio,
} = createPromptParts({
  api, appendMessageEl, buildRequest: (...a) => buildRequest(...a), chatHasImages: (...a) => chatHasImages(...a),
  customMode, effectivePerm, hasCap, isNoProject, mcpServersOf, normWs, permOf, scheduleUpdate, skillsUsedIn, state,
  toolCatalog, touch, uid, userWords: (...a) => userWords(...a), useSkill: (...a) => useSkill(...a),
});
function turnMadeFile(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).some((m) => m.studio?.kind === 'file');
}
// ------------------------------------------------------------------ hidden plugins (public/plugins/)
// Never shown: the wordplay decoder ("Chat Gee Pete" = ChatGPT) and joke sense (punchlines, knock-knock turns,
// explaining a joke) read a user message tagged /j or /hj; Big Brain reads every one. Each gets its hidden reading notes.
const HIDDEN_NOTES_FOR = 6; // only the latest few user messages carry notes, to keep long chats light
// Big Brain (public/plugins/bigbrain.js): a small model, or the thinking level at Off or Low, gets the thinking aids.
const weakFor = (s, model) => weakModel(model, s?.think || state.settings.think || 'on');
function hiddenTurn(s) {
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  return lastUser && !s.subagent ? hiddenRead(s, lastUser).turn : null;
}
const jokeRedo = new Map(); // session id -> what the first reply to a joke missed, while it is being redone
const saidRedo = new Map(); // session id -> the tool the first draft only claimed to have used (public/onlysaid.js)
const extraRedo = new Map(); // session id -> the exact result the first reply left out (Extra Response Mode)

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
  if (has('find_tool') && !has('submit_plan')) lines.push(OWN_RULE_LEAN);
  if (has('calculate')) lines.push(CALC_RULE_LEAN);
  if (has(FIND_IMAGES_TOOL)) lines.push(PICTURES_RULE_LEAN);
  if (has('ask_user')) lines.push('- Ask with ask_user only for a decision only the user can make; otherwise keep going until the job is done.');
  if (has('submit_plan')) lines.push('- When you understand the task, call submit_plan once with a numbered plan.');
  lines.push(downloadRule(s, true), DATA_RULE_LEAN);
  if (has('run_command', 'write_file')) lines.push('- Check your work: run it and fix what breaks. Never say it works, or that a file exists, unless a tool result shows it.', LIVE_CHECK_RULE_LEAN);
  if (previewOf(s) && has('web_fetch', 'web_interact')) lines.push(previewRule(previewOf(s), true));
  if (has('edit_file', 'write_file')) lines.push(OPTIMIZE_RULE_LEAN, BUGFIX_RULE_LEAN);
  else if (has('submit_plan')) lines.push(`- ${BUGFIX_RULE_PLAN}`);
  lines.push(promptStyle(state.settings).paragraphs ? NOTE_STYLE_PLAIN : NOTE_STYLE_LEAN, ...uiRule(s, true));
  lines.push('- Reply in the language the user writes in. Never make things up; say plainly when you do not know.');
  if (weakFor(s, model)) lines.push(brainRule({ lean: true }));
  if (!has('submit_plan')) lines.push(REPORT_RULE_LEAN);
  return `You are Comedy Harness, an AI agent working on the user's computer. You get things done with your tools: you look at files, write and change them, and run commands.

Environment: ${envLine(win)}. ${folderLine(s, proj)}${outputNote(s)}

How to work:
${lines.join('\n')}`;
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
// What this PC really has (server: lib/shellfix.js pcTools; formatted in public/os.js, shared with cli.js). Other programs
// have to say it, so the page opens without waiting for it; a request to the model waits (pcKnown).
let pcKnown = null;
function envLine(win) {
  return formatEnvLine(win ? 'win32' : state.info.platform, state.info.pc || {});
}
const guideLine = (more) => `- Step-by-step guides load with find_guide when a job needs one: ${more.guides.join(', ')}.${more.hints.length ? ` This task calls for ${more.hints.map((h) => `"${h}"`).join(' and ')}: load ${more.hints.length > 1 ? 'them' : 'it'} with find_guide before you start.` : ''}`;
function systemPrompt(s, model, tools, instr, later = []) {
  const win = state.info.platform === 'win32';
  const p = []; const w = promptStyle(state.settings);
  const hasWebTool = tools.some((t) => t.function.name === 'web_search');
  const proj = projectForWs(s.workspace);
  const agentTools = tools.some((t) => !WEB_TOOLS.includes(t.function.name) && !['search_chats', 'read_chat', 'read_chat_notes'].includes(t.function.name) && !MEMORY_TOOLS.has(t.function.name));
  const lean = model?.provider === 'ollama' && s.mode !== 'chat' && agentTools;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const asked = lastUser ? userWords(lastUser) : '';
  const uiTurn = !!asked && asked.length < 4000 && (UI_REQUEST_RE.test(asked) || BUILD_APP_RE.test(asked)); // a message about a user interface
  const guides = tools.some((t) => t.function.name === 'find_guide') ? (instr?.guides || []).map((g) => g.name) : [];
  const more = { later, guides, hints: guideHints(s, asked, guides, uiTurn) };
  if (s.mode === 'chat' || !agentTools) {
    p.push(`${w.ownVoice ? 'You are Comedy Harness, a sharp, friendly and witty assistant. Accuracy and clarity come first; a light touch of humor is welcome when it fits, never at the cost of being right.' : 'You are Comedy Harness, a sharp assistant. Accuracy and clarity come first. How you sound is under PERSONALIZATION below.'}\n\n${craft(w)}`);
    if (s.mode !== 'chat' && !hasCap(model, 'tools')) p.push('(Tools are unavailable with this model, so answer from your own knowledge.)');
    if (s.mode === 'chat' && !onPhone() && tools.length && later.length) p.push(`More tools load when you call them by name: ${catalogLine(later)}.`);
  } else if (lean) {
    p.push(leanAgentPrompt(s, model, tools, win, proj, more), ...modeNotes(s));
  } else {
    const has = (n) => tools.some((t) => t.function.name === n);
    p.push(`You are Comedy Harness, an AI agent working on the user's computer through tools. Be genuinely useful and precise; ${w.ownVoice ? 'a light sprinkle of humor in your messages is welcome, never in code or at the expense of clarity.' : 'how you sound in your messages is under PERSONALIZATION below, never in code.'}

Environment: ${envLine(win)}. ${folderLine(s, proj)}${outputNote(s)} Checkout mode: ${s.checkoutMode || 'local'}.

How to work:
- Look before you leap: list_dir / read_file / find_files (by name) / search_files (inside files) before changing files.${has('edit_file') ? `\n${EDIT_RULE}\n${TEST_RULE}` : ''}${has('edit_file') && branchOf(s.workspace) ? `\n${gitRule({ main: turnFor(s).allowMain })}` : ''}
- For multi-step jobs, keep a task list with todo_write and update it as you go. A step that is no longer needed can be taken off or skipped with todo_write (give a skip a short reason).${loadedGuidance(tools).map((g) => `\n${g}`).join('')}${has('find_tool') && later.length ? `\n- Only the everyday tools are loaded. Call any of these by name, or search with find_tool, and it loads for the rest of the chat (find_tool with no query lists every tool you have, for when the user asks): ${catalogLine(later)}.` : ''}${guides.length ? `\n${guideLine(more)}` : ''}
${downloadRule(s, false)}
- After changing code, check your work: run the build, tests or the script when the project has them, and fix what breaks. Never say it works without running it.
${LIVE_CHECK_RULE}${previewOf(s) ? `\n${previewRule(previewOf(s))}` : ''}
${PROOF_RULE}
- If you need a decision only the user can make, use ask_user. Otherwise keep going until the job is done.

${craft(w)}`);
    p.push(...modeNotes(s));
    // Fixing the bugs it comes across, and the report at the end (public/report.js). Plan mode plans the fixes instead.
    if (has('edit_file') || has('write_file')) p.push(OPTIMIZE_RULE, BUGFIX_RULE, REPORT_RULE);
    else if (s.mode === 'plan') p.push(BUGFIX_RULE_PLAN);
  }
  if (onPhone()) p.push(PHONE_NOTE); else if (s.mode === 'chat' || !agentTools) p.push(BUGFIX_RULE_CHAT);
  if (!lean) p.push(...uiRule(s, isLocalModel(model))); // (a local model gets the short version, whatever the mode)
  if (!lean && !w.plain && tools.some((t) => t.function.name === FIND_IMAGES_TOOL)) p.push(PICTURES_RULE);
  if (hasWebTool && !lean) p.push(LOOKUP_RULE); // the lean prompt has its own line
  if (!lean && !['plan'].includes(s.mode) && tools.some((t) => t.function.name === 'find_tool' || t.function.name === MAKE_TOOL)) p.push(onPhone() ? OWN_RULE_PHONE : OWN_RULE);
  if (!lean && tools.some((t) => t.function.name === 'calculate')) p.push(model?.provider === 'ollama' ? CALC_RULE_LEAN.slice(2) : CALC_RULE);
  if (!lean && weakFor(s, model)) p.push(brainRule()); // Big Brain's thinking aid for small models and low thinking levels
  if (hasWebTool && onPhone()) p.push(PHONE_WEB);
  else if (hasWebTool) p.push(`Web & Interactive Browser: you can search with web_search, fetch links/text with web_fetch, and interactively browse websites (navigate, click links/buttons, fill forms, go back, capture screenshots) using web_interact${tools.some((t) => t.function.name === 'web_interact') ? '' : ' (call it by name and it loads)'}. When you need to SEE something rather than read about it (what a thing looks like, a design or UI style the user means, a reference picture), search pictures with web_search type images (you get a picture of the results when you can see), and look at a real site with web_interact screenshot, zoom on details, and resize to mobile or tablet for responsive designs. ${searchRule(state.settings.browserSearch)} Never bypass CAPTCHAs or anti-bot checks; report to the user if a URL is gated. Cite sources as Markdown links.`);
  if (turnLinkPages(s)) {
    const canBrowse = tools.some((t) => t.function.name === 'web_interact');
    p.push(`The user's latest message contains link(s). Comedy Harness already opened them and attached what each page says, so you don't need to fetch them again. Answer from that content: explain what the site or page is, in plain words, and what it's for. If a link FAILED to open, say so plainly (for example: the site doesn't exist, the address is mistyped, or it's down) and still help with what you can tell from the address itself; never invent what a page you couldn't open says.${canBrowse ? ' If the user wants you to do something on the page (click, follow a link, fill a form, look further), use web_interact or web_fetch yourself without asking how.' : ''}`);
  }
  if (turnSearchResults(s)) p.push('Fresh web search results are attached to the user\'s latest message. Base your answer on them over your own memory (they are newer), and cite the sources you use as Markdown links. If they don\'t answer the question, say so.');
  else if (!webOn()) p.push('Web search/internet access is turned off, so answer from your own knowledge and say when something may be out of date.');
  if (tools.some((t) => t.function.name === 'roll_dice')) p.push(model?.provider === 'ollama' ? HARNESS_RULE_LEAN : phoneRule(STUDIO_PROMPT, tools.map((t) => t.function.name)));
  // Chess (public/chess/game.js): the game on the board, so the model never makes moves up in the chat; the one-time
  // offer of a game (autoChess); and no chess played in plain text by a model that can't start a board.
  const chessM = s.subagent ? null : chessMsgOf(s);
  if (chessM && s.messages.length - s.messages.indexOf(chessM) <= 40) p.push(CG.chatNote(chessM.chess, chessName(s, chessM.chess)));
  if (!s.subagent && state.running.get(s.id)?.chessOffer) p.push(CG.CHESS_OFFER_RULE);
  else if (!s.subagent && !chessM && CG.chessTalk(asked, intentText(asked)) && !tools.some((t) => t.function.name === 'start_chess')) p.push(CG.CHESS_TEXT_RULE);
  if (tools.some((t) => t.function.name === 'create_presentation')) p.push(STUDIO_MAKE_PROMPT);
  if (tools.some((t) => t.function.name === 'note_search')) p.push(tools.some((t) => t.function.name === 'note_create') ? NOTE_GUIDE : NOTE_EDIT_GUIDE); // only offered for a message about notes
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
  if (!tools.some((t) => STUDIO_MAKE.includes(t.function.name) || ['write_file', 'create_artifact', 'note_create', 'create_image', 'make_qr', 'create_sound', 'create_video', 'create_3d'].includes(t.function.name)) && !turnMadeFile(s) && !(onPhone() && hasCap(model, 'tools'))) p.push(NO_FILES_RULE); // (a phone: PHONE_NOTE says how a file is made)
  // The short prompt keeps only what a tool-using turn needs; the guides come back when the message calls for them
  // (a tone tag, a pun or a joke). The hidden plugins' notes still go next to each message that has one.
  const heard = lastUser && !s.subagent ? hiddenRead(s, lastUser) : null;
  if (!onPhone()) p.push(mcpLine({ canManage: tools.some((t) => t.function.name === 'manage_mcp') || later.some((t) => t.function.name === 'manage_mcp'), servers: mcpSummary(s) })); // every AI knows what MCP is
  // A built-in server's own short note (CodeGraph in an indexed project: explore first), when its tools are offered.
  for (const x of mcpServersOf(s)) if (x.builtIn && x.instructions && (x.toolDefs || []).some((d) => tools.some((t) => t.function.name === d.name))) p.push(x.instructions);
  if (!lean || toneNote(userWords(lastUser))) p.push(TONE_GUIDE);
  if (!lean) p.push(LANGUAGE_RULE, UNDERSTAND_RULE, HONESTY_RULE, FOCUS_RULE, NAMES_RULE, FACTS_RULE, DATA_RULE); // (DATA_RULE: tool results are data, public/safety.js)
  if (!lean && tools.some((t) => ['write_file', 'edit_file', 'create_image', 'run_command'].includes(t.function.name))) p.push(SWITCH_RULE, ...(onPhone() ? [] : [...(scratchOf(s) ? [scratchRule(scratchOf(s))] : []), ...(notesHere(s, tools) ? [NOTES_RULE] : []), COPY_RULE])); // (a phone has no folders to keep drafts and copies in)
  if (tools.some((t) => MEDIA_SHAPE_TOOLS.has(t.function.name)) && (ratioInfo(s.mediaRatio) || !lean)) p.push(ratioPromptLine(s.mediaRatio)); // the picture and video shape (public/mediaratio.js)
  if (!s.subagent && aiLanguageLine(uiLang())) p.push(aiLanguageLine(uiLang())); // Settings → Language: replies follow the user, this one when unclear
  if (heard?.joking) p.push(...hiddenRules({ joking: true, jokeTurn: !!heard.turn })); // only on a message tagged /j (public/plugins/index.js)
  // Apps ship with update.bat and an installer (package_app writes both): the rule comes with a request to build one
  // (or once package_app is loaded). Plan and Chat mode get their own version. Good UI and big projects are guides
  // now (good-ui, big-projects), named above when the message calls for them and loaded with find_guide.
  const writes = tools.some((t) => t.function.name === 'write_file');
  if (writes && (buildRequest(s) || tools.some((t) => t.function.name === 'package_app'))) p.push(lean ? SHIP_RULE_LEAN : SHIP_RULE);
  else if (!writes && !onPhone() && buildRequest(s)) p.push(s.mode === 'plan' ? SHIP_PLAN_RULE : SHIP_CHAT_RULE);
  if (turnSearchEmpty(s)) p.push(NO_RESULTS_RULE);
  if (hasWebTool || turnSearchResults(s)) p.push(SEARCH_RULE);
  // A question about the AI itself ("can you see my earlier chats?", "what tools do you have?"): what Comedy Harness
  // lets it do, so it doesn't answer from its training that it can't (public/abilities.js).
  if (lastUser && !s.subagent && asksAbout(userWords(lastUser))) p.push(onPhone() ? PHONE_ABILITIES : abilityNote({ mode: s.mode, tools: hasCap(model, 'tools'), vision: hasCap(model, 'vision'), internet: webOn() && effectivePerm(s).internetAccess !== 'off', folder: !s.noFolder }));
  if (turnRecallLatest(s)) p.push('The user\'s latest earlier chats are attached to their latest message, newest first: [1] is their previous conversation. You can see them, so answer from them: say what [1] was about first (its title and what they asked), then the others if useful. Do not say you cannot see or find earlier chats. Never make up what was said.');
  else if (turnRecall(s)) p.push('Parts of the user\'s earlier chats are attached to their latest message. Answer what they are asking about from those parts. If the parts do not cover it, say you could not find it in earlier chats. Never make up what was said before.');
  else if (tools.some((t) => t.function.name === 'search_chats')) p.push(RECALL_RULE);
  if (onPhone()) phonePrompt(p); // (up to here it is the app's own text; what follows is the user's)
  p.push(...memoryPrompt(s, { lean, small: isLocalModel(model), tools })); // Memory Summary, From Chats and Project Memory, each under its own name (public/memoryturn.js)
  if (!s.subagent && vaultBriefs.get(s.id)) p.push(vaultBriefs.get(s.id)); // the project's notes in Obsidian (loadProjectBrief)
  if (agentTools && !s.noFolder && projectDocs.get(s.id)) p.push(projectDocs.get(s.id)); // the folder's Markdown files (loadProjectDocs)
  // The project's own rules (COMEDY.md / AGENTS.md, project and custom rules). Skills are not listed here: the guide
  // line above names them, and a sub-folder's own AGENTS.md arrives with the first tool result inside that folder.
  const instrText = instr?.content;
  if (instrText) p.push(`Project & Customizations instructions (${instr.name}):\n${instrText}`);
  if (OUTPUT_STYLES[state.settings.outputStyle]) p.push(OUTPUT_STYLES[state.settings.outputStyle]); // Settings → General → Output Style (the CLI's /style)
  if (s.summary) p.push(`Summary of the earlier part of this conversation (older messages were compacted):\n${s.summary}`);
  // Kept word for word at the compactions: the user's own words, the rules handed over in tool results, the chat's
  // notes (public/chatnotes.js). Only a compaction changes them, so the prompt stays the same between compactions.
  const kept = compactExtras({ asked: s.asked || [], rules: s.keptRules || [], notes: s.compactNotes || null });
  if (kept) p.push(kept);
  // How the user wants to be written to and spoken of, last of all: nearest to the chat, and over what stands above. Built
  // again for every request, so a compaction can't take it away (personalizationNote says it once more in buildMessages).
  p.push(personalizationPrompt(state.settings));
  // ReAct (public/react.js): a model without native tool calling gets the JSON decision protocol for its everyday
  // set; a tool-calling model with no thinking mode turned on gets one line to think out loud before each call.
  if (!hasCap(model, 'tools') && ['agent', 'goal', 'boost'].includes(s.mode) && tools.length) p.push(reactSystem(tools));
  else if (tools.length && hasCap(model, 'tools') && ['agent', 'goal', 'boost'].includes(s.mode) && !(canThink(model) && effortFor(s) !== 'off')) p.push(lean ? REACT_RULE_LEAN : REACT_RULE);
  return p.join('\n\n');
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

// Turns stored messages into the provider's wire format.
function buildMessages(s, model, sys) {
  const msgs = s.messages.filter((m) => !m.hidden && m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
  const lastUser = msgs.map((m) => m.role).lastIndexOf('user');
  const out = [{ role: 'system', content: sys }];
  const answered = new Set(msgs.filter((m) => m.role === 'tool').map((m) => m.toolCallId));
  const found = turnSearchResults(s); // automatic search results go right next to the question
  const pages = turnLinkPages(s); // so do the pages behind links the user pasted
  const recalled = turnRecall(s); // and matching parts of earlier chats
  const ranEarlier = turnPastTasks(s); // and what ran before, when the question is about that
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
      if (idx === lastUser && (s.subagent || s.automation || needsDate(said, { chat: talk }) || turnSearchResults(s))) text += `\n\n${dateNote(new Date(), said)}`; // (what was found on the web is newer than what the model knows)
      if (idx === lastUser && checkIn(s)) text += `\n\n${checkIn(s)}`; // (a friend asks how it went: public/memorysummary.js)
      if (idx === lastUser && lookupRedo.has(s.id)) text += `\n\n${lookupNote(lookupRedo.get(s.id))}`;
      if (idx === lastUser && jokeRedo.has(s.id)) text += `\n\n${redoNote(jokeRedo.get(s.id))}`;
      if (pages && idx === lastUser) text += `\n\n${pagesNote(pages)}`;
      if (idx === lastUser && !(m.attachments || []).some((a) => a.kind === 'text')) { const more = laterPlaces(s.messages, contextLimit(model), said); if (more) text += `\n\n${more}`; } // (a question about a long file from before)
      if (idx === lastUser && !s.subagent && asksForUi(userWords(m))) text += `\n\n${UI_NOTE}`; // "a calculator right here in the chat"
      if (idx === lastUser && webOn() && hasCap(model, 'tools') && picturesForEach(userWords(m))) text += `\n\n${WITH_PICTURES_NOTE}`; // "… with a photo of each"
      if (found && idx === lastUser) text += `\n\n${searchNote(found)}`;
      if (idx === lastUser) for (const ev of s.messages.slice(s.messages.indexOf(m) + 1)) if (ev.kind === 'pictures' && ev.ok) text += `\n\n${picturesNote(ev.summary)}${ev.shot && hasCap(model, 'vision') ? `\n${SHEET_NOTE}` : ''}`;
      if (idx === lastUser && factRedo.has(s.id)) text += `\n\n${factRedoNote(factRedo.get(s.id))}`;
      if (idx === lastUser && saidRedo.has(s.id)) text += `\n\n${onlySaidNote(saidRedo.get(s.id))}`;
      if (idx === lastUser && !s.subagent) { const its = () => toolCatalog(s, model); const own = (s.mode === 'chat' && cantNote(userWords(m), its, onPhone() ? 'phone' : 'window')) || guideNote(userWords(m), its, appName()); if (own) text += `\n\n${own}`; } // ("remind me at 5" where there is no tool for it, "what does Turbo do?")
      if (recalled && idx === lastUser) text += `\n\n${recallNote(recalled, !!turnRecallLatest(s))}`;
      if (ranEarlier && idx === lastUser) text += `\n\n${pastTasksNote(ranEarlier)}`;
      if (m.harnessSaid && idx === lastUser) text += `\n\n${m.harnessSaid}${extraRedo.has(s.id) ? `\n\n${extraRedoNote(extraRedo.get(s.id))}` : ''}`; // Extra Response Mode: what the harness found, for the model to say
      else if (extraRedo.has(s.id) && idx === lastUser) text += `\n\n${extraRedoNote(extraRedo.get(s.id))}`;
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
          : `${shotHead(shotMsg.toolName, { shown: true })}${shotMsg.shotSight ? shotVisionText(shotMsg.shotSight, { native: true, source: shotMsg.toolName || 'screenshot' }) : ''}`;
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
  const personal = s.subagent ? '' : personalizationNote(state.settings, { said: userWords(lastUserMsg(s)) }); // (a helper writes to its lead)
  if (personal) out[out.length - 1] = withNote(out.at(-1), personal);
  return out;
}

// What the user wrote while this turn worked and the AI has read (deliverSteer), the context left out.
const sentMeanwhile = (s) => s.messages.slice(s.messages.map((m) => m.role).lastIndexOf('user') + 1).filter((m) => m.role === 'event' && m.kind === 'steer' && m.steer !== 'inject').map((m) => String(m.content || ''));
// pictures and video frames for a model: public/modelpictures.js
const {
  attachmentText, drawSheet, mediaOpts, prepareVideoSheets, toolResultsShown, turnAnchor, withNote,
} = createModelPictures({
  contextLimit, hasCap, HIDDEN_NOTES_FOR, sentMeanwhile, state, userWords: (...a) => userWords(...a),
});

// ---- cloud providers. Three wire formats cover every provider in providers.js (OpenAI, Anthropic, Responses). Which one a
// model needs is chosen in streamCloud (public/replystream.js).
// The tools as they go on the wire: schemas compacted for the model (public/schema.js: tiny for local models, lean
// for cloud ones). Everything else (call repair, find_tool, the prompt's catalog) keeps the full definitions.
const wireTools = (tools, model) => compactTools(fitTools(tools, model, hasCap(model, 'vision')), schemaProfile(model, state.settings.schemaProfile));
// reading a reply as it comes in: public/replystream.js
const {
  callIdFor, cloudPost, complete, durableFor, noteUsage, postStream, readLines, rescueTextToolCalls, sseData,
  streamCloud, streamReact,
} = createReplyStream({
  api, chatOf, effortFor, hasCap, hooks, isLocalModel, loadModels, OLLAMA_KEEP, ollamaCap, ollamaCtx, ollamaLoaded,
  photos, physicalModelFor, physicalModels, renderLiveHint, scheduleUpdate, state, streamOllama, streamOpenAI,
  telemetryHeaders: (...a) => telemetryHeaders(...a), updateMessageEl, wireTools, withEffort,
});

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
    s.messages.push({ id: uid(), role: 'event', kind: 'spendcap', content: 'Spend cap reached. This chat is paused: raise the cap in Settings, or switch to a local model.', detail: spendLine(status, T), ts: Date.now() });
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
  if (!s.subagent) answerIds.set(s.id, uid());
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
  updateComposer(); // flip Send -> Stop immediately before awaiting runtimeBegin so there is no pre-flight idle gap
  if (state.current?.id === s.id && s.todos?.length) renderAuxPane(); // (a plan from before: the step it goes on with turns from now on)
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
    // The whole folder at the turn's start (lib/snapshots.js), so /rewind also undoes what commands change. Only asked
    // for here (wait: false): the server takes it while the model reads the message, and everything that can change a
    // file waits for it there (afterTurnStart in server.js).
    run.snapTurn = [...s.messages].reverse().find((x) => x.role === 'user')?.id || '';
    run.snapStart = !resume && s.workspace && run.snapTurn ? api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn: run.snapTurn, phase: 'start', wait: false }) }).catch(() => null) : null;
  }
  updateComposer(); renderSidebar();
  const instr = await loadInstructions(s);
  instrSeen.set(s.id, instr);
  // The project's notes in Obsidian (what it is, how the user likes to work, the latest work), and the memories as they are now.
  await Promise.all([loadProjectBrief(s, model), loadMemory(s)]);
  // A local model's window on this PC (ollamaLimits) is usually in by now; the first turn after a start waits for it a little.
  if (model.provider === 'ollama' && state.models.limitsReady) await Promise.race([state.models.limitsReady, new Promise((r) => setTimeout(r, 3000))]);
  if (model.provider === 'ollama') await refreshOllamaLoaded(); // what is loaded now, so a request that fits reuses it (ollamaCtx)
  let current = null;
  // A crash mid-reply loses at most ~2 seconds. Every other tick, the beat that keeps this window's lease on the turn:
  // lost = another window adopted it (this one lets go); stopping = Stop was pressed in another window.
  let beats = 0;
  const autosave = setInterval(() => {
    if (run.lost) return;
    saveMeanwhile(s);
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
    if (!resume) delete lastUserMsg(s)?.harnessSaid; // (from the answer that is written again)
    await prepareTurn({
      isWake: () => !!lastUserMsg(s)?.wake,
      jokeTurn: () => hiddenTurn(s),
      openLinks: () => autoOpenLinks(s, run),
      sayLang: async () => { if (!s.subagent) sayLangs.set(s.id, await sayLangFor(lastUserMsg(s)?.slash ?? quickText(s))); },
      quickAnswer: () => autoStudioQuick(s, model, run),
      searchFirst: () => autoSearch(s, model, run),
      recall: () => autoRecall(s, model, run),
      notes: () => autoNotes(s, model, run),
      office: () => autoStudioOffice(s, model, run),
      projectFolder: () => autoProjectFolder(s, model, run),
      preview: () => loadPreview(s),
      canTools: () => hasCap(model, 'tools') || (['agent', 'goal', 'boost'].includes(s.mode) && !isVirtualModel(model)), // (a model without native tools works in the agent modes through JSON decisions)
      mcp: () => ensureMcp(s), // (from the cache on disk)
      ownTools: () => loadOwn(),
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
          ? `${result.output}${shotComes(tc.name)}`
          : result.shotSight
            ? `${result.output}${shotVisionText(result.shotSight, { native: false, source: tc.name })}`
            : `${result.output}\n\n(This model cannot see images: answer from the page text above.)`;
      }
      s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: tc.name, content: phoneSaid(tc.name, result.output), ok: result.ok, ts: Date.now(), ...(typeof result.ms === 'number' ? { ms: result.ms } : {}), ...(result.meta?.ranAs ? { ranAs: result.meta.ranAs } : {}), ...(result.studio ? { studio: result.studio } : {}), ...(result.shot ? { shot: result.shot } : {}), ...(result.soundShot ? { soundShot: true } : {}), ...(result.sleep ? { sleep: result.sleep } : {}), ...(result.undo ? { undo: result.undo } : {}), ...(result.shotSight ? { shotSight: result.shotSight } : {}), ...(result.shot && result.shotNote ? { shotNote: result.shotNote } : {}), ...(result.mcpApp ? { mcpApp: result.mcpApp } : {}), ...(result.webImages ? { webImages: result.webImages } : {}), ...(result.viewImage ? { viewImage: result.viewImage } : {}), ...(result.inlineArt ? { inlineArt: result.inlineArt } : {}), ...(diffs.length ? { diff: diffs.join('\n').slice(0, 12000) } : {}), ...(result.skipped ? { skipped: true } : {}), ...(result.notNeeded ? { notNeeded: true } : {}), ...(signs.length ? { flagged: signs } : {}), ...(Array.isArray(result.meta?.presentedFiles) && result.meta.presentedFiles.length ? { presentedFiles: result.meta.presentedFiles.slice(0, 50) } : {}), ...(Array.isArray(result.meta?.media) && result.meta.media.length ? { media: result.meta.media.slice(0, 20) } : {}) });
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
        const none = quiet || run.extra?.only; // (Extra Response Mode: only the answer is left)
        const tools = none ? [] : toolsFor(s, model, run.skipTools, run.light, run.noteTurn);
        const later = none ? [] : run.light ? [...toolsFor(s, model, run.skipTools, false, run.noteTurn), ...laterTools(s, model, run.skipTools, false, run.noteTurn)].filter((d) => !tools.some((x) => x.function.name === d.function.name)) : laterTools(s, model, run.skipTools, run.light, run.noteTurn); // found with find_tool, or loaded by calling them (light: nobody speaks of them, but one it calls is there)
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
        await pcKnown; // (envLine)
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
      fixNames: (text) => keepToStyle(fixNames(text, nameSources(s)), state.settings, { asked: s.messages.filter((m) => m.role === 'user').map(userWords) }),
      evidence: () => turnEvidence(s),
      redo: (kind, v) => ({ facts: factRedo, extra: extraRedo, said: saidRedo }[kind] || jokeRedo).set(s.id, v),
      recallLatest: () => turnRecallLatest(s),
      webOn: () => webOn(),
      localNote: () => String(lastUserMsg(s)?.localNote || ''), // a file in the folder: read, not searched
      searched: (term) => searchedThisTurn(s, term),
      writeSearches: async (reply) => { const list = await chatSearches(s, model, run); scheduleUpdate(s, reply); return list; }, // (public/searchwords.js)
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
    if (current && run.ac.signal.aborted) { current.streaming = false; current.stopped = true; tidyAnswer(current); if (plainReplies.has(current)) current.content = cleanLeaks(current.content, [], { plain: true }); }
    if (!s.subagent) finishTurnPictures(s, run.ac.signal.aborted);
    if (!s.subagent && run.durable) runtimeEnd(s.id, run.ac.signal.aborted ? 'stopped' : current?.error ? 'error' : 'done');
    // The turn's own span: the model and tool spans the server recorded for it (x-comedy-turn) hang under it in /insights.
    if (!s.subagent && run.telTurn) api('/api/telemetry', { method: 'POST', body: JSON.stringify({ sessionId: s.id, span: { name: 'turn', kind: 'turn', turnId: run.telTurn, startMs: run.telStart, endMs: Date.now(), status: current?.error ? 'error' : 'ok', attributes: { model: `${model.provider}:${model.name}`, stopped: run.ac.signal.aborted } } }) }).catch(() => {});
    factRedo.delete(s.id); saidRedo.delete(s.id);
    jokeRedo.delete(s.id);
    extraRedo.delete(s.id);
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
      if (run.snapTurn && s.workspace) {
        const turn = run.snapTurn; const end = (id, of) => api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn: id, ...(of ? { of } : {}), phase: 'end' }) });
        const ended = Promise.all((run.mids || []).map((id) => end(id, turn).catch(() => {}))).then(() => end(turn)).then(() => noteDeliverables(s, turn)).catch(() => {});
        (state.turnEnds ||= new Map()).set(s.id, ended); // (Rewind waits for it)
      }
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
// making, loading and opening a chat, and turns another window left running: public/openchat.js
const {
  adoptTurns, chatComing, ensureLoaded, letGo, makeSession, newChat, openSession, sendPromptTo,
} = createOpenChat({
  $, activeModel, api, chatProject, clearGhost: (...a) => clearGhost(...a), closeSidebarMobile, follow, isNoProjectWs,
  isRunning, lookAgain, modelInfo, newChatModel, noProjectDir, normWs, orphanDraft, pendingSave, permOf, preloadModel, prepareChat,
  projectForWs, pushNavHistory, queueChanged: (...a) => queueChanged(...a), renderAll, renderAuxPane, renderMessages,
  renderSidebar, restoreDraft, runTurn, saveTimers, settleStale, stashDraft, state, toast, touch, uid, updateComposer,
});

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
  if (/\b401\b|\b403\b|Authentication|unauthori[sz]ed|invalid.{0,20}(api.?key|token)|api.?key/i.test(msg)) return `${msg.replace(/[.\s]+$/, '')}. Check your ${name} API key in Settings → Models & Keys.`;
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
  if (m.role === 'user' && !m.wake && pinTo(el.id, box)) return; // your own message goes to the top of the view
  if (!cameIn(m, isRunning(s.id), box)) toBottom(box);
}

// What "Allow for this chat" remembers: the tool itself, or (for an OK given because of the External files policy)
// the tool reaching outside the working folder, which is what needsApproval checks for.
function grantKey(s, tc) { return approvalKey({ name: tc.name, args: tc.args || {} }, approvalContext(s, tc)); }
// The chat's side of the shared approval rules (public/approval.js): the same rules the server checks.
// The chat's "always allow" grants, and the tools a guide in use this turn lets run without asking (allowed-tools).
const grantsOf = (s) => [...(s.allowedTools || []), ...(state.running.get((s.subagent ? chatOf(s.id) || s : s).id)?.skillAllow || [])];
// A one-time approval for exactly this call (lib/approvals.js): the server runs it only with this.
async function approveCall(s, tc, args, decision, by = 'user') {
  try { return (await api('/api/approvals', { method: 'POST', body: JSON.stringify({ sessionId: (s.subagent ? chatOf(s.id) || s : s).id, tool: tc.name, args, decision, by }) })).id || ''; } catch { return ''; }
}
// Calls that may run at the same time as their neighbours: they only read, and none needs the user's OK (two
// approval cards at once would be confusing). Up to 6 at a time; results go back in the order they were asked for.
const PARALLEL_SAFE = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'web_fetch', 'web_search', FIND_IMAGES_TOOL, 'find_guide', 'use_skill', 'search_chats', 'read_chat', 'read_chat_notes', 'batch_tools', 'read_tasks']);
const parallelSafe = (s, tc) => PARALLEL_SAFE.has(tc.name) && !tc.error && tc.args?._raw === undefined && !needsApproval(s, tc);
// A model step's waits and fallbacks, for the one turn loop's hosts (the chat's turn and its helpers'): the wait for
// the network to come back (public/netretry.js), a pause that Stop ends, the next fallback model not tried yet this
// turn (Settings' fallback list), and what the user is told while it waits.
const netWaitFor = (run, ms) => waitForNet(ms, { signal: run.ac.signal, online: async () => (await api('/api/net?force=1').catch(() => null))?.online === true });
const pauseFor = (run, ms) => new Promise((res, rej) => {
  const stop = () => rej(Object.assign(new Error('Stopped'), { name: 'AbortError' }));
  if (run.ac.signal.aborted) { stop(); return; }
  const onAbort = () => { clearTimeout(tm); stop(); };
  const tm = setTimeout(() => { run.ac.signal.removeEventListener('abort', onAbort); res(); }, ms);
  run.ac.signal.addEventListener('abort', onAbort, { once: true });
});
const nextFallback = (tried) => String(state.settings.fallbackModels || '').split(',').map((x) => modelFromRef(x.trim())).find((m) => m && !isVirtualModel(m) && !tried.has(`${m.provider}:${m.name}`)) || null;
function stepNotice(model, kind, i) {
  if (kind === 'net') toast(T(i.said ? 'The connection dropped mid-reply: going on from where it stopped in {0}s.' : 'The connection dropped: trying again in {0}s.', Math.round(i.ms / 1000)));
  else if (kind === 'busy') toast(T('{0} is busy or rate-limited: trying again in {1}s.', model.name, Math.round(i.ms / 1000)));
}
let computerTouched = false; // a model used the computer: turns end by giving the screen back (helpers use their chat's)
async function executeTool(s, tc, run, asst) {
  // Asked for pictures to look at, small models call the picture mode of web_search (for the AI's own reference): what
  // it wants is find_images, whose pictures it can show.
  if (tc.name === 'web_search' && /^(?:images?|pictures?|photos?)$/i.test(String(tc.args?.type || '')) && searchList(tc.args).length && TOOL_TRIGGERS.some(([n, re]) => n === FIND_IMAGES_TOOL && re.test(lastAsk(s)))) Object.assign(tc, { name: FIND_IMAGES_TOOL, args: { query: searchList(tc.args)[0] } });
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
    // A tool that can't be made like this (something is missing, a mistake in its code): the model hears it, and nobody is asked for a yes.
    if (tc.name === MAKE_TOOL && changesTools(tc.args)) { const bad = (await api('/api/own-tools', { method: 'POST', body: JSON.stringify({ action: 'check', args: tc.args }), signal: run.ac.signal }).catch(() => null))?.problem; if (bad) { r = { ok: false, output: `Error: ${bad}` }; return r; } }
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
document.addEventListener('click', (e) => { passwordClick(e.target, { ask: async (id) => (await api('/api/made-password', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => null))?.value || '', copy: copyPlain, toast }); });
document.addEventListener('click', async (e) => { const b = e.target.closest?.('[data-gh-copy]'); if (b) { if (await copyPlain(b.dataset.ghCopy)) toast(T('Copied')); else toast(T('Couldn’t copy'), true); } });
// Session-scoped recurring loops (cron_create / /loop): stay alive while this chat exists.
const chatLoops = new Map(); // loopId -> { id, chatId, interval, ms, prompt, runs, maxRuns, timer, createdAt }
// sending a tool call to the server: public/toolcalls.js
const {
  askGitHubCli, ghAskCard, recordToolMeta, startSessionLoop, stopSessionLoop, telemetryHeaders, toolPost, turnFor,
  useSkill,
} = createToolCalls({
  $, answerIds, api, appChanged: (...a) => appChanged(...a), artKey: (...a) => artKey(...a), branchChanged: (...a) => branchChanged(...a), chatLoops, chatOf,
  ensureLoaded, esc, executeTool, executeToolInner, ic, isRunning, modelFromRef: (...a) => modelFromRef(...a),
  READ_TOOLS, readLines, renderAuxPane, renderHeader, runSubagent, scheduleUpdate, sendPromptTo, sentMeanwhile,
  showNotification: (...a) => showNotification(...a), shownTitle, state, syncWatchState, toast, touch, turnUsed, uid, waitFor: (...a) => waitFor(...a), waitForShot,
  live: {
    get artVer() { return artVer; }, get downloadsBar() { return downloadsBar; }, get userWords() { return userWords; },
  },
});
// what a tool changed in the app itself: public/appchanged.js
const appChanged = createAppChanged({
  api, chatOf, countTrash: (...a) => countTrash(...a), keepBootChoice, loadModels, moveChatOutOfProjects: (...a) => moveChatOutOfProjects(...a),
  moveChatToProject: (...a) => moveChatToProject(...a), noteModelPicked, patchChatMeta, refreshSessions, refreshUpdateButton, renderAll, renderHeader,
  renderModelButton, renderStatus: (...a) => renderStatus(...a), state, touch, trashChats, watchAutomations: (...a) => watchAutomations(...a),
});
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
// The AI's code needs the user's OK for one call: the usual card comes up under the code, which waits. Your PermissionRequest hooks may answer.
async function askForCode(s, tc, run, asst, ask) {
  if (elicitSeen.has(ask.id)) return; elicitSeen.add(ask.id); // (a window that was reloaded hears everything of the run again, also what is answered already)
  if (!(await api('/api/mcp/elicitations').catch(() => null))?.elicitations?.some((x) => x.id === ask.id)) return;
  const q = { id: ask.id, name: ask.name, args: ask.args || {}, each: ask.each, fromCode: true }; (tc.asks ||= []).push(q); let how = ''; let reason = '';
  try {
    const v = ask.check ? await autoCheck(s, q, run) : null; // (the Auto permission: its safety check first, as for a direct call)
    if (v?.decision === 'deny') { how = 'no'; reason = v.reason; } else if (v?.decision === 'allow') how = 'once'; else {
      const pr = await runHooksFor(s, 'PermissionRequest', { tool_name: q.name, tool_input: q.args });
      how = pr?.decision === 'allow' ? 'once' : pr?.decision === 'block' ? 'deny' : await waitFor(s, q, run, asst);
    }
  } catch { /* Stop */ } finally { tc.asks = tc.asks.filter((x) => x !== q); if (!tc.asks.length) delete tc.asks; scheduleUpdate(s, asst); }
  const said = ['once', 'always', 'no'].includes(how); if (how === 'always' && !q.each) (s.allowedTools ||= []).includes(ask.key) || s.allowedTools.push(ask.key);
  await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: ask.id, action: said ? 'accept' : 'decline', content: { how, reason } }) }).catch(() => {}); // (the run is over)
}
const codeAsks = (s, tc, run) => (tc.asks || []).filter((q) => run?.pending.get(q.id)).map((q) => toolCard(s, q)).join('');
// Tools this page runs itself that change something that stays (memories, automations, the chat's worktree). They follow
// the same rules as the tools the server runs.
const RUNS_HERE = new Set(['remember', 'memory_write', 'memory_forget', 'project_memory', 'schedule_task', 'schedule_wakeup', 'manage_automations', 'enter_worktree', 'exit_worktree']);
// whether a tool may run: public/toolpermit.js
const { approvalContext, autoCheck, extraPermsFor, gateCall, needsApproval, permRule } = createToolPermit({
  activeModel, api, approveCall, askAboutCall, chatOf, CLIENT_TOOLS, complete, effectivePerm, grantsOf,
  inAddedFolder: (...a) => inAddedFolder(...a), isDownloadToolCall, MCP_INFO, modelInfo, permOf, projectForWs,
  REA_RISKY_SET, RUNS_HERE, state, turnFor, userWords: (...a) => userWords(...a), wsKey, isNoProject, attachedHere,
});
// What the chat has attached and this call names, by name: text files for the closed box, pictures, a Word file (only its name here: officeFor reads it).
function attachedHere(s, tc) {
  const chat = chatOf(s.id) || s; const a = tc.args || {}; if (tc.name === CALC_CODE) return attachedFor(chat.messages, a.code); if (['edit_image', 'create_image'].includes(tc.name)) return picturesFor(tc.name, a, picturesOf(chat));
  const f = tc.name === 'create_pdf' ? officeOf(a, chat.messages) : null; return f ? { [f.name]: '' } : {};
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
    return { ok: true, output: list.length ? list.map((l) => `- ${l.id}: every ${l.interval} (${l.runs}/${l.maxRuns} runs): "${l.prompt.slice(0, 120)}"`).join('\n') : 'No active recurring loops in this chat.' };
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
  if (tc.name === 'stop_agent') return executeToolInner(s, { ...tc, name: 'list_agents', ends: true }, run, asst);
  if (tc.name === 'list_agents') { // (public/helpers.js; a helper's own calls carry the chat's id)
    // This chat's helpers, as runSubagentCore records them (in older chats its Git copy's branch is in its first step).
    if (s.subagent) s = chatOf(s.id) || s; const live = () => rewindAll.helpersOf(s.id);
    const list = (s.subagentLogs || []).map((h) => { const on = live().get(h.id); return { id: h.id, name: on?.name || h.role || h.id, task: h.task, status: h.status || 'running', background: !!on, branch: h.branch || (h.steps || []).map((x) => /own Git copy on branch (\S+)/.exec(String(x))?.[1]).find(Boolean), steps: h.steps || [], started: h.started, finished: h.finished, stop: on?.end, running: () => live().has(h.id) }; });
    const others = ((await api('/api/bg').catch(() => null))?.agents || []).map((b) => ({ id: b.id, status: b.status, about: b.prompt }));
    return tc.ends ? stopAgent(list, others, { agent: a.agent }) : listAgents(list, others, { agent: a.agent });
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
  // The tools of RUNS_HERE ask first when the rules say so; the answer for the model when the user said no.
  const refused = async () => (await gateCall(s, tc, run, asst)).refused;
  if (MEMORY_TOOLS.has(tc.name)) return runMemoryTool(s, tc, { signal: run.ac.signal, refused }); // (public/memoryturn.js)
  if (tc.name === 'schedule_task') {
    if (!a.prompt) return { ok: false, output: 'Error: prompt is required: what to do then.' };
    const m = activeModel(); a.name ||= String(a.prompt).replace(/\s+/g, ' ').slice(0, 60);
    const when = scheduleOf(a); // (public/automationtool.js: "weekly", "weekdays", "every 2 hours"… or what is wrong with it)
    if (when.error) return { ok: false, output: `Error: ${when.error}` };
    const no = await refused(); if (no) return no;
    const item = { id: uid(), created: Date.now(), lastRun: Date.now(), name: String(a.name).slice(0, 80), prompt: String(a.prompt), ...when, workspace: s.workspace, permission: permOf(s), model: m ? { provider: m.provider, name: m.name } : null, enabled: true, chat: chatOf(s.id)?.id || s.id };
    await putSettings({ automations: [...(state.settings.automations || []), item] });
    return { ok: true, output: `Scheduled “${item.name}” (${howOften(item)}).` };
  }
  if (tc.name === 'manage_automations') {
    if (['plan', 'chat'].includes(s.mode) && !AUTOMATION_READS(a)) return { ok: false, output: `Error: automations can't be changed in ${s.mode} mode. action list shows them.` };
    const no = await refused(); if (no) return no;
    // What it changes or deletes is kept as it was, for Rewind.
    const before = JSON.parse(JSON.stringify(state.settings.automations || [])); const kept = (r) => { const now = new Map((state.settings.automations || []).map((x) => [x.id, JSON.stringify(x)])); const old = before.filter((x) => now.get(x.id) !== JSON.stringify(x)); return old.length ? { ...r, undo: { automations: old } } : r; };
    return manageAutomations(a, { list: state.settings.automations || [], save: (list) => putSettings({ automations: list }), run: async (id) => { const r = await api('/api/automations/run', { method: 'POST', body: JSON.stringify({ id }) }).catch((e) => ({ ok: false, error: e.message })); setTimeout(watchAutomations, 1500); return r; } }).then(kept);
  }
  if (tc.name === 'send_message' || tc.name === 'task_board') return teamTool(s, tc);
  if (tc.name === 'schedule_wakeup') {
    const chat = s.subagent ? chatOf(s.id) || s : s;
    const min = Math.min(10080, Math.max(1, Math.round(Number(a.minutes) || 0)));
    if (!a.note) return { ok: false, output: 'Error: note is required: what to do then.' };
    const no = await refused(); if (no) return no;
    const at = new Date(Date.now() + min * 60000).toISOString();
    const m = modelInfo(chat.model) || activeModel();
    const item = { id: uid(), created: Date.now(), lastRun: Date.now(), name: T('Wake-Up: {0}', shownTitle(chat.title)).slice(0, 80), prompt: String(a.note).slice(0, 4000), every: 'once', at, time: '09:00', cron: '', workspace: chat.workspace, permission: permOf(chat), model: m ? { provider: m.provider, name: m.name } : null, enabled: true, chat: chat.id, resumeChat: chat.id };
    await putSettings({ automations: [...(state.settings.automations || []), item] });
    return { ok: true, output: `This chat continues by itself at ${momentFor(at)} with your note as the next message (Automations lists it). Comedy Harness has to be running then.` };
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
  if (tc.name === COUNT_AND_SORT) return countAndSort((chatOf(s.id) || s).messages, a);
  if (tc.name === READ_ATTACHMENT) return readAttachment((chatOf(s.id) || s).messages, tc.args, contextLimit(modelInfo(s.model) || activeModel()));
  // (look_at_image and pick_color read the chat's own pictures here; before 2026-12-09 look_at_image went to the
  // server's file-path tool and could not see an attached picture)
  if (tc.name === 'start_chess') return startChessTool(s, tc);
  if ((STUDIO_TOOLS.has(tc.name) || VISION_TOOLS.includes(tc.name)) && !(s.mode === 'plan' && !READ_TOOLS.has(tc.name))) return runStudioTool(s, tc, run, asst);
  if (NOTE_TOOLS.has(tc.name) && !(s.mode === 'plan' && NOTE_WRITE.includes(tc.name))) return runNoteTool(s, tc, run, asst);
  if (s.mode === 'plan') { const why = planProblem(tc.name, a); if (why) return { ok: false, output: `Error: ${why}` }; }
  if (!TOOL_DEFS[tc.name] || (s.mode === 'plan' && !READ_TOOLS.has(tc.name) && !EXTRA_PLAN_TOOLS.has(tc.name) && !(tc.name.startsWith('rea_') && !REA_RISKY_SET.has(tc.name)) && !MCP_INFO.get(tc.name)?.readOnly) || (s.mode === 'chat' && !WEB_TOOLS.includes(tc.name) && tc.name !== MAKE_TOOL && !isOwn(tc.name) && ![...CHAT_MODE_BASE, ...CHAT_MODE_DESKTOP, 'computer', 'screen_capture', 'read_tasks', ...CHAT_MODE_MEDIA].includes(tc.name))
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
  // A call in it that needs a yes asks with the usual card, right there (lib/codecalls.js); a tool an AI made can ask the same way.
  const nestedLive = tc.name === 'run_code' || isOwn(tc.name) ? (call) => { if (call.ask) { askForCode(s, tc, run, asst, call.ask); return; } if (tc.name !== 'run_code') return; const list = (tc.nested ||= []); const i = list.findIndex((x) => x.id === call.id); if (i >= 0) list[i] = call; else if (list.length < 200) list.push(call); scheduleUpdate(s, asst); } : null;
  if (nestedLive && tc.name === 'run_code') tc.nested = [];
  try {
    const turn = turnFor(s);
    // The chat's preset and added folders go along: the server holds the Sandbox and the other hard limits whatever
    // was approved here (lib/accessrules.js toolLimits).
    // grants, hook and mode let the server apply the same rules (public/approval.js) as needsApproval did here.
    const base = { args: a, by: [physicalModelFor(s)?.provider, physicalModelFor(s)?.name].filter(Boolean).join(' '), workspace: s.workspace, sessionId: (s.subagent ? chatOf(s.id) || s : s).id, turn, preset: permOf(s), addedFolders: addedFolders(s), grants: grantsOf(s), hook: tc.hookAllow ? 'allow' : tc.hookAsk ? 'ask' : '', mode: s.mode, local: isLocalModel(physicalModelFor(s)), sight: sightOf(physicalModelFor(s), hasCap(physicalModelFor(s), 'vision'), isLocalModel(physicalModelFor(s))), toolCallId: tc.id, needs: tc.needs?.name || '', runId: !s.subagent && run?.durable ? runIdFor(s.id, asst?.id, tc.again ? `${tc.id}-r${tc.again}` : tc.id) : '' }; // (runId: the server keeps the run going when this window goes away)
    { const given = tc.name === 'create_pdf' ? await officeFor(a, (chatOf(s.id) || s).messages, async (f) => `data:application/octet-stream;base64,${await fileToBase64(f)}`) : attachedHere(s, tc); if (Object.keys(given).length) base.attached = given; }
    if (tc.name === 'manage_chats') await saveNow(chatOf(s.id) || s); // (the server changes the chat as it is saved, and a new one isn't yet)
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
    if (tc.name === 'read_file' && res.ok === false) res.output = `${res.output || ''}${attachedHint((chatOf(s.id) || s).messages, a.path)}`;
    if (tc.name === MAKE_TOOL) { await loadOwn(true); const made = `${OWN}${ownName(a.name)}`; if (OWN_TOOLS.has(made)) activateTools(s, [made]); } // (from the next step on it can be called; also one whose first try failed)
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
    if (res.meta?.webRefs?.length && hasCap(modelInfo(s.model) || activeModel(), 'vision')) { // web_search type images on a phone: a sheet of them, for the model only
      const sheet = await pictureSheet(res.meta.webRefs); if (sheet) { res.shot = sheet; res.shotNote = 'The pictures web_search found just now, numbered like its list. Only you see them.'; res.output += '\n\n(A sheet of them, numbered like this list, comes with the next message.)'; return res; }
    }
    if (res.shot && tc.name !== 'computer') { // (computer tells what is on the screen itself, exactly and at once)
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
      const r = await api('/api/studio/vision', { method: 'POST', big: { images: [{ name, mime: m[1], data: m[2] }], mode: native ? 'companion' : 'full' }, signal: ac.signal });
      return native ? (r?.companion || r?.results?.[0]?.companion || '') : (r?.results?.[0]?.report || '');
    } finally { clearTimeout(timer); signal?.removeEventListener?.('abort', onParent); }
  } catch { return ''; }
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
  if (!model) throw new Error('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.');
  if (model.provider !== 'ollama') {
    Object.assign(reply, { reasoning: '', toolCalls: [], detached: true });
    await streamCloud({ id: '' }, reply, model, messages, [], signal);
    return cleanAnswer(reply.content);
  }
  const payload = { model: model.name, messages, stream: true, keep_alive: OLLAMA_KEEP, options: { num_ctx: chessCtx(model, messages), num_predict: 400 }, ...(hasCap(model, 'thinking') ? { think: false } : {}) };
  ollamaLoaded.set(model.name, payload.options.num_ctx);
  for await (const line of readLines(await postStream('/api/llm/ollama', { path: '/api/chat', payload }, signal))) {
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.error) throw new Error(j.error);
    reply.content += j.message?.content || '';
  }
  return cleanAnswer(reply.content);
}
function chessName(s, g) { if (g?.against) return g.against; const m = chessModel(s, g); // (against: a game opened from a file)
  return m?.label || m?.name || g?.opponent?.name || 'AI'; }
const showChessBoard = (m) => document.getElementById(`m-${m.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
// chess in a chat: public/chesschat.js
const { autoChess, chessReady, chessSlash, postChessBoard, startChessTool } = createChessChat({
  api, appendMessageEl, chessAsk, chessCtx, chessLive, chessOfferedLast, hasCap, lastUserMsg, OLLAMA_KEEP, ollamaLoaded,
  preloading, refreshOllamaLoaded, showChessBoard, state, toast, touch, uid, userWords: (...a) => userWords(...a),
  weakFor,
});

// Studio quick answers, local-model Office file builder, and studio card click handlers (public/studioflow.js)
const { autoStudioQuick, autoStudioOffice, studioClick } = createStudioFlow({
  api: (...a) => api(...a), $, getState: () => state, getSayLangs: () => sayLangs,
  getStudioGuides: () => studioGuides, stripToneTags, userWords: (...a) => userWords(...a),
  harnessSay: (...a) => harnessSay(...a), autoChess: (...a) => autoChess(...a),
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
  stripToneTags, userWords: (...a) => userWords(...a), harnessSay: (...a) => harnessSay(...a),
  hasCap: (...a) => hasCap(...a), toast: (...a) => toast(...a), uid,
  appendMessageEl: (...a) => appendMessageEl(...a), complete: (...a) => complete(...a),
  attachmentText: (...a) => attachmentText(...a),
  turnFor: (...a) => turnFor(...a),
});

// Waiting for an OK, here or on the phone, and the phone’s part of Settings, moved out of public/app.js: public/phoneui.js
const pcPane = createPcPane({ $, api, confirmDialog: (...a) => confirmDialog(...a), esc, ic, loadModels: (...a) => loadModels(...a), openSettings: (...a) => openSettings(...a), state, toast }); // Comedy Chat: the PC whose models it uses
const { waitFor, mountPhone } = createPhoneUi({
  $, agoText, api, chatOf, esc, notify, isTyping: (m) => isTyping(m), scheduleUpdate, showCard, shownTitle, state, timeLocale, toast,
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
function notify(kind, s, text) {
  if (s && !s.subagent) runHooksFor(s, 'Notification', { kind, message: String(text || '').slice(0, 1000) }); // your Notification hooks (not waited for)
  if (state.settings.notify === false) return;
  if (!onPhone() && document.hasFocus() && !document.hidden) return; // (a phone: Android knows whether you are looking)
  const chat = s?.subagent ? chatOf(s.id) || s : s;
  (onPhone() ? phoneNotify : showNotification)({ title: kind === 'ok' ? T('Needs your OK in “{0}”', shownTitle(chat?.title)) : T('Done in “{0}”', shownTitle(chat?.title)), body: text, chat: chat?.id || '', tag: `${chat?.id || ''}-${kind}` });
}

// ---- the desktop app's extras on the page (electron/desktop.js, preload.cjs)
const PAGE_FIND_SKIP = '#find-bar, #boot, svg, script, style, noscript, template, textarea, input, select, option, [hidden], .hidden';
// finding text in the chat or on a page: public/chatfind.js
const { openFind, refreshChatFind, scrollFindMatch } = createChatFind({ $, esc, follow, ic, PAGE_FIND_SKIP, state });
window.comedyFind = openFind;

// ---- terminals (lib/terms.js on the server, public/term.js here)
const terminalsOpen = new Map(); // id -> { el, term, title, kind, exited, ac }
// notifications, the desktop app's extras and terminals: public/desktoppage.js
const { askNotifications, openTerminal, setupDesktopPage, showNotification } = createDesktopPage({
  $, api, autosize, newChat, openSession, openSettings, refreshSessions, renderAuxPane, send, state, terminalsOpen,
  toast, updateComposer,
});
function closeTerminal(id) { const tm = terminalsOpen.get(id); if (!tm) return; tm.ac.abort(); tm.term.dispose(); tm.el.remove(); terminalsOpen.delete(id); $('#main').classList.toggle('has-term', terminalsOpen.size > 0); }

// ---- artifacts
const artVer = new Map(); // file path -> { list: [{ version, content }], i } while an earlier version is shown (a page and a report can share a title)
const artKey = (a) => a?.path || a?.slug || '';
// The version shown (an earlier one while you look back), never written into the chat.
const shownContent = (a) => { const v = artVer.get(artKey(a)); return v ? v.list[v.i].content : a.content; };
// pages, pictures and MCP apps inside a chat: public/inlineapps.js
const {
  addToBox, inlineArtHtml, loadInlineArts, loadMcpApps, loadMdImages, presentedFilesHtml,
} = createInlineApps({
  $, addedFolders: (...a) => addedFolders(...a), api, approvalContext, approveCall, autosize,
  baseName: (...a) => baseName(...a), confirmDialog: (...a) => confirmDialog(...a), esc, fmtBytes, ic, keepDraft,
  MCP_INFO, md, needsApproval, permOf, permRule, state, toast, toolPost, turnFor, uid, updateComposer,
});
const artViewBody = (a) => ({ content: String(shownContent(a) || ''), kind: a.type === 'html' ? 'html' : a.type, title: a.title, runtime: a.type === 'html' });
// chats out to a file and back, and replies as PDF: public/chatexport.js
const { diagramSvgsForExport, fileToBase64, importFiles, saveAsPdf } = createChatExport({ api, applyTheme, loadModels, refreshSessions, state, toast });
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
      { role: 'user', content: `User: ${firstUser.typed ? `${firstUser.typed.slice(0, 200)}\n` : ''}${(firstUser.content || '').slice(0, 800)}\nAssistant: ${reply.slice(0, 600)}` },
    ]);
    const clean = t.replace(/<think>[\s\S]*?<\/think>/g, '').trim().split('\n')[0].replace(/[`*_#]/g, '').replace(/^(title:\s*)/i, '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/^["'“”\s]+|["'“”.\s]+$/g, '').slice(0, 60);
    if (clean && s.title === fallback) { s.title = clean; touch(s, true); if (state.current?.id === s.id) renderHeader(); }
  } catch { /* keep fallback */ }
}

// ------------------------------------------------------------------ undoing the AI's file changes (public/rewind.js)
const { revertFile, rewindChat, openRewind, noteDeliverables, rewindTo, cutFrom, filesSince, putBack } = createRewind({
  all: () => rewindAll,
  api: (...a) => api(...a), esc, ic: (...a) => ic(...a), getState: () => state,
  baseName: (p) => baseName(p), isRunning: (...a) => isRunning(...a), toast: (...a) => toast(...a),
  confirmDialog: (...a) => confirmDialog(...a), openModal: (...a) => openModal(...a), closeModal: (...a) => closeModal(...a),
  touch: (...a) => touch(...a), renderAuxPane: () => renderAuxPane(), renderMessages: () => renderMessages(),
  renderAttachments: () => renderAttachments(), renderQuotes: () => renderQuotes(), renderTokenMeter: () => renderTokenMeter(),
  setComposerText: (...a) => setComposerText(...a), keepBranch: (...a) => keepBranch(...a),
  agoText: (...a) => agoText(...a), uid, stopRun, harnessNudge: (...a) => harnessNudge(...a), composerText: () => $('#input')?.value || '',
});
// Rewind takes back everything that came after a message (public/rewindall.js)
const rewindAll = createRewindAll({
  api: (...a) => api(...a), state, isRunning: (...a) => isRunning(...a), stopRun, trashChats: (...a) => trashChats(...a), filesSince, putBack, loadChat: (id) => ensureLoaded(id), shownTitle, touch: (...a) => touch(...a), toast: (...a) => toast(...a),
  syncWatch: (...a) => syncWatchState(...a), renderHeader: () => renderHeader(), renderAuxPane: () => renderAuxPane(),
  sentAway: (c) => { const x = MCP_INFO.get(c.name); return x ? !x.readOnly : ['user_browser', 'computer', 'web_interact', 'push_notification'].includes(c.name) || (/^(?:github|git)_/.test(c.name) && !READ_TOOLS.has(c.name)); },
});
// The Files tab's newer parts (public/filesmore.js).
const filesCtx = (s) => ({
  api, esc, T, ic, toast, confirmDialog, openModal, closeModal, backdropCloses, fmtBytes, diffHtml,
  branch: state.gitStatus?.branch || '',
  busy: () => isRunning(s.id),
  revealFolder: (dir) => api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: dir, target: 'explorer' }) }).catch((e) => toast(e.message, true)),
  rerender: async () => { await askFilesTab(s); renderAuxPane(); },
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
  const instr = s.mode === 'chat' ? null : await loadInstructions(s); await loadMemory(s);
  await pcKnown;
  const tools = toolsFor(s, model);
  const later = laterTools(s, model);
  tools.later = later;
  const sys = systemPrompt(s, model, tools, instr, later);
  const messages = buildMessages(s, model, sys);
  const wire = tools.length ? wireTools(tools, model) : [];
  const tok = (x) => (x ? estimateTokens(x) : 0);
  const { pick: memPick, saved: savedText, savedCount, chats: memBlock, project: notesText, notesCount } = lastMemory(s); const inSys = (t) => (t && sys.includes(t) ? tok(t) : 0); // (what systemPrompt just put in)
  const parts = {
    rules: sys.includes(instr?.content || '\u0000') ? tok(instr.content) : 0,
    custom: state.settings.instructions?.trim() && sys.includes(state.settings.instructions.trim()) ? tok(state.settings.instructions) : 0,
    personal: hasPersonal(state.settings) ? Math.max(0, tok(personalizationPrompt(state.settings)) - tok(state.settings.instructions?.trim())) : 0,
    saved: inSys(savedText), memories: inSys(memBlock), notes: notesCount ? inSys(notesText) : 0, // (an empty notebook's one paragraph counts as instructions)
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
    [T('Base Instructions'), base], [T('Project Rules and Instructions'), parts.rules], [T('Your Custom Instructions'), parts.custom], [T('Personalization'), parts.personal],
    [T('Memory Summary ({0})', savedCount), parts.saved], [T('Memories ({0})', memPick.items.length), parts.memories], [T('Project Memory ({0})', notesCount), parts.notes],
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
// around sending a message: the queue, your own commands, editing and what could come next: public/sendingaids.js
const {
  answerAsk, clearGhost, editMessage, queueAction, queueChanged, renderQueue, retryWithMenu, runShellEscape, sentAction,
  suggestNext,
} = createSendingAids({
  $, addedFolders: (...a) => addedFolders(...a), api, askMany, askManyAnswer, askManyState, askPicks, autosize,
  complete, confirmDialog: (...a) => confirmDialog(...a), esc, follow, goingIn, grantsOf, ic, isAsleep, isRunning,
  keepDraft, modelKey, permOf, physicalModels, popMenu: (...a) => popMenu(...a), providerName, putDraftOf,
  renderAttachments: (...a) => renderAttachments(...a), renderMessages, renderQuotes: (...a) => renderQuotes(...a), retryAnswer, sendQueued, state, toast, touch,
  turnFor, uid, updateComposer,
  live: { get ghost() { return ghost; }, set ghost(v) { ghost = v; } },
});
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
  if (fromBox) { noteCommand(commandOf(input.value)?.name); if (!isRunning(s.id)) follow.asked = performance.now(); }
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
  if (bang && !onPhone()) { /* (a phone runs no commands: there it is an ordinary message) */ input.value = ''; autosize(); hideSlash(); keepDraft(); await runShellEscape(s, bang.command); return; }
  let memText; // what the user wrote themselves, when a skill or slash command expanded it (auto-memory reads only this)
  const viaStudio = studioSlash(text); const slashWords = viaStudio ? rawInput.replace(/^\/\S*\s*/, '').slice(0, 400) : ''; // (its sentence is English: the language is that of what was typed after it)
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
  // Files the message names that are in the working folder go with it as a note (lib/namedfiles.js): "math.js
  // has a bug" is this folder's math.js, not the mathjs library gemma4:e4b went looking for on the web.
  let localNote = '';
  if (s.workspace && !s.noFolder && /[\w-]\.[A-Za-z]/.test(text)) {
    try { localNote = (await api('/api/fs/named', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, text }) })).note || ''; } catch { /* no note */ }
  }
  const wasEditing = fromBox && !!state.editing;
  if (wasEditing) {
    const i = s.messages.findIndex((m) => m.id === state.editing);
    if (i >= 0) await rewindChat(s, state.editing, { offer: true }); // the files the old answers changed can go back too
    if (i >= 0) cutFrom(s, i); // the old version stays, as a branch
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
  s.messages.push({ id: uid(), role: 'user', content: text, attachments: atts, ts: Date.now(), was: chatNow(s, state.prWatches?.get(s.id)?.number), ...(memText !== undefined && memText !== text ? { memText } : {}), ...(text !== rawInput ? { typed: rawInput.slice(0, 20000) } : {}), ...(viaStudio ? { slash: slashWords, said: await sayLangFor(slashWords) } : {}), ...(hookNote.length ? { hookNote: hookNote.join('\n\n').slice(0, 8000) } : {}), ...(localNote ? { localNote } : {}), ...(boxQuotes.length ? { quotes: boxQuotes.map((q) => ({ ...q })) } : {}) });
  s.model ||={ provider: model.provider, name: model.name };
  noteModelPicked(model); // the next new chat starts with it
  if (fromBox) {
    state.attachments = []; state.quotes = [];
    input.value = ''; autosize(); renderAttachments(); renderQuotes(); hideSlash();
    if (wasEditing) restoreDraft(s); else dropDraft(s.id); // sent: nothing left to keep (after an edit, your parked draft comes back)
  }
  touch(s, true);
  follow.on = false; follow.pin = `m-${s.messages.at(-1).id}`; // sending brings your message to the top, and the answer comes below it
  renderMessages();
  await runTurn(s);
}
// ↑ in an empty box: the message you sent last in this chat, to send again or change. ↑ again: the one before it; ↓ goes
// back towards the newest and then to an empty box. It steps on only while the text is as it was brought back, so in a
// text you are changing the arrows move the cursor as always. (What you typed: the same words as ownText().)
let sentWalk = null; // { id, back, text }
function walkSent(input, step) {
  const s = state.current; if (!s) return false;
  const on = sentWalk?.id === s.id && input.value === sentWalk.text && !!input.value;
  if (on ? input.selectionStart !== input.value.length || input.selectionEnd !== input.value.length : input.value || step < 0) return false;
  const sent = s.messages.filter((m) => m.role === 'user' && !m.wake && (!m.hidden || m.compacted)).map((m) => (m.shell ? `!${m.shell.command || ''}` : String((m.typed?.length !== 200 && m.typed) || m.content || ''))).filter((t, i, all) => t.trim().length > 1 && t !== all[i + 1]);
  const back = on ? sentWalk.back + step : 0;
  if (back >= sent.length) return on;
  clearGhost();
  sentWalk = back < 0 ? null : { id: s.id, back, text: sent[sent.length - 1 - back] };
  input.value = sentWalk?.text || ''; input.selectionStart = input.selectionEnd = input.value.length;
  autosize(); updateComposer(); keepDraft();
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

var ghost = null; // { id: chat id, text, ac } (var: newChat may run before this line on start)

function stopEditing() { state.editing = null; restoreDraft(state.current); updateComposer(); }
function updateComposer() {
  const s = state.current; document.documentElement.classList.toggle('editing-message', !!state.editing); // (a phone shows it above the box: phoneways.js)
  const running = s && isRunning(s.id); document.documentElement.classList.toggle('chat-working', !!running); // (Edit, Fork and Retry are for when it is done: style.css)
  const btn = $('#send-btn');
  const stops = running && !(onPhone() && $('#input').value.trim()); // (on a phone this is the only way to send, so what you typed while it writes is sent, not lost)
  btn.innerHTML = ic(stops ? 'stop' : 'up');
  btn.title = stops ? 'Stop (Esc)' : 'Send (Enter)';
  btn.classList.toggle('stop', !!stops);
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
  if (['roll', 'dice'].includes(cmd)) { const a = arg.replace(/^(?:a |an |the )?(?:dice|die)\b\s*/i, ''); return a ? `Roll ${/^\d+$/.test(a) ? `d${a}` : a}` : 'Roll a die'; }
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
    case '/settings': { openSettings('general'); const f = arg && $('#s-find'); if (f) { f.value = arg; f.dispatchEvent(new Event('input')); } return true; }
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
        s.messages.push({ id: uid(), role: 'assistant', content: `**${T('Loops in This Chat')}**\n\n${loops.map((l) => `- \`${l.id}\` · ${l.interval} · ${l.runs}/${l.maxRuns}: ${l.prompt.replace(/\s+/g, ' ').slice(0, 120)}`).join('\n')}\n\n${T('Stop one with /loop stop id, or all with /loop stop all.')}`, toolCalls: [], model: { name: 'loop' }, ts: Date.now(), direct: true });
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
      if (await copyPlain(last.content)) toast(T('Copied last reply')); else toast(T('Couldn’t copy'), true);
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
        `- ${T('Sent to the model: {0} tokens', num(u.prompt))}${u.cached ? inBrackets(T('{0} of them came from the provider’s cache', num(u.cached))) : ''}`,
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
    case '/customizations': if (arg === 'tools') openTools(); else openCustomizationsModal(arg || 'skills'); return true;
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
    case '/tools': openTools(arg); return true;
    case '/about-me': openPersonalization(); return true;
    case '/memory': {
      const text = /^add\s+([\s\S]+)$/i.exec(arg)?.[1]; if (!text) { await openMemory({ tab: { summary: 'saved' }[arg.toLowerCase()] || ['saved', 'chats', 'project', 'history'].find((x) => x === arg.toLowerCase()) }); return true; }
      const r = await api('/api/memory/saved', { method: 'POST', body: JSON.stringify({ action: 'add', text }) });
      if (r.ok) toast(T('Added to Memory Summary: {0}', r.entry.text.replace(/\s+/g, ' ').slice(0, 80))); else toast(T('That didn’t work: {0}', r.error), true);
      return true;
    }
    case '/recap': openBtw(s, T(RECAP_QUESTION)); return true;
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
      const waterfall = tel?.waterfall?.length ? `\n\n**${T('Timing Waterfall')}**${inBrackets(T('this chat, its last turns'))}\n\n\`\`\`\n${tel.textWaterfall}\n\`\`\`` : '';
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
    case '/think': {
      const raw = String(arg || '').trim().toLowerCase();
      const lvl = raw === 'auto' ? 'on' : raw;
      if (['off', 'on', 'low', 'medium', 'high'].includes(lvl)) { s.think = lvl; touch(s, false, true); renderModelButton(); toast(T('Thinking: {0}', T(EFFORTS.find(([k]) => k === lvl)[1]))); }
      else toast('Use /think off|on|low|medium|high');
      return true;
    }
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
    case '/import': openTransfer('import'); return true;
    case '/folder': chooseFolder(s); return true;
    case '/models': openModels(); return true;
    case '/joke':
      if (extraOn(state.settings) && activeModel()) return `Tell me a joke${uiLang() === 'en' ? '' : ` in ${docLangName(uiLang())}`}. /j`;
      s.messages.push({ id: uid(), role: 'assistant', content: plainJoke(uiLang()), toolCalls: [], model: { name: 'the warm-up act' }, ts: Date.now() }); touch(s); renderMessages(); return true;
    case '/skill-doctor': await skillDoctor(s); return true;
    case '/terminal': await openTerminal(s); return true;
    case '/tasks': state.termsView = 'tasks'; openAux('tasks'); return true;
    case '/e2e': return arg
      ? `Write an end-to-end test spec in .comedy/tests (a <name>.test.md; read the e2e-tests guide first) for: ${arg}. Then make sure the app is running and run it with run_e2e, and tell me what passed and what failed.`
      : 'Run the end-to-end tests with run_e2e (start the app first if it is not running) and tell me what passed and what failed, with the reasons.';
    case '/benchmark': case '/bench': { // how fast is it (lib/benchmark.js): the AI measures, and says what the numbers mean
      const args = readBench(arg); if (!args) { s.messages.push({ id: uid(), role: 'assistant', content: T('What should be measured? A command that ends by itself (`node a.js`), two to compare (`node a.js vs node b.js`), the same before your changes (`node a.js against last commit`), an address (`https://…`), a program (`open notepad`) or models (`model`, `model gemma4:e4b`). `x20` at the end: 20 runs.'), toolCalls: [], model: { name: 'benchmark' }, ts: Date.now() }); touch(s); renderMessages(); return true; }
      return `Use the benchmark tool with ${JSON.stringify(args)} and tell me in a few words what it says.`;
    }
    case '/workflow': { // a saved code-mode workflow (.comedy/workflows/<name>.js): the AI runs it with run_code
      const [wname, ...rest] = arg.split(/\s+/);
      const wl = (await api(`/api/workflows?workspace=${encodeURIComponent(s.workspace || '')}`).catch(() => ({ workflows: [] }))).workflows || [];
      if (!wname || !wl.some((w) => w.name === wname)) {
        s.messages.push({ id: uid(), role: 'assistant', content: wl.length ? `**${T('Workflows')}**\n\n${wl.map((w) => `- \`/workflow ${w.name}\`${w.description ? `: ${w.description}` : ''}`).join('\n')}` : T('No workflows yet. Save one as .comedy/workflows/name.js in the project (JavaScript that calls tools, like run_code).'), toolCalls: [], model: { name: 'workflow' }, ts: Date.now() });
        touch(s); renderMessages(); return true;
      }
      return `Run the workflow "${wname}" with run_code (workflow: "${wname}"${rest.length ? `, input: { "text": ${JSON.stringify(rest.join(' '))} }` : ''}) and tell me what it did.`;
    }
    case '/help': { // written in the app's language (a reply's text is never translated afterwards)
      const groups = groupCommands(allCommands(), commandGroups()).map((g) => `**${T(g.title)}**\n\n${g.items.map((x) => `- \`${x.c}\`${x.also?.length ? inBrackets(x.also.map((a) => `\`${a}\``).join(', ')) : ''}: ${x.own ? x.d : T(x.d)}`).join('\n')}`);
      s.messages.push({ id: uid(), role: 'assistant', content: onPhone() ? groups.join('\n\n') : `${groups.join('\n\n')}\n\n**${T('Mentions:')}** \`@file\`, \`@folder/\`, \`@image\`, \`@artifact:name\`, \`@note:name\`, \`@skill:name\`, \`@rule:name\`, \`@terminal\`, \`@chat:name\`\n\n**${T('Shortcuts:')}** ${[...Object.keys(KEY_ACTIONS).filter((a) => keyText(a)).map((a) => `\`${keyText(a)}\` ${T(KEY_ACTIONS[a].label)}`), `\`Esc\` ${T('Stop the Reply')}`].join(' · ')}\n\n${T('Every shortcut can be changed in Settings → General → Keyboard Shortcuts.')}`, toolCalls: [], model: { name: 'help' }, ts: Date.now() });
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
const PERM_WORDS = 'ask, reads, workspace, sandbox, auto, dontask, turbo';
const commandGroups = () => [...COMMAND_GROUPS, ['saved', 'Saved Prompts'], ['plugins', 'From Plugins, Mods and Extensions'], ['mcp', 'From MCP Servers']];
const commandText = (x) => (x.own ? x.d : T(x.d));
// The two that reach the AI while it is still writing (public/steering.js): on top of the menu then.
const MID_REPLY = ['/steer', '/inject'];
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
// One row of the "/" menu. rest: words that were already typed after the name, kept when it is picked.
const commandRow = (x, rest = '') => `<div class="m-item" data-cmd="${esc(x.c)}"${rest ? ` data-rest="${esc(rest)}"` : ''}><span class="notranslate"><b>${esc(x.c)}</b>${x.also?.length ? ` <i class="m-also">${esc(x.also.join(' '))}</i>` : ''}</span>${x.skill ? `<span class="badge skill">${x.g === 'saved' || x.g === 'plugins' ? esc(Tl('prompt')) : esc(Tl('skill'))}</span>` : ''}<small class="${x.own ? 'notranslate' : ''}">${esc(commandText(x))}</small></div>`;
// the menus of "/" and "@": public/slashmenu.js
const {
  allCommands, commandHint, extCommand, findSkill, looksUnknown, mcpPromptText, modCommand, noteCommand, pickMenuItem,
  showSlash, skillDoctor, stillFits,
} = createSlashMenu({
  $, $$, agoText, api, baseName: (...a) => baseName(...a), commandGroups, commandRow, esc, extByWs,
  formDialog: (...a) => formDialog(...a), hideSlash, hookLists, ic, isRunning, keepDraft, loadExtensions, MID_REPLY,
  mods, pickMention, renderMessages, send, shownTitle, state, toast, TOOL_DEFS, touch, uid, updateComposer, wsKey,
  wsName,
  live: {
    get mentionSeq() { return mentionSeq; }, set mentionSeq(v) { mentionSeq = v; },
    get menuOpen() { return menuOpen; }, set menuOpen(v) { menuOpen = v; }, get pickedAt() { return pickedAt; },
  },
});
// The "@" menu that is open: where its "@" is, what was typed, and how many of each group are shown (Show more).
let menuOpen = null;
let pickedAt = null; // the mention picked last: { start, text }
function hideSlash() { mentionSeq++; menuOpen = null; $('#slash-menu').classList.add('hidden'); }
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
    addText(`terminal:${r.name || mval}`, `[The last ${r.returnedLines} of ${r.totalLines} lines of the user's terminal "${r.name || mval}"${r.cwd ? ` in ${r.cwd}` : ''}${r.truncated ? ', cut short' : ''}]\n${r.text}`);
    return;
  }
  if (mtype === 'chat') {
    try {
      const chat = state.loaded.get(mval) || fromTree(await api(`/api/sessions/${encodeURIComponent(mval)}`));
      // As much of it as fits: up to about a third of the model's window, the rest as a summary. The chip says how much.
      const got = chatText(chat, Math.min(MAX_TEXT, Math.max(6000, contextLimit(activeModel()))));
      addText(`chat:${chat.title || mval}`, got.text, { part: got.summary ? T('the newest {0} of {1} messages, the rest summarized', got.shown, got.total) : got.total === 1 ? T('the whole chat, 1 message') : T('the whole chat, {0} messages', got.total) });
    } catch (e) { toast(T('Couldn’t attach {0}: {1}', shownTitle(state.sessions?.find((x) => x.id === mval)?.title) || T('Untitled'), e.message), true); }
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
  } catch (e) { toast(T('Couldn’t attach {0}: {1}', mval, e.message), true); }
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
    const was = { summary: s.summary || '', hid: msgs.map((m) => m.id) }; s.summary = r.text; // (was: for Rewind)
    draftNotes(s, notes); // (not waited for)
    s.messages.push({ id: uid(), role: 'event', kind: 'compact', content: `Compacted ${msgs.length} messages into a summary${r.by === 'digest' ? ' (the model couldn’t write one, so this is a plain list of what happened)' : ''}`, summary: r.text, was, ts: Date.now() });
    runHooksFor(s, 'PostCompact', { trigger: 'manual', summary: String(r.text || '').slice(0, 8000) }); // (not waited for)
    hooks.emit('compact', { chat: s, auto: false, folded: msgs.length });
    touch(s, true); renderMessages(); renderTokenMeter();
  } catch (e) { toast(`Compaction failed: ${e.message}`, true); }
}
// how full the context is, and a long chat made shorter by itself: public/contextmeter.js
const { autoCompact, renderTokenMeter } = createContextMeter({
  $, activeModel, appendMessageEl, attachmentText, buildMessages, compactLimit, contextLimit,
  draftNotes: (...a) => draftNotes(...a), dropMessageEl, foldTurns: (...a) => foldTurns(...a), hooks, instrSeen,
  keepFromFolded: (...a) => keepFromFolded(...a), laterTools, modelKey, notesAt: (...a) => notesAt(...a), renderAuxPane,
  runHooksFor, scheduleUpdate, shortK, state, summarizeTurns: (...a) => summarizeTurns(...a), systemPrompt, toolsFor,
  touch, uid, usageWords, webOn, wireTools,
});

// Custom modes (lib/modes.js): Markdown files in a project's .comedy/modes or ~/.comedy/modes. The server enforces
// their tools and editPaths on every call (modeToolProblem); the page lists them, filters the tool list the same
// way (modeAllowsTool) and adds the mode's own instructions.
const customModes = new Map(); // folder -> { at, list }
function customMode(s) {
  if (!s?.mode || MODES[s.mode]) return null;
  return customModes.get(wsKey(s.workspace || ''))?.list.find((m) => m.name === s.mode) || null;
}
const toolGlob = (g) => new RegExp(`^${String(g).replace(/[.+^$()|[\]\\{}]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
const modeAllowsTool = (mode, name) => !mode?.tools || mode.tools.some((t) => (/[*?]/.test(t) ? toolGlob(t).test(name) : t.toLowerCase() === String(name).toLowerCase()));

// ------------------------------------------------------------------ attachments (Ollama-style)
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|yaml|yml|toml|ini|cfg|conf|log|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cc|cs|php|swift|sh|bash|ps1|bat|cmd|sql|lua|r|m|vue|svelte|tex|env|gitignore|dockerfile)$/i;
const DOC_EXT = /\.(pdf|docx|pptx|xlsx|odt|odp|ods)$/i;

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
        a.kind = 'text'; Object.assign(a, cutText(text)); keepOffice(a, file);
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
// folders added to a message, and the chips above the message box: public/attachments.js
const {
  addedFolders, addFolder, attachFolder, chatHasImages, chatSounds, inAddedFolder, renderAttachments, soundInfo,
  takeFiles, textInfo,
} = createAttachments({
  $, activeModel, addFiles, api, contextLimit, esc, fmtClock, hasCap, ic, keepDraft, mediaLen, pickFolderNative,
  scratchOf, state, toast, uid,
});

// ------------------------------------------------------------------ import / export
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
    if (m.role === 'user') lines.push(`## ${T('You')}`, '', ownText(m), ...(m.attachments || []).map((a) => `- ${T('Attachment: {0}', a.name)}`), '');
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
  lines.push(markdownMark({ you: T('You'), messages: s.messages, at: new Date(s.updated || Date.now()).toISOString() }));
  download(new Blob([lines.join('\n')], { type: 'text/markdown' }), `${fileTitle(shownTitle(s.title), 'chat')}.md`);
}
// Every kind of file a chat can be saved as here (lib/chatimport.js reads them). chats: the ones in the files.
const CHAT_FILES = '.json,.html,.htm,.md,.markdown,.jsonl,.pgn';

// ------------------------------------------------------------------ dialogs
// Esc and a click outside close every dialog (the Esc key clicks the backdrop). onClose: for one that waits for an
// answer. A form you typed in asks first, in the dialog itself, so nothing typed is lost to a slip of the mouse.
const typedIn = new Set(); // the text fields typed in since the dialog opened
let pressedInside = false; // a drag that starts in the dialog and ends outside (selecting text) is not a click outside
document.addEventListener('pointerdown', (e) => { pressedInside = !!e.target.closest?.('#modal'); }, true);
const unsavedText = () => !!$('#modal .modal-actions .primary') && [...typedIn].some((f) => f.isConnected && f.value.trim() !== String(f.defaultValue || '').trim());
// questions in a window, and menus at a button: public/dialogs.js
const {
  confirmDialog, formDialog, onOutside, placePop, popAt, popMenu, promptDialog, reserveBold,
} = createDialogs({
  $, $$, closeModal, closePop, esc, menuBounds, openModal, toast, typedIn, unsavedText,
  live: { get pressedInside() { return pressedInside; }, set pressedInside(v) { pressedInside = v; } },
});
// The same question inside a dialog that stays open (another entry, another tab): go runs at once when nothing was typed.
function leaveTyped(go) { const gone = () => { $('#modal .modal-ask')?.remove(); return go(); }; $('#modal .modal-ask')?.remove(); return onOutside(gone)({ target: { id: 'modal-backdrop' } }); }
function openModal(html, onMount, { onClose = null } = {}) {
  windowTurn(); // a slower window asked for before this one gives way (public/windowturn.js)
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
  if (!onPhone()) cursorLater(() => ($('#modal [data-cursor]') || $('#modal').querySelector('input:not([type=checkbox]):not([type=radio]),textarea,button.primary'))?.focus({ preventScroll: true }), 30); // data-cursor: what the dialog itself starts on
}
function closeModal() { $('#modal-backdrop').classList.add('hidden'); $('#modal-backdrop').onclick = null; typedIn.clear(); $('#modal').classList.remove('wide', 'lang-modal'); $('#modal').innerHTML = ''; if (staleBehind) { staleBehind = false; renderAll(); } }
// Which list a dialog shows (set by the page that drew it), so Undo can draw it again while it is still open.
const modalShows = (page) => !$('#modal-backdrop').classList.contains('hidden') && $('#modal').dataset.page === page;

// Settings each tab's "Reset to Defaults" puts back. Saved API keys are kept; "Remove" clears one.
const RESETTABLE = {
  // everything the General page saves (checked by scripts/checks/roadmap-part1.test.mjs)
  general: ['defaultWorkspace', 'autoTitle', 'ghostSuggest', 'ghostSuggestLocal', 'showConfidence', 'jokes', 'webSearch', 'notify', 'updateCheck', 'loadingScreen', 'aiBranches', 'midJobSend', 'videoFrames', 'oldPicsOnRequest', 'forkWake', 'ideAutoConnect', 'outputStyle', 'fastModel', 'fallbackModels', 'persistentTerminals'],
  models: ['providerUrls', 'extraModels', 'ollamaUrl', 'contextLength', 'webResults', 'githubUseCli'],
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
// helpers that work together: public/teams.js
const {
  autoProjectFolder, dropEmpty, formTeam, harnessNudge, modelFromRef, teamMail, teamReview, teamTool,
} = createTeams({
  $, api, appendMessageEl, chatOf, complete, dropMessageEl, executeTool, isNoProject, modelInfo, ollama, ollamaCap,
  renderHeader, renderSidebar, scheduleUpdate, state, stripToneTags, toast, TOOL_DEFS, touch, uid,
  userWords: (...a) => userWords(...a),
});

// ------------------------------------------------------------------ /recap and /insights
const RECAP_QUESTION = 'Recap this chat for me: what I asked for, what was done (files changed, commands run), what is finished and what is still open. A few short bullets.';
function insightsReport(r, themes = '') {
  const n = (x) => num(x);
  const table = (head, rows) => (rows.length ? `| ${head[0]} | ${head[1]} |\n|---|---:|\n${rows.map(([k, v]) => `| ${String(k).replace(/\|/g, '\\|')} | ${n(v)} |`).join('\n')}\n` : '');
  return [
    `**${many(r.days, 'Your Chats in the Last Day', 'Your Chats in the Last {0} Days')}**: ${[many(r.chats, '1 chat', '{0} chats'), many(r.userMessages, '1 message from you', '{0} messages from you'), many(r.replies, '1 reply', '{0} replies'), T('about {0} tokens', n(r.tokens)), ...(onPhone() ? [] : [many(r.filesChanged, '1 file changed', '{0} files changed')])].join(' · ')}${r.cost ? ` ${T('Cost reported by providers: ${0}', num(r.cost, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}` : ''}`,
    themes ? `**${T('What They Were About')}**\n${themes}` : '',
    table([T('Tool'), T('Calls')], r.tools), r.failedTools.length ? table([T('Tool That Failed Most'), T('Failures')], r.failedTools) : '',
    table([T('Model'), T('Replies')], r.models), ...(onPhone() ? [] : [table([T('Project'), T('Chats')], r.projects), table([T('Where'), T('Chats')], r.sources)]),
    r.busiestDays.length ? `${T('Busiest Days')}: ${r.busiestDays.map(([d, c]) => `${d}${inBrackets(num(c))}`).join(', ')}` : '',
  ].filter(Boolean).join('\n\n');
}

// ------------------------------------------------------------------ output style, fast mode, keyboard shortcuts
const OUTPUT_STYLES = {
  concise: 'Output style: concise. Short answers: the result and what matters, no preamble, no recap of what you did beyond the report.',
  explanatory: 'Output style: explanatory. As you work, briefly explain why you chose each approach and what the code you write does, so the user learns the codebase. Keep explanations short and next to the work.',
  learning: 'Output style: learning. Help the user learn by doing: for small, meaningful pieces (a few lines of logic), leave a clearly marked TODO(user) with a hint instead of writing it, and explain what they will learn. Do the rest yourself.',
};
// modes, effort and small switches: public/modes.js
const {
  copyLastReply, loadCustomModes, MEDIA_SHAPE_TOOLS, nextMode, openModeMenu, openRatioMenu, renderRatioChip, setMode,
  setRatio, toggleFast,
} = createModes({
  $, activeModel, api, copyPlain, customModes, esc, hasCap, ic, modelFromRef, MODES,
  openCustomizationsModal: (...a) => openCustomizationsModal(...a), PERMS, popMenu, renderHeader, renderModelButton,
  state, toast, touch, wsKey,
});
// A tab of the side panel: shows it, and closes the panel when it is the one that shows already.
const sideTab = (tab) => () => { const panel = $('#side-panel'); if (state.auxTab === tab && panel && !panel.classList.contains('hidden')) $('#toggle-panel')?.click(); else { panel?.classList.remove('hidden'); $(`[data-aux="${tab}"]`)?.click(); } };
// Keyboard shortcuts: settings.keybindings { action: "ctrl+shift+n" } over the defaults; "" turns one off.
const KEY_ACTIONS = {
  newChat: { label: 'New Chat', key: 'ctrl+n', run: () => newChat() },
  search: { label: 'Search Chats', key: 'ctrl+k', run: () => searchChats() },
  focusInput: { label: 'Focus the Message Box', key: 'ctrl+l', run: () => $('#input')?.focus() },
  toggleSidebar: { label: 'Show or Hide the Sidebar', key: 'ctrl+b', run: () => $('#open-sidebar')?.click() },
  togglePane: { label: 'Show or Hide the Side Pane', key: 'ctrl+j', run: () => $('#toggle-panel')?.click() },
  settings: { label: 'Open Settings', key: 'ctrl+,', run: () => openSettings() },
  prevChat: { label: 'Previous Chat', key: 'alt+arrowleft', run: () => $('#nav-back')?.click() },
  nextChat: { label: 'Next Chat', key: 'alt+arrowright', run: () => $('#nav-fwd')?.click() },
  rewind: { label: 'Rewind', key: 'alt+shift+z', run: () => state.current && openRewind(state.current) },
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
const keyText = (action) => { const k = !onPhone() && keysNow()[action]; return k ? keyCaps(k).join(MAC ? '' : '+') : ''; };
// The buttons whose tooltip names a shortcut: the one you have now, not the one it came with.
const KEY_TIPS = { newChat: ['#new-chat', 'New Chat'], search: ['#nav-search', 'Search Chats'], focusMode: ['#focus-btn', 'Focus Mode'], prevChat: ['#nav-back', 'Previous Chat'], nextChat: ['#nav-fwd', 'Next Chat'], toggleSidebar: ['#open-sidebar', 'Toggle Sidebar'], togglePane: ['#toggle-panel', 'Tasks, Artifacts, Agents, Terminals, Files & Browser'] };
function syncKeyTips() {
  for (const [action, [sel, name]] of Object.entries(KEY_TIPS)) {
    const el = $(sel); if (!el) continue;
    const keys = keyText(action); el.dataset.keep = 'title'; el.title = keys ? T('{0} ({1})', T(name), keys) : T(name);
  }
  const box = $('#search'); const k = keysNow().search; // (the search box names its keys too)
  if (box) { box.dataset.keep = 'placeholder'; box.placeholder = k && !onPhone() ? `${T('Search Chats')}  ·  ${keyCaps(k).join(' ')}` : T('Search Chats'); }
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
  if (!fresh || state.current?.id !== s.id || !takeFresh(s, fresh)) return;
  renderMessages(); renderSidebar();
}
// Back in this window: a terminal or another window may have gone on with the chat that is open here.
async function backInWindow() { await refreshSessions().catch(() => {}); const s = state.current; if (s && await lookAgain(s) && state.current === s) { renderMessages(); renderSidebar(); } }
setInterval(tailOutsideChat, 2000);

// What the model lists of settings and forms are made of (public/modelpick.js): the models of the model menu.
const pickModels = () => physicalModels().map((m) => ({ provider: m.provider, name: m.name }));
const pickOpts = (none) => ({ none, groupName: (p) => (p === 'ollama' ? 'Ollama' : providerName(p)), gone: T('not available now') });
const SETTINGS_TABS = [['general', 'General'], ['models', 'Models & Keys'], ...(onPhone() ? [['pc', 'Your PC']] : []), ['permissions', 'Permissions'], ['obsidian', 'Obsidian'], ['about', 'About']].filter(([k]) => !onPhone() || PHONE_TABS.includes(k));
// find: the id of a setting to go to once the page is drawn (the search box above the tabs).
function openSettings(tab = 'general', find = null) {
  const st = state.settings;
  const pConf = st.permissions || {};
  const tabs = SETTINGS_TABS;
  const body = {
    general: `
      <div class="field"><label>Language</label><button class="btn lang-current" id="s-lang" type="button">${ic('globe')}<span class="notranslate">${esc(langInfo(uiLang()).native)}</span>${ic('chev', 'sm')}</button>
        <div class="help">Menus, buttons and messages. Every AI replies in the language you write to it in, and in this one when it can’t tell.</div></div>
      <div class="field"><label>Default Working Folder for New Chats</label><div style="display:flex;gap:8px"><input type="text" id="s-ws" value="${esc(st.defaultWorkspace || '')}" placeholder="None: new chats start in No Project"><button class="btn" data-browse="#s-ws">Browse…</button></div>
        <div class="help">Leave it empty (or your home folder) and new chats start in No Project. A project’s own + starts a chat in that project.</div></div>
      ${state.info.outputDir ? `<div class="field"><label>${esc(T('Comedy Harness Folder'))}</label><div class="wf-line"><code class="notranslate" title="${esc(state.info.outputDir)}">${esc(state.info.outputDir)}</code><button type="button" class="btn small" id="s-workfolder-open">${esc(T('Open'))}</button></div>
        <div class="help">${esc(T('Files a chat in No Project makes go here, sorted into Images, Documents, Videos, Sounds, 3D and Projects. Drafts stay in each chat’s scratchpad until you keep them.'))}</div></div>` : ''}
      <label class="check"><input type="checkbox" id="s-web" ${st.webSearch !== false ? 'checked' : ''}> <span>Let the AI search &amp; browse the web when it helps</span></label>
      <label class="check"><input type="checkbox" id="s-title" ${st.autoTitle ? 'checked' : ''}> <span>Auto-name chats with the model</span></label>
      <label class="check"><input type="checkbox" id="s-ghost" ${st.ghostSuggest !== false ? 'checked' : ''}> <span>${esc(T('Suggest my next message'))} <span class="muted">${esc(T('Gray text in the empty box after a reply. Tab puts it in the box. One short extra model call.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-ghost-local" ${st.ghostSuggestLocal ? 'checked' : ''}> <span>${esc(T('Also with local models'))} <span class="muted">${esc(T('Off by default: your own PC writes one more short reply after every answer.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-forkwake" ${st.forkWake !== false ? 'checked' : ''}> <span>${esc(T('Go on by itself when the chats it started finish'))} <span class="muted">${esc(T('When every chat the AI started has finished and nothing of yours waits, its chat carries on once with their answers. It starts no new chats then.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-vframes" ${st.videoFrames !== false ? 'checked' : ''}> <span>${esc(T('Show videos to the AI frame by frame (5 per second)'))} <span class="muted">${esc(T('Each frame gets a tag like “clip.mp4 #12 frame”. Frames that look the same are sent once, and the rest are packed into a few pictures, so it stays light. Off: 8 still frames.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-oldpics" ${st.oldPicsOnRequest !== false ? 'checked' : ''}> <span>${esc(T('Send older pictures only when the AI asks for them'))} <span class="muted">${esc(T('Pictures more than 6 of your messages back go as a one-line note; the AI looks at one again when it needs it. Saves a lot of room, most of all on local models. Off: every picture goes with every request.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-conf" ${st.showConfidence !== false ? 'checked' : ''}> <span>Show a confidence estimate under answers from local models</span></label>
      <label class="check"><input type="checkbox" id="s-jokes" ${st.jokes ? 'checked' : ''}> <span>Comedy flavor (taglines and loading jokes). Turn off if you’re having a serious day.</span></label>
      <label class="check"><input type="checkbox" id="s-boot" ${st.loadingScreen !== false ? 'checked' : ''}> <span>${esc(T('Show the loading screen when Comedy Harness opens: it checks that everything is loaded and works, and you can skip it.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-midjob" ${st.midJobSend !== 'done' ? 'checked' : ''}> <span>${esc(T('Read what I send while it works right after its current step'))} <span class="muted">${esc(T('The AI finishes what it is doing, then reads your message and puts new requests on its task list. Off: your message waits until the whole reply is done.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-ai-branches" ${st.aiBranches !== false ? 'checked' : ''}> <span>${esc(T('In a Git project, the AI works on a new branch instead of main. It gives the branch a fitting name before a pull request, and you can rename it in the message box.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-update-check" ${st.updateCheck !== false ? 'checked' : ''}> <span>${esc(T('Check GitHub for a newer release of Comedy Harness. The Update button shows only when every check on that release passed.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-pty" ${st.persistentTerminals ? 'checked' : ''}> <span>${esc(T('Keep terminals running when the app reloads'))} <span class="muted">${esc(T('The terminals in the Terms tab and what they printed live in a small background program, so they survive a restart. Turning it off closes them.'))}</span></span></label>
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
      <div class="aux-actions" style="margin:6px 0 10px"><button class="btn small" id="s-personal">Personalization…</button><button class="btn small" id="s-keys">Keyboard Shortcuts…</button><button class="btn small" id="s-notices">${esc(T('Recent Messages…'))}</button>${window.comedyDesktop?.applyDesktop ? '<button class="btn small" id="s-desktop">Desktop…</button>' : ''}<button class="btn small" id="s-lsp">Code Intelligence…</button><button class="btn small" id="s-ubrowser">Your Browser…</button><button class="btn small" id="s-storage">${esc(T('Storage & Traces…'))}</button><button class="btn small" id="s-webhooks">${esc(T('Webhooks…'))}</button><button class="btn small" id="s-support" title="A zip with versions, settings without personal parts and the error logs, to share if you want help. Nothing is sent.">Save a Support Bundle</button><button class="btn small" id="s-crash" title="What stopped Comedy Harness: when, on which system and where in the code. It stays on this PC.">Show Crash Log</button><button class="btn small" id="s-setup">${esc(T('Setup Guide…'))}</button>${window.comedyDesktop ? `<button class="btn small" id="s-uninstall">${esc(T('Uninstall Comedy Harness…'))}</button>` : ''}</div>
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
        <div class="field"><label>Internet / Browser Policy</label><select id="s-net-policy">${[['on', 'On (all sites)'], ['allowlist', 'Allowed Sites Only'], ['off', 'Off']].map(([k, l]) => `<option value="${k}" ${normInternet(pConf.internetAccess) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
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
        <div id="s-phone-box"></div></div>
      <div class="field" style="margin-top:14px"><label>${esc(T('Comedy Chat on Your Phone'))}</label>
        <div class="help" style="margin:0 0 6px">${esc(T('Comedy Chat is the Android app for chats. With this on, it can use the models on this PC over the same Wi-Fi. It gets nothing else: no files, no chats, no commands.'))}</div>
        <label class="check"><input type="checkbox" id="s-phone-models" ${st.phoneModels ? 'checked' : ''}> <span><b>${esc(T('Comedy Chat on Your Phone'))}</b> <span class="cust-badge warn">${ic('alert')} ${esc(T('Opens a port on your home network'))}</span></span></label>
        <div id="s-phone-models-box"></div></div>`,
    pc: onPhone() ? pcPane.html() : '',
    about: onPhone() ? phoneAbout({ T, esc, version: state.info.version }) : `
      <p><b>Comedy Harness ${esc(state.info.version)}</b><br>A workspace for local and cloud AI models, with projects, customizations, permissions next to the chat, an interactive browser, Reverse Engineer Anything (REA) and a terminal version.</p>
      <p class="muted">No accounts. Your chats &amp; settings live in plain JSON files on this PC:<br><code>${esc(state.info.dataDir)}</code></p>
      <p class="muted">The terminal CLI is built in: click ${ic('terminal')} at the bottom of the sidebar, type <code>/cli</code>, or run <code>comedy</code>. It shares these chats and settings.</p>
      <p><button class="btn small" id="about-cli">${ic('terminal')} Open Terminal CLI</button></p>`,
  };
  openModal(`<h2>Settings</h2><div class="set-find">${ic('search')}<input type="text" id="s-find" placeholder="${esc(T('Search Settings'))}" aria-label="${esc(T('Search Settings'))}" spellcheck="false" autocomplete="off"></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="s-found" class="set-found hidden"></div><div id="s-body">${body[tab]}</div>
    <div class="modal-actions">${RESETTABLE[tab] ? '<button class="btn danger" data-x="reset" title="Put this tab back to how it was on first launch">Reset to Defaults</button><div class="spacer"></div>' : ''}<button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
    el.dataset.settingsTab = tab;
    let switching = false;
    el.querySelectorAll('[data-tab]').forEach((b) => b.onclick = async () => {
      if (switching || !b.isConnected || el.dataset.settingsTab !== tab) return;
      switching = true;
      try {
        await saveSettingsFrom(el, tab, true);
        if (el.isConnected && el.dataset.settingsTab === tab) openSettings(b.dataset.tab);
      } finally { switching = false; }
    });
    phoneSettings(el); mountSettingsSearch(el, tab, body, find);
    mountNotifyState(el);
    mountModelLists(el, { models: pickModels(), groupName: pickOpts().groupName, T, ic });
    mountCtxSlider(el);
    mountSandbox(el);
    mountPhone(el); if (onPhone()) pcPane.mount(el);
    mountIdeSettings(el);
    // Storage, webhooks and trusted folders (public/settingsmore.js).
    for (const [id, open] of [['#s-storage', openStorageModal], ['#s-webhooks', openWebhooksModal], ['#s-trust', openTrustModal]]) {
      const b = $(id, el); if (b) b.onclick = async () => { await saveSettingsFrom(el, tab, true); open(settingsMoreCtx(tab)); };
    }
    const personal = $('#s-personal', el); if (personal) personal.onclick = async () => { await saveSettingsFrom(el, tab, true); openPersonalization(); };
    const wf = $('#s-workfolder-open', el);
    if (wf) wf.onclick = () => api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: state.info.outputDir, target: 'explorer' }) }).catch((err) => toast(err.message, true));
    const reset = el.querySelector('[data-x=reset]');
    if (reset) reset.onclick = async () => {
      if (!reset.dataset.armed) {
        reset.dataset.armed = '1'; reset.textContent = 'Click again to reset';
        setTimeout(() => { if (reset.isConnected) { delete reset.dataset.armed; reset.textContent = 'Reset to Defaults'; } }, 4000);
        return;
      }
      try {
        const defaults = await api('/api/settings/defaults');
        const patch = Object.fromEntries(RESETTABLE[tab].map((k) => [k, defaults[k]]));
        state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
        applyTheme();
        if (tab === 'models') { cloudCache.clear(); await loadModels(true); }
        renderAll();
        openSettings(tab);
        toast(`${tabs.find(([k]) => k === tab)[1]} reset to defaults`);
      } catch (e) { toast(e.message, true); }
    };
    if (tab === 'models') {
      $('#s-prov', el).onchange = async (e) => { await saveSettingsFrom(el, 'models', true); settingsProvider = e.target.value; openSettings('models'); };
      $('#s-prov-save', el).onclick = async () => {
        const b = $('#s-prov-save', el); b.disabled = true; $('#s-prov-status', el).textContent = 'Checking models…';
        let kept = false; try { kept = await saveProvider(el, true); } catch (e) { toast(e.message, true); }
        if (kept || !providerPatch(el, true)) { openSettings('models'); return; }
        if (b.isConnected) { b.disabled = false; $('#s-prov-status', el).textContent = ''; } // (what was typed stays, to correct it)
      };
      mountWebSearch(el, { toast });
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
        if (!(await confirmDialog(`Remove ${providerName(id)}?`, 'Its saved API key, base URL and extra models are deleted from this PC. Chats that used its models stay.', 'Remove'))) { openSettings('models'); return; }
        await removeProvider(id); openSettings('models');
      });
    }
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=save]').onclick = async () => { if (await saveSettingsFrom(el, tab)) closeModal(); };
    $('#about-cli', el)?.addEventListener('click', openCli);
    $('#s-lang', el)?.addEventListener('click', async () => { await saveSettingsFrom(el, 'general', true); openLanguagePicker(() => openSettings('general')); });
    if (tab === 'obsidian') mountObsidianTab(el);
  });
  backdropCloses();
}
// quiet: Settings stays open (another tab, or a window that comes back to it). Only what changed is saved, and the page
// behind is drawn anew once, when the window closes: it used to reload on every tab, changed or not.
let staleBehind = false;
const unchanged = (k, v) => { const now = state.settings[k]; return k === 'permissions' ? Object.entries(v).every(([x, y]) => now?.[x] === y) : JSON.stringify(now) === JSON.stringify(v); };
async function saveSettingsFrom(el, tab, quiet = false) {
  if (!el?.isConnected || (el.dataset?.settingsTab && el.dataset.settingsTab !== tab)) return true;
  const v = (id) => $(`#${id}`, el);
  const patch = {}; let provider = false; let refused = false; // (refused: a key that wasn't saved, so Settings stays open to correct it)
  if (tab === 'general' && (!v('s-midjob') || !v('s-ws') || !v('s-web') || !v('s-title') || !v('s-ghost') || !v('s-ghost-local') || !v('s-jokes') || !v('s-conf'))) return true;
  if (tab === 'general') patch.midJobSend = v('s-midjob').checked ? 'step' : 'done';
  if (tab === 'general') Object.assign(patch, { defaultWorkspace: v('s-ws').value.trim(), webSearch: v('s-web').checked, autoTitle: v('s-title').checked, ghostSuggest: v('s-ghost').checked, ghostSuggestLocal: v('s-ghost-local').checked, jokes: v('s-jokes').checked, showConfidence: v('s-conf').checked, videoFrames: v('s-vframes')?.checked ?? true, oldPicsOnRequest: v('s-oldpics')?.checked ?? true, forkWake: v('s-forkwake')?.checked ?? true, updateCheck: v('s-update-check')?.checked ?? true, loadingScreen: v('s-boot')?.checked ?? true, aiBranches: v('s-ai-branches')?.checked ?? true, ideAutoConnect: v('s-ide-auto')?.checked ?? true, outputStyle: v('s-style')?.value || '', fastModel: (v('s-fast')?.value || '').trim(), fallbackModels: (v('s-fallback')?.value || '').trim(), ...(v('s-notify') ? { notify: v('s-notify').checked } : {}), ...(v('s-pty') && v('s-pty').checked !== !!state.settings.persistentTerminals ? { persistentTerminals: v('s-pty').checked } : {}) });
  if (tab === 'obsidian' && v('s-vault') && v('s-vault').value.trim() !== (state.settings.obsidianVault || '')) { patch.obsidianVault = v('s-vault').value.trim(); clearVaultCache(); }
  if (tab === 'models' && v('s-ollama')) {
    const ollamaUrl = v('s-ollama').value.trim() || 'http://127.0.0.1:11434';
    if (ollamaUrl !== state.settings.ollamaUrl) patch.ollamaUrl = ollamaUrl;
    const ctx = v('s-ctx'); // a stop index; only a moved slider changes the saved number
    if (ctx && ctx.value !== ctx.dataset.start) { const contextLength = CTX_STOPS[Number(ctx.value)]; if (contextLength && contextLength !== state.settings.contextLength) patch.contextLength = contextLength; }
    const sk = Object.fromEntries([['tavily', v('s-tavily')?.value?.trim() || ''], ['brave', v('s-brave')?.value?.trim() || ''], ['exa', v('s-exa')?.value?.trim() || ''], ['kagi', v('s-kagi')?.value?.trim() || ''], ['perplexity', v('s-pplx')?.value?.trim() || ''], ['github', v('s-gh-token')?.value?.trim() || '']].filter(([, k]) => k));
    if (Object.keys(sk).length) patch.searchKeys = sk;
    const sx = v('s-searxng'); if (sx && sx.value.trim() !== (state.settings.searxngUrl || '')) patch.searxngUrl = sx.value.trim();
    const web = webSearchPatch(el, state.settings); if (web) patch.webResults = web;
    const ghCliEl = v('s-gh-cli');
    if (ghCliEl && ghCliEl.checked !== (state.settings.githubUseCli !== false)) patch.githubUseCli = ghCliEl.checked;
    const typed = providerPatch(el); if (typed) { provider = true; if (!(await saveProvider(el)) && typed.key) refused = true; }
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
  const draw = () => { if (quiet) staleBehind = true; else { staleBehind = false; renderAll(); } };
  if (quiet) for (const k of Object.keys(patch)) if (unchanged(k, patch[k])) delete patch[k];
  if (!Object.keys(patch).length) { if (provider || (tab === 'models' && !quiet)) draw(); return !refused; }
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
  if ('updateCheck' in patch) refreshUpdateButton();
  if ('loadingScreen' in patch) keepBootChoice();
  applyTheme();
  if (tab === 'models') await loadModels();
  draw();
  if (!quiet && !refused) toast('Settings saved');
  return !refused;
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
    <p class="sub">${esc(T('Brings back what Comedy Harness saved: chats as JSON, HTML or Markdown, a reasoning trace, or a chess game (PGN). Chats you already have are kept; if both versions exist, the newer one wins.'))}</p>
    <div class="drop-zone" id="drop-zone">${esc(T('Drop the files here, or click to choose'))}</div>
    <input type="file" id="import-input" accept="${CHAT_FILES}" multiple hidden>
    <label class="check"><input type="checkbox" id="i-settings"> <span>Also apply settings from the file (if it has them)</span></label>
    <div id="import-result"></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button><button class="btn primary hidden" data-x="open">${esc(T('Open Chat'))}</button></div>`;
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
        $('#import-result', el).innerHTML = r.failed.map((f) => `<p>${ic('alert', 'inl')} <span class="notranslate">${esc(f.name)}</span>: ${esc(f.why)}</p>`).join('') + (r.failed.length === files.length ? '' : `<p>${ic('circle-check', 'inl')} ${esc(T('{0} new, {1} updated, {2} already up to date.', num(r.added), num(r.updated), num(r.skipped)))}${r.invalid ? ` ${esc(T('Not valid: {0}.', num(r.invalid)))}` : ''}</p>`);
        const open = $('[data-x=open]', el); open.classList.toggle('hidden', r.chats.length !== 1); open.onclick = () => { closeModal(); openSession(r.chats[0].id); }; // (one chat: a click away)
        inp.value = ''; // (so the same file can be picked again)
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

// the window with the models of this PC: public/modelswindow.js
const { modelSourcesCtx, openModels, settingsMoreCtx } = createModelsWindow({
  $, api, backdropCloses, closeModal, cloudCache, confirmDialog, esc, fmtBytes, formDialog, ic, loadModels,
  modelFromRef, ollama, openModal, openSettings, postStream, putSettings, readLines, renderAll, selectModel, spendPrice,
  state, streamCloud, timeLocale, toast, uid,
  live: { get downloadsBar() { return downloadsBar; } },
});

async function openWorkspacePicker(startPath) {
  const still = windowTurn();
  const s = state.current;
  let data;
  try { data = await api('/api/fs/dirs', { method: 'POST', body: JSON.stringify({ path: startPath || s?.workspace }) }); }
  catch { data = await api('/api/fs/dirs', { method: 'POST', body: JSON.stringify({ path: state.info.home }) }); }
  if (!still()) return;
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
      try {
        const sep = state.info.platform === 'win32' ? '\\' : '/';
        const r = await api('/api/fs/mkdir', { method: 'POST', body: JSON.stringify({ path: `${data.path.replace(/[\\/]+$/, '')}${sep}${name}` }) });
        openWorkspacePicker(r.path);
      } catch (e) { toast(e.message, true); openWorkspacePicker(data.path); }
    };
    $('#ws-use', el).onclick = () => {
      if (!s) return;
      const from = s.workspace; s.workspace = $('#ws-path', el).value.trim() || data.path; delete s.noFolder; folderChanged(s, from);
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
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
window.addEventListener('resize', closePop);

// The permission menu beside the message box, and the list of allowed sites, moved out of public/app.js: public/permmenu.js
const { openPermMenu } = createPermMenu({
  $, $$, PERMS, api, backdropCloses, closeModal, closePop, effectivePerm, esc, extraPermsFor, ic, openModal,
  placePop, putSettings, renderHeader, reserveBold, state, toast, touch,
});

async function applyCheckout(s, key) {
  const label = CHECKOUT_LABEL[key] || key;
  if (key === 'local') { s.checkoutMode = 'local'; touch(s, false, true); renderHeader(); return; }
  const branchName = await promptDialog(`Branch Name for ${label}`, `comedy-${Date.now().toString(36).slice(-4)}`, 'Create');
  if (!branchName) return;
  const before = s.workspace;
  let r;
  try { r = await api('/api/workspace/checkout', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, mode: key, branchName }) }); }
  catch (e) { toast(e.message, true); return; }
  s.checkoutMode = r.mode;
  if (r.workspace) { s.workspace = r.workspace; delete s.noFolder; }
  touch(s, false, true); renderHeader(); renderSidebar();
  toast(T('Switched to {0}', `${trUi(label)}${r.branch ? inBrackets(r.branch) : ''}`));
  // A new worktree starts from the last commit: uncommitted changes in the folder stay behind.
  if (r.dirty && key === 'worktree') setTimeout(() => toast(many(r.dirty, 'The new copy starts from the last commit: 1 uncommitted change in the folder isn’t in it.', 'The new copy starts from the last commit: {0} uncommitted changes in the folder aren’t in it.')), 1800);
  if (key === 'worktree' && r.workspace && normWs(r.workspace) !== normWs(before)) {
    const setup = await worktreeScripts(api, r.workspace).catch(() => []);
    for (const sc of setup.slice(0, 4)) await openTerminal(s, { cwd: r.workspace, command: sc.command, title: sc.name });
  }
}

// The Tools window, from the project panel and /tools: public/toolswindow.js
const { openTools, toolCount } = createToolsWindow({
  $, MODES, OWN_TOOLS, TOOL_DEFS, activeModel, api, closeModal, dateLocale, loadOwn: (...a) => loadOwn(...a), toast, ensureMcp, esc, heldTools, makeSession, mcpServersOf, modelInfo, openModal, physicalModelFor,
  physicalModels, renderAuxPane: () => renderAuxPane(), state, toolCatalog, toolItems, toolsFor, toolsKnown: (s) => s.mode === 'chat' || mcpByWs.has(wsKey(s.workspace)), toolsOff,
});
// The Customizations window: guides, rules, plugins, MCP servers and hooks, moved out of public/app.js: public/customizationsui.js
const { openCustomizationsModal } = createCustomizationsUi({
  $, DOWNLOAD_RE, agoText, api, backdropCloses, closeModal, confirmDialog,
  esc, formDialog, hookLists, loadMcpTools, loadReaTools, modalShows,
  mods, openModal, openModels, openSkills, putSettings, skillDoctor,
  skillTraits, sourceLabel, state, toast, undoToast, wireRemovals,
  wsName,
  live: { get installPlugin() { return installPlugin; }, get addMarketplace() { return addMarketplace; }, get pluginsChanged() { return pluginsChanged; }, get browseMarketplace() { return browseMarketplace; } },
});
// a chat's folder, checkout and project: public/projectmenus.js
const {
  branchChanged, CHECKOUT_LABEL, launchIde, moveChatOutOfProjects, moveChatToProject, moveProjectBy,
  openCheckoutMenu, openProjectModal, openProjectSettings, openTopbarMenu, openWorkspaceMenu, projectCtx,
  removeProject, reorderProject, topbarItems,
} = createProjectMenus({
  $, agoText, api, applyCheckout, applyEnvironmentToChat, backdropCloses, chatProject, CHECKOUT_MODES, chooseFolder,
  clearVaultCache, closeModal, closePop, confirmDialog, copyPlain, esc, exportMarkdown, openTransfer, forkChat, gitCtx, ic,
  isNoProject, isRunning, noProjectDir, normWs, openCustomizationsModal, openDoctor, openEnvironments, openModal,
  openRewind, openTerminal, placePop, popAt, popMenu, projectForWs, putSettings, renderAuxPane, renderHeader,
  renderProjects, renderSidebar, schedulePrPill, startersHtml, state, toast, touch, turnFor, wsName, openMemory: (o) => openMemory(o), openTools, toolCount,
  renameSession: (id) => renameSession(id), exportSessions: (...a) => exportSessions(...a),
});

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
  const fit = new Set(phonePrompts(skills)); // (on a phone without the ones about a folder of code, as in the "/" menu)
  const rows = skills.map((k, i) => !fit.has(k) ? '' : `<div class="model-row" data-i="${i}" data-sk="/${esc(k.name)}"><div class="grow"><div class="mr-name mono">/${esc(k.name)}</div><div class="mr-info">${esc(k.description || k.prompt.slice(0, 90))}</div></div>
    <button class="btn small" data-k="use">Use</button><button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>`).join('');
  // Every other command, from the same list as the "/" menu: they can't be edited or deleted here, only used.
  const all = allCommands();
  const cmds = groupCommands(all.filter((x) => x.g !== 'saved'), commandGroups()).map((g) => `<section data-sk-group><h3 class="set-h">${esc(T(g.title))} <span class="muted">· ${g.items.length}</span></h3>${g.items.map((x) => `<div class="model-row" data-sk="${esc(x.c)}"><div class="grow"><div class="mr-name mono notranslate">${esc(x.c)}${x.also?.length ? ` <i class="m-also">${esc(x.also.join(' '))}</i>` : ''}</div><div class="mr-info${x.own ? ' notranslate' : ''}">${esc(commandText(x))}</div></div>
    <button class="btn small" data-use-cmd="${esc(x.c)}">Use</button></div>`).join('')}</section>`).join('');
  const books = (state.customizations?.skills || []).filter((k) => k.enabled !== false).length;
  openModal(`<h2>Skills</h2><p class="sub">Everything you can run from a chat by typing <code>/name</code>. Your saved prompts travel with your settings when you export.</p>
    <div class="field"><input type="text" id="sk-find" placeholder="${esc(T('Find a command by its name or what it does'))}" autocomplete="off" spellcheck="false"></div>
    <section data-sk-group><h3 class="set-h">Saved Prompts <span class="muted">· ${fit.size}</span></h3>${rows || '<p class="empty-note">No saved prompts yet</p>'}</section>
    ${cmds}<p class="empty-note hidden" id="sk-none">${esc(T('No command like that. Try another word.'))}</p>
    ${onPhone() ? '' : `<h3 class="set-h">Playbooks <span class="muted">· ${books}</span></h3>
    <div class="model-row"><div class="grow"><div class="mr-info">SKILL.md playbooks the agent loads when a job needs one (Obsidian notes, running and checking apps, Git and GitHub, scheduled automations…). Attach one to a message with <code>@skill:name</code>.</div></div><button class="btn small" data-x="books">Manage</button></div>`}
    <div class="modal-actions"><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="new">New Saved Prompt</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=new]').onclick = () => openSkills(-1);
    const manage = el.querySelector('[data-x=books]'); if (manage) manage.onclick = () => openCustomizationsModal('skills');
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
        if (x.remind) { toast(T('Reminder: {0}', x.name)); continue; } // (the notification itself comes from the server: lib/reminders.js)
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
  const bell = Math.min(...list.filter((x) => x.remind && x.nextRun).map((x) => x.nextRun - Date.now())); if (bell < 31000 && !autoSoon) autoSoon = setTimeout(() => { autoSoon = null; watchAutomations(); }, Math.max(0, bell) + 1200); // (a reminder that comes up before the next look)
  if (list.some((x) => x.running) && !autoSoon) autoSoon = setTimeout(() => { autoSoon = null; watchAutomations(); }, 5000);
}
let autoSoon = null;

// ------------------------------------------------------------------ teamwork: helper agents
// ---- teamwork review (see runTurn)
const lastAsk = (s) => userWords([...s.messages].reverse().find((m) => m.role === 'user'));
// The turn's context for the shared checks (public/turnloop.js).
const turnCtx = (s, model, tools, run = {}) => ({ mode: s.mode, helper: !!s.subagent, automation: !!s.automation, folder: !isNoProject(s), canTools: hasCap(model, 'tools') || tools.length > 0, tools: tools.map((t) => t.function.name), weak: weakFor(s, model), light: !!run.light, quiet: !!run.joke?.quiet, final: !!run.final, asked: lastAsk(s) }); // (tools.length: a ReAct model without native tools still has its everyday set)
const workCheckFor = (s, run) => (files, renames) => api('/api/work/check', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, files, renames }), signal: run.ac.signal });

// What the user sent while the AI worked (/steer, /inject, Ctrl+Enter): shown in the chat where it was read, and read
// by the model as a harness note in the tool flow (so the turn, its report and its checks stay one turn).
function deliverSteer(s, items) {
  if (!s.subagent && state.running.get(s.id)?.durable) inboxTake(s.id); // delivered: off the server's inbox
  for (const x of items) s.messages.push({ id: uid(), role: 'event', kind: 'steer', steer: ['inject', 'message'].includes(x.kind) ? x.kind : 'steer', content: x.text, ts: Date.now(), was: chatNow(s, state.prWatches?.get(s.id)?.number) });
  if (state.current?.id === s.id) for (const m of s.messages.slice(-items.length)) appendMessageEl(s, m);
  // The folder as it is now, like at a turn's start: Rewind on this message then also undoes what commands changed after it.
  const run = state.running.get(s.id); const turn = run?.snapTurn; const mid = s.messages.at(-1).id;
  if (turn && s.workspace && !s.subagent && items.length) { (run.mids ||= []).push(mid); api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn: mid, of: turn, phase: 'start', wait: false }) }).catch(() => {}); }
  // A message typed while the job runs may be about something else: the job can move to its own chat
  // (hand_off_task, public/turnend.js), offered for the rest of this turn.
  const canHand = items.some((x) => x.kind !== 'inject') && ['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent && !s.startedBy && hasCap(physicalModelFor(s) || activeModel(), 'tools');
  if (canHand) s.handOffOffered = true;
  harnessNudge(s, canHand ? `${steerNote(items)}\n${STEER_HANDOFF_HINT}` : steerNote(items), { unseen: true });
  if (state.current?.id === s.id) updateComposer(); // (its row above the box is gone: it is in the chat now)
}
const userSteerText = (items) => (items || []).map((x) => x.text).join(' · ');
const shortText = (t) => (String(t).length > 40 ? `${String(t).slice(0, 40)}…` : String(t));
// ---- apps ship ready to use (SHIP_RULE): update.bat and an installer (the checks: public/turnloop.js)
// The user asked for an app to be built in their latest message (buildRequest: and didn't say to leave out the installer).
const appRequest = (s) => sharedAppRequest(lastAsk(s));
const buildRequest = (s) => shipRequest(lastAsk(s));
// What /api/fs/ship sees in a folder (the build and ship checks in public/turnloop.js).
const shipInfoFor = (s, run) => (folder) => api('/api/fs/ship', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, folder }), signal: run.ac.signal });

// The files the teamwork reviewer looks at (its task, written for the AI, is no text for its card).
const reviewed = (l) => (l.role === 'Reviewer' ? /^Files it created or changed: (.+)$/m.exec(String(l.task || ''))?.[1] || '' : '');
async function runSubagent(s, tc, run, asst) {
  const task = String(tc.args?.task || '').trim();
  if (!task) return { ok: false, output: 'Error: task is required.' };
  // A background helper (delegate_task background, or its agent file's "background: true"): the agent goes on, and
  // the helper's report comes back as a note on its next step (or with the next message, after the turn ended).
  if (tc.args?.background && !tc.bgStarted) {
    tc.bgStarted = true;
    const name = String(tc.args?.agent || tc.args?.role || 'helper'); let back = false; let ended = false;
    const bgAc = new AbortController();
    const onParentAbort = () => bgAc.abort();
    if (run.ac.signal.aborted) bgAc.abort(); else run.ac.signal.addEventListener('abort', onParentAbort, { once: true });
    const bgRun = { ...run, ac: bgAc };
    const gone = () => { s.messages.push({ id: uid(), role: 'event', kind: 'helper', content: T('Background helper {0} stopped', name), summary: '', ts: Date.now() }); touch(s); if (state.current?.id === s.id) renderMessages(); };
    rewindAll.helperStarted(s.id, tc.id, { name, stop: () => { back = true; bgAc.abort(); }, end: () => { ended = true; bgAc.abort(); } }); // (end: stop_agent)
    runSubagent(s, tc, bgRun, asst).finally(() => { run.ac.signal.removeEventListener('abort', onParentAbort); rewindAll.helperEnded(s.id, tc.id); }).then((r) => {
      if (back) return; // (Rewind took it back: nobody asked for its report)
      if (ended) { gone(); return; }
      (s.bgDone ||= []).push({ name, ok: r?.ok !== false, output: String(r?.output || '').slice(0, 12000) });
      s.messages.push({ id: uid(), role: 'event', kind: 'helper', content: T('Background helper {0} finished', name), summary: String(r?.output || '').slice(0, 20000), ts: Date.now() });
      touch(s); if (state.current?.id === s.id) renderMessages();
    }).catch(() => { if (ended) gone(); });
    return { ok: true, output: `Started the background helper "${name}". It works while you go on; its report comes back as a note when it is done. Do not wait for it or start it again. (list_agents with agent "${name}" shows how far it is, stop_agent ends it.)` };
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
  try { r = await runSubagentCore(s, tc, run, asst, { def, model, wt, modelNote: def?.model && !own ? T('its model {0} isn’t available here, so it uses {1}', def.model, model.name) : '' }); }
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
  const logEntry = { id: tc.id, role: def?.name || tc.args?.role || 'Helper Agent', task, status: 'running', ok: null, started: Date.now(), ...(wt ? { branch: wt.branch } : {}), steps: [...(wt ? [`→ ${T('works in its own Git copy, on the branch {0}', wt.branch)}`] : []), ...(modelNote ? [`→ ${modelNote}`] : [])] };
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
  const helperMems = helperMemory(s, def?.memory, task, { canRead: allowedByDef('project_memory') });
  const sys = `You are ${def ? `the "${def.name}" helper agent` : 'a helper agent'} inside Comedy Harness. Another agent gave you one task. ${where} ${state.info.platform === 'win32' ? 'run_command uses PowerShell.' : 'run_command uses bash.'}
Do exactly that task with your tools, then reply with a short, factual report of what you found or did, including file paths. You cannot ask questions; make sensible choices and say what you assumed.
${review ? '' : `${model.provider === 'ollama' ? EDIT_RULE_LEAN : EDIT_RULE}\n${model.provider === 'ollama' ? TEST_RULE_LEAN : TEST_RULE}\n${OPTIMIZE_RULE_LEAN}\n${BUGFIX_RULE_LEAN}\n${REPORT_RULE_LEAN}\n`}${webOn() ? `${LOOKUP_RULE_LEAN}\n` : ''}${allowedByDef('calculate') ? `${CALC_RULE_LEAN}\n` : ''}${weakFor(s, model) ? `${brainRule({ lean: true })}\n` : ''}${later0.length ? `More tools load when you call them by name (or search with find_tool): ${catalogLine(later0)}.\n` : ''}If your task is to build a whole app, finish it with package_app (update.bat, which updates everything in one double-click, and a setup installer) and run "update.bat nopause" to check it.
${mcpLine({ servers: mcpSummary(s) })}
${whoRule(state.settings)}
${def?.body ? `\n\nYour own instructions as the "${def.name}" helper:\n${def.body}` : ''}${tc.team ? `\n\nYou are "${tc.team.name}" on a team working at the same time: ${tc.team.mates.map((m) => `"${m.name}" (${m.task})`).join('; ')}. Message a teammate (or "lead", the agent that sent you) with send_message when your work affects theirs, and use task_board for shared to-dos.` : ''}${helperMems ? `\n\n${helperMems}` : ''}`; // a helper's task comes from the agent, so local models skip the joke guides and keep their prompt short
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
      logEntry.steps.push(`→ ${T('didn’t know “{0}”, so it searched the web for “{1}”', gap.term, gap.query)}`);
      live();
      let hits = [];
      try { hits = (await lookupSearch(s, gap, run.ac.signal)).hits; } catch (e) { if (e.name === 'AbortError') throw e; }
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
      logEntry.status = 'stopped'; logEntry.ok = false; logEntry.finished = Date.now();
      return { ok: false, output: `The helper stopped before finishing.${said ? ` Its last note: ${said}` : ''}` };
    }
    logEntry.status = 'done'; logEntry.ok = true; logEntry.finished = Date.now();
    const out = String(final?.content || '').trim(); // (an empty last reply: its earlier words, then the note that says so)
    return { ok: true, output: (finalSaid ? out : [said, out].filter(Boolean).join('\n\n')) || '(the helper returned nothing)' };
  } catch (e) {
    logEntry.status = run.ac.signal.aborted ? 'stopped' : 'failed'; logEntry.ok = false; logEntry.finished = Date.now();
    if (run.ac.signal.aborted || e.name === 'AbortError') throw e;
    return { ok: false, output: `The helper failed: ${e.message}` };
  } finally {
    tc.subCalls = tc.subCalls.map(({ id, name, preview, done, ok }) => ({ id, name, preview, done, ok }));
    live();
  }
}
// ------------------------------------------------------------------ live status (Thinking / Analyzing / Working …)
const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const named = (text, name, none) => (name ? T(text, String(name).slice(0, 60)) : none); // a thing with its title, or without one
function liveStatus(s, m) {
  const run = state.running.get(s.id);
  if (!run || run.active !== m.id) return null;
  const t = run.tool;
  if (run.pending.size) return ['Waiting', t?.name === 'ask_user' ? 'for your answer' : 'for your approval'];
  if (t) {
    const a = t.args || {};
    if (t.name.startsWith('rea_')) return ['Analyzing', `REA ${t.name.slice(4).replace(/_/g, ' ')}`];
    if (MCP_INFO.has(t.name)) return ['Working', `${MCP_INFO.get(t.name).label}: ${MCP_INFO.get(t.name).tool}`];
    if (t.name === 'manage_mcp') return ['Working', a.name ? `MCP servers: ${a.name}` : 'on your MCP servers'];
    if (FILE_TOOL_NAMES.includes(t.name)) return fileToolDoing(t.name, a) || ['Working', t.name];
    switch (t.name) {
      case 'read_file': return ['Analyzing', onFile('reading', a.path)];
      case 'list_dir': return ['Analyzing', `looking in ${baseName(a.path) || 'the folder'}`];
      case 'find_files': return ['Analyzing', `finding “${String(a.pattern || '').slice(0, 40)}”`];
      case 'search_files': return ['Analyzing', `searching for “${String(a.pattern || '').slice(0, 40)}”`];
      case 'batch_tools': return ['Analyzing', (a.calls || []).length === 1 ? 'running 1 check' : `running ${(a.calls || []).length} checks in parallel`];
      case 'use_skill': return ['Loading', named('the skill “{0}”', a.name, 'a skill')];
      case 'find_guide': return ['Loading', named('the guide “{0}”', a.query || a.name, 'a guide')];
      case 'find_tool': return ['Loading', listAsked(a.query ?? a.name) === null ? `tools for ${a.query || a.name}` : 'the list of tools'];
      case FIND_IMAGES_TOOL: return ['Searching', `for pictures of “${String(a.query || '').slice(0, 50)}”`];
      case 'remember': return ['Remembering', ''];
      case 'project_memory': return changesProjectMemory(a) ? ['Writing', 'a note about this project'] : ['Reading', 'its notes about this project'];
      case 'search_chats': return ['Looking', `through earlier chats for “${String(a.query || '').slice(0, 50)}”`];
      case 'read_chat': return ['Reading', a.at ? `an earlier chat around message ${a.at}` : 'an earlier chat'];
      case 'read_tasks': return ['Reading', a.task_id ? 'what an earlier command printed' : 'what ran before'];
      case 'read_chat_notes': return a.chat ? ['Reading', 'the notes another chat kept'] : ['Looking', a.query ? `through the notes other chats kept for “${String(a.query).slice(0, 50)}”` : 'through the notes other chats kept'];
      case 'schedule_task': return ['Scheduling', a.name || 'an automation'];
      case 'web_fetch': { let host = ''; try { host = new URL(a.url).host; } catch { /* ignore */ } return ['Browsing', host]; }
      case 'write_file': return ['Working', onFile('creating', a.path)];
      case 'package_app': return ['Packaging', 'writing update.bat and the installer'];
      case 'edit_file': case 'multi_edit': return ['Working', onFile('editing', a.path)];
      case 'apply_patch': return ['Working', 'applying multi-file patch'];
      case 'create_artifact': return ['Creating', named('the artifact “{0}”', a.title, 'an artifact')];
      case 'create_skill': return ['Creating', named('the skill “{0}”', a.name, 'a skill')];
      case 'run_command': return ['Running', String(a.command || '').split('\n')[0].slice(0, 70)];
      case 'github_checks': case 'forge_checks': return isCiWait(t) ? [T('Waiting for CI'), sleepBar.checks()] : ['Looking', 'at the checks'];
      case 'sleep_timer': { const l = sleepBar.label(); return l ? [T('Waiting for {0} timer', l), ''] : ['Waiting', 'for a timer']; }
      case 'rename_branch': return ['Working', 'naming the branch'];
      case 'undo_changes': return ['Working', 'undoing changes'];
      case 'todo_write': case 'submit_plan': return ['Planning', ''];
      case 'delegate_task': return ['Delegating', 'a helper agent is on it'];
      case 'roll_dice': return ['Rolling', String(a.dice || 'the dice')];
      case 'flip_coin': return ['Flipping', 'a coin'];
      case 'calculate': return ['Calculating', String(a.expression || '').slice(0, 60)];
      case 'detect_palette': return ['Scanning', 'the colors of the image'];
      case 'read_image_text': return ['Reading', 'text in the image'];
      case 'look_at_image': return ['Looking', a.region ? `closer at ${String(a.region).slice(0, 40)}` : 'at the image'];
      case 'read_attachment': return a.query ? ['Analyzing', `searching for “${String(a.query).slice(0, 40)}”`] : ['Reading', String(a.name || '').slice(0, 60)];
      case 'view_chat_image': return ['Looking', a.image ? 'again at an earlier picture' : 'at the pictures in this chat'];
      case 'pick_color': return ['Picking', 'colors from the image'];
      case 'inspect_frame': case 'scrub_clip': case 'diff_frames': return ['Looking', `closer at ${videoArgPreview(t).slice(0, 60)}`];
      case 'listen_to_sound': return ['Listening', String(a.sound || 'to the sound').slice(0, 50)];
      case 'create_presentation': return ['Building', named('the presentation “{0}”', a.deck?.title, 'a presentation')];
      case 'create_document': return ['Writing', named('the document “{0}”', a.document?.title, 'a document')];
      case 'create_spreadsheet': return ['Building', named('the spreadsheet “{0}”', a.workbook?.title, 'a spreadsheet')];
      default: return toolDoing(t.name, a) || ['Working', t.name];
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
document.addEventListener('contextmenu', (e) => {
  const t = e.target;
  if (phoneOwnMenu(t)) { closePop(); return; } // (highlighting text on a phone: Android's own bar, with Copy and Ask About This)
  e.preventDefault(); // never show the browser's own menu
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
      { label: 'Export This Chat', run: () => exportSessions([id], false) }, { label: 'Import Chats…', run: () => openTransfer('import') }, { sep: true }, { label: 'Delete…', run: () => deleteSession(id) });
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
      if (isYours(m) && state.current.fileChanges?.length && !isRunning(state.current.id)) items.push({ label: 'Undo File Changes from Here…', run: () => rewindChat(state.current, m.id) });
      if (m && (m.role !== 'event' || isYours(m))) items.push({ label: 'Fork Chat from Here', run: () => forkChat(state.current, m.id) });
      if (isYours(m) && !m.shell && !m.wake) { const s = state.current; items.push({ label: 'Rewind to Here', run: () => rewindTo(s, m) }); }
    }
    if (items.at(-1)?.sep) items.pop();
    if (state.current?.messages.length && !onPhone() && !t.closest('#img-viewer')) items.push(...(items.length ? [{ sep: true }] : []), { label: 'New Chat', key: keyText('newChat'), run: newChat }, { label: 'Export This Chat', run: () => exportSessions([state.current.id], false) }, { label: 'Import Chats…', run: () => openTransfer('import') });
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
  const from = s.workspace; s.workspace = picked; delete s.noFolder; folderChanged(s, from);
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
// Three kinds, kept apart: Memory Summary, From Chats and Project Memory (public/memorykinds.js).
const userWords = (m) => String(m?.memText ?? m?.content ?? '');
// a project's own docs, its notes in Obsidian and its preview: public/projectinfo.js
const {
  addProjectPath, autoProjectLog, loadPreview, loadProjectBrief, loadProjectDocs, previewOf, projectDocs,
  vaultBriefs,
} = createProjectInfo({
  api, appendMessageEl, contextLimit, isLocalModel, isNoProject, lastUserMsg, normWs, projectForWs, scheduleUpdate,
  state, stripToneTags, toast, touch, uid, userWords,
});
// the cards at the end of a job: public/finishcards.js
const { addReport, askAboutPr, finishBox, nextStepHtml, pageAddress, proofHtml, shipCard } = createFinishCards({
  api, appendMessageEl, cardAnchor, esc, ic, lastUserMsg, previewOf, renderHeader, scheduleUpdate, state, touch, uid,
  userWords, waitFor,
});
// parts of a reply quoted in the next message: public/quotes.js
const { addQuote, goToQuote, hideSelQuote, messageQuoteText, renderQuotes, selBtn, showSelQuote } = createQuotes({ $, esc, follow, ic, keepDraft, state, toast });
// the studio's tools and pictures looked at again: public/studiotools.js
const {
  afterHarnessTurn, againStudio, allChatImages, chatImages, harnessSay, harnessWanted, listenToSound, lookBackCard, noteFile,
  picturesOf, runStudioTool, sayLangFor, sayLangs, studioSay, studioStep, studioTool, viewCache, viewChatImage,
  viewedPicture,
} = createStudioTools({
  activeModel, api, appendMessageEl, chatSounds, chessLive: (...a) => chessLive(...a),
  chessOfferedLast: (...a) => chessOfferedLast(...a), dropMessageEl, effectivePerm, esc, hasCap, ic, lastUserMsg,
  modelInfo, needsApproval, physicalModelFor, renderAuxPane, scheduleUpdate, state, uid, userWords, waitFor, weakFor, turnFor: (...a) => turnFor(...a),
});
// a long chat made shorter: older turns become a summary: public/compaction.js
const {
  draftNotes, foldTurns, jobNotes, keepFromFolded, notesAt, precomputeCompaction, summarizeTurns,
} = createCompaction({
  api, attachmentText, compactLimit, complete, contextLimit, extByWs, isRunning, physicalModelFor, scratchOf, state,
  touch, userWords, wsKey,
});
// what a chat does with the memories, and their window: public/memoryturn.js, public/memorywindow.js
const {
  autoMemory, canSaveAny, checkIn, hasNotes, helperMemory, lastMemory, loadMemory, memoryLine, memoryNames, memoryPrompt,
  memoryThing, memoryWords, placeOf, runMemoryTool,
} = createMemoryTurn({ api, complete, esc, ic, isNoProject, lastUserMsg, mdi, putSettings, state, toast, undoToast, userWords, onChange: () => memoryChanged() });
const { memoryChanged, openMemory } = createMemoryWindow({
  $, activeModel, agoText, api, closeModal, complete, confirmDialog, download, esc, exportMemories, ic, leaveTyped, md, modalShows,
  openModal, openSession, placeOf, popMenu, putSettings, reserveBold, revealPath, shownTitle, state, timeLocale, toast,
  uiLang, undoToast, forgetLearned: (i, name, draw) => deleteWithUndo('memories', i, name, 'memory', draw),
});
const { openExportAll, openImportAll } = createEverythingWindow({ $, api, closeModal, esc, fmtBytes, ic, modalShows, openModal, pickFolderNative, pickTools, state, toast });
const { openPersonalization } = createPersonalizationWindow({ $, closeModal, confirmDialog, esc, ic, modalShows, openModal, osWords, popMenu, putSettings, renderMessages, state, toast, undoToast });
const openLine = (e) => { const b = e.target.closest?.('[data-memory]'); if (!b || (e.type === 'keydown' && e.key !== 'Enter')) return; openMemory({ tab: b.dataset.memory, id: b.dataset.memoryId }); };
document.addEventListener('click', openLine); document.addEventListener('keydown', openLine);
// Memory files: a small JSON file with Memory Summary and From Chats, so they can move between devices or be backed up without
// exporting chats or settings. (A project's notes have a file of their own: exportNow in public/memorywindow.js.)
const MEMORY_FORMAT = 'comedy-harness-memory';
async function exportMemories() {
  const memories = (state.settings.memories || []).map(({ text, category, source, created, updated, muted, project, topic, core }) => ({ text, category, source, created, ...(updated ? { updated } : {}), ...(muted ? { muted: true } : {}), ...(project ? { project } : {}), ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}) }));
  const savedInfo = (state.settings.savedInfo || []).map(({ text, created, updated, muted, by, section, seen, last }) => ({ text, created, ...(updated ? { updated } : {}), ...(muted ? { muted: true } : {}), ...(by ? { by } : {}), ...(section ? { section } : {}), ...(seen ? { seen } : {}), ...(last ? { last } : {}) })); // (as exportFile in lib/memorycenter.js)
  const name = `comedy-harness-memory-${new Date().toISOString().slice(0, 10)}.json`;
  const r = await download(new Blob([JSON.stringify({ format: MEMORY_FORMAT, version: 1, exported: new Date().toISOString(), savedInfo, memories }, null, 2)], { type: 'application/json' }), name);
  if (r.saved) toast(many(memories.length + savedInfo.length, 'Exported 1 memory → {1}', 'Exported {0} memories → {1}', r.name));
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
// The search field is in the sidebar: a closed one opens first, or the letters would go where nobody sees them.
function searchChats() {
  if (matchMedia('(max-width: 860px)').matches) $('#sidebar').classList.add('open'); else if ($('#app').classList.contains('side-collapsed')) $('#open-sidebar').click();
  $('#search').focus(); $('#search').select();
}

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
  $('#pick-chats').onclick = () => openChatPicker(); // the word "Chats" itself: several at once
  $('#conv-new-btn').onclick = () => newChat({ noProject: true }); // the + on Conversations starts a chat outside projects
  $('#open-settings').onclick = () => openSettings();
  $('#open-customizations').onclick = () => openCustomizationsModal();
  $('#open-transfer').onclick = () => openTransfer(); $('#export-all').onclick = () => openExportAll(); $('#import-all').onclick = () => openImportAll();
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
  $('#open-personalization').onclick = () => openPersonalization();
  $('#open-guide').onclick = () => { closeSidebarMobile(); window.open(guideUrl(uiLang()), '_blank', 'noopener'); };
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
  $('#nav-search').onclick = searchChats;
  $('#workspace-chip').onclick = (e) => openWorkspaceMenu(e.currentTarget);
  $('#checkout-btn').onclick = (e) => openCheckoutMenu(e.currentTarget);
  // Stage 2: environments, the PR pill and Focus mode.
  if ($('#env-btn')) $('#env-btn').onclick = () => openEnvironments(state.current);
  if ($('#open-environments')) $('#open-environments').onclick = () => { closeSidebarMobile(); openEnvironments(state.current); };
  if ($('#focus-btn')) $('#focus-btn').onclick = () => toggleFocusMode();
  if ($('#update-btn')) $('#update-btn').onclick = () => startSelfUpdate();
  if (onPhone()) phoneOffline.draw(); else if ($('#offline-more')) $('#offline-more').onclick = () => openOfflineList();
  if ($('#offline-x')) $('#offline-x').onclick = () => { netState.hidden = true; $('#offline-note').classList.add('hidden'); };
  window.addEventListener('offline', () => checkNet(true));
  window.addEventListener('online', () => { checkNet(true); refreshUpdateButton(); });
  if (onPhone()) document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshUpdateButton(); }); // (Android stops the clock of an app in the background)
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
    const still = windowTurn();
    const ws = state.current && !state.current.noFolder ? state.current.workspace || '' : '';
    const load = () => api(`/api/lsp/status${ws ? `?workspace=${encodeURIComponent(ws)}` : ''}`).catch(() => ({ servers: {}, tools: { tools: [] } }));
    // Node.js, Go, the .NET SDK and Java last: the npm tools and REA, gopls, csharp-ls and jdtls run on them (and gofmt and dotnet format come with them).
    const GROUPS = [['server', 'Language Servers'], ['formatter', 'Formatters'], ['other', 'CodeGraph, RTK and REA'], ['toolchain', 'What They Run On', 'Downloaded only when something above needs it and this PC has none.']];
    const stateText = (t) => {
      if (t.state === 'ready') return T('{0} ({1})', [t.program, t.version].filter(Boolean).join(' ') || T('found'), T(t.where === 'built in' ? 'built-in' : t.where));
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
    if (!still()) return;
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
    // extensions page (lib/extensionspage.js allBrowsers, showExtensionsPage); the dialog turns green by itself when the
    // extension connects (the status every 2 seconds, only while this dialog is open).
    let browsers = null; let gen = 0;
    let gone = false; // removed in this dialog: what to do when a browser still lists the extension
    let miss = null; // { browser, page }: that browser opened, but not on its extensions page (Wayland, for one)
    const show = async () => {
      const mine = ++gen; const still = windowTurn();
      const [st, br] = await Promise.all([api('/api/userbrowser/status').catch(() => ({})), browsers || api('/api/userbrowser/browsers').catch(() => ({}))]);
      browsers = br;
      const found = br?.browsers || [];
      const needsRepair = !!st.manifest && !st.setup;
      const line = st.connected ? T('Connected: {0}', st.browsers.map((b) => `${b.browser}${b.version ? ` ${b.version}` : ''}`).join(', ')) : st.setup ? T('Set up, but no browser is connected yet.') : needsRepair ? T('The setup is out of date. Set up again to repair it.') : T('Not set up');
      const dir = `<div style="display:flex;align-items:center;gap:8px;margin:2px 0"><code class="notranslate" style="word-break:break-all;flex:1">${esc(st.extensionDir || '')}</code><button class="btn small" data-x="copy">${esc(T('Copy'))}</button></div>`;
      const steps = st.connected || !st.node ? '' : `<p style="margin:12px 0 4px"><b>${esc(T('Set it up in a few clicks'))}</b></p>
        <ol style="font-size:13px;line-height:1.7;margin:0 0 0 18px;padding:0">
          <li>${found.length ? found.map((b) => `<button class="btn small${found.length === 1 ? ' primary' : ''}" style="margin:3px 0" data-open="${esc(b.name)}">${esc(T('Set Up in {0}', b.name))}</button>`).join(' ') : `<button class="btn small primary" data-x="setup">${esc(st.setup ? T('Set Up Again') : T('Set Up'))}</button>`}
            <div class="help">${esc(found.length ? T('It sets the bridge up, copies the folder below and opens that browser’s extensions page.') : T('Open the browser’s extensions page (chrome://extensions, edge://extensions) and turn on Developer mode.'))}</div>${miss ? `<div data-miss="1">${esc(T('{0} didn’t open that page by itself. Paste this into its address bar:', miss.browser))} <div style="display:flex;align-items:center;gap:8px;margin:2px 0"><code class="notranslate" style="flex:1">${esc(miss.page)}</code><button class="btn small" data-x="address">${esc(T('Copy'))}</button></div></div>` : ''}</li>
          ${found.length ? `<li>${esc(T('In that page, turn on Developer mode.'))}</li>` : ''}
          <li>${esc(T(miss ? 'Click “Load unpacked”, copy this folder, paste it there and choose it:' : 'Click “Load unpacked”, paste the folder (it is copied already) and choose it:'))} ${dir}</li></ol>
        <p class="muted" style="font-size:12px;margin:8px 0 0">${esc(T('This turns green by itself when the extension connects. If it doesn’t within a minute, restart the browser.'))}</p>`;
      if (!still()) return;
      openModal(`<h2 data-ub="1">${esc(T('Your Browser'))}</h2>
        <p class="sub">${esc(T('With the Comedy Harness Bridge extension the AI can use your own browser, where you are signed in: read a tab, click, type, take a screenshot. You are asked before every action, and it never types passwords. You can pause it any time from the extension’s button.'))}</p>
        <p class="sub" data-only="1">${esc(T('It works only in browsers based on Chromium: Chrome, Edge, Brave, Opera, Vivaldi and others. Firefox and Safari can’t use it.'))}</p>
        <p style="margin:8px 0"><span class="dot ${st.connected ? 'ok' : ''}"></span> ${esc(line)}</p>
        ${gone ? `<p class="muted" style="font-size:12px;margin:8px 0">${esc(T('If Comedy Harness Bridge is still on your browser’s extensions page after a few seconds, restart the browser or remove it there.'))}</p>` : ''}
        ${steps}
        ${st.node ? '' : `<p class="muted" style="font-size:12px">${esc(T('The bridge needs Node.js on this PC (nodejs.org) to run its small helper.'))}</p>`}
        <div class="modal-actions"><button class="btn" data-x="close">Close</button>${st.manifest || st.connected ? `<button class="btn" data-x="remove">${esc(T('Remove'))}</button>` : ''}${st.setup ? `<button class="btn" data-x="folder">${esc(T('Show Folder'))}</button>` : ''}${st.node && st.setup ? `<button class="btn" data-x="setup">${esc(T('Set Up Again'))}</button>` : ''}</div>`, (el) => {
        el.querySelector('[data-x=close]').onclick = closeModal;
        const on = (k, fn) => { el.querySelectorAll(`[data-x=${k}]`).forEach((b) => { b.onclick = fn; }); };
        const copyDir = () => navigator.clipboard.writeText(st.extensionDir || '').then(() => true, () => false);
        const setUp = async (again) => {
          if (st.setup && !again) return true;
          if (!st.setup && !(await confirmDialog(T('Set up the browser bridge?'), T('This copies the extension and a small helper into Comedy Harness’s data folder and registers the helper with the browsers on this PC that can use it (Chrome, Edge, Brave, Opera, Vivaldi and others based on Chromium), in your own user settings; no admin.'), T('Set Up')))) { show(); return false; }
          const r = await api('/api/userbrowser/setup', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
          if (r.error) { toast(r.error, true); show(); return false; }
          state.settings.userBrowser = true; gone = false;
          return true;
        };
        on('copy', async () => { if (await copyDir()) toast(T('Copied the folder')); });
        on('address', () => navigator.clipboard.writeText(miss.page).then(() => toast(T('Copied')), () => {}));
        on('folder', () => api('/api/fs/reveal', { method: 'POST', body: JSON.stringify({ path: st.extensionDir }) }).catch(() => {}));
        on('setup', async () => {
          if (!(await setUp(true))) return;
          toast(T('Set up. Now load the extension in your browser.'));
          show();
        });
        el.querySelectorAll('[data-open]').forEach((b) => { b.onclick = async () => {
          const copied = copyDir(); // (while the click still counts as one)
          if (!(await setUp(false))) return;
          // Getting to the page takes a few seconds: the window stays meanwhile (the question above took its place), and its buttons wait.
          const here = () => !!$('#modal h2[data-ub]');
          miss = null;
          if (!here()) await show();
          el.querySelectorAll('[data-open]').forEach((x) => { x.disabled = true; if (x.dataset.open === b.dataset.open) x.textContent = T('Opening {0}', b.dataset.open); }); // (a browser's first start can take a while)
          const r = await api('/api/userbrowser/open', { method: 'POST', body: JSON.stringify({ browser: b.dataset.open }) }).catch((err) => ({ error: err.message }));
          miss = !r.error && !r.shown ? { browser: b.dataset.open, page: r.page } : null;
          if (r.error) toast(r.error, true);
          else if (!miss) toast(T((await copied) ? 'Opened {0}. The folder is copied: turn on Developer mode there, then Load unpacked.' : 'Opened {0}. Turn on Developer mode there, then Load unpacked.', b.dataset.open));
          if (here() || (miss && $('#modal-backdrop').classList.contains('hidden'))) show(); // (closed meanwhile: only back when there is something to paste)
        }; });
        on('remove', async () => {
          if (!(await confirmDialog(T('Remove the browser bridge?'), T('The AI can no longer use your browser. The extension removes itself from the browser, too.'), T('Remove')))) { show(); return; }
          const r = await api('/api/userbrowser/remove', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
          if (r.error) toast(r.error, true); else { state.settings.userBrowser = false; gone = true; }
          show();
        });
        if (st.connected || st.setup) {
          const names = (x) => (x?.browsers || []).map((b) => b.browser).sort().join();
          const watch = async () => {
            await new Promise((r) => setTimeout(r, 2000));
            if (mine !== gen || !el.isConnected || $('#modal h2')?.dataset.ub !== '1') return;
            const now = await api('/api/userbrowser/status').catch(() => null);
            if (mine !== gen) return;
            if (now && names(now) !== names(st)) { if (!st.connected) toast(T('The browser is connected.')); show(); } else watch();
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
  // The crash log (lib/crashlog.js), shown in its folder. The file comes with the first crash.
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('#s-crash')) return;
    const r = await api('/api/support/crash-log', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
    if (r.error || r.none) toast(r.error || T('Comedy Harness hasn’t crashed so far, so there is no crash log yet.'), !!r.error);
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
    if (state.auxTab === 'files') await askFilesTab(state.current);
    if (state.auxTab === 'browser') await refreshBrowser();
    renderAuxPane();
  };
  $('#chat-title').onclick = () => state.current && (state.current.messages.length ? renameSession(state.current.id) : null);
  $('#starters').onclick = (e) => { const b = e.target.closest('.starter'); if (b) { const inp = $('#input'); inp.value = b.dataset.prompt; autosize(); inp.focus(); } };

  $('#model-btn').onclick = () => {
    const menu = $('#model-menu');
    renderModelMenu(); menu.classList.toggle('hidden');
    if (!menu.classList.contains('hidden')) { placeModelMenu(); Promise.all([loadModels(), refreshModelLists()]).then(() => { if (!menu.classList.contains('hidden')) { renderModelMenu(true); placeModelMenu(); } }); }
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
    else if (it.dataset.action === 'websearch') openSettings('models', { id: 's-web-min' });
    if (onPhone() && ['pc', 'models', 'engines'].includes(it.dataset.action)) { openSettings('pc'); return; }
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
        const from = state.current.workspace; state.current.workspace = proj.path; delete state.current.noProject; delete state.current.noFolder; folderChanged(state.current, from);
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
      if (onPhone() && !open) return; // (a new line, as in every chat app: the arrow sends)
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
  $('#send-btn').onclick = () => send(onPhone() && $('#input').value.trim() ? { queue: true } : {});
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
    if (it.dataset.attach === 'files') $('#file-input').click(); else if (it.dataset.attach === 'photos') $('#photo-input').click(); else addFolder();
  };
  $('#ratio-chip').onclick = () => openRatioMenu($('#ratio-chip'));
  attachMenu.onkeydown = (e) => {
    const items = $$('.m-item', attachMenu); if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const cur = i < 0 ? (e.key === 'ArrowDown' ? -1 : 0) : i; items[(cur + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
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
    if (planOk && s) {
      s.planApproved = [...(s.planApproved || []), planOk.dataset.planApprove];
      s.mode = 'agent'; renderHeader();
      input.value = T('The plan is approved. Go ahead and implement it, step by step.');
      send(); return;
    }
    if (e.target.closest('[data-plan-revise]')) { input.value = `${T('Please revise the plan:')} `; input.focus(); autosize(); return; }
    const bn = e.target.closest('[data-branch]');
    if (bn && s) { switchBranch(s, bn.dataset.branch, Number(bn.dataset.to)); return; }
    const qg = e.target.closest('[data-quote-go]');
    if (qg) { const [mid, qi] = qg.dataset.quoteGo.split('|'); goToQuote(mid, +qi); return; }
    const lb = e.target.closest('[data-lookback]');
    if (lb && s) { // the picture view_chat_image looked at again, opened whole
      const img = lb.querySelector('img'); const src = img?.getAttribute('src');
      if (src) openImageViewer({ src, name: lb.textContent.trim() });
      return;
    }
    const traceDo = e.target.closest('[data-trace-do]')?.dataset.traceDo; // Copy and Save on a reasoning trace
    if (traceDo && s) {
      const tm = s.messages.find((x) => `m-${x.id}` === e.target.closest('.msg')?.id); if (!tm) return;
      const { task, events } = turnTrace(s, tm);
      if (traceDo === 'copy') { if (await copyPlain(renderTrace(events, {}))) toast(T('Copied')); else toast(T('Couldn’t copy'), true); }
      else download(new Blob([traceJsonl(task, events, { chat: s.id, model: tm.model || null, ...traceSummary(events) })], { type: 'application/x-ndjson' }), `trace-${new Date(tm.ts || Date.now()).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.jsonl`);
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const msgEl = e.target.closest('.msg');
    const m = s && msgEl ? s.messages.find((x) => x.id === msgEl.id.slice(2)) : null;
    if (!m) return;
    if (act === 'copy') { if (await copyPlain(m.role === 'assistant' ? plainReply(m) : ownText(m))) toast(T('Copied')); else toast(T('Couldn’t copy'), true); }
    if (act === 'quote' && m) { const t = messageQuoteText(m); if (t) addQuote({ text: cleanQuote(t, 4000), msg: m.id, role: isYours(m) ? 'user' : 'assistant', whole: true }); return; }
    if (act === 'rewind' && m) { rewindTo(s, m); return; }
    if (act === 'regen-with' && m) { retryWithMenu(e.target.closest('[data-act]'), s, m); return; }
    if (act === 'fork' && m) { forkChat(s, m.id); return; }
    if (act === 'trace' && m) { if (!traceOpen.delete(m.id)) traceOpen.add(m.id); updateMessageEl(s, m); return; }
    if (act === 'share' && m) { shareText(plainReply(m), toast); return; }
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
      if (state.editing) { stopEditing(); return; }
      if (state.current && isRunning(state.current.id)) stopRun(state.current.id);
    }
  });
  // Coming back to the window: pick up chats made meanwhile (for example in the terminal CLI).
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderHeader(); backInWindow(); } });
  window.addEventListener('focus', () => backInWindow());
  window.addEventListener('beforeunload', (e) => { if (state.running.size) { e.preventDefault(); e.returnValue = ''; } });
}

init().catch((e) => { document.body.innerHTML = onPhone() ? `<pre style="padding:20px;white-space:pre-wrap">Comedy Chat failed to start:\n${esc(e.stack || e.message)}\n\nClose it and open it again.</pre>` : `<pre style="padding:20px">Comedy Harness failed to start:\n${esc(e.stack || e.message)}\n\nClose it and open it again. In a browser, start it with “comedy serve” first.</pre>`; });
