// Detect local IDEs/editors and register (or unregister) Comedy Harness as an ACP agent in each one's config.
// Supports Zed, JetBrains/Android Studio, Windsurf/Devin Desktop, the VS Code family (via formulahendry.acp-client),
// Obsidian (via the agent-client community plugin), and T3 Code across Windows, Linux and macOS.
// Comments and trailing commas in JSONC settings are preserved via a zero-dependency surgical JSONC editor.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_NAME = 'Comedy Harness';
const DEFAULT_ID = 'comedy-harness';
const VSCODE_EXT = 'formulahendry.acp-client';
const OBSIDIAN_PLUGIN = 'agent-client';
const WINDSURF_NOTE = 'Reload with "Reload ACP Connections" in Windsurf.';
const OBSIDIAN_NOTE = 'Install the Agent Client community plugin in Obsidian to connect';
// Where the Agent Client plugin's release files come from (the same files Obsidian's own installer fetches).
const OBSIDIAN_PLUGIN_REPO = 'rait-09/obsidian-agent-client';
const OBSIDIAN_PLUGIN_FILES = ['manifest.json', 'main.js', 'styles.css'];
const T3CODE_NOTE = 'T3 Code picks Comedy Harness up by itself within a few seconds (no restart).';

// Private folders ("DO NOT READ", "Don't read", etc.) are never inspected or touched for Obsidian vaults.
const PRIVATE_DIR = /^(?:do\s*not|don[’']?t|dont|never|no)[\s_-]*(?:read|open|touch|look|ai)\b/i;
const DO_NOT_READ = /\bdo[\s_-]*not[\s_-]*read\b/i;

const VSCODE_APPS = [
  { id: 'vscode', name: 'VS Code', folder: 'Code', cli: 'code', extDir: '.vscode', winDirs: ['Microsoft VS Code', 'Code'], macApps: ['Visual Studio Code', 'Code'] },
  { id: 'vscode-insiders', name: 'VS Code Insiders', folder: 'Code - Insiders', cli: 'code-insiders', extDir: '.vscode-insiders', winDirs: ['Microsoft VS Code Insiders', 'Code - Insiders'], macApps: ['Visual Studio Code - Insiders', 'Code - Insiders'] },
  { id: 'vscodium', name: 'VSCodium', folder: 'VSCodium', cli: 'codium', extDir: '.vscode-oss', winDirs: ['VSCodium'], macApps: ['VSCodium'] },
  { id: 'cursor', name: 'Cursor', folder: 'Cursor', cli: 'cursor', extDir: '.cursor', winDirs: ['Cursor', 'cursor'], macApps: ['Cursor'], verifyVersion: true },
  { id: 'kiro', name: 'Kiro', folder: 'Kiro', cli: 'kiro', extDir: '.kiro', winDirs: ['Kiro'], macApps: ['Kiro'] },
  { id: 'trae', name: 'Trae', folder: 'Trae', cli: 'trae', extDir: '.trae', winDirs: ['Trae'], macApps: ['Trae'] },
  { id: 'antigravity', name: 'Antigravity', folder: 'Antigravity', cli: 'antigravity', extDir: '.antigravity', winDirs: ['Antigravity'], macApps: ['Antigravity'] },
  { id: 'antigravity-ide', name: 'Antigravity IDE', folder: 'Antigravity IDE', cli: 'antigravity-ide', altCli: 'antigravity', extDir: '.antigravity-ide', altExtDirs: ['.antigravityide'], winDirs: ['Antigravity IDE'], macApps: ['Antigravity IDE'] },
];

// ------------------------------------------------------------------ spec & process runner
const resolveIfRel = (p) => (!p || /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('/') || p.startsWith('\\\\') ? (p || '') : path.resolve(p));
const normAgent = (a) => ({ id: a?.id || DEFAULT_ID, name: a?.name || DEFAULT_NAME, command: a?.command || '', args: Array.isArray(a?.args) ? [...a.args] : [], env: {} });
const quoteWin = (s) => (/[\s"&|<>^()]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));
// The ACP Client extension (VS Code, Antigravity IDE, Cursor…) starts agents on Windows with spawn(command, args,
// { shell: true }): Node joins them with plain spaces for cmd.exe, so "C:\Program Files\nodejs\node.exe" breaks at
// the space. There the entry carries its own quotes; elsewhere the extension quotes each part itself.
const vscodeEntry = (s, platform) => (platform === 'win32'
  ? { command: quoteWin(s.command), args: s.args.map(quoteWin), env: {} }
  : { command: s.command, args: s.args, env: {} });

export function agentSpec({ nodePath, cliPath, name = DEFAULT_NAME, id = DEFAULT_ID } = {}) {
  return { id, name, command: resolveIfRel(nodePath || process.execPath), args: [resolveIfRel(cliPath || path.resolve(HERE, '..', 'cli.js')), 'acp'], env: {} };
}

function defaultRun(cmd, args = [], { timeout = 5000 } = {}) { // (2 seconds were too short on a busy PC: an editor that is there counted as missing)
  return new Promise((resolve) => {
    let child; let done = false; let stdout = '';
    const finish = (code) => { if (!done) { done = true; clearTimeout(timer); resolve({ code: typeof code === 'number' ? code : -1, stdout }); } };
    const timer = setTimeout(() => { try { child?.kill(); } catch { /* gone */ } finish(-1); }, timeout);
    try {
      // On Windows, .cmd/.bat wrappers require shell: true; pass a quoted line to handle spaces cleanly.
      const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(String(cmd || ''));
      child = useShell
        ? spawn([quoteWin(cmd), ...(args || []).map(quoteWin)].join(' '), { shell: true, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
        : spawn(cmd, args || [], { shell: false, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    } catch { finish(-1); return; }
    child.stdout?.on('data', (d) => { if (stdout.length < 65536) stdout += d.toString('utf8'); });
    child.on('error', () => finish(-1));
    child.on('close', finish);
  });
}

// ------------------------------------------------------------------ filesystem & env helpers
function getEnv(env, key, platform) {
  if (!env) return '';
  if (env[key] !== undefined) return String(env[key]);
  if (platform !== 'win32') return '';
  const hit = Object.keys(env).find((k) => k.toLowerCase() === key.toLowerCase() && env[k] !== undefined);
  return hit ? String(env[hit]) : '';
}

// Split PATH safely even when a Windows test simulates POSIX with a drive-letter temp path.
function splitPathEnv(raw, platform) {
  if (!raw) return [];
  if (platform === 'win32' || raw.includes(';')) return raw.split(';').map((s) => s.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  const out = [];
  for (let s = 0, i = 0; i <= raw.length; i++) {
    if (i < raw.length && raw[i] !== ':') continue;
    if (i === s + 1 && /[a-zA-Z]/.test(raw[s]) && (raw[i + 1] === '\\' || raw[i + 1] === '/')) continue;
    const part = raw.slice(s, i).trim();
    if (part) out.push(part);
    s = i + 1;
  }
  return out;
}

const statKind = (p) => { try { const s = fs.statSync(p); return s.isDirectory() ? 'dir' : s.isFile() ? 'file' : ''; } catch { return ''; } };
const dirExists = (p) => statKind(p) === 'dir';
const fileExists = (p) => statKind(p) === 'file';
const stripBom = (s) => (s.startsWith('\uFEFF') ? s.slice(1) : s);
const hasPrivateDir = (p) => String(p || '').split(/[\\/]+/).some((seg) => PRIVATE_DIR.test(seg) || DO_NOT_READ.test(seg));
const t3Key = (id) => `acpRegistry_${String(id || DEFAULT_ID).replace(/[^a-zA-Z0-9]+/g, '_')}`;
const arraysEq = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
const readText = (f) => { try { return { existed: true, text: fs.readFileSync(f, 'utf8') }; } catch (e) { if (e?.code === 'ENOENT') return { existed: false, text: '' }; throw e; } };

function deepEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

function findAllOnPath(names, env, platform) {
  const dirs = splitPathEnv(getEnv(env, 'PATH', platform), platform);
  const exts = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  const out = []; const seen = new Set();
  for (const dir of dirs) for (const name of names) for (const ext of exts) {
    const c = path.join(dir, name.includes('.') ? name : `${name}${ext}`);
    const k = platform === 'win32' ? c.toLowerCase() : c;
    if (!seen.has(k) && fileExists(c)) { seen.add(k); out.push(c); }
  }
  return out;
}

// On Windows, skip Zed nightly/preview installs based on the nearest parent folder containing "zed".
function isNightlyZed(filePath) {
  const pm = /[\\]/.test(filePath) ? path.win32 : path;
  for (let dir = pm.dirname(filePath); dir && dir !== pm.dirname(dir); dir = pm.dirname(dir)) {
    const base = pm.basename(dir);
    if (/zed/i.test(base)) return /nightly|preview/i.test(base);
  }
  return false;
}

// ------------------------------------------------------------------ JSONC parser & surgical editor
const RE_TRIVIA = /[ \t\r\n]+|\/\/[^\n]*|\/\*[\s\S]*?\*\//y;
const RE_STR = /"(?:\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})|[^\x00-\x1f"\\])*"/y;
const RE_NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![a-zA-Z0-9_.])/y;
const RE_LIT = /(?:true|false|null)(?![a-zA-Z0-9_$])/y;

function tokenizeJsonc(text) {
  const tokens = [];
  let i = text.startsWith('\uFEFF') ? 1 : 0;
  while (i < text.length) {
    RE_TRIVIA.lastIndex = i;
    if (RE_TRIVIA.exec(text)) { i = RE_TRIVIA.lastIndex; continue; }
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '*') throw new SyntaxError('Unterminated block comment in JSONC');
    if ('{}[]:,'.includes(ch)) { tokens.push({ type: 'punct', value: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === '"') {
      RE_STR.lastIndex = i; const m = RE_STR.exec(text);
      if (!m) throw new SyntaxError(`Invalid or unterminated string at offset ${i}`);
      tokens.push({ type: 'string', value: JSON.parse(m[0]), start: i, end: RE_STR.lastIndex });
      i = RE_STR.lastIndex; continue;
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      RE_NUM.lastIndex = i; const m = RE_NUM.exec(text);
      if (!m) throw new SyntaxError(`Invalid number at offset ${i}`);
      tokens.push({ type: 'number', value: Number(m[0]), start: i, end: RE_NUM.lastIndex });
      i = RE_NUM.lastIndex; continue;
    }
    RE_LIT.lastIndex = i; const lit = RE_LIT.exec(text);
    if (lit) { tokens.push({ type: 'literal', value: lit[0] === 'true' ? true : lit[0] === 'false' ? false : null, start: i, end: RE_LIT.lastIndex }); i = RE_LIT.lastIndex; continue; }
    throw new SyntaxError(`Unexpected token "${ch}" at offset ${i}`);
  }
  return tokens;
}

function parseJsonc(text) {
  const tokens = tokenizeJsonc(text);
  if (!tokens.length) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const isP = (t, v) => t?.type === 'punct' && t.value === v;
  const parseVal = () => {
    const t = peek();
    if (!t) throw new SyntaxError('Unexpected end of JSONC');
    if (isP(t, '{')) return parseObj();
    if (isP(t, '[')) return parseArr();
    if (t.type !== 'punct') { next(); return { type: 'primitive', start: t.start, end: t.end, value: t.value }; }
    throw new SyntaxError(`Unexpected token "${t.value}" at offset ${t.start}`);
  };
  const parseObj = () => {
    const open = next(); const props = [];
    while (peek() && !isP(peek(), '}')) {
      const k = next();
      if (k?.type !== 'string') throw new SyntaxError(`Expected property name at offset ${k?.start ?? text.length}`);
      if (!isP(next(), ':')) throw new SyntaxError(`Expected ":" after "${k.value}"`);
      const value = parseVal();
      const commaToken = isP(peek(), ',') ? next() : null;
      if (!commaToken && !isP(peek(), '}')) throw new SyntaxError(`Expected "," or "}" at offset ${peek()?.start ?? text.length}`);
      props.push({ key: k.value, keyStart: k.start, value, end: value.end, commaToken });
    }
    const close = next();
    if (!isP(close, '}')) throw new SyntaxError('Unterminated object in JSONC');
    return { type: 'object', start: open.start, end: close.end, openBrace: open.start, closeBrace: close.start, props };
  };
  const parseArr = () => {
    const open = next(); const items = [];
    while (peek() && !isP(peek(), ']')) {
      items.push(parseVal());
      if (isP(peek(), ',')) next();
      else if (!isP(peek(), ']')) throw new SyntaxError(`Expected "," or "]" at offset ${peek()?.start ?? text.length}`);
    }
    const close = next();
    if (!isP(close, ']')) throw new SyntaxError('Unterminated array in JSONC');
    return { type: 'array', start: open.start, end: close.end, items };
  };
  const root = parseVal();
  if (pos !== tokens.length) throw new SyntaxError(`Unexpected trailing token "${tokens[pos].value}"`);
  return root;
}

const astToValue = (n) => (!n ? undefined : n.type === 'primitive' ? n.value : n.type === 'array' ? n.items.map(astToValue) : Object.fromEntries(n.props.map((p) => [p.key, astToValue(p.value)])));
const detectEol = (s) => (s.includes('\r\n') ? '\r\n' : '\n');
const lineStartOf = (s, pos) => { const nl = s.lastIndexOf('\n', pos - 1); return nl === -1 ? 0 : nl + 1; };
const lineIndentAt = (s, pos) => (/^[ \t]*/.exec(s.slice(lineStartOf(s, pos), pos))?.[0] || '');
const hasNonWs = (s) => !/^[ \t\r\n]*$/.test(s);
const wrapNested = (keys, val) => keys.reduceRight((acc, k) => ({ [k]: acc }), val);
const fmtVal = (v, unit, base, eol) => JSON.stringify(v, null, unit).split('\n').map((l, i) => (i === 0 ? l : `${base}${l}`)).join(eol);
const findProp = (obj, key) => { for (let i = obj.props.length - 1; i >= 0; i--) if (obj.props[i].key === key) return { prop: obj.props[i], index: i }; return null; };

function detectIndent(text, ast) {
  for (const p of ast?.type === 'object' ? ast.props : []) {
    const pre = text.slice(lineStartOf(text, p.keyStart), p.keyStart);
    if (/^\t+$/.test(pre)) return '\t';
    if (/^ +$/.test(pre)) return pre;
  }
  let best = null;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:\*|$)/.test(line)) continue;
    if (line.startsWith('\t')) return '\t';
    const m = /^( +)\S/.exec(line);
    if (m && (!best || m[1].length < best.length)) best = m[1];
  }
  return best || '  ';
}

function jsoncSetPath(text, keyPath, value) {
  if (!Array.isArray(keyPath) || !keyPath.length) throw new Error('keyPath must be a non-empty array');
  const src = String(text ?? '');
  const eol = detectEol(src);
  const ast = parseJsonc(src);
  if (!ast) {
    const body = `${fmtVal(wrapNested(keyPath, value), '  ', '', eol)}${eol}`;
    return hasNonWs(stripBom(src)) ? `${src.endsWith('\n') ? src : `${src}${eol}`}${body}` : body;
  }
  if (ast.type !== 'object') throw new SyntaxError('JSONC root must be an object');
  const unit = detectIndent(src, ast);
  let curr = ast;
  for (let d = 0; d < keyPath.length; d++) {
    const key = keyPath[d];
    const hit = findProp(curr, key);
    if (hit) {
      const { prop } = hit;
      if (d < keyPath.length - 1 && prop.value.type === 'object') { curr = prop.value; continue; }
      const base = /^[ \t]*$/.test(src.slice(lineStartOf(src, prop.keyStart), prop.keyStart)) ? lineIndentAt(src, prop.keyStart) : unit.repeat(d + 1);
      const val = d === keyPath.length - 1 ? value : wrapNested(keyPath.slice(d + 1), value);
      return src.slice(0, prop.value.start) + fmtVal(val, unit, base, eol) + src.slice(prop.value.end);
    }
    // Insert missing property while preserving surrounding comments, indentation, and trailing-comma style.
    const val = d === keyPath.length - 1 ? value : wrapNested(keyPath.slice(d + 1), value);
    const objIndent = lineIndentAt(src, curr.openBrace);
    const lastPre = curr.props.length ? src.slice(lineStartOf(src, curr.props.at(-1).keyStart), curr.props.at(-1).keyStart) : '';
    const propIndent = curr.props.length && /^[ \t]*$/.test(lastPre) && (lastPre.length > 0 || d === 0) ? (lastPre || `${objIndent}${unit}`) : `${objIndent}${unit}`;
    const entry = `${JSON.stringify(key)}: ${fmtVal(val, unit, propIndent, eol)}`;

    if (!curr.props.length) {
      if (!hasNonWs(src.slice(curr.openBrace + 1, curr.closeBrace))) {
        return `${src.slice(0, curr.openBrace)}{${eol}${propIndent}${entry}${eol}${objIndent}}${src.slice(curr.closeBrace + 1)}`;
      }
      let at = curr.closeBrace;
      while (at > curr.openBrace + 1 && /[ \t]/.test(src[at - 1])) at--;
      return src[at - 1] === '\n'
        ? `${src.slice(0, at)}${propIndent}${entry}${eol}${src.slice(at)}`
        : `${src.slice(0, at)}${eol}${propIndent}${entry}${eol}${objIndent}${src.slice(curr.closeBrace)}`;
    }
    const last = curr.props.at(-1);
    const trailing = last.commaToken ? ',' : '';
    let at = curr.closeBrace;
    while (at > last.end && /[ \t]/.test(src[at - 1])) at--;
    const onNl = at > 0 && src[at - 1] === '\n';
    const ins = onNl ? `${propIndent}${entry}${trailing}${eol}` : `${eol}${propIndent}${entry}${trailing}${eol}${objIndent}`;
    const rest = src.slice(onNl ? at : curr.closeBrace);
    return last.commaToken ? `${src.slice(0, at)}${ins}${rest}` : `${src.slice(0, last.end)},${src.slice(last.end, at)}${ins}${rest}`;
  }
  return src;
}

function jsoncDeletePath(text, keyPath) {
  if (!Array.isArray(keyPath) || !keyPath.length) throw new Error('keyPath must be a non-empty array');
  const src = String(text ?? '');
  const ast = parseJsonc(src);
  if (!ast) return src;
  if (ast.type !== 'object') throw new SyntaxError('JSONC root must be an object');
  let curr = ast;
  for (let d = 0; d < keyPath.length - 1; d++) {
    const hit = findProp(curr, keyPath[d]);
    if (!hit || hit.prop.value.type !== 'object') return src;
    curr = hit.prop.value;
  }
  const hit = findProp(curr, keyPath.at(-1));
  if (!hit) return src;
  const { prop, index } = hit;
  const isOnly = curr.props.length === 1;
  const isLast = index === curr.props.length - 1;
  const propEnd = prop.commaToken ? prop.commaToken.end : prop.end;
  if (isOnly && !hasNonWs(src.slice(curr.openBrace + 1, prop.keyStart)) && !hasNonWs(src.slice(propEnd, curr.closeBrace))) {
    return `${src.slice(0, curr.openBrace)}{}${src.slice(curr.closeBrace + 1)}`;
  }
  const ls = lineStartOf(src, prop.keyStart);
  const wsBefore = /^[ \t]*$/.test(src.slice(ls, prop.keyStart));
  let afterIdx = propEnd;
  while (afterIdx < src.length && /[ \t]/.test(src[afterIdx])) afterIdx++;
  const eolLen = src[afterIdx] === '\r' && src[afterIdx + 1] === '\n' ? 2 : src[afterIdx] === '\n' ? 1 : 0;

  let delStart = prop.keyStart; let delEnd = propEnd;
  if (wsBefore && eolLen > 0) { delStart = ls; delEnd = afterIdx + eolLen; }
  else if (wsBefore) { delStart = src[afterIdx] === '/' ? prop.keyStart : ls; delEnd = src[afterIdx] === '/' ? afterIdx : propEnd; }
  else if (!isLast) { delEnd = afterIdx; }

  // Dropping the last entry without a trailing comma also removes the preceding comma.
  if (isLast && !isOnly && !prop.commaToken) {
    const prev = curr.props[index - 1].commaToken;
    if (!wsBefore) while (delStart > prev.end && /[ \t]/.test(src[delStart - 1])) delStart--;
    return src.slice(0, prev.start) + src.slice(prev.end, delStart) + src.slice(delEnd);
  }
  return src.slice(0, delStart) + src.slice(delEnd);
}

// ------------------------------------------------------------------ backup, atomic write & file editors
async function commitWrite(filePath, content, existed, dryRun) {
  if (dryRun) return null;
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  let backup = null;
  if (existed) {
    const bp = `${filePath}.comedy-backup`;
    if (!fs.existsSync(bp)) { await fsp.copyFile(filePath, bp); backup = bp; }
  }
  const tmp = `${filePath}.tmp-${crypto.randomBytes(6).toString('hex')}`;
  try { await fsp.writeFile(tmp, content, 'utf8'); await fsp.rename(tmp, filePath); }
  catch (err) { await fsp.unlink(tmp).catch(() => {}); throw err; }
  return backup;
}

function planJsonc(filePath, keyPath, desired, remove) {
  const { existed, text: before } = readText(filePath);
  if (remove && !existed) return { ok: true, existed, changed: false, before, after: before };
  let ast;
  try { ast = parseJsonc(before); } catch (e) { return { ok: false, existed, changed: false, before, after: before, message: `${filePath} couldn’t be read: ${e.message}` }; }
  if (ast && ast.type !== 'object') return { ok: false, existed, changed: false, before, after: before, message: `${filePath} couldn’t be read: it isn’t a settings file` };
  let cur = ast ? astToValue(ast) : {};
  for (const k of keyPath) cur = cur && typeof cur === 'object' ? cur[k] : undefined;
  if (remove) {
    const after = cur === undefined ? before : jsoncDeletePath(before, keyPath);
    return { ok: true, existed, changed: after !== before, before, after };
  }
  if (existed && deepEqual(cur, desired)) return { ok: true, existed, changed: false, before, after: before };
  const after = jsoncSetPath(before, keyPath, desired);
  return { ok: true, existed, changed: after !== before, before, after };
}

async function applyJsoncFiles(files, keyPath, desired, remove, dryRun, label) {
  const plans = files.map((file) => ({ file, ...planJsonc(file, keyPath, desired, remove) }));
  const bad = plans.find((p) => !p.ok);
  if (bad) return { ok: false, changed: false, file: bad.file, backup: null, before: bad.before, after: bad.before, message: bad.message };
  const changed = plans.some((p) => p.changed);
  let backup = null;
  for (let i = 0; i < plans.length; i++) {
    if (!plans[i].changed) continue;
    const b = await commitWrite(plans[i].file, plans[i].after, plans[i].existed, dryRun);
    if (i === 0) backup = b;
  }
  const p0 = plans[0];
  const message = !changed ? (remove ? 'Not registered' : 'Already up to date') : dryRun ? `Dry run: would update ${p0.file}` : remove ? `Removed ${label} from ${p0.file}` : `Registered ${label} in ${p0.file}`;
  return { ok: true, changed, file: p0.file, backup, before: p0.before, after: p0.after, message };
}

async function editPlainJson(filePath, mutator, dryRun) {
  const { existed, text: before } = readText(filePath);
  const hadBom = before.startsWith('\uFEFF');
  const clean = stripBom(before);
  let data = {};
  if (existed && clean.trim()) {
    try { data = JSON.parse(clean); } catch (e) { return { ok: false, changed: false, file: filePath, backup: null, before, after: before, message: `${filePath} couldn’t be read: ${e.message}` }; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, changed: false, file: filePath, backup: null, before, after: before, message: `${filePath} couldn’t be read: it isn’t a settings file` };
  }
  const res = mutator(data, existed);
  if (res?.ok === false) return { ok: false, changed: false, file: filePath, backup: null, before, after: before, message: res.message };
  // Plain JSON files are always written UTF-8 without BOM; strip an existing BOM on register.
  if (!res?.changed && !(res?.stripBom && hadBom)) return { ok: true, changed: false, file: filePath, backup: null, before, after: before, message: res?.message || 'Already up to date' };
  const after = `${JSON.stringify(data, null, 2)}\n`;
  const backup = await commitWrite(filePath, after, existed, dryRun);
  return { ok: true, changed: true, file: filePath, backup, before, after, message: dryRun ? `Dry run: would update ${filePath}` : (res?.message || `Updated ${filePath}`) };
}

function editPlainMap(filePath, parentKey, entryKey, entryOrNull, dryRun, label) {
  return editPlainJson(filePath, (data, existed) => {
    const bag = data[parentKey];
    if (entryOrNull === null) {
      if (!existed || !bag || typeof bag !== 'object' || Array.isArray(bag) || !Object.prototype.hasOwnProperty.call(bag, entryKey)) return { changed: false, message: 'Not registered' };
      delete bag[entryKey];
      return { changed: true, message: `Removed ${label} from ${filePath}` };
    }
    if (bag !== undefined && (!bag || typeof bag !== 'object' || Array.isArray(bag))) return { ok: false, message: `“${parentKey}” in ${filePath} isn’t a list of settings, so nothing was changed.` };
    data[parentKey] ||= {};
    if (existed && deepEqual(data[parentKey][entryKey], entryOrNull)) return { changed: false, stripBom: true, message: 'Already up to date' };
    data[parentKey][entryKey] = entryOrNull;
    return { changed: true, stripBom: true, message: `Registered ${label} in ${filePath}` };
  }, dryRun);
}

// ------------------------------------------------------------------ VS Code helpers & status inspection
function findVsCodeProfiles(configPath) {
  const dir = configPath ? path.join(path.dirname(configPath), 'profiles') : '';
  if (!dir || !dirExists(dir)) return [];
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name, 'settings.json')).filter(fileExists).sort(); } catch { return []; }
}

function findVsCodeCli(app, ctx) {
  const onPath = findAllOnPath([app.cli].filter(Boolean), ctx.env, ctx.platform)[0];
  if (onPath) return onPath;
  const clis = [app.cli, app.altCli].filter(Boolean);
  if (ctx.platform === 'win32') {
    const pf = getEnv(ctx.env, 'ProgramFiles', ctx.platform) || (ctx.isDefaultEnv ? 'C:\\Program Files' : '');
    const roots = [path.join(ctx.localAppData, 'Programs'), pf, getEnv(ctx.env, 'ProgramFiles(x86)', ctx.platform)].filter(Boolean);
    for (const r of roots) for (const d of app.winDirs) for (const c of clis) {
      const hit = [path.join(r, d, 'bin', `${c}.cmd`), path.join(r, d, 'resources', 'app', 'bin', `${c}.cmd`), path.join(r, d, `${c}.exe`)].find(fileExists);
      if (hit) return hit;
    }
  } else if (ctx.platform === 'darwin') {
    const roots = [path.join(ctx.homeDir, 'Applications'), ...(ctx.allowGlobalMacApps ? ['/Applications'] : [])];
    for (const r of roots) for (const n of app.macApps) for (const c of clis) {
      const p = path.join(r, `${n}.app`, 'Contents', 'Resources', 'app', 'bin', c);
      if (fileExists(p)) return p;
    }
  }
  return null;
}

// The extensions folder is the editor's product.json "dataFolderName" (Antigravity IDE: .antigravity-ide).
function hasVsCodeExt(homeDir, app) {
  return [app.extDir || `.${app.name.toLowerCase().replace(/\s+/g, '')}`, ...(app.altExtDirs || [])].some((d) => {
    const dir = path.join(homeDir, d, 'extensions');
    if (!dirExists(dir)) return false;
    try { return fs.readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() || e.isSymbolicLink()) && e.name.toLowerCase().startsWith(`${VSCODE_EXT}-`)); } catch { return false; }
  });
}

