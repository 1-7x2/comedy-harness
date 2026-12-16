// Words and paths of the system Comedy Harness runs on (state.info.platform: win32, darwin or linux). Which keyboard you
// have is another question: public/keys.js.
const WIN = 'win32';
const WORDS = {
  win32: { files: 'File Explorer', name: 'Windows', path: 'C:\\projects\\app', installs: 'winget' },
  darwin: { files: 'Finder', name: 'macOS', path: '/Users/ada/projects/app', installs: 'brew' },
  linux: { files: 'Files', name: 'Linux', path: '/home/ada/projects/app', installs: 'apt' },
};
export const osWords = (platform) => WORDS[platform] || WORDS.linux;
// The system a full path belongs to.
export const systemOf = (p) => (/^(?:[A-Za-z]:|\\\\)/.test(p) ? WIN : /^\/(?:Users|Volumes|Applications|private)\//.test(p) ? 'darwin' : 'linux');
export const hasWsl = (platform) => platform === WIN; // Linux inside Windows
// A folder or file in a project, written the way its system needs ("src/pages/" in C:\app → C:\app\src\pages). A project
// on another computer (ssh://, wsl://, docker://) has forward slashes, also from Windows.
export function joinIn(folder, rel, platform) {
  const there = /^(?:ssh|wsl|docker):/i.test(folder); const sep = platform === WIN && !there ? '\\' : '/';
  const inside = String(rel || '').replace(sep === '\\' ? /[\\/]+/g : /\/+/g, sep).replace(/^[\\/]+|[\\/]+$/g, '');
  const base = String(folder || '').replace(sep === '\\' ? /[\\/]+$/ : /\/+$/, '');
  return inside ? `${base}${sep}${inside}` : base || sep;
}
