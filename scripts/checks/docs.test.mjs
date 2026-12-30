// The README and docs/ in the app's ten languages stay in step: the same pages, the same language links, the same
// fixed anchors (<a id="…">, never translated), every link going somewhere real, and no code dropped or changed in a
// translation (inline code, commands and code blocks are never translated).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS } from '../../public/i18n.js';
import { builtInTools, READMES, BADGE } from '../docs/tools.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// The order of the language links at the top of every page, as in the app's own list.
const ORDER = ['zh-CN', 'en', 'fr', 'de', 'id', 'ja', 'ko', 'pt', 'ru', 'es'];
const TRANSLATED = ORDER.filter((c) => c !== 'en');
const readme = (c) => (c === 'en' ? 'README.md' : `README.${c}.md`);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const pages = fs.readdirSync(path.join(ROOT, 'docs', 'en')).filter((f) => f.endsWith('.md')).sort();
const allFiles = ORDER.flatMap((c) => [readme(c), ...pages.map((p) => `docs/${c}/${p}`)]);

const ids = (text) => [...text.matchAll(/<a id="([^"]+)"><\/a>/g)].map((m) => m[1]);
const slug = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const anchorsOf = (text) => new Set([...ids(text), ...[...text.matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1]))]);
const fences = (text) => [...text.matchAll(/^```[^\n]*\n[\s\S]*?^```$/gm)].map((m) => m[0]);
const spans = (text) => [...text.replace(/^```[^\n]*\n[\s\S]*?^```$/gm, '').matchAll(/(`+)([^`][\s\S]*?)\1(?!`)/g)].map((m) => m[2]).sort();
const links = (text) => [
  ...[...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]),
  ...[...text.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1]),
].filter((l) => !/^(https?:|mailto:)/.test(l));

test('the docs come in exactly the app\'s ten languages', () => {
  assert.deepEqual([...ORDER].sort(), LANGS.map((l) => l.code).sort());
  for (const c of ORDER) {
    assert.ok(fs.existsSync(path.join(ROOT, readme(c))), `${readme(c)} is missing`);
    const have = fs.readdirSync(path.join(ROOT, 'docs', c)).filter((f) => f.endsWith('.md')).sort();
    assert.deepEqual(have, pages, `docs/${c}/ has the same pages as docs/en/`);
  }
});

test('every page links to its own page in all ten languages, in the same order', () => {
  for (const c of ORDER) {
    const want = ORDER.map((o) => readme(o));
    const got = links(read(readme(c))).filter((l) => /^README(\.[\w-]+)?\.md$/.test(l)).slice(0, ORDER.length);
    assert.deepEqual(got, want, `${readme(c)} language links`);
    for (const p of pages) {
      const gotP = links(read(`docs/${c}/${p}`)).filter((l) => /^\.\.\/[\w-]+\//.test(l)).slice(0, ORDER.length);
      assert.deepEqual(gotP, ORDER.map((o) => `../${o}/${p}`), `docs/${c}/${p} language links`);
    }
  }
});

test('translated pages keep the English page\'s anchors, inline code and code blocks', () => {
  for (const p of pages) {
    const en = read(`docs/en/${p}`);
    for (const c of TRANSLATED) {
      const tr = read(`docs/${c}/${p}`);
      assert.deepEqual(ids(tr), ids(en), `docs/${c}/${p}: the <a id> anchors, in order`);
      assert.deepEqual(fences(tr), fences(en), `docs/${c}/${p}: code blocks are copied exactly`);
      assert.deepEqual(spans(tr), spans(en), `docs/${c}/${p}: inline code is copied exactly`);
    }
  }
  const enReadme = read('README.md');
  for (const c of TRANSLATED) {
    assert.deepEqual(fences(read(readme(c))), fences(enReadme), `${readme(c)}: code blocks are copied exactly`);
    assert.deepEqual(spans(read(readme(c))), spans(enReadme), `${readme(c)}: inline code is copied exactly`);
  }
});

test('the badge at the top of every README has the real number of built-in tools', async () => {
  const tools = await builtInTools(); assert.ok(tools.length > 90 && tools.includes('read_file') && tools.includes('create_image') && !tools.includes('use_skill')); assert.equal(new Set(tools).size, tools.length);
  assert.deepEqual([...READMES].sort(), ORDER.map(readme).sort());
  for (const c of ORDER) {
    const found = [...read(readme(c)).matchAll(BADGE)]; assert.equal(found.length, 1, `${readme(c)} has the badge once`);
    assert.deepEqual([found[0][2], found[0][4]], Array(2).fill(String(tools.length)), `${readme(c)}: run node scripts/docs/tools.mjs`);
    assert.ok(read(readme(c)).includes(`<a href="docs/${c}/tools.md"><img alt="`), `${readme(c)}: the badge opens its own language's page`);
  }
});

test('every README shows the docs/guide-style wordmark below the icon in dark and light themes', () => {
  for (const rel of ['docs/wordmark-dark.svg', 'docs/wordmark-light.svg']) {
    const svg = read(rel);
    assert.match(svg, /^<svg\b[^>]*width="252" height="40" viewBox="0 0 252 40"/, rel);
    assert.ok(svg.includes('fill="#ed2553"'), `${rel} uses the app accent`);
    assert.ok(svg.includes('fill="#ffffff"'), `${rel} uses white HARNESS lettering`);
  }
  for (const c of ORDER) {
    const text = read(readme(c));
    assert.ok(!text.includes('<h1 align="center">Comedy Harness</h1>'), `${readme(c)} no longer uses plain h1 text`);
    assert.match(
      text,
      /<p align="center">\n  <img src="build\/icon\.png" width="112" alt="[^"]+">\n<\/p>\n<p align="center">\n  <picture>\n    <source media="\(prefers-color-scheme: dark\)" srcset="docs\/wordmark-dark\.svg">\n    <source media="\(prefers-color-scheme: light\)" srcset="docs\/wordmark-light\.svg">\n    <img src="docs\/wordmark-dark\.svg" width="252" height="40" alt="Comedy Harness">\n  <\/picture>\n<\/p>/,
      `${readme(c)} uses the theme-aware wordmark right below the icon`,
    );
  }
});

test('every link in the README and docs goes to a file and anchor that exist', () => {
  const bad = [];
  for (const rel of allFiles) {
    const text = read(rel);
    for (const l of links(text)) {
      const [file, anchor] = l.split('#');
      const target = file ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), file)) : rel;
      if (!fs.existsSync(path.join(ROOT, target))) { bad.push(`${rel}: ${l} (no file)`); continue; }
      if (anchor && target.endsWith('.md') && !anchorsOf(read(target)).has(anchor)) bad.push(`${rel}: ${l} (no anchor)`);
    }
  }
  assert.deepEqual(bad, []);
});

test('every link in CONTRIBUTING, SECURITY and REVIEW goes to a file and anchor that exist', () => {
  const bad = [];
  for (const rel of ['CONTRIBUTING.md', 'SECURITY.md', 'REVIEW.md']) {
    for (const l of links(read(rel))) {
      const [file, anchor] = l.split('#');
      const target = file ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), file)) : rel;
      if (!fs.existsSync(path.join(ROOT, target))) { bad.push(`${rel}: ${l} (no file)`); continue; }
      if (anchor && target.endsWith('.md') && !anchorsOf(read(target)).has(anchor)) bad.push(`${rel}: ${l} (no anchor)`);
    }
  }
  assert.deepEqual(bad, []);
});
