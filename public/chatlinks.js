// Links the user types, full local paths in answers, and file:line references (painting, checking and click opening),
// moved out of public/app.js.
import { osWords } from '/os.js';
import { t as T } from '/i18n.js';
import { findFileRefs, parseFileRef, resolveRef } from '/turnend.js';

export const PATH_RE = /[A-Za-z]:[\\/][^\n<>"|?*`]*/g;
export const FREF_QUICK = /\.[A-Za-z][A-Za-z0-9]{0,9}(?::\d|#L\d)/;

// "C:\Users\me\Calculator App, then open it": the longest part that exists, cut at a word or punctuation.
export function pathCandidates(raw) {
  const trim = (x) => x.replace(/[\s.,;:!?)\]'"]+$/, '');
  const out = []; let t = trim(raw);
  for (let k = 0; k < 10 && t.length > 3; k++) {
    out.push(t);
    const cut = Math.max(t.lastIndexOf(' '), t.lastIndexOf(','), t.lastIndexOf('('));
    if (cut <= 3) break;
    t = trim(t.slice(0, cut));
  }
  return out;
}

export function createChatLinks({ api, $$, getState, toast, baseName, renderInputMirror, openFileAt }) {
  // ------------------------------------------------------------------ links the user types
  // Full links (https://…, www.…) and bare domains with a common ending (example.com, site.io/path).
  // File names like server.js or notes.md don't match because .js / .md aren't in the list.
  // (LINK_RE and findLinks: public/turnloop.js, the CLI opens the same links)
  const linkState = new Map(); // href -> true (real site) | false (doesn't exist) ; missing = not checked yet
  const linkWaiting = new Set();
  let linkTimer = 0;
  // Asks the server (DNS lookup) which links are real, then recolors every link on screen.
  function checkLinks(hrefs) {
    const todo = [...new Set(hrefs)].filter((h) => !linkState.has(h) && !linkWaiting.has(h));
    if (!todo.length) return;
    todo.forEach((h) => linkWaiting.add(h));
    clearTimeout(linkTimer);
    linkTimer = setTimeout(async () => {
      const batch = [...linkWaiting]; linkWaiting.clear();
      try {
        const r = await api('/api/link-check', { method: 'POST', body: JSON.stringify({ urls: batch }) });
        for (const h of batch) linkState.set(h, !!(r.results && Object.hasOwn(r.results, h) && r.results[h]));
      } catch { /* offline or server busy: leave them uncolored */ }
      paintLinks();
      renderInputMirror();
    }, 250);
  }
  function linkClass(href) { const st = linkState.get(href); return st === true ? ' real' : st === false ? ' dead' : ''; }
  function paintLinks(root = document) {
    const want = [];
    for (const a of $$('.ulink', root)) {
      const st = linkState.get(a.dataset.href);
      a.classList.toggle('real', st === true);
      a.classList.toggle('dead', st === false);
      if (st === undefined) want.push(a.dataset.href);
    }
    if (want.length) checkLinks(want);
  }
  // ---- Full paths in answers (C:\...\Calculator App, a file the AI made) are links: red, like a web link, once the
  // server says the path exists, and a click shows it in File Explorer (a folder opens, a file is selected; nothing
  // runs). Code blocks are left alone (they hold commands).
  const pathState = new Map(); // path -> 'dir' | 'file' | null
  const pathWaiting = new Set(); let pathTimer = null;
  function checkPaths(paths) {
    for (const p of paths) if (!pathState.has(p)) pathWaiting.add(p);
    if (!pathWaiting.size) return;
    clearTimeout(pathTimer);
    pathTimer = setTimeout(async () => {
      const batch = [...pathWaiting].slice(0, 200); for (const p of batch) pathWaiting.delete(p);
      try { const r = await api('/api/fs/paths', { method: 'POST', body: JSON.stringify({ paths: batch }) }); for (const p of batch) pathState.set(p, (r.paths && Object.hasOwn(r.paths, p) ? r.paths[p] : null) || null); }
      catch { for (const p of batch) pathState.set(p, null); }
      paintPaths(document);
      if (pathWaiting.size) checkPaths([]);
    }, 200);
  }
  function paintPaths(root = document) {
    const state = getState();
    paintFileRefs(root); // file:line references first, so a full path with a line becomes one link
    const boxes = [...(root.matches?.('.md, .studio') ? [root] : []), ...$$('.msg.assistant .md:not(.typing-live), .studio', root)];
    const want = [];
    for (const box of boxes) {
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('pre, a, .plink, button, textarea, input') ? NodeFilter.FILTER_REJECT : /[A-Za-z]:[\\/]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
      const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
      for (const node of nodes) {
        const text = node.nodeValue; const parts = []; let at = 0;
        for (const m of text.matchAll(PATH_RE)) {
          const cands = pathCandidates(m[0]);
          const hit = cands.find((c) => pathState.get(c));
          if (!hit) { if (cands.some((c) => !pathState.has(c))) want.push(...cands); continue; }
          parts.push(text.slice(at, m.index), { path: hit }); at = m.index + hit.length;
        }
        if (!parts.length) continue;
        parts.push(text.slice(at));
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (typeof p === 'string') { if (p) frag.append(p); continue; }
          const a = document.createElement('a');
          a.className = 'plink'; a.dataset.reveal = p.path; a.textContent = p.path;
          const win = state.info?.platform === 'win32'; const files = T(osWords(state.info?.platform).files); // Finder, Files
          a.title = pathState.get(p.path) === 'dir' ? (win ? T('Open This Folder in File Explorer') : T('Open This Folder in {0}', files)) : win ? T('Show This File in File Explorer') : T('Show This File in {0}', files);
          frag.append(a);
        }
        node.replaceWith(frag);
      }
    }
    if (want.length) checkPaths(want);
  }
  async function revealPath(p) {
    try { await api('/api/fs/reveal', { method: 'POST', body: JSON.stringify({ path: p }) }); }
    catch (e) { toast(e.message, true); }
  }
  // ---- File references in answers (public/turnend.js): "src/app.js:42", "app.js:42-50", "C:\x\a.js:7" become links
  // once the server says the file is there (relative ones are in the chat's folder), and a click opens the file at that
  // line, lit, with Open in editor (VS Code or Antigravity at that line) and Show in folder. Markdown links to a
  // file:line ("[the check](src/app.js:42)") open the same way.
  function paintFileRefs(root = document) {
    const state = getState();
    const s = state.current; if (!s) return;
    const ws = s.noFolder ? '' : s.workspace || '';
    const boxes = [...(root.matches?.('.md') ? [root] : []), ...$$('.msg.assistant .md:not(.typing-live)', root)];
    const want = [];
    for (const box of boxes) {
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('pre, a, .plink, button, textarea, input') ? NodeFilter.FILTER_REJECT : FREF_QUICK.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
      const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
      for (const node of nodes) {
        const text = node.nodeValue; const parts = []; let at = 0;
        for (const r of findFileRefs(text)) {
          const abs = resolveRef(r.path, ws);
          if (!abs || r.index < at) continue;
          if (!pathState.has(abs)) { want.push(abs); continue; }
          if (pathState.get(abs) !== 'file') continue;
          parts.push(text.slice(at, r.index), { ...r, abs }); at = r.index + r.text.length;
        }
        if (!parts.length) continue;
        parts.push(text.slice(at));
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (typeof p === 'string') { if (p) frag.append(p); continue; }
          const a = document.createElement('a');
          a.className = 'plink fref'; a.dataset.fref = p.abs; a.dataset.line = String(p.line);
          if (p.col) a.dataset.col = String(p.col);
          if (p.end) a.dataset.end = String(p.end);
          a.textContent = p.text; a.title = T('Open {0} at Line {1}', baseName(p.abs), p.line);
          frag.append(a);
        }
        node.replaceWith(frag);
      }
    }
    if (want.length) checkPaths(want);
  }
  document.addEventListener('click', (e) => {
    if (e.button !== 0) return;
    const fr = e.target.closest?.('[data-fref]');
    if (fr) { e.preventDefault(); e.stopPropagation(); openFileAt(fr.dataset.fref, +fr.dataset.line || 0, +fr.dataset.col || 0, +fr.dataset.end || 0); return; }
    const a = e.target.closest?.('.msg a[href]'); if (!a) return;
    const href = a.getAttribute('href') || '';
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(href) || /^(?:mailto|data|javascript|blob|about):/i.test(href) || href.startsWith('#')) return;
    let r = null; try { r = parseFileRef(decodeURI(href)); } catch { /* not a file reference */ }
    const state = getState();
    const abs = r && resolveRef(r.path, state.current?.noFolder ? '' : state.current?.workspace || '');
    if (!abs) return;
    e.preventDefault(); e.stopPropagation();
    openFileAt(abs, r.line, r.col, r.end);
  }, true);

  return { linkState, checkLinks, linkClass, paintLinks, pathState, checkPaths, paintPaths, revealPath, paintFileRefs };
}
