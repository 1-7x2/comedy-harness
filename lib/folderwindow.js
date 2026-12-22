// The system's own window to choose a folder, moved out of server.js: Windows, macOS and Linux.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { pickFolderUnix } from './folderpick.js';

export function createFolderWindow({ serverT }) {
  const PICK_SCRIPT = `
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class ComedyPick {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class FileOpenDialogCom {}
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFileDialog {
    [PreserveSig] int Show(IntPtr parent);
    void SetFileTypes(uint c, IntPtr f); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
    void Advise(IntPtr e, out uint cookie); void Unadvise(uint cookie);
    void SetOptions(uint fos); void GetOptions(out uint fos);
    void SetDefaultFolder(IntPtr psi); void SetFolder(IntPtr psi); void GetFolder(out IntPtr psi); void GetCurrentSelection(out IntPtr psi);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
    void GetResult(out IShellItem item);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem { void BindToHandler(IntPtr a, ref Guid b, ref Guid c, out IntPtr d); void GetParent(out IShellItem p); void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name); }
  public static string Pick(string title, bool show, bool file) {
    var d = (IFileDialog)new FileOpenDialogCom();
    uint o; d.GetOptions(out o); d.SetOptions(file ? (o | 0x40 | 0x1000) : (o | 0x20 | 0x40)); d.SetTitle(title);
    if (!show) return "ready";
    if (d.Show(GetForegroundWindow()) != 0) return null;
    IShellItem it; d.GetResult(out it); string p; it.GetDisplayName(0x80058000, out p); return p;
  }
}
"@
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$p = [ComedyPick]::Pick('$TITLE', $SHOW, $FILE)
if ($p) { [Console]::Out.Write($p) }
`;
  // The picker's title: only these fixed texts, so nothing from a request ends up inside the script.
  const PICK_TITLES = { folder: 'Choose a Working Folder', vault: 'Choose Your Obsidian Vault Folder', attach: 'Add a Folder to This Chat', clone: 'Choose Where to Put It', key: 'Choose Your SSH Key File' };
  function runPickScript(show, title = PICK_TITLES.folder, file = false) {
    const script = PICK_SCRIPT.replace('$SHOW', show ? '$true' : '$false').replace('$FILE', file ? '$true' : '$false').replace('$TITLE', title);
    return new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true });
      let out = ''; let err = '';
      child.stdout.on('data', (d) => { out += d.toString('utf8'); });
      child.stderr.on('data', (d) => { err += d.toString('utf8'); });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err.split('\n')[0] || `picker exited with ${code}`))));
    });
  }
  async function pickFolder(start, purpose) {
    const title = PICK_TITLES[purpose] || PICK_TITLES.folder;
    const file = purpose === 'key'; // a key is a file; they live in ~/.ssh
    const keys = path.join(os.homedir(), '.ssh');
    if (file) start = start && !String(start).startsWith('~') && fs.existsSync(path.dirname(String(start))) ? path.dirname(String(start)) : fs.existsSync(keys) ? keys : '';
    if (process.versions.electron) {
      const { dialog, BrowserWindow } = await import('electron');
      const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
      const r = await dialog.showOpenDialog(win, { title, defaultPath: start && fs.existsSync(start) ? start : undefined, properties: file ? ['openFile', 'showHiddenFiles'] : ['openDirectory', 'createDirectory'] });
      return r.canceled || !r.filePaths[0] ? { cancelled: true } : { path: r.filePaths[0] };
    }
    if (process.platform !== 'win32') return pickFolderUnix({ title: serverT(title), start, file });
    const picked = await runPickScript(true, title, file);
    return picked ? { path: picked } : { cancelled: true };
  }

  return { pickFolder };
}
