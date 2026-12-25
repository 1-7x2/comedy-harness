// The guide on the web (docs/guide, made by scripts/guide): the same in all ten languages, up to date with its words and
// pictures, and the app's links go to pages that are there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { GUIDE, SECTIONS, pageOf, sizeOf } from '../guide/build.mjs';
import { textsOf } from '../guide/texts.mjs';
import { LANGS } from '../../public/i18n.js';
import { guideUrl } from '../../public/guidelink.js';
import { pageFiles } from '../../lib/setup/page.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..'); const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); const codes = LANGS.map((l) => l.code); const pictures = SECTIONS.flatMap(([, names]) => names);
const marks = (s) => [...s.matchAll(/\[\[.+?\]\]|\(\(.+?\)\)|`[^`]+`/g)].map((m) => m[0]).sort();

test('every language says the same, with the same buttons, keys and commands in it', () => {
  const en = textsOf('en'); assert.ok(Object.keys(en).length > 70);
  for (const c of codes) {
    const t = textsOf(c); assert.deepEqual(Object.keys(t), Object.keys(en), `${c}: the same texts in the same order`);
    for (const [k, v] of Object.entries(t)) { assert.ok(v.trim() && v === v.trim(), `${c} ${k}`); assert.deepEqual(marks(v), marks(en[k]), `${c} ${k}: the same names, keys and commands`); assert.doesNotMatch(v.replace(/`[^`]+`/g, ''), /\.\.\.|\w'\w/, `${c} ${k}: … and ’`); if (c !== 'en' && k.startsWith('demo.') === false && !['language'].includes(k)) assert.notEqual(v, en[k], `${c} ${k} is translated`); }
  }
});
test('the pages are the ones the words and pictures make (node scripts/guide/build.mjs), and every picture is there', () => {
  for (const c of codes) {
    for (const n of pictures) { const f = path.join(GUIDE, c, `${n}.webp`); assert.ok(fs.existsSync(f), `docs/guide/${c}/${n}.webp is missing: node scripts/guide/shots.mjs ${c}`); const [w, h] = sizeOf(f); assert.ok(w > 150 && w <= 1280 && h > 50 && h <= 800, `${c} ${n}: ${w} × ${h}`); assert.ok(fs.statSync(f).size < 150_000, `${c} ${n} is small enough for a phone`); }
    assert.deepEqual(fs.readdirSync(path.join(GUIDE, c)).sort(), ['index.html', ...pictures.map((n) => `${n}.webp`)].sort(), `${c}: nothing left over`);
    const html = read(`docs/guide/${c}/index.html`); assert.equal(html, pageOf(c), `docs/guide/${c}/index.html: run node scripts/guide/build.mjs`);
    for (const m of html.matchAll(/(?:src|href)="((?!https?:|#)[^"]+)"/g)) { const f = path.join(GUIDE, c, m[1].endsWith('/') ? `${m[1]}index.html` : m[1]); assert.ok(fs.existsSync(f), `${c}: ${m[1]}`); }
    for (const m of html.matchAll(/<img (?!src="\.\.)[^>]*>/g)) assert.match(m[0], /width="\d+" height="\d+" alt="[^"]{4,}"/, c);
  }
});
test('the address of the repository’s pages leads to the reader’s language', () => {
  const script = /<script>([\s\S]+?)<\/script>/.exec(read('index.html'))[1];
  const go = (languages, picked = '') => { let to = ''; vm.runInNewContext(script, { localStorage: { getItem: () => picked }, navigator: { languages }, location: { hash: '#toggle', replace: (x) => { to = x; } } }); return to; };
  assert.equal(go(['de-AT', 'en']), 'docs/guide/de/#toggle'); assert.equal(go(['zh-TW']), 'docs/guide/zh-CN/#toggle'); assert.equal(go(['nl', 'pt-BR']), 'docs/guide/pt/#toggle'); assert.equal(go(['nl']), 'docs/guide/en/#toggle'); assert.equal(go(['de'], 'ja'), 'docs/guide/ja/#toggle', 'the one picked before');
  const have = /have = (\[[^\]]+\])/.exec(script)[1]; assert.deepEqual(JSON.parse(have.replace(/'/g, '"')).sort(), [...codes].sort());
});
test('the app links to it where it is easy to see, and says that it needs the internet', () => {
  for (const c of codes) { const p = guideUrl(c).replace('https://1-7x2.github.io/comedy-harness/', ''); assert.ok(p.startsWith('docs/guide/') && fs.existsSync(path.join(ROOT, p, 'index.html')), p); }
  assert.match(read('public/index.html'), /id="open-environments"[^\n]*\n\s*<button id="open-guide"/); assert.match(read('public/app.js'), /\$\('#open-guide'\)\.onclick = [^\n]*guideUrl\(uiLang\(\)\)/);
  assert.match(read('public/setup.js'), /id="web-guide"[^\n]*guideUrl\(lang\(\)\)/); assert.ok(pageFiles(path.join(ROOT, 'public')).includes('guidelink.js'), 'the setup window gets the file'); assert.match(read('public/offline.js'), /id: 'guide'/);
  for (const s of ['package', 'package:mac', 'package:linux']) assert.match(JSON.parse(read('package.json')).scripts[s], /--ignore=\S*docs\S*index\[\.\]html/, `${s}: the web's start page is not part of the app`);
});
test('no picture is taken with something of the PC on it', () => {
  const s = read('scripts/guide/shots.mjs'); assert.match(s, /await take\(page, t\); await hide\(page, dir\);/); assert.match(s, /os\.hostname\(\), os\.userInfo\(\)\.username/);
});
