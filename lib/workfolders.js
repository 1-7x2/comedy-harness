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
export const WORK_FOLDERS = ['Projects', 'Images', 'Spritesheets', 'Sounds', 'Videos', 'Documents', '3D', 'Scratchpad'];
export const KIND_FOLDERS = WORK_FOLDERS.filter((k) => k !== 'Scratchpad');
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
  sprite: 'Spritesheets', sprites: 'Spritesheets', spritesheet: 'Spritesheets', spritesheets: 'Spritesheets', 'sprite-sheets': 'Spritesheets', sprite_sheets: 'Spritesheets', 'sprite sheets': 'Spritesheets', tilesets: 'Spritesheets', scratch: 'Scratchpad', scratchpad: 'Scratchpad', drafts: 'Scratchpad' };
// A picture named like a sprite sheet goes in Spritesheets rather than Images.
const SPRITE_NAME = /sprite|tile ?set|tile ?sheet|atlas/i;
const folderFor = (name) => WORK_FOLDERS.find((k) => k.toLowerCase() === String(name).toLowerCase()) || ALIAS[String(name).toLowerCase()] || null;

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
export const AGENTS_MD = `# Comedy Harness folder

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

// Makes the folders that are missing and AGENTS.md when it isn't there (an edited one stays as it is).
export async function ensureWorkFolders(root = outputRoot()) {
  for (const k of WORK_FOLDERS) await fsp.mkdir(path.join(root, k), { recursive: true });
  try { await fsp.writeFile(path.join(root, 'AGENTS.md'), AGENTS_MD.replace(/\n/g, os.EOL), { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return { root, folders: WORK_FOLDERS.map((k) => path.join(root, k)) };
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
  const names = new Set(ents.map((e) => e.name));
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
    if (kind.toLowerCase() === e.name.toLowerCase() && !names.has(kind)) {
      // images -> Images: the same folder on Windows and macOS, so it is renamed (by way of a free name).
      const step = `${from}.renaming-${Date.now().toString(36)}`;
      try {
        await fsp.rename(from, step);
        await fsp.rename(step, path.join(root, kind));
        moved.push({ from, to: path.join(root, kind) });
        names.add(kind);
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
// At startup: scratchpads of chats that are gone (deleted chats), left a week, are removed.
export async function sweepScratch(dataDir, liveIds, { olderThanMs = 7 * 864e5 } = {}) {
  const root = scratchRoot(dataDir);
  const live = new Set([...liveIds].map(safeId));
  let removed = 0;
  let ents = [];
  try { ents = await fsp.readdir(root, { withFileTypes: true }); } catch { return 0; }
  for (const e of ents) {
    if (!e.isDirectory() || live.has(e.name)) continue;
    const full = path.join(root, e.name);
    try { if (Date.now() - (await fsp.stat(full)).mtimeMs < olderThanMs) continue; await fsp.rm(full, { recursive: true, force: true }); removed++; } catch { /* in use */ }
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
