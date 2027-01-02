// Permission rules: one line each, "deny|ask|allow Tool(pattern)", for the app, the server and the CLI alike.
//   deny read_file(**/.env)          never read a .env file, anywhere
//   deny edit_file(src/legacy/**)    never change that folder
//   ask run_command(git push*)       always ask before a push, even in Turbo
//   allow run_command(npm test)      run the tests without asking
//   deny web_fetch(domain:example.com)
//   ask mcp_github_*                 every tool of the "github" MCP server asks
// The tool name may use * (rea_*, mcp_github_*). Without (pattern) the rule covers every call of that tool. What the
// pattern is checked against depends on the tool: the command for run_command and manage_task, the path for file
// tools (relative to the working folder, or a full path), the address for web tools, the query for web_search.
// When several rules match, deny wins over ask, and ask over allow. Downloads still ask (the Download Guard), and an
// allow rule never lifts the Sandbox or the denylist.

import { searchList } from './searchwords.js';
import { allUrls } from './weburls.js';
import { parseShell, subcommandStrings } from './shellast.js';
import { addressOf, callFiles } from './filetools.js';

const FILE_TOOLS = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'multi_edit', 'notebook_edit', 'look_at_image', 'pick_color', 'read_image_text', 'detect_palette', 'package_app']);
const RULE_RE = /^\s*(deny|ask|allow)\s+([A-Za-z0-9_*]+)\s*(?:\((.*)\))?\s*$/i;

// "deny read_file(**/.env)" -> { decision: 'deny', tool: 'read_file', pattern: '**/.env', rule: 'read_file(**/.env)' }
export function parseRule(line) {
  const m = RULE_RE.exec(String(line || ''));
  if (!m) return null;
  const pattern = m[3] == null ? '' : m[3].trim();
  return { decision: m[1].toLowerCase(), tool: m[2], pattern, rule: pattern ? `${m[2]}(${pattern})` : m[2] };
}
export function parseRules(list) {
  return (Array.isArray(list) ? list : String(list || '').split(/\r?\n/)).map((x) => (typeof x === 'string' ? parseRule(x) : x?.tool ? x : parseRule(`${x?.decision || ''} ${x?.rule || ''}`))).filter(Boolean);
}
// The lines that are not rules, for the settings form to point out.
export const badRuleLines = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !parseRule(l));

const escRe = (s) => s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
// A glob for paths: ** any folders, * anything but a slash, ? one character. A pattern without a slash matches the
// name in any folder ("*.pem", ".env").
function globRe(glob) {
  let g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '');
  const anyFolder = !g.includes('/');
  let out = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      i++;
      if (g[i + 1] === '/') { out += '(?:.*/)?'; i++; } else out += '.*';
    }
    else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += escRe(c);
  }
  return new RegExp(`${anyFolder ? '(^|/)' : '^'}${out}$`, 'i');
}
const toolRe = (name) => new RegExp(`^${escRe(name).replace(/\*/g, '.*')}$`, 'i');
const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');

