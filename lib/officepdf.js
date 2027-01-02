// A Word, Excel or PowerPoint file as a PDF that looks as it does in its own program (roadmap item T91): Word, Excel or PowerPoint do it when they
// are on this PC (Windows through the script host every Windows has, macOS through AppleScript), else LibreOffice on every system. null: none is
// here, and create_pdf lays the file out itself (lib/officehtml.js) and says so. Nothing is downloaded, and nothing the user has open is touched.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const OFFICE_KIND = { docx: 'word', doc: 'word', docm: 'word', dotx: 'word', rtf: 'word', odt: 'word', xlsx: 'excel', xls: 'excel', xlsm: 'excel', xlsb: 'excel', ods: 'excel', pptx: 'powerpoint', ppt: 'powerpoint', pptm: 'powerpoint', ppsx: 'powerpoint', odp: 'powerpoint' };
export const OFFICE_NAMES = { word: 'Word', excel: 'Excel', powerpoint: 'PowerPoint' };
const run = (file, args, { timeout = 90000, signal, env } = {}) => new Promise((resolve) => { execFile(file, args, { windowsHide: true, timeout, maxBuffer: 4e6, encoding: 'utf8', ...(signal ? { signal } : {}), ...(env ? { env } : {}) }, (e, out, err) => resolve({ missing: e?.code === 'ENOENT', code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || ''), late: !!e?.killed })); });

