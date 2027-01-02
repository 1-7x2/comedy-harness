// The tools for files and data that belong together, for the app, the terminal and the server alike: what they are called
// and take, the few words about each for find_tool, and which files a call reads and writes. The permission rules, the
// Sandbox, custom modes and the lists of changed files all ask callFiles, so a new tool of this kind is described once.
import { MANAGE_AUTOMATIONS } from './automationtool.js';
import { APP_TOOL_NAMES, appToolReads } from './apptools.js';
import { drawnPictures, inChat } from './drawnpictures.js';

const text = (description) => ({ type: 'string', description }); const whole = (description) => ({ type: 'integer', description }); const num = (description) => ({ type: 'number', description });
const tool = (name, hint, description, properties, required = []) => ({ name, hint, description, parameters: { type: 'object', properties, required } });

export const FILE_TOOLS = [
  tool('move_file', 'move or rename a file or a folder', 'Move or rename a file or a whole folder, of any kind (pictures and programs too). Nothing is written over. undo_changes puts it back.', {
    path: text('The file or folder'), to: text('The new path or name, or the folder it goes into') }, ['path', 'to']),
  tool('copy_file', 'copy a file or a folder', 'Copy a file or a whole folder, of any kind. Nothing is written over.', {
    path: text('The file or folder'), to: text('The path of the copy, or the folder it goes into') }, ['path', 'to']),
  tool('delete_file', 'delete a file or a folder (it goes to the Recycle Bin)', 'Delete a file or a whole folder. It goes to the Recycle Bin (Trash on macOS and Linux), and undo_changes brings it back. Use this, not a command.', {
    path: text('One file or folder') }, ['path']),
  tool('rename_symbol', 'rename a function, class or variable everywhere in the code', 'Rename a function, class, variable or property everywhere it is used in the project, in one go, with the language server: only real uses, not other things with the same name. undo_changes takes it back.', {
    path: text('A file where the name is written'), symbol: text('The name as it is now'), new_name: text('The new name'), line: whole('Instead of symbol, or when several things have that name: the line it is on (1 = first)'), column: whole('With line: the column') }, ['path', 'new_name']),
  tool('edit_document', 'change a Word, Excel or PowerPoint file (cells, paragraphs, slides)', 'Change an existing Word, Excel or PowerPoint file (.docx, .xlsx, .pptx); everything else in it stays as it was. Without changes it lists the numbered paragraphs, slides or sheets: do that first. changes is a list, all made or none:\n- any file: { "find": "old text", "replace": "new text" } (every place; add paragraph, slide or sheet for only there)\n- Word: { "paragraph": 4, "text": "…" }, { "after": 4, "text": "…" } (a new paragraph), { "paragraph": 4, "delete": true }, { "table": 1, "row": ["a", "b"] } (a new row)\n- PowerPoint: the same with "slide": 2, and { "slide": 2, "copy": true }, { "slide": 2, "move_to": 1 }, { "slide": 2, "delete": true }\n- Excel: { "sheet": "Name", "cell": "B2", "value": 5 } (a formula starts with =; a list of lists fills several cells), { "sheet": "Name", "row": ["a", 1] } (a new row under the last one). read_file with sheet shows the cells.', {
    path: text('The .docx, .xlsx or .pptx file'), changes: { type: 'array', items: { type: 'object' }, description: 'The changes, in order. Leave out to list what is in the file' }, slide: whole('List: only this slide'), offset: whole('List: go on from this number'), limit: whole('List: how many') }, ['path']),
  tool('create_pdf', 'make a PDF of a Word, Excel or PowerPoint file, a page, a Markdown file, an artifact or a text', 'Make a PDF: of a file (Word, Excel, PowerPoint, Markdown, a web page, text, a picture), an artifact, a web address, or of Markdown or HTML you write here. Give one of source, markdown or html.', {
    source: text('A file, a Word, Excel or PowerPoint file attached to the chat (its name), an https address, or the title of an artifact'), markdown: text('Or: the text, in Markdown'), html: text('Or: a whole HTML page'), path: text('Where to save it. Default: named after the source, in the working folder'), title: text('The title'),
    page_size: { type: 'string', enum: ['A4', 'A3', 'A5', 'Letter', 'Legal', 'Tabloid'], description: 'Default A4' }, landscape: { type: 'boolean' }, margin_mm: num('Default 15') }),
  tool('edit_image', 'write on a photo, hide a face or a number plate in it, put pictures together, crop, resize, rotate, convert or shrink', 'Change a picture the user has (a photo, a screenshot): write on it, make faces, a number plate or a name in it unrecognizable, put several pictures together in one, crop, rotate, flip, resize, convert (PNG, JPEG, WebP) or make the file smaller. Always saved as a new file. To draw something new use create_image.', {
    source: text('The picture: a file, or one of this chat ("Image 1", or its name). Left out: the newest one attached'), path: text('The new file. Default: next to the source'), format: { type: 'string', enum: ['png', 'jpg', 'webp'] },
    text: text('Words to write on it. Their place, size and color are chosen well by themselves: give the next three only when the user said so. (Several: a list of { "text", "at", "size", "color" })'), text_at: text('Where: bottom (default), top, center, top left, bottom right…, or "x,y" in pixels or percent'), text_size: text('How high the letters are, in pixels or percent of the picture ("8%"). Default: what fits'), text_color: text('One color, such as "yellow" or "#e02030". Left out, it is readable on everything'),
    hide: { type: ['string', 'array'], items: { type: 'string' }, description: 'What to make unrecognizable: "faces", "number plates", words exactly as they stand in the picture (a name), or an area "x,y,width,height" in pixels or percent. Several in a list' }, hide_with: { type: 'string', enum: ['blur', 'pixels', 'black'], description: 'Default blur' },
    join: { type: 'array', items: { type: 'string' }, description: 'The other pictures, without source: they are put together with it in one' }, layout: { type: 'string', enum: ['row', 'column', 'grid'], description: 'With join: side by side (default), one under the other, or a grid' }, gap: whole('With join: pixels between them, in the color of background'),
    crop: text('"x,y,width,height" in pixels or percent ("10%,0,80%,100%"), or a shape cut from the middle: "square", "16:9"'), rotate: num('Degrees, clockwise'), flip: { type: 'string', enum: ['horizontal', 'vertical', 'both'] }, width: whole('Pixels; with only one of width and height the other follows'), height: whole('Pixels'),
    fit: { type: 'string', enum: ['contain', 'cover', 'stretch'], description: 'With width and height: contain (all of it, default), cover (fill and cut), stretch' }, quality: whole('1 to 100, for jpg and webp'), max_kb: whole('No larger than this many kilobytes'), background: text('A color behind see-through parts') }, []),
  tool('edit_media', 'cut, join, convert or shrink sound and video files', 'Change a sound or video file the user has: cut a part out, join files, convert, make smaller, take the sound out of a video (audio) or off it (mute), save one frame (picture), or info about it. Always saved as a new file. Needs FFmpeg: when it is missing, the user is asked before it is downloaded.', {
    action: { type: 'string', enum: ['info', 'cut', 'join', 'convert', 'compress', 'audio', 'mute', 'picture'] }, source: { type: ['string', 'array'], items: { type: 'string' }, description: 'The file; for join a list of files in their order' }, path: text('The new file. Default: next to the source'), format: text('mp4, webm, mov, mkv, gif, mp3, wav, m4a, ogg, flac; png or jpg for picture'),
    start: text('From here: seconds or 1:30'), end: text('Up to here: seconds or 1:30'), duration: text('Or how long the part is'), width: whole('Pixels'), height: whole('Pixels, like 720'), fps: whole('Frames per second'), quality: whole('1 to 100'), max_mb: num('compress: no larger than this many megabytes') }, ['action', 'source']),
  tool('read_database', 'look into an SQLite database file: its tables, or a SELECT', 'Look into an SQLite database file (.db, .sqlite). With only path: its tables, columns and how many rows. With sql: the answer to one SELECT. It only reads.', {
    path: text('The database file'), sql: text('One SELECT'), table: text('Or: just show this table'), limit: whole('Rows, default 50, at most 500'), offset: whole('Skip this many rows') }, ['path']),
  tool('http_request', 'send a request to an API (POST, PUT, headers, JSON)', 'Send one HTTP request and see the whole answer: status, headers and body. For trying out an API; to read a web page use web_fetch. A key the user gave with ask_secret is written as {{NAME}}.', {
    url: text('The address'), method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'], description: 'Default GET, or POST when data is sent' }, headers: { type: 'object', description: 'Like { "Authorization": "Bearer {{API_KEY}}" }' }, query: { type: 'object', description: 'Added to the address after ?' },
    json: { type: ['object', 'array'], description: 'Data to send as JSON', items: {} }, form: { type: 'object', description: 'Or as a form' }, body: text('Or as plain text'), all_headers: { type: 'boolean', description: 'Show every header of the answer' }, timeout_seconds: whole('Default 30') }, ['url']),
  tool('ask_secret', 'ask the user for a password or API key without seeing it', 'Ask the user for a password, API key or token. They type it into a hidden field and you never see it; you only hear that it is there. Commands of this chat then have it as an environment variable, and http_request and manage_mcp take it as {{NAME}}. Never ask for one in the chat.', {
    name: text('The variable, like OPENAI_API_KEY'), why: text('One sentence for the user: what it is for'), url: text('The page where they can get one'), save_to: text('Also write it into this .env file of the project') }, ['name', 'why']),
  tool('download_file', 'download a file from the web and save it', 'Download a file from a web address and save it on the user\'s computer: a ZIP, a PDF, a picture, a program, data. The user is asked first, with its name, website and size. Nothing is written over. To read a web page use web_fetch.', {
    url: text('The address of the file itself, not of a page about it'), path: text('Where to save it: a file or a folder. Default: the working folder') }, ['url']),
  tool('zip_files', 'look into a ZIP file, unpack it, or make one', 'Look into a ZIP file, unpack it, or make one out of files and folders. Nothing is written over, and undo_changes takes it back. Use this, not a command.', {
    action: { type: 'string', enum: ['list', 'extract', 'create'] }, path: text('The ZIP file'), files: { type: ['array', 'string'], items: { type: 'string' }, description: 'create: the files and folders that go in. list, extract: only these, like "docs/" or "*.txt"' }, to: text('extract: the folder it goes into. Default: a new one beside the ZIP') }, ['action', 'path']),
  { ...MANAGE_AUTOMATIONS, hint: 'list, change, pause, run or delete the user\'s automations' },
];
export const FILE_TOOL_NAMES = FILE_TOOLS.map((t) => t.name);
export const FILE_TOOL_HINTS = Object.fromEntries(FILE_TOOLS.map((t) => [t.name, t.hint]));

