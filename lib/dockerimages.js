// An image that isn't on this PC comes from the internet, and docker run and podman run fetch it without a word. Every other
// download asks first, so these do too: a container of an environment (lib/docker.js starts it with --pull never), a "docker run",
// "docker compose up" and "docker build" of the AI (what the last two need: lib/dockerneeds.js). "docker pull" is recognized as a
// download by itself (public/shellast.js). Only what is missing is asked about, and all of it in one question.
import { findBinOnPath, IMAGE_NOT_HERE, notDownloaded, runDockerCli } from './docker.js';
import { composeByHand, dockerJobs, imagesNeeded, pastSwitches, VALUE_BEFORE } from './dockerneeds.js';
import { parseShell } from './shellast.js';

// Switches without a value of their own. After every other one comes its value (-p 80:80, --name web).
const ALONE = new Set(['--detach', '--disable-content-trust', '--help', '--init', '--interactive', '--no-healthcheck', '--no-hosts', '--oom-kill-disable', '--privileged', '--publish-all', '--quiet', '--read-only', '--replace', '--rm', '--rmi', '--sig-proxy', '--tls-verify', '--tty', '--use-api-socket']);
const hasValue = (a) => (a.startsWith('--') ? !a.includes('=') && !ALONE.has(a) : /^-[ditPq]*[^ditPq]$/.test(a)); // (-it, -p, -itp; in -p80:80 the value is already there)
const plain = (image) => String(image || '').replace(/:latest$/, '');

// The images a command starts containers from: [{ bin, image, always }]. What the same command builds, names or pulls itself is left out.
export function imagesToRun(command) {
  const run = []; const made = new Set();
  for (const { baseName, argv } of parseShell(String(command || '')).commands) {
    if (baseName !== 'docker' && baseName !== 'podman') continue;
    let at = pastSwitches(argv, 1, (a) => VALUE_BEFORE.has(a));
    if (['container', 'image', 'buildx'].includes(argv[at])) at++;
    const rest = argv.slice(at + 1);
    if (argv[at] === 'run' || argv[at] === 'create') {
      const i = pastSwitches(rest, 0, hasValue); const pull = /(?:^|\s)--pull[=\s](\S+)/.exec(rest.slice(0, i).join(' '))?.[1];
      if (rest[i] && pull !== 'never') run.push({ bin: baseName, image: rest[i], always: pull === 'always' });
    } else if (argv[at] === 'build') rest.forEach((a, i) => { const tag = a === '-t' || a === '--tag' ? rest[i + 1] : /^--tag=(.+)$/.exec(a)?.[1]; if (tag) made.add(plain(tag)); });
    else if (argv[at] === 'pull') rest.forEach((a) => made.add(plain(a)));
    else if (['tag', 'commit', 'import'].includes(argv[at])) made.add(plain(rest.at(-1)));
  }
  return run.filter((x, i) => !made.has(plain(x.image)) && run.findIndex((y) => y.image === x.image) === i);
}

