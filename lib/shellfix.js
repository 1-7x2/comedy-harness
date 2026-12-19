// What small models get wrong about the PC they run on, fixed before and after a command runs.
//
// - run_command uses Windows PowerShell 5.1, which has no && or ||, no "ls -la", "rm -rf", "mkdir -p", "touch",
//   "export X=1" or "2>/dev/null". Models trained on bash write those all the time; each one used to fail with a
//   PowerShell parse error the model then tried to debug. toPowerShell rewrites them (outside quotes) and says so.
// - A program that stops because a package is missing ("Cannot find module 'chalk'", "No module named 'requests'")
//   gets one plain next step (install it, the user is asked first, then run it again) instead of a traceback the
//   model panics over. A missing local file ("./utils") is told apart from a missing package.
// - "Python was not found; run without arguments to install from the Microsoft Store" is Windows' shortcut, not
//   Python: the model is told Python is not installed, so it stops retrying.
// - A path that does not exist gets "Did you mean ...?" with the closest files in the working folder.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { skipDirReason } from './scan.js';

// Splits a command at && and || that are outside quotes: [{ text, op }].
function splitChain(cmd) {
  const parts = []; let cur = ''; let q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if ((c === '&' && cmd[i + 1] === '&') || (c === '|' && cmd[i + 1] === '|')) { parts.push({ text: cur.trim(), op: c + c }); cur = ''; i++; continue; }
    cur += c;
  }
  parts.push({ text: cur.trim(), op: null });
  return parts;
}

