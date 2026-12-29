// Chats out to a file and back, with their diagrams drawn, and a reply or an artifact as a PDF. Moved out of
// public/app.js.
import { fromTree } from '/sessiontree.js';
import { t as T } from '/i18n.js';

export function createChatExport({ api, applyTheme, loadModels, refreshSessions, state, toast }) {
  // A page as a PDF: the desktop app prints it to a file you choose; a browser opens it to print.
  async function saveAsPdf(title, viewBody) {
    const r = await api('/api/artifact-view', { method: 'POST', body: JSON.stringify(viewBody) }).catch((e) => ({ error: e.message }));
    if (!r.url) { toast(r.error || T('Couldn’t make the page'), true); return; }
    if (window.comedyPhone) {
      try { const p = await window.comedyPhone.print(r.url, String(title || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'); if (p?.failed) toast(T('It couldn’t be saved'), true); }
      catch { toast(T('It couldn’t be saved'), true); }
      return;
    }
    if (window.comedyDesktop?.printPdf) {
      try {
        const out = await window.comedyDesktop.printPdf(r.url, String(title || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document');
        if (out) toast(T('Saved {0}', out));
      } catch { toast(T('It couldn’t be saved'), true); }
    }
    else if (/^(?:\/|https?:)/i.test(r.url)) { window.open(r.url, '_blank', 'noopener'); toast(T('Print it from the new tab (Ctrl+P) and choose “Save as PDF”.')); }
  }

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

  // ```mermaid sources in a message. The offline HTML export draws them in the page first and posts the SVGs, so the
  // file holds pictures and never needs mermaid itself. (Only backtick fences: that is what the exporter reads.)
  function mermaidFences(text) {
    const out = [];
    const re = /^[ \t]*```[ \t]*mermaid\b[^\n]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*$/gm;
    let m;
    while ((m = re.exec(String(text || '')))) { const src = m[1].trim(); if (src) out.push(src); }
    return out;
  }
  async function diagramSvgsForExport(ids) {
    const chats = [];
    const wanted = ids?.length ? ids : (state.sessions || []).map((s) => s.id);
    for (let i = 0; i < wanted.length; i += 6) {
      const batch = wanted.slice(i, i + 6).map(async (id) => {
        const live = state.loaded.get(id);
        if (live?.messages) return live;
        try { return fromTree(await api(`/api/sessions/${encodeURIComponent(id)}`)); } catch { return null; }
      });
      chats.push(...(await Promise.all(batch)).filter(Boolean));
    }
    const sources = [...new Set(chats.flatMap((s) => (s.messages || [])
      .filter((m) => !m.hidden && (m.role === 'user' || m.role === 'assistant'))
      .flatMap((m) => mermaidFences(m.content))))];
    if (!sources.length) return null;
    let svgs = {};
    try { svgs = window.diagramSvgs?.(sources) || {}; } catch { svgs = {}; }
    const missing = sources.filter((src) => !Object.hasOwn(svgs, src));
    if (missing.length) {
      try { Object.assign(svgs, (await window.drawDiagramSources?.(missing, 8000)) || {}); } catch { /* best effort */ }
    }
    return Object.keys(svgs).length ? svgs : null;
  }

  async function importFiles(files, applySettings) {
    const totals = { added: 0, updated: 0, skipped: 0, invalid: 0 }; const chats = []; const failed = [];
    for (const f of files) {
      try {
        const r = await api('/api/import', { method: 'POST', body: JSON.stringify({ name: f.name, text: await f.text(), applySettings }) });
        for (const k of Object.keys(totals)) totals[k] += r[k] || 0;
        chats.push(...(r.chats || []));
      } catch (e) { failed.push({ name: f.name, why: T(e.message) }); }
    }
    state.loaded.clear(); if (state.current?.messages.length) state.loaded.set(state.current.id, state.current);
    if (applySettings) { state.settings = await api('/api/settings'); applyTheme(); await loadModels(true); }
    await refreshSessions();
    return { ...totals, chats, failed };
  }

  return { diagramSvgsForExport, fileToBase64, importFiles, saveAsPdf };
}
