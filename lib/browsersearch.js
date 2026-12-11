// Searching in the built-in browser (the Browser tab), for web_search:
// - as a backup, when its own sources (SearXNG, the search keys, DuckDuckGo, Wikipedia) found nothing: a real
//   browser page of a search engine is read instead (Bing, then DuckDuckGo, then Brave Search);
// - for pictures (type "images"): references for a design, what something looks like, a UI the user means. The
//   results page is photographed too, so a model that can see gets the pictures, not just their addresses.
// Pure: browserSearch(op, query) drives one chat's browser through op(name, args), the engine's actions
// (electron/browser.js in the desktop app, lib/cdpbrowser.js with the PC's own Edge or Chrome otherwise). A robot
// check is never worked around: that engine is skipped and the next one tried.

const enc = encodeURIComponent;

export const SEARCH_ENGINES = [
  { id: 'bing', name: 'Bing', host: 'bing.com', url: (q) => `https://www.bing.com/search?q=${enc(q)}`, wait: '#b_results',
    item: '#b_results > li.b_algo', link: 'h2 a', title: 'h2', snippet: '.b_caption p, .b_lineclamp2, .b_lineclamp3, .b_lineclamp4, .b_algoSlug, p' },
  { id: 'duckduckgo', name: 'DuckDuckGo', host: 'duckduckgo.com', url: (q) => `https://html.duckduckgo.com/html/?q=${enc(q)}`, wait: '.result, .no-results',
    item: '.result', link: 'a.result__a', title: 'a.result__a', snippet: '.result__snippet' },
  { id: 'brave', name: 'Brave Search', host: 'brave.com', url: (q) => `https://search.brave.com/search?q=${enc(q)}&source=web`, wait: '#results',
    item: '#results .snippet', link: 'a[href^="http"]', title: '.title, .snippet-title', snippet: '.snippet-description, .generic-snippet .content, .description' },
];

export const IMAGE_ENGINES = [
  { id: 'bing-images', name: 'Bing Images', host: 'bing.com', url: (q) => `https://www.bing.com/images/search?q=${enc(q)}&first=1`, wait: 'a.iusc', images: 'bing' },
  { id: 'duckduckgo-images', name: 'DuckDuckGo Images', host: 'duckduckgo.com', url: (q) => `https://duckduckgo.com/?q=${enc(q)}&iax=images&ia=images`, wait: 'img', images: 'generic' },
];

// The same engine with its strict safe search on: for pictures that go straight into an answer (find_images).
export const strictImages = (e) => ({ ...e, url: (q) => `${e.url(q)}${e.id === 'bing-images' ? '&adlt=strict' : '&kp=1'}` });

// Shared by both page scripts: a search engine's own redirect links turned back into the real address (Bing's
// /ck/a?u=a1<base64>, DuckDuckGo's /l/?uddg=, Google's /url?q=, DuckDuckGo's picture proxy ?u=).
const REAL_URL_JS = `const real = (href) => {
    try {
      const u = new URL(href, location.href);
      if (/(^|\\.)bing\\.com$/.test(u.hostname) && u.pathname === '/ck/a') { const v = u.searchParams.get('u') || ''; if (v.startsWith('a1')) { let b = v.slice(2).replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return atob(b); } }
      if (/(^|\\.)duckduckgo\\.com$/.test(u.hostname) && u.searchParams.get('uddg')) return u.searchParams.get('uddg');
      if (/(^|\\.)duckduckgo\\.com$/.test(u.hostname) && u.pathname === '/iu/' && u.searchParams.get('u')) return u.searchParams.get('u');
      if (/(^|\\.)google\\./.test(u.hostname) && u.pathname === '/url') return u.searchParams.get('q') || u.searchParams.get('url') || '';
      return u.href;
    } catch { return ''; }
  };
  const txt = (el) => (el ? (el.innerText || el.textContent || '') : '').replace(/\\s+/g, ' ').trim();
  const pageText = txt(document.body).slice(0, 5000).toLowerCase();
  const robot = /unusual traffic|are you a robot|not a robot|not a bot|verify you are human|confirm you are human|verifying you|captcha|bots use duckduckgo|automated queries|access denied|just a moment|403 - forbidden/.test(pageText + ' ' + document.title.toLowerCase());`;