function readObj(filePath, isJsonc) {
  const { existed, text } = readText(filePath);
  if (!existed || !stripBom(text).trim()) return null;
  try { const o = isJsonc ? astToValue(parseJsonc(text)) : JSON.parse(stripBom(text)); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; }
}

function inspectStatus(target, agent) {
  if (!target.configPath) return { registered: false, upToDate: false };
  const name = agent?.name || DEFAULT_NAME; const id = agent?.id || DEFAULT_ID;
  const hasA = Boolean(agent?.command);
  const cmdOk = (e) => hasA && e.command === agent.command && arraysEq(e.args, agent.args);
  const fam = target.family;
  if (fam === 'vscode') {
    let any = false; let allOk = hasA;
    const want = hasA ? vscodeEntry(normAgent(agent), target.platform || process.platform) : null;
    for (const f of [target.configPath, ...findVsCodeProfiles(target.configPath)]) {
      const e = readObj(f, true)?.['acp.agents']?.[name];
      if (e && typeof e === 'object') { any = true; if (hasA && !(e.command === want.command && arraysEq(e.args, want.args))) allOk = false; } else allOk = false;
    }
    return { registered: any, upToDate: any && allOk };
  }
  const obj = readObj(target.configPath, fam === 'zed');
  if (!obj) return { registered: false, upToDate: false };
  const entry = fam === 'zed' || fam === 'jetbrains' ? obj.agent_servers?.[name]
    : fam === 'windsurf' ? obj.agents?.[id]
    : fam === 'obsidian' ? (Array.isArray(obj.customAgents) ? obj.customAgents.find((x) => x?.id === id) : null)
    : fam === 't3code' ? obj.providerInstances?.[t3Key(id)] : null;
  if (!entry || typeof entry !== 'object') return { registered: false, upToDate: false };
  const upToDate = fam === 'zed' ? cmdOk(entry) && entry.type === 'custom'
    : fam === 'jetbrains' ? cmdOk(entry) && !('type' in entry)
    : fam === 'windsurf' ? cmdOk(entry)
    : fam === 'obsidian' ? cmdOk(entry) && entry.displayName === name
    : fam === 't3code' ? hasA && entry.driver === 'acpRegistry' && entry.config?.commandPath === agent.command && arraysEq(entry.config?.commandArgs, agent.args)
    : false;
  return { registered: true, upToDate };
}

