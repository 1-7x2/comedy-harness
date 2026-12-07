// Rules files: what every AI in a project is told to follow, found the way people keep them.
//
// From the most general to the most specific (a later one wins when they disagree, and the prompt says so):
//   0. Managed (your organization): COMEDY.md (or AGENTS.md / CLAUDE.md / GEMINI.md) and rules/*.md in the managed
//                                  folder (%ProgramData%\Comedy Harness, or /etc/comedy-harness); they can't be excluded
//   1. Yours, for every project:   ~/.comedy/COMEDY.md (or AGENTS.md), ~/.comedy/rules/*.md, Claude Code's own
//                                  ~/.claude/CLAUDE.md and ~/.claude/rules/*.md, and Gemini CLI's ~/.gemini/GEMINI.md
//   2. Folders above the project:  COMEDY.md / AGENTS.md / CLAUDE.md / GEMINI.md in each parent folder, up to home
//   3. The project:                COMEDY.md, AGENTS.md, CLAUDE.md, GEMINI.md, .comedy/COMEDY.md, .claude/CLAUDE.md,
//                                  .cursorrules, .windsurfrules, .github/copilot-instructions.md
//   4. Rule folders:               .agents/rules/*.md, .comedy/rules/*.md, .claude/rules/*.md, .cursor/rules/*.mdc
//   5. Your private notes:         COMEDY.local.md, AGENTS.local.md, CLAUDE.local.md (kept out of git, usually)
// A rules file can pull in another with a line "@path/to/file.md" (relative to it, or ~/...): it is added after
// the file, once, up to 4 levels deep. A file in a rule folder whose front matter has "paths:" (or "globs:") with
// glob patterns is not in the prompt: it is handed over with the first tool result that touches a matching file
// (lib/guard.js folderRules), like a sub-folder's own AGENTS.md. Cursor's "alwaysApply: true" keeps a rule in the
// prompt even when it also lists globs. Files with the same text are listed once (a
// CLAUDE.md that only says "@AGENTS.md" is not doubled). "excludes" (Settings: rules files to skip, as glob patterns
// like "**/legacy/CLAUDE.md" or a full path) leaves files out; managed ones stay.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export const RULE_NAMES = ['COMEDY.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
const PROJECT_FILES = ['COMEDY.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', path.join('.comedy', 'COMEDY.md'), path.join('.claude', 'CLAUDE.md'), '.cursorrules', '.windsurfrules', path.join('.github', 'copilot-instructions.md')];
const LOCAL_FILES = ['COMEDY.local.md', 'AGENTS.local.md', 'CLAUDE.local.md'];
const RULE_DIRS = [path.join('.agents', 'rules'), path.join('.comedy', 'rules'), path.join('.claude', 'rules'), path.join('.cursor', 'rules')];
const MAX_FILE = 200_000;
const MAX_TEXT = 12_000;

