// What a model reads about a tool in Comedy Chat, and what a tool answers there. The tools are the PC's; on a phone there are no
// folders, projects or other programs, and a tool that isn't offered must not be named (scripts/checks/comedy-chat-told.test.mjs
// reads all of it, and calls every tool). Which tools a phone has: public/phone.js.
import { onPhone } from './phone.js';

const CUT = ''; // (taken out)
// name -> { say: [[the PC's words, the phone's]], not: [parameters a phone doesn't have], params: { name: its description }, picks: { name: [what can be chosen] } }
export const PHONE_SAYS = {
  app_help: { say: [['the guide of Comedy Harness, the app you run in', 'the guide of Comedy Chat, the app you run in'], ['where to click, what a button or a setting does, how to pair a phone, add a key, install or update it', 'where to tap, how to add a key, use the models of a PC, update it, or take the chats to another device']] },
  web_search: { say: [[' Follow up with web_fetch or web_interact when you need full page interaction.', ' Read a page in full with web_fetch.']] },
  web_fetch: { say: [[' To send data to an API use http_request.', CUT]] },
  search_chats: { say: [['earlier chats in Comedy Harness', 'earlier chats'], ['project, tag, archived, from and to narrow it further', 'tag, archived, from and to narrow it further']], not: ['project'] },
  read_chat_notes: {
    say: [['Read the notes other chats kept in their scratchpad (context.md): the goal, what the user wanted, decisions, where things are, and where the work stopped.', 'Read the notes kept of other long chats: the goal, what the user wanted, decisions, and where it stopped.'], ['(the same project, "last time", "continue the game we made")', '("last time", "continue the story we wrote")'],
      ['lists the chats that kept notes, the same project first (query narrows it)', 'lists the chats that have notes (query narrows it)'], ['that chat\'s notes in full and the files in its scratchpad.', 'that chat\'s notes in full.']],
    params: { query: 'Without chat: words to find the right chats.' },
  },
  remember: { say: [[' (scope saved); what is only about this project goes into its notes (project_memory).', ' (scope saved).']], not: ['id'], scope: ['saved', 'global'] },
  start_chess: { say: [['Comedy Harness keeps the board', 'Comedy Chat keeps the board']] },
  make_tool: {
    say: [['or a bridge to a program or a service Comedy Harness doesn\'t know', 'or a bridge to a service Comedy Chat doesn\'t know'], ['it has no files, programs or network of its own, but may call the other tools: await tools.read_file({ path })', 'it has no network of its own, but may call the other tools: await tools.web_fetch({ url })'],
      [' kind program: one program on this PC in command, like ffprobe -v error "{file}" ({file} is the input with that name; no pipes, no shell).', CUT], ['({city} is an input, {{API_KEY}} a secret from ask_secret)', '({city} is an input)']],
    not: ['command', 'stdin'], picks: { kind: ['code', 'request'] },
  },
  detect_palette: { say: [['or on an image file path', 'or on a picture you made (its path)']], params: { image: 'Attachment name, or the path of a picture you made. Leave out to scan every attached image.' } },
  create_presentation: { say: [['image (a picture file in the workspace, shown full-slide)', 'image (the path of a picture you made with create_image, shown full-slide)']], not: ['path'] },
  create_document: { not: ['path'] },
  create_spreadsheet: { not: ['path'] },
  create_image: {
    say: [['html with css: a page (layout, text, gradients; libs adds chart, mermaid, katex, gridjs)', 'html with css (layout, text, gradients; no scripts and no libraries: draw a chart or a diagram as svg)'], ['; icon: true saves a Windows .ico with every size plus its 256 px PNG', CUT], ['with what Comedy Harness found wrong', 'with what Comedy Chat found wrong'], ['; a real object with depth and light → create_3d', CUT],
      [' Drafts: path scratchpad/name.png. Without path it goes in media/images of the working folder.', CUT], ['follow find_guide picture-craft (plan, palette, one light, layers back to front, shading, detail, a worked example): a first try', 'plan it first (palette, one light, layers back to front, shading, detail): a first try'], ['a path ending in .svg (or format svg)', 'format svg'], ['in this chat or its file', 'in this chat'], ['href="photo.jpg"', 'href="Image 1"']],
    not: ['path', 'icon', 'sizes', 'libs'], params: { source: 'Instead of svg: the path of a picture made from svg, to change (with changes).', name: 'A name for the file.' },
  },
  create_sound: {
    say: [['Speech, with the computer\'s own voices:', 'Speech, with the phone\'s own voices:'], [' For an app or game, sounds: {"shot": spec, "coin": spec} saves one small .js module that plays them (no audio files).', CUT], [' Guide: find_guide media-studio.', CUT]],
    not: ['path', 'sounds', 'format', 'module_format'], params: { name: 'A name for the file.' },
  },
};

// The same words where a tool's guide is used by itself (specPrompt in public/studio.js: a small model writes only the file's contents)
export const phoneGuide = (name, text) => (onPhone() && Object.hasOwn(PHONE_SAYS, name) ? (PHONE_SAYS[name].say || []).reduce((t, [a, b]) => t.split(a).join(b), text) : text);

const made = new Map(); // def -> the phone's
export function phoneTool(name, def) {
  const p = Object.hasOwn(PHONE_SAYS, name) ? PHONE_SAYS[name] : null; if (!p || !def || !onPhone()) return def; if (made.has(def)) return made.get(def);
  let text = def.description || ''; for (const [a, b] of p.say || []) text = text.split(a).join(b);
  const params = JSON.parse(JSON.stringify(def.parameters || { type: 'object', properties: {} })); params.properties ||= {}; for (const k of p.not || []) delete params.properties[k]; for (const [k, v] of Object.entries(p.params || {})) if (params.properties[k]) params.properties[k].description = v;
  for (const [k, list] of Object.entries(p.picks || {})) if (params.properties[k]?.enum) params.properties[k].enum = params.properties[k].enum.filter((x) => list.includes(x));
  if (p.scope && params.properties.scope?.enum) params.properties.scope.enum = params.properties.scope.enum.filter((x) => p.scope.includes(x));
  const out = { ...def, description: text, parameters: params }; made.set(def, out); return out;
}

// The rules that name tools: a part about one that isn't offered now goes (a list with ";" between its parts).
export function phoneRule(rule, names) {
  if (!onPhone()) return rule; const [lead, ...rest] = rule.split(': '); if (!rest.length) return rule; const known = /\b(read_image_text|detect_palette|look_at_image|pick_color)\b/;
  return `${lead}: ${rest.join(': ').replace(/\.$/, '').split('; ').filter((x) => { const t = known.exec(x)?.[1]; return !t || names.includes(t); }).join('; ')}.`;
}

// What our own tools answer (never what a page, a search or an earlier chat says: that is somebody else's text).
const OURS = /^(?:create_|detect_palette$|pick_color$|look_at_image$|view_chat_image$|read_attachment$|start_chess$|remember$|listen_to_sound$|\w*video\w*$)/;
export function phoneSaid(name, text) {
  if (!onPhone() || typeof text !== 'string' || !OURS.test(name)) return text;
  return text.replaceAll('Comedy Harness', 'Comedy Chat').replace(/\bthis computer's own voice/g, 'the phone\'s own voice').replace(/\bon this (?:computer|PC)\b/g, 'on this phone').replaceAll('(Tell the user it is ready and where it is.', '(Tell the user it is ready.');
}
