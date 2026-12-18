// The Mac's menu bar. Without one, ⌘C, ⌘V, ⌘X, ⌘A, ⌘Z, ⌘Q, ⌘W, ⌘M and ⌘H do nothing in a Mac app: there they are menu items,
// not keys a page gets. (Windows and Linux have no menu: the page draws everything.) T: the app's texts in your language.
// The page sees a key first, so its own shortcuts and the browser pane's ⌘W and ⌘R win over the menu's.
const plain = (text, ...args) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[i] ?? ''));
export function macMenu({ T = plain, openSettings = null } = {}) {
  const sep = { type: 'separator' }; const name = 'Comedy Harness';
  return [
    { label: name, submenu: [
      { role: 'about', label: T('About {0}', name) }, sep,
      ...(openSettings ? [{ label: T('Settings…'), accelerator: 'Command+,', click: openSettings }, sep] : []),
      { role: 'hide', label: T('Hide {0}', name) }, { role: 'hideOthers', label: T('Hide Others') }, { role: 'unhide', label: T('Show All') }, sep,
      { role: 'quit', label: T('Quit {0}', name) }] },
    { label: T('Edit'), submenu: [
      { role: 'undo', label: T('Undo') }, { role: 'redo', label: T('Redo') }, sep,
      { role: 'cut', label: T('Cut') }, { role: 'copy', label: T('Copy') }, { role: 'paste', label: T('Paste') }, { role: 'selectAll', label: T('Select All') }] },
    { label: T('View'), submenu: [
      { role: 'reload', label: T('Reload') }, { role: 'toggleDevTools', label: T('Developer Tools') }, sep, { role: 'togglefullscreen', label: T('Full Screen') }] },
    { label: T('Window'), role: 'windowMenu', submenu: [
      { role: 'minimize', label: T('Minimize') }, { role: 'zoom', label: T('Zoom') }, { role: 'close', label: T('Close') }, sep, { role: 'front', label: T('Bring All to Front') }] },
  ];
}
