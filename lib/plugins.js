// Plugins: bundles of skills, slash commands, helper agents, hooks, MCP servers and mods that install together and
// turn on and off together. A plugin is a folder with a manifest, .comedy-plugin/plugin.json (or a plain plugin.json):
//   { "name": "my-tools", "version": "1.0.0", "description": "...", "author": "...",
//     "userConfig": { "API_TOKEN": { "title": "...", "description": "...", "sensitive": true, "required": true } } }
// and, by convention, any of:
//   skills/<name>/SKILL.md       guides
//   commands/<name>.md           slash commands (/<plugin>:<name>); front matter description, the rest the prompt
//   agents/<name>.md             helper agents
//   hooks/hooks.json             hooks (they run while the plugin is on)
//   .mcp.json                    MCP servers (or "mcpServers" in the manifest)
//   mods/<name>.js               mods (public/mods.js runs them in a worker of their own)
//   evals/*.json                 cases for comedy plugin eval
// ${COMEDY_PLUGIN_ROOT} in commands, hooks and MCP settings is the plugin's folder, and
// ${user_config.KEY} a value the user gave at install.
//
// Sources: a folder, a .zip, an http(s) link to a .zip, a Git repository (git clone), GitHub "owner/repo", or
// "npm:<package>" (npm pack). An MCP bundle (.mcpb, or the older .dxt: a zip with manifest.json and a "server")
// installs as an MCP server. A marketplace is a marketplace.json (in .comedy-plugin/ or the top folder) listing
// plugins: { "name", "plugins": [{ "name", "description", "source": "./path" | "owner/repo" | { "source": "github",
// "repo" } | { "source": "url", "url" } }] }.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { withDownload, readBody } from './downloads.js';
import { asText } from './cmdoutput.js';

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function normalizeSha256(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^sha256-/i.test(s)) {
    try {
      const b = Buffer.from(s.slice(7).trim(), 'base64');
      if (b.length === 32) return b.toString('hex');
    } catch { return ''; }
    return '';
  }
  const clean = s.replace(/^sha256:/i, '').trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(clean) ? clean : '';
}

export function verifyArchiveSha256(buf, expectedRaw, label = 'archive') {
  const actual = sha256Buffer(buf);
  const expected = normalizeSha256(expectedRaw);
  if (!expected) throw new Error(`Invalid SHA-256 checksum for ${label}: “${String(expectedRaw || '').slice(0, 80)}”.`);
  const ok = crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
  if (!ok) throw new Error(`SHA-256 checksum mismatch for ${label}: expected ${expected}, got ${actual}. Installation rejected.`);
  return actual;
}

export function readSidecarSha256(filePath) {
  const sidecar = `${filePath}.sha256`;
  try {
    if (!fs.existsSync(sidecar)) return '';
    const text = fs.readFileSync(sidecar, 'utf8').trim();
    const first = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#')) || '';
    const m = /^(?:sha256:)?([0-9a-fA-F]{64})(?:\s|$)/.exec(first);
    if (m) return m[1].toLowerCase();
    return first; // return raw non-empty sidecar so verifyArchiveSha256 rejects malformed checksums
  } catch { return ''; }
}

export const MANIFESTS = ['.comedy-plugin/plugin.json', 'plugin.json'];
const MARKETS = ['.comedy-plugin/marketplace.json', 'marketplace.json'];
const NAME_OK = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch { return null; } };

// ---------------------------------------------------------------- archives
// Each archive is read in two steps: its entries are listed (quick: only headers), then written. The *Async versions
// write without blocking: unpacking and writing go to Node's thread pool, so a big download (Go's 15,000 files, the
// .NET SDK's 340 MB) leaves the app answering. Comedy Harness's server runs in the desktop app's main process, so the
// sync versions froze the whole window until they were done; they are for small archives and tests only.

