// "[Link to recipe]" with nothing behind it (2027-01-01): a small model that read five pages writes where a link belongs, and leaves the
// address out. The pages it read are known, so the address is put in: of the page whose name stands beside it. Only in an answer that
// searched the web, and only when the page is sure: "[Link to our website]" in a letter somebody asked for stays as it is.
// Pure: no browser or Node APIs.
import { sitesIn } from './thoughtline.js';

const SLOT = /\[((?:(?:insert|add|put|your|the|a|see|visit|click|direct|full|official|source|website|recipe)\s+){0,3}(?:hyper)?(?:link|url|tautan|enlace|lien|ссылка|链接|連結|リンク|링크)(?![\p{L}])[^\]\n]{0,40})\](?!\(|\[|:)/giu;
const letters = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const words = (t) => String(t).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
const LITTLE = new Set(['the', 'and', 'for', 'with', 'from', 'this', 'that', 'your', 'you', 'are', 'best', 'how', 'www', 'com', 'org', 'net', 'link', 'url', 'recipe', 'offers', 'page', 'guide']);

// How sure is it that these words are about that page? Its site's name beside the link says it, or most of its title.
function fits(near, site) {
  const host = letters(site.host.replace(/^(?:www|en|m|blog)\./, '').replace(/\.(?:co|com|org|net|gov|edu|ac)(?:\.\w+)?$|\.\w+$/, '')); const all = letters(near);
  if (host.length >= 4 && all.includes(host)) return 1;
  const title = [...new Set(words(site.title))].filter((w) => !LITTLE.has(w)); const have = new Set(words(near)); const n = title.filter((w) => have.has(w)).length;
  return title.length >= 2 && n >= 2 ? n / title.length : 0;
}
export function fillLinks(text, evidence) {
  const src = String(text ?? ''); SLOT.lastIndex = 0; if (!SLOT.test(src)) return src; const sites = sitesIn(evidence); if (!sites.length) return src;
  const used = new Set();
  return src.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, i, parts) => (i % 2 ? part : part.replace(SLOT, (all, label, at) => {
    // What stands beside it: its own line, and what is above it up to the start of that point of the list.
    const before = (parts.slice(0, i).join('') + part.slice(0, at)).split('\n'); let near = ''; for (let k = before.length - 1, n = 0; k >= 0 && n < 6; k--, n++) { near = `${before[k]}\n${near}`; if (/^\s{0,3}(?:\d+[.)]|[-*•]|#{1,6})\s/.test(before[k]) || (n && !before[k].trim())) break; }
    near += part.slice(at + all.length).split('\n')[0];
    const best = sites.map((s) => ({ s, n: fits(near, s) })).filter((x) => x.n >= 0.6 && !used.has(x.s.url)).sort((a, b) => b.n - a.n)[0]; if (!best) return all;
    used.add(best.s.url); return `[${label.replace(/^(?:insert|add|put)\s+/i, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase())}](${best.s.url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
  }))).join('');
}