// One simple command (no && / ||) from bash to PowerShell.
function oneCommand(seg) {
  let s = seg.trim();
  let m;
  const env = [];
  while ((m = /^([A-Z_][A-Z0-9_]*)=("[^"]*"|'[^']*'|\S*)\s+(?=\S)/.exec(s))) { env.push(`$env:${m[1]} = '${m[2].replace(/^["']|["']$/g, '').replace(/['\u2018-\u201b]/g, '$&$&')}'`); s = s.slice(m[0].length); } // FOO=1 node x
  if ((m = /^export\s+([A-Za-z_]\w*)=(.*)$/.exec(s))) s = `$env:${m[1]} = '${m[2].trim().replace(/^["']|["']$/g, '').replace(/['\u2018-\u201b]/g, '$&$&')}'`;
  else if ((m = /^ls\s+-[a-zA-Z]*[la][a-zA-Z]*\b\s*(.*)$/.exec(s))) s = `Get-ChildItem -Force${m[1] ? ` ${m[1]}` : ''}`;
  else if ((m = /^rm\s+-(?:rf|fr|r|f|Rf|rF)\s+(.+)$/.exec(s))) s = `Remove-Item -Recurse -Force ${m[1].trim().split(/\s+/).join(', ')}`;
  else if ((m = /^mkdir\s+-p\s+(.+)$/.exec(s))) s = `New-Item -ItemType Directory -Force -Path ${m[1].trim().split(/\s+/).join(', ')} | Out-Null`;
  else if ((m = /^touch\s+(\S+)$/.exec(s))) s = `if (!(Test-Path ${m[1]})) { New-Item -ItemType File -Path ${m[1]} | Out-Null }`;
  else if ((m = /^cp\s+-[rR]\s+(\S+)\s+(\S+)$/.exec(s))) s = `Copy-Item -Recurse ${m[1]} ${m[2]}`;
  else if ((m = /^which\s+(\S+)$/.exec(s))) s = `(Get-Command ${m[1]}).Source`;
  else if ((m = /^head\s+(?:-n\s*)?-?(\d+)\s+(\S+)$/.exec(s))) s = `Get-Content ${m[2]} -TotalCount ${m[1]}`;
  else if ((m = /^tail\s+(?:-n\s*)?-?(\d+)\s+(\S+)$/.exec(s))) s = `Get-Content ${m[2]} -Tail ${m[1]}`;
  else if ((m = /^python3(\s|$)/.exec(s))) s = s.replace(/^python3/, 'python');
  else if ((m = /^pip3(\s|$)/.exec(s))) s = s.replace(/^pip3/, 'pip');
  // Pipes and redirects anywhere in it (outside quotes is close enough for these forms).
  s = s.replace(/\|\s*head\s+(?:-n\s*)?-?(\d+)\b/g, '| Select-Object -First $1')
    .replace(/\|\s*tail\s+(?:-n\s*)?-?(\d+)\b/g, '| Select-Object -Last $1')
    .replace(/\|\s*wc\s+-l\b/g, '| Measure-Object -Line')
    .replace(/\|\s*grep\s+(-i\s+)?("[^"]*"|'[^']*'|\S+)/g, (_, i, p) => `| Select-String ${i ? '' : '-CaseSensitive '}${p}`)
    .replace(/&>\s*\/dev\/null/g, '*> $null')
    .replace(/(\d?)>\s*\/dev\/null/g, '$1> $null');
  return [...env, s].join('; ');
}

export function toPowerShell(cmd) {
  const src = String(cmd || '');
  const parts = splitChain(src);
  let out = oneCommand(parts.at(-1).text);
  for (let i = parts.length - 2; i >= 0; i--) {
    const left = oneCommand(parts[i].text);
    out = parts[i].op === '&&' ? `${left}; if ($?) { ${out} }` : `${left}; if (-not $?) { ${out} }`;
  }
  return { command: out, changed: out.trim() !== src.trim() };
}

// ---------------------------------------------------------------- after a command
const PY_PIP = { cv2: 'opencv-python', PIL: 'pillow', yaml: 'pyyaml', sklearn: 'scikit-learn', bs4: 'beautifulsoup4', dotenv: 'python-dotenv', dateutil: 'python-dateutil', Crypto: 'pycryptodome', serial: 'pyserial', win32api: 'pywin32', docx: 'python-docx', pptx: 'python-pptx' };
export function commandAdvice(output, ws) {
  const out = String(output || '');
  if (/Python was not found; run without arguments to install from the Microsoft Store/i.test(out)) {
    return '[Comedy Harness: Python is not installed on this PC (that message comes from the Microsoft Store shortcut). Do not retry python or pip commands. Tell the user; installing Python needs their OK.]';
  }
  let m = /Cannot find (?:module|package) '([^']+)'/.exec(out) || /Error \[ERR_MODULE_NOT_FOUND\]: Cannot find (?:module|package) '([^']+)'/.exec(out);
  if (m) {
    const name = m[1];
    if (/^(\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/])/.test(name)) {
      return `[Comedy Harness: the file "${name}" that the program imports does not exist there. Check the file name and folder with list_dir and fix the import or the file name. Do not install anything for it.]`;
    }
    const pkg = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0];
    if (/^node:/.test(pkg) || BUILTIN_NODE.has(pkg)) return '';
    let listed = false;
    try { const pj = JSON.parse(fs.readFileSync(path.join(ws, 'package.json'), 'utf8')); listed = !!({ ...pj.dependencies, ...pj.devDependencies }[pkg]); } catch { /* no package.json */ }
    return `[Comedy Harness: the program needs the npm package "${pkg}", which is not installed. Next step: run_command "${listed ? 'npm install' : `npm install ${pkg}`}" (run it now: Comedy Harness asks the user for you before anything downloads, so do not ask in chat; if they say no, stop and tell them what is missing), then run the same command again. Do not rewrite the code to avoid the package unless the user asks.]`;
  }
  m = /ModuleNotFoundError: No module named '([^'.]+)/.exec(out) || /ImportError: No module named '?([\w]+)/.exec(out);
  if (m) {
    const pkg = PY_PIP[m[1]] || m[1];
    return `[Comedy Harness: the program needs the Python package "${pkg}" (import ${m[1]}), which is not installed. Next step: run_command "pip install ${pkg}" (run it now: Comedy Harness asks the user for you before anything downloads, so do not ask in chat; if they say no, stop and tell them), then run the same command again.]`;
  }
  // An ES-module-only package loaded with require(): Node hands back its namespace, so chalk.green and the like do
  // not exist and the program fails with "X.y is not a function" (gemma4:e4b then deleted the colouring instead).
  m = /TypeError: ([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*) is not a function/.exec(out) || /ERR_REQUIRE_ESM[\s\S]*?require\(\) of ES Module [^\n]*node_modules[\\/](@?[\w.-]+(?:[\\/][\w.-]+)?)/.exec(out);
  if (m) {
    const name = m[1];
    const pkgDir = path.join(ws, 'node_modules', name);
    let pj = null;
    try { pj = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')); } catch { /* not a package */ }
    const esmOnly = pj && pj.type === 'module' && !JSON.stringify(pj.exports || '').includes('"require"');
    if (esmOnly) {
      return `[Comedy Harness: "${name}" ${pj.version ? `${pj.version} ` : ''}is an ES module only, and require() gives back its namespace, so ${m[2] ? `${name}.${m[2]}` : 'its functions'} is not there. Fix the import, keep the feature: \`const ${name} = require('${name}').default;\` (or \`import ${name} from '${name}';\` in an .mjs file). Do not remove the code that uses it to make the error go away.]`;
    }
  }
  if (/(?:The term 'gh(?:\.exe)?' is not recognized|'gh' is not recognized|gh: command not found)/i.test(out)) {
    return process.platform === 'win32'
      ? '[Comedy Harness: GitHub CLI (gh) is not installed or not on PATH yet. Give the user this Windows setup tutorial: 1) `winget install --id GitHub.cli`  2) `& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login` (choose GitHub.com -> HTTPS -> Yes -> Login with a web browser)  3) `& "C:\\Program Files\\GitHub CLI\\gh.exe" auth setup-git`. Note that GitHub CLI is optional and can be turned off in Settings -> Models & Keys.]'
      : '[Comedy Harness: GitHub CLI (gh) is not installed yet. Give the user the setup tutorial: install `gh` (`brew install gh` on macOS, `sudo apt install gh` or https://cli.github.com on Linux), then run `gh auth login` and `gh auth setup-git`. Note that GitHub CLI is optional and can be turned off in Settings -> Models & Keys.]';
  }
  if (/To get started with GitHub CLI, please run:\s*gh auth login|You are not logged into any GitHub hosts|could not read Username for 'https:\/\/github\.com'|Authentication failed for 'https:\/\/github\.com/i.test(out)) {
    return process.platform === 'win32'
      ? '[Comedy Harness: GitHub authentication failed or GitHub CLI is not signed in. Give the user this Windows tutorial: run `& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login` (or `gh auth login`) and `& "C:\\Program Files\\GitHub CLI\\gh.exe" auth setup-git` (install first with `winget install --id GitHub.cli` if needed). GitHub CLI is optional and can be turned off in Settings -> Models & Keys.]'
      : '[Comedy Harness: GitHub authentication failed or GitHub CLI is not signed in. Give the user this tutorial: run `gh auth login` and `gh auth setup-git`. GitHub CLI is optional and can be turned off in Settings -> Models & Keys.]';
  }
  if (/is not recognized as the name of a cmdlet, function, script file, or operable program/.test(out)) {
    const cmd = /The term '([^']+)' is not recognized/.exec(out)?.[1];
    return `[Comedy Harness: "${cmd || 'that command'}" does not exist in PowerShell on this PC. If it is a bash command, use the PowerShell way (Get-ChildItem, Remove-Item, Get-Content, Select-String); if it is a program, it is not installed: tell the user instead of guessing.]`;
  }
  return '';
}
const BUILTIN_NODE = new Set(['fs', 'path', 'os', 'http', 'https', 'url', 'util', 'events', 'stream', 'crypto', 'child_process', 'assert', 'buffer', 'zlib', 'net', 'dns', 'readline', 'process', 'timers', 'worker_threads', 'module', 'querystring', 'string_decoder', 'tty', 'vm', 'perf_hooks']);