function makeTarget(base, agent) {
  const { registered, upToDate } = inspectStatus(base, agent);
  return { id: base.id, name: base.name, family: base.family, detected: Boolean(base.detected), configPath: base.configPath ?? null, cli: base.cli ?? null, needsExtension: base.needsExtension ?? null, extensionInstalled: base.extensionInstalled ?? null, registered, upToDate, notes: base.notes || '', ...(base.platform ? { platform: base.platform } : {}) };
}

// ------------------------------------------------------------------ per-family detectors
async function detectZed(ctx) {
  const { platform, homeDir, appData, localAppData, xdgConfig, env, probe, run, agent } = ctx;
  if (platform === 'win32') {
    const cfgDir = path.join(appData, 'Zed');
    const cli = findAllOnPath(['zed'], env, platform).find((p) => !isNightlyZed(p))
      || [path.join(localAppData, 'Programs', 'Zed', 'zed.exe'), path.join(localAppData, 'Programs', 'Zed', 'bin', 'zed.exe'), path.join(localAppData, 'Zed', 'zed.exe'), path.join(localAppData, 'Zed', 'bin', 'zed.exe')].find(fileExists) || null;
    return [makeTarget({ id: 'zed', name: 'Zed', family: 'zed', detected: dirExists(cfgDir) || Boolean(cli), configPath: path.join(cfgDir, 'settings.json'), cli }, agent)];
  }
  if (platform === 'darwin') {
    const cfgDir = path.join(homeDir, '.config', 'zed');
    const bundle = [path.join(homeDir, 'Applications', 'Zed.app'), ...(ctx.allowGlobalMacApps ? ['/Applications/Zed.app'] : [])].find(dirExists) || null;
    const cli = findAllOnPath(['zed'], env, platform)[0] || (bundle && fileExists(path.join(bundle, 'Contents', 'MacOS', 'cli')) ? path.join(bundle, 'Contents', 'MacOS', 'cli') : null);
    return [makeTarget({ id: 'zed', name: 'Zed', family: 'zed', detected: dirExists(cfgDir) || Boolean(bundle) || Boolean(cli), configPath: path.join(cfgDir, 'settings.json'), cli }, agent)];
  }
  // Linux: prefer zeditor; verify bare `zed` via --version because OpenZFS ships a `zed` daemon.
  const nativeDir = path.join(xdgConfig, 'zed');
  const flatpakDir = path.join(homeDir, '.var', 'app', 'dev.zed.Zed', 'config', 'zed');
  let cli = findAllOnPath(['zeditor'], env, platform)[0] || null;
  if (!cli && probe) {
    for (const c of findAllOnPath(['zed'], env, platform)) {
      const r = await run(c, ['--version'], { timeout: 5000 });
      if (r?.code === 0 && String(r.stdout || '').trimStart().startsWith('Zed')) { cli = c; break; }
    }
  }
  const nativeHit = dirExists(nativeDir) || Boolean(cli);
  const flatpakHit = dirExists(flatpakDir);
  if (!nativeHit && flatpakHit) return [makeTarget({ id: 'zed', name: 'Zed (Flatpak)', family: 'zed', detected: true, configPath: path.join(flatpakDir, 'settings.json'), cli }, agent)];
  const out = [makeTarget({ id: 'zed', name: 'Zed', family: 'zed', detected: nativeHit, configPath: path.join(nativeDir, 'settings.json'), cli }, agent)];
  if (flatpakHit) out.push(makeTarget({ id: 'zed-flatpak', name: 'Zed (Flatpak)', family: 'zed', detected: true, configPath: path.join(flatpakDir, 'settings.json'), cli: null }, agent));
  return out;
}

