// Custom top-level modes (roadmap Step 11.3): Markdown files that define a mode beside the built-in five
// (agent, goal, boost, plan, chat). One file per mode, in a project's .comedy/modes/ or yours in ~/.comedy/modes/
// (the project's win when two have the same name; built-in names cannot be replaced).
//
//   ---
//   name: docs-only
//   description: Writes documentation, never code
//   tools: read_file, search_files, write_file, edit_file, multi_edit   (leave out for every tool; globs work: write_*)
//   editPaths: "*.md", docs/**                                        (globs, or re:<pattern> / /pattern/i regexes)
//   preset: reads                                                     (default permission preset)
//   model: ollama:qwen2.5-coder:7b                                    (optional)
//   ---
//   You write and tidy documentation. Never change code.
//
// The body is the mode's extra system prompt. editPaths restricts which files the write tools may change
// (write_file, edit_file, multi_edit, apply_patch, notebook_edit), inside the working folder only; while it is
// set, commands (run_command, manage_task start, monitor) run only when the mode's tools list explicitly allows
// run_command, so a command cannot change what the file tools may not. The server enforces this on every tool call
// (modeToolProblem), the app and the CLI filter their tool lists with modeAllowsTool.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { frontMatter } from './rules.js';
import { callFiles } from '../public/filetools.js';
import { benchCommands } from '../public/benchtool.js';

