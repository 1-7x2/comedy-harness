// How old a web page is, from what it says about itself: the day it was changed last, or published. Search engines rarely say it, and an AI
// that doesn't know it takes an article from 2019 for today's (roadmap item T54). Only from the places that are meant for it: a
// date somewhere in the text can be anything.
const NAMES = [ // best first: [changed, published]
  ['article:modified_time', 'article:published_time'], ['og:updated_time', 'og:published_time'], ['last-modified', 'date'], ['dcterms.modified', 'dcterms.date'], ['dc.date.modified', 'dc.date'], ['revised', 'pubdate'], ['lastmod', 'publishdate'], ['', 'publish-date'], ['', 'parsely-pub-date'], ['', 'sailthru.date'], ['', 'citation_publication_date'], ['', 'citation_date'], ['', 'article.published'],
];
const DAY = 864e5;
// "2026-12-30T10:00:00+01:00", "Dec 30, 2026", "20261230" -> "2026-12-30", or '' (also for a day that can't be: before the web, or next week)
export function dayIn(value, now = Date.now()) {
  const v = String(value ?? '').trim().slice(0, 60); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v) || /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(v); let at = NaN;
  if (m) at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])); else if (/\d{4}/.test(v) && /[a-z]{3}/i.test(v)) { const d = new Date(`${v.replace(/\s+\d{1,2}:\d{2}.*$/, '')} UTC`); at = d.getTime(); } else if (/^\d{10}(?:\d{3})?$/.test(v)) at = Number(v) * (v.length === 10 ? 1000 : 1);
  if (!Number.isFinite(at) || at < Date.UTC(1991, 0, 1) || at > now + 2 * DAY) return ''; if (m && (Number(m[2]) > 12 || Number(m[3]) > 31)) return ''; return new Date(at).toISOString().slice(0, 10);
}
// A search result with its day, when there is one
export const dated = (x, value) => { const day = dayIn(value); return day ? { ...x, date: day } : x; };
const attr = (tag, name) => { const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? m[1] ?? m[2] ?? m[3] ?? '' : ''; };

// html: the page as it was downloaded. -> "2026-12-30" or ''
export function pageDate(html, now = Date.now()) {
  const t = String(html || ''); const head = t.slice(0, 400_000); const said = new Map(); let changed = ''; let made = '';
  for (const m of head.matchAll(/<meta\b[^>]{5,1500}>/gi)) { const name = (attr(m[0], 'property') || attr(m[0], 'name') || attr(m[0], 'itemprop') || '').toLowerCase(); if (!name || said.has(name) || !/dat|time|modif|revis|publish|lastmod/.test(name)) continue; const day = dayIn(attr(m[0], 'content'), now); if (day) said.set(name, day); }
  for (const m of head.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]{0,200000}?)<\/script>/gi)) { changed ||= dayIn(/"dateModified"\s*:\s*"([^"]{6,40})"/.exec(m[1])?.[1], now); made ||= dayIn(/"datePublished"\s*:\s*"([^"]{6,40})"/.exec(m[1])?.[1], now); if (changed && made) break; }
  changed ||= said.get('datemodified') || ''; made ||= said.get('datepublished') || ''; for (const [c, p] of NAMES) { changed ||= (c && said.get(c)) || ''; made ||= said.get(p) || ''; }
  if (!changed && !made) for (const m of head.matchAll(/<time\b[^>]{0,400}>/gi)) { const day = /\b(?:pubdate|datePublished|dateModified|published|updated|entry-date|post-date)\b/i.test(m[0]) ? dayIn(attr(m[0], 'datetime'), now) : ''; if (day) { made = day; break; } }
  return changed > made ? changed : made || changed; // (a page "changed" before it was published says the wrong thing)
}