function detectJetBrains(ctx) {
  const { platform, homeDir, appData, localAppData, xdgConfig, xdgData, appSupport, agent } = ctx;
  const jbHome = path.join(homeDir, '.jetbrains');
  const cfgBase = platform === 'win32' ? appData : platform === 'darwin' ? appSupport : xdgConfig;
  const toolbox = path.join(platform === 'win32' ? localAppData : platform === 'darwin' ? appSupport : xdgData, 'JetBrains', 'Toolbox', 'scripts');
  const google = path.join(cfgBase, 'Google');
  let hasAndroid = false;
  if (dirExists(google)) { try { hasAndroid = fs.readdirSync(google, { withFileTypes: true }).some((e) => e.isDirectory() && /^AndroidStudio/i.test(e.name)); } catch { /* ignore */ } }
  const detected = dirExists(jbHome) || dirExists(path.join(cfgBase, 'JetBrains')) || hasAndroid || dirExists(toolbox);
  return [makeTarget({ id: 'jetbrains', name: 'JetBrains / Android Studio', family: 'jetbrains', detected, configPath: path.join(jbHome, 'acp.json') }, agent)];
}

function detectWindsurf(ctx) {
  const main = path.join(ctx.homeDir, '.windsurf');
  const next = path.join(ctx.homeDir, '.windsurf-next');
  const out = [makeTarget({ id: 'windsurf', name: 'Windsurf / Devin Desktop', family: 'windsurf', detected: dirExists(main), configPath: path.join(main, 'acp', 'registry.json'), notes: WINDSURF_NOTE }, ctx.agent)];
  if (dirExists(next)) out.push(makeTarget({ id: 'windsurf-next', name: 'Windsurf Next', family: 'windsurf', detected: true, configPath: path.join(next, 'acp', 'registry.json'), notes: WINDSURF_NOTE }, ctx.agent));
  return out;
}

