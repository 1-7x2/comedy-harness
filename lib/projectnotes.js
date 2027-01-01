// Project notes in Obsidian, the file half (server.js routes and the CLI call it; public/projectnotes.js is the
// shared half and says what this is for). For the project a chat works on, this finds the project's folder in the
// connected vault, or makes one when its first job ends, and keeps three kinds of notes there:
// - "<Name> - Project Context": what the project is, where it lives, links to the logs;
// - "Log YYYY-MM-DD": one entry per job (what was asked, what was done, the files changed, the commands run);
// - "Working With Me": the rules the user states while working on it, and the models that worked on it.
// A project's folder may be sorted: "important" holds what to read first (those two notes, a done list, rules), "Logs" the
// history. Both are looked into, and the day's log goes to "Logs" when there is one.
// The notes people or other AIs already keep (Claude's handoff notes, say) are only ever added to, never rewritten.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { listNotes, splitFrontmatter, safeName, inVault, frontmatter, today, vaultInfo, vaultName } from './obsidian.js';
import { projectNameFrom } from '../public/projects.js';
import { genericFolderName, basicProjectName, sameRule } from '../public/projectnotes.js';

const CONTEXT_RE = /(?:^|\s[-–\u2014:]\s?)project context$/i; // "Comedy Harness - Project Context", "Project Context"
const WWM = 'Working With Me';
const LOG_RE = /^(?:log|session)\s+(\d{4}-\d{2}-\d{2})\b/i; // our "Log 2026-11-29", Claude's "Session 2026-11-29 - …"
// Folders that hold notes but are not a project: never matched by name, never where a project goes.
const NOT_PROJECT = /^(?:projects?|notes?|daily(?: notes)?|journal|templates?|attachments?|assets|images?|inbox|archive|resources|people|meetings?|logs?|important|misc|random|untitled|.*\bnotes)$/i;
const IMPORTANT_DIR = /^important$/i; // the two folders a project may sort its notes into
const LOGS_DIR = /^logs?$/i;

const squash = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const wordsOf = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const bare = (s) => squash(String(s || '').replace(/[\s_-]+(?:project|app|application|proyek)$/i, '')); // "Calculator Project" ~ "Calculator"
const sameName = (a, b) => !!squash(a) && (squash(a) === squash(b) || (bare(a).length >= 3 && bare(a) === bare(b)));
const normPath = (p) => String(p || '').replace(/[\\/]+/g, '/').replace(/\/+$/, '').toLowerCase();
const logDate = (n) => n.name.match(LOG_RE)?.[1] || '';
const noExt = (rel) => rel.replace(/\.md$/i, '');
const readHead = async (file, max = 300000) => { try { const st = await fsp.stat(file); if (st.size > max * 4) return ''; return (await fsp.readFile(file, 'utf8')).slice(0, max); } catch { return ''; } };

// ------------------------------------------------------------------ which folder is the project
// The working folder's name says which project it is, unless it says nothing ("src", "New folder": the folder above
// it then) or the folder is the home folder or a drive: those are "broad", and the user's words decide.
const SUBDIR = /^(?:src|source|app|apps|code|client|server|frontend|backend|web|lib|packages)$/i; // a part of a project: its name is the folder above
export function projectFolderName(ws) {
  if (!ws) return '';
  let dir = path.resolve(ws);
  for (let i = 0; i < 2 && SUBDIR.test(path.basename(dir)) && !isTop(dir); i++) dir = path.dirname(dir);
  return isTop(dir) || genericFolderName(path.basename(dir)) ? '' : path.basename(dir);
}
const isTop = (dir) => { const d = normPath(dir); return d === normPath(os.homedir()) || d === normPath(path.dirname(os.homedir())) || path.parse(dir).root.replace(/[\\/]+$/, '').toLowerCase() === d.replace(/\/+$/, ''); };
export const broadFolder = (ws) => !ws || isTop(path.resolve(ws)) || !projectFolderName(ws);