// The page script for web results: { results: [{ title, url, snippet }] } or { blocked: true } on a robot check.
export function resultsJs(engine, max = 8) {
  const spec = { item: engine.item, link: engine.link, title: engine.title, snippet: engine.snippet, host: engine.host };
  return `(() => {
  const spec = ${JSON.stringify(spec)}; const max = ${Number(max) || 8};
  ${REAL_URL_JS}
  const out = []; const seen = new Set();
  const crumbless = (t) => t.replace(/\\s+/g, ' ').trim().replace(/^.{0,60}?https?:\\/\\/\\S+(?:\\s+›\\s+\\S+)+\\s+/, '');
  // (a snippet without the site name and the address breadcrumb some engines put in the same paragraph)
  const snipText = (el) => { if (!el) return ''; const c = el.cloneNode(true); c.querySelectorAll('cite, .tptt, .tilk, .b_attribution, .b_tpcn, .algoSlug_icon').forEach((x) => x.remove()); return crumbless(txt(c)); };
  const own = (h) => { try { const n = new URL(h).hostname; return n === spec.host || n.endsWith('.' + spec.host); } catch { return true; } };
  const push = (href, title, snippet) => {
    const url = real(href);
    if (!/^https?:/i.test(url) || own(url) || seen.has(url) || !title) return;
    seen.add(url); out.push({ title: title.slice(0, 160), url: url.slice(0, 600), snippet: (snippet || '').slice(0, 320) });
  };
  for (const it of document.querySelectorAll(spec.item)) {
    const a = it.querySelector(spec.link); if (!a) continue;
    const title = txt(it.querySelector(spec.title) || a);
    // The description: the first of the engine's snippet places that has text (in the order they are listed), so a
    // breadcrumb or the site's name is not taken for it.
    let snip = ''; for (const sel of spec.snippet.split(/\\s*,\\s*/)) { const t = snipText(it.querySelector(sel)); if (t && t !== title) { snip = t; break; } }
    push(a.href, title, snip || crumbless(txt(it).replace(title, '')));
    if (out.length >= max) break;
  }
  if (!out.length) { // any page: links that hold a heading (most search engines look like this)
    for (const h of document.querySelectorAll('a h2, a h3, h2 a, h3 a')) {
      const a = h.tagName === 'A' ? h : h.closest('a'); if (!a) continue;
      const box = a.closest('li, article, [class*="result"], div');
      push(a.href, txt(h), box ? txt(box).replace(txt(h), '').trim() : '');
      if (out.length >= max) break;
    }
  }
  if (!out.length && robot) return { blocked: true };
  return { results: out };
})()`;
}

// The page script for pictures: { images: [{ title, image, page, thumb, size }] } or { blocked: true }.
export function imagesJs(engine, max = 12) {
  return `(() => {
  const max = ${Number(max) || 12}; const kind = ${JSON.stringify(engine.images || 'generic')}; const host = ${JSON.stringify(engine.host)};
  ${REAL_URL_JS}
  const out = []; const seen = new Set();
  const push = (x) => {
    const image = real(x.image || ''); if (!/^https?:/i.test(image) || seen.has(image)) return;
    seen.add(image);
    out.push({ title: (x.title || '').slice(0, 140), image: image.slice(0, 600), page: real(x.page || '').slice(0, 600), thumb: (x.thumb || '').slice(0, 400), size: (x.size || '').slice(0, 40) });
  };
  if (kind === 'bing') {
    for (const a of document.querySelectorAll('a.iusc')) {
      let m = {}; try { m = JSON.parse(a.getAttribute('m') || '{}'); } catch {}
      const card = a.closest('li, .imgpt, .iuscp') || a.parentElement;
      const info = card ? txt(card.querySelector('.img_info, .infnmpt')) : '';
      push({ title: m.t || a.getAttribute('aria-label') || txt(card?.querySelector('.inflnk, .infnmpt')) || '', image: m.murl, page: m.purl, thumb: m.turl, size: (info.match(/\\d+\\s*[x×]\\s*\\d+/) || [''])[0] });
      if (out.length >= max) break;
    }
  }
  if (!out.length) { // any page: the pictures on it that are big enough to be results
    for (const img of document.querySelectorAll('img')) {
      const r = img.getBoundingClientRect(); if (r.width < 80 || r.height < 60) continue;
      const src = img.currentSrc || img.src || img.getAttribute('data-src') || ''; if (!/^https?:/i.test(src)) continue;
      try { const n = new URL(src).hostname; if ((n === host || n.endsWith('.' + host)) && !/\\/iu\\//.test(src)) continue; } catch { continue; }
      const a = img.closest('a');
      push({ title: img.alt || img.title || (a ? txt(a) : ''), image: src, page: a ? a.href : '', thumb: src, size: img.naturalWidth ? img.naturalWidth + '×' + img.naturalHeight : '' });
      if (out.length >= max) break;
    }
  }
  if (!out.length && robot) return { blocked: true };
  return { images: out };
})()`;
}