// Would starting it download it? Without docker, or while its engine is off, nothing is: the command says so itself.
async function wouldDownload({ bin, image, always }, env = process.env) {
  if (always || /[$`%]/.test(image)) return true; // (a name from a variable can't be looked up)
  const dockerBin = env.COMEDY_DOCKER || findBinOnPath(bin, env); if (!dockerBin) return false;
  const r = await runDockerCli(['image', 'inspect', '-f', '{{.Id}}', image], { dockerBin, env, timeout: 10000 }).catch(() => null);
  return !!r && r.code !== 0 && IMAGE_NOT_HERE.test(r.stderr);
}
// What a build downloaded stays in the builder's own store and never shows up among the images: without a look there, every build
// would ask again.
const fullName = (image) => { const [name, digest] = image.split('@'); const parts = name.split('/'); if (parts.length === 1 || !/[.:]|^localhost$/.test(parts[0])) parts.unshift('docker.io'); if (parts.length === 2 && parts[0] === 'docker.io') parts.splice(1, 0, 'library'); const n = parts.join('/'); return digest ? `${n.replace(/:[^/:]+$/, '')}@${digest}` : /:[^/]+$/.test(n) ? n : `${n}:latest`; };
function createBuilt(bin, env) {
  let asked = null; const text = () => (asked ||= (async () => { const dockerBin = env.COMEDY_DOCKER || findBinOnPath(bin, env); if (!dockerBin || bin === 'podman') return ''; const r = await runDockerCli(['buildx', 'du', '--verbose'], { dockerBin, env, timeout: 15000 }).catch(() => null); return r?.code === 0 ? String(r.stdout) : ''; })());
  return async (image) => { const t = await text(); const n = fullName(image); return n.includes('@') ? t.includes(n.slice(n.indexOf('@'))) : t.includes(`pulled from ${n}@`); };
}
// What is in a compose file, as docker itself reads it. Every profile comes along: which of them count is looked at here.
async function composeConfig(job, env = process.env) {
  const bin = job.bin; const dockerBin = env.COMEDY_DOCKER || findBinOnPath(bin, env); if (!dockerBin) return null;
  const r = await runDockerCli([...job.cli, '--profile', '*', 'config', '--format', 'json'], { dockerBin, env: { ...env, ...job.env }, cwd: job.dir, timeout: 15000 }).catch(() => null);
  try { const c = JSON.parse(String(r.stdout)); if (c?.services) return c; } catch { /* an old one, or a file with a mistake in it */ } return composeByHand(job).catch(() => null);
}

// asksFirst(ws): is "Ask Before Download" on there? askCard: the question in the window (server.js). In the terminal and
// in a code editor the tool's ctx.confirm asks, like for every other download.
export function createImageAsk({ asksFirst, askCard }) {
  const asked = new Map(); // two tools at once need the same image: one question
  const refused = new Set(); // a no holds for the whole answer: its next tool doesn't ask again
  const building = new Set(); // (a yes to what a build needs holds until the app is closed: not every builder can say what it has)
  // image: one, or several that are needed together
  async function mayPull(which, { ws = '', ctx = null } = {}) {
    if (!asksFirst(ws)) return true; const names = [which].flat(); const image = names.join(', ');
    const answer = ctx?.turn?.answer ? `${ctx.turn.answer} ${image}` : '';
    if (refused.has(answer)) return false;
    if (!asked.has(image)) {
      const many = names.length > 1; const why = many ? 'They aren’t on this PC yet. Together they can be several gigabytes and take a while.' : 'A container needs this image, and it isn’t on this PC yet. It can be several gigabytes and take a while.';
      asked.set(image, Promise.resolve(ctx?.confirm
        ? ctx.confirm({ question: `Download ${many ? `these ${names.length} images: ` : 'the image '}${image}? ${why}`, tool: 'download_image', input: { image }, reason: 'DOWNLOAD DETECTED' })
        : askCard({ kind: 'image', name: image, ...(many ? { names } : {}), why, schema: { type: 'object', properties: {} }, signal: ctx?.signal }).then((r) => r?.action === 'accept'))
        .finally(() => asked.delete(image)));
    }
    const yes = !!(await asked.get(image)); if (!yes && answer) refused.add(answer);
    return yes;
  }
  // Before a command of the AI runs. cwd: the folder it runs in, for a compose file and a Dockerfile.
  async function imagesAllowed(command, ws, ctx, cwd = '') {
    if (!/docker|podman/i.test(String(command)) || !asksFirst(ws)) return;
    for (const x of imagesToRun(command)) if (await wouldDownload(x) && !(await mayPull(x.image, { ws, ctx }))) throw new Error(notDownloaded(x.image));
    for (const job of cwd ? dockerJobs(command, cwd) : []) {
      const env = process.env; const engine = /^podman/.test(job.bin) ? 'podman' : 'docker'; const built = createBuilt(engine, env); const gone = (image) => wouldDownload({ bin: engine, image }, env);
      const need = await imagesNeeded(job, { config: (j) => composeConfig(j, env), has: async (image) => !(await gone(image)) }).catch(() => []); const missing = [];
      for (const x of need) if (!(x.build && building.has(x.image)) && (x.always || (await gone(x.image) && !(x.build && await built(x.image))))) missing.push(x);
      if (!missing.length) continue; const names = missing.map((x) => x.image); if (!(await mayPull(names, { ws, ctx }))) throw new Error(notDownloaded(names)); for (const x of missing) if (x.build) building.add(x.image);
    }
  }
  return { mayPull, imagesAllowed };
}
