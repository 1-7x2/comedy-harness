// Which images "docker compose up" and "docker build" need. Both fetch what is missing without a word, and lib/dockerimages.js asks
// before that. A compose file is read by docker itself ("docker compose config": its variables, its other files, its profiles); a
// Dockerfile is read here, because docker has no command that only looks at it.
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseShell } from './shellast.js';

// Switches of docker itself that take a value: docker --context far run …
export const VALUE_BEFORE = new Set(['-H', '--host', '-c', '--context', '--config', '-l', '--log-level', '--tlscacert', '--tlscert', '--tlskey', '--connection', '--url', '--identity']);
export function pastSwitches(args, i, takesValue) {
  while (i < args.length && args[i].startsWith('-')) i += takesValue(args[i]) ? 2 : 1;
  return i;
}
const COMPOSE_VALUE = new Set(['-f', '--file', '-p', '--project-name', '--profile', '--project-directory', '--env-file', '--progress', '--ansi', '--parallel']);
const VALUES = { // after the command of compose; every other switch stands alone
  up: ['--attach', '--exit-code-from', '--no-attach', '--pull', '--scale', '-t', '--timeout', '--wait-timeout'], create: ['--pull', '--scale'], watch: [],
  run: ['-e', '--env', '--env-from-file', '--entrypoint', '-l', '--label', '--name', '-p', '--publish', '--pull', '-u', '--user', '-v', '--volume', '-w', '--workdir', '--cap-add', '--cap-drop'],
  build: ['--build-arg', '--builder', '-m', '--memory', '--ssh', '--provenance', '--sbom', '--progress'],
};
const BUILD_ALONE = new Set(['--no-cache', '--pull', '--push', '--load', '-q', '--quiet', '--rm', '--force-rm', '--squash', '--compress', '--check', '-D', '--debug', '--disable-content-trust', '--provenance', '--sbom', '--help']);

// -> { flags: { '--pull': ['always'] }, rest }. first: after the first word without a dash comes a command of its own (compose run web npm test)
function readArgs(args, takesValue, first = false) {
  const flags = {}; const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]; if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    if (!a.startsWith('-') || a === '-') { rest.push(a); if (first) break; continue; }
    const cut = a.indexOf('='); const name = cut < 0 ? a : a.slice(0, cut); (flags[name] ||= []).push(cut >= 0 ? a.slice(cut + 1) : takesValue(a) ? args[++i] ?? '' : true);
  }
  return { flags, rest };
}
const on = (f) => !!f && !['false', '0'].includes(String(f.at(-1))); const all = (flags, ...names) => names.flatMap((n) => flags[n] || []).map(String);
const pairs = (list) => Object.fromEntries(list.map((x) => { const i = x.indexOf('='); return i < 0 ? [x, process.env[x] || ''] : [x.slice(0, i), x.slice(i + 1)]; }));

// What a command builds, or starts from a compose file. cwd: where it runs; a "cd" in front of it counts.
export function dockerJobs(command, cwd) {
  const jobs = []; let dir = cwd;
  for (const { baseName, argv, env } of parseShell(String(command || '')).commands) {
    if (['cd', 'chdir', 'pushd', 'set-location', 'sl'].includes(baseName)) { const to = argv.slice(1).find((a) => !a.startsWith('-') && !(process.platform === 'win32' && /^\/d$/i.test(a))); if (to) dir = path.resolve(dir, to.replace(/^~(?=[\\/]|$)/, os.homedir())); continue; }
    const alone = baseName === 'docker-compose' || baseName === 'podman-compose'; if (!alone && baseName !== 'docker' && baseName !== 'podman') continue;
    const set = Object.fromEntries((env || []).map((x) => [x.name, x.value])); let at = alone ? 1 : pastSwitches(argv, 1, (a) => VALUE_BEFORE.has(a)); const before = alone ? [] : argv.slice(1, at);
    if (alone || argv[at] === 'compose') {
      if (!alone) at++; const start = at; at = pastSwitches(argv, at, (a) => COMPOSE_VALUE.has(a)); const globals = argv.slice(start, at); const sub = argv[at];
      if (!Object.hasOwn(VALUES, sub || '') || globals.includes('--dry-run')) continue;
      const { flags, rest } = readArgs(argv.slice(at + 1), (a) => VALUES[sub].includes(a), sub === 'run'); const { flags: g } = readArgs(globals, (a) => COMPOSE_VALUE.has(a));
      jobs.push({
        kind: 'compose', bin: baseName, cli: [...before, ...(alone ? [] : ['compose']), ...globals], dir, env: set, sub, services: rest, files: all(g, '-f', '--file'), folder: all(g, '--project-directory').at(-1) || '',
        profiles: [...all(g, '--profile'), ...String(set.COMPOSE_PROFILES ?? process.env.COMPOSE_PROFILES ?? '').split(',')].map((x) => x.trim()).filter(Boolean),
        build: on(flags['--build']), noBuild: on(flags['--no-build']), noDeps: on(flags['--no-deps']), args: pairs(all(flags, '--build-arg')), pull: sub === 'build' ? (on(flags['--pull']) ? 'always' : '') : all(flags, '--pull').at(-1) || '',
      });
      continue;
    }
    if (['image', 'buildx', 'builder'].includes(argv[at])) at = pastSwitches(argv, at + 1, (a) => a === '--builder'); if (argv[at] !== 'build') continue;
    const { flags, rest } = readArgs(argv.slice(at + 1), (a) => !BUILD_ALONE.has(a)); if (flags['--help'] || flags['--check']) continue;
    jobs.push({ kind: 'build', bin: baseName, dir, env: set, context: rest.at(-1) ?? '.', dockerfile: all(flags, '-f', '--file').at(-1) || '', args: pairs(all(flags, '--build-arg')), target: all(flags, '--target').at(-1) || '', pull: on(flags['--pull']) ? 'always' : '', text: String(command) });
  }
  return jobs;
}

