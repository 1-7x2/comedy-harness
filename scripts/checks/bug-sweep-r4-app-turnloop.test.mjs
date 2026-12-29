// Bug sweep Round 4 (Group 1): public/turnloop.js and public/app.js regression checks.
// Run: node --test scripts/checks/bug-sweep-r4-app-turnloop.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findLinks, runTurnLoop } from '../../public/turnloop.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8').replace(/\r\n/g, '\n');

// Extract a top-level function block from public/app.js by exact declaration header so tests run the real code.
function extractFn(src, header) {
  const start = src.indexOf(header);
  assert.ok(start >= 0, `Could not find ${header} in public/app.js`);
  let i = src.indexOf('{', start);
  let depth = 0;
  let quote = null;
  let esc = false;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`Unclosed function for ${header}`);
}

const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

test('turnloop findLinks checks hostname for localhost, not the URL path', () => {
  assert.deepEqual(findLinks('ignore https://evil/localhost and http://intranet/localhost/x'), []);
  const ok = findLinks('open http://localhost:3000/app and https://example.com/a');
  assert.deepEqual(ok.map((x) => x.href), ['http://localhost:3000/app', 'https://example.com/a']);
});

test('turnloop modelStep resets netCut and netBase on overflow and broken-call retries', async () => {
  const compactedReq = [{ role: 'user', content: 'compacted-request' }];
  const initialReq = [{ role: 'user', content: 'initial-request' }];
  let compacted = false;
  let calls = 0;
  const compactReqs = [];
  const host = {
    aborted: () => false,
    ctx: () => ({ mode: 'chat', helper: false, automation: false, folder: false, canTools: false, tools: [], weak: false, light: false, quiet: false, final: false, asked: 'hi' }),
    stepStart: async () => true,
    takeSteer: () => [],
    hasSteer: () => false,
    deliverSteer: () => {},
    tools: () => ({ tools: [], later: [] }),
    stepNotes: async () => {},
    request: async () => (compacted ? compactedReq : initialReq),
    compact: async ({ req, force }) => {
      compactReqs.push(req);
      if (!force) return false;
      if (!compacted) { compacted = true; return true; }
      return false;
    },
    newReply: () => ({ id: 'r1', role: 'assistant', content: '', reasoning: '', toolCalls: [] }),
    replayId: () => '',
    stream: async (reply) => {
      calls++;
      if (calls === 1) {
        // Partial stream interrupted by a transient network drop -> sets netCut = 12, netBase = initialReq
        reply.content += 'Hello world!';
        throw new TypeError('Failed to fetch');
      }
      if (calls === 2) {
        // Resumed request overflows context -> triggers compaction + fresh retry
        throw new Error('This model maximum context length is exceeded');
      }
      // Fresh compacted reply that starts with a repeated phrase across index 12 (e.g. a table/markdown repeat)
      reply.content = 'Hello world!Hello world! done';
    },
    isLocal: () => false,
    notice: () => {},
    waitNet: async () => {},
    pause: async () => {},
    busyBudget: () => 1000,
    modelKey: () => 'openai:test',
    nextModel: async () => null,
    replyEnded: () => {},
    dropReply: () => {},
    leave: () => {},
    repair: () => {},
    activate: () => {},
    fixNames: (x) => x,
    evidence: () => '',
    redo: () => {},
    recallLatest: () => null,
    webOn: () => false,
    localNote: () => '',
    searched: () => false,
    lookup: async () => false,
    commitReply: () => {},
    statusOnly: () => {},
    nudge: () => {},
    appendNote: () => {},
    log: () => [],
    workspace: () => '',
    shipInfo: async () => null,
    workCheck: async () => null,
    pageAddress: () => '',
    openTodos: () => [],
    readFile: async () => '',
    review: async () => null,
    preview: () => '',
    runHooks: async () => null,
    finishJob: () => {},
    answered: () => false,
    parallelSafe: () => false,
    formTeam: () => {},
    readOnly: () => true,
    runTool: async () => ({ ok: true, output: '' }),
    toolResult: () => {},
    afterGroup: () => {},
    react: () => false,
    say: (s) => s,
    stepLimit: () => {},
  };
  let committed = null;
  host.commitReply = (r) => { committed = r; };
  await runTurnLoop(host, { maxSteps: 2, helper: false, mode: 'chat', quiet: false, asked: 'hi', askedPlain: 'hi' });
  assert.equal(committed?.content, 'Hello world!Hello world! done', 'stale netCut must not slice/joinResumed a fresh reply after overflow retry');
});

