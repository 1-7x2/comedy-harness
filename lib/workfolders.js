// The AI's own folder, outside the user's projects (2026-12-06; one layout for every AI since 2026-12-07):
// Documents\Comedy Harness, where finished files go when a chat has no project folder, with one folder per kind of
// file made in advance (WORK_FOLDERS): Projects\<name> for apps and sites, Images, Spritesheets, Sounds, Videos,
// Documents, 3D, and Scratchpad. Every AI is told the layout (public/scratchpad.js: outputLine), the folder's
// AGENTS.md tells any other AI working there, a file written loose in it (or in a folder of the AI's own making) is
// put in the right folder (placeOutput), and what earlier versions left loose or in images\, media\, videos\ is
// tidied once (tidyWorkFolders), so the folder no longer fills up with each model's own folders and stray files.
// - The scratchpad: one private folder per chat, Scratchpad\<chat id> (it was DATA\scratch\<chat id>), for drafts,
//   test renders and temporary scripts. Models write "scratchpad/name.ext"; the page and the CLI turn that into the
//   full path before the call runs, and the folder is an allowed folder for that chat's calls (like an added folder),
//   so it needs no approval. Only the finished file goes to the user. Antigravity keeps a per-conversation scratch
//   folder outside the workspace the same way (asked Gemini how its own works, 2026-12-06).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scratchDirOf } from '../public/scratchpad.js';

export const outputRoot = () => process.env.COMEDY_OUTPUT_DIR || path.join(os.homedir(), 'Documents', 'Comedy Harness');

// The folders, in the order they are listed to the AI. Kind folders take files by type; Projects holds whole apps (a
// folder per app); Spritesheets takes pictures named like one (hero-sprites.png, tileset.png); Scratchpad holds a
// folder per chat.
// Backups (2026-12-09) holds copies of files from before an AI changed them (lib/oldcopies.js): Comedy Harness's own,
// never a place the AI saves to.
export const WORK_FOLDERS = ['Projects', 'Images', 'Spritesheets', 'Sounds', 'Videos', 'Documents', '3D', 'Scratchpad', 'Backups'];
// Screenshots (2026-12-16) holds every picture of the screen or of a page that a model took (keepScreenshot): Comedy
// Harness puts them there itself, so it is not one of the folders a model is told to save to.
export const SHOTS_FOLDER = 'Screenshots';
export const KIND_FOLDERS = WORK_FOLDERS.filter((k) => k !== 'Scratchpad' && k !== 'Backups');
const KIND_EXT = {
  Images: 'png jpg jpeg gif webp bmp ico svg tif tiff avif heic',
  Videos: 'mp4 webm mov mkv avi m4v',
  Sounds: 'wav mp3 ogg flac m4a aac opus mid midi',
  '3D': 'glb gltf obj stl fbx ply usdz 3mf',
  Documents: 'docx doc pptx ppt xlsx xls csv pdf md txt rtf odt ods odp html htm json',
};
const EXT_KIND = new Map(Object.entries(KIND_EXT).flatMap(([k, v]) => v.split(' ').map((e) => [e, k])));
// Old names for the same folders (media\images was the media tools' folder; images\ and videos\ came from models).
const ALIAS = { image: 'Images', images: 'Images', pictures: 'Images', picture: 'Images', icons: 'Images', video: 'Videos', videos: 'Videos', sound: 'Sounds', sounds: 'Sounds', audio: 'Sounds', music: 'Sounds', '3d': '3D', models: '3D', documents: 'Documents', docs: 'Documents', office: 'Documents', projects: 'Projects', apps: 'Projects',
  sprite: 'Spritesheets', sprites: 'Spritesheets', spritesheet: 'Spritesheets', spritesheets: 'Spritesheets', 'sprite-sheets': 'Spritesheets', sprite_sheets: 'Spritesheets', 'sprite sheets': 'Spritesheets', tilesets: 'Spritesheets', scratch: 'Scratchpad', scratchpad: 'Scratchpad', drafts: 'Scratchpad', screenshot: SHOTS_FOLDER, 'screen shots': SHOTS_FOLDER, screencaps: SHOTS_FOLDER };
