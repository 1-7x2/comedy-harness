// What bash habits do in Windows PowerShell (lib/shellfix.js), each compared with what Git Bash does (2026-12-28). 19 of 57 usual
// commands did something else, some without a word: "grep -v x" showed x, "a && b || c" left out c, 'mkdir -p "my dir"' made
// "my, dir", "rm -rf dist && npm run build" never built without a dist, "export A=1; node x" never ran node, and whatever wrote to
// stderr had "failed" once 2>&1 or 2>/dev/null stood behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PS_START, psCommand, toPowerShell } from '../../lib/shellfix.js';
import { runHooks } from '../../lib/hooks.js';

const ps = (c) => toPowerShell(c).command;
test('what PowerShell can read already stays as it is', () => {
  for (const c of ['npm test', 'Get-Process | Where-Object { $_.Name -eq "x" }', '$a = @"\nfoo && bar; rm -rf x\n"@\n$a', 'node -e "a && b; c | head -5"', "echo 'x; rm -rf y'", 'Get-Content a.txt 2>&1', '$x = npm test 2>&1; $x[-1]', 'cd "C:\\my dir\\"; dir', 'foreach ($f in 1..3) { $f; "a" }', 'git log --format="%h | head -3"', 'echo hi # don\'t && do']) assert.deepEqual(toPowerShell(c), { command: c, changed: false }, c);
});

test('each part of a command is read for itself, and words in quotes stay together', () => {
  assert.equal(ps('rm -rf "my dir" dist; npm run build'), "foreach ($chOld in \"my dir\", 'dist') { if (Test-Path $chOld) { Remove-Item -Recurse -Force $chOld } }; npm run build");
  // A variable with nothing in it would make "$DIR"/* the whole drive. (Only read here, never run.)
  for (const c of ['rm -rf "$DIR"/*', 'rm -rf $DIR/x', 'rm -r "$DIR/x"', 'rm $DIR/*', 'rm -rf ${DIR}/x 2>/dev/null || true']) assert.match(ps(c), /^foreach \(\$chOld in "[^"]+"\) \{ if \(\$chOld -match '\^\[\\\\\/\]\(\?!\[\\\\\/\]\)'\) \{ throw 'A variable in this path is empty, so nothing was deleted\.' \}; /, c);
  assert.equal(ps('DIR=dist; rm -rf $DIR'), "$DIR = 'dist'; foreach ($chOld in $DIR) { if (Test-Path $chOld) { Remove-Item -Recurse -Force $chOld } }"); assert.equal(ps('rm -rf app/[id]'), "foreach ($chOld in 'app/[id]') { if (Test-Path -LiteralPath $chOld) { Remove-Item -Recurse -Force -LiteralPath $chOld } }");
  assert.equal(ps('Remove-Item a, b'), 'Remove-Item a, b'); assert.equal(ps('rm -Recurse -Force a, b'), 'rm -Recurse -Force a, b'); assert.equal(ps('ls -Path src -Filter *.js'), 'ls -Path src -Filter *.js');
  assert.equal(ps('mkdir -p "a b/c" src/{x,y}\ncd src'), 'New-Item -ItemType Directory -Force -Path "a b/c", src/x, src/y | Out-Null\ncd src');
  assert.equal(ps('export FOO=1; echo $FOO "${FOO}" \'$FOO\''), "$env:FOO = '1'; echo $env:FOO \"$env:FOO\" '$FOO'");
  assert.equal(ps('export PATH="$PWD/bin:$PATH" && x'), '$env:PATH = "$PWD/bin;$($env:PATH)"; if ($?) { x }');
  assert.equal(ps('a && b || c'), 'a; $chOk = $?; if ($chOk) { b; $chOk = $? }; if (-not $chOk) { c }');
  assert.match(ps('cat a | grep -v "x y" | head'), /Out-String -Stream \| Select-String -CaseSensitive -NotMatch "x y" \| Select-Object -First 10$/);
  assert.equal(ps('curl -s http://127.0.0.1'), 'curl.exe -s http://127.0.0.1'); assert.equal(ps('curl http://127.0.0.1 -UseBasicParsing'), 'curl http://127.0.0.1 -UseBasicParsing');
});

test('the way of the old command window, too: dir "x" /b (PowerShell takes /b for a folder, qwen3.5:4b 2027-01-02)', () => {
  for (const [c, want] of [['dir "C:\\my dir\\Documents" /b', 'Get-ChildItem "C:\\my dir\\Documents" -Name'], ['dir /b', 'Get-ChildItem -Name'], ['dir /s /b *.js', 'Get-ChildItem *.js -Recurse | ForEach-Object { $_.FullName }'], ['dir src /a', 'Get-ChildItem src -Force'], ['dir /b | findstr js', 'Get-ChildItem -Name | findstr js'], ['dir', 'dir'], ['dir C:\\x', 'dir C:\\x'], ['dir /home', 'dir /home']]) assert.equal(ps(c), want, c);
});

const BASH = 'C:/Program Files/Git/bin/bash.exe';
const LIST = [
  'node -e "process.exit(1)" && echo ok || echo failed', 'node -e "process.exit(0)" || echo fallback && echo next', 'node -e "process.exit(3)" && echo ok', 'false && true && echo x || false', 'node -e "process.exit(1)" || true',
  'rm -rf dist && echo built', 'rm -rf "my dir" sub; echo gone', 'rm -r -f sub', 'mkdir -p "new dir/deep" src/{a,b}; echo made', 'touch "new file.txt" b.txt', 'export FOO=1; node -e "console.log(process.env.FOO)"',
  '(cd sub && ls > /dev/null) && node -e "console.log(require(\'fs\').existsSync(\'sub\'))"', 'cd sub && echo in\necho always', 'cat a.txt | grep -v one', 'cat a.txt | grep -E "one|three"', 'cat a.txt | grep -ic TWO', 'cat a.txt | wc -l', 'ls | grep config | wc -l',
  'node -e "console.error(5)" 2>/dev/null && echo next', 'node -e "console.error(5)" 2>&1 | tail -1', 'node -e "console.error(5);process.exit(2)" 2>&1 && echo next', 'node -e "console.error(5)" > o.txt 2>&1 && cat o.txt', 'nosuchprog 2>/dev/null || echo missing', 'node -e "process.exit(5)"', 'node -e "process.exit(7)" 2>&1', 'echo a; node -e "process.exit(4)" | tail -1; echo b', 'command -v node >/dev/null 2>&1 && echo has', '[ -f a.txt ] && echo there || echo not', '[ ! -d nope ] && echo none',
  // names that mean something else to PowerShell, several files, variables, and what is thrown away behind a command
  'mkdir -p "app/[id]" && touch "app/[id]/p.js" && ls "app/[id]" | wc -l && rm "app/[id]/p.js" && echo ok', 'mkdir -p "app/[id]" && cp a.txt "app/[id]/a.js" && [ -f "app/[id]/a.js" ] && cp -r "app/[id]" "app/[slug]" && rm -rf "app/[id]" && mv "app/[slug]/a.js" b.js && head -1 b.js', 'mkdir -p node_modules/@types/node && rm -rf node_modules/@types/node && echo ok', 'mkdir a+b && rm -rf a+b "my dir"/in.txt; echo ok',
  'rm -rf sub 2>/dev/null || true', 'rm -f a.txt nope 2>/dev/null && echo ok', 'mkdir s2 s3 && cp a.txt config.js s2 && mv -f a.txt config.js && echo ok', 'cat a.txt a.txt | wc -l', 'D=sub; cat "$D"/s.txt > /dev/null && cp "$D"/s.txt "my dir"/b.txt && echo "$D"', 'V=$(cat a.txt | head -1) && echo "it is $V"', 'export N=5; N=6; node -e "console.log(process.env.N)"',
];
test('a hook that is a program and ends with 2 stops what the AI wanted to do', { skip: process.platform !== 'win32' && 'Windows only' }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-hook2-')); fs.mkdirSync(path.join(home, '.comedy')); fs.writeFileSync(path.join(home, 'no.js'), "console.error('not that one'); process.exit(2);");
  fs.writeFileSync(path.join(home, '.comedy', 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ command: 'node no.js' }] } }));
  const r = await runHooks('PreToolUse', { tool_name: 'run_command' }, home, { home, shellFor: (c) => ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCommand(ps(c))]] });
  assert.deepEqual([r.decision, r.reason], ['block', 'not that one']); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
});