export const BUILTIN_MODES = ['agent', 'goal', 'boost', 'plan', 'chat'];
const MODE_DIRS = [path.join('.comedy', 'modes')];
const PRESETS = ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'all'];
const WRITE_TOOLS = new Set(['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'notebook_edit']);

const toList = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim().replace(/^["']|["']$/g, '')).filter(Boolean);
const slug = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

export function parseMode(text, file, scope) {
  const { meta, body } = frontMatter(String(text || '').replace(/\r\n/g, '\n'));
  const name = slug(meta.name || path.basename(file).replace(/\.md$/i, ''));
  if (!name || BUILTIN_MODES.includes(name)) return null;
  const tools = toList(meta.tools || meta['allowed-tools']).filter((t, i, a) => a.indexOf(t) === i);
  const editPaths = toList(meta.editpaths || meta['edit-paths'] || meta.edit_paths);
  const preset = String(meta.preset || '').trim().toLowerCase();
  return {
    name,
    description: String(meta.description || body.split('\n').find((l) => l.trim() && !l.startsWith('#')) || '').trim().slice(0, 240),
    tools: tools.length ? tools : null,
    editPaths: editPaths.length ? editPaths : null,
    preset: PRESETS.includes(preset) ? preset : '',
    model: String(meta.model || '').trim(),
    body: body.trim().slice(0, 12000),
    path: file,
    scope,
  };
}

export function discoverModes(ws, { home = os.homedir() } = {}) {
  const out = new Map();
  const scan = (dir, scope) => {
    let names = [];
    try { names = fs.readdirSync(dir).filter((x) => /\.md$/i.test(x)).sort(); } catch { return; }
    for (const n of names) {
      try { const m = parseMode(fs.readFileSync(path.join(dir, n), 'utf8'), path.join(dir, n), scope); if (m) out.set(m.name, m); } catch { /* unreadable */ }
    }
  };
  for (const d of MODE_DIRS) scan(path.join(home, d), 'user');
  if (ws && !/^[a-z][a-z0-9+.-]*:\/\//i.test(String(ws)) && fs.existsSync(ws)) for (const d of MODE_DIRS) scan(path.join(path.resolve(ws), d), 'workspace');
  return [...out.values()];
}

// One custom mode by name (null for built-in names and unknown ones).
export function modeFor(ws, name, opts = {}) {
  const n = String(name || '').trim().toLowerCase();
  if (!n || BUILTIN_MODES.includes(n)) return null;
  return discoverModes(ws, opts).find((m) => m.name === n) || null;
}

// Glob -> RegExp. A tool glob ("write_*") matches the whole name; a path glob without a folder ("*.md") matches
// at any depth, like the rules files' own globs (lib/rules.js).
function globRe(glob, anyFolder = false) {
  let g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '');
  const noFolder = anyFolder && !g.includes('/');
  let out = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { i++; if (g[i + 1] === '/') { out += '(?:.*/)?'; i++; } else out += '.*'; }
    else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${noFolder ? '(^|/)' : '^'}${out}$`, 'i');
}

export function modeAllowsTool(mode, name) {
  if (!mode?.tools) return true;
  const n = String(name || '').toLowerCase();
  return mode.tools.some((t) => (/[*?]/.test(t) ? globRe(t).test(n) : t.toLowerCase() === n));
}

// An editPaths entry: "re:<pattern>" or "/pattern/flags" is a regex, anything else a glob.
function editPattern(entry) {
  const s = String(entry || '').trim();
  const m = /^re:([\s\S]+)$/.exec(s) || /^\/([\s\S]+)\/([a-z]*)$/.exec(s);
  if (m) { try { return new RegExp(m[1], m[2] || 'i'); } catch { return null; } }
  return s ? globRe(s, true) : null;
}

export function modeAllowsPath(mode, relPath, { local = true } = {}) {
  if (!mode?.editPaths) return true;
  const p = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p) return false;
  if (local && (p.startsWith('../') || p === '..' || p.startsWith('/') || /^[a-z]:\//i.test(p))) return false; // outside the working folder
  return mode.editPaths.some((e) => editPattern(e)?.test(p));
}

// The files a write tool would change (apply_patch names several).
function writeTargets(toolName, args) {
  if (toolName === 'apply_patch') {
    const out = [];
    const text = String(args?.patch || '');
    for (const m of text.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)) out.push((m[1] || m[2]).trim());
    let lastMinus = '';
    for (const line of text.split(/\r?\n/)) {
      const dm = /^--- (?:a\/)?(.+)$/.exec(line);
      if (dm) { lastMinus = dm[1].trim(); continue; }
      const dp = /^\+\+\+ (?:b\/)?(.+)$/.exec(line);
      if (dp) {
        const p = dp[1].trim();
        if (p === '/dev/null') { if (lastMinus && lastMinus !== '/dev/null') out.push(lastMinus); }
        else out.push(p);
        lastMinus = '';
      }
    }
    return out;
  }
  const p = String(args?.path || args?.folder || '').trim();
  return p ? [p] : [];
}
const isCommandCall = (toolName, args) => toolName === 'run_command' || (toolName === 'manage_task' && args?.action === 'start') || (toolName === 'monitor' && !!args?.command) || (toolName === 'benchmark' && benchCommands(args).length > 0);

// Why this call may not run in this mode ('' when it may). Built-in and unknown modes: no extra limits.
// ws may be a remote/WSL/container address: the allow-list still holds, paths are matched as written.
export function modeToolProblem(toolName, args, ws, modeName, opts = {}) {
  const mode = modeFor(ws, modeName, opts);
  if (!mode) return '';
  if (!modeAllowsTool(mode, toolName)) return `The custom mode "${mode.name}" does not allow ${toolName}. Its tools: ${mode.tools.join(', ')}. Work with those, or tell the user to switch mode (/mode).`;
  if (!mode.editPaths) return '';
  const local = !/^[a-z][a-z0-9+.-]*:\/\//i.test(String(ws || ''));
  if (isCommandCall(toolName, args) && !(mode.tools && modeAllowsTool(mode, 'run_command'))) {
    return `The custom mode "${mode.name}" restricts file edits to ${mode.editPaths.join(', ')} and does not allow run_command, so commands do not run here (a command could change other files). Tell the user.`;
  }
  const files = callFiles(toolName, args); // (move_file, edit_document and the like: public/filetools.js)
  if (WRITE_TOOLS.has(toolName) || files?.write.length) {
    for (const t of files ? files.write : writeTargets(toolName, args)) {
      const hasHome = t === '~' || /^~[\\/]/.test(t);
      const full = hasHome ? path.join(os.homedir(), t.slice(1)) : (local && ws) ? path.resolve(ws, t) : t;
      const rel = (local && ws) ? path.relative(path.resolve(ws), full).split(path.sep).join('/') : String(full).replace(/\\/g, '/');
      if (!modeAllowsPath(mode, rel, { local })) {
        return `The custom mode "${mode.name}" only lets file tools change ${mode.editPaths.join(', ')} inside the working folder. ${t} is outside that. Tell the user, or work on the files it allows.`;
      }
    }
  }
  return '';
}