// A .zip's entries: [{ target, dir: true } | { target, data, method }], every one inside root.
function zipEntries(buf, root) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('This isn’t a .zip file.');
  if (eocd + 22 > buf.length) throw new Error('The .zip file is damaged.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The .zip file is damaged.');
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    if (p + 46 + nlen + xlen + clen > buf.length) throw new Error('The .zip file is damaged.');
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8').replace(/\\/g, '/');
    p += 46 + nlen + xlen + clen;
    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep) && target !== root) throw new Error(`The archive wants to write outside its own folder, so it was refused: ${name}`);
    if (name.endsWith('/')) { out.push({ target, dir: true }); continue; }
    if (target === root) throw new Error(`The archive wants to write outside its own folder, so it was refused: ${name}`);
    if (method !== 0 && method !== 8) throw new Error(`The zip file uses a packing method Comedy Harness cannot read (${method}).`);
    if (local + 30 > buf.length) throw new Error('The .zip file is damaged.');
    const lnlen = buf.readUInt16LE(local + 26); const lxlen = buf.readUInt16LE(local + 28);
    const dataStart = local + 30 + lnlen + lxlen;
    if (dataStart + csize > buf.length) throw new Error('The .zip file is damaged.');
    out.push({ target, method, data: buf.subarray(dataStart, dataStart + csize) });
  }
  return out;
}
// A tar's entries (after gunzip): [{ target, dir: true } | { target, data, exec }]. Links and devices are skipped.
function tarEntries(tar, root) {
  const out = [];
  let longName = '';
  for (let p = 0; p + 512 <= tar.length;) {
    const head = tar.subarray(p, p + 512);
    if (head.every((b) => b === 0)) break;
    const str = (a, b) => head.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    let name = str(0, 100); const prefix = str(345, 500);
    const sizeText = str(124, 136).trim();
    if (sizeText && !/^[0-7]+$/.test(sizeText)) throw new Error('The .tgz file is damaged.');
    const size = sizeText ? parseInt(sizeText, 8) : 0;
    const type = String.fromCharCode(head[156] || 48);
    p += 512;
    if (!Number.isSafeInteger(size) || size < 0 || p + size > tar.length) throw new Error('The .tgz file is damaged.');
    const data = tar.subarray(p, p + size);
    p += Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = data.toString('utf8').replace(/\0.*$/s, ''); continue; }
    // A pax header (what newer tars write for a long name) gives the next entry's path.
    if (type === 'x') { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString('utf8')); if (m) longName = m[1]; continue; }
    if (type === 'g') continue;
    if (longName) { name = longName; longName = ''; } else if (prefix) name = `${prefix}/${name}`;
    const target = path.resolve(root, name);
    if (target === root) continue; // the archive's own top folder ("./")
    if (!target.startsWith(root + path.sep)) throw new Error(`The archive wants to write outside its own folder, so it was refused: ${name}`);
    if (type === '5') { out.push({ target, dir: true }); continue; }
    if (type !== '0' && type !== '\0' && type !== '7') continue;
    // A program stays a program (Go's, Java's and .NET's tools on Linux and macOS).
    out.push({ target, data, exec: process.platform !== 'win32' && !!(parseInt(str(100, 108).trim() || '0', 8) & 0o111) });
  }
  return out;
}

