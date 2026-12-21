// The headless browser behind the Browser tab (lib/cdpbrowser.js), closed while it is still starting (2026-12-21):
// destroy() found no process yet, and the browser finished starting after it and kept running. A check's process
// never ended because of it (GitHub stopped the whole run at its 45-minute limit), and an app closing mid-start left
// it too. A stand-in browser process here; nothing real starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';

test('closing the headless browser while it starts stops its process, and the start ends with an error', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cdp-close-'));
  let child = null;
  // A browser that is still starting: it has not said "DevTools listening on …" yet.
  const spawnImpl = () => {
    child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.exitCode = null;
    child.killed = false;
    child.kill = () => { if (child.killed) return; child.killed = true; setImmediate(() => child.emit('exit', null, 'SIGTERM')); };
    return child;
  };
  const engine = createCdpBrowser({ findExe: () => 'stand-in-browser', spawnImpl, profileRoot: tmp, launchTimeoutMs: 5000 });
  const opened = engine.op('chat', 'navigate', { url: 'https://example.com/' }).then(() => null, (e) => e);
  for (let i = 0; i < 50 && !child; i++) await new Promise((r) => setImmediate(r));
  assert.ok(child, 'the browser was started');
  engine.destroy();
  assert.equal(child.killed, true, 'its process is stopped at once, not left running');
  const err = await opened;
  assert.ok(err instanceof Error, 'the start ends with an error instead of a browser');
  assert.equal(engine.available(), false);
  fs.rmSync(tmp, { recursive: true, force: true });
});
