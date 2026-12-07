// The AI's own places, both outside the user's projects:
// - The Comedy Harness folder (Documents\Comedy Harness): where finished files go when a chat has no project folder.
//   One subfolder per kind of file (Images, Documents, Videos, Sounds, 3D) and Projects\<name> for apps. Every AI is
//   told about it, and a file written loose in it (or in a folder of the AI's own making there) is put in the right
//   subfolder, so the folder doesn't fill up with images\, media\, videos\ and stray files (as it did before).
// - The scratchpad: one private folder per chat in the app's data folder (DATA\scratch\<chat id>) for drafts, test
//   renders and temporary scripts. Models write "scratchpad/name.ext"; the page and the CLI turn that into the full
//   path before the call runs, and the folder is an allowed folder for that chat's calls (like an added folder), so it
//   needs no approval. Only the finished file goes to the user. Antigravity keeps a per-conversation scratch folder
//   outside the workspace the same way (asked Gemini how its own works, 2026-12-06).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scratchDirOf } from '../public/scratchpad.js';

export const outputRoot = () => process.env.COMEDY_OUTPUT_DIR || path.join(os.homedir(), 'Documents', 'Comedy Harness');

// Kind folders and the file types that go in each. Projects holds whole apps (a folder per app).
export const KIND_FOLDERS = ['Images', 'Documents', 'Videos', 'Sounds', '3D', 'Projects'];
const KIND_EXT = {
  Images: 'png jpg jpeg gif webp bmp ico svg tif tiff avif heic',
  Videos: 'mp4 webm mov mkv avi m4v',
  Sounds: 'wav mp3 ogg flac m4a aac opus mid midi',
  '3D': 'glb gltf obj stl fbx ply usdz 3mf',
  Documents: 'docx doc pptx ppt xlsx xls csv pdf md txt rtf odt ods odp html htm json',
};
const EXT_KIND = new Map(Object.entries(KIND_EXT).flatMap(([k, v]) => v.split(' ').map((e) => [e, k])));
// Old names for the same folders (media\images was the media tools' folder; images\ and videos\ came from models).
const ALIAS = { image: 'Images', images: 'Images', pictures: 'Images', picture: 'Images', icons: 'Images', video: 'Videos', videos: 'Videos', sound: 'Sounds', sounds: 'Sounds', audio: 'Sounds', music: 'Sounds', '3d': '3D', models: '3D', documents: 'Documents', docs: 'Documents', office: 'Documents', projects: 'Projects', apps: 'Projects' };

export const kindOf = (file) => EXT_KIND.get(path.extname(String(file || '')).slice(1).toLowerCase()) || 'Documents';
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
  const first = parts.length > 1 ? (KIND_FOLDERS.find((k) => k.toLowerCase() === parts[0].toLowerCase()) || ALIAS[parts[0].toLowerCase()]) : null;
  if (first) return path.join(root, first, ...parts.slice(1));
  if (parts.length === 1) return path.join(root, kindOf(full), parts[0]);
  return path.join(root, 'Projects', ...parts);
}

// ------------------------------------------------------------------ scratchpad
export { SCRATCH_RULE, SCRATCH_RULE_LEAN, outputLine, scratchPath, mapScratch, commandScratch, shortScratch } from '../public/scratchpad.js';
export const scratchRoot = (dataDir) => path.join(dataDir, 'scratch');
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