// A .zip (and .mcpb/.dxt) unpacked into dir: stored and deflated entries, nothing outside dir.
export function unzipTo(buf, dir) {
  for (const e of zipEntries(buf, path.resolve(dir))) {
    if (e.dir) { fs.mkdirSync(e.target, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(e.target), { recursive: true });
    fs.writeFileSync(e.target, e.method === 8 ? zlib.inflateRawSync(e.data) : e.data);
  }
}
// A .tgz (what npm pack makes) unpacked into dir.
export function untgzTo(buf, dir) {
  for (const e of tarEntries(zlib.gunzipSync(buf), path.resolve(dir))) {
    if (e.dir) { fs.mkdirSync(e.target, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(e.target), { recursive: true });
    fs.writeFileSync(e.target, e.data);
    if (e.exec) { try { fs.chmodSync(e.target, 0o755); } catch { /* best effort */ } }
  }
}

const inflateRaw = (b) => new Promise((ok, no) => zlib.inflateRaw(b, (e, r) => (e ? no(e) : ok(r))));
const gunzip = (b) => new Promise((ok, no) => zlib.gunzip(b, (e, r) => (e ? no(e) : ok(r))));
// Writes the entries a few at a time; folders are made once each.
async function writeEntries(entries, unpack) {
  const made = new Set();
  const mkdir = async (d) => { if (made.has(d)) return; await fsp.mkdir(d, { recursive: true }); made.add(d); };
  for (const e of entries) if (e.dir) await mkdir(e.target);
  const files = entries.filter((e) => !e.dir);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const e = files[next++];
      await mkdir(path.dirname(e.target));
      await fsp.writeFile(e.target, await unpack(e));
      if (e.exec) await fsp.chmod(e.target, 0o755).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, files.length) }, worker));
}
export async function unzipToAsync(buf, dir) {
  await writeEntries(zipEntries(buf, path.resolve(dir)), (e) => (e.method === 8 ? inflateRaw(e.data) : e.data));
}
export async function untgzToAsync(buf, dir) {
  await writeEntries(tarEntries(await gunzip(buf), path.resolve(dir)), (e) => e.data);
}
export const gunzipAsync = gunzip;

// ---------------------------------------------------------------- sources
// What kind of source this is, and whether getting it downloads something.
export function sourceKind(src) {
  const s = String(src || '').trim();
  if (/^npm:/i.test(s)) return { kind: 'npm', pkg: s.slice(4).trim(), download: true };
  if (/^https?:\/\/.+\.(zip|mcpb|dxt)(\?.*)?$/i.test(s)) return { kind: 'url', url: s, download: true };
  if (/^(https?:\/\/|git@|ssh:\/\/)/i.test(s) || /\.git$/i.test(s)) return { kind: 'git', url: s, download: true };
  if (/^[\w.-]+\/[\w.-]+(#[\w./-]+)?$/.test(s) && !fs.existsSync(s)) { const [repo, ref] = s.split('#'); return { kind: 'git', url: `https://github.com/${repo}.git`, ref, download: true }; }
  if (/\.(zip|mcpb|dxt)$/i.test(s)) return { kind: 'zip', file: path.resolve(s), download: false };
  return { kind: 'dir', dir: path.resolve(s), download: false };
}
// A program run to the end without blocking: { status, stdout, stderr, error } like spawnSync's. args null: cmd is one
// command line for the shell.
function runAsync(cmd, args, { timeout = 180000, shell = false } = {}) {
  return new Promise((resolve) => {
    let out = ''; let err = ''; let done = false;
    let child;
    try { child = args ? spawn(cmd, args, { windowsHide: true, shell }) : spawn(cmd, { windowsHide: true, shell: true }); } catch (e) { resolve({ status: null, stdout: '', stderr: '', error: e }); return; }
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve({ stdout: out, stderr: err, ...r }); };
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish({ status: null, error: new Error(`it did not finish within ${Math.round(timeout / 1000)} s`) }); }, timeout);
    asText(child);
    child.stdout?.on('data', (d) => { out += d; });
    child.stderr?.on('data', (d) => { err += d; });
    child.on('error', (e) => finish({ status: null, error: e }));
    child.on('close', (code) => finish({ status: code }));
  });
}

// A failed clone or pack shows as failed on the download bar (the caller still throws with the details).
const failIf = (d, r, what) => { if (r.status !== 0) d.fail(String(r.stderr || r.error?.message || what).trim().slice(0, 300)); return r; };