// op(name, args) drives the chat's browser; navigate goes to a search page. Tries the engines in turn until one
// gives results. keep(list) drops results that are not about the query (a search engine may show a robot made-up
// results instead of a robot check). Returns { engine, results | images, screenshot?, tried: [{ name, why }] }.
export async function browserSearch(op, query, { images = false, max = 0, engines = null, shot = images, settleMs = 700, keep = null } = {}) {
  const q = String(query || '').trim();
  if (!q) throw new Error('query is required');
  const list = engines || (images ? IMAGE_ENGINES : SEARCH_ENGINES);
  const n = max || (images ? 12 : 8);
  const tried = [];
  for (const e of list) {
    try {
      await op('navigate', { url: e.url(q) });
      await op('wait', { selector: e.wait, timeout_ms: 8000 }).catch(() => {});
      if (images && settleMs) await op('wait', { ms: settleMs }).catch(() => {}); // the thumbnails draw a moment later
      const r = await op('evaluate', { js: images ? imagesJs(e, n) : resultsJs(e, n) });
      const v = r?.value ?? (() => { try { return JSON.parse(String(r?.text || '').split('\n\n')[1] || 'null'); } catch { return null; } })();
      if (v?.blocked) { tried.push({ name: e.name, why: 'a robot check' }); continue; }
      const all = (images ? v?.images : v?.results) || [];
      const found = keep && all.length ? keep(all) : all;
      if (!found.length) { tried.push({ name: e.name, why: all.length ? 'results not about the search' : 'no results' }); continue; }
      let screenshot = '';
      if (shot) { try { screenshot = (await op('screenshot', {}))?.screenshot || ''; } catch { /* the list still helps */ } }
      return { engine: e.name, [images ? 'images' : 'results']: found.slice(0, n), ...(screenshot ? { screenshot } : {}), tried };
    } catch (err) {
      tried.push({ name: e.name, why: String(err?.message || err).split('\n')[0].slice(0, 160) });
    }
  }
  return { engine: '', [images ? 'images' : 'results']: [], tried };
}

// What the model reads.
export function formatWebResults(query, r) {
  return `${r.results.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet || ''}`.trim()).join('\n\n')}\n\n(Searched "${query}" with ${r.engine} in the built-in browser, because the usual search sources found nothing. The page is open in the Browser tab. Use only the results that answer the user's question.)`;
}
export function formatImageResults(query, r) {
  const lines = r.images.map((x, i) => `[${i + 1}] ${x.title || '(no title)'}${x.size ? ` · ${x.size}` : ''}\nimage: ${x.image}${x.page ? `\npage: ${x.page}` : ''}`);
  return `Pictures for "${query}" (${r.engine}, in the built-in browser; the Browser tab shows them${r.screenshot ? ', and a picture of the results comes with this result for a model that can see' : ''}):\n\n${lines.join('\n\n')}\n\nTo look closer at one: web_interact navigate to its image or page address, then screenshot (or zoom on a part). Use them as references only; don't copy them as your own work, and say where a picture came from when it matters.`;
}
