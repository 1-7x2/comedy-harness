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
import { skipDirReason } from './scan.js';
import { braces } from './findfiles.js';
import { ask, askAll } from './ask.js';

// Where a quoted text, a here-string (@"…"@) or a comment that begins at i ends, or i when none begins there.
function pastText(s, i) {
  const c = s[i];
  if (c === '@' && (s[i + 1] === '"' || s[i + 1] === "'") && /^\r?\n/.test(s.slice(i + 2, i + 4))) { const end = s.indexOf(`\n${s[i + 1]}@`, i + 2); return end < 0 ? s.length : end + 3; }
  if (c === '"' || c === "'") { for (let k = i + 1; k < s.length; k++) { if (s[k] === '`' && c === '"') { k++; continue; } if (s[k] === c) return k + 1; } return s.length; }
  if (c === '#' && (!i || /[\s;(){}|&]/.test(s[i - 1]))) { const end = s.indexOf('\n', i); return end < 0 ? s.length : end; }
  if (c === '`') return Math.min(s.length, i + 2);
  return i;
}
// Splits at the separators that stand outside of quotes, comments and brackets: [{ text, op }], op is what came after it.
function splitAt(s, ops) {
  const parts = []; let from = 0; let deep = 0;
  for (let i = 0; i < s.length;) {
    const to = pastText(s, i); if (to > i) { i = to; continue; }
    if (/[({[]/.test(s[i])) deep++; else if (/[)}\]]/.test(s[i])) deep = Math.max(0, deep - 1);
    const op = deep ? '' : ops.find((o) => s.startsWith(o, i) && !(o === '|' && (s[i + 1] === '|' || s[i - 1] === '|')));
    if (!op) { i++; continue; }
    parts.push({ text: s.slice(from, i), op }); i += op.length; from = i;
  }
  parts.push({ text: s.slice(from), op: '' });
  return parts;
}
const wordsOf = (s) => splitAt(s.trim(), [' ', '\t', '\n']).map((x) => x.text).filter(Boolean); // ("my dir" is one word)
const plainWord = (w) => w.replace(/^(["'])([\s\S]*)\1$/, '$2');
const psText = (v) => `'${v.replace(/['\u2018-\u201b]/g, '$&$&')}'`;
const outside = (s, fn) => { let out = ''; let from = 0; for (let i = 0; i < s.length;) { const to = pastText(s, i); if (to > i) { out += fn(s.slice(from, i)) + s.slice(i, to); i = to; from = to; } else i++; } return out + fn(s.slice(from)); };

// The value of FOO=…: as it stands, or with the variables in it ("$FOO" of bash is $env:FOO here, and a PATH has ; between).
function envValue(name, raw) {
  const v = plainWord(raw.trim()); if (raw.trim().startsWith("'") || !/\$/.test(v)) return psText(v);
  const p = name === 'PATH' ? v.replace(/:(?=\$\{?PATH\b)/g, ';').replace(/(\$\{?PATH\}?):/g, '$1;') : v;
  return `"${p.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (all, n) => (/^(?:HOME|PWD)$/.test(n) ? `$${n}` : `$($env:${n})`)).replace(/"/g, '`"')}"`;
}
const onlyRedirects = (words) => !words.join(' ').replace(/(?:^|\s)\d?>{1,2}\s*(?:&\d|\S+)/g, '').trim();
// What stands after a pipe: head, tail, wc -l and grep.
function filterStage(stage, last) { const end = last ? '' : ' ';
  const w = wordsOf(stage); const n = /^-(?:n)?(\d+)$/.exec(w[1] || '')?.[1] || (w[1] === '-n' && /^-?\d+$/.test(w[2] || '') ? w[2].replace('-', '') : w.length === 1 ? '10' : '');
  const rest = w.slice(1 + (w[1] === '-n' ? 2 : /^-n?\d+$/.test(w[1] || '') ? 1 : 0));
  if ((w[0] === 'head' || w[0] === 'tail') && n && onlyRedirects(rest)) return ` Select-Object -${w[0] === 'head' ? 'First' : 'Last'} ${n}${rest.length ? ` ${rest.join(' ')}` : ''}${end}`;
  if (w[0] === 'wc' && w[1] === '-l' && onlyRedirects(w.slice(2))) return ` Measure-Object | ForEach-Object { $_.Count }${w.slice(2).map((x) => ` ${x}`).join('')}${end}`; // (-Line leaves out the empty ones)
  if (w[0] !== 'grep') return null;
  const flags = []; let i = 1; for (; /^-[a-zA-Z]+$/.test(w[i] || ''); i++) flags.push(...w[i].slice(1)); if (w[i] === '--') i++;
  const pattern = w[i]; const more = w.slice(i + 1); if (!pattern || flags.some((f) => !'ivEFcne'.includes(f)) || !onlyRedirects(more)) return null;
  // (grep without -E writes "or" as \|. Lines first: what Get-ChildItem hands on are files, and Select-String would look inside them.)
  const re = flags.includes('E') || flags.includes('F') ? pattern : pattern.replace(/\\\|/g, '|');
  return ` Out-String -Stream | Select-String ${flags.includes('i') ? '' : '-CaseSensitive '}${flags.includes('v') ? '-NotMatch ' : ''}${flags.includes('F') ? '-SimpleMatch ' : ''}${re}${flags.includes('c') ? ' | Measure-Object | ForEach-Object { $_.Count }' : ''}${more.length ? ` ${more.join(' ')}` : ''}${end}`;
}

// One simple command (no && / ||) from bash to PowerShell. exported: the names that were set on the way.
function oneCommand(seg, exported = new Set(), inPipe = false) {
  let s = seg.trim(); const w = wordsOf(s); const env = [];
  let args = w.slice(1); const own = args.findIndex((x) => !/^-[a-zA-Z]+$/.test(x)); if (own > 1 && /^(?:rm|ls|cp|mkdir)$/.test(w[0])) args = [`-${args.slice(0, own).map((x) => x.slice(1)).join('')}`, ...args.slice(own)]; // (rm -r -f x)
  const sub = s.startsWith('(') && s.endsWith(')') && splitAt(s.slice(1, -1), ['&&', '||', ';', '\n']).length > 1 && splitAt(s, ['&&', '||', ';', '\n', ' ']).length === 1 ? s.slice(1, -1) : ''; // (cd x && y): what follows goes on in the folder it was in
  if (sub) return `Push-Location; ${convert(sub, exported)}; $chSub = $?; Pop-Location; if (-not $chSub) { cmd /c exit 1 }`;
  let m;
  while ((m = /^([A-Z_][A-Z0-9_]*)=("[^"]*"|'[^']*'|[^\s"']*)\s+(?=\S)/.exec(s))) { env.push(`$env:${m[1]} = ${envValue(m[1], m[2])}`); s = s.slice(m[0].length); } // FOO=1 node x
  if (env.length) return [...env, oneCommand(s, exported)].join('; ');
  const flag = (re) => re.test(args[0] || ''); const list = args.slice(1).flatMap((x) => (/^["']/.test(x) ? [x] : braces(x))); const plain = !list.some((x) => /^-|[<>|]/.test(x)); const piped = splitAt(s, ['|']);
  if (w[0] === 'export' && args.length && args.every((x) => /^[A-Za-z_]\w*=/.test(x))) return args.map((x) => { const at = x.indexOf('='); const name = x.slice(0, at); exported.add(name); return `$env:${name} = ${envValue(name, x.slice(at + 1))}`; }).join('; ');
  if (piped.length === 1) {
    if (w[0] === 'ls' && flag(/^-[a-zA-Z]*[la][a-zA-Z]*$/)) s = ['Get-ChildItem -Force', ...list].join(' ');
    // (-f: what isn't there is no mistake, and "rm -rf dist && npm run build" goes on)
    else if (w[0] === 'rm' && flag(/^-[rRfvi]*[rRf][rRfvi]*$/) && list.length && plain) s = /f/.test(args[0]) ? `foreach ($chOld in ${list.map((x) => (/^["'$]/.test(x) ? x : /[*?]/.test(x) || !/[^\w./\\:~-]/.test(x) ? psText(x) : x)).join(', ')}) { if (Test-Path $chOld) { Remove-Item -Recurse -Force $chOld } }` : `Remove-Item -Recurse -Force ${list.join(', ')}`;
    else if (w[0] === 'rm' && args.length > 1 && !args.some((x) => /^-|[<>,]/.test(x))) s = `Remove-Item ${args.join(', ')}`;
    else if (w[0] === 'mkdir' && args[0] === '-p' && list.length && plain) s = `New-Item -ItemType Directory -Force -Path ${list.join(', ')} | Out-Null`;
    else if (w[0] === 'touch' && args.length && !args.some((x) => /^-|[<>]/.test(x))) s = args.flatMap((x) => (/^["']/.test(x) ? [x] : braces(x))).map((x) => `if (!(Test-Path ${x})) { New-Item -ItemType File -Path ${x} | Out-Null }`).join('; ');
    else if (w[0] === 'cp' && flag(/^-[raRf]+$/) && list.length === 2 && plain) s = `Copy-Item -Recurse -Force ${list.join(' ')}`;
    else if ((w[0] === 'which' || (w[0] === 'command' && args[0] === '-v')) && /^[\w.-]+$/.test(args[w[0] === 'which' ? 0 : 1] || '') && args.slice(w[0] === 'which' ? 1 : 2).every((x) => /^(?:\d?>|&>|\/dev\/null$)/.test(x))) s = [`(Get-Command ${args[w[0] === 'which' ? 0 : 1]}).Source`, ...args.slice(w[0] === 'which' ? 1 : 2)].join(' ');
    else if (w[0] === 'curl' && !/\s-(?:Uri|Method|Headers|Body|OutFile|UseBasicParsing)\b/i.test(s)) s = s.replace(/^curl/, 'curl.exe'); // (curl alone is Invoke-WebRequest)
    else if (s === 'true' || s === ':') s = '$null'; else if (s === 'false') s = 'cmd /c exit 1';
    else if ((m = /^(?:\[\s+(!\s+)?-([fde])\s+([\s\S]+?)\s+\]|test\s+(!\s+)?-([fde])\s+([\s\S]+))$/.exec(s)) && wordsOf(m[3] || m[6]).length === 1) { const kind = { f: ' -PathType Leaf', d: ' -PathType Container', e: '' }[m[2] || m[5]]; s = `if (${m[1] || m[4] ? '' : '!('}Test-Path ${m[3] || m[6]}${kind}${m[1] || m[4] ? '' : ')'}) { cmd /c exit 1 }`; }
    else if ((w[0] === 'head' || w[0] === 'tail') && args.length > 1 && !/^-/.test(args.at(-1))) { const n = /^-n?(\d+)$/.exec(args.slice(0, -1).join(''))?.[1]; if (n) s = `Get-Content ${args.at(-1)} -${w[0] === 'head' ? 'TotalCount' : 'Tail'} ${n}`; }
    else if (w[0] === 'python3' || w[0] === 'pip3') s = s.replace(/^(python|pip)3/, '$1');
  } else s = piped.map((x, i) => (i ? filterStage(x.text, i === piped.length - 1) ?? x.text : /^\s*\S+/.test(x.text) ? `${oneCommand(x.text, exported, true)}${/\s$/.test(x.text) ? ' ' : ''}` : x.text)).join('|');
  // { … } of a loop or a condition: what is in it
  if (/\{/.test(s) && /&&|\|\|/.test(s)) s = inBraces(s, exported);
  s = outside(s, (x) => x.replace(/&>\s*\/dev\/null/g, '*> $null').replace(/(\d?)>\s*\/dev\/null/g, '$1> $null'));
  if (!inPipe) s = withStderr(s);
  for (const name of exported) s = s.split(/('[^']*')/).map((x, i) => (i % 2 ? x : x.replace(new RegExp(`\\$(?:\\{${name}\\}|${name}\\b)`, 'g'), `$env:${name}`))).join('');
  return s;
}
// A program that only wrote to stderr has not failed. Windows PowerShell says it has as soon as 2>&1 or 2> stands there, and
// dresses the first line up as an error of its own ("npm run build 2>&1 && npm test" never tested). So its lines come as
// text, and its own exit code counts.
const OF_PS = /^(?:[A-Za-z]+-[A-Za-z]+|ls|dir|gci|cat|type|gc|echo|write|cd|chdir|sl|pushd|popd|rm|ri|del|erase|rd|rmdir|cp|cpi|copy|mv|mi|move|ren|md|mkdir|pwd|gl|ps|kill|sort|select|where|foreach|for|while|do|if|switch|try|function|param|return|throw|exit|iwr|irm|wget|start|sleep|tee|measure|clear|cls|set|sls|help|man)$/i;
function withStderr(s) {
  const stages = splitAt(s, ['|']); const w = wordsOf(stages[0].text); const at = w.findIndex((x) => /^(?:2>&1|2>{1,2}.*|\*>.*)$/.test(x)); if (at < 1) return s;
  const first = plainWord(w[0] === '&' ? w[1] : w[0]); if (OF_PS.test(first) || /^[$({@.[]$|^[$({@[]/.test(first) || /[={}]/.test(w[1] || '')) return s;
  let head = stages[0].text.trimEnd(); let to = '';
  if (w.includes('2>&1')) { const out = /(?:^|\s)(1?>{1,2}\s*(?:"[^"]*"|'[^']*'|[^\s"'&]+))(?=\s|$)/.exec(outside(head, (x) => x)); head = `${(out ? head.replace(out[1], '') : head).replace(/\s*2>&1/, '').trimEnd()} 2>&1 | ForEach-Object { "$_" }`; to = out ? ` ${out[1]}` : ''; }
  const rest = stages.slice(1).map((x) => ` | ${x.text.trim()}`).join('');
  return `$LASTEXITCODE = $null; ${head}${to || rest}; if (${/Select-Object -First/.test(rest) ? '$LASTEXITCODE' : '$LASTEXITCODE -ne 0'}) { cmd /c "exit $(if ($LASTEXITCODE) { $LASTEXITCODE } else { 1 })" } else { $null }`;
}
function inBraces(s, exported) {
  let out = ''; let from = 0;
  for (let i = 0; i < s.length;) {
    const to = pastText(s, i); if (to > i) { i = to; continue; }
    if (s[i] !== '{' || s[i - 1] === '$' || s[i - 1] === '@') { i++; continue; }
    let deep = 0; let k = i; while (k < s.length) { const p = pastText(s, k); if (p > k) { k = p; continue; } if (s[k] === '{') deep++; else if (s[k] === '}' && !--deep) break; k++; }
    if (k >= s.length) break;
    out += `${s.slice(from, i + 1)} ${convert(s.slice(i + 1, k).trim(), exported)} `; from = k; i = k + 1;
  }
  return out + s.slice(from);
}
function noComment(s) { for (let i = 0; i < s.length;) { const to = pastText(s, i); if (to > i && s[i] === '#') return s.slice(0, i) + s.slice(to); i = Math.max(to, i + 1); } return s; } // (in { … } it would hide the bracket)
// a && b || c, from left to right as bash reads it. last: nothing comes after it, so how it went is how the command went.
function chain(parts, exported, last) {
  const cmds = parts.map((p) => oneCommand(parts.length > 1 ? noComment(p.text) : p.text, exported));
  if (parts.slice(0, -1).every((p) => p.op === '&&') || parts.length === 2) {
    let out = cmds.at(-1); for (let i = cmds.length - 2; i >= 0; i--) out = `${cmds[i]}; if (${parts[i].op === '&&' ? '$?' : '-not $?'}) { ${out} }`;
    return out;
  }
  return cmds.map((c, i) => { const op = parts[i - 1]?.op; const end = i === cmds.length - 1; const run = end ? c : `${c}; $chOk = $?`; return i ? `if (${op === '&&' ? '$chOk' : '-not $chOk'}) { ${run} }${end && op === '&&' && last ? ' else { cmd /c exit 1 }' : ''}` : run; }).join('; ');
}
function convert(src, exported = new Set()) {
  const all = splitAt(src, ['&&', '||', ';', '\n']); let out = ''; let group = [];
  all.forEach((p, i) => {
    group.push(p); if (p.op === '&&' || p.op === '||') return;
    const text = group.map((x) => x.text).join(''); const pad = /^\s*/.exec(group[0].text)[0]; const tail = /\s*$/.exec(p.text)[0];
    out += (text.trim() ? pad + chain(group, exported, !all.slice(i + 1).some((x) => x.text.trim())) + (group.length > 1 || p.op ? tail.replace(/\S/g, '') : tail) : group.map((x) => x.text).join('')) + p.op; group = [];
  });
  return out;
}

export function toPowerShell(cmd) {
  const src = String(cmd || ''); const joined = src.replace(/[ \t]*\\\r?\n[ \t]*/g, ' '); // (a line that goes on after a \)
  const out = convert(joined);
  return { command: out, changed: out.trim() !== src.trim() };
}
// How a PowerShell of ours starts: what it prints comes back as UTF-8, and > writes UTF-8 (Windows PowerShell writes UTF-16,
// which no .env, .gitignore or script survives).
export const PS_START = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $PSDefaultParameterValues['Out-File:Encoding']='utf8'; ";
// And how it ends: with the program's own exit code. By itself PowerShell says 1 for every failure (and a hook that ends with 2
// to stop the AI stopped nothing).
const PS_END = '\nif (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE } else { exit 1 } }';
export const psCommand = (command) => `${PS_START}${command}${PS_END}`;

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
    try { const pj = JSON.parse(fs.readFileSync(path.join(ws, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); listed = !!({ ...pj.dependencies, ...pj.devDependencies }[pkg]); } catch { /* no package.json */ }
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
    try { pj = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { /* not a package */ }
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
  if (!onPathCache.has(cmd)) onPathCache.set(cmd, ask({ file: process.platform === 'win32' ? 'where' : 'which', args: [cmd], timeout: 4000 }).status === 0);
  return onPathCache.get(cmd);
}
// It asks four programs, npm alone takes most of a second: where that can wait, `await answered(pcTools)` (lib/ask.js).
export function pcTools() {
  if (envCache) return envCache;
  const lines = ['python --version', 'npm --version', 'git --version', ...(process.platform === 'win32' ? ['pwsh -NoProfile -Command "$PSVersionTable.PSVersion.ToString()"'] : [])];
  const [py, npm, git, pwsh = ''] = askAll(lines.map((file) => ({ file, timeout: 4000, shell: true }))).map((r) => (r.status === 0 ? String(r.stdout || r.stderr).trim().split('\n')[0] : ''));
  envCache = { node: process.version, npm, git, python: /^Python \d/.test(py) ? py.replace(/^Python /, '') : '', pwsh };
  return envCache;
}
export const pcToolsNow = () => envCache; // what is known already (null: not asked yet)