// A picture named like a sprite sheet goes in Spritesheets rather than Images.
const SPRITE_NAME = /sprite|tile ?set|tile ?sheet|atlas/i;
const folderFor = (name) => [...WORK_FOLDERS, SHOTS_FOLDER].find((k) => k.toLowerCase() === String(name).toLowerCase()) || ALIAS[String(name).toLowerCase()] || null;

export function kindOf(file) {
  const kind = EXT_KIND.get(path.extname(String(file || '')).slice(1).toLowerCase()) || 'Documents';
  return kind === 'Images' && SPRITE_NAME.test(path.basename(String(file))) ? 'Spritesheets' : kind;
}
// The subfolder a media tool (sub: 'images' | 'videos' | 'sounds' | '3d') saves into.
export const kindFolder = (sub) => path.join(outputRoot(), ALIAS[String(sub || '').toLowerCase()] || 'Documents');

const inside = (root, p) => { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

// Where a file that is to be written at `file` really goes. Outside the Comedy Harness folder: unchanged. Inside it:
// already in a kind folder: unchanged (with the folder's proper name); in a folder named like one (images\,
// media\images\): moved into that kind folder; loose in the root: into its kind folder by type; in some other folder
// of the AI's own making (cheese-guide\index.html): that folder goes under Projects.
export function placeOutput(file) {
  const full = path.resolve(String(file || ''));
  const root = outputRoot();
  if (!inside(root, full)) return full;
  let parts = path.relative(root, full).split(/[\\/]+/).filter(Boolean);
  if (parts.length > 1 && parts[0].toLowerCase() === 'media') parts = parts.slice(1); // media\images\x.png -> images\x.png
  const first = parts.length > 1 ? folderFor(parts[0]) : null;
  if (first) return path.join(root, first, ...parts.slice(1));
  if (parts.length === 1) return KEEP_AT_ROOT.test(parts[0]) ? full : path.join(root, kindOf(full), parts[0]);
  return path.join(root, 'Projects', ...parts);
}

// ------------------------------------------------------------------ the folders made in advance, and the tidy-up
// What stays at the top: the guide for AIs, and what Windows and macOS put in folders.
const KEEP_AT_ROOT = /^(AGENTS\.md|desktop\.ini|\.DS_Store|thumbs\.db|\..*)$/i;
// For any AI working in this folder (Codex, Claude Code and others read AGENTS.md), and for people.
const AGENTS_MD_TEXT = `# Comedy Harness folder

This folder is for files that AI models make when there is no project folder. Every AI uses the same folders:

| Folder | What goes in it |
| --- | --- |
| Projects | Apps, games and websites: one folder each, \`Projects/<name>/\` |
| Images | Pictures, icons, logos and screenshots |
| Spritesheets | Sprite sheets, tile sets and animation frames for games |
| Sounds | Sound effects, music and voice |
| Videos | Videos and animations |
| Documents | Word, PowerPoint, Excel, PDF, text and data files |
| 3D | 3D models (.glb, .gltf, .obj, .stl) |
| Scratchpad | Drafts, test renders and temporary scripts: one folder per chat. Only the finished file goes in the other folders. |

Rules:
- Save into one of these folders. Never make new folders at the top level, and never leave files loose here.
- An app or game keeps all its files in its own folder in Projects, including its pictures and sounds.
- Never replace a file that is already here: give the new one another name.
`;
// The guide earlier versions wrote: an untouched copy is upgraded to the text below, an edited one is kept.
const AGENTS_MD_2 = `${AGENTS_MD_TEXT}
## Chat notes (context.md)

Each chat has its own folder in Scratchpad (\`Scratchpad/<chat id>/\`). Keep a \`context.md\` there: the chat's goal, what the user wants (key requirements in their own words), decisions, where things are, and the state and next steps. Update it when the goal changes, a decision is made or a step is finished. Read it again after the conversation was compacted or after a long gap.

When the user refers to earlier work (the same project, "last time", "the thing we made"), read the other chats' \`context.md\` files in Scratchpad before answering, and say which chat the information came from. Notes can be out of date: what the user says now wins.
`;
const BACKUPS_TEXT = `
## Backups

Before an AI in Comedy Harness changes or deletes a file with the user's own information (notes, documents, data, settings), or a file outside Git, the old version is copied to \`Backups/<date>/\` under its own name; \`Where these came from.txt\` there says where each copy came from. Copies are kept for 30 days. Never save your own files in Backups.
`;
const BACKUPS_ROW = '| Backups | Copies of files from before an AI changed them, kept 30 days by Comedy Harness. Never save here. |\n';
const afterScratch = (text, rows) => text.replace(/(\| Scratchpad \|[^\n]*\n)/, (row) => `${row}${rows}`);
const AGENTS_MD_3 = `${afterScratch(AGENTS_MD_2, BACKUPS_ROW)}${BACKUPS_TEXT}`;
export const OLD_AGENTS_MD = [AGENTS_MD_TEXT, AGENTS_MD_2, AGENTS_MD_3];
const SHOTS_ROW = '| Screenshots | Every picture of the screen or of a web page that an AI took, saved here by Comedy Harness itself. |\n';
export const AGENTS_MD = `${afterScratch(AGENTS_MD_2.replace('| Images | Pictures, icons, logos and screenshots |', '| Images | Pictures, icons and logos |'), `${SHOTS_ROW}${BACKUPS_ROW}`)}
## Screenshots

When an AI in Comedy Harness looks at the screen or at a page in the browser, the picture is saved in \`Screenshots/\` with what it shows and when: \`Browser 2026-12-16 10.15.22 example.com.jpg\`, \`Screenshot 2026-12-16 10.16.05.png\`. Look there when the user asks for "the screenshot" you or another AI took, and copy one to use it somewhere else. Screenshots taken with other tools go there too. They can show private things: never send or upload one unless the user asks. Comedy Harness never deletes them; the user does.
${BACKUPS_TEXT}`;

// Makes the folders that are missing and AGENTS.md when it isn't there (an edited one stays as it is). A guide from
// an earlier version, untouched, gets the new text (agentsUpdated: true).
export async function ensureWorkFolders(root = outputRoot()) {
  for (const k of WORK_FOLDERS) await fsp.mkdir(path.join(root, k), { recursive: true });
  const file = path.join(root, 'AGENTS.md');
  const norm = (t) => String(t).replace(/\r\n?/g, '\n').trim();
  let agentsUpdated = false;
  try { await fsp.writeFile(file, AGENTS_MD.replace(/\n/g, os.EOL), { flag: 'wx' }); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    try {
      const old = await fsp.readFile(file, 'utf8');
      if (OLD_AGENTS_MD.some((t) => norm(t) === norm(old))) {
        await fsp.writeFile(file, AGENTS_MD.replace(/\n/g, os.EOL));
        agentsUpdated = true;
      }
    } catch { /* keep what is there */ }
  }
  return { root, folders: WORK_FOLDERS.map((k) => path.join(root, k)), agentsUpdated };
}

// A picture a model took (data: address, or its bytes) into Screenshots: what took it, when, and the site it shows.
// Returns its path.
export async function keepScreenshot(picture, { label = 'Screenshot', where = '', at = new Date(), root = outputRoot() } = {}) {
  const m = /^data:image\/(png|jpeg|webp);base64,/.exec(String(picture || '').slice(0, 40));
  if (!m) return '';
  const two = (n) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}`;
  const site = String(where).replace(/[^\p{L}\p{N}. -]+/gu, '-').replace(/^[-. ]+|[-. ]+$/g, '').slice(0, 60);
  const dir = path.join(root, SHOTS_FOLDER);
  await fsp.mkdir(dir, { recursive: true });
  const data = Buffer.from(String(picture).slice(m[0].length), 'base64');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1]; const name = `${label} ${stamp}${site ? ` ${site}` : ''}`;
  for (let n = 1; n <= 1000; n++) {
    const to = path.join(dir, `${name}${n > 1 ? ` (${n})` : ''}.${ext}`);
    // The name itself, not what a link of that name points to: a broken link looks free, and then macOS and Linux refuse
    // the file while Windows writes it to wherever the link points.
    if (await fsp.lstat(to).catch(() => null)) continue;
    try { await fsp.writeFile(to, data, { flag: 'wx' }); return to; } catch (e) { if (e.code !== 'EEXIST') throw e; } // (two at once)
  }
  throw new Error(`No free name for ${name}.${ext} in ${dir}`);
}

// A free name for `to`: "name (2).ext" and so on when it is taken (nothing here is ever replaced).
function freeName(to) {
  const ext = path.extname(to);
  const stem = to.slice(0, to.length - ext.length);
  let out = to;
  for (let n = 2; fs.existsSync(out) && n < 1000; n++) out = `${stem} (${n})${ext}`;
  return out;
}
// A file that is open in another program (Windows keeps it locked) stays where it is: { from, to, error } in the list.
async function moveInto(from, to, moved) {
  const dest = freeName(to);
  try {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.rename(from, dest);
    moved.push({ from, to: dest });
  } catch (e) { moved.push({ from, to: dest, error: e.code || e.message }); }
}
// Everything in folder `dir` into `into`, one by one (a folder that is there already is merged), then `dir` goes.
async function mergeInto(dir, into, moved) {
  let ents = [];
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { moved.push({ from: dir, to: into, error: e.code || e.message }); return; }
  for (const e of ents) {
    const from = path.join(dir, e.name);
    const to = path.join(into, e.name);
    if (e.isDirectory() && fs.existsSync(to) && fs.statSync(to).isDirectory()) await mergeInto(from, to, moved);
    else await moveInto(from, to, moved);
  }
  await fsp.rmdir(dir).catch(() => {});
}

// Once per folder: what earlier versions (and models that made their own folders) left there goes where it belongs.
// Loose files go to their kind folder; images\, videos\, media\images\ and the like into the proper folder (images\ is
// renamed Images\); a folder of the AI's own making goes into Projects. Nothing is replaced (a name that is taken gets
// " (2)") and nothing is deleted but emptied folders. Returns the moves, for the log ({ from, to, error? }: one that
// failed, a file open in another program, stays where it was).
export async function tidyWorkFolders(root = outputRoot()) {
  const moved = [];
  let ents = [];
  try { ents = await fsp.readdir(root, { withFileTypes: true }); } catch { return moved; }
  for (const e of ents) {
    const from = path.join(root, e.name);
    if (KEEP_AT_ROOT.test(e.name)) continue;
    if (e.isFile()) { await moveInto(from, path.join(root, kindOf(e.name), e.name), moved); continue; }
    if (!e.isDirectory()) continue;
    const kind = folderFor(e.name);
    if (kind === e.name) continue; // already one of the folders
    if (e.name.toLowerCase() === 'media') {
      // The media tools' old folder: media\images, media\sounds… and files.
      let kids = [];
      try { kids = await fsp.readdir(from, { withFileTypes: true }); } catch (err) { moved.push({ from, to: root, error: err.code || err.message }); continue; }
      for (const c of kids) {
        const cf = path.join(from, c.name);
        const ck = c.isDirectory() ? folderFor(c.name) : kindOf(c.name);
        if (c.isDirectory() && !ck) await moveInto(cf, path.join(root, 'Projects', c.name), moved);
        else if (c.isDirectory()) await mergeInto(cf, path.join(root, ck), moved);
        else await moveInto(cf, path.join(root, ck, c.name), moved);
      }
      await fsp.rmdir(from).catch(() => {});
      continue;
    }
    if (!kind) { await moveInto(from, path.join(root, 'Projects', e.name), moved); continue; }
    // (looked up now, not at the start: on Linux a loose picture may have made an Images beside this images meanwhile)
    if (kind.toLowerCase() === e.name.toLowerCase() && !(await fsp.readdir(root).catch(() => [])).includes(kind)) {
      // images -> Images: the same folder on Windows and macOS, so it is renamed (by way of a free name).
      const step = `${from}.renaming-${Date.now().toString(36)}`;
      try {
        await fsp.rename(from, step);
        await fsp.rename(step, path.join(root, kind));
        moved.push({ from, to: path.join(root, kind) });
      } catch (err) {
        if (fs.existsSync(step)) await fsp.rename(step, from).catch(() => {}); // as it was
        moved.push({ from, to: path.join(root, kind), error: err.code || err.message });
      }
      continue;
    }
    await mergeInto(from, path.join(root, kind), moved);
  }
  return moved;
}

// ------------------------------------------------------------------ scratchpad
export { SCRATCH_RULE, SCRATCH_RULE_LEAN, outputLine, scratchPath, mapScratch, commandScratch, shortScratch } from '../public/scratchpad.js';
// Scratchpad\<chat id> in the Comedy Harness folder (dataDir is kept for the callers; the scratchpads were in
// dataDir\scratch until 2026-12-07, and moveOldScratch brings them over).
export const scratchRoot = (dataDir) => process.env.COMEDY_SCRATCH_DIR || path.join(outputRoot(), 'Scratchpad');
// The scratchpads of the data folder's old place (DATA\scratch) into Scratchpad, each chat's folder as it is (one
// that is there already is merged). Returns the moves.
export async function moveOldScratch(dataDir) {
  const old = path.join(dataDir, 'scratch');
  const moved = [];
  let ents = [];
  try { ents = await fsp.readdir(old, { withFileTypes: true }); } catch { return moved; }
  const root = scratchRoot(dataDir);
  if (path.resolve(old) === path.resolve(root)) return moved;
  for (const e of ents) {
    const from = path.join(old, e.name);
    const to = path.join(root, e.name);
    if (e.isDirectory() && fs.existsSync(to)) await mergeInto(from, to, moved);
    else await moveInto(from, to, moved);
  }
  await fsp.rmdir(old).catch(() => {});
  return moved;
}
export const scratchDir = (dataDir, sessionId) => scratchDirOf(scratchRoot(dataDir), sessionId);
const safeId = (id) => String(id || '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80) || 'default';

// What is in a chat's scratchpad: [{ name, path, size, mtime }] (newest first, at most `max`).
export async function listScratch(dir, max = 200) {
  const out = [];
  const walk = async (d, rel) => {
    let ents = [];
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (out.length >= max) return;
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full, rel ? `${rel}/${e.name}` : e.name);
      else if (e.isFile()) { try { const st = await fsp.stat(full); out.push({ name: rel ? `${rel}/${e.name}` : e.name, path: full, size: st.size, mtime: st.mtimeMs }); } catch { /* gone */ } }
    }
  };
  await walk(dir, '');
  return out.sort((a, b) => b.mtime - a.mtime);
}
export async function clearScratch(dir) { await fsp.rm(dir, { recursive: true, force: true }); }

// ------------------------------------------------------------------ chat notes (context.md in the chat's scratchpad)
// What a chat is about, kept as a file next to its drafts, so it survives compaction and other chats can read it.
export const NOTES_FILE = 'context.md';
export const NOTES_TEMPLATE = `# Chat context

## Goal

## What the user wants

## Decisions

## Where things are

## State and next steps
`;
const noComments = (t) => String(t).replace(/<!--[\s\S]*?-->/g, '');
// The lines under a heading (`## Goal`), up to the next heading.
function sectionLines(text, heading) {
  const lines = noComments(text).replace(/\r\n?/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (at < 0) return [];
  const out = [];
  for (const l of lines.slice(at + 1)) {
    const t = l.trim();
    if (/^#{1,6}\s/.test(t)) break;
    if (t) out.push(t);
  }
  return out;
}
// A chat's notes: text (cut to `max` characters, keeping the start), when it changed, and what else is in the folder
// (newest first, at most 30: what the chat made, for "the file we made last time").
export async function readChatNotes(dir, { max = 12000 } = {}) {
  const file = path.join(dir, NOTES_FILE);
  let text = ''; let mtime = 0; let size = 0;
  try { const st = await fsp.stat(file); mtime = st.mtimeMs; size = st.size; text = await fsp.readFile(file, 'utf8'); } catch { /* no notes yet */ }
  if (text.length > max) text = `${text.slice(0, max)}\n…(cut: the file is longer)`;
  const files = (await listScratch(dir, 40)).filter((f) => f.name !== NOTES_FILE).slice(0, 30).map((f) => f.name);
  return { path: file, text, mtime, size, files };
}
// Writes the notes through a temp file and a rename, so a reader never sees half of them. onlyIfMissing keeps the
// notes a chat already wrote (the page asks for it when a chat opens); a copy that is still the template is written over.
export async function writeChatNotes(dir, text, { onlyIfMissing = false } = {}) {
  const file = path.join(dir, NOTES_FILE);
  const body = String(text ?? '');
  const norm = (t) => String(t).replace(/\r\n?/g, '\n').trim();
  if (onlyIfMissing) {
    let old = '';
    try { old = await fsp.readFile(file, 'utf8'); } catch { /* none yet */ }
    if (old.trim() && norm(old) !== norm(NOTES_TEMPLATE)) return { path: file, written: false };
  }
  await fsp.mkdir(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  try { await fsp.writeFile(tmp, body, 'utf8'); await fsp.rename(tmp, file); }
  catch (e) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
  return { path: file, written: true };
}
// True when there is something to read: not only the template's headings and HTML comments.
export function hasNotes(text) {
  return noComments(text).split('\n').some((l) => { const t = l.trim(); return t && !/^#{1,6}\s/.test(t); });
}
// A short "what was this chat about" for a list: the goal first, then the state, or else the first lines written.
export function notesExcerpt(text, max = 400) {
  const src = noComments(text).replace(/\r\n?/g, '\n');
  if (!hasNotes(src)) return '';
  const flat = (lines) => lines.join(' ').replace(/\s+/g, ' ').trim();
  const goal = flat(sectionLines(src, 'Goal'));
  const state = flat(sectionLines(src, 'State and next steps'));
  let out = goal ? `Goal: ${goal}${state ? ` State: ${state}` : ''}` : flat(src.split('\n').filter((l) => { const t = l.trim(); return t && !/^#{1,6}\s/.test(t); }));
  out = out.replace(/\s+/g, ' ').trim();
  const cap = Math.max(1, Number(max) || 0);
  return out.length > cap ? `${out.slice(0, cap - 1).trimEnd()}…` : out;
}
// At startup: scratchpads of chats that are gone (deleted chats), left a week, are removed.
export async function sweepScratch(dataDir, liveIds, { olderThanMs = 7 * 864e5 } = {}) {
  const root = scratchRoot(dataDir);
  const live = new Set([...liveIds].map(safeId));
  let removed = 0;
  let ents = [];
  try { ents = await fsp.readdir(root, { withFileTypes: true }); } catch { return 0; }
  for (const e of ents) {
    if (!e.isDirectory() || live.has(e.name) || safeId(e.name) !== e.name) continue; // ("My Drafts" is no chat's: somebody made it)
    const full = path.join(root, e.name);
    // (a folder's own date stays when a file in it is written again: what is being worked on is not old)
    try { if (Date.now() - Math.max((await fsp.stat(full)).mtimeMs, (await listScratch(full, 5000))[0]?.mtime || 0) < olderThanMs) continue; await fsp.rm(full, { recursive: true, force: true }); removed++; } catch { /* in use */ }
  }
  return removed;
}
// "Keep": copy a scratchpad file to where finished files go (the project folder, or the Comedy Harness folder's kind
// folder), never over an existing file.
export async function keepScratch(file, { dir, workspace } = {}) {
  const src = path.resolve(String(file || ''));
  if (!dir || !inside(dir, src)) throw new Error('not a scratchpad file');
  const base = workspace || path.join(outputRoot(), kindOf(src));
  const name = path.basename(src);
  let to = path.join(base, name);
  for (let n = 2; fs.existsSync(to) && n < 1000; n++) to = path.join(base, `${path.basename(name, path.extname(name))} (${n})${path.extname(name)}`);
  await fsp.mkdir(path.dirname(to), { recursive: true });
  await fsp.copyFile(src, to, fs.constants.COPYFILE_EXCL);
  return to;
}
