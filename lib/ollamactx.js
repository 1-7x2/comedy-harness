// How big a local model's context window can be on THIS PC, worked out from what Ollama itself reports.
//
// Ollama picks a default window from the GPU's memory ("vram-based default context" in its log: 4k under 24 GiB,
// 32k under 48 GiB, 256k above) and the Ollama app has a slider for it (stored as context_length, passed to the
// server as OLLAMA_CONTEXT_LENGTH). Comedy Harness can't simply take that number: on a 6 GiB laptop GPU it is 4,096
// tokens, and an agent turn starts near 5k (prompt + tools), so the model would lose its instructions on the first
// request. Instead the window follows the memory this PC really has for the model:
//   - the model's own limit, its size and what each token of context costs in the KV cache come from Ollama's
//     /api/show and /api/tags (the cost is checked against the KV sizes Ollama logs: 16 KiB a token for gemma4:e4b);
//   - the GPU and its memory come from Ollama's own device detection ("inference compute" in its log), or from
//     nvidia-smi when the log can't be read; RAM from the OS.
// A model that fits on the GPU with room to spare gets the window that fits there (fast, all on the GPU). A model
// that already fills the GPU runs partly on the CPU anyway, where long prompts are slow: its window is what fits in
// RAM, at most 32k (what Comedy Harness always used). Never below 16k (what an agent turn needs), never above the
// model's own limit, and a bigger number set in Ollama's own settings wins (the user raised it on purpose).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const GiB = 2 ** 30;
export const CTX_FLOOR = 16384; // an agent turn: ~5k of prompt and tools, plus room for files and replies
export const CTX_SPILL_CAP = 32768; // a model already split between GPU and CPU
export const CTX_TOP = 262144; // Ollama's own largest default
const STEP = 4096;

// Bytes of KV cache one token of context costs, from /api/show's model_info. null when the model doesn't say.
// Sliding-window layers only keep their window, and layers that share another layer's cache keep none, so only the
// remaining full-attention layers grow with the context (gemma4:e4b: 42 layers, 18 shared, 4 of the other 24 global).
export function kvBytesPerToken(info, kvType = '') {
  if (!info || typeof info !== 'object') return null;
  const arch = info['general.architecture'];
  if (!arch) return null;
  const g = (k) => info[`${arch}.${k}`];
  const avg = (v) => (Array.isArray(v) ? (v.length ? v.reduce((a, b) => a + (Number(b) || 0), 0) / v.length : 0) : Number(v) || 0);
  const layers = Number(g('block_count')) || 0;
  const heads = avg(g('attention.head_count'));
  const kvHeads = avg(g('attention.head_count_kv')) || heads;
  const emb = Number(g('embedding_length')) || 0;
  const kLen = Number(g('attention.key_length')) || (emb && heads ? emb / heads : 0);
  const vLen = Number(g('attention.value_length')) || kLen;
  if (!layers || !kvHeads || !kLen) return null;
  const shared = Math.min(layers, Number(g('attention.shared_kv_layers')) || 0);
  const own = layers - shared;
  let full = own;
  const pattern = g('attention.sliding_window_pattern');
  if (g('attention.sliding_window')) {
    if (Array.isArray(pattern)) full = pattern.slice(0, own).filter((x) => x === false || x === 0).length; // true = sliding window
    else if (Number(pattern) > 1) full = Math.ceil(own / Number(pattern)); // every Nth layer is global
  }
  const interval = Number(g('full_attention_interval')); // hybrid models: only every Nth layer has a growing cache
  if (interval > 1) full = Math.ceil(own / interval);
  const bytes = { f16: 2, bf16: 2, f32: 4, q8_0: 1.0625, q4_0: 0.5625, q4_1: 0.625, q5_0: 0.6875, q5_1: 0.75 }[String(kvType || 'f16').toLowerCase()] || 2;
  return Math.round(full * kvHeads * (kLen + vLen) * bytes);
}