const PATCHED = /^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm;
// What a call's pattern is checked against: [values]. (More than one: apply_patch touches several files.)
const inside = (p, ws) => { const full = norm(p); const root = norm(ws).toLowerCase(); return root && full.toLowerCase().startsWith(`${root}/`) ? full.slice(root.length + 1) : full; };
function subjects(toolName, args = {}, ws = '') {
  if (toolName === 'run_command' || toolName === 'manage_task') return [String(args.command || '')];
  if (toolName === 'web_fetch') { const list = allUrls(args); return list.length ? list : ['']; }
  if (toolName === 'web_interact') return [String(args.url || '')];
  if (toolName === 'web_search') { const list = searchList(args); return list.length ? list : ['']; }
  if (toolName === 'find_images') return [String(args.query || '')];
  if (toolName === 'http_request') return [String(args.url || '')];
  const rel = (p) => inside(p, ws);
  const files = callFiles(toolName, args); if (files) return [...new Set([...files.read, ...files.write])].map(rel).concat(addressOf(toolName, args) || []);
  if (FILE_TOOLS.has(toolName)) return [rel(args.path || args.folder || args.image || '.')];
  if (toolName === 'apply_patch') return [...String(args.patch || '').matchAll(PATCHED)].map((m) => rel((m[1] || m[2] || m[3]).trim()));
  return [''];
}
// A rule that forbids changing or reading some files ("deny edit_file(src/legacy/**)") holds for every tool that does it: the
// server asks this for each call, beside matchRule. A rule without a pattern is about that tool alone.
const WRITES = ['write_file', 'edit_file', 'multi_edit', 'notebook_edit', 'apply_patch']; const READS = ['read_file', 'search_files', 'look_at_image', 'read_image_text', 'pick_color', 'detect_palette'];
export function fileDenied(rules, toolName, args, ws) {
  const kind = [WRITES, READS].find((k) => k.includes(toolName)); if (!kind) return null; const files = subjects(toolName, args || {}, ws);
  return parseRules(rules).find((r) => r.decision === 'deny' && r.pattern && kind.some((t) => toolRe(r.tool).test(t)) && files.some((f) => globRe(r.pattern).test(norm(f)))) || null;
}
function singleCommandHits(pattern, value) {
  if (!pattern) return true;
  const cmd = String(value || '').trim().toLowerCase();
  const p = pattern.replace(/:\*$/, '*').toLowerCase();
  return new RegExp(`^${escRe(p).replace(/\*/g, '.*')}$`, 's').test(cmd) || (!p.includes('*') && cmd === p);
}
function subHits(pattern, sub) {
  if (!pattern) return true;
  return singleCommandHits(pattern, sub.text)
    || (!!sub.canonicalText && singleCommandHits(pattern, sub.canonicalText))
    || (!!sub.raw && singleCommandHits(pattern, sub.raw));
}
function patternHits(toolName, pattern, value) {
  if (!pattern) return true;
  if (toolName === 'run_command' || toolName === 'manage_task') return singleCommandHits(pattern, value);
  if (toolName === 'web_fetch' || toolName === 'web_interact' || toolName === 'http_request' || (toolName === 'create_pdf' && /^https?:/i.test(value))) {
    let host = '';
    try { host = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`).hostname.toLowerCase(); } catch { /* not an address */ }
    const d = /^domain:(.+)$/i.exec(pattern);
    if (d) { const want = d[1].trim().toLowerCase().replace(/^\*\./, ''); return !!host && (host === want || host.endsWith(`.${want}`)); }
    return new RegExp(`^${escRe(pattern).replace(/\*/g, '.*')}$`, 'i').test(value);
  }
  if (toolName === 'web_search' || toolName === 'find_images') return new RegExp(escRe(pattern).replace(/\*/g, '.*'), 'i').test(value);
  return globRe(pattern).test(norm(value));
}
const RANK = { deny: 3, ask: 2, allow: 1 };
// The strongest rule that matches this call, or null.
// For run_command/manage_task, evaluates every parsed subcommand (Step 36) with the raw string check as backstop:
//   - deny/ask hits if ANY parsed subcommand (or the raw command) matches.
//   - allow hits only if EVERY parsed subcommand is allowed (and has no unmentioned output redirection).
export function matchRule(rules, toolName, args, ws) {
  const parsedList = parseRules(rules).filter((r) => toolRe(r.tool).test(toolName));
  // A rule that forbids reading or changing a file holds for every tool that does: a copy of .env could be read, too.
  const files = callFiles(toolName, args);
  if (files) {
    const denies = parseRules(rules).filter((r) => r.decision === 'deny');
    const hit = (tools, list) => denies.find((r) => tools.some((t) => toolRe(r.tool).test(t)) && list.some((p) => !r.pattern || globRe(r.pattern).test(norm(inside(p, ws)))));
    const no = hit(['read_file'], [...files.read, ...(toolName === 'move_file' ? files.write : [])]) || hit(['write_file', 'edit_file'], files.write); if (no) return no;
  }
  if (!parsedList.length) return null;
  if (toolName === 'run_command' || (toolName === 'manage_task' && args?.command)) {
    const rawCmd = String(args?.command || '');
    const ast = parseShell(rawCmd);
    const subs = subcommandStrings(ast);
    let best = null;
    for (const r of parsedList) {
      if (r.decision === 'allow') continue;
      const hit = !r.pattern || singleCommandHits(r.pattern, rawCmd) || subs.some((s) => subHits(r.pattern, s));
      if (hit && (!best || RANK[r.decision] > RANK[best.decision])) best = r;
    }
    if (best) return best;
    const allows = parsedList.filter((r) => r.decision === 'allow');
    if (!allows.length) return null;
    const wildcardAllow = allows.find((r) => !r.pattern);
    if (wildcardAllow) return wildcardAllow;
    if (!subs.length) return allows.find((r) => singleCommandHits(r.pattern, rawCmd)) || null;
    if (!ast.complete) return null;
    const hasOutRedir = subs.some((s) => (s.redirections || []).some((rd) => /^([1*]?>>?|&>>?)$/.test(rd.op)));
    let matchedAllow = null;
    for (const s of subs) {
      const hit = allows.find((r) => (!hasOutRedir || r.pattern.includes('>')) && subHits(r.pattern, s));
      if (!hit) return null;
      if (!matchedAllow) matchedAllow = hit;
    }
    return matchedAllow;
  }
  let best = null;
  for (const r of parsedList) {
    const vals = subjects(toolName, args, ws);
    // (a patch of several files is allowed when all of them are)
    if (!vals[r.decision === 'allow' ? 'every' : 'some']((v) => patternHits(toolName, r.pattern, v))) continue;
    if (!best || RANK[r.decision] > RANK[best.decision]) best = r;
  }
  return best;
}