// Every folder in the vault, with what makes it a project's folder: a "Project Context" note, a "Working With Me"
// note or dated logs. Folders marked "do not read" are never listed (lib/obsidian.js).
async function scan(vault) {
  const { notes, folders } = await listNotes(vault);
  const byFolder = new Map();
  for (const n of notes) { if (!byFolder.has(n.folder)) byFolder.set(n.folder, []); byFolder.get(n.folder).push(n); }
  const rels = folders.map((f) => f.rel).filter(Boolean);
  const inside = (rel, re) => rels.find((r) => r.startsWith(`${rel}/`) && re.test(r.slice(rel.length + 1))) || '';
  return rels.map((rel) => {
    const name = rel.split('/').pop();
    const importantDir = inside(rel, IMPORTANT_DIR); const logsDir = inside(rel, LOGS_DIR);
    const list = [rel, importantDir, logsDir].flatMap((r) => (r && byFolder.get(r)) || []);
    const context = list.find((n) => CONTEXT_RE.test(n.name)) || null;
    const wwm = list.find((n) => n.name.toLowerCase() === WWM.toLowerCase()) || null;
    const logs = list.filter((n) => LOG_RE.test(n.name)).sort((a, b) => logDate(b).localeCompare(logDate(a)) || b.mtime - a.mtime);
    const empty = !list.length && !rels.some((r) => r.startsWith(`${rel}/`));
    return { rel, name, importantDir, logsDir, context: context || list.find((n) => sameName(n.name, name)) || null, wwm, logs, isProject: !!(context || wwm || logs.length) && !NOT_PROJECT.test(name), empty, mtime: Math.max(0, ...list.map((n) => n.mtime)) };
  });
}

// Words that say nothing about what a project does, left out when a description is matched.
const PLAIN = new Set('that this with from have what when where which would could should there their about make made want need like just also into your yours them then than some more most very really please thanks thank work working project projects thing things stuff again still does doesnt dont cant will been were they each other only over after before first last next time here because using used help fix fixed bug bugs code file files folder page app apps application program make build create add change update new old good better best nice cool same yang dengan untuk dari bisa tolong buat bikin sama juga udah sudah belum kalau kalo biar supaya tapi atau aplikasi ini itu ada'.split(' '));
const MENTION_MIN = 4;

