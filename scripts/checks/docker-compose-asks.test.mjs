// "docker compose up" and "docker build" of the AI downloaded missing images without a word; "docker run" asks since 2026-12-28. The
// user decided on 2027-01-02 that these two ask, too. So that it isn't annoying: only when something is really missing, once for all of
// it, and not again for what a build has in its own store. Run: node --test scripts/checks/docker-compose-asks.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createImageAsk } from '../../lib/dockerimages.js';
import { composeByHand, dockerJobs, imagesNeeded, imagesOfDockerfile } from '../../lib/dockerneeds.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-compose-'))); after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* in use */ } });
const write = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

test('what a command builds or starts is read out of it', () => {
  const at = (c, cwd = tmp) => dockerJobs(c, cwd).map(({ kind, sub, services, dir, pull, build }) => [kind, sub || '', (services || []).join(), path.relative(tmp, dir).replace(/\\/g, '/'), pull, !!build]);
  for (const [c, is] of Object.entries({
    'docker compose up': [['compose', 'up', '', '', '', false]], 'docker compose -f a.yml --profile x up -d --build web db': [['compose', 'up', 'web,db', '', '', true]], 'cd shop && TAG=5 docker-compose up --pull always': [['compose', 'up', '', 'shop', 'always', false]],
    'docker compose run --rm -e A=1 web npm run up': [['compose', 'run', 'web', '', '', false]], 'docker compose --ansi never create --scale web=2 web': [['compose', 'create', 'web', '', '', false]], 'sudo podman compose up': [['compose', 'up', '', '', '', false]], 'docker --context far compose build --pull web': [['compose', 'build', 'web', '', 'always', false]],
    'bash -c "cd \'my shop\' && docker compose up"': [['compose', 'up', '', 'my shop', '', false]], 'docker build -t a . && docker build b': [['build', '', '', '', '', false], ['build', '', '', '', '', false]], 'docker compose down; docker compose ps; docker compose logs web; docker compose exec web up': [], 'docker compose --dry-run up': [], 'npm run build': [], 'echo docker compose up': [], 'docker build --help': [],
  })) assert.deepEqual(at(c), is, c);
  const [b] = dockerJobs('docker buildx build --platform linux/amd64 -t app --build-arg V=20 --build-arg=W=3 --target=prod --no-cache -f docker/Dockerfile ./src', tmp); assert.deepEqual([b.context, b.dockerfile, b.args, b.target, b.pull], ['./src', 'docker/Dockerfile', { V: '20', W: '3' }, 'prod', '']); assert.equal(dockerJobs('docker build --pull .', tmp)[0].pull, 'always');
});

test('the images of a Dockerfile: only what the wanted part starts from', () => {
  const big = 'ARG V=22\nARG BASE="debian"\nFROM --platform=$BUILDPLATFORM node:${V}-alpine AS Build\nRUN <<EOF cat\nFROM inside\nEOF\nRUN a \\\n  # a remark\n  && b --from=nothing\nFROM ${BASE}:12 AS other\nFROM scratch AS empty\n# FROM remark\nFROM nginx:1.27\nCOPY --chown=a --from=build /a /b\nCOPY --from=1 /a /b\nCOPY --from=busybox:1 /bin /bin\nRUN --mount=type=bind,from=alpine:3,target=/x ls';
  assert.deepEqual(imagesOfDockerfile(big), ['nginx:1.27', 'node:22-alpine', 'debian:12', 'busybox:1', 'alpine:3']); assert.deepEqual(imagesOfDockerfile(big, { args: { V: '20' }, target: 'build' }), ['node:20-alpine']); assert.deepEqual(imagesOfDockerfile(big, { target: 'empty' }), []);
  for (const [t, is] of [['', []], ['from a', ['a']], ['FROM a\r\nFROM a as b\r\nFROM b', ['a']], ['FROM scratch\nCOPY x /', []], ['ARG X\nFROM y:$X', ['y:$X']], ['ARG X\nFROM y:${X:-3}', ['y:3']], ['FROM "a:1" AS base-amd64\nFROM "a:2" AS base-arm64\nFROM base-$TARGETARCH', [{ x64: 'a:1', arm64: 'a:2' }[process.arch] || `base-${process.arch}`]], ['# escape=`\nFROM `\n a', ['a']], ['garbage\n\n\u0000', []]]) assert.deepEqual(imagesOfDockerfile(t), is, t);
});

