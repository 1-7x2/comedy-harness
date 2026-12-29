// The app and the terminal (or two terminals) photograph a page at the same moment. Both used the same browser profile, so the second
// browser ended at once without a picture: "The page could not be photographed" (lib/shot.js, 2026-12-29).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('two programs photograph a page at the same time: both get their picture, and nothing stays behind', { skip: !findBrowser() && 'no Edge or Chrome here', timeout: 120000 }, async () => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-two-photos-')));
  const server = http.createServer((req, res) => { setTimeout(() => res.end('<!doctype html><title>shot</title><body style="background:#ed2553"><h1>Tomato</h1></body>'), 300); }); await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const code = `const { screenshotUrl } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'shot.js')).href)}); const r = await screenshotUrl('http://127.0.0.1:${server.address().port}/', { width: 320, height: 200 }).catch((e) => ({ why: e.message })); console.log(r.why || Buffer.from(r.dataUrl.split(',')[1], 'base64').subarray(1, 4).toString());`;
  const photo = () => new Promise((resolve) => { const child = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''; for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said += d; }); child.on('close', () => resolve(said.trim())); });
  try {
    assert.equal(await photo(), 'PNG', 'alone'); for (let i = 0; i < 2; i++) assert.deepEqual(await Promise.all([photo(), photo()]), ['PNG', 'PNG'], 'two at once');
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'comedy-harness-shot')), ['profile'], 'no picture and no second profile is left');
  } finally { server.closeAllConnections(); server.close(); }
});