// The project a chat works on: { rel, name, context, wwm, logs, by } or null.
// by: 'known' (this chat's earlier pick), 'path' (its notes name this folder), 'folder' (the folder's name), 'name'
// (a name the user gave, or the project's name in Comedy Harness), 'mention' (the message names a project in the
// vault), 'description' (the message says what a project in the vault does). A working folder with a real name of
// its own is that project, so only a broad one (home, a drive, no folder) goes by mentions and descriptions.
export async function findProject(vault, { workspace = '', hint = '', names = [], known = '' } = {}) {
  const folders = await scan(vault);
  const projects = folders.filter((f) => f.isProject);
  const pick = (f, by) => (f ? { ...f, by } : null);
  if (known) { const k = folders.find((f) => f.rel.toLowerCase() === String(known).toLowerCase()); if (k) return pick(k, 'known'); }
  const ws = workspace ? path.resolve(workspace) : '';
  const broad = broadFolder(ws);
  if (ws) {
    const want = normPath(ws); let inText = null;
    for (const p of projects) {
      if (!p.context) continue;
      const text = await readHead(p.context.full);
      const fm = splitFrontmatter(text).data;
      if (normPath(fm.folder || fm['project-folder'] || '') === want) return pick(p, 'path');
      if (!broad && !inText && mentionsPath(text, want)) inText = p;
    }
    if (inText) return pick(inText, 'path');
  }
  const byName = (name) => (name ? projects.find((p) => sameName(p.name, name)) || folders.find((f) => f.empty && !NOT_PROJECT.test(f.name) && sameName(f.name, name)) : null);
  const given = projectNameFrom(hint); // "…my app called Calcy", "namanya Kalku"
  const byGiven = () => { const f = byName(given) || (given ? folders.find((x) => !NOT_PROJECT.test(x.name) && sameName(x.name, given)) : null); return pick(f, 'name'); };
  const byNames = () => { for (const n of names.filter(Boolean)) { const f = byName(n); if (f) return pick(f, 'name'); } return null; };
  if (!broad) return pick(byName(projectFolderName(ws)), 'folder') || byGiven() || byNames();
  // Home, a drive or no folder: the message says which project ("fix the comedy harness sidebar").
  const g = byGiven(); if (g) return g;
  const said = ` ${wordsOf(hint).join(' ')} `;
  const named = projects.filter((p) => squash(p.name).length >= MENTION_MIN && said.includes(` ${wordsOf(p.name).join(' ')} `)).sort((a, b) => b.name.length - a.name.length);
  if (named.length) return pick(named[0], 'mention');
  const d = await byDescription(projects, hint);
  if (d) return pick(d, 'description');
  return byNames(); // the home folder's own project ("VICTUS")
}
// "the path appears in the note", and not as the start of a longer path ("…\Comedy Harness 2", "…\VICTUS\Downloads").
function mentionsPath(text, want) {
  const t = normPath(text);
  for (let at = t.indexOf(want); at >= 0; at = t.indexOf(want, at + 1)) if (!/[\p{L}\p{N}_./-]/u.test(t[at + want.length] || '')) return true;
  return false;
}
// What the message says the project does ("the FastAPI tools app", "my pixel art editor"): at least three telling
// words in common with what a project's notes say it is, and clearly more than any other project.
async function byDescription(projects, hint) {
  const want = [...new Set(wordsOf(hint).filter((w) => w.length >= 4 && !PLAIN.has(w)))];
  if (want.length < 3) return null;
  const scored = [];
  for (const p of projects) {
    const text = p.context ? splitFrontmatter(await readHead(p.context.full, 40000)).body : '';
    const have = new Set(wordsOf(`${p.name} ${aboutOf(text, 1500)} ${text.slice(0, 1500)}`));
    scored.push({ p, score: want.filter((w) => have.has(w)).length });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= 3 && scored[0].score >= (scored[1]?.score || 0) + 2 ? scored[0].p : null;
}

// ------------------------------------------------------------------ reading what the notes say
// A section's text: "## What it is" (or About, Overview, Summary), else the first plain paragraph.
function sectionText(body, re) {
  const lines = String(body || '').split('\n');
  const at = lines.findIndex((l) => /^#{2,3}\s/.test(l) && re.test(l.replace(/^#+\s*/, '').trim()));
  if (at < 0) return null;
  let end = at + 1; while (end < lines.length && !/^#{1,3}\s/.test(lines[end])) end++;
  return lines.slice(at + 1, end).join('\n');
}
const plain = (s) => String(s || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, (a, x) => x.split('/').pop()).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);
function aboutOf(body, n = 400) {
  const part = sectionText(body, /^(?:what it is|what the project is|about|overview|summary|description)$/i) ?? String(body || '').replace(/^\s*#\s.*$/m, '');
  const paras = part.split(/\n\s*\n/).map((x) => x.trim()).filter((x) => x && !/^(?:>|#|[-*]\s|\||!\[|<)/.test(x));
  let out = '';
  for (const para of paras) { const t = plain(para); if (!t) continue; if (out && (out + t).length > n) break; out += `${out ? ' ' : ''}${t}`; }
  return clip(out, n);
}
function rulesOf(body, max = 8) {
  const part = sectionText(body, /^rules(?: the user set)?$|^how (?:i|the user) like/i) ?? body;
  return String(part || '').split('\n').filter((l) => /^\s*[-*]\s+\S/.test(l) && !/^\s*[-*]\s+\[\[/.test(l)).map((l) => clip(plain(l.replace(/^\s*[-*]\s+/, '').replace(/^\(\d{4}-\d{2}-\d{2}\)\s*/, '')), 170)).filter(Boolean).slice(0, max);
}
// What the project's README says it is (first real paragraph), for a new project's notes.
function readmeAbout(ws) {
  if (!ws) return '';
  for (const f of ['README.md', 'readme.md', 'Readme.md', 'README.txt', 'README']) {
    let text = ''; try { const full = path.join(ws, f); if (fs.statSync(full).size > 200000) continue; text = fs.readFileSync(full, 'utf8'); } catch { continue; }
    const about = aboutOf(splitFrontmatter(text).body.replace(/<[^>]+>/g, ' '), 300);
    if (about.split(/\s+/).length >= 5) return about;
  }
  return '';
}

// The short brief every AI gets about the project it works on (in its prompt). Short: it costs every local request.
export async function projectBrief(vault, p, { lean = false } = {}) {
  if (!p) return '';
  const lines = [`Project notes in Obsidian: the folder "${p.rel}" in vault "${vaultName(vault)}" is this project's${p.importantDir ? `; what matters most is in its "${p.importantDir.split('/').pop()}" folder` : ''}. Comedy Harness keeps them up to date and writes the log of your work there itself after each job, so don't write logs or these notes yourself unless the user asks.`];
  if (p.context) { const about = aboutOf(splitFrontmatter(await readHead(p.context.full, 120000)).body, lean ? 240 : 420); if (about) lines.push(`What it is: ${about}`); }
  if (p.wwm) {
    const rules = rulesOf(splitFrontmatter(await readHead(p.wwm.full, 120000)).body, lean ? 4 : 8);
    if (rules.length) lines.push(`How the user likes to work on it (their "Working With Me" note; follow it):\n${rules.map((r) => `- ${r}`).join('\n')}`);
  }
  const newest = p.logs?.[0];
  if (newest) {
    if (/^log\s/i.test(newest.name)) {
      const heads = [...(await readHead(newest.full, 200000)).matchAll(/^##\s+(\d{1,2}:\d{2})\s+·\s+(.+)$/gm)].slice(-3).map((m) => `${m[1]} ${clip(m[2].trim(), 70)}`);
      if (heads.length) lines.push(`Latest work (${newest.name}): ${heads.join('; ')}.`);
    } else lines.push(`Latest notes: ${p.logs.slice(0, lean ? 1 : 2).map((n) => n.name).join('; ')}.`);
  }
  return lines.join('\n');
}

// ------------------------------------------------------------------ writing
// Writes to one vault take turns, so two jobs ending at once can't lose each other's log entry.
const chains = new Map();
const locked = (vault, fn) => { const k = path.resolve(vault).toLowerCase(); const p = (chains.get(k) || Promise.resolve()).then(fn, fn); chains.set(k, p.catch(() => {})); return p; };
const linkTo = (rel, label) => `[[${noExt(rel)}|${label}]]`;
const ensureLine = (text, heading, line, test = (l) => l.trim() === line.trim()) => {
  const lines = text.replace(/\s+$/, '').split('\n');
  const at = lines.findIndex((l) => /^##\s/.test(l) && l.replace(/^#+\s*/, '').trim().toLowerCase() === heading.toLowerCase());
  if (at < 0) { // a new section, kept above a "## Related" list at the end
    const rel = lines.findIndex((l) => /^##\s+related\s*$/i.test(l));
    const block = ['', `## ${heading}`, '', line];
    if (rel >= 0) lines.splice(rel, 0, ...block.slice(1), ''); else lines.push(...block);
    return `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
  }
  let end = at + 1; while (end < lines.length && !/^#{1,2}\s/.test(lines[end])) end++;
  if (lines.slice(at + 1, end).some(test)) return null;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, ...(end === at + 1 ? ['', line] : [line]));
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
};
// Where a new project's folder goes: next to the projects already in the vault (the vault's own layout), else the top.
function parentFor(folders) {
  const count = new Map();
  for (const f of folders.filter((x) => x.isProject)) { const up = f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) : ''; const c = count.get(up) || { n: 0, at: 0 }; count.set(up, { n: c.n + 1, at: Math.max(c.at, f.mtime) }); }
  return [...count.entries()].sort((a, b) => b[1].n - a[1].n || b[1].at - a[1].at)[0]?.[0] || '';
}

// The project's folder and its notes, made where they are missing. Returns { project, created }.
async function ensureProject(vault, found, { workspace = '', name = '', firstAsk = '' }) {
  const info = vaultInfo(vault);
  if (!info?.ok) throw new Error(info?.error || 'The connected vault cannot be used.');
  let p = found; let created = false;
  if (!p) {
    const folders = await scan(info.path);
    const parent = parentFor(folders);
    let folder = safeName(name, 'New Project');
    const at = (n) => (parent ? `${parent}/${n}` : n);
    const taken = (n) => folders.some((f) => f.rel.toLowerCase() === at(n).toLowerCase() && !f.empty) || fs.existsSync(path.join(info.path, at(n), `${n}.md`));
    if (taken(folder) && !/\sproject$/i.test(folder)) folder = `${folder} Project`; // a topic folder of the same name ("Garden") stays the user's
    for (let n = 2; taken(folder) && n < 100; n++) folder = `${safeName(name, 'New Project')} ${n}`;
    const rel = at(folder);
    await fsp.mkdir(inVault(info.path, rel), { recursive: true });
    p = { rel, name: folder, context: null, wwm: null, logs: [], isProject: true };
    created = true;
  }
  const d = today();
  const ctxName = `${p.name} - Project Context`;
  const home = p.importantDir || p.rel; // where a missing one of the two goes
  const wwmRel = `${home}/${WWM}.md`;
  if (!p.context) {
    const rel = `${home}/${safeName(ctxName)}.md`;
    const about = readmeAbout(workspace);
    const text = `${frontmatter({ tags: ['project', 'comedy-harness'], created: d, extra: workspace ? { folder: path.resolve(workspace) } : {} })}

# ${p.name}: Project Context

> [!info] For any AI working on this project
> Comedy Harness keeps these notes up to date by itself: what the project is, where it lives, a log of every job, and ${linkTo(wwmRel, WWM)} (how the user likes to work). Read them before you start. Edit them freely.

## What it is

${[about, firstAsk ? `First asked for (${d}): “${clip(firstAsk.replace(/\s+/g, ' ').trim(), 300)}”` : ''].filter(Boolean).join('\n\n') || '(Not written yet.)'}

## Where it lives
${workspace ? `\n- Project folder: \`${path.resolve(workspace)}\`` : ''}

## Logs

## Related

- ${linkTo(wwmRel, WWM)}
`;
    await fsp.writeFile(inVault(info.path, rel), text, { encoding: 'utf8', flag: 'wx' }).catch((e) => { if (e.code !== 'EEXIST') throw e; });
    p = { ...p, context: { rel, name: path.basename(rel, '.md'), full: inVault(info.path, rel) } };
  }
  if (!p.wwm) {
    const text = `${frontmatter({ tags: ['working-with-me', 'comedy-harness'], created: d })}

# ${WWM}

> [!info] For any AI working on ${linkTo(p.context.rel, p.name)}
> How the user likes to work on this project. Comedy Harness adds the rules the user states while working on it, with the date. Edit or remove any of them.

## Rules the user set

## Setup
${workspace ? `\n- Project folder: \`${path.resolve(workspace)}\`` : ''}

## Related

- ${linkTo(p.context.rel, `${p.name}: Project Context`)}
`;
    await fsp.writeFile(inVault(info.path, wwmRel), text, { encoding: 'utf8', flag: 'wx' }).catch((e) => { if (e.code !== 'EEXIST') throw e; });
    p = { ...p, wwm: { rel: wwmRel, name: WWM, full: inVault(info.path, wwmRel) } };
  }
  return { project: p, created };
}

// ------------------------------------------------------------------ the two calls
const shortP = (p) => (p ? { rel: p.rel, name: p.name, by: p.by || '' } : null);
// The brief for a chat's prompt. No vault connected, or no project found: no brief (and nothing is made yet: a new
// project's notes are made when its first job ends).
export async function projectNotesBrief(vault, { workspace = '', hint = '', names = [], known = '', lean = false } = {}) {
  const info = vault ? vaultInfo(vault) : null;
  if (!info?.ok) return { vault: null, project: null, brief: '' };
  const p = await findProject(info.path, { workspace, hint, names, known });
  return { vault: info.name, project: shortP(p), brief: p ? await projectBrief(info.path, p, { lean }) : '', planned: !p && workspace ? planName({ workspace, hint, names }) : '' };
}
// The name a new project's folder gets: the name the user gave, the project's name in Comedy Harness, the working
// folder's name, or the plainest name for what was asked ("Calculator Project").
export function planName({ workspace = '', hint = '', names = [], firstAsk = '' }) {
  return projectNameFrom(hint) || names.find((n) => n && !genericFolderName(n)) || projectFolderName(workspace) || basicProjectName(firstAsk || hint) || basicProjectName(hint) || 'New Project';
}
// After a job: the log entry, the rules the user stated, the model that worked on it. Only for a chat with a folder.
// entry: the Markdown of one log entry (public/projectnotes.js logEntry), or '' when the reply used no tools but the
// user stated a rule (then only "Working With Me" changes).
export async function projectNotesLog(vault, { workspace = '', hint = '', names = [], known = '', firstAsk = '', entry = '', rules = [], model = '' } = {}) {
  const info = vault ? vaultInfo(vault) : null;
  const worked = !!String(entry || '').trim();
  if (!info?.ok || !workspace || (!worked && !(Array.isArray(rules) && rules.length))) return { ok: false, project: null };
  return locked(info.path, async () => {
    const found = await findProject(info.path, { workspace, hint, names, known });
    const { project: p, created } = await ensureProject(info.path, found, { workspace, name: planName({ workspace, hint, names, firstAsk }), firstAsk });
    const d = today();
    const logRel = `${p.logsDir || p.rel}/Log ${d}.md`;
    if (worked) {
      // the day's log
      const logFull = inVault(info.path, logRel);
      let log = await readHead(logFull, 5e6);
      if (!log) log = `${frontmatter({ tags: ['log', 'comedy-harness'], created: d })}\n\n# Log ${d}\n\n> Work on ${linkTo(p.context.rel, p.name)} on this day. Comedy Harness adds an entry after each job.\n`;
      await fsp.writeFile(logFull, `${log.replace(/\s+$/, '')}\n\n${String(entry).replace(/\s+$/, '')}\n`, 'utf8');
      // the context note links to it
      const ctxFull = inVault(info.path, p.context.rel);
      const ctx = await readHead(ctxFull, 5e6);
      const withLog = ctx ? ensureLine(ctx, 'Logs', `- ${linkTo(logRel, `Log ${d}`)}`, (l) => l.includes(`|Log ${d}]]`) || l.includes(`[[${noExt(logRel)}]]`)) : null;
      if (withLog) await fsp.writeFile(ctxFull, withLog, 'utf8');
    }
    // Working With Me: the rules the user stated (each once), and the models that worked on it
    const wwmFull = inVault(info.path, p.wwm.rel);
    let wwm = await readHead(wwmFull, 5e6);
    const wwmBefore = wwm;
    const added = [];
    if (wwm) {
      const have = rulesOf(splitFrontmatter(wwm).body, 500);
      for (const r of (Array.isArray(rules) ? rules : []).map((x) => String(x || '').replace(/\s+/g, ' ').trim()).filter((x) => x && x.length <= 300).slice(0, 3)) {
        if (have.some((h) => sameRule(h, r)) || added.some((h) => sameRule(h, r))) continue;
        const next = ensureLine(wwm, 'Rules the user set', `- (${d}) ${r}`);
        if (next) { wwm = next; added.push(r); }
      }
      const m = worked ? String(model || '').trim() : '';
      if (m) {
        const line = wwm.split('\n').find((l) => /^\s*-\s+Models that worked on it:/i.test(l));
        if (!line) wwm = ensureLine(wwm, 'Setup', `- Models that worked on it: ${m}`) || wwm;
        else if (!line.split(':').slice(1).join(':').split(',').map((x) => x.trim().toLowerCase()).includes(m.toLowerCase())) wwm = wwm.replace(line, `${line.replace(/\s+$/, '')}, ${m}`);
      }
      if (wwm !== wwmBefore) await fsp.writeFile(wwmFull, wwm, 'utf8');
    }
    return { ok: true, project: shortP({ ...p, by: found?.by || 'new' }), created, log: worked ? logRel : '', rules: added, vault: info.name };
  });
}
