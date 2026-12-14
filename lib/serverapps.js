// Which app runs a model server on this PC, so Settings and the model picker name the app (Strata, Jan, KoboldCpp,
// LM Studio…) instead of the engine inside it (llama.cpp, vLLM…). Two signs:
//   the server's own words: the owned_by of its models (lib/localengines.js keeps them as engine.owners)
//   the program on its port and the programs that started it: the listener, then its parents (each started before
//     its child, so a reused process id isn't taken for a parent), matched by name, path, command line and, on
//     Windows, the file's product name. The outermost known app wins (Jan's llama-server.exe is Jan's). An unknown
//     listener is named by its product name; its parents are only used when they are a known app, so a server
//     started from a terminal or an IDE is never named after it.
// Windows: netstat + one PowerShell call (Win32_Process, file version info). macOS: lsof + ps. Linux: /proc (or ss).
// Results are kept per port for two minutes (a forced scan asks again).
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

// Known apps, outermost first in meaning: an app (runs an engine inside) or an engine (core: named as itself).
export const KNOWN_APPS = [
  { id: 'strata', name: 'Strata', re: /strata/i },
  { id: 'lmstudio', name: 'LM Studio', re: /lm[ -]?studio|lmstudio|llmster|[\\/]\.lmstudio[\\/]/i },
  { id: 'jan', name: 'Jan', re: /(^|[\\/ ])jan(\.exe|\.app)?([\\/ ]|$)|[\\/]jan[\\/]|cortex(\.exe)?\b/i },
  { id: 'koboldcpp', name: 'KoboldCpp', re: /koboldcpp/i },
  { id: 'gpt4all', name: 'GPT4All', re: /gpt4all/i },
  { id: 'msty', name: 'Msty', re: /\bmsty\b/i },
  { id: 'anythingllm', name: 'AnythingLLM', re: /anythingllm/i },
  { id: 'localai', name: 'LocalAI', re: /local-?ai\b/i },
  { id: 'textgen', name: 'text-generation-webui', re: /text-generation-webui|oobabooga/i },
  { id: 'tabbyapi', name: 'TabbyAPI', re: /tabbyapi/i },
  { id: 'lemonade', name: 'Lemonade', re: /lemonade/i },
  { id: 'llamaswap', name: 'llama-swap', re: /llama-swap/i },
  { id: 'llamafile', name: 'llamafile', re: /llamafile/i },
  { id: 'ollama', name: 'Ollama', re: /ollama/i },
  { id: 'vllm', name: 'vLLM', re: /vllm/i, core: true },
  { id: 'sglang', name: 'SGLang', re: /sglang/i, core: true },
  { id: 'llamacpp', name: 'llama.cpp', re: /llama-server|llama\.cpp|llama-cpp/i, core: true },
];
// What the server's models say they are owned by.
const OWNER_APPS = { strata: 'Strata', koboldcpp: 'KoboldCpp', llamafile: 'llamafile', gpt4all: 'GPT4All', localai: 'LocalAI', jan: 'Jan', cortex: 'Jan', msty: 'Msty', lemonade: 'Lemonade', vllm: 'vLLM', sglang: 'SGLang', llamacpp: 'llama.cpp' };
// Programs that only host or start others: never an app's name.
const GENERIC = /^(python\d*(\.\d+)*w?|pythonw|node|bun|deno|java|javaw|dotnet|cmd|powershell|pwsh|conhost|openconsole|windowsterminal|wt|explorer|services|svchost|wininit|winlogon|taskhostw|runtimebroker|sihost|bash|sh|zsh|fish|dash|tmux|screen|sshd|launchd|systemd|init|login|sudo|env|uv|uvx|conda|wsl|wslhost|docker|containerd-shim.*|code|cursor|windsurf|idea64|pycharm64|electron)(\.exe)?$/i;

const runOut = (file, args, timeout = 15000) => new Promise((resolve) => {
  execFile(file, args, { windowsHide: true, timeout, maxBuffer: 8 << 20 }, (err, stdout) => resolve(String(stdout || '')));
});

