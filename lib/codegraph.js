// CodeGraph (the @colbymchenry/codegraph program) as Comedy Harness's built-in code index. It keeps a .codegraph/
// folder in a project and answers `codegraph serve --mcp` with one tool, codegraph_explore, that returns the relevant
// symbols' exact source and their call paths. This module finds the program, reads its status, and (only when the
// user asks) builds or removes the index. The user's own CodeGraph comes first, else Comedy Harness's own copy
// (lib/codetools.js installs it when the PC has none); without either the tools are simply not offered. Indexing is the user's decision, so it never runs on its own, and never on the home folder or a drive
// root. On Windows the program is a .cmd launcher, started the way lib/mcp.js starts the other stdio MCP servers.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { findOnPath, spawnPlan } from './mcp.js';
import { ownBin } from './toolhome.js';
import { asText } from './cmdoutput.js';

let cachedBin; // undefined: not looked up yet; null: not installed (looked up again after a while: it may be installed meanwhile)
let missingAt = 0;

// Where CodeGraph may be that a plain PATH does not show: its own per-user install folder.
function pathFor(env) {
  const parts = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  const seen = new Set(parts.map((p) => p.toLowerCase()));
  const local = env.LOCALAPPDATA;
  if (local) {
    const dir = path.join(local, 'codegraph', 'current', 'bin');
    if (!seen.has(dir.toLowerCase())) parts.push(dir);
  }
  const own = ownBin('codegraph');
  if (own && !seen.has(path.dirname(own).toLowerCase())) parts.push(path.dirname(own));
  return parts.join(path.delimiter);
}
// Forget what was looked up (after an install or an update).
export function forgetCodegraph() { cachedBin = undefined; missingAt = 0; }

// The codegraph program, or null. Looked up once for the real env (a missing one again after 30 seconds, so installing
// it while the app runs counts); a custom env (tests) is looked up every time so it cannot poison the cache.
// COMEDY_CODEGRAPH_BIN is a test stand-in: a .mjs/.js run with this Node, or an executable.
export function findCodegraph(env = process.env) {
  const override = env.COMEDY_CODEGRAPH_BIN;
  if (override) return String(override);
  const real = env === process.env;
  if (real && cachedBin !== undefined && (cachedBin || Date.now() - missingAt < 30000)) return cachedBin;
  const found = findOnPath('codegraph', { ...env, PATH: pathFor(env) });
  if (real) { cachedBin = found; if (!found) missingAt = Date.now(); }
  return found;
}

const isRemoteWs = (ws) => /^(?:ssh|wsl|docker|devcontainer):\/\//i.test(String(ws || '').trim());
const fail = (code, detail = '') => Object.assign(new Error(detail || code), { code, detail });

// Stop a program and everything it started (cmd.exe -> codegraph -> its workers on Windows).
function killTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') { try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }); return; } catch { /* fall through */ } }
  try { child.kill(); } catch { /* already gone */ }
}

// Run codegraph with these arguments. A .mjs/.js stand-in runs with this Node; a real launcher goes through spawnPlan
// (a .cmd through cmd.exe). Resolves { code, stdout, stderr } on exit 0; rejects with a .code Error otherwise.
function execCodegraph(args, { timeout = 15000, signal, env = process.env, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const bin = findCodegraph(env);
    if (!bin) { reject(fail('not-installed')); return; }
    const script = /\.(mjs|cjs|js)$/i.test(bin);
    const plan = script ? { file: process.execPath, args: [bin, ...args], opts: {} } : spawnPlan(bin, args, env);
    let child;
    try { child = spawn(plan.file, plan.args, { ...plan.opts, env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { reject(fail('failed', e.message)); return; }
    let out = ''; let err = ''; let done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(v); };
    const onAbort = () => { killTree(child); finish(reject, fail('failed', 'stopped')); };
    const timer = setTimeout(() => { killTree(child); finish(reject, fail('failed', 'timed out')); }, timeout);
    if (signal) { if (signal.aborted) { onAbort(); return; } signal.addEventListener('abort', onAbort, { once: true }); }
    asText(child);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => finish(reject, fail('failed', e.message)));
    child.on('close', (code) => {
      if (code === 0) finish(resolve, { code, stdout: out, stderr: err });
      else finish(reject, fail('failed', (err || out).trim().split(/\r?\n/).slice(-6).join('\n').slice(0, 2000)));
    });
  });
}

