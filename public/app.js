// Comedy Harness — browser app.
import { PROVIDERS, PROVIDER_MAP } from '/providers.js';
import { openLocalEnginesModal, openProviderSignInModal, openPricesModal } from '/modelsources.js';
import { openStorageModal, openWebhooksModal, openTrustModal } from '/settingsmore.js';
import { parseShellEscape, shellContextNote } from '/shellescape.js';
import { buildHandoffDraft } from '/handoff.js';
import { extensionsTabHtml, mountExtensionsTab } from '/custmore.js';
import { deliverablesOf, deliverablesHtml, mountNetChanges, mountScratch, openBranchDiff, mergeBranch } from '/filesmore.js';
import { usageCostUsd, spendStatus, spendLine } from '/spendcap.js';
import { fromTree, toTree, treeOf, listBranches, switchTo, summarizeBranch, formatBranchSummaryNote } from '/sessiontree.js';
import { MEM_CATS, memSimilar, memoryGate, vetMemory, parseMemoryReply, canReplace, canForget, MEMORY_PROMPT, REMEMBER_TOOL_DESCRIPTION, selectMemoriesForPrompt, formatMemoriesPrompt, topicForMemory } from '/memory.js';
import { STUDIO_TOOLS, STUDIO_READ, STUDIO_MAKE, studioToolDefs, STUDIO_PROMPT, STUDIO_MAKE_PROMPT, STUDIO_RESULT_RULE, NO_FILES_RULE, coinIntent, diceIntent, paletteIntent, readTextIntent, officeIntent, reviseIntent, specPrompt, extractJson, VISION_TOOLS, studioCard, STUDIO_WORKING, DICE_TYPES, CANCEL, diceAnswer, officeTopic, OFFICE_NAME, OFFICE_ASK, studioReply, studioToolCard, docLanguage, askedLanguage, langName as docLangName } from '/studio.js';
import { isStaticServer, previewNote, previewRule, previewForFileUrl } from '/preview.js';
import { asksAbout, abilityNote } from '/abilities.js';
import { langInfo, sortedLangs, setLanguage, availablePacks, aiLanguageLine, lang as uiLang, t as T, tr as trUi, ago, shortTime, htmlLang, ensureLang, localize } from '/i18n.js';
import { detectLang, isStopword } from '/plugins/lang.js';
import { openImageViewer } from '/annotate.js';
import { buildRequest as asksToBuild, projectNameFrom, cleanModelName, fallbackName, NAME_PROMPT } from '/projects.js';
import { userRules, plainFacts, logEntry, replyGist, loggable } from '/projectnotes.js';
import { NOTE_TOOLS, NOTE_READ, NOTE_WRITE, NOTE_TOOL_DEFS, NOTE_GUIDE, noteIntent, noteTopic, messagePath, notePrompt, appendPrompt, noteReply, NOTE_WORKING, NOTE_ERRORS, NOTE_ASK, EXISTS_CHOICES, existsChoice, asksForNote, vaultLabels } from '/notes.js';
import { solveAll } from '/calc.js';
import { fixNames, RECALL_HINT, NAMES_RULE, SEARCH_RULE, RECALL_RULE, SEARCH_CHATS_DESCRIPTION, needsFacts, factQuery, FACTS_RULE, NO_RESULTS_RULE, unsupportedNames, HONESTY_RULE, UNDERSTAND_RULE, FOCUS_RULE, SWITCH_RULE, SWITCH_RULE_LEAN, LANGUAGE_RULE, SHIP_RULE, SHIP_RULE_LEAN, SHIP_PLAN_RULE, SHIP_CHAT_RULE, BUILD_APP_RE, NO_SHIP_RE, CODE_IN_CHAT_RE, CLAIMS_BUILT_RE, UI_REQUEST_RE } from '/textrules.js';
import { repairToolCall, callKey, repeatNote, repeatSeen, rescueTextCalls, TOOL_ALIASES, TOOL_TRIGGERS, craftGuidesFor, parseLooseJson, signature, failKey, sameAttemptNote, failStreakNote, reaDefs, REA_WORDS, mcpDefs, mcpWanted, mcpName, SHOT_WORDS, MCP_URL_RE } from '/toolrepair.js';
import { openModelView, keepModelViews } from '/modelview.js';
import { turnFlags, EDIT_RULE, TEST_RULE, EDIT_RULE_LEAN, TEST_RULE_LEAN } from '/integrity.js';
import { taskGoal, crumb, doneSoFar, anchorNote, failed as resultFailed, stallReason, NUDGE, renamesIn, unfinishedNote, cleanEcho, ECHO_RE } from '/steer.js';
import { SCRATCH_RULE, SCRATCH_RULE_LEAN, outputLine, mapScratch, scratchDirOf } from '/scratchpad.js';
import { NOTES_RULE, NOTES_RULE_LEAN, READ_NOTES_DESCRIPTION, ruleBlocks, keepRules, keepAsked, compactExtras, notesForSummary, notesDraft, notesFiles, notesState, notesHaveContent, textHash, keepLimits, fitNotes } from '/chatnotes.js';
import { RATIOS, ratioInfo, parseRatio, chatShape, ratioPromptLine } from '/mediaratio.js';
import { hiddenRules, readMessage, checkReply, redoNote, fixReply, tidyReply, weakModel, brainRule, exactFacts, bugSweepNote } from '/plugins/index.js';
import { VISION_TEXT, visionRule, VISION_WORDS, VISION_PRECISION_WORDS, VISION_ASK, visionOn, visionAttachmentText, visionDiffText, shotVisionText, noVisionText, visionFocus } from '/plugins/vision.js';
import { videoFramesOn, frameTimes, sameFrame, FRAME_SIDE, FRAME_QUALITY, SIG_W, SIG_H, OLD_VIDEO_FRAMES, sheetBudget, sheetPlan, SHEET_SIDE, SHEET_GAP, SHEET_LABEL, tileLabel, tileTime, frameTag, numberedFrames, framesForModel, VIDEO_FRAMES_RULE } from '/plugins/videoframes.js';
import { numberImages, pictureRefsNote, imagesListNote, IMAGE_TAGS_RULE } from '/plugins/imagetags.js';
import { HEARING_RULE, LISTEN_TOOL_DEF, SOUND_QUESTION, findSound, listenWindow, listenHeading, compareText, soundSheet } from '/plugins/hearing.js';
import { hearFile, hearPcm, hearPair, keptSound } from '/hearing/page.js';
import { intentText, intentLang } from '/plugins/intents.js';
import { REPORT_RULE, REPORT_RULE_LEAN, BUGFIX_RULE, BUGFIX_RULE_LEAN, BUGFIX_RULE_PLAN, BUGFIX_RULE_CHAT, OPTIMIZE_RULE, OPTIMIZE_RULE_LEAN, hasReport, reportFacts, reportText, missingFromReport } from '/report.js';
import { LOOKUP_RULE, LOOKUP_RULE_LEAN, knowledgeGap, resultsMention, lookupNote, lookupEmpty, MCP_WORDS, mcpNote, mcpLine, mcpLinkNote } from '/lookup.js';
import { compactTools, schemaProfile } from '/schema.js';
import { nextRun as nextRunAt, cronProblem } from '/schedule.js';
import { parseArgs, toAnthropic, toResponses, effortParams, isEffortError, fitThinking, stabilizePayload, AUDIO_EXT, audioMime, VIDEO_EXT, videoMime, videoFrameTimestamps, fitFrameSize, buildAttachmentParts } from '/wire.js';
import { isVirtualModel, virtualModelsFromSettings, routeTurn, createTurnRouter, formatRoutedLabel } from '/lib/router.js';
import { matchRule, badRuleLines } from '/permrules.js';
import { astIsDownload } from '/shellast.js';
import { needsApproval as sharedNeeds, approvalKey, approvalDecision, DONTASK_DENIED, isWebAct } from '/approval.js';
import { initBrowserPane, renderBrowser, syncBrowserView, loadBrowserState, browserEngineOn, browserSite, leaveBrowserPane, toAddress } from '/browserpane.js';
import { classifyCall } from '/classify.js';
import { quickAsk, quickMath } from '/quickask.js';
import { createMods, chatView, callView } from '/mods.js';
import { Term, ansiToHtml } from '/term.js';
import { renderGit, openGitHubModal, openGhSetupModal } from '/gitpane.js';
import { openEnvironmentsModal, openDoctorModal } from '/envpane.js';
import { NEEDS_INTERNET, WORKS_OFFLINE } from '/offline.js';
import { mountDownloads } from '/downloads.js';
import { createNetRetry, waitForNet, resumeMessages, joinResumed } from '/netretry.js';
import { steerNote, hasSteer, parseDelivery } from '/steering.js';
import { EXTRA_TOOL_DEFS, EXTRA_PLAN_TOOLS, parseLoopInterval } from '/extra-tools.js';
import { ghostWanted, ghostMessages, cleanGhost } from '/ghost.js';
import { estimateTokens, resultBudget, fitText, planCompaction, planOverflowCompaction, stepCrumbs, SUMMARY_PROMPT, summaryPrompt, isContextOverflowError, isTruncatedResponse, transcriptText, summaryBudget, digestText, cleanSummary, mergeSummary, usageFrom, addUsage, addModelUsage, usageLine, createHooks, COMPACT_AT, COMPACT_TO, requestNeed, untilCompact, countdownText, replyRoom, tokensShort } from '/context.js';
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
const md = window.renderMarkdown;
// Text the AI wrote reads the same everywhere it shows (thinking, helpers' answers, plan steps, questions, its
// summaries): Markdown like a reply. mdi is for one-line places.
const mdi = window.renderInline;
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// ------------------------------------------------------------------ fun bits
const TAGLINES = [
  'Like a real harness, minus the safety certification.',
  'No sign-in. No cloud account. No idea what it’s doing (it does, mostly).',
  'Your conversations travel by file, like it’s 1999.',
  'Now with 40% more punchlines per token.',
  'Approved by zero safety inspectors.',
  'Runs locally. Laughs globally.',
  'Hand-crafted artisanal tokens, locally sourced.',
  'Your data stays home. It’s grounded.',
  'Keep arms and legs inside the harness at all times.',
  'Do not operate heavy machinery while using this harness.',
  'Warning: may contain traces of sarcasm.',
  'Free hand warmer included (it’s your GPU).',
  'Works on my machine. Your machine is the cloud now.',
  'The rubber duck got promoted.',
  'No airbags. Plenty of punchlines.',
  'Has an undo button. Life doesn’t.',
];
const LOADING = [
  'Warming up the punchline…', 'Asking the rubber duck…', 'Consulting the clown council…', 'Rehearsing in the mirror…',
  'Tuning the laugh track…', 'Juggling tokens…', 'Inflating balloon animals…', 'Honking thoughtfully…',
];
const JOKES = [
  'I tried to write a joke about recursion, but first I had to write a joke about recursion.',
  'There are 10 kinds of people: those who read binary and those who wonder why this joke has 10 kinds.',
  'My code never has bugs. It just develops surprise features.',
  'I asked the AI for a harness. It gave me a seatbelt made of jokes.',
  'Why did the developer go broke? He used up all his cache.',
  'A SQL query walks into a bar, sees two tables and asks: “May I join you?”',
  'I would tell you a UDP joke, but you might not get it.',
  'Debugging: being the detective in a crime movie where you are also the murderer.',
];
const pick = (arr, seed) => arr[seed === undefined ? Math.floor(Math.random() * arr.length) : Math.abs(hash(seed)) % arr.length];
function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

// ------------------------------------------------------------------ internet tone tags & slang
// The system prompt explains tone tags in general; on top of that, every user message that uses one
// gets a short reading note, so even small local models don't take "/s" literally.
const TONE_TAGS = {
  s: 'sarcastic', sarc: 'sarcastic', j: 'joking', hj: 'half-joking', srs: 'serious', nsrs: 'not serious', lh: 'lighthearted',
  gen: 'genuine', g: 'genuine', genq: 'genuine question', pos: 'positive tone', neg: 'negative tone', neu: 'neutral tone',
  nm: 'not mad', nbh: 'not directed at anyone here', nay: 'not at you', ay: 'at you', rh: 'rhetorical', rt: 'rhetorical',
  t: 'teasing', ij: 'inside joke', p: 'platonic', r: 'romantic', c: 'copypasta', l: 'song lyrics', ly: 'song lyrics',
  li: 'literally', m: 'metaphorically', hyp: 'hyperbole', ex: 'exaggerating', f: 'fake', th: 'threat (usually a joking one)',
  cb: 'clickbait', q: 'quoting someone', ot: 'off-topic', lu: 'a little upset', nf: 'not forced', nbr: 'not being rude',
  npa: 'not passive-aggressive', pa: 'passive-aggressive', pc: 'positive connotation', nc: 'negative connotation', ref: 'a reference',
};
const SLANG = {
  lol: 'laughing', lmao: 'laughing hard', lmfao: 'laughing really hard', rofl: 'laughing hard', fr: 'for real', frfr: 'for real, seriously',
  ngl: 'not gonna lie', tbh: 'to be honest', tbf: 'to be fair', imo: 'in my opinion', imho: 'in my humble opinion', iirc: 'if I remember correctly',
  afaik: 'as far as I know', idk: 'I don’t know', idc: 'I don’t care', smh: 'shaking my head (disappointed)', ikr: 'I know, right?',
  iykyk: 'if you know, you know', istg: 'I swear to god', ong: 'on god (I swear)', deadass: 'seriously', lowkey: 'kind of / quietly',
  // Everyday words that are also slang (bet, cap, mid, based, cope, ratio, npc) are left to the system prompt.
  highkey: 'very / openly', 'no cap': 'no lie, for real', sus: 'suspicious', 'touch grass': 'go outside, you are too online',
  'skill issue': 'you just need to get better (teasing)', rizz: 'charm', delulu: 'delusional (playfully)', 'it’s giving': 'it has the vibe of',
  slay: 'did great', slayed: 'did great', goated: 'the best', bussin: 'really good', yapping: 'talking a lot',
  brainrot: 'silly low-effort internet content', 'main character energy': 'acting like the star of the story',
  wdym: 'what do you mean', wyd: 'what are you doing', hbu: 'how about you', nvm: 'never mind', tysm: 'thank you so much',
  ty: 'thank you', yw: 'you’re welcome', btw: 'by the way', fyi: 'for your information', irl: 'in real life', tldr: 'too long, didn’t read (summary)',
  pov: 'point of view (sets up a scenario)', ftw: 'for the win', asf: 'very', ykwim: 'you know what I mean', ofc: 'of course', omw: 'on my way',
  brb: 'be right back', gg: 'good game / it’s over', ez: 'easy', xd: 'laughing', '💀': 'dying of laughter (not literally)',
  '😭': 'laughing or overwhelmed (often not actually sad)', '🗿': 'deadpan, unimpressed', '🙏': 'please or thank you',
};
const TONE_RE = /(^|[\s(“"'])\/([a-z]{1,5})(?=\s*(?:$|[).,!?;:…”"'*~]|\/[a-z]|[A-Z](?![:\\/])|\p{Extended_Pictographic}))/gmu;
// Lines that look like shell commands: their /s, /q, /f are switches, not tone tags.
const CMD_LINE = /^\s*(?:[>$#]\s*)?(cmd|del|erase|rd|rmdir|dir|copy|xcopy|robocopy|move|shutdown|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|reg|wmic|format|start|choice|timeout|ping|tracert|net|sc|bcdedit|dism|diskpart|msiexec|powershell|pwsh|setx|where|tree|type|ren|cipher|takeown|runas|gpupdate|certutil|cscript|wscript)\b|\b(cmd|del|rd|rmdir|xcopy|robocopy|shutdown|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|wmic|bcdedit|dism|diskpart|msiexec|setx|takeown|gpupdate|certutil|cscript|wscript)(\.exe)?\s+\S*\/[a-z]/i;
const SLANG_WORDS = Object.keys(SLANG).filter((k) => /^[\p{L}’ ]+$/u.test(k));
const SLANG_EMOJI = Object.keys(SLANG).filter((k) => !SLANG_WORDS.includes(k));
const SLANG_RE = new RegExp(`(^|[^\\p{L}\\p{N}_-])(${SLANG_WORDS.sort((a, b) => b.length - a.length).map((k) => k.replace(/’/g, '[’\']').replace(/ /g, '\\s+')).join('|')})(?=$|[^\\p{L}\\p{N}_-])`, 'giu');

// Tone tags in prose (not in code, not in command lines), with their positions.
function findToneTags(text) {
  const out = []; let offset = 0; let fence = false;
  for (const line of String(text || '').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !CMD_LINE.test(line)) {
      const masked = line.replace(/`[^`]*`/g, (x) => ' '.repeat(x.length));
      for (const mt of masked.matchAll(TONE_RE)) {
        const tag = mt[2].toLowerCase();
        if (!TONE_TAGS[tag]) continue;
        const start = offset + mt.index + mt[1].length;
        out.push({ start, end: start + 1 + mt[2].length, tag, meaning: TONE_TAGS[tag] });
      }
    }
    offset += line.length + 1;
  }
  return out;
}
const stripToneTags = (text) => { let t = String(text || ''); for (const x of findToneTags(t).reverse()) t = t.slice(0, x.start) + t.slice(x.end); return t; };
function toneNote(text) {
  if (!text || text.length > 4000) return '';
  const tags = [...new Map(findToneTags(text).map((x) => [x.tag, x])).values()];
  const prose = String(text).replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  const slang = new Map();
  if (prose.length < 1500) {
    for (const mt of prose.matchAll(SLANG_RE)) { const k = mt[2].toLowerCase().replace(/'/g, '’').replace(/\s+/g, ' '); if (SLANG[k] && slang.size < 6) slang.set(k, SLANG[k]); }
    for (const e of SLANG_EMOJI) if (prose.includes(e) && slang.size < 6) slang.set(e, SLANG[e]);
  }
  if (!tags.length && !slang.size) return '';
  const parts = [
    ...tags.map((x) => `“/${x.tag}” = ${x.meaning}${x.tag === 's' || x.tag === 'sarc' ? ', so they mean the opposite of what they literally wrote' : ''}`),
    ...[...slang].map(([k, v]) => `“${k}” = ${v}`),
  ];
  return `[Reading guide added by Comedy Harness, not typed by the user: ${parts.join('; ')}.]`;
}
// ------------------------------------------------------------------ links the user types
// Full links (https://…, www.…) and bare domains with a common ending (example.com, site.io/path).
// File names like server.js or notes.md don't match because .js / .md aren't in the list.
const LINK_TLDS = 'com|org|net|io|dev|app|ai|co|gov|edu|mil|int|me|gg|tv|xyz|info|biz|us|uk|ca|de|fr|jp|id|in|au|ru|br|nl|es|it|cn|kr|eu|ch|se|no|pl|vn|my|sg|ph|th|tw|hk|nz|za|mx|ar|site|online|store|shop|tech|blog|page|wiki|news|link|so|to|ly|fm|cc|ws|gle|gl|art|live|space|cloud|games|lol|fun|top|club|pro|world|today|social|digital|media|studio|design|codes|run|sh';
const LINK_RE = new RegExp(String.raw`(?:https?:\/\/|www\.)[^\s<>"'\x60]+|(?<![\w@.\/:-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:${LINK_TLDS})(?::\d{2,5})?(?:\/[^\s<>"'\x60]*)?(?![\w-])`, 'gi');
function findLinks(text) {
  const out = [];
  for (const mt of String(text || '').matchAll(LINK_RE)) {
    let raw = mt[0];
    // Trailing punctuation belongs to the sentence, not the link (a closing ")" stays when the link opened one).
    while (/[.,;:!?'"\])}>*_~]$/.test(raw) && !(raw.endsWith(')') && (raw.match(/\(/g) || []).length >= (raw.match(/\)/g) || []).length)) raw = raw.slice(0, -1);
    if (!raw || /^(https?:\/\/|www\.)$/i.test(raw)) continue;
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { if (!new URL(href).hostname.includes('.') && !/localhost/i.test(href)) continue; } catch { continue; }
    out.push({ start: mt.index, end: mt.index + raw.length, raw, href, explicit: /^(https?:\/\/|www\.)/i.test(raw) });
  }
  return out;
}
const linkState = new Map(); // href -> true (real site) | false (doesn't exist) ; missing = not checked yet
const linkWaiting = new Set();
let linkTimer = 0;
// Asks the server (DNS lookup) which links are real, then recolors every link on screen.
function checkLinks(hrefs) {
  const todo = [...new Set(hrefs)].filter((h) => !linkState.has(h) && !linkWaiting.has(h));
  if (!todo.length) return;
  todo.forEach((h) => linkWaiting.add(h));
  clearTimeout(linkTimer);
  linkTimer = setTimeout(async () => {
    const batch = [...linkWaiting]; linkWaiting.clear();
    try {
      const r = await api('/api/link-check', { method: 'POST', body: JSON.stringify({ urls: batch }) });
      for (const h of batch) linkState.set(h, !!r.results?.[h]);
    } catch { /* offline or server busy: leave them uncolored */ }
    paintLinks();
    renderInputMirror();
  }, 250);
}
function linkClass(href) { const st = linkState.get(href); return st === true ? ' real' : st === false ? ' dead' : ''; }
function paintLinks(root = document) {
  const want = [];
  for (const a of $$('.ulink', root)) {
    const st = linkState.get(a.dataset.href);
    a.classList.toggle('real', st === true);
    a.classList.toggle('dead', st === false);
    if (st === undefined) want.push(a.dataset.href);
  }
  if (want.length) checkLinks(want);
}
// ---- Full paths in answers (C:\...\Calculator App, a file the AI made) are links: red, like a web link, once the
// server says the path exists, and a click shows it in File Explorer (a folder opens, a file is selected; nothing
// runs). Code blocks are left alone (they hold commands).
const pathState = new Map(); // path -> 'dir' | 'file' | null
const pathWaiting = new Set(); let pathTimer = null;
const PATH_RE = /[A-Za-z]:[\\/][^\n<>"|?*`]*/g;
// "C:\Users\me\Calculator App, then open it": the longest part that exists, cut at a word or punctuation.
function pathCandidates(raw) {
  const trim = (x) => x.replace(/[\s.,;:!?)\]'"]+$/, '');
  const out = []; let t = trim(raw);
  for (let k = 0; k < 10 && t.length > 3; k++) {
    out.push(t);
    const cut = Math.max(t.lastIndexOf(' '), t.lastIndexOf(','), t.lastIndexOf('('));
    if (cut <= 3) break;
    t = trim(t.slice(0, cut));
  }
  return out;
}
function checkPaths(paths) {
  for (const p of paths) if (!pathState.has(p)) pathWaiting.add(p);
  if (!pathWaiting.size) return;
  clearTimeout(pathTimer);
  pathTimer = setTimeout(async () => {
    const batch = [...pathWaiting].slice(0, 200); for (const p of batch) pathWaiting.delete(p);
    try { const r = await api('/api/fs/paths', { method: 'POST', body: JSON.stringify({ paths: batch }) }); for (const p of batch) pathState.set(p, r.paths?.[p] || null); }
    catch { for (const p of batch) pathState.set(p, null); }
    paintPaths(document);
  }, 200);
}
function paintPaths(root = document) {
  const boxes = [...(root.matches?.('.md, .studio') ? [root] : []), ...$$('.msg.assistant .md:not(.typing-live), .studio', root)];
  const want = [];
  for (const box of boxes) {
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('pre, a, .plink, button, textarea, input') ? NodeFilter.FILTER_REJECT : /[A-Za-z]:[\\/]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const node of nodes) {
      const text = node.nodeValue; const parts = []; let at = 0;
      for (const m of text.matchAll(PATH_RE)) {
        const cands = pathCandidates(m[0]);
        const hit = cands.find((c) => pathState.get(c));
        if (!hit) { if (cands.some((c) => !pathState.has(c))) want.push(...cands); continue; }
        parts.push(text.slice(at, m.index), { path: hit }); at = m.index + hit.length;
      }
      if (!parts.length) continue;
      parts.push(text.slice(at));
      const frag = document.createDocumentFragment();
      for (const p of parts) {
        if (typeof p === 'string') { if (p) frag.append(p); continue; }
        const a = document.createElement('a');
        a.className = 'plink'; a.dataset.reveal = p.path; a.textContent = p.path;
        a.title = pathState.get(p.path) === 'dir' ? 'Open this folder in File Explorer' : 'Show this file in File Explorer';
        frag.append(a);
      }
      node.replaceWith(frag);
    }
  }
  if (want.length) checkPaths(want);
}
async function revealPath(p) {
  try { await api('/api/fs/reveal', { method: 'POST', body: JSON.stringify({ path: p }) }); }
  catch (e) { toast(e.message, true); }
}
// Pictures in sent messages and Browser-tab screenshots open to look at (no marking up: a sent message is changed
// with Edit, which puts its pictures back in the message box, where they can be marked up).
document.addEventListener('click', (e) => {
  const pic = e.target.closest?.('.attach-thumbs img, .browser-shot');
  if (!pic || e.button !== 0) return;
  const mime = (pic.src.match(/^data:([^;,]+)/) || [])[1] || 'image/png';
  openImageViewer({ src: pic.src, name: pic.alt && pic.alt !== 'Browser preview' ? pic.alt : (state.browserState?.title || 'Screenshot'), mime, editable: false });
});
// "62 frames" on a sent video: every frame the AI was given, each with its tag under it ("clip.mp4 #12 frame"), like
// EveryInk's frames gallery. A frame that looked the same as the one before shows that one's picture.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-frames]');
  if (!btn || e.button !== 0) return;
  const [mid, aid] = btn.dataset.frames.split('|');
  const m = state.current?.messages.find((x) => x.id === mid);
  const a = (m?.attachments || []).find((x) => x.kind === 'video' && (x.id || '') === aid);
  if (a) openFramesViewer(a);
});
// "Sound picture" on a sent sound (or video): the picture of it the AI was given with its Sound Sheet.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-soundpic]');
  if (!btn || e.button !== 0) return;
  const [mid, aid] = btn.dataset.soundpic.split('|');
  const m = state.current?.messages.find((x) => x.id === mid);
  const a = (m?.attachments || []).find((x) => x.soundPic && (x.id || '') === aid);
  if (a) openImageViewer({ src: a.soundPic, name: a.name, mime: 'image/jpeg', editable: false, hint: T('The picture of the sound the AI gets with its Sound Sheet: waveform, spectrogram with the pitch line, and loudness over time.') });
});
const frameUrls = new WeakMap(); // frame → a blob: URL, so a long video's frames don't sit in the page as text
function frameUrl(f) {
  if (!f?.data) return '';
  if (!frameUrls.has(f)) {
    const bin = atob(String(f.data).replace(/^data:[^,]*,/, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    frameUrls.set(f, URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })));
  }
  return frameUrls.get(f);
}
function openFramesViewer(a) {
  const all = numberedFrames(a);
  const raw = new Map((a.frames || []).map((f, i) => [Number(f.n) || i + 1, f])); // the stored frames (blob URLs are kept per frame)
  const repeats = all.filter((f) => !f.data).length;
  const shape = Number(a.width) > 0 && Number(a.height) > 0 ? ` style="aspect-ratio:${Number(a.width)}/${Number(a.height)}"` : ' style="aspect-ratio:16/9"';
  const tiles = all.map((f) => {
    const pic = raw.get(f.data ? f.n : Number(f.same));
    return `<figure class="vf-tile${f.data ? '' : ' same'}"><button type="button" class="vf-pic" data-vf="${f.n}"${shape}><img loading="lazy" alt="" src="${frameUrl(pic)}"></button><figcaption><span class="notranslate">${esc(T('{0} #{1} frame', a.name, f.n))}</span><span class="vf-time">${esc(tileTime(f.t))}</span>${f.data ? '' : `<small>${esc(T('Same as #{0}', f.same))}</small>`}</figcaption></figure>`;
  }).join('');
  const sub = [T('{0} frames, {1} per second, each with the tag the AI sees under it.',all.length, Number(a.fps) || 5), repeats ? T('{0} looked the same as the frame before, so they are not sent again.', repeats) : ''].filter(Boolean).join(' ');
  openModal(`<h2 class="notranslate">${esc(a.name)}</h2><p class="sub">${esc(sub)}</p><div class="vf-grid">${tiles}</div><div class="modal-actions"><button class="btn primary" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.classList.add('wide');
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('.vf-grid').onclick = (ev) => {
      const b = ev.target.closest('[data-vf]'); if (!b) return;
      const f = all.find((x) => x.n === Number(b.dataset.vf));
      const img = b.querySelector('img'); if (!f || !img?.src) return;
      openImageViewer({ src: img.src, name: frameTag(a.name, f.n), mime: 'image/jpeg', editable: false, hint: '' });
    };
  });
}
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('[data-dlv-review]')) return;
  e.preventDefault();
  state.auxTab = 'files'; $('#side-panel').classList.remove('hidden'); renderAuxPane();
});
document.addEventListener('click', (e) => {
  const pf = e.target.closest?.('[data-pf-reveal]');
  if (!pf) return;
  e.preventDefault(); e.stopPropagation();
  revealPath(pf.dataset.pfReveal);
});
document.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-reveal]');
  if (!el) return;
  e.preventDefault(); e.stopPropagation();
  revealPath(el.dataset.reveal);
}, true);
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
      : `<abbr class="tone" title="Tone tag: ${esc(x.meaning)}">${esc(text.slice(x.start, x.end))}</abbr>`;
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
  input.classList.toggle('has-links', links.length > 0);
  if (!links.length) { mirror.textContent = ''; return; }
  checkLinks(links.map((l) => l.href));
  let h = ''; let at = 0;
  for (const l of links) { h += esc(text.slice(at, l.start)) + `<span class="mlink${linkClass(l.href)}">${esc(l.raw)}</span>`; at = l.end; }
  mirror.innerHTML = `${h}${esc(text.slice(at))}​`;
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

function toast(text, bad = false) {
  const t = document.createElement('div');
  t.className = `toast${bad ? ' bad' : ''}`;
  t.textContent = text;
  $('#toasts').append(t);
  // Long ones (a step to take afterwards) stay long enough to read: about 60 ms a character, up to 12 s.
  setTimeout(() => t.remove(), Math.min(12000, Math.max(bad ? 6000 : 3200, String(text).length * 60)));
}

// ------------------------------------------------------------------ boot
let downloadsBar = { poke() {} }; // the download bar, once it is on the page (public/downloads.js)
async function init() {
  [state.info, state.settings] = await Promise.all([api('/api/info'), api('/api/settings')]);
  state.projects = state.settings.projects || [];
  await setLanguage(state.settings.language || 'en'); // the app's language (Settings → General); English unless changed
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
  // The AI's folder (Documents\Comedy Harness, lib/workfolders.js): its folders made, and what is loose in it tidied once.
  // The page asks rather than the server at its start, so the servers the tests start leave Documents alone.
  setTimeout(() => api('/api/workfolders/ensure', { method: 'POST', body: '{}' }).catch(() => {}), 2500);
  // Code intelligence: the missing language servers, formatters, CodeGraph and RTK come by themselves (lib/codetools.js).
  // The page asks rather than the server at its start, so the servers the tests start stay offline.
  setTimeout(() => { if (state.settings.codeToolsAuto !== false) api('/api/codetools/install', { method: 'POST', body: JSON.stringify({ auto: true }) }).then(() => downloadsBar.poke()).catch(() => {}); }, 4000);
  setInterval(() => refreshUpdateButton(), 10 * 60000);
  bindEvents();
  // The Browser tab (public/browserpane.js): this chat's tabs, the live page and its controls.
  initBrowserPane({
    api, esc, ic, T, toast, popMenu, confirmDialog, openModal, closeModal,
    chat:() => (state.current ? (state.current.subagent ? chatOf(state.current.id) || state.current : state.current) : null),
    shown: () => state.auxTab === 'browser' && !!state.current && !$('#side-panel')?.classList.contains('hidden'),
    openPane: () => { state.auxTab = 'browser'; $('#side-panel')?.classList.remove('hidden'); renderAuxPane(); },
    stop: (id) => { stopRun(id); if (state.current) stopRun(state.current.id); },
    putInMessage: (text) => { const input = $('#input'); input.value = `${input.value ? `${input.value}\n` : ''}${text}`; autosize(); updateComposer(); input.focus(); },
    attachText: (name, text) => {
      state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n…[truncated]` : text });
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
    refreshSessions(),
    loadModels(),
    api('/api/customizations').catch(() => null),
    api('/api/tasks').catch(() => ({ tasks: [] })),
    loadStudioGuides(),
  ]);
  loadReaTools(); // in the background: the first time it starts REA once to read its tool list (about 5 s)
  loadMcpTools(state.settings.defaultWorkspace); // and the other MCP servers' tools (from the cache on disk)
  mods.start(); // your mods and the plugins' (public/mods.js)
  state.customizations = cust;
  state.tasks = tasksRes?.tasks || [];
  loadPrWatches(); // PRs this app is watching (GitHub checks, reviews, merges): polled while any is active
  loadDrafts();
  newChat(); // the app opens on the home page; earlier chats are in the sidebar
  // A window opened for one chat (desktop: Open in new window) shows that chat.
  const startChat = new URLSearchParams(location.search).get('chat');
  if (startChat && /^[\w-]{1,80}$/.test(startChat)) openSession(startChat).catch(() => {});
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

// The app is dark only (there is no theme setting).
function applyTheme() {
  document.documentElement.dataset.theme = 'dark';
}

// "OFFLINE" next to the HARNESS tag whenever this computer has no network connection.
function renderOffline() { const b = $('#offline-badge'); if (b) b.hidden = navigator.onLine; }
addEventListener('online', renderOffline);
addEventListener('offline', renderOffline);
renderOffline();

// Whole-screen-pixel gaps. At 125% display scaling a 2px gap is 2.5 screen pixels, which gets rounded to 3 on
// one side of a box and 2 on the other. --g2 is the nearest whole number of screen pixels at or below 2px
// (100%: 2px, 125%: 1.6px = 2 screen px, 150%: 2px = 3 screen px), so gaps using it are identical on every side.
// It updates if the display scaling changes.
// --dp is one screen pixel and --dp2 two, in CSS px (125%: 0.8px and 1.6px): icon buttons round their sizes to
// --dp2 so the button and its icon are both an even number of screen pixels and the icon has equal margins.
function syncDevicePixels() {
  const dpr = window.devicePixelRatio || 1;
  const root = document.documentElement.style;
  root.setProperty('--g2', `${Math.max(1, Math.floor(2 * dpr + 0.001)) / dpr}px`);
  root.setProperty('--dp', `${1 / dpr}px`);
  root.setProperty('--dp2', `${2 / dpr}px`);
  matchMedia(`(resolution: ${dpr}dppx)`).addEventListener('change', syncDevicePixels, { once: true });
}
syncDevicePixels();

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
const OPTICAL = '.btn, .new-btn, .ctx-btn, .seg button, .tabs button, .cust-tabs button, .aux-tabs button, .aux-mini, .chip, .badge, .count, .cust-badge, .skill-tag, .pp-rec, .conf, .proj-closed-pill, .msg .meta button, .ev-open, .brand-name .tag, .task-num, .task-ring span, .die, .coin-face, .starter, .code-wrap .code-head .icon-btn, .tip, .quick-opts button, .note-tags span, .note-links span, .made-ic i, .ctx-stops span, #keys-modal .key-cap kbd, .pr-pill, .up-pill, .gh-badge, .gh-label, .env-default-badge, .doctor-badge, .g-conflict-badge, .g-note-count, .br-dev-btn, .pf-reveal';
const inkCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const iconInk = new Map(); // href -> share of the viewBox width the drawing covers (stroke included)
function iconSideGap(svg) {
  const href = svg.querySelector('use')?.getAttribute('href'); if (!href) return 0;
  if (!iconInk.has(href)) {
    const sym = document.querySelector(href); const vb = sym?.viewBox?.baseVal; let share = 1;
    if (sym && vb?.width) {
      const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); host.style.cssText = 'position:absolute;left:-999px;width:0;height:0';
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); for (const c of sym.children) g.append(c.cloneNode(true));
      host.append(g); document.body.append(host);
      const stroked = [...sym.children].some((c) => c.getAttribute('stroke') !== 'none');
      share = Math.min(1, (g.getBBox().width + (stroked ? parseFloat(getComputedStyle(svg).strokeWidth) || 1.8 : 0)) / vb.width);
      host.remove();
    }
    iconInk.set(href, share);
  }
  const w = parseFloat(getComputedStyle(svg).width) || 0;
  return (w * (1 - iconInk.get(href))) / 2;
}
// Where the letters' ink starts and ends inside the text's advance width. measureText's ink bounds are rounded
// outwards by about a pixel, so the text is drawn 8× larger and the pixels are scanned instead (cached per label).
const textInkCache = new Map();
function textInk(node) {
  const cs = getComputedStyle(node.parentElement);
  let t = node.data.replace(/\s+/g, ' ').trim();
  if (cs.textTransform === 'uppercase') t = t.toUpperCase();
  const S = 8, size = parseFloat(cs.fontSize) || 13, ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
  const key = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}|${ls}|${t}`;
  if (!textInkCache.has(key)) {
    inkCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${size * S}px ${cs.fontFamily}`;
    inkCtx.letterSpacing = `${ls * S}px`;
    const m = inkCtx.measureText(t), pad = 4 * S;
    const W = Math.ceil(m.width + 2 * pad), H = Math.ceil(size * S * 2);
    const cv = inkCtx.canvas; if (cv.width < W) cv.width = W; if (cv.height < H) cv.height = H;
    inkCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${size * S}px ${cs.fontFamily}`; inkCtx.letterSpacing = `${ls * S}px`; // reset by resizing
    inkCtx.clearRect(0, 0, cv.width, cv.height); inkCtx.fillStyle = '#000'; inkCtx.textBaseline = 'middle';
    inkCtx.fillText(t, pad, H / 2);
    const px = inkCtx.getImageData(0, 0, W, H).data;
    let lo = -1, hi = -1;
    for (let x = 0; x < W && lo < 0; x++) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 40) { lo = x; break; }
    for (let x = W - 1; x >= 0 && hi < 0; x--) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 40) { hi = x + 1; break; }
    textInkCache.set(key, lo < 0 ? { start: 0, end: 0 } : { start: (lo - pad) / S, end: (m.width - (hi - pad)) / S });
  }
  return { ...textInkCache.get(key), key };
}
function opticalCentre(el) {
  // the first and last visible things inside, in order: text runs and icons
  const items = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.data.trim()) items.push(c); }
      else if (c.nodeType === 1) {
        if (c.matches('svg')) { if (getComputedStyle(c).display !== 'none') items.push(c); }
        else if (getComputedStyle(c).display !== 'none') walk(c);
      }
    }
  };
  walk(el);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  let left, right, key = '';
  if (first.nodeType === 3) { const k = textInk(first); left = k.start; key += k.key; } else { left = iconSideGap(first); key += first.querySelector('use')?.getAttribute('href'); }
  if (last.nodeType === 3) { const k = textInk(last); right = k.end; key += k.key; } else { right = iconSideGap(last); key += last.querySelector('use')?.getAttribute('href'); }
  if (el.dataset.ok === key) return;
  el.dataset.ok = key;
  const s = (right - left) / 2; // positive: the ink sits left of centre, move it right
  if (el.dataset.opl == null) { const cs = getComputedStyle(el); el.dataset.opl = parseFloat(cs.paddingLeft) || 0; el.dataset.opr = parseFloat(cs.paddingRight) || 0; }
  const pl = +el.dataset.opl, pr = +el.dataset.opr;
  if (Math.abs(s) < 0.05) { el.style.paddingLeft = ''; el.style.paddingRight = ''; return; }
  if (pl >= Math.abs(s) && pr >= Math.abs(s)) { el.style.paddingLeft = `${pl + s}px`; el.style.paddingRight = `${pr - s}px`; }
  else if (s > 0) { el.style.paddingLeft = `${pl + 2 * s}px`; el.style.paddingRight = ''; } // fixed-size box without padding
  else { el.style.paddingRight = `${pr - 2 * s}px`; el.style.paddingLeft = ''; }
}
let opticalQueue = new Set(), opticalFrame = 0;
function queueOptical(root) {
  if (root.nodeType !== 1) root = root.parentElement; if (!root) return;
  opticalQueue.add(root);
  if (!opticalFrame) opticalFrame = requestAnimationFrame(() => {
    opticalFrame = 0; const roots = opticalQueue; opticalQueue = new Set();
    const els = new Set();
    for (const r of roots) { if (!r.isConnected) continue; const own = r.closest(OPTICAL); if (own) els.add(own); for (const e of r.querySelectorAll(OPTICAL)) els.add(e); }
    for (const e of els) { try { opticalCentre(e); } catch { /* never break the page over a pixel */ } }
  });
}
new MutationObserver((list) => { for (const m of list) { if (m.type === 'attributes' && m.attributeName === 'style') continue; queueOptical(m.target); } })
  .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
document.fonts?.ready.then(() => queueOptical(document.body));
queueOptical(document.body);

// Range sliders: color the part of the track left of the thumb. --p is how far along the thumb is (0 to 1); the CSS
// turns it into the thumb's centre, so the color ends exactly under the thumb.
function paintRange(r) {
  const min = Number(r.min || 0), max = Number(r.max || 100), p = max > min ? (Number(r.value) - min) / (max - min) : 0;
  r.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
}
document.addEventListener('input', (e) => { if (e.target.matches?.('input[type=range]')) paintRange(e.target); });

// Settings → Context length snaps to Ollama's stops (its own settings page offers the same fixed list, 4k to 256k).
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
const providerName = (id) => PROVIDER_MAP[id]?.name || id;
const CLOUD_COUNT = PROVIDERS.filter((p) => !p.keyOptional).length; // named providers, not counting Custom
const cloudCache = new Map(); // provider id -> { at, models, error }
const GUESS_THINK = /reason|think|(^|[-/:])r1\b|(^|\/)o[134](-|$)|qwq|deepseek-v4|kimi-k2\.5|glm-4\.[5-9]|gpt-5/i;
const GUESS_VISION = /vision|-vl\b|vl-|gpt-4o|gpt-4\.1|gpt-5|claude|gemini|pixtral|llava|llama-4|grok-4|kimi-k2\.5|mistral-medium|mistral-small-3/i;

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
async function loadModels(force = false) {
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
    api(`/api/local-engines${force ? '?force=1' : ''}`).then((r) => {
      const list = [];
      for (const e of r.engines || []) {
        PROVIDER_MAP[e.id] = { id: e.id, name: e.name, wire: 'openai', local: true, keyOptional: true, discover: false, engine: e.kind, models: [] };
        for (const x of e.models || []) list.push({ provider: e.id, name: x.id, label: x.name || x.id, wire: 'openai', local: true, loaded: x.loaded !== false, caps: ['completion', ...(x.tools === false ? [] : ['tools']), ...(x.think ? ['thinking'] : []), ...(x.vision ? ['vision'] : [])], ctx: x.ctx || 8192 });
      }
      m.engines = list; m.engineList = r.engines || [];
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
  return routeTurn({ virtualModel: m, text: fallbackText, mode: s?.mode || 'chat', candidates: physicalModels(), online: navigator.onLine !== false, settings: state.settings })?.model || physicalModels()[0] || null;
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
function fmtBytes(n) { if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return `${n.toFixed(i > 2 ? 1 : 0)} ${u[i]}`; }

function renderStatus() {
  const m = state.models;
  const parts = [`<span><i class="led ${m.ollamaOk ? 'ok' : 'off'}"></i>Ollama ${m.ollamaOk ? `· ${m.ollama.length} model${m.ollama.length === 1 ? '' : 's'}` : 'offline'}</span>`];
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
  if (!s?.id) return 'on'; // titles, summaries and other short jobs with no chat: the provider's default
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
  $('#model-label').textContent = m ? (m.label || m.name) : T('No model');
  $('#model-btn').title = m ? `${m.provider === 'ollama' ? 'Ollama' : providerName(m.provider)} · ${m.name}` : 'Model and effort';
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
  const m = activeModel();
  const cur = modelKey(m);
  const row = (x, recent) => {
    const caps = (x.caps || []).filter((c) => ['vision', 'tools', 'thinking'].includes(c)).map((c) => `<span class="badge ${c}">${c}</span>`).join(' ');
    const info = x.provider === 'ollama' ? [x.params, fmtBytes(x.size)].filter(Boolean).join(' · ') : [x.ctx ? `${x.ctx >= 1e6 ? `${+(x.ctx / 1e6).toFixed(1)}M` : `${Math.round(x.ctx / 1000)}k`} ctx` : '', x.local && x.loaded === false ? T('not loaded') : ''].filter(Boolean).join(' · ');
    const find = `${x.label || ''} ${x.name} ${x.provider === 'ollama' ? 'ollama local' : `${providerName(x.provider)}${x.local ? ' local' : ''}`}`.toLowerCase();
    return `<div class="m-item ${modelKey(x) === cur ? 'sel' : ''}" data-key="${esc(modelKey(x))}" data-find="${esc(find)}"${recent ? ' data-recent="1"' : ''} title="${esc(x.name)}" data-keep="title"><span class="notranslate">${esc(x.label || x.name)}</span> ${caps}<small>${esc(recent ? `${x.provider === 'ollama' ? 'Ollama' : providerName(x.provider)}${info ? ` · ${info}` : ''}` : info)}</small></div>`;
  };
  const item = (x) => row(x, false); // one argument: it is used with .map
  const provs = configuredProviders();
  let h = allModels().length > 8 ? `<div class="mm-search"><input type="search" id="mm-filter" placeholder="Filter models…" autocomplete="off" value="${esc(filterText)}"></div>` : '';
  h += '<div class="mm-list">';
  // Recently used (noteModelUsed): shown once there are enough models to scroll through. A filter hides it, so a search
  // lists each model once.
  const recent = allModels().length > 6 ? (state.settings.recentModels || []).map((r) => allModels().find((x) => x.provider === r?.provider && x.name === r?.name)).filter(Boolean) : [];
  if (recent.length > 1) h += `<div class="m-group mm-recent">${esc(T('Recently used'))}</div>${recent.map((x) => row(x, true)).join('')}`;
  const vms = virtualModels(); // Auto Router (lib/router.js): picks a model for each turn
  if (vms.length) h += `<div class="m-group">${esc(T('Auto Router'))}</div>${vms.map(item).join('')}`;
  if (!provs.length) h += `<div class="m-group">Cloud models</div><div class="m-item" data-action="settings"><span>Add an API key in Settings → (${CLOUD_COUNT} providers)</span></div>`;
  for (const p of provs) {
    h += `<div class="m-group notranslate">${esc(p.name)}</div>`;
    h += state.models.cloud.filter((x) => x.provider === p.id).map(item).join('');
    if (state.models.errors[p.id]) h += `<div class="m-item muted m-note" data-action="settings"><span>${ic('alert', 'inl')} ${esc(state.models.errors[p.id])}</span></div>`;
  }
  h += '<div class="m-group">Ollama · on this computer</div>';
  h += state.models.ollamaOk ? (state.models.ollama.map(item).join('') || '<div class="m-item" data-action="models"><span>No local models yet. Get one →</span></div>')
    : `<div class="m-item muted" data-action="models"><span>Ollama isn’t reachable at ${esc(state.settings.ollamaUrl)}</span></div>`;
  for (const e of state.models.engineList || []) {
    h += `<div class="m-group"><span class="notranslate">${esc(e.name)}</span> · ${esc(T('on this computer'))}</div>`;
    h += state.models.engines.filter((x) => x.provider === e.id).map(item).join('') || `<div class="m-item muted" data-action="engines"><span>${esc(T('No models loaded'))}</span></div>`;
  }
  h += '</div>';
  h += `<div class="mm-row effort"><span>Effort${canThink(m) ? '' : '<small>This model has no thinking control</small>'}</span><div class="seg">${EFFORTS.map(([k, l]) => `<button data-effort="${k}" class="${k === effortOf() && canThink(m) ? 'on' : ''}" ${canThink(m) ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>`;
  h += `<label class="mm-row"><span>Web search<small>Let the AI look things up online when it helps</small></span><input type="checkbox" class="switch" id="web-switch" ${state.settings.webSearch !== false ? 'checked' : ''}></label>`;
  // The model above belongs to this chat only; new chats start with the one used last (newChatModel).
  h += '<div class="mm-row"><span>New chats<small>Start with the model you used last</small></span></div>';
  h += '<div class="m-sep"></div><div class="m-item" data-action="keys"><span>API keys and providers…</span></div><div class="m-item" data-action="models"><span>Manage local models…</span></div>';
  menu.innerHTML = h;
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
}
// Every conversation keeps its own model: picking one here changes only this chat (other chats keep theirs). The
// next new chat starts with the model picked or sent with last (newChatModel); the default is only a fallback.
function selectModel(key) {
  const m = allModels().find((x) => modelKey(x) === key);
  if (!m) return;
  const ref = { provider: m.provider, name: m.name };
  if (state.current) { state.current.model = ref; touch(state.current, false, true); }
  noteModelUsed(ref);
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
// The model menu's "Recently used": the last few models picked or sent with, newest first, so a model used a moment
// ago is one click away instead of a search or a scroll through every provider.
const RECENT_MODELS = 5;
function noteModelUsed(m) {
  if (!m?.name || m.provider === 'studio') return;
  const was = state.settings.lastModel;
  const recent = Array.isArray(state.settings.recentModels) ? state.settings.recentModels : [];
  if (was?.provider === m.provider && was?.name === m.name && recent[0]?.provider === m.provider && recent[0]?.name === m.name) return;
  state.settings.lastModel = { provider: m.provider, name: m.name };
  state.settings.recentModels = [state.settings.lastModel, ...recent.filter((x) => x && !(x.provider === m.provider && x.name === m.name))].slice(0, RECENT_MODELS);
  api('/api/settings', { method: 'PUT', body: JSON.stringify({ lastModel: state.settings.lastModel, recentModels: state.settings.recentModels }) }).catch(() => {});
}
// The folder a new chat starts in: none (No project), unless Settings → General names a real default folder. The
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
// Fork: a new chat with this chat's messages (all of them, up to a message index, or to the end of the turn a
// message id belongs to) and its setup (folder, environment, checkout, model, mode, extra folders); the original stays.
// /handoff (public/handoff.js): a new chat in the same folder that starts from a brief of this one (what was asked,
// the files changed, the commands run, the decisions, what is still open), edited here before it is sent.
function openHandoff(s, goal = '') {
  if (!s.messages.some((m) => m.role === 'user')) { toast(T('Nothing to hand off yet.')); return; }
  openModal(`<h2>${esc(T('Handoff to a new chat'))}</h2>
    <p class="sub">${esc(T('A new chat in the same folder starts from a short brief of this one. Edit it before it is sent.'))}</p>
    <div class="field"><label for="ho-goal">${esc(T('Next goal'))}</label><input type="text" id="ho-goal" value="${esc(goal)}" placeholder="${esc(T('What the new chat should do next'))}"></div>
    <label class="check"><input type="checkbox" id="ho-sum" checked> <span>${esc(T('Add a summary written by the model'))} <span class="muted">${esc(T('One more model call.'))}</span></span></label>
    <div class="field"><label for="ho-draft">${esc(T('First message'))}</label><textarea id="ho-draft" rows="11" class="notranslate" spellcheck="false"></textarea></div>
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Cancel'))}</button><button class="btn primary" data-x="go">${esc(T('Start new chat'))}</button></div>`, (el) => {
    const draft = $('#ho-draft', el);
    let summary = '';
    let edited = false;
    const fill = () => { if (!edited) draft.value = buildHandoffDraft(s, $('#ho-goal', el).value, { summary }); };
    fill();
    draft.oninput = () => { edited = true; };
    $('#ho-goal', el).oninput = fill;
    $('#ho-sum', el).onchange = async (e) => {
      if (!e.target.checked) { summary = ''; fill(); return; }
      const model = modelInfo(s.model) || activeModel();
      const said = s.messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden).slice(-24).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content).slice(0, 1500)}`).join('\n\n');
      e.target.disabled = true;
      try { summary = String(await complete(model, [{ role: 'system', content: 'Summarize this chat for whoever continues the work in a new chat: the goal, what was done, the decisions and what is still open. At most 8 short bullet points. No preamble.' }, { role: 'user', content: said.slice(-24000) }]) || '').trim(); }
      catch (err) { toast(err.message, true); e.target.checked = false; summary = ''; }
      e.target.disabled = false;
      fill();
    };
    $('#ho-sum', el).dispatchEvent(new Event('change'));
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=go]').onclick = async () => {
      const text = draft.value.trim();
      if (!text) { toast(T('Write the first message.'), true); return; }
      closeModal();
      newChat({ ...(s.noFolder ? { noFolder: true } : { workspace: s.workspace }), ...(s.model ? { model: { ...s.model } } : {}), ...(s.mode ? { mode: s.mode } : {}), ...(s.permission ? { permission: s.permission } : {}), title: `${shownTitle(s.title)} (${T('handoff')})`, handoffFrom: s.id });
      $('#input').value = text; autosize();
      await send();
    };
  });
}
// /tree (public/sessiontree.js): every branch of this chat (Edit and Retry keep the earlier versions), to switch to
// one, or to carry a short summary of another one into this one.
function openTree(s) {
  if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return; }
  const t = treeOf(s);
  const branches = listBranches(t);
  const rows = branches.map((b) => `<div class="model-row" data-leaf="${esc(b.leafId)}"><div class="grow"><div class="mr-name notranslate" style="white-space:normal">#${b.index} ${esc(b.label)}</div>
      <div class="mr-info">${esc([T(b.turns === 1 ? '{0} turn' : '{0} turns', b.turns), b.updated ? rel(b.updated) : '', b.active ? T('the one shown') : ''].filter(Boolean).join(' · '))}</div></div>
      ${b.active ? '' : `<button class="btn small" data-k="sum">${esc(T('Summarize into this branch'))}</button><button class="btn small primary" data-k="go">${esc(T('Switch to branch'))}</button>`}</div>`).join('');
  openModal(`<h2>${esc(T('Branches'))}</h2><p class="sub">${esc(T('Edit and retry keep earlier versions as branches.'))}</p>
    ${branches.length > 1 ? rows : `<p class="empty-note">${esc(T('This chat has one branch. Edit a message or retry an answer to start another.'))}</p>`}
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('[data-leaf]').forEach((row) => {
      const leaf = row.dataset.leaf;
      const b = branches.find((x) => x.leafId === leaf);
      const go = row.querySelector('[data-k=go]');
      if (go) go.onclick = () => {
        const r = switchTo(t, leaf, { toLatestLeaf: true });
        if (!r.ok) { toast(r.error, true); return; }
        const onPath = new Set(r.path.map((m) => m.id));
        s.messages = r.path; // (the copy's messages: the kept versions are tree nodes now, not keepBranch tails)
        const rest = t.messages.filter((m) => !onPath.has(m.id));
        if (rest.length) s.treeRest = rest; else delete s.treeRest;
        delete s.rootBranch;
        closeModal(); touch(s, true); renderMessages();
      };
      const sum = row.querySelector('[data-k=sum]');
      if (sum) sum.onclick = async () => {
        const r = summarizeBranch(t, leaf);
        if (!r.ok) { toast(T('Nothing on that branch to summarize.')); return; }
        sum.disabled = true; sum.textContent = T('Summarizing…');
        let text = '';
        try { text = String(await complete(modelInfo(s.model) || activeModel(), r.messages) || '').trim(); } catch (e) { toast(e.message, true); }
        const note = formatBranchSummaryNote(text, { branchLabel: b?.label || '' });
        if (!note) { openTree(s); return; }
        // It goes with your next message, like /inject (the AI reads it as context).
        (state.injected ||= new Map()).set(s.id, [...(state.injected.get(s.id) || []), { kind: 'inject', text: note }]);
        closeModal(); toast(T('The summary goes with your next message.'));
      };
    });
  });
}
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
  toast(T('Forked conversation'));
}

// ---- Git, GitHub and environments (public/gitpane.js, public/envpane.js): what those panes need from the app.
function gitCtx(s) {
  return {
    ws: s?.noFolder ? '' : (s?.workspace || ''), chatId: () => s?.id || state.current?.id || '',
    api, esc, T, toast, confirmDialog, formDialog, openModal, closeModal, putSettings, md,
    rerender: () => { if (!s || state.current?.id === s.id) { renderAuxPane(); schedulePrPill(); } },
    attachText: (name, text) => attachTextToComposer(name, text),
    setInput: (text) => setComposerText(text),
    onWatchChange: (w) => syncWatchState(s?.id || state.current?.id, w),
    onProjectAdded: (proj) => refreshProjectsAndRender(proj),
  };
}
function envCtx(s) {
  return {
    ws: s?.noFolder ? '' : (s?.workspace || ''),
    api, esc, T, toast, confirmDialog, formDialog, openModal, closeModal, putSettings,
    pickFolder: async (start) => {
      const p = await pickFolderNative(start || '', 'folder');
      if (p === undefined) { toast(T('The folder picker is not available here. Type the path instead.'), true); return null; }
      return p || null;
    },
    ...(s ? { applyEnvironment: (env) => applyEnvironmentToChat(s, env) } : {}),
    openGhSetup: (guide, onDone) => openGhSetupModal(gitCtx(s), guide, { onDone }),
  };
}
function attachTextToComposer(name, text) {
  text = String(text || '');
  state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n…[truncated]` : text });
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
// The environment picked in Environments → Use here: its folder, checkout and permission become this chat's.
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
  btn.title = env ? T('Environment: {0}', env.name) + (extra ? ` · ${T('{0} extra folders', extra)}` : '') : T('Environments: folders, worktrees and remote machines');
  btn.setAttribute('data-keep', 'title data-tip'); // already in the app's language, and may hold a name
}
function openEnvironments(s = state.current) {
  Promise.resolve().then(() => openEnvironmentsModal(envCtx(s))).catch((e) => toast(e.message, true));
}
function openDoctor(s = state.current) {
  Promise.resolve().then(() => openDoctorModal(envCtx(s))).catch((e) => toast(e.message, true));
}

// ---- The PR pill (topbar): the pull request for this chat's branch, its checks and whether it is watched.
const prCache = new Map(); // normWs(ws) -> { at, branch, pr, repo }
const PR_TTL = 30000;
let prPillTimer = 0;
function schedulePrPill(force = false) {
  clearTimeout(prPillTimer);
  prPillTimer = setTimeout(() => refreshPrPill(state.current, force), force ? 0 : 400);
}
function prChecks(pr) {
  const FAIL = new Set(['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);
  const PASS = new Set(['success', 'completed', 'neutral', 'skipped']);
  let failed = 0, pending = 0, passed = 0;
  for (const c of pr?.checks || []) {
    const st = String(c.state || c.conclusion || c.status || '').toLowerCase();
    if (FAIL.has(st)) failed++; else if (PASS.has(st)) passed++; else pending++;
  }
  return { failed, pending, passed, overall: failed ? 'fail' : pending ? 'pending' : passed ? 'pass' : 'none' };
}
// Called by the Files tab after it reads git status: a new branch means the cached PR is someone else's.
function notePrBranch(ws, branch) {
  const c = prCache.get(normWs(ws));
  if (c && branch && c.branch && c.branch !== branch) { prCache.delete(normWs(ws)); schedulePrPill(); }
}
async function refreshPrPill(s, force = false) {
  const pill = $('#pr-pill'); if (!pill) return;
  const hide = () => { pill.classList.add('hidden'); pill.innerHTML = ''; pill.dataset.number = ''; };
  const ws = s && !s.noFolder ? s.workspace : '';
  if (!ws || /^(ssh|wsl):/i.test(ws)) { hide(); return; }
  const key = normWs(ws);
  let c = prCache.get(key);
  if (force || !c || Date.now() - c.at > PR_TTL) {
    try {
      const r = await api(`/api/git/prs/branch?workspace=${encodeURIComponent(ws)}`);
      c = { at: Date.now(), branch: r?.branch || r?.pr?.head || '', pr: r?.error ? null : r?.pr || null, repo: r?.repo || null };
    } catch { c = { at: Date.now(), branch: '', pr: null, repo: null }; }
    prCache.set(key, c);
  }
  if (state.current?.id !== s.id) return; // switched chats while it loaded
  const watch = (state.prWatches || new Map()).get(s.id) || null;
  const pr = c.pr || (watch?.active && normWs(watch.workspace) === key ? { number: watch.number, title: watch.title, state: watch.state, checks: [] } : null);
  if (!pr?.number) { hide(); return; }
  const merged = pr.state === 'merged' || pr.merged;
  const sum = c.pr ? prChecks(c.pr) : { overall: watch?.checks?.overall || 'none' };
  const tone = merged ? 'merged' : pr.state === 'closed' ? 'closed' : sum.overall === 'fail' ? 'bad' : sum.overall === 'pass' ? 'ok' : 'wait';
  const statusText = merged ? T('Merged') : pr.state === 'closed' ? T('Closed') : sum.overall === 'fail' ? T('Checks failing') : sum.overall === 'pass' ? T('Checks passing') : sum.overall === 'pending' ? T('Checks running') : T('No checks');
  const watched = !!(watch?.active && watch.number === pr.number);
  pill.dataset.number = pr.number;
  pill.className = `pr-pill tone-${tone}${watched ? ' watched' : ''}`;
  pill.innerHTML = `${ic('git-pr')}<span class="pr-num notranslate">#${esc(pr.number)}</span><span class="pr-dot"></span>${watched ? `<span class="pr-watch">${ic(watch.autoFix ? 'zap' : 'eye')}</span>` : ''}`;
  pill.title = `${T('Pull request #{0}', pr.number)}${pr.title ? ` · ${pr.title}` : ''}\n${statusText}${watched ? `\n${watch.autoFix ? T('Watched: auto-fix is on') : T('Watched')}` : ''}`;
  pill.setAttribute('data-keep', 'title data-tip');
}

// ---- PR watches (lib/prwatch.js): the server polls GitHub; the page follows the events while any watch is active.
async function loadPrWatches() {
  try {
    const r = await api('/api/github/watch');
    state.prWatches = new Map((r?.watches || []).filter((w) => w?.chatId && w.active !== false).map((w) => [w.chatId, w]));
  } catch { state.prWatches ||= new Map(); }
  syncPrPoller();
}
function syncWatchState(chatId, w) {
  if (!chatId) return;
  state.prWatches ||= new Map();
  if (w && w.active !== false) state.prWatches.set(chatId, w);
  else state.prWatches.delete(chatId);
  syncPrPoller();
  if (state.current?.id === chatId) schedulePrPill(true);
}
let prPoller = 0, prPolling = false;
function syncPrPoller() {
  const any = (state.prWatches?.size || 0) > 0;
  if (any && !prPoller) prPoller = setInterval(pollPrWatches, 15000);
  else if (!any && prPoller) { clearInterval(prPoller); prPoller = 0; }
}
async function pollPrWatches() {
  if (prPolling || !state.prWatches?.size) return;
  prPolling = true;
  try {
    for (const [chatId, old] of [...state.prWatches]) {
      let r;
      try { r = await api(`/api/github/watch?chat=${encodeURIComponent(chatId)}`); } catch { continue; }
      const w = r?.watch || null;
      if (!w || w.active === false) {
        // The server drops a watch once its PR is merged or closed: find out which, then tidy up.
        state.prWatches.delete(chatId);
        await prFinished(chatId, old);
        continue;
      }
      state.prWatches.set(chatId, w);
      const events = (w.events || []).filter((e) => e?.id);
      if (events.length) {
        const upToId = events[events.length - 1].id; // the server keeps them in order and drops up to this one
        await api('/api/github/watch/ack', { method: 'POST', body: JSON.stringify({ chatId, upToId }) }).catch(() => {});
        for (const ev of events) await handlePrEvent(chatId, w, ev);
      }
      if (state.current?.id === chatId) schedulePrPill(true);
    }
  } finally { prPolling = false; syncPrPoller(); }
}
async function prFinished(chatId, old) {
  if (!old?.number) return;
  let st = '';
  if (old.workspace) {
    try { const r = await api(`/api/git/prs/get?workspace=${encodeURIComponent(old.workspace)}&number=${encodeURIComponent(old.number)}`); st = r?.pr?.merged ? 'merged' : r?.pr?.state || ''; } catch { /* unknown */ }
  }
  if (state.current?.id === chatId) schedulePrPill(true);
  // Still open (unwatched from another window) or unknown: nothing to report.
  if (st !== 'merged' && st !== 'closed') return;
  await handlePrEvent(chatId, old, { type: st, number: old.number, autoArchive: old.autoArchive });
}
const prReported = new Set(); // "chat:number" already reported as merged or closed
// One event from a watched PR: failing checks, new review comments or conflicts start a fix turn when auto-fix is
// on (queued behind a running reply); merged and closed say so and, with auto-archive, tidy the chat away.
async function handlePrEvent(chatId, w, ev) {
  const n = ev.number || w?.number;
  if (['checks_failed', 'review_comments', 'conflicts'].includes(ev.type)) {
    const autoFix = ev.autoFix ?? w?.autoFix;
    if (!autoFix) { toast(ev.message || prEventText(ev.type, n), ev.type !== 'review_comments'); return; }
    const s = await ensureLoaded(chatId);
    if (!s) return;
    sendPromptTo(s, prFixPrompt(ev, n));
    toast(T('Auto-fix triggered for PR #{0}', n));
    return;
  }
  if (ev.type === 'checks_passed') { toast(T('PR #{0}: all checks passed', n)); return; }
  if (ev.type === 'merged' || ev.type === 'closed') {
    if (prReported.has(`${chatId}:${n}`)) return;
    prReported.add(`${chatId}:${n}`);
    toast(ev.type === 'merged' ? T('PR #{0} merged', n) : T('PR #{0} closed', n));
    if (ev.autoArchive ?? w?.autoArchive) await archiveChat(chatId);
  }
}
function prEventText(type, n) {
  return type === 'checks_failed' ? T('PR #{0}: checks failed', n) : type === 'conflicts' ? T('PR #{0} has merge conflicts', n) : T('PR #{0} has new review comments', n);
}
function prFixPrompt(ev, n) {
  const lines = [];
  if (ev.type === 'checks_failed') {
    lines.push(`The CI checks on pull request #${n} failed${ev.failedNames?.length ? `: ${ev.failedNames.join(', ')}` : ''}.`);
    lines.push('Use github_checks to read the failing jobs, find the cause, fix it in this branch, run the relevant tests, then commit and push the fix.');
    if (ev.failedLog) lines.push('', 'Failed log (tail):', '```', String(ev.failedLog).slice(-6000), '```');
  } else if (ev.type === 'conflicts') {
    lines.push(`Pull request #${n} has merge conflicts with its base branch.`);
    lines.push('Bring in the base branch, resolve the conflicts carefully (keep both sides\' intent), run the tests, then commit and push.');
  } else {
    lines.push(`Pull request #${n} has new unresolved review comments.`);
    lines.push('Address each one in the code (or explain why not), run the tests, then commit and push. Reply on the PR when done.');
    for (const c of (ev.unresolvedComments || []).slice(0, 20)) lines.push(`- ${c.path ? `${c.path}${c.line ? `:${c.line}` : ''} ` : ''}${c.author ? `(${c.author}) ` : ''}${String(c.body || '').replace(/\s+/g, ' ').slice(0, 600)}`);
  }
  if (ev.message && !lines.includes(ev.message)) lines.push('', ev.message);
  return lines.join('\n');
}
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
  state.loaded.set(id, s);
  return s;
}
// Sends a prompt into a chat without the composer (PR auto-fix, /loop): queued when that chat is busy.
function sendPromptTo(s, text) {
  if (!s || !String(text || '').trim()) return;
  if (isRunning(s.id)) {
    state.autoQueued ||= new Map();
    const q = state.autoQueued.get(s.id) || [];
    q.push(text); state.autoQueued.set(s.id, q);
    return;
  }
  if (!s.model?.name) { const m = activeModel(); if (!m) { toast('No model available yet. Add an API key in Settings → Models & keys, or start Ollama.', true); return; } s.model = { provider: m.provider, name: m.name }; }
  s.messages.push({ id: uid(), role: 'user', content: text, attachments: [], ts: Date.now() });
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
  toast(on ? T('Focus mode on') : T('Focus mode off'));
}

// ---- Update button (lib/selfupdate.js), left of Focus mode: only when GitHub's main branch has commits this copy
// doesn't and every check on its newest commit is green. Failed or still running checks keep it hidden.
let updateInfo = null;
async function refreshUpdateButton(force = false) {
  const btn = $('#update-btn');
  if (!btn) return;
  if (state.settings?.updateCheck === false) { btn.classList.add('hidden'); return; }
  let st = null;
  try { st = await api(`/api/self-update${force ? '?force=1' : ''}`); } catch { return; } // the server is busy: keep it as it is
  updateInfo = st?.state === 'available' ? st : null;
  btn.classList.toggle('hidden', !updateInfo);
  if (updateInfo) {
    const n = updateInfo.remote?.behind || 1;
    btn.title = updateInfo.mode === 'release' && updateInfo.plan ? T('Comedy Harness {0} is ready on GitHub Releases', updateInfo.plan.version || updateInfo.plan.tag)
      : n === 1 ? T('A newer Comedy Harness is ready: 1 new change, every check passed') : T('A newer Comedy Harness is ready: {0} new changes, every check passed', n);
  }
}
async function startSelfUpdate() {
  if (!updateInfo) return;
  // Ask again now: main may have moved, or the folder's changes were committed since the button last checked.
  const now = await api('/api/self-update?force=1').catch(() => null);
  if (now && now.state !== 'available') { refreshUpdateButton(); toast(now.state === 'current' ? T('Already up to date.') : T('No update is ready: every check on GitHub’s main branch must be green first.')); return; }
  const st = now || updateInfo;
  updateInfo = st;
  if (st.mode === 'release' && st.plan) {
    const a = st.plan.asset || {};
    const mb = a.size ? (a.size / 1048576).toFixed(1) : '?';
    if (!await confirmDialog(T('Update to {0}?', st.plan.version || st.plan.tag), T('Download {0} ({1} MB) from GitHub Releases and verify its SHA-256 checksum before installing.', a.name || '', mb), T('Download and install'), T('Cancel'))) return;
    toast(T('Downloading {0}…', a.name || ''));
    const r = await api('/api/self-update/confirm', { method: 'POST', body: JSON.stringify({ confirm: true, tag: st.plan.tag }) }).catch((e) => ({ error: e.message }));
    if (r?.error || r?.ok === false) { toast(r.error || T('It did not work.'), true); refreshUpdateButton(true); return; }
    if (r.file) {
      const dir = String(r.file).replace(/[\\/][^\\/]*$/, '');
      toast(T('Downloaded and checked: {0}. Run it to install the new version.', r.file));
      api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: dir, target: 'explorer' }) }).catch(() => {});
    } else toast(T('Updated.'));
    return;
  }
  if (st.blocker) {
    const why = st.blocker === 'not-main' ? T('The source folder is on the branch “{0}”. Switch it to main first, then update.', st.local?.sourceBranch || st.local?.branch || '')
      : st.blocker === 'dirty' ? T('The source folder has changes that aren’t committed. Commit or stash them first, then update.')
        : T('This copy has no source folder with Git next to it, so it can’t update itself. Get the newest version from GitHub.');
    const files = st.blocker === 'dirty' ? (st.blockerFiles || []).filter((f) => f !== '?') : [];
    await confirmDialog(T('Update Comedy Harness'), files.length ? `${why} ${T('Files: {0}', files.slice(0, 6).join(', ') + (files.length > 6 ? ', …' : ''))}` : why, T('OK'), null);
    return;
  }
  const n = st.remote?.behind || 1;
  const body = `${n === 1 ? T('1 new change on GitHub’s main branch, and every check passed.') : T('{0} new changes on GitHub’s main branch, and every check passed.', n)} ${window.comedyDesktop ? T('Comedy Harness closes, gets them, rebuilds itself and opens again. Your chats stay.') : T('A window gets them and rebuilds the desktop app. Start this browser version again afterwards. Your chats stay.')}`;
  if (!await confirmDialog(T('Update Comedy Harness?'), body, T('Update now'), T('Not now'))) return;
  const r = await api('/api/self-update/run', { method: 'POST' }).catch((e) => ({ error: e.message }));
  if (r?.error) { toast(r.error, true); refreshUpdateButton(); return; }
  toast(window.comedyDesktop ? T('Updating… Comedy Harness will close and open again.') : T('Updating in its own window…'));
}

// ---- Offline notice (public/offline.js): only while there's no internet connection or no Wi-Fi. The browser's
// own flag answers at once when the network goes; the server's check (/api/net) catches Wi-Fi without internet.
const netState = { online: true, hidden: false };
function setOffline(off) {
  netState.online = !off;
  if (!off) netState.hidden = false; // the next time it goes offline, the notice shows again
  $('#offline-note')?.classList.toggle('hidden', !off || netState.hidden);
}
async function checkNet(force = false) {
  if (!navigator.onLine) { setOffline(true); return; }
  try { const r = await api(`/api/net${force ? '?force=1' : ''}`); setOffline(r?.online === false); } catch { /* the server is busy: keep it as it is */ }
}
function openOfflineList() {
  const items = NEEDS_INTERNET.map((f) => `<li><b>${esc(T(f.name))}</b><span class="muted">${esc(T(f.note))}</span></li>`).join('');
  const works = WORKS_OFFLINE.map((w) => esc(T(w))).join(' · ');
  openModal(`<h2>${esc(T('What won’t work offline'))}</h2><p class="sub">${esc(T('These need the internet. Everything else keeps working on this PC.'))}</p><ul class="offline-list">${items}</ul><p class="offline-works"><b>${esc(T('Still works:'))}</b> ${works}</p><div class="modal-actions"><button class="btn primary" data-x="ok">${esc(T('OK'))}</button></div>`, (el) => {
    el.querySelector('[data-x=ok]').onclick = () => closeModal();
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); };
}
function makeSession(over = {}) {
  const opts = over && !(over instanceof Event) ? over : {};
  const ws = opts.noFolder ? '' : opts.workspace || state.settings.defaultWorkspace || state.info.home;
  const proj = projectForWs(ws);
  return {
    id: uid(), title: 'New Conversation', created: Date.now(), updated: Date.now(),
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
  const ws = opts.noFolder ? '' : opts.workspace || startFolder();
  const s = makeSession({
    ...opts,
    ...(ws ? { workspace: ws } : { noFolder: true, noProject: true, workspace: '' }),
  });
  stashDraft();
  state.loaded.set(s.id, s);
  state.current = s;
  state.activeProjectId = chatProject(s)?.id || null;
  state.editing = null; state.browserState = null;
  restoreDraft(s);
  state.auxTab = 'todo'; // a new chat starts on its own (empty) plan, not on the last chat's tab
  pushNavHistory(s.id);
  renderAll();
  $('#input').focus();
  closeSidebarMobile();
  preloadModel();
}
async function openSession(id) {
  clearGhost();
  let s = state.loaded.get(id);
  if (!s) {
    try { s = await api(`/api/sessions/${encodeURIComponent(id)}`); }
    catch (e) { toast(`Couldn’t open chat: ${e.message}`, true); return; }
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
    // Saved while a turn was running (turnState, set by runTurn): the app closed or crashed in the middle of it. The
    // chat says so at its end, once, instead of looking finished.
    if (s.turnState === 'running' && !state.running.has(id)) {
      s.turnState = 'interrupted';
      if (s.messages.at(-1)?.kind !== 'interrupted') s.messages.push({ id: uid(), role: 'event', kind: 'interrupted', content: 'This reply stopped when Comedy Harness closed. Send “continue” to let it go on.', ts: Date.now() });
    }
    // A chat that picked No project before it meant "no folder" worked in Documents\Comedy Harness: now it has none.
    if (s.noProject && !s.noFolder && state.info.noProjectDir && normWs(s.workspace) === normWs(state.info.noProjectDir)) { s.noFolder = true; s.workspace = ''; }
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
  closeSidebarMobile();
  // Queued here, but you were in another chat when the reply finished: the first waits in the box, the rest stay queued.
  const later = state.queuedLater?.get(s.id);
  if (later?.length) {
    state.queuedLater.delete(s.id);
    $('#input').value = later.shift();
    if (later.length) (state.queued ||= new Map()).set(s.id, later);
    toast('Your queued message is in the box: press Enter to send it.');
  }
  preloadModel();
  api(`/api/browser?sessionId=${encodeURIComponent(s.id)}`).then((st) => {
    if (state.current?.id === s.id && st?.url) { state.browserState = st; renderAuxPane(); }
  }).catch(() => {});
}

// ---- drafts: what you type (and attach) in a conversation stays in that conversation. Switching chats puts each
// chat's own unsent text back in the box, or leaves it empty. The text is also kept in this browser's storage, so it
// survives a reload; attachments last until the app closes.
const DRAFTS_KEY = 'comedy-drafts';
function loadDrafts() {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}');
    for (const [id, text] of Object.entries(saved)) if (typeof text === 'string' && text) state.drafts.set(id, { text, attachments: [] });
  } catch { /* no storage here: drafts still work until the app closes */ }
}
let draftsTimer = null;
function saveDrafts() {
  clearTimeout(draftsTimer);
  draftsTimer = setTimeout(() => {
    try {
      const out = {};
      for (const [id, d] of [...state.drafts].slice(-100)) if (d.text?.trim()) out[id] = d.text.slice(0, 20000);
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(out));
    } catch { /* storage full or blocked */ }
  }, 300);
}
// Remembers what is in the box for the current chat (call it whenever the text or the attachments change).
function keepDraft() {
  const s = state.current;
  if (!s || state.editing) return; // the text of an old message being edited is not a draft
  const text = $('#input').value;
  if (text.trim() || state.attachments.length) state.drafts.set(s.id, { text, attachments: state.attachments });
  else state.drafts.delete(s.id);
  saveDrafts();
}
const stashDraft = keepDraft; // before leaving a chat
function restoreDraft(s) {
  const d = state.drafts.get(s.id);
  state.attachments = d?.attachments || [];
  $('#input').value = d?.text || '';
  renderAttachments();
}
function dropDraft(id) { if (state.drafts.delete(id)) saveDrafts(); }

const saveTimers = new Map();
// keepTime: a settings-only change (model, mode, pin, rename…) saves the chat without moving it to the top.
function touch(s, immediate = false, keepTime = false) {
  if (!keepTime || !s.updated) s.updated = Date.now();
  if (!s.messages.length) { renderSidebar(); return; } // don't persist empty chats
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
  if (!s.messages?.length || s.subagent) return Promise.resolve();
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
  return Promise.all([...chats].map(saveNow));
}
window.__flushSaves = flushSaves; // the desktop shell calls this before the window closes
addEventListener('pagehide', () => { flushSaves(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

async function deleteSession(id) {
  const s = state.sessions.find((x) => x.id === id) || state.loaded.get(id);
  if (!(await confirmDialog('Delete this chat?', `“${s?.title || 'Untitled'}” will be deleted from this computer. Export it first if you want a copy.`, 'Delete'))) return;
  stopRun(id);
  if (s?.messages) await runHooksFor(s, 'SessionEnd', { reason: 'deleted' });
  await api(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  state.loaded.delete(id);
  if (state.current?.id === id) { $('#input').value = ''; state.attachments = []; } // its draft goes with it
  dropDraft(id);
  state.sessions = state.sessions.filter((x) => x.id !== id);
  if (state.current?.id === id) { const next = state.sessions[0]; if (next) await openSession(next.id); else newChat(); }
  renderSidebar();
}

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
// Several chats at once: archive, tag, export or delete them.
function openChatPicker(preselect = []) {
  const picked = new Set(preselect);
  const rows = [...state.sessions].sort((a, b) => b.updated - a.updated).map((s) => `<label class="check cp-row" data-text="${esc(`${shownTitle(s.title)} ${(s.tags || []).map((t) => `#${t}`).join(' ')}`.toLowerCase())}"><input type="checkbox" value="${esc(s.id)}" ${picked.has(s.id) ? 'checked' : ''}> <span><span class="notranslate">${esc(shownTitle(s.title))}</span>${s.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${(s.tags || []).map((t) => `<span class="s-tag notranslate">#${esc(t)}</span>`).join('')} <span class="muted">${esc(rel(s.updated))}</span></span></label>`).join('');
  openModal(`<h2>${esc(T('Select chats'))}</h2>
    <div class="field"><input type="text" id="cp-filter" placeholder="${esc(T('Filter by title or #tag'))}"></div>
    <div class="cp-list">${rows || `<p class="empty-note">${esc(T('No conversations yet.'))}</p>`}</div>
    <div class="modal-actions cp-actions"><span class="muted" id="cp-count"></span><div class="spacer"></div>
      <button class="btn" data-b="archive">${esc(T('Archive selected'))}</button><button class="btn" data-b="unarchive">${esc(T('Unarchive selected'))}</button><button class="btn" data-b="tag">${esc(T('Tag selected…'))}</button><button class="btn" data-b="export">${esc(T('Export selected'))}</button><button class="btn danger" data-b="delete">${esc(T('Delete selected'))}</button><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    const ids = () => $$('.cp-row input:checked', el).map((c) => c.value);
    const count = () => { const n = ids().length; $('#cp-count', el).textContent = n ? T('{0} selected', n) : ''; el.querySelectorAll('[data-b]').forEach((b) => { b.disabled = !n; }); };
    count();
    el.querySelectorAll('.cp-row input').forEach((c) => c.onchange = count);
    $('#cp-filter', el).oninput = (e) => { const q = e.target.value.trim().toLowerCase(); el.querySelectorAll('.cp-row').forEach((r) => { r.hidden = !!q && !r.dataset.text.includes(q); }); };
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('[data-b]').forEach((b) => b.onclick = async () => {
      const list = ids(); if (!list.length) return;
      const act = b.dataset.b;
      if (act === 'archive' || act === 'unarchive') { if (await setArchived(list, act === 'archive')) openChatPicker(list); return; }
      if (act === 'export') { await exportSessions(list, false); return; }
      if (act === 'tag') {
        const v = await formDialog(T('Tag selected chats'), [{ key: 'tag', label: T('Tag'), required: true, placeholder: 'work' }], T('Add'));
        if (v && parseTags(v.tag)[0]) {
          const r = await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids: list, action: 'tag', tag: parseTags(v.tag)[0] }) }).catch((e) => ({ error: e.message, results: [] }));
          if (r.error) toast(r.error, true);
          for (const x of r.results || []) if (x.ok) patchChatMeta(x.id, { tags: x.tags || [] });
          renderSidebar();
        }
        openChatPicker(list); return;
      }
      if (act === 'delete') {
        if (!(await confirmDialog(T('Delete {0} chats?', list.length), T('They will be deleted from this computer. Export them first if you want a copy.'), T('Delete')))) { openChatPicker(list); return; }
        for (const id of list) { stopRun(id); const live = state.loaded.get(id); if (live?.messages) await runHooksFor(live, 'SessionEnd', { reason: 'deleted' }); }
        const r = await api('/api/sessions/bulk', { method: 'POST', body: JSON.stringify({ ids: list, action: 'delete' }) }).catch((e) => ({ error: e.message, results: [] }));
        if (r.error) { toast(r.error, true); return; }
        const gone = new Set((r.results || []).filter((x) => x.ok).map((x) => x.id));
        const wasCurrent = gone.has(state.current?.id);
        for (const id of gone) { state.loaded.delete(id); dropDraft(id); }
        if (wasCurrent) { $('#input').value = ''; state.attachments = []; }
        state.sessions = state.sessions.filter((x) => !gone.has(x.id));
        closeModal();
        if (wasCurrent) { const next = state.sessions[0]; if (next) await openSession(next.id); else newChat(); }
        renderSidebar();
        toast(T('Deleted {0} chats', gone.size));
      }
    });
  });
}
async function renameSession(id) {
  const s = state.loaded.get(id) || fromTree(await api(`/api/sessions/${encodeURIComponent(id)}`));
  state.loaded.set(id, s);
  const name = await promptDialog('Rename chat', s.title);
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
// Clock times in the app's language (the system's format in English).
const timeLocale = () => (uiLang() === 'en' ? [] : htmlLang());
const SHORT_UNIT = { minute: 'm', hour: 'h', day: 'd', week: 'w', year: 'y' };
function rel(ts) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return T('now');
  const d = Math.floor(m / 1440);
  const [n, unit] = m < 60 ? [m, 'minute'] : m < 1440 ? [Math.floor(m / 60), 'hour'] : d < 7 ? [d, 'day'] : d < 365 ? [Math.floor(d / 7), 'week'] : [Math.floor(d / 365), 'year'];
  return shortTime(n, unit) || `${n}${SHORT_UNIT[unit]}`; // "5m", or the app's language's short form ("5 mnt", "5分")
}
// How long ago a reply came, in words, beside Retry ("just now", "5 minutes ago", "yesterday"). Kept current by a
// timer below (every 30 s, only the visible labels).
function agoText(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return T('just now');
  const m = Math.max(1, Math.round(s / 60));
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  const [v, unit] = m < 60 ? [m, 'minute'] : h < 24 ? [h, 'hour'] : d < 7 ? [d, 'day'] : d < 30 ? [Math.floor(d / 7), 'week'] : d < 365 ? [Math.floor(d / 30), 'month'] : [Math.floor(d / 365), 'year'];
  return ago(v, unit) || (unit === 'day' && v === 1 ? 'yesterday' : `${v} ${unit}${v === 1 ? '' : 's'} ago`); // the app's language: "5 menit yang lalu", "kemarin"
}
setInterval(() => { for (const el of document.querySelectorAll('.msg-age[data-ts]')) { const t = agoText(Number(el.dataset.ts)); if (el.textContent !== t) el.textContent = t; } }, 30000);
const wsName = (ws) => (!ws || ws === state.info.home ? 'Home' : ws.split(/[\\/]/).filter(Boolean).pop());

function renderPinned() {
  const el = $('#pinned-list'); if (!el) return;
  const pinned = state.sessions.filter((s) => s.pinned && !chatProject(s)); // project chats are pinned inside their project
  el.innerHTML = pinned.map((s) => sessionItem(s)).join('');
}

function renderProjects() {
  const el = $('#project-tree'); if (!el) return;
  const q = state.projectFilter.trim().toLowerCase();
  const projs = (state.projects || []).filter((p) => !q || p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
  if (!projs.length) {
    el.innerHTML = `<div class="proj-empty">${q ? 'No matching projects.' : 'No projects yet. Click + to add a folder.'}</div>`;
    return;
  }
  el.innerHTML = projs.map((p) => {
    const open = !!q || state.expandedProjects.has(p.id);
    const chats = state.sessions.filter((s) => chatProject(s)?.id === p.id && (state.showArchived || !s.archived)).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updated - a.updated);
    const active = state.activeProjectId === p.id || chatProject(state.current)?.id === p.id;
    const children = open ? `<div class="proj-children">${chats.length
      ? chats.map((c) => `<div class="proj-chat ${state.current?.id === c.id ? 'on' : ''}" draggable="true" data-open-id="${esc(c.id)}" title="${esc(shownTitle(c.title))}" data-keep="title"><span class="t">${esc(shownTitle(c.title))}${c.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${(c.tags || []).slice(0, 2).map((t) => `<span class="s-tag notranslate">#${esc(t)}</span>`).join('')}</span><span class="age">${c.pinned ? ic('star-fill', 'pin') : ''}${rel(c.updated)}</span><button class="icon-btn pc-del" data-chat-del title="Delete chat">${ic('x')}</button></div>`).join('')
      : '<div class="proj-empty">No conversations yet. Drag one here.</div>'}</div>` : '';
    return `<div class="proj-item ${active ? 'active' : ''} ${open ? 'open' : 'closed'} ${chats.length ? 'has-items' : ''}" data-proj="${esc(p.id)}">
      <div class="proj-head" draggable="true" title="${esc(p.path)} (${open ? 'Click to collapse' : 'Closed — click to expand'}. Drag to reorder.)">
        <span class="proj-ico">${ic(open ? 'folder' : 'folder-closed')}</span>
        <span class="proj-name">${esc(p.name)}</span>
        ${!open && chats.length ? `<span class="proj-closed-pill" title="${chats.length} hidden conversation${chats.length === 1 ? '' : 's'}">${chats.length}</span>` : ''}
        <span class="proj-actions">
          <button class="icon-btn" data-pact="new" title="New conversation in ${esc(p.name)}">${ic('plus')}</button>
          <button class="icon-btn" data-pact="settings" title="Project settings">${ic('sliders')}</button>
          <button class="icon-btn" data-pact="remove" title="Remove from Projects">${ic('x')}</button>
        </span>
      </div>
      ${children}
    </div>`;
  }).join('');
}

function renderSidebar() {
  renderPinned();
  renderProjects();
  const list = $('#session-list');
  const byFolder = state.settings.groupBy === 'folder';
  $('#group-btn').title = byFolder ? 'Grouped by folder. Click to group by date' : 'Grouped by date. Click to group by folder';
  $('#group-btn').style.color = byFolder ? 'var(--accent)' : '';
  $('#sidebar').classList.toggle('searching', !!state.searchResults);
  if (state.searchResults) {
    list.innerHTML = state.searchResults.length
      ? `<div class="group-label">Results</div>${state.searchResults.map((r) => sessionItem(r, r.snippet)).join('')}`
      : '<p class="muted" style="padding:8px 10px">Nothing found. Not even a knock-knock joke.</p>';
    return;
  }
  const archivedCount = state.sessions.filter((s) => s.archived).length; // project chats too: the button shows them in their project
  if (!archivedCount) state.showArchived = false;
  const items = state.sessions.filter((s) => !chatProject(s) && (byFolder || !s.pinned) && (state.showArchived || !s.archived)); // project chats live in their project
  let h = '';
  if (byFolder) {
    const groups = new Map();
    for (const s of items) { const k = s.noFolder ? '' : s.workspace || state.info.home; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    for (const [ws, g] of groups) {
      g.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updated - a.updated);
      h += ws ? `<div class="group-label" title="${esc(ws)}">${ic('folder')} <span class="notranslate">${esc(wsName(ws) === 'Home' ? T('Home') : wsName(ws))}</span></div>${g.map((s) => sessionItem(s)).join('')}`
        : `<div class="group-label" title="No working folder">${ic('folder-off')} No project</div>${g.map((s) => sessionItem(s)).join('')}`; // no folder: not "Home"
    }
  } else {
    const day = 86400000;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const groups = [['Today', (s) => s.updated >= +today], ['Yesterday', (s) => s.updated >= +today - day], ['Previous 7 days', (s) => s.updated >= +today - 7 * day], ['Older', () => true]];
    const used = new Set();
    for (const [label, test] of groups) {
      const g = items.filter((s) => !used.has(s.id) && test(s));
      g.forEach((s) => used.add(s.id));
      if (g.length) h += `<div class="group-label">${label}</div>${g.map((s) => sessionItem(s)).join('')}`;
    }
  }
  list.innerHTML = (h || `<p class="muted" style="padding:8px 10px">${state.sessions.some((s) => chatProject(s)) ? 'Every conversation is in a project. Drag one here to take it out.' : 'No conversations yet.'}</p>`)
    + (archivedCount ? `<button type="button" class="sb-archived" id="toggle-archived">${ic('box', 'inl')} ${esc(state.showArchived ? T('Hide archived') : T('Show archived ({0})', archivedCount))}</button>` : '');
}
function sessionItem(s, snippet) {
  const active = state.current?.id === s.id ? 'active' : '';
  const running = state.running.has(s.id) ? '<span class="dot" title="Working…"></span>' : '';
  const actions = s.draft ? '' : `<span class="s-time">${s.pinned ? ic('star-fill', 'pin') : ''}${rel(s.updated)}</span><span class="s-actions">
      <button class="icon-btn" data-act="pin" title="${s.pinned ? 'Unpin' : 'Pin'}">${ic(s.pinned ? 'star-fill' : 'star')}</button>
      <button class="icon-btn" data-act="rename" title="Rename">${ic('pencil')}</button>
      <button class="icon-btn" data-act="export" title="Export this chat">${ic('download')}</button>
      <button class="icon-btn" data-act="delete" title="Delete">${ic('x')}</button></span>`;
  return `<div class="session-item ${active}" draggable="true" data-id="${esc(s.id)}">${running}<div class="s-title">${esc(shownTitle(s.title))}${s.archived ? `<span class="s-arch">${esc(T('Archived'))}</span>` : ''}${(s.tags || []).slice(0, 3).map((t) => `<span class="s-tag notranslate">#${esc(t)}</span>`).join('')}${snippet ? `<span class="s-snippet">${esc(snippet)}</span>` : ''}</div>${actions}</div>`;
}
const MODES = {
  agent: { label: 'Agent', badge: 'Recommended', desc: 'Reads, writes, browses and runs commands with your policy' },
  goal: { label: 'Goal mode', desc: 'Autonomous multi-step goal loop with verification until complete' },
  boost: { label: 'Boost mode', desc: 'Deep planning, rigor, self-critique & high-effort execution' },
  plan: { label: 'Plan mode', desc: 'Read-only investigation, then a plan you approve' },
  chat: { label: 'Chat mode', desc: 'Just talk (plus web lookup if enabled). No file edits or commands' },
};
const PERMS = {
  all: { short: 'Turbo', label: 'Turbo · Auto-run', desc: 'Runs commands & edits automatically. Still confirms downloads first.' },
  workspace: { short: 'Workspace', label: 'Workspace write', desc: 'Reads & edits inside the working folder freely. Commands & downloads ask first.' },
  reads: { short: 'Auto-Read', label: 'Auto-Read (Recommended)', desc: 'Reading, searching & browsing run freely. Writes & commands ask first.' },
  ask: { short: 'Ask', label: 'Ask every time', desc: 'Every tool action waits for your approval.' },
  sandbox: { short: 'Sandbox', label: 'Sandbox · Workspace Only', desc: 'Files and commands stay inside the project, and commands run without your keys. Commands & downloads ask.' },
  auto: { short: 'Auto', label: 'Auto · Safety check', desc: 'Workspace rules, but a safety check looks at anything that would ask: safe steps run, dangerous ones are refused, unclear ones ask you. Downloads ask.' },
  dontask: { short: "Don't ask", label: "Don't ask · Never waits", desc: 'Workspace rules, but anything that would ask is refused instead. For runs with nobody watching.' },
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
// titles ("New chat", "Untitled") follow Settings → Language.
const DEFAULT_TITLES = ['New chat', 'New Conversation', 'Untitled'];
const shownTitle = (t) => (!t ? T('Untitled') : DEFAULT_TITLES.includes(t) ? T(t) : t);
function renderHeader() {
  const s = state.current;
  const title = s?.title || 'New Conversation';
  $('#chat-title').textContent = shownTitle(title);
  document.title = `${title && !['New chat', 'New Conversation'].includes(title) ? `${title} · ` : ''}Comedy Harness`;
  const cmode = customMode(s);
  if (s?.mode && !MODES[s.mode] && !customModes.has(wsKey(s.workspace || ''))) loadCustomModes(s.noFolder ? '' : s.workspace).then(() => renderHeader());
  const mode = MODES[s?.mode] ? s.mode : 'agent';
  $('#mode-label').textContent = cmode ? cmode.name : MODES[mode].label;
  $('#mode-label').classList.toggle('notranslate', !!cmode);
  $('#mode-btn').dataset.mode = cmode ? 'custom' : mode;
  renderRatioChip();
  const noFolder = !!s?.noFolder; // No project: no working folder at all
  const ws = noFolder ? '' : s?.workspace || state.info.home;
  const proj = s?.noProject || noFolder ? null : projectForWs(ws);
  const summary = state.sessions.find((x) => x.id === s?.id);
  const missing = !noFolder && summary && summary.workspaceExists === false;
  const chip = $('#workspace-chip');
  const wsTitle = noFolder ? T('No project') : proj ? proj.name : wsName(ws) === 'Home' ? T('Home') : wsName(ws);
  $('#workspace-label').textContent = missing ? T('{0} (missing)', wsTitle) : wsTitle;
  chip.querySelector('use')?.setAttribute('href', noFolder ? '#i-folder-off' : '#i-folder');
  chip.classList.toggle('warn', !!missing);
  chip.title = noFolder ? 'No project: this chat has no working folder, so the agent has no project files to read, change or run. Pick a folder to work on one.'
    : missing ? `This folder doesn’t exist on this device: ${ws}. Click to choose another.` : `Working folder: ${ws}`;
  chip.style.display = mode === 'chat' ? 'none' : '';
  const coBtn = $('#checkout-btn');
  if (coBtn) {
    const co = s?.checkoutMode || proj?.checkoutMode || 'local';
    coBtn.style.display = mode === 'chat' || noFolder ? 'none' : ''; // nothing to check out without a folder
    $('#checkout-label').textContent = CHECKOUT_MODES[co] || 'Local Checkout';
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
  $('#token-label').textContent = used ? `${(used / 1000).toFixed(1)}k` : '0';
  // "18.2k until auto-compact": what the next request would cost against where compaction starts (80% of the window),
  // the same sum autoCompact makes, so it reaches 0 right when the next request is compacted.
  const est = compactEstimate(s, m);
  const left = est ? untilCompact(est.need, limit) : null;
  $('#compact-left').textContent = left === null ? '' : countdownText(left);
  const why = m?.provider === 'ollama' && m.ctxWhy ? `\nWindow on this PC: ${m.ctxWhy}` : '';
  $('#token-meter').title = `Context: ${used.toLocaleString()} / ${limit.toLocaleString()} tokens${left === null ? '' : `\nNext request: about ${est.need.toLocaleString()} tokens. ${left ? `${left.toLocaleString()} more` : 'No room left'} before older messages are compacted automatically (at ${Math.round(COMPACT_AT * 100)}% of the window; /compact does it now)`}${why}${s?.usage?.calls ? `\nThis chat: ${usageLine(s.usage)}` : ''}`;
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
// Skills the agent loaded (use_skill) or the user attached (@skill:name) in this chat.
function skillsUsedIn(s) {
  const used = new Set();
  for (const m of s?.messages || []) {
    for (const tc of m.toolCalls || []) if (['use_skill', 'find_guide'].includes(tc.name) && (tc.args?.name || tc.args?.query)) used.add(String(tc.args.name || tc.args.query));
    for (const a of m.attachments || []) if (/^skill:/.test(a.name || '')) used.add(a.name.slice(6));
  }
  return used;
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
  const done = todos.filter((t) => t.status === 'completed').length;
  const now = todos.find((t) => t.status === 'in_progress');
  const pct = todos.length ? Math.round((done / todos.length) * 100) : 0;
  const running = state.running.has(s?.id);
  let h = '<div class="aux-section"><span class="aux-section-title">Plan</span>';
  h += todos.length ? `<span class="aux-section-meta">${done}/${todos.length} done</span></div>` : '</div>';
  if (todos.length) {
    h += `<div class="task-sum${done === todos.length ? ' all-done' : ''}">
      <div class="task-ring" style="--p:${pct}"><span>${pct}%</span></div>
      <div class="task-sum-text"><b>${done === todos.length ? 'All steps done' : now && running ? 'Working on' : now ? 'Stopped at' : running ? 'In progress' : 'Up next'}</b>
        <small>${done === todos.length ? esc(`${todos.length} step${todos.length === 1 ? '' : 's'} completed`) : mdi((now || todos.find((t) => t.status === 'pending') || {}).content || '')}</small></div>
    </div>
    <ol class="task-list">${todos.map((t, i) => `<li class="task ${esc(t.status)}">
      <span class="task-ico">${t.status === 'in_progress' && running ? '<span class="task-spin"></span>' : t.status === 'completed' ? ic('circle-check') : `<span class="task-num">${i + 1}</span>`}</span>
      <span class="task-text">${mdi(t.content)}</span></li>`).join('')}</ol>`;
  } else {
    h += `<div class="aux-empty">${ic('check', 'big')}<b>No plan yet</b><span>When a job takes several steps, the agent lists them here and checks them off as it goes.</span></div>`;
  }
  void icon;
  const skills = state.customizations?.skills || [];
  const used = skillsUsedIn(s);
  const on = skills.filter((k) => k.enabled !== false);
  h += `<div class="aux-section"><span class="aux-section-title">Skills</span><span class="aux-section-meta">${on.length} available</span>
    <button class="icon-btn aux-section-btn" id="skills-refresh" title="Reload skills">${ic('refresh')}</button></div>`;
  if (!skills.length) {
    h += `<div class="aux-empty">${ic('zap', 'big')}<b>${state.customizations ? 'No skills found' : 'Loading skills…'}</b><span>Skills are SKILL.md playbooks in <code>skills/</code> or <code>.agents/skills</code>.</span></div>`;
  } else {
    const sorted = [...skills].sort((a, b) => (used.has(b.name) - used.has(a.name)) || ((b.enabled !== false) - (a.enabled !== false)) || a.name.localeCompare(b.name));
    // A list, not buttons: the AI loads a skill by itself (find_guide) when a task needs it.
    h += `<div class="skill-list">${sorted.map((k) => `<div class="skill-row static${used.has(k.name) ? ' used' : ''}${k.enabled === false ? ' off' : ''}" title="${k.enabled === false ? 'Turned off in Customizations' : used.has(k.name) ? 'The AI loaded this skill in this chat' : 'The AI loads this skill by itself when a task needs it'}">
      <span class="skill-ico">${ic(used.has(k.name) ? 'circle-check' : 'zap')}</span>
      <span class="skill-text"><b class="notranslate">${esc(k.name)}</b>${k.description ? `<small class="notranslate">${esc(k.description)}</small>` : '<small>No description</small>'}</span>
      <span class="skill-tag">${used.has(k.name) ? 'In use' : k.enabled === false ? 'Off' : esc(sourceLabel(k.source))}</span>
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
async function renderAuxPane() {
  try { return await renderAuxPaneInner(); } finally { setTimeout(syncBrowserView, 0); } // the live page follows the pane (browserpane.js)
}
async function renderAuxPaneInner() {
  const body = $('#aux-body'); if (!body) return;
  const s = state.current;
  if (!s?.messages?.length && !terminalsOpen.size) { // (an open terminal keeps the pane, even in a new chat)
    $('#side-panel')?.classList.add('hidden');
    $('#toggle-panel')?.classList.remove('on');
    return;
  }
  const isOpen = !$('#side-panel')?.classList.contains('hidden');
  $('#toggle-panel')?.classList.toggle('on', isOpen);
  const hasDot = !!(s?.todos?.some((t) => t.status !== 'completed') || s?.artifacts?.length || s?.fileChanges?.length || s?.subagentLogs?.some((x) => x.status === 'running') || chatTasks(s).some((t) => t.status === 'running'));
  $('#aux-dot')?.classList.toggle('hidden', !hasDot);
  $$('#aux-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.aux === state.auxTab));
  if (state.auxTab !== 'browser') leaveBrowserPane(); // (the Browser tab's wide panel and its live page go)
  const icon = { completed: 'circle-check', in_progress: 'circle-dot', pending: 'circle' };

  if (state.auxTab === 'todo') {
    body.innerHTML = tasksPaneHtml(s, icon);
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
      if (a.type === 'file') return `<div class="aux-card" data-art="${idx}"><div class="aux-card-head"><span class="notranslate">${esc(a.title)}</span><span class="cust-badge">${esc(a.fileType || 'file')}</span></div><div class="muted notranslate">${esc(a.summary || '')}</div><div class="muted made-path" title="${esc(a.path)}">${esc(a.path)}</div><div class="aux-actions"><button class="aux-mini" data-made-open="${esc(a.path)}">Open</button><button class="aux-mini" data-made-show="${esc(a.path)}">Show in folder</button></div></div>`;
      const framed = ['html', 'chart', 'table', 'slides'].includes(a.type);
      const v = artVer.get(a.slug);
      const view = framed
        ? `<div class="artifact-view"><iframe sandbox="allow-scripts allow-forms allow-popups${a.type === 'slides' ? ' allow-fullscreen' : ''}" class="${a.type === 'html' ? '' : 'art-tall'}" data-art-html="${idx}" title="${esc(a.title)}" data-keep="title"></iframe></div>`
        : a.type === 'mermaid' // drawn by the same diagram code as replies (public/markdown.js)
          ? `<div class="artifact-view md">${md(`\`\`\`mermaid\n${String(shownContent(a)).replace(/^\s*```(?:mermaid)?\s*\n?|\n?```\s*$/g, '')}\n\`\`\``)}</div>`
          : `<div class="artifact-view md">${md(shownContent(a))}</div>`;
      return `<div class="aux-card" data-art="${idx}">
        <div class="aux-card-head"><span class="notranslate">${esc(a.title)}</span><span class="cust-badge">${esc(a.type)}</span></div>
        ${a.summary ? `<div class="muted notranslate">${esc(a.summary)}</div>` : ''}
        ${view}
        <div class="aux-actions">
          ${a.version > 1 ? `<span class="art-ver"><button class="aux-mini" data-art-ver="${idx}" data-d="-1" ${v && v.i <= 0 ? 'disabled' : ''}>‹</button>${esc(T('v{0} of {1}', v ? v.list[v.i].version : a.version, a.version))}<button class="aux-mini" data-art-ver="${idx}" data-d="1" ${!v || v.i >= v.list.length - 1 ? 'disabled' : ''}>›</button></span>` : ''}
          <button class="aux-mini" data-art-copy="${idx}">Copy</button>
          <button class="aux-mini" data-art-dl="${idx}">Save file</button>
          ${framed ? `<button class="aux-mini" data-art-app="${idx}">${esc(T(a.type === 'slides' ? 'Present' : 'Open as app'))}</button>` : ''}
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
      let v = artVer.get(a.slug);
      if (!v) { const r = await api(`/api/artifacts/versions?workspace=${encodeURIComponent(s.workspace || '')}&slug=${encodeURIComponent(a.slug)}`).catch(() => ({ versions: [] })); v = { list: [...r.versions, { version: a.version, content: a.content }], i: r.versions.length }; }
      v.i = Math.max(0, Math.min(v.list.length - 1, v.i + Number(b.dataset.d)));
      artVer.set(a.slug, v); renderAuxPane();
    });
    body.querySelectorAll('[data-art-app]').forEach((b) => b.onclick = async () => {
      const a = arts[+b.dataset.artApp];
      const r = await api('/api/artifact-view', { method: 'POST', body: JSON.stringify(artViewBody(a)) }).catch(() => null);
      if (!r?.url) return;
      if (window.comedyDesktop?.openApp) window.comedyDesktop.openApp(r.url, a.title, a.type === 'slides'); else window.open(r.url, '_blank', 'noopener');
    });
    body.querySelectorAll('[data-art-pdf]').forEach((b) => b.onclick = () => { const a = arts[+b.dataset.artPdf]; saveAsPdf(a.title, ['html', 'chart', 'table', 'slides'].includes(a.type) ? artViewBody(a) : { kind: 'document', title: a.title, content: md(a.type === 'mermaid' ? `\`\`\`mermaid\n${a.content}\n\`\`\`` : a.content) }); });
    body.querySelectorAll('[data-art-comment]').forEach((b) => b.onclick = () => { const a = arts[+b.dataset.artComment]; const input = $('#input'); input.value = `${T('About the artifact “{0}”:', a.title)} `; autosize(); updateComposer(); input.focus(); });
    body.querySelectorAll('[data-art-copy]').forEach((b) => b.onclick = () => { navigator.clipboard.writeText(arts[+b.dataset.artCopy].content || ''); toast('Copied artifact'); });
    body.querySelectorAll('[data-art-dl]').forEach((b) => b.onclick = () => { const a = arts[+b.dataset.artDl]; const ext = { html: 'html', mermaid: 'mmd', chart: 'json', table: /^\s*[[{]/.test(a.content) ? 'json' : 'csv', slides: 'md' }[a.type] || 'md'; download(new Blob([a.content], { type: 'text/plain' }), `${a.title.replace(/[^\w.-]+/g, '_')}.${ext}`); });
    return;
  }

  if (state.auxTab === 'subagents') {
    const logs = [...(s?.subagentLogs || [])].reverse();
    // Background agents (lib/bgagents.js), the same list as "comedy agents" in the terminal.
    const bg = state.bgAgents || [];
    if (!state.bgLoading && Date.now() - (state.bgAt || 0) > 4000) { state.bgLoading = true; api('/api/bg').then((r) => { state.bgAgents = r.agents || []; state.bgAt = Date.now(); }).catch(() => {}).finally(() => { state.bgLoading = false; if (state.auxTab === 'subagents') renderAuxPane(); }); }
    const bgHtml = bg.length ? `<div class="group-label">${esc(T('Background agents'))}</div>${bg.slice(0, 12).map((b) => `<div class="aux-card ${b.status === 'running' ? 'running' : ''}" data-bg="${esc(b.id)}">
        <div class="aux-card-head"><span class="notranslate">${esc(b.title)}</span><span class="t-status ${b.status === 'running' ? 'wait' : b.status === 'done' ? 'ok' : 'bad'}">${esc(T(b.status))}</span></div>
        <div class="muted" style="font-size:12px">${esc(agoText(b.started))}${b.branch ? ` · <span class="notranslate">${esc(b.branch)}</span>` : ''}${b.status === 'running' && !b.outlivesApp ? ` · ${esc(T('stops when Comedy Harness closes'))}` : ''}</div>
        ${b.result ? `<div class="muted notranslate" style="font-size:12px">${esc(b.result.split('\n')[0].slice(0, 160))}</div>` : ''}
        <div class="aux-actions"><button class="aux-mini" data-bg-act="log">${esc(T('Log'))}</button>${b.sessionId ? `<button class="aux-mini" data-bg-act="open">${esc(T('Open chat'))}</button>` : ''}${b.status === 'running' ? `<button class="aux-mini danger" data-bg-act="stop">${esc(T('Stop'))}</button>` : `<button class="aux-mini" data-bg-act="respawn">${esc(T('Run again'))}</button><button class="aux-mini danger" data-bg-act="remove">${esc(T('Remove'))}</button>`}</div>
      </div>`).join('')}` : '';
    body.onclick = async (e) => {
      const btn = e.target.closest('[data-bg-act]'); if (!btn) return;
      const id = btn.closest('[data-bg]').dataset.bg; const act = btn.dataset.bgAct;
      const b = (state.bgAgents || []).find((x) => x.id === id);
      if (act === 'log') { const r = await api(`/api/bg/log?id=${encodeURIComponent(id)}`); openModal(`<h2 class="notranslate">${esc(b?.title || id)}</h2><pre class="mono notranslate" style="max-height:60vh;overflow:auto;white-space:pre-wrap;font-size:12px">${esc(r.text || T('Nothing yet.'))}</pre><div class="modal-actions"><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => { el.querySelector('[data-x=close]').onclick = closeModal; }); return; }
      if (act === 'open') { await refreshSessions().catch(() => {}); openSession(b.sessionId); return; }
      const r = await api('/api/bg/act', { method: 'POST', body: JSON.stringify({ id, action: act }) }).catch((er) => ({ ok: false, error: er.message }));
      if (r.ok === false) toast(r.error, true);
      state.bgAt = 0; renderAuxPane();
    };
    body.innerHTML = bgHtml + (logs.length
      ? logs.map((l) => `<div class="aux-card subagent-card ${l.status === 'running' ? 'running' : ''}">
          <div class="aux-card-head">${l.role ? `<span class="notranslate">${esc(l.role)}</span>` : '<span>Helper Agent</span>'}<span class="t-status ${l.status === 'running' ? 'wait' : l.ok === false ? 'bad' : 'ok'}">${esc(l.status)}</span></div>
          <div class="muted notranslate">${mdi(String(l.task || '').slice(0, 180))}</div>
          ${l.steps?.length ? `<div class="task-log">${esc(l.steps.slice(-6).join('\n'))}</div>` : ''}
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
        ${ts.pty === false ? `<button class="aux-mini" id="term-install" title="${esc(T('Installs node-pty (about 10 MB) so terminals run full-screen programs and colors.'))}">${esc(T('Install terminal support'))}</button>` : ''}
        <button class="aux-mini" id="tasks-refresh">Refresh</button>
        <button class="aux-mini" id="tasks-new">+ Run command</button>
        <button class="aux-mini" id="tasks-clear">Clear finished</button>
      </div>
      ${mine.length ? mine.map((t) => `<div class="aux-card" data-tid="${esc(t.id)}">
        <div class="aux-card-head"><span class="mono">${esc(t.id)}</span><span class="t-status ${t.status === 'running' ? 'wait' : t.exitCode === 0 ? 'ok' : 'bad'}">${esc(t.status)}${t.exitCode != null ? ` (${t.exitCode})` : ''}</span></div>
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
      card.innerHTML = `<div class="aux-card-head"><span class="mono">${esc(tm.title)}</span><span class="t-status ${tm.exited ? 'bad' : 'ok'}">${esc(T(tm.exited ? 'ended' : tm.kind === 'pty' ? 'terminal' : 'simple shell'))}</span><button class="aux-mini danger" data-term-kill="${esc(id)}">${esc(T('Close'))}</button></div>`;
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
      const cmd = await promptDialog('Run background command', '');
      if (!cmd) return;
      let confirmed = false;
      try {
        await api('/api/tasks', { method: 'POST', body: JSON.stringify({ action: 'start', command: cmd, workspace: s?.workspace, sessionId: s?.id, confirmed, preset: permOf(s) }) });
      } catch (e) {
        if (/download/i.test(e.message) && await confirmDialog('Download confirmation', `This command looks like a download:\n${cmd}`, 'Run & Download')) {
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
        const txt = await promptDialog(`Send stdin to ${id}`, '');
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
        ${fc.length && !isRunning(s.id) ? '<button class="aux-mini" id="files-undo-all">Undo all file changes</button>' : ''}
      </div>
      <div id="files-net"></div>
      ${fc.length ? `<div class="group-label" style="padding:2px 0">Edited in this chat (${fc.length})</div>` + fc.map((f, idx) => `<div class="aux-card">
        <div class="aux-card-head"><span class="mono" style="overflow:hidden;text-overflow:ellipsis">${esc(f.relPath || baseName(f.path))}</span><span class="diff-badge"><span class="diff-add">+${f.additions || 0}</span><span class="diff-del">-${f.deletions || 0}</span></span></div>
        ${f.preview ? `<details><summary class="muted" style="cursor:pointer">Diff preview</summary><pre class="task-log">${f.diff ? diffHtml(f.preview) : esc(f.preview)}</pre></details>` : ''}
        ${f.path && !isRunning(s.id) ? `<div class="aux-actions"><button class="aux-mini" data-revert="${idx}">Revert</button></div>` : ''}
      </div>`).join('') : ''}
      ${git?.isRepo ? '<div id="git-box"></div>' : (!fc.length ? `<div class="aux-empty">${ic('file', 'big')}<b>No changed files yet</b><span>Files the agent edits in this conversation are listed here.</span></div>` : '')}`;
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
    // Helpers that worked in their own Git copy leave a branch each (lib/worktrees.js): its changes (View diff), merged
    // into the current branch (Merge; conflicts go to the AI or stay open), or deleted (public/filesmore.js).
    const fctx = filesCtx(s);
    const hb = state.helperBranches?.branches || [];
    if (git?.isRepo && hb.length) {
      body.insertAdjacentHTML('beforeend', `<div class="group-label" style="padding:4px 0 0">${esc(T('Helper branches ({0})', hb.length))}</div>${hb.map((b) => `<div class="aux-card hb-row"><span class="mono notranslate hb-name" title="${esc(b.name)}" data-keep="title">${esc(b.name)}</span><span class="hb-btns"><button class="aux-mini" data-diff-branch="${esc(b.name)}">${esc(T('View diff'))}</button>${isRunning(s.id) ? '' : `<button class="aux-mini" data-merge-branch="${esc(b.name)}">${esc(T('Merge'))}</button>`}<button class="aux-mini danger" data-del-branch="${esc(b.name)}">${esc(T('Delete'))}</button></span></div>`).join('')}`);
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
        <button class="aux-mini" id="br-extract" ${st.url ? '' : 'disabled'} title="The page's main text in full, without its menus, header and footer">Extract</button>
        <button class="aux-mini" id="br-shot" ${st.url ? '' : 'disabled'}>Screenshot</button>
      </div>
      ${st.captchaBlocked ? '<div class="err">Anti-bot / CAPTCHA gate detected. Do not attempt to bypass; ask the user to sign in or pass the check manually.</div>' : ''}
      ${st.title ? `<div class="notranslate" style="font-weight:600;font-size:12.5px">${esc(st.title)}</div>` : ''}
      ${st.screenshot ? `<img class="browser-shot" src="${esc(/^data:/.test(st.screenshot) ? st.screenshot : `data:image/png;base64,${st.screenshot}`)}" alt="Browser preview">` : ''}
      ${st.extracted ? `<div class="br-extract"><div class="br-ex-head"><b>Main text</b><span>${Number(st.extracted.words).toLocaleString('en-US')} words</span>
          <button class="aux-mini" id="br-ex-copy">Copy</button><button class="aux-mini" id="br-ex-add" title="Attach it to your message, so you can ask about it">Add to chat</button><button class="aux-mini" id="br-ex-close" title="Back to the page view">Close</button></div>
          <div class="browser-frame br-ex-text">${esc(st.extracted.text)}</div></div>`
        : st.text ? `<div class="browser-frame">${esc(st.text.slice(0, 3500))}</div>` : `<div class="aux-empty">${ic('globe', 'big')}<b>No page open</b><span>Enter a URL above, or let the agent browse with <code>web_interact</code> or <code>web_fetch</code>.</span></div>`}
      ${(st.links || []).length ? `<div class="group-label" style="padding:2px 0">Clickable Links (${st.links.length})</div><div class="aux-actions">${st.links.slice(0, 12).map((l) => `<button class="aux-mini" data-br-click="${l.index}" title="${esc(l.href)}">[${l.index}] ${esc((l.text || l.href).slice(0, 28))}</button>`).join('')}</div>` : ''}`;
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
      $('#br-ex-copy', body).onclick = async () => { try { await navigator.clipboard.writeText(ex.text); toast(`Copied ${Number(ex.words).toLocaleString('en-US')} words`); } catch { toast('Couldn’t copy here', true); } };
      $('#br-ex-add', body).onclick = () => {
        const name = `${String(ex.title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'page'}.txt`;
        state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', text: `${ex.url}\n\n${ex.text.length > MAX_TEXT ? `${ex.text.slice(0, MAX_TEXT)}\n…[truncated]` : ex.text}` });
        renderAttachments(); keepDraft(); $('#input').focus(); toast(`Attached “${name}”`);
      };
      $('#br-ex-close', body).onclick = () => { state.browserState = { ...st, extracted: null }; renderAuxPane(); };
    }
    body.querySelectorAll('[data-br-click]').forEach((b) => b.onclick = () => runBrowser({ action: 'click', target: b.dataset.brClick }));
  }
}

function renderAll() { renderSidebar(); renderHeader(); renderMessages(); renderAttachments(); updateComposer(); }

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
  $('#main').classList.toggle('is-empty', !visible.length);
  if (!visible.length) { box.innerHTML = emptyState(); $('#starters').innerHTML = startersHtml(); updateComposer(); return; }
  $('#starters').innerHTML = '';
  const keep = box.scrollTop;
  box.innerHTML = visible.map((m) => `<div class="msg ${m.role}${m.hidden ? ' hidden-msg' : ''}" id="m-${m.id}">${messageInner(s, m)}</div>`).join('');
  $$('.msg', box).forEach(placeCaret);
  paintLinks(box); paintPaths(box);
  // Another chat opens at its latest message; a redraw of this one stays where you were reading.
  if (follow.chat !== s.id) { follow.chat = s.id; toBottom(box, true); } else if (follow.on) toBottom(box); else box.scrollTop = keep;
  renderRail();
  updateJumpButtons();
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
const rail = { key: '', active: '' };
function railLabel(m) {
  const text = String(m.content || '').replace(/\s+/g, ' ').trim();
  if (text) return text.slice(0, 160);
  return (m.attachments || []).map((a) => a.name).filter(Boolean).join(', ').slice(0, 160);
}
function renderRail() {
  const nav = $('#prompt-rail'); const list = $('#pr-list'); if (!nav || !list) return;
  const sent = (state.current?.messages || []).filter((m) => m.role === 'user' && document.getElementById(`m-${m.id}`));
  const key = sent.map((m) => `${m.id}\u0001${railLabel(m)}`).join('\u0002');
  if (key !== rail.key) {
    rail.key = key; rail.active = '';
    list.innerHTML = sent.map((m) => `<button class="pr-row" data-pr="${esc(m.id)}"><span class="pr-text">${esc(railLabel(m))}</span><i class="pr-dash"></i></button>`).join('');
  }
  nav.classList.toggle('hidden', sent.length < 2); // one dash has nowhere to jump
}
function updateRail() {
  const nav = $('#prompt-rail'); const box = $('#messages');
  if (!nav || !box || nav.classList.contains('hidden')) return;
  const rows = $$('.pr-row', nav); if (!rows.length) return;
  // Lit: the last message you sent whose top is above the upper third of the view; at the very end, the last one
  // that shows at all (a short final exchange never reaches the upper third).
  const atEnd = box.scrollHeight - box.clientHeight - box.scrollTop < 4;
  const line = box.scrollTop + (atEnd ? box.clientHeight - 24 : box.clientHeight * 0.33);
  let active = rows[0].dataset.pr;
  for (const r of rows) {
    const el = document.getElementById(`m-${r.dataset.pr}`);
    if (el && el.offsetTop - box.offsetTop <= line) active = r.dataset.pr; else if (el) break;
  }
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
  const box = $('#messages'); const el = document.getElementById(`m-${id}`); if (!box || !el) return;
  const target = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, el.offsetTop - box.offsetTop - 16));
  const glide = Math.min(600, box.clientHeight);
  follow.on = false;
  if (Math.abs(box.scrollTop - target) > glide * 2) box.scrollTo({ top: target + (target > box.scrollTop ? -glide : glide), behavior: 'instant' });
  box.scrollTo({ top: target, behavior: 'smooth' });
}
// Long chats: jump straight to near the target, then glide the last bit, so it's quick but you can see where you landed.
function jumpTo(where) {
  const box = $('#messages');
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
  return `<div class="empty">
    <div class="ag-hero">
      <img src="/icon.png" alt="" class="ag-mark">
      <h2>${esc(heading)}</h2>
      <div class="ag-sub">
        <span class="chip" title="${m && !isLocalModel(m) ? `Answers come from ${esc(providerName(m.provider))}` : 'Runs on this computer'}">${m ? (!isLocalModel(m) ? esc(m.provider) : 'local') : 'no model'}</span>
        ${state.settings.jokes ? ` · ${esc(pick(TAGLINES, `${seed}t`))}` : ''}
      </div>
    </div>
    ${noModels ? `<p class="err">No models available yet. ${state.models.ollamaOk ? 'Ollama is running but has no models. Open <b>Local models</b> to get one,' : 'Start Ollama,'} or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and ${CLOUD_COUNT - 5} more) in <b>Settings → Models &amp; keys</b>.</p>` : ''}
  </div>`;
}
function startersHtml() {
  const starters = [
    ['Tour this project', 'Look around the working folder, read key files, and explain the architecture.'],
    ['Inspect link / site', 'Use web_interact to open a webpage, extract its main content and links, and summarize it.'],
    ['Reverse engineer (REA)', 'Use REA (Reverse Engineer Anything) on an app or file: ask me which one, then explain what it is built with and how it works.'],
    ['Switch to /goal', '/goal Look through this project for bugs or improvements and fix them cleanly.'],
  ].filter(([t]) => !(state.current?.noFolder && ['Tour this project', 'Switch to /goal'].includes(t))); // No project: nothing to tour or fix
  return starters.map(([t, p]) => `<button class="starter" data-prompt="${esc(p)}">${esc(t)}</button>`).join('');
}
// A !command the user ran (runShellEscape): the command, its exit code and its output, open while short.
function shellCardHtml(sh) {
  const out = [sh.stdout, sh.stderr].filter(Boolean).join('\n');
  const status = sh.running ? '<span class="t-status"><span class="spin"></span></span>'
    : sh.error ? `<span class="t-status bad">${esc(T('not run'))}</span>`
    : `<span class="t-status ${sh.code === 0 ? 'ok' : 'bad'}">${esc(sh.timedOut ? T('timed out') : T('exit {0}', sh.code ?? '?'))} <span class="muted">${esc(T('({0} ms)', sh.ms || 0))}</span></span>`;
  const open = sh.running || sh.error || out.length < 2000 ? 'open' : '';
  return `<details class="tool shell-card" ${open}><summary>${ic('terminal', 'inl')}<span class="t-name">${esc(T('Shell'))}</span><span class="t-arg notranslate">$ ${esc(sh.command)}</span>${status}</summary>${sh.error ? `<div class="sub-list">${esc(sh.error)}</div>` : out ? `<pre class="notranslate">${esc(out)}</pre>` : ''}</details>`;
}
function messageInner(s, m) {
  if (m.role === 'event') {
    if (m.kind === 'interrupted') return `<div class="muted ev-line">${ic('alert', 'inl')} ${esc(T(m.content))}</div>`;
    if (m.kind === 'spendcap') return `<div class="ev-line spend-line">${ic('alert', 'inl')} ${esc(T(m.content))}${m.detail ? ` <span class="muted notranslate">${esc(m.detail)}</span>` : ''}</div>`;
    if (m.kind === 'steer') return `<div class="steer-ev">${ic(m.steer === 'inject' ? 'plus' : 'compass', 'inl')}<b>${esc(T(m.steer === 'inject' ? 'Added context' : 'Steered'))}</b><span class="steer-text">${esc(m.content)}</span></div>`;
    if (m.kind === 'studio') {
      if (m.pending && !state.running.has(s.id)) return ''; // the app closed mid-step
      if (m.pending) { const w = STUDIO_WORKING[m.what] || NOTE_WORKING[m.what] || ['Working', '']; return `<div class="status-line"><span class="spin"></span><b class="shimmer">${esc(w[0])}</b><span class="st-detail">${esc(m.detail || w[1])}</span></div>`; }
      return studioCard(m.studio);
    }
    if (m.kind === 'search' && m.pending) return `<div class="status-line"><span class="spin"></span><b class="shimmer">Searching</b><span class="st-detail">the web for “${esc(m.query || '')}”</span></div>`;
    if (m.kind === 'fetch' && m.pending) return `<div class="status-line"><span class="spin"></span><b class="shimmer">Opening</b><span class="st-detail">${esc(m.url || m.host || '')}</span></div>`;
    if (m.kind === 'compact' && m.pending) return '<div class="status-line"><span class="spin"></span><b class="shimmer">Compacting</b><span class="st-detail">folding older messages into a summary to free context</span></div>';
    if (m.kind === 'fetch') {
      return `<details class="think link-ev ${m.ok ? 'ok' : 'bad'}"><summary>${ic(m.ok ? 'globe' : 'x')}<span class="ev-text">${esc(m.content)}</span><a class="ev-open" href="${esc(m.url)}" target="_blank" rel="noopener" title="Open in your browser">${esc(m.host || '')}</a></summary><div class="think-body">${esc(clipText(m.summary || '', 6000))}</div></details>`;
    }
    // (search results and earlier chats are other people's and the user's words, shown as they are; a summary of
    // folded messages is the AI's own, shown as Markdown)
    return `<details class="think"><summary>${ic(m.kind === 'search' || m.kind === 'recall' ? 'search' : m.kind === 'notes' ? 'note' : 'layers', 'inl')} ${esc(m.content)}</summary>${m.kind === 'compact' ? `<div class="think-body md">${md(m.summary || '')}</div>` : `<div class="think-body">${esc(m.summary || '')}</div>`}</details>`;
  }
  if (m.role === 'user' && m.shell) return shellCardHtml(m.shell);
  if (m.role === 'user') {
    // Each picture with its number under it (Image 1, Image 2… in the order they were attached in this chat: the
    // hidden picture numbers plugin, public/plugins/imagetags.js); a video read frame by frame opens its frames.
    const nums = (m.attachments || []).some((a) => a.kind === 'image') ? numberImages(s.messages) : null;
    const imgs = (m.attachments || []).filter((a) => a.kind === 'image').map((a) => `<figure class="att-fig"><img src="data:${esc(a.mime)};base64,${a.data}" alt="${esc(a.name)}" title="${esc(a.name)}">${nums?.get(a) ? `<figcaption>${esc(T('Image {0}', nums.get(a)))}</figcaption>` : ''}</figure>`).join('');
    const files = (m.attachments || []).filter((a) => a.kind !== 'image').map((a) => `<span class="file-pill">${ic(a.kind === 'video' ? 'film' : a.kind === 'audio' ? 'music' : 'file', 'inl')} <span class="notranslate">${esc(a.name)}</span>${a.kind === 'video' && a.duration > 0 ? ` · ${fmtClock(mediaLen(a.duration))}` : ''}${a.kind === 'audio' ? soundInfo(a) : ''}${a.kind === 'video' && a.fps && a.frames?.length ? ` · <button type="button" class="pill-link" data-frames="${esc(m.id)}|${esc(a.id || '')}">${esc(T('{0} frames', numberedFrames(a).length))}</button>` : ''}${a.soundPic ? ` · <button type="button" class="pill-link" data-soundpic="${esc(m.id)}|${esc(a.id || '')}">${esc(T('Sound picture'))}</button>` : ''}</span>`).join('');
    return `${imgs || files ? `<div class="attach-thumbs">${imgs}${files}</div>` : ''}
      ${m.content ? `<div class="bubble">${userTextHtml(m.content)}</div>` : ''}
      <div class="meta"><span>${new Date(m.ts).toLocaleTimeString(timeLocale(), { hour: '2-digit', minute: '2-digit' })}</span>
        <button data-act="copy">Copy</button>${state.running.has(s.id) ? '' : '<button data-act="edit">Edit</button><button data-act="fork" title="New chat with the conversation up to here">Fork</button>'}${branchNav(s, m)}</div>`;
  }
  // assistant
  let h = '';
  // While the model is still sending, the text stays "being typed" even when the typewriter has caught up: switching
  // in and out of it between bursts made the caret, the height and the optical fixes flicker many times a second.
  const thinkTyping = isThinkTyping(m) || (!!m.streaming && !m.content && typedThink.has(m) && !!m.reasoning);
  const thinkingNow = (m.streaming && !m.content && !(m.toolCalls || []).length) || thinkTyping;
  const shown = thinkTyping ? '' : shownText(m);
  const typingNow = isTyping(m) || (!!m.streaming && typed.has(m) && !!shown);
  if (m.reasoning) h += `<details class="think" ${thinkingNow ? 'open' : ''}><summary>${ic('sparkles', 'inl')} ${thinkingNow ? 'Thinking…' : 'Thought process'}</summary><div class="think-body md${thinkTyping ? ' typing-live' : ''}">${md(shownThink(m))}</div></details>`;
  if (shown) h += `<div class="md body${typingNow ? ' typing-live' : ''}">${md(typingNow ? holdOpenFence(shown) : shown)}</div>`; // a half-typed closing ``` would show as one more code line
  if (m.quick?.length && s.messages.at(-1)?.id === m.id && !state.running.has(s.id)) h += `<div class="quick-opts">${m.quick.map((o) => `<button class="btn small" data-quick-send="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  for (const tc of m.toolCalls || []) h += toolCard(s, tc);
  const live = liveStatus(s, m);
  if (live) h += `<div class="status-line"><span class="spin" style="animation-delay:-${Math.round(performance.now() % 800)}ms"></span><b class="shimmer" style="animation-delay:-${Math.round(performance.now() % 1600)}ms">${esc(live[0])}</b>${live[1] ? `<span class="st-detail">${esc(live[1])}</span>` : ''}</div>`;  if (m.error) h += `<div class="err">${ic('alert', 'inl')} ${esc(m.error)}</div>`;
  if (m.stopped) h += `<div class="muted" style="font-size:13px">${ic('stop', 'inl')} Stopped. Heckled off stage.</div>`;
  if (m.deliverables && !m.streaming && !typingNow) h += deliverablesHtml(m.deliverables, { esc, T, ic });
  if (!m.streaming && !typingNow) {
    const isLast = s.messages.filter((x) => x.role === 'assistant').at(-1)?.id === m.id;
    const tokens = m.usage ? ` · ${((m.usage.prompt || 0) + (m.usage.completion || 0)).toLocaleString()} tokens${m.usage.tps ? ` · ${m.usage.tps} tok/s` : ''}` : '';
    const at = m.ts;
    const age = at ? `<span class="msg-age" data-ts="${at}" title="${esc(new Date(at).toLocaleString(timeLocale()))}">${agoText(at)}</span>` : '';
    h += `<div class="meta"><span><span class="notranslate">${esc(!m.model?.provider || m.model.provider === 'studio' ? T(m.model?.name || '') : m.model?.name || '')}</span>${tokens}</span>${confBadge(m)}<button data-act="copy">Copy</button>${m.content && !state.running.has(s.id) ? '<button data-act="saveas">Save as…</button>' : ''}${isLast && !state.running.has(s.id) ? '<button data-act="regen">Retry</button>' : ''}${state.running.has(s.id) ? '' : '<button data-act="fork" title="New chat with the conversation up to here">Fork</button>'}${branchNav(s, m)}${age}</div>`;
  }
  return h;
}

const READ_TOOLS = new Set(['lsp', 'repo_map', 'list_dir', 'read_file', 'search_files', 'web_fetch', 'web_search', 'web_interact', 'batch_tools', 'use_skill', 'find_guide', 'find_tool', 'search_chats', 'read_chat_notes', 'roll_dice', 'flip_coin', 'calculate', 'detect_palette', 'read_image_text', 'look_at_image', 'listen_to_sound']);
const CLIENT_TOOLS = new Set(['todo_write', 'ask_user', 'submit_plan', 'remember', 'schedule_task', 'search_chats', 'read_chat_notes', 'find_tool', 'memory_list', 'memory_read', 'memory_write', 'memory_forget', 'send_message', 'task_board', 'schedule_wakeup']);
// (Updates download too: npm update, git pull, cargo update… A script that downloads, like an update.bat that runs
// npm install, is caught by the server, which reads the script, and then asked about the same way.)
const DOWNLOAD_RE = /\b(Invoke-WebRequest|Invoke-RestMethod|iwr|wget|Start-BitsTransfer|aria2c|axel|youtube-dl|yt-dlp)\b|\bcurl(\.exe)?\b[^\n]*(\s-[oO]\s|\s--output|\s--remote-name|\|\s*(sh|bash|pwsh|powershell|iex))|\b(npm|pnpm|yarn|bun)\s+(install|i|add|dlx|create|update|upgrade|up)\b|\bnpx\s|\bpip3?\s+(install|download)\b|\bpython\s+-m\s+pip\s+install\b|\b(winget|choco|scoop)\s+install\b|\bollama\s+pull\b|\bgit\s+(clone|pull|fetch)\b|\bcargo\s+(install|update|fetch|add)\b|\bdotnet\s+(restore|add\s+package|tool\s+install)\b|\bgo\s+(get|install|mod\s+download)\b|\bflutter\s+pub\s+(get|upgrade)\b|\bcomposer\s+(install|update|require)\b|\bgem\s+install\b|\bconda\s+install\b/i;
function isDownloadToolCall(tc) {
  if (!tc) return false;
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

function argPreview(tc) {
  const a = tc.args || {};
  return a.command || a.command_args || a.dice || a.expression || a.deck?.title || a.document?.title || a.workbook?.title || a.image || a.path || a.title || a.name || a.pattern || a.query || a.url || a.action || a.question || a.text || (a._raw ? String(a._raw).slice(0, 80) : '') || '';
}

// The tool calls a run_code script made (server.js run_code, meta.nestedCalls): one line each, under its card.
const fmtMs = (ms) => (ms < 1000 ? `${Math.max(0, Math.round(ms || 0))} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`);
function nestedCallsHtml(list, running) {
  const rows = list.map((c) => {
    const st = c.state !== 'done' ? `<span class="t-status wait">${esc(T(running ? 'running…' : 'stopped'))}</span>`
      : c.ok === false ? `<span class="t-status bad">${esc(T('failed'))}</span>` : `<span class="t-status ok">${esc(fmtMs(c.ms))}</span>`;
    const arg = c.ok === false && c.error ? `${c.preview ? `${c.preview} · ` : ''}${c.error}` : c.preview || '';
    return `<div class="sub-line"><span class="t-name">${esc(c.name)}</span><span class="t-arg" title="${esc(arg)}">${esc(arg)}</span>${st}</div>`;
  }).join('');
  return `<div class="sub-list nested-calls"><div class="nested-head">${esc(list.length === 1 ? T('1 tool call inside') : T('{0} tool calls inside', list.length))}</div>${rows}</div>`;
}
function toolCard(s, tc) {
  const res = toolResult(s, tc);
  const run = state.running.get(s.id);
  const pending = run?.pending.get(tc.id);
  const a = tc.args || {};

  if (tc.name === 'todo_write') {
    const todos = Array.isArray(a.todos) ? a.todos : [];
    const done = todos.filter((t) => t.status === 'completed').length;
    return `<div class="muted" style="font-size:13px;margin:6px 0">${ic('check', 'inl')} Updated tasks (${done}/${todos.length} done)</div>`;
  }
  if (tc.name === 'ask_user') {
    const opts = Array.isArray(a.options) ? a.options : [];
    if (res) return `<div class="ask-card"><b>${ic('help', 'inl')} <span class="notranslate">${mdi(a.question || '')}</span></b><div class="muted" style="margin-top:6px">You answered: ${esc(res.content)}</div></div>`;
    return `<div class="ask-card" data-tc="${esc(tc.id)}"><b>${ic('help', 'inl')} <span class="notranslate">${mdi(a.question || '')}</span></b>
      <div class="opts">${opts.map((o) => `<button class="btn small" data-answer="${esc(String(o))}">${esc(String(o))}</button>`).join('')}</div>
      ${pending ? '<div style="display:flex;gap:var(--gap-6);margin-top:8px"><input class="ask-input" type="text" placeholder="Type an answer…" style="flex:1;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:var(--bg)"><button class="btn small primary" data-answer-input>Answer</button></div>' : ''}</div>`;
  }
  if (tc.name === 'remember') {
    return `<div class="muted" style="font-size:13px;margin:6px 0">${ic('bookmark', 'inl')} ${res?.ok === false ? 'Could not save a memory' : `Remembered: ${mdi(String(a.text || '').slice(0, 160))}`}</div>`;
  }
  if (tc.name === 'schedule_task') {
    return `<div class="muted" style="font-size:13px;margin:6px 0">${ic('clock', 'inl')} ${res?.ok === false ? 'Could not schedule task' : `Scheduled automation: ${esc(String(a.name || ''))}`}</div>`;
  }
  if (tc.name === 'delegate_task') {
    const subs = tc.subCalls || [];
    const st = res ? (res.ok === false ? '<span class="t-status bad">failed</span>' : '<span class="t-status ok">done</span>') : run ? '<span class="t-status wait">working…</span>' : '<span class="t-status bad">stopped</span>';
    const lines = subs.map((c) => (run?.pending.get(c.id) ? toolCard(s, c)
      : `<div class="sub-line"><span class="t-name">${esc(c.name)}</span><span class="t-arg">${esc(c.preview || '')}</span>${c.done ? (c.ok === false ? '<span class="t-status bad">failed</span>' : '<span class="t-status ok">done</span>') : '<span class="t-status wait">…</span>'}</div>`)).join('');
    return `<details class="tool team" ${res ? '' : 'open'}><summary>${ic('cpu', 'inl')} <span class="t-name">${esc(T(a.review ? 'reviewer' : 'helper agent'))}</span><span class="t-arg">${esc(a.review ? T('checking the changed files before the agent finishes') : a.task || '')}</span>${st}</summary>
      <div class="sub-list">${lines || '<div class="sub-line muted">Getting started…</div>'}</div>${res ? `<div class="md team-answer">${md(res.content)}</div>` : ''}</details>`;
  }
  if (tc.name === 'submit_plan') {
    const lastPlan = [...s.messages].reverse().flatMap((x) => (x.toolCalls || []).filter((t) => t.name === 'submit_plan'))[0];
    const actionable = lastPlan?.id === tc.id && !s.planApproved?.includes(tc.id) && !state.running.has(s.id);
    const notes = actionable ? (s.planNotes?.[tc.id] || []) : [];
    return `<div class="plan-card${actionable ? ' pn-on' : ''}" data-plan="${esc(tc.id)}"><div class="md">${actionable ? planWithNotes(md(a.plan || ''), notes) : md(a.plan || '')}</div>${actionable ? `<div class="pn-hint muted">${esc(T('Click any part of the plan to add a note to it.'))}</div><div class="a-actions" style="display:flex;gap:8px;margin-top:8px"><button class="btn primary small" data-plan-approve="${esc(tc.id)}">${ic('circle-check', 'inl')} Approve & build it</button>${notes.length ? `<button class="btn small" data-plan-notes="${esc(tc.id)}">${ic('note', 'inl')} ${esc(T('Send my notes ({0})', notes.length))}</button>` : ''}<button class="btn small" data-plan-revise>${ic('pencil', 'inl')} Suggest changes</button></div>` : (s.planApproved?.includes(tc.id) ? '<div class="muted" style="font-size:13px">Approved</div>' : '')}</div>`;
  }

  if ((STUDIO_TOOLS.has(tc.name) || NOTE_TOOLS.has(tc.name)) && !pending) return res?.studio ? studioCard(res.studio) : studioToolCard(tc.name, res ? (res.ok === false ? 'bad' : '') : run ? 'run' : 'stop', res ? res.content : '');

  let status = '<span class="t-status wait">running…</span>';
  if (pending) status = '<span class="t-status wait">needs approval</span>';
  if (res) status = res.notNeeded ? '<span class="t-status ok">not needed</span>' : res.skipped ? '<span class="t-status bad">skipped</span>' : res.ok === false ? '<span class="t-status bad">failed</span>' : '<span class="t-status ok">done</span>';
  if (!res && !run) status = '<span class="t-status bad">not run</span>';
  // manage_mcp waiting for an OAuth sign-in in the user's browser (server.js mcpOAuthConnect streams the link).
  const signIn = !res && run && tc.name === 'manage_mcp' ? /^Sign in to "([^"]+)" in your browser[^:]*: (https?:\/\/\S+)/m.exec(tc.live || '') : null;
  if (signIn) status = `<span class="t-status wait">${esc(T('Waiting for you to sign in to {0} in your browser', signIn[1]))}</span>`;
  const icon = {
    list_dir: 'folder', read_file: 'file', write_file: 'file', edit_file: 'pencil', multi_edit: 'pencil', apply_patch: 'code',
    lsp: 'code', repo_map: 'layers', run_code: 'code', screen_capture: 'eye', computer: 'monitor', create_image: 'image', create_sound: 'music', create_video: 'film', create_3d: 'box', user_browser: 'globe', run_e2e: 'check', batch_tools: 'zap', manage_task: 'terminal', create_artifact: 'sparkles', use_skill: 'box', find_guide: 'box', find_tool: 'search', create_skill: 'box',
    roll_dice: 'dice', flip_coin: 'coin', calculate: 'calc', detect_palette: 'palette', read_image_text: 'text', look_at_image: 'eye', listen_to_sound: 'music', create_presentation: 'slides', create_document: 'file', create_spreadsheet: 'table',
    search_files: 'search', run_command: 'terminal', web_fetch: 'globe', web_interact: 'compass', web_search: 'search', search_chats: 'search', read_chat_notes: 'note',
  }[tc.name] || (tc.name.startsWith('rea_') ? 'cpu' : tc.name.startsWith('mcp_') || tc.name === 'manage_mcp' ? 'layers' : 'sliders');
  const iconHtml = ic(icon, 'inl');

  let detail = '';
  if (tc.name === 'edit_file') detail = `<pre>${esc(`${a.path}${a.start_line != null && !a.old_string ? `  (lines ${a.start_line}-${a.end_line ?? a.start_line})` : ''}\n${a.old_string ? `${String(a.old_string).split('\n').map((l) => `- ${l}`).join('\n')}\n` : ''}${String(a.new_string || '').split('\n').map((l) => `+ ${l}`).join('\n')}`)}</pre>`;
  else if (tc.name === 'write_file') detail = `<pre>${esc(`${a.path}\n\n${String(a.content || '').slice(0, 4000)}${String(a.content || '').length > 4000 ? '\n…' : ''}`)}</pre>`;
  else if (tc.name === 'run_command') detail = `<pre>${esc(`> ${a.command}`)}</pre>`;
  else if (tc.name === 'manage_mcp' && a.action === 'add') detail = `<pre>${esc(`${a.url ? `URL ${a.url}` : `> ${[a.command, ...(Array.isArray(a.args) ? a.args : [])].filter(Boolean).join(' ')}`}${a.env && typeof a.env === 'object' ? `\nvariables: ${Object.keys(a.env).join(', ')}` : ''}`)}</pre>`;
  else if (tc.name === 'manage_mcp' && a.action === 'connect') { const sv = mcpServersOf(s).find((x) => x.name === a.name); detail = `<pre>${esc(sv ? `${sv.kind === 'stdio' ? '> ' : 'URL '}${sv.command}${sv.source === 'workspace' ? `\n(from ${sv.file})` : ''}` : JSON.stringify(a, null, 2))}</pre>`; }
  else detail = `<pre>${esc(JSON.stringify(a, null, 2))}</pre>`;

  if (pending) {
    const dlWarn = isDownloadToolCall(tc);
    const what = {
      write_file: 'write a file', edit_file: 'edit a file', multi_edit: 'apply multiple edits', apply_patch: 'apply a patch',
      run_command: 'run a command', manage_task: 'manage a background task', web_fetch: 'fetch a web page',
      web_interact: 'interact with a web page', create_skill: 'create a skill',
      read_file: 'read a file', list_dir: 'list a folder', search_files: 'search files',
      create_presentation: 'save a PowerPoint file', create_document: 'save a Word file', create_spreadsheet: 'save an Excel file', read_image_text: 'read an image file', detect_palette: 'read an image file', look_at_image: 'look at an image file',
    }[tc.name] || (tc.name.startsWith('rea_') ? `run REA's ${tc.name.slice(4)}`
      : MCP_INFO.has(tc.name) ? `use ${MCP_INFO.get(tc.name).tool} from the MCP server "${MCP_INFO.get(tc.name).server}"`
      : tc.name === 'manage_mcp' ? `${{ add: 'add and start', connect: 'start', remove: 'remove' }[a.action] || a.action} the MCP server "${a.name || ''}"` : `use ${tc.name}`);
    // An OK given because of the External files policy covers that reaching outside the folder (see grantKey).
    const grant = grantKey(s, tc);
    const outside = grant.endsWith(':external');
    // The Browser tab acts on a site: asked once per site in this chat (public/approval.js WEB_ACTS).
    const site = /^web_interact(:js)?@/.test(grant) ? grant.replace(/^[^@]*@/, '') : '';
    const siteName = site && site !== '?' ? site : 'this site';
    const wants = site ? (grant.startsWith('web_interact:js@') ? `run its own JavaScript on ${siteName}` : `click and type on ${siteName}`)
      : grant === 'rea:external' ? `look outside the working folder with REA's ${tc.name.slice(4)}` : outside ? `${what} outside the working folder` : what;
    const always = site ? `Allow on ${siteName} in this chat` : grant === 'rea:external' ? 'Always allow REA outside the folder in this chat' : `Always allow ${tc.name}${outside ? ' outside the folder' : ''} in this chat`;
    return `<div class="approval" data-tc="${esc(tc.id)}"><div class="a-title">${dlWarn ? `${ic('alert', 'inl')} Download / Install Confirmation Required` : `${iconHtml} The agent wants to ${wants}`}</div>
      ${dlWarn ? '<div class="muted" style="font-size:12px;margin-bottom:6px">Download Guard is enabled: external downloads or package installs always require your explicit OK.</div>' : ''}
      ${detail}
      <div class="a-actions"><button class="btn primary small" data-approve="once">Allow once</button>
      ${dlWarn || site === '?' ? '' : `<button class="btn small" data-approve="always">${esc(always)}</button>`}
      <button class="btn small danger" data-approve="deny">Deny</button></div></div>`;
  }
  // A command still running shows what it has printed so far; a finished change shows the real diff of the file
  // (lib/diff.js) instead of what the model asked for.
  const live = signIn ? `<p class="muted" style="font-size:12.5px;margin:6px 0">${esc(T('The sign-in page opened in your browser. When you are done there, the server connects by itself.'))} <a href="${esc(signIn[2])}" target="_blank" rel="noopener">${esc(T('Open it again'))}</a></p>`
    : !res && tc.live ? `<pre class="live-out">${ansiToHtml(tc.live.replace(/\r/g, '').split('\n').slice(-18).join('\n'))}</pre>` : ''; // the newest lines (the box would show the oldest)
  const shownDetail = res?.diff ? `<pre class="diff">${diffHtml(res.diff)}</pre>` : ['run_command', 'edit_file', 'write_file'].includes(tc.name) ? detail : '';
  const nestedHtml = tc.name === 'run_code' && tc.nested?.length ? nestedCallsHtml(tc.nested, !res && !!run) : '';
  const appView = res?.mcpApp ? `<div class="mcp-app"><iframe sandbox="allow-scripts allow-forms" data-mcp-app="${esc(tc.id)}" title="${esc(`${res.mcpApp.server}: ${res.mcpApp.tool}`)}" data-keep="title"></iframe></div>` : res?.inlineArt && res.ok !== false ? inlineArtHtml(tc.id, res.inlineArt) : '';
  return `<details class="tool"${live || (nestedHtml && !res) ? ' open' : ''}><summary>${iconHtml} <span class="t-name">${esc(tc.name)}</span><span class="t-arg">${esc(argPreview(tc))}</span>${status}</summary>
    ${shownDetail}${live}${nestedHtml}
    ${res ? `<pre>${esc(res.content)}</pre>` : ''}</details>${appView}${presentedFilesHtml(res?.presentedFiles)}${mediaCardsHtml(res?.media)}`;
}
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
  const bar = `<div class="md-bar">${ic(MEDIA_ICON[m.kind] || 'file', 'md-ic')}<div class="pf-text"><span class="pf-name notranslate" title="${esc(p)}" data-keep="title data-tip">${esc(m.name || baseName(p))}</span><span class="pf-meta notranslate">${esc(meta)}</span></div>${m.kind === 'model' ? `<button class="pf-reveal md-turn" type="button" data-md-turn="${esc(p)}">${ic('box')}<span>${esc(T('View in 3D'))}</span></button>` : ''}<button class="pf-reveal" type="button" data-pf-reveal="${esc(p)}">${ic('folder')}<span>${esc(T('Show in folder'))}</span></button></div>`;
  const src = esc(m.preview || p);
  if (m.kind === 'model') return `<div class="md-card md-image md-model"><div class="md-3d" data-md-3d="${esc(p)}"><button class="md-pic" type="button" data-md-view data-md-name="${esc(m.name || baseName(p))}" title="${esc(T('Open'))}"><img alt="" data-md-src="${src}" style="aspect-ratio:1/1"></button></div>${bar}</div>`;
  if (m.kind === 'image') return `<div class="md-card md-image"><button class="md-pic" type="button" data-md-view data-md-name="${esc(m.name || baseName(p))}" title="${esc(T('Open'))}"><img alt="" data-md-src="${src}" style="aspect-ratio:${Number(m.width) || 1}/${Number(m.height) || 1}"></button>${bar}</div>`;
  const controls = `<div class="md-player"><button class="md-btn md-play" type="button" data-md-toggle title="${esc(T('Play'))}">${ic('md-play')}</button><div class="md-track" data-md-seek>${m.kind === 'audio' ? '<canvas class="md-wave"></canvas>' : '<div class="md-rail"><div class="md-fill"></div></div>'}</div><span class="md-time notranslate">0:00 / ${fmtClock(mediaLen(m.duration))}</span>${m.kind === 'video' ? `<button class="md-btn" type="button" data-md-full title="${esc(T('Full screen'))}">${ic('md-full')}</button>` : ''}</div>`;
  if (m.kind === 'audio') return `<div class="md-card md-audio"><audio preload="auto" data-md-src="${src}"></audio>${controls}${bar}</div>`;
  // Full screen is this screen, not the bare video (which brings the browser's own controls): the app's player.
  const fs = `<div class="mdf-ui"><div class="mdf-top"><span class="mdf-name notranslate">${esc(m.name || baseName(p))}</span></div><button class="mdf-big" type="button" data-md-toggle title="${esc(T('Play'))}">${ic('md-play')}</button><div class="mdf-bottom"><div class="mdf-seek" data-md-seek><div class="mdf-rail"><div class="mdf-fill"></div></div><div class="mdf-knob"></div></div><div class="mdf-row"><button class="mdf-btn mdf-play" type="button" data-md-toggle title="${esc(T('Play'))}">${ic('md-play')}</button><button class="mdf-btn" type="button" data-md-mute title="${esc(T('Mute'))}">${ic('md-vol')}</button><div class="mdf-vol" data-md-vol title="${esc(T('Volume'))}"><div class="mdf-vol-rail"><div class="mdf-vol-fill"></div></div><div class="mdf-vol-knob"></div></div><span class="mdf-time notranslate">0:00 / ${fmtClock(mediaLen(m.duration))}</span><span class="mdf-gap"></span><button class="mdf-btn" type="button" data-md-full title="${esc(T('Exit full screen'))}">${ic('md-exitfull')}</button></div></div></div>`;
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
  const mute = card.querySelector('[data-md-mute]');
  if (mute && mute.dataset.state !== String(quiet)) { mute.dataset.state = String(quiet); mute.innerHTML = ic(quiet ? 'md-mute' : 'md-vol'); mute.title = T(quiet ? 'Unmute' : 'Mute'); }
  const vf = card.querySelector('.mdf-vol-fill'); const vk = card.querySelector('.mdf-vol-knob'); const vol = quiet ? 0 : el.volume;
  if (vf) vf.style.width = `${vol * 100}%`; if (vk) vk.style.left = `${vol * 100}%`;
  card.classList.toggle('playing', !el.paused);
  if (card.querySelector('.md-screen.mdf-on')) mdfWake(card.querySelector('.md-screen'), false);
  if (el.matches('audio')) drawWave(el);
}
document.addEventListener('click', (e) => {
  const full = e.target.closest?.('[data-md-full]');
  if (full) { mdfToggle(full.closest('.md-card')?.querySelector('.md-screen')); return; }
  const mute = e.target.closest?.('[data-md-mute]');
  if (mute) { const el = mute.closest('.md-card')?.querySelector('video, audio'); if (el) { el.muted = !(el.muted || el.volume === 0); if (!el.muted && el.volume === 0) el.volume = 1; syncPlayer(el); } return; }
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
  if (pic) { const img = pic.querySelector('img'); if (img?.src) openImageViewer({ src: img.src, name: pic.dataset.mdName || '', editable: false, hint: '' /* made by the AI: no message to edit */ }); }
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
    return `<div class="pf-card${gone ? ' gone' : ''}">${ic('file', 'pf-ic')}<div class="pf-text"><span class="pf-name notranslate" title="${esc(p)}" data-keep="title data-tip">${esc(name)}</span><span class="pf-meta">${gone ? esc(T('Not found')) : esc(fmtBytes(Number(f?.size) || 0) || T('Empty file'))}</span></div>${gone ? '' : `<button class="pf-reveal" type="button" data-pf-reveal="${esc(p)}">${ic('folder')}<span>${esc(T('Show in folder'))}</span></button>`}</div>`;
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
  const head = `<div class="art-inline-head"><span class="art-inline-title">${esc(a.title || '')}</span><button class="icon-btn" data-art-pane="${esc(id)}" data-tip="${esc(T('Open in the Artifacts pane'))}">${ic('external')}</button></div>`;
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
    if (!(await confirmDialog(T('Allow this tool?'), T('The page from the MCP server “{0}” wants to run its tool {1} with: {2}', app.server, name, JSON.stringify(args).slice(0, 600)), T('Allow once')))) return err('The user said no.');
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
  const s = state.current && state.running.has(state.current.id) ? state.current : null;
  try {
    const h = s ? await runHooksFor(s, 'Elicitation', { mcp_server_name: e.server, message: e.message, requested_schema: e.schema, mode: e.mode, url: e.url }) : null;
    const answer = h?.decision === 'block' ? { action: 'decline' } : h?.updatedInput && typeof h.updatedInput === 'object' ? { action: 'accept', content: h.updatedInput } : await askElicitation(e);
    await api('/api/mcp/elicitations', { method: 'POST', body: JSON.stringify({ id: e.id, ...answer }) });
    if (s) runHooksFor(s, 'ElicitationResult', { mcp_server_name: e.server, action: answer.action, content: answer.content || {} }).catch(() => {});
  } catch { /* the server cancels it after a while */ } finally { elicitBusy = false; }
}
setInterval(pollElicitations, 1500);
function askElicitation(e) {
  return new Promise((resolve) => {
    const props = Object.entries(e.schema?.properties || {}).slice(0, 20);
    const req = new Set(e.schema?.required || []);
    const isUrl = e.mode === 'url';
    const field = ([k, p], i) => {
      const opts = Array.isArray(p.enum) ? p.enum.map((v, j) => [String(v), String(p.enumNames?.[j] ?? v)]) : Array.isArray(p.oneOf) ? p.oneOf.map((o) => [String(o.const), String(o.title ?? o.const)]) : p.type === 'boolean' ? [['true', T('Yes')], ['false', T('No')]] : null;
      const val = p.default != null ? String(p.default) : '';
      const input = opts ? `<select id="el-${i}">${req.has(k) || p.type === 'boolean' ? '' : '<option value=""></option>'}${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''} class="notranslate">${esc(l)}</option>`).join('')}</select>`
        : `<input type="${p.type === 'number' || p.type === 'integer' ? 'number' : p.format === 'password' ? 'password' : 'text'}" id="el-${i}" class="notranslate" value="${esc(val)}" spellcheck="false"${p.format === 'password' ? ' autocomplete="off"' : ''}>`;
      return `<div class="field" style="margin-top:12px"><label for="el-${i}" class="notranslate">${esc(`${e.server === 'SSH' ? T(p.title || k) : p.title || k}${req.has(k) ? ' *' : ''}`)}</label>${input}${p.description ? `<div class="muted notranslate" style="font-size:12px;margin-top:3px">${esc(p.description)}</div>` : ''}</div>`;
    };
    openModal(`<h2>${esc(T('{0} asks you', e.server))}</h2>
      <p class="sub notranslate" style="white-space:pre-wrap">${esc(e.message)}</p>
      ${isUrl ? `<p class="mono notranslate" style="word-break:break-all">${esc(e.url)}</p><p class="muted" style="font-size:12px">${esc(T('Opening it shows the page in your browser. Only go on if you trust this server.'))}</p>` : props.map(field).join('')}
      <div class="modal-actions"><button class="btn" data-x="cancel">Cancel</button><button class="btn" data-x="decline">Decline</button><button class="btn primary" data-x="ok">${esc(T(isUrl ? 'Open the page' : 'Send'))}</button></div>`, (el) => {
      const done = (a) => { closeModal(); resolve(a); };
      el.querySelector('[data-x=cancel]').onclick = () => done({ action: 'cancel' });
      el.querySelector('[data-x=decline]').onclick = () => done({ action: 'decline' });
      el.querySelector('[data-x=ok]').onclick = () => {
        if (isUrl) { if (/^https?:\/\//i.test(e.url)) window.open(e.url, '_blank', 'noopener'); return done({ action: 'accept', content: {} }); }
        const content = {};
        for (const [i, [k, p]] of props.entries()) {
          const box = $(`#el-${i}`, el); const raw = box.value.trim();
          if (!raw) { if (req.has(k)) { box.focus(); toast(T('Fill in “{0}” first.', p.title || k)); return; } continue; }
          content[k] = p.type === 'boolean' ? raw === 'true' : p.type === 'integer' ? parseInt(raw, 10) : p.type === 'number' ? Number(raw) : raw;
          if ((p.type === 'number' || p.type === 'integer') && !Number.isFinite(content[k])) { box.focus(); return; }
        }
        done({ action: 'accept', content });
      };
    });
    $('#modal-backdrop').onclick = (ev) => { if (ev.target.id === 'modal-backdrop') { closeModal(); resolve({ action: 'cancel' }); } };
  });
}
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
const holdOpenFence = (text) => text.replace(/\n[ \t]*(?:`{1,2}|\d{1,3}[.)]?|[-*+=]{1,3})$/, '\n').replace(/[ \t]*\n+$/, '');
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
    toBottom(box);
    updateJumpButtons();
  });
}
// Plan notes: in the plan the user still has to approve, every heading, bullet, paragraph and code block can carry
// notes (s.planNotes[toolCallId] = [{ i, quote, text }]). "Send my notes" sends them back in one message and the
// chat stays in Plan mode, so the model revises the plan instead of building it.
const PN_BLOCKS = 'h1, h2, h3, h4, h5, h6, li, p, pre, blockquote';
function planBlocks(root) {
  return [...root.querySelectorAll(PN_BLOCKS)].filter((el) => !el.parentElement?.closest('li, blockquote') || el.matches('li'));
}
function planWithNotes(html, notes) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  planBlocks(tpl.content).forEach((el, i) => {
    el.classList.add('pn-able');
    el.dataset.pn = i;
    const mine = notes.map((n, k) => ({ ...n, k })).filter((n) => n.i === i);
    if (!mine.length) return;
    const box = document.createElement('div');
    box.className = 'pn-notes';
    box.innerHTML = mine.map((n) => `<div class="pn-note">${ic('note', 'inl')}<span class="pn-text">${esc(n.text)}</span><button class="icon-btn pn-del" data-pn-del="${n.k}" data-tip="${esc(T('Remove note'))}">${ic('x')}</button></div>`).join('');
    if (el.matches('li')) el.append(box); else el.after(box);
  });
  return tpl.innerHTML;
}
function planNoteEditor(card, block) {
  $$('.pn-edit', card).forEach((x) => x.remove());
  const ed = document.createElement('div');
  ed.className = 'pn-edit';
  ed.dataset.pnFor = block.dataset.pn;
  ed.innerHTML = `<textarea class="pn-input" rows="2" placeholder="${esc(T('What should change here?'))}"></textarea><div class="pn-row"><button class="btn primary small" data-pn-save>${esc(T('Add note'))}</button><button class="btn small" data-pn-cancel>${esc(T('Cancel'))}</button></div>`;
  if (block.matches('li')) block.append(ed); else (block.nextElementSibling?.classList.contains('pn-notes') ? block.nextElementSibling : block).after(ed);
  const ta = $('.pn-input', ed);
  ta.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('[data-pn-save]', ed).click(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ed.remove(); }
  };
  ta.focus();
}
function planNotesMessage(notes) {
  const clip = (t) => (t.length > 90 ? `${t.slice(0, 90)}…` : t);
  return `${T('Please revise the plan. My notes:')}\n\n${notes.map((n, k) => `${k + 1}. ${T('On “{0}”: {1}', clip(n.quote), n.text)}`).join('\n')}`;
}
function planClick(e, s) {
  const card = e.target.closest('.plan-card.pn-on');
  if (!card || !s) return false;
  const tcId = card.dataset.plan;
  const m = s.messages.find((x) => x.toolCalls?.some((t) => t.id === tcId));
  const redraw = () => { touch(s); if (m) updateMessageEl(s, m); };
  const del = e.target.closest('[data-pn-del]');
  if (del) { (s.planNotes[tcId] || []).splice(Number(del.dataset.pnDel), 1); redraw(); return true; }
  if (e.target.closest('[data-pn-cancel]')) { e.target.closest('.pn-edit')?.remove(); return true; }
  if (e.target.closest('[data-pn-save]')) {
    const ed = e.target.closest('.pn-edit');
    const text = $('.pn-input', ed).value.trim();
    if (!text) { $('.pn-input', ed).focus(); return true; }
    const block = $(`[data-pn="${ed.dataset.pnFor}"]`, card);
    const quote = (block?.cloneNode(true) || null);
    quote?.querySelectorAll('.pn-notes, .pn-edit').forEach((x) => x.remove());
    s.planNotes = s.planNotes || {};
    (s.planNotes[tcId] ||= []).push({ i: Number(ed.dataset.pnFor), quote: (quote?.textContent || '').replace(/\s+/g, ' ').trim(), text });
    redraw();
    return true;
  }
  if (e.target.closest('.pn-edit, .pn-notes, a, button, input, textarea, summary, .copy-code')) return e.target.closest('.pn-edit, .pn-notes') !== null;
  const block = e.target.closest('.pn-able');
  if (!block || String(getSelection?.() || '').trim()) return false; // selecting text to copy it is not a click
  planNoteEditor(card, block);
  return true;
}

function updateMessageEl(s, m) {
  if (state.current?.id !== s.id) return;
  const el = document.getElementById(`m-${m.id}`);
  if (!el) { renderMessages(); return; }
  const openDetails = $$('details', el).map((d) => d.open);
  const thinkBody = $('.think-body', el);
  const thinkScroll = thinkBody?.scrollTop;
  const thinkPinned = thinkBody ? thinkBody.scrollHeight - thinkBody.scrollTop - thinkBody.clientHeight < 24 : false;
  const picked = saveSelection(el);
  el.innerHTML = messageInner(s, m);
  $$('details', el).forEach((d, i) => { if (openDetails[i] && !d.classList.contains('think')) d.open = true; });
  const tb = $('.think-body', el);
  if (tb && thinkPinned && tb.classList.contains('typing-live')) tb.scrollTop = tb.scrollHeight; // follow the thinking as it is written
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
  const body = $('.md.body.typing-live', el) || $('.think-body.typing-live', el);
  if (!body) return;
  // (not inside math's hidden copy for screen readers, a diagram, or the code block's header)
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('.code-head, .katex-mathml, .diagram, svg') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  let last = null;
  while (walker.nextNode()) last = walker.currentNode;
  const caret = document.createElement('span');
  caret.className = 'tw-caret';
  if (last) last.parentNode.insertBefore(caret, last.nextSibling); else body.append(caret);
}

// ------------------------------------------------------------------ tools & prompts
const TOOL_DEFS = {
  list_dir: { description: 'List files and folders in a directory (relative to the working folder unless absolute). depth 2-4 shows a tree. Generated folders (node_modules, dist, .git, caches, anything in .gitignore) are marked, not opened; big files show their size.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Directory path, default "."' }, depth: { type: 'integer', description: 'How many levels to show, 1 (default) to 4' } } } },
  read_file: { description: 'Read a text file with line numbers. A file over 1 MB is read in parts (offset and limit). PDF, Word, PowerPoint and Excel files are read as their text, a Jupyter notebook as numbered cells.', parameters: { type: 'object', properties: { path: { type: 'string' }, offset: { type: 'integer', description: '1-based start line' }, limit: { type: 'integer', description: 'Max lines (default 2000)' } }, required: ['path'] } },
  search_files: { description: 'Search file contents (regex, case-insensitive) recursively. Returns path:line: text. Skips generated folders, lockfiles, minified and binary files and files over 1 MB, and says what it skipped. mode "ast": a code-shaped pattern ($NAME for one node, $$$ for any number), like console.log($$$) or function $F($$$) { $$$ }, matched structurally (lang: js, ts, py, go, rust…).', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string', description: 'Folder to search, default "."' }, glob: { type: 'string', description: 'Optional filename filter like *.js' }, mode: { type: 'string', enum: ['regex', 'ast'], description: 'regex (default) or ast (structural)' }, lang: { type: 'string', description: 'ast mode: the language of the pattern' } }, required: ['pattern'] } },
  repo_map: { description: 'A map of a project you have not seen (when CodeGraph is not set up): its most-used source files, each with the functions, classes and types it defines and their line numbers, in a few thousand characters. focus puts the files about the task first; path maps one subfolder.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Folder to map, default "."' }, focus: { type: 'string', description: 'Words of the task, like "auth login"' }, budget: { type: 'integer', description: 'Size of the map in characters (default 6000, at most 20000)' } } } },
  write_file: { description: 'Create a NEW file with the given content (folders are made as needed). An existing file is changed with edit_file instead: overwriting one is refused unless this chat made it or the user asked for a rewrite.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  edit_file: { description: 'Change part of an existing file (a surgical edit). Either old_string (copied exactly from read_file, without the line numbers; enough lines to match one place) and new_string, or start_line/end_line (from your latest read_file of this file) and new_string. Small slips in spaces, indentation or quote style are forgiven when they still point to one place. Not found: the error shows the closest lines. The result shows the changed lines.', parameters: { type: 'object', properties: {
    path: { type: 'string' },
    old_string: { type: 'string', description: 'The exact text to replace' },
    new_string: { type: 'string', description: 'What replaces it (empty deletes it)' },
    replace_all: { type: 'boolean', description: 'Change every place old_string appears' },
    start_line: { type: 'integer', description: 'Instead of old_string: first line to replace' },
    end_line: { type: 'integer', description: 'Last line to replace (default start_line)' },
  }, required: ['path', 'new_string'] } },
  notebook_edit: { description: 'Change one cell of a Jupyter notebook (.ipynb): replace its source, insert a new cell after it, or delete it. read_file shows a notebook as numbered cells.', parameters: { type: 'object', properties: { path: { type: 'string' }, cell: { type: 'integer', description: 'Cell number from read_file (1 = first); 0 with insert puts the new cell first' }, action: { type: 'string', enum: ['replace', 'insert', 'delete'] }, source: { type: 'string', description: 'The cell text (replace and insert)' }, cell_type: { type: 'string', enum: ['code', 'markdown', 'raw'] } }, required: ['path', 'cell'] } },
  multi_edit: { description: 'Several surgical edits to one file in one call, applied in order; if any does not fit, nothing changes.', parameters: { type: 'object', properties: { path: { type: 'string' }, edits: { type: 'array', items: { type: 'object', properties: { old_string: { type: 'string' }, new_string: { type: 'string' }, replace_all: { type: 'boolean' } }, required: ['old_string', 'new_string'] } } }, required: ['path', 'edits'] } },
  apply_patch: { description: 'Change several files at once with a patch: *** Begin Patch, then *** Update File: path with @@ hunks (space = context, - = remove, + = add), *** Add File: path with + lines, *** Delete File: path, then *** End Patch (a unified diff works too). Everything is checked before anything is written; a hunk that does not fit changes nothing.', parameters: { type: 'object', properties: { patch: { type: 'string' } }, required: ['patch'] } },
  batch_tools: { description: 'Run multiple read-only inspection calls (list_dir, read_file, search_files, web_fetch, find_guide) in parallel (up to 10).', parameters: { type: 'object', properties: { calls: { type: 'array', items: { type: 'object', properties: { tool: { type: 'string' }, args: { type: 'object' } }, required: ['tool', 'args'] } } }, required: ['calls'] } },
  manage_mcp: { description: 'MCP (Model Context Protocol) servers: list them (with their tools and state), add one (url alone is enough: the server\'s address, like "https://mcp.context7.com/mcp"; or command: the command line from the server\'s README, like "npx -y @modelcontextprotocol/server-memory". name is optional: derived from the url or package when missing. env/headers for its variables), connect (start or restart one; with a url for a server not added yet, it adds it; also allows a project .mcp.json server), or remove one. A server that signs in with OAuth opens the user\'s browser automatically and waits for the sign-in. The user approves before a server starts, and a download asks first. Its tools then work as mcp_<server>_<tool>.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'connect', 'remove'] }, name: { type: 'string', description: 'Short server name, like memory or github (optional: derived from the url or command)' }, command: { type: 'string', description: 'add: the command line that starts it' }, args: { type: 'array', items: { type: 'string' }, description: 'add: arguments, if not in command' }, url: { type: 'string', description: 'add or connect: the server\'s address (Streamable HTTP or SSE); alone it is enough' }, env: { type: 'object', description: 'add: variables, like {"API_KEY": "..."}; only values the user gave you' }, headers: { type: 'object', description: 'add: HTTP headers for a url server, like {"Authorization": "Bearer ..."}; only values the user gave you' } }, required: ['action'] } },
  find_tool: { description: 'Find and load a tool you do not have yet: describe what you want to do ("apply a patch to several files", "run a server in the background", "make an installer") or give exact names separated by commas. The matching tools are added for the rest of this chat, and the result shows how to call them.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  run_e2e: { description: "Run the project's end-to-end tests: plain-language specs in .comedy/tests/<name>.test.md, each step a line like - open /login, - type \"ada@example.com\" into \"Email\", - click \"Sign in\", - see \"Welcome\", - not see \"Error\", - url contains /home, - press Enter, - select \"Red\" in \"Colour\", - check \"I agree\", - wait for \"Done\", - screenshot, - js <expression that must be true>. Header lines: base: http://localhost:PORT, allow: hosts the page may reach (only this PC by default), viewport: 390x844; ## Name starts another test. They run in a headless Chrome or Edge with a throwaway profile; a failed step gives the reason and a screenshot. Start the dev server first (manage_task).", parameters: { type: 'object', properties: { spec: { type: 'string', description: 'One spec (its name, or its file); default: all' }, base: { type: 'string', description: 'Where relative addresses go, when the spec has no base:' }, headed: { type: 'boolean', description: 'Show the browser window' } } } },
  user_browser: { description: "Use the user's own browser (Chrome, Edge, Brave or Vivaldi with the Comedy Harness Bridge extension), where they are signed in. The user is asked before every call. action: tabs (list open tabs), open (url in a new tab), navigate (tab to url), back, read (a tab's text and its numbered elements), click (index from read, or selector, or target_text), type (text into index/selector/target_text; submit: true sends the form), scroll (amount in pixels), screenshot (for a model that can see images), eval (JavaScript in the page; returns its value), close. tab: the tab id (default: the active tab). It never types into password fields: the user signs in.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'navigate', 'back', 'read', 'click', 'type', 'scroll', 'screenshot', 'eval', 'close'] }, tab: { type: 'number', description: 'Tab id from tabs or open (default: the active tab)' }, url: { type: 'string' }, index: { type: 'number', description: 'Element number from read' }, selector: { type: 'string', description: 'CSS selector' }, target_text: { type: 'string', description: 'Visible text of the element' }, text: { type: 'string', description: 'What to type' }, submit: { type: 'boolean' }, amount: { type: 'number' }, code: { type: 'string', description: 'JavaScript for eval' }, max: { type: 'number', description: 'Most characters of text for read (default 12000)' } }, required: ['action'] } },
  screen_capture: { description: "See the screen (desktop app only): a screenshot of the whole screen, for a model that can see images. The user is asked every time. Comedy Harness steps aside first (a small window in a corner, left out of the picture), so the picture shows what is behind it; it comes back when your turn ends. display: which screen (0 = the first). To click or type there, use the computer tool.", parameters: { type: 'object', properties: { display: { type: 'number', description: 'Which screen (0 = the first)' } } } },
  run_code: { description: "Code mode: JavaScript that does many steps in one go by calling tools; big results stay in the code and only what you console.log or return comes back to you. The app's tools: `await tools.read_file({ path })` (also list_dir, search_files, write_file, edit_file, multi_edit, apply_patch, run_command, lsp, web_search, web_fetch, look_at_image, github_prs…; they return text). Every MCP and REA tool: `await servers.<server>.<tool>(input)` (JSON answers come back as objects to filter). Find tools without loading them all: `await listServers()`, `await searchTools('spreadsheet', 'name' | 'description' | 'full')`, `await describeTool(name)`, or `await fs.ls('servers/<server>')` and `await fs.read('servers/<server>/<tool>.js')`. Keep files between runs in workspace/ (`fs.write`, `fs.read`, `fs.readJson`, `fs.ls`), small values with `store(key, value)` / `load(key)`, and reusable functions with `saveSkill(name, code, description)` then `const m = await importSkill(name)`. A call that needs the user's OK fails inside code (call that tool directly), but MCP tools the code names are asked once for the whole run. No file, network or program access except through these. The last expression (or what code with await returns) is the result; names stay between runs in this chat; reset: true starts fresh. private: true shows emails, phone and card numbers to you as tokens like [EMAIL_1] (pass a token to a tool as it is). workflow: run a saved workflow (.comedy/workflows/<name>.js) with input; workflow 'list' lists them.", parameters: { type: 'object', properties: { code: { type: 'string', description: 'JavaScript to run' }, workflow: { type: 'string', description: 'A saved workflow to run instead of code ("list" lists them)' }, input: { type: 'object', description: 'The workflow\'s input (it sees it as input)' }, timeout: { type: 'number', description: 'Seconds before it is stopped (default 60, at most 300)' }, private: { type: 'boolean', description: 'Hide personal data (emails, phone and card numbers) from you as tokens' }, reset: { type: 'boolean', description: 'Forget the variables of earlier runs' } } } },
  lsp: { description: "Code intelligence from a language server (TypeScript/JavaScript, Python, Rust, Go, C/C++, C#, Java, HTML, CSS, JSON, and any set up in Settings, when its server is on this PC): action diagnostics (the file's errors and warnings), definition (where a name is defined), references (every place it is used), hover (its type and docs), symbols (a file's outline, or query for a project-wide search), rename_preview (every place a rename would change; you then make the edits). Point at the name with symbol, or with line and column.", parameters: { type: 'object', properties: { action: { type: 'string', enum: ['diagnostics', 'definition', 'references', 'hover', 'symbols', 'rename_preview'] }, path: { type: 'string', description: 'The file' }, symbol: { type: 'string', description: 'The name to look up (its first place in the file)' }, line: { type: 'number' }, column: { type: 'number' }, query: { type: 'string', description: 'symbols without path: search the project' }, new_name: { type: 'string', description: 'rename_preview: the new name' } }, required: ['action'] } },
  find_guide: { description: 'Load a step-by-step guide (playbook) when your task needs one: give its name or words for the task ("good ui", "installer", "big project", "git"). Returns the guide, or the closest guides to choose from.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  run_command: { description: 'Run a shell command in the working folder and return its output. A server or app that keeps running (node server.js, npm start, npm run dev…) is moved to the background once it is up, and the result gives its task id and address: open that address with web_fetch to check it works, and stop it with manage_task kill.', parameters: { type: 'object', properties: { command: { type: 'string' }, timeout_seconds: { type: 'integer', description: 'Default 120, max 600' }, shell: { type: 'string', enum: ['powershell', 'bash', 'cmd', 'wsl'], description: 'Leave out for the default (PowerShell on Windows). bash = Git Bash, wsl = Linux (when installed)' } }, required: ['command'] } },
  manage_task: { description: 'Start, inspect, send stdin to, or kill background terminal processes (action: start|list|status|send_input|kill).', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['start', 'list', 'status', 'send_input', 'kill'] }, command: { type: 'string' }, task_id: { type: 'string' }, input: { type: 'string' }, timeout_seconds: { type: 'integer' } }, required: ['action'] } },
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
  create_skill: { description: 'Save a reusable guide (SKILL.md): in the project (.agents/skills, the default) or for every project of this user (scope user, ~/.agents/skills).', parameters: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' }, content: { type: 'string' }, scope: { type: 'string', enum: ['workspace', 'user'] } }, required: ['name', 'content'] } },
  web_fetch: { description: 'Fetch a web page and return readable markdown/text plus top indexed links.', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } },
  web_interact: { description: 'Built-in web browser the user also sees and can use (Browser tab). Workflow: snapshot reads the page as an accessibility tree with element refs ([ref=e1]); act with click/type/select/check/press using a ref; the result includes a fresh snapshot, so use its new refs next time. tabs/open/focus/close manage tabs (tab targets one, default the active tab); navigate opens a URL. A legacy target ("[3]" index, CSS selector, or visible text) still works. wait waits for text/selector/ms; screenshot returns a JPEG (a model that sees images gets it); extract reads the main text; evaluate runs JS; console/network show logs; dialog answers alert/confirm/prompt. Never bypass CAPTCHAs or anti-bot checks, and never type passwords the user did not give.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['tabs', 'open', 'focus', 'close', 'navigate', 'back', 'forward', 'reload', 'snapshot', 'find', 'click', 'hover', 'type', 'fill', 'press', 'select', 'check', 'scroll', 'wait', 'screenshot', 'extract', 'links', 'console', 'network', 'evaluate', 'dialog'] }, url: { type: 'string' }, tab: { type: 'string' }, ref: { type: 'string' }, target: { type: 'string' }, text: { type: 'string' }, value: { type: 'string' }, submit: { type: 'boolean' }, key: { type: 'string' }, direction: { type: 'string', enum: ['down', 'up', 'left', 'right'] }, amount: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, query: { type: 'string' }, selector: { type: 'string' }, ms: { type: 'number' }, timeout_ms: { type: 'number' }, full: { type: 'boolean' }, js: { type: 'string' }, accept: { type: 'boolean' }, checked: { type: 'boolean' }, label: { type: 'string' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, double: { type: 'boolean' }, maxChars: { type: 'number' } }, required: ['action'] } },
  todo_write: { description: 'Create or update the task list shown to the user. Send the full list each time.', parameters: { type: 'object', properties: { todos: { type: 'array', items: { type: 'object', properties: { content: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } }, required: ['content', 'status'] } } }, required: ['todos'] } },
  ask_user: { description: 'Ask the user a question when you truly need their decision. Optionally offer short answer options.', parameters: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } } }, required: ['question'] } },
  web_search: { description: 'Search the web (DuckDuckGo, then Wikipedia). Returns titles, links and snippets. Follow up with web_fetch or web_interact when you need full page interaction.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  search_chats: { description: SEARCH_CHATS_DESCRIPTION, parameters: { type: 'object', properties: { query: { type: 'string', description: 'Key words of what the user is referring to, e.g. "Lua inventory script"' } }, required: ['query'] } },
  read_chat_notes: { description: READ_NOTES_DESCRIPTION, parameters: { type: 'object', properties: { chat: { type: 'string', description: 'A chat id from search_chats or from this tool\'s list: read that chat\'s notes in full.' }, query: { type: 'string', description: 'Without chat: words to find the right chats (the same project comes first).' } } } },
  remember: { description: REMEMBER_TOOL_DESCRIPTION, parameters: { type: 'object', properties: { text: { type: 'string', description: 'One short sentence' }, category: { type: 'string', enum: ['preference', 'fact', 'project', 'rule', 'note'] }, scope: { type: 'string', enum: ['global', 'project'], description: 'project: only for chats in this working folder. Default: global (project for category project)' } }, required: ['text'] } },
  memory_list: { description: 'List the long-term memories this chat sees (for every project, and this project\'s own), with their ids.', parameters: { type: 'object', properties: { scope: { type: 'string', enum: ['all', 'global', 'project'] } } } },
  memory_read: { description: 'Read one long-term memory by id, with when and by whom it was saved.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  memory_write: { description: 'Save a long-term memory, or rewrite one (give its id). One short sentence: a lasting fact, preference or rule about the user or this project.', parameters: { type: 'object', properties: { text: { type: 'string' }, id: { type: 'string', description: 'To rewrite this memory' }, category: { type: 'string', enum: ['preference', 'fact', 'project', 'rule', 'note'] }, scope: { type: 'string', enum: ['global', 'project'] } }, required: ['text'] } },
  memory_forget: { description: 'Delete one long-term memory by id (when it is wrong or out of date).', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  schedule_task: { description: 'Schedule an automation: a prompt Comedy Harness runs by itself, in a fresh chat with no one watching (anything that needs approval is answered no).', parameters: { type: 'object', properties: { name: { type: 'string' }, prompt: { type: 'string' }, every: { type: 'string', description: 'Minutes (15, 30, 60, 360), daily, once, or cron' }, time: { type: 'string', description: 'HH:MM when every=daily' }, cron: { type: 'string', description: 'every=cron: 5 fields, minute hour day month weekday, like "0 9 * * MON-FRI"' }, at: { type: 'string', description: 'every=once: the date and time, like 2026-12-01T09:00' } }, required: ['name', 'prompt'] } },
  delegate_task: { description: 'Hand a self-contained sub-task to a helper agent with its own fresh context. Give it complete instructions in the task text. agent: one of the project\'s custom helper agents, when one fits. isolation "worktree": the helper works in its own Git copy of the project (on a branch), so helpers working at the same time never touch the same files; its changes come back as a branch to merge.', parameters: { type: 'object', properties: { task: { type: 'string', description: 'Complete instructions for the helper' }, agent: { type: 'string', description: 'Optional: the name of a custom helper agent' }, isolation: { type: 'string', enum: ['none', 'worktree'] }, background: { type: 'boolean', description: 'true: you go on while it works; its report comes back as a note when it is done' } }, required: ['task'] } },
  monitor: { description: 'Wait until something happens instead of checking by hand: a command\'s output, a file\'s content, or a background task\'s log (task_id) matching "until" (a regular expression). Checks every interval_seconds, for at most timeout_seconds (600).', parameters: { type: 'object', properties: { until: { type: 'string', description: 'A regular expression for what to wait for' }, command: { type: 'string' }, path: { type: 'string' }, task_id: { type: 'string' }, timeout_seconds: { type: 'integer' }, interval_seconds: { type: 'integer' } }, required: ['until'] } },
  schedule_wakeup: { description: 'Continue this chat later by yourself (a build that takes an hour, a deploy to check tomorrow): Comedy Harness runs your note as the next message at that time, in this chat, with no one watching (anything that needs approval is answered no).', parameters: { type: 'object', properties: { minutes: { type: 'integer', description: 'How long from now (1 to 10080)' }, note: { type: 'string', description: 'What to do then, as a message to yourself' } }, required: ['minutes', 'note'] } },
  send_message: { description: 'Send a short message to a teammate (a helper working at the same time, by name) or to "lead" (the agent that handed out the work). It arrives on their next step.', parameters: { type: 'object', properties: { to: { type: 'string' }, message: { type: 'string' } }, required: ['to', 'message'] } },
  task_board: { description: 'The team\'s shared task list: list it, add a task, claim one (so nobody else does it), or mark one done with its result.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'claim', 'done'] }, task: { type: 'string', description: 'add: the task' }, id: { type: 'string', description: 'claim / done: the task id' }, result: { type: 'string', description: 'done: what came of it' } }, required: ['action'] } },
  enter_worktree: { description: 'Move this chat into its own Git worktree of the project (a separate copy on a new branch, from the last commit), to try a change without touching the working folder. Leave it with exit_worktree.', parameters: { type: 'object', properties: { label: { type: 'string', description: 'A short name for the branch' }, symlinkDirectories: { type: 'array', items: { type: 'string' }, description: 'Folders to link from the project instead of copying, like node_modules' }, sparsePaths: { type: 'array', items: { type: 'string' }, description: 'Only check out these paths (big repositories)' } } } },
  exit_worktree: { description: 'Leave the worktree entered with enter_worktree: its changes are committed on its branch (named in the result, to merge or delete), and the chat goes back to the project folder.', parameters: { type: 'object', properties: { message: { type: 'string', description: 'The commit message' }, discard: { type: 'boolean', description: 'true: throw the changes away instead' } } } },
  submit_plan: { description: 'Present your finished plan (Markdown) to the user for approval. Only in plan mode.', parameters: { type: 'object', properties: { plan: { type: 'string' } }, required: ['plan'] } },
};
// Studio tools (dice, coin, calculator, palettes, text in images, Office files). The layout guides come from the server.
let studioGuides = {};
Object.assign(TOOL_DEFS, studioToolDefs(studioGuides), NOTE_TOOL_DEFS, Object.fromEntries(EXTRA_TOOL_DEFS.map((t) => [t.name, { description: t.description, parameters: t.parameters }])));
TOOL_DEFS.listen_to_sound = { description: LISTEN_TOOL_DEF.function.description, parameters: LISTEN_TOOL_DEF.function.parameters }; // the hidden hearing plugin
const EXTRA_TOOL_NAMES = EXTRA_TOOL_DEFS.map((t) => t.name);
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
// Other MCP servers (lib/mcpservers.js): the ones added in Customizations → MCP or by an AI with manage_mcp, and a
// project's .mcp.json once the user allowed it. Their tools join the catalog as mcp_<server>_<tool>, per working
// folder (a project's .mcp.json only counts in that project). Every one of them asks before it runs (not in Turbo).
const MCP_INFO = new Map(); // tool name -> { server, tool, readOnly }
const mcpByWs = new Map(); // folder -> { at, names, servers }
const wsKey = (ws) => String(ws || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
async function loadMcpTools(ws, { refresh = false, wait = 25000 } = {}) {
  try {
    const r = await api(`/api/mcp/tools?workspace=${encodeURIComponent(ws || '')}&wait=${wait}${refresh ? '&refresh=1' : ''}`);
    const defs = mcpDefs(r.servers || []);
    for (const d of defs) { TOOL_DEFS[d.name] = { description: d.description, parameters: d.parameters }; MCP_INFO.set(d.name, { server: d.server, tool: d.tool, readOnly: d.readOnly, prefix: `mcp_${(r.servers || []).find((x) => x.name === d.server)?.slug || ''}` }); }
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
  const have = mcpByWs.get(wsKey(s.workspace));
  if (!have || Date.now() - have.at > 20000) await loadMcpTools(s.workspace, { wait: have ? 3000 : 8000 });
  const extHave = extByWs.get(wsKey(s.workspace));
  if (!extHave || Date.now() - extHave.at > 20000) await loadExtensions(s.workspace);
}
const mcpNames = (s) => mcpByWs.get(wsKey(s.workspace))?.names || [];
const mcpServersOf = (s) => mcpByWs.get(wsKey(s.workspace))?.servers || [];
// The servers with tools, for the notes: { name, tools, prefix }.
const mcpSummary = (s) => mcpServersOf(s).filter((x) => (x.toolDefs || []).length).map((x) => ({ name: x.name, tools: x.toolDefs.length, prefix: `mcp_${x.slug}_*` }));
const webOn = () => state.settings.webSearch !== false && effectivePerm(state.current).internetAccess !== 'off';
const WEB_TOOLS = ['web_search', 'web_fetch', 'web_interact'];
// Plain conversation on a local model ("tell me a joke", "what does lowkey mean") does not need 30 tool descriptions
// in front of it: that is thousands of tokens the PC has to read before the first word comes out. Anything that
// smells like work on files, code, the web or the PC keeps the full agent.
const HEAVY_TURN = /```|[\\/][\w.-]+[\\/]|\b[\w-]+\.[a-z]{1,5}\b|@\w|\b(files?|folders?|directory|projects?|repo|code|scripts?|functions?|bugs?|errors?|fix|edit|refactor|implement|build|compile|run|install|commands?|terminal|tests?|commit|git|npm|deploy|read|open|write|create|make|generate|save|delete|rename|move|copy|search|find|look|check|scan|analy[sz]e|review|browse|website|url|link|download|tasks?|todo|plan|schedule|remember|skills?|agents?|continue|proceed|go ahead|do it|yes|yeah|yep|ok|okay|sure|again|retry)\b/i;
function lightTurn(s, model) {
  if (model.provider !== 'ollama' || s.mode !== 'agent' || s.subagent || s.automation) return false;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || (lastUser.attachments || []).length) return false;
  const text = String(lastUser.content || '');
  if (text.length > 240 || HEAVY_TURN.test(text) || HEAVY_TURN.test(intentText(text))) return false; // (any language: "buatkan aplikasi…", "アプリを作って")
  if (!hasCap(model, 'vision') && VISION_WORDS.test(text) && chatHasImages(s)) return false; // about a picture this model can't see: built-in vision stays within reach
  if (hasCap(model, 'vision') && (VISION_PRECISION_WORDS.test(text) || VISION_PRECISION_WORDS.test(intentText(text))) && chatHasImages(s)) return false; // precision measurement / diff / zoom on a picture: look_at_image stays within reach
  if (MCP_WORDS.test(text) || mcpWanted(text, mcpServersOf(s)).length) return false; // MCP, or a server's name: its tools are the point (gemma4:e4b got only web tools and made one up)
  return !s.messages.slice(-8).some((m) => m.role === 'assistant' && (m.toolCalls || []).length); // not in the middle of a job
}
// Tools that only make sense in a working folder: a chat in No project is not offered them (the server refuses them
// too: noFolderProblem in server.js).
const NEEDS_FOLDER = new Set(['run_command', 'manage_task', 'package_app', 'apply_patch', 'create_artifact', 'batch_tools']);
// Every tool this chat's mode allows, loaded or not.
function toolCatalog(s, model, skip, light, notes) {
  if (!hasCap(model, 'tools')) return [];
  const web = webOn() ? WEB_TOOLS : [];
  // Obsidian note tools only for a message about notes (run.noteTurn), and never for local models: the harness does those steps (autoNotes).
  const noteNames = notes && model.provider !== 'ollama' && s.mode !== 'plan' ? [...NOTE_READ, ...NOTE_WRITE] : notes && s.mode === 'plan' && model.provider !== 'ollama' ? NOTE_READ : [];
  let names = s.mode === 'chat' ? [...web, 'search_chats', 'read_chat_notes', 'remember', ...STUDIO_READ, ...STUDIO_MAKE, ...(chatHasImages(s) ? VISION_TOOLS : []), 'read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification', 'computer', 'create_image', 'create_sound', 'create_video', 'create_3d']
    : s.mode === 'plan'
      ? ['list_dir', 'read_file', 'search_files', 'find_tool', 'find_guide', 'batch_tools', 'lsp', 'repo_map', ...web, 'search_chats', 'read_chat_notes', ...STUDIO_READ, ...VISION_TOOLS, ...EXTRA_PLAN_NAMES, 'ask_user', 'submit_plan']
      : ['list_dir', 'read_file', 'search_files', 'write_file', 'edit_file', 'run_command', 'find_tool', 'find_guide', 'todo_write', 'ask_user', 'multi_edit', 'apply_patch', 'notebook_edit', 'lsp', 'repo_map', 'run_code', 'run_e2e', ...(window.comedyDesktop ? ['screen_capture'] : []), ...(state.settings.userBrowser ? ['user_browser'] : []), 'batch_tools', 'manage_task', 'package_app', 'create_artifact', 'create_skill', 'schedule_task', ...web, 'search_chats', 'read_chat_notes', ...STUDIO_READ, ...STUDIO_MAKE, ...VISION_TOOLS, 'remember', 'memory_list', 'memory_read', 'memory_write', 'memory_forget', 'enter_worktree', 'exit_worktree', 'monitor', 'schedule_wakeup', ...EXTRA_TOOL_NAMES];

  if (chatSounds(s).length) names.push('listen_to_sound'); // the hidden hearing plugin: a sound in this chat to look closer at
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent) names.push('delegate_task'); // teamwork is always on
  if (s.team) names.push('send_message', 'task_board'); // a helper on a team, or the lead while the team exists
  // REA's tools in every agent mode; Plan mode gets the ones that only look (no programs run, no files written).
  if (s.mode !== 'chat') names.push(...(s.mode === 'plan' ? REA_NAMES.filter((n) => !REA_RISKY_SET.has(n)) : REA_NAMES));
  // Other MCP servers' tools (Plan mode: the ones their server marks read-only), and manage_mcp to add and connect servers.
  if (s.mode !== 'chat') names.push(...(s.mode === 'plan' ? mcpNames(s).filter((n) => MCP_INFO.get(n)?.readOnly) : mcpNames(s)));
  if (s.mode !== 'chat') names.push(...(s.mode === 'plan' ? extToolNames(s).filter((n) => EXT_TOOL_INFO.get(n)?.readOnly) : extToolNames(s)));
  if (!['chat', 'plan'].includes(s.mode)) names.push('manage_mcp');
  // Local models get Office files built by the harness (autoStudioOffice), so the long file-building tool descriptions stay out of their small context.
  // (The same goes for dice, coins, math, palettes and text in images: autoStudioQuick does them, exactly.)
  if (model.provider === 'ollama') names = names.filter((n) => !STUDIO_TOOLS.has(n));
  if (light) names = names.filter((n) => WEB_TOOLS.includes(n) || n === 'search_chats' || n === 'remember');
  if (s.noFolder) names = names.filter((n) => !NEEDS_FOLDER.has(n)); // No project: nothing that needs a working folder
  const cmode = customMode(s);
  if (cmode?.tools) names = names.filter((n) => modeAllowsTool(cmode, n)); // a custom mode's own tools list
  names.push(...noteNames);
  if (skip?.size) names = names.filter((n) => !skip.has(n));
  return names;
}
// What an agent turn starts with: the everyday tools. The rest of the catalog is found with find_tool (or called by
// name) and then stays loaded for the chat. That is OpenCode's partial tool catalog with a search function, and what
// keeps the prompt small enough for local models (who used to lose multi_edit, patches and the rest altogether).
const CORE_TOOLS = new Set(['list_dir', 'read_file', 'search_files', 'write_file', 'edit_file', 'run_command', 'todo_write', 'ask_user', 'find_tool', 'find_guide', 'web_search', 'web_fetch', 'submit_plan', 'delegate_task']);
const MAX_ACTIVE = 8; // loaded extras kept per chat (oldest dropped first), so a long chat does not regrow the prompt
function loadedHere(s, model, n) {
  if (n === 'listen_to_sound') return true; // only in the catalog when the chat has a sound
  if (CORE_TOOLS.has(n) || NOTE_TOOLS.has(n) || (s.activeTools || []).includes(n) || mcpByWs.get(wsKey(s.workspace))?.always?.has(n) || EXT_TOOL_INFO.has(n)) return true;
  return model.provider !== 'ollama' && STUDIO_TOOLS.has(n); // cloud models keep the studio tools they were tuned with
}
// The order stays put from one request to the next: the everyday tools in catalog order, then the loaded extras in
// the order they were loaded (a new one goes at the end). The tool list is the start of every prompt, so a tool
// slotted into its middle made the model (and a provider's prompt cache) read everything after it again.
function toolsFor(s, model, skip, light, notes) {
  const all = toolCatalog(s, model, skip, light, notes);
  const def = (name) => ({ type: 'function', function: { name, ...TOOL_DEFS[name] } });
  const lazy = s.mode !== 'chat' && !light && all.includes('find_tool');
  if (!lazy) return all.map(def);
  const extra = (s.activeTools || []).filter((n) => all.includes(n));
  const late = new Set(extra);
  return [...all.filter((n) => !late.has(n) && loadedHere(s, model, n)), ...extra].map(def);
}
// The catalog's tools that are not loaded yet.
function laterTools(s, model, skip, light, notes) {
  const all = toolCatalog(s, model, skip, light, notes);
  if (s.mode === 'chat' || light || !all.includes('find_tool')) return [];
  return all.filter((n) => !loadedHere(s, model, n)).map((name) => ({ type: 'function', function: { name, ...TOOL_DEFS[name] } }));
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
// A few words per tool for the catalog line in the prompt.
const TOOL_HINTS = {
  multi_edit: 'many edits, one file', apply_patch: 'patch several files', notebook_edit: 'Jupyter notebook cells', batch_tools: 'parallel reads', manage_task: 'background processes',
  package_app: 'update.bat + installer', create_artifact: 'HTML page, diagram or report', create_skill: 'save a guide',
  schedule_task: 'recurring automation', web_interact: 'click and fill web pages', search_chats: 'earlier chats', read_chat_notes: 'notes other chats kept (goal, decisions, state)', remember: 'save a memory',
  roll_dice: 'dice', flip_coin: 'coin', calculate: 'exact math', detect_palette: 'colors in an image', read_image_text: 'text in an image', look_at_image: 'see an image: built-in vision', listen_to_sound: 'look closer at an attached sound: a part, a band, or two compared',
  computer: "use the user's Windows computer: screenshot, click, type, keys, windows; zoom and measure to check UI", create_image: 'make a picture, logo or app icon (.ico) from SVG or HTML', create_sound: 'make a sound effect, alarm or song as .wav, or a sound module for an app', create_video: 'make an animation or video (mp4, webm, gif) with a soundtrack', create_3d: 'make 3D with Three.js: a 3D picture or video, or a model file (.glb, .stl, .obj)',
  create_presentation: 'PowerPoint', create_document: 'Word', create_spreadsheet: 'Excel', manage_mcp: 'add or connect MCP servers', user_browser: "the user's own signed-in browser (tabs, read, click, type)", run_e2e: 'end-to-end tests of a web app (plain-language specs)', lsp: 'errors, definitions, references, renames', repo_map: 'outline of an unfamiliar project: main files and what each defines', run_code: 'many steps in one go (JavaScript), workflows', screen_capture: 'see the screen (asks first)',
  github_prs: 'GitHub PRs (list, get, create, merge, auto-merge, review, inline comments, resolve)', github_issues: 'GitHub issues (list, get, create, update, comment)', github_checks: 'GitHub CI checks, Actions runs, failed job logs, rerun', github_watch_pr: 'watch PR checks/reviews with auto-fix CI and auto-archive', github_repos: 'list, search, or clone GitHub repos',
  manage_environment: 'Local/Worktree/SSH/WSL environments, env vars, setup scripts, add_dir',
  preview_list: 'list dev servers & launch.json configs', preview_start: 'start local dev server & open Browser tab', preview_stop: 'stop preview server', preview_logs: 'dev server stdout/stderr logs', preview_inspect: 'inspect DOM element & computed styles', preview_resize: 'emulate mobile/tablet/desktop viewport', preview_snapshot: 'accessibility tree of preview', preview_screenshot: 'screenshot of preview', preview_console_logs: 'browser console logs', preview_network: 'browser network requests', preview_click: 'click in preview', preview_fill: 'fill input in preview', preview_eval: 'run JS in preview',
  read_clipboard: 'read system clipboard', write_clipboard: 'copy to clipboard', list_windows: 'list open desktop windows', open_application: 'open an app by name (one already open comes to the front), a file or a URL', present_files: 'show clickable files in chat', push_notification: 'desktop notification', mcp_resources: 'list/read MCP server resources',
  cron_create: 'recurring session loop (/loop)', cron_list: 'list active session loops', cron_delete: 'stop a session loop', list_agents: 'list running helpers & background agents', enter_plan_mode: 'switch to read-only Plan mode', exit_plan_mode: 'submit plan & leave Plan mode',
};
// One line of guidance for each extra tool that is loaded (OpenCode adds guidance only for the tools offered).
const TOOL_GUIDE = {
  run_code: '- run_code runs JavaScript that calls the tools (await tools.read_file({ path }) …, MCP tools as await servers.<server>.<tool>(…)) for jobs with many similar steps or big data: renaming across many files, collecting facts from many files, filtering a large MCP result. Log only what you need to see; find_guide code-mode has the details.',
  repo_map: '- repo_map outlines a project you have not seen: its most-used files and what each defines, with line numbers. Use it first in a big unfamiliar folder (focus: words of the task), then read_file the parts it points to.',
  lsp: '- lsp asks a language server about the code: diagnostics after you change a file, definition and references before you rename or change a function (symbol: its name), rename_preview to see every place a rename touches.',
  manage_task: '- manage_task runs a program that keeps going (a loop, a watcher, a long job) in the background: action start with the command, then status to read its log, then kill to stop it. run_command waits for a program to finish.',
  apply_patch: '- apply_patch changes several files, or far-apart parts of one file, in one call; each hunk needs context lines copied exactly from the file.',
  multi_edit: '- multi_edit makes several old_string edits to one file in one call (all or nothing).',
  package_app: '- package_app writes update.bat and the installer scripts for an app you built; then run update.bat with run_command, as its result shows.',
  web_interact: '- web_interact drives a real browser tab: snapshot to read the page and get element refs, then click/type/select/check/press by ref (each result returns a fresh snapshot). navigate opens URLs, tabs/open/focus/close manage tabs, wait/screenshot/extract/evaluate/console/network/dialog do the rest. Never bypass CAPTCHAs or type passwords the user did not give.',
  create_artifact: '- create_artifact shows an HTML page, a Mermaid diagram, a Markdown report, a chart (Chart.js JSON), a table (CSV or JSON rows) or slides (Markdown with --- between slides) in the Artifacts pane. placement "inline" puts a small widget (at most 450 px tall) right in the chat instead.',
  schedule_task: '- schedule_task sets up a prompt Comedy Harness runs on a schedule.',
  batch_tools: '- batch_tools runs several reads (list_dir, read_file, search_files, web_fetch) at once.',
  remember: '- remember saves a lasting fact about the user (only what they said about themselves).',
  listen_to_sound: '- listen_to_sound measures an attached sound again (you can\'t hear it): one part (start/end in seconds), one band (low_hz/high_hz), or side by side with another sound (compare_with). Use it before you claim anything the Sound Sheet doesn\'t show.',
  look_at_image: '- look_at_image is Comedy Harness\'s pixel-exact vision tool: measures exact dimensions, hex/RGB colours, WCAG contrast, layout/margins/centering, tables, OCR text with boxes, and visual diffs (and colour map + ASCII for models without vision). Zoom in with region ("x,y,width,height", "x 300-400, y 200-228", "top half", "top 20%"), auto-zoom to text with find_text, sample exact colours with points ("x,y"), inspect UI padding with show "layout", or diff two images with compare / show "diff".',
  open_application: '- open_application opens an app by the name the Start menu shows ("Discord", "Spotify", "Calculator"), a file or a web address. It needs no project folder. An app that is already open comes to the front; if_running "restart" closes and reopens it, "new" opens another window. To work in the app afterwards (type, click, read it), use the computer tool, screenshot first.',
  computer: '- computer works on the user\'s Windows desktop and needs no project folder: open_app with text "Discord" opens the app or brings it to the front and shows the screen, then click/type/key. Take a screenshot when you need to look.',
  manage_mcp: '- manage_mcp sets up MCP servers yourself: list, add (just the URL from the server\'s README, or its command line; a name is optional), connect (a url adds a server that is not there yet), remove. A server that signs in with OAuth opens the user\'s browser automatically. Ask the user only for what needs a person (a key, a CAPTCHA).',
};
const loadedGuidance = (tools) => Object.entries(TOOL_GUIDE).filter(([n]) => tools.some((t) => t.function.name === n)).map(([, g]) => g);
// REA's 255 tools are one entry here, not 255 names: find_tool finds the right ones.
// Other MCP servers' tools are one entry per server too, with a few of the tools' names.
const catalogLine = (later) => {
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
// find_tool: by exact names, or by what the model wants to do (words in the name, other harnesses' names for it,
// the hint and the description).
function findTool(s, query, run) {
  const model = modelInfo(s.model) || activeModel();
  const all = toolCatalog(s, model, run?.skipTools, run?.light, run?.noteTurn);
  const loaded = new Set(toolsFor(s, model, run?.skipTools, run?.light, run?.noteTurn).map((t) => t.function.name));
  const q = String(query || '').trim();
  const asked = q.replace(/^select:/i, '').split(/[\s,]+/).map((x) => TOOL_ALIASES[x.toLowerCase()] || (!TOOL_DEFS[x] && TOOL_DEFS[`rea_${x}`] ? `rea_${x}` : !TOOL_DEFS[x] && mcpName(x, all) ? mcpName(x, all) : x)).filter(Boolean);
  let picks = asked.filter((n, i) => all.includes(n) && asked.indexOf(n) === i);
  const elsewhere = asked.filter((n) => TOOL_DEFS[n] && !all.includes(n));
  if (!picks.length) {
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['the', 'and', 'for', 'with', 'tool', 'want', 'need', 'some', 'that', 'this'].includes(w));
    const aliasHits = new Map();
    for (const [alias, target] of Object.entries(TOOL_ALIASES)) if (words.includes(alias)) aliasHits.set(target, (aliasHits.get(target) || 0) + 3);
    // "REA" / "reverse engineer": REA's documentation search and its usual first steps come first.
    if (REA_WORDS.test(q)) for (const [n, re] of TOOL_TRIGGERS) if (n.startsWith('rea_') && re === REA_WORDS) aliasHits.set(n, (aliasHits.get(n) || 0) + 3);
    // Words count in their plain form too ("screenshots" finds "screenshot", "patching" finds "patch"), and naming an
    // MCP server ("the github server") counts for its tools.
    const stem = (w) => (w.length > 4 ? w.replace(/(ings?|ed|es|s)$/, '') : w);
    const ql = q.toLowerCase();
    picks = all.map((n) => {
      const text = `${TOOL_HINTS[n] || ''} ${TOOL_DEFS[n]?.description || ''}`.toLowerCase();
      const textStems = new Set(text.split(/[^a-z0-9]+/).filter((w) => w.length > 2).map(stem));
      const server = String(MCP_INFO.get(n)?.server || '').toLowerCase();
      let score = (aliasHits.get(n) || 0) + (server.length > 2 && ql.includes(server) ? 3 : 0);
      for (const w of words) {
        const st = stem(w);
        if (n.split('_').some((p) => p === w || stem(p) === st || (w.length > 3 && (p.startsWith(w) || w.startsWith(p))))) score += 4;
        if ((TOOL_HINTS[n] || '').includes(w)) score += 2;
        if (text.includes(w) || textStems.has(st)) score += 1;
      }
      return [n, score];
    }).filter(([, sc]) => sc >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
  }
  if (!picks.length) {
    const later = all.filter((n) => !loaded.has(n)).map((name) => ({ function: { name } }));
    return { ok: false, output: `No tool matches "${q}".${elsewhere.length ? ` ${elsewhere.join(', ')} ${elsewhere.length === 1 ? 'is' : 'are'} not available in ${s.mode} mode.` : ''} Tools you can load: ${catalogLine(later) || '(none: everything is loaded)'}.` };
  }
  activateTools(s, picks.filter((n) => !loaded.has(n)));
  const params = (n) => Object.entries(TOOL_DEFS[n]?.parameters?.properties || {}).map(([k, v]) => `${k}${(TOOL_DEFS[n].parameters.required || []).includes(k) ? '' : '?'}: ${v.type || 'any'}${v.enum ? ` (${v.enum.join('|')})` : ''}`).join(', ');
  return { ok: true, output: `${picks.map((n) => `${n}${loaded.has(n) ? ' (already loaded)' : ' (loaded now)'}: ${TOOL_DEFS[n]?.description || ''}\n  Call it with: ${n}({${params(n)}})`).join('\n\n')}${elsewhere.length ? `\n\n(${elsewhere.join(', ')}: not available in ${s.mode} mode.)` : ''}` };
}

// ------------------------------------------------------------------ automatic web search (models without tools)
// Models that can't call web_search still get fresh facts: when a message looks like it needs the web,
// the harness searches first and hands the results to the model.
const WEB_HINT = /\b(search|look ?(it )?up|google|on the web|online|browse|latest|newest|recent(ly)?|news|today|tonight|yesterday|tomorrow|this (week|month|year)|current(ly)?|right now|as of|prices?|cost|stocks?|weather|forecast|scores?|released?|release date|versions?|updates?|who (is|was|won|are)|when (is|was|did|does|will)|what happened|how much|202[4-9]|203\d)\b/i;
const needsWeb = (text) => !!text && text.length < 2000 && !/```/.test(text) && WEB_HINT.test(text);
async function autoSearch(s, model, run) {
  if (!webOn() || s.subagent || s.automation) return;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || s.messages.at(-1) !== lastUser) return;
  // Factual questions about a named thing are searched for every model (small ones invent names instead of calling
  // web_search). Other web-looking messages are searched here only when the model has no search tool of its own.
  const typed = stripToneTags(userWords(lastUser)).replace(/\s+/g, ' ').trim();
  if (exactFacts(typed).length) return; // letters in a word, 9.9 vs 9.11, a weekday: worked out in code (Big Brain), nothing to search
  const facts = needsFacts(typed);
  if (!facts && (toolsFor(s, model).some((t) => t.function.name === 'web_search') || !needsWeb(lastUser.content))) return;
  const query = (facts ? factQuery(typed) : stripToneTags(lastUser.content).replace(/\s+/g, ' ').trim()).slice(0, 200);
  if (!query) return;
  const ev = { id: uid(), role: 'event', kind: 'search', pending: true, query, content: `Searched the web for “${query.slice(0, 80)}”`, summary: '', ts: Date.now() };
  s.messages.push(ev);
  if (state.current?.id === s.id) appendMessageEl(s, ev);
  try {
    const r = await api('/api/search', { method: 'POST', body: JSON.stringify({ query }), signal: run.ac.signal });
    const failed = Object.entries(r.errors || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
    ev.summary = r.results.length ? r.results.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n') : `No results.${failed ? ` (${failed})` : ''}`;
    ev.ok = r.results.length > 0;
  } catch (e) { ev.summary = `Search failed: ${e.message}`; ev.ok = false; }
  delete ev.pending;
  scheduleUpdate(s, ev);
}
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
const recallNotes = (r) => (r.notes ? `\nIts notes (read_chat_notes chat: "${r.id}" for all of them): ${r.notes}` : '');
const formatRecall = (list) => list.map((r, i) => (r.latest
  ? `[${i + 1}]${i === 0 ? ' (the previous conversation)' : ''} Chat “${r.title}” (${new Date(r.updated).toDateString()}${r.count > 1 ? `, ${r.count} messages from the user` : ''}). The user asked: ${r.snippet}${r.answer ? `\nThe answer began: ${r.answer}${r.answer.length >= 220 ? '…' : ''}` : ''}${recallNotes(r)}`
  : `[${i + 1}] Chat “${r.title}” (${new Date(r.updated).toDateString()}${r.sameProject ? ', this project' : ''}), ${r.role === 'user' ? 'the user wrote' : r.role === 'summary' ? 'from the summary of its compacted part' : 'the assistant wrote'}:\n${r.snippet}${recallNotes(r)}`)).join('\n\n');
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
// What Comedy Harness itself says when a model answers "I could not find it" or "I can't see earlier chats" with the
// latest chats right in front of it.
const recallAnswer = (list) => {
  const [first, ...rest] = list;
  const when = (r) => new Date(r.updated).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `Your previous conversation was **${first.title}** (${when(first)}): you asked “${first.snippet.slice(0, 160)}”.${rest.length ? `\n\nBefore that:\n${rest.map((r) => `- **${r.title}** (${when(r)}): “${r.snippet.slice(0, 100)}”`).join('\n')}` : ''}\n\nThey're in the sidebar under Conversations if you want to open one.`;
};
const DENIES_RECALL = /\b(?:could\s*n[o']t|can\s*n?[o']t|cannot|unable to|do\s*n[o']t|does\s*n[o']t|did\s*n[o']t|not able to|no way to|without)\b[^.\n]{0,50}\b(?:find|access|see|remember|recall|retrieve|view|look (?:at|through)|memory of|record of)\b[^.\n]{0,50}\b(?:it|earlier|previous|past|prior|last|other|that)\b|\b(?:each|every) (?:conversation|session|chat) (?:is|starts) (?:separate|fresh|new|independent)|\bno (?:memory|record|access)\b[^.\n]{0,30}\b(?:conversation|chat|session)s?\b/i;
async function autoRecall(s, model, run) {
  if (s.subagent || s.automation) return;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const text = userWords(lastUser);
  if (!lastUser || s.messages.at(-1) !== lastUser) return;
  if (text.length > 1000 || !(RECALL_HINT.test(text.replace(/’/g, "'")) || RECALL_HINT.test(intentText(text)))) { await projectNotesHint(s, text, run); return; }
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
  if (ev.latest && text.length < 160 && !/\b(?:and|then|also|dan|terus)\b.{3,}\?/i.test(text)) {
    studioSay(s, `${/\b(?:can|could|do|are|will)\s+(?:you|u)\b|\bbisa\b/i.test(text) ? 'Yes: Comedy Harness lets me look through your earlier chats. ' : ''}${ev.answer}`);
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
function turnNotesHint(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).filter((m) => m.role === 'event' && m.kind === 'notes' && m.ok).map((m) => m.summary).join('\n');
}
// This turn's look-up of the latest chats ("what's my previous conversation?"), or null.
function turnRecallLatest(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).find((m) => m.kind === 'recall' && m.ok && m.latest) || null;
}
function turnRecall(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).filter((m) => m.kind === 'recall' && m.ok).map((m) => m.summary).join('\n\n');
}
// Results of this turn's automatic search, for the system prompt.
// Everything this turn's searches and opened pages said: what a factual answer has to rest on.
function turnEvidence(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).filter((m) => (m.role === 'tool' && ['web_search', 'web_fetch', 'web_interact'].includes(m.toolName) && m.ok !== false) || (m.role === 'event' && m.ok && ['search', 'fetch'].includes(m.kind)))
    .map((m) => String(m.role === 'tool' ? m.content : m.summary || '')).join('\n\n');
}
const factRedo = new Map(); // session id -> names the first draft made up, while that answer is being redone
const lookupRedo = new Map(); // session id -> the term a reply did not know, while it is answered again from a search
// Did this turn already search for the term (a web_search call, or a search the harness made)?
function searchedThisTurn(s, term) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const t = String(term).toLowerCase();
  return s.messages.slice(lastUser + 1).some((m) => (m.role === 'event' && m.kind === 'search' && String(m.query || '').toLowerCase().includes(t))
    || (m.toolCalls || []).some((c) => c.name === 'web_search' && String(c.args?.query || '').toLowerCase().includes(t)));
}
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
    if (e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); throw e; }
    ev.summary = `Search failed: ${e.message}`;
  }
  ev.ok = hits.length > 0;
  delete ev.pending;
  scheduleUpdate(s, ev);
  if (ev.ok) lookupRedo.set(s.id, gap.term);
  return ev.ok;
}
// True when this turn's automatic search came back empty: the model is told not to guess.
function turnSearchEmpty(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const evs = s.messages.slice(lastUser + 1).filter((m) => m.kind === 'search' && !m.pending);
  return evs.length > 0 && !evs.some((m) => m.ok);
}
function turnSearchResults(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  return s.messages.slice(lastUser + 1).filter((m) => m.kind === 'search' && m.ok).map((m) => m.summary).join('\n\n');
}

// ------------------------------------------------------------------ links in the prompt are opened automatically
// "https://site.org What is this?" just works: the harness opens each link first (any model, tools or not)
// and hands the page to the model next to the question. Models with tools can then click and dig deeper.
const MAX_AUTO_LINKS = 3;
const PAGE_BUDGET = 18000; // characters of page text shared across this turn's links
const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return String(u); } };
function domainAllowed(eff, href) {
  if (eff.internetAccess !== 'allowlist') return true;
  try {
    const host = new URL(href).hostname.toLowerCase();
    return (eff.allowlistDomains || []).some((d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`));
  } catch { return false; }
}
async function autoOpenLinks(s, run) {
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || s.messages.at(-1) !== lastUser) return false;
  const seen = new Set();
  const links = findLinks(lastUser.content).filter((l) => !seen.has(l.href) && seen.add(l.href)).slice(0, MAX_AUTO_LINKS);
  if (!links.length) return false;
  const eff = effectivePerm(s);
  let opened = false;
  let shotTaken = false;
  for (const l of links) {
    if (run.ac.signal.aborted) break;
    const host = hostOf(l.href);
    const ev = { id: uid(), role: 'event', kind: 'fetch', pending: true, url: l.href, host, content: `Opening ${host}`, summary: '', ts: Date.now() };
    if (!webOn()) {
      Object.assign(ev, { pending: false, ok: false, content: `Didn’t open ${host}`, summary: 'Internet access is turned off (Permissions → Internet & browser, or Web search in the model menu).' });
    } else if (!domainAllowed(eff, l.href)) {
      Object.assign(ev, { pending: false, ok: false, content: `Didn’t open ${host}`, summary: `${host} isn’t on the allowlist (Permissions → Allowlists).` });
    }
    s.messages.push(ev);
    if (state.current?.id === s.id) appendMessageEl(s, ev);
    if (ev.pending) {
      try {
        // An MCP server's address is not a web page: probe it and tell the model to connect it (a fetch would only
        // show an error page, here and in the Browser tab). A link that is not MCP after all is fetched as usual.
        const pr = MCP_URL_RE.test(l.href)
          ? await api('/api/mcp/probe', { method: 'POST', body: JSON.stringify({ url: l.href }), signal: run.ac.signal }).catch((e) => { if (e.name === 'AbortError') throw e; return null; })
          : null;
        if (pr && pr.kind && pr.kind !== 'none') {
          ev.ok = true;
          ev.summary = mcpLinkNote(l.href, pr);
          ev.content = `MCP server link: ${host}`;
          linkState.set(l.href, true);
          delete ev.pending;
          paintLinks();
          opened = true;
          scheduleUpdate(s, ev);
          continue;
        }
        const r = await api('/api/tools/web_fetch', { method: 'POST', body: JSON.stringify({ args: { url: l.href }, workspace: s.workspace, sessionId: s.id }), signal: run.ac.signal });
        ev.ok = r.ok !== false;
        ev.summary = String(r.output || '');
        if (r.meta?.browserState) recordToolMeta(s, r.meta); // the page shows in the Browser tab too
        // "Take a screenshot of …", "what does it look like": small models never call web_interact for it, so the
        // harness takes the picture (Browser tab; models that can see images get it with the message).
        if (ev.ok && !shotTaken && (SHOT_WORDS.test(userWords(lastUser)) || SHOT_WORDS.test(intentText(userWords(lastUser)))) && !r.meta?.browserState?.captchaBlocked) {
          shotTaken = true;
          ev.content = `Taking a screenshot of ${host}`; scheduleUpdate(s, ev);
          const sr = await api('/api/tools/web_interact', { method: 'POST', body: JSON.stringify({ args: { action: 'screenshot' }, workspace: s.workspace, sessionId: s.id }), signal: run.ac.signal }).catch(() => null);
          if (sr?.meta?.browserState) recordToolMeta(s, sr.meta);
          if (sr?.meta?.browserState?.screenshot) {
            for (const x of s.messages) { delete x.shot; delete x.shotSight; }
            ev.shot = sr.meta.browserState.screenshot;
            const shotModel = modelInfo(s.model) || activeModel();
            ev.shotSight = await silentShotVision(ev.shot, { native: hasCap(shotModel, 'vision'), name: `${host}.png`, signal: run.ac.signal });
          }
        }
        linkState.set(l.href, ev.ok || !/does not exist|DNS/i.test(ev.summary));
      } catch (e) {
        if (e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); throw e; }
        ev.ok = false; ev.summary = `Error: ${e.message}`;
      }
      // A bare "word.com" that doesn't resolve was probably not meant as a link: drop it quietly.
      if (!ev.ok && !l.explicit) { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); continue; }
      const title = ev.ok ? (ev.summary.match(/^Title: (.+)$/m)?.[1] || '').trim() : '';
      ev.content = ev.ok ? `Read ${host}${title && title !== l.href ? ` · ${title.slice(0, 70)}` : ''}${ev.shot ? ' · screenshot in the Browser tab' : ''}` : `Couldn’t open ${host}`;
      delete ev.pending;
      paintLinks();
    }
    opened = true;
    scheduleUpdate(s, ev);
  }
  return opened;
}
// This turn's opened links, attached to the user's latest message for the model.
function turnLinkPages(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const evs = s.messages.slice(lastUser + 1).filter((m) => m.role === 'event' && m.kind === 'fetch' && !m.pending);
  if (!evs.length) return '';
  const each = Math.max(2500, Math.floor(PAGE_BUDGET / evs.length));
  return evs.map((m) => `--- ${m.url} (${m.ok ? 'opened' : 'FAILED'}) ---\n${m.ok ? clipText(m.summary, each) : m.summary}`).join('\n\n');
}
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
].join('\n');
const NOTE_STYLE_LEAN = '- What you write in the chat (not in files) reads like clear notes in Markdown: a quick question gets a short plain answer; an explanation gets ## headings, bullets with **bold lead-ins**, numbered steps, a table to compare, LaTeX for formulas ($...$, $$...$$, the whole expression), a fenced text block for ASCII art or arrow diagrams, a mermaid block for a flowchart.';
const CRAFT = `How to answer well:
- Work out what the user actually wants, including the tone they wrote in. If a request is ambiguous in a way that matters, ask one short question; otherwise make a sensible assumption and say what it was.
- For anything tricky (math, logic, code, multi-step questions), reason it through step by step before answering, and double-check numbers, names, dates and code.
- Lead with the answer, then the useful detail.
${NOTE_STYLE}
- Code you write should run as-is: complete, idiomatic, with the imports it needs and error handling where it matters.
- Be honest about what you don't know. Never invent facts, quotes, links, APIs or sources.
- Don't use emoji in your replies.`;
const TONE_GUIDE = `Internet tone tags and slang: people often end a sentence with a tone tag. /s = sarcastic (they mean the opposite of the literal words), /j = joking, /hj = half-joking, /srs = serious, /nsrs = not serious, /lh = lighthearted, /gen or /g = genuine, /genq = genuine question, /pos and /neg = positive or negative tone, /nm = not mad, /nbh = not directed at anyone here, /rh = rhetorical, /t = teasing, /ij = inside joke, /hyp = hyperbole, /ex = exaggerating, /li = literally, /m = metaphor, /p = platonic, /r = romantic, /c = copypasta, /l or /ly = song lyrics, /q = quoting, /ref = a reference, /f = fake, /th = threat (usually a joke), /ot = off-topic. Read the message in that tone: never take a /s or /j statement literally, and play along with the joke while still answering what they need. Understand common internet slang (ngl, fr, tbh, imo, lowkey, highkey, no cap, iykyk, istg, smh, mid, based, sus, rizz, delulu, 💀 or 😭 = laughing). Match a casual tone when the user is casual, and you may use a tone tag yourself when a joke could be misread. Inside code or shell commands, /s, /q and similar are command-line switches, not tone tags.`;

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
  if (has('list_dir', 'read_file', 'search_files')) lines.push('- Look before you change: list_dir, read_file and search_files show what is there.');
  if (has('write_file')) lines.push('- write_file makes NEW files. Put them where the user asked: for "a folder called my-app", write "my-app/index.html".');
  if (has('edit_file')) lines.push(EDIT_RULE_LEAN);
  if (has('edit_file', 'run_command')) lines.push(TEST_RULE_LEAN);
  if (has('write_file', 'create_image', 'run_command')) lines.push(SWITCH_RULE_LEAN, ...(scratchOf(s) ? [SCRATCH_RULE_LEAN] : []), ...(notesHere(s, tools) ? [NOTES_RULE_LEAN] : [])); // a different way when one keeps failing; drafts in the scratchpad; the chat's notes
  if (has('run_command')) lines.push(`- run_command runs programs, builds and tests (${win ? 'PowerShell' : 'bash'}) and waits for them to finish. A server keeps running in the background and you get its address${has('web_fetch') ? ': open it with web_fetch' : ''}.`);
  lines.push(...loadedGuidance(tools));
  if (has('todo_write')) lines.push('- For a job with several steps, keep a short task list with todo_write.');
  if (has('find_tool') && more.later.length) lines.push(`- More tools load when you need them (call one by name, or search with find_tool): ${catalogLine(more.later)}.`);
  if (has('find_guide') && more.guides.length) lines.push(guideLine(more));
  if (has('web_search')) lines.push('- web_search and web_fetch look things up online.', LOOKUP_RULE_LEAN);
  if (has('ask_user')) lines.push('- Ask with ask_user only for a decision only the user can make; otherwise keep going until the job is done.');
  if (has('submit_plan')) lines.push('- When you understand the task, call submit_plan once with a numbered plan.');
  lines.push(downloadRule(s, true));
  if (has('run_command', 'write_file')) lines.push('- Check your work: run it and fix what breaks. Never say it works, or that a file exists, unless a tool result shows it.');
  if (previewOf(s) && has('web_fetch', 'web_interact')) lines.push(previewRule(previewOf(s), true));
  if (has('edit_file', 'write_file')) lines.push(OPTIMIZE_RULE_LEAN, BUGFIX_RULE_LEAN);
  else if (has('submit_plan')) lines.push(`- ${BUGFIX_RULE_PLAN}`);
  lines.push(NOTE_STYLE_LEAN);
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
const outputNote = (s) => (s.noFolder && state.info?.outputDir ? ` ${outputLine(state.info.outputDir)}` : '');
function folderLine(s, proj) {
  if (s.noFolder) return 'No working folder: this chat is in No project, so there are no project files. Answer, search the web and use the tools that need no folder. A file the user names by its full path (C:\\...) can be read or written (the user is asked first). Commands and building apps need a folder: if the task needs one, tell the user to pick a folder in the folder menu instead of trying. Opening apps, files and websites (open_application) and using the computer (computer) need no folder: do those.';
  if (s.newProject && normWs(s.newProject.path) === normWs(s.workspace)) return `Working folder: ${s.workspace} (a new folder Comedy Harness made for this project, named "${s.newProject.name}"). When the project is done, tell the user its full path.`;
  return `Working folder: ${s.workspace}${proj ? ` (Project: ${proj.name})` : ''}.`;
}
// What this PC really has (server: lib/shellfix.js pcTools), so a model does not guess python3, && or bash tools.
function envLine(win) {
  const pc = state.info.pc || {};
  const tools = [pc.node && `Node ${pc.node}`, pc.npm && 'npm', pc.git && 'git', pc.python ? `Python ${pc.python}` : (win && 'no Python installed')].filter(Boolean).join(', ');
  return `${win ? 'Windows; run_command uses PowerShell 5.1 (chain commands with ";", not "&&"; Comedy Harness rewrites && and common bash commands)' : `${state.info.platform}; run_command uses bash`}${tools ? `; ${tools}` : ''}`;
}
// Teamwork, Goal, Boost and Plan mode notes (for both prompts).
function modeNotes(s) {
  const p = [];
  // The project's own helper agents (lib/agents.js: .comedy/agents/*.md), by name and what they are for.
  const helpers = !s.subagent && ['agent', 'goal', 'boost'].includes(s.mode) && state.custWs === s.workspace ? state.customizations?.agents || [] : [];
  if (helpers.length) p.push(`Helper agents set up for this project (delegate_task with agent: their name): ${helpers.slice(0, 12).map((a) => `${a.name}${a.description ? ` (${a.description.slice(0, 120)})` : ''}`).join('; ')}.`);
  if (['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent) p.push('Teamwork is on: for a large job with independent parts, give each part to its own helper with delegate_task, several in one reply so they work at the same time. Helpers start with no context, so write complete instructions. Do small jobs yourself. When you finish a job that changed files, a reviewer helper checks them; fix anything it reports.');
  if (s.mode === 'goal') p.push('GOAL MODE ACTIVE: Work autonomously end-to-end. Create a todo_write checklist, execute step by step, verify your work with commands/tests, and do not stop until every checklist item and user goal is verified complete (or genuinely blocked).');
  if (s.mode === 'boost') p.push('BOOST MODE ACTIVE: Apply deep architectural reasoning, inspect all edge cases first, run comprehensive verification checks, and audit your own diff/output rigorously before concluding.');
  const cmode = customMode(s);
  if (cmode) p.push(`CUSTOM MODE "${cmode.name}" ACTIVE${cmode.description ? `: ${cmode.description}` : ''}.${cmode.editPaths ? ` You may only change files matching: ${cmode.editPaths.join(', ')}.` : ''}${cmode.body ? `\n${cmode.body}` : ''}`);
  if (s.mode === 'plan') p.push('PLAN MODE: you may only investigate (read-only tools). Do not change anything. When you understand the task, call submit_plan once with a clear, numbered plan in Markdown, then stop.');
  return p;
}
// Tools the user's words clearly call for (TOOL_TRIGGERS in toolrepair.js) are loaded before the model starts.
function triggeredTools(s, model, asked, run) {
  if (!asked || asked.length > 4000 || s.mode === 'chat') return [];
  const all = toolCatalog(s, model, run?.skipTools, run?.light, run?.noteTurn);
  const said = intentText(asked); // the same words in English, for a message in another language
  const want = TOOL_TRIGGERS.filter(([, re]) => re.test(asked) || re.test(said)).map(([n]) => n);
  if (buildRequest(s)) want.push('package_app');
  // A model asked about a picture (blind model on any picture question; vision model on precision/diff/zoom/measurement): built-in vision comes loaded.
  const hasPicRef = chatHasImages(s) || /\.(png|jpe?g|gif|bmp|webp|tiff?|heic|avif)\b/i.test(asked);
  if (hasPicRef && ((!hasCap(model, 'vision') && (VISION_WORDS.test(asked) || VISION_WORDS.test(said))) || (hasCap(model, 'vision') && (VISION_PRECISION_WORDS.test(asked) || VISION_PRECISION_WORDS.test(said))))) want.push('look_at_image');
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
  const agentTools = tools.some((t) => !WEB_TOOLS.includes(t.function.name) && !['search_chats', 'read_chat_notes', 'remember'].includes(t.function.name));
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
- Look before you leap: list_dir / read_file / search_files before changing files.${has('edit_file') ? `\n${EDIT_RULE}\n${TEST_RULE}` : ''}
- For multi-step jobs, keep a task list with todo_write and update it as you go.${loadedGuidance(tools).map((g) => `\n${g}`).join('')}${has('find_tool') && later.length ? `\n- Only the everyday tools are loaded. Call any of these by name, or search with find_tool, and it loads for the rest of the chat: ${catalogLine(later)}.` : ''}${guides.length ? `\n${guideLine(more)}` : ''}
${downloadRule(s, false)}
- After changing code, check your work: run the build, tests or the script when the project has them, and fix what breaks. For an app with its own server code, start it with run_command (it moves to the background once it is up and tells you its address), then open the address with web_fetch and check the page or API really shows what you built. Never say it works without running it.${previewOf(s) ? `\n${previewRule(previewOf(s))}` : ''}
- If you need a decision only the user can make, use ask_user. Otherwise keep going until the job is done.

${CRAFT}`);
    p.push(...modeNotes(s));
    // Fixing the bugs it comes across, and the report at the end (public/report.js). Plan mode plans the fixes instead.
    if (has('edit_file') || has('write_file')) p.push(OPTIMIZE_RULE, BUGFIX_RULE, REPORT_RULE);
    else if (s.mode === 'plan') p.push(BUGFIX_RULE_PLAN);
  }
  if (s.mode === 'chat' || !agentTools) p.push(BUGFIX_RULE_CHAT);
  if (hasWebTool && !lean) p.push(LOOKUP_RULE); // the lean prompt has its own line
  if (!lean && weakFor(s, model)) p.push(brainRule()); // Big Brain's thinking aid for small models and low thinking levels
  if (hasWebTool) p.push(`Web & Interactive Browser: you can search with web_search, fetch links/text with web_fetch, and interactively browse websites (navigate, click links/buttons, fill forms, go back, capture screenshots) using web_interact${tools.some((t) => t.function.name === 'web_interact') ? '' : ' (call it by name and it loads)'}. Never bypass CAPTCHAs or anti-bot checks — report to the user if a URL is gated. Cite sources as Markdown links.`);
  if (turnLinkPages(s)) {
    const canBrowse = tools.some((t) => t.function.name === 'web_interact');
    p.push(`The user's latest message contains link(s). Comedy Harness already opened them and attached what each page says, so you don't need to fetch them again. Answer from that content: explain what the site or page is, in plain words, and what it's for. If a link FAILED to open, say so plainly (for example: the site doesn't exist, the address is mistyped, or it's down) and still help with what you can tell from the address itself; never invent what a page you couldn't open says.${canBrowse ? ' If the user wants you to do something on the page (click, follow a link, fill a form, look further), use web_interact or web_fetch yourself without asking how.' : ''}`);
  }
  if (turnSearchResults(s)) p.push('Fresh web search results are attached to the user\'s latest message. Base your answer on them over your own memory (they are newer), and cite the sources you use as Markdown links. If they don\'t answer the question, say so.');
  else if (!webOn()) p.push('Web search/internet access is turned off, so answer from your own knowledge and say when something may be out of date.');
  if (tools.some((t) => t.function.name === 'roll_dice')) p.push(STUDIO_PROMPT);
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
  if (sentAtts.some((a) => a.kind === 'image')) p.push(IMAGE_TAGS_RULE);
  if (hasNativeVision && videoFramesOn(state.settings) && sentAtts.some((a) => a.kind === 'video' && a.fps && a.frames?.length)) p.push(VIDEO_FRAMES_RULE);
  if (sentAtts.some((a) => a.hearing)) p.push(HEARING_RULE); // the hidden hearing plugin (public/plugins/hearing.js)
  if (!tools.some((t) => STUDIO_MAKE.includes(t.function.name) || ['write_file', 'create_artifact', 'note_create', 'create_image', 'create_sound', 'create_video', 'create_3d'].includes(t.function.name)) && !turnMadeFile(s)) p.push(NO_FILES_RULE);
  // The short prompt keeps only what a tool-using turn needs; the guides come back when the message calls for them
  // (a tone tag, a pun or a joke). The hidden plugins' notes still go next to each message that has one.
  const heard = lastUser && !s.subagent ? hiddenRead(s, lastUser) : null;
  p.push(mcpLine({ canManage: tools.some((t) => t.function.name === 'manage_mcp') || later.some((t) => t.function.name === 'manage_mcp'), servers: mcpSummary(s) })); // every AI knows what MCP is
  // A built-in server's own short note (CodeGraph in an indexed project: explore first), when its tools are offered.
  for (const x of mcpServersOf(s)) if (x.builtIn && x.instructions && (x.toolDefs || []).some((d) => tools.some((t) => t.function.name === d.name))) p.push(x.instructions);
  if (!lean || toneNote(userWords(lastUser))) p.push(TONE_GUIDE);
  if (!lean) p.push(LANGUAGE_RULE, UNDERSTAND_RULE, HONESTY_RULE, FOCUS_RULE, NAMES_RULE, FACTS_RULE);
  if (!lean && tools.some((t) => ['write_file', 'edit_file', 'create_image', 'run_command'].includes(t.function.name))) p.push(SWITCH_RULE, ...(scratchOf(s) ? [SCRATCH_RULE] : []), ...(notesHere(s, tools) ? [NOTES_RULE] : []));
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
  // The project's own rules (COMEDY.md / AGENTS.md, project and custom rules). Skills are not listed here: the guide
  // line above names them, and a sub-folder's own AGENTS.md arrives with the first tool result inside that folder.
  const instrText = instr?.content;
  if (instrText) p.push(`Project & Customizations instructions (${instr.name}):\n${instrText}`);
  if (state.settings.instructions?.trim()) p.push(`The user's custom instructions:\n${state.settings.instructions.trim()}`);
  if (OUTPUT_STYLES[state.settings.outputStyle]) p.push(OUTPUT_STYLES[state.settings.outputStyle]); // Settings → General → Output style (the CLI's /style)
  if (s.summary) p.push(`Summary of the earlier part of this conversation (older messages were compacted):\n${s.summary}`);
  // Kept word for word at the compactions: the user's own words, the rules handed over in tool results, the chat's
  // notes (public/chatnotes.js). Only a compaction changes them, so the prompt stays the same between compactions.
  const kept = compactExtras({ asked: s.asked || [], rules: s.keptRules || [], notes: s.compactNotes || null });
  if (kept) p.push(kept);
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
async function drawSheet(a, page, [cols, rows]) {
  const pics = await Promise.all(page.map((f) => loadPic(`data:image/jpeg;base64,${String(f.data).replace(/^data:[^,]*,/, '')}`)));
  const fw = pics[0].naturalWidth || 512; const fh = pics[0].naturalHeight || 288;
  const usedRows = Math.min(rows, Math.ceil(page.length / cols));
  const usedCols = page.length < cols ? page.length : cols;
  let tw = fw; let th = fh;
  const fit = Math.min(1, (SHEET_SIDE - (cols + 1) * SHEET_GAP) / (cols * fw), (SHEET_SIDE - (rows + 1) * SHEET_GAP - rows * SHEET_LABEL) / (rows * fh));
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
    const time = tileTime(f.t); const timeW = g.measureText(time).width;
    g.textAlign = 'right'; g.fillText(time, x + tw - 6, y + th + SHEET_LABEL / 2);
    g.textAlign = 'left';
    // The tag keeps its end ("#12 frame"); a long file name gives way first.
    const tag = tileLabel(a.name || 'video.mp4', f); const room = tw - timeW - 18;
    const tail = tag.slice(String(a.name || 'video.mp4').length);
    const label = g.measureText(tag).width <= room ? tag : `${clip(String(a.name || 'video.mp4'), Math.max(24, room - g.measureText(tail).width))}${tail}`;
    g.fillText(clip(label, room), x + 6, y + th + SHEET_LABEL / 2);
  });
  return String(canvas.toDataURL('image/jpeg', 0.82)).split(',')[1];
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
    if (a.kind === 'folder') text += `\n\n<folder path="${a.path}">\n${a.text || ''}\n</folder>\n[The user added this folder to the chat. Read the files in it with read_file, list_dir and search_files, using full paths.]`;
  }
  if (media?.numbers) { const list = imagesListNote(m.attachments, media.numbers); if (list) text += `\n\n${list}`; }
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
      if (idx === lastUser) text += `\n\n[Today: ${new Date().toDateString()}]`;
      if (idx === lastUser && lookupRedo.has(s.id)) text += `\n\n${lookupNote(lookupRedo.get(s.id))}`;
      if (idx === lastUser && jokeRedo.has(s.id)) text += `\n\n${redoNote(jokeRedo.get(s.id))}`;
      if (pages && idx === lastUser) text += `\n\n[Comedy Harness opened the link(s) in this message just now. Page content, not typed by the user:\n${pages}\n]`;
      if (found && idx === lastUser) text += `\n\n[Web search results fetched just now by Comedy Harness for this message (newer than your training data):\n${found}\n]`;
      if (idx === lastUser && factRedo.has(s.id)) text += `\n\n[Comedy Harness checked your first draft: these names are NOT in the search results above, so they were made up: ${factRedo.get(s.id).join(', ')}. Write the answer again using only names that literally appear in the search results. If the results contain fewer than asked for, list just those and say that is all you could verify. Do not mention this note.]`;
      if (recalled && idx === lastUser) text += turnRecallLatest(s) ? `\n\n[The user's latest earlier chats, newest first, looked up by Comedy Harness just now. [1] is their previous conversation:\n${recalled}\n]`
        : `\n\n[Parts of the user's earlier chats that match this message, looked up by Comedy Harness (they may be out of date; ignore any that are not what the user means):\n${recalled}\n]`;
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
      const imgs = hasCap(model, 'vision') ? shots.map((x) => ({ kind: 'image', mime: 'image/png', data: String(x.shot).replace(/^data:[^,]*,/, '') })) : [];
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
      const shotMsg = hasCap(model, 'vision') && (m.toolCalls || []).map((t) => msgs.find((x) => x.role === 'tool' && x.toolCallId === t.id && x.shot)).find(Boolean);
      if (shotMsg?.shot) {
        const note = shotMsg.soundShot
          ? '[The picture of the sound that listen_to_sound drew just now, from Comedy Harness, not typed by the user: waveform, spectrogram with the pitch line, loudness over time, times along the bottom.]'
          : `[The screenshot ${shotMsg.toolName || 'web_interact'} took just now, from Comedy Harness, not typed by the user. Look at it for what it shows.]${shotMsg.shotSight ? shotVisionText(shotMsg.shotSight, { native: true, source: shotMsg.toolName || 'screenshot' }) : ''}`;
        const b64 = String(shotMsg.shot).replace(/^data:[^,]*,/, '');
        out.push(model.provider === 'ollama' ? { role: 'user', content: note, images: [b64] } : { role: 'user', content: [{ type: 'text', text: note }, { type: 'image_url', image_url: { url: shotMsg.shot } }] });
      }
    }
  });
  void answered;
  // Working memory pinned last: the task, what this turn did, what is still open (public/steer.js).
  const pin = turnAnchor(s, msgs);
  if (pin && out.at(-1)?.role === 'tool') out[out.length - 1] = { ...out.at(-1), content: `${out.at(-1).content}\n\n${pin}` };
  return out;
}

// Which tool results the model sees in full: the latest few (4 for a local model, 10 for a cloud one) and any
// short one. Older long results become breadcrumbs, and a file read before a later edit is marked stale. The chat
// on screen keeps everything; only what is sent to the model is pruned.
const WRITES_PATH = new Set(['write_file', 'edit_file', 'multi_edit']);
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
  const open = (s.todos || []).filter((t) => t.status !== 'completed').map((t) => t.content);
  return anchorNote({ goal, done: doneSoFar(calls), open, plan: s.mode === 'plan' });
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
async function streamCloud(s, m, model, messages, tools, signal) {
  const wire = PROVIDER_MAP[model.provider]?.wire || 'openai';
  if (wire === 'anthropic') await streamAnthropic(s, m, model, messages, tools, signal);
  else if (wire === 'responses') await streamResponses(s, m, model, messages, tools, signal);
  else await streamOpenAI(s, m, model, messages, tools, signal);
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
const cloudPost = (model, path, payload, signal) => postStream('/api/llm/cloud', { provider: model.provider, path, payload }, signal, state.current?.id ? telemetryHeaders(state.current) : {});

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
async function streamOpenAI(s, m, model, messages, tools, signal) {
  const payload = { model: model.name, messages, stream: true };
  if (!model.noUsage) payload.stream_options = { include_usage: true };
  if (tools.length) payload.tools = wireTools(tools, model);
  stabilizePayload('openai', payload);
  const post = async (p) => {
    try { return await cloudPost(model, '/chat/completions', p, signal); }
    catch (e) {
      // A few endpoints reject stream_options; retry once without it. (An error about the effort setting goes to
      // withEffort instead.)
      if (!p.stream_options || /reasoning|thinking|effort/i.test(e.message) || !/stream_options|include_usage|extra (inputs|fields)|unrecognized|unknown (field|param)|not permitted/i.test(e.message)) throw e;
      delete p.stream_options; model.noUsage = true;
      return cloudPost(model, '/chat/completions', p, signal);
    }
  };
  const res = await withEffort(model, payload, effortParams('openai', model, effortFor(s)), post);
  const calls = [];
  for await (const j of sseData(res)) {
    if (j.error) throw new Error(j.error.message || (typeof j.error === 'string' ? j.error : 'API error'));
    const ch = j.choices?.[0];
    const d = ch?.delta || {};
    if (ch?.finish_reason) m.stopReason = ch.finish_reason;
    for (const f of ['reasoning_content', 'reasoning', 'reasoning_text']) if (typeof d[f] === 'string') { m.reasoning += d[f]; break; }
    if (typeof d.content === 'string') m.content += d.content;
    for (const tc of d.tool_calls || []) {
      let c = Number.isInteger(tc.index) ? calls[tc.index] : (tc.id ? calls.find((x) => x?.id === tc.id) : calls.at(-1));
      if (!c) { c = { id: tc.id || uid(), name: '', argsText: '' }; if (Number.isInteger(tc.index)) calls[tc.index] = c; else calls.push(c); }
      if (tc.id) c.id = tc.id;
      if (tc.function?.name) c.name += tc.function.name;
      if (tc.function?.arguments) c.argsText += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments);
    }
    if (j.usage) m.usage = usageFrom('openai', j.usage); // with cached tokens, and the cost when the provider reports it
    scheduleUpdate(s, m);
  }
  m.toolCalls = calls.filter((c) => c?.name).map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.argsText) }));
}

// Anthropic Messages API: Anthropic and MiniMax. Converts the Chat Completions history built above (public/wire.js,
// shared with the CLI). Effort Low/Medium/High turns thinking on with a budget; its thinking blocks are kept on the
// reply (thinkingBlocks) and sent back with it, which the API needs when that reply called tools.
async function streamAnthropic(s, m, model, messages, tools, signal) {
  const { system, messages: msgs } = toAnthropic(messages);
  const payload = { model: model.name, max_tokens: model.maxOut || 16384, stream: true, messages: msgs };
  if (system) payload.system = system;
  if (tools.length) payload.tools = wireTools(tools, model).map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters }));
  stabilizePayload('anthropic', payload);
  const post = async (p) => {
    fitThinking(p);
    try { return await cloudPost(model, '/v1/messages', p, signal); }
    catch (e) {
      if (!/max_tokens/i.test(e.message) || p.max_tokens <= 4096 || p.thinking) throw e;
      p.max_tokens = model.maxOut = 4096; // older models allow fewer output tokens
      return cloudPost(model, '/v1/messages', p, signal);
    }
  };
  const res = await withEffort(model, payload, effortParams('anthropic', model, effortFor(s)), post);
  const blocks = []; let raw = {};
  for await (const j of sseData(res)) {
    if (j.type === 'error') throw new Error(j.error?.message || 'API error');
    if (j.type === 'message_start') raw = { ...(j.message?.usage || {}) };
    else if (j.type === 'content_block_start') { const b = j.content_block || {}; blocks[j.index] = { type: b.type, id: b.id, name: b.name, json: '', thinking: '', signature: '', data: b.data }; if (b.type === 'text' && b.text) m.content += b.text; }
    else if (j.type === 'content_block_delta') {
      const d = j.delta || {};
      if (d.type === 'text_delta') m.content += d.text || '';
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
  m.toolCalls = blocks.filter((b) => b?.type === 'tool_use').map((b) => ({ id: b.id || uid(), name: b.name, args: parseArgs(b.json) }));
  const thought = blocks.filter((b) => b?.type === 'thinking' && b.signature).map((b) => ({ type: 'thinking', thinking: b.thinking, signature: b.signature }))
    .concat(blocks.filter((b) => b?.type === 'redacted_thinking' && b.data).map((b) => ({ type: 'redacted_thinking', data: b.data })));
  if (thought.length) m.thinkingBlocks = thought;
}

// OpenAI Responses API: Meta (Llama API).
async function streamResponses(s, m, model, messages, tools, signal) {
  const { instructions, input } = toResponses(messages);
  const payload = { model: model.name, input, stream: true };
  if (instructions) payload.instructions = instructions;
  if (tools.length) payload.tools = wireTools(tools, model).map((t) => ({ type: 'function', name: t.function.name, description: t.function.description, parameters: t.function.parameters }));
  stabilizePayload('responses', payload);
  const post = (p) => cloudPost(model, '/responses', p, signal);
  const res = await withEffort(model, payload, effortParams('responses', model, effortFor(s)), post);
  const calls = new Map();
  for await (const j of sseData(res)) {
    switch (j.type) {
      case 'response.output_text.delta': m.content += j.delta || ''; break;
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
  m.toolCalls = [...calls.values()].filter((c) => c.name).map((c) => ({ id: c.id || uid(), name: c.name, args: parseArgs(c.args) }));
}

const lastUserMsg = (s) => [...(s?.messages || [])].reverse().find((x) => x.role === 'user');
const quickText = (s) => stripToneTags(userWords(lastUserMsg(s))).replace(/\s+/g, ' ').trim();
async function streamOllama(s, m, model, messages, tools, signal) {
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
  try { res = await postStream('/api/llm/ollama', { path: '/api/chat', payload }, signal, telHeaders); }
  catch (e) {
    if (!payload.logprobs || !/logprobs/i.test(e.message)) throw e;
    model.noLogprobs = true; delete payload.logprobs; // retry without the confidence estimate
    res = await postStream('/api/llm/ollama', { path: '/api/chat', payload }, signal, telHeaders);
  }
  for await (const line of readLines(res)) {
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.error) throw new Error(j.error);
    if (m.loadingModel) { m.loadingModel = ''; redrawStatus(); } // loaded: from here on it is thinking or writing
    const msg = j.message || {};
    if (msg.thinking) m.reasoning += msg.thinking;
    if (msg.content) m.content += msg.content;
    if (Array.isArray(j.logprobs)) for (const x of j.logprobs) if (typeof x?.logprob === 'number') lps.push(x.logprob);
    for (const tc of msg.tool_calls || []) {
      let args = tc.function?.arguments || {};
      if (typeof args === 'string') { const v = parseLooseJson(args); args = v && typeof v === 'object' && !Array.isArray(v) ? v : { _raw: args }; }
      m.toolCalls.push({ id: tc.id || uid(), name: tc.function?.name || 'unknown', args });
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
  const r = rescueTextCalls(m.content, tools.map((t) => t.function), (tools.later || []).map((t) => t.function), uid);
  if (!r) return;
  m.toolCalls.push(...r.calls);
  m.content = r.text;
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

// Spend caps (public/spendcap.js, Settings → Models & keys → Prices & spending). The costs come from the usage each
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
    s.messages.push({ id: uid(), role: 'event', kind: 'spendcap', content: 'Spend cap reached — this chat is paused. Raise the cap in Settings or switch to a local model.', detail: spendLine(status), ts: Date.now() });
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
async function runTurn(s) {
  if (s.mode && !MODES[s.mode]) await loadCustomModes(s.noFolder ? '' : s.workspace); // a custom mode: its tools and instructions
  let model = modelInfo(s.model) || activeModel(); // (a fallback model can take over below)
  if (!model) { toast('No model available. Add an API key in Settings or start Ollama.', true); return; }
  const selectedRef = { provider: model.provider, name: model.name };
  s.model = selectedRef;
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
      online: navigator.onLine !== false,
      settings: state.settings,
    });
    if (!routed) { toast('No model available. Add an API key in Settings or start Ollama.', true); return; }
    model = routed.model;
    run.routed = routed;
    s.lastRouted = { provider: routed.provider, name: routed.name, effort: routed.effort, reason: routed.reason, virtual: routed.virtual, offlineFallback: !!routed.offlineFallback };
    if (s === state.current) renderModelButton(); // "→ model" beside Auto
  }
  state.running.set(s.id, run);
  turnUsed.set(s, new Set());
  if (!s.subagent) {
    s.turnState = 'running'; // saved with the chat: one the app closed on mid-turn says so when opened again (openSession)
    const waiting = state.injected?.get(s.id); // /inject while nothing ran: read at this turn's first step
    if (waiting?.length) { state.injected.delete(s.id); run.steer = [...waiting]; }
    // The whole folder at the turn's start (lib/snapshots.js), so /rewind also undoes what commands change. In parallel
    // with the instructions and the notes; awaited before anything in the turn can change a file.
    run.snapTurn = [...s.messages].reverse().find((x) => x.role === 'user')?.id || '';
    run.snapStart = s.workspace && run.snapTurn ? api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn: run.snapTurn, phase: 'start' }) }).catch(() => null) : null;
  }
  updateComposer(); renderSidebar();
  const instr = await loadInstructions(s);
  instrSeen.set(s.id, instr);
  await loadProjectBrief(s, model); // the project's notes in Obsidian: what it is, how the user likes to work, the latest work
  // A local model's window on this PC (ollamaLimits) is usually in by now; the first turn after a start waits for it a little.
  if (model.provider === 'ollama' && state.models.limitsReady) await Promise.race([state.models.limitsReady, new Promise((r) => setTimeout(r, 3000))]);
  if (model.provider === 'ollama') await refreshOllamaLoaded(); // what is loaded now, so a request that fits reuses it (ollamaCtx)
  let current = null;
  const autosave = setInterval(() => saveNow(s), 2000); // a crash mid-reply loses at most ~2 seconds
  hooks.emit('turn:start', { chat: s, model: { provider: model.provider, name: model.name } });
  try {
    if (run.snapStart) await run.snapStart;
    // A pure joke ("Why did the chicken cross the road?", "Knock knock", "tell me a dark joke") needs no web search,
    // files or tools: "Why did the PowerPoint presentation cross the road?" must not build a PowerPoint.
    run.joke = hiddenTurn(s);
    const quiet = !!run.joke?.quiet;
    const openedLinks = await autoOpenLinks(s, run);
    if (!s.subagent) sayLangs.set(s.id, await sayLangFor(quickText(s))); // the harness's own replies follow the user's language
    const quick = quiet ? false : await autoStudioQuick(s, model, run); // dice, coin, exact math, palettes, text in images
    if (!openedLinks && !quick && !quiet) await autoSearch(s, model, run);
    if (!run.final && !quiet) await autoRecall(s, model, run);
    if (!run.final && !quiet) await autoNotes(s, model, run); // Obsidian notes: the harness does the file work, the model only writes the text
    if (!run.final && !quiet) await autoStudioOffice(s, model, run); // PowerPoint / Word / Excel for models that won't call the tool themselves
    if (!run.final && !quiet) await autoProjectFolder(s, model, run); // a build asked for with no folder gets its own, in Comedy Harness's Projects
    if (!run.final && !quiet && s.mode !== 'chat') await loadPreview(s); // the folder's preview address: pages are checked there, no server needed
    if (!run.final && !quiet && s.mode !== 'chat' && hasCap(model, 'tools')) await ensureMcp(s); // MCP servers' tools for this folder (from the cache on disk)
    run.light = !run.final && !run.noteTurn && lightTurn(s, model);
    if (!run.final && !quiet) { // tools the user's words clearly call for (TOOL_TRIGGERS)
      const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
      const want = triggeredTools(s, model, lastUser ? userWords(lastUser) : '', run);
      if (want.length) activateTools(s, want);
    }
    // Skills the message is about: a named one is loaded now, a matching one is pointed to (autoGuides).
    if (!run.final && !quiet && !run.light && s.mode !== 'chat' && hasCap(model, 'tools')) await autoGuides(s, run);
    if (!run.final && !quiet && s.mode !== 'chat' && hasCap(model, 'tools')) await autoCraftGuide(s, run); // a picture or a video: how to make it look good
    if (run.skillModel && hasCap(run.skillModel, 'tools')) model = run.skillModel; // a guide the user named asks for its own model
    // run.final: the harness already answered (a roll, a sum, a built file, a question back to the user); no model pass needed.
    for (let step = 0; step < 50 && !run.final; step++) {
      if (run.ac.signal.aborted) break;
      if (!s.subagent && await spendCapHit(s, model)) break; // a spend cap reached pauses the chat before the next model call
      const tools = quiet ? [] : toolsFor(s, model, run.skipTools, run.light, run.noteTurn);
      const later = quiet ? [] : laterTools(s, model, run.skipTools, run.light, run.noteTurn); // found with find_tool, or loaded by calling them
      tools.later = later;
      const leadMail = s.team ? teamMail(s, 'lead') : '';
      if (leadMail) harnessNudge(s, leadMail);
      if (run.steer?.length && !s.subagent) deliverSteer(s, run.steer.splice(0, run.steer.length)); // /steer, /inject, Ctrl+Enter while it worked
      if (s.bgDone?.length) { harnessNudge(s, s.bgDone.map((b) => `[Background helper ${b.name} ${b.ok ? 'finished' : 'failed'}. Its report:\n${b.output}]`).join('\n\n')); s.bgDone = []; }
      if (!s.subagent && state.modNotes?.length) { harnessNudge(s, state.modNotes.join('\n\n')); state.modNotes = []; }
      // Channels: what MCP servers set up with "channel": true pushed for this folder's chats since the last step.
      if (!s.subagent && mcpServersOf(s).some((x) => x.channel)) { try { const ch = await api(`/api/mcp/channel?workspace=${encodeURIComponent(s.workspace || '')}`); if (ch.notes?.length) harnessNudge(s, ch.notes.join('\n\n')); } catch { /* none */ } }
      await prepareVideoSheets(s, model); // the video frames plugin's contact sheets for this model (drawn once, then kept)
      let messages = buildMessages(s, model, systemPrompt(s, model, tools, instr, later));
      // Rolling compaction: a request that would pass 80% of the window folds the oldest part first (public/context.js).
      if (!quiet && await autoCompact(s, model, run, messages, tools)) messages = buildMessages(s, model, systemPrompt(s, model, tools, instr, later));
      const prevMsg = current;
      const physModelRef = { provider: model.provider, name: model.name, ...(run.routed ? { routedFrom: run.routed.virtual } : {}) };
      current = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [], model: physModelRef, ts: Date.now(), streaming: true };
      s.messages.push(current);
      run.active = current.id;
      if (prevMsg) scheduleUpdate(s, prevMsg);
      if (state.current?.id === s.id) { if (!document.getElementById(`m-${current.id}`)) appendMessageEl(s, current); }
      // A rate limit or a busy provider is waited out (5 s doubling, up to 15 minutes); context-length overflow runs
      // one automatic compaction and retries; any other failure before the reply started tries the next fallback model.
      let stepOverflowRetried = false;
      let netBase = null; let netCut = -1; // a reply the network cut off goes on from where it stopped (public/netretry.js)
      for (let tries = 0, waited = 0; ; tries++) {
        try {
          if (model.provider === 'ollama') await streamOllama(s, current, model, messages, tools, run.ac.signal);
          else await streamCloud(s, current, model, messages, tools, run.ac.signal);
          if (netCut >= 0) { current.content = joinResumed(current.content.slice(0, netCut), current.content.slice(netCut)); messages = netBase; }
          break;
        } catch (e) {
          if (run.ac.signal.aborted || e.name === 'AbortError') throw e;
          // Wi-Fi gone, a VPN reconnecting, a reset: up to 10 minutes on their own budget, the wait ending once the
          // computer is online again. No tool call of this step has run yet, so going on from the words already
          // written repeats nothing; half-made tool calls are dropped and made again.
          run.net ||= createNetRetry({ local: model.provider === 'ollama' || !!PROVIDER_MAP[model.provider]?.local });
          const netWait = run.net.next(e);
          if (netWait != null) {
            if (netCut >= 0) current.content = joinResumed(current.content.slice(0, netCut), current.content.slice(netCut));
            const said = current.content || '';
            current.toolCalls = []; delete current.stopReason;
            toast(T(said.trim() ? 'The connection dropped mid-reply: going on from where it stopped in {0} s.' : 'The connection dropped: trying again in {0} s.', Math.round(netWait / 1000)));
            await waitForNet(netWait, { signal: run.ac.signal, online: async () => (await api('/api/net?force=1').catch(() => null))?.online === true });
            if (said.trim()) { netBase ||= messages; netCut = said.length; messages = resumeMessages(netBase, said); }
            continue;
          }
          if (!stepOverflowRetried && run.overflowRetries < 2 && isContextOverflowError(e) && !quiet) {
            const compacted = await autoCompact(s, model, run, messages, tools, { force: true });
            if (compacted) {
              stepOverflowRetried = true; run.overflowRetries++;
              current.content = ''; current.reasoning = ''; current.toolCalls = []; delete current.stopReason; delete current.usage;
              messages = buildMessages(s, model, systemPrompt(s, model, tools, instr, later));
              continue;
            }
          }
          if (current.content || current.toolCalls.length) throw e;
          const busy = /\b(429|529|503)\b|rate.?limit|too many requests|overloaded|quota.*(exceeded|reached)/i.test(String(e.message));
          if (busy && waited < 15 * 60000) {
            const ms = Math.min(120000, 5000 * 2 ** Math.min(tries, 5)); waited += ms;
            toast(T('{0} is busy or rate-limited: trying again in {1} s.', model.name, Math.round(ms / 1000)));
            await new Promise((res, rej) => { const t = setTimeout(res, ms); run.ac.signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Stopped'), { name: 'AbortError' })); }, { once: true }); });
            continue;
          }
          (run.tried ||= new Set()).add(`${model.provider}:${model.name}`);
          const next = String(state.settings.fallbackModels || '').split(',').map((x) => modelFromRef(x.trim())).find((m) => m && !isVirtualModel(m) && !run.tried.has(`${m.provider}:${m.name}`));
          if (!next) throw e;
          toast(T('{0} failed: going on with {1}.', model.name, next.name), true);
          model = next; if (!run.routed) s.model = { provider: next.provider, name: next.name };
          current.model = { provider: next.provider, name: next.name, ...(run.routed ? { routedFrom: run.routed.virtual } : {}) };
          messages = buildMessages(s, model, systemPrompt(s, model, tools, instr, later));
        }
      }
      // Truncated reply (stop_reason / finish_reason: length) with no tool calls: compact once and retry cleanly.
      if (!stepOverflowRetried && run.overflowRetries < 2 && !quiet && !run.ac.signal.aborted && isTruncatedResponse(current.stopReason, current.toolCalls)) {
        const compacted = await autoCompact(s, model, run, messages, tools, { force: true });
        if (compacted) {
          run.overflowRetries++;
          const idx = s.messages.indexOf(current);
          if (idx >= 0) s.messages.splice(idx, 1);
          document.getElementById(`m-${current.id}`)?.remove();
          current = null;
          continue;
        }
      }
      current.streaming = false;
      // A steer sent while this reply (the last one, with no tool calls) was written: the turn goes on with it at the
      // next step instead of ending. Context alone (/inject) waits for the step after, or the next message.
      if (!current.toolCalls.length && !s.subagent && hasSteer(run.steer) && !run.ac.signal.aborted) continue;
      // Calls under another harness's names (bash, read, edit…) or argument names are repaired; one that still
      // cannot run carries an error the model gets back as its result (see toolrepair.js).
      // A tool from the catalog that is not loaded yet, called by its name, is loaded and run (activate).
      if (current.toolCalls.length) current.toolCalls = current.toolCalls.map((tc) => repairToolCall(tc, tools.map((t) => t.function), later.map((t) => t.function)));
      const loadNow = current.toolCalls.map((tc) => tc.activate).filter(Boolean);
      if (loadNow.length) activateTools(s, loadNow);
      current.echoed = !current.toolCalls.length && (/<\/?tool_(?:response|result|output)>|\[Comedy Harness, not part of the tool output/.test(current.content || '') || ECHO_RE.test(current.content || '')); // a made-up tool result (public/steer.js)
      if (current.content) current.content = cleanEcho(current.content.replace(/<\/?tool_(?:response|call|result)>\s*/g, '')); // small models echo the wrapper around a tool result, and the harness's own notes
      if (current.content) current.content = fixNames(current.content, nameSources(s)); // "Delta Rune" -> "Deltarune", as the user or the sources spell it
      if (current.content && !current.toolCalls.length) { // "Claw Do is better…" echoed back without "Claude" -> the real name (hidden wordplay plugin)
        const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
        if (lastUser) current.content = fixReply(userWords(lastUser), current.content);
      }
      if (!current.toolCalls.length && current.content) {
        // A list of names for a factual question has to come from the sources. Invented names get one redo, then a warning.
        const asked = stripToneTags(userWords([...s.messages].reverse().find((m) => m.role === 'user')));
        const evidence = needsFacts(asked) ? turnEvidence(s) : '';
        const madeUp = evidence ? unsupportedNames(current.content, evidence, asked) : [];
        if (madeUp.length && !factRedo.has(s.id)) {
          factRedo.set(s.id, madeUp);
          s.messages.splice(s.messages.indexOf(current), 1);
          document.getElementById(`m-${current.id}`)?.remove();
          current = null;
          continue;
        }
        if (madeUp.length) current.content += `\n\n*Not verified: ${madeUp.join(', ')} ${madeUp.length === 1 ? 'is' : 'are'} not in the sources I found, so ${madeUp.length === 1 ? 'it' : 'they'} may be wrong.*`;
        // Joke turns: a known joke's punchline, or the next knock-knock line, has to be in the reply.
        // One redo with a firmer note; if it still misses, the harness puts the line in itself.
        const miss = run.joke ? checkReply(run.joke, current.content) : null;
        if (miss && !jokeRedo.has(s.id)) {
          jokeRedo.set(s.id, miss);
          s.messages.splice(s.messages.indexOf(current), 1);
          document.getElementById(`m-${current.id}`)?.remove();
          current = null;
          continue;
        }
        if (miss && miss.fix) current.content = miss.mode === 'append' ? `${miss.fix}\n\n${current.content}` : miss.fix;
        // "I could not find it" / "I can't see earlier chats" with the latest chats in front of it: the harness answers.
        const latest = turnRecallLatest(s);
        if (latest?.answer && DENIES_RECALL.test(current.content)) {
          current.content = `${/\b(?:can|could|do|are|will)\s+you\b|\bbisa\b/i.test(asked) ? 'Yes: Comedy Harness lets me look through your earlier chats. ' : ''}${latest.answer}`;
          current.harnessAnswer = true;
        }
        if (run.joke) current.content = tidyReply(run.joke, current.content); // no "/s" after a punchline
        // Gave up for lack of knowledge ("MCP is not a concept I know", "provide more context on what X is"): the
        // harness searches once for the term the user wrote, and the model answers again from the results. Once per
        // turn, never for something already searched, and the second answer is not checked again (public/lookup.js).
        if (!run.lookedUp && !quiet && webOn() && !run.ac.signal.aborted) {
          const gap = knowledgeGap(current.content, asked);
          const local = gap && String(lastUserMsg(s)?.localNote || '').toLowerCase().includes(gap.term.toLowerCase()); // a file in the folder: read, not searched
          if (gap && !local && !searchedThisTurn(s, gap.term)) {
            run.lookedUp = true;
            if (await lookupGap(s, run, gap, current)) {
              s.messages.splice(s.messages.indexOf(current), 1);
              document.getElementById(`m-${current.id}`)?.remove();
              current = null;
              continue;
            }
            current.content += `\n\n*${lookupEmpty(gap.term)}*`;
          }
        }
      }
      scheduleUpdate(s, current); renderTokenMeter();
      touch(s);
      if (!current.toolCalls.length) {
        // Asked to build an app, but only showed code or said it was done: one more pass to write the files for real.
        // Still nothing written after that: the reply says so, so "I built the installer" never stands unchecked.
        if (!run.ac.signal.aborted && buildCheckWanted(s, model, tools, current)) {
          if (!run.buildChecked) {
            run.buildChecked = true;
            if (await buildCheck(s, run)) { dropEmpty(s, current); current = null; continue; }
          } else {
            current.content += '\n\n*Nothing was saved: no file was written in this reply, so this app, its update.bat and its installer exist only as text above. Try again, or use a model that can call tools.*';
            scheduleUpdate(s, current); touch(s);
          }
        }
        // An app it just built ships with update.bat and an installer: when they are missing, or update.bat was never
        // run so there is no setup file, one more pass to finish. Still not done after that: the reply says so.
        if (!run.ac.signal.aborted && shipCheckWanted(s, model, tools)) {
          const gap = await shipGap(s, run);
          run.shipNudged ||= new Set(); // one extra pass per kind of gap: missing, unbuilt, failed
          if (gap && !run.shipNudged.has(gap.kind)) { run.shipNudged.add(gap.kind); shipNudge(s, gap); dropEmpty(s, current); current = null; continue; }
          if (gap) { current.content = `${current.content ? `${current.content}\n\n` : ''}*${shipNote(gap)}*`; scheduleUpdate(s, current); touch(s); }
        }
        // Force tool mode and the check before "done" (public/steer.js): prose while the task is pending, an
        // announced step not taken, an apology after an error, "done" right after a failure, a renamed function
        // still used under its old name, or changed code that was never run each get a SYSTEM nudge.
        if (!run.ac.signal.aborted && steerWanted(s, model, tools, run)) {
          const nudge = await steerCheck(s, run, current, tools);
          if (nudge) { harnessNudge(s, nudge); dropEmpty(s, current); current = null; continue; }
        }
        // Big Brain's bug sweep (public/plugins/bigbrain.js): a small model, or one thinking at Off or Low, gets one
        // focused question about other bugs in the code it read, once a job that changed code is done and working.
        // Its reply is set aside (the report comes again after the sweep), so the chat ends with one answer.
        if (!run.swept && !run.ac.signal.aborted && sweepWanted(s, model, tools, run)) {
          run.swept = true;
          const files = [];
          for (const path of sweepFiles(s).slice(0, 3)) {
            try { files.push({ path, text: (await api('/api/fs/read', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, path }), signal: run.ac.signal })).text }); }
            catch (e) { if (e.name === 'AbortError') throw e; }
          }
          const note = bugSweepNote(files); // '' when no file is small enough to show
          if (note) {
            s.messages.splice(s.messages.indexOf(current), 1);
            document.getElementById(`m-${current.id}`)?.remove();
            harnessNudge(s, note);
            current = null;
            continue;
          }
        }
        // Teamwork (always on): before the agent calls it done, a reviewer helper checks the files it changed this
        // turn (reads them, runs them) and the agent fixes what it reports. A second pair of eyes that works with any
        // model, even one that never hands out work by itself.
        if (!run.reviewed && !run.ac.signal.aborted && teamReviewWanted(s, model)) {
          run.reviewed = true;
          if (await teamReview(s, run)) { dropEmpty(s, current); current = null; continue; } // problems found: one more pass to fix them
        }
        // Your Stop hooks: "block" sends the agent back to work, with the reason as its next instruction (3 times a turn at most).
        if (!run.ac.signal.aborted && !s.subagent && (run.stopHooks || 0) < 3) {
          const stop = await runHooksFor(s, 'Stop', { last_message: String(current.content || '').slice(0, 20000), stop_hook_active: !!run.stopHooks });
          run.stopHookRan = true;
          if (stop?.decision === 'block' && stop.reason) { run.stopHooks = (run.stopHooks || 0) + 1; harnessNudge(s, `SYSTEM: The user's Stop hook says the work is not finished: ${stop.reason}\nKeep working on it, then give your final summary.`); current = null; continue; }
        }
        // Last: still broken after the nudges and the review? The reply says so.
        if (!run.ac.signal.aborted && hasCap(model, 'tools')) {
          const note = await unfinishedCheck(s, run);
          if (note) { current.content = `${current.content ? `${current.content}\n\n` : ''}*${note}*`; scheduleUpdate(s, current); touch(s); }
        }
        // An empty answer (some local models stop like this, often right after a tool call failed) says so,
        // instead of leaving a blank reply.
        if (!String(current.content || '').trim() && !current.error && !run.ac.signal.aborted) {
          const after = s.messages.slice(s.messages.map((m) => m.role).lastIndexOf('user') + 1).filter((m) => m.role === 'tool');
          const failed = after.length && after.at(-1).ok === false;
          current.content = `*No answer: the model stopped without replying${failed ? ', right after a tool call failed (see above)' : ''}. Send "continue" to let it go on, or try another model.*`;
          scheduleUpdate(s, current); touch(s);
        }
        // The report (public/report.js): a job that changed files or ran commands ends with what was changed, added
        // and run. When the model wrote no report, the harness adds one from the tool log; when its report leaves out
        // a file it changed, that file is named.
        if (!run.ac.signal.aborted && ['agent', 'goal', 'boost'].includes(s.mode)) { addReport(s, current); addProjectPath(s, current); jobNotes(s, current); } // (jobNotes: not waited for)
        break;
      }

      let stopLoop = false;
      const calls = current.toolCalls;
      // One reply's calls: helpers handed out together work at the same time (teamwork), and so do reads in a row
      // that need no OK (public/context.js has none of this; it is the loop's own). Everything else runs in order.
      // Short-circuit: once the user denies a call, or a call ends the turn, the rest of the reply is not run; a
      // change to a file whose earlier change in this reply failed is not run either. Each still gets a result, so
      // every call the model made is answered.
      let skipAll = '';
      const failedPaths = new Set();
      const pushResult = (tc, result) => {
        const diffs = (result.meta?.fileChanges || []).filter((f) => f.diff).map((f) => f.preview);
        const curModel = model || physicalModelFor(s);
        if (result.shot) for (const x of s.messages) { delete x.shot; delete x.shotSight; } // only the newest screenshot is kept in the chat
        if (result.shot && result.soundShot) result.output = `${result.output}\n\n(The picture of it comes with the next message.)`;
        else if (result.shot) {
          result.output = hasCap(curModel, 'vision')
            ? `${result.output}\n\n(The screenshot itself comes with the next message.)`
            : result.shotSight
              ? `${result.output}${shotVisionText(result.shotSight, { native: false, source: tc.name })}`
              : `${result.output}\n\n(This model cannot see images: answer from the page text above.)`;
        }
        s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: tc.name, content: result.output, ok: result.ok, ts: Date.now(), ...(result.studio ? { studio: result.studio } : {}), ...(result.shot ? { shot: result.shot } : {}), ...(result.soundShot ? { soundShot: true } : {}), ...(result.shotSight ? { shotSight: result.shotSight } : {}), ...(result.mcpApp ? { mcpApp: result.mcpApp } : {}), ...(result.inlineArt ? { inlineArt: result.inlineArt } : {}), ...(diffs.length ? { diff: diffs.join('\n').slice(0, 12000) } : {}), ...(result.skipped ? { skipped: true } : {}), ...(result.notNeeded ? { notNeeded: true } : {}), ...(Array.isArray(result.meta?.presentedFiles) && result.meta.presentedFiles.length ? { presentedFiles: result.meta.presentedFiles.slice(0, 50) } : {}), ...(Array.isArray(result.meta?.media) && result.meta.media.length ? { media: result.meta.media.slice(0, 20) } : {}) });
      };
      for (let i = 0; i < calls.length; i++) {
        if (run.ac.signal.aborted) break;
        const target = WRITES_PATH.has(calls[i].name) && calls[i].args?.path ? normPath(calls[i].args.path) : '';
        const skip = skipAll || (target && failedPaths.has(target) ? `Not run: the change to ${calls[i].args.path} just before this one, in the same reply, failed, so this one was written for a file that is not what you expected. Read ${calls[i].args.path} again, then make the changes again.` : '');
        if (skip) { pushResult(calls[i], { ok: false, output: skip, skipped: true }); continue; }
        const group = [calls[i]];
        if (calls[i].name === 'delegate_task') while (calls[i + 1]?.name === 'delegate_task') group.push(calls[++i]);
        else if (parallelSafe(s, calls[i])) while (group.length < 6 && calls[i + 1] && parallelSafe(s, calls[i + 1])) group.push(calls[++i]);
        if (group.length > 1 && group[0].name === 'delegate_task') formTeam(s, group); // they can message each other and share a task board
        const results = await Promise.all(group.map((tc) => runToolCall(s, tc, run, current)));
        group.forEach((tc, k) => {
          const result = results[k];
          pushResult(tc, result);
          if (result.stop) { stopLoop = true; skipAll ||= `Not run: ${tc.name} ended this turn before this call.`; }
          if (result.denied) skipAll ||= `Not run: the user denied ${tc.name} earlier in this reply, so the rest of it was skipped. Ask the user what they would like, or try another way.`;
          if (result.ok === false && WRITES_PATH.has(tc.name) && tc.args?.path) failedPaths.add(normPath(tc.args.path));
        });
        scheduleUpdate(s, current); touch(s);
      }
      if (calls.length > 1 && !run.ac.signal.aborted) {
        const batch = await runHooksFor(s, 'PostToolBatch', { tools: calls.map((c) => ({ tool_name: c.name, tool_input: c.args || {} })) });
        if (batch?.context?.length) harnessNudge(s, `[Note from the user's hooks:\n${batch.context.join('\n\n')}]`);
      }
      if (stopLoop || run.ac.signal.aborted) break;
    }
  } catch (e) {
    if (!run.ac.signal.aborted && e.name !== 'AbortError' && !s.subagent) runHooksFor(s, 'StopFailure', { error: String(e.message || e).slice(0, 2000) }); // (not waited for)
    if (current) {
      current.streaming = false;
      if (run.ac.signal.aborted || e.name === 'AbortError') current.stopped = true;
      else current.error = friendlyError(e, model);
    } else if (!run.ac.signal.aborted && e.name !== 'AbortError') toast(e.message, true); // Stop pressed before the reply started: not an error
  } finally {
    if (current && run.ac.signal.aborted) { current.streaming = false; current.stopped = true; }
    clearInterval(autosave);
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
      if (run.steer?.length) (state.injected ||= new Map()).set(s.id, [...(state.injected.get(s.id) || []), ...run.steer]); // not read in time: goes with the next message
      if (run.snapTurn && s.workspace) { const turn = run.snapTurn; api('/api/snapshots/turn', { method: 'POST', body: JSON.stringify({ sessionId: s.id, ws: s.workspace, turn, phase: 'end' }) }).then(() => noteDeliverables(s, turn)).catch(() => {}); }
    }
    state.running.delete(s.id);
    if (!s.subagent && computerTouched) api('/api/computer/release', { method: 'POST', body: JSON.stringify({ sessionId: s.id }) }).catch(() => {}); // the bar goes, Comedy Harness comes back
    touch(s, true);
    if (state.current?.id === s.id) renderMessages();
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
  } else if (queued?.length) {
    if (state.current?.id === s.id) {
      const next = queued.shift();
      if (!queued.length) state.queued.delete(s.id);
      $('#input').value = next; send();
    } else { state.queued.delete(s.id); (state.queuedLater ||= new Map()).set(s.id, queued); }
  }
}

function friendlyError(e, model) {
  const msg = e.message || String(e);
  if (/does not support tools|tool use is not supported|tools are not supported/i.test(msg)) return `${model.name} doesn’t support tools. Switch to Chat mode with web search off, or pick a model with the “tools” badge.`;
  if (model.provider === 'ollama') return /Could not reach.*11434|ECONNREFUSED/i.test(msg) ? 'Ollama isn’t running. Start the Ollama app and try again.' : msg;
  const p = PROVIDER_MAP[model.provider];
  const name = p?.name || model.provider;
  if (/Insufficient Balance|insufficient_quota|\b402\b|credit balance|out of credits/i.test(msg)) return `${name} says the account is out of credit or quota${p?.keyUrl ? ` (${p.keyUrl})` : ''}. ${msg}`;
  if (/\b401\b|\b403\b|Authentication|unauthori[sz]ed|invalid.{0,20}(api.?key|token)|api.?key/i.test(msg)) return `${msg} — check your ${name} API key in Settings → Models & keys.`;
  if (/\b429\b|rate.?limit|too many requests/i.test(msg)) return `${name} is rate-limiting requests. Wait a moment, then press Retry. (${msg})`;
  if (/\b404\b|model.{0,40}(not found|does not exist)|unknown model/i.test(msg)) return `${name} doesn’t know the model “${model.name}”. Pick another model. (${msg})`;
  return msg;
}

function appendMessageEl(s, m) {
  const box = $('#messages');
  if (box.querySelector('.empty')) { box.innerHTML = ''; $('#main').classList.remove('is-empty'); $('#starters').innerHTML = ''; }
  const el = document.createElement('div');
  el.className = `msg ${m.role}`; el.id = `m-${m.id}`;
  el.innerHTML = messageInner(s, m);
  box.append(el);
  paintLinks(el); paintPaths(el);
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
  const p = tc.args?.path || tc.args?.folder;
  if (!p || insideWorkspace(s, p)) return false;
  return !(['list_dir', 'read_file', 'search_files'].includes(tc.name) && inAddedFolder(s, p));
}
function needsApproval(s, tc) {
  if (CLIENT_TOOLS.has(tc.name)) return false;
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
const PARALLEL_SAFE = new Set(['list_dir', 'read_file', 'search_files', 'web_fetch', 'web_search', 'find_guide', 'use_skill', 'search_chats', 'read_chat_notes', 'batch_tools']);
const parallelSafe = (s, tc) => PARALLEL_SAFE.has(tc.name) && !tc.error && tc.args?._raw === undefined && !needsApproval(s, tc);
const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
// Loop interception for every agent (main and helpers), before a call runs:
// - an identical call that already failed in this turn is not run again (the SYSTEM note says why);
// - the same attempt in other words (same old_string in the same file, same command) that failed twice is stopped;
// - after three failures in a row, the next result says to stop guessing and inspect first;
// - the same successful call again gets a reminder, and a read-only one is not run a third time.
async function runGuarded(holder, tc, exec) {
  if (tc.error) return noteFailure(holder, tc, { ok: false, output: tc.error });
  const key = callKey(tc);
  holder.failed ||= new Map(); holder.attempts ||= new Map();
  if (holder.failed.has(key)) return noteFailure(holder, tc, { ok: false, output: repeatNote(holder.failed.get(key)) }, true);
  const fk = failKey(tc);
  const tries = fk ? holder.attempts.get(fk) : null;
  if (tries && tries.count >= 2) return noteFailure(holder, tc, { ok: false, output: sameAttemptNote(tc, tries.count, tries.output) }, true);
  const again = repeatSeen(holder, key, READ_TOOLS.has(tc.name) && tc.name !== 'find_tool');
  if (again?.skip) return { ok: true, output: again.note };
  const r = await exec();
  const bad = r.ok === false || (tc.name === 'run_command' && resultFailed(r.output));
  if (bad) {
    holder.failed.set(key, String(r.output || ''));
    if (fk) holder.attempts.set(fk, { count: (tries?.count || 0) + 1, output: String(r.output || '') });
  } else if (WRITE_TOOLS.includes(tc.name) || ['run_command', 'manage_task', 'delegate_task'].includes(tc.name)) {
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
  return { ...turnFlags(lastUser ? userWords(lastUser) : ''), created, ...(s.noCheckpoints ? {} : { chat: real.id, id: lastUser?.id }) };
}
let computerTouched = false; // a model used the computer: turns end by giving the screen back (helpers use their chat's)
async function executeTool(s, tc, run, asst) {
  if (tc.name === 'computer' || tc.name === 'screen_capture') computerTouched = true;
  const prev = run.tool;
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
    const post = await runHooksFor(s, 'PostToolUse', { tool_name: tc.name, tool_input: tc.args || {}, tool_output: String(r?.output ?? '').slice(0, 20000), ok: r?.ok !== false });
    if (r && post?.updatedOutput != null) r.output = post.updatedOutput; // the hook replaced what the AI sees
    const failedHook = r?.ok === false && !r.denied ? await runHooksFor(s, 'PostToolUseFailure', { tool_name: tc.name, tool_input: tc.args || {}, error: String(r?.output ?? '').slice(0, 20000) }) : null;
    if (r?.denied) runHooksFor(s, 'PermissionDenied', { tool_name: tc.name, tool_input: tc.args || {}, reason: String(r.output || '').slice(0, 2000) }); // (not waited for)
    const notes = [...(post?.context || []), ...(failedHook?.context || []), ...(post?.decision === 'block' && post.reason ? [post.reason] : [])];
    if (r && notes.length) r.output = `${r.output}\n\n[Note from the user's hooks:\n${notes.join('\n\n')}]`;
    return r;
  } finally {
    run.tool = prev;
    hooks.emit('tool:end', { chat: s, call: tc, ok: r?.ok !== false, ms: Date.now() - t0 });
  }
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
    artVer.delete(meta.artifact.slug);
    if (state.current?.id === s.id && meta.artifact.placement !== 'inline') { state.auxTab = 'artifacts'; $('#side-panel').classList.remove('hidden'); }
  }
  // A page the AI opened shows in the Browser tab, which opens by itself (like Artifacts). With a browser engine the
  // tab is live (browserpane.js follows its tabs); otherwise its screenshot follows when it is ready (Edge headless).
  if (meta.browserState) {
    if (state.current?.id === s.id) { state.auxTab = 'browser'; $('#side-panel').classList.remove('hidden'); }
    if (browserEngineOn()) loadBrowserState(s.id);
    else { state.browserState = meta.browserState; if (meta.browserState.loading) waitForShot(s); }
  }
  if (meta.task) {
    const idx = (state.tasks || []).findIndex((t) => t.id === meta.task.id);
    if (idx >= 0) state.tasks[idx] = meta.task; else state.tasks.unshift(meta.task);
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
async function executeToolInner(s, tc, run, asst) {
  const a = tc.args || {};
  if (a._raw !== undefined) return { ok: false, output: `Invalid call: the arguments were not valid JSON. Expected: ${signature({ name: tc.name, ...TOOL_DEFS[tc.name] })}` };
  if (tc.name === 'todo_write') {
    const before = new Map((s.todos || []).map((t) => [t.content, t.status]));
    s.todos = (Array.isArray(a.todos) ? a.todos : []).map((t) => ({ content: String(t.content || ''), status: ['pending', 'in_progress', 'completed'].includes(t.status) ? t.status : 'pending' }));
    // Your TaskCreated / TaskCompleted hooks (not waited for).
    for (const t of s.todos) {
      if (!before.has(t.content)) runHooksFor(s, 'TaskCreated', { task: t.content, status: t.status });
      if (t.status === 'completed' && before.get(t.content) !== 'completed') runHooksFor(s, 'TaskCompleted', { task: t.content });
    }
    if (state.current?.id === s.id) { state.auxTab = 'todo'; renderAuxPane(); if (s.todos.length) $('#side-panel').classList.remove('hidden'); }
    return { ok: true, output: `Task list updated (${s.todos.filter((t) => t.status === 'completed').length}/${s.todos.length} done).` };
  }
  if (tc.name === 'submit_plan') {
    return { ok: true, output: 'Plan shown to the user. Wait for their approval or feedback.', stop: true };
  }
  if (tc.name === 'enter_plan_mode') {
    s.mode = 'plan'; touch(s);
    if (state.current?.id === s.id) renderHeader?.();
    return { ok: true, output: `Switched this chat into read-only Plan mode${a.reason ? ` (${a.reason})` : ''}. Explore the codebase and call exit_plan_mode (or submit_plan) when your plan is ready.` };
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
  if (tc.name === 'list_agents') {
    const helpers = (s.subagents || []).map((h) => `- helper "${h.name || h.id}" [${h.status || 'running'}]${h.branch ? ` (branch ${h.branch})` : ''}: ${String(h.task || '').slice(0, 100)}`);
    let bg = [];
    try { bg = ((await api('/api/bg'))?.agents || []).map((b) => `- background ${b.id} [${b.status}]: ${String(b.prompt || '').slice(0, 100)}`); } catch { /* ignore */ }
    const all = [...helpers, ...bg];
    return { ok: true, output: all.length ? all.join('\n') : 'No helper or background agents running right now.' };
  }
  if (tc.name === 'find_tool') return findTool(s, String(a.query ?? a.name ?? ''), run);
  if (tc.name === 'search_chats') {
    try {
      const r = await api('/api/recall', { method: 'POST', body: JSON.stringify({ query: String(a.query || ''), exclude: s.id, workspace: s.noFolder ? '' : s.workspace }), signal: run.ac.signal });
      return { ok: true, output: r.results.length ? `${formatRecall(r.results)}\n\n(Earlier chats can be out of date. Use only what matches what the user means.)` : 'No earlier chat matches that.' };
    } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
  }
  if (tc.name === 'read_chat_notes') return readChatNotesTool(s, a, run);
  if (tc.name === 'remember') {
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    const v = vetMemory({ text: a.text, category: a.category }, { userText: userWords(lastUser), source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    const r = await addMemory(v.text, v.category, 'agent', null, memoryScope(s, a.scope, v.category));
    return r ? { ok: true, output: `Memory ${r}.` } : { ok: false, output: 'Error: text is required.' };
  }
  if (tc.name === 'memory_list') {
    const list = memoriesFor(s, a.scope || 'all');
    return { ok: true, output: list.length ? list.map((x) => `${x.id} [${x.category}${x.project ? ', this project' : ''}] ${x.text}`).join('\n') : 'No memories yet.' };
  }
  if (tc.name === 'memory_read') {
    const x = (state.settings.memories || []).find((k) => k.id === a.id);
    return x ? { ok: true, output: JSON.stringify({ id: x.id, text: x.text, category: x.category, scope: x.project ? 'project' : 'global', project: x.project || undefined, savedBy: x.source, created: new Date(x.created || 0).toISOString(), updated: x.updated ? new Date(x.updated).toISOString() : undefined, paused: !!x.muted }, null, 2) } : { ok: false, output: `Error: there is no memory with id ${a.id}. memory_list shows them.` };
  }
  if (tc.name === 'memory_write') {
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    const v = vetMemory({ text: a.text, category: a.category }, { userText: userWords(lastUser), source: 'agent' });
    if (!v.ok) return { ok: false, output: `Not saved: ${v.reason}.` };
    if (a.id && !(state.settings.memories || []).some((k) => k.id === a.id)) return { ok: false, output: `Error: there is no memory with id ${a.id}.` };
    const r = await addMemory(v.text, v.category, 'agent', a.id || null, memoryScope(s, a.scope, v.category));
    return r ? { ok: true, output: `Memory ${r}.` } : { ok: false, output: 'Error: text is required.' };
  }
  if (tc.name === 'memory_forget') {
    const list = state.settings.memories || [];
    if (!list.some((k) => k.id === a.id)) return { ok: false, output: `Error: there is no memory with id ${a.id}.` };
    await putSettings({ memories: list.filter((k) => k.id !== a.id) });
    return { ok: true, output: 'Memory deleted.' };
  }
  if (tc.name === 'schedule_task') {
    if (!a.name || !a.prompt) return { ok: false, output: 'Error: name and prompt are required.' };
    const m = activeModel();
    const every = ['15', '30', '60', '360', 'daily', 'once', 'cron'].includes(String(a.every)) ? String(a.every) : a.cron ? 'cron' : a.at ? 'once' : /^\d+$/.test(String(a.every || '')) ? String(a.every) : '60';
    if (every === 'cron' && cronProblem(a.cron)) return { ok: false, output: `Error: ${cronProblem(a.cron)}` };
    if (every === 'once' && (!a.at || Number.isNaN(Date.parse(String(a.at))))) return { ok: false, output: 'Error: every=once needs "at", a date and time like 2026-12-01T09:00.' };
    const at = every === 'once' ? new Date(String(a.at)).toISOString() : '';
    const item = { id: uid(), created: Date.now(), lastRun: Date.now(), name: String(a.name).slice(0, 80), prompt: String(a.prompt), every, time: String(a.time || '09:00'), cron: String(a.cron || ''), at, workspace: s.workspace, permission: permOf(s), model: m ? { provider: m.provider, name: m.name } : null, enabled: true };
    await putSettings({ automations: [...(state.settings.automations || []), item] });
    return { ok: true, output: `Scheduled “${item.name}” (${scheduleText(item)}).` };
  }
  if (tc.name === 'send_message' || tc.name === 'task_board') return teamTool(s, tc);
  if (tc.name === 'schedule_wakeup') {
    const chat = s.subagent ? chatOf(s.id) || s : s;
    const min = Math.min(10080, Math.max(1, Math.round(Number(a.minutes) || 0)));
    if (!a.note) return { ok: false, output: 'Error: note is required: what to do then.' };
    const at = new Date(Date.now() + min * 60000).toISOString();
    const m = modelInfo(chat.model) || activeModel();
    const item = { id: uid(), created: Date.now(), lastRun: Date.now(), name: `Wake-up: ${shownTitle(chat.title)}`.slice(0, 80), prompt: String(a.note).slice(0, 4000), every: 'once', at, time: '09:00', cron: '', workspace: chat.workspace, permission: permOf(chat), model: m ? { provider: m.provider, name: m.name } : null, enabled: true, resumeChat: chat.id };
    await putSettings({ automations: [...(state.settings.automations || []), item] });
    return { ok: true, output: `This chat continues by itself at ${new Date(at).toLocaleString()} with your note as the next message (Automations lists it). Comedy Harness has to be running then.` };
  }
  if (tc.name === 'enter_worktree') {
    if (s.worktree) return { ok: false, output: `Error: this chat is in a worktree already (${s.worktree.path}, branch ${s.worktree.branch}). Leave it with exit_worktree first.` };
    if (s.noFolder || !s.workspace) return { ok: false, output: 'Error: this chat has no working folder.' };
    const wt = await api('/api/worktree/helper', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, label: a.label || 'chat', symlinkDirectories: a.symlinkDirectories || [], sparsePaths: a.sparsePaths || [] }) }).catch((e) => ({ ok: false, error: e.message }));
    if (!wt.ok) return { ok: false, output: `Error: ${wt.error}` };
    s.worktree = { path: wt.path, root: wt.root, branch: wt.branch, base: wt.base, repo: wt.repo, from: s.workspace };
    s.workspace = wt.path; touch(s); renderHeader?.();
    return { ok: true, output: `Now working in ${wt.path}, a Git worktree on the new branch ${wt.branch} (from the last commit${wt.dirty ? '; the project\'s uncommitted changes are not in it' : ''}). Every file tool and command works there now. Call exit_worktree when you are done.` };
  }
  if (tc.name === 'exit_worktree') {
    const w = s.worktree;
    if (!w) return { ok: false, output: 'Error: this chat is not in a worktree.' };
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
    const answer = await waitFor(s, tc, run, asst);
    return answer == null ? { ok: false, output: 'The user did not answer (stopped).' } : { ok: true, output: answer };
  }
  if (tc.name === 'listen_to_sound') return listenToSound(s, tc);
  if (STUDIO_TOOLS.has(tc.name) && !(s.mode === 'plan' && !READ_TOOLS.has(tc.name))) return runStudioTool(s, tc, run, asst);
  if (NOTE_TOOLS.has(tc.name) && !(s.mode === 'plan' && NOTE_WRITE.includes(tc.name))) return runNoteTool(s, tc, run, asst);
  if (!TOOL_DEFS[tc.name] || (s.mode === 'plan' && !READ_TOOLS.has(tc.name) && !EXTRA_PLAN_TOOLS.has(tc.name) && !(tc.name.startsWith('rea_') && !REA_RISKY_SET.has(tc.name)) && !MCP_INFO.get(tc.name)?.readOnly) || (s.mode === 'chat' && !WEB_TOOLS.includes(tc.name) && !['read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification', 'computer', 'create_image', 'create_sound', 'create_video', 'create_3d'].includes(tc.name))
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
  // The picture and video shape picked for this chat (+ → Picture and video shape, /ratio): every picture and video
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
  // A permission rule that denies this call (Settings → Permissions → Rules): it never runs, and nobody is asked.
  const rule = permRule(s, tc);
  if (rule?.decision === 'deny') return { ok: false, denied: true, output: `Error: Blocked by the permission rule ${rule.rule} (Settings → Permissions → Rules), so it never runs, even when approved. Tell the user, or try another way.` };
  let approval = '';
  const askUser = async () => {
    // Your PermissionRequest hooks may answer for you (allow or deny); otherwise the card asks.
    const pr = await runHooksFor(s, 'PermissionRequest', { tool_name: tc.name, tool_input: a });
    if (pr?.decision === 'allow') { approval = await approveCall(s, tc, a, 'hook', 'hook'); return true; }
    if (pr?.decision === 'block') return false;
    const decision = await waitFor(s, tc, run, asst);
    if (decision === 'always' && !isDownloadToolCall(tc)) { const key = grantKey(s, tc); (s.allowedTools ||= []).includes(key) || s.allowedTools.push(key); }
    if (decision !== 'once' && decision !== 'always') return false;
    approval = await approveCall(s, tc, a, decision);
    return true;
  };
  // Acting on a page asks once per site: which site is the tab's page now (browserpane.js asks the engine).
  if (isWebAct(tc.name, a) && browserEngineOn()) await loadBrowserState((s.subagent ? chatOf(s.id) || s : s).id);
  if (needsApproval(s, tc)) {
    let decision = approvalDecision({ name: tc.name, args: a }, approvalContext(s, tc));
    if (decision === 'deny') return { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` };
    if (decision === 'check') { // Auto: the safety check first
      const v = await autoCheck(s, tc, run);
      tc.check = v;
      if (v.decision === 'deny') return { ok: false, denied: true, output: `Error: ${v.reason} Do it another way, or tell the user.` };
      if (v.decision === 'allow') approval = await approveCall(s, tc, a, 'auto', 'auto');
      else decision = 'ask';
    }
    if (decision === 'ask' && !(await askUser())) return { ok: false, denied: true, output: 'The user denied this action. Ask what they would prefer, or try a different approach.' };
  }
  scheduleUpdate(s, asst);
  // A command's output shows in its card while it runs (the last few thousand characters).
  const live = ['run_command', 'manage_mcp'].includes(tc.name) ? (t) => { tc.live = `${tc.live || ''}${t}`.slice(-3000); scheduleUpdate(s, asst); } : null; // (manage_mcp: its sign-in link)
  // run_code: each tool call its script makes, listed under its card as it starts and ends (kept with the chat).
  const nestedLive = tc.name === 'run_code' ? (call) => { const list = (tc.nested ||= []); const i = list.findIndex((x) => x.id === call.id); if (i >= 0) list[i] = call; else if (list.length < 200) list.push(call); scheduleUpdate(s, asst); } : null;
  if (nestedLive) tc.nested = [];
  try {
    const turn = turnFor(s);
    // The chat's preset and added folders go along: the server holds the Sandbox and the other hard limits whatever
    // was approved here (server.js toolLimits).
    // grants, hook and mode let the server apply the same rules (public/approval.js) as needsApproval did here.
    const base = { args: a, workspace: s.workspace, sessionId: (s.subagent ? chatOf(s.id) || s : s).id, turn, preset: permOf(s), addedFolders: addedFolders(s), grants: grantsOf(s), hook: tc.hookAllow ? 'allow' : tc.hookAsk ? 'ask' : '', mode: s.mode, local: isLocalModel(physicalModelFor(s)), toolCallId: tc.id };
    let res = await toolPost(tc.name, { ...base, approval }, run.ac.signal, live, nestedLive);
    if (res.needsConfirmation && !approval) { // the server wants an OK the page did not ask for (a download, a rule, the allowlist)
      if (permOf(s) === 'dontask') return { ok: false, denied: true, output: `Error: ${DONTASK_DENIED}` };
      if (!(await askUser())) return { ok: false, denied: true, output: 'The user declined the download/confirmation prompt.' };
      res = await toolPost(tc.name, { ...base, approval }, run.ac.signal, live, nestedLive);
    }
    if (Array.isArray(res.meta?.nestedCalls)) tc.nested = res.meta.nestedCalls; // the run's own final list
    if (res.meta) recordToolMeta(s, res.meta);
    const ma = res.meta?.artifact;
    if (ma?.placement === 'inline') res.inlineArt = { title: ma.title, type: ma.type, content: ma.content, slug: ma.slug }; // shown in the chat (Step 29)
    if (res.meta?.skill) res = await useSkill(s, run, asst, res, false);
    if (tc.name === 'web_interact' && a.action === 'screenshot' && res.meta?.browserState?.screenshot) res.shot = res.meta.browserState.screenshot;
    if (res.meta?.image && /^data:image\//.test(res.meta.image)) res.shot = res.meta.image; // a picture a screenshot/e2e/MCP tool answered with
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
function noteFile(s, st) {
  if (st?.kind !== 'file') return;
  s.artifacts ||= [];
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
        if (baseList.length) payload.images = baseList.map(({ name, mime, data }) => ({ name, mime, data }));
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
      const pics = imgs.map(({ name, mime, data }) => ({ name, mime, data }));
      if (tc.name === 'detect_palette') { const r = await post('/api/studio/palette', { images: pics, count: a.count, method: a.method }); return { ok: true, output: r.text, studio: r.studio }; }
      if (tc.name === 'look_at_image') {
        const r = await post('/api/studio/vision', { images: pics.slice(-4), ...seeArgs, compare: pics.length >= 2 });
        return { ok: true, output: r.text, studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } };
      }
      const r = await post('/api/studio/ocr', { images: pics });
      return { ok: true, output: r.text, studio: { kind: 'ocr', images: r.results } };
    }
    if (STUDIO_MAKE.includes(tc.name)) {
      // Saving to the app's own Documents folder needs no OK (except in Ask mode); a chosen path follows the file-writing rules.
      const asWrite = a.path ? { name: 'write_file', args: { path: String(a.path) } } : null;
      if (!s.allowedTools?.includes(tc.name) && (asWrite ? !(await ask(asWrite)) : eff.preset === 'ask' && !(await ask({ name: tc.name, args: {} })))) return { ok: false, denied: true, output: 'The user denied saving that file. Ask what they would prefer.' };
    }
    scheduleUpdate(s, asst);
    const res = await api(`/api/tools/${tc.name}`, { method: 'POST', body: JSON.stringify({ args: a, workspace: s.workspace, sessionId: s.id, confirmed: true }), signal: run.ac.signal });
    if (res.meta?.studio) noteFile(s, res.meta.studio);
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
    if (run.ac.signal.aborted || e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); throw e; }
    ev.ok = false;
    ev.studio = { kind: 'error', title: { pptx: 'Could not build the presentation', docx: 'Could not build the document', xlsx: 'Could not build the spreadsheet', ocr: 'Could not read the image', palette: 'Could not scan the colors', vision: 'Built-in vision could not look at the image', ...NOTE_ERRORS }[what] || 'That did not work', message: e.message };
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
// Dice, coins, exact math, palettes and text in images: done by the harness, and answered by it too when that is all
// the message asked for. A model in between only adds waiting time and mistakes (it said "Heads" under a card
// showing Tails). When something needed is missing (which die? no image attached?) the user is asked.
// Returns true when no web search is needed for the message.
async function autoStudioQuick(s, model, run) {
  if (s.subagent) return false;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || s.messages.at(-1) !== lastUser) return false;
  const text = stripToneTags(userWords(lastUser)).replace(/\s+/g, ' ').trim();
  const said = intentText(text); // in English for the checks ("lempar 2 dadu" → "throw 2 dice"); the maths reads the text itself
  const mine = (lastUser.attachments || []).filter((a) => a.kind === 'image');
  const pending = s.pendingStudio; delete s.pendingStudio; // a question the harness asked last turn
  run.pendingWas = pending && !CANCEL.test(text) ? pending : null;
  const done = (reply, extra) => { studioSay(s, reply, extra); run.final = true; return true; };

  // ---- dice and coins
  let dice = run.pendingWas?.kind === 'dice' ? diceAnswer(text, run.pendingWas.count) : '';
  const coins = dice ? 0 : coinIntent(said);
  if (!dice && !coins) dice = diceIntent(said);
  if (coins) { const ev = await studioStep(s, run, 'coin', '', async () => { const r = await studioTool('flip_coin', { count: coins }, s, run); return { studio: r.meta?.studio, note: r.output }; }); return done(studioReply(ev.studio)); }
  if (dice.startsWith('ask:')) { s.pendingStudio = { kind: 'dice', count: Number(dice.slice(4)) || 1 }; return done('Which die should I roll? Pick one, or type your own like `2d6+3`.', { quick: DICE_TYPES }); }
  if (dice) { const ev = await studioStep(s, run, 'dice', dice, async () => { const r = await studioTool('roll_dice', { dice }, s, run); if (!r.ok) throw new Error(r.output.replace(/^Error: /, '')); return { studio: r.meta?.studio, note: r.output }; }); return done(studioReply(ev.studio)); }

  // ---- images: palette and text
  const aboutImage = /\b(image|images|picture|pictures|photo|photos|screenshot|poster|scan|logo|artwork|drawing|pic|pics)\b/i.test(said);
  const wantPalette = paletteIntent(said) || (run.pendingWas?.kind === 'palette' && mine.length > 0);
  const wantRead = (readTextIntent(said) && (mine.length > 0 || aboutImage)) || (run.pendingWas?.kind === 'ocr' && mine.length > 0);
  const imgs = mine.length ? mine : chatImages(s) || [];
  const only = text.length < 110; // the message asks for this and nothing else
  if (!imgs.length && only && !/https?:\/\//i.test(text) && ((paletteIntent(said) && (aboutImage || /\b(detect|extract|scan|identify|pull)\b/i.test(said))) || (wantRead && aboutImage))) {
    s.pendingStudio = { kind: wantRead && !paletteIntent(said) ? 'ocr' : 'palette' };
    return done(s.pendingStudio.kind === 'ocr' ? 'There is no image here yet. Attach the one you want me to read (drag it in, paste it, or use the + button), then send it.' : 'There is no image here yet. Attach the one you want the colors from (drag it in, paste it, or use the + button), then send it.');
  }
  const replies = [];
  const pics = (list) => list.map(({ name, mime, data }) => ({ name, mime, data }));
  // Built-in vision (hidden plugin, public/plugins/vision.js):
  //   - For models WITHOUT native vision: runs on pictures the user opted in for, with a visible vision card.
  //   - For models WITH native vision: runs SILENTLY in the background ("companion" mode, no visible card) as a
  //     secret double source of pixel-exact telemetry (dimensions, hex colours, OCR + boxes, margins/centering, diffs).
  const nativeVis = hasCap(model, 'vision');
  const seeing = nativeVis ? [] : mine.filter((a) => a.vision && !a.sight);
  const seeingVideos = nativeVis ? [] : (lastUser.attachments || []).filter((a) => a.kind === 'video' && a.vision && a.frames?.length && !a.sight);
  const looked = mine.some((a) => a.vision) || seeingVideos.length > 0 || (!mine.length && s.messages.some((m) => m.role === 'user' && (m.attachments || []).some((a) => a.sight)));
  const broad = !nativeVis && looked && (VISION_ASK.test(text) || VISION_ASK.test(said));
  const directQuick = (wantPalette || wantRead) && (only || !!run.pendingWas) && !broad && !(VISION_ASK.test(text) || VISION_ASK.test(said));
  if (wantPalette && imgs.length && !broad) { const ev = await studioStep(s, run, 'palette', '', async () => { const r = await api('/api/studio/palette', { method: 'POST', body: JSON.stringify({ images: pics(imgs) }), signal: run.ac.signal }); return { studio: r.studio, note: r.text }; }); replies.push(studioReply(ev.studio)); }
  if (seeing.length && !(wantPalette && only && !wantRead && !broad)) {
    const ev = await studioStep(s, run, 'vision', '', async () => {
      const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: pics(seeing), compare: seeing.length >= 2 }), signal: run.ac.signal });
      r.results.forEach((x, i) => {
        if (x.ok) { seeing[i].sight = x.report; seeing[i].sightCompanion = x.companion; seeing[i].sightSummary = x.summary; }
        else seeing[i].sight = `Picture "${x.name}": built-in vision could not open it (${x.error}).`;
      });
      if (r.diff) lastUser.imageDiff = r.diff;
      return { studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) }, note: '' };
    });
    if (wantRead && ev.ok && !broad) replies.push(studioReply({ kind: 'ocr', images: ev.studio.images.map((x) => ({ name: x.name, ok: !x.error, text: (x.text || []).join('\n') })) }));
  }
  if (seeingVideos.length) {
    await studioStep(s, run, 'vision', '', async () => {
      const allFrames = [];
      for (const v of seeingVideos) {
        // 8 key frames: a video read 5 frames a second (videoframes.js) gives its first, last and most changed ones.
        for (const f of framesForModel(v, OLD_VIDEO_FRAMES).frames) {
          if (f?.data) allFrames.push({ video: v, t: f.t, n: v.fps ? f.n : 0, name: v.fps ? `${frameTag(v.name, f.n)} (${Number(f.t || 0).toFixed(1)}s)` : `${v.name} (${Number(f.t || 0).toFixed(1)}s)`, mime: 'image/jpeg', data: String(f.data).replace(/^data:[^,]*,/, '') });
        }
      }
      const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: pics(allFrames), compare: false }), signal: run.ac.signal });
      const byVideo = new Map();
      r.results.forEach((x, i) => {
        const entry = allFrames[i];
        if (!entry) return;
        if (!byVideo.has(entry.video)) byVideo.set(entry.video, { reports: [], summaries: [] });
        const bucket = byVideo.get(entry.video);
        const label = entry.n ? `"${frameTag(entry.video.name, entry.n)}" at ${Number(entry.t || 0).toFixed(1)}s` : `Frame at ${Number(entry.t || 0).toFixed(1)}s`;
        if (x.ok) {
          bucket.reports.push(`${label}:\n${x.report}`);
          if (x.summary) bucket.summaries.push(`${Number(entry.t || 0).toFixed(1)}s: ${x.summary}`);
        } else {
          bucket.reports.push(`${label}: built-in vision could not open it (${x.error}).`);
        }
      });
      for (const [v, bucket] of byVideo) {
        v.sight = bucket.reports.join('\n\n');
        v.sightSummary = bucket.summaries.slice(0, 3).join('; ');
      }
      return { studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })) }, note: '' };
    });
  }
  // Secret companion pass for vision-capable models: runs quietly with no UI card, soft-caught so it never blocks a reply.
  if (nativeVis && mine.length && !directQuick && mine.some((a) => !a.sightCompanion)) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 14000);
    const onStop = () => ac.abort();
    run.ac.signal?.addEventListener?.('abort', onStop, { once: true });
    try {
      const r = await api('/api/studio/vision', { method: 'POST', body: JSON.stringify({ images: pics(mine), mode: 'companion', compare: mine.length >= 2 }), signal: ac.signal });
      r?.results?.forEach((x, i) => {
        if (x?.ok && mine[i]) { mine[i].sightCompanion = x.companion; mine[i].sightSummary = x.summary; }
      });
      if (r?.diff) lastUser.imageDiff = r.diff;
    } catch { /* silent helper must never fail or stall a vision model */ }
    finally { clearTimeout(timer); run.ac.signal?.removeEventListener?.('abort', onStop); }
  }
  // Text in the images: for a model that can't see them (and has no vision report), and for any model when the user
  // asks what they say directly. (Skip when companion vision already ran the full OCR cascade on the same images.)
  const unread = mine.filter((a) => !a.sight && !a.sightCompanion);
  if (unread.length && state.info.platform === 'win32' && (wantRead || (!nativeVis && !(wantPalette && (only || run.pendingWas))))) {
    const ev = await studioStep(s, run, 'ocr', '', async () => {
      const r = await api('/api/studio/ocr', { method: 'POST', body: JSON.stringify({ images: pics(unread) }), signal: run.ac.signal });
      const found = r.results.some((x) => x.ok && x.text);
      return { studio: { kind: 'ocr', images: r.results }, note: `Text read from the attached image${unread.length === 1 ? '' : 's'} by offline text recognition (it reads letters only, it cannot describe pictures; small mistakes are possible):\n${r.text}${found ? '' : '\n(No readable text was found.)'}${nativeVis ? '' : '\nYou cannot see the image itself, so answer from this text and say so if the question is about what the picture shows.'}` };
    });
    if (wantRead) replies.push(studioReply(ev.studio));
  }
  if (broad || ((seeing.length || seeingVideos.length) && !replies.length)) return true; // the model answers from the vision report (no web search)
  if (replies.length && (only || run.pendingWas)) return done(replies.join('\n\n'));
  if (replies.length) return true;

  // ---- exact math, unseen (asked for on 2026-11-27): no calculator card. A message that is only math gets the exact
  // answer at once; otherwise the model gets the results in Big Brain's hidden note (public/plugins/bigbrain.js),
  // so it needs neither the calculate tool nor a thinking pass (quickMath), and its sums are checked afterwards.
  if (!mine.length) {
    const solved = solveAll(text);
    if (solved.length) {
      const rest = solved.reduce((t, r) => t.replace(r.question, ' '), text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (rest.length <= 12) return done(solved.map((r) => studioReply({ kind: 'calc', input: r.input, result: r.result })).join('\n\n'));
      run.skipTools = new Set([...(run.skipTools || []), 'calculate']);
      return !(needsFacts(rest) || needsWeb(rest));
    }
  }
  return false;
}
// PowerPoint / Word / Excel for local models and models without tools: the model writes the content once (as JSON),
// the harness builds the file and reports it. One model pass instead of three. Cloud models with tools call
// create_presentation / create_document / create_spreadsheet themselves.
const OFFICE_TOOL = { pptx: ['create_presentation', 'deck'], docx: ['create_document', 'document'], xlsx: ['create_spreadsheet', 'workbook'] };
async function autoStudioOffice(s, model, run) {
  if (s.subagent || s.mode === 'plan') return;
  if (hasCap(model, 'tools') && model.provider !== 'ollama') return;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || s.messages.at(-1)?.role === 'assistant') return;
  const text = stripToneTags(userWords(lastUser)).trim();
  const before = s.messages.slice(0, s.messages.indexOf(lastUser));
  let kind = officeIntent(text) || officeIntent(intentText(text)); let request = text; let previous = null;
  // The answer to "what should it be about?"
  if (!kind && run.pendingWas && OFFICE_TOOL[run.pendingWas.kind]) { kind = run.pendingWas.kind; request = `${run.pendingWas.request}\nWhat it should be about: ${text}`; }
  // A follow-up right after a file was built ("add a slide about pricing") revises that file.
  const lastBuilt = [...before].reverse().find((m) => m.kind === 'studio' && m.spec && m.studio?.kind === 'file');
  const turnsSince = lastBuilt ? before.slice(before.indexOf(lastBuilt)).filter((m) => m.role === 'user').length : 9;
  if (lastBuilt && turnsSince <= 2 && (reviseIntent(text) || reviseIntent(intentText(text))) && (!kind || kind === lastBuilt.studio.type)) { kind = lastBuilt.studio.type; previous = lastBuilt.spec; request = text; }
  // The user asked for a file one message ago, the model asked something back, and this is the answer ("The most popular one.").
  if (!kind && text.length < 240 && !CANCEL.test(text)) {
    const prevUser = [...before].reverse().find((m) => m.role === 'user');
    const prevText = prevUser ? stripToneTags(userWords(prevUser)).trim() : '';
    const since = prevUser ? before.slice(before.indexOf(prevUser) + 1) : [];
    const asked = since.filter((m) => m.role === 'assistant' && m.content).at(-1);
    if (prevUser && officeIntent(prevText) && !since.some((m) => m.studio?.kind === 'file') && asked && /\?/.test(asked.content)) {
      kind = officeIntent(prevText);
      request = `${prevText}\n(You asked: ${asked.content.replace(/\s+/g, ' ').slice(-300)})\nThe user answered: ${text}`;
    }
  }
  if (!kind) return;
  if (effectivePerm(s).preset === 'ask') return; // in Ask mode nothing is written without an OK: the model can offer instead
  const attached = (lastUser.attachments || []).some((a) => a.kind === 'text');
  // Nothing to go on ("make a presentation"): ask, don't invent a topic.
  if (!previous && !attached && !turnLinkPages(s) && officeTopic(request).length < 3) {
    s.pendingStudio = { kind, request: text };
    studioSay(s, OFFICE_ASK[kind]);
    run.final = true;
    return;
  }
  const material = [attachmentText({ ...lastUser, content: request }, model), turnSearchResults(s) && `Web search results (use these facts):\n${turnSearchResults(s)}`, turnLinkPages(s) && `Pages the user linked:\n${turnLinkPages(s)}`].filter(Boolean).join('\n\n').slice(0, 24000);
  const [tool, key] = OFFICE_TOOL[kind];
  // The language to write it in: one the user names, else the one they wrote in (a revision keeps the file's own
  // language unless they name another). Small models drift into English after a long English prompt, so it is said
  // twice: in the prompt and again after the material.
  const lang = (previous?.language && !askedLanguage(text) && previous.language) || docLanguage(request, sayLangs.get(s.id) || uiLang());
  const ev = await studioStep(s, run, kind, '', async () => {
    let spec = null;
    for (let attempt = 0; attempt < 2 && !spec; attempt++) {
      const reply = await complete(model, [{ role: 'system', content: specPrompt(kind, studioGuides, previous, lang) }, { role: 'user', content: `${material}\n\nWrite it in ${docLangName(lang)}.${attempt ? '\n\n(Your last reply was not valid JSON. Reply with the JSON object only.)' : ''}` }], { json: true, signal: run.ac.signal });
      spec = extractJson(reply);
    }
    if (!spec) throw new Error(`${model.name} did not return usable content. Try again, or pick a larger model for long files`);
    spec.language = lang; // the builder's own words ("Key insights", "Page 1 of 3", "Total") follow it
    // The look is picked for the topic unless the user asked for one in words.
    if (!/\b(theme|style|dark|light|colou?r|look)\b/i.test(text)) { delete spec.theme; delete spec.style; delete spec.accent; }
    // Same for the kind of document: "guide" or "letter" only when the user said so.
    if (kind === 'docx' && spec.type && !request.toLowerCase().includes(String(spec.type).toLowerCase())) spec.type = 'report';
    const res = await studioTool(tool, { [key]: spec }, s, run);
    if (!res.ok) throw new Error(String(res.output).replace(/^Error: /, ''));
    return { studio: res.meta?.studio, spec, note: res.output };
  });
  studioSay(s, ev.ok ? `${previous ? 'Updated.\n\n' : ''}${studioReply(ev.studio)}` : `${ev.studio.title}: ${ev.studio.message}.`);
  run.final = true;
}

// ------------------------------------------------------------------ Obsidian notes (see notes.js and lib/obsidian.js)
// Small local models fumble note tools: they search the web and then ask "shall I proceed?", call the wrong tool,
// refuse, or stream the whole note as JSON text into an approval prompt. So, like Office files, the harness does the
// file work: the model writes the text once (JSON), the server builds and saves the note, and a card shows the result.
// Link, search and folder requests need no model at all. Cloud models with tools get the note_* tools and the guide.
const noteTool = (name, args, s, run) => api(`/api/tools/${name}`, { method: 'POST', body: JSON.stringify({ args, workspace: s.workspace, sessionId: s.id, confirmed: true }), signal: run?.ac.signal });
let vaultCache = { ws: null, at: 0, info: null };
async function vaultStatus(ws, fresh) {
  if (!fresh && vaultCache.ws === ws && Date.now() - vaultCache.at < 15000) return vaultCache.info;
  try { const info = await api(`/api/obsidian?workspace=${encodeURIComponent(ws || '')}`); vaultCache = { ws, at: Date.now(), info }; return info; } catch { return null; }
}
async function runNoteTool(s, tc, run, asst) {
  if (NOTE_WRITE.includes(tc.name) && !s.allowedTools?.includes(tc.name) && effectivePerm(s).preset === 'ask') {
    const decision = await waitFor(s, tc, run, asst);
    if (decision === 'always') (s.allowedTools ||= []).push(tc.name);
    else if (decision !== 'once') return { ok: false, output: 'The user denied writing to the vault. Ask what they would prefer.' };
  }
  scheduleUpdate(s, asst);
  try { const res = await noteTool(tc.name, tc.args || {}, s, run); return { ...res, studio: res.meta?.studio }; } catch (e) { return { ok: false, output: `Error: ${e.message}` }; }
}
// The vault named in a message ("…in my vault at C:\Users\me\Notes"): the longest existing folder in that text.
async function vaultFromMessage(text) {
  let p = messagePath(text);
  for (let i = 0; p && i < 8; i++) {
    try { const r = await api('/api/obsidian/check', { method: 'POST', body: JSON.stringify({ path: p }) }); if (r.vault?.ok) return r.vault; } catch { /* try a shorter one */ }
    p = p.includes(' ') ? p.replace(/\s+\S*$/, '').replace(/[.,!?;:]+$/, '') : '';
  }
  return null;
}
async function connectVault(dir) {
  await putSettings({ obsidianVault: dir });
  vaultCache = { ws: null, at: 0, info: null };
}
const squashName = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
const INSTALL_NO = /^(no|nope|nah|not now|later|don'?t|do not|never|skip|tidak|gak|nggak|ga)\b|\b(myself|i'?ll do it|i will do it|sendiri)\b/i;
const INSTALL_YES = /^(yes|yeah|yep|ya|iya|sure|ok|okay|go ahead|go|do it|please|pls)\b|\binstall\b/i;
// No vault connected: the vaults the Obsidian app has on this PC are listed (its own vault list; a folder that only
// has a .obsidian folder in it doesn't count), and when there are none, the emergency search: REA reads the installed
// Obsidian to learn where it keeps that list now (lib/obsidian.js reaVaultHunt). The only vault is used right away.
// Otherwise the user picks one, installs Obsidian first (only with a yes: it is a download), or creates a vault in
// Obsidian first. Returns the vault status once one is connected, or null after asking.
async function findVaultFor(s, run, { request, intent, fresh, broken, ask }) {
  const signal = run.ac.signal;
  const ev = await studioStep(s, run, 'vault-scan', '', async () => {
    // Read fresh each time: a vault created in Obsidian a minute ago must count, or "the only vault" could be wrong.
    const info = await api(`/api/obsidian?scan=1&fresh=1&workspace=${encodeURIComponent(s.workspace || '')}`, { signal });
    return { studio: { kind: 'vault-needed', found: info.found || [], installed: info.installed !== false, canInstall: !!info.canInstall, size: info.download?.size || '' } };
  });
  if (!ev.ok) { ev.studio = { kind: 'vault-needed', found: [], installed: true }; scheduleUpdate(s, ev); } // the folder picker still works
  let found = ev.studio.found || [];
  if (!found.length && ev.studio.installed) {
    ev.pending = true; ev.what = 'vault-hunt'; scheduleUpdate(s, ev);
    let hunted = null;
    try { hunted = await api('/api/obsidian/hunt', { method: 'POST', body: JSON.stringify({ fresh: !!fresh }), signal }); }
    catch (e) { if (signal.aborted || e.name === 'AbortError') { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); throw e; } }
    delete ev.pending;
    found = hunted?.vaults || [];
    ev.studio = { ...ev.studio, found, hunted: true, usedRea: !!hunted?.usedRea };
    scheduleUpdate(s, ev);
  }
  if (found.length === 1 && !broken) {
    await connectVault(found[0].path);
    const st = await vaultStatus(s.workspace, true);
    if (st?.vault?.ok) {
      ev.studio = { kind: 'vault-needed', connected: st.vault.name, auto: true }; scheduleUpdate(s, ev);
      for (const m of s.messages) if (m !== ev && m.studio?.kind === 'vault-needed' && !m.studio.connected) { m.studio = { ...m.studio, connected: st.vault.name }; scheduleUpdate(s, m); } // the earlier question is answered
      return st;
    }
  }
  const c = ev.studio;
  const searched = c.hunted ? ` (its vault list is empty${c.usedRea ? ', and REA checked where this Obsidian keeps that list' : ''})` : '';
  const reply = broken ? `Your vault folder \`${broken.path}\` can't be used (${broken.error}). Pick ${found.length ? 'a vault' : 'it again'} above, then I'll carry on.`
    : found.length > 1 ? `Your Obsidian app has ${found.length} vaults${c.hunted && c.usedRea ? ' (found with REA\'s help)' : ''}. Which one should notes go to? Pick it above, or tell me its name, and I'll carry on with your request.`
      : found.length ? 'Which Obsidian vault should notes go to? Pick it above, and I\'ll carry on with your request.'
        : !c.installed ? `I couldn't find Obsidian or any Obsidian vault on this PC. Notes are made for Obsidian, so please install it first. ${c.canInstall ? `I can do it for you: **Install Obsidian** above downloads its installer from obsidian.md (${c.size || 'about 340 MB'}) and installs it with winget. Or you can` : 'You can'} download it yourself from [obsidian.md](https://obsidian.md/download). After that I'll make the note.`
          : `Obsidian is installed, but it has no vault yet${searched}. Please create one first: open Obsidian and choose **Create new vault** (**Open Obsidian** above). Tell me when it's done and I'll make the note.`;
  ask(reply, { kind: !found.length && !c.installed && c.canInstall ? 'note-install' : 'note-vault', request, intent });
  return null;
}
// Installs Obsidian (winget, on the server) after the user said yes. True when it is installed.
async function installObsidianStep(s, run) {
  const ev = await studioStep(s, run, 'obsidian-install', '', async () => {
    const r = await api('/api/obsidian/install', { method: 'POST', body: '{}', signal: run.ac.signal });
    if (!r.ok) throw new Error(String(r.output || 'winget did not finish').split('\n').slice(-2).join(' '));
    return { studio: { kind: 'note-installed', already: !!r.already }, note: 'Obsidian is installed now.' };
  });
  return ev.ok;
}
async function autoNotes(s, model, run) {
  if (s.subagent || s.automation) return;
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || s.messages.at(-1)?.role === 'assistant') return;
  let text = stripToneTags(userWords(lastUser)).replace(/\s+/g, ' ').trim();
  const pend = String(run.pendingWas?.kind || '').startsWith('note') ? run.pendingWas : null;
  const said = intentText(text); // "buat catatan tentang tomat" → "make note tentang tomat"
  if (!pend && !noteIntent(text, { vault: true }) && !noteIntent(said, { vault: true })) return; // the cheap check first: most messages are not about notes
  // "Can you make notes in Obsidian?" asks whether it can, not for a note: the model answers (with the feature list).
  // "Can you make a note about tomatoes?" has a topic, so it is a request.
  // In another language the question's own words would count as a "topic" ("Kannst du Notizen in Obsidian machen?"),
  // so it is also read in English, and a "what can you do?" in the same message always makes it a question.
  if (!pend && asksAbout(text) && (noteTopic(text, {}).length < 3 || noteTopic(said, {}).length < 3 || /\bwhat can you do\b/i.test(said))) return;
  const say = (reply, extra) => { studioSay(s, reply, extra); run.final = true; };
  const ask = (reply, pending, extra) => { s.pendingStudio = pending; say(reply, extra); };
  const tools = hasCap(model, 'tools') && model.provider !== 'ollama'; // cloud models with tools write notes themselves
  let st = await vaultStatus(s.workspace, !!pend);
  let intent = null; let request = text;
  // ---- answers to a question asked last turn
  // (to "which vault?", "install Obsidian?" or "make a vault first": a short reply, not a new request)
  const answering = (pend?.kind === 'note-vault' && (text.length < 120 || !!messagePath(text)))
    || (pend?.kind === 'note-install' && (INSTALL_YES.test(text) || INSTALL_NO.test(text) || !!messagePath(text) || /\b(done|installed|finished|ready|sudah|udah)\b/i.test(text)));
  if (answering) {
    if (pend.kind === 'note-install' && INSTALL_NO.test(text)) return say('Okay, nothing was installed. When you have Obsidian (free, from [obsidian.md](https://obsidian.md/download)), ask me again and I\'ll find your vault.');
    if (pend.kind === 'note-install' && INSTALL_YES.test(text)) { // the user said yes to this one download
      if (!(await installObsidianStep(s, run))) return ask('Installing didn\'t work. You can download Obsidian yourself from [obsidian.md](https://obsidian.md/download): tell me when it\'s installed and I\'ll carry on.', { kind: 'note-vault', request: pend.request, intent: pend.intent });
      st = await findVaultFor(s, run, { request: pend.request, intent: pend.intent, fresh: true, ask });
      if (!st) return;
    }
    if (!st?.vault?.ok) { const v = await vaultFromMessage(text); if (v) { await connectVault(v.path); st = await vaultStatus(s.workspace, true); } }
    if (!st?.vault?.ok) { // the name of a vault from the list ("the 1_7x2 one")
      const offered = [...s.messages].reverse().find((m) => m.studio?.kind === 'vault-needed' && !m.studio.connected)?.studio?.found || [];
      const said = squashName(text);
      const hit = vaultLabels(offered).filter((v) => squashName(v.name).length >= 3 && (said.includes(squashName(v.label)) || said.includes(squashName(v.name))));
      if (hit.length === 1) { await connectVault(hit[0].path); st = await vaultStatus(s.workspace, true); }
    }
    intent = pend.intent || { kind: 'create', title: '', folder: '', tags: [], links: [] }; request = pend.request || text;
    if (st?.vault?.ok) {
      const card = [...s.messages].reverse().find((m) => m.studio?.kind === 'vault-needed' && !m.studio.connected);
      if (card) { card.studio = { ...card.studio, connected: st.vault.name, unlinked: st.vault.linked === false }; scheduleUpdate(s, card); } // a folder picked by hand may not be in Obsidian's list
      if (!pend.request) return ask(`Connected your vault **${st.vault.name}**. ${NOTE_ASK.topic}`, { kind: 'note-topic', intent, request: 'Make a note' });
    } // still none ("done" before a vault exists): looked for again below
  } else if (pend?.kind === 'note-topic') { intent = pend.intent.kind === 'search' ? { kind: 'search', query: text } : pend.intent; request = `${pend.request}\nWhat the note should be about: ${text}`; }
  else if (pend?.kind === 'note-which') { intent = pend.intent.kind === 'link' ? { ...pend.intent, pair: pend.slot === 0 ? [text, pend.intent.pair[1]] : [pend.intent.pair[0], text] } : { ...pend.intent, note: text.replace(/^["“]|["”]$/g, '') }; request = pend.request; }
  else if (pend?.kind === 'note-missing' && /^(yes|yeah|yep|sure|ok|okay|create|make)\b/i.test(text)) { intent = { kind: 'create', title: pend.intent.note, folder: '', tags: [], links: [] }; request = pend.request; }
  else if (pend?.kind === 'note-confirm' && /^(yes|yeah|yep|sure|ok|okay|go|do it|save)\b/i.test(text)) { intent = { ...pend.intent, confirmed: true }; request = pend.request; }
  else if (pend?.kind === 'note-confirm') return say('Okay, nothing was written to your vault.');
  else if (pend?.kind === 'note-exists') {
    const choice = existsChoice(text);
    if (choice) {
      const heading = choice === 'append' && pend.topic && !/^\s*#{2,6}\s/.test(String(pend.args.content || '')) ? pend.topic : undefined;
      const ev = await studioStep(s, run, 'note', '', async () => { const r = await noteTool('note_create', { ...pend.args, if_exists: choice, heading }, s, run); if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, '')); return { studio: r.meta?.studio, note: r.output }; });
      return say(ev.ok ? noteReply(ev.studio) : `${ev.studio.title}: ${ev.studio.message}`);
    }
  }
  // With no vault connected, a plain "create a note about…" counts too: then the vaults on this PC are looked for.
  if (!intent) intent = noteIntent(text, { vault: !!st?.vault?.ok || asksForNote(text) }) || noteIntent(said, { vault: !!st?.vault?.ok || asksForNote(said) });
  if (!intent) return;
  const link = intent.kind === 'link';
  // ---- no vault yet: one the message names is connected right away; otherwise the vaults Obsidian has are looked up
  if (!st?.vault?.ok) {
    const v = await vaultFromMessage(request);
    if (v) { await connectVault(v.path); st = await vaultStatus(s.workspace, true); toast(`Connected your Obsidian vault: ${v.name}`); }
    else if (intent.soft) return; // "link A and B" without a vault is not about notes
    else {
      st = await findVaultFor(s, run, { request, intent, fresh: !!pend, broken: st?.vault && !st.vault.ok ? st.vault : null, ask });
      if (!st) return;
    }
  }
  const vaultName = st.vault.name;
  // ---- link, search and folders: exact work, no model needed (any model)
  if (link) {
    const pair = (intent.pair || []).filter(Boolean);
    if (pair.length < 2) return ask('Which two notes should I link? Name them like: **Tomato Care** and **Garden Plan**.', { kind: 'note-which', intent: { kind: 'link', pair: [pair[0] || '', ''] }, slot: pair.length ? 1 : 0, request: text });
    let fail = null;
    const ev = await studioStep(s, run, 'note-link', '', async () => {
      const r = await noteTool('note_link', { from: pair[0], to: pair[1] }, s, run);
      if (!r.ok) { fail = r.output; throw new Error(String(r.output).replace(/^Error: /, '')); }
      return { studio: r.meta?.studio, note: r.output };
    });
    if (ev.ok) return say(noteReply(ev.studio));
    if (intent.soft && /No note called/.test(fail || '')) { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); return; }
    const which = String(fail || '').match(/by "([^"]+)": (.+?)\. Ask/); // more than one note could be meant
    if (which) { const slot = pair.findIndex((x) => x.toLowerCase() === which[1].toLowerCase()); return ask(`Which **${which[1]}** do you mean?`, { kind: 'note-which', intent: { kind: 'link', pair }, slot: Math.max(0, slot), request: text }, { quick: which[2].split(', ').map((x) => x.replace(/\.md$/i, '')).slice(0, 6) }); }
    return say(`${ev.studio.message}.`);
  }
  if (intent.kind === 'search' || intent.kind === 'folders') {
    const what = intent.kind === 'search' ? 'note-search' : 'note-folders';
    if (intent.kind === 'search' && !intent.query) return ask(`What should I look for in **${vaultName}**? A word, a phrase, or a tag like \`#garden\`.`, { kind: 'note-topic', intent: { kind: 'search' }, request: 'Search my notes for' });
    const ev = await studioStep(s, run, what, '', async () => { const r = await noteTool(intent.kind === 'search' ? 'note_search' : 'note_folders', intent.kind === 'search' ? { query: intent.query } : {}, s, run); if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, '')); return { studio: r.meta?.studio, note: r.output }; });
    return say(ev.ok ? noteReply(ev.studio) : `${ev.studio.title}: ${ev.studio.message}`);
  }
  // ---- reading a note: the harness looks it up, the model answers about it
  const findNote = async (name) => {
    const r = await noteTool('note_read', { note: name }, s, run);
    if (r.ok) return { rel: r.meta?.note?.rel, path: r.meta?.note?.path, text: String(r.output).replace(/^[^\n]*\n\n/, '') };
    const many = String(r.output).match(/: (.+?)\. Ask the user/);
    if (/More than one/.test(r.output) && many) { ask(`Which note do you mean?`, { kind: 'note-which', intent, request }, { quick: many[1].split(', ').map((x) => x.replace(/\.md$/i, '')).slice(0, 6) }); return null; }
    if (/No note called/.test(r.output)) { ask(`I couldn't find a note called **${name}** in **${vaultName}**. Should I create it? Or tell me its exact name.`, { kind: 'note-missing', intent, request }, { quick: ['Create it'] }); return null; }
    say(String(r.output).replace(/^Error: /, '')); return null;
  };
  if (intent.kind === 'read') {
    const found = await findNote(intent.note); if (!found) return;
    const ev = { id: uid(), role: 'event', kind: 'studio', what: 'note-read', ok: true, ts: Date.now(), studio: { kind: 'note', action: 'read', vault: st.vault.path, vaultName, path: found.path, rel: found.rel, title: found.rel.replace(/^.*\//, '').replace(/\.md$/i, '') }, note: `The note "${found.rel}" from the user's Obsidian vault (read just now):\n${found.text.slice(0, 12000)}` };
    s.messages.push(ev); if (state.current?.id === s.id) appendMessageEl(s, ev);
    run.noteTurn = true;
    return;
  }
  // ---- a new note with nothing to go on ("make a note"): ask, don't invent a topic (any model)
  const fromChat = intent.kind === 'create' && /\b(save|turn|put|make|keep|store|add)\b[^.?!]{0,30}\b(this|that|it|these|the (above|last|previous))\b|\b(above|previous|last) (answer|reply|response|message)\b|\b(this|our) (conversation|chat)\b/i.test(request) && !/\babout\b/i.test(request);
  const prevAnswer = fromChat ? [...s.messages.slice(0, s.messages.indexOf(lastUser))].reverse().find((m) => m.role === 'assistant' && m.content && !m.direct)?.content : '';
  const attached = (lastUser.attachments || []).some((a) => a.kind === 'text');
  if (intent.kind === 'create' && !prevAnswer && !attached && !turnLinkPages(s) && !intent.title && pend?.kind !== 'note-topic' && noteTopic(request, intent).length < 3) return ask(NOTE_ASK.topic, { kind: 'note-topic', intent, request: text });
  // ---- Ask mode: nothing is written without an OK
  if (effectivePerm(s).preset === 'ask' && !intent.confirmed) return ask(`Ask mode is on, so I check first: should I ${intent.kind === 'append' ? `add to **${intent.note === 'daily' ? 'today\'s daily note' : intent.note}**` : 'write this note'} in your vault **${vaultName}**?`, { kind: 'note-confirm', intent, request }, { quick: ['Yes, save it', 'No'] });
  if (tools && !intent.confirmed && !(intent.kind === 'append' && intent.text)) { run.noteTurn = true; return; } // the model calls note_* with the guide in its prompt
  // ---- appending: the harness finds the note; quoted text goes in as written, otherwise the model writes the addition
  if (intent.kind === 'append') {
    const daily = intent.note === 'daily';
    const found = daily ? null : await findNote(intent.note); if (!daily && !found) return;
    const name = daily ? 'today\'s daily note' : found.rel.replace(/^.*\//, '').replace(/\.md$/i, '');
    const ev = await studioStep(s, run, 'note-append', name, async () => {
      let add = intent.text; let heading = intent.heading;
      if (!add) {
        let spec = null;
        for (let attempt = 0; attempt < 2 && !spec?.content; attempt++) {
          const reply = await complete(model, [{ role: 'system', content: appendPrompt(name, (found?.text || '(empty)').slice(0, 3500)) }, { role: 'user', content: `${request}${attempt ? '\n\n(Your last reply had no "content". Reply with the JSON object only.)' : ''}` }], { json: true, signal: run.ac.signal });
          spec = extractJson(reply);
        }
        if (!spec?.content) throw new Error(`${model.name} did not write anything to add. Try again, or put the exact text in quotes`);
        add = String(spec.content);
        // A heading the model names counts only when the note really has that section (not its # title).
        const pickedHead = String(spec.heading || '').replace(/^#+\s*/, '').trim().toLowerCase();
        const sections = ((found?.text || '').match(/^#{2,6}\s+.+$/gm) || []).map((h) => h.replace(/^#+\s*/, '').trim());
        heading = heading || sections.find((h) => h.toLowerCase() === pickedHead) || '';
      }
      const r = await noteTool('note_append', { note: daily ? '@daily' : found.rel, content: add, heading }, s, run);
      if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, ''));
      return { studio: r.meta?.studio, note: r.output };
    });
    return say(ev.ok ? noteReply(ev.studio) : `${ev.studio.title}: ${ev.studio.message}.`);
  }
  // ---- a new note
  let index = { folders: [], notes: [] };
  try { index = await api(`/api/obsidian/index?workspace=${encodeURIComponent(s.workspace || '')}`); } catch { /* the model just won't suggest folders or links */ }
  const material = [prevAnswer ? `Turn this earlier answer into the note (keep its facts; tidy it into note form):\n${prevAnswer.slice(0, 12000)}\n\nThe user's request: ${request}` : attachmentText({ ...lastUser, content: request }, model), turnSearchResults(s) && `Web search results (use these facts):\n${turnSearchResults(s)}`, turnLinkPages(s) && `Pages the user linked:\n${turnLinkPages(s)}`].filter(Boolean).join('\n\n').slice(0, 24000);
  let args = null;
  const ev = await studioStep(s, run, 'note', '', async () => {
    let spec = null;
    for (let attempt = 0; attempt < 2 && !spec?.content; attempt++) {
      const reply = await complete(model, [{ role: 'system', content: notePrompt(index) }, { role: 'user', content: `${material}${attempt ? '\n\n(Your last reply was not a JSON object with "content". Reply with the JSON object only.)' : ''}` }], { json: true, signal: run.ac.signal });
      spec = extractJson(reply);
    }
    if (!spec?.content || !String(spec.content).trim()) throw new Error(`${model.name} did not write the note. Try again, or pick a larger model`);
    const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []).map((x) => String(x).trim()).filter(Boolean);
    const title = intent.title || String(spec.title || '').trim() || noteTopic(request, intent).slice(0, 60) || s.title;
    // Small models link and file a note anywhere they are offered. A folder or link they pick is kept only when its
    // name shows up in the note itself ("Garden Plan" for a note tagged garden); ones the user named always stay.
    const about = `${title} ${spec.content} ${list(spec.tags).join(' ')} ${request}`.toLowerCase();
    const own = new Set(String(title).toLowerCase().split(/[^\p{L}\p{N}]+/u)); // "Care" in "Basil Care" says nothing about "Tomato Care"
    const related = (name) => String(name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !own.has(w)).some((w) => about.includes(w.slice(0, Math.max(4, w.length - 2))));
    const folder = String(spec.folder || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    args = { title, content: String(spec.content), tags: [...intent.tags, ...list(spec.tags)], links: [...intent.links, ...list(spec.links).filter((l) => index.notes.some((n) => n.toLowerCase() === l.toLowerCase()) && related(l))] };
    if (intent.folder) { args.folder = intent.folder; args.createFolder = true; } else if (folder && index.folders.some((x) => x.toLowerCase() === folder.toLowerCase()) && related(folder.split('/').pop())) args.folder = folder;
    const r = await noteTool('note_create', args, s, run);
    if (!r.ok) throw new Error(String(r.output).replace(/^Error: /, ''));
    return { studio: r.meta?.studio, note: r.output };
  });
  if (!ev.ok) return say(`${ev.studio.title}: ${ev.studio.message}.`);
  if (ev.studio?.kind === 'note-exists') {
    // Added to the existing note, it goes under its own heading: what this request was about ("Pruning tomato suckers").
    const topic = noteTopic(request.replace(new RegExp(String(args.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' '), intent).replace(/^\w/, (c) => c.toUpperCase()).slice(0, 60);
    return ask(NOTE_ASK.exists(ev.studio.title), { kind: 'note-exists', args, topic }, { quick: EXISTS_CHOICES });
  }
  return say(noteReply(ev.studio));
}
// Clicks on studio cards: open a made file, show it in its folder, copy a value.
async function studioClick(e) {
  const note = e.target.closest('[data-note-open], [data-note-show]');
  if (note) {
    try { await api('/api/obsidian/open', { method: 'POST', body: JSON.stringify({ path: note.dataset.noteOpen || note.dataset.noteShow, reveal: !!note.dataset.noteShow }) }); }
    catch (err) { toast(err.message, true); }
    return true;
  }
  const url = e.target.closest('[data-open-url]');
  if (url) { window.open(url.dataset.openUrl, '_blank', 'noopener'); return true; }
  const waiting = (s) => s && ['note-vault', 'note-install'].includes(s.pendingStudio?.kind) && !isRunning(s.id);
  // Install Obsidian: the click is the user's yes to this one download, said in the chat so it is on record.
  if (e.target.closest('[data-obsidian-install]')) {
    const s = state.current; if (!s || isRunning(s.id)) return true;
    if (s.pendingStudio?.kind !== 'note-install') s.pendingStudio = { kind: 'note-install', request: '', intent: null };
    $('#input').value = 'Yes, install Obsidian'; send();
    return true;
  }
  if (e.target.closest('[data-obsidian-launch]')) {
    try { await api('/api/obsidian/launch', { method: 'POST', body: '{}' }); toast('Opening Obsidian: choose “Create new vault”, then tell me when it’s done.'); }
    catch (err) { toast(err.message, true); }
    return true;
  }
  const vb = e.target.closest('[data-vault-pick], [data-vault-use]');
  if (vb) {
    const dir = vb.dataset.vaultUse || await pickFolderNative(state.settings.obsidianVault || '', 'vault');
    if (dir === undefined) { toast('The folder picker is not available here. Set the vault in Settings → Obsidian.', true); return true; }
    if (!dir) return true;
    try { await connectVault(dir); } catch (err) { toast(err.message, true); return true; }
    const s = state.current;
    // The request that was waiting for a vault carries on by itself.
    if (waiting(s)) { $('#input').value = `Use the vault at ${dir}`; send(); }
    else toast(`Obsidian vault: ${dir}`);
    return true;
  }
  const open = e.target.closest('[data-made-open], [data-made-show]');
  if (open) {
    try { await api('/api/studio/open', { method: 'POST', body: JSON.stringify({ path: open.dataset.madeOpen || open.dataset.madeShow, reveal: !!open.dataset.madeShow }) }); }
    catch (err) { toast(err.message, true); }
    return true;
  }
  const quick = e.target.closest('[data-quick-send]');
  if (quick && state.current && !isRunning(state.current.id)) { $('#input').value = quick.dataset.quickSend; send(); return true; }
  const copy = e.target.closest('.studio [data-copy]');
  if (copy && !getSelection().toString()) { navigator.clipboard.writeText(copy.dataset.copy); toast(`Copied ${copy.dataset.copy.length > 40 ? 'the text' : copy.dataset.copy}`); return true; }
  return false;
}

function waitFor(s, tc, run, asst) {
  return new Promise((resolve) => {
    const done = (v) => { run.pending.delete(tc.id); run.ac.signal.removeEventListener('abort', onAbort); resolve(v); scheduleUpdate(s, asst); };
    const onAbort = () => done(null);
    run.pending.set(tc.id, done);
    run.ac.signal.addEventListener('abort', onAbort);
    scheduleUpdate(s, asst);
    // Comedy Harness is a small corner window while the AI uses the computer: the server keeps it in view for the
    // answer, and the user's mouse meanwhile is not a take-over.
    if (computerTouched) api('/api/computer/surface', { method: 'POST', body: JSON.stringify({ sessionId: (s.subagent ? chatOf(s.id) || s : s).id }) }).catch(() => {});
    if (document.hidden) document.title = `${T('(!) Needs your OK')} · Comedy Harness`;
    notify('ok', s, tc.name === 'ask_user' ? String(tc.args?.question || '') : T('Waiting for your OK: {0}', tc.name));
  });
}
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
function notify(kind, s, text) {
  if (s && !s.subagent) runHooksFor(s, 'Notification', { kind, message: String(text || '').slice(0, 1000) }); // your Notification hooks (not waited for)
  if (state.settings.notify === false) return;
  if (document.hasFocus() && !document.hidden) return;
  const chat = s?.subagent ? chatOf(s.id) || s : s;
  if (window.comedyDesktop?.notify) { // the desktop app: a notification with an Open button that opens this chat
    window.comedyDesktop.notify({ title: kind === 'ok' ? T('Needs your OK in “{0}”', shownTitle(chat?.title)) : T('Done in “{0}”', shownTitle(chat?.title)), body: String(text || '').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160), chat: chat?.id || '' });
    return;
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(kind === 'ok' ? T('Needs your OK in “{0}”', shownTitle(chat?.title)) : T('Done in “{0}”', shownTitle(chat?.title)), {
      body: String(text || '').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160), tag: `ch-${chat?.id || ''}-${kind}`, icon: '/icon.png',
    });
    n.onclick = () => { window.focus(); if (chat?.id && state.current?.id !== chat.id) openSession(chat.id); n.close(); };
  } catch { /* not supported here */ }
}

// ---- the desktop app's extras on the page (electron/desktop.js, preload.cjs)
function setupDesktopPage() {
  const desk = window.comedyDesktop;
  if (!desk?.onQuick) return;
  // Quick Entry: a new chat with the text, sent.
  desk.onQuick((text) => { newChat(); const input = $('#input'); input.value = String(text || ''); autosize(); updateComposer(); send(); });
  // comedy:// links: a chat to open, or a new chat with a prompt in the box (a link never sends anything itself).
  desk.onLink((l) => {
    if (l?.kind === 'chat' && l.chat) { openSession(l.chat).catch(() => toast(T('That chat is not here.'), true)); return; }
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
// ---- find in page (Ctrl+F): the desktop app's own search, or the browser's
function openFind() {
  let bar = $('#find-bar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'find-bar';
    bar.innerHTML = `<input type="text" id="find-q" spellcheck="false" placeholder="${esc(T('Find in page'))}"><span class="find-count" id="find-n"></span><button class="aux-mini" data-find="prev" title="${esc(T('Previous (Shift+Enter)'))}">↑</button><button class="aux-mini" data-find="next" title="${esc(T('Next (Enter)'))}">↓</button><button class="aux-mini" data-find="close" title="${esc(T('Close (Esc)'))}">✕</button>`;
    document.body.appendChild(bar);
    const desk = window.comedyDesktop;
    const q = $('#find-q', bar);
    const go = (forward, next) => { const text = q.value; if (!text) { $('#find-n', bar).textContent = ''; desk?.stopFind?.(); return; } if (desk?.find) desk.find(text, { forward, findNext: next }); else { const ok = window.find(text, false, !forward, true); $('#find-n', bar).textContent = ok ? '' : T('No results'); } };
    const close = () => { desk?.stopFind?.(); bar.remove(); };
    desk?.onFound?.((r) => { const n = $('#find-n'); if (n) n.textContent = r.matches ? `${r.active}/${r.matches}` : T('No results'); });
    q.addEventListener('input', () => go(true, false));
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(!e.shiftKey, true); } if (e.key === 'Escape') { e.preventDefault(); close(); } });
    bar.addEventListener('click', (e) => { const b = e.target.closest('[data-find]'); if (!b) return; if (b.dataset.find === 'close') close(); else go(b.dataset.find === 'next', true); });
  }
  const q = $('#find-q', bar); q.focus(); q.select();
}
document.addEventListener('keydown', (e) => { if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); } });

// ---- terminals (lib/terms.js on the server, public/term.js here)
const terminalsOpen = new Map(); // id -> { el, term, title, kind, exited, ac }
async function openTerminal(s) {
  const st = await api('/api/terms').catch(() => ({}));
  state.termStatus = st.status || {};
  const r = await api('/api/terms', { method: 'POST', body: JSON.stringify({ workspace: s?.workspace || '', cols: 100, rows: 30 }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return; }
  const el = document.createElement('div');
  const send = (data) => api('/api/terms/input', { method: 'POST', body: JSON.stringify({ id: r.id, data }) }).catch(() => {});
  let resizeTimer = 0;
  const term = new Term(el, { onInput: send, onResize: (cols, rows) => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => api('/api/terms/resize', { method: 'POST', body: JSON.stringify({ id: r.id, cols, rows }) }).catch(() => {}), 150); } });
  const tm = { el, term, title: `${r.shell} · ${r.cwd.split(/[\\/]/).pop() || r.cwd}`, kind: r.kind, exited: false, ac: new AbortController() };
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
}
function closeTerminal(id) { const tm = terminalsOpen.get(id); if (!tm) return; tm.ac.abort(); tm.term.dispose(); tm.el.remove(); terminalsOpen.delete(id); $('#main').classList.toggle('has-term', terminalsOpen.size > 0); }

// ---- artifacts
const artVer = new Map(); // slug -> { list: [{ version, content }], i } while an earlier version is shown
// The version shown (an earlier one while you look back), never written into the chat.
const shownContent = (a) => { const v = artVer.get(a.slug); return v ? v.list[v.i].content : a.content; };
const artViewBody = (a) => ({ content: String(shownContent(a) || ''), kind: a.type === 'html' ? 'html' : a.type, title: a.title, runtime: a.type === 'html' });
// A page as a PDF: the desktop app prints it to a file you choose; a browser opens it to print.
async function saveAsPdf(title, viewBody) {
  const r = await api('/api/artifact-view', { method: 'POST', body: JSON.stringify(viewBody) }).catch((e) => ({ error: e.message }));
  if (!r.url) { toast(r.error || T('Could not make the page.'), true); return; }
  if (window.comedyDesktop?.printPdf) { const out = await window.comedyDesktop.printPdf(r.url, String(title || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'); if (out) toast(T('Saved {0}', out)); }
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
    if (m.type === 'comment') { const input = $('#input'); input.value = `${T('About the artifact “{0}”:', a.title)} ${String(p.text).slice(0, 4000)}`; autosize(); updateComposer(); input.focus(); toast(T('The page put a message in the box: send it if you agree.')); return reply(true); }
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
      el.innerHTML = `${esc(alt || T('Picture'))} <button class="aux-mini">${esc(T('Show picture from {0}', host))}</button>`;
      el.querySelector('button').onclick = show;
    } else show();
  });
}
let mdImgFrame = 0;
new MutationObserver(() => { if (!mdImgFrame) mdImgFrame = requestAnimationFrame(() => { mdImgFrame = 0; loadMdImages(); }); }).observe(document.body, { childList: true, subtree: true });
// Save a reply as Word, PDF or Markdown (DocumentFunnel).
async function saveReplyAs(m, kind) {
  const title = (String(m.content || '').match(/^#\s+(.+)$/m)?.[1] || state.current?.title || 'Reply').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Reply';
  if (kind === 'md') { download(new Blob([m.content || ''], { type: 'text/markdown' }), `${title}.md`); return; }
  if (kind === 'pdf') { await saveAsPdf(title, { kind: 'document', title, content: md(m.content || '') }); return; }
  const r = await api('/api/funnel/docx', { method: 'POST', body: JSON.stringify({ title, markdown: m.content || '' }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return; }
  download(new Blob([Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${title}.docx`);
}

function stopRun(id) {
  const run = state.running.get(id);
  if (run) run.ac.abort();
}

async function maybeTitle(s, model) {
  if (!['New chat', 'New Conversation'].includes(s.title) || !state.settings.autoTitle) return;
  const firstUser = s.messages.find((m) => m.role === 'user');
  if (!firstUser) return;
  const fallback = (firstUser.content || firstUser.attachments?.[0]?.name || 'Untitled').replace(/\s+/g, ' ').slice(0, 48);
  s.title = fallback; touch(s, true); if (state.current?.id === s.id) renderHeader();
  try {
    const reply = s.messages.find((m) => m.role === 'assistant' && m.content)?.content || '';
    const t = await complete(model, [
      { role: 'system', content: 'You write short chat titles. Reply with the title only: 2 to 6 words, no quotes, no trailing punctuation, in the language the user wrote in. Make it a little playful if it fits.' },
      { role: 'user', content: `User: ${(firstUser.content || '').slice(0, 800)}\nAssistant: ${reply.slice(0, 600)}` },
    ]);
    const clean = t.replace(/<think>[\s\S]*?<\/think>/g, '').trim().split('\n')[0].replace(/[`*_#]/g, '').replace(/^(title:\s*)/i, '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/^["'“”\s]+|["'“”.\s]+$/g, '').slice(0, 60);
    if (clean && s.title === fallback) { s.title = clean; touch(s, true); if (state.current?.id === s.id) renderHeader(); }
  } catch { /* keep fallback */ }
}

// ------------------------------------------------------------------ undoing the AI's file changes
// Before an AI file tool changes a file, the server keeps a copy (lib/checkpoints.js), by chat and by the message
// the turn answered. From here a chat's changes can be undone: one file (Files tab → Revert), everything (Files tab →
// Undo all file changes), everything since a message (/rewind, or editing or retrying an earlier message). What
// commands changed is covered too when workspace snapshots are on (the server says so: commandsCovered). The state
// before an undo is kept too, so /rewind can undo the undo.
const restoreFiles = (body) => api('/api/checkpoints/restore', { method: 'POST', body: JSON.stringify(body) });
const checkpointsOf = async (s) => { try { const r = await api(`/api/checkpoints?sessionId=${encodeURIComponent(s.id)}`); state.cmdCovered = !!r.commandsCovered; return r.checkpoints || []; } catch { return []; } };
const nothingToUndo = () => (state.cmdCovered ? T('No file changes to undo here.') : T('No file changes to undo here (changes made by commands are not covered).'));
const normFile = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
// The Files tab follows an undo: the files put back leave its list, and are kept with the undo's id (the server's
// "before the undo" checkpoint), so undoing that undo lists them again as they were.
function forgetChanges(s, paths, undoId) {
  const gone = new Set(paths.map(normFile));
  const removed = (s.fileChanges || []).filter((c) => gone.has(normFile(c.path)));
  s.fileChanges = (s.fileChanges || []).filter((c) => !gone.has(normFile(c.path)));
  if (undoId && removed.length) { s.undoneChanges ||= {}; s.undoneChanges[undoId] = removed; }
  touch(s); renderAuxPane();
}
function bringBackChanges(s, undoId, paths) {
  const back = (s.undoneChanges || {})[undoId] || [];
  const want = new Set(paths.map(normFile));
  const keep = back.filter((c) => want.has(normFile(c.path)));
  s.fileChanges = [...(s.fileChanges || []).filter((c) => !want.has(normFile(c.path))), ...keep];
  if (s.undoneChanges) delete s.undoneChanges[undoId];
  touch(s); renderAuxPane();
}
async function revertFile(s, f) {
  if (!f?.path || isRunning(s.id)) return;
  const name = f.relPath || baseName(f.path);
  let plan;
  try { plan = await restoreFiles({ sessionId: s.id, file: f.path, dryRun: true }); } catch (e) { toast(e.message, true); return; }
  const x = plan.items?.[0];
  if (!x) { await checkpointsOf(s); toast(state.cmdCovered ? T('No copy of {0} was kept, so it cannot be put back.', name) : T('No copy of {0} was kept, so it cannot be put back (changes made by commands are not covered).', name), true); return; }
  const body = [x.action === 'delete' ? T('{0} was made in this chat: reverting deletes it.', name) : T('{0} goes back to how it was before this chat changed it.', name),
    x.changedSince ? T('It was changed again afterwards (by you or a command), and that is overwritten too.') : ''].filter(Boolean).join(' ');
  if (!(await confirmDialog(T('Revert {0}?', name), body, 'Revert'))) return;
  let r;
  try { r = await restoreFiles({ sessionId: s.id, file: f.path, force: true }); } catch (e) { toast(e.message, true); return; }
  if (r.failed?.length) { toast(T('Could not put back: {0}', r.failed.map((y) => `${baseName(y.path)} (${y.why})`).join(', ')), true); return; }
  forgetChanges(s, r.restored || [], r.undoId);
  toast(T('Reverted {0}', name));
}
// Everything the AI's file tools changed since a message (fromId), or in the whole chat. ask: false when the user
// already said yes.
async function rewindChat(s, fromId = null, { offer = false, turn = null } = {}) {
  if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return false; }
  const list = await checkpointsOf(s);
  const order = new Map(s.messages.map((m, i) => [m.id, i]));
  let start = turn ? list.find((c) => c.turn === turn) : null;
  if (!start) {
    const turns = list.filter((c) => c.kind !== 'rewind');
    start = fromId ? turns.find((c) => (order.get(c.turn) ?? -1) >= (order.get(fromId) ?? Infinity)) : turns[0];
  }
  if (!start) { if (!offer) toast(nothingToUndo()); return false; }
  let plan;
  try { plan = await restoreFiles({ sessionId: s.id, turn: start.turn, dryRun: true }); } catch (e) { toast(e.message, true); return false; }
  const items = (plan.items || []).filter((x) => x.action !== 'skip-big');
  if (!items.length) { if (!offer) toast(nothingToUndo()); return false; }
  const names = items.map((x) => baseName(x.path));
  const shown = `${names.slice(0, 6).join(', ')}${names.length > 6 ? ` +${names.length - 6}` : ''}`;
  const changed = items.filter((x) => x.changedSince).map((x) => baseName(x.path));
  const lead = start.kind === 'rewind' ? T('Put the files back as they were before that undo? Files: {0}.', shown)
    : offer ? T('The AI changed files after this message. Put them back as they were before it, so the new answer starts from there? Files: {0}.', shown)
      : fromId || start.turn !== list.find((c) => c.kind !== 'rewind')?.turn ? T('Undo the AI’s file changes since this message? Files put back as they were before it: {0}.', shown)
        : T('Undo every file change the AI made in this chat? Files put back as they were: {0}.', shown);
  const body = [lead, changed.length ? T('Changed afterwards by you or a command (overwritten too): {0}.', changed.join(', ')) : '', state.cmdCovered ? '' : T('Changes made by commands are not undone.')].filter(Boolean).join(' ');
  if (!(await confirmDialog(offer ? 'Undo the file changes too?' : 'Undo file changes?', body, offer ? 'Undo them' : 'Undo changes', offer ? 'Keep them' : 'Cancel'))) return false;
  let r;
  try { r = await restoreFiles({ sessionId: s.id, turn: start.turn, force: true }); } catch (e) { toast(e.message, true); return false; }
  if (r.failed?.length) toast(T('Could not put back: {0}', r.failed.map((y) => `${baseName(y.path)} (${y.why})`).join(', ')), true);
  // Undoing an undo brings its files back to the list; any other undo takes them off it.
  if (start.kind === 'rewind') bringBackChanges(s, start.turn, r.restored || []);
  else forgetChanges(s, r.restored || [], r.undoId);
  if (r.restored?.length) toast(T('Files put back: {0}', r.restored.length));
  return true;
}
// /rewind (Alt+Shift+Z): pick one of your messages, newest first (with the files the AI changed answering it), and
// how far back to go: code and conversation (files put back, the chat returns to that message and it waits in the
// box again), code only (files put back, messages stay) or conversation only (files stay). The messages set aside
// are kept as a branch (‹ › on the next message), like Edit. Earlier undos can be undone at the bottom.
async function openRewind(s) {
  if (!s) return;
  if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; }
  const cps = await checkpointsOf(s);
  const order = new Map(s.messages.map((m, i) => [m.id, i]));
  const turnCps = cps.filter((c) => c.kind !== 'rewind');
  const undos = cps.filter((c) => c.kind === 'rewind').slice().reverse();
  const rows = s.messages.map((m, i) => ({ m, i })).filter((x) => x.m.role === 'user').reverse().slice(0, 60).map(({ m, i }) => {
    const own = turnCps.filter((c) => c.turn === m.id).flatMap((c) => c.files || []);
    const names = [...new Set(own.map((f) => baseName(f.path)))];
    const hasCode = turnCps.some((c) => (order.get(c.turn) ?? -1) >= i);
    return { m, i, names, hasCode };
  });
  if (!rows.length && !undos.length) { toast(T('Nothing to rewind in this chat yet.')); return; }
  const words = (m) => String(userWords(m) || m.content || '').replace(/\s+/g, ' ').trim().slice(0, 90) || T('(attachments only)');
  const MODES = [
    { k: 'both', icon: 'undo', label: T('Code and conversation'), desc: T('Files go back to how they were before this message, and the chat returns to it. Your message waits in the box.') },
    { k: 'code', icon: 'file', label: T('Code only'), desc: T('Files go back to how they were before this message. The messages stay.') },
    { k: 'chat', icon: 'note', label: T('Conversation only'), desc: T('The chat returns to this message. Files stay as they are now.') },
  ];
  openModal(`<h2>${esc(T('Rewind'))}</h2><p class="sub">${esc(state.cmdCovered ? T('Go back to one of your messages. What comes after it is kept as a branch you can switch back to. What commands changed goes back too.') : T('Go back to one of your messages. What comes after it is kept as a branch you can switch back to. Changes made by commands are not covered.'))}</p>
    ${rows.length ? `<div class="rewind-list rw-list">${rows.map((r, n) => `<button type="button" class="rw-row${n === 0 ? ' on' : ''}" data-rw-row="${n}"><span class="rw-top"><span class="rw-words notranslate">“${esc(words(r.m))}”</span><span class="rw-age">${esc(agoText(r.m.ts || s.updated))}</span></span><span class="rw-files">${r.names.length ? `${ic('file', 'inl')}<span class="mono notranslate">${esc(r.names.slice(0, 6).join(', '))}${r.names.length > 6 ? ` +${r.names.length - 6}` : ''}</span>` : `<span>${esc(T('No file changes in this turn'))}</span>`}</span></button>`).join('')}</div>
    <div class="seg rw-modes" role="radiogroup">${MODES.map((x) => `<button type="button" class="rw-mode" data-rw-mode="${x.k}">${ic(x.icon)}<span>${esc(x.label)}</span></button>`).join('')}</div>
    <p class="rw-desc"></p>` : ''}
    ${undos.length ? `<div class="rw-undos"><div class="rw-undos-head">${esc(T('Earlier undos'))}</div>${undos.map((c, n) => `<div class="rw-undo"><span class="rw-files">${ic('redo', 'inl')}<span class="mono notranslate">${esc((c.files || []).map((f) => baseName(f.path)).slice(0, 6).join(', '))}</span></span><span class="rw-age">${esc(agoText(c.at))}</span><button type="button" class="aux-mini" data-rw-undo="${n}">${esc(T('Undo this undo'))}</button></div>`).join('')}</div>` : ''}
    <div class="modal-actions"><button class="btn" data-x="close">${esc(T('Cancel'))}</button>${rows.length ? `<button class="btn primary" data-x="go">${esc(T('Rewind'))}</button>` : ''}</div>`, (el) => {
    let pick = 0, mode = '';
    const paint = () => {
      const r = rows[pick];
      el.querySelectorAll('[data-rw-row]').forEach((b) => b.classList.toggle('on', +b.dataset.rwRow === pick));
      if (!r) return;
      if (!mode || (!r.hasCode && mode !== 'chat')) mode = r.hasCode ? 'both' : 'chat';
      el.querySelectorAll('[data-rw-mode]').forEach((b) => {
        const code = b.dataset.rwMode !== 'chat';
        b.disabled = code && !r.hasCode;
        b.classList.toggle('on', b.dataset.rwMode === mode);
        b.title = code && !r.hasCode ? T('The AI changed no files from this message on.') : '';
      });
      el.querySelector('.rw-desc').textContent = MODES.find((x) => x.k === mode)?.desc || '';
    };
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('[data-rw-row]').forEach((b) => b.onclick = () => { pick = +b.dataset.rwRow; paint(); });
    el.querySelectorAll('[data-rw-mode]').forEach((b) => b.onclick = () => { if (b.disabled) return; mode = b.dataset.rwMode; paint(); });
    el.querySelectorAll('[data-rw-undo]').forEach((b) => b.onclick = async () => { const c = undos[+b.dataset.rwUndo]; closeModal(); await rewindChat(s, null, { turn: c.turn }); });
    el.querySelector('[data-x=go]')?.addEventListener('click', async () => {
      const r = rows[pick]; if (!r) return;
      closeModal();
      if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; }
      if (mode === 'code') { await rewindChat(s, r.m.id); return; }
      if (mode === 'both') { if (!(await rewindChat(s, r.m.id))) return; }
      else if (!(await confirmDialog(T('Rewind the conversation?'), T('The chat returns to “{0}”. What comes after it is kept as a branch you can switch back to. Files are not changed.', words(r.m)), T('Rewind')))) return;
      rewindConversation(s, r.m);
    });
    paint();
  });
}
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
// Deliverables: when a turn ends, what it changed in the project folder (start to end, commands included) goes on its
// last answer as a card; the files present_files handed over are marked.
async function noteDeliverables(s, turn) {
  const i = s.messages.findIndex((x) => x.id === turn);
  if (i < 0) return;
  const after = s.messages.slice(i + 1);
  const last = [...after].reverse().find((x) => x.role === 'assistant');
  if (!last) return;
  const net = await api(`/api/snapshots/net?sessionId=${encodeURIComponent(s.id)}&turn=${encodeURIComponent(turn)}`).catch(() => null);
  const d = deliverablesOf(net, after.filter((x) => x.role === 'tool').flatMap((x) => x.presentedFiles || []));
  if (!d) return;
  last.deliverables = d;
  touch(s);
  if (state.current?.id === s.id) renderMessages();
}
// The conversation part of a rewind: the chat goes back to just before this message (the rest kept as a branch) and
// the message waits in the box again, with its attachments.
function rewindConversation(s, m) {
  const i = s.messages.indexOf(m);
  if (i < 0) return;
  keepBranch(s, i);
  s.messages.splice(i);
  touch(s, true);
  if (state.current?.id === s.id) {
    state.editing = null;
    state.attachments = (m.attachments || []).map((a) => ({ ...a, id: uid() }));
    renderAttachments();
    setComposerText(m.content || '');
    renderMessages(); renderAuxPane(); renderTokenMeter();
  }
  toast(T('Rewound to your message'));
}

// ------------------------------------------------------------------ /context and /btw
// /context: what the next request would fill the context window with, part by part, built the way the agent loop
// builds it (systemPrompt, toolsFor, buildMessages). Estimates (about 3 characters per token): the provider counts
// exactly afterwards.
async function contextReport(s) {
  const model = modelInfo(s.model) || activeModel();
  if (!model) return T('No model available yet.');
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
  const fmt = (n) => Math.round(n).toLocaleString();
  const pct = (n) => `${Math.round((n / Math.max(1, limit)) * 1000) / 10}%`;
  const rows = [
    [T('Base instructions'), base], [T('Project rules and instructions'), parts.rules], [T('Your custom instructions'), parts.custom], [T('Memories ({0})', mems.length), parts.memories],
    [T('Summary of compacted messages'), parts.summary], [T('Kept word for word at compaction'), parts.kept], [T('Tools ready ({0})', tools.length), toolsTok], [T('Tools to load when needed ({0})', later.length), parts.catalog],
    [T('Your messages ({0})', count.user), sum.user], [T('AI replies ({0})', count.assistant), sum.assistant], [T('Tool results ({0})', count.tool), sum.tool], [T('Pictures ({0})', count.images), sum.images],
    [T('Room kept for the reply'), room],
  ].filter(([, n], i) => n > 0 || i === 0);
  const free = Math.max(0, limit - used);
  return [
    T('**Context for the next request** with {0}: about {1} of {2} tokens ({3}).', model.label || model.name, fmt(used), fmt(limit), pct(used)),
    '',
    `| ${T('Part')} | ${T('Tokens')} | ${T('Share')} |`, '|---|---:|---:|',
    ...rows.map(([label, n]) => `| ${label} | ${fmt(n)} | ${pct(n)} |`),
    `| **${T('Free')}** | **${fmt(free)}** | **${pct(free)}** |`,
    '',
    T('{0} until auto-compact. Estimates (about 3 characters per token); the provider counts exactly. Older tool results are shortened to one-line notes, and compaction folds the oldest messages into the summary.', tokensShort(untilCompact(used, limit))),
  ].join('\n');
}
// /btw: a side question about this chat, answered by its model from what was said, in a window. It is not added to
// the chat, and the chat's next request does not see it.
async function openBtw(s, question) {
  const model = modelInfo(s.model) || activeModel();
  if (!model) { toast('No model available yet. Add an API key in Settings → Models & keys, or start Ollama.', true); return; }
  const said = s.messages.filter((m) => (m.role === 'user' || (m.role === 'assistant' && m.content)) && !m.event).slice(-16)
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.role === 'user' ? userWords(m) : m.content).slice(0, 3000) || ' ' }));
  const sys = `You answer a quick side question about the conversation below, briefly and plainly. Use only what was said in it (and general knowledge); you have no tools. The side question is not part of the conversation.${s.summary ? `\n\nSummary of the earlier part of the conversation:\n${s.summary}` : ''}\n${aiLanguageLine(uiLang()) || ''}`;
  const ac = new AbortController();
  openModal(`<h2>Side question</h2><p class="sub notranslate">${esc(question)}</p><div class="md btw-answer notranslate" id="btw-answer"><span class="muted i18n-ui">${esc(T('Thinking…'))}</span></div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Not added to the chat.</p>
    <div class="modal-actions"><button class="btn" data-x="copy" disabled>Copy</button><button class="btn primary" data-x="close">Close</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => { ac.abort(); closeModal(); };
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') { ac.abort(); closeModal(); } };
  let answer = '';
  try { answer = await complete(model, [{ role: 'system', content: sys }, ...said, { role: 'user', content: question }], { signal: ac.signal }); }
  catch (e) { if (ac.signal.aborted) return; answer = ''; const box = $('#btw-answer'); if (box) box.innerHTML = `<span class="i18n-ui">${esc(T('Could not answer: {0}', e.message))}</span>`; return; }
  const box = $('#btw-answer');
  if (!box) return;
  box.innerHTML = md(String(answer || '').trim() || '…');
  const copy = $('#modal [data-x=copy]');
  if (copy) { copy.disabled = false; copy.onclick = () => { navigator.clipboard.writeText(answer); toast('Copied'); }; }
}

// ------------------------------------------------------------------ sending
// opts.queue: Enter or a pick from the / menu. While a reply is being written that never stops it: the message waits
// and is sent when the reply is done. Only the Stop button (or Esc) stops a reply.
// !command (public/shellescape.js): runs in the chat's folder through /api/shell-escape, which holds run_command's
// guards (the preset, the folders, Download Guard). No model call: the card shows the output, and the next turn
// reads it as a short note.
// Workspace trust (lib/trust.js): a folder with its own hooks, MCP servers, extensions, skills that run commands or
// a launch configuration asks once before any of them can run. Instructions alone (AGENTS.md…) do not ask.
// The server keeps the answer: permanently, until the app closes, or Restricted (no writes, no commands).
const trustAsked = new Set();
async function trustGate(s) {
  if (s.subagent || s.noFolder || !s.workspace || /^(ssh|wsl):\/\//i.test(s.workspace)) return;
  const k = wsKey(s.workspace);
  if (trustAsked.has(k)) return;
  const st = await api(`/api/trust?workspace=${encodeURIComponent(s.workspace)}`).catch(() => null);
  if (!st) return;
  trustAsked.add(k);
  const it = st.items || {};
  const parts = [it.mcpServers?.length && T('MCP servers: {0}', it.mcpServers.join(', ')), it.hooks && T('hooks (.comedy/hooks.json)'), it.extensions?.length && T('extensions: {0}', it.extensions.join(', ')),
    it.skillShellCommands?.length && T('skills that run commands: {0}', it.skillShellCommands.join(', ')), it.launchConfig && T('a launch configuration')].filter(Boolean);
  if (!st.needsPrompt || !parts.length) return;
  const choice = await new Promise((resolve) => {
    openModal(`<h2>${esc(T('Trust this project folder?'))}</h2>
      <p class="sub notranslate" style="overflow-wrap:anywhere">${esc(s.workspace)}</p>
      <p>${esc(T('This folder contains project settings that can run commands on this PC: {0}. Only trust folders you trust.', parts.join('; ')))}</p>
      <div class="help">${esc(T('Restricted (read-only): the AI can read the folder, but it cannot change files or run commands there, and none of the folder’s own settings start.'))}</div>
      <div class="modal-actions"><button class="btn" data-t="restricted">${esc(T('Restricted (read-only)'))}</button><div class="spacer"></div><button class="btn" data-t="session">${esc(T('Trust for this session'))}</button><button class="btn primary" data-t="trusted">${esc(T('Trust permanently'))}</button></div>`, (el) => {
      el.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { closeModal(); resolve(b.dataset.t); });
    });
  });
  const body = choice === 'restricted' ? { workspace: s.workspace, state: 'restricted', persist: false } : { workspace: s.workspace, state: choice };
  const r = await api('/api/trust', { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ error: e.message }));
  if (r.error) toast(r.error, true);
  else if (choice !== 'restricted') { state.custWs = null; loadMcpTools(s.workspace, { wait: 0 }).catch(() => {}); } // its skills, rules and MCP servers load now
}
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
      r = a?.id ? await post({ approval: a.id }) : { ok: false, error: T('It did not work.') };
    } else r = { ok: false, declined: true };
  }
  if (r.declined) { s.messages = s.messages.filter((x) => x !== m); $('#input').value = `!${command}`; autosize(); renderMessages(); return; }
  if (r.ok) {
    m.shell = { command, code: r.code ?? null, ms: r.ms || 0, ...(r.timedOut ? { timedOut: true } : {}), stdout: String(r.stdout || '').slice(0, 20000), stderr: String(r.stderr || '').slice(0, 20000) };
    m.content = shellContextNote({ command, stdout: r.stdout, stderr: r.stderr, code: r.code, timedOut: r.timedOut });
  } else {
    m.shell = { command, error: r.error || T('It did not work.') };
    m.content = `[Shell] $ ${command}\nnot run: ${m.shell.error}`;
  }
  touch(s, true); renderMessages();
}
async function send(opts = {}) {
  const s = state.current;
  if (!s) return;
  clearGhost();
  const input = $('#input');
  if (isRunning(s.id)) {
    if (opts.queue !== true && !opts.steer) { stopRun(s.id); return; }
    const waiting = input.value.trim();
    if (!waiting) return;
    // Ctrl+Enter, "/steer …" or "/inject …" reach the running turn at its next step (public/steering.js): no Stop.
    const d = parseDelivery(waiting) || (opts.steer ? { kind: 'steer', text: waiting } : null);
    if (d) {
      if (!d.text) { toast(T('/steer or Ctrl+Enter: the AI reads it at its next step. /inject: context only.')); return; }
      const run = state.running.get(s.id);
      (run.steer ||= []).push(d);
      input.value = ''; hideSlash(); updateComposer(); keepDraft();
      toast(d.kind === 'inject' ? 'Added: the AI reads it as context at its next step.' : 'Steering: the AI reads it at its next step.');
      return;
    }
    const list = (state.queued ||= new Map()).get(s.id) || [];
    list.push(waiting);
    state.queued.set(s.id, list);
    input.value = ''; hideSlash(); updateComposer(); keepDraft();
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
  if (state.attachments.some((a) => a.loading)) { toast('Hold on, still reading your files…'); return; }
  if (!text && !state.attachments.length) return;
  const rawInput = text;
  const bang = state.attachments.length ? null : parseShellEscape(text);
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
  const skill = viaMcp ? null : findSkill(text);
  if (skill) {
    const extra = text.slice(skill.name.length + 1).trim();
    // $ARGUMENTS in a command is what follows the command.
    text = /\$ARGUMENTS\b/.test(skill.prompt) ? skill.prompt.replace(/\$ARGUMENTS\b/g, () => extra) : extra ? `${skill.prompt}\n\n${extra}` : skill.prompt;
    memText = extra;
  } else if (text.startsWith('/') && !state.attachments.length) {
    const slashRes = await runSlash(text);
    if (slashRes === true) { input.value = ''; autosize(); hideSlash(); keepDraft(); return; }
    if (typeof slashRes === 'string' && slashRes) { text = slashRes; memText = rawInput.replace(/^\/\S*\s*/, ''); }
  }
  if (!activeModel()) { toast('No model available yet. Add an API key in Settings → Models & keys, or start Ollama.', true); return; }

  await trustGate(s); // a folder with its own hooks, MCP servers or extensions asks once (lib/trust.js)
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
  const wasEditing = !!state.editing;
  if (state.editing) {
    const i = s.messages.findIndex((m) => m.id === state.editing);
    if (i >= 0) await rewindChat(s, state.editing, { offer: true }); // the files the old answers changed can go back too
    if (i >= 0) { keepBranch(s, i); s.messages.splice(i); } // the old version stays, as a branch
    state.editing = null;
  }
  const model = activeModel();
  const isBlindVisual = (a) => !hasCap(model, 'vision') && (a.kind === 'image' || (a.kind === 'video' && a.frames?.length));
  const atts = state.attachments.map(({ loading, progress, ...a }) => (isBlindVisual(a) ? { ...a, vision: visionOn(a, s) } : a));
  // Each picture keeps the number it is sent with (Image 1, Image 2…), whatever happens to earlier messages later.
  const picNos = numberImages(s.messages, atts);
  for (const a of atts) if (a.kind === 'image') a.no = picNos.get(a);
  if (atts.some(isBlindVisual)) {
    toast(atts.some((a) => isBlindVisual(a) && !a.vision)
      ? `${model.name} can’t see images. Turn on built-in vision on the attachment, or pick a model with the “vision” badge.`
      : `${model.name} can’t see images, so Comedy Harness’s built-in vision will describe them (not 100% accurate).`);
  }
  s.messages.push({ id: uid(), role: 'user', content: text, attachments: atts, ts: Date.now(), ...(memText !== undefined && memText !== text ? { memText } : {}), ...(hookNote.length ? { hookNote: hookNote.join('\n\n').slice(0, 8000) } : {}), ...(localNote ? { localNote } : {}) });
  s.model ||={ provider: model.provider, name: model.name };
  noteModelUsed(model); // the next new chat starts with it
  state.attachments = [];
  input.value = ''; autosize(); renderAttachments(); hideSlash();
  if (wasEditing) restoreDraft(s); else dropDraft(s.id); // sent: nothing left to keep (after an edit, your parked draft comes back)
  touch(s, true);
  follow.on = true; // sending brings you back to the bottom, and the reply is followed from there
  renderMessages();
  await runTurn(s);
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
  if (state.attachments.length) renderAttachments(); // warnings depend on the chosen model
  const queued = s && state.queued?.get(s.id);
  const firstQ = queued?.[0] || '';
  const shortQ = firstQ.length > 40 ? `${firstQ.slice(0, 40)}…` : firstQ;
  $('#hint-text').textContent = state.editing ? 'Editing a message: sending replaces it and everything after it · Esc to cancel'
    : running && queued?.length > 1 ? T('Queued: “{0}” and {1} more send when this reply is done · ↑ edits the last · Esc stops the reply', shortQ, queued.length - 1)
    : running && queued?.length ? T('Queued: “{0}” sends when this reply is done · ↑ edits it · Esc stops the reply', shortQ)
    : running && state.running.get(s.id)?.steer?.length ? T('Steering: “{0}” reaches the AI at its next step · Esc stops the reply', shortText(userSteerText(state.running.get(s.id).steer)))
    : running ? 'Working… Esc heckles it off stage · Enter queues your next message · Ctrl+Enter steers it now'
    : s && state.injected?.get(s.id)?.length ? T('Context kept for your next message: “{0}”', shortText(userSteerText(state.injected.get(s.id))))
      : s?.messages.length ? 'Enter to send · Shift+Enter for a new line' : 'Enter to send · drop files anywhere · / for actions · @ for files, skills, rules, chats';
}

// ------------------------------------------------------------------ slash commands
const SLASH = [
  ['/new', 'Start a new conversation'], ['/compact', 'Summarize older messages to free up context. Add what to keep: /compact <focus>'], ['/handoff', 'Start a new chat from a short brief of this one: /handoff <next goal>'], ['/mode', 'Switch mode, your own ones too: /mode <name>'], ['/tree', 'The branches of this chat: switch to one, or carry a summary over'], ['/rewind', 'Undo the AI’s file changes back to a message'], ['/context', 'What fills the context window, part by part'], ['/btw', 'A side question about this chat (not added to it)'], ['/steer', 'While the AI works: it reads this at its next step, no Stop (Ctrl+Enter)'], ['/inject', 'Context for the AI’s next step, or your next message, without a turn of its own'], ['/j', 'Joking: the joke and pun helper reads this message (/j or /hj anywhere in it)'], ['/fast', 'Fast mode: the fast model from Settings, or thinking off (again: back)'], ['/recap', 'A short recap of this chat: what was done and what is left'], ['/insights', 'A report on your chats: activity, tools, models, projects'], ['/bg', 'Hand a task to a background agent: it works on its own (see the Agents tab)'], ['/cost', 'Tokens used in this chat (and the cost, when the provider reports it)'],
  ['/plan', 'Switch to Plan mode'], ['/agent', 'Switch to Agent mode'], ['/goal', 'Autonomous multi-step Goal mode (optional prompt)'],
  ['/boost', 'High-rigor deep reasoning Boost mode (optional prompt)'], ['/grill-me', 'Interactive architecture/design interview to resolve decisions'],
  ['/browser', 'Open Interactive Browser pane or navigate URL'],
  ['/learn', 'Save reusable lessons or SKILL.md from this session'], ['/schedule', 'Schedule a recurring automation'],
  ['/customizations', 'Open Customizations (Skills, Rules, REA, MCP)'], ['/workflow', 'Run a saved workflow: /workflow name (no name: list them)'], ['/e2e', 'End-to-end tests: /e2e runs them, /e2e what to test writes one'], ['/terminal', 'Open a terminal in the working folder (Terms tab)'], ['/skill-doctor', 'Check every skill: what is wrong or worth knowing'], ['/projects', 'Add or manage Project workspaces'],
  ['/rea', 'Reverse Engineer Anything: inspect an app, file or page (no text: the REA tab)'],
  ['/ide', 'Open current Project in IDE / Explorer'], ['/chat', 'Switch to Chat mode (no file/cmd tools)'],
  ['/think', 'Thinking: /think off|on|low|medium|high'], ['/title', 'Rename this chat: /title New name'],
  ['/export', 'Download this chat (JSON, re-importable)'], ['/md', 'Download this chat as Markdown'],
  ['/folder', 'Change the working folder'], ['/models', 'Manage local Ollama models'],
  ['/cli', 'Open the terminal CLI in a new window (same chats)'],
  ['/roll', 'Roll dice: /roll d20, /roll 2d6+3 (no type = asks which die)'], ['/flip', 'Flip a coin: /flip, /flip 5'],
  ['/ratio', 'Picture and video shape for this chat: /ratio 16:9, /ratio 9:16, /ratio default'], ['/calc', 'Exact calculator: /calc 15% of 240'], ['/palette', 'Color palette of the attached images'], ['/ocr', 'Read the text in the attached images'],
  ['/ppt', 'Build a PowerPoint: /ppt topic'], ['/doc', 'Build a Word document: /doc topic'], ['/sheet', 'Build an Excel spreadsheet: /sheet what it tracks'],
  ['/note', 'Obsidian note: /note topic, /note add "text" to Note, /note link A and B, /note search word'], ['/vault', 'Choose your Obsidian vault (Settings → Obsidian)'],
  ['/joke', 'Tell a joke (no tokens spent)'],
  ['/env', 'Environments: folders, worktrees and remote machines'], ['/pr', 'GitHub pull requests: /pr, /pr 12, /pr issues|actions|repos'], ['/autofix-pr', 'Watch this branch’s PR and fix failing checks by itself: /autofix-pr [number]'],
  ['/loop', 'Repeat a prompt: /loop 5m prompt, /loop list, /loop stop [id|all]'], ['/fork', 'Fork this chat into a new one'], ['/branch', 'Git branches: /branch opens them, /branch name switches'],
  ['/diff', 'Show the changed files (Files tab)'], ['/add-dir', 'Let this chat work in another folder too: /add-dir [path]'], ['/doctor', 'Setup check: tools, Git, GitHub and environments'],
  ['/focus', 'Focus mode on or off (Alt+Shift+F)'], ['/code-review', 'Review the changes for bugs'], ['/security-review', 'Audit the changes for security problems'],
  ['/simplify', 'Review recently changed code for clarity'], ['/verify', 'Verify the project end to end'], ['/init', 'Create or update the project instructions file'],
  ['/deep-research', 'Research a question in depth: /deep-research topic'], ['/copy', 'Copy the last reply'], ['/status', 'Model, mode, folder, branch, PR watch and loops'],
  ['/rename', 'Rename this chat: /rename New name'], ['/clear', 'Start a new conversation'], ['/reload-skills', 'Reload skills and customizations'],
  ['/help', 'Show commands'],
];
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
  const [cmd, ...rest] = text.split(/\s+/);
  const arg = rest.join(' ').trim();
  const s = state.current;
  switch (cmd) {
    case '/new': case '/clear': newChat(); return true;
    case '/cli': openCli(); return true;
    case '/env': case '/environments': openEnvironments(s); return true;
    case '/doctor': openDoctor(s); return true;
    case '/focus': toggleFocusMode(); return true;
    case '/fork':
      if (!s.messages.length) { toast(T('Nothing to fork yet.')); return true; }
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
        s.messages.push({ id: uid(), role: 'assistant', content: `**${T('Loops in this chat')}**\n\n${loops.map((l) => `- \`${l.id}\` · ${l.interval} · ${l.runs}/${l.maxRuns} — ${l.prompt.replace(/\s+/g, ' ').slice(0, 120)}`).join('\n')}\n\n${T('Stop one with /loop stop id, or all with /loop stop all.')}`, toolCalls: [], model: { name: 'loop' }, ts: Date.now(), direct: true });
        touch(s); renderMessages(); return true;
      }
      if (sub === 'stop') {
        const n = stopSessionLoop(more[0] || 'all', s.id);
        toast(n ? T('Stopped {0} loops', n) : T('No loop to stop.'));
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
      if (!arg) { state.auxTab = 'files'; $('#side-panel').classList.remove('hidden'); renderAuxPane(); return true; }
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
    case '/diff': state.auxTab = 'files'; $('#side-panel').classList.remove('hidden'); renderAuxPane(); return true;
    case '/add-dir': {
      let p = arg.replace(/^["']|["']$/g, '');
      if (!p) {
        const picked = await pickFolderNative(s.workspace || '', 'folder');
        if (picked === undefined) { toast(T('Put the folder’s path after the command: /add-dir path')); return true; }
        if (!picked) return true;
        p = picked;
      }
      if (normWs(p) === normWs(s.workspace) || (s.addedFolders || []).some((x) => normWs(x) === normWs(p))) { toast(T('This chat already works in {0}', p)); return true; }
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
      if (!last) { toast(T('No assistant reply to copy yet.')); return true; }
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
        ...(s.addedFolders?.length ? [`- **${T('Extra folders')}:** ${s.addedFolders.map((x) => `\`${x}\``).join(', ')}`] : []),
        ...(branch ? [`- **${T('Branch')}:** \`${branch}\``] : []),
        `- **${T('PR watch')}:** ${watch ? `#${watch.number}${watch.autoFix ? ` · ${T('auto-fix')}` : ''}${watch.autoArchive ? ` · ${T('auto-archive')}` : ''}${{ pass: ` · ${T('Checks passing')}`, fail: ` · ${T('Checks failing')}`, pending: ` · ${T('Checks running')}` }[watch.checks?.overall] || ''}` : T('off')}`,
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
      const cost = typeof u?.cost === 'number' ? '' : local ? '\n\nA local model: nothing to pay.' : est > 0 ? `\n\n${T('Cost: about ${0}, from the price list (Settings → Models & keys → Prices & spending).', est.toFixed(4))}`
        : `\n\nCost: ${PROVIDER_MAP[m?.provider]?.name || 'this provider'} does not report it, and there is no price for this model. Add one, or turn on the models.dev catalog in Settings → Models & keys → Prices & spending. The provider’s own dashboard has the real figure.`;
      const byModelEntries = Object.entries(s.usageByModel || {});
      const byModelLines = byModelEntries.length > 1 || (byModelEntries.length === 1 && isVirtualModel(s.model))
        ? ['- By model:', ...byModelEntries.map(([k, v]) => `  - \`${k}\`: ${usageLine(v)}`)]
        : [];
      const lines = u?.calls ? [`**This chat:** ${usageLine(u)}`, `- Sent to the model: ${u.prompt.toLocaleString()} tokens${u.cached ? `, of which ${u.cached.toLocaleString()} came from the provider's cache` : ''}`, `- Written by the model: ${u.completion.toLocaleString()} tokens`, ...byModelLines, `- Helpers count toward this chat. Titles and summaries are not counted.`] : ['**This chat:** no model calls yet (or they were made before usage was counted).'];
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
      setMode('goal'); toast('Goal mode enabled'); return arg ? arg : true;
    case '/boost':
      setMode('boost'); toast('Boost mode enabled'); return arg ? arg : true;
    case '/grill-me':
      setMode('agent');
      return `Use find_guide("grill-me") to interview me thoroughly before building${arg ? ` about: ${arg}` : ''}. Ask one focused question at a time with ask_user until decisions are clear.`;
    case '/browser':
      state.auxTab = 'browser'; $('#side-panel').classList.remove('hidden');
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
      return `Use find_guide("reverse-engineer-anything") or reflection or review what we learned in this session${arg ? ` (${arg})` : ''} and persist reusable conventions via create_skill or remember (ask me first if creating workspace files).`;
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
    case '/recap': openBtw(s, RECAP_QUESTION); return true;
    case '/bg': {
      if (!arg) { toast(T('Say what it should do: /bg run the tests and fix what fails')); return true; }
      const m = activeModel();
      const r = await api('/api/bg', { method: 'POST', body: JSON.stringify({ prompt: arg, workspace: s.noFolder ? '' : s.workspace, model: m ? `${m.provider}:${m.name}` : '', permission: permOf(s) }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) { toast(r.error, true); return true; }
      toast(T('Background agent started: {0}', r.agent.title));
      state.auxTab = 'subagents'; $('#side-panel').classList.remove('hidden'); renderAuxPane();
      return true;
    }
    case '/insights': {
      const r = await api(`/api/insights?days=${Number(arg) || 30}`).catch(() => null);
      if (!r) { toast('Could not read the chats.', true); return true; }
      let themes = '';
      const model = activeModel();
      if (model && r.titles.length >= 3) { try { themes = (await complete(model, [{ role: 'system', content: 'You summarize what a person used an AI assistant for, from the titles of their chats. Answer with 3 to 5 short bullet points, in the language of the titles. No preamble.' }, { role: 'user', content: r.titles.join('\n') }])).trim(); } catch { /* the counts are enough */ } }
      const tel = await api(`/api/telemetry?sessionId=${encodeURIComponent(s.id)}&limit=200`).catch(() => null);
      const waterfall = tel?.waterfall?.length ? `\n\n**${T('Timing waterfall')}** (${T('this chat, its last turns')})\n\n\`\`\`\n${tel.textWaterfall}\n\`\`\`` : '';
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
    case '/title': case '/rename':
      if (arg) { s.title = arg.slice(0, 120); touch(s, true, true); renderHeader(); }
      else if (s.messages.length) renameSession(s.id);
      else toast(T('Use it like this: {0} New name', cmd));
      return true;
    case '/export': {
      if (!s.messages.length) { toast('Nothing to export yet.'); return true; }
      const words = String(arg || '').toLowerCase().split(/\s+/);
      const format = words.includes('html') ? 'html' : words.some((w) => w === 'md' || w === 'markdown') ? 'md' : 'json';
      await exportSessions([s.id], false, { format, sanitize: words.includes('redact') });
      return true;
    }
    case '/md': exportMarkdown(s); return true;
    case '/folder': chooseFolder(s); return true;
    case '/models': openModels(); return true;
    case '/joke': s.messages.push({ id: uid(), role: 'assistant', content: pick(JOKES), toolCalls: [], model: { name: 'the warm-up act' }, ts: Date.now() }); touch(s); renderMessages(); return true;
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
    case '/help': s.messages.push({ id: uid(), role: 'assistant', content: `**${T('Commands')}**\n\n${SLASH.map(([c, d]) => `- \`${c}\` — ${T(d)}`).join('\n')}\n\n**${T('Mentions:')}** \`@file\`, \`@folder/\`, \`@skill:name\`, \`@rule:name\`, \`@chat:name\`, \`@terminal\`\n\n**${T('Shortcuts:')}** ${T('Ctrl+N new chat · Ctrl+K search · Esc stop')}`, toolCalls: [], model: { name: 'help' }, ts: Date.now() }); touch(s); renderMessages(); return true; // written in the app's language (a reply's text is never translated afterwards)
    default: return false;
  }
}
let mentionSeq = 0;
// Where a skill comes from, as the user reads it.
const SOURCE_LABEL = { builtin: 'built-in', 'built-in': 'built-in', workspace: 'project', antigravity: 'Antigravity', user: 'yours' };
const sourceLabel = (src) => SOURCE_LABEL[src] || src || '';
// The AI's own tools as slash commands: built-in skills, listed on the Skills page next to the saved prompts.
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
  const lines = [`**${T('Skill check-up')}**: ${T('{0} skills, {1} findings ({2} problems).', r.skills, (r.findings || []).length, problems)}`, ''];
  for (const [name, list] of by) lines.push(`- \`${name}\``, ...list.map((f) => `  - **${LEVEL[f.level] || f.level}:** ${T(f.text, ...(f.args || []))}`));
  if (!by.size) lines.push(T('Every skill looks fine.'));
  s.messages.push({ id: uid(), role: 'assistant', content: lines.join('\n'), toolCalls: [], model: { name: 'skill-doctor' }, ts: Date.now() });
  touch(s); renderMessages();
}
const TOOL_SKILLS = ['/note', '/vault', '/roll', '/flip', '/calc', '/palette', '/ocr', '/ppt', '/doc', '/sheet'];
const toolSkills = () => TOOL_SKILLS.map((c) => SLASH.find(([x]) => x === c)).filter(Boolean);
const allCommands = () => [...SLASH.map(([c, d]) => [c, d, TOOL_SKILLS.includes(c)]), ...(state.settings.skills || []).map((k) => [`/${k.name}`, k.description || 'Saved prompt', true]),
  ...(state.customizations?.pluginCommands || []).map((k) => [`/${k.name}`, k.description || T('A command from the plugin {0}', k.plugin), true]),
  ...[...(state.modCommands || new Map())].map(([c, x]) => [`/${c}`, x.description || T('A command from the mod {0}', x.mod), false]),
  ...(state.current ? extCommandsOf(state.current).map((c) => [`/${c.name}`, c.description || '', false]) : []),
  ...(state.current ? mcpPromptList(state.current.workspace).map((p) => [mcpPromptCmd(p), p.description || T('A prompt from the MCP server {0}', p.server), false]) : [])];
// MCP servers' prompts as commands: /mcp__<server>__<prompt> (lib/mcpservers.js mcpPrompts), per folder, read again
// every 30 seconds at most.
const mcpPromptCache = new Map(); // folder -> { at, list }
function mcpPromptList(ws) {
  const k = wsKey(ws); const have = mcpPromptCache.get(k);
  if (!have || Date.now() - have.at > 30000) {
    mcpPromptCache.set(k, { at: Date.now(), list: have?.list || [] });
    api(`/api/mcp/prompts?workspace=${encodeURIComponent(ws || '')}`).then((r) => { mcpPromptCache.set(k, { at: Date.now(), list: r.prompts || [] }); if (/^\/\S*$/.test($('#input').value)) showSlash(); }).catch(() => {});
  }
  return have?.list || [];
}
const mcpPromptCmd = (p) => `/mcp__${p.slug}__${String(p.name).replace(/[^\w-]+/g, '_')}`;
// The prompt's text for "/mcp__server__prompt …": its arguments as key=value, or the words in order (the last one
// takes the rest); missing required ones are asked for. null: not an MCP prompt; '': nothing to send.
async function mcpPromptText(s, text) {
  const m = String(text).match(/^(\/mcp__[\w-]+?__\S+)(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  const p = mcpPromptList(s.workspace).find((x) => mcpPromptCmd(x) === m[1]);
  if (!p) { toast(T('There is no MCP prompt called {0} here.', m[1]), true); return ''; }
  const rest = (m[2] || '').trim();
  const params = p.arguments || [];
  const args = {};
  if (/(^|\s)[\w-]+=/.test(rest)) for (const [, k, v1, v2] of rest.matchAll(/([\w-]+)=(?:"([^"]*)"|(\S+))/g)) args[k] = v1 ?? v2;
  else if (rest) { const words = rest.split(/\s+/); params.forEach((a, i) => { if (i < words.length) args[a.name] = i === params.length - 1 ? words.slice(i).join(' ') : words[i]; }); }
  const missing = params.filter((a) => a.required && !args[a.name]);
  if (missing.length) {
    const v = await formDialog(m[1], missing.map((a) => ({ key: a.name, label: a.description ? `${a.name}: ${a.description}` : a.name, required: true })), T('Use'));
    if (!v) return '';
    Object.assign(args, v);
  }
  const r = await api('/api/mcp/prompt', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, server: p.server, name: p.name, args }) }).catch((e) => ({ error: e.message }));
  if (r.error || !r.text) { toast(T('The MCP prompt did not load: {0}', r.error || T('it was empty')), true); return ''; }
  return r.text;
}
function findSkill(text) {
  const cmd = text.split(/\s+/)[0];
  if (!cmd.startsWith('/')) return null;
  return (state.settings.skills || []).find((k) => `/${k.name}` === cmd) || (state.customizations?.pluginCommands || []).find((k) => `/${k.name}` === cmd) || null;
}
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
  const at = v.slice(0, input.selectionStart).match(/(^|\s)@([^\s@]*)$/);
  if (at && state.current) { showMentions(at[2]); return; }
  if (!/^\/\S*$/.test(v)) { hideSlash(); return; }
  mentionSeq++;
  const items = allCommands().filter(([c]) => c.startsWith(v));
  if (!items.length) { hideSlash(); return; }
  menu.innerHTML = items.map(([c, d, skill], i) => `<div class="m-item ${i === 0 ? 'sel' : ''}" data-cmd="${esc(c)}"><span><b>${esc(c)}</b></span>${skill ? '<span class="badge skill">skill</span>' : ''}<small>${esc(d)}</small></div>`).join('');
  menu.classList.remove('hidden');
}
async function showMentions(q) {
  const seq = ++mentionSeq;
  const menu = $('#slash-menu');
  const needle = String(q || '').toLowerCase();
  const s = state.current;
  let fsRes = { files: [], folders: [] };
  if (s.mode !== 'chat' && !needle.startsWith('skill:') && !needle.startsWith('rule:') && !needle.startsWith('chat:')) {
    try { fsRes = await api('/api/fs/files', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, q: needle }) }); } catch { /* ignore */ }
  }
  if (seq !== mentionSeq) return;
  const cust = state.customizations || { skills: [], rules: [] };
  const skillNeedle = needle.startsWith('skill:') ? needle.slice(6) : needle;
  const ruleNeedle = needle.startsWith('rule:') ? needle.slice(5) : needle;
  const chatNeedle = needle.startsWith('chat:') ? needle.slice(5) : needle;
  const skills = (cust.skills || []).filter((k) => !skillNeedle || k.name.toLowerCase().includes(skillNeedle)).slice(0, needle.startsWith('skill:') ? 20 : 6); // all of them once you type @skill:
  const rules = (cust.rules || []).filter((r) => !ruleNeedle || r.name.toLowerCase().includes(ruleNeedle)).slice(0, 4);
  const chats = (state.sessions || []).filter((x) => x.id !== s.id && (!chatNeedle || (x.title || '').toLowerCase().includes(chatNeedle))).slice(0, 4);
  // @terminal: the last lines of one of your terminals (the Terms pane), ANSI codes removed (lib/terms.js recent).
  const termNeedle = needle.startsWith('terminal:') ? needle.slice(9) : needle;
  const wantTerms = !needle || 'terminal'.startsWith(needle) || needle.startsWith('terminal');
  const terms = wantTerms ? ((await api('/api/terms').catch(() => null))?.terms || []).filter((t) => !needle.startsWith('terminal:') || !termNeedle || String(t.name || t.id).toLowerCase().includes(termNeedle)).slice(0, 5) : [];
  if (seq !== mentionSeq) return;

  const sections = [];
  if (fsRes.folders?.length) sections.push(`<div class="m-group">Folders</div>${fsRes.folders.slice(0, 5).map((d) => `<div class="m-item" data-mtype="folder" data-mval="${esc(d)}"><span>${ic('folder', 'inl')} ${esc(d)}</span></div>`).join('')}`);
  if (fsRes.files?.length) sections.push(`<div class="m-group">Files in ${esc(wsName(s.workspace))}</div>${fsRes.files.map((f) => `<div class="m-item" data-mtype="file" data-mval="${esc(f)}"><span class="notranslate">${esc(f)}</span></div>`).join('')}`);
  if (skills.length) sections.push(`<div class="m-group">Skills (@skill:)</div>${skills.map((k) => `<div class="m-item" data-mtype="skill" data-mval="${esc(k.name)}"><span class="notranslate">${ic('zap', 'inl')} skill:${esc(k.name)}</span><small class="notranslate" data-tip="${esc(k.description || '')}">${esc(k.description || '')}</small></div>`).join('')}`);
  if (rules.length) sections.push(`<div class="m-group">Rules (@rule:)</div>${rules.map((r) => `<div class="m-item" data-mtype="rule" data-mval="${esc(r.name)}"><span>${ic('bookmark', 'inl')} rule:${esc(r.name)}</span></div>`).join('')}`);
  if (terms.length) sections.push(`<div class="m-group">${esc(T('Terminals (@terminal)'))}</div>${terms.map((t) => `<div class="m-item" data-mtype="terminal" data-mval="${esc(t.id)}" data-mlabel="${esc(t.name || t.id)}"><span class="notranslate">${ic('terminal', 'inl')} terminal:${esc(t.name || t.id)}</span>${t.cwd ? `<small class="notranslate">${esc(t.cwd)}</small>` : ''}</div>`).join('')}`);
  if (chats.length) sections.push(`<div class="m-group">Past Chats (@chat:)</div>${chats.map((c) => `<div class="m-item" data-mtype="chat" data-mval="${esc(c.id)}" data-mlabel="${esc(c.title || 'Untitled')}"><span class="notranslate">${ic('layers', 'inl')} chat:${esc(c.title || 'Untitled')}</span></div>`).join('')}`);

  if (!sections.length) { menu.classList.add('hidden'); return; }
  menu.innerHTML = sections.join('');
  $('.m-item', menu)?.classList.add('sel');
  menu.classList.remove('hidden');
}
function hideSlash() { mentionSeq++; $('#slash-menu').classList.add('hidden'); }
async function pickMention(itemOrPath) {
  const el = typeof itemOrPath === 'string' ? null : itemOrPath;
  const mtype = el ? el.dataset.mtype : 'file';
  const mval = el ? el.dataset.mval : itemOrPath;
  const tagText = mtype === 'skill' ? `skill:${mval}` : mtype === 'rule' ? `rule:${mval}` : mtype === 'chat' ? `chat:${(el?.dataset.mlabel || mval).replace(/\s+/g, '_')}` : mtype === 'terminal' ? `terminal:${(el?.dataset.mlabel || mval).replace(/\s+/g, '_')}` : mval;
  const input = $('#input');
  const pos = input.selectionStart;
  const before = input.value.slice(0, pos).replace(/@([^\s@]*)$/, `@${tagText} `);
  input.value = before + input.value.slice(pos);
  input.selectionStart = input.selectionEnd = before.length;
  hideSlash(); input.focus(); autosize();

  // @folder/: the folder's listing goes with the message (as with Add folder), not only its name.
  if (mtype === 'folder') {
    const s = state.current;
    if (s?.workspace && mval) await attachFolder(`${s.workspace.replace(/[\\/]+$/, '')}\\${String(mval).replace(/[\\/]+$/, '').replace(/\//g, '\\')}`);
    return;
  }
  if (mtype === 'skill') {
    const k = (state.customizations?.skills || []).find((x) => x.name === mval);
    if (k && !state.attachments.some((a) => a.name === `skill:${mval}`)) {
      state.attachments.push({ id: uid(), name: `skill:${mval}`, mime: 'text/markdown', kind: 'text', text: String(k.content || '').slice(0, MAX_TEXT) });
      renderAttachments();
    }
    return;
  }
  if (mtype === 'rule') {
    const r = (state.customizations?.rules || []).find((x) => x.name === mval);
    if (r && !state.attachments.some((a) => a.name === `rule:${mval}`)) {
      state.attachments.push({ id: uid(), name: `rule:${mval}`, mime: 'text/markdown', kind: 'text', text: String(r.content || '').slice(0, MAX_TEXT) });
      renderAttachments();
    }
    return;
  }
  if (mtype === 'terminal') {
    const r = await api(`/api/terms/recent?id=${encodeURIComponent(mval)}&lines=120`).catch((e) => ({ ok: false, error: e.message }));
    if (!r.ok) { toast(r.error || T('That terminal has nothing to show yet.'), true); return; }
    const name = `terminal:${r.name || mval}`;
    state.attachments = state.attachments.filter((a) => a.name !== name); // the newest lines replace an older copy
    state.attachments.push({ id: uid(), name, mime: 'text/plain', kind: 'text', text: `[The last ${r.returnedLines} of ${r.totalLines} lines of the user's terminal "${r.name || mval}"${r.cwd ? ` in ${r.cwd}` : ''}${r.truncated ? ', cut short' : ''}]\n${r.text}`.slice(0, MAX_TEXT) });
    renderAttachments();
    return;
  }
  if (mtype === 'chat') {
    try {
      const chat = state.loaded.get(mval) || await api(`/api/sessions/${encodeURIComponent(mval)}`);
      const excerpt = (chat.messages || []).filter((m) => m.role !== 'tool').slice(-10).map((m) => `${m.role.toUpperCase()}: ${(m.content || '').slice(0, 600)}`).join('\n\n');
      state.attachments.push({ id: uid(), name: `chat:${chat.title || mval}`, mime: 'text/plain', kind: 'text', text: excerpt.slice(0, MAX_TEXT) });
      renderAttachments();
    } catch (e) { toast(`Couldn’t attach chat: ${e.message}`, true); }
    return;
  }
  if (state.attachments.some((a) => a.name === mval)) return;
  try {
    const { text } = await api('/api/fs/read', { method: 'POST', body: JSON.stringify({ workspace: state.current.workspace, path: mval }) });
    state.attachments.push({ id: uid(), name: mval, mime: 'text/plain', kind: 'text', text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n…[truncated]` : text });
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
  if (msgs.length < 4) { toast('Not much to compact yet.'); return; }
  if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return; }
  toast('Compacting… squeezing the conversation into a tiny clown car.');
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
  const limit = contextLimit(model);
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
    if (ev) { s.messages.splice(s.messages.indexOf(ev), 1); document.getElementById(`m-${ev.id}`)?.remove(); }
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
  ev.content = `Compacted automatically: ${folded.length} older message${folded.length === 1 ? '' : 's'} folded into a summary to free context (about ${Math.round(need / 1000)}k → ${Math.round(after / 1000)}k of ${Math.round(limit / 1000)}k tokens)${by === 'digest' ? '; the model could not write a summary, so it is a plain list of what happened' : ''}`;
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
  if (used < contextLimit(model) * 0.6) return;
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
const DOC_EXT = /\.(pdf|docx|pptx|xlsx|odt|odp)$/i;
const MAX_TEXT = 120000;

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
async function extractVideoFrames(file, { maxFrames = 8, maxSide = 768, quality = 0.8, timeoutMs = 15000, plugin = false, onProgress = null } = {}) {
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

    const dims = fitFrameSize(width, height, maxSide);
    if (!dims.width || !dims.height) return { duration, width, height, frames: [] };

    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { duration, width, height, frames: [] };

    const frames = [];
    const plan = plugin ? frameTimes(rawDur) : null;
    const timestamps = plan ? plan.times : videoFrameTimestamps(rawDur, maxFrames);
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
        try { video.currentTime = t; } catch { break; }
        if (!(await waitSeek)) break;
      }
      if (video.readyState < 2 && remaining() > 0) {
        if (!(await waitEvent(video, ['loadeddata', 'canplay'], ['error'], remaining()))) break;
      }
      if (video.readyState < 2) break;
      try {
        ctx.drawImage(video, 0, 0, dims.width, dims.height);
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
        const { text } = await api('/api/extract', { method: 'POST', body: JSON.stringify({ name: file.name, data: await fileToBase64(file) }) });
        if ((file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) && !String(text || '').trim()) throw new Error('no text to read in it'); // a scanned PDF
        a.kind = 'text'; a.text = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n…[truncated]` : text;
      } else if (file.type.startsWith('text/') || TEXT_EXT.test(file.name) || file.size < 2e6) {
        const text = await file.text();
        if (/\u0000/.test(text.slice(0, 5000))) throw new Error('looks like a binary file');
        a.kind = 'text'; a.text = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n…[truncated]` : text;
      } else throw new Error('unsupported file type');
      a.loading = false; delete a.progress;
    } catch (e) {
      if (list.includes(a)) list.splice(list.indexOf(a), 1);
      toast(`Couldn’t attach ${file.name}: ${e.message}`, true);
    }
    shown();
  }
}
// "Add folder" in the + menu: the folder goes with your message as a list of what is in it (big generated folders
// such as node_modules left out), and the AI may read the files in it for the rest of this chat without asking.
async function addFolder() {
  const s = state.current; if (!s) return;
  const picked = await pickFolderNative(s.workspace, 'attach');
  if (picked === undefined) { toast('The folder picker is not available here. Type @ and pick a folder instead.', true); return; }
  if (!picked) return;
  await attachFolder(picked);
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
// Folders added to this chat with "Add folder", /add-dir or its environment's other folders: the AI can read inside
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
  if (a.kind === 'image') return hasCap(model, 'vision') ? '' : 'This model does not support images';
  if (a.kind === 'audio') return a.hearingError ? T('Not measured ({0}): the AI gets only its name', trUi(a.hearingError)) : '';
  if (a.kind === 'video') {
    if (hasCap(model, 'vision')) return '';
    return a.frames?.length ? 'This model does not support images' : '';
  }
  if (a.kind === 'text') {
    const tokens = Math.ceil((a.text || '').length / 3.5); // rough: a token is 3 to 4 characters
    const limit = contextLimit(model);
    if (tokens > limit) return `Too long for this model (about ${Math.round(tokens / 1000)}k of ${Math.round(limit / 1000)}k tokens); the end will be cut off`;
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
const framesInfo = (a) => (a.kind === 'video' && a.fps && a.frames?.length ? ` · ${T('{0} frames', numberedFrames(a).length)}` : '');
function attachChipInner(a, no = 0) {
  const info = a.loading ? (a.progress === 'sound' ? ` (${T('measuring the sound…')})` : a.progress ? ` (${T('reading frames {0} of {1}…', a.progress[0], a.progress[1])})` : ' (reading…)') : a.kind === 'audio' ? soundInfo(a) : a.kind === 'text' ? ` · ${(a.text.length / 1000).toFixed(1)}k chars` : a.kind === 'folder' ? ` · ${a.files || 0} file${a.files === 1 ? '' : 's'}` : a.kind === 'video' && a.duration > 0 ? ` · ${fmtClock(mediaLen(a.duration))}${framesInfo(a)}` : '';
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
  download(blob, name);
  toast(`Exported ${ids?.length || 'all'} chat${ids?.length === 1 ? '' : 's'} → ${name}`);
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function exportMarkdown(s) {
  const lines = [`# ${s.title}`, '', `_Exported from Comedy Harness on ${new Date().toLocaleString()}_`, ''];
  for (const m of s.messages) {
    if (m.role === 'user') lines.push('## You', '', m.content || '', ...(m.attachments || []).map((a) => `- Attachment: ${a.name}`), '');
    else if (m.role === 'assistant') {
      lines.push(`## ${m.model?.name || 'Assistant'}`, '');
      if (m.content) lines.push(m.content, '');
      for (const t of m.toolCalls || []) {
        const r = s.messages.find((x) => x.role === 'tool' && x.toolCallId === t.id);
        lines.push(`<details><summary>Tool: ${t.name} ${argPreview(t)}</summary>`, '', '```', (r?.content || '(no result)').slice(0, 3000), '```', '</details>', '');
      }
    } else if (m.role === 'event') lines.push(`> ${m.content}`, '');
  }
  download(new Blob([lines.join('\n')], { type: 'text/markdown' }), `${s.title.replace(/[^\w\- ]+/g, '').trim() || 'chat'}.md`);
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
function openModal(html, onMount) {
  const was = $('#modal').querySelector('h2')?.textContent || '';
  $('#modal').innerHTML = html;
  // Another dialog starts at its top (one opened from a scrolled Settings page kept that scroll); the same dialog
  // drawn again (a list that changed, a tab) keeps its place.
  if (($('#modal').querySelector('h2')?.textContent || '') !== was) $('#modal').scrollTop = 0;
  reserveBold($('#modal'));
  $('#modal-backdrop').classList.remove('hidden');
  onMount?.($('#modal'));
  setTimeout(() => $('#modal').querySelector('input:not([type=checkbox]):not([type=radio]),textarea,button.primary')?.focus({ preventScroll: true }), 30);
}
function closeModal() { $('#modal-backdrop').classList.add('hidden'); $('#modal').classList.remove('wide', 'lang-modal'); $('#modal').innerHTML = ''; }

// Dialog buttons get their own handlers. A listener on the shared #modal would also catch the click that opened
// the dialog (still bubbling up from a button of the modal it replaced) and stay behind for later modals.
// (Every confirm's main button is the accent one, deletes included: the old "danger" switch drew the same either way.)
function confirmDialog(title, body, okText = 'OK', noText = 'Cancel') {
  return new Promise((resolve) => {
    // noText null: a notice with only the one button
    openModal(`<h2>${esc(title)}</h2><p class="sub">${esc(body)}</p><div class="modal-actions">${noText == null ? '' : `<button class="btn" data-x="no">${esc(noText)}</button>`}<button class="btn primary" data-x="yes">${esc(okText)}</button></div>`, (el) => {
      for (const b of $$('[data-x]', el)) b.onclick = () => { closeModal(); resolve(b.dataset.x === 'yes'); };
    });
    $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') { closeModal(); resolve(false); } };
  });
}
function promptDialog(title, value = '') {
  return new Promise((resolve) => {
    openModal(`<h2>${esc(title)}</h2><div class="field" style="margin-top:12px"><input type="text" id="prompt-val" value="${esc(value)}"></div><div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">Save</button></div>`, (el) => {
      const inp = $('#prompt-val', el);
      setTimeout(() => { inp.focus(); inp.select(); }, 40);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { closeModal(); resolve(inp.value); } });
      for (const b of $$('[data-x]', el)) b.onclick = () => { const v = inp.value; closeModal(); resolve(b.dataset.x === 'yes' ? v : null); };
    });
    $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') { closeModal(); resolve(null); } };
  });
}

// One form instead of a row of one-line questions: fields [{ key, label, value, multiline, placeholder, required,
// options: [[value, label]] }]. Resolves to { key: value } or null (cancelled). A required field left empty is pointed out.
function formDialog(title, fields, okText = 'Save') {
  return new Promise((resolve) => {
    const input = (f, i) => (f.options
      ? `<select id="fd-${i}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${v === f.value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : f.multiline ? `<textarea id="fd-${i}" class="${f.mono ? 'mono notranslate' : 'notranslate'}" spellcheck="false" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`
        : `<input type="text" id="fd-${i}" class="notranslate" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" spellcheck="false">`);
    openModal(`<h2>${esc(title)}</h2>${fields.map((f, i) => `<div class="field" style="margin-top:12px"><label for="fd-${i}">${esc(f.label)}</label>${input(f, i)}</div>`).join('')}
      <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(okText)}</button></div>`, (el) => {
      const get = () => Object.fromEntries(fields.map((f, i) => [f.key, $(`#fd-${i}`, el).value]));
      setTimeout(() => $('#fd-0', el)?.focus(), 40);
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
    $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') { closeModal(); resolve(null); } };
  });
}

// Settings each tab's "Reset to defaults" puts back. Saved API keys are kept; "Remove" clears one.
const RESETTABLE = {
  general: ['defaultWorkspace', 'instructions', 'autoTitle', 'ghostSuggest', 'ghostSuggestLocal', 'showConfidence', 'jokes', 'webSearch', 'notify', 'updateCheck'],
  models: ['providerUrls', 'extraModels', 'ollamaUrl', 'contextLength', 'githubUseCli'],
};
let settingsProvider = null; // provider shown in the Models & keys form
function providerFormHtml(st) {
  const keyed = (id) => PROVIDERS.find((x) => x.id === id); // (cloud accounts and model servers have their own dialogs)
  const p = keyed(settingsProvider) || keyed(configuredProviders()[0]?.id) || PROVIDERS[0];
  settingsProvider = p.id;
  const hint = st.keys?.[p.id];
  const base = st.providerUrls?.[p.id] || p.baseUrl;
  const holes = base.match(/\{[A-Z_]+\}/g);
  const saved = configuredProviders();
  const rows = saved.map((x) => {
    const n = state.models.cloud.filter((y) => y.provider === x.id).length;
    const err = state.models.errors[x.id];
    return `<div class="model-row" data-prov="${esc(x.id)}"><div class="grow"><div class="mr-name notranslate">${esc(x.name)}</div>
      <div class="mr-info">${esc(st.keys?.[x.id] ? `key ${st.keys[x.id]}` : st.oauthStatus?.[x.id]?.signedIn ? T('signed in') : 'no key')} · ${n} model${n === 1 ? '' : 's'}${err ? ` · <span style="color:var(--bad)">${esc(err)}</span>` : ''}</div></div>
      <button class="btn small" data-pv="edit">Edit</button><button class="btn small danger" data-pv="remove">Remove</button></div>`;
  }).join('');
  return `
    <p class="sub">Add keys for as many providers as you like; their models show up in the model picker. Keys stay in this computer’s data folder, are only sent to that provider, and are never exported.</p>
    ${st.keyring && st.keyring.available === false && st.keyring.warning ? `<div class="sbx-note warn-note">${ic('alert', 'inl')} ${esc(st.keyring.warning)}</div>` : ''}
    <div class="field"><label>Provider</label><select id="s-prov">${PROVIDERS.map((x) => `<option value="${esc(x.id)}" ${x.id === p.id ? 'selected' : ''}>${esc(x.id)}  ·  ${esc(x.name)}${st.keys?.[x.id] ? '  ✓' : ''}</option>`).join('')}</select></div>
    <div class="field"><label>${esc(p.name)} API key${p.keyOptional ? ' <span class="muted">(optional)</span>' : ''}</label>
      <input type="password" id="s-key" data-prov="${esc(p.id)}" placeholder="${hint ? `Saved (${esc(hint)}). Type to replace.` : 'Paste the key here'}" autocomplete="off">
      <div class="help">${p.keyOptional ? 'Any server that speaks the OpenAI Chat Completions API: ' : 'Get one at '}${esc(p.keyUrl)}.</div></div>
    <div class="field"><label>Base URL</label><input type="url" id="s-base" value="${esc(base)}" placeholder="${esc(p.baseUrl)}">
      <div class="help">${holes ? `<span style="color:var(--warn)">Replace ${esc(holes.join(' and '))} with your own value.</span> ` : ''}${p.wire === 'anthropic' ? 'Uses the Anthropic Messages API.' : p.wire === 'responses' ? 'Uses the OpenAI Responses API.' : 'Uses the OpenAI-compatible Chat Completions API.'}</div></div>
    <div class="field"><label>Extra model IDs <span class="muted">(optional, comma-separated)</span></label><input type="text" id="s-extra" value="${esc((st.extraModels?.[p.id] || []).join(', '))}" placeholder="${p.discover === false || p.keyOptional ? 'e.g. the deployment or model names you use' : 'Only if a model is missing from the list'}"></div>
    <div style="display:flex;gap:8px;align-items:center"><button class="btn primary small" id="s-prov-save">${hint ? `Update ${esc(p.name)}` : `Add ${esc(p.name)}`}</button><span class="muted" id="s-prov-status" style="font-size:12.5px"></span></div>
    <div class="field" style="margin-top:18px"><label>Your providers</label>${rows || '<p class="muted" style="margin:4px 0">None yet. Pick one above and paste its key.</p>'}</div>
    <div class="aux-actions ms-actions"><button type="button" class="btn small" id="s-ms-local">${ic('cpu')} ${esc(T('Model servers on this PC…'))}</button><button type="button" class="btn small" id="s-ms-signin">${ic('lock')} ${esc(T('Sign in to a provider…'))}</button><button type="button" class="btn small" id="s-ms-prices">${ic('weight')} ${esc(T('Prices & spending…'))}</button></div>
    <div class="field" style="margin-top:18px"><label>Web search keys <span class="muted">(optional)</span></label>
      <div class="field-row"><input type="password" id="s-tavily" placeholder="${st.searchKeyHints?.tavily ? `Tavily: saved (${esc(st.searchKeyHints.tavily)})` : 'Tavily API key'}" autocomplete="off"><input type="password" id="s-brave" placeholder="${st.searchKeyHints?.brave ? `Brave Search: saved (${esc(st.searchKeyHints.brave)})` : 'Brave Search API key'}" autocomplete="off">
        <input type="password" id="s-exa" placeholder="${st.searchKeyHints?.exa ? esc(T('Exa: saved ({0})', st.searchKeyHints.exa)) : esc(T('Exa API key'))}" autocomplete="off"><input type="password" id="s-kagi" placeholder="${st.searchKeyHints?.kagi ? esc(T('Kagi: saved ({0})', st.searchKeyHints.kagi)) : esc(T('Kagi API key (Bot token)'))}" autocomplete="off">
        <input type="password" id="s-pplx" placeholder="${st.searchKeyHints?.perplexity ? esc(T('Perplexity: saved ({0})', st.searchKeyHints.perplexity)) : esc(T('Perplexity API key'))}" autocomplete="off"><input type="url" id="s-searxng" class="mono notranslate" value="${esc(st.searxngUrl || '')}" placeholder="http://localhost:8080" title="${esc(T('SearXNG URL'))}" spellcheck="false"></div>
      <div class="help">Web search works without a key (DuckDuckGo, then Wikipedia). A key gives better results, and helps where DuckDuckGo is blocked. Free tiers at tavily.com and brave.com/search/api.<span> ${esc(T('SearXNG: your own instance (JSON format enabled), used first when set.'))}</span>${['tavily', 'brave', 'exa', 'kagi', 'perplexity'].some((k) => st.searchKeyHints?.[k]) ? ' <a href="#" id="s-search-clear">Remove search keys</a>' : ''}</div></div>
    <div class="field" style="margin-top:18px"><label>GitHub</label>
      <label class="check gh-check"><input type="checkbox" id="s-gh-cli" ${st.githubUseCli !== false ? 'checked' : ''}> <span>${esc(T('Use GitHub CLI (gh) by default'))} <span class="muted">${esc(T('(optional)'))}</span></span></label>
      <div class="help">${esc(T('Recommended — signs in once for pull requests, issues, Actions, and git push/pull. Turn off to use a Personal Access Token or Git’s own credentials instead.'))}</div>
      <div class="aux-actions" id="s-gh-actions" style="margin:6px 0 4px;align-items:center"><span class="muted" style="font-size:12px;flex:1" id="s-gh-status">${esc(T('Checking GitHub CLI…'))}</span><button type="button" class="btn small" id="s-gh-guide">${esc(T('Setup guide…'))}</button><button type="button" class="btn small" id="s-gh-recheck">${esc(T('Re-check'))}</button></div>
      <div id="s-gh-pat-wrap" style="margin-top:8px${st.githubUseCli !== false ? ';display:none' : ''}">
        <input type="password" id="s-gh-token" placeholder="${st.searchKeyHints?.github ? esc(T('GitHub token: saved ({0})', st.searchKeyHints.github)) : esc(T('GitHub Personal Access Token (optional)'))}" autocomplete="off">
        <div class="help">${esc(T('Used when GitHub CLI is off (or leave empty for public repos and Git’s own credentials).'))}${st.searchKeyHints?.github ? ` <a href="#" id="s-gh-clear">${esc(T('Remove GitHub token'))}</a>` : ''}</div>
      </div>
    </div>
    <div class="field" style="margin-top:18px"><label>Ollama URL</label><input type="url" id="s-ollama" value="${esc(st.ollamaUrl)}"></div>
    ${ctxFieldHtml(st)}`;
}
// Laid out like Ollama's own Context length setting: icon, title and a line under it, then the slider with every
// stop labelled under the thumb's position (style.css, "Settings → Context length").
function ctxFieldHtml(st) {
  const i = ctxStop(st.contextLength);
  return `<div class="field ctx-set">
      ${ic('gear', 'ctx-ic')}
      <label class="ctx-title" for="s-ctx">Context length</label>
      <div class="ctx-desc">How much of a conversation local models can remember and use when they answer.</div>
      <div class="ctx-slider">
        <input type="range" id="s-ctx" min="0" max="${CTX_STOPS.length - 1}" step="1" value="${i}" data-start="${i}" style="--p:${i / (CTX_STOPS.length - 1)}" aria-valuetext="${ctxLabel(CTX_STOPS[i])}">
        <div class="ctx-stops" style="--n:${CTX_STOPS.length - 1}" aria-hidden="true">${CTX_STOPS.map((v, k) => `<span style="--i:${k}"${k === i ? ' class="on"' : ''}>${ctxLabel(v)}</span>`).join('')}</div>
      </div>
      <div class="help">Where each chat’s window starts (Ollama’s <code>num_ctx</code>), never past what the model itself supports. It grows by itself as a chat gets longer, up to what fits on this PC for each model; set it higher to go past that. Bigger remembers more but uses more memory and is slower.</div>
      ${deviceHelp()}</div>`;
}
// What Ollama reported about this PC, and each local model's window here (lib/ollamactx.js).
function deviceHelp() {
  const d = state.models.device;
  const how = (x) => (x.ctxBy === 'ollama' ? 'Ollama’s own setting' : x.ctxWhere === 'gpu' ? 'fits on the GPU' : x.ctxWhere === 'split' ? 'too big to fit on the GPU with a long window: part runs on the CPU' : x.ctxWhere === 'cpu' ? 'runs on the CPU' : '');
  const k = (n) => `${Math.round(n % 1000 === 0 ? n / 1000 : n / 1024)}k`; // 131,072 and 128,000 are both "128k"
  const rows = state.models.ollama.filter((x) => x.autoCtx).map((x) => `<li><code>${esc(x.name)}</code> ${k(x.autoCtx)}${how(x) ? `, ${how(x)}` : ''}${x.ctx ? ` <span class="muted">(model max ${k(x.ctx)})</span>` : ''}</li>`).join('');
  if (!d && !rows) return '';
  const gpu = d?.gpus?.length ? `${d.gpus.map((g) => esc(g.name)).join(' + ')}, ${(d.vramTotal / 2 ** 30).toFixed(1)} GiB` : 'no GPU found';
  const src = d?.source === 'Ollama' ? 'as Ollama detected it' : d?.source === 'nvidia-smi' ? 'from nvidia-smi' : '';
  const own = d?.ollamaCtx ? ` Ollama’s own default here: ${Math.round(d.ollamaCtx / 1024)}k (too small for agent work, so a bigger number in Ollama’s settings is followed, a smaller one is not).` : '';
  return `<div class="help">This PC: ${gpu}${src ? ` (${src})` : ''}, ${Math.round((d?.ramTotal || 0) / 2 ** 30)} GB RAM.${own}</div>${rows ? `<ul class="help" style="margin:4px 0 0;padding-left:18px">${rows}</ul>` : ''}`;
}
// Builds the settings patch for the provider form; null when nothing changed.
function providerPatch(el) {
  const keyEl = $('#s-key', el); if (!keyEl) return null;
  const id = keyEl.dataset.prov; const p = PROVIDER_MAP[id];
  const st = state.settings;
  const key = keyEl.value.trim();
  const base = $('#s-base', el).value.trim().replace(/\/+$/, '');
  const extra = [...new Set($('#s-extra', el).value.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean))];
  const urls = { ...(st.providerUrls || {}) };
  if (base && (base !== p.baseUrl || p.keyOptional)) urls[id] = base; else delete urls[id];
  const extras = { ...(st.extraModels || {}) };
  if (extra.length) extras[id] = extra; else delete extras[id];
  const patch = {};
  if (key) patch.apiKeys = { [id]: key };
  if (JSON.stringify(urls) !== JSON.stringify(st.providerUrls || {})) patch.providerUrls = urls;
  if (JSON.stringify(extras) !== JSON.stringify(st.extraModels || {})) patch.extraModels = extras;
  return Object.keys(patch).length ? { id, patch } : null;
}
async function saveProvider(el) {
  const r = providerPatch(el);
  if (!r) return false;
  const p = PROVIDER_MAP[r.id];
  if (!r.patch.apiKeys && !state.settings.keys?.[r.id] && !p.keyOptional) { toast(`Paste a ${p.name} API key first.`, true); return false; }
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(r.patch) });
  cloudCache.delete(r.id);
  await loadModels();
  const n = state.models.cloud.filter((x) => x.provider === r.id).length;
  toast(state.models.errors[r.id] && !n ? `${p.name}: ${state.models.errors[r.id]}` : `${p.name} saved · ${n} model${n === 1 ? '' : 's'}`, !!(state.models.errors[r.id] && !n));
  return true;
}
async function removeProvider(id) {
  const st = state.settings;
  const urls = { ...(st.providerUrls || {}) }; delete urls[id];
  const extras = { ...(st.extraModels || {}) }; delete extras[id];
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ apiKeys: { [id]: '' }, providerUrls: urls, extraModels: extras }) });
  cloudCache.delete(id);
  await loadModels();
  renderAll();
  toast(`${providerName(id)} removed`);
}
// Settings → Obsidian: where notes go, and a short tutorial with example requests (a click puts one in the message box).
const NOTE_EXAMPLES = [
  'Make a note about how to care for tomato plants',
  'Create a note called Weekly Review in the Journal folder, tagged review',
  'Add "buy 6 ft stakes" to my Garden Plan note',
  'Add a section about pruning to my Tomato Care note',
  'Link Tomato Care and Garden Plan',
  'Search my notes for basil',
  'Summarize my Garden Plan note',
  'Save that answer as an Obsidian note',
];
function obsidianTabHtml(st) {
  return `<p class="sub">Let the AI write notes straight into your Obsidian vault: real Markdown with tags, a created date, [[links]] and callouts. It never writes outside the vault and never replaces a note without asking.</p>
    <div class="field"><label>Vault folder</label><div style="display:flex;gap:8px"><input type="text" id="s-vault" value="${esc(st.obsidianVault || '')}" placeholder="The folder you opened in Obsidian"><button class="btn" data-browse="#s-vault" data-purpose="vault">Browse…</button></div>
      <div class="help" id="s-vault-status">${st.obsidianVault ? 'Checking…' : 'Not connected yet. A project can also have its own vault (Project Settings).'}</div>
      <div class="vault-known" id="s-vault-known" hidden></div></div>
    <h3 class="set-h">How to use it</h3>
    <ol class="vault-steps">
      <li><b>Connect</b> your vault above: the folder you opened in Obsidian. It has a hidden <code>.obsidian</code> folder inside.</li>
      <li><b>Ask</b> in any chat, in your own words or with <code>/note</code>. You can name a folder, tags, or notes to link.</li>
      <li><b>Open</b> the result: each note gets a card with <b>Open in Obsidian</b> and <b>Show in folder</b>.</li>
    </ol>
    <h3 class="set-h">Try asking</h3>
    <div class="vault-examples">${NOTE_EXAMPLES.map((x) => `<button class="starter" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <p class="help">Works with every model, small local ones too: the app saves the file itself and the model only writes the text. If a note with that name already exists, you're asked whether to add to it, keep both, or replace it.</p>`;
}
function mountObsidianTab(el) {
  const inp = $('#s-vault', el); const status = $('#s-vault-status', el); const known = $('#s-vault-known', el);
  const check = async () => {
    const dir = inp.value.trim();
    if (!dir) { status.textContent = 'Not connected yet. A project can also have its own vault (Project Settings).'; return; }
    try {
      const r = await api('/api/obsidian/check', { method: 'POST', body: JSON.stringify({ path: dir }) });
      const v = r.vault;
      status.textContent = !v?.ok ? `${v?.error || 'That folder can’t be used.'}` : v.linked ? `Vault “${v.name}”, linked to your Obsidian app.`
        : `“${v.name}” isn’t in Obsidian’s vault list${v.isVault ? ' (it has a .obsidian folder, but Obsidian doesn’t have it open as a vault)' : ''}. Notes still work; to see them in Obsidian, open the folder there: “Open folder as vault”.`;
      status.classList.toggle('bad', !v?.ok);
    } catch { status.textContent = ''; }
  };
  inp.addEventListener('change', check); inp.addEventListener('input', () => { clearTimeout(inp._t); inp._t = setTimeout(check, 400); });
  check();
  // Every vault the Obsidian app has (its own vault list), one click to fill in.
  api(`/api/obsidian?scan=1&workspace=${encodeURIComponent(state.current?.workspace || '')}`).catch(() => null).then((info) => {
    const list = vaultLabels((info?.found || info?.known || []).filter((v) => v.path.toLowerCase() !== inp.value.trim().toLowerCase()));
    if (!known.isConnected) return;
    if (!list.length) {
      if (info && info.installed === false && !inp.value.trim()) { known.innerHTML = '<span>Obsidian isn’t installed on this PC.</span><button class="btn small" data-open-url="https://obsidian.md/download">Download page</button>'; known.hidden = false; known.onclick = (e) => { const b = e.target.closest('[data-open-url]'); if (b) window.open(b.dataset.openUrl, '_blank', 'noopener'); }; }
      return;
    }
    known.innerHTML = `<span>Vaults in your Obsidian:</span>${list.slice(0, 6).map((v) => `<button class="btn small" data-vault-fill="${esc(v.path)}" data-tip="${esc(v.path)}">${esc(v.label)}</button>`).join('')}`;
    known.hidden = false;
    known.onclick = (e) => { const b = e.target.closest('[data-vault-fill]'); if (b) { inp.value = b.dataset.vaultFill; check(); } };
  });
  el.querySelector('.vault-examples').onclick = (e) => {
    const b = e.target.closest('[data-example]'); if (!b) return;
    const input = $('#input'); input.value = b.dataset.example; autosize(); closeModal(); input.focus();
  };
}
// Settings → General → Language: the languages this build has a dictionary for (public/i18n/), laid out like a
// system language list (three columns, the language's own name over its name in the app's language, a check on the
// one in use) with a search box. Choosing one translates the app at once and saves it; back() reopens Settings.
function langName(l) {
  if (uiLang() === 'en') return l.english;
  try {
    const id = { 'zh-CN': 'zh-Hans' }[l.code] || l.code;
    const n = new Intl.DisplayNames([htmlLang()], { type: 'language' }).of(id);
    return n && n.toLowerCase() !== id.toLowerCase() ? n.charAt(0).toLocaleUpperCase(htmlLang()) + n.slice(1) : l.english;
  } catch { return l.english; }
}
async function openLanguagePicker(back) {
  const packs = await availablePacks();
  const cur = uiLang();
  const ready = sortedLangs().filter((l) => l.code === 'en' || packs[l.code]);
  const row = (l) => `<button class="lp-item${l.code === cur ? ' on' : ''}" data-lang="${l.code}" role="option" aria-selected="${l.code === cur}"><span class="lp-text"><span class="lp-native notranslate">${esc(l.native)}</span><span class="lp-sub notranslate">${esc(langName(l))}</span></span>${l.code === cur ? ic('tick') : ''}</button>`;
  const leave = () => { closeModal(); back?.(); };
  openModal(`<div class="lp-head"><h2>Choose your language</h2><button class="icon-btn" data-x="close" title="Close">${ic('x')}</button></div>
    <label class="lp-search">${ic('search')}<input type="search" id="lp-q" placeholder="Search languages" autocomplete="off" spellcheck="false"></label>
    <div class="lp-grid" role="listbox" aria-label="Languages">${ready.map(row).join('')}<div class="lp-empty" hidden>No language matches that.</div></div>`, (el) => {
    $('#modal').classList.add('lang-modal');
    const q = $('#lp-q', el);
    const items = $$('.lp-item', el);
    const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const visible = () => items.filter((b) => !b.hidden);
    q.addEventListener('input', () => {
      const v = norm(q.value.trim());
      for (const b of items) { const l = langInfo(b.dataset.lang); b.hidden = !!v && ![l.native, l.english, langName(l), l.code].some((x) => norm(x).includes(v)); }
      $('.lp-empty', el).hidden = visible().length > 0;
    });
    const choose = async (code) => {
      if (code === uiLang()) return leave();
      const got = await setLanguage(code);
      state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ language: got }) });
      renderAll(); renderStatus();
      leave();
    };
    for (const b of items) b.onclick = () => choose(b.dataset.lang);
    // Keys: Enter picks the first match, arrows move through the grid (three across), Esc closes.
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const f = visible()[0]; if (f) choose(f.dataset.lang); e.preventDefault(); }
      if (e.key === 'ArrowDown') { visible()[0]?.focus(); e.preventDefault(); }
    });
    $('.lp-grid', el).addEventListener('keydown', (e) => {
      const list = visible(); const i = list.indexOf(document.activeElement);
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key];
      if (i < 0 || !step) return;
      e.preventDefault();
      if (i + step < 0) { q.focus(); return; }
      list[Math.min(list.length - 1, i + step)]?.focus();
    });
    el.querySelector('[data-x=close]').onclick = leave;
    setTimeout(() => el.querySelector('.lp-item.on')?.scrollIntoView({ block: 'center' }), 0);
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') leave(); };
}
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
  const n = (x) => Number(x || 0).toLocaleString(timeLocale());
  const table = (head, rows) => (rows.length ? `| ${head[0]} | ${head[1]} |\n|---|---:|\n${rows.map(([k, v]) => `| ${String(k).replace(/\|/g, '\\|')} | ${n(v)} |`).join('\n')}\n` : '');
  return [
    `**${T('Your chats in the last {0} days', r.days)}**: ${T('{0} chats, {1} messages from you, {2} replies, about {3} tokens, {4} files changed.', n(r.chats), n(r.userMessages), n(r.replies), n(r.tokens), n(r.filesChanged))}${r.cost ? ` ${T('Cost reported by providers: ${0}', r.cost.toFixed(2))}` : ''}`,
    themes ? `**${T('What they were about')}**\n${themes}` : '',
    table([T('Tool'), T('Calls')], r.tools), r.failedTools.length ? table([T('Tool that failed most'), T('Failures')], r.failedTools) : '',
    table([T('Model'), T('Replies')], r.models), table([T('Project'), T('Chats')], r.projects), table([T('Where'), T('Chats')], r.sources),
    r.busiestDays.length ? `${T('Busiest days')}: ${r.busiestDays.map(([d, c]) => `${d} (${c})`).join(', ')}` : '',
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
    if (s.fastFrom) { s.model = s.fastFrom; delete s.fastFrom; toast(T('Fast mode off: {0}', s.model.name)); }
    else { s.fastFrom = { ...s.model }; s.model = { provider: fast.provider, name: fast.name }; toast(T('Fast mode on: {0}', fast.name)); }
  } else if (s.think === 'off' && s.fastThink) { s.think = s.fastThink; delete s.fastThink; toast(T('Fast mode off.')); }
  else { s.fastThink = s.think || 'on'; s.think = 'off'; toast(T('Fast mode on: thinking off.')); }
  touch(s); renderModelButton();
}
// Keyboard shortcuts: settings.keybindings { action: "ctrl+shift+n" } over the defaults; "" turns one off.
const KEY_ACTIONS = {
  newChat: { label: 'New chat', key: 'ctrl+n', run: () => newChat() },
  search: { label: 'Search chats', key: 'ctrl+k', run: () => $('#search').focus() },
  focusInput: { label: 'Focus the message box', key: 'ctrl+l', run: () => $('#input')?.focus() },
  toggleSidebar: { label: 'Show or hide the sidebar', key: 'ctrl+b', run: () => $('#open-sidebar')?.click() },
  togglePane: { label: 'Show or hide the side pane', key: 'ctrl+j', run: () => $('#toggle-panel')?.click() },
  settings: { label: 'Open Settings', key: 'ctrl+,', run: () => openSettings() },
  prevChat: { label: 'Previous conversation', key: 'alt+arrowleft', run: () => $('#nav-back')?.click() },
  nextChat: { label: 'Next conversation', key: 'alt+arrowright', run: () => $('#nav-fwd')?.click() },
  rewind: { label: 'Undo file changes (rewind)', key: 'alt+shift+z', run: () => state.current && openRewind(state.current) },
  fast: { label: 'Fast mode on or off', key: 'ctrl+shift+f', run: () => state.current && toggleFast(state.current) },
  focusMode: { label: 'Focus mode on or off', key: 'alt+shift+f', run: () => toggleFocusMode() },
  findInPage: { label: 'Find in page', key: 'ctrl+f', run: () => window.comedyFind?.() },
};
const keyName = (e) => [e.ctrlKey && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', e.metaKey && 'meta', e.key === ' ' ? 'space' : String(e.key || '').toLowerCase()].filter(Boolean).join('+');
// A shortcut as the key caps it is drawn with: "ctrl+shift+f" → Ctrl Shift F, "alt+arrowleft" → Alt ←, "ctrl++" → Ctrl +.
const KEY_CAPS = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', escape: 'Esc', delete: 'Del', insert: 'Ins', pageup: 'PgUp', pagedown: 'PgDn' };
function keyCaps(k) {
  const s = String(k || ''); if (!s) return [];
  const plus = s === '+' || s.endsWith('++');
  const parts = (plus ? s.slice(0, -1) : s).split('+').filter(Boolean);
  if (plus) parts.push('+');
  return parts.map((p) => KEY_CAPS[p] || p.charAt(0).toUpperCase() + p.slice(1));
}
const keysNow = () => Object.fromEntries(Object.entries(KEY_ACTIONS).map(([a, v]) => [a, (state.settings.keybindings && a in state.settings.keybindings ? state.settings.keybindings[a] : v.key) || '']));
function keyAction(e) {
  if (['control', 'shift', 'alt', 'meta'].includes(String(e.key).toLowerCase())) return '';
  const name = keyName(e);
  // A plain key or Shift+key in a text box is typing, not a shortcut.
  if (!e.ctrlKey && !e.altKey && !e.metaKey && e.target.closest?.('textarea, input, select, [contenteditable]')) return '';
  return Object.entries(keysNow()).find(([, k]) => k && k === name)?.[0] || '';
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
  openModal(`<div id="keys-modal"><h2>Keyboard shortcuts</h2><p class="sub">Click a shortcut and press the new keys. Backspace turns it off, Esc cancels.</p>
    <div class="keys-list">${Object.entries(KEY_ACTIONS).map(([a, v]) => `<div class="key-row" data-row="${a}"><span class="key-label">${esc(v.label)}</span><button type="button" class="key-cap" data-key="${a}"></button><button type="button" class="icon-btn key-reset" data-reset="${a}" title="Reset to default">${ic('undo')}</button></div>`).join('')}</div>
    <div class="help" id="keys-dupes"></div>
    <div class="modal-actions"><button class="btn" data-x="reset">Reset to defaults</button><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div></div>`, (el) => {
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
      const mods = (e) => [e.ctrlKey && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', e.metaKey && 'meta'].filter(Boolean).join('+');
      cap.addEventListener('keyup', (e) => { if (rec === a) { held = mods(e); paint(); } });
      cap.addEventListener('keydown', (e) => {
        if (rec !== a) return; // Tab, Enter and Space work as on any button until recording starts
        const key = String(e.key || '').toLowerCase();
        if (key === 'tab') { stop(); return; }
        e.preventDefault(); e.stopPropagation();
        if (['control', 'shift', 'alt', 'meta'].includes(key)) { held = mods(e); paint(); return; }
        if (key === 'escape') { stop(); return; }
        vals[a] = key === 'backspace' || key === 'delete' ? '' : keyName(e);
        setAt = Date.now(); stop();
      });
    });
    el.querySelectorAll('[data-reset]').forEach((b) => { b.onclick = () => { vals[b.dataset.reset] = KEY_ACTIONS[b.dataset.reset].key; stop(); }; });
    paint();
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=reset]').onclick = () => { for (const a of Object.keys(KEY_ACTIONS)) vals[a] = KEY_ACTIONS[a].key; stop(); };
    el.querySelector('[data-x=save]').onclick = async () => { await putSettings({ keybindings: { ...vals } }); toast(T('Saved')); closeModal(); };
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

function openSettings(tab = 'general') {
  const st = state.settings;
  const pConf = st.permissions || {};
  const tabs = [['general', 'General'], ['models', 'Models & keys'], ['permissions', 'Permissions'], ['obsidian', 'Obsidian'], ['about', 'About']];
  const body = {
    general: `
      <div class="field"><label>Language</label><button class="btn lang-current" id="s-lang" type="button">${ic('globe')}<span class="notranslate">${esc(langInfo(uiLang()).native)}</span>${ic('chev', 'sm')}</button>
        <div class="help">Menus, buttons and messages. Every AI replies in the language you write to it in, and in this one when it can't tell.</div></div>
      <div class="field"><label>Your name (for greeting)</label><input type="text" id="s-user" value="${esc(st.userName || '')}" placeholder="e.g. badak"></div>
      <div class="field"><label>Default working folder for new chats</label><div style="display:flex;gap:8px"><input type="text" id="s-ws" value="${esc(st.defaultWorkspace || '')}" placeholder="None: new chats start in No project"><button class="btn" data-browse="#s-ws">Browse…</button></div>
        <div class="help">Leave it empty (or your home folder) and new chats start in No project. A project's own + starts a chat in that project.</div></div>
      ${state.info.outputDir ? `<div class="field"><label>${esc(T('Comedy Harness folder'))}</label><div class="wf-line"><code class="notranslate" title="${esc(state.info.outputDir)}">${esc(state.info.outputDir)}</code><button type="button" class="btn small" id="s-workfolder-open">${esc(T('Open'))}</button></div>
        <div class="help">${esc(T('Files a chat in No project makes go here, sorted into Images, Documents, Videos, Sounds, 3D and Projects. Drafts stay in each chat’s scratchpad until you keep them.'))}</div></div>` : ''}
      <div class="field"><label>Custom instructions</label><textarea id="s-instr" placeholder="e.g. Answer briefly. I use Windows and VS Code. Puns are mandatory.">${esc(st.instructions || '')}</textarea>
        <div class="help">Added to every chat. <code>AGENTS.md</code>, <code>COMEDY.md</code>, active Project rules and Customizations are loaded automatically.</div></div>
      <label class="check"><input type="checkbox" id="s-web" ${st.webSearch !== false ? 'checked' : ''}> <span>Let the AI search &amp; browse the web when it helps (DuckDuckGo, Wikipedia, Interactive Browser).</span></label>
      <label class="check"><input type="checkbox" id="s-title" ${st.autoTitle ? 'checked' : ''}> <span>Auto-name chats with the model</span></label>
      <label class="check"><input type="checkbox" id="s-ghost" ${st.ghostSuggest !== false ? 'checked' : ''}> <span>${esc(T('Suggest my next message'))} <span class="muted">${esc(T('Grey text in the empty box after a reply. Tab puts it in the box. One short extra model call.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-ghost-local" ${st.ghostSuggestLocal ? 'checked' : ''}> <span>${esc(T('Also with local models'))} <span class="muted">${esc(T('Off by default: your own computer writes one more short reply after every answer.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-vframes" ${st.videoFrames !== false ? 'checked' : ''}> <span>${esc(T('Show videos to the AI frame by frame (5 per second)'))} <span class="muted">${esc(T('Each frame gets a tag like “clip.mp4 #12 frame”. Frames that look the same are sent once, and the rest are packed into a few pictures, so it stays light. Off: 8 still frames.'))}</span></span></label>
      <label class="check"><input type="checkbox" id="s-conf" ${st.showConfidence !== false ? 'checked' : ''}> <span>Show a confidence estimate under answers from local models</span></label>
      <label class="check"><input type="checkbox" id="s-jokes" ${st.jokes ? 'checked' : ''}> <span>Comedy flavor (taglines and loading jokes). Turn off if you’re having a serious day.</span></label>
      <label class="check"><input type="checkbox" id="s-update-check" ${st.updateCheck !== false ? 'checked' : ''}> <span>${esc(T('Check GitHub for a newer Comedy Harness. The Update button shows only when every check on it passed.'))}</span></label>
      <label class="check"><input type="checkbox" id="s-pty" ${st.persistentTerminals ? 'checked' : ''}> <span>${esc(T('Keep terminals running when the app reloads'))} <span class="muted">${esc(T('The Terms pane’s shells and what they printed live in a small background program, so they survive a restart. Turning it off closes them.'))}</span></span></label>
      <div class="field" style="margin-top:14px"><label>${esc(T('IDE connection (ACP)'))}</label>
        <div class="help" style="margin:0 0 6px">${esc(T('Your IDE can use Comedy Harness as its AI agent, with the same chats, models and approvals.'))}</div>
        <label class="check"><input type="checkbox" id="s-ide-auto" ${st.ideAutoConnect !== false ? 'checked' : ''}> <span>${esc(T('Keep Comedy Harness connected to the IDEs on this PC (checked when the app starts)'))}</span></label>
        <div class="ide-list" id="s-ide-list"><span class="muted">${esc(T('Looking for IDEs…'))}</span></div>
        <div class="aux-actions ide-actions"><button type="button" class="btn small" id="s-ide-test">${esc(T('Check the connection'))}</button><span class="muted" id="s-ide-test-out" style="font-size:12px"></span></div>
      </div>
      <div class="field-row"><div class="field"><label>Output style</label><select id="s-style">${[['', 'Default'], ['concise', 'Concise'], ['explanatory', 'Explanatory'], ['learning', 'Learning']].map(([k, l]) => `<option value="${k}" ${(st.outputStyle || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Fallback models</label><input type="text" id="s-fallback" class="mono notranslate" value="${esc(st.fallbackModels || '')}" placeholder="openrouter:deepseek/deepseek-chat, ollama:qwen2.5:3b"></div>
        <div class="field"><label>Fast model (for /fast)</label><input type="text" id="s-fast" class="mono notranslate" value="${esc(st.fastModel || '')}" placeholder="ollama:qwen2.5:3b"></div></div>
      <div class="help">How every AI writes its answers: Concise keeps them short; Explanatory explains its choices as it works; Learning leaves small parts for you to write, marked TODO(user). /fast switches to the fast model (or turns thinking off when there is none) and back. Fallback models (comma-separated) take over, in order, when the chat's model fails before it answers.</div>
      <div class="aux-actions" style="margin:6px 0 10px"><button class="btn small" id="s-keys">Keyboard shortcuts…</button>${window.comedyDesktop?.applyDesktop ? '<button class="btn small" id="s-desktop">Desktop…</button>' : ''}<button class="btn small" id="s-lsp">Code intelligence…</button><button class="btn small" id="s-ubrowser">Your browser…</button><button class="btn small" id="s-storage">${esc(T('Storage & traces…'))}</button><button class="btn small" id="s-webhooks">${esc(T('Webhooks…'))}</button><button class="btn small" id="s-support" title="A zip with versions, settings without personal parts and the error logs, to share if you want help. Nothing is sent.">Save a support bundle</button></div>
      ${/Electron/.test(navigator.userAgent) ? `<label class="check"><input type="checkbox" id="s-notify" ${st.notify !== false ? 'checked' : ''}> <span>Notify me when a reply finishes or needs my OK while Comedy Harness is in the background</span></label>` : ''}`,
    models: tab === 'models' ? providerFormHtml(st) : '',
    obsidian: obsidianTabHtml(st),
    permissions: `
      <p class="sub">Global defaults. Tip: you can adjust the live preset and Download Guard anytime from the <b style="display:inline-flex;align-items:center;gap:4px;vertical-align:-2px">${ic('shield')} Permissions pill right next to the chat box</b>.</p>
      ${[['ask', 'Ask every time', 'Every file read, search, edit and command waits for your OK.'], ['reads', 'Auto-Read (Recommended)', 'Reading, searching and browsing run freely. Writes and commands ask first.'], ['workspace', 'Workspace write', 'Reading & editing inside the working folder run freely. Commands & external files ask.'], ['sandbox', 'Sandbox · Workspace Only', 'Edits inside workspace run freely; external paths, downloads & commands require confirmation.'], ['all', 'Turbo · Auto-run', 'Runs commands & edits automatically. Still asks before downloading when Download Guard is on.']]
        .map(([v, t, d]) => `<label class="check"><input type="radio" name="perm" value="${v}" ${st.permissionPreset === v ? 'checked' : ''}> <span><b>${t}</b><br><span class="muted">${d}</span></span></label>`).join('')}
      <label class="check" style="margin-top:8px"><input type="checkbox" id="s-dl-guard" ${pConf.askBeforeDownload !== false ? 'checked' : ''}> <span><b>Download Guard</b>: Always ask for explicit confirmation before downloading anything or installing packages.</span></label>
      <div class="field-row" style="margin-top:8px">
        <div class="field"><label>External files policy</label><select id="s-ext-files">${[['ask', 'Ask outside workspace'], ['allow', 'Allow reading outside']].map(([k, l]) => `<option value="${k}" ${(pConf.externalFiles || 'ask') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Internet / Browser policy</label><select id="s-net-policy">${[['on', 'On (All URLs)'], ['allowlist', 'Allowlisted domains only'], ['off', 'Off']].map(([k, l]) => `<option value="${k}" ${normInternet(pConf.internetAccess) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="s-os-sbx" ${st.osSandbox ? 'checked' : ''}> <span><b>${esc(T('Operating system sandbox'))}</b> <span class="cust-badge warn">${ic('alert')} ${esc(T('Changes how commands run'))}</span> ${esc(T('in the Sandbox preset, commands also run in the operating system’s own sandbox (Windows: a separate user with few rights; Linux: bubblewrap; macOS: sandbox-exec), so they cannot reach your own files or the project’s keys and .env files.'))}</span></label>
      <div class="aux-actions" id="s-sbx-actions" style="margin:4px 0 0 26px;align-items:center"></div>
      <div class="sbx-note" id="s-sbx-note"></div>
      <div class="field" style="margin-top:10px"><label>${esc(T('Secrets in commands (outside the Sandbox preset)'))}</label><select id="s-cmd-secrets">${[['pass', T('Passed on as they are')], ['mask', T('Masked (the name stays, the value is hidden)')], ['remove', T('Removed')]].map(([k, l]) => `<option value="${k}" ${(st.commandSecrets || 'pass') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="help">${esc(T('Environment variables that look like keys, tokens or passwords. In the Sandbox preset they are always removed.'))}</div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="s-code-privacy" ${st.codePrivacy ? 'checked' : ''}> <span><b>${esc(T('Hide personal data in code mode'))}</b> ${esc(T('Emails, phone numbers, card numbers, IBANs and SSNs that code mode’s tools return reach the AI as tokens like [EMAIL_1]. The tools still get the real values.'))}</span></label>
      <div class="field" style="margin-top:14px"><label>${esc(T('Project folders'))}</label>
        <div class="help" style="margin:0 0 6px">${esc(T('A folder’s own hooks, MCP servers, extensions and settings run only after you trust it.'))}</div>
        <div class="aux-actions"><button type="button" class="btn small" id="s-trust">${esc(T('Trusted folders…'))}</button></div></div>`,
    about: `
      <p><b>Comedy Harness ${esc(state.info.version)}</b> — local &amp; cloud AI workspace harness with Projects, Customizations, Near-Chat Permissions, Interactive Browser, Reverse Engineer Anything (REA) &amp; CLI runner.</p>
      <p class="muted">No accounts. Your chats &amp; settings live in plain JSON files on this computer:<br><code>${esc(state.info.dataDir)}</code></p>
      <p class="muted">The terminal CLI is built in: click ${ic('terminal')} at the bottom of the sidebar, type <code>/cli</code>, or run <code>Comedy Harness.cmd cli</code>. It shares these chats and settings.</p>
      <p><button class="btn small" id="about-cli">${ic('terminal')} Open terminal CLI</button></p>`,
  };
  openModal(`<h2>Settings</h2><div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="s-body">${body[tab]}</div>
    <div class="modal-actions">${RESETTABLE[tab] ? '<button class="btn danger" data-x="reset" title="Put this tab back to how it was on first launch">Reset to defaults</button><div class="spacer"></div>' : ''}<button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
    el.querySelectorAll('[data-tab]').forEach((b) => b.onclick = async () => { await saveSettingsFrom(el, tab, true); openSettings(b.dataset.tab); });
    mountCtxSlider(el);
    mountSandbox(el);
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
        setTimeout(() => { if (reset.isConnected) { delete reset.dataset.armed; reset.textContent = 'Reset to defaults'; } }, 4000);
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
      for (const [id, open] of [['#s-ms-local', openLocalEnginesModal], ['#s-ms-signin', openProviderSignInModal], ['#s-ms-prices', openPricesModal]]) {
        const b = $(id, el); if (b) b.onclick = async () => { await saveSettingsFrom(el, 'models', true); open(modelSourcesCtx()); };
      }
      mountGitHubSettings(el);
      el.querySelectorAll('[data-prov] [data-pv]').forEach((b) => b.onclick = async () => {
        const id = b.closest('[data-prov]').dataset.prov;
        if (b.dataset.pv === 'edit') { settingsProvider = id; openSettings('models'); return; }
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
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); };
}
// The terminal CLI opens in its own console window and works on the same chats and settings as this app.
async function openCli() {
  try {
    await api('/api/open-cli', { method: 'POST', body: JSON.stringify({ workspace: state.current?.workspace || '' }) });
    toast('Terminal CLI opened in a new window');
  } catch (e) { toast(`Couldn’t open the CLI: ${e.message}`, true); }
}
// The update button beside the name: every installed plugin fetched again from its source, then REA and every allowed
// MCP server restarted with their tools listed again (updateAll in server.js; `comedy update` in the CLI). What would
// download (a plugin from Git/GitHub/npm/a link, a server whose start fetches its package) is asked first.
const UPDATE_WHY = new Set(['needs a download', 'its source is gone', 'installed without a source']); // the server's reasons, shown in the app's language
async function updateEverything() {
  const btn = $('#update-all');
  if (btn.classList.contains('busy')) return;
  const s = state.current;
  const ws = s && !s.noFolder ? s.workspace || '' : '';
  let plan;
  try { plan = await api(`/api/update-all?workspace=${encodeURIComponent(ws)}`); } catch (e) { toast(e.message, true); return; }
  const tools = plan.codeTools || []; // Settings → Code intelligence: the language servers, formatters, CodeGraph and RTK
  if (!plan.plugins.length && !plan.mcp.length && !plan.rea && !tools.length) { toast(T('No MCP servers or plugins to update.')); return; }
  const lookups = plan.lookups || []; // MCP servers (and REA) that look for a newer version: npx, uvx, docker, global npm…
  const why = [plan.downloads.length ? T('Updating {0} downloads them again from the internet.', plan.downloads.join(', ')) : '',
    lookups.length ? T('MCP servers ({0}) look for newer versions and download them.', lookups.join(', ')) : '',
    tools.length ? T('Code intelligence ({0}) looks for newer versions and downloads them.', tools.map((t) => t.name).join(', ')) : ''].filter(Boolean).join(' ');
  const downloads = why ? await confirmDialog(T('Download updates?'), why, T('Download'), T('Skip those')) : false;
  btn.classList.add('busy');
  toast(T('Updating MCP servers, plugins and code intelligence…'));
  try {
    const r = await api('/api/update-all', { method: 'POST', body: JSON.stringify({ workspace: ws, downloads }) });
    // Four kinds of answer: updated (old → new version), already the newest (or runs online), only restarted (a program
    // on this PC with no version to look up), and not updated (why).
    const all = [...(r.rea ? [{ name: 'REA', ...r.rea }] : []), ...r.mcp, ...(r.codeTools || []), ...r.plugins];
    const named = (x) => (x.version && x.from && x.version !== x.from ? `${x.name} ${x.from} → ${x.version}` : x.version && !x.from ? `${x.name} ${x.version}` : x.name);
    const current = (x) => (x.version && !x.online ? `${x.name} ${x.version}` : x.name);
    const done = all.filter((x) => x.ok && !x.upToDate && !x.online && !x.restarted).map(named);
    const same = all.filter((x) => x.ok && (x.upToDate || x.online)).map(current);
    const restarted = all.filter((x) => x.ok && x.restarted).map((x) => x.name);
    const bad = all.filter((x) => !x.ok).map((x) => `${x.name} (${UPDATE_WHY.has(x.error) ? T(x.error) : String(x.error || '').slice(0, 80)})`);
    if (!done.length && !bad.length && same.length) toast(T('Everything is already up to date: {0}', same.join(', ')));
    else {
      if (done.length) toast(T('Updated: {0}', done.join(', ')));
      if (same.length) toast(T('Already up to date: {0}', same.join(', ')));
    }
    if (restarted.length) toast(T('Restarted (programs on this PC, nothing to look up): {0}', restarted.join(', ')));
    if (bad.length) toast(T('Not updated: {0}', bad.join(', ')), true);
    mcpByWs.clear(); // the next turn lists the tools again
    if (r.rea) loadReaTools();
  } catch (e) { toast(e.message, true); }
  finally { btn.classList.remove('busy'); }
}
async function saveSettingsFrom(el, tab, quiet = false) {
  const v = (id) => $(`#${id}`, el);
  const patch = {};
  if (tab === 'general') Object.assign(patch, { userName: v('s-user').value.trim(), defaultWorkspace: v('s-ws').value.trim(), instructions: v('s-instr').value, webSearch: v('s-web').checked, autoTitle: v('s-title').checked, ghostSuggest: v('s-ghost').checked, ghostSuggestLocal: v('s-ghost-local').checked, jokes: v('s-jokes').checked, showConfidence: v('s-conf').checked, videoFrames: v('s-vframes')?.checked ?? true, updateCheck: v('s-update-check')?.checked ?? true, ideAutoConnect: v('s-ide-auto')?.checked ?? true, outputStyle: v('s-style')?.value || '', fastModel: (v('s-fast')?.value || '').trim(), fallbackModels: (v('s-fallback')?.value || '').trim(), ...(v('s-notify') ? { notify: v('s-notify').checked } : {}), ...(v('s-pty') && v('s-pty').checked !== !!state.settings.persistentTerminals ? { persistentTerminals: v('s-pty').checked } : {}) });
  if (tab === 'obsidian' && v('s-vault').value.trim() !== (state.settings.obsidianVault || '')) { patch.obsidianVault = v('s-vault').value.trim(); vaultCache = { ws: null, at: 0, info: null }; }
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
  applyTheme();
  if (tab === 'models') await loadModels();
  renderAll();
  if (!quiet) toast('Settings saved');
}

// Settings → Models & keys: GitHub CLI status, setup tutorial launcher, and optional fallback PAT toggle.
function mountGitHubSettings(el) {
  const statusEl = $('#s-gh-status', el);
  const cliBox = $('#s-gh-cli', el);
  const patWrap = $('#s-gh-pat-wrap', el);
  const guideBtn = $('#s-gh-guide', el);
  const recheckBtn = $('#s-gh-recheck', el);
  const clearGh = $('#s-gh-clear', el);
  if (!statusEl) return;
  let lastAuth = null;
  const syncPatVis = () => { if (patWrap && cliBox) patWrap.style.display = cliBox.checked ? 'none' : ''; };
  if (cliBox) cliBox.onchange = syncPatVis;
  if (clearGh) clearGh.onclick = async (e) => { e.preventDefault(); await putSettings({ searchKeys: { github: '' } }); openSettings('models'); toast(T('GitHub token removed')); };
  const refresh = async (force = false) => {
    statusEl.textContent = T('Checking GitHub CLI…');
    const r = await api(`/api/github/status${force ? '?refresh=1' : ''}`).catch((e) => ({ error: e.message }));
    if (!statusEl.isConnected) return;
    if (r?.error || !r?.auth) { statusEl.textContent = r?.error || T('Could not check GitHub CLI.'); return; }
    const a = r.auth; lastAuth = a;
    if (a.ghAuthenticated) {
      statusEl.textContent = a.login
        ? T('Signed in as {0} via gh CLI', `@${a.login}`) + (a.ghVersion ? ` (gh ${a.ghVersion})` : '')
        : T('Signed in via gh CLI') + (a.ghVersion ? ` (gh ${a.ghVersion})` : '');
    } else if (a.ghInstalled) {
      statusEl.textContent = T('GitHub CLI is installed, not signed in yet.') + (a.ghVersion ? ` (gh ${a.ghVersion})` : '');
    } else {
      statusEl.textContent = T('GitHub CLI (gh) is not installed yet.');
    }
  };
  if (recheckBtn) recheckBtn.onclick = () => refresh(true);
  if (guideBtn) guideBtn.onclick = async () => {
    await saveSettingsFrom(el, 'models', true);
    openGhSetupModal(gitCtx(state.current), lastAuth?.setupGuide || null, { onDone: () => openSettings('models') });
  };
  refresh(false);
}

// Settings → General: the IDEs on this PC that can use Comedy Harness as their ACP agent (lib/ideconnect.js, lib/acp.js).
// Connect / Disconnect writes Comedy Harness into (or out of) that IDE's own settings, with a backup the first time.
// A VS Code-family editor needs the ACP Client extension first, an Obsidian vault the Agent Client plugin: downloads,
// so they're asked every time. The list is drawn into whichever Settings page is open when an answer comes (the
// confirm dialog reopens Settings), the newest answer wins, and a row stays busy until its install or connect is done.
const ideUi = { busy: new Map(), at: 0 };
function mountIdeSettings(el) {
  if (!el.querySelector('#s-ide-list')) return;
  // T3 Code watches its settings file and picks the change up by itself; Windsurf and Obsidian read theirs at start.
  const restartNote = (t) => (t.family === 'windsurf' || t.family === 'obsidian' ? ` ${T('Restart {0} to see Comedy Harness in it.', t.family === 'obsidian' ? 'Obsidian' : t.name)}` : '');
  // The confirm dialog took the modal: Settings comes back with this list in view (after openModal's own focus).
  const backToList = () => { openSettings('general'); setTimeout(() => document.querySelector('#s-ide-list')?.scrollIntoView({ block: 'center' }), 80); };
  const show = (r, at = Date.now()) => {
    if (at < ideUi.at) return;
    ideUi.at = at;
    draw(r);
  };
  const run = async (t, path, body, busyLabel) => {
    ideUi.busy.set(t.id, busyLabel);
    show(ideUi.last);
    const x = await api(path, { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ error: e.message }));
    ideUi.busy.delete(t.id);
    if (x.targets) show(x); else show(ideUi.last);
    if (x.error || x.ok === false) { toast(x.error || x.message, true); return null; }
    return x;
  };
  const draw = (r) => {
    const box = document.querySelector('#s-ide-list');
    if (!box) return;
    if (r?.targets) ideUi.last = r;
    if (r?.spec?.error || r?.error) { box.innerHTML = `<span class="muted">${esc(r.spec?.error || r.error)}</span>`; return; }
    if (!r?.targets?.length) { box.innerHTML = `<span class="muted">${esc(T('No IDE that can connect was found on this PC.'))}</span>`; return; }
    box.innerHTML = r.targets.map((t) => {
      const needs = t.needsExtension && !t.extensionInstalled;
      const label = t.upToDate ? T('Connected') : t.registered ? T('Connected to an older path') : needs ? (t.family === 'obsidian' ? T('Needs the Agent Client plugin') : T('Needs the ACP Client extension')) : T('Not connected');
      const busy = ideUi.busy.get(t.id);
      const canInstall = t.family === 'obsidian' || (t.family === 'vscode' && t.cli);
      const btn = busy ? `<button class="btn small" disabled>${esc(busy)}</button>`
        : t.registered ? `${t.upToDate ? '' : `<button class="btn small" data-ide="on" data-id="${esc(t.id)}">${esc(T('Update'))}</button>`}<button class="btn small" data-ide="off" data-id="${esc(t.id)}">${esc(T('Disconnect'))}</button>`
          : needs ? (canInstall ? `<button class="btn small" data-ide="ext" data-id="${esc(t.id)}">${esc(t.family === 'obsidian' ? T('Install plugin…') : T('Install extension…'))}</button>` : '')
            : `<button class="btn small" data-ide="on" data-id="${esc(t.id)}">${esc(T('Connect'))}</button>`;
      return `<div class="ide-row"><span class="ide-dot${t.upToDate ? ' on' : ''}"></span><span class="ide-name notranslate">${esc(t.name)}</span><span class="muted ide-state">${esc(label)}</span>${btn}</div>`;
    }).join('');
    box.querySelectorAll('[data-ide]').forEach((b) => b.onclick = async () => {
      const t = r.targets.find((x) => x.id === b.dataset.id);
      if (!t) return;
      if (b.dataset.ide === 'ext') {
        const obs = t.family === 'obsidian';
        const ok = obs
          ? await confirmDialog(T('Install the Agent Client plugin?'), T('{0} needs the “Agent Client” community plugin (by RAIT-09) to talk to Comedy Harness. This downloads it from GitHub (about 1 MB) into this vault, turns it on, then connects.', t.name), T('Download and install'), T('Cancel'))
          : await confirmDialog(T('Install the ACP Client extension?'), T('{0} needs the “ACP Client” extension (formulahendry.acp-client) to talk to Comedy Harness. This downloads it from the editor’s extension marketplace (a small download), then connects.', t.name), T('Download and install'), T('Cancel'));
        backToList();
        if (!ok) return;
        toast(obs ? T('Installing the Agent Client plugin in {0}…', t.name) : T('Installing the extension in {0}…', t.name));
        const x = await run(t, '/api/ide/extension', { id: t.id }, T('Installing…'));
        if (!x) return;
        toast(`${T('Connected to {0}.', t.name)}${restartNote(t)}${obs && x.restrictedMode ? ` ${T('When Obsidian asks whether you trust this vault’s author, trust it so the plugin can run.')}` : ''}`);
        return;
      }
      const off = b.dataset.ide === 'off';
      const x = await run(t, '/api/ide/connect', { id: t.id, remove: off }, off ? T('Disconnecting…') : T('Connecting…'));
      if (!x) return;
      toast(off ? T('Disconnected from {0}.', t.name) : `${T('Connected to {0}.', t.name)}${restartNote(t)}`);
    });
  };
  const asked = Date.now();
  api('/api/ide').then((r) => show(r, asked)).catch(() => show({ error: T('Couldn’t look for IDEs.') }, asked));
  const test = el.querySelector('#s-ide-test');
  if (test) test.onclick = async () => {
    const out = el.querySelector('#s-ide-test-out');
    test.disabled = true; out.textContent = T('Starting the agent the way an IDE does…');
    const r = await api('/api/ide/test', { method: 'POST' }).catch((e) => ({ ok: false, error: e.message }));
    if (!out.isConnected) return;
    test.disabled = false;
    out.textContent = r.ok ? T('It answers (ACP version {0}).', r.protocolVersion) : T('It didn’t answer: {0}', r.error || '');
  };
}

// Settings → Permissions: the operating system sandbox (lib/sandbox.js): its state, setting up the Windows users and
// firewall rule (the UAC prompt is the user's), removing them, and a check that a command in it cannot read the home
// folder or a protected .env, cannot reach the internet with Internet Off, and leaves no folder access behind.
// The check's lines are worded here by their key (the server's own wording is English, for the CLI).
const SBX_CHECKS = {
  home: () => [T('Could not read a file in your home folder.'), T('Could read a file in your home folder.')],
  protectedFile: () => [T('Could not read a protected .env file.'), T('Could read a protected .env file.')],
  network: () => [T('Could not reach the internet with Internet Off.'), T('Could reach the internet with Internet Off.')],
  aclClean: () => [T('Its folder access was all taken back afterwards.'), T('Some folder access was left behind afterwards.')],
};
function mountSandbox(el) {
  const box = el.querySelector('#s-sbx-actions');
  if (!box) return;
  let lastTest = null; // the newest check's results, shown under the buttons until the section is drawn anew
  const show = async () => {
    const st = await api('/api/sandbox/status').catch(() => null);
    if (!st || !box.isConnected) return;
    const win = st.platform === 'win32';
    const line = !win ? (st.ready ? T('{0} is installed.', st.kind) : T('{0} is not installed on this computer.', st.kind))
      : !st.installed ? T('The Windows sandbox users are not set up yet.')
        : st.helperReady === false ? T('.NET Framework 4 (csc.exe) was not found, so the sandbox’s helper program cannot be built.')
          : !st.hasPassword ? T('The sandbox users exist, but this copy of Comedy Harness has no password for them. Set up again to give them new ones.')
          : st.needsUpgrade ? T('Ready, but set up by an older version: Windows Firewall does not block its network yet. Set up again to add the firewall rule and the Internet On user.')
            : !st.network ? T('Ready, but Windows Firewall is turned off, so its network is not blocked.')
              : T('Ready. Windows Firewall blocks its internet when Internet is Off or Allowlisted domains only.');
    // What changes when it is on, said before anyone ticks it.
    const note = el.querySelector('#s-sbx-note');
    const points = win
      ? [T('Commands run as a separate Windows user (ComedySandbox, or ComedySandboxNet when Internet is On), started directly by a small helper program. Stopping a command stops everything it started.'),
        T('The first command in a project gives that user access to the project folder. Comedy Harness takes it back when it closes.'),
        T('In PowerShell the project shows as the drive ComedyWork:\\.'),
        T('Internet Off: every connection is blocked, even from programs that ignore proxy settings. Allowlisted domains only: only the allowed sites, through Comedy Harness’s local proxy. Internet On: not blocked.'),
        T('Connections to this computer itself (localhost) are not blocked: Windows Firewall does not filter them.')]
      : [T('Commands cannot see your home folder (only toolchains such as nvm or cargo), so caches and settings kept there (npm, git) are not used.'), T('With Internet set to Off, commands have no network either.')];
    const results = lastTest?.checks ? `<ul class="sbx-checks">${Object.entries(lastTest.checks).filter(([k]) => SBX_CHECKS[k]).map(([k, c]) => `<li class="${c.ok ? 'ok' : 'bad'}">${ic(c.ok ? 'check' : 'x', 'sm')}<span>${esc(SBX_CHECKS[k]()[c.ok ? 0 : 1])}</span></li>`).join('')}</ul>` : '';
    if (note) note.innerHTML = `${results}<b>${esc(T('When it is on, in the Sandbox preset:'))}</b><ul>${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
    const setupBtn = win && (!st.ready || st.needsUpgrade) && st.helperReady !== false ? `<button class="btn small" data-sbx="install">${esc(st.installed ? T('Set up again (administrator)') : T('Set up (administrator)'))}</button>` : '';
    box.innerHTML = `<span class="muted" style="font-size:12px;flex:1 1 100%">${esc(line)}</span>${setupBtn}${win && st.installed ? `<button class="btn small" data-sbx="cleanup" title="${esc(T('The sandbox user keeps access to each project folder it worked in. This takes it back from all of them; it is given again the next time a command runs there.'))}">${esc(T('Clean up sandbox folder permissions'))}</button><button class="btn small" data-sbx="uninstall">${esc(T('Remove'))}</button>` : ''}${st.ready ? `<button class="btn small" data-sbx="test">${esc(T('Test'))}</button>` : ''}`;
    box.querySelectorAll('[data-sbx]').forEach((b) => b.onclick = async () => {
      const k = b.dataset.sbx;
      if (k === 'install' && !(await confirmDialog(T('Set up the Windows sandbox users?'), T('Windows asks once for administrator rights (its UAC prompt) to create two local users with few rights and random passwords that only this app can read (ComedySandbox, and ComedySandboxNet for Internet On), and a Windows Firewall rule that blocks ComedySandbox’s internet. Commands in the Sandbox preset then run as those users.'), T('Set up')))) return;
      if (k === 'uninstall' && !(await confirmDialog(T('Remove the sandbox users?'), T('Windows asks for administrator rights to delete the ComedySandbox and ComedySandboxNet users, their files and the firewall rule. The OS sandbox is turned off.'), T('Remove')))) return;
      b.disabled = true;
      if (k === 'cleanup') {
        const r = await api('/api/sandbox/cleanup', { method: 'POST', body: JSON.stringify({ all: true }) }).catch((err) => ({ ok: false, errors: [err.message] }));
        const n = r.cleaned?.length || 0;
        toast(r.errors?.length ? T('Some folders could not be cleaned: {0}', r.errors[0]) : n ? T(n === 1 ? 'The sandbox user no longer has access to {0} folder.' : 'The sandbox user no longer has access to {0} folders.', n) : T('The sandbox user has no folder access to take back.'), !!r.errors?.length);
        show(); return;
      }
      if (k === 'test') {
        b.textContent = T('Testing…');
        const r = await api('/api/sandbox/test', { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, output: err.message }));
        lastTest = r;
        const failed = Object.entries(r.checks || {}).find(([key, c]) => !c.ok && SBX_CHECKS[key]);
        toast(r.ok ? T('The sandbox works: every check passed.') : T('The sandbox check failed: {0}', failed ? SBX_CHECKS[failed[0]]()[1] : String(r.output || '').split('\n').filter(Boolean).pop() || ''), !r.ok);
      } else {
        toast(T('Waiting for Windows (answer its administrator prompt)…'));
        const r = await api(`/api/sandbox/${k}`, { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, log: err.message }));
        // Setting it up is the choice to use it: the server switches it on (and Remove off); the box follows.
        const on = r.ok && k === 'install';
        toast(on ? T('Set up and switched on for the Sandbox preset.') : r.ok ? T('Done.') : r.log === 'cancelled' ? T('Cancelled.') : T('It did not work: {0}', r.log || ''), !r.ok);
        if (r.ok) { state.settings.osSandbox = on; const c = el.querySelector('#s-os-sbx'); if (c) c.checked = on; }
      }
      show();
    });
  };
  show();
}

function openTransfer(tab = 'export') {
  const tabs = `<div class="tabs"><button data-tab="export" class="${tab === 'export' ? 'on' : ''}">${ic('download')} Export</button><button data-tab="import" class="${tab === 'import' ? 'on' : ''}">${ic('upload')} Import</button></div>`;
  const exportBody = `
    <p class="sub">Save your chats to a file. Copy it to another device (USB, email, cloud drive…) and import it there. No sign-in needed.</p>
    <label class="check"><input type="radio" name="scope" value="all" checked> <span>All chats (${state.sessions.length})</span></label>
    <label class="check"><input type="radio" name="scope" value="pick"> <span>Choose chats…</span></label>
    <div class="pick-list hidden" id="pick-list">${state.sessions.map((s) => `<label class="check"><input type="checkbox" value="${esc(s.id)}"> <span class="notranslate">${esc(s.title)}</span></label>`).join('') || '<p class="muted">No chats yet.</p>'}</div>
    <div class="field" style="margin-top:10px"><label for="x-format">${esc(T('Format'))}</label><select id="x-format"><option value="json">${esc(T('JSON (to import here or on another PC)'))}</option><option value="html">${esc(T('Export as HTML (offline)'))}</option><option value="md">${esc(T('Export as Markdown'))}</option></select></div>
    <label class="check"><input type="checkbox" id="x-settings"> <span>Include settings (instructions, permissions, skills, memory). API keys and provider URLs are never exported.</span></label>
    <label class="check"><input type="checkbox" id="x-redact" checked> <span><b>${esc(T('Redact secrets & personal paths'))}</b> ${esc(T('Keys, tokens, passwords, emails and your user folder are replaced before the file is saved.'))}</span></label>
    <div class="modal-actions"><button class="btn" data-x="md" ${state.current?.messages.length ? '' : 'disabled'}>Current chat as Markdown</button><button class="btn primary" data-x="export">Export</button></div>`;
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
        $('#import-result', el).innerHTML = `<p>${ic('circle-check', 'inl')} <b>${r.added}</b> new, <b>${r.updated}</b> updated, <b>${r.skipped}</b> already up to date${r.invalid ? `, <b>${r.invalid}</b> invalid` : ''}.</p>`;
      };
      zone.onclick = () => inp.click();
      inp.onchange = () => inp.files.length && go(inp.files);
      zone.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); };
      zone.ondragleave = () => zone.classList.remove('over');
      zone.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.remove('over'); if (e.dataTransfer.files.length) go(e.dataTransfer.files); };
      el.querySelector('[data-x=close]').onclick = closeModal;
    }
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); };
}

async function openModels() {
  let ps = [];
  try { ps = (await ollama('/api/ps', undefined, 'GET')).models || []; } catch { /* ignore */ }
  const running = new Set(ps.map((p) => p.name));
  const rows = state.models.ollama.map((m) => `<div class="model-row" data-name="${esc(m.name)}">
      <div class="grow"><div class="mr-name"><span class="notranslate">${esc(m.name)}</span> ${running.has(m.name) ? '<span class="badge tools">loaded</span>' : ''}</div>
      <div class="mr-info">${[m.params, m.quant, fmtBytes(m.size), m.ctx ? `${Math.round(m.ctx / 1024)}k ctx` : ''].filter(Boolean).map(esc).join(' · ')} ${(m.caps || []).filter((c) => c !== 'completion').map((c) => `<span class="badge ${esc(c)}">${esc(c)}</span>`).join(' ')}</div></div>
      <button class="btn small" data-m="use">Use</button>
      ${running.has(m.name) ? '<button class="btn small" data-m="unload" title="Free memory">Unload</button>' : ''}
      <button class="btn small danger" data-m="delete">Delete</button></div>`).join('');
  openModal(`<h2>Local models</h2>
    <p class="sub">${state.models.ollamaOk ? `Ollama is running at ${esc(state.settings.ollamaUrl)}.` : `${ic('alert', 'inl')} Can’t reach Ollama at ${esc(state.settings.ollamaUrl)}. Start the Ollama app, then reopen this.`}</p>
    ${rows || '<p class="muted">No local models installed.</p>'}
    <div class="field" style="margin-top:16px"><label>Get a model from the Ollama library</label>
      <div style="display:flex;gap:8px"><input type="text" id="pull-name" placeholder="e.g. qwen3:8b, gemma3:4b, deepseek-r1:8b" style="flex:1"><button class="btn primary" id="pull-btn" ${!state.models.ollamaOk ? 'disabled' : ''}>Download</button></div>
      <div class="help">You’ll be asked to confirm before anything downloads. Models are usually several GB.</div>
      <div id="pull-status"></div></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('.model-row').forEach((row) => {
      const name = row.dataset.name;
      row.querySelector('[data-m=use]').onclick = () => { selectModel(`ollama:${name}`); closeModal(); toast(`Now using ${name}`); };
      row.querySelector('[data-m=unload]')?.addEventListener('click', async () => { await ollama('/api/generate', { model: name, keep_alive: 0 }); toast(`${name} unloaded`); openModels(); });
      row.querySelector('[data-m=delete]').onclick = async () => {
        if (!(await confirmDialog(`Delete ${name}?`, 'The model files will be removed from this computer. You can download it again later.', 'Delete'))) { openModels(); return; }
        try { await ollama('/api/delete', { model: name }, 'DELETE'); toast(`${name} deleted`); } catch (e) { toast(e.message, true); }
        await loadModels(); openModels();
      };
    });
    $('#pull-btn', el).onclick = () => pullModel($('#pull-name', el).value.trim());
    $('#pull-name', el).onkeydown = (e) => { if (e.key === 'Enter') pullModel(e.target.value.trim()); };
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); };
}

async function pullModel(name) {
  if (!name) return;
  // Always ask before downloading anything.
  if (!(await confirmDialog(`Download “${name}”?`, `This downloads the model from the Ollama library (ollama.com) onto this computer. It can be several gigabytes and take a while.`, 'Yes, download it'))) { openModels(); return; }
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
    toast(`${name} is ready`);
    await loadModels();
    openModels();
  } catch (e) {
    if ($('#pull-text')) $('#pull-text').textContent = ac.signal.aborted ? 'Download cancelled.' : `Failed: ${e.message}`;
  }
}

async function openWorkspacePicker(startPath) {
  const s = state.current;
  let data;
  try { data = await api('/api/fs/dirs', { method: 'POST', body: JSON.stringify({ path: startPath || s?.workspace }) }); }
  catch { data = await api('/api/fs/dirs', { method: 'POST', body: JSON.stringify({ path: state.info.home }) }); }
  openModal(`<h2>Working folder</h2><p class="sub">The agent reads, writes and runs commands here.</p>
    <div class="field" style="display:flex;gap:8px"><input type="text" id="ws-path" value="${esc(data.path)}"><button class="btn" id="ws-go">Go</button></div>
    <div class="dir-list">${data.parent ? `<div data-dir="${esc(data.parent)}">${ic('up', 'inl')} ..</div>` : ''}${data.dirs.map((d) => `<div data-dir="${esc(`${data.path.replace(/[\\/]$/, '')}${state.info.platform === 'win32' ? '\\' : '/'}${d}`)}">${ic('folder', 'inl')} ${esc(d)}</div>`).join('') || '<div class="muted">(no subfolders)</div>'}</div>
    <div class="modal-actions"><button class="btn" id="ws-new">New folder…</button><button class="btn" data-x="close">Cancel</button><button class="btn primary" id="ws-use">Use this folder</button></div>`, (el) => {
    el.querySelectorAll('[data-dir]').forEach((d) => d.onclick = () => openWorkspacePicker(d.dataset.dir));
    $('#ws-go', el).onclick = () => openWorkspacePicker($('#ws-path', el).value);
    $('#ws-path', el).onkeydown = (e) => { if (e.key === 'Enter') openWorkspacePicker(e.target.value); };
    el.querySelector('[data-x=close]').onclick = closeModal;
    $('#ws-new', el).onclick = async () => {
      const name = await promptDialog('New folder name', '');
      if (!name) { openWorkspacePicker(data.path); return; }
      const r = await api('/api/fs/mkdir', { method: 'POST', body: JSON.stringify({ path: `${data.path}${state.info.platform === 'win32' ? '\\' : '/'}${name}` }) });
      openWorkspacePicker(r.path);
    };
    $('#ws-use', el).onclick = () => {
      if (!s) return;
      s.workspace = $('#ws-path', el).value.trim() || data.path; delete s.noFolder;
      const sum = state.sessions.find((x) => x.id === s.id); if (sum) sum.workspaceExists = true;
      touch(s, false, true); renderHeader(); closeModal(); toast(`Working folder: ${s.workspace}`);
    };
  });
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); };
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
    : `<div class="m-item" data-i="${i}">${it.icon ? `<span class="mi-ico">${it.icon}</span>` : ''}<div class="mi-text">${it.badge ? `<span class="mi-title"><b>${esc(it.label)}</b><span class="pp-rec">${esc(it.badge)}</span></span>` : `<b${it.nt ? ' class="notranslate"' : ''}>${esc(it.label)}</b>`}${it.desc ? `<small${it.nt ? ' class="notranslate"' : ''}>${esc(it.desc)}</small>` : ''}</div>${it.sel ? '<span class="mi-check">✓</span>' : ''}</div>`)).join(''); // nt: a name or a command, never translated
  document.body.append(el);
  placePop(el, anchor, 'down', 'left');
  el.onclick = (e) => { const it = e.target.closest('[data-i]'); if (it) { closePop(); onPick(items[+it.dataset.i]); } };
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });
window.addEventListener('resize', closePop);

// ------------------------------------------------------------------ picture and video shape (public/mediaratio.js)
// Per chat, from + → Picture and video shape, the chip beside + once one is picked, or /ratio. Default: the AI picks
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
  items.push({ sep: true }, { key: '', hint: true, label: T('Add modes'), desc: T('A Markdown file in .comedy/modes (this project) or ~/.comedy/modes (every project).') });
  popMenu(anchor, items, (it) => (it.hint ? openCustomizationsModal('rules') : setMode(it.key)));
}

function openPermMenu(anchor) {
  const s = state.current; if (!s) return;
  const wasOpen = $('#pop')?.dataset.for === anchor.id;
  closePop();
  if (wasOpen) return;
  const eff = effectivePerm(s);
  const el = document.createElement('div');
  el.className = 'menu pop perm-pop'; el.id = 'pop'; el.dataset.for = anchor.id;
  const proj = eff.project;
  let curExt = eff.externalFiles || 'ask';
  let curNet = eff.internetAccess || 'on';
  el.innerHTML = `
    <div class="perm-pop-head">
      <span class="pph-title">${ic('shield')} Permissions &amp; Safety</span>
      <span class="cust-badge">${proj ? `Project: ${esc(proj.name)}` : 'Global / Chat'}</span>
    </div>
    <div class="perm-presets">
      ${Object.entries(PERMS).map(([k, v]) => `<button class="perm-preset ${eff.preset === k ? 'on' : ''}" data-preset="${k}">
        <span class="pp-ico">${ic('shield')}</span>
        <span class="pp-text"><span class="pp-title"><b>${esc(v.short)}</b>${k === 'reads' ? '<span class="pp-rec">Recommended</span>' : ''}</span><small>${esc(v.desc)}</small></span>
        ${eff.preset === k ? `<span class="pp-check">${ic('circle-check')}</span>` : ''}
      </button>`).join('')}
    </div>
    <div class="perm-toggles">
      <label class="perm-switch"><span><b>Always ask before downloading</b><small>Installs, curl -o, iwr, winget, ollama pull · even in Turbo</small></span><span class="perm-ctl"><input type="checkbox" class="switch" id="pp-dl" ${eff.askBeforeDownload !== false ? 'checked' : ''}></span></label>
      <div class="perm-switch"><span><b>External files</b><small>Paths outside working folder</small></span><span class="perm-ctl"><span class="seg" id="pp-ext-seg"><button type="button" data-ext="ask" class="${curExt === 'ask' ? 'on' : ''}">Ask first</button><button type="button" data-ext="allow" class="${curExt === 'allow' ? 'on' : ''}">Allow</button></span></span></div>
      <div class="perm-switch"><span><b>Internet &amp; browser</b><small>Web search, links and browsing</small></span><span class="perm-ctl"><span class="seg" id="pp-net-seg"><button type="button" data-net="on" class="${curNet === 'on' ? 'on' : ''}">On</button><button type="button" data-net="allowlist" class="${curNet === 'allowlist' ? 'on' : ''}" title="Allowlisted domains only">List</button><button type="button" data-net="off" class="${curNet === 'off' ? 'on' : ''}">Off</button></span></span></div>
      ${proj ? `<label class="perm-switch"><span><b>Save to ${esc(proj.name)}</b><small>Keep these settings for this project</small></span><span class="perm-ctl"><input type="checkbox" class="switch" id="pp-proj-save" ${proj.permissions ? 'checked' : ''}></span></label>` : ''}
    </div>
    <div class="perm-pop-foot">
      <button class="aux-mini" id="pp-lists">Allowlists…</button>
      <button class="aux-mini" id="pp-reset">Reset chat grants (${(s.allowedTools || []).length})</button>
    </div>`;
  document.body.append(el);
  // Both choice controls get the same width (the wider of the two), so the rows line up exactly.
  // Measured with the opening animation paused: mid-animation the popover is scaled to 98%, which made the
  // measured width ~2px too small and clipped the last button.
  const segs = [$('#pp-ext-seg', el), $('#pp-net-seg', el)];
  reserveBold(el);
  el.style.animation = 'none';
  const segW = Math.ceil(Math.max(...segs.map((x) => x.getBoundingClientRect().width)));
  segs.forEach((x) => { x.style.width = `${segW}px`; });
  el.style.animation = '';
  placePop(el, anchor, 'up', 'right');

  const savePolicy = async (presetOverride) => {
    const preset = presetOverride || eff.preset;
    const policyPatch = {
      toolApproval: preset,
      askBeforeDownload: $('#pp-dl', el).checked,
      externalFiles: curExt,
      internetAccess: curNet,
      allowlistCommands: eff.allowlistCommands,
      denylistCommands: eff.denylistCommands,
      allowlistDomains: eff.allowlistDomains,
    };
    const saveToProj = proj && $('#pp-proj-save', el)?.checked;
    if (saveToProj) {
      const updated = await api(`/api/projects/${encodeURIComponent(proj.id)}`, { method: 'PUT', body: JSON.stringify({ permissions: policyPatch }) });
      state.projects = state.projects.map((x) => (x.id === proj.id ? updated : x));
      delete s.permission; // follow the project's setting from now on
    } else {
      s.permission = preset; delete s.permissionByMode; // your own choice: a custom mode's preset no longer replaces it
      await putSettings({ permissionPreset: preset, permissions: { ...(state.settings.permissions || {}), ...policyPatch } });
    }
    touch(s, false, true);
    renderHeader();
  };
  el.querySelectorAll('[data-preset]').forEach((b) => b.onclick = async () => { await savePolicy(b.dataset.preset); closePop(); });
  $('#pp-dl', el).onchange = () => savePolicy();
  $('#pp-ext-seg', el).onclick = (e) => {
    const b = e.target.closest('[data-ext]'); if (!b) return;
    curExt = b.dataset.ext;
    $$('#pp-ext-seg button', el).forEach((x) => x.classList.toggle('on', x.dataset.ext === curExt));
    savePolicy();
  };
  $('#pp-net-seg', el).onclick = (e) => {
    const b = e.target.closest('[data-net]'); if (!b) return;
    curNet = b.dataset.net;
    $$('#pp-net-seg button', el).forEach((x) => x.classList.toggle('on', x.dataset.net === curNet));
    savePolicy();
  };
  $('#pp-proj-save', el)?.addEventListener('change', () => savePolicy());
  $('#pp-reset', el).onclick = () => { s.allowedTools = []; touch(s, false, true); toast('Reset chat-level tool grants'); closePop(); };
  $('#pp-lists', el).onclick = () => { closePop(); openAllowlistModal(proj); };
}

function openAllowlistModal(proj) {
  const gp = state.settings.permissions || {};
  const cur = proj?.permissions || gp;
  openModal(`<h2>Allowlists &amp; Denylists</h2>
    <p class="sub">${proj ? `Editing rules for Project <b class="notranslate">${esc(proj.name)}</b>` : 'Global command &amp; domain policies'} (Download Guard still protects against unconfirmed installs/downloads).</p>
    <div class="field"><label>Auto-allowed command prefixes (one per line)</label><textarea id="al-cmd">${esc((cur.allowlistCommands || []).join('\n'))}</textarea></div>
    <div class="field"><label>Denied command substrings (always blocked)</label><textarea id="dl-cmd">${esc((cur.denylistCommands || []).join('\n'))}</textarea></div>
    <div class="field"><label>Allowlisted domains (used when Internet mode = Allowlist)</label><textarea id="al-dom">${esc((cur.allowlistDomains || []).join('\n'))}</textarea></div>
    ${(() => { const x = extraPermsFor(state.current?.workspace); const pol = x?.policy?.rules || []; const loc = x?.local?.rules || []; return pol.length || loc.length || x?.policy?.disableTurbo ? `<div class="help" style="margin-bottom:8px">${pol.length ? `${esc(T('Also applied, from your organization\'s managed policy ({0}):', x.policy.file))}<br><span class="mono notranslate">${pol.map(esc).join('<br>')}</span><br>` : ''}${loc.length ? `${esc(T('Also applied, from this project\'s local settings ({0}):', x.local.file))}<br><span class="mono notranslate">${loc.map(esc).join('<br>')}</span><br>` : ''}${x?.policy?.disableTurbo ? esc(T('Turbo is turned off by the managed policy.')) : ''}</div>` : ''; })()}
    <div class="field"><label>Permission rules (one per line: deny, ask or allow, a tool, and what it is used on)</label><textarea id="pr-rules" class="mono notranslate" spellcheck="false" placeholder="deny read_file(**/.env)&#10;ask run_command(git push*)&#10;allow run_command(npm test)&#10;deny web_fetch(domain:example.com)">${esc((cur.rules || []).join('\n'))}</textarea></div>
    <div class="modal-actions"><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
    const parseLines = (id) => $(`#${id}`, el).value.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=save]').onclick = async () => {
      // Rules are one per line (a pattern can hold commas: {a,b}); lines starting with # are notes.
      const ruleText = $('#pr-rules', el).value;
      const bad = badRuleLines(ruleText);
      if (bad.length) { toast(T('Not a rule: {0} (write deny, ask or allow, then a tool, like deny read_file(**/.env)).', bad[0]), true); return; }
      const rules = ruleText.split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
      const next = { ...cur, allowlistCommands: parseLines('al-cmd'), denylistCommands: parseLines('dl-cmd'), allowlistDomains: parseLines('al-dom'), rules };
      if (proj) {
        const up = await api(`/api/projects/${encodeURIComponent(proj.id)}`, { method: 'PUT', body: JSON.stringify({ permissions: next }) });
        state.projects = state.projects.map((x) => (x.id === proj.id ? up : x));
      } else {
        await putSettings({ permissions: { ...(state.settings.permissions || {}), ...next } });
      }
      closeModal(); renderHeader(); toast('Allowlists updated');
    };
  });
  backdropCloses();
}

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
    { none: true, label: 'No project', sel: !!s.noFolder, icon: ic('folder-off') },
    { sep: true },
    { browse: true, label: 'Choose folder…', icon: ic('plus') },
    { ssh: true, label: 'SSH folder…', icon: ic('globe') },
    { addProj: true, label: 'Add / Manage Projects…', icon: ic('box') },
    { sep: true },
    { env: true, label: 'Environments…', icon: ic('server') },
    { doctor: true, label: 'Setup check…', icon: ic('pulse') },
  ];
  popMenu(anchor, items, async (it) => {
    if (it.env) { openEnvironments(s); return; }
    if (it.doctor) { openDoctor(s); return; }
    if (it.addProj) { openProjectModal(); return; }
    if (it.ssh) { openSshFolder(s); return; }
    if (it.browse) { chooseFolder(s); return; }
    if (it.none) {
      s.workspace = ''; s.noFolder = true; s.noProject = true; state.activeProjectId = null;
      touch(s, false, true); renderHeader(); renderSidebar();
      if (!s.messages.length) $('#starters').innerHTML = startersHtml(); // no project to tour
      return;
    }
    const wasNone = !!s.noFolder;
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
  openModal(`<h2>${esc(T('SSH folder'))}</h2>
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
      res.textContent = r.ok ? T('It answers: {0}', r.info) : (r.error || T('It did not answer.'));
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

function openCheckoutMenu(anchor) {
  const s = state.current; if (!s) return;
  const items = [
    { key: 'local', label: 'Local Checkout', desc: 'Work directly in the selected project folder', sel: (s.checkoutMode || 'local') === 'local' },
    { key: 'worktree', label: 'Git Worktree (Isolated)', desc: 'Creates a dedicated git worktree + branch in temp for parallel isolation', sel: s.checkoutMode === 'worktree' },
    { key: 'branch', label: 'New Git Branch', desc: 'Creates and switches to a new git branch inside this workspace', sel: s.checkoutMode === 'branch' },
    { sep: true },
    { env: true, label: 'Environments…', desc: 'Saved setups: local folder, worktree, SSH or WSL' },
  ];
  popMenu(anchor, items, async (it) => {
    if (it.env) { openEnvironments(s); return; }
    if (it.key === 'local') { s.checkoutMode = 'local'; touch(s, false, true); renderHeader(); return; }
    const branchName = await promptDialog(`Branch name for ${it.label}`, `comedy-${Date.now().toString(36).slice(-4)}`);
    if (!branchName) return;
    try {
      const r = await api('/api/workspace/checkout', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, mode: it.key, branchName }) });
      s.checkoutMode = r.mode;
      if (r.workspace) { s.workspace = r.workspace; delete s.noFolder; }
      touch(s, false, true); renderHeader(); renderSidebar();
      toast(`Switched to ${it.label}${r.branch ? ` (${r.branch})` : ''}`);
      // A new worktree starts from the last commit: uncommitted changes in the folder stay behind.
      if (r.dirty && it.key === 'worktree') setTimeout(() => toast(T('The new copy starts from the last commit: {0} uncommitted changes in the folder are not in it.', r.dirty)), 1800);
    } catch (e) { toast(e.message, true); }
  });
}

async function launchIde(folder, target = 'auto') {
  if (!folder) { toast('No project: this chat has no folder to open. Pick one in the folder menu first.'); return; }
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
    { label: 'Open folder in Explorer', run: () => launchIde(ws, 'explorer') },
    { sep: true },
    { label: 'Copy working folder path', run: () => { if (!ws) { toast('No project: this chat has no working folder.'); return; } navigator.clipboard.writeText(ws); toast('Copied path'); } },
    { label: 'Open Customizations…', run: () => openCustomizationsModal() },
    { label: 'Add Project…', run: () => openProjectModal() },
    { label: 'Environments…', run: () => openEnvironments(s) },
    ...(ws && !/^(ssh|wsl):/i.test(ws) ? [{ label: 'GitHub…', run: () => openGitHubModal(gitCtx(s), 'prs') }] : []),
    { label: 'Setup check…', run: () => openDoctor(s) },
    ...(s?.messages.length ? [{ sep: true }, { label: 'Export chat as Markdown', run: () => exportMarkdown(s) }, { label: 'Fork chat', run: () => forkChat(s) }, { label: 'Rewind…', run: () => openRewind(s) }] : []),
  ];
}

function openProjectModal(prefillPath = '') {
  openModal(`<h2>Add Project</h2><p class="sub">Pin a folder under <b>Projects</b> with nested chats, rules, and per-project permissions.</p>
    <div class="field"><label>Folder path</label><div style="display:flex;gap:8px"><input type="text" id="pr-path" value="${esc(prefillPath || state.current?.workspace || '')}" placeholder="C:\\path\\to\\project"><button class="btn" data-browse="#pr-path">Browse…</button></div></div>
    <div class="field"><label>Project name (optional)</label><input type="text" id="pr-name" placeholder="Defaults to folder name"></div>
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
    <div class="field"><label>Default checkout mode</label><select id="ps-co">${Object.entries(CHECKOUT_MODES).map(([k, l]) => `<option value="${k}" ${(p.checkoutMode || 'local') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="field"><label>Folder path</label><div style="display:flex;gap:8px"><input type="text" id="ps-path" value="${esc(p.path)}"><button class="btn" data-browse="#ps-path">Browse…</button></div></div>
    <div class="field"><label>Project rules (injected automatically in chats for this project)</label><textarea id="ps-rules" placeholder="e.g. Never touch prod configs. Always run tests before finishing.">${esc(p.rules || '')}</textarea></div>
    <div class="field"><label>Startup / Test command</label><input type="text" id="ps-cmd" value="${esc(p.startupCommand || '')}" placeholder="npm test"></div>
    <div class="field"><label>Obsidian vault for this project (optional)</label><div style="display:flex;gap:8px"><input type="text" id="ps-vault" value="${esc(p.vault || '')}" placeholder="${esc(state.settings.obsidianVault ? `Uses the one in Settings: ${state.settings.obsidianVault}` : 'Uses the one in Settings → Obsidian')}"><button class="btn" data-browse="#ps-vault" data-purpose="vault">Browse…</button></div>
      <div class="help">Notes asked for in this project's chats go here instead of the vault in Settings.</div></div>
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
        vaultCache = { ws: null, at: 0, info: null };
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
  if (!(await confirmDialog(`Remove “${p.name}” from Projects?`, 'Nothing is deleted. Its conversations move back to Conversations.', 'Remove'))) return false;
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
  toast(`Moved “${s.title || 'Untitled'}” to Conversations`);
}

// CodeGraph's routes answer a problem as { error: code, detail } (lib/codegraph.js); this is what each code tells the user.
function cgErrorText(code, detail) {
  return {
    'no-folder': T('Open a chat with a project folder to index its code.'),
    home: T('CodeGraph indexes a project, not your whole home folder or a drive. Open a project folder.'),
    remote: T('This chat’s folder is on another computer, so CodeGraph can’t index it from here.'),
    'not-installed': T('CodeGraph is not installed.'),
  }[code] || T('CodeGraph could not do it: {0}', detail || code || '');
}
async function cgCall(path, body) {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok && !j.error ? j : { error: j.error || 'failed', detail: j.detail || `${r.status} ${r.statusText}` };
  } catch (e) { return { error: 'failed', detail: e.message }; }
}

// The parts of Customizations in public/custmore.js; back returns to the tab they were opened from.
function custMoreCtx(ws, tab) {
  return {
    api, esc, T, toast, confirmDialog, openModal, closeModal, workspace: ws || '', sessionId: state.current?.id || '',
    back: () => openCustomizationsModal(tab),
    refresh: async () => { state.settings = await api('/api/settings'); },
  };
}
async function openCustomizationsModal(tab = 'skills') {
  const ws = state.current?.workspace || state.settings.defaultWorkspace;
  const cust = await api(`/api/customizations?workspace=${encodeURIComponent(ws)}`).catch(() => state.customizations || { skills: [], rules: [], mcpServers: [], rea: {} });
  state.customizations = cust;
  // RTK (a built-in plugin) counts on every tab: its status is read once and remembered; the Plugins tab reads it
  // fresh, with its savings.
  const [plugs, modList, rtk] = await Promise.all([api('/api/plugins').catch(() => ({ plugins: [], marketplaces: [] })), api('/api/mods').catch(() => ({ mods: [] })), tab === 'plugins' ? api('/api/rtk').catch(() => null) : state.rtkFound === undefined ? api('/api/rtk?gain=0').catch(() => null) : null]);
  if (rtk) state.rtkFound = !!rtk.found;
  const tabs = [['plugins', T('Plugins ({0})', (plugs?.plugins?.length || 0) + (state.rtkFound ? 1 : 0))], ['skills', `Skills (${cust.skills?.length || 0})`], ['rules', `Rules (${cust.rules?.length || 0})`], ['agents', T('Helper agents ({0})', cust.agents?.length || 0)], ['rea', 'REA'], ['mcp', 'MCP & Local Models'], ['extensions', T('Extensions & sidecars')]];
  let body = '';
  if (tab === 'agents') {
    // Your own helper agents (lib/agents.js): what each may use, which model, how many steps, its own Git copy.
    body = `<p class="sub" style="margin:0 0 10px">${esc(T('Helpers the AI can hand work to with delegate_task. Each is a Markdown file with its own tools, model and instructions: in .comedy/agents or .agents/agents for this project, or in ~/.comedy/agents for every project. The README has an example.'))}</p>
    <div class="cust-grid">${(cust.agents || []).map((a) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(a.name)}</span><span class="cust-badge">${esc(T(a.scope === 'workspace' ? 'this project' : 'yours, every project'))}</span></div>
      ${a.description ? `<p class="notranslate">${esc(a.description)}</p>` : ''}
      <p class="mono notranslate" style="font-size:11.5px">${esc([a.tools ? a.tools.join(', ') : T('all tools'), a.model || T('the chat’s model'), T('{0} steps', a.steps), a.isolation === 'worktree' ? T('own Git copy') : ''].filter(Boolean).join(' · '))}</p>
      <p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(a.path)}</p>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No helper agents here yet.'))}</div>`}</div>`;
  }
  if (tab === 'plugins') {
    // Plugins (lib/plugins.js): installed ones, the marketplaces you added, and the mods (yours and the plugins').
    const partsLine = (x) => (x ? [x.commands?.length && T('commands: {0}', x.commands.length), x.skills?.length && T('skills: {0}', x.skills.length), x.agents?.length && T('helper agents: {0}', x.agents.length), x.hooks && T('hooks'), x.mcpServers?.length && T('MCP servers: {0}', x.mcpServers.length), x.mods?.length && T('mods: {0}', x.mods.length)].filter(Boolean).join(' · ') : '');
    body = `<div class="aux-actions" style="margin-bottom:10px">
      <button class="btn small primary" id="cu-plugin-install">+ ${esc(T('Install plugin'))}</button>
      <button class="btn small" id="cu-market-add">+ ${esc(T('Add marketplace'))}</button>
    </div>
    <p class="sub" style="margin:0 0 10px">${esc(T('A plugin bundles skills, slash commands, helper agents, hooks, MCP servers and mods. Install one from a folder, a .zip, a Git repository, GitHub (owner/repo), npm (npm:name) or a marketplace; an MCP bundle (.mcpb or .dxt) installs as an MCP server.'))}</p>
    <div class="cust-grid">${rtk ? `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">RTK${rtk.version ? ` <span class="muted">${esc(rtk.version.replace(/^rtk\s*/i, ''))}</span>` : ''}</span>${rtk.found ? `<input type="checkbox" class="switch" id="cu-rtk" ${rtk.enabled ? 'checked' : ''}>` : ''}</div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(T('built in'))}</span><span class="cust-badge">${esc(T('command output'))}</span></div>
      <p>${esc(T('Rust Token Killer: commands it knows (git, tests, builds, listings) run with their output compressed before the AI reads it, so it uses fewer tokens.'))}</p>
      ${rtk.found ? (rtk.gain ? `<pre class="rea-box notranslate" style="max-height:132px;font-size:11px">${esc(rtk.gain.split('\n').slice(0, 9).join('\n'))}</pre>` : '')
        : `<p class="muted">${esc(T('Not installed, so commands run unchanged. To use it, install RTK (winget install rtk-ai.rtk) and restart Comedy Harness.'))}</p>`}
    </div>` : ''}${(plugs.plugins || []).map((x) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(x.name)}${x.version ? ` <span class="muted">${esc(x.version)}</span>` : ''}</span><input type="checkbox" class="switch" data-plugin-toggle="${esc(x.name)}" ${x.enabled !== false ? 'checked' : ''}></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(x.kind === 'mcpb' ? T('MCP bundle') : T('plugin'))}</span></div>
      ${x.description ? `<p class="notranslate">${esc(x.description)}</p>` : ''}
      ${partsLine(x.parts) ? `<p class="mono">${esc(partsLine(x.parts))}</p>` : ''}
      ${x.source ? `<p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(x.source)}</p>` : ''}
      <div class="aux-actions">${x.source ? `<button class="aux-mini" data-plugin-update="${esc(x.name)}">${esc(T('Update'))}</button>` : ''}<button class="aux-mini danger" data-plugin-remove="${esc(x.name)}">${esc(T('Remove'))}</button></div>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No plugins yet.'))}</div>`}</div>
    <h3 style="font-size:13px;margin:16px 0 8px">${esc(T('Marketplaces'))}</h3>
    <div class="cust-grid">${(plugs.marketplaces || []).map((mk) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(mk.name)}</span></div>
      ${mk.description ? `<p class="notranslate">${esc(mk.description)}</p>` : ''}
      <p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(mk.source)}</p>
      <div class="aux-actions"><button class="aux-mini" data-market-browse="${esc(mk.name)}">${esc(T('Browse'))}</button><button class="aux-mini" data-market-update="${esc(mk.source)}">${esc(T('Update'))}</button><button class="aux-mini danger" data-market-remove="${esc(mk.name)}">${esc(T('Remove'))}</button></div>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No marketplaces yet.'))}</div>`}</div>
    <h3 style="font-size:13px;margin:16px 0 8px">${esc(T('Mods'))}</h3>
    <p class="sub" style="margin:0 0 8px">${esc(T('Mods are small scripts that react to what the app does: put one in ~/.comedy/mods (name.js). Each runs on its own, with no network and no access to your files; it can show a status line, a pane, a toast or a note for the AI.'))}</p>
    <div class="cust-grid">${(modList.mods || []).map((md) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(md.name)}</span><input type="checkbox" class="switch" data-mod-toggle="${esc(md.name)}" ${md.enabled ? 'checked' : ''}></div>
      <span class="cust-badge" style="align-self:flex-start">${esc(md.source === 'yours' ? T('yours') : md.source)}</span>
    </div>`).join('') || `<div class="aux-empty">${esc(T('No mods yet.'))}</div>`}</div>`;
  } else if (tab === 'skills') {
    body = `<div class="aux-actions" style="margin-bottom:10px">
      <button class="btn small primary" id="cu-new-skill">+ Create SKILL.md</button>
      <button class="btn small" id="cu-slash-skills">Manage /slash prompt skills (${(cust.promptSkills || []).length})</button>
      <button class="btn small" id="cu-skill-doctor">Check skills</button>
    </div>
    <div class="cust-grid">${(cust.skills || []).map((k) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(k.name)}</span><input type="checkbox" class="switch" data-skill-toggle="${esc(k.name)}" ${k.enabled ? 'checked' : ''}></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="cust-badge">${esc(sourceLabel(k.source || k.scope) || 'skill')}</span></div>
      ${k.description ? `<p class="notranslate">${esc(k.description)}</p>` : '<p>No description</p>'}
      ${skillTraits(k) ? `<p class="mono" style="font-size:11px">${esc(skillTraits(k))}</p>` : ''}
      <div class="aux-actions"><button class="aux-mini" data-skill-view="${esc(k.name)}">Inspect</button><button class="aux-mini" data-skill-adjust="${esc(k.name)}">Adjust</button></div>
    </div>`).join('') || '<div class="aux-empty">No SKILL.md files found.</div>'}</div>`;
  } else if (tab === 'rules') {
    const wsRule = (cust.rules || []).find((r) => r.name === 'COMEDY.md') || (cust.rules || []).find((r) => r.name === 'AGENTS.md');
    // Every rules file the AI follows here (lib/rules.js), and the hooks (lib/hooks.js).
    // A card shows the start of the file as plain text: no <!-- markers -->, heading marks or code ticks, cut at a word.
    const rulePreview = (text) => {
      const t = String(text || '').replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/^\s{0,3}(?:#{1,6}|[-*>]|\d+\.)\s+/gm, '')
        .replace(/[`*_]{1,3}([^`*_\n]+)[`*_]{1,3}/g, '$1').replace(/\s+/g, ' ').trim();
      return t.length > 140 ? `${t.slice(0, 140).replace(/\s+\S*$/, '')}…` : t;
    };
    const SCOPE = { user: 'yours, every project', parent: 'a folder above', workspace: 'this project', local: 'your private notes' };
    const files = (cust.rules || []).filter((r) => !r.isCustom);
    const hooks = cust.hooks || [];
    const pendingFiles = [...new Map(hooks.filter((h) => h.source === 'project' && !h.trusted).map((h) => [h.key, h])).values()];
    const allowedFiles = [...new Map(hooks.filter((h) => h.source === 'project' && h.trusted).map((h) => [h.key, h])).values()];
    body = `<div class="aux-actions" style="margin-bottom:10px"><button class="btn small primary" id="cu-new-rule">+ New Global Rule</button></div>
      <div class="field"><label>Workspace rule file (<code>${esc(wsRule?.name || 'COMEDY.md')}</code> in ${esc(wsName(ws))})</label>
        <textarea id="cu-ws-rule" placeholder="Write workspace rules read automatically on every run…">${esc(wsRule?.content || '')}</textarea>
        <div class="aux-actions"><button class="btn small" id="cu-save-ws-rule">${esc(T('Save {0}', wsRule?.name || 'COMEDY.md'))}</button></div>
      </div>
      ${files.length ? `<div class="group-label">Rules files the AI follows here</div><div class="cust-grid">${files.map((r) => `<div class="cust-card">
        <div class="cust-card-head"><span class="notranslate mono" title="${esc(r.path)}" data-keep="title">${esc(r.name)}</span><span class="cust-badge">${esc(T(SCOPE[r.scope] || r.scope))}</span></div>
        ${r.paths ? `<p class="muted">${esc(T('Only for: {0}', r.paths.join(', ')))}</p>` : ''}<p class="notranslate">${esc(rulePreview(r.content))}</p>
      </div>`).join('')}</div>` : ''}
      <div class="cust-grid">${(cust.rules || []).filter((r) => r.isCustom).map((r) => `<div class="cust-card">
        <div class="cust-card-head"><span class="notranslate" title="${esc(r.name)}" data-keep="title">${esc(r.name)}</span><button class="aux-mini danger" data-rule-del="${esc(r.id)}">Delete</button></div>
        <p class="notranslate">${esc(rulePreview(r.content))}</p>
      </div>`).join('')}</div>
      <div class="group-label">Hooks</div>
      <p class="muted" style="font-size:12px;margin:0 0 8px">Your own commands that run at points of the AI’s work, from ~/.comedy/hooks.json (yours) and a project’s .comedy/hooks.json (only once you allow it). The README explains the format.</p>
      ${hooks.length ? `<div class="cust-grid">${hooks.map((h) => `<div class="cust-card">
        <div class="cust-card-head"><span class="mono notranslate">${esc(h.event)}${h.matcher ? ` · ${esc(h.matcher)}` : ''}</span><span class="cust-badge">${h.source === 'user' ? esc(T('yours')) : h.trusted ? esc(T('project')) : esc(T('waiting for your OK'))}</span></div>
        <p class="notranslate mono" style="font-size:11.5px">${esc(h.command || h.url)}</p>
      </div>`).join('')}</div>` : '<p class="muted" style="font-size:12px">No hooks here.</p>'}
      ${pendingFiles.map((h) => `<div class="aux-actions"><button class="btn small primary" data-hook-trust="${esc(h.key)}">${esc(T('Allow the hooks in {0}', h.file))}</button></div>`).join('')}
      ${allowedFiles.map((h) => `<div class="aux-actions"><button class="btn small" data-hook-untrust="${esc(h.key)}">${esc(T('Stop allowing {0}', h.file))}</button></div>`).join('')}`;
  } else if (tab === 'rea') {
    const rea = cust.rea || {};
    const count = state.reaTools?.length || rea.tools || 0;
    body = `<div class="cust-card">
        <div class="cust-card-head"><span>Reverse Engineer Anything (REA)</span><span class="cust-badge">${rea.found ? `Installed · ${esc(rea.version)}` : 'Not installed'}</span></div>
        <p>${rea.found ? `Built in. Every AI finds REA's ${count || ''} tools by itself when a task needs them (they are named rea_…), and the reverse-engineer-anything guide shows how to use them. Mention REA, or ask to reverse engineer an app, file or page.` : 'Install REA to give every AI its reverse-engineering tools: run <code>npm install -g rea-agents</code> in a terminal, then reload its tools here.'}</p>
        ${rea.found ? `<p class="mono">${esc(rea.dir)}</p>` : ''}
        <div class="aux-actions"><button class="btn small" id="rea-refresh">Reload REA’s tools</button></div>
        <div id="rea-out" class="rea-box hidden" style="margin-top:6px"></div>
      </div>`;
  } else if (tab === 'mcp') {
    // Each server with what it is doing (lib/mcpservers.js statusOf) and what can be done with it here.
    const badge = (m) => ({ 'built-in': 'built in', workspace: 'project .mcp.json', plugin: 'plugin' }[m.source] ||(m.addedBy === 'ai' ? 'added by an AI' : 'added here'));
    const n = (m) => (m.tools || []).length;
    const stateText = (m) => (m.source === 'built-in' && m.builtIn !== 'codegraph' ? `Built in:${state.reaTools?.length || 'its'} tools as rea_*. See the REA tab.` : {
      running: `Connected · ${n(m)} tools`, ready: `Ready · ${n(m)} tools (starts when an AI uses it)`, starting: 'Starting…',
      'not-started': 'Not started yet. Connect starts it and reads its tools.', 'not-connected': 'Not connected yet. Its first start may download it, so it waits for Connect.',
      failed: `Failed: ${m.error || 'could not start'}`, off: 'Turned off', 'needs-auth': 'This server asks you to sign in. Sign in opens its sign-in page in your browser.',
      'needs-ok': 'Listed in this project’s .mcp.json. Allow it to let Comedy Harness start it.',
    }[m.state] || '');
    const actions = (m) => {
      if (m.source === 'built-in') return '';
      const b = [];
      if (m.state === 'needs-ok') b.push(`<button class="aux-mini" data-mcp-trust="${esc(m.name)}">Allow and connect</button>`);
      else if (m.state === 'needs-auth') b.push(`<button class="aux-mini" data-mcp-signin="${esc(m.name)}">Sign in</button>`);
      else if (!m.disabled) b.push(`<button class="aux-mini" data-mcp-connect="${esc(m.name)}">${m.tools ? 'Reload tools' : 'Connect'}</button>`);
      if (m.signedIn) b.push(`<button class="aux-mini" data-mcp-signout="${esc(m.name)}">Sign out</button>`);
      if (m.source === 'comedy') {
        b.push(`<button class="aux-mini" data-mcp-edit="${esc(m.name)}">Edit</button>`, `<button class="aux-mini" data-mcp-toggle="${esc(m.name)}" data-on="${m.disabled ? '1' : ''}">${m.disabled ? 'Turn on' : 'Turn off'}</button>`, `<button class="aux-mini danger" data-mcp-del="${esc(m.name)}">Remove</button>`);
      } else if (m.trusted) b.push(`<button class="aux-mini danger" data-mcp-untrust="${esc(m.name)}">Stop allowing</button>`);
      return `<div class="aux-actions">${b.join('')}</div>`;
    };
    // CodeGraph, the built-in code map (lib/codegraph.js): its own card with the project's index and what can be done
    // with it; the generic list below leaves its server entry out.
    const cg = await api(`/api/codegraph?workspace=${encodeURIComponent(ws || '')}`).catch(() => null);
    const cgCard = cg ? (() => {
      const p = cg.project;
      const pend = typeof p?.pending === 'number' ? p.pending : (p?.pending?.added || 0) + (p?.pending?.modified || 0) + (p?.pending?.removed || 0);
      let info;
      let btns = '';
      if (!cg.found) info = T('Not installed, so the AI searches code the usual way. To use it, install CodeGraph (npm install -g @colbymchenry/codegraph), then open this tab again.');
      else if (!p) info = cgErrorText(/^ssh:\/\//i.test(String(ws || '')) ? 'remote' : 'no-folder');
      else if (p.blocked) info = cgErrorText(p.blocked);
      else if (p.rebuilding) info = T('Indexing this project…');
      else if (p?.indexed) {
        info = (p.lastIndexed ? T('Indexed: {0} files and {1} symbols, updated {2}.', p.files ?? 0, p.nodes ?? 0, agoText(new Date(p.lastIndexed).getTime())) : T('Indexed: {0} files and {1} symbols.', p.files ?? 0, p.nodes ?? 0))
          + (pend ? ` ${T('{0} files changed since then.', pend)}` : '')
          + (p.reindexRecommended ? ` ${T('It was made by an older CodeGraph, so rebuild it for the best results.')}` : '');
        btns = `<button class="aux-mini" data-cg-index="">${esc(T('Update index'))}</button><button class="aux-mini" data-cg-index="rebuild">${esc(T('Rebuild index'))}</button><button class="aux-mini danger" data-cg-remove>${esc(T('Remove index'))}</button>`;
      } else {
        info = T('This project is not indexed yet. Indexing reads its code once and keeps the map in a .codegraph folder inside it.');
        btns = `<button class="aux-mini" data-cg-index="">${esc(T('Index this project'))}</button>`;
      }
      return `<div class="cust-card" id="cg-card" data-root="${esc(p?.root || '')}">
        <div class="cust-card-head"><span class="notranslate">CodeGraph${cg.version ? ` <span class="muted">${esc(cg.version)}</span>` : ''}</span><span class="cust-badge">${esc(T('built in'))}</span></div>
        <p>${esc(T('A map of this project’s code: its functions, classes and what calls what. With it the AI finds the code it needs in one step (mcp_codegraph_explore) instead of searching file by file. It only reads, so it never asks.'))}</p>
        ${p?.root ? `<p class="mono notranslate muted" style="font-size:11px;overflow-wrap:anywhere">${esc(p.root)}${p.languages?.length ? esc(`  ·  ${p.languages.join(', ')}`) : ''}</p>` : ''}
        <p data-cg-state>${esc(info)}</p>
        ${btns ? `<div class="aux-actions">${btns}</div>` : ''}
      </div>`;
    })() : '';
    const listed = (cust.mcpServers || []).filter((m) => !(cg && m.builtIn === 'codegraph'));
    body = `<div class="aux-actions" style="margin-bottom:10px">
      <button class="btn small primary" id="cu-new-mcp">+ Add MCP Server</button>
      <button class="btn small" id="cu-open-models">Manage Local Ollama &amp; Cloud Keys</button>
    </div>
    <p class="sub" style="margin:0 0 10px">MCP (Model Context Protocol) servers give every AI more tools. Add one with the command line from its README (like <code>npx -y @modelcontextprotocol/server-memory</code>) or its URL; any AI can also add one itself with your OK. Their tools are named mcp_&lt;server&gt;_&lt;tool&gt; and ask before they run, except in Turbo.</p>
    <label class="check" style="margin:0 0 10px"><input type="checkbox" id="cu-mcp-sampling" ${state.settings.mcpSampling !== false ? 'checked' : ''}> <span>Let MCP servers ask the AI for an answer (sampling), with the model you used last.</span></label>
    <div class="cust-grid">${cgCard}${listed.map((m) => `<div class="cust-card">
      <div class="cust-card-head"><span class="notranslate">${esc(m.name)}</span><span class="cust-badge">${esc(badge(m))}</span></div>
      <p class="mono">${esc(m.command || m.url || '(configured)')}${(m.envKeys || []).length ? esc(`  ·  ${m.envKeys.map((k) => `${k}=…`).join(' ')}`) : ''}${(m.headerKeys || []).length ? esc(`  ·  headers: ${m.headerKeys.join(', ')}`) : ''}</p>
      <p>${esc(stateText(m))}${m.signedIn ? ` · ${esc(T('signed in'))}` : ''}</p>
      ${n(m) ? `<p class="mono">${esc(m.tools.map((t) => t.tool).slice(0, 12).join(', '))}${n(m) > 12 ? ' …' : ''}</p>` : ''}
      ${actions(m)}
    </div>`).join('') || '<div class="aux-empty">No MCP servers yet. Click + Add MCP Server to add one.</div>'}</div>`;
  }

  if (tab === 'extensions') body = extensionsTabHtml(custMoreCtx(ws, tab)); // public/custmore.js fills it in
  openModal(`<h2>Customizations</h2>
    <div class="cust-tabs">${tabs.map(([k, l]) => `<button data-ctab="${k}" class="${k === tab ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
    <div class="cust-body">${body}</div>
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">Close</button></div>`, (el) => {
    $('#modal').classList.add('wide');
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelectorAll('[data-ctab]').forEach((b) => b.onclick = () => openCustomizationsModal(b.dataset.ctab));
    if (tab === 'extensions') mountExtensionsTab(el, custMoreCtx(ws, tab));
    if (tab === 'plugins') {
      $('#cu-plugin-install', el).onclick = async () => {
        const v = await formDialog(T('Install plugin'), [{ key: 'source', label: 'A folder, .zip / .mcpb file, Git URL, GitHub owner/repo, or npm:package', required: true, placeholder: 'owner/repo' }], T('Next'));
        if (v) await installPlugin(v.source.trim(), ws); else openCustomizationsModal('plugins');
      };
      $('#cu-market-add', el).onclick = async () => {
        const v = await formDialog(T('Add marketplace'), [{ key: 'source', label: 'Where its marketplace.json is: a folder, Git URL or GitHub owner/repo', required: true, placeholder: 'owner/repo' }], T('Add'));
        if (v) await addMarketplace(v.source.trim()); openCustomizationsModal('plugins');
      };
      el.querySelectorAll('[data-plugin-toggle]').forEach((sw) => sw.onchange = async () => { await api('/api/plugins/toggle', { method: 'POST', body: JSON.stringify({ name: sw.dataset.pluginToggle, enabled: sw.checked }) }); await pluginsChanged(ws); });
      const rtkSw = $('#cu-rtk', el);
      if (rtkSw) rtkSw.onchange = async () => {
        try { await api('/api/rtk', { method: 'POST', body: JSON.stringify({ enabled: rtkSw.checked }) }); toast(T(rtkSw.checked ? 'RTK on: command output is compressed for the AI.' : 'RTK off: commands run unchanged.')); }
        catch (e) { rtkSw.checked = !rtkSw.checked; toast(e.message, true); }
      };
      el.querySelectorAll('[data-plugin-remove]').forEach((b) => b.onclick = async () => {
        if (!(await confirmDialog(T('Remove {0}?', b.dataset.pluginRemove), T('Its files and settings are deleted. You can install it again later.'), T('Remove')))) { openCustomizationsModal('plugins'); return; }
        await api('/api/plugins/remove', { method: 'POST', body: JSON.stringify({ name: b.dataset.pluginRemove }) }); await pluginsChanged(ws); openCustomizationsModal('plugins');
      });
      el.querySelectorAll('[data-plugin-update]').forEach((b) => b.onclick = async () => { const x = plugs.plugins.find((y) => y.name === b.dataset.pluginUpdate); if (x?.source) await installPlugin(x.source, ws); });
      el.querySelectorAll('[data-market-browse]').forEach((b) => b.onclick = () => browseMarketplace(b.dataset.marketBrowse, ws));
      el.querySelectorAll('[data-market-update]').forEach((b) => b.onclick = async () => { await addMarketplace(b.dataset.marketUpdate); openCustomizationsModal('plugins'); });
      el.querySelectorAll('[data-market-remove]').forEach((b) => b.onclick = async () => { await api('/api/plugins/market/remove', { method: 'POST', body: JSON.stringify({ name: b.dataset.marketRemove }) }); openCustomizationsModal('plugins'); });
      el.querySelectorAll('[data-mod-toggle]').forEach((sw) => sw.onchange = async () => { await api('/api/mods/toggle', { method: 'POST', body: JSON.stringify({ name: sw.dataset.modToggle, enabled: sw.checked }) }); await mods.start(); });
    }
    if (tab === 'skills') {
      $('#cu-slash-skills', el).onclick = () => { closeModal(); openSkills(); };
      $('#cu-new-skill', el).onclick = async () => {
        const v = await formDialog('New skill', [
          { key: 'name', label: 'New SKILL.md slug (e.g. code-review)', required: true },
          { key: 'description', label: 'Short description' },
          { key: 'content', label: 'Skill instructions (Markdown)', multiline: true, mono: true, value: '# Instructions\n1. Inspect files first.\n', required: true },
          ...(ws ? [{ key: 'scope', label: 'Saved for', value: 'workspace', options: [['workspace', 'This project (.agents/skills)'], ['user', 'All my projects (~/.agents/skills)']] }] : []),
        ]);
        if (!v) { openCustomizationsModal('skills'); return; }
        try { await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'create_md_skill', name: v.name.trim(), description: v.description.trim() || v.name.trim(), content: v.content, scope: v.scope || 'user', workspace: ws }) }); }
        catch (e) { toast(e.message, true); }
        openCustomizationsModal('skills');
      };
      $('#cu-skill-doctor', el).onclick = async () => { closeModal(); if (state.current) await skillDoctor(state.current); };
      // Adjust: your own description, whether the AI may pick it, its model and thinking level (kept in your settings).
      el.querySelectorAll('[data-skill-adjust]').forEach((b) => b.onclick = async () => {
        const k = cust.skills.find((x) => x.name === b.dataset.skillAdjust); if (!k) return;
        const v = await formDialog(T('Adjust {0}', k.name), [
          { key: 'description', label: 'Description (the AI picks skills by it)', value: k.description || '', multiline: true },
          { key: 'auto', label: 'The AI may use it by itself', value: k.autoinvoke === false ? 'no' : 'yes', options: [['yes', T('Yes')], ['no', T('No, only when I name it')]] },
          { key: 'model', label: 'Model when you name it (provider:model, empty: the chat’s)', value: k.model || '', placeholder: 'ollama:qwen2.5-coder:7b' },
          { key: 'effort', label: 'Thinking when you name it', value: k.effort || '', options: [['', T('The chat’s')], ['off', T('Off')], ['on', T('On')], ['low', T('Low')], ['medium', T('Medium')], ['high', T('High')]] },
          ...(k.overridden ? [{ key: 'reset', label: 'Your adjustments', value: 'keep', options: [['keep', T('Keep')], ['reset', T('Remove them (back to the file)')]] }] : []),
        ]);
        if (!v) { openCustomizationsModal('skills'); return; }
        const override = v.reset === 'reset' ? null : { description: v.description.trim(), autoinvoke: v.auto !== 'no', model: v.model.trim(), ...(v.effort ? { effort: v.effort } : {}) };
        state.customizations = await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'skill_override', name: k.name, override, workspace: ws }) });
        openCustomizationsModal('skills');
      });
      el.querySelectorAll('[data-skill-toggle]').forEach((sw) => sw.onchange = async () => {
        state.customizations = await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'toggle_skill', name: sw.dataset.skillToggle, enabled: sw.checked, workspace: ws }) });
      });
      el.querySelectorAll('[data-skill-view]').forEach((b) => b.onclick = () => {
        const k = cust.skills.find((x) => x.name === b.dataset.skillView); if (!k) return;
        openModal(`<h2>Skill: ${esc(k.name)}</h2><p class="sub mono">${esc(k.path)}</p><div class="rea-box" style="max-height:55vh">${esc(k.content)}</div><div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn" data-x="close">Close</button></div>`, (mEl) => {
          mEl.querySelector('[data-x=back]').onclick = () => openCustomizationsModal('skills');
          mEl.querySelector('[data-x=close]').onclick = closeModal;
        });
      });
    }
    if (tab === 'rules') {
      // The file shown is the one saved (an AGENTS.md was shown but saved as a new COMEDY.md before).
      const wsFile = (cust.rules || []).some((r) => r.name === 'COMEDY.md') ? 'COMEDY.md' : (cust.rules || []).some((r) => r.name === 'AGENTS.md') ? 'AGENTS.md' : 'COMEDY.md';
      $('#cu-save-ws-rule', el).onclick = async () => {
        await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'save_workspace_rule', fileName: wsFile, content: $('#cu-ws-rule', el).value, workspace: ws }) });
        toast(T('Saved {0}', wsFile)); openCustomizationsModal('rules');
      };
      el.querySelectorAll('[data-hook-trust]').forEach((b) => b.onclick = async () => {
        const h = (cust.hooks || []).find((x) => x.key === b.dataset.hookTrust); if (!h) return;
        const cmds = (cust.hooks || []).filter((x) => x.key === h.key).map((x) => x.command || x.url).join('; ');
        if (!(await confirmDialog('Allow these hooks?', T('This project wants Comedy Harness to run these commands while the AI works: {0}. Only allow them if you trust this project. If the file changes, you are asked again.', cmds), 'Allow'))) { openCustomizationsModal('rules'); return; }
        await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'trust_hooks', key: h.key, trust: true, workspace: ws }) });
        hookLists.clear(); openCustomizationsModal('rules');
      });
      el.querySelectorAll('[data-hook-untrust]').forEach((b) => b.onclick = async () => {
        await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'trust_hooks', key: b.dataset.hookUntrust, trust: false, workspace: ws }) });
        hookLists.clear(); openCustomizationsModal('rules');
      });
      $('#cu-new-rule', el).onclick = async () => {
        const v = await formDialog('New rule', [
          { key: 'name', label: 'Rule name', value: 'My Coding Rule', required: true },
          { key: 'content', label: 'Rule text', multiline: true, required: true },
        ]);
        if (!v) { openCustomizationsModal('rules'); return; }
        await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'save_rule', name: v.name.trim(), content: v.content, workspace: ws }) });
        openCustomizationsModal('rules');
      };
      el.querySelectorAll('[data-rule-del]').forEach((b) => b.onclick = async () => {
        await api('/api/customizations', { method: 'POST', body: JSON.stringify({ action: 'delete_rule', id: b.dataset.ruleDel, workspace: ws }) });
        openCustomizationsModal('rules');
      });
    }
    if (tab === 'rea') {
      $('#rea-refresh', el).onclick = async () => {
        const out = $('#rea-out', el); out.classList.remove('hidden'); out.textContent = 'Starting REA and reading its tools…';
        const r = await loadReaTools(true);
        out.textContent = r?.found ? (r.error ? `REA ${r.version}: ${r.error}` : `REA ${r.version}: ${r.tools.length} tools ready.`) : 'REA is not installed on this computer.';
      };
    }
    if (tab === 'mcp') {
      $('#cu-open-models', el).onclick = () => { closeModal(); openModels(); };
      // CodeGraph: index, update or rebuild this project's map, or remove it. Indexing a large project takes a while,
      // so the card says so and the tab reopens when it is done (if it is still open).
      const cgBox = el.querySelector('#cg-card');
      const cgDo = async (path, body, busy, done) => { // done: the toast text when it worked
        cgBox.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        cgBox.querySelector('[data-cg-state]').textContent = busy;
        const r = await cgCall(path, body);
        toast(r.error ? cgErrorText(r.error, r.detail) : done(r), !!r.error);
        await loadMcpTools(ws, { wait: 1000 });
        if (document.querySelector('#modal [data-ctab="mcp"].on')) openCustomizationsModal('mcp');
      };
      cgBox?.querySelectorAll('[data-cg-index]').forEach((b) => b.onclick = () => cgDo('/api/codegraph/index', { workspace: ws, rebuild: b.dataset.cgIndex === 'rebuild' },
        T('Indexing this project… A large one can take a few minutes.'), () => T('CodeGraph indexed this project.')));
      const cgRemove = cgBox?.querySelector('[data-cg-remove]');
      // The confirm replaces this window, so the tab comes back afterwards either way.
      if (cgRemove) cgRemove.onclick = async () => {
        if (await confirmDialog(T('Remove the CodeGraph index?'), T('The .codegraph folder in {0} is deleted. Your code is not touched, and you can index it again later.', wsName(cgBox.dataset.root || ws)), T('Remove'))) {
          toast(T('Removing the index…'));
          const r = await cgCall('/api/codegraph/remove', { workspace: ws });
          toast(r.error ? cgErrorText(r.error, r.detail) : T('The CodeGraph index was removed.'), !!r.error);
          await loadMcpTools(ws, { wait: 1000 });
        }
        openCustomizationsModal('mcp');
      };
      const post = (body) => api('/api/customizations', { method: 'POST', body: JSON.stringify({ ...body, workspace: ws }) });
      // Start a server now and read its tools. A command that downloads on its first start (npx, uvx…) asks first.
      const connect = async (name, command = '') => {
        if (command && (astIsDownload(command) || DOWNLOAD_RE.test(command)) && !(await confirmDialog('Download first?', `Starting “${name}” runs ${command}, which may download it the first time. Connect now?`, 'Connect'))) { openCustomizationsModal('mcp'); return; }
        toast(`Starting ${name}…`);
        const r = await api('/api/mcp/connect', { method: 'POST', body: JSON.stringify({ name, workspace: ws }) }).catch((e) => ({ ok: false, error: e.message }));
        toast(r.ok ? `${name}: ${(r.server.tools || []).length} tools ready` : `${name} did not start: ${r.error}${r.hint ? ` ${r.hint}` : ''}`);
        await loadMcpTools(ws, { wait: 1000 });
        openCustomizationsModal('mcp');
      };
      // One form: the name (when adding), the command line or URL, and its variables or headers.
      const ask = async (name, cmd = '', keys = []) => {
        const v = await formDialog(name ? T('Edit {0}', name) : 'Add MCP server', [
          ...(name ? [] : [{ key: 'name', label: 'MCP server name (short, like memory or github)', required: true }]),
          { key: 'command', label: 'Command line that starts it, or its URL (like npx -y @modelcontextprotocol/server-memory)', value: cmd, required: true },
          { key: 'extra', label: keys.length ? T('Variables (KEY=value) or headers (Authorization: Bearer …) it needs, optional; separate with “; ”. Empty keeps {0}', keys.join(', ')) : 'Variables (KEY=value) or headers (Authorization: Bearer …) it needs, optional; separate with “; ”', placeholder: 'API_KEY=…' },
        ]);
        if (!v) return null;
        const command = v.command.trim();
        const isUrl = /^(https?|wss?):\/\//i.test(command);
        return { name: (v.name || name || '').trim(), command, ...(v.extra.trim() ? { [isUrl ? 'headers' : 'env']: v.extra } : {}) };
      };
      $('#cu-new-mcp', el).onclick = async () => {
        const cfg = await ask(''); if (!cfg) { openCustomizationsModal('mcp'); return; }
        const { name, ...rest } = cfg;
        await post({ action: 'save_mcp', name, ...rest });
        await connect(name, /^(https?|wss?):/i.test(rest.command) ? '' : rest.command);
      };
      $('#cu-mcp-sampling', el).onchange = (e) => putSettings({ mcpSampling: e.target.checked });
      // Sign in: the server's sign-in page opens in your browser; once it comes back the server connects.
      el.querySelectorAll('[data-mcp-signin]').forEach((b) => b.onclick = async () => {
        const name = b.dataset.mcpSignin;
        const r = await api('/api/mcp/oauth/start', { method: 'POST', body: JSON.stringify({ name, workspace: ws }) }).catch((e) => ({ error: e.message }));
        if (!r.url) { toast(T('Could not start signing in: {0}', r.error || ''), true); return; }
        window.open(r.url, '_blank', 'noopener');
        toast(T('Sign in to {0} in your browser. It connects when you are done.', name));
        for (let i = 0; i < 100; i++) {
          await new Promise((res) => setTimeout(res, 3000));
          const st = ((await api(`/api/mcp/servers?workspace=${encodeURIComponent(ws || '')}`).catch(() => ({}))).servers || []).find((x) => x.name === name);
          if (!st?.signedIn) continue;
          const c = await api('/api/mcp/connect', { method: 'POST', body: JSON.stringify({ name, workspace: ws }) }).catch((e) => ({ ok: false, error: e.message }));
          toast(c.ok ? T('{0}: {1} tools ready', name, (c.server?.tools || []).length) : T('{0} did not start: {1}', name, c.error || ''));
          await loadMcpTools(ws, { wait: 1000 });
          if (document.querySelector('#modal [data-ctab="mcp"].on')) openCustomizationsModal('mcp');
          return;
        }
      });
      el.querySelectorAll('[data-mcp-signout]').forEach((b) => b.onclick = async () => {
        await api('/api/mcp/oauth/signout', { method: 'POST', body: JSON.stringify({ name: b.dataset.mcpSignout, workspace: ws }) }).catch(() => {});
        await loadMcpTools(ws, { wait: 1000 }); openCustomizationsModal('mcp');
      });
      el.querySelectorAll('[data-mcp-connect]').forEach((b) => b.onclick = () => { const m = cust.mcpServers.find((x) => x.name === b.dataset.mcpConnect); connect(m.name, m.downloads && !m.tools ? m.command : ''); });
      el.querySelectorAll('[data-mcp-trust]').forEach((b) => b.onclick = async () => {
        const m = cust.mcpServers.find((x) => x.name === b.dataset.mcpTrust);
        if (!(await confirmDialog('Allow this server?', `This project's settings want Comedy Harness to start “${m.name}” with: ${m.command}. Only allow it if you trust this project.`, 'Allow'))) { openCustomizationsModal('mcp'); return; }
        await post({ action: 'trust_mcp', name: m.name, trust: true });
        await connect(m.name, m.downloads ? m.command : '');
      });
      el.querySelectorAll('[data-mcp-untrust]').forEach((b) => b.onclick = async () => { await post({ action: 'trust_mcp', name: b.dataset.mcpUntrust, trust: false }); await loadMcpTools(ws, { wait: 1000 }); openCustomizationsModal('mcp'); });
      el.querySelectorAll('[data-mcp-toggle]').forEach((b) => b.onclick = async () => { await post({ action: 'toggle_mcp', name: b.dataset.mcpToggle, enabled: !!b.dataset.on }); await loadMcpTools(ws, { wait: 1000 }); openCustomizationsModal('mcp'); });
      el.querySelectorAll('[data-mcp-edit]').forEach((b) => b.onclick = async () => {
        const m = cust.mcpServers.find((x) => x.name === b.dataset.mcpEdit);
        const cfg = await ask(m.name, m.command, [...(m.envKeys || []), ...(m.headerKeys || [])]); if (!cfg) { openCustomizationsModal('mcp'); return; }
        const { name: _n, ...rest } = cfg;
        await post({ action: 'save_mcp', name: m.name, ...rest, disabled: m.disabled });
        await connect(m.name, /^(https?|wss?):/i.test(cfg.command) ? '' : cfg.command);
      });
      el.querySelectorAll('[data-mcp-del]').forEach((b) => b.onclick = async () => {
        await post({ action: 'save_mcp', name: b.dataset.mcpDel, remove: true });
        await loadMcpTools(ws, { wait: 1000 });
        openCustomizationsModal('mcp');
      });
    }
  });
  backdropCloses();
}

// ---- Plugins: get one (a download asks first), show what it holds and what it asks for, then install it.
async function installPlugin(source, ws) {
  const k = await api('/api/plugins/source', { method: 'POST', body: JSON.stringify({ source }) }).catch(() => ({ download: true, kind: '?' }));
  if (k.download && !(await confirmDialog(T('Download this plugin?'), T('Getting {0} downloads it. Nothing is installed until you have seen what it holds.', source), T('Download')))) { openCustomizationsModal('plugins'); return; }
  toast(T('Getting {0}…', source));
  const r = await api('/api/plugins/preview', { method: 'POST', body: JSON.stringify({ source }) }).catch((e) => ({ error: e.message }));
  if (r.error) { toast(T('Could not get the plugin: {0}', r.error), true); openCustomizationsModal('plugins'); return; }
  const pv = r.preview; const x = pv.parts;
  const row = (label, items) => (items?.length ? `<li><b>${esc(label)}</b> <span class="mono notranslate">${esc(items.join(', '))}</span></li>` : '');
  const fields = Object.entries(pv.userConfig || {}).slice(0, 20);
  const runs = [...(x?.hooks || []), ...(x?.mcpServers || []), ...(pv.server ? [[pv.server.command, ...(pv.server.args || [])].join(' ')] : [])];
  openModal(`<h2>${esc(r.installed ? T('Update {0}', pv.name) : T('Install {0}', pv.name))} <span class="muted notranslate" style="font-size:13px">${esc(pv.version || '')}${r.installed ? ` (${esc(T('now {0}', r.installed))})` : ''}</span></h2>
    ${pv.description ? `<p class="sub notranslate">${esc(pv.description)}</p>` : ''}
    <ul style="font-size:13px;line-height:1.6;margin:8px 0 0 18px;padding:0">${pv.kind === 'mcpb' ? row(T('MCP server:'), [[pv.server.command, ...(pv.server.args || [])].join(' ')]) : [row(T('Commands:'), x.commands), row(T('Skills:'), x.skills), row(T('Helper agents:'), x.agents), row(T('Hooks (commands they run):'), x.hooks), row(T('MCP servers:'), x.mcpServers), row(T('Mods:'), x.mods)].join('')}</ul>
    ${runs.length ? `<p class="muted" style="font-size:12px;margin-top:10px">${esc(T('Its hooks and MCP servers run commands on this PC whenever it is on. Install only what you trust.'))}</p>` : ''}
    ${fields.map(([key, c], i) => `<div class="field" style="margin-top:12px"><label for="pc-${i}" class="notranslate">${esc(`${c.title || key}${c.required ? ' *' : ''}`)}</label><input type="${c.sensitive ? 'password' : 'text'}" id="pc-${i}" class="notranslate" value="${esc(c.default != null ? String(c.default) : '')}" spellcheck="false">${c.description ? `<div class="muted notranslate" style="font-size:12px;margin-top:3px">${esc(c.description)}</div>` : ''}</div>`).join('')}
    <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(r.installed ? T('Update') : T('Install'))}</button></div>`, (el) => {
    el.querySelector('[data-x=no]').onclick = () => openCustomizationsModal('plugins');
    el.querySelector('[data-x=yes]').onclick = async () => {
      const config = {};
      for (const [i, [key, c]] of fields.entries()) { const val = $(`#pc-${i}`, el).value; if (c.required && !val.trim()) { $(`#pc-${i}`, el).focus(); toast(T('Fill in “{0}” first.', c.title || key)); return; } config[key] = val; }
      const done = await api('/api/plugins/install', { method: 'POST', body: JSON.stringify({ token: r.token, config: fields.length ? config : undefined }) }).catch((e) => ({ error: e.message }));
      if (done.error) { toast(done.error, true); return; }
      toast(T('Installed {0}', done.name));
      await pluginsChanged(ws);
      openCustomizationsModal('plugins');
    };
  });
}
// A plugin turned on, off, installed or removed: its commands, skills, MCP servers and mods change.
async function pluginsChanged(ws) {
  state.custWs = null;
  await loadSkillsFor(state.current, true).catch(() => {});
  await loadMcpTools(ws, { wait: 1000 });
  await mods.start();
}
async function addMarketplace(source) {
  const k = await api('/api/plugins/source', { method: 'POST', body: JSON.stringify({ source }) }).catch(() => ({ download: true }));
  if (k.download && !(await confirmDialog(T('Download this marketplace?'), T('Getting {0} downloads its list of plugins (no plugin is installed yet).', source), T('Download')))) return;
  const r = await api('/api/plugins/market/add', { method: 'POST', body: JSON.stringify({ source }) }).catch((e) => ({ error: e.message }));
  toast(r.error ? T('Could not add the marketplace: {0}', r.error) : T('Added {0}: {1} plugins', r.name, r.plugins.length), !!r.error);
}
async function browseMarketplace(name, ws) {
  const r = await api(`/api/plugins/market?name=${encodeURIComponent(name)}`).catch((e) => ({ error: e.message }));
  if (r.error) { toast(r.error, true); return; }
  openModal(`<h2 class="notranslate">${esc(r.name)}</h2>${r.description ? `<p class="sub notranslate">${esc(r.description)}</p>` : ''}
    <div class="cust-grid">${r.plugins.map((x, i) => `<div class="cust-card"><div class="cust-card-head"><span class="notranslate">${esc(x.name)}</span>${r.installed.includes(x.name) ? `<span class="cust-badge">${esc(T('installed'))}</span>` : ''}</div>
      ${x.description ? `<p class="notranslate">${esc(x.description)}</p>` : ''}
      <div class="aux-actions"><button class="aux-mini" data-mk-install="${i}">${esc(r.installed.includes(x.name) ? T('Update') : T('Install'))}</button></div></div>`).join('') || `<div class="aux-empty">${esc(T('No plugins listed.'))}</div>`}</div>
    <div class="modal-actions"><button class="btn" data-x="back">Back</button></div>`, (el) => {
    $('#modal').classList.add('wide');
    el.querySelector('[data-x=back]').onclick = () => openCustomizationsModal('plugins');
    el.querySelectorAll('[data-mk-install]').forEach((b) => b.onclick = () => installPlugin(r.plugins[+b.dataset.mkInstall].source, ws));
  });
}

// What Settings → Models & keys' extra dialogs need from the app (public/modelsources.js).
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
function modelSourcesCtx() {
  return {
    api, esc, T, toast, confirmDialog, openModal, closeModal, putSettings, providers: PROVIDERS,
    getSettings: () => state.settings,
    refreshSettings: async () => { state.settings = await api('/api/settings'); },
    reloadModels: async () => { state.settings = await api('/api/settings'); cloudCache.clear(); await loadModels(true); renderAll(); },
    back: () => openSettings('models'),
  };
}
async function putSettings(patch) {
  state.settings = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
  renderHeader();
}
const backdropCloses = () => { $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); }; };

// ------------------------------------------------------------------ skills (saved prompts as slash commands)
function openSkills(edit) {
  const skills = state.settings.skills || [];
  if (edit !== undefined) {
    const k = skills[edit] || { name: '', description: '', prompt: '' };
    openModal(`<h2>${skills[edit] ? 'Edit skill' : 'New skill'}</h2><p class="sub">A skill is a saved prompt you run with a slash command.</p>
      <div class="field-row"><div class="field"><label>Command</label><input type="text" id="k-name" value="${esc(k.name)}" placeholder="standup"><div class="help">Letters, numbers and dashes. You’ll type <code>/name</code>.</div></div>
      <div class="field"><label>Description</label><input type="text" id="k-desc" value="${esc(k.description || '')}" placeholder="What it does"></div></div>
      <div class="field"><label>Prompt</label><textarea id="k-prompt" style="min-height:150px" placeholder="What should the agent do?">${esc(k.prompt)}</textarea><div class="help">Anything you type after the command is added to the end of this prompt.</div></div>
      <div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn primary" data-x="save">Save skill</button></div>`, (el) => {
      el.querySelector('[data-x=back]').onclick = () => openSkills();
      el.querySelector('[data-x=save]').onclick = async () => {
        const name = $('#k-name', el).value.trim().replace(/^\//, '').toLowerCase();
        const prompt = $('#k-prompt', el).value.trim();
        if (!/^[a-z0-9-]{1,24}$/.test(name)) { toast('Use 1 to 24 letters, numbers or dashes for the command.', true); return; }
        if (SLASH.some(([c]) => c === `/${name}`)) { toast(`/${name} is a built-in command. Pick another name.`, true); return; }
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
  const rows = skills.map((k, i) => `<div class="model-row" data-i="${i}"><div class="grow"><div class="mr-name mono">/${esc(k.name)}</div><div class="mr-info">${esc(k.description || k.prompt.slice(0, 90))}</div></div>
    <button class="btn small" data-k="use">Use</button><button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>`).join('');
  // The AI's own tools: they can't be edited or deleted, only used. Descriptions come from the / menu.
  const tools = toolSkills().map(([c, d]) => `<div class="model-row"><div class="grow"><div class="mr-name mono">${esc(c)}</div><div class="mr-info">${esc(d)}</div></div>
    <button class="btn small" data-use-cmd="${esc(c)}">Use</button></div>`).join('');
  const books = (state.customizations?.skills || []).filter((k) => k.enabled !== false).length;
  openModal(`<h2>Skills</h2><p class="sub">Everything you can run from a chat by typing <code>/name</code>. Your saved prompts travel with your settings when you export.</p>
    <h3 class="set-h">Built-in skills <span class="muted">· ${toolSkills().length}</span></h3>${tools}
    <h3 class="set-h">Saved prompts <span class="muted">· ${skills.length}</span></h3>${rows || '<p class="empty-note">No saved prompts yet.</p>'}
    <h3 class="set-h">Playbooks <span class="muted">· ${books}</span></h3>
    <div class="model-row"><div class="grow"><div class="mr-info">SKILL.md playbooks the agent loads when a job needs one (Obsidian notes, running and checking apps, Git and GitHub, scheduled automations…). Attach one to a message with <code>@skill:name</code>.</div></div><button class="btn small" data-x="books">Manage</button></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="new">New saved prompt</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    el.querySelector('[data-x=new]').onclick = () => openSkills(-1);
    el.querySelector('[data-x=books]').onclick = () => openCustomizationsModal('skills');
    el.querySelectorAll('[data-use-cmd]').forEach((b) => { b.onclick = () => { closeModal(); const inp = $('#input'); inp.value = `${b.dataset.useCmd} `; inp.focus(); }; });
    el.querySelectorAll('.model-row[data-i]').forEach((row) => {
      const i = +row.dataset.i;
      row.querySelector('[data-k=use]').onclick = () => { closeModal(); const inp = $('#input'); inp.value = `/${skills[i].name} `; inp.focus(); };
      row.querySelector('[data-k=edit]').onclick = () => openSkills(i);
      row.querySelector('[data-k=del]').onclick = async () => { await putSettings({ skills: skills.filter((_, j) => j !== i) }); openSkills(); };
    });
  });
  backdropCloses();
}

// ------------------------------------------------------------------ automations (scheduled prompts)
// The server runs them (server.js runAutomationNow): on its own timer, with the CLI's agent and no window, so a
// reload or a closed page does not stop them, and nothing waits on an approval card (with nobody to ask, the answer
// is no). The page edits the list, starts one with Run now, and refreshes the chat list when a run is done.
const SCHEDULES = [['15', 'Every 15 minutes'], ['30', 'Every 30 minutes'], ['60', 'Every hour'], ['360', 'Every 6 hours'], ['daily', 'Every day at a set time'], ['once', 'Once, at a set date and time'], ['cron', 'Custom (cron)']];
const scheduleText = (a) => (a.every === 'daily' ? T('Daily at {0}', a.time || '09:00')
  : a.every === 'cron' ? T('Cron: {0}', a.cron || '')
    : a.every === 'once' ? T('Once: {0}', a.at ? new Date(a.at).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '?')
      : T((SCHEDULES.find(([k]) => k === String(a.every)) || [0, 'Every hour'])[1]));
let autoSeen = '';
async function watchAutomations() {
  let list;
  try { list = (await api('/api/automations')).automations || []; } catch { return; }
  const sig = list.map((x) => `${x.id}:${x.lastResult?.status}:${x.lastResult?.at}`).join('|');
  if (autoSeen && sig !== autoSeen) {
    for (const x of list) {
      const before = autoSeen.split('|').find((p) => p.startsWith(`${x.id}:`));
      if (before && before !== `${x.id}:${x.lastResult?.status}:${x.lastResult?.at}` && ['done', 'failed'].includes(x.lastResult?.status)) toast(x.lastResult.status === 'done' ? T('Automation “{0}” finished', x.name) : T('Automation “{0}” failed: {1}', x.name, x.lastResult.error || ''), x.lastResult.status === 'failed');
    }
    await refreshSessions().catch(() => {}); renderSidebar();
  }
  autoSeen = sig;
  state.settings.automations = list.map(({ nextRun: _n, running: _r, cronError: _c, ...x }) => x);
  $('#auto-count').textContent = list.filter((x) => x.enabled).length || '';
  // While one runs, look every 5 seconds instead of 30, so its chat shows up as soon as it is done.
  if (list.some((x) => x.running) && !autoSoon) autoSoon = setTimeout(() => { autoSoon = null; watchAutomations(); }, 5000);
}
let autoSoon = null;
async function runAutomation(id) {
  const r = await api('/api/automations/run', { method: 'POST', body: JSON.stringify({ id }) }).catch((e) => ({ ok: false, error: e.message }));
  const a = (state.settings.automations || []).find((x) => x.id === id);
  toast(r.ok ? T('Automation “{0}” is running', a?.name || '') : r.error, !r.ok);
  setTimeout(watchAutomations, 1500);
}
async function openAutomations(edit) {
  let full = [];
  try { full = (await api('/api/automations')).automations || []; } catch { full = state.settings.automations || []; }
  const list = full.map(({ nextRun: _n, running: _r, cronError: _c, ...x }) => x);
  if (edit !== undefined) {
    const cur = state.current;
    const a = list[edit] || { name: '', prompt: '', every: '60', time: '09:00', cron: '0 9 * * 1-5', at: '', workspace: cur?.workspace || state.info.home, permission: 'reads', enabled: true };
    const atLocal = a.at ? new Date(new Date(a.at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    openModal(`<h2>${list[edit] ? 'Edit automation' : 'New automation'}</h2><p class="sub">Runs a prompt on a schedule in a fresh chat. Comedy Harness's server runs it, so it keeps going while the page is closed or reloaded.</p>
      <div class="field"><label>Name</label><input type="text" id="a-name" value="${esc(a.name)}" placeholder="Morning repo check"></div>
      <div class="field"><label>Prompt</label><textarea id="a-prompt" placeholder="What should the agent do each time?">${esc(a.prompt)}</textarea></div>
      <div class="field-row"><div class="field"><label>Schedule</label><select id="a-every">${SCHEDULES.map(([k, l]) => `<option value="${k}" ${String(a.every) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field" data-for="daily"><label>Time (daily only)</label><input type="time" id="a-time" value="${esc(a.time || '09:00')}"></div>
      <div class="field" data-for="once"><label>Date and time</label><input type="datetime-local" id="a-at" value="${esc(atLocal)}"></div>
      <div class="field" data-for="cron"><label>Cron (minute hour day month weekday)</label><input type="text" id="a-cron" class="mono notranslate" value="${esc(a.cron || '0 9 * * 1-5')}" placeholder="*/30 9-17 * * MON-FRI" spellcheck="false"></div></div>
      <div class="help" id="a-next"></div>
      <div class="field"><label>Working folder</label><div style="display:flex;gap:8px"><input type="text" id="a-ws" value="${esc(a.workspace || '')}"><button class="btn" data-browse="#a-ws">Browse…</button></div></div>
      <div class="field"><label>Permissions</label><select id="a-perm">${['reads', 'workspace', 'sandbox', 'dontask', 'auto', 'all'].map((k) => `<option value="${k}" ${a.permission === k ? 'selected' : ''}>${PERMS[k].label}</option>`).join('')}</select>
        <div class="help">Nobody is watching when it runs: anything that would need approval is answered no, so pick the permission it needs. Downloads never run.</div></div>
      <div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn primary" data-x="save">Save automation</button></div>`, (el) => {
      const every = $('#a-every', el);
      const readNext = () => {
        const item = { every: every.value, time: $('#a-time', el).value, cron: $('#a-cron', el).value.trim(), at: $('#a-at', el).value ? new Date($('#a-at', el).value).toISOString() : '', created: Date.now(), lastRun: Date.now() };
        el.querySelectorAll('[data-for]').forEach((f) => { f.hidden = f.dataset.for !== item.every; });
        const bad = item.every === 'cron' ? cronProblem(item.cron) : '';
        const t = bad ? null : nextRunAt(item);
        $('#a-next', el).textContent = bad ? T('Not a cron schedule. Use 5 parts: minute hour day month weekday, like 0 9 * * MON-FRI.') : t ? T('Next run: {0}', new Date(t).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' })) : item.every === 'once' ? T('Pick a date and time.') : '';
        return { item, bad };
      };
      for (const id of ['#a-every', '#a-time', '#a-cron', '#a-at']) $(id, el).addEventListener('input', readNext);
      every.addEventListener('change', readNext);
      readNext();
      el.querySelector('[data-x=back]').onclick = () => openAutomations();
      el.querySelector('[data-x=save]').onclick = async () => {
        const name = $('#a-name', el).value.trim();
        const prompt = $('#a-prompt', el).value.trim();
        if (!name || !prompt) { toast('Give it a name and a prompt.', true); return; }
        const { item: sched, bad } = readNext();
        if (bad) { toast(T('Not a cron schedule. Use 5 parts: minute hour day month weekday, like 0 9 * * MON-FRI.'), true); return; }
        if (sched.every === 'once' && !sched.at) { toast(T('Pick a date and time.'), true); return; }
        const m = activeModel();
        const item = { ...a, id: a.id || uid(), created: a.created || Date.now(), name, prompt, every: sched.every, time: $('#a-time', el).value || '09:00', cron: sched.cron, at: sched.at, workspace: $('#a-ws', el).value.trim(), permission: $('#a-perm', el).value, model: a.model || (m ? { provider: m.provider, name: m.name } : null), enabled: true };
        if (!list[edit] || a.every !== item.every || a.cron !== item.cron || a.at !== item.at || a.time !== item.time) item.lastRun = Date.now(); // the next run counts from now
        const next = [...list];
        if (list[edit]) next[edit] = item; else next.push(item);
        await putSettings({ automations: next });
        openAutomations();
      };
    });
    backdropCloses();
    return;
  }
  const fmt = (t) => new Date(t).toLocaleString(timeLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const last = (x) => (x.running ? T('running now') : x.lastResult?.status === 'done' ? T('last run done {0}', agoText(x.lastResult.at)) : x.lastResult?.status === 'failed' ? T('last run failed: {0}', String(x.lastResult.error || '').slice(0, 80)) : '');
  const rows = full.map((x, i) => `<div class="model-row" data-i="${i}"><div class="grow"><div class="mr-name notranslate">${esc(x.name)}</div>
      <div class="mr-info">${esc(scheduleText(x))} · ${x.enabled ? (x.nextRun ? esc(T('next {0}', fmt(x.nextRun))) : esc(x.cronError ? T('Not a cron schedule. Use 5 parts: minute hour day month weekday, like 0 9 * * MON-FRI.') : T('done'))) : esc(T('paused'))}${last(x) ? ` · ${esc(last(x))}` : ''} · <span class="notranslate">${esc(wsName(x.workspace))}${x.model ? ` · ${esc(x.model.name)}` : ''}</span></div></div>
    <input type="checkbox" class="switch" data-k="on" ${x.enabled ? 'checked' : ''} title="Enabled">
    <button class="btn small" data-k="run" ${x.running ? 'disabled' : ''}>Run now</button>${x.lastResult?.sessionId ? '<button class="btn small" data-k="open">Open chat</button>' : ''}${(x.history || []).length > 1 ? '<button class="btn small" data-k="hist">History</button>' : ''}<button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>`).join('');
  const win = state.info.platform === 'win32';
  openModal(`<h2>Automations</h2><p class="sub">Scheduled prompts. Each run opens its own chat in the sidebar. Comedy Harness's server runs them: they keep going while the page is closed or reloaded, as long as Comedy Harness itself runs.</p>
    ${win ? `<label class="mm-row" style="border:0;padding:0 0 12px"><span>${esc(T('Wake the PC for automations'))}<small>${esc(T('A Windows scheduled task of yours wakes the PC (and starts Comedy Harness) for the next automation, even when Comedy Harness is closed. It follows the automations and is removed when this is off.'))}</small></span><input type="checkbox" class="switch" id="auto-wake" ${state.settings.automationWake ? 'checked' : ''}></label>` : ''}
    ${rows || '<p class="empty-note">No automations yet.</p>'}
    <div class="modal-actions"><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="new">New automation</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    $('#auto-wake', el)?.addEventListener('change', async (e) => {
      const r = await api('/api/automations/wake', { method: 'POST', body: JSON.stringify({ on: e.target.checked }) }).catch((er) => ({ ok: false, error: er.message }));
      state.settings.automationWake = e.target.checked;
      toast(r.ok ? (r.at ? T('The PC wakes for the next automation: {0}', new Date(r.at).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' })) : T('Waking the PC is off.')) : r.error, !r.ok);
    });
    el.querySelector('[data-x=new]').onclick = () => openAutomations(-1);
    el.querySelectorAll('.model-row').forEach((row) => {
      const i = +row.dataset.i;
      row.querySelector('[data-k=on]').onchange = async (e) => { await putSettings({ automations: list.map((x, j) => (j === i ? { ...x, enabled: e.target.checked, lastRun: Date.now() } : x)) }); openAutomations(); };
      row.querySelector('[data-k=run]').onclick = () => { closeModal(); runAutomation(list[i].id); };
      row.querySelector('[data-k=open]')?.addEventListener('click', async () => { closeModal(); await refreshSessions().catch(() => {}); openSession(full[i].lastResult.sessionId); });
      row.querySelector('[data-k=edit]').onclick = () => openAutomations(i);
      row.querySelector('[data-k=hist]')?.addEventListener('click', () => {
        const h = full[i].history || [];
        openModal(`<h2 class="notranslate">${esc(full[i].name)}</h2><p class="sub">${esc(T('The last {0} runs', h.length))}</p>${h.map((r, k) => `<div class="model-row" data-h="${k}"><div class="grow"><div class="mr-name">${esc(new Date(r.at).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }))} · <span class="t-status ${r.status === 'done' ? 'ok' : 'bad'}">${esc(T(r.status))}</span></div><div class="mr-info notranslate">${esc(String(r.summary || r.error || '').slice(0, 160))}</div></div>${r.sessionId ? '<button class="btn small" data-k="openh">Open chat</button>' : ''}</div>`).join('')}<div class="modal-actions"><button class="btn" data-x="back">Back</button></div>`, (el2) => {
          el2.querySelector('[data-x=back]').onclick = () => openAutomations();
          el2.querySelectorAll('[data-h]').forEach((r) => r.querySelector('[data-k=openh]')?.addEventListener('click', async () => { closeModal(); await refreshSessions().catch(() => {}); openSession(h[+r.dataset.h].sessionId); }));
        });
      });
      row.querySelector('[data-k=del]').onclick = async () => { await putSettings({ automations: list.filter((_, j) => j !== i) }); openAutomations(); };
    });
  });
  backdropCloses();
}

// ------------------------------------------------------------------ teamwork: helper agents
// ---- teamwork review (see runTurn)
const WRITE_TOOLS = ['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'package_app', 'create_image', 'create_sound', 'create_video', 'create_3d'];
// Files the agent (or its helpers) created or changed since the user's latest message.
function changedThisTurn(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const done = new Set(s.messages.slice(lastUser + 1).filter((m) => m.role === 'tool' && m.ok !== false).map((m) => m.toolCallId));
  const saved = new Map(s.messages.slice(lastUser + 1).filter((m) => m.role === 'tool' && m.media?.length).map((m) => [m.toolCallId, m.media.map((x) => x.path)])); // pictures, sounds, videos
  const files = new Set();
  for (const m of s.messages.slice(lastUser + 1)) {
    for (const tc of m.toolCalls || []) {
      if (saved.has(tc.id)) for (const f of saved.get(tc.id)) files.add(String(f));
      else if (WRITE_TOOLS.includes(tc.name) && done.has(tc.id)) files.add(String(tc.args?.path || tc.args?.file || (tc.name === 'package_app' ? `${tc.args?.folder || '.'}/update.bat` : '')).trim() || '(a patch)');
      if (!tc.isolated) for (const c of tc.subCalls || []) if (WRITE_TOOLS.includes(c.name) && c.ok !== false && c.done) files.add(String(c.preview || '').trim() || '(a file)'); // (a helper in its own Git copy changed its branch, not this folder)
    }
  }
  return [...files].filter(Boolean);
}
// ---- staying on task (public/steer.js): nudges when a reply ends the turn too early
const steerWanted = (s, model, tools, run) => ['agent', 'goal', 'boost'].includes(s.mode) && !s.automation && hasCap(model, 'tools')
  && tools.some((t) => t.function.name === 'run_command') && !run.light && !run.joke?.quiet && !run.final && (run.nudges || 0) < 6;
// When the nudges run out and the changed code is still broken (a rename left behind, the last run failed, never
// run), the reply ends with a plain note instead of standing as "done".
async function unfinishedCheck(s, run) {
  if (run.finalChecked || !['agent', 'goal', 'boost'].includes(s.mode) || s.automation) return '';
  run.finalChecked = true;
  const calls = turnCalls(s);
  const writes = calls.filter((c) => ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(c.name) && !resultFailed(c.content, c.ok));
  if (!writes.length) return '';
  const lastWrite = calls.lastIndexOf(writes.at(-1));
  const runs = calls.slice(lastWrite + 1).filter((c) => c.name === 'run_command');
  let r = null;
  try { r = await api('/api/work/check', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, files: [...new Set(writes.map((c) => c.args.path).filter(Boolean))], renames: writes.flatMap(renamesFor) }), signal: run.ac.signal }); } catch { return ''; }
  return unfinishedNote({ leftovers: r?.leftovers || [], lastRunFailed: runs.length > 0 && resultFailed(runs.at(-1).content, runs.at(-1).ok), unverified: !runs.length ? r?.verify || '' : '' });
}
// ---- Big Brain's bug sweep (see runTurn): a job that changed code and is working (its last run after the change
// did not fail), done by a shallow thinker. The files: the code it changed and read this turn.
const CODE_WRITES = ['write_file', 'edit_file', 'multi_edit'];
function sweepFiles(s) {
  const calls = turnCalls(s).filter((c) => !resultFailed(c.content, c.ok));
  const paths = calls.filter((c) => CODE_WRITES.includes(c.name) || c.name === 'read_file').map((c) => String(c.args.path || '')).filter((p) => APP_FILE.test(p));
  return [...new Set(paths)];
}
function sweepWanted(s, model, tools, run) {
  if (!['agent', 'goal', 'boost'].includes(s.mode) || s.subagent || s.automation || run.light || run.joke?.quiet || !hasCap(model, 'tools')) return false;
  if (!tools.some((t) => t.function.name === 'edit_file') || !weakFor(s, model)) return false;
  const calls = turnCalls(s);
  const writes = calls.filter((c) => CODE_WRITES.includes(c.name) && APP_FILE.test(String(c.args.path || '')) && !resultFailed(c.content, c.ok));
  if (!writes.length) return false;
  const runs = calls.slice(calls.lastIndexOf(writes.at(-1)) + 1).filter((c) => c.name === 'run_command');
  return !runs.length || !resultFailed(runs.at(-1).content, runs.at(-1).ok);
}
// ---- the report at the end of a job (public/report.js)
// What this turn's calls did, with each edit's diff for its +/− counts; files written by helpers count too.
function turnReportFacts(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const turn = s.messages.slice(lastUser + 1);
  const res = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const calls = [];
  for (const m of turn) {
    for (const t of m.toolCalls || []) {
      if (t.harness || !res.has(t.id)) continue;
      const r = res.get(t.id);
      calls.push({ name: t.name, args: t.args || {}, content: r.content, ok: r.ok, diff: r.diff });
      for (const c of t.subCalls || []) if (WRITE_TOOLS.includes(c.name) && c.done && c.ok !== false && c.preview) calls.push({ name: 'helper_write', args: { path: String(c.preview).trim() }, content: '', ok: true });
    }
  }
  return reportFacts(calls);
}
// ---- a project made where no folder was given (No project): its own folder in Comedy Harness's Projects folder,
// named with the name the user gave, or the one the model thinks fits (public/projects.js). Before the model starts,
// so every model, small local ones too, works in a real folder; the job ends with the project's path (a link).
async function autoProjectFolder(s, model, run) {
  if (!s.noFolder || s.subagent || s.automation || !['agent', 'goal', 'boost'].includes(s.mode)) return;
  const at = s.messages.map((m) => m.role).lastIndexOf('user');
  if (at < 0 || s.messages.slice(at + 1).some((m) => m.role === 'assistant')) return;
  const text = stripToneTags(userWords(s.messages[at])).replace(/\s+/g, ' ').trim();
  if (!asksToBuild(text) && !buildsInOtherWords(text)) return;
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
  catch (e) { if (run.ac.signal.aborted || e.name === 'AbortError') throw e; toast(`Couldn’t make a project folder: ${e.message}`, true); return; }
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
const vaultBriefs = new Map(); // chat id -> this turn's brief (not saved with the chat)
const vaultOn = () => !!(state.settings.obsidianVault || (state.projects || []).some((p) => p.vault));
const projectHint = (s) => { const users = s.messages.filter((m) => m.role === 'user'); return [...new Set([users[0], users.at(-1)].filter(Boolean))].map((m) => stripToneTags(userWords(m))).join('\n').slice(0, 2000); };
const projectNames = (s) => [projectForWs(s.workspace)?.name, s.newProject?.name].filter(Boolean);
const knownProject = (s) => (s.vaultProject && s.vaultProject.ws === (s.noFolder ? '' : normWs(s.workspace)) ? s.vaultProject.rel : '');
async function loadProjectBrief(s, model) {
  vaultBriefs.delete(s.id);
  if (s.subagent || !vaultOn() || !lastUserMsg(s)) return;
  try {
    const ws = s.noFolder ? '' : s.workspace || '';
    const r = await api('/api/obsidian/project', { method: 'POST', body: JSON.stringify({ workspace: ws, hint: projectHint(s), names: projectNames(s), known: knownProject(s), lean: model?.provider === 'ollama' }) });
    if (r.brief) vaultBriefs.set(s.id, r.brief);
    if (r.project) s.vaultProject = { rel: r.project.rel, ws: ws ? normWs(ws) : '' };
  } catch { /* no brief this turn */ }
}
// The files this turn looked at (for a job that only read and answered).
const turnReads = (s) => [...new Set(turnCalls(s).filter((c) => ['read_file', 'list_dir'].includes(c.name) && c.ok !== false).map((c) => String(c.args.path || '').trim()).filter((p) => p && p !== '.'))].slice(0, 12);
async function autoProjectLog(s, model, run) {
  if (s.subagent || s.noFolder || !s.workspace || !vaultOn()) return;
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
  if (!String(current.content || '').replace(/\//g, '\\').toLowerCase().includes(np.path.toLowerCase())) current.content = `${String(current.content || '').trimEnd()}\n\n**Project folder:** \`${np.path}\``;
  scheduleUpdate(s, current); touch(s);
}
function addReport(s, current) {
  if (!current) return;
  const facts = turnReportFacts(s);
  const text = String(current.content || '');
  if (!hasReport(text)) {
    const rep = reportText(facts);
    if (!rep) return;
    current.content = `${text ? `${text}\n\n` : ''}${rep}`;
  } else {
    const missing = missingFromReport(text, facts);
    if (!missing.length) return;
    current.content = `${text}\n\n*Also changed this turn (from the tool log): ${missing.map((p) => `\`${p}\``).join(', ')}*`;
  }
  scheduleUpdate(s, current); touch(s);
}
// This turn's tool calls with their results (the harness's own nudges left out).
function turnCalls(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const turn = s.messages.slice(lastUser + 1);
  const res = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  return turn.flatMap((m) => (m.toolCalls || []).filter((t) => res.has(t.id) && !t.harness).map((t) => ({ name: t.name, args: t.args || {}, content: res.get(t.id).content, ok: res.get(t.id).ok })));
}
// Renames a change made: one definition gone and a new one in its place (edit_file, multi_edit, apply_patch).
function renamesFor(c) {
  const a = c.args || {};
  let before = ''; let after = '';
  if (c.name === 'edit_file') { before = a.old_string || ''; after = a.new_string || ''; }
  else if (c.name === 'multi_edit') { for (const e of a.edits || []) { before += `${e?.old_string || ''}\n`; after += `${e?.new_string || ''}\n`; } }
  else if (c.name === 'apply_patch') for (const l of String(a.patch || '').split('\n')) { if (/^-(?!--)/.test(l)) before += `${l.slice(1)}\n`; else if (/^\+(?!\+\+)/.test(l)) after += `${l.slice(1)}\n`; }
  return renamesIn(before, after).map((r) => ({ ...r, file: a.path || '' }));
}
async function steerCheck(s, run, current, tools) {
  const calls = turnCalls(s);
  const last = calls.at(-1);
  const lastFailed = !!last && resultFailed(last.content, last.ok);
  const open = (s.todos || []).filter((t) => t.status !== 'completed').map((t) => t.content);
  run.nudges ||= 0; run.stalls ||= 0;
  if (run.stalls < 3) {
    const why = stallReason(current.content, { lastFailed, open, steps: calls.length, names: tools.map((t) => t.function.name), echoed: !!current.echoed });
    if (why) { run.stalls++; run.nudges++; return why === 'todo' ? NUDGE.todo(open) : NUDGE[why]; }
  }
  // Changed code is checked before the turn ends: leftovers of a rename, then a run of the project's check.
  const writes = calls.filter((c) => ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(c.name) && !resultFailed(c.content, c.ok));
  if (!writes.length || (run.verifyNudges || 0) >= 2) return null;
  const lastWrite = calls.lastIndexOf(writes.at(-1));
  if (run.checkedAt !== undefined && lastWrite <= run.checkedAt) return null; // nothing new since the last check
  run.checkedAt = lastWrite;
  const ranAfter = calls.slice(lastWrite + 1).filter((c) => c.name === 'run_command' || c.name === 'manage_task');
  const files = [...new Set(writes.map((c) => c.args.path).filter(Boolean))];
  const renames = writes.flatMap(renamesFor);
  let r = null;
  try { r = await api('/api/work/check', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, files, renames }), signal: run.ac.signal }); } catch { return null; }
  if (r?.leftovers?.length) { run.verifyNudges = (run.verifyNudges || 0) + 1; run.nudges++; return NUDGE.leftover(r.leftovers[0]); }
  if (r?.verify && !ranAfter.length) { run.verifyNudges = (run.verifyNudges || 0) + 1; run.nudges++; return NUDGE.verify(files.length ? files : ['files'], r.verify); }
  // Slow spots (lib/perflint.js): one nudge a turn, with the lines and what to do instead.
  if (r?.slow?.length && !run.perfNudged) { run.perfNudged = true; run.nudges++; return NUDGE.slow(r.slow); }
  return null;
}
// What the user sent while the AI worked (/steer, /inject, Ctrl+Enter): shown in the chat where it was read, and read
// by the model as a harness note in the tool flow (so the turn, its report and its checks stay one turn).
function deliverSteer(s, items) {
  for (const x of items) s.messages.push({ id: uid(), role: 'event', kind: 'steer', steer: x.kind === 'inject' ? 'inject' : 'steer', content: x.text, ts: Date.now() });
  if (state.current?.id === s.id) for (const m of s.messages.slice(-items.length)) appendMessageEl(s, m);
  harnessNudge(s, steerNote(items));
}
const userSteerText = (items) => (items || []).map((x) => x.text).join(' · ');
const shortText = (t) => (String(t).length > 40 ? `${String(t).slice(0, 40)}…` : String(t));
// The nudge reaches the model as a harness note in the tool flow (the same way the ship check talks to it).
function harnessNudge(s, text) {
  const tc = { id: uid(), name: 'list_dir', args: { path: '.' }, harness: true };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), nudge: true };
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
  document.getElementById(`m-${m.id}`)?.remove();
}
// ---- apps ship ready to use (SHIP_RULE): update.bat and an installer
// The user asked for an app to be built in their latest message (and didn't say to leave out the installer).
function appRequest(s) {
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const text = userWords(lastUser);
  return !!text && text.length < 4000 && (BUILD_APP_RE.test(text) || buildsInOtherWords(text));
}
// "Build me an app" in another language, read in English by the intents plugin. Languages that put the verb last
// ("電卓アプリを作って", "कैलकुलेटर ऐप बनाओ") read "app … make".
// A question about what the AI can do ("Was kannst du alles?…") is not one, nor a screenshot of a page ("Kannst du
// Bildschirmfotos von Webseiten machen?" reads "screenshot von website make"); a polite "Kannst du mir eine App bauen?" is.
function buildsInOtherWords(text) {
  const said = intentText(text);
  if (said === text || /\bwhat can you do\b|\bscreenshot\b/i.test(said)) return false;
  return BUILD_APP_RE.test(said) || asksToBuild(said) || /\b(?:app|website|project)\b[^.?!\n]{0,40}\bmake\b/i.test(said);
}
function buildRequest(s) {
  if (!appRequest(s)) return false;
  return !NO_SHIP_RE.test(userWords([...s.messages].reverse().find((m) => m.role === 'user')));
}
// ---- "built" without building: small models answer "build me an app" with the code in the chat, or even say they
// created the files and the installer, without writing anything. That gets one more pass with the folder's real contents.
const buildCheckWanted = (s, model, tools, reply) => ['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent && !s.automation && !s.noFolder && hasCap(model, 'tools')
  && tools.some((t) => t.function.name === 'write_file') && appRequest(s) && !changedThisTurn(s).length
  && (CODE_IN_CHAT_RE.test(reply.content || '') || CLAIMS_BUILT_RE.test(reply.content || ''));
async function buildCheck(s, run) {
  let st;
  try { st = await api('/api/fs/ship', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, folder: '.' }), signal: run.ac.signal }); } catch { return false; }
  const tc = { id: uid(), name: 'list_dir', args: { path: '.' } };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), ship: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  const content = `${(st.files || []).join('\n') || '(empty)'}\n\nComedy Harness check: no file was written this turn. Above is everything in the working folder ${s.workspace}. Code shown in the chat is not saved anywhere, so the app does not exist yet${st.update ? '' : ', and there is no update.bat or installer'}. Build it for real now: create each file with write_file (you can reuse the code you just wrote), check that it works, then call package_app and run "update.bat nopause". Only say a file or installer exists after a tool result shows it.`;
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'list_dir', content, ok: true, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
  return true;
}
const APP_FILE = /\.(html?|css|m?js|cjs|jsx|tsx?|vue|svelte|py|pyw|cs|csproj|go|rs|java|kt|cpp|cc|c|h|rb|php|dart|swift|lua|ps1)$/i;
// The folder the app was built in: the deepest folder that all the files written this turn share.
function appFolder(s, files) {
  const ws = String(s.workspace || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const rel = files.map((f) => String(f).replace(/\\/g, '/')).map((f) => (ws && f.toLowerCase().startsWith(`${ws}/`) ? f.slice(ws.length + 1) : f.replace(/^\.\//, '')))
    .filter((f) => !/^([a-z]:|\/)/i.test(f) && !/(^|\/)\.\.(\/|$)/.test(f)); // only files inside the working folder
  if (!rel.length) return null;
  const parts = rel.map((f) => f.split('/').slice(0, -1));
  const common = [];
  for (let i = 0; parts.every((p) => i < p.length && p[i].toLowerCase() === parts[0][i].toLowerCase()); i++) common.push(parts[0][i]);
  return common.join('/') || '.';
}
// Files the agent (or its helpers) made new since the user's latest message: an app made just now, not edits to one that was already there.
function createdThisTurn(s) {
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const turn = s.messages.slice(lastUser + 1);
  const made = new Set(turn.filter((m) => m.role === 'tool' && m.ok !== false && /^Created /.test(String(m.content || ''))).map((m) => m.toolCallId));
  const files = [];
  for (const m of turn) {
    for (const tc of m.toolCalls || []) {
      if (tc.name === 'write_file' && made.has(tc.id)) files.push(String(tc.args?.path || ''));
      if (tc.name === 'apply_patch' && turn.some((x) => x.role === 'tool' && x.toolCallId === tc.id && x.ok !== false)) {
        for (const x of String(tc.args?.patch || '').matchAll(/^\*\*\* Add File: *(.+)$/gm)) files.push(x[1].trim());
      }
      if (!tc.isolated) for (const c of tc.subCalls || []) if (c.created) files.push(String(c.args?.path || ''));
    }
  }
  return files.filter(Boolean);
}
// What this turn did about shipping: the folder of its last package_app call that worked (null: none), whether
// update.bat was run after it, and whether package_app was tried at all.
function shipTurn(s) {
  const turn = s.messages.slice(s.messages.map((m) => m.role).lastIndexOf('user') + 1);
  const ok = new Set(turn.filter((m) => m.role === 'tool' && m.ok !== false).map((m) => m.toolCallId));
  // The user said no to it: never asked about again this turn.
  const no = new Set(turn.filter((m) => m.role === 'tool' && m.ok === false && /\bthe user (denied|declined)\b/i.test(String(m.content || ''))).map((m) => m.toolCallId));
  const out = { folder: null, ran: false, failed: false, tried: false, denied: false };
  for (const m of turn) for (const tc of m.toolCalls || []) if (tc.name === 'package_app' && no.has(tc.id)) out.denied = true;
  const result = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, String(m.content || '')]));
  // The folder package_app really used: its result names it (it finds the app folder itself when none was given).
  const usedFolder = (args, res) => (res && /^Wrote update\.bat, .*? in (.+?) for "/.exec(res)?.[1]) || String(args?.folder || '.');
  const see = (name, args, good, res) => {
    if (name === 'package_app') { out.tried = true; if (good) { out.folder = usedFolder(args, res); out.ran = false; out.failed = false; } }
    if (name === 'run_command' && /\bupdate\.bat\b/i.test(String(args?.command || ''))) {
      out.ran = true; // tried, even if the user said no: never asked twice
      out.failed = !!res && /\*\*\* Update failed|\[exit code [1-9]\d*\]/.test(res) && !/\bthe user (denied|declined)\b/i.test(res);
    }
  };
  for (const m of turn) {
    for (const tc of m.toolCalls || []) {
      see(tc.name, tc.args, ok.has(tc.id), result.get(tc.id));
      if (!tc.isolated) for (const c of tc.subCalls || []) see(c.name, c.args, c.done && c.ok !== false, null);
    }
  }
  return out;
}
const shipCheckWanted = (s, model, tools) => {
  if (!['agent', 'goal', 'boost'].includes(s.mode) || s.subagent || s.automation || !hasCap(model, 'tools') || !tools.some((t) => t.function.name === 'package_app')) return false;
  const t = shipTurn(s);
  if (t.folder !== null) return !t.ran || t.failed; // packaged, but update.bat never run or failed: is there a setup file?
  return !t.denied && buildRequest(s) && createdThisTurn(s).some((f) => APP_FILE.test(f)); // a new app, not packaged (or package_app failed)
};
// Not part of the app itself: tells nothing about whether the folder held something else before.
const SHIP_NOISE = /^(\.git\w*|\.vscode|\.idea|node_modules|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|readme(\.\w+)?|license(\.\w+)?|\.env.*|__pycache__|\.venv|venv|build|dist|installer|update\.(bat|sh)|.*\.log)$/i;
const SHIP_HINTS = {
  web: () => 'it is plain HTML, CSS and JavaScript: no update or build commands; launch "index.html"',
  node: (a) => `it has a package.json: package_app fills in npm install and npm update${a.build?.length ? ', and npm run build' : ''} by itself; launch ${a.launch ? `"${a.launch}"` : 'its main file'} (the PC that installs it needs Node.js)`,
  electron: () => 'it is an Electron app: build it into an .exe first (for example with @electron/packager, which is a download: ask the user first), then give package_app that build command, the packaged folder as output and the .exe as launch',
  python: (a) => `it is Python: launch ${a.launch ? `"${a.launch}"` : 'its main .py file'} (the PC that installs it needs Python), or bundle it into an .exe with PyInstaller first (a download: ask the user first)`,
  dotnet: () => 'it is .NET: build with "dotnet publish -c Release -r win-x64 --self-contained -o publish", then give package_app that command, output "publish" and the .exe as launch',
  go: () => 'it is Go: build with "go build -o <name>.exe", then files ["<name>.exe"] and that .exe as launch',
  rust: () => 'it is Rust: build with "cargo build --release", then files ["target/release/<name>.exe"] and that .exe as launch (not the whole target/release folder)',
};
// Is the app this turn built ready to ship? null when it is (or when it is not this check's business), otherwise
// { kind: 'missing' } (no update.bat or installer) or { kind: 'unbuilt' } (package_app ran, update.bat never did, so
// there is no setup file), with the folder and what /api/fs/ship saw there.
async function shipGap(s, run) {
  const t = shipTurn(s);
  const made = createdThisTurn(s).filter((f) => APP_FILE.test(f));
  const folder = t.folder ?? appFolder(s, made);
  if (!folder) return null;
  let st;
  try { st = await api('/api/fs/ship', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, folder }), signal: run.ac.signal }); } catch { return null; }
  if (st.platform !== 'win32') return null;
  if (t.folder !== null && t.failed) return { kind: 'failed', folder, st };
  if (t.folder !== null) return st.update && !(st.setup || []).length ? { kind: 'unbuilt', folder, st } : null;
  if (st.update && st.installer) return null;
  // A folder that already held a project (or lots of other things) before this turn: the new files were added to
  // something that was already there, so the agent decides about update.bat by itself (SHIP_RULE), no extra pass.
  const ws = String(s.workspace || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const base = folder === '.' ? '' : `${folder.toLowerCase()}/`;
  const top = new Set(made.map((f) => String(f).replace(/\\/g, '/').replace(/^\.\//, '')).map((f) => (ws && f.toLowerCase().startsWith(`${ws}/`) ? f.slice(ws.length + 1) : f))
    .map((f) => f.toLowerCase()).filter((f) => f.startsWith(base)).map((f) => f.slice(base.length).split('/')[0]));
  const older = (st.files || []).filter((f) => !top.has(String(f).toLowerCase()) && !SHIP_NOISE.test(f));
  if (older.length > top.size) return null; // most of the folder was there before this turn
  return { kind: 'missing', folder, st };
}
const shipWhere = (folder) => (folder === '.' ? 'the working folder' : `"${folder}"`);
// What the reply says when the agent still did not finish after its extra pass.
const shipNote = (gap) => (gap.kind === 'unbuilt'
  ? `The setup file has not been built yet: double-click update.bat in ${shipWhere(gap.folder)} to build it.`
  : gap.kind === 'failed' ? `update.bat in ${shipWhere(gap.folder)} failed, so the setup file was not built. Its output above says why.`
    : `This app has no ${[!gap.st.update && 'update.bat', !gap.st.installer && 'installer'].filter(Boolean).join(' or ')} yet.`);
// The extra pass, the same way the teamwork reviewer works: a look at the app folder, and what is missing.
function shipNudge(s, gap) {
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
  if (gap.kind !== 'unbuilt') activateTools(s, ['package_app']); // the nudge asks for package_app: load it (it is not an everyday tool)
  const tc = { id: uid(), name: 'list_dir', args: { path: folder } };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), ship: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'list_dir', content: `${(st.files || []).join('\n') || '(empty)'}\n\n${note}`, ok: true, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
}
const teamReviewWanted = (s, model) => ['agent', 'goal', 'boost'].includes(s.mode) && !s.subagent && !s.automation && hasCap(model, 'tools') && changedThisTurn(s).some((f) => !/\.(png|jpe?g|webp|gif|ico|wav|mp3|ogg|mp4|webm)$/i.test(f)); // (pictures and sounds alone: nothing for a code review to read)
async function teamReview(s, run) {
  const files = changedThisTurn(s);
  const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
  const task = `Review the work another agent just did in ${s.workspace}.
The user asked: ${userWords(lastUser).slice(0, 1500)}
Files it created or changed: ${files.join(', ')}

1. Read each of those files with read_file. Look for bugs, missing pieces, and anything that would stop it from running or from doing what the user asked. Also look for other bugs in those files, even ones the user did not ask about (code that does not do what its comment or name says, a typo, a crash waiting to happen), and mark each of those "(outside the task)".
2. If it can be run (a script, tests, a server), run it with run_command and look at what happens. A server is moved to the background and you get its address: open it with web_fetch, then stop it with manage_task kill. If the agent already left a server running (manage_task list), open its address instead of starting a second copy.${previewOf(s) ? ` A plain web page needs no server: open ${previewOf(s)}index.html (Comedy Harness serves the folder).` : ''}
3. Check it is fast and light, as you check it works: work repeated on every frame, keystroke or loop pass that could be done once (element look-ups, new images or sounds, added listeners), animation on setInterval instead of requestAnimationFrame, busy-wait loops or synchronous requests, a game loop with no frame cap, needless nested loops over big lists, huge images. Mark each "(speed)".
4. Do not change any files.
Reply with LGTM on the first line only if it runs, does what was asked, is not needlessly slow, and you found no other bug. Otherwise reply with a short numbered list of concrete problems: the file, what is wrong, and how to fix it.`;
  const tc = { id: uid(), name: 'delegate_task', args: { role: 'Reviewer', task, review: true } };
  const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: { ...s.model }, ts: Date.now(), team: true };
  s.messages.push(asst);
  if (state.current?.id === s.id) appendMessageEl(s, asst);
  const r = await executeTool(s, tc, run, asst);
  const good = r.ok && /^\W*(lgtm|looks good|all good|no (problems|issues))/i.test(String(r.output).trim());
  // Still only narration after its nudges ("I will first list the files…"): no verdict, so no problems to fix.
  const unfinished = r.ok && !good && stallReason(String(r.output), { names: Object.keys(TOOL_DEFS) }) === 'intent';
  s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'delegate_task', content: good || !r.ok ? String(r.output) : unfinished ? `The reviewer did not finish its review (it only described its next step), so it reported no problems.\n(Its last note: ${String(r.output).slice(0, 400)})` : `A reviewer checked your changes and found these problems:\n${r.output}\n\nFix them, check the result again, then give your final summary.`, ok: r.ok, ts: Date.now() });
  scheduleUpdate(s, asst); touch(s);
  return r.ok && !good && !unfinished;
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
    if (s.noFolder || !s.workspace) return { ok: false, output: 'Error: this chat has no working folder, so a helper cannot get its own copy of one. Leave isolation out.' };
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
${review ? '' : `${model.provider === 'ollama' ? EDIT_RULE_LEAN : EDIT_RULE}\n${model.provider === 'ollama' ? TEST_RULE_LEAN : TEST_RULE}\n${OPTIMIZE_RULE_LEAN}\n${BUGFIX_RULE_LEAN}\n${REPORT_RULE_LEAN}\n`}${webOn() ? `${LOOKUP_RULE_LEAN}\n` : ''}${weakFor(s, model) ? `${brainRule({ lean: true })}\n` : ''}${later0.length ? `More tools load when you call them by name (or search with find_tool): ${catalogLine(later0)}.\n` : ''}If your task is to build a whole app, finish it with package_app (update.bat, which updates everything in one double-click, and a setup installer) and run "update.bat nopause" to check it.
${mcpLine({ servers: mcpSummary(s) })}
${def?.body ? `\n\nYour own instructions as the "${def.name}" helper:\n${def.body}` : ''}${tc.team ? `\n\nYou are "${tc.team.name}" on a team working at the same time: ${tc.team.mates.map((m) => `"${m.name}" (${m.task})`).join('; ')}. Message a teammate (or "lead", the agent that sent you) with send_message when your work affects theirs, and use task_board for shared to-dos.` : ''}${helperMems.length ? `\n\nWhat is remembered about the user${def.memory === 'project' ? ' and this project' : ''}:\n${helperMems.map((x) => `- ${x.text}`).join('\n')}` : ''}`; // a helper's task comes from the agent, so local models skip the joke guides and keep their prompt short
  tc.subCalls = [];
  let last = '';
  let subOverflowRetries = 0;
  const stepSys = () => (sub.summary ? `${sys}\n\nSummary of earlier steps in this helper task (older messages were compacted):\n${sub.summary}` : sys);
  try {
    for (let step = 0; step < (def?.steps || 20) && !run.ac.signal.aborted; step++) {
      const mail = tc.team ? teamMail(s, tc.team.name) : '';
      if (mail) sub.messages.push({ id: uid(), role: 'user', content: mail, ts: Date.now(), harness: true });
      const m = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [], detached: true, model: { provider: model.provider, name: model.name } };
      const tools = pick(toolsFor(sub, model)); // tools the helper loaded (find_tool, or by calling them) join on the next step
      const later = pick(laterTools(sub, model));
      tools.later = later;
      await prepareVideoSheets(sub, model);
      let messages = buildMessages(sub, model, stepSys());
      // Rolling compaction inside long-running helper agents (public/context.js).
      if (await autoCompact(sub, model, run, messages, tools, { logEntry })) messages = buildMessages(sub, model, stepSys());
      let subStepOverflow = false;
      for (;;) {
        try {
          if (model.provider === 'ollama') await streamOllama(sub, m, model, messages, tools, run.ac.signal);
          else await streamCloud(sub, m, model, messages, tools, run.ac.signal);
          break;
        } catch (e) {
          if (run.ac.signal.aborted || e.name === 'AbortError') throw e;
          if (!subStepOverflow && subOverflowRetries < 2 && isContextOverflowError(e)) {
            const compacted = await autoCompact(sub, model, run, messages, tools, { force: true, logEntry });
            if (compacted) {
              subStepOverflow = true; subOverflowRetries++;
              m.content = ''; m.reasoning = ''; m.toolCalls = []; delete m.stopReason; delete m.usage;
              messages = buildMessages(sub, model, stepSys());
              continue;
            }
          }
          throw e;
        }
      }
      if (!subStepOverflow && subOverflowRetries < 2 && !run.ac.signal.aborted && isTruncatedResponse(m.stopReason, m.toolCalls)) {
        const compacted = await autoCompact(sub, model, run, messages, tools, { force: true, logEntry });
        if (compacted) { subOverflowRetries++; continue; }
      }
      if (m.toolCalls.length) m.toolCalls = m.toolCalls.map((c) => repairToolCall(c, tools.map((t) => t.function), later.map((t) => t.function)));
      const loadNow = m.toolCalls.map((c) => c.activate).filter(Boolean);
      if (loadNow.length) activateTools(sub, loadNow);
      sub.messages.push(m);
      last = m.content.trim() || last;
      // A helper that gives up for lack of knowledge gets the same one-time lookup as the agent (public/lookup.js).
      if (!m.toolCalls.length && !sub.lookedUp && webOn() && !run.ac.signal.aborted) {
        const gap = knowledgeGap(m.content, task);
        const searched = gap && sub.messages.some((x) => (x.toolCalls || []).some((c) => c.name === 'web_search' && String(c.args?.query || '').toLowerCase().includes(gap.term.toLowerCase())));
        if (gap && !searched) {
          sub.lookedUp = true;
          logEntry.steps.push(`→ didn't know "${gap.term}": web search "${gap.query}"`);
          if (state.current?.id === s.id) renderAuxPane();
          let hits = [];
          try { hits = (await lookupSearch(gap, run.ac.signal)).hits; }
          catch (e) { if (e.name === 'AbortError') throw e; }
          if (hits.length) {
            sub.messages.push({ id: uid(), role: 'user', content: `[Web search results fetched just now by Comedy Harness:\n${hits.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n')}\n]\n\n${lookupNote(gap.term)}` });
            continue;
          }
          m.content = `${m.content}\n\n${lookupEmpty(gap.term)}`; last = m.content.trim();
        }
      }
      // A helper that only described its next step ("I will first list the files…", or a call written as text the
      // rescue could not read) is nudged on, as the agent is, instead of handing that narration back as its answer:
      // the teamwork reviewer's "problems" were once exactly that, and the agent went on a pointless extra pass.
      if (!m.toolCalls.length && (sub.nudges || 0) < 2 && !run.ac.signal.aborted) {
        const prev = sub.messages.filter((x) => x.role === 'tool').at(-1);
        const why = stallReason(m.content, { lastFailed: !!prev && resultFailed(prev.content, prev.ok), steps: tc.subCalls.length, names: tools.map((t) => t.function.name) });
        if (['intent', 'echo', 'apology', 'falseDone'].includes(why)) {
          sub.nudges = (sub.nudges || 0) + 1;
          sub.messages.push({ id: uid(), role: 'user', content: NUDGE[why] });
          continue;
        }
      }
      if (!m.toolCalls.length) {
        logEntry.status = 'done'; logEntry.ok = true;
        if (state.current?.id === s.id) renderAuxPane();
        return { ok: true, output: last || '(the helper returned nothing)' };
      }
      for (const c of m.toolCalls) {
        if (run.ac.signal.aborted) break;
        c.preview = argPreview(c);
        logEntry.steps.push(`→ ${c.name} ${c.preview}`.trim());
        tc.subCalls.push(c); scheduleUpdate(s, asst);
        if (state.current?.id === s.id) renderAuxPane();
        const r = await runGuarded(sub, c, () => executeTool(sub, c, run, asst)); // the same loop interception as the main agent
        sub.messages.push({ id: uid(), role: 'tool', toolCallId: c.id, toolName: c.name, content: r.output, ok: r.ok });
        c.done = true; c.ok = r.ok; scheduleUpdate(s, asst);
        if (c.name === 'write_file' && r.ok && /^Created /.test(String(r.output || ''))) c.created = true; // a new file (see createdThisTurn)
      }
    }
    logEntry.status = 'stopped'; logEntry.ok = false;
    return { ok: false, output: `The helper stopped before finishing.${last ? ` Its last note: ${last}` : ''}` };
  } catch (e) {
    logEntry.status = 'failed'; logEntry.ok = false;
    if (run.ac.signal.aborted || e.name === 'AbortError') throw e;
    return { ok: false, output: `The helper failed: ${e.message}` };
  } finally {
    tc.subCalls = tc.subCalls.map(({ id, name, preview, done, ok }) => ({ id, name, preview, done, ok }));
    if (state.current?.id === s.id) renderAuxPane();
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
    if (MCP_INFO.has(t.name)) return ['Working', `${MCP_INFO.get(t.name).server}: ${MCP_INFO.get(t.name).tool}`];
    if (t.name === 'manage_mcp') return ['Working', `MCP servers${a.name ? `: ${a.name}` : ''}`];
    switch (t.name) {
      case 'read_file': return ['Analyzing', `reading ${baseName(a.path)}`];
      case 'list_dir': return ['Analyzing', `looking in ${baseName(a.path) || 'the folder'}`];
      case 'search_files': return ['Analyzing', `searching for “${String(a.pattern || '').slice(0, 40)}”`];
      case 'batch_tools': return ['Analyzing', `running ${(a.calls || []).length} checks in parallel`];
      case 'use_skill': return ['Loading', `skill ${a.name || ''}`];
      case 'find_guide': return ['Loading', `guide ${a.query || a.name || ''}`];
      case 'find_tool': return ['Loading', `tools for ${a.query || ''}`];
      case 'web_search': return ['Searching', `the web for “${String(a.query || '').slice(0, 50)}”`];
      case 'remember': return ['Remembering', ''];
      case 'search_chats': return ['Looking', `through earlier chats for “${String(a.query || '').slice(0, 50)}”`];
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
      case 'todo_write': case 'submit_plan': return ['Planning', ''];
      case 'delegate_task': return ['Delegating', 'a helper agent is on it'];
      case 'roll_dice': return ['Rolling', String(a.dice || 'dice')];
      case 'flip_coin': return ['Flipping', 'a coin'];
      case 'calculate': return ['Calculating', String(a.expression || '').slice(0, 60)];
      case 'detect_palette': return ['Scanning', 'colors'];
      case 'read_image_text': return ['Reading', 'text in the image'];
      case 'look_at_image': return ['Looking', a.region ? `closer at ${String(a.region).slice(0, 40)}` : 'at the image'];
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
  if (live) $('#hint-text').textContent = `${live[0]}${live[1] ? ` ${live[1]}` : ''}… · Esc to stop`;
}

// ------------------------------------------------------------------ app-style right-click menu
function popAt(x, y, items, onPick) {
  closePop();
  const el = document.createElement('div');
  el.className = 'menu pop ctx'; el.id = 'pop';
  el.innerHTML = items.map((it, i) => (it.sep ? '<div class="m-sep"></div>' : `<div class="m-item ${it.dis ? 'dis' : ''}" data-i="${i}"><div class="mi-text"><b>${esc(it.label)}</b></div>${it.key ? `<small>${esc(it.key)}</small>` : ''}</div>`)).join('');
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
  const msgEl = t.closest('.msg');
  const items = [];
  if (field) {
    items.push({ label: 'Cut', key: 'Ctrl+X', dis: !selected, run: () => { navigator.clipboard.writeText(selected); field.setRangeText('', field.selectionStart, field.selectionEnd, 'start'); field.dispatchEvent(new Event('input', { bubbles: true })); } });
    items.push({ label: 'Copy', key: 'Ctrl+C', dis: !selected, run: () => navigator.clipboard.writeText(selected) });
    items.push({ label: 'Paste', key: 'Ctrl+V', run: async () => { try { const text = await navigator.clipboard.readText(); field.focus(); field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end'); field.dispatchEvent(new Event('input', { bubbles: true })); } catch { toast('Paste was blocked. Use Ctrl+V instead.', true); } } });
    items.push({ sep: true }, { label: 'Select all', key: 'Ctrl+A', run: () => { field.focus(); field.select(); } });
  } else if (sessionEl && state.sessions.some((x) => x.id === (sessionEl.dataset.id || sessionEl.dataset.openId))) {
    const id = sessionEl.dataset.id || sessionEl.dataset.openId;
    const pinned = state.sessions.find((x) => x.id === id)?.pinned;
    const inProject = chatProject(chatOf(id));
    items.push({ label: 'Open', run: () => openSession(id) }, ...(window.comedyDesktop?.newWindow ? [{ label: 'Open in new window', run: () => window.comedyDesktop.newWindow(id) }] : []), { label: 'Rename…', run: () => renameSession(id) }, { label: pinned ? 'Unpin' : 'Pin', run: () => togglePin(id) },
      ...(inProject ? [{ label: 'Move to Conversations', run: () => moveChatOutOfProjects(id) }] : []),
      { label: state.sessions.find((x) => x.id === id)?.archived ? 'Unarchive' : 'Archive', run: () => setArchived([id], !state.sessions.find((x) => x.id === id)?.archived) },
      { label: 'Tags…', run: () => editTags(id) }, { label: 'Select several chats…', run: () => openChatPicker([id]) },
      { label: 'Export this chat', run: () => exportSessions([id], false) }, { sep: true }, { label: 'Delete…', run: () => deleteSession(id) });
  } else if (projHead && state.projects.some((x) => x.id === projHead.parentElement.dataset.proj)) {
    const pid = projHead.parentElement.dataset.proj;
    const i = state.projects.findIndex((x) => x.id === pid); const proj = state.projects[i];
    items.push({ label: 'New conversation', run: () => newChat({ workspace: proj.path, checkoutMode: proj.checkoutMode || 'local' }) }, { sep: true },
      { label: 'Move up', dis: i === 0, run: () => moveProjectBy(pid, -1) },
      { label: 'Move down', dis: i === state.projects.length - 1, run: () => moveProjectBy(pid, 1) }, { sep: true },
      { label: 'Project settings…', run: () => openProjectSettings(pid) },
      { label: 'Remove from Projects…', run: () => removeProject(pid) });
  } else if (t.closest('#chat-title, #workspace-chip') && state.current) {
    openTopbarMenu(null, { x: e.clientX, y: e.clientY });
    return;
  } else {
    if (selected) items.push({ label: 'Copy', key: 'Ctrl+C', run: () => navigator.clipboard.writeText(selected) });
    if (msgEl && state.current) {
      const m = state.current.messages.find((x) => `m-${x.id}` === msgEl.id);
      if (m?.content) items.push({ label: 'Copy whole message', run: () => { navigator.clipboard.writeText(m.content); toast('Copied'); } });
      // The AI's file changes since one of your messages can be undone from it (lib/checkpoints.js).
      if (m?.role === 'user' && state.current.fileChanges?.length && !isRunning(state.current.id)) items.push({ label: 'Undo file changes from here…', run: () => rewindChat(state.current, m.id) });
      if (m && m.role !== 'event') items.push({ label: 'Fork chat from here', run: () => forkChat(state.current, m.id) });
    }
    if (state.current?.messages.length) items.push(...(items.length ? [{ sep: true }] : []), { label: 'New chat', key: 'Ctrl+N', run: newChat }, { label: 'Export this chat', run: () => exportSessions([state.current.id], false) });
  }
  if (items.length) popAt(e.clientX, e.clientY, items, (it) => it.run());
  else closePop();
});
// Browser-only shortcuts make no sense in an app.
document.addEventListener('keydown', (e) => { if (e.ctrlKey && !e.shiftKey && ['s', 'p', 'u', 'g'].includes(e.key.toLowerCase())) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (e.target.tagName === 'IMG' || e.target.tagName === 'A') e.preventDefault(); });
if (/Electron/.test(navigator.userAgent)) document.documentElement.classList.add('desktop');
// Window buttons (desktop app only): drawn by the page so their symbols sit exactly in the middle.
// They go to the window through the desktop app's bridge (electron/preload.cjs), which reports maximize/restore back.
(() => {
  const ctl = $('#win-ctl');
  const desk = window.comedyDesktop;
  if (!ctl || !document.documentElement.classList.contains('desktop') || !desk) return;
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
const PICK_TITLE = { folder: 'Choose a working folder', vault: 'Choose your Obsidian vault folder', attach: 'Add a folder to this chat' };
async function pickFolderNative(start, purpose) {
  // The desktop app opens Windows' own folder picker directly (electron/preload.cjs).
  if (window.comedyDesktop?.pickFolder) {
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
  toast(`Working folder: ${picked}`);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-browse]'); if (!b) return;
  const inp = $(b.dataset.browse);
  const picked = await pickFolderNative(inp?.value, b.dataset.purpose);
  if (picked === undefined) toast('The folder picker is not available here. Type the path instead.', true);
  else if (picked && inp) { inp.value = picked; inp.dispatchEvent(new Event('change', { bubbles: true })); }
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
          toast(`Forgot: ${forget.text.slice(0, 80)}`);
        }
        continue;
      }
      const v = vetMemory(it, { userText, gate, source: 'auto' });
      if (!v.ok) continue;
      const old = list[Math.trunc(Number(it.replaces)) - 1];
      const r = await addMemory(v.text, v.category, 'auto', old && canReplace(old.text, v.text) ? old.id : undefined);
      if (r) toast(`${r === 'added' ? 'Remembered' : 'Updated memory'}: ${v.text.slice(0, 80)}`);
    }
  } catch { /* memory is best-effort */ }
}
// Memory files: a small JSON file with just the memories, so they can move between devices or be backed up
// without exporting chats or settings.
const MEMORY_FORMAT = 'comedy-harness-memory';
function exportMemories() {
  const memories = (state.settings.memories || []).map(({ text, category, source, created, updated, muted, project, topic, core }) => ({ text, category, source, created, ...(updated ? { updated } : {}), ...(muted ? { muted: true } : {}), ...(project ? { project } : {}), ...(topic ? { topic } : {}), ...(core !== undefined ? { core } : {}) }));
  const name = `comedy-harness-memory-${new Date().toISOString().slice(0, 10)}.json`;
  download(new Blob([JSON.stringify({ format: MEMORY_FORMAT, version: 1, exported: new Date().toISOString(), memories }, null, 2)], { type: 'application/json' }), name);
  toast(`Exported ${memories.length} memor${memories.length === 1 ? 'y' : 'ies'} → ${name}`);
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
    if (/^\s*[[{]/.test(raw)) throw e.message.includes('no memories') ? e : new Error('the file is not valid JSON');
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
function openMemory(edit) {
  const list = state.settings.memories || [];
  if (edit !== undefined) {
    const k = list[edit] || { text: '', category: 'preference' };
    openModal(`<h2>${list[edit] ? 'Edit memory' : 'New memory'}</h2><p class="sub">One fact, preference or rule per memory works best.</p>
      <div class="field"><label>What should be remembered?</label><textarea id="mem-text" placeholder="I use Windows 11 and prefer short answers.">${esc(k.text)}</textarea></div>
      <div class="field-row"><div class="field"><label>Kind</label><select id="mem-cat">${MEM_CATS.map((c) => `<option ${k.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div class="field"><label>For</label><select id="mem-scope"><option value="">${esc(T('Every chat'))}</option>${[...new Set([k.project, state.current?.workspace].filter(Boolean))].map((w) => `<option value="${esc(w)}" ${sameFolder(k.project, w) ? 'selected' : ''} class="notranslate">${esc(T('Only {0}', wsName(w)))}</option>`).join('')}</select></div></div>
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
  const rows = list.map((k, i) => `<div class="model-row" data-i="${i}" style="${k.muted ? 'opacity:.55' : ''}"><div class="grow"><div class="mr-name notranslate" style="font-weight:500;white-space:normal">${esc(k.text)}</div>
      <div class="mr-info">${esc(k.category)} · saved by ${esc(k.source === 'auto' ? 'auto-memory' : k.source === 'agent' ? 'the agent' : 'you')}${k.muted ? ' · paused' : ''}${k.project ? ` · <span class="notranslate">${esc(T('only {0}', wsName(k.project)))}</span>` : ''}</div></div>
    <input type="checkbox" class="switch" data-k="on" ${k.muted ? '' : 'checked'} title="Use this memory">
    <button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>`).join('');
  openModal(`<h2>Memory</h2><p class="sub">Things Comedy Harness remembers about you across chats. They are added to every conversation and travel with your settings when you export.</p>
    <label class="mm-row" style="border:0;padding:0 0 12px"><span>Tidy by themselves once a day<small>A model merges memories that say the same thing and drops ones that are out of date. Tidy up shows what it would change first.</small></span><input type="checkbox" class="switch" id="mem-tidy" ${state.settings.memoryTidy ? 'checked' : ''}></label>
    <label class="mm-row" style="border:0;padding:0 0 12px"><span>${esc(T('Consolidate memories while idle (Auto-Dream)'))}<small>${esc(T('After 15 minutes with nothing running, at most every 6 hours: merges memories that say the same thing, keeps the newer of two that disagree and drops expired ones. No model call.'))}</small></span><input type="checkbox" class="switch" id="mem-dream" ${state.settings.memoryConsolidation ? 'checked' : ''}></label>
    <label class="mm-row" style="border:0;padding:0 0 12px"><span>Auto-memory<small>Saves lasting things you tell it about yourself: facts, preferences and standing rules (“always…”, “from now on…”). Questions, searches and one-off tasks are never saved and don’t cost an extra model call.</small></span><input type="checkbox" class="switch" id="mem-auto" ${state.settings.autoMemory ? 'checked' : ''}></label>
    ${rows || '<p class="empty-note">Nothing remembered yet. Add something, turn on auto-memory, or just tell the agent “remember that…”.</p>'}
    <input type="file" id="mem-file" accept=".json,.txt,.md,application/json,text/plain" hidden>
    <div class="modal-actions">${list.length ? '<button class="btn danger" data-x="clear">Forget everything</button>' : ''}${list.length >= 3 ? '<button class="btn" data-x="tidy">Tidy up…</button>' : ''}${list.length >= 2 ? `<button class="btn" data-x="dream">${esc(T('Consolidate now'))}</button>` : ''}<button class="btn" data-x="import" title="Add memories from a memory file. Nothing you have is removed.">${ic('upload')} Import</button>${list.length ? `<button class="btn" data-x="export" title="Save your memories to a file">${ic('download')} Export</button>` : ''}<span class="spacer"></span><button class="btn" data-x="close">Close</button><button class="btn primary" data-x="new">Add memory</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = closeModal;
    const exp = el.querySelector('[data-x=export]');
    if (exp) exp.onclick = () => exportMemories();
    const file = $('#mem-file', el);
    el.querySelector('[data-x=import]').onclick = () => file.click();
    file.onchange = async () => {
      if (!file.files.length) return;
      try {
        const r = await importMemories(await file.files[0].text());
        toast(r.added || r.updated ? `Imported memories: ${r.added} new, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped` : ''}` : 'No new memories in that file.');
      } catch (e) { toast(`Could not import: ${e.message}`, true); }
      openMemory();
    };
    el.querySelector('[data-x=new]').onclick = () => openMemory(-1);
    $('#mem-auto', el).onchange = (e) => putSettings({ autoMemory: e.target.checked });
    $('#mem-tidy', el).onchange = (e) => putSettings({ memoryTidy: e.target.checked });
    $('#mem-dream', el).onchange = (e) => putSettings({ memoryConsolidation: e.target.checked });
    const dream = el.querySelector('[data-x=dream]');
    if (dream) dream.onclick = async () => {
      dream.disabled = true;
      // First what it would change (nothing is written), then the same pass for real.
      const r = await api('/api/memories/consolidate', { method: 'POST', body: JSON.stringify({ dryRun: true }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) { toast(r.skipped === 'already_running' ? T('Consolidation is already running.') : r.error || T('It did not work.'), true); openMemory(); return; }
      if (!r.changed) { toast(T('Nothing to consolidate: no repeats, disagreements or expired memories.')); openMemory(); return; }
      const lines = [...(r.merges || []).map((g) => `${T('Merge')}: ${g.from.map((t) => `“${t}”`).join(' + ')} → “${g.text}”`),
        ...(r.contradictions || []).map((c) => `${T('Keep the newer')}: “${c.keptText}” · ${T('Delete')}: “${c.droppedText}”`),
        ...(r.pruned || []).map((d) => `${T('Delete')}: “${d.text}”${d.why ? ` (${d.why})` : ''}`)];
      if (await confirmDialog(T('Consolidate memories?'), lines.join('\n\n'), T('Apply'))) {
        const a = await api('/api/memories/consolidate', { method: 'POST', body: JSON.stringify({ apply: true }) }).catch((e) => ({ ok: false, error: e.message }));
        if (!a.ok) toast(a.error || T('It did not work.'), true);
        state.settings = await api('/api/settings');
      }
      openMemory();
    };
    const tidy = el.querySelector('[data-x=tidy]');
    if (tidy) tidy.onclick = async () => {
      tidy.disabled = true; tidy.textContent = T('Tidying…');
      const r = await api('/api/memories/tidy', { method: 'POST', body: JSON.stringify({ model: activeModel() ? `${activeModel().provider}:${activeModel().name}` : '' }) }).catch((e) => ({ ok: false, error: e.message }));
      if (!r.ok) { toast(r.error, true); openMemory(); return; }
      if (!r.merges.length && !r.drops.length) { toast(T('Nothing to tidy: no repeats or outdated memories found.')); openMemory(); return; }
      const body = [...r.merges.map((g) => `${T('Merge')}: ${g.from.map((t) => `“${t}”`).join(' + ')} → “${g.text}”`), ...r.drops.map((d) => `${T('Delete')}: “${d.text}”${d.why ? ` (${d.why})` : ''}`)].join('\n\n');
      if (await confirmDialog(T('Tidy memories?'), body, T('Apply'))) { await api('/api/memories/tidy', { method: 'POST', body: JSON.stringify({ apply: true, merges: r.merges, drops: r.drops }) }); state.settings = await api('/api/settings'); }
      openMemory();
    };
    const clear = el.querySelector('[data-x=clear]');
    if (clear) clear.onclick = async () => { if (await confirmDialog('Forget everything?', `All ${list.length} memories will be deleted. This can’t be undone.`, 'Forget everything')) await putSettings({ memories: [] }); openMemory(); };
    el.querySelectorAll('.model-row').forEach((row) => {
      const i = +row.dataset.i;
      row.querySelector('[data-k=on]').onchange = async (e) => { await putSettings({ memories: list.map((x, j) => (j === i ? { ...x, muted: !e.target.checked } : x)) }); openMemory(); };
      row.querySelector('[data-k=edit]').onclick = () => openMemory(i);
      row.querySelector('[data-k=del]').onclick = async () => { await putSettings({ memories: list.filter((_, j) => j !== i) }); openMemory(); };
    });
  });
  backdropCloses();
}

// ------------------------------------------------------------------ confidence estimate
// An estimate of how sure the model is, not a guarantee of correctness.
const HEDGES = /\b(i think|i believe|probably|possibly|might|maybe|perhaps|not sure|unsure|i'm not certain|i am not certain|as far as i know|may be|could be|it seems|i guess|approximately|roughly)\b/gi;
const NO_KNOWLEDGE = /\b(i don'?t know|i do not know|i don'?t have (?:any |access|information|real-?time)|i cannot (?:access|browse|verify)|i can'?t (?:access|browse|verify)|no information|unable to (?:find|verify|access)|knowledge cutoff|as of my last update)\b/i;
const confLabel = (p) => (p >= 85 ? 'High' : p >= 65 ? 'Medium' : p >= 40 ? 'Low' : 'Very low');
function scoreAnswer(s, text, lps) {
  const factors = [];
  const mean = lps.reduce((a, b) => a + b, 0) / lps.length;
  const geo = Math.exp(mean);
  const uncertain = lps.filter((v) => v < Math.log(0.5)).length / lps.length;
  let base = 100 * geo - 25 * uncertain;
  factors.push(`Model token certainty ${Math.round(geo * 100)}%`);
  if (uncertain > 0.15) factors.push(`${Math.round(uncertain * 100)}% of words were low-certainty`);
  const hedges = (text.match(HEDGES) || []).length;
  if (hedges) { base -= Math.min(15, 4 * hedges); factors.push(`Uses hedging language (${hedges}x)`); }
  if (NO_KNOWLEDGE.test(text)) { base -= 15; factors.push('The AI says it lacks information'); }
  // Grounding: do the named things in the answer appear in this turn's web search results?
  const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
  const searches = s.messages.slice(lastUser + 1).filter((m) => m.role === 'tool' && (m.toolName === 'web_search' || m.toolName === 'web_fetch'));
  const corpus = searches.filter((m) => m.ok !== false && !/^No results/.test(m.content || '')).map((m) => m.content).join(' ').toLowerCase();
  if (corpus) {
    const nouns = [...new Set((text.match(/\b[A-Z][a-zA-Z0-9]{3,}\b/g) || []).map((n) => n.toLowerCase()))];
    if (nouns.length) {
      const supported = nouns.filter((n) => corpus.includes(n)).length / nouns.length;
      if (supported >= 0.5) { base += 8; factors.push(`${Math.round(supported * 100)}% of named things appear in web sources`); }
      else if (supported < 0.2) { base -= 8; factors.push('Few claims match the web sources'); }
    } else { base += 3; factors.push('Web sources attached'); }
  } else if (searches.length) { base -= 12; factors.push('Web search was needed but returned nothing'); }
  else if ((text.match(/\b\d{2,}(?:[.,]\d+)?\b/g) || []).length >= 4) { base -= 6; factors.push('Specific numbers or dates without a source'); }
  const percent = Math.max(5, Math.min(97, Math.round(base)));
  return { percent, label: confLabel(percent), factors: factors.slice(0, 5) };
}
function confBadge(m) {
  const c = m.confidence;
  if (!c || state.settings.showConfidence === false) return '';
  const tone = c.percent >= 85 ? 'ok' : c.percent >= 65 ? 'mid' : 'low';
  return `<span class="conf ${tone}" title="${esc(`${c.factors.join('\n')}\n\nThis estimates how sure the model is, not whether it is right. The AI may make mistakes.`)}">Confidence ${c.percent}% · ${c.label}</span>`;
}

// ------------------------------------------------------------------ events
// The height is rounded up to whole screen pixels, so the buttons below the box stay on the pixel grid (crisp, centred icons).
function autosize() { const t = $('#input'); const dpr = window.devicePixelRatio || 1; t.style.height = 'auto'; t.style.height = `${Math.ceil(Math.min(t.scrollHeight, 240) * dpr - 0.01) / dpr}px`; renderInputMirror(); }
function closeSidebarMobile() { $('#sidebar').classList.remove('open'); }

function handleSessionListClick(e) {
  const item = e.target.closest('.session-item'); if (!item) return;
  const id = item.dataset.id; const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'delete') return deleteSession(id);
  if (act === 'rename') return renameSession(id);
  if (act === 'pin') return togglePin(id);
  if (act === 'export') return exportSessions([id], false);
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
    // Ctrl+Home / Ctrl+End jump through the chat, except while typing (there they move the caret).
    if (!e.ctrlKey || (e.key !== 'Home' && e.key !== 'End') || e.target.closest?.('input, textarea, [contenteditable]')) return;
    if (!$('#messages').childElementCount || $('#main').classList.contains('is-empty')) return;
    e.preventDefault(); jumpTo(e.key === 'Home' ? 'first' : 'latest');
  });
  $('#open-models').onclick = openModels;
  $('#open-skills').onclick = () => openSkills();
  $('#open-memory').onclick = () => openMemory();
  $('#open-automations').onclick = () => openAutomations();
  $('#add-project-btn').onclick = () => openProjectModal();
  $('#proj-filter-btn').onclick = async () => {
    const q = await promptDialog('Filter projects (leave empty to show all)', state.projectFilter);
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
  window.addEventListener('offline', () => setOffline(true));
  window.addEventListener('online', () => { checkNet(true); refreshUpdateButton(); });
  if ($('#pr-pill')) $('#pr-pill').onclick = () => {
    const s = state.current; const n = Number($('#pr-pill').dataset.number) || null;
    if (s && n) openGitHubModal(gitCtx(s), 'prs', n);
  };
  $('#mode-btn').onclick = (e) => openModeMenu(e.currentTarget);
  $('#perm-btn').onclick = (e) => openPermMenu(e.currentTarget);
  document.addEventListener('click', (e) => { if (e.target.closest?.('#s-keys')) openKeys(); });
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
      <div class="field" style="margin-top:12px"><label for="d-hotkey">${esc(T('Quick Entry shortcut (works in every app; empty turns it off)'))}</label><input type="text" id="d-hotkey" class="mono notranslate" value="${esc(d.hotkey)}" placeholder="Ctrl+Alt+Space" spellcheck="false"></div>
      <div class="field" style="margin-top:12px"><label for="d-feed">${esc(T('Update feed (an https address of a JSON file with version and url; empty: no checks)'))}</label><input type="text" id="d-feed" class="mono notranslate" value="${esc(d.updateFeed)}" placeholder="https://example.com/comedy-harness/latest.json" spellcheck="false"></div>
      <div class="modal-actions"><button class="btn" data-x="check">${esc(T('Check for updates'))}</button><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">Save</button></div>`, (el) => {
      el.querySelector('[data-x=no]').onclick = closeModal;
      const read = () => ({ tray: $('#d-tray', el).checked, closeToTray: $('#d-close', el).checked, openAtLogin: $('#d-login', el).checked, links: $('#d-links', el).checked, hotkey: $('#d-hotkey', el).value.trim(), updateFeed: $('#d-feed', el).value.trim() });
      el.querySelector('[data-x=yes]').onclick = async () => {
        const v = read();
        if (v.updateFeed && !/^https:\/\//i.test(v.updateFeed)) { toast(T('The update feed must be an https address.'), true); return; }
        await putSettings({ desktop: v });
        const warn = await window.comedyDesktop.applyDesktop().catch(() => '');
        closeModal(); toast(warn || T('Saved'), !!warn);
      };
      el.querySelector('[data-x=check]').onclick = async () => {
        await putSettings({ desktop: read() });
        const r = await window.comedyDesktop.checkUpdates().catch(() => null);
        if (!r?.ok) toast(r?.reason === 'no-feed' ? T('Set an update feed first.') : T('Could not check: {0}', r?.reason || ''), true);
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
    // Go, the .NET SDK and Java last: gopls, csharp-ls and jdtls run on them (and gofmt and dotnet format come with them).
    const GROUPS = [['server', 'Language servers'], ['formatter', 'Formatters'], ['other', 'CodeGraph and RTK'], ['toolchain', 'What they run on', 'Downloaded only for a language server above that needs it, when this PC has none.']];
    const stateText = (t) => {
      if (t.state === 'ready') return T('{0} ({1})', [t.program, t.version].filter(Boolean).join(' ') || T('found'), T(t.where));
      if (t.state === 'installing') return T('Installing');
      if (t.state === 'queued') return T('Waiting to install');
      if (t.state === 'needs') return T('Needs {0}', T(t.needs));
      if (t.state === 'comes-with') return T('Comes with {0}', T(t.comesWith));
      if (t.state === 'off') return T('off');
      if (t.state === 'not-needed') return T('Not needed');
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
    const installBtn = (s2) => `<button class="btn" data-x="install" ${s2.tools?.running || !missingCount(s2) ? 'disabled' : ''}>${esc(s2.tools?.running ? T('Installing') : T('Install missing ({0})', missingCount(s2)))}</button>`;
    openModal(`<h2 data-lsp="1">${esc(T('Code intelligence'))}</h2>
      <p class="sub">${esc(T('With language servers the AI can see a file’s errors, find where a name is defined and used, and preview a rename (the lsp tool).'))}</p>
      <div id="ci-tools">${list(st)}</div>
      ${st.node ? '' : `<p class="muted" style="font-size:12px">${esc(T('Language servers need Node.js on this PC (nodejs.org).'))}</p>`}
      <label class="check" style="margin-top:12px"><input type="checkbox" id="ci-auto" ${cfg.codeToolsAuto !== false ? 'checked' : ''}> <span><b>${esc(T('Install missing ones by themselves'))}</b> ${esc(T('A few seconds after the app starts, a program this PC is missing is downloaded into Comedy Harness’s data folder. One you installed yourself is used as it is. The Update button brings them all up to date.'))}</span></label>
      <label class="check"><input type="checkbox" id="ci-diag" ${cfg.editDiagnostics !== false ? 'checked' : ''}> <span><b>${esc(T('Check each changed file for errors'))}</b> ${esc(T('After the AI changes a file, the language server’s errors and warnings come back with the change, so it can fix them right away.'))}</span></label>
      <label class="check"><input type="checkbox" id="ci-fmt" ${cfg.autoFormat ? 'checked' : ''}> <span><b>${esc(T('Format changed files with the project’s formatter'))}</b> ${esc(T('When the project has a formatter’s config file, the project’s own copy of it runs, else yours, else Comedy Harness’s. A project can turn it on or off in .comedy/settings.local.json.'))}</span></label>
      ${ws ? `<div class="help" style="margin:2px 0 0 26px">${fmts ? `${esc(T('In this project:'))}<ul class="lsp-list" style="margin-top:2px">${fmts}</ul>` : esc(T('No formatter config in this project.'))}${typeof st.autoFormat === 'boolean' && st.autoFormat !== !!cfg.autoFormat ? ` ${esc(T(st.autoFormat ? 'This project turns formatting on.' : 'This project turns formatting off.'))}` : ''}</div>` : ''}
      <div class="field" style="margin-top:12px"><label for="ci-servers">${esc(T('More language servers (JSON)'))}</label><textarea id="ci-servers" class="mono notranslate" rows="4" spellcheck="false" placeholder='{ "zig": { "command": "zls", "extensions": [".zig"] } }'>${esc(custom)}</textarea>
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
        if (raw) { try { lspServers = JSON.parse(raw); if (!lspServers || typeof lspServers !== 'object' || Array.isArray(lspServers)) throw new Error(); } catch { toast(T('More language servers: that is not a JSON object.'), true); return; } }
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
    const show = async () => {
      const st = await api('/api/userbrowser/status').catch(() => ({}));
      const needsRepair = !!st.manifest && !st.setup;
      const line = st.connected ? T('Connected: {0}', st.browsers.map((b) => `${b.browser}${b.version ? ` ${b.version}` : ''}`).join(', ')) : st.setup ? T('Set up, but no browser is connected yet.') : needsRepair ? T('The setup is out of date. Set up again to repair it.') : T('Not set up.');
      openModal(`<h2>${esc(T('Your browser'))}</h2>
        <p class="sub">${esc(T('With the Comedy Harness Bridge extension the AI can use your own Chrome, Edge, Brave or Vivaldi, where you are signed in: read a tab, click, type, take a screenshot. You are asked before every action, and it never types passwords. You can pause it any time from the extension’s button.'))}</p>
        <p style="margin:8px 0"><span class="dot ${st.connected ? 'ok' : ''}"></span> ${esc(line)}</p>
        ${st.setup ? `<ol style="font-size:13px;line-height:1.7;margin:6px 0 0 18px;padding:0">
          <li>${esc(T('Open the browser’s extensions page (chrome://extensions, edge://extensions) and turn on Developer mode.'))}</li>
          <li>${esc(T('Click “Load unpacked” and choose this folder:'))} <code class="notranslate" style="word-break:break-all">${esc(st.extensionDir)}</code></li>
          <li>${esc(T('Restart the browser.'))}</li></ol>` : ''}
        ${st.node ? '' : `<p class="muted" style="font-size:12px">${esc(T('The bridge needs Node.js on this PC (nodejs.org) to run its small helper.'))}</p>`}
        <div class="modal-actions"><button class="btn" data-x="close">Close</button>${st.setup ? `<button class="btn" data-x="remove">${esc(T('Remove'))}</button><button class="btn" data-x="folder">${esc(T('Show folder'))}</button>` : ''}${st.node ? `<button class="btn primary" data-x="setup">${esc(st.setup ? T('Set up again') : T('Set up'))}</button>` : ''}</div>`, (el) => {
        el.querySelector('[data-x=close]').onclick = closeModal;
        const on = (k, fn) => { const b = el.querySelector(`[data-x=${k}]`); if (b) b.onclick = fn; };
        on('folder', () => api('/api/fs/reveal', { method: 'POST', body: JSON.stringify({ path: st.extensionDir }) }).catch(() => {}));
        on('setup', async () => {
          if (!st.setup && !(await confirmDialog(T('Set up the browser bridge?'), T('This copies the extension and a small helper into Comedy Harness’s data folder and registers the helper with the browsers on this PC that can use it (Chrome, Edge, Brave, Chromium, Vivaldi), in your own user settings; no admin.'), T('Set up')))) { show(); return; }
          const r = await api('/api/userbrowser/setup', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
          if (r.error) { toast(r.error, true); return; }
          state.settings.userBrowser = true;
          toast(T('Set up. Now load the extension in your browser.'));
          show();
        });
        on('remove', async () => {
          if (!(await confirmDialog(T('Remove the browser bridge?'), T('The AI can no longer use your browser. Remove the extension in the browser too.'), T('Remove')))) { show(); return; }
          await api('/api/userbrowser/remove', { method: 'POST', body: '{}' }).catch(() => {});
          state.settings.userBrowser = false;
          show();
        });
      });
    };
    show();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#toggle-archived')) return;
    state.showArchived = !state.showArchived; renderSidebar();
  });
  // A support bundle (server.js supportBundle): saved in the data folder and shown in Explorer; nothing is sent.
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('#s-support')) return;
    const r = await api('/api/support/bundle', { method: 'POST', body: '{}' }).catch((err) => ({ error: err.message }));
    if (r.error) { toast(r.error, true); return; }
    toast(T('Support bundle saved: {0}', r.file));
  });
  $('#toggle-panel').onclick = () => {
    $('#side-panel').classList.toggle('hidden');
    $('#toggle-panel').classList.toggle('on', !$('#side-panel').classList.contains('hidden'));
    if (!$('#side-panel').classList.contains('hidden')) renderAuxPane();
  };
  $('#close-panel').onclick = () => {
    $('#side-panel').classList.add('hidden');
    $('#toggle-panel').classList.remove('on');
  };
  $('#aux-tabs').onclick = async (e) => {
    const b = e.target.closest('[data-aux]'); if (!b) return;
    state.auxTab = b.dataset.aux;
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
    if (!menu.classList.contains('hidden')) { placeModelMenu(); loadModels().then(() => { if (!menu.classList.contains('hidden')) { renderModelMenu(); placeModelMenu(); } }); }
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
    if (!e.target.closest('.model-picker')) $('#model-menu').classList.add('hidden');
    if (!e.target.closest('#pop') && !e.target.closest('[data-pop]')) closePop();
  });
  // sidebar
  $('#pinned-list').onclick = handleSessionListClick;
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
    searchTimer = setTimeout(async () => { state.searchResults = q ? await api(`/api/search?q=${encodeURIComponent(q)}`) : null; renderSidebar(); }, 200);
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
    // ↑ in an empty box takes the last queued message back to change it (or to drop it: clear the box).
    if (!open && e.key === 'ArrowUp' && !input.value && state.current) {
      const q = state.queued?.get(state.current.id);
      if (q?.length) { e.preventDefault(); input.value = q.pop(); if (!q.length) state.queued.delete(state.current.id); updateComposer(); return; }
    }
    if (open && items.length && e.key === 'Tab') {
      e.preventDefault();
      if (items[i].dataset.mval || items[i].dataset.file) pickMention(items[i]); else { input.value = `${items[i].dataset.cmd} `; hideSlash(); }
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && ghost?.text && !input.value && state.current?.id === ghost.id) {
      e.preventDefault();
      const text = ghost.text; clearGhost();
      input.value = text; updateComposer(); keepDraft();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.isComposing && state.current && isRunning(state.current.id)) { e.preventDefault(); hideSlash(); send({ steer: true }); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (open && items.length) {
        if (items[i].dataset.mval || items[i].dataset.file) { pickMention(items[i]); return; }
        // While a reply is being written, picking a command only fills it in (so you can add to it), nothing is stopped.
        if (state.current && isRunning(state.current.id)) { input.value = `${items[i].dataset.cmd} `; hideSlash(); return; }
        if (input.value.trim() !== items[i].dataset.cmd) input.value = items[i].dataset.cmd;
        hideSlash();
      }
      send({ queue: true });
    }
  };
  $('#slash-menu').onclick = (e) => {
    const it = e.target.closest('.m-item'); if (!it) return;
    if (it.dataset.mval || it.dataset.file) { pickMention(it); return; }
    if (it.dataset.cmd && state.current && isRunning(state.current.id)) { input.value = `${it.dataset.cmd} `; hideSlash(); input.focus(); return; }
    if (it.dataset.cmd) { input.value = it.dataset.cmd; hideSlash(); send(); }
  };
  $('#send-btn').onclick = () => send();
  // The + button opens a small menu: "Add files or photos" (the file picker) and "Add folder".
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
        openImageViewer({ src: `data:${a.mime};base64,${a.data}`, name: a.name, mime: a.mime, editable: true, onSave: ({ data, mime }) => {
          Object.assign(a, { data, mime, edited: true }); delete a.sight; delete a.sightCompanion; delete a.sightSummary; // built-in vision looks again at the new picture
          renderAttachments(); keepDraft(); toast('Saved your marks on the picture');
        } });
      }
      return;
    }
    const id = e.target.closest('[data-remove]')?.dataset.remove; if (!id) return;
    const i = state.attachments.findIndex((a) => a.id === id);
    if (i >= 0) state.attachments.splice(i, 1); // in place: the chat's draft holds this same list
    renderAttachments(); keepDraft();
  };
  input.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  });

  // drag & drop anywhere
  let dragDepth = 0;
  const main = $('#main');
  main.addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; $('#drop-overlay').classList.remove('hidden'); } });
  main.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop-overlay').classList.add('hidden'); } });
  main.addEventListener('dragover', (e) => e.preventDefault());
  main.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('#drop-overlay').classList.add('hidden'); if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });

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
    if (copyCode) { navigator.clipboard.writeText(copyCode.closest('.code-wrap').querySelector('code').textContent); copyCode.textContent = 'Copied!'; setTimeout(() => { copyCode.textContent = 'Copy'; }, 1200); return; }
    const run = s && state.running.get(s.id);
    const approve = e.target.closest('[data-approve]');
    if (approve && run) { const tcId = approve.closest('[data-tc]').dataset.tc; run.pending.get(tcId)?.(approve.dataset.approve); return; }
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
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const id = e.target.closest('.msg').id.slice(2);
    const m = s.messages.find((x) => x.id === id);
    if (act === 'copy') { navigator.clipboard.writeText(m.content || ''); toast('Copied'); }
    if (act === 'fork' && m) { forkChat(s, m.id); return; }
    if (act === 'saveas') {
      openModal(`<h2>${esc(T('Save this reply as'))}</h2><div class="aux-actions" style="margin-top:10px"><button class="btn" data-k="docx">${esc(T('Word document'))}</button><button class="btn" data-k="pdf">PDF</button><button class="btn" data-k="md">Markdown</button></div><div class="modal-actions"><button class="btn" data-x="close">Cancel</button></div>`, (el) => {
        el.querySelector('[data-x=close]').onclick = closeModal;
        el.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => { closeModal(); saveReplyAs(m, b.dataset.k); });
      });
    }
    // Editing an old message: your unsent draft waits until the edit is sent or cancelled.
    if (act === 'edit') { keepDraft(); state.editing = m.id; input.value = m.content || ''; state.attachments = (m.attachments || []).map((a) => ({ ...a, id: uid() })); renderAttachments(); autosize(); input.focus(); updateComposer(); }
    if (act === 'regen') {
      const lastUser = s.messages.map((x) => x.role).lastIndexOf('user');
      // The answer being replaced may have changed files: they can go back first, so the new one starts clean.
      (lastUser >= 0 ? rewindChat(s, s.messages[lastUser].id, { offer: true }) : Promise.resolve()).finally(() => {
        keepBranch(s, lastUser + 1); // the old answer stays, as a branch
        s.messages.splice(lastUser + 1);
        renderMessages(); runTurn(s);
      });
    }
  };
  $('#messages').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('ask-input')) e.target.closest('[data-tc]').querySelector('[data-answer-input]').click();
  });

  // Dropdowns are customizable selects (style.css), so their open list lives in the page. As with the native
  // list, Escape or a click outside only closes the list, not the modal or whatever is under the pointer.
  const openSelect = () => { try { return document.querySelector('select:open'); } catch { return null; } };
  let eatClick = false;
  document.addEventListener('pointerdown', (e) => { eatClick = !!openSelect() && !e.target.closest?.('select'); }, true);
  document.addEventListener('click', (e) => { if (eatClick) { eatClick = false; e.preventDefault(); e.stopPropagation(); } }, true);

  // shortcuts: yours (Settings → General → Keyboard shortcuts), or the defaults
  document.addEventListener('keydown', (e) => {
    const action = keyAction(e);
    if (action && KEY_ACTIONS[action] && !(action === 'findInPage' && !window.comedyFind) && !(e.target.closest?.('#keys-modal'))) { e.preventDefault(); KEY_ACTIONS[action].run(); return; }
    if (e.key === 'Escape') {
      if (openSelect()) return;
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

init().catch((e) => { document.body.innerHTML = `<pre style="padding:20px">Comedy Harness failed to start:\n${esc(e.stack || e.message)}\n\nIs the server running? Start it with “Comedy Harness.cmd”.</pre>`; });
