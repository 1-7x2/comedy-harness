// Checks for public/context.js (run: node --test scripts/checks). Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planCompaction, fitText, resultBudget, usageFrom, addUsage, usageLine, createHooks, estimateTokens, cleanSummary, mergeSummary, stepCrumbs, digestText, transcriptText, summaryBudget } from '../../public/context.js';

const u = (tokens = 100) => ({ role: 'user', tokens });
const a = (calls = [], tokens = 50) => ({ role: 'assistant', calls, tokens });
const t = (callId, tokens = 1000) => ({ role: 'tool', callId, tokens });

// Every tool result kept must still have its call kept, and every call kept its results.
function pairsIntact(items, fold) {
  const f = new Set(fold);
  for (const [i, m] of items.entries()) {
    if (m.role !== 'tool' || f.has(i)) continue;
    const owner = items.findIndex((x) => x.role === 'assistant' && (x.calls || []).includes(m.callId));
    if (owner < 0 || f.has(owner)) return false;
  }
  for (const [i, m] of items.entries()) {
    if (m.role !== 'assistant' || f.has(i)) continue;
    for (const id of m.calls || []) { const r = items.findIndex((x) => x.callId === id); if (r >= 0 && f.has(r)) return false; }
  }
  return true;
}

test('earlier whole turns are folded first, oldest first', () => {
  const items = [u(), a(['c1']), t('c1'), a([], 200), u(), a(['c2']), t('c2'), a([], 200), u(), a(['c3']), t('c3')];
  const p = planCompaction(items, 500);
  assert.equal(p.phase, 'turns');
  assert.deepEqual(p.fold, [0, 1, 2, 3], 'only the first turn was needed');
  assert.ok(p.freed >= 500);
  assert.ok(pairsIntact(items, p.fold));
});

test('the latest user message and the newest steps are never folded', () => {
  const items = [u(), ...Array.from({ length: 10 }, (_, i) => [a([`c${i}`]), t(`c${i}`)]).flat()];
  const p = planCompaction(items, 1e9, { keepSteps: 4 });
  assert.equal(p.phase, 'steps');
  assert.ok(!p.fold.includes(0), 'the task itself stays');
  assert.equal(p.fold.length, 12, '6 of 10 steps folded, 4 kept');
  assert.ok(pairsIntact(items, p.fold));
});

test('a step with several calls and a harness note folds as one', () => {
  const items = [u(), a(['x', 'y']), t('x'), t('y'), { role: 'user', harness: true, tokens: 30 }, a(['z']), t('z'), a(['w']), t('w')];
  const p = planCompaction(items, 2500, { keepSteps: 1 });
  assert.deepEqual(p.fold, [1, 2, 3, 4, 5, 6]);
  assert.ok(pairsIntact(items, p.fold));
});

test('turns and then steps when one is not enough', () => {
  const items = [u(), a([], 100), u(), a(['c1']), t('c1', 5000), a(['c2']), t('c2', 5000), a(['c3']), t('c3')];
  const p = planCompaction(items, 4000, { keepSteps: 1 });
  assert.equal(p.phase, 'turns+steps');
  assert.deepEqual(p.fold, [0, 1, 3, 4]);
});

test('random conversations: pairs always intact, the last user message always kept', () => {
  let seed = 7; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let run = 0; run < 500; run++) {
    const items = []; let id = 0;
    const turns = 1 + Math.floor(r() * 5);
    for (let k = 0; k < turns; k++) {
      items.push(u(Math.floor(r() * 300)));
      const steps = Math.floor(r() * 6);
      for (let s = 0; s < steps; s++) {
        const n = 1 + Math.floor(r() * 3); const ids = Array.from({ length: n }, () => `c${id++}`);
        items.push(a(ids, Math.floor(r() * 100)), ...ids.map((x) => t(x, Math.floor(r() * 3000))));
        if (r() < 0.2) items.push({ role: 'user', harness: true, tokens: 40 });
      }
      if (r() < 0.7) items.push(a([], Math.floor(r() * 400)));
    }
    const p = planCompaction(items, Math.floor(r() * 20000), { keepSteps: 1 + Math.floor(r() * 4) });
    const lastUser = items.map((m, i) => (m.role === 'user' && !m.harness ? i : -1)).filter((i) => i >= 0).at(-1);
    assert.ok(!p.fold.includes(lastUser), `run ${run}: the last user message was folded`);
    assert.ok(pairsIntact(items, p.fold), `run ${run}: a call and its result were separated`);
  }
});

test('fitText keeps the start, the end and the saved-output note', () => {
  const long = `${'A'.repeat(20000)}\n\n…[4,000 characters not shown. The full output (900 lines) is saved in C:\\ws\\.comedy\\outputs\\run.txt. Read parts of it with read_file.]…\n\n${'Z'.repeat(5000)}`;
  const f = fitText(long, 8000);
  assert.ok(f.length <= 8400, `short enough (${f.length})`);
  assert.ok(f.startsWith('AAAA') && f.endsWith('ZZZZ'));
  assert.match(f, /saved in C:\\ws\\\.comedy\\outputs\\run\.txt/);
  assert.match(f, /characters cut from the middle/);
  assert.equal(fitText('short', 8000), 'short');
});