// Late bound JScript. (PowerShell and .NET look for Office's type library first, and where that is broken, as on the PC this was built on, they
// fail with "TYPE_E_CANTLOADLIBRARY" although Word itself works.) Macros are off, the file is opened for reading only, and no window comes up.
// PowerPoint is one program for everybody: it is only closed when it had nothing open. Excel stays for a while after Quit, and forgotten ones
// pile up, so endOwn looks after it (the "?" is a password: an old file that has one says it is wrong instead of asking for it): "pid" is the one program that came up when this asked for it.
const SCRIPT = `var a = WScript.Arguments, kind = a(0), from = a(1), to = a(2), app = null, doc = null, had = 0;
function say(s) { try { WScript.Echo(s); } catch (x) {} }
function ids(exe) { var s = {}, e; try { for (e = new Enumerator(GetObject('winmgmts:').ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name='" + exe + "'")); !e.atEnd(); e.moveNext()) s[e.item().ProcessId] = 1; } catch (x) { return null; } return s; }
function start(name, exe) { var was = ids(exe), o = new ActiveXObject(name), now = ids(exe), mine = [], k; if (was && now) { for (k in now) if (!was[k]) mine.push(k); if (mine.length == 1) say('pid ' + mine[0]); } return o; }
try {
  if (kind == 'word') {
    app = start('Word.Application', 'WINWORD.EXE'); app.Visible = false; app.DisplayAlerts = 0; app.AutomationSecurity = 3; say('app ' + app.Version);
    doc = app.Documents.Open(from, false, true, false, '?'); doc.ExportAsFixedFormat(to, 17); doc.Close(false); doc = null; app.Quit(false);
  } else if (kind == 'excel') {
    app = start('Excel.Application', 'EXCEL.EXE'); app.Visible = false; app.DisplayAlerts = false; app.AutomationSecurity = 3; app.AskToUpdateLinks = false; say('app ' + app.Version);
    doc = app.Workbooks.Open(from, 0, true, 5, '?'); doc.ExportAsFixedFormat(0, to); doc.Close(false); doc = null; app.Quit();
  } else {
    app = start('PowerPoint.Application', 'POWERPNT.EXE'); had = app.Presentations.Count; app.AutomationSecurity = 3; say('app ' + app.Version);
    doc = app.Presentations.Open(from, -1, 0, 0); doc.SaveAs(to, 32); doc.Close(); doc = null; if (!had && !app.Presentations.Count) app.Quit();
  }
  say('done');
} catch (e) {
  say('error ' + (e.number & 0xFFFF) + ' ' + e.message); try { if (doc) doc.Close(false); } catch (x) {} try { if (app && kind != 'powerpoint') app.Quit(); } catch (x) {} try { if (app && kind == 'powerpoint' && !had && !app.Presentations.Count) app.Quit(); } catch (x) {} WScript.Quit(1);
}
`;
const PROG = { word: 'Word.Application', excel: 'Excel.Application', powerpoint: 'PowerPoint.Application' };
async function withWindowsOffice(kind, file, to, { signal, exec }) {
  const there = await exec('reg', ['query', `HKCR\\${PROG[kind]}\\CLSID`, '/ve'], { timeout: 8000, signal }); if (there.code !== 0) return null;
  const dir = path.dirname(to); const script = path.join(dir, 'topdf.js'); await fsp.writeFile(script, `\uFEFF${SCRIPT}`, 'utf16le');
  // (the other script host, 32 bits, when this one can't reach a 32-bit Office)
  const root = process.env.SystemRoot || 'C:\\Windows'; let last = ''; let app = ''; let pid = 0;
  try {
    for (const host of [path.join(root, 'System32', 'cscript.exe'), path.join(root, 'SysWOW64', 'cscript.exe')]) {
      const r = await exec(host, ['//nologo', script, kind, file, to], { timeout: 120000, signal }); if (signal?.aborted) throw new Error('stopped'); const said = r.out; app = /^app (\S+)/m.exec(said)?.[1] || app; pid = Number(/^pid (\d+)/m.exec(said)?.[1]) || pid; if (/^done/m.test(said) && fs.existsSync(to)) return { by: OFFICE_NAMES[kind] };
      last = /^error \d+ (.*)/m.exec(said)?.[1]?.trim() || (r.late ? 'it took longer than two minutes' : last); if (app) break; // (it started, so the other host would say the same)
    }
    return { failed: last || `${OFFICE_NAMES[kind]} did not do it`, by: OFFICE_NAMES[kind] };
  } finally { if (pid) await endOwn(EXES[kind], pid, exec); }
}
// The one that was started here, when it is still there after a moment. (Its name is looked at, too: a number can be given again.)
const EXES = { word: 'WINWORD', excel: 'EXCEL', powerpoint: 'POWERPNT' };
async function endOwn(name, pid, exec) {
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq '${name}' -and -not $p.MainWindowTitle) { if (-not $p.WaitForExit(2500)) { Stop-Process -Id $p.Id -Force -Confirm:$false } }`], { timeout: 20000 });
}

// macOS: Office by AppleScript. The file goes through a folder Office may use without asking (its own container), or each file brings up a question.
const MAC = {
  word: ['Microsoft Word', 'com.microsoft.Word', (f, t) => `tell application "Microsoft Word"\nset was to running\nopen POSIX file "${f}"\nset d to active document\nsave as d file name (POSIX file "${t}" as text) file format format PDF\nclose d saving no\nend tell`],
  excel: ['Microsoft Excel', 'com.microsoft.Excel', (f, t) => `tell application "Microsoft Excel"\nopen POSIX file "${f}"\nset d to active workbook\nsave workbook as d filename (POSIX file "${t}" as text) file format PDF file format\nclose d saving no\nend tell`],
  powerpoint: ['Microsoft PowerPoint', 'com.microsoft.Powerpoint', (f, t) => `tell application "Microsoft PowerPoint"\nopen POSIX file "${f}"\nset d to active presentation\nsave d in (POSIX file "${t}" as text) as save as PDF\nclose d saving no\nend tell`],
};
async function withMacOffice(kind, file, to, { signal, exec, home = os.homedir(), exists = fs.existsSync }) {
  const [app, id, script] = MAC[kind]; if (!exists(`/Applications/${app}.app`)) return null; const box = path.join(home, 'Library', 'Containers', id, 'Data'); const dir = exists(box) ? await fsp.mkdtemp(path.join(box, 'comedy-')) : path.dirname(to);
  try {
    const f = path.join(dir, `file${path.extname(file)}`); const t = path.join(dir, 'file.pdf'); if (f !== file) await fsp.copyFile(file, f); const open = (await exec('/usr/bin/pgrep', ['-x', app], { timeout: 5000 })).code === 0;
    const r = await exec('/usr/bin/osascript', ['-e', script(f, t)], { timeout: 120000, signal }); if (!open) await exec('/usr/bin/osascript', ['-e', `tell application "${app}" to quit saving no`], { timeout: 20000 }); if (signal?.aborted) throw new Error('stopped'); if (!fs.existsSync(t)) return { failed: (r.err.split('\n')[0] || `${app} did not do it`).trim(), by: OFFICE_NAMES[kind] }; await fsp.copyFile(t, to); return { by: OFFICE_NAMES[kind] };
  } finally { if (dir !== path.dirname(to)) await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

// LibreOffice, where it usually is. Its own profile for this, or it does nothing while the user has LibreOffice open.
export function libreOffice({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (env.COMEDY_SOFFICE) return exists(env.COMEDY_SOFFICE) ? env.COMEDY_SOFFICE : ''; const win = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => path.win32.join(d, 'LibreOffice', 'program', 'soffice.com'));
  const list = platform === 'win32' ? win : platform === 'darwin' ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice', path.posix.join(env.HOME || '', 'Applications/LibreOffice.app/Contents/MacOS/soffice')] : [...String(env.PATH || '').split(':').flatMap((d) => (d ? [path.posix.join(d, 'soffice'), path.posix.join(d, 'libreoffice')] : [])), '/usr/lib/libreoffice/program/soffice', '/opt/libreoffice/program/soffice', '/snap/bin/libreoffice'];
  return list.find((f) => exists(f)) || '';
}
async function withLibreOffice(file, to, { signal, exec, soffice }) {
  const dir = path.dirname(to); const profile = path.join(dir, 'profile'); const r = await exec(soffice, [`-env:UserInstallation=${pathToFileURL(profile).href}`, '--headless', '--norestore', '--nolockcheck', '--convert-to', 'pdf', '--outdir', dir, file], { timeout: 180000, signal });
  if (signal?.aborted) throw new Error('stopped'); const made = path.join(dir, `${path.basename(file, path.extname(file))}.pdf`); if (!fs.existsSync(made)) return { failed: (r.err || r.out).split('\n').find((l) => /error/i.test(l))?.trim() || 'LibreOffice did not do it', by: 'LibreOffice' }; if (made !== to) await fsp.rename(made, to); return { by: 'LibreOffice' };
}

// A new Office file with a password is an old-style container with the real file, encrypted, in it. Asked for one, Word would wait for an answer that
// nobody can give.
export async function locked(file) {
  const h = await fsp.open(file, 'r'); try { const b = Buffer.alloc(8); await h.read(b, 0, 8, 0); if (b.toString('hex') !== 'd0cf11e0a1b11ae1') return false; const { size } = await h.stat(); const part = Buffer.alloc(Math.min(size, 4e6)); await h.read(part, 0, part.length, 0); const end = Buffer.alloc(Math.min(size, 1e6)); await h.read(end, 0, end.length, Math.max(0, size - end.length)); const name = Buffer.from('EncryptedPackage', 'utf16le'); return part.includes(name) || end.includes(name); } finally { await h.close(); }
}

// -> { pdf: Buffer, by: 'Word' } | { failed: 'why', by } (it is here, but it didn't work) | null (none is here)
export async function officeToPdf(file, { signal, platform = process.platform, exec = run, soffice = libreOffice({ platform }), off = process.env.COMEDY_NO_OFFICE === '1' } = {}) {
  const kind = OFFICE_KIND[path.extname(file).slice(1).toLowerCase()]; if (!kind || off) return null; const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-office-'));
  try {
    // A copy with a plain name: the user may have the file open, which locks it, and a name may hold what a script can't take.
    const copy = path.join(dir, `file${path.extname(file).toLowerCase()}`); await fsp.copyFile(file, copy); await fsp.chmod(copy, 0o600).catch(() => {}); const to = path.join(dir, 'out.pdf'); const o = { signal, exec }; let failed = null;
    const ways = [platform === 'win32' ? () => withWindowsOffice(kind, copy, to, o) : platform === 'darwin' ? () => withMacOffice(kind, copy, to, o) : async () => null, async () => (soffice ? withLibreOffice(copy, to, { ...o, soffice }) : null)];
    for (const way of ways) { const r = await way(); if (signal?.aborted) throw new Error('stopped'); if (r && !r.failed) return { pdf: await fsp.readFile(to), by: r.by }; if (r) failed = r; await fsp.rm(to, { force: true }).catch(() => {}); } return failed;
  } finally { await fsp.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); }
}
