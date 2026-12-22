// Opening a folder or a file in an editor, moved out of server.js: the editors found on this computer, and starting one.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { outputRoot } from './workfolders.js';
import { findOnPath } from './lsp.js';
import { detectIdes } from './ideconnect.js';
import { revealLocal } from './reveal.js';

export function createOpenIde({ getSettings, resolveIn, saveSettings }) {
  // The editors Open in can use (the project panel): the IDEs found on this PC that have a command to open a folder
  // with (lib/ideconnect.js detectIdes; the VS Code family and Zed), and the system's file manager. Found again every
  // 5 minutes at most.
  let editorCache = null;
  async function editorTargets(force = false) {
    if (!force && editorCache && Date.now() - editorCache.at < 300000) return editorCache.list;
    const found = await detectIdes({ probe: true }).catch(() => []);
    const list = found.filter((t) => t.detected && t.cli && ['vscode', 'zed'].includes(t.family)).map((t) => ({ id: t.id, name: t.name, cli: t.cli }));
    list.push({ id: 'explorer', name: process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'File Explorer' : 'Files', cli: '' });
    editorCache = { at: Date.now(), list };
    return list;
  }

  // Open a folder or a file in an editor, or show it in the file manager (the project panel's Open in, /ide in the
  // terminal). COMEDY_NO_REVEAL=1 (tests) reports the choice without launching anything.
  async function openIde({ folder, target = 'auto', file, line, col, editor } = {}) {
    const dry = process.env.COMEDY_NO_REVEAL === '1';
    // The project panel's Open in: an editor from the ones found on this PC (editorTargets), by its id.
    if (editor && typeof folder === 'string' && folder && fs.existsSync(folder)) {
      const t = (await editorTargets()).find((x) => x.id === editor);
      if (!t) return { error: 'That editor wasn’t found on this PC.' };
      const dir = path.resolve(folder);
      if (!t.cli) { if (!dry) revealLocal(dir, { isDir: true }); return { ok: true, launched: t.name, folder: dir }; }
      if (dry) return { ok: true, launched: t.name, folder: dir };
      const ok = await new Promise((resolve) => {
        try {
          // A .cmd runs only through cmd.exe: the whole line is quoted for it (paths with spaces, "Epik Project").
          const viaShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(t.cli);
          const ch = viaShell ? spawn(`"${t.cli}" "${dir.replace(/"/g, '')}"`, { shell: true, detached: true, windowsHide: true, stdio: 'ignore' })
            : spawn(t.cli, [dir], { detached: true, windowsHide: true, stdio: 'ignore' });
          ch.on('error', () => resolve(false)); ch.unref(); setTimeout(() => resolve(true), 250);
        } catch { resolve(false); }
      });
      if (ok && editor !== getSettings().openInEditor) { getSettings().openInEditor = editor; saveSettings().catch(() => {}); }
      return ok ? { ok: true, launched: t.name, folder: dir } : { error: `${t.name} didn’t start.` };
    }
    // A file at a line (a file:line link in an answer, "Open in Editor"): VS Code or Antigravity with --goto, on every
    // OS the same; with neither, the file is shown in its folder.
    if (typeof file === 'string' && file && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const at = `${path.resolve(file)}${Number(line) > 0 ? `:${Math.floor(Number(line))}${Number(col) > 0 ? `:${Math.floor(Number(col))}` : ''}` : ''}`;
      const editors = target === 'vscode' ? ['code'] : target === 'antigravity' ? ['antigravity'] : ['code', 'antigravity'];
      if (dry) {
        const found = editors.find((c) => !!findOnPath(c));
        return { ok: true, launched: found || 'explorer', file: at };
      }
      const run = (cmd) => new Promise((resolve) => {
        try {
          // Windows: the editors are .cmd files, which Node runs only through cmd.exe, so the path is quoted for it
          // (spaces and all: "Epik Project"); elsewhere it goes as one argument with no shell.
          const win = process.platform === 'win32';
          const ch = spawn(cmd, ['--goto', win ? `"${at.replace(/"/g, '')}"` : at], { detached: true, windowsHide: true, stdio: 'ignore', shell: win });
          ch.on('error', () => resolve(false)); ch.unref(); setTimeout(() => resolve(true), 250);
        } catch { resolve(false); }
      });
      for (const c of editors) if (await run(c)) return { ok: true, launched: c, file: at };
      revealLocal(path.resolve(file));
      return { ok: true, launched: 'explorer', file: at };
    }
    // The Comedy Harness folder (lib/workfolders.js) is made the first time Settings opens it.
    if (!dry && target === 'explorer' && typeof folder === 'string' && folder && path.resolve(folder) === path.resolve(outputRoot())) { try { fs.mkdirSync(outputRoot(), { recursive: true }); } catch { /* opens the fallback below */ } }
    const dir = folder && fs.existsSync(folder) ? path.resolve(folder) : resolveIn(getSettings().defaultWorkspace, '.');
    const candidates = target === 'explorer' ? [] : target === 'vscode' ? ['code']
      : target === 'antigravity' ? ['antigravity', 'agy']
      : ['antigravity', 'agy', 'code'];
    if (dry) {
      const found = candidates.find((c) => !!findOnPath(c));
      return { ok: true, launched: found || 'explorer', folder: dir };
    }
    const trySpawn = (cmd, args) => new Promise((resolve) => {
      try {
        const ch = spawn(cmd, args, { detached: true, windowsHide: true, stdio: 'ignore', shell: process.platform === 'win32' });
        ch.on('error', () => resolve(false));
        ch.unref();
        setTimeout(() => resolve(true), 200);
      } catch { resolve(false); }
    });
    if (target === 'explorer') {
      if (process.platform === 'win32') revealLocal(dir);
      else if (process.platform === 'darwin') await trySpawn('open', [dir]);
      else await trySpawn('xdg-open', [dir]);
      return { ok: true, launched: 'explorer', folder: dir };
    }
    for (const c of candidates) {
      // (through cmd.exe on Windows, so a folder with a space, "Epik Project", is quoted to stay one argument)
      if (await trySpawn(c, [process.platform === 'win32' ? `"${dir.replace(/"/g, '')}"` : dir])) return { ok: true, launched: c, folder: dir };
    }
    if (process.platform === 'win32') revealLocal(dir);
    return { ok: true, launched: 'explorer', folder: dir };
  }

  return { editorTargets, openIde };
}