// ---------------------------------------------------------------- a Dockerfile
const CPU = { x64: 'amd64', arm64: 'arm64', ia32: '386', arm: 'arm' }[process.arch] || process.arch;
const PLATFORM = { TARGETOS: 'linux', TARGETARCH: CPU, TARGETPLATFORM: `linux/${CPU}`, TARGETVARIANT: '', BUILDOS: 'linux', BUILDARCH: CPU, BUILDPLATFORM: `linux/${CPU}`, BUILDVARIANT: '' };
const fill = (s, vars) => String(s).replace(/\$\{(\w+)(?::?([-+])([^}]*))?\}|\$(\w+)/g, (whole, a, how, other, b) => { const v = vars[a || b]; if (how === '+') return v ? other : ''; if (v) return v; return how === '-' ? other : v === undefined ? whole : ''; });
const bare = (s) => String(s).replace(/^(["'])(.*)\1$/, '$2');

// Its lines: comments gone, lines that go on put together, and what stands in a "RUN <<EOF" left out
function dockerLines(text) {
  const raw = String(text).replace(/^\ufeff/, '').split(/\r\n|\n|\r/); const go = /^#\s*escape\s*=\s*`/im.test(raw.slice(0, 5).join('\n')) ? /`\s*$/ : /\\\s*$/; const out = []; let line = '';
  for (let i = 0; i < raw.length; i++) {
    if (/^\s*#/.test(raw[i]) || (line && !raw[i].trim())) continue;
    if (go.test(raw[i])) { line += `${raw[i].replace(go, '')} `; continue; }
    line += raw[i]; const ends = /^\s*(?:RUN|COPY|ADD)\s/i.test(line) ? [...line.matchAll(/<<-?\s*["']?([A-Za-z_]\w*)["']?/g)].map((m) => m[1]) : []; if (line.trim()) out.push(line.trim()); line = '';
    for (const end of ends) while (++i < raw.length && raw[i].trim() !== end);
  }
  if (line.trim()) out.push(line.trim()); return out;
}
// The images that building it starts from: FROM, COPY --from and RUN --mount of every stage that the target needs. (The "# syntax" image is a
// few MB of docker's own building program: not asked about.)
export function imagesOfDockerfile(text, { args = {}, target = '' } = {}) {
  const vars = { ...PLATFORM }; const stages = [];
  for (const line of dockerLines(text)) {
    const [, word, rest] = /^(\w+)\s+([\s\S]+)$/.exec(line) || []; if (!word) continue; const what = word.toUpperCase();
    if (what === 'ARG' && !stages.length) for (const x of rest.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) || []) { const i = x.indexOf('='); const name = i < 0 ? x : x.slice(0, i); if (Object.hasOwn(args, name)) vars[name] = args[name]; else if (i >= 0) vars[name] = fill(bare(x.slice(i + 1)), vars); }
    else if (what === 'FROM') { const p = rest.split(/\s+/).filter((x) => !x.startsWith('--')); stages.push({ from: fill(bare(p[0] || ''), vars), name: /^as$/i.test(p[1] || '') ? String(p[2] || '').toLowerCase() : '', uses: [] }); }
    else if (stages.length && (what === 'COPY' || what === 'RUN')) for (const m of rest.matchAll(what === 'COPY' ? /(?:^|\s)--from=(\S+)/g : /(?:^|\s)--mount=\S*?\bfrom=([^,\s]+)/g)) stages.at(-1).uses.push(fill(bare(m[1]), vars));
  }
  const find = (ref, before) => { const r = String(ref).toLowerCase(); for (let i = before - 1; i >= 0; i--) if (stages[i].name && stages[i].name === r) return i; return /^\d+$/.test(r) && Number(r) < before ? Number(r) : -1; };
  const seen = new Set(); const images = new Set(); const visit = (i) => { if (i < 0 || seen.has(i)) return; seen.add(i); for (const ref of [stages[i].from, ...stages[i].uses]) { const j = find(ref, i); if (j >= 0) visit(j); else if (ref && ref !== 'scratch') images.add(ref); } };
  const wanted = target ? find(target, stages.length) : -1; visit(wanted >= 0 ? wanted : stages.length - 1); return [...images];
}

// ---------------------------------------------------------------- what a job needs
// config(job) -> what "docker compose config --format json" says, or null; has(image) -> is it here? -> [{ image, always, build }]
export async function imagesNeeded(job, { config, has, read = (f) => fsp.readFile(f, 'utf8') }) {
  const out = []; const add = (image, more = {}) => { if (image && !out.some((x) => x.image === image)) out.push({ image, always: false, build: false, ...more }); };
  const build = async ({ context = '.', dockerfile = '', inline = '', args = {}, target = '' }, dir, always) => {
    if (/^(?:https?|git|ssh):\/\/|^git@|^github\.com\//i.test(context)) { add(context, { always: true, build: true }); return; } // (the project itself comes from the internet)
    let text = inline; const folder = path.resolve(dir, context === '-' ? '.' : context);
    if (!text && (context === '-' || dockerfile === '-')) text = String(job.text || '').split('\n').slice(1).join('\n'); // (docker build - <<EOF)
    if (!text) for (const f of dockerfile ? [path.resolve(job.kind === 'build' ? dir : folder, dockerfile)] : ['Dockerfile', ...(job.bin.startsWith('podman') ? ['Containerfile'] : [])].map((n) => path.join(folder, n))) { try { text = await read(f); break; } catch { /* not there: docker says so itself */ } }
    for (const image of imagesOfDockerfile(text, { args, target })) add(image, { always, build: true });
  };
  if (job.kind === 'build') { await build(job, job.dir, job.pull === 'always'); return out; }

  const c = await config(job); if (!c?.services) return out; const services = c.services; const active = (n) => { const p = services[n]?.profiles || []; return !p.length || p.some((x) => job.profiles.includes(x)) || job.profiles.includes('*'); };
  const want = new Set(); const take = (n) => { if (!services[n] || want.has(n)) return; want.add(n); if (job.noDeps || job.sub === 'build') return; const d = services[n].depends_on; for (const x of Array.isArray(d) ? d : Object.keys(d || {})) take(x); };
  for (const n of job.services.length ? job.services : Object.keys(services).filter(active)) take(n);
  for (const n of want) {
    const s = services[n]; const own = s.image || `${c.name || path.basename(job.dir)}-${n}`; const never = job.pull === 'never' || s.pull_policy === 'never'; const from = typeof s.build === 'string' ? { context: s.build } : s.build && { context: s.build.context, dockerfile: s.build.dockerfile, inline: s.build.dockerfile_inline, args: { ...s.build.args, ...job.args }, target: s.build.target };
    if (job.sub === 'build') { if (from) await build(from, job.dir, job.pull === 'always' || s.build.pull === true); continue; }
    if (from && !job.noBuild) {
      if (!job.build && s.pull_policy !== 'build' && await has(own)) continue; await build(from, job.dir, s.build.pull === true);
      if (!job.build && !never && s.image?.includes('/')) add(s.image); continue; // (compose looks for it on its website before it builds; "shop-web" is only the name for what is built here)
    }
    if (!never) add(own, { always: job.pull === 'always' });
  }
  return out;
}

// For a compose that can't say it as JSON (an old docker-compose, podman-compose): the "image:" lines of its files
export async function composeByHand(job, read = (f) => fsp.readFile(f, 'utf8')) {
  const dir = path.resolve(job.dir, job.folder || '.'); const vars = { ...process.env, ...job.env }; try { for (const l of (await read(path.join(dir, '.env'))).split(/\r?\n/)) { const m = /^\s*(?:export\s+)?(\w+)\s*=\s*(.*?)\s*$/.exec(l); if (m) vars[m[1]] ??= bare(m[2]); } } catch { /* none */ }
  const services = {}; let n = 0; const names = job.files.length ? job.files.map((f) => path.resolve(job.dir, f)) : ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml'].map((f) => path.join(dir, f));
  for (const f of names) { let t; try { t = await read(f); } catch { continue; } for (const m of t.matchAll(/^[ \t]+image:[ \t]*([^\s#]+)/gm)) { const image = fill(bare(m[1]), vars); if (!image.includes('$')) services[`s${++n}`] = { image }; } if (!job.files.length) break; }
  return n ? { name: '', services, whole: true } : null;
}