// The source's files in a new temporary folder: { dir, cleanup, kind, archive, sha256, verified }. label: the plugin's
// name for the download bar, when it is known.
export async function fetchSource(src, { git = 'git', npm = process.platform === 'win32' ? 'npm.cmd' : 'npm', sha256 = '', fetchImpl = fetch, label = '' } = {}) {
  const k = sourceKind(src);
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-plugin-'));
  const cleanup = () => fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
  try {
    if (k.kind === 'dir') {
      if (!fs.existsSync(k.dir) || !fs.statSync(k.dir).isDirectory()) throw new Error(`There is no folder ${k.dir}.`);
      await fsp.cp(k.dir, path.join(tmp, 'src'), { recursive: true, filter: (f) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(path.relative(k.dir, f) ? `/${path.relative(k.dir, f)}` : '') });
      return { dir: path.join(tmp, 'src'), cleanup, kind: k.kind, archive: '', sha256: '', verified: false };
    }
    if (k.kind === 'zip' || k.kind === 'url') {
      let buf;
      if (k.kind === 'zip') buf = await fsp.readFile(k.file);
      else {
        buf = await withDownload({ name: label || path.basename(new URL(k.url).pathname) || k.url, kind: 'plugin', from: k.url }, async (d) => {
          const r = await fetchImpl(k.url, { redirect: 'follow' });
          if (!r.ok) throw new Error(`The download failed: HTTP ${r.status} (${k.url})`);
          return r.body ? readBody(r, d, { max: 200 * 1024 * 1024 }).catch((e) => { throw new Error(/larger than/.test(e.message) ? 'The archive is larger than 200 MB.' : e.message); }) : Buffer.from(await r.arrayBuffer());
        });
      }
      if (buf.length > 200 * 1024 * 1024) throw new Error('The archive is larger than 200 MB.');
      const expected = String(sha256 || '').trim() || (k.kind === 'zip' ? readSidecarSha256(k.file) : '');
      const digest = expected ? verifyArchiveSha256(buf, expected, path.basename(k.file || k.url)) : sha256Buffer(buf);
      await unzipToAsync(buf, path.join(tmp, 'src'));
      return { dir: oneFolder(path.join(tmp, 'src')), cleanup, kind: k.kind, archive: /\.(mcpb|dxt)(\?|$)/i.test(k.file || k.url) ? 'mcpb' : 'zip', sha256: digest, verified: !!expected };
    }
    if (k.kind === 'git') {
      // Not spawnSync: a clone can take minutes, and the server shares the desktop app's main process.
      const r = await withDownload({ name: label || k.url.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, ''), kind: 'plugin', from: k.url }, async (d) => failIf(d, await runAsync(git, ['clone', '--depth', '1', ...(k.ref ? ['--branch', k.ref] : []), k.url, path.join(tmp, 'src')], { timeout: 180000 }), 'git clone failed'));
      if (r.status !== 0) throw new Error(`Git couldn’t copy the repository: ${(r.stderr || r.error?.message || '').trim().slice(0, 400)}`);
      await fsp.rm(path.join(tmp, 'src', '.git'), { recursive: true, force: true });
      return { dir: path.join(tmp, 'src'), cleanup, kind: k.kind, archive: '', sha256: '', verified: false };
    }
    if (k.kind === 'npm') {
      if (!/^(@[\w.-]+\/)?[\w.-]+(@[\w.^~<>=*-]+)?$/.test(k.pkg)) throw new Error(`“${k.pkg}” isn’t the name of an npm package.`);
      // One command line: both the package spec and folder are quoted so ^, <, > in semver stay literal in cmd.exe/sh.
      const r = await withDownload({ name: label || k.pkg, kind: 'plugin', from: 'npm' }, async (d) => failIf(d, await runAsync(`${npm} pack "${k.pkg}" --silent --pack-destination "${tmp}"`, null, { timeout: 180000, shell: true }), 'npm pack failed'));
      const tgz = (fs.readdirSync(tmp).find((f) => f.endsWith('.tgz')));
      if (r.status !== 0 || !tgz) throw new Error(`npm couldn’t get the package: ${(r.stderr || r.error?.message || '').trim().slice(0, 400)}`);
      const tgzBuf = await fsp.readFile(path.join(tmp, tgz));
      const expected = String(sha256 || '').trim();
      const digest = expected ? verifyArchiveSha256(tgzBuf, expected, tgz) : sha256Buffer(tgzBuf);
      await untgzToAsync(tgzBuf, path.join(tmp, 'src'));
      return { dir: oneFolder(path.join(tmp, 'src')), cleanup, kind: k.kind, archive: 'tgz', sha256: digest, verified: !!expected };
    }
    throw new Error('A plugin comes from a folder, a .zip, a link, GitHub (owner/repo) or npm (npm:name).');
  } catch (e) { await cleanup(); throw e; }
}
// An archive whose files are all in one folder: that folder.
function oneFolder(dir) {
  const items = fs.readdirSync(dir);
  return items.length === 1 && fs.statSync(path.join(dir, items[0])).isDirectory() && !MANIFESTS.some((m) => fs.existsSync(path.join(dir, m))) && !fs.existsSync(path.join(dir, 'manifest.json')) ? path.join(dir, items[0]) : dir;
}