test('app.js renderMessages and messageInner escape message role, id, and image attachment data', () => {
  const renderMessagesCode = extractFn(appSrc, 'function renderMessages()');
  const messageInnerCode = extractFn(appSrc, 'function messageInner(s, m)');

  // Run renderMessages with XSS payloads in m.id and m.role, and messageInner with XSS in a.data
  const box = { innerHTML: '', scrollTop: 0 };
  const main = { classList: { toggle() {} } };
  const starters = { innerHTML: '' };
  const xssUserMsg = {
    id: 'u1',
    role: 'user',
    content: 'hi',
    ts: Date.now(),
    attachments: [{ kind: 'image', name: 'pic.png', mime: 'image/png', data: 'AAAA"><svg onload=alert(3)>' }],
  };
  const xssRoleIdMsg = {
    id: '1"><img src=x onerror=alert(1)>',
    role: 'user" onmouseover="alert(2)',
    content: 'hi',
    ts: Date.now(),
  };
  const session = { id: 's1', messages: [xssRoleIdMsg] };
  const runRender = new Function('deps', `
    const { $, $$, state, esc, learnFromChat, emptyState, startersHtml, updateComposer, messageInner, placeCaret, paintLinks, paintPaths, paintCarousels, wakeChess, follow, cameIn, isRunning, pinTo, openAtEnd, toBottom, renderRail, updateJumpButtons, refreshChatFind } = deps;
    ${renderMessagesCode}
    renderMessages();
  `);
  const runInner = new Function('deps', 's', 'm', `
    const { esc, T, ic, lineOf, lineBlock, state, chessCardHtml, timeLocale, ownActs, branchNav, userTextHtml, STUDIO_WORKING, NOTE_WORKING, studioCard, md, shellCardHtml, numberImages, fmtClock, mediaLen, soundInfo, textInfo, numberedFrames, many, quoteLabel, ownText } = deps;
    ${messageInnerCode}
    return messageInner(s, m);
  `);
  const innerHtml = runInner({
    esc: escHtml, T: (x, a) => String(x).replace('{0}', a ?? ''), ic: () => '', lineOf: () => null, lineBlock: () => '',
    state: { running: new Map() }, chessCardHtml: () => '', timeLocale: () => 'en-US', ownActs: () => '', branchNav: () => '',
    userTextHtml: escHtml, STUDIO_WORKING: {}, NOTE_WORKING: {}, studioCard: () => '', md: escHtml, shellCardHtml: () => '',
    numberImages: () => new Map(), fmtClock: () => '', mediaLen: () => 0, soundInfo: () => '', textInfo: () => '',
    numberedFrames: () => [], many: () => '', quoteLabel: () => '', ownText: (m) => m.content,
  }, { id: 's1', messages: [xssUserMsg] }, xssUserMsg);
  assert.doesNotMatch(innerHtml, /<svg\s+onload=/i, 'a.data must be HTML-escaped inside img src');
  assert.ok(innerHtml.includes('&quot;&gt;&lt;svg onload=alert(3)&gt;'), 'escaped payload should stay inside src attribute');

  runRender({
    $: (sel) => (sel === '#messages' ? box : sel === '#main' ? main : starters),
    $$: () => [],
    state: { current: session },
    esc: escHtml,
    learnFromChat: () => {},
    emptyState: () => '',
    startersHtml: () => '',
    updateComposer: () => {},
    messageInner: () => '<span>ok</span>',
    placeCaret: () => {},
    paintLinks: () => {},
    paintPaths: () => {},
    paintCarousels: () => {},
    wakeChess: () => {},
    follow: { chat: null, on: true, pin: null },
    cameIn: () => false,
    isRunning: () => false,
    pinTo: () => false,
    openAtEnd: () => {},
    toBottom: () => {},
    renderRail: () => {},
    updateJumpButtons: () => {},
    refreshChatFind: () => {},
  });
  assert.doesNotMatch(box.innerHTML, /<img\s+src=x\s+onerror=/i, 'm.id must be HTML-escaped in renderMessages');
  assert.doesNotMatch(box.innerHTML, /onmouseover="alert/i, 'm.role must be HTML-escaped in renderMessages');
});

test('app.js pauseFor rejects immediately on aborted signal and cleans up abort listener', async () => {
  const line = appSrc.match(/(?:const|function)\s+pauseFor\b[\s\S]*?(?=\nconst nextFallback\b)/)?.[0];
  assert.ok(line, 'pauseFor definition found');
  const pauseFor = new Function(`${line}; return pauseFor;`)();

  const ac1 = new AbortController();
  ac1.abort();
  await assert.rejects(() => pauseFor({ ac: ac1 }, 5000), { name: 'AbortError' });

  let removed = 0;
  let added = 0;
  const fakeSignal = {
    aborted: false,
    addEventListener() { added++; },
    removeEventListener() { removed++; },
  };
  await pauseFor({ ac: { signal: fakeSignal } }, 5);
  assert.equal(added, 1);
  assert.equal(removed, 1, 'abort listener must be removed once timer completes');
});

test('app.js deleteWithUndo guards missing items without throwing', async () => {
  const code = extractFn(appSrc, 'async function deleteWithUndo(key, i, name, page, draw)');
  let putCalls = 0;
  const deleteWithUndo = new Function('deps', `
    const { state, api, putSettings, undoToast, T, modalShows } = deps;
    ${code}
    return deleteWithUndo;
  `)({
    state: { settings: { skills: [] } },
    api: async () => ({}),
    putSettings: async () => { putCalls++; },
    undoToast: () => {},
    T: (x) => x,
    modalShows: () => false,
  });
  await deleteWithUndo('skills', 3, 'x', 'skills', () => {});
  await deleteWithUndo('missingKey', 0, 'x', 'skills', () => {});
  assert.equal(putCalls, 0);
});

test('app.js renderAuxPaneInner clears stale body.onclick when switching tabs and guards browser race', () => {
  const start = appSrc.indexOf('async function renderAuxPaneInner()');
  const end = appSrc.indexOf('function renderAll()', start);
  const code = appSrc.slice(start, end);
  // 1) body.onclick cleared before tab dispatch
  const beforeTodo = code.slice(0, code.indexOf("if (state.auxTab === 'todo')"));
  assert.match(beforeTodo, /body\.onclick\s*=\s*null/, 'body.onclick must be cleared before rendering any aux tab');
  // 2) subagents open guards missing b?.sessionId
  assert.match(code, /act === 'open'[\s\S]{0,120}if \(!b\?\.sessionId\) return;/, 'subagents open must guard missing sessionId');
  // 3) browser fallback runBrowser checks state.current === s before overwriting browserState
  const runBr = code.slice(code.indexOf('const runBrowser ='));
  assert.match(runBr, /if \(state\.current !== s \|\| state\.auxTab !== 'browser'\) return;/, 'runBrowser must ignore stale chat responses');
});

test('app.js openSetupGuide encodes page parameter in iframe src', () => {
  const code = extractFn(appSrc, 'function openSetupGuide(page = \'\')');
  assert.match(code, /encodeURIComponent\(page\)/, 'openSetupGuide must encodeURIComponent(page)');
});

test('app.js /think normalizes case/auto and persists via touch()', () => {
  const idx = appSrc.indexOf("case '/think':");
  assert.ok(idx > 0);
  const block = appSrc.slice(idx, appSrc.indexOf("case '/rename':", idx));
  assert.match(block, /toLowerCase\(\)/, '/think must accept uppercase input like /think HIGH');
  assert.match(block, /=== 'auto'/, '/think must map auto to on');
  assert.match(block, /touch\(s,\s*false,\s*true\)/, '/think must persist thinking effort to the session');
});

test('app.js pickMention terminal checks chat switch via addText', () => {
  const code = extractFn(appSrc, 'async function pickMention(el)');
  const idx = code.indexOf("if (mtype === 'terminal')");
  const end = code.indexOf("if (mtype === 'chat')", idx);
  const block = code.slice(idx, end);
  assert.ok(block.includes('addText(') || block.includes('if (state.current !== s) return;'), 'terminal mention must not attach into a different chat after switching');
});

test('app.js openWorkspacePicker #ws-new, applyCheckout, and settings reset handle errors safely', () => {
  const wsStart = appSrc.indexOf('async function openWorkspacePicker(startPath)');
  const wsCode = appSrc.slice(wsStart, appSrc.indexOf('function closePop()', wsStart));
  const wsNew = wsCode.slice(wsCode.indexOf("$('#ws-new', el).onclick"));
  assert.match(wsNew, /try\s*\{[\s\S]*\/api\/fs\/mkdir[\s\S]*\}\s*catch/, 'ws-new mkdir must catch errors');
  assert.match(wsNew, /replace\(\/\[\\\\\/\]\+\$\/, ''\)/, 'ws-new must strip trailing slash before appending child name');

  const coStart = appSrc.indexOf('async function applyCheckout(s, key)');
  const coCode = appSrc.slice(coStart, appSrc.indexOf('const { openTools', coStart));
  assert.match(coCode, /try\s*\{[\s\S]*\/api\/workspace\/checkout[\s\S]*\}\s*catch/, 'applyCheckout must catch checkout errors');

  const resetIdx = appSrc.indexOf("const reset = el.querySelector('[data-x=reset]');");
  const resetBlock = appSrc.slice(resetIdx, appSrc.indexOf("\n    if (tab === 'models') {", resetIdx));
  assert.match(resetBlock, /try\s*\{[\s\S]*\/api\/settings\/defaults[\s\S]*\}\s*catch/, 'settings reset must catch API errors');
});

test('app.js background helper uses isolated AbortController so rewinding it does not abort parent turn', () => {
  const code = extractFn(appSrc, 'async function runSubagent(s, tc, run, asst)');
  const bgBlock = code.slice(code.indexOf('if (tc.args?.background && !tc.bgStarted)'), code.indexOf('let def = null;'));
  assert.match(bgBlock, /new AbortController\(\)/, 'background helper must have its own AbortController');
  assert.doesNotMatch(bgBlock, /stop:\s*\(\)\s*=>\s*\{\s*back = true;\s*run\.ac\.abort\(\)/, 'rewinding a background helper must not abort the parent turn');
});

test('app.js #messages click and #attach-menu keydown guard null targets and empty/single item menus', () => {
  const msgClickStart = appSrc.indexOf("$('#messages').onclick = async (e) => {");
  const msgClickEnd = appSrc.indexOf("$('#messages').addEventListener('keydown'", msgClickStart);
  const msgClick = appSrc.slice(msgClickStart, msgClickEnd);
  assert.match(msgClick, /if \(planOk && s\)/, 'planOk must guard null session');
  assert.match(msgClick, /if \(bn && s\)/, 'branch switch must guard null session');
  assert.match(msgClick, /if \(traceDo && s\)/, 'traceDo must guard null session');
  assert.match(msgClick, /if \(!m\) return;/, 'message action handler must guard missing message before reading m.role');

  const attachKdStart = appSrc.indexOf('attachMenu.onkeydown = (e) => {');
  const attachKd = appSrc.slice(attachKdStart, attachKdStart + 450);
  assert.match(attachKd, /if \(!items\.length\) return;/, 'attachMenu keydown must guard empty menu');
  assert.match(attachKd, /i < 0/, 'attachMenu keydown must handle unfocused (-1) ArrowUp safely');
});

test('app.js renderMessages suppresses .msg rise animation on already-rendered messages when redrawing the same chat', () => {
  const code = extractFn(appSrc, 'function renderMessages()');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  assert.match(cssSrc, /\.msg\.no-rise\s*\{[^}]*animation:\s*none/, 'style.css must disable rise animation on .msg.no-rise');

  let boxHtml = '';
  const box = {
    scrollTop: 0,
    get innerHTML() { return boxHtml; },
    set innerHTML(v) { boxHtml = String(v); },
  };
  const starters = { innerHTML: '' };
  const main = { classList: { toggle() {} } };
  const $ = (sel) => (sel === '#messages' ? box : sel === '#starters' ? starters : sel === '#main' ? main : null);
  const $$ = (sel, root) => {
    if (sel !== '.msg' || root !== box) return [];
    const out = [];
    for (const m of boxHtml.matchAll(/<div class="([^"]*)" id="([^"]*)">/g)) out.push({ className: m[1], id: m[2] });
    return out;
  };
  const state = { current: { id: 'c1', messages: [{ id: 'u1', role: 'user', content: 'hi' }] } };
  const follow = { chat: null, pin: 'm-u1', on: false };
  const renderMessages = new Function(
    '$', '$$', 'state', 'follow', 'esc', 'learnFromChat', 'emptyState', 'startersHtml', 'updateComposer',
    'messageInner', 'placeCaret', 'paintLinks', 'paintPaths', 'paintCarousels', 'wakeChess',
    'cameIn', 'isRunning', 'pinTo', 'openAtEnd', 'toBottom', 'renderRail', 'updateJumpButtons', 'refreshChatFind',
    `${code}\nreturn renderMessages;`,
  )(
    $, $$, state, follow, escHtml, () => {}, () => '', () => '', () => {},
    () => '<div class="bubble">hi</div>', () => {}, () => {}, () => {}, () => {}, () => {},
    () => false, () => false, () => true, () => {}, () => {}, () => {}, () => {}, () => {},
  );

  // First render of chat c1: u1 is brand new, so it plays its entrance animation once.
  renderMessages();
  assert.match(boxHtml, /<div class="msg user" id="m-u1">/, 'brand-new message should animate in once');

  // Same-chat redraw (e.g., runTurn finally or sending a follow-up): u1 is already on screen and must NOT replay rise (+6px jump / opacity flash), while new a1 animates in.
  state.current.messages.push({ id: 'a1', role: 'assistant', content: 'hello' });
  renderMessages();
  assert.match(boxHtml, /<div class="msg user no-rise" id="m-u1">/, 'already-visible user message must not replay rise on same-chat redraw');
  assert.match(boxHtml, /<div class="msg assistant" id="m-a1">/, 'newly added message should animate in once');

  // Second same-chat redraw (e.g., turn completion): both u1 and a1 are already visible and must stay still.
  renderMessages();
  assert.match(boxHtml, /<div class="msg user no-rise" id="m-u1">/, 'u1 must stay settled across repeated redraws');
  assert.match(boxHtml, /<div class="msg assistant no-rise" id="m-a1">/, 'a1 must stay settled once already visible');

  // Switching to a different chat resets settled tracking even if a message shares an id.
  state.current = { id: 'c2', messages: [{ id: 'u1', role: 'user', content: 'other chat' }] };
  renderMessages();
  assert.match(boxHtml, /<div class="msg user" id="m-u1">/, 'messages in a newly opened chat should not inherit previous chat settled ids');
});
