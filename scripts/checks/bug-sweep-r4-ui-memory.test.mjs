// Regression tests for Bug Sweep Round 4, Group 4:
// public/textrules.js, public/memory.js, public/index.html, public/style.css.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readChatWindow, recallChats, fixNames, unsupportedNames } from '../../public/textrules.js';
import { parseMemoryReply, vetMemory, vetLearned, askedToKeep } from '../../public/memory.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('textrules: readChatWindow treats null/empty limit/before/after as defaults, recallChats centers on accented words, fixNames caps word length, unsupportedNames skips code blocks', () => {
  // 1. readChatWindow: null or '' must use default limit/before/after instead of coercing to 0/1
  const msgs = Array.from({ length: 15 }, (_, i) => ({ id: `m${i + 1}`, role: i % 2 ? 'assistant' : 'user', content: `Message ${i + 1}` }));
  const sess = { id: 's1', title: 'Test', messages: msgs };
  const wLimit = readChatWindow(sess, { offset: 1, limit: null });
  assert.equal(wLimit.messages.length, 15, `expected all 15 messages (default limit 20), got ${wLimit.messages.length}`);
  const wAt = readChatWindow(sess, { at: 8, before: null, after: '' });
  assert.equal(wAt.start, 4, `expected default before=3 (start=4), got ${wAt.start}`);
  assert.equal(wAt.end, 14, `expected default after=6 (end=14), got ${wAt.end}`);

  // 2. recallChats centers snippet around accented match (e.g. "café") when query has "cafe"
  const pad = 'x '.repeat(250); // 500 chars
  const accentSess = {
    id: 's-accent',
    title: 'Trip',
    updated: Date.now(),
    messages: [{ id: 'a1', role: 'user', content: `${pad}We loved the tiny café by the river.` }],
  };
  const hits = recallChats([accentSess], 'cafe river');
  assert.equal(hits.length, 1);
  assert.match(hits[0].snippet, /café/, `snippet did not center on accented word: ${hits[0].snippet.slice(0, 80)}`);

  // 3. fixNames ignores gigantic pasted tokens (>40 chars) so it stays fast and avoids giant regexes
  const giant = 'A'.repeat(2000);
  const t0 = Date.now();
  assert.equal(fixNames('ok done', `check ${giant}`), 'ok done');
  assert.ok(Date.now() - t0 < 200, 'fixNames took too long on huge pasted token');

  // 4. unsupportedNames ignores code blocks in the bare-list fallback
  const codeReply = '```\nAlpha\nBeta\nGamma\nDelta\n```';
  assert.deepEqual(unsupportedNames(codeReply, 'unrelated evidence', 'show code'), []);
});

test('memory: parseMemoryReply handles brackets before/after JSON array, vetMemory blocks fine-grained/GitLab/Slack/npm tokens, vetLearned validates chat indices, askedToKeep slices at current paragraph offset', () => {
  // 1. parseMemoryReply handles [Note] before and [1] after an array containing nested "chats": [1, 2]
  const raw = '[Note] Found one item:\n[{"text": "Uses Rust", "category": "fact", "chats": [1, 2], "meta": {"ok": true}}]\nReference [1].';
  const parsed = parseMemoryReply(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].text, 'Uses Rust');
  assert.deepEqual(parsed[0].chats, [1, 2]);

  // Also handles empty [] surrounded by bracketed chatter
  assert.deepEqual(parseMemoryReply('[Analysis] Nothing to keep: [] (see [1])'), []);

  // 2. vetMemory blocks modern provider tokens (GitHub fine-grained PAT, GitLab PAT, Slack token, npm token)
  const secretSamples = [
    'Uses github_pat_11AAAAAA0123456789abcdef_xyz',
    'Uses glpat-AbCdEfGhIjKlMnOpQrSt1234',
    'Uses xoxb-1234567890-abcdef123456',
    'Uses npm_AbCdEfGhIjKlMnOpQrStUvWxYz123456',
  ];
  for (const text of secretSamples) {
    const res = vetMemory({ text, category: 'fact' }, { source: 'agent' });
    assert.equal(res.ok, false, `expected secret to be rejected: ${text}`);
  }

  // 3. vetLearned safely ignores invalid chat indices without throwing
  const badIdx = vetLearned({ text: 'Uses Rust daily', category: 'fact', chats: [null, 0, -5, 'constructor'] }, ['I use Rust daily']);
  assert.equal(badIdx.ok, false);

  // 4. askedToKeep slices from the matching occurrence when an earlier line shares the same lowercase prefix
  const kept = askedToKeep('remember this: I prefer dark mode.\nAlso remember this:\n- I use Neovim\n- I prefer tabs');
  assert.equal(kept.length, 2, `expected 2 entries, got ${JSON.stringify(kept)}`);
  assert.equal(kept[0], 'I prefer dark mode.');
  assert.equal(kept[1], '- I use Neovim\n- I prefer tabs');
});

test('style.css & index.html: #side-panel.br-wide does not break fixed positioning at 681-860px and all SVG symbols exist', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/style.css'), 'utf8');
  // In style.css, position: relative on #side-panel.br-wide must NOT be inside @media (min-width: 681px)
  // because @media (max-width: 860px) sets #side-panel { position: fixed }.
  const wideBlock = css.match(/@media\s*\(min-width:\s*681px\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(wideBlock, 'expected @media (min-width: 681px) block');
  assert.doesNotMatch(wideBlock[1], /position:\s*relative/, '#side-panel.br-wide must not override position: fixed in 681-860px range');

  // Verify index.html has unique IDs and every href="#i-..." matches a <symbol>
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size, 'duplicate IDs in public/index.html');
  const syms = new Set([...html.matchAll(/<symbol\s+id="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(syms.has(m[1]), `missing SVG symbol #${m[1]}`);
  }
});