// ---------------------------------------------------------------- what a plugin holds
export function readManifest(dir) {
  for (const m of MANIFESTS) { const j = readJson(path.join(dir, m)); if (j && typeof j === 'object') return { ...j, manifestFile: m }; }
  return null;
}
// An MCP bundle's manifest.json (it has a "server").
export function readBundle(dir) {
  const j = readJson(path.join(dir, 'manifest.json'));
  return j && typeof j === 'object' && j.server && typeof j.server === 'object' ? j : null;
}
const front = (text) => { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text); if (!m) return { meta: {}, body: text }; const meta = {}; for (const l of m[1].split(/\r?\n/)) { const kv = /^([\w-]+):\s*(.*)$/.exec(l); if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, ''); } return { meta, body: m[2] }; };
// Every part of an installed plugin (dir: its folder).
export function pluginParts(dir, manifest = readManifest(dir) || {}) {
  const name = String(manifest.name || path.basename(dir));
  const sub = (p) => path.join(dir, p);
  const list = (d, re) => { try { return fs.readdirSync(d).filter((f) => re.test(f)).sort(); } catch { return []; } };
  const commands = list(sub('commands'), /\.md$/i).map((f) => {
    const { meta, body } = front(fs.readFileSync(path.join(sub('commands'), f), 'utf8').replace(/^\uFEFF/, ''));
    return { name: `${name}:${f.replace(/\.md$/i, '')}`, description: meta.description || '', prompt: body.trim().slice(0, 20000), plugin: name };
  });
  const skills = list(sub('skills'), /./).filter((d) => fs.existsSync(path.join(sub('skills'), d, 'SKILL.md')));
  const agents = list(sub('agents'), /\.md$/i);
  const hooksFile = [typeof manifest.hooks === 'string' ? path.resolve(dir, manifest.hooks) : '', sub('hooks/hooks.json'), sub('hooks.json')].find((f) => f && fs.existsSync(f)) || '';
  const mcpFile = readJson(sub('.mcp.json'));
  const mcpServers = Object.entries({ ...(mcpFile?.mcpServers || {}), ...(manifest.mcpServers && typeof manifest.mcpServers === 'object' ? manifest.mcpServers : {}) });
  const mods = list(sub('mods'), /\.m?js$/i).map((f) => ({ name: `${name}:${f.replace(/\.m?js$/i, '')}`, file: path.join(sub('mods'), f) }));
  const extensions = [];
  for (const f of list(sub('extensions'), /./)) {
    const full = path.join(sub('extensions'), f);
    if (/\.mjs$/i.test(f) && fs.existsSync(full) && fs.statSync(full).isFile()) {
      extensions.push({ name: `${name}:${f.replace(/\.mjs$/i, '')}`, file: full, plugin: name, root: dir });
    } else if (fs.existsSync(path.join(full, 'index.mjs')) && fs.statSync(path.join(full, 'index.mjs')).isFile()) {
      extensions.push({ name: `${name}:${f}`, file: path.join(full, 'index.mjs'), plugin: name, root: dir });
    }
  }
  const sidecars = [];
  if (fs.existsSync(sub('sidecar.json')) && fs.statSync(sub('sidecar.json')).isFile()) sidecars.push({ file: sub('sidecar.json'), plugin: name, root: dir });
  for (const d of list(sub('sidecars'), /./)) {
    const sf = path.join(sub('sidecars'), d, 'sidecar.json');
    if (fs.existsSync(sf) && fs.statSync(sf).isFile()) sidecars.push({ file: sf, plugin: name, root: dir });
  }
  const evals = [...list(sub('evals'), /\.json$/i).map((f) => path.join(sub('evals'), f)), ...(fs.existsSync(sub('evals.json')) ? [sub('evals.json')] : [])];
  return { name, commands, skillsDir: skills.length ? sub('skills') : '', skills, agentsDir: agents.length ? sub('agents') : '', agents, hooksFile, mcpServers, mods, extensions, sidecars, evals };
}
// ${COMEDY_PLUGIN_ROOT}, ${__dirname} and ${user_config.KEY} in a plugin's settings.
export function fillPluginVars(v, dir, config = {}) {
  if (typeof v === 'string') return v.replace(/\$\{(COMEDY_PLUGIN_ROOT|__dirname)\}/g, () => dir).replace(/\$\{user_config\.([\w-]+)\}/g, (_, k) => String(config[k] ?? ''));
  if (Array.isArray(v)) return v.map((x) => fillPluginVars(x, dir, config));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillPluginVars(x, dir, config)]));
  return v;
}
// An MCP bundle's server as an MCP server config.
export function bundleServer(dir, bundle, config = {}) {
  const mc = bundle.server?.mcp_config || {};
  const entry = bundle.server?.entry_point ? path.join(dir, bundle.server.entry_point) : '';
  const type = String(bundle.server?.type || 'node');
  const command = mc.command || (type === 'node' ? 'node' : type === 'python' ? (process.platform === 'win32' ? 'python' : 'python3') : entry);
  const args = Array.isArray(mc.args) ? mc.args : entry && type !== 'binary' ? [entry] : [];
  return fillPluginVars({ command, args, env: mc.env || {} }, dir, config);
}