// ---------------------------------------------------------------- paths
const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
// Up to three files or folders in the working folder whose names are closest to the one asked for.
export function suggestPaths(ws, wanted) {
  if (!ws || !fs.existsSync(ws)) return [];
  const root = path.resolve(ws);
  const want = path.basename(String(wanted || '')).toLowerCase();
  if (!want) return [];
  const hits = [];
  let seen = 0;
  const walk = (dir, depth) => {
    if (depth > 6 || seen > 6000) return;
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      seen++;
      if (e.isDirectory() && (e.name.startsWith('.') || skipDirReason(dir, e.name))) continue;
      const name = e.name.toLowerCase();
      const score = name === want ? 0 : name.replace(/\.[^.]+$/, '') === want.replace(/\.[^.]+$/, '') ? 1 : want.length >= 4 && lev(name, want) <= 2 ? 2 : -1;
      if (score >= 0) hits.push({ rel: path.relative(root, path.join(dir, e.name)).split(path.sep).join('/') + (e.isDirectory() ? '/' : ''), score });
      if (e.isDirectory()) walk(path.join(dir, e.name), depth + 1);
    }
  };
  walk(root, 0);
  return hits.sort((a, b) => a.score - b.score || a.rel.length - b.rel.length).slice(0, 3).map((h) => h.rel);
}

// What this PC has, for the prompt: one short line, so models do not guess (python3, &&, bash tools).
let envCache = null;
// Is this program on PATH (where / which), looked up once each.
const onPathCache = new Map();
export function onPath(cmd) {
  if (!/^[\w.-]+$/.test(cmd)) return false;
  if (!onPathCache.has(cmd)) {
    let ok = false;
    try { ok = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', timeout: 4000, windowsHide: true }).status === 0; } catch { ok = false; }
    onPathCache.set(cmd, ok);
  }
  return onPathCache.get(cmd);
}
export function pcTools() {
  if (envCache) return envCache;
  const has = (cmd, args = ['--version']) => {
    try { const r = spawnSync([cmd, ...args.map((a) => (/\s|\$/.test(a) ? `"${a}"` : a))].join(' '), { encoding: 'utf8', timeout: 4000, windowsHide: true, shell: true }); return r.status === 0 ? String(r.stdout || r.stderr).trim().split('\n')[0] : ''; } catch { return ''; }
  };
  const py = has('python');
  envCache = {
    node: process.version,
    npm: has('npm'),
    git: has('git'),
    python: /^Python \d/.test(py) ? py.replace(/^Python /, '') : '',
    pwsh: process.platform === 'win32' ? has('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']) : '',
  };
  return envCache;
}
