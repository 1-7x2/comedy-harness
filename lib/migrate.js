// One-click migration from other AI harnesses (Step 32.2): comedy migrate / the Customizations button.
// Reads the other tools' configs (NEVER writes to them), builds a plan of what would be imported and what
// conflicts with Comedy Harness's own entries, and on --yes / apply imports into Comedy Harness's formats:
//   MCP servers   -> settings.customizations.mcpServers   (lib/mcpservers.js reads them there)
//   commands      -> settings.skills                      (saved slash prompts, /name)
//   agents        -> <home>/.comedy/agents/<name>.md      (lib/agents.js)
//   skills        -> <home>/.agents/skills/<name>/SKILL.md (where create_skill puts user skills)
//   rules         -> <home>/.comedy/rules/<name>.md       (lib/rules.js user scope)
// Things Comedy Harness already reads on its own (Claude Code's skills/agents, the project's Cursor/Windsurf/
// Gemini rules files, ~/.claude/CLAUDE.md…) are listed with a conflict note and skipped, not copied twice.
// `home` overrides the home folder so tests run against fixture homes and never touch the real one.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { frontMatter, discoverRules } from './rules.js';
import { discoverAgents } from './agents.js';
import { mcpRemoteFromCommand } from './mcpservers.js';

export const SOURCES = ['claude', 'cursor', 'windsurf', 'codex', 'opencode', 'gemini', 'pi'];
export const SOURCE_LABEL = { claude: 'Claude Code', cursor: 'Cursor', windsurf: 'Windsurf', codex: 'Codex', opencode: 'OpenCode', gemini: 'Gemini CLI', pi: 'Pi' };

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const readText = (f) => { try { const st = fs.statSync(f); return st.isFile() && st.size < 2_000_000 ? fs.readFileSync(f, 'utf8') : null; } catch { return null; } };
const readDir = (d) => { try { return fs.readdirSync(d).sort(); } catch { return []; } };
const slug = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
const sig = (t) => crypto.createHash('sha1').update(String(t).replace(/\s+/g, ' ').trim().toLowerCase()).digest('hex');

