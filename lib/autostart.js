// "Start at Login" on Linux: a small file in ~/.config/autostart, which GNOME, KDE and the other desktops read when you
// sign in. (Windows and macOS have their own list: electron/desktop.js.) The uninstaller removes it (lib/setup/uninstall.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARK = 'X-Comedy-Harness=login';
export const autostartFile = (env = process.env, home = os.homedir()) => path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'autostart', 'comedy-harness.desktop');
// One word of an Exec line (the Desktop Entry specification): in quotes, with \ " ` $ escaped, and % doubled. The file's
// own escaping comes on top, so a backslash is written twice more.
const word = (s) => `"${String(s).replace(/(["`$\\])/g, '\\$1').replace(/\\/g, '\\\\').replace(/%/g, '%%')}"`;
export const autostartText = ({ exec, args = [] }) => ['[Desktop Entry]', 'Type=Application', 'Name=Comedy Harness', `Exec=${[exec, ...args].map(word).join(' ')}`, 'Icon=comedy-harness', 'Terminal=false', 'X-GNOME-Autostart-enabled=true', MARK, ''].join('\n');

// on: writes the file (again when the app moved); off: removes it, if it is ours. An AppImage starts from its own file,
// not from the folder it unpacks itself to. -> true when something changed
export function setAutostart(on, { exec, args = [], env = process.env, home = os.homedir() } = {}) {
  const file = autostartFile(env, home); let was = null;
  try { was = fs.readFileSync(file, 'utf8'); } catch { /* not there */ }
  if (!on) { if (was === null || !was.includes(MARK)) return false; fs.rmSync(file, { force: true }); return true; }
  const text = autostartText({ exec: env.APPIMAGE || exec, args });
  if (was === text) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text);
  return true;
}
