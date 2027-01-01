// comedy tools: the tools AIs made (public/owntools.js), as the group "Made by AI" of the Tools window. /tools made … is the same in a chat.
//   comedy tools                     all of them, with who made them and how their last call went
//   comedy tools show <name>         what it does, in full
//   comedy tools off|on <name …>     turned off, no model sees it
//   comedy tools delete <name …>     undo brings the newest deleted one back
//   comedy tools undo <name>         back to the version before
import { OWN, ownName, toolText } from '../../public/owntools.js';

const day = (at) => (at ? new Date(at).toISOString().slice(0, 10) : '');
// -> the lines to print. Throws with a sentence for the person when it can't be done.
export async function ownToolsCommand(store, args = []) {
  const [what = 'list', ...names] = args.map(String); const action = { ls: 'list', remove: 'delete', rm: 'delete', enable: 'on', disable: 'off' }[what] || what; const all = await store.list();
  if (action === 'list') return all.length ? [`Made by AI: ${all.length} tool${all.length === 1 ? '' : 's'}`, ...all.map((t) => `  ${t.on ? '●' : '○'} ${OWN}${t.name}${t.on ? '' : ' (off)'}  ${t.about}\n      made by ${t.made.by || 'an AI'}${t.made.at ? `, ${day(t.made.at)}` : ''}${t.changed ? ` · changed by ${t.changed.by === 'the user' ? 'you' : t.changed.by || 'an AI'}, ${day(t.changed.at)}` : ''} · used ${t.uses}×${t.last && !t.last.ok ? ` · its last call failed: ${t.last.error}` : ''}`), '', 'comedy tools show|on|off|undo|delete <name>'] : ['No tools made yet. Ask for something no tool can do, and the AI makes one (you are asked first).'];
  if (!['show', 'on', 'off', 'delete', 'undo'].includes(action)) throw new Error(`There is no “comedy tools ${what}”. Try: comedy tools, comedy tools show|on|off|undo|delete <name>.`);
  const wanted = names.flatMap((n) => (/^(?:all|\*)$/i.test(n) ? all.map((t) => t.name) : [ownName(n)])).filter(Boolean); if (!wanted.length) throw new Error(`Which tool? comedy tools ${action} <name>. comedy tools lists them.`);
  const out = [];
  for (const n of wanted) {
    const t = all.find((x) => x.name === n); if (!t && action !== 'undo') throw new Error(`There is no tool “${OWN}${n}”. comedy tools lists them.`);
    if (action === 'show') out.push(toolText(t), ...(t.history.length ? ['', `Older versions: ${t.history.map((h) => `${day(h.at)}${h.by ? ` by ${h.by}` : ''}`).join(', ')}`] : []));
    else if (action === 'delete') { await store.remove(n); out.push(`Deleted ${OWN}${n}. comedy tools undo ${n} brings it back.`); }
    else if (action === 'undo') { const r = await store.undo(n, { by: 'the user' }); out.push(r.how === 'deleted' ? `${OWN}${n} is back.` : `${OWN}${n} is back to the version before.`); }
    else { await store.set(n, { on: action === 'on' }); out.push(`${OWN}${n} is ${action} now.`); }
  }
  return out;
}