async function detectVsCodeFamily(ctx) {
  const cfgBase = ctx.platform === 'win32' ? ctx.appData : ctx.platform === 'darwin' ? ctx.appSupport : ctx.xdgConfig;
  const out = [];
  for (const app of VSCODE_APPS) {
    const userDir = path.join(cfgBase, app.folder, 'User');
    let cli = findVsCodeCli(app, ctx);
    let detected = dirExists(userDir);
    // Cursor can leave an old User folder behind; verify `cursor --version` exits 0 when probing.
    if (app.verifyVersion && detected && ctx.probe) {
      const r = await ctx.run(cli || app.cli, ['--version'], { timeout: 5000 });
      if (!r || r.code !== 0) { detected = false; cli = null; }
    }
    const ext = hasVsCodeExt(ctx.homeDir, app);
    out.push(makeTarget({ id: app.id, name: app.name, family: 'vscode', platform: ctx.platform, detected, configPath: path.join(userDir, 'settings.json'), cli, needsExtension: VSCODE_EXT, extensionInstalled: ext, notes: ext ? '' : `Install the "${VSCODE_EXT}" extension to connect.` }, ctx.agent));
  }
  return out;
}

function detectObsidian(ctx) {
  const { platform, homeDir, appData, xdgConfig, appSupport, agent } = ctx;
  const indexes = platform === 'win32'
    ? [path.join(appData, 'obsidian', 'obsidian.json'), path.join(appData, 'Obsidian', 'obsidian.json')]
    : platform === 'darwin' ? [path.join(appSupport, 'obsidian', 'obsidian.json')]
    : [path.join(xdgConfig, 'obsidian', 'obsidian.json'), path.join(homeDir, 'snap', 'obsidian', 'current', '.config', 'obsidian', 'obsidian.json')];
  let obsidianExists = false;
  const seen = new Set(); const usedIds = new Set(); const targets = [];
  for (const idx of indexes) {
    if (dirExists(path.dirname(idx)) || fileExists(idx)) obsidianExists = true;
    const vaults = fileExists(idx) ? readObj(idx, false)?.vaults : null;
    if (!vaults || typeof vaults !== 'object') continue;
    for (const [vk, info] of Object.entries(vaults)) {
      const vp = info?.path;
      if (!vp || typeof vp !== 'string' || hasPrivateDir(vp)) continue;
      const key = platform === 'win32' ? path.resolve(vp).toLowerCase() : path.resolve(vp);
      if (seen.has(key)) continue;
      seen.add(key);
      // Every vault is listed: one without the plugin gets an "Install Plugin…" button (lib: installObsidianPlugin).
      if (!dirExists(vp)) continue;
      const pluginDir = path.join(vp, '.obsidian', 'plugins', OBSIDIAN_PLUGIN);
      const installed = fileExists(path.join(pluginDir, 'main.js'));
      const vName = path.basename(vp) || vp;
      const slug = vName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || vk;
      const id = usedIds.has(`obsidian:${slug}`) ? `obsidian:${slug}-${vk}` : `obsidian:${slug}`;
      usedIds.add(id);
      targets.push(makeTarget({ id, name: `Obsidian (${vName})`, family: 'obsidian', detected: true, configPath: path.join(pluginDir, 'data.json'), needsExtension: OBSIDIAN_PLUGIN, extensionInstalled: installed, notes: installed ? '' : OBSIDIAN_NOTE }, agent));
    }
  }
  return targets.length ? targets : [makeTarget({ id: 'obsidian', name: 'Obsidian', family: 'obsidian', detected: obsidianExists, configPath: null, needsExtension: OBSIDIAN_PLUGIN, extensionInstalled: false, notes: obsidianExists ? OBSIDIAN_NOTE : '' }, agent)];
}