const read = (f) => { try { const st = fs.statSync(f); if (!st.isFile() || st.size > MAX_FILE) return null; return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const inside = (dir, f) => { const r = path.relative(path.resolve(dir), path.resolve(f)); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
const sig = (t) => crypto.createHash('sha1').update(String(t).replace(/\s+/g, ' ').trim().toLowerCase()).digest('hex');
const shown = (ws, f, home = os.homedir()) => {
  if (ws && inside(ws, f)) return path.relative(ws, f).split(path.sep).join('/') || path.basename(f);
  if (inside(home, f)) return `~/${path.relative(home, f).split(path.sep).join('/')}`;
  return f;
};

// Front matter: "paths:" / "globs:" as a list or a comma-separated line, and "description:".
export function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(text || ''));
  if (!m) return { meta: {}, body: String(text || '') };
  const meta = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    let val = kv[2].trim();
    if (!val) { // a YAML list on the next lines
      const items = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) items.push(lines[++i].replace(/^\s*-\s+/, '').trim());
      meta[key] = items.map((x) => x.replace(/^["']|["']$/g, ''));
      continue;
    }
    if (/^\[.*\]$/.test(val)) val = val.slice(1, -1);
    meta[key] = /^(paths|globs|applyto)$/.test(key) ? val.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : val.replace(/^["']|["']$/g, '');
  }
  return { meta, body: m[2] };
}

// "@file.md" imports, outside code: the files are read and added after the text, once each.
const IMPORT_RE = /(?:^|\s)@((?:~[\\/]|\.{1,2}[\\/]|[A-Za-z]:[\\/])?[\w.\-\\/]*?[\w-]\.(?:md|markdown|txt))(?=\s|$|[),.;:!?])/g;
function withImports(text, file, seen, depth = 0, found = { n: 0 }) {
  const parts = [];
  if (depth < 4) {
    const plain = String(text).replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    for (const m of plain.matchAll(IMPORT_RE)) {
      let target = m[1].trim();
      target = target.startsWith('~') ? path.join(os.homedir(), target.slice(2)) : path.resolve(path.dirname(file), target);
      const key = path.resolve(target).toLowerCase();
      if (seen.has(key)) continue;
      const body = read(target);
      if (body == null) continue;
      seen.add(key); found.n++;
      parts.push({ file: target, text: withImports(frontMatter(body).body, target, seen, depth + 1, found) });
    }
  }
  return [String(text).trim(), ...parts.map((p) => `(Imported from ${p.file}:)\n${p.text.trim()}`)].filter(Boolean).join('\n\n');
}

// Every rules file for a working folder, in order. Each: { id, name, path, scope, content, paths (globs) | null }.
export const MANAGED_DIR = () => process.env.COMEDY_MANAGED_DIR || (process.platform === 'win32' ? path.join(process.env.ProgramData || 'C:\\ProgramData', 'Comedy Harness') : '/etc/comedy-harness');
export function discoverRules(ws, { home = os.homedir(), managedDir = MANAGED_DIR(), excludes = [], workspaceTrusted = true } = {}) {
  const out = [];
  const seenFiles = new Set();
  const seenText = new Set();
  const skip = (Array.isArray(excludes) ? excludes : []).map(String).filter(Boolean).map((g) => (/^([A-Za-z]:[\\/]|[\\/])/.test(g) ? { abs: path.resolve(g).toLowerCase() } : { re: globRe(g) }));
  const excluded = (file) => {
    if (!skip.length) return false;
    const abs = path.resolve(file);
    const rel = ws ? path.relative(path.resolve(ws), abs).split(path.sep).join('/') : '';
    return skip.some((x) => (x.abs ? x.abs === abs.toLowerCase() : x.re.test(rel && !rel.startsWith('..') ? rel : abs.split(path.sep).join('/'))));
  };
  const add = (file, scope, { scopedOk = false } = {}) => {
    if (seenFiles.has(path.resolve(file).toLowerCase())) return;
    if (scope !== 'managed' && excluded(file)) return;
    const raw = read(file);
    if (raw == null || !raw.trim()) return;
    seenFiles.add(path.resolve(file).toLowerCase());
    const { meta, body } = frontMatter(raw);
    // Cursor's "alwaysApply: true" keeps a rule in the prompt even when it also lists globs.
    const globs = scopedOk && !/^(true|yes|1)$/i.test(String(meta.alwaysapply || '')) ? [...(meta.paths || []), ...(meta.globs || []), ...(meta.applyto || [])].filter(Boolean) : [];
    const found = { n: 0 };
    const content = withImports(body, file, seenFiles, 0, found).slice(0, MAX_TEXT);
    // A file that only imports files already listed ("@AGENTS.md" in CLAUDE.md) adds nothing.
    if (!content.trim() || (!found.n && !body.replace(IMPORT_RE, ' ').trim())) return;
    const key = sig(content);
    if (seenText.has(key)) return;
    seenText.add(key);
    out.push({ id: `file:${shown(ws, file, home)}`, name: shown(ws, file, home), path: file, scope, enabled: true, content, paths: globs.length ? globs : null, description: meta.description || '' });
  };
  const ruleDir = (dir, scope) => {
    let names = [];
    try { names = fs.readdirSync(dir).filter((x) => /\.(md|mdc)$/i.test(x)).sort(); } catch { return; }
    for (const n of names) add(path.join(dir, n), scope, { scopedOk: true });
  };
  // 0. Managed
  if (managedDir) {
    for (const n of RULE_NAMES) { const f = path.join(managedDir, n); if (fs.existsSync(f)) { add(f, 'managed'); break; } }
    ruleDir(path.join(managedDir, 'rules'), 'managed');
  }
  // 1. Yours (and Claude Code's own user files)
  const mine = path.join(home, '.comedy');
  for (const n of ['COMEDY.md', 'AGENTS.md']) { const f = path.join(mine, n); if (fs.existsSync(f)) { add(f, 'user'); break; } }
  ruleDir(path.join(mine, 'rules'), 'user');
  add(path.join(home, '.claude', 'CLAUDE.md'), 'user');
  ruleDir(path.join(home, '.claude', 'rules'), 'user');
  add(path.join(home, '.gemini', 'GEMINI.md'), 'user');
  const root = ws && fs.existsSync(ws) ? path.resolve(ws) : null;
  if (root) {
    // 2. The folders above, from the top down (inside the home folder: up to it; elsewhere: up to 5 levels)
    const above = [];
    for (let d = path.dirname(root), n = 0; d !== path.dirname(d) && n < 8; d = path.dirname(d), n++) {
      if (!inside(home, root) && n >= 5) break;
      above.unshift(d);
      if (same(d, home)) break;
    }
    for (const d of above) for (const n of RULE_NAMES) { const f = path.join(d, n); if (fs.existsSync(f)) { add(f, 'parent'); break; } }
    if (workspaceTrusted) {
      // 3. The project
      for (const n of PROJECT_FILES) add(path.join(root, n), 'workspace');
      // 4. Rule folders
      for (const d of RULE_DIRS) ruleDir(path.join(root, d), 'workspace');
      // 5. Private notes
      for (const n of LOCAL_FILES) add(path.join(root, n), 'local');
    }
  }
  return out;
}

const SCOPE_LABEL = { managed: 'rules your organization manages (they win over the others)', user: 'your rules for every project', parent: 'a folder above the project', workspace: 'the project', local: 'your private notes for this project' };
// The rules that go in the prompt (everything but the path-scoped ones), as one text, most general first.
export function rulesPromptText(rules, max = 24000) {
  const always = rules.filter((r) => r.enabled !== false && !r.paths);
  if (!always.length) return '';
  const text = always.map((r) => `From ${r.name} (${SCOPE_LABEL[r.scope] || r.scope}):\n${r.content.trim()}`).join('\n\n');
  return text.length > max ? `${text.slice(0, max)}\n…[rules cut short]` : text;
}

// Glob match for a path relative to the project ("src/**/*.ts", "*.md", "docs/**").
function globRe(glob) {
  let g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '');
  const anyFolder = !g.includes('/');
  let out = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { i++; if (g[i + 1] === '/') { out += '(?:.*/)?'; i++; } else out += '.*'; }
    else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') { const end = g.indexOf('}', i); if (end > i) { out += `(?:${g.slice(i + 1, end).split(',').map((x) => x.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('|')})`; i = end; } else out += '\\{'; }
    else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${anyFolder ? '(^|/)' : '^'}${out}$`, 'i');
}
// The path-scoped rules that cover this file (path relative to the project).
export function scopedRulesFor(rules, relPath) {
  const p = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p || p.startsWith('..')) return [];
  return rules.filter((r) => r.enabled !== false && r.paths && r.paths.some((g) => globRe(g).test(p)));
}
