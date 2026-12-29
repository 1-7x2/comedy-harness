// A page as a PDF in a hidden window of its own: no sign-ins, no cookies kept, nothing of the app inside
// (lib/pagepdf.js calls it as global.electronPagePdf).
import { BrowserWindow, session } from 'electron';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;

export async function pagePdf(url, { paper = {}, settle = 400, ready = '', blocked = () => '', signal, timeoutMs = 60000 } = {}) {
  if (signal?.aborted) throw new Error('Stopped.');
  const ses = session.fromPartition(`page-pdf-${++n}`, { cache: false }); let refused = ''; let status = 0;
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false)); ses.on('will-download', (e) => e.preventDefault());
  ses.webRequest.onBeforeRequest((d, cb) => { const why = /^(https?|data|blob|about):/i.test(d.url) ? blocked(d.url) : 'Only web pages are printed.'; if (why) refused ||= why; cb({ cancel: !!why }); });
  ses.webRequest.onCompleted((d) => { if (d.resourceType === 'mainFrame') status = d.statusCode; });
  const w = new BrowserWindow({ show: false, width: 1100, height: 1400, webPreferences: { session: ses, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.setAudioMuted(true);
  let timer; let onAbort;
  const end = new Promise((_, no) => {
    timer = setTimeout(() => no(new Error(`The page took longer than ${Math.round(timeoutMs / 1000)} seconds.`)), timeoutMs);
    if (signal) { onAbort = () => no(new Error('Stopped.')); signal.addEventListener('abort', onAbort, { once: true }); }
  });
  try {
    return await Promise.race([end, (async () => {
      await w.loadURL(url).catch((e) => { throw new Error(refused || e.message); });
      if (ready) await w.webContents.executeJavaScript(ready).catch(() => {}); await sleep(settle);
      const pdf = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, landscape: !!paper.landscape, pageSize: { width: paper.paperWidth || 8.27, height: paper.paperHeight || 11.69 }, margins: { top: paper.marginTop ?? 0.59, bottom: paper.marginBottom ?? 0.59, left: paper.marginLeft ?? 0.59, right: paper.marginRight ?? 0.59 } });
      return { pdf, title: w.webContents.getTitle(), status };
    })()]);
  } finally { clearTimeout(timer); if (signal && onAbort) signal.removeEventListener('abort', onAbort); if (!w.isDestroyed()) w.destroy(); }
}
