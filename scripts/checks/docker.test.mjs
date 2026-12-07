// Checks for Docker / Podman / DevContainer environments (Step 25):
// runtime detection on PATH, JSONC devcontainer.json parsing, command building (bind mount :rw/:ro,
// --network none, fixed workspace folder), strict provider API key stripping, path mapping,
// environment normalization/discovery/testing/setup, and dockerTools routing over a fake `docker` on PATH.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DOCKER_TOOLS, isDocker, parseDocker, toDockerUrl, dockerPath, dockerInside,
  hostToContainerPath, containerToHostPath, stripJsonc, parseJsonc,
  findDevcontainerConfig, detectContainerRuntime, isSecretEnvKey, safeContainerEnv,
  cleanHostEnvForDocker, buildRunArgs, buildExecArgs, ensureContainer, dockerRun, dockerTools,
} from '../../lib/docker.js';
import { ENV_TYPES, normalizeEnvironment, discoverEnvironments, testEnvironment, runSetupScript } from '../../lib/environments.js';
import { planEdit, applyHunks } from '../../lib/edit.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-docker-'));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* later */ } });

const WIN = process.platform === 'win32';

// Build a fake `docker` (or `podman`) binary on a dedicated PATH folder so we test real PATH detection,
// exact CLI arguments, host env scrubbing, and tool routing with zero real Docker or POSIX sh dependency.
function makeFakeRuntime(name = 'docker', { stateDir, hostRoot, containerRoot = '/workspace' } = {}) {
  const binDir = path.join(tmp, `bin-${name}-${Math.random().toString(36).slice(2, 7)}`);
  fs.mkdirSync(binDir, { recursive: true });
  const logFile = path.join(binDir, 'invocations.jsonl');
  const scriptFile = path.join(binDir, `fake-${name}.mjs`);
  fs.writeFileSync(scriptFile, `
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const logFile = ${JSON.stringify(logFile)};
const stateFile = ${JSON.stringify(path.join(stateDir || binDir, 'containers.json'))};
const hostRoot = ${JSON.stringify(hostRoot || '')};
const containerRoot = ${JSON.stringify(containerRoot)};

fs.appendFileSync(logFile, JSON.stringify({ argv, envKeys: Object.keys(process.env) }) + '\\n');

const loadState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };
const saveState = (s) => { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(s)); };

if (argv[0] === '--version') {
  process.stdout.write(${JSON.stringify(`${name === 'podman' ? 'podman' : 'Docker'} version 27.1.0-fake\\n`)});
  process.exit(0);
}

if (argv[0] === 'inspect') {
  const cname = argv.at(-1);
  const st = loadState()[cname];
  if (!st) { process.stderr.write('Error: No such object: ' + cname + '\\n'); process.exit(1); }
  process.stdout.write((st.running ? 'true' : 'false') + '\\n');
  process.exit(0);
}

if (argv[0] === 'run') {
  const ni = argv.indexOf('--name');
  const cname = ni >= 0 ? argv[ni + 1] : 'unnamed';
  const st = loadState();
  st[cname] = { running: true, argv };
  saveState(st);
  process.stdout.write('fake-cid-' + cname + '\\n');
  process.exit(0);
}

if (argv[0] === 'start') {
  const cname = argv[1];
  const st = loadState();
  if (!st[cname]) process.exit(1);
  st[cname].running = true;
  saveState(st);
  process.stdout.write(cname + '\\n');
  process.exit(0);
}

if (argv[0] === 'exec') {
  // Parse flags: -i, -t, -w <dir>, -u <user>, -e K=V, then <container> sh -c <script>
  const execEnv = {};
  let workdir = containerRoot;
  let i = 1;
  while (i < argv.length) {
    if (argv[i] === '-i' || argv[i] === '-t') { i++; continue; }
    if (argv[i] === '-w') { workdir = argv[i + 1]; i += 2; continue; }
    if (argv[i] === '-u') { i += 2; continue; }
    if (argv[i] === '-e') {
      const kv = argv[i + 1] || '';
      const eq = kv.indexOf('=');
      if (eq > 0) execEnv[kv.slice(0, eq)] = kv.slice(eq + 1);
      i += 2;
      continue;
    }
    break;
  }
  const cname = argv[i];
  const ci = argv.indexOf('-c', i);
  const script = ci >= 0 ? argv[ci + 1] : '';
  const mapPath = (cp) => {
    const clean = String(cp || containerRoot).replace(/^['"]|['"]$/g, '');
    const norm = path.posix.normalize(clean.startsWith('/') ? clean : path.posix.join(workdir, clean));
    const rel = path.posix.relative(containerRoot, norm);
    return rel ? path.resolve(hostRoot, ...rel.split('/')) : path.resolve(hostRoot);
  };
  const readStdin = () => new Promise((res) => { const c = []; process.stdin.on('data', (d) => c.push(d)); process.stdin.on('end', () => res(Buffer.concat(c).toString('utf8'))); });

  if (script === 'uname -sr && pwd') {
    process.stdout.write('Linux 6.6-fake\\n' + workdir + '\\n');
    process.exit(0);
  }
  if (script.startsWith('test -e ')) {
    const target = mapPath(script.slice(8).trim());
    process.exit(fs.existsSync(target) ? 0 : 1);
  }
  if (script.startsWith('if [ -d ')) {
    const m = /cat -- '([^']+)'/.exec(script);
    const target = mapPath(m[1]);
    if (!fs.existsSync(target)) process.exit(4);
    if (fs.statSync(target).isDirectory()) { process.stderr.write('dir\\n'); process.exit(3); }
    process.stdout.write(fs.readFileSync(target));
    process.exit(0);
  }
  if (script.startsWith('mkdir -p -- "$(dirname -- ')) {
    const m = /cat > '([^']+)'/.exec(script);
    const target = mapPath(m[1]);
    const body = await readStdin();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, body, 'utf8');
    process.exit(0);
  }
  if (script.startsWith('rm -f -- ')) {
    const m = /rm -f -- '([^']+)'/.exec(script);
    fs.rmSync(mapPath(m[1]), { force: true });
    process.exit(0);
  }
  if (script.startsWith('cd -- ') && script.includes('find . -mindepth 1')) {
    const m = /^cd -- '([^']+)'/.exec(script);
    const dm = /-maxdepth (\\d+)/.exec(script);
    const maxD = Number(dm?.[1] || 1);
    const dir = mapPath(m[1]);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { process.stderr.write('not a dir\\n'); process.exit(1); }
    const out = [];
    const walk = (cur, rel, d) => {
      if (d > maxD) return;
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        if (['.git', 'node_modules', '__pycache__', '.venv', 'dist', 'build'].includes(ent.name)) continue;
        const r2 = rel ? rel + '/' + ent.name : ent.name;
        if (ent.isDirectory()) { out.push(r2 + '/'); walk(path.join(cur, ent.name), r2, d + 1); }
        else out.push(r2);
      }
    };
    walk(dir, '', 1);
    out.sort();
    process.stdout.write(out.join('\\n') + (out.length ? '\\n' : ''));
    process.exit(0);
  }
  if (script.startsWith('grep -rnIE ')) {
    const pm = /-e '([^']+)' -- '([^']+)'/.exec(script);
    const rx = new RegExp(pm[1], 'i');
    const cBase = pm[2];
    const dir = mapPath(cBase);
    const hits = [];
    const walk = (cur, cCur) => {
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        if (['.git', 'node_modules', '.venv'].includes(ent.name)) continue;
        const full = path.join(cur, ent.name);
        const cNext = path.posix.join(cCur, ent.name);
        if (ent.isDirectory()) walk(full, cNext);
        else {
          const lines = fs.readFileSync(full, 'utf8').split(/\\r?\\n/);
          lines.forEach((l, idx) => { if (rx.test(l)) hits.push(cNext + ':' + (idx + 1) + ':' + l); });
        }
      }
    };
    if (fs.statSync(dir).isDirectory()) walk(dir, cBase);
    else {
      fs.readFileSync(dir, 'utf8').split(/\\r?\\n/).forEach((l, idx) => { if (rx.test(l)) hits.push(cBase + ':' + (idx + 1) + ':' + l); });
    }
    process.stdout.write(hits.join('\\n') + (hits.length ? '\\n' : ''));
    process.exit(0);
  }
  if (script === 'env-check') {
    process.stdout.write(JSON.stringify({ cname, workdir, execEnv, hostEnvKeys: Object.keys(process.env) }));
    process.exit(0);
  }
  process.stdout.write('ran:' + script + '@wd=' + workdir + '\\n');
  process.exit(0);
}

process.stderr.write('unexpected docker subcommand: ' + argv.join(' ') + '\\n');
process.exit(2);
`, 'utf8');

  if (WIN) {
    const cmdFile = path.join(binDir, `${name}.cmd`);
    fs.writeFileSync(cmdFile, `@echo off\r\n"${process.execPath}" "${scriptFile}" %*\r\n`, 'utf8');
  } else {
    const shFile = path.join(binDir, name);
    fs.writeFileSync(shFile, `#!/bin/sh\nexec "${process.execPath}" "${scriptFile}" "$@"\n`, 'utf8');
    fs.chmodSync(shFile, 0o755);
  }
  const readLog = () => {
    if (!fs.existsSync(logFile)) return [];
    return fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  };
  return { binDir, scriptFile, readLog };
}

