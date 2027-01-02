// Export All and Import All (the two buttons in the bar at the top): everything Comedy Harness has on this PC in one ZIP
// file, and back again on another one, whatever system that is.
//
//   comedy-harness.json     what it is, when and where it was made, and what is in it (always the last file)
//   settings/               settings.json (no keys), plugins, page.json, and keys.json when asked for (locked with a password);
//                           code/: the functions, files and values code mode keeps for each project (lib/codemode.js)
//                           tools/: the tools the AIs made, with their older versions (lib/ownstore.js)
//   own/                    ~/.comedy: your own agents, modes, hooks, skills, rules
//   memory/                 the Memory Summary, From Chats, Project Memory, the history
//   chats/                  the chats, Recently Deleted, drafts, what ran in them, their pictures and sounds
//   files/                  Documents\Comedy Harness
//   vault/                  the notes picked from an Obsidian vault
//
// Not in it: what is downloaded again by itself (code tools), logs, copies for undo (they belong to the files on this PC),
// and what this PC decided about itself (trusted folders, paired phones, open ports).
//
// Importing adds. A file that is here with something else in it stays, and the one from the ZIP goes beside it as
// "name (imported)"; of two versions of a chat the newer one wins; keys that are here stay. Only the settings themselves
// take the file's values, and a copy of the ones before is kept (settings-before-import.json).
//
// A file can come from somebody else, so nothing in it is believed: every name is checked before it becomes a path, no
// program it brings is trusted, and an address for a provider is only taken when no key of yours could go there.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { ZipError, createZipWriter, openZip, sameAs } from './ziparchive.js';
import { secretSlots, slotFor } from './secrets.js';
import { memoryKey } from './projectmemory.js';
import { AGENTS_MD, OLD_AGENTS_MD } from './workfolders.js';
import { projectKey } from './projectpanel.js';
import { codeHome } from './codemode.js';
import { cleanPicks, pickState, pickedAt } from '../public/vaultpicks.js';
import { parseNote } from '../public/memorykinds.js';

export const EVERYTHING_FORMAT = 'comedy-harness-everything'; const VERSION = 1; const MANIFEST = 'comedy-harness.json';
export const PARTS = ['settings', 'memory', 'chats', 'files'];
const FOLDERS = { settings: ['settings/', 'own/'], memory: ['memory/'], chats: ['chats/'], files: ['files/'], vault: ['vault/'] };
const KEYS_FILE = 'settings/keys.json';
const OWN_NAME = /^comedy-harness-everything-\d{4}-\d{2}-\d{2}.*\.zip$/i; // (an export saved in Documents\Comedy Harness is not part of the next one)
const JUNK = /^(desktop\.ini|\.DS_Store|thumbs\.db|~\$.*|.*\.(tmp|part|crdownload))$/i;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const HOUR = 3600_000;
const SPARE = 64 * 1048576; // what stays free on the drive beside a file to export
const scrypt = promisify(crypto.scrypt);
const fail = (code, message) => Object.assign(new Error(message), { code });

