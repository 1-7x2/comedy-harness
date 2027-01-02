// Code mode, the parts that live in the app (lib/coderun.js runs the code, lib/coderun-host.mjs is the locked-down
// process). The design follows Anthropic's "Code execution with MCP" (Nov 2025) and Pi's codemode (MIT):
//   - tools as a code API: every tool the code may call sits in a read-only tree, servers/<server>/<tool>.js, with
//     its description and arguments; `servers.<server>.<tool>(input)` calls it, `tools.<name>(input)` too;
//   - progressive disclosure: the model lists servers, searches tools (searchTools with a detail level: names,
//     descriptions or full schemas) and reads only the definitions it needs, instead of loading them all up front;
//   - results stay in the code: MCP and REA answers come back parsed (JSON) so the code filters them, and only what
//     it logs or returns reaches the model (long output keeps its start and end, the rest is saved in workspace/);
//   - privacy: with "hide personal data" on, emails, phone numbers, card numbers, IBANs and SSNs in what goes back to
//     the model become [EMAIL_1]-style tokens, and a token in a later tool call is turned back into the real value,
//     so the data moves between tools without the model seeing it;
//   - state and skills: workspace/ keeps files between runs (and store()/load() small values), skills/<name>/ keeps
//     reusable functions with a SKILL.md, loaded with importSkill(name).
// The workspace and saved skills live in Comedy Harness's data folder, one set per project, so code never writes
// into the user's files except through the tools (and their approval rules).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CORE, PICTURE_FILES } from '../public/coretools.js';
import { EXTRA_TOOL_DEFS } from '../public/extra-tools.js';
import { studioToolDefs } from '../public/studio.js';
import { FIND_IMAGES_PARAMS } from '../public/webpics.js';

