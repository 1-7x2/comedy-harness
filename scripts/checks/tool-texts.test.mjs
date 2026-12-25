// The Tools window (public/toolsview.js) says what each built-in tool does in one sentence, for the person who reads it
// (public/toolabout.js). It used to show the words the AI reads: "every tool you have, and loading one" stood under "Every tool
// you have…", small letters beside big ones, "you" was the AI, and all of it was English in every language.
// Run: node --test scripts/checks/tool-texts.test.mjs. Not packaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { appToolDefs, builtInTools } from '../docs/tools.mjs';
import { SKILL_ABOUT, skillAbout, TOOL_ABOUT } from '../../public/toolabout.js';
import { TOOL_HINTS } from '../../public/findtool.js';
import { listAsked } from '../../public/toollist.js';
import { searchTools, toolSources, toolsHtml } from '../../public/toolsview.js';
import { readTexts } from '../i18n/style.mjs';
import { languages } from '../i18n/build.mjs';
import { many, t, tl, tr, usePack } from '../../public/i18n.js';
import { approvalDecision, needsApproval, PRESETS } from '../../public/approval.js';
import { realCall } from '../../public/toolchoice.js';
import { fileToolDoing, onFile, toolDoing, wantsTo } from '../../public/toolwords.js';
import { NOTE_WORKING } from '../../public/notes.js';
import { STUDIO_WORKING } from '../../public/studio.js';
import { VIDEO_TOOLS } from '../../public/plugins/videotools.js';

