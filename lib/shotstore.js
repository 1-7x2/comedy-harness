// The screenshots a chat keeps, moved out of server.js: saving one, and deleting those of a deleted chat or an old one.
import fs from 'node:fs';
import path from 'node:path';
import { keepScreenshot } from './workfolders.js';
import { imageSize } from './zip.js';

export function createShotStore({ dataDir, logLine, registerMedia, sharedFoldersMine }) {
  // Screenshots the AI took (computer use's screenshot and zoom, screen_capture) are saved for the chat's picture cards:
  // DATA/screenshots/<chat>, the newest 300 in all, gone when their chat is deleted. The user's own copy is in
  // Documents\Comedy Harness\Screenshots (keepShot), where the card's "Show in Folder" goes; never in a project.
  const SHOT_DIR = path.join(dataDir, 'screenshots');
  const shotChat = (id) => String(id || 'other').replace(/[^\w-]/g, '').slice(0, 80) || 'other';
  async function saveShot(dataUrl, chatId, label = 'Screenshot') {
    const m = /^data:image\/(png|jpeg);base64,/.exec(String(dataUrl || ''));
    if (!m) return null;
    try {
      const buf = Buffer.from(String(dataUrl).slice(m[0].length), 'base64');
      const dir = path.join(SHOT_DIR, shotChat(chatId));
      fs.mkdirSync(dir, { recursive: true });
      const d = new Date(); const two = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
      const ext = m[1] === 'jpeg' ? 'jpg' : 'png';
      let file = path.join(dir, `${label} ${stamp}.${ext}`);
      for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${label} ${stamp} (${i}).${ext}`);
      fs.writeFileSync(file, buf);
      registerMedia(file);
      pruneShots();
      const size = imageSize(buf);
      const own = await keepShot(dataUrl, label);
      return { kind: 'image', path: own || file, ...(own ? { preview: file } : {}), name: path.basename(own || file), mime: `image/${m[1]}`, size: buf.length, ...(size ? { width: size.w, height: size.h } : {}) };
    } catch { return null; }
  }
  // Every picture of the screen or of a page that a model takes, in Documents\Comedy Harness\Screenshots
  // (lib/workfolders.js keepScreenshot). Only from the app's own data folder: a test copy leaves the user's folders alone.
  async function keepShot(picture, label = 'Screenshot', where = '') {
    if (!sharedFoldersMine()) return '';
    try { const file = await keepScreenshot(picture, { label, where }); if (file) registerMedia(file); return file; }
    catch (e) { logLine('errors.log', `screenshot not kept: ${e.message}`); return ''; }
  }
  // A tool's answer with its picture kept there, and the model told where (to hand it over when the user asks for it).
  async function withShotKept(out, label) {
    const picture = out?.meta?.image || out?.meta?.browserState?.screenshot;
    if (!picture || typeof out !== 'object') return out;
    let where = ''; try { where = new URL(out.meta.browserState?.url || '').hostname.replace(/^www\./, ''); } catch { /* not a page */ }
    const file = await keepShot(picture, label, where);
    return file ? { ...out, text: `${out.text ?? ''}\n\n(Saved as ${file})`, meta: { ...out.meta, savedShot: file } } : out;
  }
  function pruneShots(keep = 300) {
    try {
      const all = [];
      for (const c of fs.readdirSync(SHOT_DIR)) {
        const dir = path.join(SHOT_DIR, c);
        try { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); all.push({ p, t: fs.statSync(p).mtimeMs }); } } catch { /* not a folder */ }
      }
      if (all.length <= keep) return;
      all.sort((a, b) => b.t - a.t);
      for (const { p } of all.slice(keep)) fs.rmSync(p, { force: true });
    } catch { /* nothing to tidy */ }
  }
  const dropShots = (chatId) => fs.promises.rm(path.join(SHOT_DIR, shotChat(chatId)), { recursive: true, force: true }).catch(() => {});

  return { dropShots, saveShot, withShotKept };
}
