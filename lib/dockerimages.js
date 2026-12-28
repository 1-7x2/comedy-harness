// An image that isn't on this PC comes from the internet, and docker run and podman run fetch it without a word. Every other
// download asks first, so these do too: a container of an environment (lib/docker.js starts it with --pull never) and a
// "docker run" of the AI. "docker pull" is recognized as a download by itself (public/shellast.js).
import { findBinOnPath, IMAGE_NOT_HERE, notDownloaded, runDockerCli } from './docker.js';
import { parseShell } from './shellast.js';

// Switches without a value of their own. After every other one comes its value (-p 80:80, --name web).
const ALONE = new Set(['--detach', '--disable-content-trust', '--help', '--init', '--interactive', '--no-healthcheck', '--no-hosts', '--oom-kill-disable', '--privileged', '--publish-all', '--quiet', '--read-only', '--replace', '--rm', '--rmi', '--sig-proxy', '--tls-verify', '--tty', '--use-api-socket']);
const VALUE_BEFORE = new Set(['-H', '--host', '-c', '--context', '--config', '-l', '--log-level', '--tlscacert', '--tlscert', '--tlskey', '--connection', '--url', '--identity']); // docker --context far run …
const hasValue = (a) => (a.startsWith('--') ? !a.includes('=') && !ALONE.has(a) : /^-[ditPq]*[^ditPq]$/.test(a)); // (-it, -p, -itp; in -p80:80 the value is already there)
function pastSwitches(args, i, takesValue) {
  while (i < args.length && args[i].startsWith('-')) i += takesValue(args[i]) ? 2 : 1;
  return i;
}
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

// asksFirst(ws): is "Ask Before Download" on there? askCard: the question in the window (server.js). In the terminal and
// in a code editor the tool's ctx.confirm asks, like for every other download.
export function createImageAsk({ asksFirst, askCard }) {
  const asked = new Map(); // two tools at once need the same image: one question
  const refused = new Set(); // a no holds for the whole answer: its next tool doesn't ask again
  async function mayPull(image, { ws = '', ctx = null } = {}) {
    if (!asksFirst(ws)) return true;
    const answer = ctx?.turn?.answer ? `${ctx.turn.answer} ${image}` : '';
    if (refused.has(answer)) return false;
    if (!asked.has(image)) {
      const why = 'A container needs this image, and it isn’t on this PC yet. It can be several gigabytes and take a while.';
      asked.set(image, Promise.resolve(ctx?.confirm
        ? ctx.confirm({ question: `Download the image ${image}? ${why}`, tool: 'download_image', input: { image }, reason: 'DOWNLOAD DETECTED' })
        : askCard({ kind: 'image', name: image, why, schema: { type: 'object', properties: {} }, signal: ctx?.signal }).then((r) => r?.action === 'accept'))
        .finally(() => asked.delete(image)));
    }
    const yes = !!(await asked.get(image)); if (!yes && answer) refused.add(answer);
    return yes;
  }
  // Before a command of the AI runs.
  async function imagesAllowed(command, ws, ctx) {
    if (!/docker|podman/i.test(String(command)) || !asksFirst(ws)) return;
    for (const x of imagesToRun(command)) if (await wouldDownload(x) && !(await mayPull(x.image, { ws, ctx }))) throw new Error(notDownloaded(x.image));
  }
  return { mayPull, imagesAllowed };
}
