// Checks that the generated slash-command reference pages (docs/<code>/commands.md) stay in step with
// public/commands.js and scripts/i18n/<code>.txt, list every command and alias, keep Markdown tables intact,
// work identically on CRLF and LF checkouts, and are linked from README.md and cli.md in all ten languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMMANDS, COMMAND_GROUPS, namesOf } from '../../public/commands.js';
import { LANGUAGES, escapeCell, run } from '../docs/commands.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = path.join(ROOT, 'scripts', 'docs', 'commands.mjs');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

// Splits a Markdown table row on unescaped "|" only (so "\|" inside a cell stays part of that cell).
function tableCells(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return inner.split(/(?<!\\)\|/);
}

test('scripts/docs/commands.mjs --check passes on the generated pages', () => {
  const res = spawnSync(process.execPath, [SCRIPT, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
});

test('the generator and --check give the same result with LF and CRLF line endings', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-commands-docs-'));
  try {
    const gen = run({ root: tmp, quiet: true });
    assert.equal(gen.ok, true);
    assert.equal(run({ check: true, root: tmp, quiet: true }).ok, true, 'LF passes --check');

    // Rewrite every generated page with Windows CRLF and re-check.
    for (const code of LANGUAGES) {
      const file = path.join(tmp, 'docs', code, 'commands.md');
      const lf = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      fs.writeFileSync(file, lf.replace(/\n/g, '\r\n'), 'utf8');
    }
    assert.equal(run({ check: true, root: tmp, quiet: true }).ok, true, 'CRLF passes --check');
    assert.equal(run({ root: tmp, quiet: true }).ok, true, 're-running generator on CRLF succeeds');
    assert.equal(run({ check: true, root: tmp, quiet: true }).ok, true, 'CRLF still passes --check after generator');

    // Drift must fail --check without modifying the file on disk.
    const enFile = path.join(tmp, 'docs', 'en', 'commands.md');
    const broken = `${fs.readFileSync(enFile, 'utf8')}stale\r\n`;
    fs.writeFileSync(enFile, broken, 'utf8');
    const check = run({ check: true, root: tmp, quiet: true });
    assert.equal(check.ok, false, 'drifted page fails --check');
    assert.equal(fs.readFileSync(enFile, 'utf8'), broken, '--check writes nothing');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('every command, alias and group of public/commands.js is on every language page', () => {
  const allNames = COMMANDS.flatMap(namesOf);
  const groupIds = COMMAND_GROUPS.map(([id]) => id);
  for (const code of LANGUAGES) {
    const rel = `docs/${code}/commands.md`;
    const text = read(rel);
    for (const id of groupIds) {
      assert.ok(text.includes(`<a id="${id}"></a>`), `${rel}: missing section anchor #${id}`);
    }
    assert.ok(text.includes('<a id="saved-prompts"></a>'), `${rel}: missing saved-prompts anchor`);
    assert.ok(text.includes('`$ARGUMENTS`'), `${rel}: saved prompts must mention $ARGUMENTS`);
    for (const name of allNames) {
      assert.ok(text.includes(`\`${name}\``), `${rel}: missing command ${name}`);
    }
  }
});

test('table rows have six intact columns with no unescaped pipes or angle brackets', () => {
  assert.equal(escapeCell('a|b <x>\nc'), 'a\\|b &lt;x&gt; c');
  for (const code of LANGUAGES) {
    const rel = `docs/${code}/commands.md`;
    const lines = read(rel).split('\n');
    const rows = lines.filter((l) => l.startsWith('|'));
    assert.ok(rows.length >= COMMANDS.length, `${rel}: expected a row per command`);
    for (const row of rows) {
      assert.equal(tableCells(row).length, 6, `${rel}: broken column count in row: ${row}`);
      assert.doesNotMatch(row, /[<>]/, `${rel}: unescaped angle bracket in row: ${row}`);
    }
  }
});

test('commands.md is linked from docs/<code>/README.md (after cli.md) and docs/<code>/cli.md in all ten languages', () => {
  for (const code of LANGUAGES) {
    const readme = read(`docs/${code}/README.md`);
    const cliPos = readme.indexOf('](cli.md)');
    const cmdPos = readme.indexOf('](commands.md)');
    assert.ok(cliPos >= 0, `docs/${code}/README.md: missing link to cli.md`);
    assert.ok(cmdPos > cliPos, `docs/${code}/README.md: link to commands.md must appear after cli.md`);

    const cli = read(`docs/${code}/cli.md`);
    const slashStart = cli.indexOf('<a id="slash-commands"></a>');
    const nextSection = cli.indexOf('<a id=', slashStart + 1);
    const slashSection = slashStart >= 0 ? cli.slice(slashStart, nextSection > slashStart ? nextSection : undefined) : '';
    assert.ok(slashSection.includes('](commands.md)'), `docs/${code}/cli.md: slash commands section must link to commands.md`);
  }
});
