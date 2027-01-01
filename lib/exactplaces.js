// Questions with an exact answer that one place knows (2027-01-01): "what is the newest version of Node.js?" took a small model four
// searches, and the pages spoke of version 7. endoflife.date has the versions of some 400 programs and systems with their dates, npm
// those of its packages. Both are free and answer a program without a key. They are asked beside the search engines, only when the
// question is about a version, and their answer stands first. Nothing but the name of the program is sent.
import { exactNow } from './exactnow.js';

const DAY = 86_400_000;
// "newest version of X", "X latest release", "what version is X on", in the app's languages.
const NEWEST = /\b(?:newest|latest|current|last|most recent|stable|lts|up[- ]to[- ]date|terbaru|terkini|[úu]ltim[ao]|m[áa]s reciente|mais recente|derni[èe]re?|neuest\w*|aktuell\w*)\b|последн|новейш|текущ|最新|最近|现在|최신|현재/iu;
const VERSION = /\b(?:versions?|releases?|lts|build|versi|rilis|versi[óo]n(?:es)?|vers[ãa]o|versionen|eol|end of (?:life|support))\b|верси|релиз|版|バージョン|リリース|버전|릴리스/iu;
export const asksVersion = (q) => { const s = String(q || ''); return s.length <= 200 && VERSION.test(s) && (NEWEST.test(s) || /\b(?:what|which|apa|berapa|qu[ée]|qual|quelle?|welche)\b|какая|どの|哪个|몇/iu.test(s)); };

// What people call them -> the name endoflife.date has.
const ALIAS = { node: 'nodejs', 'node js': 'nodejs', golang: 'go', postgres: 'postgresql', dotnet: 'dotnet', 'c#': 'dotnet', net: 'dotnet', jdk: 'openjdk-builds-from-oracle', java: 'openjdk-builds-from-oracle', k8s: 'kubernetes', mac: 'macos', osx: 'macos', 'mac os': 'macos', iphone: 'ios', 'windows 11': 'windows', 'windows 10': 'windows', 'internet explorer': 'internet-explorer', vuejs: 'vue', 'vue js': 'vue', reactjs: 'react', 'react js': 'react', nextjs: 'nextjs', 'next js': 'nextjs', mongo: 'mongodb', elastic: 'elasticsearch', rails: 'rails', 'ruby on rails': 'rails', spring: 'spring-framework', tf: 'tensorflow' };
const words = (t) => ` ${String(t).toLowerCase().replace(/(\w)\.(js|io|net)\b/g, '$1 $2').replace(/[^\p{L}\p{N}#+ ]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
const LITTLE = new Set(['go', 'on', 'the', 'next', 'angular', 'express', 'flow', 'apache', 'internet', 'composer', 'ember', 'hack', 'notepad']); // (a word of a sentence too: only as written like a name, or right beside "version")
export function productIn(q, all) {
  const t = words(q); const raw = String(q);
  for (const [say, slug] of Object.entries(ALIAS).sort((a, b) => b[0].length - a[0].length)) if (t.includes(` ${say} `) && all.includes(slug)) return slug;
  const hits = all.filter((slug) => t.includes(` ${slug.replace(/-/g, ' ')} `)).sort((a, b) => b.length - a.length);
  return hits.find((slug) => !LITTLE.has(slug) || new RegExp(`\\b${slug[0].toUpperCase()}${slug.slice(1)}\\b`).test(raw) || new RegExp(`\\b${slug} (?:versions?|releases?|lang)\\b|\\b(?:of|for) ${slug}\\b`, 'i').test(raw)) || '';
}
// "the npm package express", "express on npm", "npm express version"
const PKG = '(@?[a-z0-9][\\w.-]*(?:\\/[\\w.-]+)?)'; const NO_PKG = /^(?:package|versions?|releases?|latest|newest|current|stable|module|library|of|for|the|an?|is|on|in)$/i;
export const packageIn = (q) => { for (const re of [`\\b(?:npm|node) (?:package|module|library)\\s+${PKG}`, `${PKG}\\s+(?:npm (?:package|module|library)|on npm|from npm)\\b`, `\\bnpm\\s+${PKG}`]) { const n = new RegExp(re, 'i').exec(String(q))?.[1]; if (n && !NO_PKG.test(n)) return n.replace(/[.,]+$/, ''); } return ''; };
const nice = (d) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? String(d || '') : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
// The list of endoflife.date as a few sentences.
export function versionsText(list, now = new Date()) {
  const open = (x) => x.eol === false || (typeof x.eol === 'string' && new Date(x.eol) > now) || x.eol === undefined; const top = list[0]; if (!top) return ''; const until = (x) => (typeof x.eol === 'string' ? `, updates until ${nice(x.eol)}` : '');
  const one = (x) => `${x.cycle}${x.latest && String(x.latest) !== String(x.cycle) ? ` (newest: ${x.latest}${x.latestReleaseDate ? `, ${nice(x.latestReleaseDate)}` : ''})` : x.releaseDate ? ` (${nice(x.releaseDate)})` : ''}${x.lts === true || (typeof x.lts === 'string' && new Date(x.lts) <= now) ? ', long-term support' : ''}${until(x)}`;
  return `The newest version is ${top.latest || top.cycle}${top.latestReleaseDate || top.releaseDate ? `, from ${nice(top.latestReleaseDate || top.releaseDate)}` : ''}. All that still get updates: ${list.filter(open).slice(0, 6).map(one).join('; ') || one(top)}.`;
}

// fetch(url, { timeout, signal }) -> { status, text }. -> a search result, or null.
export function createExactPlaces({ fetch, clock = () => Date.now() }) {
  let all = null; // { at, list }
  const json = async (url, signal, timeout = 2600) => { const r = await fetch(url, { headers: { accept: 'application/json' }, timeout, signal }); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return JSON.parse(r.text); };
  async function products(signal) { if (all && clock() - all.at < DAY) return all.list; const list = await json('https://endoflife.date/api/all.json', signal); all = { at: clock(), list: Array.isArray(list) ? list.map(String) : [] }; return all.list; }
  return async function exact(q, { signal, mayRead = () => true } = {}) {
    const now = await exactNow(q, { json: (url, s) => json(url, s, 6000), signal, mayRead }).catch((e) => { if (signal?.aborted) throw e; return null; }); if (now) return now; // (the weather, exchange rates)
    if (!asksVersion(q)) return null;
    const name = packageIn(q);
    try {
      if (name && mayRead('https://www.npmjs.com/')) { const d = await json(`https://registry.npmjs.org/${name.toLowerCase().replace('/', '%2f')}/latest`, signal); if (d?.version) return { title: `${d.name}: the newest version on npm`, url: `https://www.npmjs.com/package/${d.name}`, snippet: `The newest version is ${d.version}.${d.description ? ` ${String(d.description).slice(0, 200)}` : ''}${d.engines?.node ? ` Needs Node.js ${d.engines.node}.` : ''}`, provider: 'npm' }; }
      if (!mayRead('https://endoflife.date/')) return null; const slug = productIn(q, await products(signal)); if (!slug) return null;
      const list = await json(`https://endoflife.date/api/${slug}.json`, signal); const text = Array.isArray(list) ? versionsText(list, new Date(clock())) : ''; return text ? { title: `${slug}: versions and how long they get updates`, url: `https://endoflife.date/${slug}`, snippet: text, provider: 'endoflife.date' } : null;
    } catch (e) { if (signal?.aborted) throw e; return null; } // (the search goes on without it)
  };
}
