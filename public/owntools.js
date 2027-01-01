// Tools that AIs make (2027-01-01). When no tool can do what is asked, a model makes one with make_tool: a piece of JavaScript, or a
// bridge to something Comedy Harness doesn't know yet, which is a program on this PC or an address of a service. From then on every model
// can call it, in every chat, as own_<name>, and change it when it has a bug (its older versions are kept, so nothing is lost).
//
// Nobody but a model has looked at what such a tool does. So the user is asked every time: when one is made or changed (the card shows
// all of it), and at each call, in every permission preset, Turbo too, whatever it touches. No rule, hook or "always allow" skips that.
//
// This file holds what the page, the server, the terminal and the phone have to agree on. lib/ownstore.js keeps and runs them.
// Pure: no browser or Node APIs.
export const OWN = 'own_';
export const MAKE_TOOL = 'make_tool';
export const KINDS = ['code', 'program', 'request'];
export const MOST_OWN = 200; export const KEPT_VERSIONS = 20;
const TYPES = ['string', 'number', 'integer', 'boolean', 'array', 'object'];
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const isOwn = (name) => String(name || '').startsWith(OWN);
// "Convert Units!" and "own_convert_units" are the tool convert_units.
export const ownName = (raw) => String(raw || '').trim().replace(new RegExp(`^${OWN}`, 'i'), '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48).replace(/_+$/, '');

// ------------------------------------------------------------------ what a model gives to make_tool, as a definition
const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
// inputs as a list ([{ name, type, about, required }]), as an object ({ file: "the video" } or { file: { type, about } }) or as a JSON schema.
export function readInputs(raw) {
  let v = raw; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean); } }
  if (!v || typeof v !== 'object') return [];
  const need = new Set(Array.isArray(v.required) ? v.required.map(String) : []); if (v.properties && typeof v.properties === 'object') v = v.properties;
  const list = Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? { name: x.split(':')[0], about: x.split(':').slice(1).join(':') } : x)) : Object.entries(v).map(([name, x]) => (x && typeof x === 'object' ? { name, ...x } : { name, about: TYPES.includes(x) ? '' : x, type: TYPES.includes(x) ? x : 'string' }));
  const seen = new Set(); const out = [];
  for (const x of list) {
    const name = String(x?.name || '').trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40); if (!/^[A-Za-z]/.test(name) || seen.has(name)) continue; seen.add(name);
    const type = TYPES.includes(String(x.type || '').toLowerCase()) ? String(x.type).toLowerCase() : 'string'; const about = text(x.about ?? x.description, 300).replace(/\s+/g, ' ');
    out.push({ name, type, ...(about ? { about } : {}), ...(x.required === false || x.optional === true || (need.size && !need.has(name)) ? {} : { required: true }) });
  }
  return out.slice(0, 20);
}
// A command line as its words, as a shell would split it: "two words" and 'two words' are one, \" is a quote.
export function splitCommand(line) {
  const out = []; let cur = ''; let q = ''; let any = false; const s = String(line || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && /["\\]/.test(s[i + 1] || '') && !/^[A-Za-z]:|^\\\\/.test(cur + c)) cur += s[++i]; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; any = true; continue; }
    if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; continue; }
    cur += c;
  }
  if (cur || any) out.push(cur); return out;
}
// {name} is the input with that name. Any other brace stays as it is. {{NAME}} is a secret (lib/chatsecrets.js), not an input.
const SLOT = /(?<!\{)\{([A-Za-z][A-Za-z0-9_]*)\}(?!\})/g;
export const slotsIn = (v) => { const out = new Set(); const look = (x) => { if (typeof x === 'string') for (const m of x.matchAll(SLOT)) out.add(m[1]); else if (x && typeof x === 'object') Object.entries(x).forEach(([k, y]) => { look(k); look(y); }); }; look(v); return [...out]; };
const asText = (v) => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const fill = (s, input, how = (x) => x) => String(s).replace(SLOT, (all, n) => (Object.hasOwn(input, n) ? how(asText(input[n])) : all));
// In data, a text that is only "{on}" takes the value as it is (true stays true, 5 stays 5).
const fillDeep = (v, input) => (typeof v === 'string' ? (/^\{([A-Za-z][A-Za-z0-9_]*)\}$/.test(v) && Object.hasOwn(input, v.slice(1, -1)) ? input[v.slice(1, -1)] : fill(v, input)) : Array.isArray(v) ? v.map((x) => fillDeep(x, input)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [fill(k, input), fillDeep(x, input)])) : v);

