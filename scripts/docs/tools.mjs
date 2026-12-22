// The "built-in tools" badge at the top of the README, in all ten languages: how many tools Comedy Harness itself has.
//   node scripts/docs/tools.mjs          count them and write the number into every README
//   node scripts/docs/tools.mjs --check  write nothing; exit 1 when a README shows another number
//
// The same tools as Customizations → Tools → Built In: not those of REA, MCP servers and extensions (they depend on what
// is set up), and not the older names that still work (public/toolchoice.js: use_skill is find_guide, monitor is sleep_timer).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGS } from '../../public/i18n.js';
import { OLD_TOOLS } from '../../public/toolchoice.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const READMES = LANGS.map((l) => (l.code === 'en' ? 'README.md' : `README.${l.code}.md`));
export const BADGE = /(<img alt="[^"\d]*)(\d+)(" src="https:\/\/img\.shields\.io\/badge\/built--in_tools-)(\d+)(-ED2553\?style=flat-square">)/g;

// TOOL_DEFS of public/app.js, which needs a browser to run: the part that fills it is run here by itself, with what it
// imports. A tool added there in any way is counted; one that needs something new stops this with its name.
export async function appToolDefs() {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const from = app.indexOf('const TOOL_DEFS = {'); const to = app.indexOf('const EXTRA_PLAN_NAMES', from);
  if (from < 0 || to < 0) throw new Error('TOOL_DEFS is no longer where scripts/docs/tools.mjs looks for it in public/app.js');
  const part = app.slice(from, to); const known = {};
  for (const [, names, file] of app.matchAll(/^import \{([^}]+)\} from '(\/[^']+)';/gm)) {
    const used = names.split(',').map((n) => n.trim().split(/\s+as\s+/)).filter(([n, as = n]) => n && new RegExp(`\\b${as}\\b`).test(part)); if (!used.length) continue;
    const mod = await import(pathToFileURL(path.join(ROOT, 'public', file)).href);
    for (const [n, as = n] of used) known[as] = mod[n];
  }
  return new Function(...Object.keys(known), `${part}\nreturn TOOL_DEFS;`)(...Object.values(known));
}
export const builtInTools = async () => Object.keys(await appToolDefs()).filter((n) => !OLD_TOOLS.includes(n)).sort();

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const count = String((await builtInTools()).length); const check = process.argv.includes('--check'); let wrong = 0;
  for (const f of READMES) {
    const file = path.join(ROOT, f); const text = fs.readFileSync(file, 'utf8');
    if (text.match(BADGE)?.length !== 1) { console.error(`${f}: no badge with the number of built-in tools`); wrong++; continue; }
    const now = text.replace(BADGE, (all, a, n1, b, n2, c) => a + count + b + count + c); if (now === text) continue;
    if (check) { console.error(`${f}: the badge is out of date (run: node scripts/docs/tools.mjs)`); wrong++; } else fs.writeFileSync(file, now);
  }
  console.log(`${count} built-in tools`);
  if (wrong) process.exit(1);
}
