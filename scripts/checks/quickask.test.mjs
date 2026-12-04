// Effort Auto skips the thinking pass only for questions with a quick answer (public/quickask.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickAsk } from '../../public/quickask.js';

test('quick questions: answered without a thinking pass', () => {
  for (const q of ['One plus one equals what?', 'hi', 'thanks!', 'What is the capital of France?', 'Who are you?', 'satu tambah satu berapa?', 'what time is it']) {
    assert.equal(quickAsk(q), true, q);
  }
});

test('work, reasons, code, sums to work out and attachments: still thought through', () => {
  for (const q of ['What is 17 times 23?', 'Explain how black holes form', 'build me a calculator app', 'buatkan aplikasi kalkulator',
    'why is the sky blue?', 'kenapa langit biru?', 'Fix the bug in app.js', 'what does `x => x * 2` do', 'Describe this image.',
    'Can you read https://example.com for me', 'one plus one\nand two plus two',
    'Tell me something interesting about the history of the printing press and the people who made it work']) {
    assert.equal(quickAsk(q), false, q);
  }
  assert.equal(quickAsk('What is this?', { attachments: 1 }), false);
  assert.equal(quickAsk(''), false);
});
