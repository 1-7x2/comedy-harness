// benchmark: how fast is it, and did it get faster? ("can models benchmark, like comparing time before vs after … maybe even token per
// second, took how long to open something", the user, 2027-01-01). A model that runs something once before and once after a change reads
// a difference out of pure chance. This runs it several times, in turns (A B A B, so that a busy minute hits both), leaves out the first
// run of each, and says what is sure (public/benchtool.js).
//
//   commands   one, or some to compare; started directly when that is possible, or the shell's own start is measured and taken off
//   again      the same command in the same folder is compared with its last time by itself: measure, change the code, measure
//   against    the code as it was in the last commit (or a branch, a tag), in a throwaway copy (lib/testcopy.js); nothing is undone
//   models     tokens per second, reading and writing, time to the first word, loading, and whether it fits on the graphics card
//   open       an address (the answer, and the page in a hidden browser), a program or a file (until its window is there)
import { spawn, execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { benchCommands, benchModels, inTime, median, range, verdict, versus } from '../public/benchtool.js';
import { splitCommand } from '../public/owntools.js';
import { clipEnds } from './cmdoutput.js';
import { spawnPlan } from './mcp.js';
import { makeTestCopy, removeTestCopy } from './testcopy.js';

const KEEP = 200; const MOST_RUNS = 100; const WIN = process.platform === 'win32';
const git = (args, cwd) => new Promise((resolve) => { execFile('git', args, { cwd, windowsHide: true, timeout: 120_000, maxBuffer: 8e6 }, (e, out, err) => resolve({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '').trim() })); });
const ago = (ms) => { const m = Math.round(ms / 60_000); return m < 1 ? 'less than a minute ago' : m < 60 ? `${m} minute${m === 1 ? '' : 's'} ago` : m < 48 * 60 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'} ago` : `${Math.round(m / 1440)} days ago`; };
// A command that needs the shell: pipes, variables, several commands, a word of the shell itself.
const SHELL = /[|&;<>()$`*?~%\n]|^\s*(?:@|\.\s)/; const SHELL_WORDS = /^(?:echo|dir|cd|set|type|copy|del|cls|ls|cat|export|source|test|true|false|alias|[A-Z][a-z]+-[A-Z]\w+)$/; // (Get-ChildItem)

export function createBenchmark({ file, env = () => process.env, folder = (ws) => ws || process.cwd(), refuse = () => '', sandboxRun = null, scratch, stop = null, shellCommand = (c) => c, listWindows = null, browser = null, models = null, now = () => Date.now(), spawnImpl = spawn, budgetMs = 30_000 } = {}) {
  const read = () => { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } };
  async function keep(key, entry) { const all = read(); const was = all[key] || null; all[key] = entry; const left = Object.entries(all).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, KEEP); await fsp.mkdir(path.dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.tmp`; await fsp.writeFile(tmp, JSON.stringify(Object.fromEntries(left))); await fsp.rename(tmp, file).catch(() => fsp.rm(tmp, { force: true })); return was; }
  const keyOf = (...x) => crypto.createHash('sha1').update(x.join('\0')).digest('hex').slice(0, 20);
  const halted = (signal) => { if (signal?.aborted) throw Object.assign(new Error('stopped'), { name: 'AbortError' }); };

  // ---- programs
  function plan(command, environment) {
    const words = splitCommand(command); if (words.length && !SHELL.test(command) && !SHELL_WORDS.test(words[0])) { const p = spawnPlan(words[0], words.slice(1), environment); if (path.isAbsolute(p.file) || !WIN) return { ...p, shell: false }; }
    if (WIN) return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `${shellCommand(command)}\nif (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE } else { exit 1 } }\nexit $LASTEXITCODE`], opts: {}, shell: true }; return { file: fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh', args: ['-c', command], opts: {}, shell: true };
  }
  const once = (p, { cwd, environment, signal, limit = 600_000, show = false }) => new Promise((resolve, reject) => {
    halted(signal); let out = ''; let why = ''; let child; const t0 = process.hrtime.bigint(); try { child = spawnImpl(p.file, p.args, { cwd, env: environment, windowsHide: true, stdio: ['ignore', show ? 'pipe' : 'ignore', show ? 'pipe' : 'ignore'], detached: !WIN, ...p.opts }); } catch (e) { reject(e); return; }
    const end = (text) => { why = text; if (stop) stop(child); else { try { if (WIN) spawnImpl('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } } } };
    const late = setTimeout(() => end(`it was still running after ${inTime(limit)}, so it was stopped: a program that goes on (a server) has no end to measure. Measure how long it takes to answer (open: its address).`), limit); const onStop = () => end('stopped'); signal?.addEventListener('abort', onStop, { once: true }); let took = 0;
    for (const s of [child.stdout, child.stderr]) s?.on('data', (d) => { if (out.length < 200_000) out += d; }); child.on('exit', () => { took = Number(process.hrtime.bigint() - t0) / 1e6; });
    child.on('error', (e) => { clearTimeout(late); signal?.removeEventListener('abort', onStop); reject(e.code === 'ENOENT' ? new Error(`There is no program "${splitCommand(p.command || p.file)[0]}" here.`) : e); });
    child.on('close', (code) => { clearTimeout(late); signal?.removeEventListener('abort', onStop); if (signal?.aborted) { reject(Object.assign(new Error('stopped'), { name: 'AbortError' })); return; } if (why || code) { reject(Object.assign(new Error(why || `it ended with exit code ${code}`), { out })); return; } resolve(took); });
  });
  const failed = (label, e) => (e.name === 'AbortError' ? e : new Error(`${label} doesn't work, so its time says nothing: ${e.message}${e.out?.trim() ? `\nIt printed:\n${clipEnds(e.out.trim(), 3000, 0.4)}` : ''}`));

  // jobs: [{ label, run({ show }) -> ms }]. One run of each that doesn't count, then as many as fit into about half a minute.
  async function inTurns(jobs, { runs, signal }) {
    const warm = []; for (const j of jobs) { try { const t0 = now(); warm.push({ ms: await j.run({ show: true }), all: now() - t0 }); } catch (e) { throw failed(j.label, e); } }
    const round = warm.reduce((a, w) => a + w.all, 0); const n = runs ? Math.min(MOST_RUNS, Math.max(1, Math.round(runs))) : Math.min(30, Math.max(round < 20_000 ? 5 : 3, Math.floor(budgetMs / Math.max(1, round)))); const times = jobs.map(() => []);
    for (let i = 0; i < n; i++) for (let k = 0; k < jobs.length; k++) { const at = (i + k) % jobs.length; halted(signal); try { times[at].push(await jobs[at].run({})); } catch (e) { throw failed(jobs[at].label, e); } }
    return { times, n, warm: warm.map((w) => w.ms) };
  }

  async function ofCommands(args, ws, ctx) {
    const commands = benchCommands(args); const cwd = folder(ws); const environment = env(ctx); const signal = ctx?.signal; const against = String(args.against || '').trim(); let copy = null;
    for (const c of commands) { const why = refuse(c, ws, ctx); if (why) throw new Error(why); }
    const jobOf = (command, label, where) => { if (sandboxRun?.(ws, ctx)) return { label, run: async () => { const t0 = process.hrtime.bigint(); await sandboxRun(ws, ctx)(command, where); return Number(process.hrtime.bigint() - t0) / 1e6; } }; const p = { ...plan(command, environment), command }; return { label, shell: p.shell, run: ({ show }) => once(p, { cwd: where, environment, signal, show }) }; };
    try {
      if (against) {
        const ref = /^(?:the )?(?:last|previous|latest) commit$|^head$/i.test(against) ? 'HEAD' : against; const sha = await git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], cwd); if (!sha.ok || !sha.out) throw new Error(`There is no "${against}" in the history of ${cwd}. against takes "last commit", a branch, a tag or a commit.`);
        const room = scratch(ctx); copy = await makeTestCopy(cwd, room, { name: 'benchmark', git: true }); let co = await git(['checkout', '--quiet', '--force', '--detach', sha.out], copy.root); if (!co.ok) { await git(['fetch', '--quiet', '--no-tags', cwd, sha.out], copy.root); co = await git(['checkout', '--quiet', '--force', '--detach', sha.out], copy.root); } if (!co.ok) throw new Error(`The code of ${against} could not be taken out of the history: ${co.err}`); copy.room = room;
      }
      const jobs = commands.flatMap((c) => (copy ? [jobOf(c, `${c} (${against})`, copy.path), jobOf(c, `${c} (now)`, cwd)] : [jobOf(c, c, cwd)])); const shell = jobs.some((j) => j.shell); const empty = shell ? jobOf(WIN ? '$null' : ':', 'the shell itself', cwd) : null;
      const { times, n } = await inTurns(empty ? [...jobs, { ...empty, run: (o) => once({ ...plan(WIN ? '$null;' : ':;', environment), shell: true }, { cwd, environment, signal, show: o.show }) }] : jobs, { runs: Number(args.runs) || 0, signal });
      const off = empty ? median(times.at(-1)) : 0; const net = jobs.map((j, i) => (j.shell ? times[i].map((t) => Math.max(0.01, t - off)) : times[i]));
      const lines = [`${n} run${n === 1 ? '' : 's'}${jobs.length > 1 ? ' of each, in turns,' : ''} after one that doesn't count.${shell ? ` Started through ${WIN ? 'PowerShell' : 'the shell'}, whose own start (${inTime(off)}) is taken off.` : ''} The time in the middle, and the fastest and the slowest run:`, '', ...jobs.map((j, i) => `${j.label}: ${range(net[i])}`)];
      if (copy) for (let i = 0; i < jobs.length; i += 2) lines.push('', `${commands.length > 1 ? `${commands[i / 2]}: ` : ''}${verdict(net[i], net[i + 1], { now: 'It is now' })}`);
      else if (jobs.length > 1) { const order = net.map((t, i) => i).sort((a, b) => median(net[a]) - median(net[b])); const [best, ...rest] = order; lines.push('', ...rest.map((i) => `${jobs[best].label} against ${jobs[i].label}: ${verdict(net[i], net[best])}`)); }
      for (let i = 0; i < jobs.length; i++) { if (copy && !(i % 2)) continue; const command = copy ? commands[(i - 1) / 2] : commands[i]; const was = await keep(keyOf(cwd, command), { what: command, folder: cwd, times: net[i].map((t) => Math.round(t * 1000) / 1000), at: now() }); if (was?.times?.length && !copy) lines.push('', `${jobs.length > 1 ? `${command}: last` : 'Last'} time (${ago(now() - was.at)}): ${range(was.times)}. ${verdict(was.times, net[i], { now: 'It is now' })}`); }
      if (jobs.length === 1 && lines.length === 3) lines.push('', 'Measured for the first time here. After a change, measure the same command again: it is compared with this by itself.');
      return lines.join('\n');
    } finally { if (copy) await removeTestCopy(copy.room, path.basename(copy.root)).catch(() => {}); }
  }

  // ---- a model. models.time(ref, { signal }) -> { load, read: tokens per second, write: tokens per second, first: ms, tokens, place, words: counted, not said by the server }
  async function ofModels(args, ctx) {
    if (!models) throw new Error('Models can’t be measured here.'); const refs = benchModels(args); const n = Math.min(20, Math.max(1, Math.round(Number(args.runs) || 3))); const rows = [];
    for (const ref of refs) {
      halted(ctx?.signal); const name = models.nameOf(ref); try { const warm = await models.time(ref, { signal: ctx?.signal, short: true }); const runs = []; for (let i = 0; i < n; i++) { halted(ctx?.signal); runs.push(await models.time(ref, { signal: ctx?.signal })); } const of = (k) => runs.map((r) => r[k]).filter((v) => v > 0); rows.push({ name, load: warm.load, write: of('write'), read: of('read'), first: of('first'), place: runs.at(-1).place || '', rough: runs.some((r) => r.rough), think: runs.some((r) => r.think) }); } catch (e) { if (e.name === 'AbortError') throw e; rows.push({ name, error: e.message }); }
    }
    const good = rows.filter((r) => !r.error).sort((a, b) => median(b.write) - median(a.write)); const num = (x) => (x.length ? (median(x) >= 100 ? median(x).toFixed(0) : median(x).toFixed(1)) : '?'); const out = [`${n} answer${n === 1 ? '' : 's'} of each, after a first one that doesn't count.`, ''];
    for (const r of good) out.push(`${r.name}: writes ${num(r.write)} tokens per second${r.write.length > 1 ? ` (${Math.min(...r.write).toFixed(1)} to ${Math.max(...r.write).toFixed(1)})` : ''}${r.read.length ? `, reads ${num(r.read)} per second` : ''}, first word after ${inTime(median(r.first))}${r.load > 300 ? `, loading it took ${inTime(r.load)}` : ''}${r.place ? `. It runs ${r.place}` : ''}.${r.rough ? ' (Its server doesn’t count tokens: reckoned from the letters.)' : ''}${r.think ? ' (Its thinking counts, too.)' : ''}`);
    for (const r of rows.filter((x) => x.error)) out.push(`${r.name}: could not be measured. ${r.error}`);
    if (good.length > 1) { const [a, ...rest] = good; out.push('', ...rest.map((b) => `${a.name} against ${b.name}: ${verdict(b.write, a.write, { more: true })}`)); }
    for (const r of good) { const was = await keep(keyOf('model', r.name), { what: r.name, times: r.write, at: now() }); if (was?.times?.length) out.push('', `${good.length > 1 ? `${r.name}, last` : 'Last'} time (${ago(now() - was.at)}): ${num(was.times)} tokens per second. ${verdict(was.times, r.write, { more: true, now: 'It is now' })}`); }
    return out.join('\n');
  }

  // ---- opening: an address
  const answerOf = (url, signal) => new Promise((resolve, reject) => {
    const t0 = performance.now(); const at = {}; const mod = /^https:/i.test(url) ? https : http; const req = mod.get(url, { agent: false, headers: { 'user-agent': 'Mozilla/5.0 (compatible; speed check)', accept: '*/*' }, signal, timeout: 30_000 }, (res) => { at.first = performance.now() - t0; let size = 0; res.on('data', (d) => { size += d.length; }); res.on('end', () => resolve({ ...at, all: performance.now() - t0, size, status: res.statusCode, to: res.headers.location })); res.on('error', reject); });
    req.on('socket', (s) => { s.once('lookup', () => { at.dns = performance.now() - t0; }); s.once('connect', () => { at.tcp = performance.now() - t0; }); s.once('secureConnect', () => { at.tls = performance.now() - t0; }); }); req.on('timeout', () => req.destroy(new Error('no answer within 30 s'))); req.on('error', reject);
  });
  async function ofAddress(url, args, ctx) {
    const signal = ctx?.signal; const n = Math.min(30, Math.max(1, Math.round(Number(args.runs) || 5))); let to = url; const first = await answerOf(to, signal); for (let i = 0, r = first; r.to && r.status >= 300 && r.status < 400 && i < 5; i++) { to = new URL(r.to, to).href; r = await answerOf(to, signal); } // eslint-disable-line no-await-in-loop
    const runs = []; for (let i = 0; i < n; i++) { halted(signal); runs.push(await answerOf(to, signal)); } const of = (k) => runs.map((r) => r[k]).filter((v) => v !== undefined); const last = runs.at(-1); const size = last.size < 1e6 ? `${(last.size / 1024).toFixed(1)} KB` : `${(last.size / 1048576).toFixed(1)} MB`;
    const lines = [`${to}${to !== url ? ` (${url} leads there)` : ''}: the answer came after ${range(of('first'))}, all of it (${size}) after ${range(of('all'))}, ${n} times${last.status >= 400 ? `. It is an error, though: HTTP ${last.status}` : ''}.`, of('dns').length || of('tcp').length ? `Of that: finding the address ${inTime(median(of('dns')) || 0)}, connecting ${inTime(Math.max(0, median(of('tcp')) - (median(of('dns')) || 0)))}${of('tls').length ? `, the secure connection ${inTime(Math.max(0, median(of('tls')) - median(of('tcp'))))}` : ''}, and the server thought for ${inTime(Math.max(0, median(of('first')) - median(of('tls').length ? of('tls') : of('tcp'))))}.` : '']; let times = of('all');
    const pages = browser ? await browser(to, { visits: 4, signal }).catch((e) => ({ error: e.message })) : null;
    if (pages?.length) { const [cold, ...warm] = pages; lines.push('', `The whole page in a browser: ready after ${inTime(cold.load)} the first time (something to see after ${inTime(cold.paint)}, ${cold.files} files, ${cold.bytes < 1e6 ? `${(cold.bytes / 1024).toFixed(0)} KB` : `${(cold.bytes / 1048576).toFixed(1)} MB`}), and after ${range(warm.map((w) => w.load))} once the browser knows it.`); times = warm.map((w) => w.load); } else if (pages?.error) lines.push('', `(The page itself could not be opened in a browser: ${pages.error})`);
    const was = await keep(keyOf('address', to, pages?.length ? 'page' : 'answer'), { what: to, times, at: now() }); if (was?.times?.length) lines.push('', `Last time (${ago(now() - was.at)}): ${range(was.times)}. ${verdict(was.times, times, { now: 'It is now' })}`); return lines.filter((l, i) => l || i > 1).join('\n');
  }

  // ---- opening: a program or a file, until its window is there. It is closed again, and only what this opened.
  async function ofProgram(target, args, ctx) {
    const n = Math.min(10, Math.max(1, Math.round(Number(args.runs) || 3))); const times = []; let title = ''; const warm = [];
    for (let i = 0; i <= n; i++) { halted(ctx?.signal); const r = await opened(target, ctx); title = r.title || title; (i ? times : warm).push(r.ms); await new Promise((go) => { setTimeout(go, 700); }); }
    const was = await keep(keyOf('program', target), { what: target, times, at: now() }); return [`${target}: its window${title ? ` (“${title}”)` : ''} was there after ${range(times)}, ${n} times. The very first time took ${inTime(warm[0])}: after a restart of the PC, count on that or more. (To about 0.05 s. It was closed again each time.)`, was?.times?.length ? `\nLast time (${ago(now() - was.at)}): ${range(was.times)}. ${verdict(was.times, times, { now: 'It is now' })}` : ''].filter(Boolean).join('\n');
  }
  async function opened(target, ctx) {
    if (WIN) { const r = await windowsOpen(target, ctx?.signal); if (r.error) throw new Error(r.error); return r; }
    const ids = (l) => new Set(l.map((w) => `${w.pid} ${w.title}`)); if (!listWindows) throw new Error('The open windows can’t be seen here, so how long a program takes to open can’t be measured.'); const before = ids(await listWindows()); const t0 = performance.now();
    const child = process.platform === 'darwin' ? spawnImpl('open', /\.app$|^[^/.]+$/.test(target) ? ['-n', '-a', target] : ['-n', target], { stdio: 'ignore' }) : fs.existsSync(target) && !(fs.statSync(target).mode & 0o111) ? spawnImpl('xdg-open', [target], { stdio: 'ignore', detached: true }) : spawnImpl(splitCommand(target)[0], splitCommand(target).slice(1), { stdio: 'ignore', detached: true }); let bad = ''; child.on('error', (e) => { bad = e.message; }); child.on('exit', (c) => { if (c && process.platform === 'darwin') bad = 'macOS could not open it'; });
    for (;;) { if (bad) throw new Error(`${target} could not be opened: ${bad}`); halted(ctx?.signal); const w = (await listWindows()).find((x) => !before.has(`${x.pid} ${x.title}`)); if (w) { const ms = performance.now() - t0; try { process.kill(w.pid, 'SIGTERM'); } catch { /* it closed itself */ } return { ms, title: w.title }; } if (performance.now() - t0 > 60_000) throw new Error(`${target} showed no window within a minute.`); await new Promise((go) => { setTimeout(go, 15); }); }
  }
  // (Get-Process sees a window as soon as it is shown. One that belongs to a program that was open already is never closed.)
  const PS = `$ErrorActionPreference='Stop'; $t=$env:BENCH_OPEN; function W { Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } }
$old=@{}; W | ForEach-Object { $old["$($_.Id)"]=1 }
$file=$t; if (-not (Test-Path -LiteralPath $t)) { $a=Get-Command $t -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1; if ($a) { $file=$a.Source } else { $s=Get-StartApps | Where-Object { $_.Name -eq $t } | Select-Object -First 1; if (-not $s) { $s=Get-StartApps | Where-Object { $_.Name -like "*$t*" } | Select-Object -First 1 }; if ($s) { $file="shell:AppsFolder\\$($s.AppID)" } else { @{error="There is no program or file called $t."} | ConvertTo-Json -Compress; exit 0 } } }
$sw=[Diagnostics.Stopwatch]::StartNew(); Start-Process -FilePath $file; $n=$null
while (-not $n -and $sw.ElapsedMilliseconds -lt 60000) { $n=W | Where-Object { -not $old.ContainsKey("$($_.Id)") } | Select-Object -First 1; if (-not $n) { Start-Sleep -Milliseconds 10 } }
if (-not $n) { @{error="$t showed no new window within a minute. Is it open already? Close it first, then measure."} | ConvertTo-Json -Compress; exit 0 }
$ms=$sw.Elapsed.TotalMilliseconds; $title=$n.MainWindowTitle; $null=$n.CloseMainWindow(); @{ms=$ms; title=$title; pid=$n.Id} | ConvertTo-Json -Compress`;
  const windowsOpen = (target, signal) => new Promise((resolve) => { execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS], { windowsHide: true, timeout: 75_000, signal, env: { ...process.env, BENCH_OPEN: target } }, (e, out, err) => { try { resolve(JSON.parse(String(out).trim().split(/\r?\n/).pop())); } catch { resolve({ error: `${target} could not be opened: ${String(err || e?.message || 'no answer').split('\n')[0].trim()}` }); } }); });

  async function run(args = {}, ws, ctx = {}) {
    const open = String(args.open || '').trim(); const parts = []; const some = benchCommands(args).length + benchModels(args).length + (open ? 1 : 0); if (!some) throw new Error('What should be measured? commands: ["node a.js", "node b.js"], models: ["gemma4:e4b"], or open: an address, a program or a file.');
    if (args.against && !benchCommands(args).length) throw new Error('against goes with commands: the same command in the code of the last commit.');
    if (benchCommands(args).length) parts.push(await ofCommands(args, ws, ctx)); if (benchModels(args).length) parts.push(await ofModels(args, ctx)); if (open) parts.push(/^https?:\/\//i.test(open) ? await ofAddress(open, args, ctx) : await ofProgram(path.isAbsolute(open) || !ws || !fs.existsSync(path.join(folder(ws), open)) ? open : path.join(folder(ws), open), args, ctx)); return parts.join('\n\n');
  }
  return { run, last: read, versus };
}

