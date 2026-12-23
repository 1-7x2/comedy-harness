// Text and icons sit in the exact middle of their boxes (public/style.css, "Exact centring on the screen-pixel grid"), also
// outside the app: the setup with its guide and the uninstaller, Comedy Agent's app and the update windows. The measuring is
// done by scripts/pixel-audit (it needs Electron); this looks at what breaks it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageFiles } from '../../lib/setup/page.js';
import { WINDOW_CS } from '../../lib/smallwindow.js';
import { renderUpdateWindowPs1, updateWindowInfo } from '../../lib/updatewindow.js';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SETUP = read('public/setup.css'); const AGENT = read('scripts/comedy-agent/ui/style.css'); const UPDATE = read('electron/update.html');
// How many rows of screen pixels a capital letter is high at 125%, by font size (Segoe UI; scripts/pixel-audit/font-rows.cjs).
const ROWS = { 9.5: 9, 10: 9, 10.5: 9, 11: 10, 11.5: 10, 12: 11, 12.5: 11, 13: 11, 13.5: 12, 14: 13, 14.5: 13, 15: 13, 16: 14, 17: 15 };
const DP = 0.8; // one screen pixel at 125%
// A length of these styles in screen pixels: "calc(round(34.4px - var(--dp), var(--dp2)) + var(--dp))" -> 43.
function pixels(css, value) {
  let v = value; for (let i = 0; i < 3; i++) v = v.replace(/var\((--(?:odd|gap)-[\w-]+)\)/g, (all, name) => new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1] || all);
  const n = (s) => Number(s.replace(/var\(--dp2\)/g, String(DP * 2)).replace(/var\(--dp\)/g, String(DP)).replace(/px/g, ''));
  const odd = /^calc\(round\(([\d.]+)px - var\(--dp\), var\(--dp2\)\) \+ var\(--dp\)\)$/.exec(v.trim()); const even = /^round\(([\d.]+)px, (var\(--dp2?\))\)$/.exec(v.trim());
  const round = (x, to) => Math.round(x / to) * to;
  return Math.round((odd ? round(Number(odd[1]) - DP, DP * 2) + DP : even ? round(Number(even[1]), n(even[2])) : n(v)) / DP * 1000) / 1000;
}

