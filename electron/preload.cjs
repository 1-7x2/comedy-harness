// The desktop app's bridge between the page and the window (Electron preload, sandboxed). The page gets exactly
// these calls as window.comedyDesktop, and nothing else of Electron or Node (electron/main.js checks that every
// call comes from one of the app's own windows, in its top frame):
//   win('min' | 'max' | 'close')   the window buttons the page draws
//   onWinState(fn)                 fn(maximized) when the window is maximized or restored
//   pickFolder(start, title)       Windows' own folder picker; resolves to the folder, or '' when cancelled
//   newWindow(chatId)              a chat in a window of its own ('' for a new chat)
//   find(text, opts) / stopFind()  find in the page; onFound(fn) gets { matches, active }
//   notify({ title, body, chat })  a notification with an Open button; setBadge(n) the taskbar badge
//   applyDesktop()                 apply Settings → Desktop now (tray, shortcut, start at login, links)
//   checkUpdates()                 the update feed's answer
//   browserView(bounds | null, chatId)   that chat's active browser tab shown live in the Browser pane at bounds,
//                                  or hidden again (chatId defaults to 'default'); answers where in bounds it is drawn
//   onBrowserState(fn)             fn(state) on any change of a chat's tabs: { chatId, active, tabs: TabInfo[] }
//   onBrowserKey(fn)               fn({ key, chatId }) for Ctrl+L / Ctrl+T / Ctrl+W pressed inside a browser tab
//                                  ('focus-address' | 'new-tab' | 'close-tab'), for the page to handle
//   pickElement(chatId?)           pick an element on that chat's page: { selector, tag, text, url } or null
//   onQuick(fn) / onLink(fn)       text from Quick Entry; comedy:// links ({ kind, chat, prompt, folder })
//   quickSubmit(text) / quickClose()   (the Quick Entry box)
//   openApp(url, title, full)      an artifact in a window of its own (full: full screen, for slides)
//   printPdf(url, name)            a page printed to a PDF file you choose; resolves to its path, or ''
//   onSaved(fn)                    fn({ url, state, path, name }): how saving a file of the page ended (public/savefile.js)
//   pathOf(file)                   where a file or folder that was dropped or pasted is on the disk ('' when it has no place)
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const on = (ch, fn) => { if (typeof fn === 'function') ipcRenderer.on(ch, (_e, data) => fn(data)); };

contextBridge.exposeInMainWorld('comedyDesktop', {
  win: (action) => ipcRenderer.invoke('ch:win', String(action)),
  onWinState: (fn) => on('ch:win-state', (max) => fn(!!max)),
  pickFolder: (start, title) => ipcRenderer.invoke('ch:pick-folder', { start: String(start || ''), title: String(title || '') }),
  pickFile: (start, title) => ipcRenderer.invoke('ch:pick-file', { start: String(start || ''), title: String(title || '') }),
  newWindow: (chat) => ipcRenderer.invoke('ch:new-window', { chat: String(chat || '') }),
  find: (text, opts = {}) => ipcRenderer.invoke('ch:find', { text: String(text || ''), forward: opts.forward !== false, findNext: !!opts.findNext }),
  stopFind: () => ipcRenderer.invoke('ch:find-stop'),
  onFound: (fn) => on('ch:found', fn),
  notify: (n = {}) => ipcRenderer.invoke('ch:notify', { title: String(n.title || ''), body: String(n.body || ''), chat: String(n.chat || '') }),
  setBadge: (count) => ipcRenderer.invoke('ch:badge', Number(count) || 0),
  applyDesktop: () => ipcRenderer.invoke('ch:desktop-apply'),
  checkUpdates: () => ipcRenderer.invoke('ch:check-updates'),
  browserView: (b, chatId) => ipcRenderer.invoke('ch:browser-view', { bounds: b ? { x: Number(b.x) || 0, y: Number(b.y) || 0, width: Number(b.width) || 0, height: Number(b.height) || 0 } : null, chatId: String(chatId || 'default') }),
  onBrowserState: (fn) => on('ch:browser-state', fn),
  onBrowserKey: (fn) => on('ch:browser-key', fn),
  pickElement: (chatId) => ipcRenderer.invoke('ch:browser-pick', { chatId: String(chatId || '') }),
  onQuick: (fn) => on('ch:quick', fn),
  onQuickOpen: (fn) => on('ch:quick-open', fn),
  onLink: (fn) => on('ch:link', fn),
  quickSubmit: (text) => ipcRenderer.invoke('ch:quick-submit', String(text || '')),
  quickClose: () => ipcRenderer.invoke('ch:quick-close'),
  openApp: (url, title, full) => ipcRenderer.invoke('ch:open-app', { url: String(url || ''), title: String(title || ''), full: !!full }),
  printPdf: (url, name) => ipcRenderer.invoke('ch:print-pdf', { url: String(url || ''), name: String(name || '') }),
  onSaved: (fn) => on('ch:saved', fn),
  pathOf: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
});
