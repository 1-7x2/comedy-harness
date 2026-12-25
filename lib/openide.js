// Opening a folder or a file in an editor, moved out of server.js: the editors found on this computer, and starting one.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { outputRoot } from './workfolders.js';
import { findOnPath } from './lsp.js';
import { detectIdes } from './ideconnect.js';
import { revealLocal } from './reveal.js';

const ANTIGRAVITY = ['antigravity-ide', 'antigravity']; // the editor's command: its name since 2026, and the one before
// (detect and reveal: the checks give their own)
export function createOpenIde({ getSettings, resolveIn, saveSettings, detect = detectIdes, reveal = revealLocal }) {
  // The editors Open in can use (the project panel): the IDEs found on this PC that have a command to open a folder
  // with (lib/ideconnect.js detectIdes; the VS Code family and Zed), and the system's file manager. Found again every
  // 5 minutes at most.
  let editorCache = null;
  async function editorTargets(force = false) {
    if (!force && editorCache && Date.now() - editorCache.at < 300000) return editorCache.list;
    const found = await detect({ probe: true }).catch(() => []);
    const list = found.filter((t) => t.detected && t.cli && ['vscode', 'zed'].includes(t.family)).map((t) => ({ id: t.id, name: t.name, cli: t.cli }));
    list.push({ id: 'explorer', name: process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'File Explorer' : 'Files', cli: '' });
    editorCache = { at: Date.now(), list };
    return list;
  }

  // Starts an editor without waiting for it; false when it didn't start. A .cmd runs only through cmd.exe, so the whole
  // line is quoted for it (paths with spaces, "Epik Project"); anything else gets its arguments with no shell.
  const start = (cli, args) => new Promise((resolve) => {
    try {
      const opts = { detached: true, windowsHide: true, stdio: 'ignore' };
      const viaShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli);
      const ch = viaShell ? spawn([cli, ...args].map((a) => `"${a.replace(/"/g, '')}"`).join(' '), { ...opts, shell: true }) : spawn(cli, args, opts);
      ch.on('error', () => resolve(false)); ch.unref(); setTimeout(() => resolve(true), 250);
    } catch { resolve(false); }
  });
  // The first of these editors that is really here and started: on the PATH, or where the app found it installed. One
  // that is nowhere is skipped, never tried by its name: on Windows cmd.exe takes any name, opens nothing, and that
  // counted as opened. (Not agy: that is Antigravity's agent for the terminal now.)
  const IDE_OF = { code: 'vscode' };
  async function startFirst(names, args) {
    for (const name of names) {
      const cli = findOnPath(name) || (await editorTargets()).find((t) => t.id === (IDE_OF[name] || name))?.cli;
      if (cli && await start(cli, args)) return name;
    }
    return '';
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
      if (!t.cli) { if (!dry) reveal(dir, { isDir: true }); return { ok: true, launched: t.name, folder: dir }; }
      if (dry) return { ok: true, launched: t.name, folder: dir };
      const ok = await start(t.cli, [dir]);
      if (ok && editor !== getSettings().openInEditor) { getSettings().openInEditor = editor; saveSettings().catch(() => {}); }
      return ok ? { ok: true, launched: t.name, folder: dir } : { error: `${t.name} didn’t start.` };
    }
    // A file at a line (a file:line link in an answer, "Open in Editor"): VS Code or Antigravity with --goto, on every
    // OS the same; with neither, the file is shown in its folder.
    if (typeof file === 'string' && file && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const at = `${path.resolve(file)}${Number(line) > 0 ? `:${Math.floor(Number(line))}${Number(col) > 0 ? `:${Math.floor(Number(col))}` : ''}` : ''}`;
      const editors = target === 'vscode' ? ['code'] : target === 'antigravity' ? ANTIGRAVITY : ['code', ...ANTIGRAVITY];
      if (dry) {
        const found = editors.find((c) => !!findOnPath(c));
        return { ok: true, launched: found || 'explorer', file: at };
      }
      const opened = await startFirst(editors, ['--goto', at]);
      if (opened) return { ok: true, launched: opened, file: at };
      reveal(path.resolve(file));
      return { ok: true, launched: 'explorer', file: at };
    }
    // The Comedy Harness folder (lib/workfolders.js) is made the first time Settings opens it.
    if (!dry && target === 'explorer' && typeof folder === 'string' && folder && path.resolve(folder) === path.resolve(outputRoot())) { try { fs.mkdirSync(outputRoot(), { recursive: true }); } catch { /* opens the fallback below */ } }
    const dir = folder && fs.existsSync(folder) ? path.resolve(folder) : resolveIn(getSettings().defaultWorkspace, '.');
    const candidates = target === 'explorer' ? [] : target === 'vscode' ? ['code'] : target === 'antigravity' ? ANTIGRAVITY : [...ANTIGRAVITY, 'code'];
    if (dry) {
      const found = candidates.find((c) => !!findOnPath(c));
      return { ok: true, launched: found || 'explorer', folder: dir };
    }
    const opened = await startFirst(candidates, [dir]);
    if (opened) return { ok: true, launched: opened, folder: dir };
    reveal(dir, { isDir: true });
    return { ok: true, launched: 'explorer', folder: dir };
  }

  return { editorTargets, openIde };
}
