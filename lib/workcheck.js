// Post-edit work checks (ripgrep path lookup, project verify command, leftover rename hits, slow spots),
// moved out of server.js.
import fs from 'node:fs';
import path from 'node:path';
import { skipDirReason, LARGE_FILE } from './scan.js';
import { pcTools, onPath } from './shellfix.js';
import { slowSpots } from './perflint.js';

// ---------------------------------------------------------------- checking the work before "done"
// A weak harness lets a small model rename a function in one file, declare victory and leave the caller broken.
// Before the agent finishes a turn that changed code, the app asks here: which command checks this project
// (npm test, node main.js, pytest...), and is a renamed function still used under its old name somewhere?
export const CODE_FILE = /\.(m?[jt]sx?|cjs|vue|svelte|py|pyw|rb|php|go|rs|java|kt|cs|swift|dart|lua|c|cc|cpp|h|hpp|html?|ps1|sh)$/i;
// ---- ripgrep: on PATH, or the copy that VS Code and the editors built on it (Cursor, Antigravity, Windsurf…) ship
// with (nothing is downloaded for it).
let rgBin;
export function rgPath() {
  if (rgBin !== undefined) return rgBin;
  rgBin = '';
  if (process.env.COMEDY_NO_RG) return rgBin;
  if (onPath('rg')) return (rgBin = 'rg');
  const inApp = (app) => ['node_modules', 'node_modules.asar.unpacked'].map((nm) => path.join(app, nm, '@vscode', 'ripgrep', 'bin', process.platform === 'win32' ? 'rg.exe' : 'rg'));
  const apps = [];
  for (const base of [path.join(process.env.LOCALAPPDATA || '', 'Programs'), process.env.ProgramFiles || '']) {
    if (!base) continue;
    let names = [];
    try { names = fs.readdirSync(base); } catch { /* none */ }
    for (const n of names) apps.push(path.join(base, n, 'resources', 'app'));
  }
  apps.push('/Applications/Visual Studio Code.app/Contents/Resources/app', '/usr/share/code/resources/app');
  for (const p of apps.flatMap(inApp)) if (fs.existsSync(p)) return (rgBin = p);
  return rgBin;
}

