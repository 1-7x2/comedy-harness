// A background agent that ended while nobody looked (the app was closed, the PC restarted): its number belongs to another program by
// then. It was shown as running for ever, could not be removed, and Stop would have stopped that other program (2026-12-28).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listBg, removeBg, stopBg } from '../../lib/bgagents.js';

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-bg-')); const at = path.join(data, 'bg'); fs.mkdirSync(at); const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
after(() => { other.kill(); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }); });
const alive = () => { try { process.kill(other.pid, 0); return other.exitCode === null; } catch { return false; } };
async function agent(id, started, log = '', logAge = 0) {
  fs.writeFileSync(path.join(at, `${id}.json`), JSON.stringify({ id, prompt: 'x', title: 'x', started, status: 'running', pid: other.pid })); const f = path.join(at, `${id}.log`); fs.writeFileSync(f, log); const t = (Date.now() - logAge) / 1000; fs.utimesSync(f, t, t);
}
const state = async (id) => (await listBg(data)).find((a) => a.id === id)?.status;

test('a run from before the PC started, or with its result written long ago, is over', async () => {
  const boot = Date.now() - os.uptime() * 1000; await agent('bg-old-1', boot - 3600e3); await agent('bg-done-1', Math.max(boot + 1000, Date.now() - 3600e3), '{"type":"result","subtype":"success","is_error":false,"result":"all fine","session_id":"s1"}\n', 600e3);
  assert.equal(await state('bg-old-1'), 'failed'); assert.equal(await state('bg-done-1'), 'done'); assert.equal((await listBg(data)).find((a) => a.id === 'bg-done-1').result, 'all fine'); assert.equal(removeBg(data, 'bg-old-1'), true);
});

test('Stop leaves a program alone that is not ours', async () => {
  await agent('bg-other-1', Date.now()); assert.equal(await state('bg-other-1'), 'running'); stopBg(data, 'bg-other-1'); await new Promise((r) => setTimeout(r, 800)); assert.equal(alive(), true, 'the other program still runs');
});