// A program in a chain: { pid, name, path, cmd, product }. The listener is also known by its command line (a Python
// script such as koboldcpp.py); the programs above it only by name, path and product, since a parent's command line
// can name anything (a folder, a file it opened).
const text = (p, withCmd) => [p.name, p.path, withCmd ? p.cmd : '', p.product, p.description].filter(Boolean).join(' ');
const known = (p, i) => KNOWN_APPS.find((a) => a.re.test(text(p, i === 0)));
const base = (n) => String(n || '').replace(/\.(exe|app)$/i, '');

// The app a chain of programs (listener first) comes from: { id, name, core? } or null.
export function appFromChain(chain = []) {
  const hits = chain.map((p, i) => known(p, i));
  // the outermost known app (an app that runs an engine beats the engine)
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i] && !hits[i].core) return { id: hits[i].id, name: hits[i].name };
  const engine = hits.find(Boolean);
  if (engine) return { id: engine.id, name: engine.name, core: true };
  // an unknown listener that isn't only a host for something else: its product name, or its file name
  const l = chain[0];
  if (!l || GENERIC.test(String(l.name || ''))) return null;
  const mac = /\/([^/]+)\.app\//.exec(l.path || '')?.[1];
  const name = (l.product || '').trim() || mac || base(l.name);
  return name ? { id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name } : null;
}

// The app the server's own words name ({ id, name, core? } or null), from its models' owned_by values.
export function appFromOwners(owners = []) {
  for (const o of owners) {
    const n = OWNER_APPS[String(o || '').toLowerCase()];
    if (n) return { id: String(o).toLowerCase(), name: n, ...(['vllm', 'sglang', 'llamacpp'].includes(String(o).toLowerCase()) ? { core: true } : {}) };
  }
  return null;
}

// ---------------------------------------------------------------- the programs on ports
async function listeners(ports, platform) {
  const out = new Map();
  if (platform === 'win32') {
    const rows = (await runOut('netstat', ['-ano', '-p', 'TCP'])).split(/\r?\n/).map((l) => l.trim().split(/\s+/));
    for (const p of ports) {
      const row = rows.find((c) => c[0] === 'TCP' && c[1]?.endsWith(`:${p}`) && /:0$/.test(c[2] || ''));
      if (Number(row?.at(-1))) out.set(p, Number(row.at(-1)));
    }
    return out;
  }
  for (const p of ports) {
    let pid = Number((await runOut('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN', '-t'])).split(/\s+/).find(Boolean)) || 0;
    if (!pid && platform !== 'darwin') pid = Number(/pid=(\d+)/.exec(await runOut('ss', ['-ltnpH', `sport = :${p}`]))?.[1]) || 0;
    if (pid) out.set(p, pid);
  }
  return out;
}

// Windows: every listener's chain in one PowerShell call.
const WIN_CHAINS = `
$ErrorActionPreference = 'SilentlyContinue'
$out = foreach ($start in $args) {
  $id = [int]$start; $chain = @(); $child = $null
  for ($i = 0; $i -lt 6 -and $id -gt 4; $i++) {
    $w = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
    if (-not $w) { break }
    if ($child -and $w.CreationDate -gt $child.CreationDate) { break }
    $vi = $null; if ($w.ExecutablePath) { $vi = (Get-Item -LiteralPath $w.ExecutablePath).VersionInfo }
    $cmd = [string]$w.CommandLine; if ($cmd.Length -gt 400) { $cmd = $cmd.Substring(0, 400) }
    $chain += [pscustomobject]@{ pid = $id; name = $w.Name; path = $w.ExecutablePath; cmd = $cmd; product = $vi.ProductName; description = $vi.FileDescription }
    $child = $w; $id = [int]$w.ParentProcessId
  }
  [pscustomobject]@{ start = [int]$start; chain = @($chain) }
}
ConvertTo-Json -InputObject @($out) -Depth 4 -Compress`;