const config = { name: 'shop', services: { web: { build: { context: path.join(tmp, 'web'), dockerfile: 'Dockerfile' }, depends_on: { db: {} } }, db: { image: 'postgres:16' }, cache: { image: 'redis:7', profiles: ['fast'] }, tool: { image: 'ghcr.io/a/tool:1', pull_policy: 'never' }, api: { image: 'ghcr.io/a/api:1', build: { context: path.join(tmp, 'api'), dockerfile_inline: 'FROM python:3.13' } } } };
test('what a compose file needs: the named parts and what they depend on, and only active profiles', async () => {
  write('web/Dockerfile', 'FROM node:22 AS b\nFROM nginx\nCOPY --from=b /a /b'); const needs = async (c, here = []) => (await imagesNeeded(dockerJobs(c, tmp)[0], { config: async () => config, has: async (i) => here.includes(i) })).map((x) => `${x.image}${x.always ? '!' : ''}`).sort();
  assert.deepEqual(await needs('docker compose up web'), ['nginx', 'node:22', 'postgres:16']); assert.deepEqual(await needs('docker compose up --no-deps web'), ['nginx', 'node:22']); assert.deepEqual(await needs('docker compose up web', ['shop-web']), ['postgres:16'], 'built already'); assert.deepEqual(await needs('docker compose up --build web', ['shop-web']), ['nginx', 'node:22', 'postgres:16']);
  assert.deepEqual(await needs('docker compose up'), ['ghcr.io/a/api:1', 'nginx', 'node:22', 'postgres:16', 'python:3.13']); assert.deepEqual(await needs('docker compose --profile fast up cache'), ['redis:7']); assert.deepEqual(await needs('docker compose --profile fast up db cache'), ['postgres:16', 'redis:7']); assert.deepEqual(await needs('docker compose run cache sh'), ['redis:7']); assert.deepEqual(await needs('docker compose build'), ['nginx', 'node:22', 'python:3.13']);
  assert.deepEqual(await needs('docker compose up --pull never db'), []); assert.deepEqual(await needs('docker compose up --pull always db', ['postgres:16']), ['postgres:16!']); assert.deepEqual(await needs('docker compose up nobody'), []); assert.deepEqual(await imagesNeeded(dockerJobs('docker compose up', tmp)[0], { config: async () => null, has: async () => false }), []);
  const build = async (c) => (await imagesNeeded(dockerJobs(c, tmp)[0], { has: async () => false })).map((x) => `${x.image}${x.always ? '!' : ''}`); assert.deepEqual(await build('docker build web'), ['nginx', 'node:22']); assert.deepEqual(await build('docker build -f web/Dockerfile --target b .'), ['node:22']); assert.deepEqual(await build('docker build nowhere'), []); assert.deepEqual(await build('docker build https://github.com/a/b.git'), ['https://github.com/a/b.git!']); assert.deepEqual(await build('docker build - <<EOF\nFROM alpine:3\nEOF'), ['alpine:3']);
  write('old/docker-compose.yml', 'services:\n  a:\n    image: "mysql:${M:-8}"\n  b:\n    image: $NOPE\n  c:\n    image: busybox # small\n'); write('old/.env', 'M=9\n'); assert.deepEqual(Object.values((await composeByHand(dockerJobs('docker-compose up', path.join(tmp, 'old'))[0])).services), [{ image: 'mysql:9' }, { image: 'busybox' }]); assert.equal(await composeByHand(dockerJobs('docker-compose up', path.join(tmp, 'web'))[0]), null);
});

