// What the terminal's message box (lib/cli/messagebox.js) offers in a chat: the "/" and "@" menus, like those of the app's box, ideas for the
// empty box, and the text in an editor of yours. No drawing here.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { commandsFor, describe, namesOf } from '../../public/commands.js';
import { matching, mentionAt, mentionKind, mentionText } from '../../public/mentions.js';

// The "/" menu: names that begin with what was typed, then those whose name or description has it. more: [{ name, about, next }]: saved
// prompts, commands of plugins and extensions, prompts of MCP servers.
export function slashMenu(text, at, more = []) {
  const m = /^\/([\w:.-]*)$/.exec(text.slice(0, at)); if (!m || /^\S/.test(text.slice(at))) return null; const q = m[1].toLowerCase(); const all = [];
  for (const c of commandsFor('terminal')) { const d = describe(c, 'terminal'); all.push({ name: c.c, names: namesOf(c), about: d.text, next: d.next, need: !!c.need, find: c.find || '' }); } for (const x of more) { const name = x.name.startsWith('/') ? x.name : `/${x.name}`; if (!all.some((a) => a.names.includes(name))) all.push({ name, names: [name], about: x.about || '', next: x.next || '', need: !!x.need, find: '' }); }
  const rank = (x) => (x.names.some((n) => n.slice(1).toLowerCase() === q) ? 0 : x.names[0].slice(1).toLowerCase().startsWith(q) ? 1 : x.names.some((n) => n.slice(1).toLowerCase().startsWith(q)) ? 2 : q.length > 2 && `${x.names.join(' ')} ${x.find}`.toLowerCase().split(/[\s/]+/).some((w) => w.startsWith(q)) ? 3 : q.length > 2 && x.about.toLowerCase().includes(q) ? 4 : 9);
  const items = all.map((x, i) => ({ x, i, r: q ? rank(x) : 1 })).filter((y) => y.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).map(({ x }) => { const name = x.names.find((n) => q && n.slice(1).toLowerCase().startsWith(q)) || x.name; return { put: x.next || x.need ? `${name} ` : name, label: `${name}${x.next && x.next.length < 24 ? ` ${x.next}` : ''}`, about: x.about, run: !x.need }; });
  return { from: 0, to: at, items };
}
// The "@" menu: files and folders of the project (the app's own search), skills, rules, and the other kinds by name.
export async function mentionMenu(text, at, { files = async () => ({ files: [], folders: [] }), skills = [], rules = [] } = {}) {
  const m = mentionAt(text, at); if (!m) return null; const { kind, needle } = mentionKind(m.q); const item = (type, name, about) => ({ put: `${mentionText(type, name)} `, label: `${type === 'file' ? '' : `${type}: `}${name}`, about }); let items = [];
  if (kind === 'skill') items = matching(skills, needle, (k) => k.name).map((k) => item('skill', k.name, k.description || '')); else if (kind === 'rule') items = matching(rules, needle, (r) => r.name).map((r) => item('rule', r.name, 'a rule file')); else if (kind) return null;
  else { const r = await files(needle).catch(() => ({})); items = [...(r.folders || []).slice(0, needle ? 6 : 4).map((f) => ({ ...item('file', `${f.replace(/\\/g, '/')}/`, 'folder'), put: mentionText('file', `${f.replace(/\\/g, '/')}/`) })), ...(r.files || []).map((f) => item('file', f.replace(/\\/g, '/'), ''))]; if (needle) items.push(...matching(skills, needle, (k) => k.name).slice(0, 4).map((k) => item('skill', k.name, k.description || ''))); else items.push({ put: '@skill:', label: 'skill:', about: 'one of your skills' }, { put: '@rule:', label: 'rule:', about: 'a rule file' }, { put: '@chat:', label: 'chat:', about: 'what was said in another chat' }, { put: '@note:', label: 'note:', about: 'an Obsidian note' }); }
  if (!items.length || (m.spaced && !items.some((x) => x.label.toLowerCase().includes(needle)))) return null; return { from: m.start, to: at, items: items.slice(0, 60) };
}

// Ideas for the empty box ("Try …"), one after the other; with a file of the project in them when there is one.
export function ideas({ project = false, file = '', git = false } = {}) {
  const f = file ? path.basename(file) : ''; const list = project ? ['what is this project about?', f ? `explain ${f}` : '', 'fix lint errors', git ? 'what changed in the last commit?' : '', f ? `write a test for ${f}` : 'add a test for the newest code', f ? `is there a bug in ${f}?` : '', 'make a list of what is left to do'] : ['what can you do?', 'search the web for a good soup for tonight', 'make a small game in one HTML file', 'explain how a computer adds two numbers', 'what is new in the latest version of Node.js?'];
  const all = list.filter(Boolean); let i = Math.floor(Math.random() * all.length); return { now: () => `Try "${all[i % all.length]}"`, next: () => { i++; } };
}

// Ctrl+G: the text in Notepad, or in the editor the system names. -> the new text, or null when it could not be opened.
export function editOutside(text, { env = process.env, platform = process.platform, spawnImpl = spawn } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-message-')); const file = path.join(dir, 'message.md'); fs.writeFileSync(file, text); const named = env.VISUAL || env.EDITOR; const words = named ? named.match(/"[^"]+"|\S+/g).map((w) => w.replace(/^"|"$/g, '')) : platform === 'win32' ? ['notepad.exe'] : ['nano'];
  return new Promise((resolve) => { const over = (v) => { fs.rmSync(dir, { recursive: true, force: true }); resolve(v); }; let child; try { child = spawnImpl(words[0], [...words.slice(1), file], { stdio: 'inherit' }); } catch { over(null); return; } child.on('error', () => over(null)); child.on('close', () => { let t = null; try { t = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n$/, ''); } catch { /* gone */ } over(t); }); });
}
// A message in the chat above the box, the way it was written.
export const saidText = (text, { sign, reset = '' }) => text.split('\n').map((l, i) => `${i ? '  ' : sign}${l}${reset}`).join('\n');
