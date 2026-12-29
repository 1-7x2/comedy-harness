// comedy prompts: your own "/" commands, which are saved prompts (Skills in the app). They are used in a chat by their
// name; here they are written, changed and deleted, with the same rules as in the app.
import { findCommand } from '../../public/commands.js';
import { theme as C } from '../cli-ui.js';

const USAGE = 'Usage: comedy prompts [show <name> | add <name> "<prompt>" ["<what it does>"] | change <name> prompt|description|name "<new>" | delete <name>]';
const plain = (n) => String(n || '').trim().replace(/^\//, '').toLowerCase();

export async function managePrompts(srv, [rawSub = 'list', name = '', ...rest], { ask = null, yes = false } = {}) {
  const sub = String(rawSub || 'list').toLowerCase();
  const list = srv.settings.skills || []; const it = list.find((x) => x.name === plain(name)); const save = (skills) => srv.callApi('PUT', '/api/settings', { skills });
  const free = (n) => { if (!/^[a-z0-9-]{1,24}$/.test(n)) throw new Error('Use 1 to 24 letters, numbers or dashes for the name.'); if (findCommand(`/${n}`)) throw new Error(`/${n} is a built-in command. Pick another name.`); if (list.some((x) => x.name === n && x !== it)) throw new Error(`You already have a prompt /${n}.`); return n; };
  const mine = () => { if (!it) throw new Error(name ? `There is no prompt /${plain(name)}. comedy prompts lists them.` : USAGE); return it; };
  if (sub === 'list' || sub === 'ls') {
    if (!list.length) { console.log('No prompts of your own yet. comedy prompts add <name> "<prompt>" saves one.'); return; }
    const wide = Math.max(...list.map((x) => x.name.length)) + 3; for (const x of list) console.log(`  ${C.accentSoft}${`/${x.name}`.padEnd(wide)}${C.reset}${C.muted}${x.description || x.prompt.replace(/\s+/g, ' ').slice(0, 80)}${C.reset}`); return;
  }
  if (sub === 'show') { const x = mine(); console.log(`${C.bold}/${x.name}${C.reset}${x.description ? ` ${C.muted}${x.description}${C.reset}` : ''}\n${x.prompt}`); return; }
  if (sub === 'add') {
    const [prompt = '', description = ''] = rest; if (it) throw new Error(`You already have a prompt /${it.name}.`); if (!name || !prompt.trim()) throw new Error(USAGE);
    const n = free(plain(name)); await save([...list, { name: n, description: description.trim(), prompt: prompt.trim() }]); console.log(`Added /${n}. Type it in a chat; what you write after it goes to the end of the prompt, or where $ARGUMENTS stands.`); return;
  }
  if (sub === 'change') {
    const [rawWhat = '', ...value] = rest; const what = String(rawWhat).toLowerCase(); const v = value.join(' ').trim(); const x = mine(); if (!['prompt', 'description', 'name'].includes(what) || (!v && what !== 'description')) throw new Error(USAGE);
    await save(list.map((y) => (y === x ? { ...x, [what]: what === 'name' ? free(plain(v)) : v } : y))); console.log(what === 'name' ? `/${x.name} → /${plain(v)}` : `Changed the ${what} of /${x.name}`); return;
  }
  if (['delete', 'remove', 'rm'].includes(sub)) {
    const x = mine(); if (!yes && !(await ask?.(`Delete /${x.name}? (y/N): `))) { console.log('Nothing was deleted'); return; }
    await save(list.filter((y) => y !== x)); console.log(`Deleted /${x.name}`); return;
  }
  throw new Error(USAGE);
}
