// Files a message names without "@", found in the working folder. Moved out of server.js.
import fs from 'node:fs';
import path from 'node:path';
import { skipDirReason } from './scan.js';

export function createNamedFiles({ insideDir }) {
  // "math.js has a bug in add" means the math.js in the working folder, but gemma4:e4b took it for the mathjs library
  // and searched the web. The names in a message that are files in the working folder (an exact relative path, or a
  // file name found anywhere in the project, skipping generated folders) go with the message as a note.
  const NAMED_FILE_RE = /(?:^|[\s"'`(\[<])((?:[\w.-]+[\\/])*[\w.-]*[A-Za-z0-9_-]\.[A-Za-z][A-Za-z0-9]{0,7})(?=$|[\s"'`)\]>,;:!?]|\.(?:\s|$))/g;
  function namedFiles(ws, text) {
    if (!ws || !fs.existsSync(ws)) return [];
    const root = path.resolve(ws);
    const names = [...new Set([...String(text || '').matchAll(NAMED_FILE_RE)].map((m) => m[1].replace(/\\/g, '/')).filter((n) => !/^(?:https?|www)\b|^\d+(\.\d+)+$/i.test(n) && !/^[\w-]+\.(com|org|net|io|ai|dev|app|co|uk|de|id|jp)$/i.test(n)))].slice(0, 12);
    if (!names.length) return [];
    const found = new Map(); // name -> [relative paths]
    const want = new Map(names.map((n) => [path.basename(n).toLowerCase(), n]));
    for (const n of names) { const full = path.resolve(root, n); if (insideDir(root, full) && fs.existsSync(full) && fs.statSync(full).isFile()) found.set(n, [n]); }
    let seen = 0;
    const walk = (dir, depth) => {
      if (depth > 6 || seen > 4000) return;
      let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (seen++ > 4000) return;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (!e.name.startsWith('.') && !skipDirReason(dir, e.name)) walk(full, depth + 1); continue; }
        const n = want.get(e.name.toLowerCase());
        if (!n || found.get(n)?.length >= 3 || (found.has(n) && found.get(n)[0] === n)) continue;
        found.set(n, [...(found.get(n) || []), path.relative(root, full).split(path.sep).join('/')]);
      }
    };
    if (names.some((n) => !found.has(n))) walk(root, 0);
    return [...found].map(([name, paths]) => ({ name, paths }));
  }

  return { namedFiles };
}