// args of make_tool -> { tool, problems }. was: the tool that is changed (what isn't given stays as it was).
// Made without a name (comedy:4b forgot it in its second try, 2027-01-01): what its function is called, else what it is about.
const DULL = new Set(['a', 'an', 'the', 'of', 'in', 'for', 'to', 'and', 'or', 'with', 'that', 'this', 'tool', 'given', 'from', 'by', 'on', 'it', 'its', 'is', 'number', 'text', 'string', 'main', 'run', 'execute', 'handler', 'fn']);
export function nameOf(args = {}) {
  const said = ownName(args.name); if (said || makeAction(args) !== 'create') return said;
  const fns = [...String(args.code || '').matchAll(/\bfunction[ \t]+([A-Za-z][\w$]{3,40})|^(?:const|let|var)[ \t]+([A-Za-z][\w$]{3,40})[ \t]*=[ \t]*(?:async[ \t]*)?(?:function\b|\()/gm)].map((m) => ownName(m[1] || m[2])).filter((n) => !DULL.has(n));
  return fns.at(-1) || ownName(String(args.about || args.description || '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !DULL.has(w.toLowerCase())).slice(0, 3).join('_'));
}
export function readTool(args = {}, was = null, { phone = false } = {}) {
  const a = args && typeof args === 'object' ? args : {}; const problems = []; const given = (k) => a[k] !== undefined && a[k] !== null && a[k] !== '';
  const name = was?.name || nameOf(a); if (name.length < 2) problems.push('name: a short name for the tool, like convert_units.');
  const about = given('about') || given('description') ? text(a.about ?? a.description, 900) : was?.about || ''; if (!about) problems.push('about: one or two sentences for the AI that will use it: what the tool does, when to use it and what it gives back.');
  const inputs = given('inputs') || Array.isArray(a.inputs) ? readInputs(a.inputs) : was?.inputs || [];
  const kindGiven = String(a.kind || '').toLowerCase().replace(/^(?:js|javascript|script|function)$/, 'code').replace(/^(?:command|cli|shell|cmd)$/, 'program').replace(/^(?:http|api|url|web)$/, 'request');
  const kind = KINDS.includes(kindGiven) ? kindGiven : given('code') ? 'code' : given('command') ? 'program' : given('url') ? 'request' : was?.kind || '';
  if (!kind) problems.push(phone ? 'kind: "code" (JavaScript in code) or "request" (an address in url).' : 'kind: "code" (JavaScript in code), "program" (a program on this PC in command) or "request" (an address in url).');
  const tool = { name, about, inputs, kind }; const before = was?.kind === kind ? was : {};
  if (kind === 'code') {
    let code = given('code') ? String(a.code).replace(/\r\n?/g, '\n').replace(/^\s*```\w*\n([\s\S]*?)\n?```\s*$/, '$1') : before.code || '';
    if (given('old_string') && code) { const n = code.split(String(a.old_string)).length - 1; if (n !== 1) problems.push(n ? `old_string is in the code ${n} times: give more of the lines around it.` : 'old_string is not in the code as it is now: read it first (action read).'); else code = code.replace(String(a.old_string), () => String(a.new_string ?? '')); }
    if (!code.trim()) problems.push('code: the JavaScript. `input` holds the inputs; give the answer back with return.'); else if (code.length > 60000) problems.push('code: at most 60,000 letters.'); tool.code = code;
  } else if (kind === 'program') {
    const command = given('command') ? text(a.command, 4000) : before.command || ''; const words = splitCommand(command);
    if (!words.length) problems.push('command: the program and what it is given, like: ffprobe -v error "{file}". {file} is the input with that name.'); else if (/[{}]/.test(words[0])) problems.push('command: the program itself (the first word) has to be a fixed name, not an input.');
    else if (/(?:^|\s)(?:\|\|?|&&|>>?|<)(?:\s|$)/.test(command)) problems.push('command: one program, started directly and not through a shell, so |, && and > don\'t work. Use kind code for several steps (it can call tools.run_command).');
    tool.command = command; const stdin = given('stdin') ? text(a.stdin, 8000) : before.stdin || ''; if (stdin) tool.stdin = stdin;
  } else if (kind === 'request') {
    const url = given('url') ? text(a.url, 2000) : before.url || ''; if (!/^https?:\/\/[^\s/{}]+/i.test(url)) problems.push('url: the address, beginning with http:// or https:// and a fixed host, like https://api.example.com/v1/{city}.');
    const method = given('method') ? String(a.method).toUpperCase() : before.method || (given('json') || given('body') ? 'POST' : 'GET'); if (!METHODS.includes(method)) problems.push(`method: one of ${METHODS.join(', ')}.`);
    const obj = (k) => { let v = given(k) ? a[k] : before[k]; if (typeof v === 'string' && v) { try { v = JSON.parse(v); } catch { problems.push(`${k}: has to be JSON.`); v = undefined; } } return v; };
    const headers = obj('headers'); const json = obj('json'); const body = given('body') ? text(a.body, 20000) : before.body || ''; Object.assign(tool, { url, method }, headers && typeof headers === 'object' ? { headers } : {}, json !== undefined && json !== null ? { json } : {}, body && json === undefined ? { body } : {});
  }
  // An input that is used has to exist, and one that exists has to be used: both are bugs a model makes when it changes a tool.
  const have = new Set(inputs.map((x) => x.name)); const used = kind === 'code' ? null : slotsIn(kind === 'program' ? [tool.command, tool.stdin || ''] : [tool.url, tool.headers || {}, tool.json ?? '', tool.body || '']);
  if (used) { const lacks = used.filter((n) => !have.has(n)); if (lacks.length) problems.push(`inputs: ${lacks.map((n) => `{${n}}`).join(', ')} ${lacks.length === 1 ? 'is used but is' : 'are used but are'} not in inputs.`); const idle = [...have].filter((n) => !used.includes(n)); if (idle.length && kind === 'program') problems.push(`command: the input${idle.length === 1 ? '' : 's'} ${idle.join(', ')} ${idle.length === 1 ? 'is' : 'are'} never used. Put {${idle[0]}} where it belongs.`); }
  return { tool, problems };
}

// ------------------------------------------------------------------ as the models see it
export const ownSchema = (tool) => ({ type: 'object', properties: Object.fromEntries((tool.inputs || []).map((x) => [x.name, { type: x.type || 'string', ...(x.about ? { description: x.about } : {}), ...(x.type === 'array' ? { items: {} } : {}) }])), ...((tool.inputs || []).some((x) => x.required) ? { required: tool.inputs.filter((x) => x.required).map((x) => x.name) } : {}) });
export const ownDef = (tool) => ({ name: `${OWN}${tool.name}`, description: `${tool.about} (A tool made by an AI, so the user is asked at every call. It has a bug? Repair it with ${MAKE_TOOL}, action change.)`, parameters: ownSchema(tool) });
// What one call really does, in full, for the card: the whole command, the whole address with what is sent, or the code.
export function callOf(tool, input = {}) {
  if (tool.kind === 'program') { const words = splitCommand(tool.command).map((w) => fill(w, input)); return { kind: 'program', words, line: words.map((w) => (/^[\w@%+=:,./\\-]+$/.test(w) ? w : `"${w.replace(/"/g, '\\"')}"`)).join(' '), ...(tool.stdin ? { stdin: fill(tool.stdin, input) } : {}) }; }
  if (tool.kind === 'request') { const url = fill(tool.url, input, (x) => encodeURIComponent(x)); const headers = tool.headers ? fillDeep(tool.headers, input) : undefined; const json = tool.json !== undefined ? fillDeep(tool.json, input) : undefined; const body = tool.body ? fill(tool.body, input) : undefined; return { kind: 'request', method: tool.method || 'GET', url, line: `${tool.method || 'GET'} ${url}`, ...(headers ? { headers } : {}), ...(json !== undefined ? { json } : {}), ...(body ? { body } : {}) }; }
  return { kind: 'code', code: tool.code || '', line: '' };
}
// A tool as somebody reads it: on the card before it is made, in the Tools window, in the terminal.
export function toolText(tool) {
  const call = tool.kind === 'program' ? tool.command : tool.kind === 'request' ? `${tool.method || 'GET'} ${tool.url}` : ''; const inputs = (tool.inputs || []).map((x) => `${x.name}${x.required ? '' : '?'}: ${x.type || 'string'}${x.about ? ` (${x.about})` : ''}`);
  return [`${OWN}${tool.name}: ${tool.about}`, inputs.length ? `inputs: ${inputs.join(', ')}` : '', call, tool.stdin ? `input text: ${tool.stdin}` : '', tool.headers ? `headers: ${JSON.stringify(tool.headers)}` : '', tool.json !== undefined ? `json: ${JSON.stringify(tool.json)}` : tool.body ? `body: ${tool.body}` : '', tool.code ? `\n${tool.code}` : ''].filter(Boolean).join('\n');
}
// What a call lacks or has wrong, or ''.
export function inputProblem(tool, input = {}) {
  for (const x of tool.inputs || []) { const v = input[x.name]; if (x.required && (v === undefined || v === null || v === '')) return `${OWN}${tool.name} needs "${x.name}"${x.about ? ` (${x.about})` : ''}.`; if (v !== undefined && v !== null && ((x.type === 'number' || x.type === 'integer') && !Number.isFinite(Number(v)))) return `"${x.name}" has to be a number.`; }
  return '';
}
// Only looks at what is there: make_tool with these asks nobody.
export const ONLY_LOOKS = new Set(['list', 'read', '']);
export const makeAction = (args) => { const a = String(args?.action || '').toLowerCase().trim(); return { add: 'create', make: 'create', new: 'create', edit: 'change', update: 'change', fix: 'change', repair: 'change', show: 'read', get: 'read', view: 'read', remove: 'delete', test: 'try', run: 'try', revert: 'undo', enable: 'on', disable: 'off' }[a] || a || ((args?.code || args.command || args.url) ? 'create' : args?.name ? 'read' : 'list'); };
export const changesTools = (args) => !ONLY_LOOKS.has(makeAction(args));
// Does a call wait for the user's OK, in every preset? (public/approval.js asks this first)
export const ownAsks = (name, args) => isOwn(name) || (name === MAKE_TOOL && changesTools(args));

// The whole of it on the card, before the user says yes: what is made or changed, or what this one call does.
// find(name) -> the tool as it is now.
export function ownDetail(name, args = {}, find = () => null) {
  if (isOwn(name)) { const t = find(ownName(name)); if (!t) return ''; const c = callOf(t, args); const given = Object.keys(args).length ? JSON.stringify(args, null, 2) : ''; return [c.kind === 'program' ? `> ${c.line}` : c.kind === 'request' ? c.line : given, c.stdin !== undefined ? `\n${c.stdin}` : '', c.headers ? Object.entries(c.headers).map(([k, v]) => `${k}: ${v}`).join('\n') : '', c.json !== undefined ? JSON.stringify(c.json, null, 2) : c.body || '', c.kind === 'code' ? `\n${t.code}` : ''].filter(Boolean).join('\n'); }
  if (name !== MAKE_TOOL) return ''; const action = makeAction(args); const was = find(ownName(args.name)); const title = `${OWN}${ownName(args.name) || '?'}`; const test = args.try_with && typeof args.try_with === 'object' ? `\n\ntry: ${JSON.stringify(args.try_with)}` : '';
  if (action === 'try') return was ? `${ownDetail(title, args.try_with || {}, find)}` : title;
  if (action !== 'create' && action !== 'change') return was ? toolText(was) : title;
  const { tool } = readTool(args, action === 'change' ? was : null); const now = toolText(tool); if (action === 'create' || !was) return now + test;
  const a = toolText(was).split('\n'); const b = now.split('\n'); const gone = a.filter((l) => l.trim() && !b.includes(l)).map((l) => `- ${l}`); const fresh = b.filter((l) => l.trim() && !a.includes(l)).map((l) => `+ ${l}`);
  return `${title}${args.why ? ` (${String(args.why).slice(0, 200)})` : ''}\n${[...gone, ...fresh].join('\n') || '(no difference)'}\n\n${now}${test}`;
}
const wordsOf = (t) => new Set((String(t || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).map((w) => w.replace(/(?:ing|es|s)$/, '')));
// Which of them a chat has in front of it: all, when there are a few; otherwise those the words are about (the others come with find_tool).
export function ownFor(list, said, most = 6) {
  const on = list.filter((t) => t.on !== false); if (on.length <= most) return on; const w = wordsOf(said);
  return on.map((t) => { const have = wordsOf(`${t.name.replace(/_/g, ' ')} ${t.about}`); let n = 0; for (const x of w) if (have.has(x)) n++; return { t, n }; }).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n).slice(0, most).map((x) => x.t);
}
// One that does nearly the same already: a model is told to change that one instead of making a second.
export function similarTo(list, tool) {
  const a = wordsOf(`${tool.name.replace(/_/g, ' ')} ${tool.about}`); let best = null;
  for (const t of list) { if (t.name === tool.name) continue; const b = wordsOf(`${t.name.replace(/_/g, ' ')} ${t.about}`); let n = 0; for (const x of a) if (b.has(x)) n++; const s = n / Math.max(1, Math.min(a.size, b.size)); if (n >= 3 && s >= 0.6 && (!best || s > best.s)) best = { t, s }; }
  return best?.t || null;
}
// "Make yourself a tool that…", "connect Blender to Comedy Harness", "fix own_light": a tool for the AI, no app for the user. Without
// this the app made a project folder for it, and a small model wrote a program nobody had asked for (comedy:4b, 2027-01-01).
const DO = '(?:make|create|build|write|add|give|invent|code|fix|repair|change|improve|buat(?:kan|lah)?|bikin(?:in|kan)?|perbaiki)'; const TOOLS = '(?:tools?|alat)\\b(?![ -]?(?:bars?|kits?|tips?|box|sheds?|belts?|chains?))';
const FOR_IT = new RegExp([`\\b${DO}\\b[^.!?\\n]{0,30}\\b(?:yourself|your own|for you|dirimu(?: sendiri)?) (?:an? |the |some |new |custom |own |little |small |simple )*${TOOLS}`,
  `\\b${DO}\\b[^.!?\\n]{0,40}\\b${TOOLS}[^.!?\\n]{0,40}\\b(?:for yourself|yourself|you can (?:use|call)|for (?:the )?(?:ais?|models?)|(?:in|into|inside|to|for) comedy (?:harness|chat)|(?:untuk|buat)(?:mu| dirimu| kamu)|sendiri)\\b`,
  `\\b${DO}\\b[^.!?\\n]{0,40}\\btool calls?\\b`].join('|'), 'i');
const BRIDGES = /\bmake_tool\b|\bown_[a-z]\w+|\b(?:bridge|connect|hook up|link|integrate)\b[^.!?\n]{0,50}\b(?:to|with|into|and) (?:comedy (?:harness|chat)|yourself|you|this (?:app|chat))\b|\b(?:make|create|build)\b[^.!?\n]{0,20}\bbridge (?:to|for|between)\b/i;
export const OWN_ASK = new RegExp(`${FOR_IT.source}|${BRIDGES.source}`, 'i'); export const asksOwnTool = (text) => { const t = String(text || ''); return t.length < 4000 && OWN_ASK.test(t); };
export const OWN_RULE_LEAN = `- No tool can do what is asked? Make one: ${MAKE_TOOL} (JavaScript, a program on this PC, or the address of a service). One made before (${OWN}…) that has a bug is repaired with it, never made anew.`;
export const OWN_RULE_PHONE = `No tool can do what is asked? Make one: ${MAKE_TOOL} (JavaScript, or the address of a service), and use it at once. Tools made before are called ${OWN}…; one with a bug is repaired with action change, never made anew.`;
export const OWN_RULE = `No tool can do what is asked? Make one: ${MAKE_TOOL} (JavaScript, a program on this PC, or the address of a service), and use it at once. Tools made before are called ${OWN}…; one with a bug is repaired with action change, never made anew.`;
