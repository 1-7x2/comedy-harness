// Pictures from the web, found by a description (find_images): what the AI shows in an answer when the user asks to see
// something, each with the page it comes from.
//   find(query)   asks the picture sources (server.js hands them over: the user's own search keys, Bing Images in the
//                 built-in browser, then Openverse and Wikimedia Commons), keeps the results that are about the
//                 description, best match first, downloads them here and checks that each really is a picture.
//   file(key)     the downloaded picture, for GET /web-image/<key>.
// The page never loads a picture from another site itself, and a model can only show pictures that a search found (by
// the name it was given: web:frog-hat-k3-1), so a reply cannot make the app call an address of its choosing.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { imageSize } from './zip.js';
import { keyTerms, relevance } from '../public/textrules.js';

export const MAX_BYTES = 12 * 1024 * 1024;
const KEEP_BYTES = 600 * 1024 * 1024; // the folder's size; the oldest pictures go first, and come back when looked at
const KEY = /^[a-z0-9]{16}$/;

// ------------------------------------------------------------------ which addresses may be asked
// Search results are other people's data: an address inside this PC or the local network is never opened.
export function privateAddress(ip) {
  const s = String(ip || '').replace(/^\[|\]$/g, '').toLowerCase();
  const v4 = s.startsWith('::ffff:') && net.isIPv4(s.slice(7)) ? s.slice(7) : s;
  if (net.isIPv4(v4)) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(s)) return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith('::ffff:');
  return false;
}
async function refuse(u, lookup) {
  if (!/^https?:$/.test(u.protocol)) return 'not a web address';
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || /\.(localhost|local|lan|home|internal|intranet|corp)$/.test(host) || (!host.includes('.') && !host.includes(':')) || privateAddress(host)) return 'an address on this PC or its network';
  if (net.isIP(host)) return '';
  try { if ((await lookup(host, { all: true })).some((a) => privateAddress(a.address))) return 'an address on this PC or its network'; } catch { /* no such host: the request says so */ }
  return '';
}

// ------------------------------------------------------------------ what a file is, from its first bytes
// Only formats that cannot hold a script (no SVG). { type, ext, w, h }, sizes 0 when the header does not say.
export function pictureType(buf) {
  if (!buf || buf.length < 16) return null;
  const tag = buf.subarray(0, 12).toString('latin1');
  if (tag.startsWith('RIFF') && tag.endsWith('WEBP')) {
    const kind = buf.subarray(12, 16).toString('latin1'); let w = 0; let h = 0;
    if (kind === 'VP8X' && buf.length > 30) { w = 1 + buf.readUIntLE(24, 3); h = 1 + buf.readUIntLE(27, 3); }
    else if (kind === 'VP8 ' && buf.length > 30) { w = buf.readUInt16LE(26) & 0x3fff; h = buf.readUInt16LE(28) & 0x3fff; }
    else if (kind === 'VP8L' && buf.length > 25) { const b = buf.readUInt32LE(21); w = 1 + (b & 0x3fff); h = 1 + ((b >>> 14) & 0x3fff); }
    return { type: 'image/webp', ext: 'webp', w, h };
  }
  if (/^ftyp(avif|avis)/.test(buf.subarray(4, 12).toString('latin1'))) {
    const i = buf.subarray(0, 4096).indexOf('ispe');
    return { type: 'image/avif', ext: 'avif', w: i > 0 && buf.length > i + 16 ? buf.readUInt32BE(i + 8) : 0, h: i > 0 && buf.length > i + 16 ? buf.readUInt32BE(i + 12) : 0 };
  }
  let dim = null;
  try { dim = imageSize(buf); } catch { dim = null; } // a header cut short
  return dim ? { type: `image/${dim.ext}`, ext: dim.ext === 'jpeg' ? 'jpg' : dim.ext, w: dim.w, h: dim.h } : null;
}

