// `comedy personalization …` and /about-me in a chat: the terminal's half of the Personalization window
// (public/personalizationwindow.js). The rules, and what a model is told, are in public/personalization.js.
import { FIELDS, TRAITS, addTone, normalizePersonalization, personalizationRows, removeTone, setPersonal, toneOf } from '../../public/personalization.js';
import { theme as C } from '../cli-ui.js';

const HELP = [
  ['extra <on|off>', 'Extra Response Mode: a real model answers every question, also dice and math'],
  ['tone <name>', 'How it sounds: professional, friendly, candid, quirky, efficient, cynical, one of yours, or default'],
  ['tone add "<name>" "<how it sounds>"', 'A tone of your own (the second part can be left out)'], ['tone delete "<name>"', 'Delete one of yours'],
  [`${TRAITS.filter((x) => x.id !== 'visuals').map((x) => x.id).join(', ')} <more|less|default>`, 'Turn one of these up or down'], ['visuals <simple|default>', 'Simple: replies are text only'],
  ['instructions "<text>"', 'Your custom instructions'], [`${Object.keys(FIELDS).join(', ')} "<text>"`, 'Who you are to the AI'], ['on, off', 'Use it in chats, or not (what is in it stays)'],
];
const ALSO = { name: 'nickname', style: 'tone', job: 'occupation', headings: 'lists', visual: 'visuals', instruction: 'instructions' };

export async function managePersonalization(srv, args, { say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
  const ok = (p, s) => ({ ok: true, out: say(p, s) }); const bad = (m) => ({ ok: false, out: sayErr(m) }); const good = (p) => ok(p, `${C.ok}${p}${C.reset}`);
  const save = async (patch, said) => { Object.assign(srv.settings, patch); await srv.saveSettings(); return good(said); };
  const [first = 'show', ...rest] = args; const word = String(first).toLowerCase(); const key = ALSO[word] || word; const value = rest.join(' ').trim();
  if (['show', 'list'].includes(key)) {
    const p = normalizePersonalization(srv.settings.personalization); const rows = personalizationRows(srv.settings).filter(([, , v]) => v); const wide = Math.max(0, ...rows.map(([, n]) => n.length)) + 2; const head = `Personalization${p.on ? '' : ' (turned off)'}:`;
    const tones = p.tones.length ? `Your tones: ${p.tones.map((t) => t.name).join(', ')}` : ''; const flat = (v) => String(v).replace(/\s*\n\s*/g, ' / ');
    return ok([head, ...rows.map(([, n, v]) => `  ${n.padEnd(wide)}${flat(v)}`), tones].filter(Boolean).join('\n'), [`${C.bold}${C.accent}${head}${C.reset}`, ...rows.map(([, n, v]) => `  ${C.accentSoft}${n.padEnd(wide)}${C.reset}${flat(v)}`), tones && `${C.dim}${tones}${C.reset}`].filter(Boolean).join('\n'));
  }
  if (['help', '--help'].includes(key)) return ok(['comedy personalization, or /about-me in a chat:', ...HELP.map(([c, d]) => `  ${c}\n      ${d}`)].join('\n'), [`${C.bold}comedy personalization${C.reset}, or /about-me in a chat:`, ...HELP.map(([c, d]) => `  ${C.accentSoft}${c}${C.reset}\n      ${d}`)].join('\n'));
  if (key === 'on' || key === 'off') return save({ personalization: { ...normalizePersonalization(srv.settings.personalization), on: key === 'on' } }, `Personalization is ${key}${key === 'off' ? '. What is in it stays.' : ''}`);
  if (key === 'tone' && ['add', 'delete', 'remove'].includes(String(rest[0]).toLowerCase())) {
    if (String(rest[0]).toLowerCase() === 'add') { const r = addTone(srv.settings, rest[1], rest.slice(2).join(' ')); return r.error ? bad(`Couldn’t add the tone: ${r.error}`) : save(r.patch, `Tone → ${rest[1]}`); }
    const r = removeTone(srv.settings, rest.slice(1).join(' ')); return r.error ? bad(`Couldn’t delete the tone: ${r.error}`) : save(r.patch, `Deleted the tone “${r.tone.name}”`);
  }
  if (!value) { const row = personalizationRows(srv.settings).find(([k]) => k === key); return row ? ok(`${row[1]}: ${row[2] || 'nothing yet'}`) : bad('Usage: comedy personalization [show | tone | instructions | nickname | help]'); }
  const r = setPersonal(srv.settings, key, value); if (r.error) return bad(`Couldn’t change it: ${r.error}`);
  const [, name, now] = personalizationRows({ ...srv.settings, ...r.patch }).find(([k]) => k === key); return save(r.patch, now ? `${name} → ${String(now).replace(/\s*\n\s*/g, ' / ').slice(0, 80)}` : `${name}: empty now`);
}