test('docker: JSONC stripping and devcontainer.json parsing', () => {
  const jsonc = `{
    // Line comment about the container
    "name": "My App // not a comment",
    /* Multi-line
       block comment */
    "image": "node:22-slim",
    "build": {
      "dockerfile": "Dockerfile.dev",
      "context": "..",
    },
    "workspaceFolder": "/workspaces/\${localWorkspaceFolderBasename}",
    "mounts": [
      "source=my-cache,target=/cache,type=volume",
    ],
    "containerEnv": {
      "NODE_ENV": "development",
      "URL_WITH_SLASH": "https://example.com/*keep*/",
      "OPENAI_API_KEY": "sk-must-be-stripped",
      "ANTHROPIC_API_KEY": "sk-ant-must-be-stripped",
    },
    "postCreateCommand": ["npm", "ci"],
    "remoteUser": "node",
  }`;
  const parsed = parseJsonc(jsonc);
  assert.equal(parsed.name, 'My App // not a comment');
  assert.equal(parsed.containerEnv.URL_WITH_SLASH, 'https://example.com/*keep*/');

  const proj = path.join(tmp, 'dc-proj');
  fs.mkdirSync(path.join(proj, '.devcontainer'), { recursive: true });
  fs.writeFileSync(path.join(proj, '.devcontainer', 'devcontainer.json'), jsonc, 'utf8');
  const dc = findDevcontainerConfig(proj);
  assert.ok(dc);
  assert.equal(dc.image, 'node:22-slim');
  assert.equal(dc.build.dockerfileRel, 'Dockerfile.dev');
  assert.equal(dc.workspaceFolder, '/workspaces/dc-proj');
  assert.deepEqual(dc.mounts, ['source=my-cache,target=/cache,type=volume']);
  assert.deepEqual(dc.containerEnv, { NODE_ENV: 'development', URL_WITH_SLASH: 'https://example.com/*keep*/' });
  assert.equal(dc.postCreateCommand, 'npm ci');
  assert.equal(dc.remoteUser, 'node');
  assert.equal(stripJsonc('{"a": 1,}').trim(), '{"a": 1}');
});