// ---------------------------------------------------------------- the registry
// DATA/plugins/<name>/ the files; DATA/plugins.json { plugins: { name: {...} }, marketplaces: [{ name, source }] }.
export function createPlugins(dataDir) {
  const root = path.join(dataDir, 'plugins');
  const file = path.join(dataDir, 'plugins.json');
  const load = () => { const j = readJson(file) || {}; return { plugins: j.plugins && typeof j.plugins === 'object' ? j.plugins : {}, marketplaces: Array.isArray(j.marketplaces) ? j.marketplaces : [] }; };
  const save = (reg) => { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(reg, null, 2)); };
  const dirOf = (name) => path.join(root, name);
  return {
    root, dirOf,
    list() {
      const reg = load();
      return Object.entries(reg.plugins).map(([name, p]) => ({ name, ...p, dir: dirOf(name), parts: fs.existsSync(dirOf(name)) ? pluginParts(dirOf(name), p.kind === 'mcpb' ? { name } : readManifest(dirOf(name)) || { name }) : null }));
    },
    enabled() { return this.list().filter((p) => p.enabled !== false && p.parts); },
    // What a fetched folder would install (shown to the user before anything is copied).
    preview(dir) {
      const bundle = !readManifest(dir) && readBundle(dir);
      if (bundle) return { kind: 'mcpb', name: String(bundle.name || path.basename(dir)), version: String(bundle.version || ''), description: String(bundle.description || bundle.display_name || ''), userConfig: bundle.user_config || {}, server: bundleServer(dir, bundle, {}), parts: null };
      const man = readManifest(dir);
      if (!man) throw new Error('This isn’t a plugin: it has no plugin.json and no manifest.json.');
      const parts = pluginParts(dir, man);
      return { kind: 'plugin', name: String(man.name || path.basename(dir)), version: String(man.version || ''), description: String(man.description || ''), author: typeof man.author === 'string' ? man.author : man.author?.name || '', userConfig: man.userConfig && typeof man.userConfig === 'object' ? man.userConfig : {}, parts };
    },
    // Copy a fetched folder in (replacing an older copy). source: where it came from (for updates).
    async install(dir, { source = '', market = '', sha256 = '' } = {}) {
      const pv = this.preview(dir);
      if (!NAME_OK.test(pv.name)) throw new Error(`The plugin’s name “${pv.name}” can’t be used: only letters, digits, . _ and - are allowed.`);
      // The new copy first, whole: with a full disk, or a file of the old one in use, the plugin was gone or half there.
      const to = dirOf(pv.name); const next = path.join(root, `.new-${crypto.randomBytes(6).toString('hex')}`); const was = `${next}-old`; await fsp.mkdir(root, { recursive: true });
      try {
        await fsp.cp(dir, next, { recursive: true }); if (fs.existsSync(to)) await fsp.rename(to, was);
        try { await fsp.rename(next, to); } catch (e) { if (fs.existsSync(was)) await fsp.rename(was, to); throw e; }
      } finally { for (const d of [next, was]) await fsp.rm(d, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }
      const reg = load();
      reg.plugins[pv.name] = { version: pv.version, description: pv.description, source, market, ...(sha256 ? { sha256 } : {}), kind: pv.kind, enabled: true, installedAt: Date.now() };
      save(reg);
      return { ...pv, dir: to, ...(sha256 ? { sha256 } : {}) };
    },
    async remove(name) {
      const reg = load();
      if (!reg.plugins[name]) return false;
      delete reg.plugins[name]; save(reg);
      await fsp.rm(dirOf(name), { recursive: true, force: true });
      return true;
    },
    setEnabled(name, on) { const reg = load(); if (!reg.plugins[name]) return false; reg.plugins[name].enabled = !!on; save(reg); return true; },
    marketplaces() { return load().marketplaces; },
    addMarket(m) { const reg = load(); reg.marketplaces = [...reg.marketplaces.filter((x) => x.name !== m.name), m]; save(reg); },
    removeMarket(name) { const reg = load(); reg.marketplaces = reg.marketplaces.filter((x) => x.name !== name); save(reg); },
  };
}