test('the setup, the guide and Comedy Agent\'s app use the app\'s own centering, and can load it', async () => {
  for (const f of ['public/app.js', 'public/setup.js', 'scripts/comedy-agent/ui/client.js']) {
    const js = read(f); assert.match(js, /import \{ screenPixels, centerInk \} from '\/center\.js';/, f); assert.match(js, /^\s*screenPixels\(\);/m, f); assert.match(js, /^\s*centerInk\(/m, f);
  }
  assert.ok(pageFiles(fileURLToPath(new URL('../../public', import.meta.url))).includes('center.js'), 'the setup window serves it');
  const { createAppServer } = await import('../comedy-agent/app.mjs'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-center-'));
  const { server } = createAppServer({ configPath: path.join(dir, 'config.json'), repoDir: dir, env: {}, fetchImpl: async () => { throw new Error('offline'); } }); await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const at = `http://127.0.0.1:${server.address().port}`; const r = await fetch(`${at}/center.js`); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); assert.equal(await r.text(), fs.readFileSync(new URL('../../public/center.js', import.meta.url), 'utf8'));
    assert.equal((await fetch(`${at}/app.js`)).status, 404, 'and nothing else of the app');
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  assert.match(read('scripts/comedy-agent/ui/index.html'), /<script type="module" src="\/client\.js">/);
  assert.match(read('public/center.js'), /export function screenPixels[\s\S]+export function centerInk/);
});

test('a size is written as its exact target: one halfway between two would round either way', () => {
  for (const [name, css] of [['setup.css', SETUP], ['Comedy Agent\'s style.css', AGENT], ['update.html', UPDATE]]) {
    let seen = 0;
    for (const m of css.matchAll(/round\(([\d.]+)px( - var\(--dp\))?, var\((--dp2?)\)\)/g)) { const steps = (Number(m[1]) - (m[2] ? DP : 0)) / (m[3] === '--dp2' ? DP * 2 : DP); const off = Math.abs(steps - Math.floor(steps) - 0.5); seen++; assert.ok(off > 0.04 || (m[3] === '--dp' && !m[2]), `${name}: ${m[0]} is ${steps} steps`); }
    assert.ok(seen > 0, `${name} is on the grid`);
  }
});

test('a box is an odd number of pixels high for letters that are one, an even number for even', () => {
  const heightOf = (css, sel) => { const at = css.indexOf(`\n${sel} {`); assert.ok(at >= 0, sel); const rule = css.slice(at, css.indexOf('}', at)); const h = /[\s;{]height:\s*([^;]+);/.exec(rule); assert.ok(h, `${sel} has a height`); return pixels(css, h[1]); };
  for (const [name, css, list] of [
    ['setup.css', SETUP, [['.btn', 14], ['.btn.small', 12.5], ['.tabs button', 14], ['.os button', 12.5], ['.cmd .copy', 12], ['.tag', 11], ['.vaults .v-b', 12], ['.pic .tb', 11.5], ['.rail-step .dot', 11], ['.steps > li > .step-n', 12]]],
    ['Comedy Agent', AGENT, [['.btn', 13], ['.btn.sm', 12], ['.btn.xs', 11], ['.seg', 12.5], ['.toggle-btn', 12.5], ['.badge', 11], ['.pill-count', 11], ['.nav-btn', 14]]],
  ]) for (const [sel, size] of list) { const h = heightOf(css, sel); assert.equal(h % 1, 0, `${name} ${sel}: ${h} is a whole number`); assert.equal(h % 2, ROWS[size] % 2, `${name} ${sel}: ${h} pixels high for ${ROWS[size]} pixel letters`); }
  // One line of text has the font's own line; the tall one of the paragraphs would push it up or down.
  for (const [css, sels] of [[SETUP, ['.btn', '.tabs button', '.os button', '.copy', '.tag', '.status']], [AGENT, ['.btn', '.seg', '.toggle-btn', '.badge', '.nav-btn']]]) { const rule = /([^{}\/]+)\{ --lh: normal; \}/.exec(css)?.[1].split(',').map((x) => x.trim()); for (const s of sels) assert.ok(rule?.includes(s), `${s} is one line`); }
});

test('a key cap centers its letters on the face, above the darker lip at its bottom', () => {
  const css = read('public/style.css'); const rule = /\n#keys-modal \.key-cap kbd \{([^}]+)\}/.exec(css)?.[1]; assert.ok(rule, 'the caps of Keyboard Shortcuts');
  assert.match(rule, /--lip: var\(--dp2, 2px\);/); assert.match(rule, /box-shadow: inset 0 calc\(-1 \* var\(--lip\)\) 0 /, 'the lip');
  assert.match(rule, /padding: 0 [\d.]+px var\(--lip\);/, 'no letters on the lip'); assert.match(rule, /margin-top: var\(--lip\);/, 'the face, not the whole cap, is level with the row');
  const odd = (h) => pixels('', h.replace(/var\(--dp, 1px\)/g, 'var(--dp)').replace(/var\(--dp2, 2px\)/g, 'var(--dp2)'));
  const face = odd(/height: (calc\(.+?\)) \+ var\(--lip\)\);/.exec(rule)[1] + ')'); const row = odd(/\n#keys-modal \.key-cap \{[^}]*?height: ([^;]+);/.exec(css)[1]);
  assert.deepEqual([face, row], [25, 35]); assert.equal(face % 2, ROWS[12] % 2); assert.equal(row % 2, face % 2);
  // The measuring looks at the face too: it left shadows out and called a cap with low letters exact.
  assert.match(read('scripts/pixel-audit/eaudit.cjs'), /if \(r\.lip\) for \(const m of \[r\.text, r\.icon, r\.orig\]\)/);
});

test('the update windows place their text by its letters, not by its line', () => {
  assert.match(WINDOW_CS, /static int\[\] Edges\(string text, Font f, int w, int h, TextFormatFlags how\)/); assert.equal(WINDOW_CS.match(/TextRenderer\.DrawText\(g, (?:head|line), (?:big|small), Middle\(/g)?.length, 3, 'every line of text');
  const ps = renderUpdateWindowPs1({ info: updateWindowInfo({ version: '1.0.0' }), statusFile: 'C:\\x.status', iconDir: 'C:\\x' }); assert.match(ps, /DrawText\(g, Text, Font, Splash\.Middle\(Text, Font, ClientRectangle, How\)/); assert.match(ps, /b\.Size = Splash\.Even\(/);
  assert.match(UPDATE, /button b \{[^}]*text-box: trim-both cap alphabetic;/); assert.match(UPDATE, /\.head, \.line \{[^}]*text-box: trim-both cap alphabetic;/);
});