// A stand-in for docker: which images are here, what its builder has, and what "compose config" says
let n = 0;
function fakeDocker({ images = [], store = '', off = false, compose = config } = {}) {
  const file = write(`docker-${++n}/docker.mjs`, `import fs from 'node:fs'; const a = process.argv.slice(2); const no = (t) => { process.stderr.write(t); process.exit(1); };
fs.appendFileSync(${JSON.stringify(path.join(tmp, `docker-${n}`, 'log.txt'))}, a.join(' ') + '|' + process.cwd() + '\\n');
if (a[0] === '--version') { console.log('Docker version 29'); process.exit(0); } if (a.includes('config')) { ${compose ? `console.log(${JSON.stringify(JSON.stringify(compose))})` : "no('unknown flag: --format')"}; process.exit(0); }
if (${off}) no('failed to connect to the docker API'); if (a[0] === 'image') { if (!${JSON.stringify(images)}.includes(a.at(-1))) no('Error response from daemon: No such image: ' + a.at(-1)); console.log('sha256:1'); } if (a[0] === 'buildx') console.log(${JSON.stringify(store)});`);
  return { file, log: () => { try { return fs.readFileSync(path.join(tmp, `docker-${n}`, 'log.txt'), 'utf8').split('\n').filter(Boolean); } catch { return []; } } };
}
test('one question for everything that is missing, none when it is all here, and a build doesn’t ask twice', async () => {
  const before = process.env.COMEDY_DOCKER; write('web/Dockerfile', 'FROM node:22 AS b\nFROM nginx\nCOPY --from=b /a /b');
  const go = async (d, command, { answer = 'accept', first = true, ctx = {}, ask = null } = {}) => { process.env.COMEDY_DOCKER = d.file; const cards = []; const it = ask || createImageAsk({ asksFirst: () => first, askCard: async (c) => { cards.push(c.names || c.name); return { action: answer }; } }); const said = await it.imagesAllowed(command, '', ctx, tmp).then(() => 'runs', (e) => e.message); return { said, cards }; };
  try {
    assert.deepEqual(await go(fakeDocker(), 'docker compose up web'), { said: 'runs', cards: [['nginx', 'node:22', 'postgres:16']] }); assert.deepEqual(await go(fakeDocker({ images: ['postgres:16', 'shop-web'] }), 'docker compose up -d web'), { said: 'runs', cards: [] });
    assert.deepEqual(await go(fakeDocker({ images: ['shop-web'] }), 'docker compose up web'), { said: 'runs', cards: ['postgres:16'] }); assert.deepEqual(await go(fakeDocker(), 'docker compose up web', { first: false }), { said: 'runs', cards: [] }); assert.deepEqual(await go(fakeDocker({ off: true }), 'docker compose up web'), { said: 'runs', cards: [] }, 'without its engine docker says so itself');
    const no = await go(fakeDocker(), 'docker compose up web', { answer: 'decline' }); assert.match(no.said, /The images nginx, node:22, postgres:16 aren’t on this PC, and they were not downloaded/); assert.equal(no.cards.length, 1);
    // What a build downloaded is only in the builder's store: known there, nobody is asked
    const store = 'ID:\t\tabc\nDescription:\tpulled from docker.io/library/node:22@sha256:11\n\nID:\t\tdef\nDescription:\tpulled from docker.io/library/nginx:latest@sha256:22\n'; assert.deepEqual(await go(fakeDocker({ store }), 'docker build web'), { said: 'runs', cards: [] }); assert.deepEqual(await go(fakeDocker({ store: store.replace('nginx:latest', 'nginx:1') }), 'docker build web'), { said: 'runs', cards: ['nginx'] });
    // A builder that can't say what it has: a yes holds until the app is closed. A compose that can't say it as JSON: its file is read
    const cards = []; const ask = createImageAsk({ asksFirst: () => true, askCard: async (c) => { cards.push(c.names || c.name); return { action: 'accept' }; } }); const d = fakeDocker(); for (let i = 0; i < 2; i++) assert.equal((await go(d, 'docker build web', { ask })).said, 'runs'); assert.deepEqual(cards, [['nginx', 'node:22']]);
    write('compose.yaml', 'services:\n  a:\n    image: mysql:9\n'); assert.deepEqual(await go(fakeDocker({ compose: null }), 'docker compose up'), { said: 'runs', cards: ['mysql:9'] });
    const terminal = []; const r = await go(fakeDocker(), 'docker compose up web', { ctx: { confirm: async (q) => { terminal.push(q.question); return false; } } }); assert.match(terminal[0], /^Download these 3 images: nginx, node:22, postgres:16\? They aren’t on this PC yet/); assert.match(r.said, /not downloaded/); assert.deepEqual(await go(fakeDocker(), 'npm test'), { said: 'runs', cards: [] });
  } finally { if (before === undefined) delete process.env.COMEDY_DOCKER; else process.env.COMEDY_DOCKER = before; }
});

const real = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8', timeout: 20000, windowsHide: true });
test('the real docker says what is in a compose file the way it is read here', { skip: real.status !== 0 && 'no docker compose on this computer' }, async () => {
  const dir = path.dirname(write('real/compose.yaml', 'name: shop\nservices:\n  web:\n    build: ./web\n    depends_on: [db]\n  db:\n    image: postgres:${PG:-16}\n  cache:\n    image: redis:7\n    profiles: [fast]\n')); write('real/web/Dockerfile', 'FROM node:22'); const r = spawnSync('docker', ['compose', '--profile', '*', 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', timeout: 30000, windowsHide: true, env: { ...process.env, PG: '17' } }); assert.equal(r.status, 0, r.stderr); const c = JSON.parse(r.stdout);
  const needs = async (x) => (await imagesNeeded(dockerJobs(x, dir)[0], { config: async () => c, has: async () => false })).map((y) => y.image).sort(); assert.deepEqual(await needs('docker compose up'), ['node:22', 'postgres:17']); assert.deepEqual(await needs('docker compose --profile fast up'), ['node:22', 'postgres:17', 'redis:7']);
});