// ------------------------------------------------------------------ choosing what fits the description
export const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
// The words of an address ("/2021/frog-in-a-top-hat.html" -> "2021 frog in a top hat"): many results have an empty or
// cut title while the page's or the file's name says what it shows.
const urlWords = (url) => { try { return decodeURIComponent(new URL(url).pathname).replace(/\.\w{2,5}$/, '').replace(/[^\p{L}\p{N}]+/gu, ' '); } catch { return ''; } };

// lists: [{ name, trusted, images: [{ title, image, page, thumb, w, h, size, by, license }] }], each in its source's own
// order. A picture only counts when its title, its page or its file name shares the description's words: a search engine
// answers nearly anything, and shows a browser it takes for a robot made-up results (laptop wallpapers for
// "Spooder-Man meme"). No picture is better than a random one. A web search engine (trusted) looks at the picture's
// page as a whole, so its order counts a little more than a picture library's, which matches tags. Best first.
// Things with the subject printed on them, drawings, AI pictures and stock clips come after a picture of the thing
// itself, unless the description asks for them ("frog sticker", "a drawing of…").
const NOT_THE_THING = /\b(?:t-?shirts?|shirts?|sweatshirts?|hoodies?|sweaters?|mugs?|stickers?|posters?|decals?|costumes?|plush(?:ie)?|toys?|ornaments?|for sale|etsy|redbubble|teepublic|clip ?art|coloring|colouring|vectors?|svg|illustrations?|cartoons?|drawings?|ai[- ]generated|generative ai|stock footage|video|template|how to draw|wallpapers?)\b/gi;
const wordsFor = (t) => new Set((String(t).toLowerCase().match(NOT_THE_THING) || []).map((w) => w.replace(/s$/, '')));
function besideIt(query, x) { const asked = wordsFor(query); return [...wordsFor(`${x.title || ''} ${urlWords(x.page)}`)].some((w) => !asked.has(w)); }
// ("photo" and "wild" say what kind of picture is wanted, not what is on it)
const KIND = /\b(?:images?|photos?|photographs?|pictures?|pics?|real|hd|4k|high[- ]quality|close[- ]?up|in the wild)\b/gi;
const topicOf = (q) => { const t = String(q).replace(KIND, ' ').replace(/\s+/g, ' ').trim(); return t.length > 1 ? t : q; };
export const aboutIt = (query, x) => relevance(`${x.title || ''} ${urlWords(x.page)} ${urlWords(x.image)}`, topicOf(query)).score;
export function rankImages(query, lists) {
  const all = []; const seen = new Set(); const perPage = new Map();
  for (const { name, trusted = false, images } of lists) {
    images.forEach((x, i) => {
      if (!/^https?:\/\//i.test(x.image || '') || seen.has(x.image)) return;
      seen.add(x.image);
      const rel = aboutIt(query, x); if (rel < 0.34) return;
      const size = /(\d{2,5})\s*[x×]\s*(\d{2,5})/.exec(x.size || '');
      const w = Number(x.w) || Number(size?.[1]) || 0; const h = Number(x.h) || Number(size?.[2]) || 0;
      if ((w && w < 120) || (h && h < 120)) return; // an icon
      const n = (perPage.get(x.page) || 0) + 1; if (x.page && n > 2) return; perPage.set(x.page, n); // not a whole row from one page
      all.push({ ...x, w, h, source: name, rel, score: rel * 1.5 + (trusted ? 0.6 : 0) + 0.5 * (1 - i / Math.max(images.length, 1)) - (besideIt(query, x) ? 0.7 : 0) });
    });
  }
  return all.sort((a, b) => b.score - a.score);
}

// The name a model uses for a picture: words of the description, two random characters (two searches for the same
// thing stay apart) and a number: web:frog-hat-k3-1.
export function pictureName(query, n, salt) {
  const words = [...keyTerms(query)].map((w) => w.normalize('NFD').replace(/[^a-z0-9]/g, '')).filter((w) => w.length > 1).slice(0, 3);
  return `web:${(words.join('-') || 'picture').slice(0, 32)}-${salt}-${n}`;
}

// ------------------------------------------------------------------ picture libraries that need no key
// Openly licensed pictures; both name the author and the license, which go with the picture.
const asJson = (r) => { if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`); return JSON.parse(r.text); };
export async function searchOpenverse(q, max, { fetch, base = 'https://api.openverse.org' }) {
  const j = asJson(await fetch(`${base}/v1/images/?q=${encodeURIComponent(q)}&page_size=${Math.min(max, 20)}&mature=false`, { headers: { accept: 'application/json' }, timeout: 8000 }));
  return (j.results || []).map((x) => ({ title: x.title || '', image: x.url, page: x.foreign_landing_url || x.url, thumb: x.thumbnail || '', w: x.width, h: x.height, by: x.creator || '', license: x.license ? `${/^(cc0|pdm)$/i.test(x.license) ? '' : 'CC '}${String(x.license).toUpperCase()}${x.license_version ? ` ${x.license_version}` : ''}`.trim() : '' }));
}
export async function searchCommons(q, max, { fetch, clean = (s) => s, base = 'https://commons.wikimedia.org' }) {
  const j = asJson(await fetch(`${base}/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${Math.min(max, 20)}&gsrsearch=${encodeURIComponent(`filetype:bitmap ${q}`)}&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiurlwidth=1280`, { headers: { accept: 'application/json' }, timeout: 8000 }));
  return Object.values(j.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0)).map((p) => {
    const i = p.imageinfo?.[0] || {}; const meta = i.extmetadata || {};
    return { title: String(p.title || '').replace(/^File:/, '').replace(/\.\w{2,5}$/, ''), image: i.thumburl || i.url, page: i.descriptionurl || '', thumb: '', w: i.thumbwidth || i.width, h: i.thumbheight || i.height, by: clean(String(meta.Artist?.value || '')).slice(0, 80), license: String(meta.LicenseShortName?.value || '').slice(0, 40) };
  }).filter((x) => x.image);
}
export async function searchBraveImages(q, max, { fetch, key, clean = (s) => s, base = 'https://api.search.brave.com' }) {
  const j = asJson(await fetch(`${base}/res/v1/images/search?q=${encodeURIComponent(q)}&count=${Math.min(max, 20)}&safesearch=strict`, { headers: { accept: 'application/json', 'x-subscription-token': key }, timeout: 8000 }));
  return (j.results || []).map((x) => ({ title: clean(x.title || ''), image: x.properties?.url || '', page: x.url || '', thumb: x.thumbnail?.src || '', w: x.properties?.width, h: x.properties?.height }));
}
export async function searchSearxngImages(q, max, { fetch, searchUrl, clean = (s) => s }) {
  const j = asJson(await fetch(`${searchUrl}&categories=images&safesearch=1`, { headers: { accept: 'application/json' }, timeout: 8000 }));
  return (j.results || []).filter((x) => x?.img_src).slice(0, max).map((x) => ({ title: clean(x.title || ''), image: String(x.img_src).replace(/^\/\//, 'https://'), page: x.url || '', thumb: String(x.thumbnail_src || '').replace(/^\/\//, 'https://'), size: x.resolution || '' }));
}

// ------------------------------------------------------------------ finding, downloading, keeping
// dir: the folder they are kept in. sources: [{ name, trusted, run(query, { max, signal, ctx }) }], asked in order until
// there are enough good ones; a source whose run is missing is skipped.
export function createWebImages({ dir, sources = () => [], userAgent = '', fetchImpl = (...a) => fetch(...a), lookup = dns.lookup, blocked = () => '' }) {
  const meta = (key) => path.join(dir, `${key}.json`);

  // One picture's bytes: redirects one at a time (each address checked), at most MAX_BYTES, and really a picture.
  async function download(address, signal) {
    let u = new URL(address);
    for (let hop = 0; ; hop++) {
      const why = blocked(u.href) || await refuse(u, lookup);
      if (why) throw new Error(why);
      const r = await fetchImpl(u, { redirect: 'manual', signal: AbortSignal.any([AbortSignal.timeout(8000), ...(signal ? [signal] : [])]), headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9', ...(userAgent ? { 'user-agent': userAgent } : {}) } });
      const to = [301, 302, 303, 307, 308].includes(r.status) && r.headers.get('location');
      if (to) { try { await r.body?.cancel(); } catch { /* closed */ } if (hop >= 4) throw new Error('too many redirects'); u = new URL(to, u); continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (Number(r.headers.get('content-length')) > MAX_BYTES) throw new Error('too large');
      const parts = []; let size = 0;
      for await (const c of r.body) { size += c.length; if (size > MAX_BYTES) throw new Error('too large'); parts.push(c); } // (leaving the loop closes the connection)
      const buf = Buffer.concat(parts.map((c) => Buffer.from(c)));
      const type = pictureType(buf);
      if (!type) throw new Error('not a picture');
      if ((type.w && type.w < 100) || (type.h && type.h < 100)) throw new Error('too small');
      return { buf, ...type };
    }
  }
  // The full picture, or the search engine's own small copy of it when its site refuses or it is too large.
  async function getPicture(x, signal) {
    try { return await download(x.image, signal); }
    catch (e) { if (signal?.aborted || !/^https:\/\//i.test(x.thumb || '')) throw e; return { ...(await download(x.thumb, signal)), small: true }; }
  }
  async function keep(x, pic) {
    const key = [...crypto.randomBytes(16)].map((b) => (b % 36).toString(36)).join('');
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(path.join(dir, `${key}.${pic.ext}`), pic.buf);
    const info = { key, ext: pic.ext, type: pic.type, w: pic.w || x.w || 0, h: pic.h || x.h || 0, title: String(x.title || '').replace(/\s+/g, ' ').trim().slice(0, 160), page: String(x.page || x.image).slice(0, 800), image: String(x.image).slice(0, 800), thumb: String(x.thumb || '').slice(0, 800), by: String(x.by || '').slice(0, 80), license: String(x.license || '').slice(0, 40), source: x.source || '', at: Date.now() };
    await fsp.writeFile(meta(key), JSON.stringify(info));
    return info;
  }
  async function tidy() {
    const files = [];
    for (const f of await fsp.readdir(dir).catch(() => [])) { if (f.endsWith('.json')) continue; const st = await fsp.stat(path.join(dir, f)).catch(() => null); if (st) files.push({ f, size: st.size, at: st.mtimeMs }); }
    let total = files.reduce((n, x) => n + x.size, 0);
    for (const x of files.sort((a, b) => a.at - b.at)) { if (total <= KEEP_BYTES) break; await fsp.rm(path.join(dir, x.f), { force: true }).catch(() => {}); total -= x.size; }
  }

  // { query, images: [{ id, key, title, page, site, w, h, by, license, source }], tried: [{ name, why }] }
  async function find(query, { count = 3, signal, ctx } = {}) {
    const q = String(query || '').replace(/\s+/g, ' ').trim().replace(/^(?:an? |the )?(?:real )?(?:images?|pictures?|photos?|pics?) (?:of|showing|with) (?=\S)/i, '').slice(0, 300);
    if (!q) throw new Error('query is required: describe what the picture should show');
    const shown = Math.min(8, Math.max(1, Math.round(Number(count) || 3)));
    const want = Math.min(8, Math.max(4, shown * 2)); // a few more than asked for, so there is something to choose from
    const lists = []; const tried = [];
    for (const s of sources()) {
      if (!s?.run) continue;
      if (rankImages(q, lists).length >= want + 2) break;
      try {
        const images = await s.run(q, { max: 24, signal, ctx });
        if (images.some((x) => aboutIt(q, x) >= 0.34)) lists.push({ name: s.name, trusted: !!s.trusted, images }); else tried.push({ name: s.name, why: images.length ? 'results not about the description' : 'no pictures' });
      } catch (e) { if (signal?.aborted) break; tried.push({ name: s.name, why: String(e?.cause?.code || e?.message || e).split('\n')[0].slice(0, 120) }); }
    }
    const ranked = rankImages(q, lists).slice(0, want * 3);
    // Six at a time, best first. It stops at enough, or after 6 seconds with as many as were asked for: one slow site
    // is not worth the wait.
    const got = []; const hashes = new Set(); let next = 0; const enough = new AbortController(); const since = Date.now();
    const stop = signal ? AbortSignal.any([signal, enough.signal]) : enough.signal;
    const hurry = setInterval(() => { if (got.length >= shown && Date.now() - since > 6000) enough.abort(); }, 250);
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < ranked.length && !stop.aborted) {
        const at = next++;
        try {
          const pic = await getPicture(ranked[at], stop);
          if (stop.aborted) return;
          const hash = crypto.createHash('sha1').update(pic.buf).digest('hex');
          if (hashes.has(hash)) continue; // the same picture on another site
          hashes.add(hash); got.push({ at, x: ranked[at], pic });
          if (got.length >= want) enough.abort();
        } catch { /* the next one */ }
      }
    })).finally(() => clearInterval(hurry));
    if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
    if (ranked.length && !got.length) tried.push({ name: 'the pictures\' own sites', why: 'none let the picture be downloaded' });
    const salt = crypto.randomBytes(2).readUInt16BE(0).toString(36).slice(-2).padStart(2, 'x');
    const images = [];
    for (const { x, pic } of got.sort((a, b) => a.at - b.at).slice(0, want)) {
      const info = await keep(x, pic);
      images.push({ id: pictureName(q, images.length + 1, salt), key: info.key, title: info.title, page: info.page, site: siteOf(info.page), w: info.w, h: info.h, ...(info.by ? { by: info.by } : {}), ...(info.license ? { license: info.license } : {}), source: info.source });
    }
    tidy().catch(() => {});
    return { query: q, count: shown, images, tried };
  }

  // The kept picture behind a key: { path, type }. One that was tidied away is downloaded again from where it was found.
  async function file(key) {
    if (!KEY.test(String(key || ''))) return null;
    let info; try { info = JSON.parse(await fsp.readFile(meta(key), 'utf8')); } catch { return null; }
    if (!/^(png|jpg|gif|webp|avif)$/.test(info.ext)) return null;
    const p = path.join(dir, `${key}.${info.ext}`);
    if (fs.existsSync(p)) return { path: p, type: info.type, info };
    try { const pic = await getPicture(info); if (pic.ext !== info.ext) return null; await fsp.writeFile(p, pic.buf); return { path: p, type: info.type, info }; } catch { return null; }
  }
  return { find, file };
}

// ------------------------------------------------------------------ what the model reads
// Titles and site names are other people's words, marked as such by the tool result around it (public/safety.js).
export function formatFoundImages(r, { canShow = true } = {}) {
  const imgs = Array.isArray(r?.images) ? r.images : [];
  if (!imgs.length) return `No pictures found for "${r?.query || ''}".`;
  const line = (x, i) => `[${i + 1}] ${canShow ? `${x.id} · ` : ''}${x.title || '(no title)'} · ${x.site}${x.w && x.h ? ` · ${x.w}×${x.h}` : ''}${x.license ? ` · ${x.license}` : ''}${canShow ? '' : `\n    ${x.page}`}`;
  const list = imgs.map(line).join('\n');
  if (!canShow) return `Pictures found for "${r.query}":\n${list}\n\nThis is a terminal, so pictures cannot be shown here: give the user the titles that fit with their links.`;
  const first = imgs[0].id; const second = (imgs[1] || imgs[0]).id;
  return `Pictures found for "${r.query}". The user has NOT seen them yet:\n${list}\n\nShow the ${r.count === 1 ? 'one that fits best' : `${r.count} that fit best`} by writing this in your reply, on a line of its own:\n![short caption](${first})${imgs.length > 1 ? `\nSeveral next to each other on one line become a row: ![caption](${first}) ![caption](${second})` : ''}\nUse these web: names exactly, never a made-up one or an outside address. The link to the source is added under each picture for you. Leave out any that do not show what was asked; if none do, search once more with a more exact description. Do not talk about this list in your reply.`;
}
