// Open in VS Code, Open in Antigravity IDE and Open in Editor (lib/openide.js) with stand-in editors: what is said to
// have opened really started, with the folder (or the file and its line) as it is, and a missing editor is never
// counted as opened. On Windows cmd.exe takes any name without an error, so "Opened in code" used to come up while
// nothing had opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOpenIde } from '../../lib/openide.js';

const WIN = process.platform === 'win32';
const wait = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (fs.existsSync(f)) { const t = fs.readFileSync(f, 'utf8').trim(); if (t) return t; } await new Promise((r) => setTimeout(r, 40)); } return ''; };

// A stand-in for an editor's command: it writes the arguments it got into a file.
function standIn(dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  const said = path.join(dir, `${name}-said.txt`);
  const file = path.join(dir, WIN ? `${name}.cmd` : name);
  fs.writeFileSync(file, WIN ? `@echo off\r\n>"${said}" echo %*\r\n` : `#!/bin/sh\nprintf '%s\\n' "$*" > "${said}"\n`);
  if (!WIN) fs.chmodSync(file, 0o755);
  return { file, said };
}

async function withPc(run) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy open ide '));
  const ws = path.join(base, 'My Project'); fs.mkdirSync(ws);
  const file = path.join(ws, 'a file.js'); fs.writeFileSync(file, 'one\ntwo\n');
  const keys = Object.keys(process.env).filter((k) => /^path$/i.test(k)); const saved = keys.map((k) => [k, process.env[k]]);
  const noReveal = process.env.COMEDY_NO_REVEAL; delete process.env.COMEDY_NO_REVEAL;
  for (const k of keys) delete process.env[k];
  const shown = [];
  const pc = {
    base, ws, file, shown,
    path: (dir) => { process.env.PATH = WIN ? `${dir};${process.env.SystemRoot || 'C:\\Windows'}\\System32` : `${dir}:/usr/bin:/bin`; },
    ide: (found = []) => createOpenIde({ getSettings: () => ({ defaultWorkspace: ws }), resolveIn: (d) => d, saveSettings: async () => {}, detect: async () => found, reveal: (p, o = {}) => shown.push([p, !!o.isDir]) }).openIde,
  };
  pc.path(path.join(base, 'nothing here'));
  try { await run(pc); } finally {
    for (const k of Object.keys(process.env)) if (/^path$/i.test(k)) delete process.env[k];
    for (const [k, v] of saved) process.env[k] = v;
    if (noReveal !== undefined) process.env.COMEDY_NO_REVEAL = noReveal;
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
const bare = (t) => t.replace(/"/g, '');

test('without an editor the folder opens in the file manager, and nothing else is said', async () => {
  await withPc(async (pc) => {
    for (const target of ['vscode', 'antigravity', 'auto']) assert.deepEqual(await pc.ide()({ folder: pc.ws, target }), { ok: true, launched: 'explorer', folder: pc.ws }, target);
    assert.deepEqual(pc.shown, [[pc.ws, true], [pc.ws, true], [pc.ws, true]], 'the folder itself, open');
    pc.shown.length = 0;
    assert.equal((await pc.ide()({ file: pc.file, line: 2 })).launched, 'explorer');
    assert.deepEqual(pc.shown, [[pc.file, false]], 'the file, shown in its folder');
  });
});

test('Open Folder in the file manager opens the folder on every system', async () => {
  await withPc(async (pc) => {
    assert.equal((await pc.ide()({ folder: pc.ws, target: 'explorer' })).launched, 'explorer');
    assert.deepEqual(pc.shown, [[pc.ws, true]]);
  });
});

test('an editor on the PATH gets the folder in one piece, or the file with its line', async () => {
  await withPc(async (pc) => {
    const bin = path.join(pc.base, 'bin dir'); const code = standIn(bin, 'code'); pc.path(bin);
    assert.equal((await pc.ide()({ folder: pc.ws, target: 'vscode' })).launched, 'code');
    assert.equal(bare(await wait(code.said)), pc.ws);
    fs.rmSync(code.said);
    assert.equal((await pc.ide()({ file: pc.file, line: 2, col: 1 })).launched, 'code');
    assert.equal(bare(await wait(code.said)), `--goto ${pc.file}:2:1`);
    assert.deepEqual(pc.shown, []);
  });
});

test('an editor that is installed but not on the PATH is found where it is', async () => {
  await withPc(async (pc) => {
    const ide = standIn(path.join(pc.base, 'Antigravity IDE', 'bin'), 'antigravity-ide');
    const found = [{ id: 'antigravity-ide', name: 'Antigravity IDE', family: 'vscode', detected: true, cli: ide.file }];
    assert.equal((await pc.ide(found)({ folder: pc.ws, target: 'antigravity' })).launched, 'antigravity-ide');
    assert.equal(bare(await wait(ide.said)), pc.ws);
    assert.equal((await pc.ide(found)({ folder: pc.ws, target: 'vscode' })).launched, 'explorer', 'VS Code was asked for and isn’t here');
    fs.rmSync(ide.said);
    assert.equal((await pc.ide(found)({ folder: pc.ws, editor: 'antigravity-ide' })).launched, 'Antigravity IDE', 'the project panel’s Open in');
    assert.equal(bare(await wait(ide.said)), pc.ws);
  });
});