export async function detectIdes({ platform = process.platform, env = process.env, home, probe = true, run = defaultRun, agent = null } = {}) {
  const homeDir = home || (platform === 'win32' ? getEnv(env, 'USERPROFILE', platform) : getEnv(env, 'HOME', platform)) || os.homedir();
  const ctx = {
    platform, env, homeDir, probe, run, agent,
    appData: getEnv(env, 'APPDATA', platform) || path.join(homeDir, 'AppData', 'Roaming'),
    localAppData: getEnv(env, 'LOCALAPPDATA', platform) || path.join(homeDir, 'AppData', 'Local'),
    xdgConfig: getEnv(env, 'XDG_CONFIG_HOME', platform) || path.join(homeDir, '.config'),
    xdgData: getEnv(env, 'XDG_DATA_HOME', platform) || path.join(homeDir, '.local', 'share'),
    appSupport: path.join(homeDir, 'Library', 'Application Support'),
    isDefaultEnv: env === process.env,
    allowGlobalMacApps: platform === 'darwin' && (home === undefined || home === os.homedir() || process.platform !== 'darwin'),
  };
  const t3Cfg = path.join(homeDir, '.t3', 'userdata', 'settings.json');
  return [
    ...(await detectZed(ctx)), ...detectJetBrains(ctx), ...detectWindsurf(ctx),
    ...(await detectVsCodeFamily(ctx)), ...detectObsidian(ctx),
    makeTarget({ id: 't3code', name: 'T3 Code', family: 't3code', detected: fileExists(t3Cfg), configPath: t3Cfg, notes: T3CODE_NOTE }, agent),
  ];
}

