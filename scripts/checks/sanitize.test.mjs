// Checks for lib/sanitize.js (--sanitize on exports): fake keys only, never real ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeText, sanitizeSession, REDACTED } from '../../lib/sanitize.js';

test('common API key and token shapes are redacted', () => {
  const keys = [
    'sk-FAKEFAKEFAKE123456',
    'sk-proj-FAKEFAKEFAKE123456',
    'sk-ant-api03-FAKEFAKEFAKE123456',
    `ghp_${'A'.repeat(36)}`,
    `gho_${'B'.repeat(36)}`,
    `github_pat_${'a1B2c3D4'.repeat(4)}`,
    'xoxb-123456789012-FAKEFAKE',
    'xoxp-123456789012-FAKEFAKE',
    `AKIA${'ABCDEFGHIJKLMNOP'}`,
    `AIza${'a'.repeat(35)}`,
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.FAKEFAKEFAKE',
  ];
  for (const k of keys) {
    const out = sanitizeText(`before ${k} after`);
    assert.ok(!out.includes(k), `key leaked: ${k.slice(0, 10)}…`);
    assert.ok(out.includes(REDACTED), `no redaction marker for ${k.slice(0, 10)}…`);
    assert.ok(out.startsWith('before ') && out.endsWith(' after'), 'the rest of the text stays');
  }
  assert.equal(sanitizeText('Authorization: Bearer abcdef1234567890'), `Authorization: Bearer ${REDACTED}`);
});

test('.env-style secrets go, ordinary assignments stay', () => {
  assert.equal(sanitizeText('API_KEY=abc123secret'), `API_KEY=${REDACTED}`);
  assert.equal(sanitizeText('DB_PASSWORD="hunter2 with spaces"'), `DB_PASSWORD=${REDACTED}`);
  assert.equal(sanitizeText("export AUTH_TOKEN='tok-123456'"), `export AUTH_TOKEN=${REDACTED}`);
  assert.equal(sanitizeText('MY_SECRET=xyz'), `MY_SECRET=${REDACTED}`);
  assert.equal(sanitizeText('MONKEY=banana'), 'MONKEY=banana', 'a name that is not a secret stays');
  assert.equal(sanitizeText('PATH=C:\\Windows'), 'PATH=C:\\Windows');
  assert.equal(sanitizeText('git log --format=oneline'), 'git log --format=oneline');
});

test('JSON-style secret fields are redacted, other fields stay', () => {
  assert.equal(sanitizeText('{"apiKey": "whatever-123"}'), `{"apiKey":"${REDACTED}"}`);
  assert.equal(sanitizeText('{"clientSecret": "s3cret"}'), `{"clientSecret":"${REDACTED}"}`);
  assert.equal(sanitizeText('{"name": "alice"}'), '{"name": "alice"}');
});

test('emails and local user paths are redacted', () => {
  assert.equal(sanitizeText('write to alice@example.com please'), 'write to [EMAIL] please');
  assert.equal(sanitizeText('C:\\Users\\alice\\proj\\a.js'), '~\\proj\\a.js');
  assert.equal(sanitizeText('C:/Users/bob/code'), '~/code');
  assert.equal(sanitizeText('/Users/carol/dev'), '~/dev');
  assert.equal(sanitizeText('/home/dave/work'), '~/work');
  assert.equal(sanitizeText('C:\\\\Users\\\\erin\\\\x'), '~\\\\x', 'JSON-escaped backslashes too');
  assert.equal(sanitizeText('nothing to redact here'), 'nothing to redact here');
});

test('sanitizeSession: deep, no mutation, secret-named keys redacted outright', () => {
  const session = {
    id: 's1', title: 'Fix the bug', updated: 123, pinned: false, extra: null,
    model: { provider: 'ollama', name: 'gemma4:e4b' },
    apiKey: 'not-even-a-key-shape',
    messages: [
      { role: 'user', content: 'my key is sk-FAKEFAKEFAKE123456 and my mail is a@b.co' },
      { role: 'assistant', content: 'ok', toolCalls: [{ id: 't1', name: 'run_command', args: { command: 'echo C:\\Users\\alice' } }] },
      { role: 'tool', toolCallId: 't1', content: 'C:\\Users\\alice', ok: true },
    ],
    nested: { deep: [{ password: 'plain', note: '/home/bob/x' }] },
  };
  const frozen = JSON.stringify(session);
  const out = sanitizeSession(session);
  assert.equal(JSON.stringify(session), frozen, 'the input is never changed');
  assert.equal(out.apiKey, REDACTED, 'a secret-named key goes whatever its value');
  assert.equal(out.nested.deep[0].password, REDACTED);
  assert.equal(out.nested.deep[0].note, '~/x');
  assert.ok(!out.messages[0].content.includes('sk-FAKEFAKEFAKE123456'));
  assert.ok(out.messages[0].content.includes('[EMAIL]'));
  assert.equal(out.messages[1].toolCalls[0].args.command, 'echo ~');
  assert.equal(out.messages[2].content, '~');
  assert.equal(out.id, 's1'); assert.equal(out.updated, 123); assert.equal(out.pinned, false); assert.equal(out.extra, null);
  assert.equal(out.model.name, 'gemma4:e4b', 'a model name is not a path');
  assert.equal(sanitizeSession('plain sk-FAKEFAKEFAKE123456'), `plain ${REDACTED}`);
  assert.equal(sanitizeSession(42), 42);
  assert.equal(sanitizeSession(null), null);
});