// The app's own tools that code can call, each with a line about it. How it is called comes from the tool's own
// definition (public/coretools.js and the others), so code is never told a setting that isn't there.
const ABOUT = {
  list_dir: 'List a folder (depth 1-4 for a tree). Returns text.',
  read_file: 'A file\'s whole text as it is, without line numbers (PDF, Word, PowerPoint, Excel as text). Returns text.',
  search_files: 'Regex search inside files: "path:line: text" lines. output "files" for names only, "count" for hits per file.',
  find_files: 'Files by name or pattern (*.test.js, src/**/*.ts), newest first, with size and date.',
  write_file: 'Create a new file (folders made as needed).',
  edit_file: 'Surgical edit of an existing file.',
  multi_edit: 'Several edits to one file, all or none.',
  apply_patch: 'Change several files with one patch.',
  notebook_edit: 'Replace, insert or delete one Jupyter cell.',
  run_command: 'Run a command in the working folder; returns its output.',
  read_tasks: 'What ran before in this chat (or another one), and what one of them printed. Returns text.',
  lsp: 'Ask a language server: diagnostics, definition, references, hover, symbols, rename_preview.',
  find_guide: 'Load a guide (skill) by name or by words.',
  find_images: 'Find web pictures that fit a description. Returns their names (web:…) to put in your reply as ![caption](web:…).',
  web_search: 'Search the web (type "images" for pictures). Returns titles, links and snippets.',
  web_fetch: 'A web page as readable text with numbered links.',
  look_at_image: 'Built-in vision: a measured text report of an image file.',
  pick_color: 'Colour picker: exact HEX and RGB at points (cleaned of compression noise), a text\'s colours, or a picture\'s colour roles.',
  read_image_text: 'Text in an image (OCR).',
  detect_palette: 'The colours of an image.',
  calculate: 'Exact math.',
  search_chats: 'Earlier Comedy Harness chats that mention the words (chat ids and message numbers); several wordings at once, period words become a date filter.',
  read_chat: 'Read an earlier chat around a message number (from search_chats).',
  memory_list: 'The long-term memories this chat sees.',
  memory_read: 'One memory.',
  github_prs: 'GitHub pull requests (reads run freely; writes need the user\'s OK).',
  github_issues: 'GitHub issues.',
  github_checks: 'GitHub CI checks and Actions runs.',
  github_repos: 'List or search GitHub repositories.',
  read_database: 'Look into an SQLite file: its tables, or the answer to one SELECT.',
};
const DEFS = { ...studioToolDefs({}), ...Object.fromEntries(EXTRA_TOOL_DEFS.map((t) => [t.name, t])), ...CORE, ...PICTURE_FILES, find_images: { parameters: FIND_IMAGES_PARAMS } };
const signatureOf = (n) => { const p = DEFS[n]?.parameters || {}; const must = new Set(p.required || []); const list = Object.entries(p.properties || {}).map(([k, v]) => `${k}${must.has(k) ? '' : '?'}${v.enum ? `: ${v.enum.map((x) => `'${x}'`).join(' | ')}` : v.type === 'array' && v.items?.properties ? `: [{ ${Object.keys(v.items.properties).join(', ')} }]` : v.type && v.type !== 'string' ? `: ${[].concat(v.type).join(' | ')}` : ''}`); return list.length ? `({ ${list.join(', ')} })` : '({})'; };
export const BUILTIN_SIGS = Object.fromEntries(Object.entries(ABOUT).map(([n, about]) => [n, [signatureOf(n), about]]));
// What code gave a tool, by name: one object, or the values in the order of its signature (the last may be an object with more). -> the arguments; an error says how the call is written
export function namedArgs(name, given) {
  const args = given && typeof given === 'object' ? given : {}; const p = DEFS[name]?.parameters; const how = `tools.${name}${BUILTIN_SIGS[name]?.[0] || '({ name: value })'}`;
  let out = args; if (Array.isArray(args.$list)) {
    const list = [...args.$list]; const keys = Object.keys(p?.properties || {}); if (!keys.length) throw new Error(`${name} takes one object with names: ${how}`);
    const last = list.at(-1); const more = list.length > 1 && last && typeof last === 'object' && !Array.isArray(last) && Object.keys(last).every((k) => keys.includes(k)) ? list.pop() : {}; if (list.length > keys.length) throw new Error(`${name} got too much. Write it like this: ${how}`);
    out = { ...Object.fromEntries(list.map((v, i) => [keys[i], v]).filter(([, v]) => v !== undefined)), ...more };
  }
  // (nothing at all: write_file({}) "made" the folder that was there, and said so. Other names for a field, like web_search({ query }), are the tool's own business)
  const must = p?.required || []; if (must.length && BUILTIN_SIGS[name] && !Object.values(out).some((v) => v !== undefined && v !== null)) throw new Error(`${name} needs ${must.map((k) => `"${k}"`).join(' and ')}: ${how}`); return out;
}
export const BUILTIN_CODE_TOOLS = new Set(Object.keys(BUILTIN_SIGS));

// ---- the catalog: servers and their tools
// builtins: names of the app's tools that exist here; rea: [{ name, description, inputSchema }]; mcp: the servers from
// lib/mcpservers.js mcpTools() ({ name, slug?, toolDefs: [{ name: exposed, tool, description, inputSchema }] }).
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'server';
export function buildCatalog({ builtins = [], rea = null, mcp = [] } = {}) {
  const servers = [];
  const byExposed = new Map();
  const add = (server, list) => {
    if (!list.length) return;
    servers.push({ ...server, tools: list });
    for (const t of list) byExposed.set(t.exposed, { server: server.name, ...t });
  };
  add({ name: 'builtin', kind: 'builtin', description: "Comedy Harness's own tools (files, commands, web, images, GitHub)" },
    builtins.filter((n) => BUILTIN_SIGS[n]).map((n) => ({ name: n, exposed: n, description: BUILTIN_SIGS[n][1], signature: BUILTIN_SIGS[n][0] })));
  if (rea?.tools?.length) add({ name: 'rea', kind: 'rea', description: 'Reverse Engineer Anything: binaries, apps, packages, pages' },
    rea.tools.map((t) => ({ name: t.name, exposed: `rea_${t.name}`, description: oneLine(t.description), inputSchema: t.inputSchema || t.parameters || null, risky: !!t.risky })));
  for (const s of mcp) {
    const defs = s.toolDefs || [];
    if (!defs.length) continue;
    const name = slugOf(s.slug || s.name);
    add({ name, kind: 'mcp', label: s.name, description: oneLine(s.instructions || `MCP server "${s.name}"`) },
      defs.map((t) => ({ name: t.tool || t.name.replace(new RegExp(`^mcp_${name}_`), ''), exposed: t.name, description: oneLine(t.description), inputSchema: t.inputSchema || null, readOnly: !!t.readOnly })));
  }
  return { servers, byExposed, at: Date.now() };
}
const oneLine = (s, n = 200) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export function serverSummary(cat) {
  return cat.servers.map((s) => ({ name: s.name, kind: s.kind, tools: s.tools.length, description: s.description }));
}
// servers.<server>.<tool>: the exposed name ("mcp_github_create_issue", "rea_binary_overview", "read_file").
export function resolveServerTool(cat, server, tool) {
  const s = cat.servers.find((x) => x.name === String(server) || x.label === String(server) || x.name === slugOf(server));
  if (!s) throw new Error(`There is no server "${server}". Servers: ${cat.servers.map((x) => x.name).join(', ') || 'none'} (listServers()).`);
  const t = s.tools.find((x) => x.name === String(tool) || x.exposed === String(tool));
  if (!t) throw new Error(`"${server}" has no tool "${tool}". Find one with searchTools("${tool}") or fs.ls("servers/${s.name}").`);
  return t.exposed;
}