test('docker: URLs, container path mapping, host/container round-trip, and containment', () => {
  assert.equal(isDocker('docker://my-box/workspace'), true);
  assert.equal(isDocker('devcontainer://my-dc/workspaces/app'), true);
  assert.equal(isDocker('ssh://host/path'), false);
  assert.equal(isDocker('C:\\proj'), false);

  const url = toDockerUrl({ scheme: 'docker', container: 'my-box', workspaceFolder: '/workspace' });
  assert.equal(url, 'docker://my-box/workspace');
  const r = parseDocker(url);
  assert.deepEqual(r, { scheme: 'docker', container: 'my-box', root: '/workspace', url });
  assert.equal(parseDocker('docker://bad;name/workspace'), null);

  assert.equal(dockerPath(r, 'src/index.js'), '/workspace/src/index.js');
  assert.equal(dockerPath(r, './a/../b.js'), '/workspace/b.js');
  assert.equal(dockerPath(r, '/etc/hosts'), '/etc/hosts');
  assert.equal(dockerInside(r, 'src/a.js'), true);
  assert.equal(dockerInside(r, '/workspace/src/a.js'), true);
  assert.equal(dockerInside(r, '/workspace-other/a.js'), false);
  assert.equal(dockerInside(r, '../secret'), false);
  assert.equal(dockerInside(r, '~/secret'), false);

  const hostRoot = path.join(tmp, 'mapped-host');
  fs.mkdirSync(path.join(hostRoot, 'src'), { recursive: true });
  const cPath = hostToContainerPath(path.join(hostRoot, 'src', 'app.js'), hostRoot, '/workspace');
  assert.equal(cPath, '/workspace/src/app.js');
  assert.equal(containerToHostPath(cPath, hostRoot, '/workspace'), path.resolve(hostRoot, 'src', 'app.js'));
  assert.throws(() => hostToContainerPath(path.join(tmp, 'outside.txt'), hostRoot, '/workspace'), /outside host workspace/);
  assert.throws(() => containerToHostPath('/etc/passwd', hostRoot, '/workspace'), /outside "\/workspace"/);
});