const list = (v) => { let x = v; if (typeof x === 'string' && /^\s*\[/.test(x)) { try { x = JSON.parse(x); } catch { /* one name */ } } return (Array.isArray(x) ? x : [x]).map((p) => String(p ?? '').trim()).filter(Boolean); };
const local = (p) => !/^(https?|data):/i.test(p);
// The files one call reads and the files it makes, changes or takes away, as the model wrote them. null: not one of these
// tools. Every name an argument may have is looked at here, so another spelling never slips past a rule.
// What the chat has attached (args.attached) comes from the window or the terminal, never from a model, its code or another program: a file named there
// is read without a question. So whatever comes from them goes through this first. (Another tool may have a field of that name itself.)
const KNOWS_ATTACHED = new Set(['edit_image', 'create_image', 'create_pdf', 'calculate_with_code']);
export function fromOutside(name, args) { if (!args || typeof args !== 'object' || !KNOWS_ATTACHED.has(name) || !Object.hasOwn(args, 'attached')) return args; const { attached, ...rest } = args; return rest; }
export function callFiles(name, a) {
  const args = a && typeof a === 'object' ? a : {}; const path = list(args.path); const to = list(args.to ?? args.destination ?? args.new_path);
  switch (name) {
    case 'move_file': return { read: [], write: [...path, ...to] };
    case 'copy_file': return { read: path, write: to };
    case 'delete_file': case 'rename_symbol': return { read: [], write: path };
    case 'edit_document': { const c = args.changes ?? args.edits ?? args.change; const none = c === undefined || c === null || c === '' || (Array.isArray(c) && !c.length); return none ? { read: path, write: [] } : { read: [], write: path }; }
    case 'read_database': return { read: path, write: [] };
    case 'create_pdf': return { read: list(args.source ?? args.file ?? args.url).filter(local).filter((p) => !Object.hasOwn(args.attached || {}, p)), write: path }; // (one attached to the chat is no file to ask about)
    case 'edit_image': { const inThere = (p) => !Object.hasOwn(args.attached || {}, p) && !(inChat(p) && !/\.[a-z0-9]{2,5}$/i.test(p)); const from = [...list(args.source ?? args.image), ...list(args.join)].filter(local).filter(inThere); return { read: from, write: path.length ? path : from.slice(0, 1) }; } // (without path: next to the source; "Image 1" is attached to the chat)
    case 'create_image': { const from = drawnPictures(args).filter((p) => !Object.hasOwn(args.attached || {}, p) && !inChat(p)).map((p) => p.replace(/^file:\/\/\/?(?=[a-z]:)/i, '').replace(/^file:\/\//i, '')); return from.length ? { read: from, write: path } : null; } // (pictures that stand in the drawing)
    case 'edit_media': { const from = list(args.sources ?? args.source ?? args.files); return { read: from, write: String(args.action || '').toLowerCase() === 'info' ? [] : path.length ? path : from.slice(0, 1) }; }
    case 'ask_secret': return { read: [], write: list(args.save_to) };
    case 'download_file': return { read: [], write: list(args.path ?? args.to) };
    case 'zip_files': { const act = String(args.action || 'list').toLowerCase(); const from = list(args.files ?? args.sources ?? args.source ?? []); if (/^(?:create|make|add|zip|pack|compress)$/.test(act)) return { read: from, write: path.length ? path : from.slice(0, 1).map((p) => `${p.replace(/[\\/]+$/, '')}.zip`) }; return /^(?:extract|unzip|unpack|open)$/.test(act) ? { read: path, write: to.length ? to : path } : { read: path, write: [] }; }
    case 'github_releases': case 'forge_releases': return String(args.action || '').toLowerCase() === 'upload' ? { read: path, write: [] } : null; // (the file that is published)
    default: return null;
  }
}
// The files in a finished call that are new, changed or gone, for the lists the user sees: [{ path, how }].
export function changedByCall(name, args) {
  const f = callFiles(name, args); if (!f) return [];
  const say = (how) => (p) => ({ path: p, how }); const to = (x) => x.map(say('added'));
  if (name === 'move_file') { const [from, ...rest] = f.write; return [...(from ? [say('deleted')(from)] : []), ...to(rest)]; }
  if (name === 'copy_file') return to(f.write);
  if (name === 'delete_file') return f.write.map(say('deleted'));
  if (name === 'rename_symbol' || name === 'edit_document') return f.write.map(say('modified'));
  return [];
}
// A call of one of these that only looks: it runs like reading a file.
export const onlyReads = (name, args) => {
  if (name === 'read_database') return true;
  if (name === 'manage_automations') return ['', 'list'].includes(String(args?.action || '').toLowerCase());
  if (APP_TOOL_NAMES.includes(name)) return appToolReads(name, args);
  const f = ['edit_document', 'edit_media', 'zip_files'].includes(name) ? callFiles(name, args) : null; return !!f && !f.write.length;
};
// A request that changes nothing, to a server on this PC (the project's own, usually).
export const harmlessRequest = (args) => /^(GET|HEAD|OPTIONS)$/i.test(String(args?.method || (args?.json || args?.form || args?.body ? 'POST' : 'GET'))) && /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+|\[::1\])([:/?#]|$)/i.test(String(args?.url || '').trim());
// A call that changes files here (a folder opened for reading only refuses it).
export const changesFiles = (name, args) => { const f = callFiles(name, args); return !!f && !onlyReads(name, args) && (name !== 'ask_secret' || !!f.write.length); };
// The web address a call opens, for the Internet policy and the rules about sites.
export const addressOf = (name, args) => (name === 'http_request' || name === 'download_file' ? String(args?.url || '') : name === 'manage_mcp' && ['find', 'search'].includes(String(args?.action || '').toLowerCase()) ? 'https://registry.modelcontextprotocol.io/' : name === 'create_pdf' ? list(args?.source ?? args?.file ?? args?.url).find((x) => /^https?:/i.test(x)) || '' : '');
export const hostOf = (url) => { if (!url) return ''; try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase(); } catch { return ''; } };
