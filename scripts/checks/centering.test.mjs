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

// (In a real browser: number-shapes.test.mjs.)
test('a number in a round shape needs no list: its shape has the right number of pixels, and center.js finds it', () => {
  const css = read('public/style.css'); const at125 = (v) => pixels(css.replaceAll('var(--dp, 1px)', 'var(--dp)').replaceAll('var(--dp2, 2px)', 'var(--dp2)'), v.replaceAll('var(--dp, 1px)', 'var(--dp)').replaceAll('var(--dp2, 2px)', 'var(--dp2)'));
  assert.ok(!/^const OPTICAL = '([^']+)';/m.exec(read('public/app.js'))[1].split(', ').includes('.count')); assert.ok(!/centerInk\('[^']*\.(?:dot|step-n)/.test(read('public/setup.js')));
  assert.match(read('public/center.js'), /for \(const e of r\.querySelectorAll\(controls\)\) els\.add\(e\); numbersIn\(r, controls, els\);/);
  for (const [sel, size, prop] of [['.count', 10.5, 'height'], ['.gh-step-num', 11, 'height'], ['.gu-no', 12.5, 'height'], ['.ask-card.many .ask-tab .ask-n', 10.5, 'height']]) {
    const rule = [...css.matchAll(new RegExp(`\\n${sel.replace(/[.]/g, '\\.')} \\{([^}]+)\\}`, 'g'))].map((m) => m[1]).findLast((r) => r.includes(`${prop}:`)); const h = at125(new RegExp(`[\\s;]${prop}:\\s*([^;]+);`).exec(rule)[1]);
    assert.equal(h % 1, 0, `${sel}: ${h} is a whole number`); assert.equal(h % 2, ROWS[size] % 2, `${sel}: ${h} pixels high for ${ROWS[size]} pixel digits`); }
});

test('an icon in a line of text is a whole number of pixels high and level with the capitals, and so are the marks beside an answer', () => {
  const css = read('public/style.css'); const rule = (start) => { const at = css.indexOf(`\n${start}`); assert.ok(at >= 0, start); return css.slice(at, css.indexOf('}', at)); }; const level = 'round(calc(.35em - var(--odd-17) / 2), var(--dp, 1px))';
  for (const sel of ['.ic.inl {', '.md-box {']) { const r = rule(sel); assert.ok(r.includes('width: var(--odd-17); height: var(--odd-17);') && r.includes(`vertical-align: ${level};`), sel); }
  // The middle of the capitals over the baseline, in rows of a screen at 125%, and the middle of the icon: the same, for each size with an odd number of rows.
  for (const [size, rows] of Object.entries(ROWS)) if (rows % 2 && size >= 12 && size <= 15) assert.equal(8.5 + Math.round(0.35 * size * 1.25 - 8.5), rows / 2, `${size}px`);
  assert.match(rule('.approval .a-why {'), /align-items: baseline; [^}]*font-size: 12\.5px;/); assert.match(rule('.approval .a-why .ic {'), /top: round\(calc\(var\(--odd-15\) \/ 2 - \.35em\), var\(--dp, 1px\)\);/); assert.equal(7.5 - Math.round(7.5 - 0.35 * 12.5 * 1.25), ROWS[12.5] / 2, 'why the permission card asks');
  assert.match(rule('.ask-card .ask-opt {'), /align-items: baseline;/); const mark = rule('.ask-card .ask-mark {'); assert.match(mark, /--m: round\(13px, var\(--dp2, 2px\)\);/); assert.match(mark, /position: relative; top: round\(calc\(var\(--m\) \/ 2 - \.35em\), var\(--dp, 1px\)\); width: var\(--m\); height: var\(--m\); font-size: 13\.5px;/);
  assert.match(rule('.ask-card .ask-label {'), /font-size: 13\.5px;/); assert.equal(8 - Math.round(8 - 0.35 * 13.5 * 1.25), ROWS[13.5] / 2); assert.match(rule('.ask-card .ask-mark .ic {'), /position: absolute;/, 'a tick that takes room would move the mark');
});

test('a finished step of the setup and the uninstaller has the check mark of their last page', () => {
  const rule = (sel) => SETUP.slice(SETUP.indexOf(`\n${sel} {`), SETUP.indexOf('}', SETUP.indexOf(`\n${sel} {`))); const big = rule('.done-mark'), small = rule('.rail-step.past .dot');
  for (const look of ['rgba(60, 207, 130, .14)', 'rgba(60, 207, 130, .6)', 'color: var(--ok)']) { assert.ok(big.includes(look), look); assert.ok(small.includes(look), look); }
  assert.match(rule('.done-mark svg'), /stroke-width: 2\.2;/); const tick = rule('.rail-step.past .dot svg'); assert.match(tick, /stroke-width: 2\.2;/); assert.equal(pixels(SETUP, /height: ([^;]+);/.exec(tick)[1]), 18);
});

test('behind the setup guide the whole window is blurred, as behind every dialog, and the window\'s buttons stay on top', () => {
  const css = read('public/style.css'); const rule = (id) => new RegExp(`\\n#${id} \\{([^}]+)\\}`).exec(css)[1]; const layer = (id) => Number(/z-index: (\d+)/.exec(rule(id))[1]);
  for (const id of ['modal-backdrop', 'setup-overlay']) { assert.match(rule(id), /position: fixed; inset: 0;/, id); assert.match(rule(id), /background: rgba\(8, 6, 4, \.5\); backdrop-filter: blur\(3px\);/, id); }
  assert.ok(layer('win-ctl') > layer('setup-overlay'));
});

test('the update windows place their text by its letters, not by its line', () => {
  assert.match(WINDOW_CS, /static int\[\] Edges\(string text, Font f, int w, int h, TextFormatFlags how\)/); assert.equal(WINDOW_CS.match(/TextRenderer\.DrawText\(g, (?:head|line), (?:big|small), Middle\(/g)?.length, 3, 'every line of text');
  const ps = renderUpdateWindowPs1({ info: updateWindowInfo({ version: '1.0.0' }), statusFile: 'C:\\x.status', iconDir: 'C:\\x' }); assert.match(ps, /DrawText\(g, Text, Font, Splash\.Middle\(Text, Font, ClientRectangle, How\)/); assert.match(ps, /b\.Size = Splash\.Even\(/);
  assert.match(UPDATE, /button b \{[^}]*text-box: trim-both cap alphabetic;/); assert.match(UPDATE, /\.head, \.line \{[^}]*text-box: trim-both cap alphabetic;/);
});