// ---------------------------------------------------------------- a model's speed, with any of the three ways providers speak
const TEXT = 'The old theatre on the corner has one hundred and twelve seats, a red curtain and a cat that sleeps on the piano. Every evening at eight the lights go down, and somebody tells a story that is almost true. '; // (about 50 tokens)
// srv: as llmComplete's (lib/llm.js). -> { time, nameOf }
export function modelClock({ srv, parse, fetchImpl = globalThis.fetch }) {
  const nameOf = (ref) => { const m = parse(ref); return m.provider === 'ollama' ? m.name : `${m.provider}:${m.name}`; }; const clock = () => performance.now();
  async function* lines(body) { const dec = new TextDecoder(); let rest = ''; for await (const chunk of body) { rest += dec.decode(chunk, { stream: true }); const parts = rest.split('\n'); rest = parts.pop(); yield* parts; } if (rest) yield rest; }
  async function time(ref, { signal, short = false } = {}) {
    const m = parse(ref); const salt = Math.random().toString(36).slice(2, 8); const ask = short ? 'Say "ready".' : `Note ${salt}. ${TEXT.repeat(10)}\n\nWrite a story of about 200 words about this theatre.`; const messages = [{ role: 'user', content: ask }]; const max = short ? 8 : 200; const sig = AbortSignal.any([signal, AbortSignal.timeout(300_000)].filter(Boolean)); const t0 = clock(); // (the note: nothing can be answered from what was read before)
    if (m.provider === 'ollama') {
      const base = String(srv().settings.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, ''); const ps = async () => (await fetchImpl(`${base}/api/ps`, { signal: sig }).then((r) => r.json()).catch(() => ({}))).models?.find((x) => x.name === m.name || x.model === m.name || x.name === `${m.name}:latest`); const loaded = await ps(); // (with the window it is loaded with, or Ollama loads it again)
      const body = { model: m.name, messages, stream: true, think: false, options: { num_predict: max, temperature: 0, num_ctx: loaded?.context_length || 8192 } }; const post = () => fetchImpl(`${base}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: sig }); let r = await post(); if (r.status === 400) { delete body.think; r = await post(); } if (!r.ok) throw new Error(`Ollama: ${(await r.text().catch(() => '')).slice(0, 200) || `HTTP ${r.status}`}`);
      let first = 0; let think = false; let end = null; for await (const l of lines(r.body)) { if (!l.trim()) continue; const j = JSON.parse(l); if (j.error) throw new Error(j.error); if (!first && (j.message?.content || j.message?.thinking)) first = clock() - t0; if (j.message?.thinking) think = true; if (j.done) end = j; } const per = (n, ns) => (n > 1 && ns > 0 ? n / (ns / 1e9) : 0); const on = await ps(); const share = on?.size ? Math.round((on.size_vram / on.size) * 100) : -1;
      return { load: (end?.load_duration || 0) / 1e6, read: per(end?.prompt_eval_count, end?.prompt_eval_duration), write: per(end?.eval_count, end?.eval_duration), first: Math.max(0, first - (end?.load_duration || 0) / 1e6), tokens: end?.eval_count || 0, think, place: share < 0 ? '' : share >= 99 ? 'completely on the graphics card' : share <= 1 ? 'only on the processor, which is slow: it doesn’t fit on the graphics card, or there is none' : `${share}% on the graphics card, the rest on the processor, which slows it down` };
    }
    const s = srv(); const t = s.cloudTarget(m.provider); if (t.error) throw new Error(t.error); const wire = t.p.wire || 'openai'; const base = wire === 'anthropic' ? t.base.replace(/\/v1$/, '') : t.base;
    const [at, body] = wire === 'anthropic' ? ['/v1/messages', { model: m.name, max_tokens: max, stream: true, messages }] : wire === 'responses' ? ['/responses', { model: m.name, stream: true, max_output_tokens: Math.max(16, max), input: messages }] : ['/chat/completions', { model: m.name, stream: true, max_tokens: max, stream_options: { include_usage: true }, messages }]; const post = () => (t.fetch || fetchImpl)(`${base}${at}`, { method: 'POST', headers: s.providerHeaders(t.p, t.key), body: JSON.stringify(body), signal: sig }); let r = await post(); if (r.status === 400 && body.stream_options) { delete body.stream_options; delete body.max_tokens; body.max_completion_tokens = max; r = await post(); } if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
    let first = 0; let last = 0; let text = ''; let out = 0; let think = false; for await (const l of lines(r.body)) { if (!l.startsWith('data:')) continue; let j; try { j = JSON.parse(l.slice(5)); } catch { continue; } if (j.error) throw new Error(j.error.message || JSON.stringify(j.error)); const d = j.choices?.[0]?.delta; const thought = d?.reasoning_content || d?.reasoning || (j.delta?.type === 'thinking_delta' ? j.delta.thinking : '') || ''; const said = d?.content || (j.delta?.type === 'text_delta' ? j.delta.text : '') || (/output_text\.delta$/.test(j.type || '') ? j.delta : '') || ''; if (thought || said) { last = clock(); first ||= last - t0; text += thought + said; if (thought) think = true; } const u = j.usage || j.response?.usage || j.message?.usage; out = u?.completion_tokens || u?.output_tokens || out; }
    const tokens = out || Math.round(text.length / 4); const span = (last - t0 - first) / 1000; return { load: 0, read: 0, first, tokens, write: tokens > 1 && span > 0 ? (tokens - 1) / span : 0, rough: !out, think };
  }
  return { time, nameOf };
}

// The whole page in a browser nobody sees: the first visit with nothing saved yet, then with what the browser keeps.
export function pageClock({ createBrowser }) {
  return async (url, { visits = 4, signal } = {}) => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ch-bench-')); const b = createBrowser({ profileRoot: dir, launchTimeoutMs: 30_000 }); const out = [];
    try { if (!b.available()) throw new Error('there is no Edge, Chrome or Chromium here'); for (let i = 0; i < visits; i++) { halt(signal); await b.op('bench', i ? 'navigate' : 'open', { url }); for (let t = 0; t < 100; t++) { const { value } = await b.op('bench', 'evaluate', { js: "JSON.stringify((() => { const n = performance.getEntriesByType('navigation')[0]; if (!n || !n.loadEventEnd) return null; const all = [n, ...performance.getEntriesByType('resource')]; return { load: n.loadEventEnd, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime || n.domContentLoadedEventEnd, files: all.length, bytes: all.reduce((a, x) => a + (x.transferSize || 0), 0) }; })())" }); const v = typeof value === 'string' ? JSON.parse(value) : value; if (v) { out.push(v); break; } await new Promise((r) => { setTimeout(r, 100); }); } } if (!out.length) throw new Error('it was still loading after 10 s'); return out; } finally { await b.destroy(); await fsp.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }).catch(() => {}); }
  };
}
const halt = (signal) => { if (signal?.aborted) throw Object.assign(new Error('stopped'), { name: 'AbortError' }); };