// ---------------------------------------------------------------- paths of the other PC
function deep(v, fn) { // (every text in it, changed by fn)
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map((x) => deep(x, fn));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) Object.defineProperty(o, k, { value: deep(x, fn), enumerable: true, writable: true, configurable: true }); return o; }
  return v;
}
// Every place in a text that names one of these files, after the folder they are in. The longest name that fits is meant, and
// "sale.png" is not in "sale.png.txt".
function* namesIn(text, folder, names, longest) {
  for (let i = text.indexOf(folder); i >= 0; i = text.indexOf(folder, i + folder.length)) {
    const from = i + folder.length; const rest = text.slice(from, from + longest + 2);
    for (let n = Math.min(rest.length, longest); n > 0; n--) if (names.has(rest.slice(0, n)) && !/^\.?[\p{L}\p{N}_]/u.test(rest.slice(n))) { yield { from, name: rest.slice(0, n) }; break; }
  }
}
const longestOf = (names) => { let n = 0; for (const x of names.keys()) n = Math.max(n, x.length); return n; };
// from, to: { platform, home, files (Documents\Comedy Harness), data }. path(s): a string that is a path as a whole.
// text(s): paths inside a longer text, only those of the app's own two folders (what a card of a chat opens).
export function createPathMap(from = {}, to = {}) {
  const win = from.platform === 'win32'; const sep = to.platform === 'win32' ? '\\' : '/'; const cross = win !== (to.platform === 'win32');
  const trim = (p) => String(p || '').replace(/[\\/]+$/, '');
  const pairs = [['files', true], ['data', true], ['home', false]].map(([k, own]) => ({ from: trim(from[k]), to: trim(to[k]), own })).filter((p) => p.from.length > 2 && p.to).sort((a, b) => b.from.length - a.from.length);
  const active = pairs.some((p) => p.from !== p.to) || cross;
  const same = (a, b) => (win ? a.toLowerCase().replace(/\//g, '\\') === b.toLowerCase().replace(/\//g, '\\') : a === b);
  function whole(s) {
    if (!active || typeof s !== 'string' || s.length > 4000 || /[\r\n]/.test(s)) return s;
    for (const p of pairs) {
      if (s.length < p.from.length || !same(s.slice(0, p.from.length), p.from)) continue;
      const rest = s.slice(p.from.length); if (rest && !(win ? /^[\\/]/ : /^\//).test(rest)) continue;
      return p.to + (cross || win ? rest.replace(win ? /[\\/]+/g : /\/+/g, () => sep) : rest);
    }
    return s;
  }
  // As written in a text, in JSON inside it (backslashes doubled), and in an address (slashes).
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const styles = pairs.filter((p) => p.own).flatMap((p) => {
    const list = [[p.from, p.to, win ? /\\/g : null, sep]];
    if (win) list.push([p.from.replace(/\\/g, '\\\\'), p.to.replace(/\\/g, '\\\\'), /\\\\/g, sep === '\\' ? '\\\\' : '/'], [p.from.replace(/\\/g, '/'), p.to.replace(/\\/g, '/'), null, '/']);
    return list.map(([a, b, slash, put]) => ({ a, b, slash, put, find: new RegExp(`${esc(a)}(?![\\w-])([^"'\`<>|*?\\r\\n:]*)`, win ? 'gi' : 'g') }));
  });
  // To Windows: the slashes of the path, not those of the sentence behind it ("… .docx (12 KB) and/or …")
  const toWin = (rest) => { const p = /^.*?\.\p{L}[\p{L}\p{N}]{0,9}(?![\p{L}\p{N}_/]|\.[\p{L}\p{N}])/u.exec(rest)?.[0] ?? /^\S*/.exec(rest)[0]; return p.replace(/\/+/g, '\\') + rest.slice(p.length); };
  function text(s) {
    if (!active || typeof s !== 'string') return s;
    if (cross && !win && /^\s*[{[]/.test(s) && styles.some((st) => s.includes(st.a))) { // (JSON inside a text, like what a tool was given: a single backslash in it would break it)
      try { return JSON.stringify(deep(JSON.parse(s), one), null, /^\s*[{[]\r?\n([ \t]+)/.exec(s)?.[1]); } catch { /* it only begins like JSON */ }
    }
    let out = s; const low = win && s.length < 2e6 ? s.toLowerCase() : null;
    for (const st of styles) {
      if (!(low ? low.includes(st.a.toLowerCase()) : s.includes(st.a))) continue;
      out = out.replace(st.find, (_m, rest) => st.b + (!cross ? rest : st.slash ? rest.replace(st.slash, () => st.put) : win ? rest : toWin(rest)));
    }
    return out;
  }
  const one = (s) => { const w = whole(s); return w === s ? text(s) : w; };
  return { active, path: whole, text, deep: (v, fn = one) => (active ? deep(v, fn) : v), paths: (v) => (active ? deep(v, whole) : v) };
}

// Files that had to get another name (there was one like it here): what shows them goes to the new name. moved: name -> new name,
// below the folder root. A path is written as it is, doubled in JSON inside a text, or with slashes.
export function createRenamer(root, moved) {
  if (!moved.size) return (v) => v;
  const styles = new Map(); for (const how of [(p) => p, (p) => p.replace(/\\/g, '\\\\'), (p) => p.replace(/\\/g, '/')]) { const names = new Map([...moved].map(([a, b]) => [how(a), how(b)])); styles.set(how(root + path.sep), { names, longest: longestOf(names) }); }
  const one = (s) => {
    for (const [folder, { names, longest }] of styles) { let out = ''; let at = 0; for (const { from, name } of namesIn(s, folder, names, longest)) { out += s.slice(at, from) + names.get(name); at = from + name.length; } if (at) s = out + s.slice(at); }
    return s;
  };
  return (v) => deep(v, one);
}

// A name in the ZIP as a path below a folder, or '' when it would lead out of it. What this system can't write is changed.
export function safeRel(rel, platform = process.platform) {
  const parts = String(rel || '').split('/'); if (!rel || rel.length > 2000 || /^[a-z]:/i.test(rel) || /\0/.test(rel)) return '';
  const out = [];
  for (const raw of parts) {
    if (!raw || raw === '.' || raw === '..' || raw.includes('\\')) return '';
    let s = raw;
    if (platform === 'win32') {
      s = s.replace(/[<>:"|?*\u0001-\u001f]/g, '_').replace(/[. ]+$/, (x) => '_'.repeat(x.length));
      if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = `_${s}`;
    }
    out.push(s);
  }
  return out.join(platform === 'win32' ? '\\' : '/');
}

// Every file below a folder: [{ rel ('a/b.txt'), full, size }]. Links are not followed (they lead somewhere else, or round
// in a circle). skip(rel, name, isDir): left out, with all that is in it.
export async function walk(root, skip = () => false) {
  const out = []; const queue = [''];
  while (queue.length) {
    const rel = queue.shift(); let list; try { list = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    const got = await Promise.all(list.map(async (e) => {
      const r = rel ? `${rel}/${e.name}` : e.name; const full = path.join(root, r); let dir = e.isDirectory();
      let st = null; if (!dir) { try { st = await fsp.lstat(full); } catch { return null; } dir = st.isDirectory(); if (!dir && !st.isFile()) return null; } // (a file OneDrive keeps online looks like a link in the list, but isn't one)
      if (JUNK.test(e.name) || skip(r, e.name, dir)) return null;
      return dir ? { dir: r } : { rel: r, full, size: st.size };
    }));
    for (const g of got) if (g?.dir) queue.push(g.dir); else if (g) out.push(g);
  }
  return out;
}
const sum = (list) => list.reduce((n, f) => n + (f.size ?? Buffer.byteLength(f.data || '')), 0);
const readJson = async (file) => { try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return null; } };

// ---------------------------------------------------------------- keys, locked with a password
const COST = { N: 32768, r: 8, p: 1 };
export async function lockKeys(keys, password, cost = COST) {
  const salt = crypto.randomBytes(16); const iv = crypto.randomBytes(12);
  const key = await scrypt(password.normalize('NFC'), salt, 32, { ...cost, maxmem: 256 * cost.N * cost.r });
  const c = crypto.createCipheriv('aes-256-gcm', key, iv); const data = Buffer.concat([c.update(JSON.stringify(keys), 'utf8'), c.final()]);
  return JSON.stringify({ format: 'comedy-harness-keys', version: 1, cipher: 'aes-256-gcm', kdf: 'scrypt', ...cost, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') });
}
export async function unlockKeys(text, password) {
  const j = JSON.parse(text); const { N, r, p } = j;
  if (j.format !== 'comedy-harness-keys' || j.version !== 1 || ![N, r, p].every(Number.isInteger) || N < 16384 || N > 262144 || r !== 8 || p < 1 || p > 4) throw fail('keys', 'The keys in this file can’t be read here.');
  const key = await scrypt(String(password || '').normalize('NFC'), Buffer.from(j.salt, 'base64'), 32, { N, r, p, maxmem: 256 * N * r });
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(j.iv, 'base64'), { authTagLength: 16 }); d.setAuthTag(Buffer.from(j.tag, 'base64'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(j.data, 'base64')), d.final()]).toString('utf8'));
  } catch { throw fail('password', 'That isn’t the password this file was made with.'); }
}
// The settings without a single key in them, and the keys by themselves. (Sign-ins go with the keys as a whole: what is
// left of one without its token is no use.)
export function splitSettings(settings) {
  const s = JSON.parse(JSON.stringify(settings)); const keys = { slots: {}, signIns: {} };
  if (s.pcLink) delete s.ollamaUrl; delete s.pcLink; // (a phone's link to a PC is that phone's own, and so is the address it gives Ollama)
  for (const k of ['providerOAuth', 'oauthTokens']) { if (Object.keys(s[k] || {}).length) keys.signIns[k] = s[k]; delete s[k]; }
  if (s.customizations) { if (Object.keys(s.customizations.mcpOauth || {}).length) keys.signIns.mcpOauth = s.customizations.mcpOauth; delete s.customizations.mcpOauth; }
  for (const [o, k, p] of secretSlots(s)) { keys.slots[p] = o[k]; o[k] = ''; }
  for (const r of s.webhooks?.rules || []) if (r?.id && r.secret) { keys.slots[`webhook/${r.id}`] = r.secret; r.secret = ''; }
  delete s.apiKeys; delete s.searchKeys;
  const count = Object.keys(keys.slots).length + Object.values(keys.signIns).reduce((n, x) => n + Object.keys(x).length, 0);
  return { settings: s, keys, count };
}

// ---------------------------------------------------------------- the settings of the file on this PC
// These are about the PC they were made on, are merged one by one below, or come in another way (keys, memory).
const NOT_TAKEN = new Set(['apiKeys', 'searchKeys', 'providerOAuth', 'oauthTokens', 'savedInfo', 'memories', 'newDefaultsOn', 'projectsSeeded', 'memoryKinds',
  'userBrowser', 'osSandbox', 'reaPath', 'phoneApprovals', 'phoneModels', 'pcLink', 'phonePort', 'persistentTerminals', 'ideAutoConnect', 'otlpEndpoint',
  'seenSkills', 'skills', 'automations', 'projects', 'environments', 'defaultEnvironmentId', 'projectScripts', 'providerUrls', 'extraModels', 'modelPricing', 'pinnedModels', 'recentModels', 'lastModel',
  'localEngines', 'forges', 'webhooks', 'desktop', 'obsidianVault', 'defaultWorkspace', 'customizations']);
// Only in settings.json, for who writes them there (docs/en/agents.md), so there is no default that says what they are.
const BY_HAND = { workspaceSnapshots: 'boolean', claudeMdExcludes: 'list', rulesExcludes: 'list' };
const list = (v) => (Array.isArray(v) ? v : []); const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const joined = (mine, theirs, key) => { const have = new Set(list(mine).map(key)); return [...list(mine), ...list(theirs).filter((x) => x && typeof x === 'object' && key(x) && !have.has(key(x)) && have.add(key(x)))]; };
const kind = (v) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v);
export function mergeSettings(mine, theirs, { defaults, map = createPathMap(), exists = fs.existsSync } = {}) {
  const t = map.paths(obj(theirs)); const next = { ...mine };
  for (const [k, d] of Object.entries(defaults)) if (!NOT_TAKEN.has(k) && k in t && (d === null ? ['null', 'object'].includes(kind(t[k])) : kind(d) === kind(t[k]))) next[k] = t[k];
  for (const [k, what] of Object.entries(BY_HAND)) if (!(k in mine) && kind(t[k]) === what) next[k] = t[k];
  if (mine.pcLink) next.ollamaUrl = mine.ollamaUrl; // (this phone goes on with its own PC)
  const place = (p) => projectKey(String(p || '').replace(/[\\/]+$/, ''));
  next.skills = joined(mine.skills, t.skills, (x) => x.name); next.seenSkills = [...new Set([...list(mine.seenSkills), ...list(t.seenSkills)].map(String))];
  next.automations = joined(mine.automations, t.automations, (x) => x.id);
  next.projects = joined(mine.projects, t.projects, (x) => place(x.path));
  next.environments = joined(mine.environments, t.environments, (x) => x.id);
  if (!mine.defaultEnvironmentId && next.environments.some((e) => e.id === t.defaultEnvironmentId)) next.defaultEnvironmentId = t.defaultEnvironmentId;
  next.projectScripts = { ...Object.fromEntries(Object.entries(obj(t.projectScripts)).map(([k, v]) => [place(map.path(k)), v])), ...obj(mine.projectScripts) };
  next.forges = joined(mine.forges, t.forges, (x) => x.host);
  next.pinnedModels = joined(mine.pinnedModels, t.pinnedModels, (x) => `${x.provider}:${x.name}`);
  if (!list(mine.recentModels).length) next.recentModels = list(t.recentModels); if (!mine.lastModel && t.lastModel) next.lastModel = t.lastModel;
  next.extraModels = { ...obj(t.extraModels), ...obj(mine.extraModels) }; next.modelPricing = { ...obj(t.modelPricing), ...obj(mine.modelPricing) };
  // Where a provider is reached: never for one whose key is here already, or that key would be sent to the file's address.
  next.providerUrls = { ...obj(mine.providerUrls) };
  for (const [id, u] of Object.entries(obj(t.providerUrls))) if (typeof u === 'string' && !next.providerUrls[id] && !mine.apiKeys?.[id] && !mine.oauthTokens?.[id]) next.providerUrls[id] = u;
  next.localEngines = joined(mine.localEngines, list(t.localEngines).map((e) => ({ ...e, ...(e?.start ? { autoStart: false } : {}) })), (x) => x.url); // (starts a program: you turn that on again yourself)
  next.webhooks = { ...obj(mine.webhooks), rules: joined(mine.webhooks?.rules, t.webhooks?.rules, (x) => x.id) };
  next.desktop = { ...obj(mine.desktop) }; for (const k of ['tray', 'closeToTray', 'hotkey', 'links']) if (t.desktop && k in t.desktop) next.desktop[k] = t.desktop[k];
  for (const k of ['obsidianVault', 'defaultWorkspace']) if (!mine[k] && typeof t[k] === 'string' && t[k] && exists(t[k])) next[k] = t[k];
  const a = obj(mine.customizations); const b = obj(t.customizations); const both = (k) => [...new Set([...list(a[k]), ...list(b[k])])];
  next.customizations = { ...a, disabledSkills: both('disabledSkills'), disabledExtensions: both('disabledExtensions'), disabledSidecars: both('disabledSidecars'), customRules: joined(a.customRules, b.customRules, (x) => x.id || x.name), mcpServers: joined(a.mcpServers, b.mcpServers, (x) => x.name), rtk: b.rtk || a.rtk };
  return next;
}
// Keys that are missing here. -> { added, kept }
export function mergeKeys(settings, keys) {
  let added = 0; let kept = 0;
  for (const [p, v] of Object.entries(obj(keys?.slots))) {
    if (typeof v !== 'string' || !v || /(^|\/)(__proto__|constructor|prototype)(\/|$)/.test(p)) continue;
    const rule = p.startsWith('webhook/') ? list(settings.webhooks?.rules).find((r) => r.id === p.slice(8)) : null;
    const [o, k] = p.startsWith('webhook/') ? [rule, 'secret'] : slotFor(settings, p);
    if (!o) continue; if (o[k]) { kept++; continue; } o[k] = v; added++;
  }
  for (const [name, all] of Object.entries(obj(keys?.signIns))) {
    const into = name === 'mcpOauth' ? ((settings.customizations ||= {}).mcpOauth ||= {}) : ['providerOAuth', 'oauthTokens'].includes(name) ? (settings[name] ||= {}) : null; if (!into) continue;
    for (const [id, v] of Object.entries(obj(all))) { if (id === '__proto__') continue; if (into[id]) kept++; else { into[id] = v; added++; } }
  }
  return { added, kept };
}

// ---------------------------------------------------------------- the whole thing
export function createEverything({
  dataDir, version, home = os.homedir(), filesRoot, shared = () => true, // (false: a second copy on a data folder of its own, which leaves the user's own folders alone)
  getSettings, defaults, replaceSettings, saveSettings, chats, memory, project, learner = null, plugins, pluginsChanged = () => {}, ownTools = null, registerMedia = () => {}, mediaKnown = () => [], foldersReady = async () => {},
  settingsFile = path.join(dataDir, 'settings.json'), now = Date.now, freeSpace = async (dir) => { try { const s = await fsp.statfs(dir); return s.bavail * s.bsize; } catch { return Infinity; } },
}) {
  const at = (...p) => path.join(dataDir, ...p); const incoming = at('import'); const outgoing = at('export');
  const here = () => ({ platform: process.env.COMEDY_PHONE === '1' ? 'android' : process.platform, home, files: filesRoot(), data: dataDir });
  const jobs = new Map(); const files = new Map(); // what runs or ran, and the files brought in to import
  const newId = () => crypto.randomBytes(16).toString('hex');
  const rootFile = (rel) => !rel.includes('/');

  // What each part is made of: [{ name (in the ZIP), full, size } or { name, data }]
  const under = async (prefix, dir, skip) => (await walk(dir, skip)).map((f) => ({ name: prefix + f.rel, full: f.full, size: f.size }));
  const single = async (name, full) => { try { const st = await fsp.stat(full); return st.isFile() ? [{ name, full, size: st.size }] : []; } catch { return []; } };
  const collect = {
    async settings() {
      const { settings } = splitSettings(getSettings()); delete settings.savedInfo; delete settings.memories; // (they are the memory's)
      return [{ name: 'settings/settings.json', data: JSON.stringify(settings, null, 2) }, ...await single('settings/plugins.json', at('plugins.json')), ...await under('settings/plugins/', at('plugins')), ...await under('settings/code/', at('codemode'), (rel) => /^[^/]+\/workspace\/output-[^/]+\.txt$/.test(rel)), ...await under('settings/tools/', at('own-tools'), (rel) => !/^[a-z0-9_]{2,48}\.json$/.test(rel)), ...(shared() ? await under('own/', path.join(home, '.comedy')) : [])];
    },
    async memory() {
      return [{ name: 'memory/memory.json', data: JSON.stringify(memory.exportFile(), null, 2) }, ...await single('memory/learned.json', at('memory', 'learned.json')), ...await single('memory/history.jsonl', at('memory', 'history.jsonl')), ...await under('memory/projects/', at('project-memory'))];
    },
    async chats() {
      const parts = await Promise.all([['sessions'], ['deleted-chats'], ['drafts'], ['tasks'], ['screenshots'], ['sounds']].map(([n]) => under(`chats/${n}/`, at(n))));
      // On a phone, photos have files of their own (lib/chatphotos.js). The chat goes along with them in it, as every version knows it.
      for (const f of parts[0]) { const id = /([^/]+)\.json$/.exec(f.name)?.[1]; const more = id ? await chats.photosSize?.(id) : 0; if (more) { f.size += more; delete f.full; f.make = async () => { const s = await chats.readSession(id); if (!s) throw fail('unread', 'The chat is gone'); return JSON.stringify(s); }; } }
      return [...parts.flat(), ...await single('chats/media-files.json', at('media-files.json'))];
    },
    async files() {
      if (!shared()) return [];
      const ours = new Set([AGENTS_MD, ...OLD_AGENTS_MD].map((t) => t.replace(/\r\n?/g, '\n').trim()));
      const got = await under('files/', filesRoot(), (rel, name, dir) => !dir && OWN_NAME.test(name));
      const guide = got.find((f) => f.name === 'files/AGENTS.md'); // (the app writes it by itself: only one you changed goes along)
      if (guide) { try { if (ours.has((await fsp.readFile(guide.full, 'utf8')).replace(/\r\n?/g, '\n').trim())) got.splice(got.indexOf(guide), 1); } catch { /* it goes along */ } }
      return got;
    },
  };
  const vaultFiles = async (vault, picks) => under('vault/', vault, (rel, name, dir) => name.toLowerCase() === '.trash' || (rootFile(rel) && name === '.git') || (dir ? pickState(picks, rel) === 'off' : !pickedAt(picks, rel))); // (a folder with nothing picked in it isn't even opened)

  // What the window says before anything is saved.
  async function overview() {
    const [settings, mem, talks, docs] = await Promise.all(PARTS.map((p) => collect[p]()));
    const chatCount = talks.filter((f) => f.name.startsWith('chats/sessions/') && f.name.endsWith('.json')).length;
    const s = getSettings();
    return {
      settings: { bytes: sum(settings) }, memory: { bytes: sum(mem), count: list(s.savedInfo).length + list(s.memories).length + mem.filter((f) => /^memory\/projects\/.+\/(?!MEMORY\.md$)[^/]+\.md$/.test(f.name)).length },
      chats: { bytes: sum(talks), count: chatCount }, files: { bytes: sum(docs), count: docs.length, path: shared() ? filesRoot() : '' }, keys: { count: splitSettings(s).count }, vault: s.obsidianVault || '',
    };
  }
  // One folder of a vault: its folders first, then its files. hint: 'private' (named so that no AI reads it) or 'config'
  // (Obsidian's own settings), which start unticked.
  async function vaultFolder(vault, rel = '', isPrivate = () => false) {
    const sub = rel ? safeRel(rel) : ''; if (rel && !sub) throw fail('path', 'That folder isn’t in the vault.');
    let entries; try { entries = await fsp.readdir(path.join(vault, sub), { withFileTypes: true }); } catch { throw fail('path', 'That folder can’t be opened.'); }
    const out = [];
    for (const e of entries) {
      if (JUNK.test(e.name) || ['.trash', '.git'].includes(e.name.toLowerCase())) continue;
      let dir = e.isDirectory(); if (!dir && !e.isFile()) { try { const st = await fsp.lstat(path.join(vault, sub, e.name)); if (st.isSymbolicLink()) continue; dir = st.isDirectory(); } catch { continue; } }
      out.push({ rel: rel ? `${rel}/${e.name}` : e.name, name: e.name, dir, ...(dir && isPrivate(e.name) ? { hint: 'private' } : dir && e.name === '.obsidian' ? { hint: 'config' } : {}) });
    }
    return out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  // The notes and folders whose name (or folder) has these words in it, for the window's filter: 300 at most.
  async function vaultFind(vault, words) {
    const want = String(words || '').toLowerCase().normalize('NFC').split(/\s+/).filter(Boolean).slice(0, 8); const out = []; if (!want.length) return out;
    await walk(vault, (rel, name, dir) => {
      if (['.trash', '.git'].includes(name.toLowerCase())) return true; const n = rel.toLowerCase().normalize('NFC'); const own = name.toLowerCase().normalize('NFC');
      if (out.length < 300 && want.every((w) => n.includes(w)) && want.some((w) => own.includes(w))) out.push({ rel, name, dir }); return false;
    });
    return out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.rel.localeCompare(b.rel, undefined, { numeric: true }));
  }
  // What is ticked at first: everything but Obsidian's own settings and the folders whose name says no AI may read them.
  async function vaultStart(vault, isPrivate = () => false) {
    const picks = { '': true }; await walk(vault, (rel, name, dir) => { if (!dir) return true; if (rel === '.obsidian' || isPrivate(name)) { picks[rel] = false; return true; } return ['.trash', '.git'].includes(name.toLowerCase()); });
    return picks;
  }
  async function vaultSize(vault, picks) { const f = await vaultFiles(vault, cleanPicks(picks)); return { count: f.length, bytes: sum(f) }; }

  // ---- a job: what the page asks about while it runs
  function job(kindOf, more) {
    for (const [id, j] of jobs) if (now() - j.at > 6 * HOUR) jobs.delete(id);
    const j = { id: newId(), kind: kindOf, state: 'waiting', done: 0, total: 0, at: now(), error: '', code: '', ...more }; jobs.set(j.id, j); return j;
  }
  const show = (j) => ({ id: j.id, kind: j.kind, state: j.state, done: j.done, total: j.total, error: j.error, code: j.code, step: j.step || '', ...(j.result ? { result: j.result } : {}), ...(j.skipped ? { skipped: j.skipped.slice(0, 50), skippedCount: j.skipped.length } : {}) });

  // ---- Export All
  // -> { job, url, name }. The file is written into the data folder first, and how far that is is what the page's bar
  // shows. Once the job is 'ready' the page opens the address like any download: a save window that opened while the bar
  // still ran looked as if the file were done already.
  async function prepare({ parts = PARTS, keys = false, password = '', vault = null, page = null } = {}) {
    const want = PARTS.filter((p) => list(parts).includes(p)); const items = (await Promise.all(want.map((p) => collect[p]()))).flat();
    const split = splitSettings(getSettings());
    if (keys) {
      if (String(password).length < 8) throw fail('short', 'The password needs at least 8 characters.');
      if (split.count) items.push({ name: KEYS_FILE, data: await lockKeys(split.keys, String(password)) });
    }
    let notes = null;
    if (vault?.path) { const f = await vaultFiles(vault.path, cleanPicks(vault.picks)); items.push(...f); notes = { name: path.basename(vault.path), files: f.length }; }
    if (page && want.includes('settings')) { const text = JSON.stringify(page); if (text.length < 200_000) items.push({ name: 'settings/page.json', data: text }); }
    if (!items.length) throw fail('nothing', 'Pick at least one thing to export.');
    const d = new Date(now()); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const j = job('export', { items, notes, parts: want, keys: keys ? split.count : 0, total: sum(items), token: newId(), name: `comedy-harness-everything-${day}.zip`, skipped: [] });
    j.built = build(j);
    return { job: j.id, url: `/export-all/${j.token}`, name: j.name, total: j.total };
  }
  const ended = (j, e) => { j.state = e.code === 'stopped' ? 'stopped' : 'failed'; j.error = e.message; j.code = e.code || ''; };
  async function build(j) {
    try {
      await fsp.mkdir(outgoing, { recursive: true, mode: 0o700 }); await tidy(outgoing);
      if (j.total + SPARE > await freeSpace(outgoing)) { j.state = 'ready'; return; } // (no room for a second copy here, maybe there is on the drive it is saved to: send writes it straight there)
      j.state = 'running'; j.file = path.join(outgoing, `${j.id}.zip`); const out = fs.createWriteStream(j.file, { mode: 0o600 }); j.stop = () => out.destroy();
      try { if (j.dropped) out.destroy(); await write(j, out); j.done = j.total; j.state = 'ready'; } catch (e) { ended(j, e); out.destroy(); if (!out.closed) await new Promise((r) => { out.once('close', r); }); await letGo(j); }
    } catch (e) { ended(j, e); }
  }
  const letGo = async (j) => { if (j.file) await fsp.rm(j.file, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); j.file = ''; j.items = null; };
  // GET /export-all/<token>: once, and only for the page that asked for it.
  async function send(token, res) {
    const j = [...jobs.values()].find((x) => x.token && x.token === token); if (!j) return false;
    j.token = ''; await j.built; if (j.state !== 'ready') return false;
    const head = { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${j.name}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    try {
      if (j.file) { const { size } = await fsp.stat(j.file); j.state = 'running'; res.writeHead(200, { ...head, 'content-length': size }); await pipeline(fs.createReadStream(j.file), res).catch((e) => { throw e.syscall === 'read' ? e : fail('stopped', 'It was stopped'); }); } else { j.state = 'running'; res.writeHead(200, head); await write(j, res); }
      j.done = j.total; j.state = 'done';
    } catch (e) { ended(j, e); res.destroy(); }
    await letGo(j); return true;
  }
  // The ZIP itself, into a file or straight into a download.
  async function write(j, out) {
    const z = createZipWriter(out, { onBytes: (n) => { j.done += n; } }); const counts = {};
    for (const it of j.items) {
      try { const r = await z.add(it.full ? { name: it.name, file: it.full } : { name: it.name, data: it.make ? await it.make() : it.data, mtime: now() }); const c = counts[it.name.split('/')[0]] ||= { files: 0, bytes: 0 }; c.files++; c.bytes += r.size; } catch (e) { if (e.code !== 'unread') throw e; j.skipped.push(it.name); }
    }
    const from = here();
    await z.add({ name: MANIFEST, data: JSON.stringify({ format: EVERYTHING_FORMAT, version: VERSION, app: `${process.env.COMEDY_PHONE === '1' ? 'Comedy Chat' : 'Comedy Harness'} ${version}`, exportedAt: new Date(now()).toISOString(), from, parts: j.parts, counts, keys: j.keys, ...(j.notes ? { vault: j.notes } : {}), ...(j.skipped.length ? { skipped: j.skipped.slice(0, 1000) } : {}) }, null, 2), mtime: now() });
    await z.end();
  }

  // ---- bringing a file in, piece by piece (it can be many GB, and a browser doesn't say where it is on the disk)
  // What is left over in one of the two folders: the app was closed, or nobody came for the file.
  async function tidy(dir) {
    for (const n of await fsp.readdir(dir).catch(() => [])) {
      const f = path.join(dir, n); if ([...files.values(), ...jobs.values()].some((x) => x.file === f && x.state !== 'ready')) continue;
      try { if (now() - (await fsp.stat(f)).mtimeMs > HOUR) await fsp.rm(f, { force: true }); } catch { /* in use */ }
    }
  }
  const mb = (n) => `${Math.max(1, Math.ceil(n / 1048576)).toLocaleString('en-US')} MB`;
  async function receive({ size = 0 } = {}) {
    await fsp.mkdir(incoming, { recursive: true }); await tidy(incoming);
    const free = await freeSpace(incoming); if (size > free) throw fail('space', `There isn’t enough space on this PC: it needs ${mb(size)}, and ${mb(free)} are free.`);
    const id = newId(); const file = path.join(incoming, `${id}.zip`); await fsp.writeFile(file, ''); files.set(id, { id, file, got: 0, size: Number(size) || 0, at: now() }); return { id };
  }
  const fileOf = (id) => { const f = files.get(String(id)); if (!f) throw fail('gone', 'That file isn’t here anymore. Pick it again.'); f.at = now(); return f; };
  async function piece(id, pos, stream) {
    const f = fileOf(id); if (Number(pos) !== f.got) throw fail('order', 'A piece of the file is missing. Pick it again.');
    const h = await fsp.open(f.file, 'r+'); let got = f.got;
    try { for await (const c of stream) { let off = 0; while (off < c.length) off += (await h.write(c, off, c.length - off, got + off)).bytesWritten; got += c.length; } } finally { await h.close(); }
    f.got = got; return { got };
  }
  // Forgets a file brought in, or stops an export and forgets that.
  async function drop(id) {
    const j = jobs.get(String(id)); if (j?.kind === 'export' && j.token) { j.token = ''; j.dropped = true; j.stop?.(); await j.built; j.state = 'stopped'; await letGo(j); return; }
    const f = files.get(String(id)); if (!f) return; files.delete(f.id); await fsp.rm(f.file, { force: true }).catch(() => {});
  }

  async function openFile(file) {
    let a; try { a = await openZip(file); } catch (e) { throw e instanceof ZipError ? fail(e.code, e.code === 'notzip' ? 'This isn’t a file from Export All.' : 'This file is damaged, so nothing was imported.') : e; }
    try {
      const m = a.entries.find((e) => e.name === MANIFEST); if (!m) throw fail('other', 'This isn’t a file from Export All.');
      let about; try { about = JSON.parse((await a.read(m, 16 * 1024 * 1024)).toString('utf8')); } catch { throw fail('damaged', 'This file is damaged, so nothing was imported.'); }
      if (about?.format !== EVERYTHING_FORMAT) throw fail('other', 'This isn’t a file from Export All.');
      if (!(about.version <= VERSION)) throw fail('newer', 'A newer Comedy Harness made this file. Update this one first.');
      return { a, about };
    } catch (e) { await a.close(); throw e; }
  }
  const inPart = (part) => (e) => !e.dir && e.name !== KEYS_FILE && FOLDERS[part].some((p) => e.name.startsWith(p));
  const jsonOf = async (a, name) => { const e = a.entries.find((x) => x.name === name); if (!e) return null; try { return JSON.parse((await a.read(e)).toString('utf8')); } catch { return null; } };
  // A phone has no folder to look into, so of a PC's files it takes the ones its chats show: their cards open, save and share them
  // there, too. A path is written in more than one way in a chat, so any slashes between two names count as one.
  async function shownInChats(a, about) {
    const flat = (s) => s.normalize('NFC').toLowerCase().replace(/\\[\\/]*|\/[\\/]+/g, '/'); const out = new Set(); const seen = new Set();
    const all = new Map(a.entries.filter(inPart('files')).map((e) => [flat(e.name.slice(6)), e.name])); const root = flat(`${obj(about.from).files || ''}/`); if (!all.size || root.length < 3) return out;
    const longest = longestOf(all); const names = { has: (n) => all.has(n) };
    for (const e of a.entries) {
      if (!/^chats\/(sessions|deleted-chats)\/[^/]+\.json$/.test(e.name)) continue;
      let text; try { text = flat((await a.read(e)).toString('utf8')); } catch { continue; } // (Import All says which one can't be read)
      for (const { name } of namesIn(text, root, names, longest)) if (!seen.has(name)) { seen.add(name); out.add(all.get(name)); }
    }
    return out;
  }
  async function entriesOf(f, a, about, part) {
    const l = a.entries.filter(inPart(part)); if (part !== 'files' || process.env.COMEDY_PHONE !== '1' || about.from?.platform === 'android') return l;
    f.shown ||= await shownInChats(a, about); return l.filter((e) => f.shown.has(e.name));
  }
  // What is in it, before anything is changed.
  async function inspect(id) {
    const f = fileOf(id); const { a, about } = await openFile(f.file);
    try {
      const parts = {}; for (const p of [...PARTS, 'vault']) { const l = await entriesOf(f, a, about, p); if (l.length) parts[p] = { count: p === 'chats' ? l.filter((e) => e.name.startsWith('chats/sessions/')).length : l.length, bytes: l.reduce((n, e) => n + e.size, 0) }; }
      const s = await jsonOf(a, 'settings/settings.json') || {}; const hooks = obj((await jsonOf(a, 'own/hooks.json'))?.hooks);
      const plugs = Object.keys(obj((await jsonOf(a, 'settings/plugins.json'))?.plugins)).length;
      if (parts.memory) { const m = await jsonOf(a, 'memory/memory.json') || {}; parts.memory.count = list(m.savedInfo).length + list(m.memories).length + a.entries.filter((e) => /^memory\/projects\/.+\/(?!MEMORY\.md$)[^/]+\.md$/.test(e.name)).length; }
      const saved = Date.parse(about.exportedAt);
      return {
        id: f.id, at: Number.isFinite(saved) ? saved : 0, app: String(about.app || '').slice(0, 60), platform: String(about.from?.platform || ''), parts,
        keys: a.entries.some((e) => e.name === KEYS_FILE) ? Number(about.keys) || 1 : 0, vault: parts.vault ? String(about.vault?.name || 'Obsidian').slice(0, 120) : '',
        // What it brings that runs programs on this PC
        runs: { mcp: list(s.customizations?.mcpServers).length, automations: list(s.automations).length, hooks: Object.values(hooks).reduce((n, h) => n + list(h).length, 0), plugins: plugs },
      };
    } finally { await a.close(); }
  }

  // ---- Import All
  async function start({ id, parts = PARTS, password = '', keys = false, vaultTo = '' } = {}) {
    if ([...jobs.values()].some((j) => j.kind === 'import' && j.state === 'running')) throw fail('busy', 'An import is running already.');
    const f = fileOf(id); const { a, about } = await openFile(f.file); let unlocked = null;
    try {
      if (keys) { const e = a.entries.find((x) => x.name === KEYS_FILE); if (e) unlocked = await unlockKeys((await a.read(e, 16 * 1024 * 1024)).toString('utf8'), password); } // (a wrong password stops it before anything is changed)
      const want = [...PARTS, 'vault'].filter((p) => list(parts).includes(p)); const chosen = {}; for (const p of want) chosen[p] = await entriesOf(f, a, about, p);
      if (want.includes('vault') && !path.isAbsolute(String(vaultTo))) throw fail('vault', 'Pick the folder the notes go to.');
      const total = Object.values(chosen).flat().reduce((n, e) => n + e.size, 0); const free = await freeSpace(dataDir);
      if (total > free) throw fail('space', `There isn’t enough space on this PC: it needs ${mb(total)}, and ${mb(free)} are free.`);
      if (!want.length && !unlocked) throw fail('nothing', 'Pick at least one thing to import.');
      const j = job('import', { state: 'running', total, result: { problems: [] } });
      take({ a, about, chosen, unlocked, vaultTo: String(vaultTo), j }).then(() => { j.state = 'done'; j.done = j.total; }, (e) => { j.state = 'failed'; j.error = e.message; }).finally(async () => { await a.close(); await drop(id); });
      return { job: j.id };
    } catch (e) { await a.close(); throw e; }
  }

  // Files below a folder. mode 'beside': another file of that name stays, and this one gets another name; 'skip': it stays.
  async function copyIn(a, entries, prefix, root, j, { mode = 'beside', onFile = () => {}, allow = () => true } = {}) {
    const r = { added: 0, same: 0, beside: 0 }; if (!entries.length) return r;
    await fsp.mkdir(root, { recursive: true }); const real = await fsp.realpath(root); const checked = new Set();
    const within = (p) => { const x = path.relative(real, p); return !x || (!x.startsWith('..') && !path.isAbsolute(x)); };
    const taken = new Set(); const free = (p) => !taken.has(p.toLowerCase()) && !fs.existsSync(p); // (two names that are one on this system, "A.txt" and "a.txt")
    const one = async (e) => {
      const rel = safeRel(e.name.slice(prefix.length));
      if (!rel || !allow(rel.replace(/\\/g, '/'))) { j.result.problems.push({ name: e.name, why: 'Its name can’t be used here' }); j.done += e.size; return; }
      try {
        let to = path.join(root, rel); const dir = path.dirname(to);
        if (!checked.has(dir)) { await fsp.mkdir(dir, { recursive: true }); if (!within(await fsp.realpath(dir))) throw new Error('It leads out of its folder'); checked.add(dir); }
        let status = 'added';
        for (let n = 1; !free(to); n++) {
          if (!taken.has(to.toLowerCase()) && await sameAs(e, to)) { status = 'same'; break; }
          if (mode === 'skip') { status = 'same'; break; }
          status = 'beside'; const { name, ext } = path.parse(rel); to = path.join(dir, `${name} (imported${n > 1 ? ` ${n}` : ''})${ext}`);
        }
        if (status === 'same') j.done += e.size; else { taken.add(to.toLowerCase()); await a.extract(e, to, { onBytes: (b) => { j.done += b; } }); }
        r[status]++; onFile(to, e.name.slice(prefix.length));
      } catch (x) { j.result.problems.push({ name: e.name, why: x.message }); }
    };
    let next = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (next < entries.length) await one(entries[next++]); })); // (many small files: a few at a time)
    return r;
  }

  async function take({ a, about, chosen, unlocked, vaultTo, j }) {
    const res = j.result; const map = createPathMap(obj(about.from), { ...here(), platform: process.platform }); // (a pretend phone writes the paths of the PC it runs on)
    const part = async (name, run) => { if (!chosen[name]) return; j.step = name; try { await run(chosen[name]); } catch (e) { res.problems.push({ name, why: e.message }); } };
    const below = (l, prefix) => l.filter((e) => e.name.startsWith(prefix));
    const text = async (e) => { const raw = (await a.read(e)).toString('utf8'); j.done += e.size; return raw; };

    const moved = new Map(); let fresh = (v) => v; // (files that are here under another name now, and what shows them)
    await part('files', async (l) => {
      if (!shared()) return; await foldersReady().catch(() => {}); // (a new install tidies its folder once: before the files come, or it moved them away from their chats)
      const root = filesRoot(); const note = (at, name) => { const was = name.split('/').join(path.sep); const is = path.relative(root, at); if (is !== was) moved.set(was, is); };
      try { res.files = await copyIn(a, l, 'files/', root, j, { onFile: note }); } finally { fresh = createRenamer(root, moved); }
    });
    await part('vault', async (l) => { res.vault = { ...await copyIn(a, l, 'vault/', vaultTo, j), path: vaultTo }; });
    await part('chats', async (l) => {
      const c = { added: 0, updated: 0, skipped: 0 }; const talk = below(l, 'chats/sessions/');
      const media = (file) => { try { registerMedia(file); } catch { /* the card just can't show it */ } };
      await copyIn(a, below(l, 'chats/sounds/'), 'chats/sounds/', at('sounds'), j, { mode: 'skip', allow: rootFile });
      await copyIn(a, below(l, 'chats/screenshots/'), 'chats/screenshots/', at('screenshots'), j, { mode: 'skip', onFile: media });
      await copyIn(a, below(l, 'chats/tasks/'), 'chats/tasks/', at('tasks'), j, { mode: 'skip' });
      for (const e of talk) {
        try { const s = JSON.parse(await text(e)); const r = await chats.importBundle([fresh(map.deep(s))], { applySettings: false, own: true }); for (const k of Object.keys(c)) c[k] += r[k]; if (r.invalid) throw new Error('It isn’t a chat'); } catch (x) { res.problems.push({ name: e.name, why: x.message }); }
      }
      const live = new Set((await chats.allSessions()).map((s) => s.id));
      for (const [folder, idOf] of [['deleted-chats', (x) => x?.chat?.id], ['drafts', (x) => x?.id]]) {
        for (const e of below(l, `chats/${folder}/`)) {
          const id = e.name.slice(`chats/${folder}/`.length, -5); const file = at(folder, `${id}.json`);
          try {
            const x = JSON.parse(await text(e)); if (!ID.test(id) || idOf(x) !== id || fs.existsSync(file) || (folder === 'deleted-chats' && live.has(id))) continue;
            await fsp.mkdir(at(folder), { recursive: true }); await fsp.writeFile(file, JSON.stringify(fresh(map.deep(x))), { flag: 'wx' });
          } catch (x) { res.problems.push({ name: e.name, why: x.message }); }
        }
      }
      // The pictures and sounds the AI made: the cards of the chats may show the ones that are here now.
      const known = new Set(mediaKnown());
      for (const f of list(await jsonOf(a, 'chats/media-files.json')).slice(-3000)) { const p = fresh(map.path(f)); if (typeof p === 'string' && !known.has(p) && [filesRoot(), at('screenshots')].some((r) => p.startsWith(r + path.sep)) && !p.includes('..') && fs.existsSync(p)) media(p); }
      res.chats = c;
    });
    await part('memory', async (l) => {
      const m = { added: 0, updated: 0, skipped: 0 }; const plus = (r) => { for (const k of Object.keys(m)) m[k] += Number(r?.[k]) || 0; };
      const j1 = await jsonOf(a, 'memory/memory.json'); if (j1) plus(await memory.mergeLists({ savedInfo: list(j1.savedInfo), memories: list(j1.memories) }));
      const folders = new Map(); for (const e of below(l, 'memory/projects/')) { const [key, name, more] = e.name.slice(16).split('/'); if (name && !more) (folders.get(key) || folders.set(key, []).get(key)).push({ e, name }); }
      for (const [key, notes] of folders) {
        const about1 = notes.find((n) => n.name === 'project.json'); if (!about1) continue;
        const root = map.path(String(JSON.parse(await text(about1.e)).root || '')); if (!root) { res.problems.push({ name: key, why: 'It doesn’t say which folder it is about' }); continue; }
        const items = []; for (const n of notes) if (n.name.endsWith('.md') && n.name !== 'MEMORY.md') items.push({ ...parseNote(await text(n.e), n.name), name: n.name.slice(0, -3) });
        plus(await project.importNotes({ key: memoryKey(root), root }, items));
      }
      const seen = await jsonOf(a, 'memory/learned.json'); if (seen?.chats) await learner?.readAlready(seen.chats); // (else every chat would be read again for things to remember)
      const old = below(l, 'memory/history.jsonl')[0]; if (old && !fs.existsSync(at('memory', 'history.jsonl'))) { await fsp.mkdir(at('memory'), { recursive: true }); await a.extract(old, at('memory', 'history.jsonl')); }
      res.memory = m;
    });
    await part('settings', async (l) => {
      if (shared()) res.own = await copyIn(a, below(l, 'own/'), 'own/', path.join(home, '.comedy'), j);
      const reg = await jsonOf(a, 'settings/plugins.json'); const mine = new Set(plugins.list().map((p) => p.name)); res.plugins = { added: 0, skipped: 0 };
      for (const [name, p] of Object.entries(obj(reg?.plugins))) {
        if (mine.has(name) || !/^[A-Za-z0-9._-]{1,80}$/.test(name) || /^\.+$/.test(name)) { res.plugins.skipped++; continue; }
        const tmp = path.join(incoming, `plugin-${newId()}`, name);
        try {
          const got = await copyIn(a, below(l, `settings/plugins/${name}/`), `settings/plugins/${name}/`, tmp, j); if (!got.added) throw new Error('Its files aren’t in the export');
          const r = await plugins.install(tmp, { source: map.path(String(p.source || '')), market: String(p.market || ''), sha256: String(p.sha256 || '') }); if (p.enabled === false) plugins.setEnabled(r.name, false); res.plugins.added++;
        } catch (x) { res.problems.push({ name: `settings/plugins/${name}`, why: x.message }); } finally { await fsp.rm(path.dirname(tmp), { recursive: true, force: true }).catch(() => {}); }
      }
      const markets = new Set(plugins.marketplaces().map((m) => m.name)); for (const m of list(reg?.marketplaces)) if (m?.name && m.source && !markets.has(m.name)) plugins.addMarket({ name: String(m.name), source: map.path(String(m.source)) });
      pluginsChanged();
      // What code mode kept for a project goes to that project's place here; what is here already stays.
      const homes = new Map(); for (const e of below(l, 'settings/code/')) { const key = e.name.split('/')[2]; (homes.get(key) || homes.set(key, []).get(key)).push(e); }
      for (const [key, own] of homes) {
        try {
          const about1 = own.find((e) => e.name === `settings/code/${key}/project.txt`); const root = about1 ? map.path((await text(about1)).trim()) : ''; if (!root && key !== 'no-project') throw new Error('It doesn’t say which folder it is about');
          await copyIn(a, own.filter((e) => e !== about1), `settings/code/${key}/`, codeHome(dataDir, root), j, { mode: 'skip', allow: (rel) => /^(skills|workspace)\//.test(rel) });
        } catch (x) { res.problems.push({ name: `settings/code/${key}`, why: x.message }); }
      }
      // The tools the AIs made. Each of them asks at every call, so nothing it brings runs by itself.
      if (ownTools) for (const e of below(l, 'settings/tools/')) {
        const name = /^settings\/tools\/([a-z0-9_]{2,48})\.json$/.exec(e.name)?.[1]; if (!name || e.size > 4e6) { res.problems.push({ name: e.name, why: 'Its name can’t be used here' }); j.done += e.size; continue; }
        try { const how = await ownTools.take(name, map.deep(JSON.parse(await text(e)))); (res.tools ||= { added: 0, updated: 0, skipped: 0 })[how === 'added' ? 'added' : how === 'same' ? 'skipped' : 'updated']++; } catch (x) { res.problems.push({ name: e.name, why: x instanceof SyntaxError ? 'It can’t be read' : x.message }); } j.done += e.size;
      }
      const theirs = await jsonOf(a, 'settings/settings.json');
      if (theirs) {
        await fsp.copyFile(settingsFile, at('settings-before-import.json')).catch(() => {}); // (nothing saved yet: nothing to keep)
        await replaceSettings(mergeSettings(getSettings(), theirs, { defaults, map })); res.settings = true;
      }
      res.page = await jsonOf(a, 'settings/page.json');
    });
    if (unlocked) { j.step = 'keys'; res.keys = mergeKeys(getSettings(), unlocked); await saveSettings(); }
    if (res.vault && !getSettings().obsidianVault && (res.vault.added || res.vault.same || res.vault.beside)) { getSettings().obsidianVault = vaultTo; await saveSettings(); res.vault.connected = true; }
    if (res.problems.length > 200) { res.moreProblems = res.problems.length - 200; res.problems.length = 200; }
  }

  return {
    overview, vaultFind, vaultFolder, vaultStart, vaultSize, prepare, send, receive, piece, inspect, start, drop,
    tidy: async () => { await tidy(incoming); await tidy(outgoing); },
    status: (id) => { const j = jobs.get(String(id)); return j ? show(j) : null; },
    newVaultFolder: (name) => path.join(home, 'Documents', safeRel(String(name || 'Obsidian').replace(/[\\/]/g, ' ')) || 'Obsidian'),
  };
}