// ---------------------------------------------------------------- a tiny TOML subset (Codex's config.toml)
// [section] and [section.sub] headers, key = value with strings (basic escapes), numbers, booleans, arrays
// (also multi-line) and inline tables. Comments (#) outside strings. Not a full TOML parser: dates, dotted
// keys and literal multiline strings are out of scope — mcp_servers tables don't use them.
export function parseTomlSubset(text) {
  const splitTop = (s) => {
    const out = []; let cur = ''; let depth = 0; let quote = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quote) { cur += c; if (c === quote && s[i - 1] !== '\\') quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; cur += c; continue; }
      if (c === '[' || c === '{') depth++;
      if (c === ']' || c === '}') depth--;
      if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim()) out.push(cur);
    return out.map((x) => x.trim()).filter(Boolean);
  };
  const stripComment = (s) => {
    let quote = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quote) { if (c === quote && s[i - 1] !== '\\') quote = ''; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === '#') return s.slice(0, i).trim();
    }
    return s.trim();
  };
  const parseVal = (raw) => {
    const s = stripComment(String(raw).trim());
    if (s.startsWith('[')) return splitTop(s.slice(1, s.lastIndexOf(']'))).map(parseVal);
    if (s.startsWith('{')) {
      const obj = {};
      for (const part of splitTop(s.slice(1, s.lastIndexOf('}')))) {
        const eq = part.indexOf('=');
        if (eq > 0) obj[part.slice(0, eq).trim().replace(/^["']|["']$/g, '')] = parseVal(part.slice(eq + 1));
      }
      return obj;
    }
    if (/^"([\s\S]*)"$/.test(s)) return s.slice(1, -1).replace(/\\(["\\nrt])/g, (_, c) => ({ '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t' }[c]));
    if (/^'([\s\S]*)'$/.test(s)) return s.slice(1, -1);
    if (s === 'true' || s === 'false') return s === 'true';
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    return s;
  };
  const root = {}; let cur = root;
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const sec = /^\[([^\]]+)\]$/.exec(stripComment(line));
    if (sec) {
      cur = root;
      // Dotted path, quoted parts kept whole: [mcp_servers."a.b"] is one key "a.b".
      for (const part of sec[1].match(/"[^"]+"|'[^']+'|[^.]+/g) || []) {
        const k = part.trim().replace(/^["']|["']$/g, '');
        if (!cur[k] || typeof cur[k] !== 'object' || Array.isArray(cur[k])) cur[k] = {};
        cur = cur[k];
      }
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim().replace(/^["']|["']$/g, '');
    let val = line.slice(eq + 1).trim();
    // A multi-line array or inline table: keep reading until the brackets balance.
    let bal = (val.match(/[\[{]/g) || []).length - (val.match(/[\]}]/g) || []).length;
    while (bal > 0 && i + 1 < lines.length) {
      const next = lines[++i].trim();
      val += `\n${next}`;
      bal += (next.match(/[\[{]/g) || []).length - (next.match(/[\]}]/g) || []).length;
    }
    cur[key] = parseVal(val);
  }
  return root;
}

// ---------------------------------------------------------------- MCP entries -> Comedy Harness's own shape
const quoteArg = (x) => (/[\s"]/.test(String(x)) ? `"${String(x).replace(/"/g, '')}"` : String(x));
export function mcpEntryFrom(name, cfg = {}) {
  const url = String(cfg.url || cfg.serverUrl || cfg.httpUrl || (/^(https?|wss?):\/\//i.test(String(cfg.command || '')) ? cfg.command : '') || '').trim();
  const out = { name: String(name).trim() };
  if (url) {
    out.url = url;
    const type = String(cfg.type || cfg.transport || '').toLowerCase();
    if (['sse', 'http', 'ws'].includes(type)) out.type = type;
  } else {
    const cmd = Array.isArray(cfg.command) ? cfg.command.map(String) : [String(cfg.command || '')];
    const args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
    const line = [...cmd, ...args.map(quoteArg)].filter(Boolean).join(' ');
    if (!line) return null;
    // mcp-remote is only a bridge to a URL server: Comedy Harness speaks HTTP/SSE itself (no download).
    const remote = mcpRemoteFromCommand(line);
    if (remote) { out.url = remote.url; if (Object.keys(remote.headers || {}).length) out.headers = { ...remote.headers }; }
    else out.command = line;
  }
  const env = cfg.env || cfg.environment;
  if (env && typeof env === 'object' && Object.keys(env).length) out.env = Object.fromEntries(Object.entries(env).map(([k, v]) => [String(k), String(v)]));
  if (cfg.headers && typeof cfg.headers === 'object' && Object.keys(cfg.headers).length) out.headers = { ...(out.headers || {}), ...Object.fromEntries(Object.entries(cfg.headers).map(([k, v]) => [String(k), String(v)])) };
  if (cfg.cwd) out.cwd = String(cfg.cwd);
  out.addedBy = 'migrate';
  return out;
}

// ---------------------------------------------------------------- the plan
// settings: Comedy Harness's settings object (read for conflicts). Returns { items, notes, counts }.
// Each item: { id, source, kind: mcp|command|agent|skill|rule, name, detail, from, data, conflict, action }.
export function migratePlan({ home = os.homedir(), workspace = '', settings = {}, from = '' } = {}) {
  const ws = workspace && fs.existsSync(workspace) ? path.resolve(workspace) : '';
  const items = []; const notes = [];
  const seenText = new Map(); // content hash -> first item id (rules dedupe)
  const push = (source, kind, name, detail, file, data, conflict = '') => {
    const id = `${source}:${kind}:${name}`;
    if (items.some((x) => x.id === id)) return;
    items.push({ id, source, kind, name, detail, from: file, data, conflict, action: conflict ? 'skip' : 'import' });
  };

  // What Comedy Harness already has.
  const cust = settings.customizations || {};
  const mcpNames = new Set((cust.mcpServers || []).map((x) => String(x.name || '').toLowerCase()));
  const cmdNames = new Set((settings.skills || []).map((x) => String(x.name || '').toLowerCase()));
  const agentNames = new Set(discoverAgents(ws, { home }).map((a) => a.name));
  const skillDirs = [path.join(home, '.agents', 'skills'), path.join(home, '.claude', 'skills'), ...(ws ? [path.join(ws, '.agents', 'skills'), path.join(ws, '.comedy', 'skills'), path.join(ws, '.claude', 'skills')] : [])];
  const skillNames = new Set();
  for (const d of skillDirs) for (const n of readDir(d)) if (fs.existsSync(path.join(d, n, 'SKILL.md'))) skillNames.add(n.toLowerCase());
  const ruleHashes = new Set();
  for (const r of discoverRules(ws, { home })) ruleHashes.add(sig(r.content));
  for (const r of cust.customRules || []) if (r?.content) ruleHashes.add(sig(r.content));

  const addMcp = (source, name, cfg, file) => {
    if (!name || !cfg || typeof cfg !== 'object') return;
    const entry = mcpEntryFrom(name, cfg);
    if (!entry) return;
    const lower = String(name).toLowerCase();
    const conflict = lower === 'rea' ? 'the name "rea" is built in' : mcpNames.has(lower) ? 'a server with this name is already in Comedy Harness' : '';
    push(source, 'mcp', String(name), entry.url || entry.command, file, entry, conflict);
    if (!conflict) mcpNames.add(lower);
  };
  const addCommand = (source, name, description, prompt, file) => {
    const n = slug(name);
    if (!n || !String(prompt || '').trim()) return;
    const conflict = cmdNames.has(n) ? 'a saved prompt with this name already exists' : '';
    push(source, 'command', n, String(description || '').slice(0, 120), file, { name: n, description: String(description || '').slice(0, 200), prompt: String(prompt).trim() }, conflict);
    if (!conflict) cmdNames.add(n);
  };
  const addRule = (source, name, text, file) => {
    const body = String(text || '').trim();
    if (!body) return;
    const h = sig(body);
    const hBody = sig(frontMatter(body).body); // discovered rules keep the body without front matter
    let conflict = '';
    if (ruleHashes.has(h) || ruleHashes.has(hBody)) conflict = 'Comedy Harness already loads this rules file';
    else if (seenText.has(h)) conflict = `same text as ${seenText.get(h)}`;
    const n = slug(name);
    push(source, 'rule', n, `${body.length} characters`, file, { name: n, content: body }, conflict);
    if (!conflict) { ruleHashes.add(h); seenText.set(h, `${source}:${name}`); }
  };
  const addAgentMd = (source, name, text, file) => {
    const { meta, body } = frontMatter(String(text || ''));
    const n = slug(meta.name || name);
    if (!n || !body.trim()) return;
    const conflict = agentNames.has(n) ? 'Comedy Harness already reads this agent (its .claude/agents folders)' : '';
    push(source, 'agent', n, String(meta.description || '').slice(0, 120), file, { name: n, content: String(text).trim() }, conflict);
    if (!conflict) agentNames.add(n);
  };
  const addSkill = (source, name, text, file) => {
    const { meta, body } = frontMatter(String(text || ''));
    const n = slug(meta.name || name);
    if (!n || !body.trim()) return;
    const conflict = skillNames.has(n) ? 'Comedy Harness already reads this skill (it scans the .claude/skills folders)' : '';
    push(source, 'skill', n, String(meta.description || '').slice(0, 120), file, { name: n, description: String(meta.description || '').slice(0, 200), content: body.trim() }, conflict);
    if (!conflict) skillNames.add(n);
  };
  const jsonServers = (file, key = 'mcpServers') => {
    const raw = readJson(file);
    const map = raw?.[key];
    return map && typeof map === 'object' && !Array.isArray(map) ? Object.entries(map) : [];
  };

  // ---- Claude Code: ~/.claude/settings.json, ~/.claude.json (global + this project), .mcp.json, skills, commands, agents
  const claudeDir = path.join(home, '.claude');
  for (const [n, c] of jsonServers(path.join(claudeDir, 'settings.json'))) addMcp('claude', n, c, path.join(claudeDir, 'settings.json'));
  const ccFile = path.join(home, '.claude.json');
  const cc = readJson(ccFile);
  for (const [n, c] of Object.entries(cc?.mcpServers || {})) addMcp('claude', n, c, ccFile);
  if (ws && cc?.projects) {
    const key = Object.keys(cc.projects).find((p) => path.resolve(p).toLowerCase() === ws.toLowerCase());
    for (const [n, c] of Object.entries((key && cc.projects[key]?.mcpServers) || {})) addMcp('claude', n, c, `${ccFile} (project ${key})`);
  }
  if (ws) for (const [n, c] of jsonServers(path.join(ws, '.mcp.json'))) addMcp('claude', n, c, path.join(ws, '.mcp.json'));
  for (const d of [path.join(claudeDir, 'skills'), ...(ws ? [path.join(ws, '.claude', 'skills')] : [])]) {
    for (const n of readDir(d)) { const f = path.join(d, n, 'SKILL.md'); const t = readText(f); if (t) addSkill('claude', n, t, f); }
  }
  for (const d of [path.join(claudeDir, 'commands'), ...(ws ? [path.join(ws, '.claude', 'commands')] : [])]) {
    for (const n of readDir(d).filter((x) => /\.md$/i.test(x))) {
      const f = path.join(d, n); const t = readText(f); if (!t) continue;
      const { meta, body } = frontMatter(t);
      addCommand('claude', n.replace(/\.md$/i, ''), meta.description, body, f);
    }
  }
  for (const d of [path.join(claudeDir, 'agents'), ...(ws ? [path.join(ws, '.claude', 'agents')] : [])]) {
    for (const n of readDir(d).filter((x) => /\.md$/i.test(x))) { const f = path.join(d, n); const t = readText(f); if (t) addAgentMd('claude', n.replace(/\.md$/i, ''), t, f); }
  }

  // ---- Cursor: ~/.cursor/mcp.json, the project's .cursor/mcp.json, .cursor/rules/*.mdc, .cursorrules
  const cursorMcp = path.join(home, '.cursor', 'mcp.json');
  for (const [n, c] of jsonServers(cursorMcp)) addMcp('cursor', n, c, cursorMcp);
  if (ws) {
    const projMcp = path.join(ws, '.cursor', 'mcp.json');
    for (const [n, c] of jsonServers(projMcp)) addMcp('cursor', n, c, projMcp);
    const rulesDir = path.join(ws, '.cursor', 'rules');
    for (const n of readDir(rulesDir).filter((x) => /\.mdc?$/i.test(x))) { const f = path.join(rulesDir, n); const t = readText(f); if (t) addRule('cursor', `cursor-${n.replace(/\.mdc?$/i, '')}`, t, f); }
    const cr = path.join(ws, '.cursorrules'); const crt = readText(cr); if (crt) addRule('cursor', 'cursorrules', crt, cr);
  }

  // ---- Windsurf: ~/.codeium/windsurf/mcp_config.json, the project's .windsurfrules
  const wsMcp = path.join(home, '.codeium', 'windsurf', 'mcp_config.json');
  for (const [n, c] of jsonServers(wsMcp)) addMcp('windsurf', n, c, wsMcp);
  if (ws) { const f = path.join(ws, '.windsurfrules'); const t = readText(f); if (t) addRule('windsurf', 'windsurfrules', t, f); }

  // ---- Codex: ~/.codex/config.toml [mcp_servers.*], ~/.codex/prompts/*.md, ~/.codex/AGENTS.md
  const codexDir = path.join(home, '.codex');
  const toml = readText(path.join(codexDir, 'config.toml'));
  if (toml) {
    const parsed = parseTomlSubset(toml);
    for (const [n, c] of Object.entries(parsed.mcp_servers || {})) addMcp('codex', n, c, path.join(codexDir, 'config.toml'));
  }
  for (const n of readDir(path.join(codexDir, 'prompts')).filter((x) => /\.md$/i.test(x))) {
    const f = path.join(codexDir, 'prompts', n); const t = readText(f); if (!t) continue;
    const { meta, body } = frontMatter(t);
    addCommand('codex', n.replace(/\.md$/i, ''), meta.description || `Codex prompt: ${n.replace(/\.md$/i, '')}`, body, f);
  }
  const codexAgents = path.join(codexDir, 'AGENTS.md'); const cat = readText(codexAgents);
  if (cat) addRule('codex', 'codex-agents', cat, codexAgents);

  // ---- OpenCode: opencode.json in the project or ~/.config/opencode/opencode.json (mcp / agent / command)
  const ocFiles = [ws && path.join(ws, 'opencode.json'), path.join(home, '.config', 'opencode', 'opencode.json')].filter(Boolean);
  for (const f of ocFiles) {
    let raw = readText(f); if (!raw) continue;
    let cfg = null;
    try { cfg = JSON.parse(raw); } catch { try { cfg = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')); } catch { notes.push(`OpenCode: ${f} is not readable JSON; skipped.`); continue; } }
    for (const [n, c] of Object.entries(cfg?.mcp || {})) {
      if (!c || typeof c !== 'object' || c.enabled === false) continue;
      addMcp('opencode', n, c.type === 'remote' ? { url: c.url, headers: c.headers } : { command: c.command, env: c.environment }, f);
    }
    for (const [n, c] of Object.entries(cfg?.agent || {})) {
      if (!c || typeof c !== 'object' || !String(c.prompt || '').trim()) continue;
      const tools = c.tools && typeof c.tools === 'object' ? Object.entries(c.tools).filter(([, on]) => on).map(([k]) => k) : [];
      const model = String(c.model || '').replace('/', ':');
      const fm = `---\nname: ${slug(n)}\ndescription: ${String(c.description || '').replace(/\n/g, ' ').slice(0, 200)}\n${tools.length ? `tools: ${tools.join(', ')}\n` : ''}${model ? `model: ${model}\n` : ''}---\n\n`;
      const conflict = agentNames.has(slug(n)) ? 'an agent with this name already exists' : '';
      push('opencode', 'agent', slug(n), String(c.description || '').slice(0, 120), f, { name: slug(n), content: fm + String(c.prompt).trim() }, conflict);
      if (!conflict) agentNames.add(slug(n));
    }
    for (const [n, c] of Object.entries(cfg?.command || {})) {
      if (!c || typeof c !== 'object') continue;
      addCommand('opencode', n, c.description, c.template || c.prompt, f);
    }
  }

  // ---- Gemini CLI: ~/.gemini/settings.json mcpServers, GEMINI.md (project and user)
  const gemSettings = path.join(home, '.gemini', 'settings.json');
  for (const [n, c] of jsonServers(gemSettings)) addMcp('gemini', n, c, gemSettings);
  for (const f of [ws && path.join(ws, 'GEMINI.md'), path.join(home, '.gemini', 'GEMINI.md')].filter(Boolean)) {
    const t = readText(f); if (t) addRule('gemini', `gemini-${path.basename(f).replace(/\.md$/i, '').toLowerCase()}`, t, f);
  }

  // ---- Pi: its config location is not documented here; look at ~/.pi, otherwise say it was skipped.
  const piDir = path.join(home, '.pi');
  if (fs.existsSync(piDir)) {
    let found = false;
    for (const f of [path.join(piDir, 'settings.json'), path.join(piDir, 'config.json')]) {
      for (const [n, c] of jsonServers(f)) { addMcp('pi', n, c, f); found = true; }
    }
    if (!found) notes.push('Pi: ~/.pi exists but no MCP servers were found in settings.json/config.json; its other config is not documented here.');
  } else {
    notes.push('Pi: no config found at ~/.pi (its config location is not documented here); skipped.');
  }

  const wanted = String(from || '').toLowerCase();
  const list = wanted ? items.filter((x) => x.source === wanted) : items;
  if (wanted && !SOURCES.includes(wanted)) notes.push(`Unknown --from "${wanted}"; use one of: ${SOURCES.join(', ')}.`);
  return { items: list, notes, counts: { import: list.filter((x) => x.action === 'import').length, skip: list.filter((x) => x.action === 'skip').length } };
}

// ---------------------------------------------------------------- applying the plan
// Writes only into Comedy Harness's own locations (settings via saveSettings, <home>/.comedy, <home>/.agents).
// `only` (item ids) imports a subset. Returns { imported, skipped, errors }.
export async function migrateApply(plan, { settings, saveSettings, home = os.homedir(), workspace = '', only = null } = {}) {
  const imported = []; const skipped = []; const errors = [];
  const pick = (plan?.items || []).filter((x) => !only || only.includes(x.id));
  let settingsChanged = false;
  const cust = (settings.customizations ||= { disabledSkills: [], customRules: [], mcpServers: [] });
  for (const item of pick) {
    if (item.action !== 'import') { skipped.push({ id: item.id, why: item.conflict || 'marked skip' }); continue; }
    try {
      if (item.kind === 'mcp') {
        if ((cust.mcpServers || []).some((x) => String(x.name).toLowerCase() === item.name.toLowerCase())) { skipped.push({ id: item.id, why: 'a server with this name is already in Comedy Harness' }); continue; }
        (cust.mcpServers ||= []).push({ ...item.data, disabled: false });
        settingsChanged = true;
      } else if (item.kind === 'command') {
        if ((settings.skills || []).some((x) => x.name === item.data.name)) { skipped.push({ id: item.id, why: 'a saved prompt with this name already exists' }); continue; }
        (settings.skills ||= []).push({ ...item.data });
        settingsChanged = true;
      } else if (item.kind === 'agent') {
        const file = path.join(home, '.comedy', 'agents', `${item.data.name}.md`);
        if (fs.existsSync(file)) { skipped.push({ id: item.id, why: `${file} already exists` }); continue; }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, item.data.content, 'utf8');
      } else if (item.kind === 'skill') {
        const dir = path.join(home, '.agents', 'skills', item.data.name);
        const file = path.join(dir, 'SKILL.md');
        if (fs.existsSync(file)) { skipped.push({ id: item.id, why: `${file} already exists` }); continue; }
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, `---\nname: ${item.data.name}\ndescription: ${item.data.description || item.data.name}\nautoinvoke: false\n---\n\n${item.data.content}\n`, 'utf8');
      } else if (item.kind === 'rule') {
        const file = path.join(home, '.comedy', 'rules', `${item.data.name}.md`);
        if (fs.existsSync(file)) { skipped.push({ id: item.id, why: `${file} already exists` }); continue; }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, item.data.content, 'utf8');
      } else { skipped.push({ id: item.id, why: `unknown kind ${item.kind}` }); continue; }
      imported.push(item.id);
    } catch (e) { errors.push({ id: item.id, error: String(e.message || e) }); }
  }
  if (settingsChanged && typeof saveSettings === 'function') await saveSettings();
  return { imported, skipped, errors };
}