export function createWorkCheck({ resolveIn }) {
  function verifyCommand(ws, files = []) {
    const root = resolveIn(ws, '.');
    const has = (f) => { try { return fs.existsSync(path.join(root, f)); } catch { return false; } };
    let pj = null;
    try { pj = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { /* none */ }
    const test = pj?.scripts?.test;
    const top = (() => { try { return fs.readdirSync(root); } catch { return []; } })();
    const exts = files.map((f) => path.extname(String(f)).toLowerCase());
    const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };
    // A JavaScript project's own test script, with the package manager its lock file names.
    if (test && !/no test specified/i.test(test)) return has('pnpm-lock.yaml') && onPath('pnpm') ? 'pnpm test' : has('yarn.lock') && onPath('yarn') ? 'yarn test' : (has('bun.lockb') || has('bun.lock')) && onPath('bun') ? 'bun test' : 'npm test';
    // Other kinds of projects, by the file that says what they are (only when their tool is on this PC).
    const win = process.platform === 'win32';
    const stacks = [
      [() => has('deno.json') || has('deno.jsonc'), 'deno', 'deno test'],
      [() => has('Cargo.toml'), 'cargo', 'cargo test'],
      [() => has('go.mod'), 'go', 'go test ./...'],
      [() => top.some((f) => /\.(sln|csproj|fsproj)$/i.test(f)), 'dotnet', top.some((f) => /test/i.test(f) && /\.(csproj|fsproj)$/i.test(f)) || top.some((f) => /\.sln$/i.test(f)) ? 'dotnet test' : 'dotnet build'],
      [() => has('pom.xml'), 'mvn', 'mvn -q test'],
      [() => has(win ? 'gradlew.bat' : 'gradlew'), '', win ? '.\\gradlew.bat test' : './gradlew test'],
      [() => has('build.gradle') || has('build.gradle.kts'), 'gradle', 'gradle test'],
      [() => has('pubspec.yaml'), /flutter:/.test(read('pubspec.yaml')) ? 'flutter' : 'dart', /flutter:/.test(read('pubspec.yaml')) ? 'flutter test' : 'dart test'],
      [() => has('Package.swift'), 'swift', 'swift test'],
      [() => has('Gemfile') && has('spec'), 'bundle', 'bundle exec rspec'],
      [() => has('Rakefile'), 'rake', 'rake test'],
      [() => !!(() => { try { return JSON.parse(read('composer.json')).scripts?.test; } catch { return ''; } })(), 'composer', 'composer test'],
      [() => has('phpunit.xml') || has('phpunit.xml.dist'), 'php', win ? 'php vendor\\bin\\phpunit' : 'php vendor/bin/phpunit'],
      [() => has('mix.exs'), 'mix', 'mix test'],
      [() => has('CMakeLists.txt') && has('build'), 'ctest', 'ctest --test-dir build'],
      [() => /^test:/m.test(read('Makefile')), 'make', 'make test'],
    ];
    const exts2 = new Set(exts);
    const forFiles = { cargo: ['.rs'], go: ['.go'], dotnet: ['.cs', '.fs', '.vb'], mvn: ['.java', '.kt'], gradle: ['.java', '.kt', '.kts'], '': ['.java', '.kt', '.kts'], flutter: ['.dart'], dart: ['.dart'], swift: ['.swift'], bundle: ['.rb'], rake: ['.rb'], composer: ['.php'], php: ['.php'], mix: ['.ex', '.exs'], deno: ['.ts', '.tsx', '.js'], ctest: ['.c', '.cc', '.cpp', '.h', '.hpp'], make: [] };
    for (const [fits, tool, cmd] of stacks) {
      if (!fits()) continue;
      if (tool && !onPath(tool)) continue;
      if (files.length && forFiles[tool]?.length && !forFiles[tool].some((e) => exts2.has(e))) continue; // the change was not in this kind of file
      return cmd;
    }
    if (exts.includes('.py')) {
      if (!pcTools().python) return null;
      if (has('tests') || has('pytest.ini') || /\[tool\.pytest/.test(read('pyproject.toml')) || top.some((f) => /^test_.*\.py$|_test\.py$/.test(f))) return 'python -m pytest -q';
      const entry = ['main.py', 'app.py', 'run.py'].find(has) || files.find((f) => /\.py$/i.test(f));
      return entry ? `python ${entry}` : null;
    }
    if (exts.some((e) => ['.js', '.mjs', '.cjs'].includes(e))) {
      if (top.some((f) => /\.test\.[cm]?js$/.test(f)) || has('test') || has('tests')) return 'node --test';
      const entry = [pj?.main, 'main.js', 'index.js', 'app.js', 'cli.js'].filter(Boolean).find(has);
      return entry ? `node ${entry}` : null;
    }
    return null;
  }
  function leftoverUses(ws, renames = []) {
    const root = resolveIn(ws, '.');
    const out = [];
    for (const r of renames.slice(0, 4)) {
      const from = String(r?.from || '');
      if (from.length < 3 || !/^[A-Za-z_$][\w$]*$/.test(from)) continue;
      const re = new RegExp(`(^|[^\\w$])${from.replace(/\$/g, '\\$')}(?![\\w$])`);
      const hits = [];
      let seen = 0;
      const walk = (dir, depth) => {
        if (depth > 8 || hits.length >= 6 || seen > 3000) return;
        let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          if (hits.length >= 6) return;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) { if (!e.name.startsWith('.') && !skipDirReason(dir, e.name)) walk(full, depth + 1); continue; }
          if (!CODE_FILE.test(e.name)) continue;
          seen++;
          let text; try { if (fs.statSync(full).size > LARGE_FILE) continue; text = fs.readFileSync(full, 'utf8'); } catch { continue; }
          text.split(/\r?\n/).forEach((line, i) => { if (hits.length < 6 && re.test(line) && !/^\s*(\/\/|#|\*)/.test(line)) hits.push(`${path.relative(root, full).split(path.sep).join('/')}:${i + 1}: ${line.trim().slice(0, 100)}`); });
        }
      };
      walk(root, 0);
      if (hits.length) out.push({ from, to: String(r.to || ''), hits });
    }
    return out;
  }
  // Slow spots in the files changed this turn (lib/perflint.js): the speed check, next to the run check.
  function slowIn(ws, files) {
    const list = [];
    for (const f of files.slice(0, 40)) {
      try { const full = resolveIn(ws, String(f)); const st = fs.statSync(full); if (st.isFile() && st.size < 400000) list.push({ path: String(f).replace(/\\/g, '/'), text: fs.readFileSync(full, 'utf8') }); } catch { /* gone or unreadable */ }
    }
    return slowSpots(list);
  }
  function workCheck(ws, files, renames) {
    return { verify: verifyCommand(ws, files), leftovers: leftoverUses(ws, renames), slow: slowIn(ws, files) };
  }
  return { verifyCommand, leftoverUses, slowIn, workCheck };
}