// searchTools(query, detail): detail "name" (names only), "description" (the default) or "full" (with the schema).
export function searchCatalog(cat, query, { detail = 'description', limit = 20 } = {}) {
  const words = String(query || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const scored = [];
  for (const s of cat.servers) for (const t of s.tools) {
    const hay = `${s.name} ${t.name} ${t.description}`.toLowerCase();
    let score = words.length ? 0 : 1;
    for (const w of words) { if (t.name.toLowerCase().includes(w)) score += 3; else if (hay.includes(w)) score += 1; }
    if (score > 0) scored.push({ score, s, t });
  }
  scored.sort((a, b) => b.score - a.score || a.t.name.localeCompare(b.t.name));
  return scored.slice(0, Math.max(1, Math.min(100, Number(limit) || 20))).map(({ s, t }) => {
    const base = { name: t.exposed, server: s.name, tool: t.name };
    if (detail === 'name') return base;
    const d = { ...base, description: t.description, ...(t.signature ? { signature: t.signature } : {}) };
    return detail === 'full' ? { ...d, inputSchema: t.inputSchema || null } : d;
  });
}
export function describeTool(cat, name) {
  const hit = cat.byExposed.get(String(name)) || [...cat.byExposed.values()].find((t) => t.name === String(name));
  if (!hit) throw new Error(`No tool "${name}". Search with searchTools("${name}").`);
  return { name: hit.exposed, server: hit.server, tool: hit.name, description: hit.description, ...(hit.signature ? { signature: hit.signature } : {}), inputSchema: hit.inputSchema || null, file: `servers/${hit.server}/${hit.name}.js`, source: stubFor(hit.server, hit) };
}

// The file servers/<server>/<tool>.js shows: what the tool does, its arguments (from the schema), and how to call it.
export function stubFor(server, t) {
  const props = t.inputSchema?.properties || {};
  const req = new Set(t.inputSchema?.required || []);
  const params = Object.entries(props).slice(0, 40).map(([k, v]) => {
    const type = Array.isArray(v?.type) ? v.type.join('|') : (v?.type || (v?.enum ? 'string' : 'any'));
    const en = Array.isArray(v?.enum) ? ` one of ${v.enum.slice(0, 12).map((x) => JSON.stringify(x)).join(', ')}` : '';
    return ` * @param {${type}} ${req.has(k) ? `input.${k}` : `[input.${k}]`} ${oneLine(v?.description || '', 160)}${en}`;
  });
  const call = server === 'builtin' ? `tools.${t.name}(input)` : `servers.${server}.${t.name}(input)`;
  return [
    `// servers/${server}/${t.name}.js${server === 'builtin' ? '' : ` (tool ${t.exposed})`}`,
    '/**',
    ` * ${t.description || t.name}`,
    ...(t.signature ? [` * Call: ${t.name}${t.signature}`] : []),
    ` * @param {object} input`,
    ...params,
    ` * @returns {Promise<${server === 'builtin' ? 'string' : 'object|string'}>} ${server === 'builtin' ? 'the tool\'s text output' : 'parsed JSON when the tool answers JSON, else its text'}`,
    ' */',
    `export const ${safeIdent(t.name)} = (input) => ${call};`,
    '',
  ].join('\n');
}
const safeIdent = (s) => (/^[A-Za-z_$][\w$]*$/.test(s) ? s : `_${String(s).replace(/[^\w$]/g, '_')}`);

// fs.ls / fs.read on the read-only servers/ tree.
export function serversLs(cat, rel) {
  const parts = rel.split('/').filter(Boolean);
  if (parts.length <= 1) return ['README.md', ...cat.servers.map((s) => `${s.name}/`)];
  if (parts.length > 2) throw new Error(`No folder ${rel}`);
  const s = cat.servers.find((x) => x.name === parts[1]);
  if (!s) throw new Error(`No folder ${rel}`);
  return ['index.js', ...s.tools.map((t) => `${t.name}.js`)];
}
export function serversRead(cat, rel) {
  const parts = rel.split('/').filter(Boolean);
  if (parts.length === 2 && parts[1] === 'README.md') {
    return ['# servers/', '', 'Every tool code can call, one file each. `servers.<server>.<tool>(input)` calls one (builtin tools: `tools.<name>(input)`).', '', ...cat.servers.map((s) => `- ${s.name}/ (${s.tools.length} tools): ${s.description}`), ''].join('\n');
  }
  const s = cat.servers.find((x) => x.name === parts[1]);
  if (!s) throw new Error(`No file ${rel}`);
  if (parts.length === 3 && parts[2] === 'index.js') return [`// servers/${s.name}: ${s.description}`, ...s.tools.map((t) => `export { ${safeIdent(t.name)} } from './${t.name}.js'; // ${oneLine(t.description, 110)}`), ''].join('\n');
  const t = parts.length === 3 && s.tools.find((x) => `${x.name}.js` === parts[2]);
  if (!t) throw new Error(`No file ${rel}`);
  return stubFor(s.name, t);
}

// The tools a piece of code calls by name: tools.x(…), tools['x'](…), servers.s.t(…), servers['s'].t / ['t'](…).
// Used to show them on the approval card and to let an approved run call those MCP/REA tools.
export function calledTools(code) {
  const src = String(code || '');
  const out = new Set();
  for (const m of src.matchAll(/\btools\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*(['"`])([^'"`]+)\2\s*\])/g)) out.add(m[1] || m[3]);
  for (const m of src.matchAll(/\bservers\s*(?:\.\s*([A-Za-z_$][\w$-]*)|\[\s*(['"`])([^'"`]+)\2\s*\])\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*(['"`])([^'"`]+)\5\s*\])/g)) out.add(`${m[1] || m[3]}/${m[4] || m[6]}`);
  return [...out].filter((x) => !['$', 'then'].includes(x));
}

// ---- privacy: personal data turned into tokens on the way to the model, and back on the way to a tool
const PII = [
  ['EMAIL', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ['IBAN', /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g],
  ['CARD', /\b(?:\d[ -]?){12,18}\d\b/g],
  ['SSN', /\b\d{3}-\d{2}-\d{4}\b/g],
  ['PHONE', /(?<![\w.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}[ .-]\d{2,4}[ .-]?\d{2,5}(?![\w.])/g],
];
const luhn = (s) => { const d = s.replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false; let sum = 0; for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; } return sum % 10 === 0; };
export function createPrivacy() {
  const toToken = new Map(); const toValue = new Map(); const counts = {};
  const tokenFor = (kind, value) => {
    const k = `${kind}:${value}`;
    if (!toToken.has(k)) { counts[kind] = (counts[kind] || 0) + 1; const tok = `[${kind}_${counts[kind]}]`; toToken.set(k, tok); toValue.set(tok, value); }
    return toToken.get(k);
  };
  return {
    // Text for the model: personal data replaced by tokens (the same value always gets the same token).
    tokenize(text) {
      let t = String(text ?? '');
      for (const [kind, rx] of PII) {
        t = t.replace(rx, (m) => {
          if (/^\[[A-Z]+_\d+\]$/.test(m)) return m;
          if (kind === 'CARD' && !luhn(m)) return m;
          if (kind === 'PHONE' && m.replace(/\D/g, '').length < 9) return m;
          if (kind === 'PHONE' && /^\d{4}-\d{2}-\d{2}/.test(m)) return m; // a date, not a phone number
          return tokenFor(kind, m);
        });
      }
      return t;
    },
    // A tool call's arguments: tokens the model wrote (or the code passed on) back to the real values.
    untokenize(value) {
      if (!toValue.size) return value;
      const fix = (v) => (typeof v === 'string' ? v.replace(/\[(?:EMAIL|PHONE|CARD|IBAN|SSN)_\d+\]/g, (m) => toValue.get(m) ?? m)
        : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)])) : v);
      return fix(value);
    },
    get size() { return toValue.size; },
  };
}

// ---- workspace, store and skills: DATA/codemode/<project>/ (workspace/, skills/), plus read-only skills from the
// project (.comedy/code-skills) and the user's own (~/.comedy/code-skills).
export function codeHome(dataDir, ws) {
  const key = ws ? crypto.createHash('sha1').update(path.resolve(String(ws)).toLowerCase()).digest('hex').slice(0, 16) : 'no-project';
  const root = path.join(dataDir, 'codemode', key);
  fs.mkdirSync(path.join(root, 'workspace'), { recursive: true });
  fs.mkdirSync(path.join(root, 'skills'), { recursive: true });
  try { if (ws) fs.writeFileSync(path.join(root, 'project.txt'), String(ws)); } catch { /* a convenience */ }
  return root;
}
// A path inside root, or an error (no .., no absolute paths, no drive letters).
export function within(root, rel) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\.\/+/, '');
  if (!clean || clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.split('/').includes('..')) throw new Error(`"${rel}" is outside the code workspace (use a path like workspace/notes.txt).`);
  const full = path.resolve(root, clean);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error(`"${rel}" is outside the code workspace.`);
  return full;
}
const MAX_FILE = 20 * 1024 * 1024;
// fs.* for the code: servers/ is read-only (from the catalog), workspace/ and skills/ are this project's own folders.
export function codeFs(home, op, a, cat) {
  const p = String(a?.path ?? '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/+$/, '');
  if (p === '' || p === '.') {
    if (op === 'ls') return ['servers/', 'workspace/', 'skills/'];
    throw new Error('Name a file, like workspace/data.json.');
  }
  const top = p.split('/')[0];
  if (top === 'servers') {
    if (op === 'ls') return serversLs(cat(), p);
    if (op === 'read') return serversRead(cat(), p);
    if (op === 'exists') { try { serversRead(cat(), p); return true; } catch { try { serversLs(cat(), p); return true; } catch { return false; } } }
    throw new Error('servers/ is read-only: it shows the tools you can call.');
  }
  if (top !== 'workspace' && top !== 'skills') throw new Error(`Only servers/, workspace/ and skills/ exist here (not "${top}"). For a file of the project: tools.read_file({ path }) and tools.write_file({ path, content }).`);
  const full = within(home, p);
  if (op === 'ls') {
    let names = [];
    try { names = fs.readdirSync(full, { withFileTypes: true }).map((d) => (d.isDirectory() ? `${d.name}/` : d.name)); } catch { throw new Error(`No folder ${p}`); }
    return names.sort();
  }
  if (op === 'exists') return fs.existsSync(full);
  if (op === 'read') {
    const st = fs.statSync(full, { throwIfNoEntry: false });
    if (!st?.isFile()) throw new Error(`No file ${p}`);
    if (st.size > MAX_FILE) throw new Error(`${p} is larger than 20 MB.`);
    return fs.readFileSync(full, 'utf8');
  }
  if (op === 'write' || op === 'append') {
    const text = typeof a.content === 'string' ? a.content : (a.content === undefined ? '' : JSON.stringify(a.content, null, 2));
    if (Buffer.byteLength(text) > MAX_FILE) throw new Error('A workspace file can hold at most 20 MB.');
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (op === 'append') fs.appendFileSync(full, text); else fs.writeFileSync(full, text);
    return `${op === 'append' ? 'Added to' : 'Saved'} ${p} (${Buffer.byteLength(text).toLocaleString('en-US')} bytes)`;
  }
  if (op === 'rm') {
    if (p === 'workspace' || p === 'skills') throw new Error(`Cannot remove the ${p}/ root folder; remove files inside it instead.`);
    fs.rmSync(full, { recursive: true, force: true });
    return `Removed ${p}`;
  }
  throw new Error(`fs.${op} is not available.`);
}
export function storeGet(home, key) {
  try {
    const all = JSON.parse(fs.readFileSync(path.join(home, 'workspace', '.store.json'), 'utf8'));
    const k = String(key);
    return all && typeof all === 'object' && Object.hasOwn(all, k) ? all[k] : undefined;
  } catch { return undefined; }
}
export function storeSet(home, key, value) {
  const f = path.join(home, 'workspace', '.store.json');
  let all = {}; try { all = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* new */ }
  if (!all || typeof all !== 'object' || Array.isArray(all)) all = {};
  if (value === undefined) delete all[String(key)]; else all[String(key)] = value;
  const text = JSON.stringify(all);
  if (text.length > 1024 * 1024) throw new Error('store() holds small values (up to 1 MB in all). Put bigger data in a workspace file.');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  return true;
}

// Skills: skills/<name>/index.js (+ SKILL.md). Saved ones are this project's; the project's .comedy/code-skills and
// ~/.comedy/code-skills are read too (theirs are read-only here).
const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
export function skillDirs(home, ws, userHome) {
  return [['saved', path.join(home, 'skills')], ...(ws ? [['project', path.join(String(ws), '.comedy', 'code-skills')]] : []), ...(userHome ? [['yours', path.join(userHome, '.comedy', 'code-skills')]] : [])];
}
export function listCodeSkills(home, ws, userHome) {
  const out = new Map();
  for (const [scope, dir] of skillDirs(home, ws, userHome)) {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { continue; }
    for (const n of names) {
      if (out.has(n) || !fs.existsSync(path.join(dir, n, 'index.js'))) continue;
      let description = '';
      try { description = /^description:\s*(.+)$/m.exec(fs.readFileSync(path.join(dir, n, 'SKILL.md'), 'utf8'))?.[1]?.trim() || ''; } catch { /* none */ }
      out.set(n, { name: n, description, scope });
    }
  }
  return [...out.values()];
}
export function saveCodeSkill(home, { name, code, description = '' }) {
  const n = String(name || '').toLowerCase().trim();
  if (!SKILL_NAME.test(n)) throw new Error('A skill name is lower-case letters, digits and dashes, like save-sheet-as-csv.');
  const src = String(code || '');
  if (!src.trim()) throw new Error('code is required: the functions to keep, like export async function saveSheetAsCsv(sheetId) { … }');
  if (src.length > 200000) throw new Error('A skill can be at most 200 KB of code.');
  const dir = path.join(home, 'skills', n);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.js'), src.endsWith('\n') ? src : `${src}\n`);
  const exportsList = [...src.matchAll(/export\s+(?:async\s+)?(?:function\s*\*?\s*|const\s+|let\s+|class\s+)([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${n}\ndescription: ${oneLine(description || `Saved code-mode functions: ${exportsList.join(', ') || n}`, 300)}\n---\n\n# ${n}\n\nA code-mode skill. Load it in run_code with \`const m = await importSkill('${n}')\`${exportsList.length ? `, then call ${exportsList.map((e) => `\`m.${e}(…)\``).join(', ')}` : ''}.\n`);
  return { name: n, exports: exportsList, file: `skills/${n}/index.js` };
}
export function readCodeSkill(home, ws, userHome, name) {
  const n = String(name || '').toLowerCase().trim();
  if (!SKILL_NAME.test(n)) throw new Error(`No skill "${name}".`);
  for (const [, dir] of skillDirs(home, ws, userHome)) {
    const f = path.join(dir, n, 'index.js');
    if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  }
  throw new Error(`No skill "${name}". Saved skills: ${listCodeSkills(home, ws, userHome).map((s) => s.name).join(', ') || 'none yet (saveSkill)'}.`);
}

// Long output for the model keeps its start and end (Pi's way); the whole text goes to a workspace file.
export function clipMiddle(text, max = 40000) {
  const t = String(text ?? '');
  if (t.length <= max) return { text: t, cut: false };
  const head = Math.floor(max * 0.7); const tail = max - head;
  return { text: `${t.slice(0, head)}\n\n…[${(t.length - max).toLocaleString('en-US')} characters not shown]…\n\n${t.slice(-tail)}`, cut: true };
}