const sizeOf = (s) => {
  const m = /([\d.]+)\s*(B|KiB|MiB|GiB|TiB|KB|MB|GB|TB)/i.exec(String(s || ''));
  if (!m) return 0;
  const unit = { b: 1, kib: 2 ** 10, kb: 1e3, mib: 2 ** 20, mb: 1e6, gib: GiB, gb: 1e9, tib: 2 ** 40, tb: 1e12 }[m[2].toLowerCase()];
  return Math.round(Number(m[1]) * unit);
};
// What Ollama's server log says about this PC: its GPUs ("inference compute" lines), the window it would use by
// itself ("vram-based default context", or OLLAMA_CONTEXT_LENGTH from the Ollama app's slider) and the KV cache type.
export function parseOllamaLog(text) {
  const out = { gpus: [], defaultCtx: 0, envCtx: 0, kvType: '' };
  const seen = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    if (line.includes('msg="inference compute"')) {
      const lib = /library=(\S+)/.exec(line)?.[1] || '';
      if (/^cpu$/i.test(lib)) continue;
      // An integrated GPU (Intel UHD, Radeon 780M…; Ollama drops it unless OLLAMA_IGPU_ENABLE=1) reports the shared
      // system RAM as its memory: counting it would double-count RAM and size windows for a GPU that isn't there.
      const type = /\btype=(\S+)/.exec(line)?.[1];
      if (type && !/^discrete$/i.test(type)) continue;
      const id = /\bid=(\S+)/.exec(line)?.[1] || '';
      const name = /description="([^"]*)"/.exec(line)?.[1] || /\bname=(\S+)/.exec(line)?.[1] || 'GPU';
      const gpu = { name, library: lib, total: sizeOf(/total="([^"]*)"/.exec(line)?.[1]), available: sizeOf(/available="([^"]*)"/.exec(line)?.[1]) };
      const key = `${id}|${name}`;
      if (seen.has(key)) out.gpus = out.gpus.filter((x) => `${x.id}|${x.name}` !== key); // a later report of the same GPU wins
      seen.add(key);
      if (gpu.total) out.gpus.push({ ...gpu, id });
    }
    const def = /msg="vram-based default context".*default_num_ctx=(\d+)/.exec(line);
    if (def) out.defaultCtx = Number(def[1]);
    const env = /OLLAMA_CONTEXT_LENGTH:(\d+)/.exec(line);
    if (env) out.envCtx = Number(env[1]);
    const kv = /OLLAMA_KV_CACHE_TYPE:([\w]+)/.exec(line);
    if (kv) out.kvType = kv[1];
  }
  return out;
}

// The window for one model. Every number in bytes or tokens; returns null when the model's cache cost is unknown
// (the caller then keeps its old rule).
export function fitWindow({ vramTotal = 0, ramTotal = 0, weights = 0, perToken = 0, modelMax = 0, ollamaCtx = 0 } = {}) {
  if (!perToken) return null;
  const cost = perToken * 1.2; // the cache, plus compute buffers that grow with the window
  const reserve = 0.75 * GiB; // the GPU runtime and fixed buffers
  const gpuRoom = vramTotal - weights - reserve;
  let fit; let where;
  if (vramTotal && gpuRoom >= cost * CTX_FLOOR) { fit = Math.min(CTX_TOP, gpuRoom / cost); where = 'gpu'; }
  else {
    const spill = Math.max(0, weights - Math.max(0, vramTotal - reserve)); // the part of the model that sits in RAM
    const ramRoom = ramTotal * 0.75 - spill - 4 * GiB; // Windows and the other programs keep the rest
    fit = Math.min(CTX_SPILL_CAP, Math.max(0, ramRoom / cost));
    where = vramTotal ? 'split' : 'cpu';
  }
  let auto = Math.max(CTX_FLOOR, Math.floor(fit / STEP) * STEP);
  let by = 'memory';
  if (ollamaCtx > auto) { auto = ollamaCtx; by = 'ollama'; } // raised in Ollama's own settings: follow it
  if (modelMax && auto > modelMax) { auto = modelMax; by = 'model'; }
  return { auto, fit: Math.floor(fit), where, by };
}

