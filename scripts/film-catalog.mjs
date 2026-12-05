// The list of film transitions and effects in skills/film-transitions/SKILL.md, made from the library itself
// (lib/media/page/film/transitions), so the guide never names one that does not exist.
//   node scripts/film-catalog.mjs          rewrite the list in the guide
//   node scripts/film-catalog.mjs --check  exit 1 if the guide's list is out of date
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installPageHooks } from './film-hooks.mjs';

installPageHooks();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'lib', 'media', 'page', 'film', 'transitions');
const GUIDE = path.join(ROOT, 'skills', 'film-transitions', 'SKILL.md');
const TITLES = { blends: 'Blends', wipes: 'Wipes and masks', kinetic: 'Camera moves', dve: '3D (cards, cubes)', optical: 'Light and lens', warp: 'Warps', glitch: 'Glitch', content: 'Content-aware', stingers: 'Stingers and overlays', depth: 'Depth and layers', shatter: 'Shatter, tiles, particles', temporal: 'Time', sims: 'Simulations', npr: 'Drawn looks', layout: 'Layouts and type', spectral: 'Frequency', looks: 'Looks' };

export async function catalog() {
  const { CLASSES } = await import(pathToFileURL(path.join(DIR, 'index.js')).href);
  const tLines = []; const eLines = [];
  const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  const item = (d) => {
    const opts = Object.entries(d.options || {}).map(([k, v]) => (d.enums?.[k] ? `${k}: ${d.enums[k].join('|')}` : `${k} ${show(v)}`));
    // other names that share a stem are written once: `push-left|right|up|down`
    const groups = new Map();
    for (const a of Object.keys(d.aliases || {})) {
      const i = a.lastIndexOf('-'); const stem = i > 0 ? a.slice(0, i) : a;
      if (!groups.has(stem)) groups.set(stem, []);
      groups.get(stem).push(i > 0 ? a.slice(i + 1) : '');
    }
    const aliases = [...groups].flatMap(([stem, ends]) => (ends.length > 1 && ends.every(Boolean) ? [`${stem}-${ends.join('|')}`] : ends.map((e) => (e ? `${stem}-${e}` : stem))));
    return `\`${d.name}\`${aliases.length ? ` (also ${aliases.map((a) => `\`${a}\``).join(', ')})` : ''}${opts.length ? `: ${opts.join(', ')}` : ''}`;
  };
  for (const c of CLASSES) {
    const file = path.join(DIR, `${c}.js`);
    if (!fs.existsSync(file)) continue;
    const mod = await import(pathToFileURL(file).href);
    if (mod.transitions?.length) tLines.push(`- **${TITLES[c] || c}**: ${mod.transitions.map(item).join('; ')}.`);
    if (mod.effects?.length) eLines.push(`- **${TITLES[c] || c}**: ${mod.effects.map(item).join('; ')}.`);
  }
  return ['Transitions (option defaults shown; `a|b|c` = one of):', '', ...tLines, '', 'Effects (`strength` follows the effect in and out; timed with `at` and `duration`, or lasting):', '', ...eLines].join('\n');
}

// every name (and other name) of a transition or an effect
export async function names() {
  const { CLASSES } = await import(pathToFileURL(path.join(DIR, 'index.js')).href);
  const out = new Set();
  for (const c of CLASSES) {
    const file = path.join(DIR, `${c}.js`);
    if (!fs.existsSync(file)) continue;
    const mod = await import(pathToFileURL(file).href);
    for (const d of [...(mod.transitions || []), ...(mod.effects || [])]) for (const n of [d.name, ...Object.keys(d.aliases || {})]) out.add(n);
  }
  return out;
}

const START = '<!-- catalog: written by scripts/film-catalog.mjs from lib/media/page/film/transitions -->';
const END = '<!-- /catalog -->';
export function withCatalog(md, list) {
  const a = md.indexOf(START); const b = md.indexOf(END);
  if (a < 0 || b < a) throw new Error('The guide has no catalog markers.');
  return `${md.slice(0, a + START.length)}\n${list}\n${md.slice(b)}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const md = fs.readFileSync(GUIDE, 'utf8').replace(/\r\n/g, '\n');
  const next = withCatalog(md, await catalog());
  if (process.argv.includes('--check')) {
    if (next !== md) { console.log('skills/film-transitions/SKILL.md: the transition list is out of date (node scripts/film-catalog.mjs).'); process.exit(1); }
    console.log(`up to date (${md.length} chars)`);
  } else {
    fs.writeFileSync(GUIDE, next);
    console.log(`wrote the list: the guide is ${next.length} chars`);
  }
}