async function chainsFor(pids, platform) {
  const out = new Map();
  if (!pids.length) return out;
  if (platform === 'win32') {
    const raw = await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `& { ${WIN_CHAINS} } ${pids.join(' ')}`], 20000);
    try { for (const r of JSON.parse(raw)) out.set(Number(r.start), Array.isArray(r.chain) ? r.chain : [r.chain].filter(Boolean)); } catch { /* no answer: no names */ }
    return out;
  }
  for (const start of pids) {
    const chain = [];
    let id = start;
    for (let i = 0; i < 6 && id > 1; i++) {
      let name = ''; let exe = ''; let cmd = ''; let ppid = 0;
      try {
        name = fs.readFileSync(`/proc/${id}/comm`, 'utf8').trim();
        try { exe = fs.readlinkSync(`/proc/${id}/exe`); } catch { /* another user's */ }
        cmd = fs.readFileSync(`/proc/${id}/cmdline`, 'utf8').split('\0').filter(Boolean).join(' ').slice(0, 400);
        ppid = Number(/^PPid:\s*(\d+)/m.exec(fs.readFileSync(`/proc/${id}/status`, 'utf8'))?.[1]) || 0;
      } catch {
        const line = (await runOut('ps', ['-o', 'ppid=', '-o', 'comm=', '-p', String(id)])).trim();
        const m = /^(\d+)\s+(.+)$/.exec(line);
        if (!m) break;
        ppid = Number(m[1]); exe = m[2]; name = path.basename(m[2]);
        cmd = (await runOut('ps', ['-o', 'args=', '-p', String(id)])).trim().slice(0, 400);
      }
      chain.push({ pid: id, name, path: exe, cmd });
      id = ppid;
    }
    out.set(start, chain);
  }
  return out;
}

const seen = new Map(); // port -> { at, app }
// The app behind each port: Map port -> { id, name, core? } (ports nothing listens on are left out).
// cachedOnly: only what is known already (no process is asked).
export async function appsOnPorts(ports = [], { platform = process.platform, force = false, maxAgeMs = 120000, cachedOnly = false } = {}) {
  const out = new Map();
  const ask = [];
  for (const p of [...new Set(ports.filter(Boolean))]) {
    const c = seen.get(p);
    if (!force && c && Date.now() - c.at < maxAgeMs) { if (c.app) out.set(p, c.app); } else ask.push(p);
  }
  if (!ask.length || cachedOnly) return out;
  const pids = await listeners(ask, platform);
  const chains = await chainsFor([...new Set(pids.values())], platform);
  for (const p of ask) {
    const app = pids.has(p) ? appFromChain(chains.get(pids.get(p)) || []) : null;
    seen.set(p, { at: Date.now(), app });
    if (app) out.set(p, app);
  }
  return out;
}

// ---------------------------------------------------------------- names for a scan (lib/localengines.js detectLocalEngines)
const portOfUrl = (u) => { try { const x = new URL(u); return Number(x.port) || (x.protocol === 'https:' ? 443 : 80); } catch { return 0; } };
// Puts the app's name on each server of a scan: engine.app, and engine.name for a server found on a usual port (one
// added by hand keeps the name it was given). The models' providerName follows. Without wait, the names known so far
// are used at once and the rest are looked up in the background, then put on the same scan.
let asking = null;
export async function nameEngines(scan, { force = false, wait = false, platform = process.platform, lookup = appsOnPorts } = {}) {
  const engines = scan?.engines || [];
  if (!engines.length) return scan;
  const ports = engines.map((e) => portOfUrl(e.url)).filter(Boolean);
  const apply = (apps) => {
    for (const e of engines) {
      const byChain = apps.get(portOfUrl(e.url)) || null;
      const byOwner = appFromOwners(e.owners);
      const app = [byChain, byOwner].find((a) => a && !a.core) || byChain || byOwner;
      if (!app) continue;
      e.app = app.name;
      if (!e.custom && !app.core) e.name = app.name;
      for (const m of scan.models || []) if (m.provider === e.id) m.providerName = e.name;
    }
  };
  if (wait || force) { apply(await lookup(ports, { platform, force })); return scan; }
  apply(await lookup(ports, { platform, maxAgeMs: Infinity, cachedOnly: true }));
  asking ||= lookup(ports, { platform }).then(apply, () => {}).finally(() => { asking = null; });
  return scan;
}