test('docker: command building enforces bind mount mode, --network none, and zero provider API key leakage', () => {
  const hostRoot = path.join(tmp, 'cmd-host');
  fs.mkdirSync(hostRoot, { recursive: true });
  const leaked = {
    SAFE_FLAG: 'yes',
    NODE_ENV: 'test',
    OPENAI_API_KEY: 'sk-openai-123',
    ANTHROPIC_API_KEY: 'sk-ant-123',
    GEMINI_API_KEY: 'AIza-123',
    OPENROUTER_API_KEY: 'sk-or-123',
    DEEPSEEK_API_KEY: 'sk-ds-123',
    GITHUB_TOKEN: 'ghp_123',
    AWS_SECRET_ACCESS_KEY: 'aws-123',
    COMEDY_DATA: '/secret/data',
  };

  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'DEEPSEEK_API_KEY', 'GITHUB_TOKEN', 'COMEDY_DATA']) {
    assert.equal(isSecretEnvKey(k), true, `${k} must be classified as secret`);
  }
  assert.deepEqual(safeContainerEnv(leaked), { SAFE_FLAG: 'yes', NODE_ENV: 'test' });
  assert.deepEqual(cleanHostEnvForDocker({ PATH: '/bin', DOCKER_HOST: 'unix:///var/run/docker.sock', ...leaked }), {
    PATH: '/bin', DOCKER_HOST: 'unix:///var/run/docker.sock', SAFE_FLAG: 'yes', NODE_ENV: 'test',
  });

  const roArgs = buildRunArgs({
    container: 'audit-box',
    image: 'node:22-slim',
    hostPath: hostRoot,
    workspaceFolder: '/workspace',
    readOnly: true,
    network: 'none',
    mounts: ['source=vol1,target=/cache,type=volume'],
    containerEnv: leaked,
    envVars: { EXTRA_SAFE: '1', OPENAI_API_KEY: 'nope' },
  });
  assert.ok(roArgs.includes('-v'));
  assert.equal(roArgs[roArgs.indexOf('-v') + 1], `${path.resolve(hostRoot)}:/workspace:ro`);
  assert.equal(roArgs[roArgs.indexOf('--network') + 1], 'none');
  assert.equal(roArgs[roArgs.indexOf('--mount') + 1], 'source=vol1,target=/cache,type=volume');
  assert.ok(roArgs.includes('SAFE_FLAG=yes'));
  assert.ok(roArgs.includes('EXTRA_SAFE=1'));
  assert.ok(!roArgs.some((a) => /OPENAI|ANTHROPIC|GEMINI|OPENROUTER|DEEPSEEK|GITHUB_TOKEN|AWS_SECRET|COMEDY_DATA/.test(a)), 'no secret env vars in docker run args');

  const rwArgs = buildRunArgs({
    container: 'dev-box',
    image: 'node:22-slim',
    hostPath: hostRoot,
    workspaceFolder: '/workspace',
    readOnly: false,
    network: 'default',
  });
  assert.equal(rwArgs[rwArgs.indexOf('-v') + 1], `${path.resolve(hostRoot)}:/workspace:rw`);
  assert.ok(!rwArgs.includes('--network'));

  const execArgs = buildExecArgs(
    { container: 'dev-box', workspaceFolder: '/workspace', remoteUser: 'node' },
    'echo ok',
    { envVars: leaked },
  );
  assert.deepEqual(execArgs.slice(0, 6), ['exec', '-i', '-w', '/workspace', '-u', 'node']);
  assert.ok(execArgs.includes('SAFE_FLAG=yes'));
  assert.ok(!execArgs.some((a) => /OPENAI|ANTHROPIC|GEMINI|OPENROUTER|DEEPSEEK|GITHUB_TOKEN/.test(a)));
  assert.deepEqual(execArgs.slice(-4), ['dev-box', 'sh', '-c', 'echo ok']);
});