// A marketplace's listing (dir: its local copy, kept in DATA/marketplaces/<name>). Each plugin's source as something
// fetchSource takes: a folder inside the marketplace, a GitHub repository, a link or an npm package.
export function readMarketplace(dir) {
  let j = null;
  for (const m of MARKETS) { j = readJson(path.join(dir, m)); if (j) break; }
  if (!j || !Array.isArray(j.plugins)) throw new Error('This isn’t a marketplace: it has no marketplace.json with a list of plugins.');
  const base = path.resolve(dir);
  const srcOf = (s) => {
    if (typeof s === 'string') {
      if (!/^\.{1,2}[\\/]/.test(s)) return s;
      const resolved = path.resolve(base, s);
      const rel = path.relative(base, resolved);
      if (rel.startsWith('..') || path.isAbsolute(rel)) return '';
      return resolved;
    }
    if (s?.source === 'github' && s.repo) return `${s.repo}${s.ref ? `#${s.ref}` : ''}`;
    if ((s?.source === 'url' || s?.source === 'git') && s.url) return s.url;
    if (s?.source === 'npm' && s.package) return `npm:${s.package}`;
    return '';
  };
  return {
    name: String(j.name || path.basename(dir)),
    description: String(j.description || j.metadata?.description || ''),
    plugins: j.plugins.filter((p) => p?.name).map((p) => {
      const rawHash = p.sha256 ?? p.checksum ?? p.integrity ?? (typeof p.source === 'object' ? (p.source?.sha256 ?? p.source?.checksum ?? p.source?.integrity) : '') ?? '';
      return {
        name: String(p.name),
        description: String(p.description || ''),
        version: String(p.version || ''),
        source: srcOf(p.source ?? `./plugins/${p.name}`),
        ...(rawHash ? { sha256: normalizeSha256(rawHash) || String(rawHash).trim() } : {}),
      };
    }).filter((p) => p.source),
  };
}