// ------------------------------------------------------------------ register, unregister & bulk actions
async function editIde(target, agent, remove, dryRun) {
  if (!target?.configPath) return { ok: false, changed: false, file: null, backup: null, before: null, after: null, message: target?.notes || 'Target has no config file.' };
  const s = normAgent(agent);
  const { family, configPath } = target;
  if (family === 'zed') return applyJsoncFiles([configPath], ['agent_servers', s.name], remove ? null : { type: 'custom', command: s.command, args: s.args, env: {} }, remove, dryRun, s.name);
  if (family === 'jetbrains') return editPlainMap(configPath, 'agent_servers', s.name, remove ? null : { command: s.command, args: s.args, env: {} }, dryRun, s.name);
  if (family === 'windsurf') return editPlainMap(configPath, 'agents', s.id, remove ? null : { command: s.command, args: s.args }, dryRun, s.name);
  if (family === 'vscode') return applyJsoncFiles([configPath, ...findVsCodeProfiles(configPath)], ['acp.agents', s.name], remove ? null : vscodeEntry(s, target.platform || process.platform), remove, dryRun, s.name);
  if (family === 'obsidian') {
    if (hasPrivateDir(configPath)) return { ok: false, changed: false, file: configPath, backup: null, before: null, after: null, message: 'That vault is private (“DO NOT READ”), so nothing in it was changed.' };
    return editPlainJson(configPath, (data, existed) => {
      if (remove) {
        if (!existed || !Array.isArray(data.customAgents)) return { changed: false, message: 'Not registered' };
        const next = data.customAgents.filter((x) => !x || x.id !== s.id);
        if (next.length === data.customAgents.length) return { changed: false, message: 'Not registered' };
        data.customAgents = next;
        return { changed: true, message: `Removed ${s.name} from ${configPath}` };
      }
      if (data.customAgents !== undefined && !Array.isArray(data.customAgents)) return { ok: false, message: `“customAgents” in ${configPath} isn’t a list, so nothing was changed.` };
      data.customAgents ||= [];
      // The plugin stores env as [{key, value}] and re-saves it that way; the same shape keeps "Already up to date" true.
      const entry = { id: s.id, displayName: s.name, command: s.command, args: s.args, env: [] };
      // A data.json written before the plugin ever ran: make Comedy Harness the agent it opens with.
      if (!existed) data.defaultAgentId = s.id;
      const idx = data.customAgents.findIndex((x) => x?.id === s.id);
      if (idx >= 0) {
        const merged = { ...data.customAgents[idx], ...entry };
        if (existed && deepEqual(data.customAgents[idx], merged)) return { changed: false, stripBom: true, message: 'Already up to date' };
        data.customAgents[idx] = merged;
      } else data.customAgents.push(entry);
      return { changed: true, stripBom: true, message: `Registered ${s.name} in ${configPath}` };
    }, dryRun);
  }
  if (family === 't3code') {
    const entry = remove ? null : { driver: 'acpRegistry', displayName: s.name, accentColor: '#ed2553', enabled: true, config: { agentId: s.id, distribution: 'auto', source: 'local', commandPath: s.command, commandArgs: s.args } };
    return editPlainMap(configPath, 'providerInstances', t3Key(s.id), entry, dryRun, s.name);
  }
  return { ok: false, changed: false, file: configPath, backup: null, before: null, after: null, message: `Unknown IDE family: ${family}` };
}