// ---- reading the device (cached: it doesn't change while the app runs, except for free memory, which isn't used)
const isLocal = (url) => { try { return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(url).hostname); } catch { return false; } };
function logFiles() {
  const dirs = process.platform === 'win32'
    ? [path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Ollama')]
    : [path.join(os.homedir(), '.ollama', 'logs')];
  const files = [];
  for (const d of dirs) {
    try {
      for (const f of fs.readdirSync(d)) if (/^server(-\d+)?\.log$/i.test(f)) { const p = path.join(d, f); files.push({ p, t: fs.statSync(p).mtimeMs }); }
    } catch { /* no Ollama folder */ }
  }
  return files.sort((a, b) => b.t - a.t).map((x) => x.p);
}
async function readHead(file, max = 4 * 2 ** 20) {
  const fh = await fsp.open(file, 'r');
  try { const buf = Buffer.alloc(Math.min(max, (await fh.stat()).size)); await fh.read(buf, 0, buf.length, 0); return buf.toString('utf8'); } finally { await fh.close(); }
}
const nvidiaSmi = () => new Promise((resolve) => {
  execFile('nvidia-smi', ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits'], { timeout: 4000, windowsHide: true }, (err, stdout) => {
    if (err) { resolve([]); return; }
    resolve(String(stdout).trim().split(/\r?\n/).map((l) => l.split(',').map((x) => x.trim())).filter((p) => p.length >= 3 && Number(p[1]))
      .map(([name, total, free]) => ({ name, library: 'CUDA', total: Number(total) * 2 ** 20, available: Number(free) * 2 ** 20 })));
  });
});
let deviceCache = null;
export async function ollamaDevice(ollamaUrl, { force = false } = {}) {
  if (deviceCache && !force && Date.now() - deviceCache.at < 10 * 60e3 && deviceCache.url === ollamaUrl) return deviceCache.value;
  let log = { gpus: [], defaultCtx: 0, envCtx: 0, kvType: '' };
  let source = '';
  if (isLocal(ollamaUrl)) {
    // The newest log that has Ollama's device report (the current run's server.log, or the run before it).
    for (const f of logFiles().slice(0, 3)) {
      try {
        const parsed = parseOllamaLog(await readHead(f));
        if (parsed.gpus.length || parsed.defaultCtx || parsed.envCtx) { log = parsed; source = 'Ollama'; break; }
      } catch { /* unreadable: try the next */ }
    }
  }
  let gpus = log.gpus;
  if (!gpus.length && isLocal(ollamaUrl)) { gpus = await nvidiaSmi(); if (gpus.length) source = 'nvidia-smi'; }
  const value = {
    gpus: gpus.map(({ name, library, total }) => ({ name, library, total })),
    vramTotal: gpus.reduce((a, g) => a + (g.total || 0), 0),
    ramTotal: os.totalmem(),
    ollamaCtx: log.envCtx || log.defaultCtx || 0,
    kvType: log.kvType || '',
    source: source || (isLocal(ollamaUrl) ? 'none' : 'remote'),
  };
  deviceCache = { at: Date.now(), url: ollamaUrl, value };
  return value;
}

// ---- per model: /api/show is read once per model version (digest)
const showCache = new Map(); // `${name}@${digest}` -> { max, perToken, params }
async function showModel(base, name, digest, kvType) {
  const key = `${name}@${digest || ''}|${kvType}`;
  if (showCache.has(key)) return showCache.get(key);
  const r = await fetch(`${base}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const info = j.model_info || {};
  const max = Object.entries(info).find(([k, v]) => k.endsWith('.context_length') && typeof v === 'number')?.[1] || 0;
  const out = { max, perToken: kvBytesPerToken(info, kvType), params: Number(info['general.parameter_count']) || 0 };
  showCache.set(key, out);
  return out;
}
let limitsCache = null;
// { device, models: { [name]: { max, auto, fit, where, by, perToken, weights, params } } } for every local model.
export async function ollamaLimits(ollamaUrl, { force = false } = {}) {
  const base = String(ollamaUrl || '').replace(/\/$/, '');
  if (limitsCache && !force && Date.now() - limitsCache.at < 30e3 && limitsCache.url === base) return limitsCache.value;
  const device = await ollamaDevice(base, { force });
  const tagsRes = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) });
  if (!tagsRes.ok) throw new Error(`HTTP ${tagsRes.status}`);
  const tags = await tagsRes.json();
  const list = (tags.models || []).filter((m) => m?.name);
  const models = {};
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const m = list[i++];
      try {
        const show = await showModel(base, m.name, m.digest, device.kvType);
        const fit = fitWindow({ vramTotal: device.vramTotal, ramTotal: device.ramTotal, weights: m.size || 0, perToken: show.perToken, modelMax: show.max, ollamaCtx: device.ollamaCtx });
        // A Modelfile's num_ctx is not followed: Comedy Harness always sends its own, and some ask for far more than
        // the PC holds (bonsai-27b: 256k, a 16 GiB cache on a 6 GiB laptop GPU).
        models[m.name] = { max: show.max || null, perToken: show.perToken, weights: m.size || 0, params: show.params, ...(fit || {}) };
      } catch (e) { models[m.name] = { error: String(e.message || e).slice(0, 120) }; }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const value = { device, models };
  limitsCache = { at: Date.now(), url: base, value };
  return value;
}
// One line for people: where the number came from.
export function windowWhy(x, device) {
  if (!x?.auto) return '';
  const gpu = device?.gpus?.length ? `${device.gpus.map((g) => g.name).join(' + ')} (${(device.vramTotal / GiB).toFixed(1)} GiB)` : '';
  const k = (n) => `${Math.round(n / 1024)}k`;
  const cap = x.by === 'model' ? ' (the model\'s own limit)' : '';
  if (x.by === 'ollama') return `${k(x.auto)}: Ollama's own context setting`;
  if (x.where === 'gpu') return `${k(x.auto)}: fits on ${gpu || 'the GPU'} next to the model${cap}`;
  if (x.where === 'split') return `${k(x.auto)}: the model and a long window don't both fit on ${gpu || 'the GPU'}, so Ollama runs part of it on the CPU${cap}`;
  return `${k(x.auto)}: no GPU found, sized to ${Math.round((device?.ramTotal || 0) / GiB)} GB of RAM${cap}`;
}