test('result budget follows the window, and the newest step gets the most', () => {
  assert.equal(resultBudget({ provider: 'ollama' }, 8192), 4915);
  assert.equal(resultBudget({ provider: 'ollama' }, 32768), 16000);
  assert.equal(resultBudget({ provider: 'openrouter' }, 200000), 40000);
  assert.equal(resultBudget({ provider: 'openrouter' }, 4096), 4000);
  assert.equal(resultBudget({ provider: 'ollama' }, 32768, { latest: true }), 32000);
  assert.equal(resultBudget({ provider: 'ollama' }, 8192, { latest: true }), 9830);
  // The REA import table that lost ntdll.dll (14,063 characters) now goes through whole on gemma's 32k window.
  assert.ok(resultBudget({ provider: 'ollama' }, 32768, { latest: true }) > 14063);
});

test('usage from each wire format, totals and the line', () => {
  assert.deepEqual(usageFrom('openai', { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 }, cost: 0.0012 }), { prompt: 1000, completion: 50, cached: 800, cost: 0.0012 });
  assert.deepEqual(usageFrom('openai', { prompt_tokens: 10, completion_tokens: 2, prompt_cache_hit_tokens: 6 }), { prompt: 10, completion: 2, cached: 6 }); // DeepSeek
  assert.deepEqual(usageFrom('anthropic', { input_tokens: 20, cache_read_input_tokens: 900, cache_creation_input_tokens: 80, output_tokens: 30 }), { prompt: 1000, completion: 30, cached: 900 });
  assert.deepEqual(usageFrom('responses', { input_tokens: 5, output_tokens: 6, input_tokens_details: { cached_tokens: 1 } }), { prompt: 5, completion: 6, cached: 1 });
  const o = usageFrom('ollama', { prompt_eval_count: 4000, eval_count: 200, total_duration: 9e9, eval_duration: 1e10 });
  assert.deepEqual(o, { prompt: 4000, completion: 200, cached: 0, ms: 9000, tps: 20 });
  let tot = addUsage(null, { prompt: 1000, completion: 50, cached: 800, cost: 0.0012 });
  tot = addUsage(tot, { prompt: 2000, completion: 100, cached: 0 });
  assert.deepEqual(tot, { prompt: 3000, completion: 150, cached: 800, calls: 2, cost: 0.0012 });
  assert.equal(usageLine(tot), '3.0k in (800 cached) · 150 out · 2 model calls · $0.0012');
  assert.equal(usageLine(addUsage(null, { prompt: 12345, completion: 5 })), '12k in · 5 out · 1 model call');
});

test('hooks: listeners run, can be removed, and a throwing one is harmless', () => {
  const h = createHooks(); const got = [];
  const off = h.on('usage', (d) => got.push(d.n));
  h.on('usage', () => { throw new Error('boom'); });
  h.emit('usage', { n: 1 }); off(); h.emit('usage', { n: 2 });
  assert.deepEqual(got, [1]);
});

test('summaries: cleaned, rejected when useless, merged with a cap', () => {
  assert.equal(cleanSummary('<think>hmm</think>\n- The user wants a timer app in timer/', 5000), '- The user wants a timer app in timer/');
  assert.equal(cleanSummary('ok', 5000), '');
  assert.equal(cleanSummary('x'.repeat(9000), 100), '', 'longer than what it summarizes');
  assert.equal(mergeSummary('old part', 'new part'), 'old part\n\nnew part');
  assert.ok(mergeSummary('a'.repeat(5000), 'b'.repeat(5000), 6000).endsWith('b'.repeat(100)));
  assert.equal(estimateTokens('abcdef'), 2);
});

test('the summarizer sees the middle of a long paste, and every message when over budget', () => {
  const paste = `${'x '.repeat(8000)}\nthe discount code is CLOWN-42\n${'y '.repeat(8000)}`;
  const turns = [{ role: 'user', text: paste }, { role: 'assistant', text: 'noted' }, { role: 'user', text: 'second' }];
  assert.match(transcriptText(turns, 60000), /CLOWN-42/, 'a 32k-character paste fits whole in a 60k budget');
  const tight = transcriptText([...turns, { role: 'user', text: 'z'.repeat(90000) }, { role: 'assistant', text: 'last answer' }], 20000);
  assert.ok(tight.length < 26000, `over budget, it is cut down (${tight.length})`);
  for (const w of ['USER: x', 'ASSISTANT: noted', 'USER: second', 'ASSISTANT: last answer']) assert.ok(tight.includes(w), `${w} is still there`);
  assert.equal(summaryBudget(32768), 58982);
  assert.equal(summaryBudget(1000000), 120000);
});

test('step crumbs and the no-model digest are exact one-liners', () => {
  const lines = stepCrumbs([{ name: 'run_command', args: { command: 'npm test' }, content: 'FAIL x\n[exit code 1]', ok: true }, { name: 'read_file', args: { path: 'a.js' }, content: '1\n2\n3', ok: true }]);
  assert.match(lines[0], /^1\. run_command `npm test`: exit code 1; last line: FAIL x$/);
  assert.match(lines[1], /^2\. read_file a\.js: 3 lines$/);
  const d = digestText([{ role: 'user', text: 'Make a timer' }, { role: 'assistant', text: 'Done: timer.js works.', tools: [{ name: 'write_file', args: { path: 'timer.js' }, content: 'Created timer.js', ok: true }] }]);
  assert.match(d, /The user asked: Make a timer/);
  assert.match(d, /write_file: done: Created timer\.js/);
  assert.match(d, /Answered: Done: timer\.js works\./);
});