test('the same command does the same in PowerShell as in bash', { skip: (process.platform !== 'win32' && 'Windows only') || (!fs.existsSync(BASH) && 'no Git Bash here'), timeout: 180000 }, async () => {
  const make = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-bash-')); for (const [f, t] of [['my dir/in.txt', 'x'], ['sub/s.txt', 's'], ['a.txt', 'one\nTwo\n\nthree\nconfig\n'], ['config.js', 'x']]) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } return d; };
  const tree = (d) => fs.readdirSync(d, { recursive: true }).map((f) => f.replace(/\\/g, '/')).sort().join(' ');
  const go = (file, args, cwd) => new Promise((r) => { execFile(file, args, { cwd, windowsHide: true, timeout: 60000 }, (e, out) => r({ out: String(out).replace(/\s+/g, ' ').trim(), code: e ? e.code : 0 })); });
  await Promise.all([0, 1, 2, 3].map(async (w) => { for (let i = w; i < LIST.length; i += 4) {
    const c = LIST[i]; const [d1, d2] = [make(), make()]; const [b, p] = await Promise.all([go(BASH, ['-lc', c], d1), go('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCommand(ps(c))], d2)]);
    assert.deepEqual({ ...p, files: tree(d2) }, { ...b, files: tree(d1) }, `${c}\n=> ${ps(c)}`); for (const d of [d1, d2]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 });
  } }));
  const d = make(); await go('powershell.exe', ['-NoProfile', '-Command', `${PS_START}echo KEY=ü > .env`], d); assert.equal(fs.readFileSync(path.join(d, '.env'), 'utf8').replace(/^\uFEFF/, '').trim(), 'KEY=ü', 'and > writes UTF-8'); fs.rmSync(d, { recursive: true, force: true });
});