test('docker: PATH detection finds fake docker or podman and handles missing runtime cleanly', () => {
  const emptyDir = path.join(tmp, 'empty-path');
  fs.mkdirSync(emptyDir, { recursive: true });
  const none = detectContainerRuntime({ env: { PATH: emptyDir } });
  assert.equal(none.available, false);
  assert.equal(none.runtime, '');

  const fakeDocker = makeFakeRuntime('docker');
  const d = detectContainerRuntime({ env: { ...process.env, PATH: fakeDocker.binDir } });
  assert.equal(d.available, true);
  assert.equal(d.runtime, 'docker');
  assert.match(d.version, /27\.1\.0-fake/);

  const fakePodman = makeFakeRuntime('podman');
  const p = detectContainerRuntime({ env: { ...process.env, PATH: fakePodman.binDir } });
  assert.equal(p.available, true);
  assert.equal(p.runtime, 'podman');
  assert.match(p.version, /podman/i);
});

test('docker: end-to-end tools routing, read-only mount guard, and environments integration via fake docker on PATH', async () => {
  const proj = path.join(tmp, 'live-proj');
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.mkdirSync(path.join(proj, '.devcontainer'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'hello.js'), 'export const msg = "hello";\n', 'utf8');
  fs.writeFileSync(path.join(proj, '.devcontainer', 'devcontainer.json'), JSON.stringify({
    name: 'Fake Dev',
    image: 'node:22-slim',
    workspaceFolder: '/workspace',
    containerEnv: { APP_MODE: 'dev', OPENAI_API_KEY: 'sk-blocked' },
    postCreateCommand: 'echo post-create-ok',
  }), 'utf8');

  const fake = makeFakeRuntime('docker', { stateDir: path.join(tmp, 'st'), hostRoot: proj, containerRoot: '/workspace' });
  const envWithFake = {
    ...process.env,
    PATH: `${fake.binDir}${path.delimiter}${process.env.PATH || ''}`,
    OPENAI_API_KEY: 'sk-host-secret',
    ANTHROPIC_API_KEY: 'sk-ant-host-secret',
  };

  assert.ok(ENV_TYPES.includes('docker') && ENV_TYPES.includes('devcontainer'));

  // Normalize devcontainer environment from host folder
  const dcEnv = normalizeEnvironment({ type: 'devcontainer', name: 'DevBox', workspace: proj, envVars: { FOO: 'bar', OPENAI_API_KEY: 'sk-nope' } });
  assert.equal(dcEnv.type, 'devcontainer');
  assert.match(dcEnv.workspace, /^devcontainer:\/\/comedy-dc-[^/]+\/workspace$/);
  assert.equal(dcEnv.docker.image, 'node:22-slim');
  assert.equal(dcEnv.docker.postCreateCommand, 'echo post-create-ok');
  assert.deepEqual(dcEnv.docker.containerEnv, { APP_MODE: 'dev' });

  // ensureContainer creates container (no docker pull ever called!)
  const ensured = await ensureContainer(dcEnv.docker, { env: envWithFake });
  assert.equal(ensured.created, true);
  assert.equal(ensured.started, true);
  const ensuredAgain = await ensureContainer(dcEnv.docker, { env: envWithFake });
  assert.equal(ensuredAgain.created, false);
  assert.equal(ensuredAgain.started, false);

  // Verify no docker pull and no leaked secrets in child process env
  const envCheck = await dockerRun(dcEnv.docker, 'env-check', { env: envWithFake, envVars: { SAFE: '1', ANTHROPIC_API_KEY: 'sk-nope' } });
  const payload = JSON.parse(envCheck.stdout.toString('utf8'));
  assert.equal(payload.execEnv.APP_MODE, 'dev');
  assert.equal(payload.execEnv.SAFE, '1');
  assert.equal(payload.execEnv.ANTHROPIC_API_KEY, undefined);
  assert.ok(!payload.hostEnvKeys.includes('OPENAI_API_KEY'));
  assert.ok(!payload.hostEnvKeys.includes('ANTHROPIC_API_KEY'));
  assert.ok(!fake.readLog().some((x) => x.argv[0] === 'pull'), 'never runs docker pull');

  // Route all DOCKER_TOOLS through fake docker exec
  assert.ok(DOCKER_TOOLS.has('apply_patch') && DOCKER_TOOLS.has('run_command'));
  const seen = new Map();
  const tools = dockerTools({ ...dcEnv.docker, scheme: 'devcontainer' }, {
    run: (script, o) => dockerRun(dcEnv.docker, script, { ...o, env: envWithFake }),
    planEdit,
    applyHunks,
    observe: (_id, k, v) => seen.set(k, v),
    freshness: (_id, k, v) => (seen.get(k) === v ? 'fresh' : seen.has(k) ? 'stale' : 'unread'),
    markCreated: () => {},
    clip: (x) => x,
  });

  assert.match(await tools.list_dir({ path: '.', depth: 2 }), /src\/hello\.js/);
  assert.match(await tools.read_file({ path: 'src/hello.js' }), /1 {2}export const msg = "hello";/);
  await tools.edit_file({ path: 'src/hello.js', old_string: '"hello"', new_string: '"world"' });
  assert.equal(fs.readFileSync(path.join(proj, 'src', 'hello.js'), 'utf8'), 'export const msg = "world";\n');
  await tools.write_file({ path: 'src/new.txt', content: 'alpha\nbeta\n' });
  await tools.multi_edit({ path: 'src/new.txt', edits: [{ old_string: 'alpha', new_string: 'ALPHA' }, { old_string: 'beta', new_string: 'BETA' }] });
  assert.equal(fs.readFileSync(path.join(proj, 'src', 'new.txt'), 'utf8'), 'ALPHA\nBETA\n');
  await tools.apply_patch({ patch: '*** Begin Patch\n*** Update File: src/new.txt\n@@\n-ALPHA\n+GAMMA\n BETA\n*** End Patch' });
  assert.equal(fs.readFileSync(path.join(proj, 'src', 'new.txt'), 'utf8'), 'GAMMA\nBETA\n');
  assert.match(await tools.search_files({ pattern: 'GAMMA' }), /src\/new\.txt:1:GAMMA/);
  assert.match(await tools.run_command({ command: 'npm test', cwd: 'src' }), /exit code 0\nran:npm test@wd=\/workspace\/src/);

  // Read-only container mount refuses writes/edits/patches
  const roTools = dockerTools({ ...dcEnv.docker, readOnly: true }, {
    run: (script, o) => dockerRun(dcEnv.docker, script, { ...o, env: envWithFake }),
    planEdit,
    applyHunks,
    clip: (x) => x,
  });
  await assert.rejects(() => roTools.write_file({ path: 'x.txt', content: '1' }), /read-only/);
  await assert.rejects(() => roTools.edit_file({ path: 'src/hello.js', old_string: 'world', new_string: 'x' }), /read-only/);
  await assert.rejects(() => roTools.apply_patch({ patch: '*** Add File: x.txt\n+hi' }), /read-only/);

  // discoverEnvironments / testEnvironment / runSetupScript using COMEDY_DOCKER override
  const prevDocker = process.env.COMEDY_DOCKER;
  process.env.COMEDY_DOCKER = fake.scriptFile;
  try {
    const disc = await discoverEnvironments(proj);
    assert.equal(disc.docker.available, true);
    assert.equal(disc.devcontainer.image, 'node:22-slim');
    const tested = await testEnvironment(dcEnv);
    assert.equal(tested.ok, true);
    assert.equal(tested.running, true);
    const setup = await runSetupScript(dcEnv, proj);
    assert.equal(setup.ran, true);
    assert.equal(setup.code, 0);
    assert.match(setup.output, /ran:echo post-create-ok/);
  } finally {
    if (prevDocker === undefined) delete process.env.COMEDY_DOCKER;
    else process.env.COMEDY_DOCKER = prevDocker;
  }
});