function parseJson(text) {
  const s = String(text || '').trim();
  try { return JSON.parse(s); } catch { /* not the whole output */ }
  const line = s.split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop();
  try { return JSON.parse(line); } catch { return null; }
}

// The nearest folder at or above ws that holds a CodeGraph index, or '' (none, no folder, or an SSH project). An index
// is .codegraph/codegraph.db: the home folder's .codegraph/ is CodeGraph's own settings (daemons, telemetry), not one,
// and counting it would make every folder under home look indexed.
export function codegraphIndexRoot(ws) {
  if (!ws || isRemoteWs(ws)) return '';
  let dir = path.resolve(String(ws));
  for (;;) {
    try { if (fs.statSync(path.join(dir, '.codegraph', 'codegraph.db')).isFile()) return dir; } catch { /* not here */ }
    const up = path.dirname(dir);
    if (up === dir) return '';
    dir = up;
  }
}

// Why CodeGraph must not write an index into this folder ('' when it may): no folder, an SSH project, the home folder,
// a drive root.
function blockedFolder(ws) {
  if (!ws || !String(ws).trim()) return 'no-folder';
  if (isRemoteWs(ws)) return 'remote';
  const dir = path.resolve(String(ws));
  if (path.dirname(dir) === dir) return 'home'; // a drive root (C:\) or /
  if (dir.toLowerCase() === path.resolve(os.homedir()).toLowerCase()) return 'home';
  return '';
}
function guardFolder(ws) { const why = blockedFolder(ws); if (why) throw fail(why); }

// The folder the index buttons work on: the project's existing index (it may be in a folder above the chat's), or the
// chat's own folder for a new one. Checked like any folder CodeGraph writes into.
function targetFolder(ws) {
  guardFolder(ws);
  const root = codegraphIndexRoot(ws) || path.resolve(String(ws));
  guardFolder(root);
  return root;
}

// { found, version, command, project } for the page and `comedy codegraph`. project is null without a local folder,
// else the index's state (blocked: why a new index can't be made here). Read-only: never builds or removes anything.
export async function codegraphStatus(ws) {
  const bin = findCodegraph();
  if (!bin) return { found: false, version: '', command: '', project: null };
  const local = ws && !isRemoteWs(ws) ? path.resolve(String(ws)) : '';
  if (!local) {
    let version = '';
    try { version = (await execCodegraph(['--version'], { timeout: 15000 })).stdout.trim().split(/\s+/).pop() || ''; } catch { /* still installed */ }
    return { found: true, version, command: bin, project: null };
  }
  let j = null;
  try { j = parseJson((await execCodegraph(['status', '--json', local], { timeout: 15000 })).stdout); } catch { j = null; }
  const version = String(j?.version || '');
  const p = j?.pendingChanges || {};
  const indexed = !!j?.initialized;
  return {
    found: true, version, command: bin,
    project: {
      root: (indexed && j?.projectPath) || codegraphIndexRoot(local) || local,
      blocked: indexed ? '' : blockedFolder(local),
      indexed,
      lastIndexed: j?.lastIndexed || null,
      files: Number(j?.fileCount) || 0,
      nodes: Number(j?.nodeCount) || 0,
      languages: Array.isArray(j?.languages) ? j.languages : [],
      reindexRecommended: !!j?.index?.reindexRecommended,
      pending: (Number(p.added) || 0) + (Number(p.modified) || 0) + (Number(p.removed) || 0),
      rebuilding: !!j?.rebuildInProgress,
    },
  };
}

// Build or update the index (the user asked: a button or `comedy codegraph index`). A project without one gets
// init -y; an existing one is brought up to date with sync (only what changed), or rebuilt from scratch with index.
// At most 15 minutes; signal stops it. Returns the status afterwards.
export async function codegraphIndex(ws, { rebuild = false, signal } = {}) {
  const dir = targetFolder(ws);
  if (!findCodegraph()) throw fail('not-installed');
  const args = !codegraphIndexRoot(dir) ? ['init', '-y', dir] : rebuild ? ['index', dir] : ['sync', dir];
  await execCodegraph(args, { timeout: 15 * 60 * 1000, signal, cwd: dir });
  return codegraphStatus(ws);
}

// Remove the project's index (the user asked). Non-interactive: uninit -f. Nothing to remove: just the status.
export async function codegraphRemove(ws) {
  const dir = targetFolder(ws);
  if (!findCodegraph()) throw fail('not-installed');
  if (codegraphIndexRoot(dir)) await execCodegraph(['uninit', '-f', dir], { timeout: 60000, cwd: dir });
  return codegraphStatus(ws);
}
