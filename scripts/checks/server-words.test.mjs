// What the server answers when something doesn't work is read by a person too: it comes up in the corner of the window. 92 of
// those sentences were English in every language, and some were written for programs ("url must be an http(s) address").
// So: an answer that begins with a capital is for a person, and scripts/i18n has it; one for programs begins small ("bad id").
// Run: node --test scripts/checks/server-words.test.mjs. Not packaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { jsStrings } from '../i18n/terminal.mjs';
import { readTexts } from '../i18n/style.mjs';
import { languages } from '../i18n/build.mjs';
import { t, tr, usePack } from '../../public/i18n.js';
import { foundText } from '../../public/envpane.js';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const strings = (c) => JSON.parse(read(`public/i18n/${c}.json`)).strings;
const texts = [...readTexts('en').values()]; const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = texts.filter((s) => /\{\d/.test(s) && /\p{L}{3}/u.test(s.replace(/\{[^}]*\}/g, ''))).map((s) => new RegExp(`^${s.split(/\{\d+(?::t)?\}/).map(esc).join('.+')}$`, 's'));
const known = (s) => texts.includes(s) || patterns.some((p) => p.test(s.replace(/\{\}/g, 'X1')));

test('every answer of the server that a person reads is in the list of texts, in every language', () => {
  const missing = []; let seen = 0;
  for (const f of ['server.js', ...fs.readdirSync(new URL('../../lib/routes/', import.meta.url)).filter((x) => x.endsWith('.js')).map((x) => `lib/routes/${x}`)]) for (const s of jsStrings(read(f))) {
    if (!/send\(res, [45]\d\d, \{[^}]*error: (?:[^'"`]*(?:\|\||\?|:) )?$/.test(s.before)) continue;
    const text = s.text.replace(/\\(['"`])/g, '$1'); if (!/^[“"]?\p{Lu}.* /u.test(text)) continue; seen++;
    if (!known(text)) missing.push(`${f}:${s.line}: ${text}`);
  }
  assert.ok(seen > 25, `${seen} answers looked at`);
  assert.deepEqual(missing, [], 'add them to scripts/i18n/en.txt and the nine other files; one that only a program reads begins with a small letter');
});

test('what the test of an environment found is said in the app\'s words and language, with the names in it', () => {
  const found = [['Folder does not exist: C:\\gone', 'C:\\gone'], ['Host folder does not exist: /srv/x', '/srv/x'], ['Not a folder: C:\\a.txt', 'C:\\a.txt'], ['Ready (shop @ 1a2b3c)', 'shop @ 1a2b3c'], ['Folder ready: C:\\shop', 'C:\\shop'], ['SSH exited with code 255', '255'], ['WSL exited with code 1', '1'],
    ['Connected (Linux 6.1 · /home/ada)', 'Linux 6.1 · /home/ada'], ['WSL distribution "Ubuntu" is not installed.', 'Ubuntu'], ['WSL ready (Linux 6.1)', 'Linux 6.1'], ['Container ready (docker · /srv)', 'docker · /srv'], ['docker ready (node:22; container not started yet)', 'node:22'], ['Container "web" is not running and no image is configured.', 'web'],
    ['No folder path configured.', ''], ['Worktree environments require a Git repository.', ''], ['Git repository has no commits yet.', ''], ['Invalid SSH host or path.', ''], ['No WSL distribution selected.', ''], ['No container name or image configured.', '']];
  // Every message lib/environments.js has is one of these.
  const said = [...read('lib/environments.js').matchAll(/message: (?:[\w.]+(?:\([^)]*\))? \|\| )?(['`])((?:(?!\1)[^\\]|\\.)*)\1/g)].map((m) => m[2].replace(/\$\{[^}]*(?:\{[^}]*\}[^}]*)*\}/g, 'x')).filter((s) => !/^Unknown environment type/.test(s));
  assert.ok(said.length > 15); const words = (code, s) => { usePack(code, code === 'en' ? undefined : strings(code)); return foundText(s, t); };
  try {
    for (const s of said) assert.notEqual(words('de', s), s, `“${s}” has no German`);
    for (const code of ['en', ...languages()]) for (const [s, name] of found) { const out = words(code, s); assert.ok(out.includes(name) && (out !== s || (code === 'en' && /^(?:Ready|Connected) /.test(s))), `${code}: ${s} -> ${out}`); assert.doesNotMatch(out, /\{\d\}/, out); }
    assert.equal(words('de', 'ssh: connect to host box port 22: Connection refused'), 'ssh: connect to host box port 22: Connection refused', 'what ssh itself says stays');
  } finally { usePack('en'); }
});

// 2026-12-25: the errors a function throws reach a person the same way (a toast, a card), and 60 more of them were English: undoing one part,
// starting a dev server or a terminal, signing in to a provider ("PKCE OAuth config requires authorizationEndpoint…").
test('what a function throws when a person\'s click doesn\'t work is in the list of texts too', () => {
  const FILES = ['lib/extroutes.js', 'lib/phone.js', 'lib/ideconnect.js', 'lib/openide.js', 'lib/previewmcp.js', 'lib/sidecars.js', 'lib/provideroauth.js', 'lib/providercalls.js', 'lib/updateall.js', 'lib/plugins.js', 'lib/serverstart.js', 'lib/setup/apps.js', 'lib/setup/index.js', 'lib/bgagents.js', 'lib/prwatch.js'];
  // What only a program can get wrong: a field that is missing in a request, a step taken out of order.
  const PROGRAMS = /^(?:OAuth (?:config must|token endpoint|state belongs)|Device-code OAuth|Provider "|Internal PKCE|Workspace folder does not exist)/;
  const missing = []; let seen = 0;
  for (const f of FILES) for (const s of jsStrings(read(f))) {
    if (!/(?:send\(res, [45]\d\d, \{[^}]*error: |\berror: |new Error\()(?:[^'"`]*(?:\|\||\?|:) )?$/.test(s.before)) continue;
    const text = s.text.replace(/\\(['"`])/g, '$1'); if (!/^[“"]?\p{Lu}.* /u.test(text) || PROGRAMS.test(text)) continue; seen++;
    if (!known(text)) missing.push(`${f}:${s.line}: ${text}`);
  }
  assert.ok(seen > 60, `${seen} errors looked at`); assert.deepEqual(missing, [], 'add them to scripts/i18n/en.txt and the nine other files');
});

test('an error inside a sentence is said whole in every language, with the names in it', () => {
  const said = [['Dev server: This folder has no dev server “web”. It has: api.', 'api'], ['Dev server: Port 3000 is already used by the dev server “web” (srv-a1). Stop that one first.', '3000'], ['Browser: The browser stopped before it was ready (1). It said: no space left', 'no space left'],
    ['The manifest of the sidecar “db” has a mistake: The manifest has no “command”.', 'db'], ['“Token URL” needs an address that begins with https:// (http:// only for one on this PC).', 'https://'], ['Signing in to OpenRouter didn’t work: access_denied', 'access_denied'],
    ['The sign-in to OpenRouter has expired. Sign in again: Settings → Models & Keys → Sign In to a Provider, or /login openrouter in the terminal.', '/login openrouter'], ['There is no earlier version of src/app.js to go back to.', 'src/app.js']];
  try {
    for (const code of languages()) for (const [text, name] of said) {
      usePack(code, strings(code)); const out = tr(text); assert.notEqual(out, text, `${code}: ${text}`); assert.ok(out.includes(name), `${code}: ${out}`);
      assert.doesNotMatch(out, /\b(?:Dev server|It has|Stop that|It said|has a mistake|needs an address|didn’t work|Sign in again|Models & Keys|earlier version)\b|\{\d\}/, `${code}: ${out}`);
    }
  } finally { usePack('en'); }
});