const defs = await appToolDefs(); const tools = await builtInTools(); const english = new Set(readTexts('en').values());
const items = Object.entries(defs).map(([name, d]) => ({ name, description: d.description, hint: TOOL_HINTS[name] || '', loaded: name === 'read_file' }));
const strings = (c) => JSON.parse(fs.readFileSync(new URL(`../../public/i18n/${c}.json`, import.meta.url), 'utf8')).strings;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const draw = (sources, query = '') => toolsHtml(sources, { esc, T: t, Tl: tl, many, moreList: (l) => l.join(''), open: new Set(['built-in', 'mcp:notes', 'rea:']), query });
// The rows of a drawn window: { name, says, own: in the app's words }.
const rows = (html) => [...html.matchAll(/<div class="tv-row[^"]*"><code[^>]*>([^<]+)<\/code>[\s\S]*?<p( class="notranslate")?[^>]*>([^<]*)<\/p><\/div>/g)].map((m) => ({ name: m[1], own: !m[2], says: m[3] }));

test('every built-in tool has its sentence, and no sentence is left for a tool that is gone', () => {
  assert.deepEqual(tools.filter((n) => !TOOL_ABOUT[n]), [], 'add a line to public/toolabout.js, and its text to scripts/i18n');
  assert.deepEqual(Object.keys(TOOL_ABOUT).filter((n) => !defs[n]), []);
});

test('the sentences are written one way: a capital first, no full stop, to the person and not to the AI', () => {
  for (const [name, s] of Object.entries(TOOL_ABOUT)) {
    assert.match(s, /^\p{Lu}/u, `${name}: a capital first`); assert.doesNotMatch(s, /[.;]$/, `${name}: no full stop`);
    assert.doesNotMatch(s, /\bthe user\b|\bthis computer\b|_/i, `${name}: "${s}"`); assert.ok(s.length <= 90, `${name}: ${s.length} letters, one line is enough`);
    assert.ok(english.has(s), `${name}: “${s}” is not in scripts/i18n/en.txt`);
  }
  assert.equal(new Set(Object.values(TOOL_ABOUT)).size, Object.keys(TOOL_ABOUT).length, 'two tools say the same');
});

test('the window shows them in the app\'s language, and what another program says as that program wrote it', () => {
  const extra = [{ name: 'mcp_notes_find', description: 'find a note by its words', hint: '', loaded: false, source: { kind: 'mcp', name: 'notes' } }];
  for (const code of ['en', ...languages()]) {
    usePack(code, code === 'en' ? undefined : strings(code));
    try {
      const html = draw(toolSources({ items: [...items, ...extra] })); const drawn = rows(html);
      assert.ok(drawn.length > 100, `${code}: ${drawn.length} rows`);
      for (const { name, says, own } of drawn) { if (TOOL_ABOUT[name]) assert.deepEqual([says, own], [esc(t(TOOL_ABOUT[name])), true], `${code} ${name}`); assert.doesNotMatch(says, /^[a-z]+ (?!install)/, `${code} ${name}: “${says}” begins small`); }
      if (code !== 'en') assert.ok(Object.values(TOOL_ABOUT).filter((s) => t(s) === s).length < 4, `${code}: sentences left in English`);
      assert.match(html, />Find a note by its words</, `${code}: only its first letter is made big`);
    } finally { usePack('en'); }
  }
});

test('the search looks through the words on screen, the tool\'s name and what the AI reads', () => {
  const sources = toolSources({ items }); const names = (q, T) => searchTools(sources, q, T).flatMap((s) => s.parts.flatMap((p) => p.tools.map((x) => x.name)));
  assert.ok(names('list dir').includes('list_dir')); assert.ok(names('what is in a folder').includes('list_dir')); assert.deepEqual(names('zzz nothing'), []);
  usePack('de', strings('de')); try { assert.ok(names(t(TOOL_ABOUT.read_file).split(' ')[0].toLowerCase(), t).includes('read_file'), 'in German too'); } finally { usePack('en'); }
});

// ---- "The agent wants to …", on the card that asks for your OK
const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
const listed = (name) => [...new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)`).exec(app)[1].matchAll(/'([a-z_0-9]+)'/g)].map((m) => m[1]);
const chat = (preset, more = {}) => ({ preset, externalFiles: 'ask', grants: [], inside: () => true, inAdded: () => false, isMcp: () => false, reaRisky: () => false, reaOutside: () => false, siteOf: () => '', ...more });

// 62 of the 100 tools that can ask said "use create_image" there, a name that tells a person nothing about what they allow.
test('every tool that can ask says in plain words what it wants to do, in every language', () => {
  const inThePage = listed('CLIENT_TOOLS').filter((n) => !listed('RUNS_HERE').includes(n)); // (these never ask)
  const calls = [{}, { action: 'create' }, { action: 'delete' }, { discard: true }]; const known = (n) => !!defs[n]; const said = new Set();
  for (const name of tools.filter((n) => !inThePage.includes(n) && !VIDEO_TOOLS.includes(n))) for (const args of calls) {
    const call = realCall(name, args, known) || { name, args }; if (call.error || !PRESETS.some((p) => needsApproval(call, chat(p)))) continue;
    const words = wantsTo(call.name, call.args); assert.doesNotMatch(words, /_|^use [a-z]+$/, `${name}: add its words to WANTS or BY_ACTION in public/toolwords.js`); said.add(words);
  }
  const source = fs.readFileSync(new URL('../../public/toolwords.js', import.meta.url), 'utf8'); // (the words of actions too)
  for (const m of source.slice(source.indexOf('const WANTS'), source.indexOf('const MCP_WANTS')).matchAll(/: '([^']+)'/g)) said.add(m[1]);
  assert.ok(said.size > 90, `${said.size} sentences`);
  usePack('ru', strings('ru')); try { for (const s of said) assert.ok(!/[A-Za-z]{3,} [a-z]{2,}/.test(t('The agent wants to {0}', s)), `“${s}” is not in scripts/i18n: ${t('The agent wants to {0}', s)}`); } finally { usePack('en'); } // (nothing in English letters is left of it)
  for (const [name, args, want] of [['github_prs', { action: 'merge' }, 'merge a pull request'], ['github_prs', { action: 'list' }, 'look at pull requests'], ['manage_environment', { action: 'delete' }, 'delete an environment'], ['monitor', { command: 'npm test' }, 'run a command'], ['manage_mcp', { action: 'remove', name: 'notes' }, 'remove the MCP server “notes”'],
    ['github_prs', { action: 'constructor' }, 'look at pull requests'], ['http_request', { url: 'https://api.shop.test/x' }, 'send a request to api.shop.test'], ['http_request', {}, 'send a request to a website']]) assert.equal(wantsTo(name, args), want, `${name} ${JSON.stringify(args)}`);
});

// "The agent wants to write a file outside the working folder" was half English in the other languages, and the name of an MCP
// server (a project's file can bring one) was put into the card as it came, so it could draw a card of its own.
test('the card says it in one language, and what others named is only text in it', () => {
  assert.match(app, /\$\{esc\(T\('The agent wants to \{0\}', wants\)\)\}/);
  try {
    for (const code of languages()) {
      usePack(code, strings(code)); const inner = strings(code)['write a file'];
      const all = t('The agent wants to {0}', 'write a file outside the working folder'); assert.ok(all.includes(inner), `${code}: ${all}`); assert.doesNotMatch(all, /outside|working folder|write a/, `${code}: ${all}`);
      const mcp = t('The agent wants to {0}', wantsTo('mcp_notes_find', {}, { tool: 'find', label: 'My Notes' })); assert.ok(mcp.includes('My Notes') && mcp.includes('find') && !/MCP server “/.test(mcp.replace(/server MCP “/, '')), `${code}: ${mcp}`);
    }
  } finally { usePack('en'); }
});

test('putting a chess board in the chat asks no more than rolling dice', () => {
  for (const p of PRESETS) assert.equal(approvalDecision({ name: 'start_chess', args: { level: 5 } }, chat(p)), approvalDecision({ name: 'roll_dice', args: {} }, chat(p)), p);
  assert.equal(approvalDecision({ name: 'start_chess', args: {} }, chat('reads')), 'run');
});

// ---- What the AI is doing right now: the line under a running answer, "Working · editing shop.js"
// liveStatus of public/app.js, with what it needs around it: [what, detail] of a call that is running.
const liveLine = (() => {
  const src = app.replace(/\r\n/g, '\n'); const from = src.indexOf('function liveStatus('); const now = { tool: null };
  const around = { state: { running: { get: () => ({ active: 1, pending: new Set(), tool: now.tool }) } }, T: t, MCP_INFO: new Map(), FILE_TOOL_NAMES: Object.keys(defs).filter((n) => fileToolDoing(n, {})), fileToolDoing, toolDoing, onFile, listAsked,
    changesProjectMemory: (a) => !!a.text, baseName: (p) => String(p || '').split(/[\\/]/).pop(), named: (text, name, none) => (name ? t(text, name) : none), FIND_IMAGES_TOOL: 'find_images', isCiWait: () => false, sleepBar: { label: () => '', checks: () => '' }, videoArgPreview: () => 'clip.mp4' };
  const live = new Function(...Object.keys(around), `${src.slice(from, src.indexOf('\nfunction renderLiveHint', from))}; return liveStatus;`)(...Object.values(around));
  return (name, args) => { now.tool = { name, args }; return live({ id: 1 }, { id: 1 }); };
})();
const CALLS = [{}, { path: 'a.js', to: 'b.js', source: 'a.png', symbol: 'xx', query: 'xx', pattern: 'xx', name: 'xx', title: 'xx', url: 'https://a.b/c', command: 'xx', action: 'click', task_id: 'xx', at: 4, region: 'xx', image: 2, calls: [1, 2], deck: { title: 'xx' }, document: { title: 'xx' }, workbook: { title: 'xx' }, text: 'xx' },
  ...['screenshot', 'wait', 'evaluate', 'start', 'kill', 'status', 'send_input'].map((action) => ({ action, task_id: 'xx', calls: [1] }))];

// 54 of the 118 tools only showed their name in the code there ("Working create_image"), and half of the others were English.
test('every tool says what it is doing while it runs, in plain words and in every language', () => {
  const said = new Map(); const add = (n, pair) => said.set(pair.join('|'), [n, ...pair]);
  for (const name of [...tools, 'find_images', 'todo_write', 'submit_plan']) for (const args of CALLS) add(name, liveLine(name, args));
  for (const list of [NOTE_WORKING, STUDIO_WORKING]) for (const [k, pair] of Object.entries(list)) add(k, pair);
  for (const [n, what, more] of said.values()) { assert.doesNotMatch(`${what} ${more}`, /_/, `${n}: add its words to DOING in public/toolwords.js (or liveStatus in public/app.js)`); assert.equal(more, more.trim(), `${n}: “${more}” ends in nothing`); }
  assert.ok(said.size > 130, `${said.size} lines`); const same = /\b(?:JavaScript|Git|MCP|PDF|REA|Obsidian|winget|update\.bat|worktree|xx|[ab]\.\w+|clip\.mp4|3D)\b/g;
  for (const code of languages()) {
    usePack(code, strings(code));
    try {
      for (const [n, ...pair] of said.values()) for (const x of pair) {
        if (!/[a-z]{3}/i.test(x.replace(same, ''))) continue; const own = tr(x);
        if (/^(?:ja|ko|ru|zh)/.test(code)) assert.doesNotMatch(own.replace(same, ''), /[A-Za-z]{3}/, `${code} ${n}: “${x}” → “${own}”: not in scripts/i18n`); else if (!/^(?:Terminal|Browsing|in your browser)$/.test(x)) assert.notEqual(own, x, `${code} ${n}: “${x}” is not in scripts/i18n`);
        assert.doesNotMatch(own, /(?:を|[가-힣]를|[가-힣]을)$/, `${code} ${n}: “${own}” waits for a verb that never comes: “作成中 画像”`);
      }
    } finally { usePack('en'); }
  }
  // The list of helpers says it with the same words (T() only knows a text that has no name in it).
  assert.match(app, /return \['run', st \? `\$\{trUi\(st\[0\]\)\} \$\{trUi\(st\[1\] \|\| ''\)\}`/);
});

// The lists of skills showed the first words of each SKILL.md, which the AI reads: "Use when the user …", in English everywhere.
test('every skill that comes with the app has its sentence, in every language', () => {
  const skills = fs.readdirSync(new URL('../../skills/', import.meta.url), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  assert.deepEqual(skills.filter((n) => !SKILL_ABOUT[n]), [], 'add a line to SKILL_ABOUT in public/toolabout.js, and its text to scripts/i18n'); assert.deepEqual(Object.keys(SKILL_ABOUT).filter((n) => !skills.includes(n)), []);
  for (const [name, s] of Object.entries(SKILL_ABOUT)) { assert.ok(english.has(s), `${name}: “${s}” is not in scripts/i18n/en.txt`); assert.match(s, /^\p{Lu}.*[^.;]$/u, name); assert.ok(s.length <= 90, `${name}: ${s.length} letters`); }
  for (const code of languages()) { usePack(code, strings(code)); try { for (const [name, s] of Object.entries(SKILL_ABOUT)) assert.notEqual(skillAbout({ name, source: 'builtin', description: 'Use when' }, t), s, `${code} ${name}`); } finally { usePack('en'); } }
  // A skill of your own, or one you wrote a description for, says its own words.
  assert.equal(skillAbout({ name: 'verify', source: 'user', description: 'My way' }, t), 'My way'); assert.equal(skillAbout({ name: 'verify', source: 'builtin', described: true, description: 'My way' }, t), 'My way');
});