export const registerIde = (target, agent, { dryRun = false } = {}) => editIde(target, agent, false, dryRun);
export const unregisterIde = (target, agent, { dryRun = false } = {}) => editIde(target, agent, true, dryRun);

async function runBulk(agent, opts, shouldRun, remove) {
  const spec = agent || agentSpec({});
  const { dryRun = false, ...detectOpts } = opts || {};
  const results = [];
  for (const t of await detectIdes({ ...detectOpts, agent: spec })) {
    if (!shouldRun(t)) continue;
    const r = await editIde(t, spec, remove, dryRun);
    results.push({ id: t.id, name: t.name, ok: r.ok, changed: r.changed, message: r.message });
  }
  return results;
}

export const connectAll = (agent, opts = {}) => runBulk(agent, opts, (t) => t.detected && t.configPath && (!t.needsExtension || t.extensionInstalled), false);
export const disconnectAll = (agent, opts = {}) => runBulk(agent, opts, (t) => t.registered && t.configPath, true);

// Installs the Agent Client plugin in one vault, the way Obsidian's "Install" button does: its latest release's
// manifest.json, main.js and styles.css into <vault>/.obsidian/plugins/agent-client, then "agent-client" in
// community-plugins.json so Obsidian loads it (once community plugins are on). A download: the page asks first.
export async function installObsidianPlugin(target, { fetchImpl = globalThis.fetch, repo = OBSIDIAN_PLUGIN_REPO, timeout = 60000 } = {}) {
  const fail = (message) => ({ ok: false, changed: false, message });
  if (target?.family !== 'obsidian' || !target.configPath) return fail('Obsidian or its vault wasn’t found.');
  if (hasPrivateDir(target.configPath)) return fail('That vault is private (“DO NOT READ”), so nothing in it was changed.');
  const pluginDir = path.dirname(target.configPath);
  const obsDir = path.dirname(path.dirname(pluginDir));
  if (path.basename(pluginDir) !== OBSIDIAN_PLUGIN || path.basename(obsDir) !== '.obsidian' || !dirExists(path.dirname(obsDir))) return fail('That vault folder wasn’t found.');
  const files = {};
  for (const name of OBSIDIAN_PLUGIN_FILES) {
    let res;
    try { res = await fetchImpl(`https://github.com/${repo}/releases/latest/download/${name}`, { redirect: 'follow', signal: AbortSignal.timeout(timeout) }); }
    catch (e) { return fail(`Couldn’t download the Agent Client plugin: ${e.message}`); }
    if (!res.ok) {
      if (name === 'styles.css' && res.status === 404) continue;
      return fail(`Couldn’t download the Agent Client plugin (${name}: HTTP ${res.status}).`);
    }
    files[name] = Buffer.from(await res.arrayBuffer());
  }
  let manifest;
  try { manifest = JSON.parse(files['manifest.json'].toString('utf8')); } catch { return fail('The downloaded plugin has no readable manifest.json.'); }
  if (manifest?.id !== OBSIDIAN_PLUGIN) return fail(`The download isn’t the Agent Client plugin (id “${manifest?.id}”).`);
  if (!files['main.js'] || files['main.js'].length < 1000) return fail('The downloaded plugin is missing main.js.');
  await fsp.mkdir(pluginDir, { recursive: true });
  for (const [name, buf] of Object.entries(files)) {
    const dest = path.join(pluginDir, name);
    const tmp = `${dest}.tmp-${crypto.randomBytes(6).toString('hex')}`;
    try { await fsp.writeFile(tmp, buf); await fsp.rename(tmp, dest); } catch (err) { await fsp.unlink(tmp).catch(() => {}); throw err; }
  }
  // community-plugins.json is the list Obsidian loads. No list yet means community plugins were never turned on
  // (Restricted mode), which only Obsidian's own settings can switch off.
  const listPath = path.join(obsDir, 'community-plugins.json');
  const { existed: hadList, text } = readText(listPath);
  let list = [];
  if (hadList && stripBom(text).trim()) {
    try { list = JSON.parse(stripBom(text)); } catch { list = null; }
    if (!Array.isArray(list)) return fail(`Installed, but ${listPath} couldn’t be read, so the plugin isn’t turned on.`);
  }
  if (!list.includes(OBSIDIAN_PLUGIN)) await commitWrite(listPath, `${JSON.stringify([...list, OBSIDIAN_PLUGIN], null, 2)}
`, hadList, false);
  return { ok: true, changed: true, version: String(manifest.version || ''), restrictedMode: !hadList, pluginDir, message: `Installed Agent Client ${manifest.version || ''} in ${path.dirname(obsDir)}`.trim() };
}

export function extensionInstallCommand(target) {
  if (!target || target.family !== 'vscode' || !target.needsExtension || !target.cli) return null;
  return { command: target.cli, args: ['--install-extension', target.needsExtension] };
}

export { jsoncSetPath, jsoncDeletePath };
