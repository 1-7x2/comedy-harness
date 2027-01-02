// Obsidian notes, browser side: spotting a request about notes or the vault, what the model is told (only for those
// requests, so plain chat stays small), the JSON a local model writes, and the cards. The file work itself is done
// by the server (lib/obsidian.js), and for local models the harness drives it (autoNotes in app.js).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;

// ------------------------------------------------------------------ tools (for models that call tools themselves)
import { t as T, many, inBrackets } from './i18n.js';
import { moreList } from './morelist.js';
import { editsNote } from './noteask.js';
export const NOTE_READ = ['note_read', 'note_search', 'note_folders'];
export const NOTE_WRITE = ['note_create', 'note_append', 'note_link', 'note_edit'];
export const NOTE_CHANGE = ['note_search', 'note_read', 'note_edit']; // what a model on this PC gets for changing one
export const NOTE_TOOLS = new Set([...NOTE_WRITE, ...NOTE_READ]);
export const NOTE_TOOL_DEFS = {
  note_create: { description: 'Create a note in the user\'s Obsidian vault. Pass the body only: the YAML frontmatter (tags, created date) and the # title are added for you. Never overwrites: if the name is taken it stops and says so.', parameters: { type: 'object', properties: { title: { type: 'string', description: 'Short note name, 2 to 6 words' }, content: { type: 'string', description: 'The note body in Markdown (## headings, lists, callouts, [[links]])' }, folder: { type: 'string', description: 'Folder inside the vault (from note_folders). Leave out for the default.' }, tags: { type: 'array', items: { type: 'string' }, description: '2 to 5 lowercase tags, no #' }, links: { type: 'array', items: { type: 'string' }, description: 'Names of existing notes to list under ## Related' }, if_exists: { type: 'string', enum: ['append', 'new', 'replace'], description: 'Only after the user chose what to do with an existing note of the same name' } }, required: ['title', 'content'] } },
  note_append: { description: 'Add Markdown to the end of an existing note, or under one of its headings.', parameters: { type: 'object', properties: { note: { type: 'string', description: 'The note\'s name (or path in the vault)' }, content: { type: 'string', description: 'Only the new text to add' }, heading: { type: 'string', description: 'Optional: an existing heading to add it under' } }, required: ['note', 'content'] } },
  note_read: { description: 'Read a note from the vault.', parameters: { type: 'object', properties: { note: { type: 'string', description: 'The note\'s name or path' } }, required: ['note'] } },
  note_search: { description: 'Search the vault: note names and text (all words must match), or a tag like "#garden".', parameters: { type: 'object', properties: { query: { type: 'string' }, tag: { type: 'string', description: 'Optional tag, no #' } }, required: ['query'] } },
  note_folders: { description: 'List the vault\'s folders with how many notes each holds, and where new notes go.', parameters: { type: 'object', properties: {} } },
  note_link: { description: 'Link two existing notes: adds [[to]] under "## Related" in "from", and the link back unless both is false.', parameters: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, both: { type: 'boolean', description: 'Default true: link both ways' } }, required: ['from', 'to'] } },
  note_edit: { description: 'Change an existing note: correct or replace a text in it, set a property, rename it, move it to another folder, or delete it. Links in other notes follow a new name. A deleted note goes to the vault\'s trash, after the user\'s OK.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['change', 'property', 'rename', 'move', 'delete'] }, note: { type: 'string', description: 'The note\'s name (or path in the vault)' }, old_text: { type: 'string', description: 'change: the text as it stands in the note' }, new_text: { type: 'string', description: 'change: what replaces it. Empty takes it out' }, all: { type: 'boolean', description: 'change: every place, not only one' }, property: { type: 'string', description: 'property: its name, like "status"' }, value: { type: 'string', description: 'property: its new value. Empty removes it' }, to: { type: 'string', description: 'rename: the new name' }, folder: { type: 'string', description: 'move: the folder in the vault' } }, required: ['action', 'note'] } },
};
// The guide a model with tools gets, only when the message is about notes or the vault.
export const NOTE_GUIDE = `Obsidian notes: the user's vault is connected. For notes always use the note_* tools, never write_file or create_artifact.
- A note is a Markdown file. note_create writes the YAML frontmatter (tags, created date) and the # title itself, so "content" is the body only.
- Body: ## headings, short paragraphs, - lists. Callouts: a line "> [!tip] Title" (also note, info, warning, example, question, quote) followed by lines that start with "> ".
- Links: [[Note name]] or [[Note name|shown text]], only to notes that exist (check with note_search). note_link links two notes both ways under "## Related".
- Tags: 2 to 5, lowercase, no spaces (use-hyphens), no # in the tags list.
- To add to a note use note_append (at the end, or under a heading); to correct, rename, move or delete one, or to set a property, use note_edit. Never recreate a note to edit it. If note_create says the name is taken, ask the user: add to it, save a new note, or replace it, then call it again with if_exists.
- If the request has no topic, or which note is meant is unclear, ask one short question instead of guessing.
Example: "Make a note about sourdough starters and link it to my Baking note"
1. note_search {"query": "Baking"} finds the note "Baking".
2. note_create {"title": "Sourdough Starter", "tags": ["baking", "sourdough"], "links": ["Baking"], "content": "## Feeding\\n- Feed equal weights of flour, water and starter.\\n\\n> [!tip] Ready to bake\\n> It doubles within 4 to 8 hours."}
3. Tell the user it is saved and where, in one or two sentences. Don't paste the note again.`;

// The same for a model on this PC that only has to change a note (the other steps the harness does for it): short, it reads all of it.
export const NOTE_EDIT_GUIDE = 'Obsidian notes: the user\'s vault is connected. To correct a text in a note, set a property, rename, move or delete a note, call note_edit with the note\'s name. To see the exact words in it first, call note_read; to find a note, note_search. Say in one sentence what was changed.';

// ------------------------------------------------------------------ what a message asks for
const STRONG = /\b(obsidian|vault)\b|\[\[[^\]\n]+\]\]/i;
// A full path: C:\Notes, /Users/ada/Notes or ~/Notes. (Only the folders where people keep things on a Mac or Linux, at the
// start of a word: "and/or", "1/2 cup" and "/r/sourdough" are not paths.)
const PATH_RE = /["“]?((?:[A-Za-z]:[\\/]|(?<![^\s"“(])(?:~|\/(?:Users|Volumes|home|root|mnt|media|run|srv|opt|data|tmp|private))\/)[^"”\n]*)["”]?/;
// "my Garden Plan note" -> "Garden Plan"
export const cleanNoteName = (s) => String(s || '').replace(/\[\[|\]\]/g, '').replace(/^\s*(?:my|the|our|this|that|a|an)\s+/i, '').replace(/\b(?:in|from|of) (?:my|the) (?:obsidian )?vault\b.*$/i, '').replace(/\b(?:in|on) obsidian\b.*$/i, '')
  .replace(/\s+(?:obsidian\s+)?notes?$/i, '').replace(/^(?:obsidian\s+)?notes?\s+(?:called|named|titled)?\s*/i, '').replace(/^["“'`]+|["”'`.,!?]+$/g, '').trim();
const quoted = (t) => [...t.matchAll(/"([^"\n]{2,})"|“([^”\n]{2,})”/g)].map((m) => m[1] || m[2]);
// The note an "add to / read / update" request points at, or ''. 'daily' for today's daily note.
export function noteTarget(t) {
  if (/\b(?:today'?s|my|the)\s+daily\s+note\b/i.test(t)) return 'daily';
  const wl = t.match(/\[\[([^\]|\n]+)(?:\|[^\]]*)?\]\]/); if (wl) return wl[1].trim();
  const pats = [
    /\b(?:to|in|into|onto|under|from|of)\s+(?:my|the|our)?\s*(?:obsidian\s+)?note\s+(?:called|named|titled)\s+["“']?([^"”'\n]+?)["”']?(?=\s+(?:in|on|about|with)\b|[.,!?]|$)/i,
    /\b(?:to|in|into|onto|from|of)\s+(?:my|the|our)\s+["“]?([^"”\n]{1,80}?)["”]?\s+(?:obsidian\s+)?note\b/i,
    /\b(?:update|extend|expand|read|summari[sz]e|open|show(?: me)?)\s+(?:my|the|our)\s+["“]?([^"”\n]{1,80}?)["”]?\s+(?:obsidian\s+)?note\b/i,
    /\b(?:to|in|into|onto|from)\s+(?:the\s+)?note\s+["“']([^"”'\n]+)["”']/i,
  ];
  for (const p of pats) { const m = t.match(p); if (m) { const n = cleanNoteName(m[1]); if (n && !/^(a|an|new|this|that|it)$/i.test(n)) return n; } }
  return '';
}
// The two notes a "link A and B" request names, or [].
export function linkPair(t) {
  const wl = [...t.matchAll(/\[\[([^\]|\n]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim());
  if (wl.length >= 2) return wl.slice(0, 2);
  const q = quoted(t); if (q.length >= 2) return q.slice(0, 2);
  const m = t.match(/\b(?:link|connect|backlink|cross-?link|interlink)\s+(?:up\s+)?(?:the\s+notes?\s+|my\s+notes?\s+|notes?\s+)?["“]?(.+?)["”]?\s+(?:and|to|with|<->|↔|&)\s+["“]?(.+?)["”]?(?:\s+(?:together|both ways|to each other|in my vault|in obsidian))?\s*[.!?]*$/i);
  if (!m) return [];
  return [cleanNoteName(m[1]), cleanNoteName(m[2])].filter(Boolean);
}
// "Add a note to project memory", "save this in the Memory Summary": the AI's own memory (public/memorykinds.js), not the vault.
const OF_MEMORY = /\b(?:project|repo|your|long[- ]term)(?:['’]s)? memory\b|\bsaved info\b/i;
// { kind: 'create' | 'append' | 'link' | 'search' | 'read' | 'folders' | 'edit', ... } or null when the message is not about notes.
export function noteIntent(text, { vault = false } = {}) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 6000 || /```/.test(t)) return null;
  const strong = STRONG.test(t); const noun = /\bnotes?\b/i.test(t); if (!strong && OF_MEMORY.test(t)) return null;
  // "Link Tomato Care and Garden Plan": no word "note", so it only counts when both names turn out to be notes (soft).
  if (!strong && !noun) { const pair = vault && /^(link|connect|interlink|cross-?link)\b/i.test(t) && t.length < 160 ? linkPair(t) : []; return pair.length === 2 ? { kind: 'link', pair, soft: true } : null; }
  // Questions about Obsidian itself ("how do callouts work?") are plain chat.
  if (/^(how (do|can|does|to|would)|what (is|are|does)|why|is it|can obsidian|does obsidian|is obsidian|explain)\b/i.test(t) && !/\b(my (vault|notes?)|for me|in my)\b/i.test(t)) return null;
  // "make a note of that", "note to self" with no vault and no Obsidian word: plain chat.
  if (!strong && !vault) return null;
  if (/\b(link|connect|backlink|cross-?link|interlink)\b/i.test(t) && !/\b(make|create|write|new|start)\b[^.?!]{0,30}\bnote\b/i.test(t)) {
    const pair = linkPair(t); if (pair.length === 2 || /\bnotes\b/i.test(t)) return { kind: 'link', pair };
  }
  if (/\b(folders?|structure|how is .* organi[sz]ed)\b/i.test(t) && /\b(vault|obsidian|notes)\b/i.test(t) && /\b(list|show|what|which|how|tell)\b/i.test(t) && !/\b(make|create|write|add)\b/i.test(t)) return { kind: 'folders' };
  const searchy = t.match(/\b(?:search|find|look (?:for|up|through)|look in|which notes|any notes|do i have (?:a |any )?notes?|list (?:my |all )?notes|notes? (?:tagged|with (?:the )?tag))\b\s*(?:my |the |all )?(?:obsidian )?(?:vault|notes?)?\s*(?:for|about|on|mentioning|that mention|tagged|with (?:the )?tag)?\s*(.*)$/i);
  if (searchy && /\b(notes?|vault|obsidian)\b/i.test(t) && !/\b(make|create|write|add|append|new)\b/i.test(t)) {
    const q = searchy[1].replace(/\b(?:in|from) (?:my |the )?(?:obsidian )?(?:vault|notes)\b/gi, '').replace(/^(?:that |which )?(?:mentions?|mentioning|contains?|containing|has|have|talks? about|says?|with|about|on)\s+/i, '').replace(/^["“]|["”.?!]+$/g, '').trim();
    return { kind: 'search', query: q || (t.match(/#[\p{L}][\p{L}\p{N}_/-]*/u)?.[0] || '') };
  }
  if (editsNote(t)) return { kind: 'edit' };
  const target = noteTarget(t);
  const q = quoted(t).filter((x) => cleanNoteName(x).toLowerCase() !== target.toLowerCase());
  const heading = t.match(/\bunder (?:the )?["“]?([^"”\n]{1,60}?)["”]? (?:heading|section|header)\b/i)?.[1] || '';
  if (target && /\b(add|append|put|insert|include|log|jot|write|update|extend|expand|attach|paste)\b/i.test(t)) return { kind: 'append', note: target, text: q[0] || '', heading };
  if (target && /\b(read|show|open|summari[sz]e|what'?s in|what is in|what does|tell me|look at|check)\b/i.test(t)) return { kind: 'read', note: target };
  if (/\b(make|create|write|start|new|save|draft|generate|build|take|turn|put|jot|need|want|add|store|keep|document|capture)\b/i.test(t) || /^(new )?note\s*:/i.test(t)) return { kind: 'create', ...createParts(t) };
  return strong && noun ? { kind: 'create', ...createParts(t) } : null;
}
// Title, folder, tags and links named in a "make a note" request.
function createParts(t) {
  const title = t.match(/\b(?:called|named|titled)\s+["“']?([^"”'\n]+?)["”']?(?=\s+(?:about|on|in|into|with|and|that|tagged|linking|linked)\b|[.,!?]|$)/i)?.[1]?.trim() || t.match(/^(?:new )?note\s*:\s*([^\n.]{2,80})/i)?.[1]?.trim() || '';
  const folder = t.match(/\bin(?:to)?\s+(?:my|the|our)\s+["“]?([\p{L}\p{N}][\p{L}\p{N} _/-]{0,40}?)["”]?\s+folder\b/iu)?.[1] || t.match(/\bin(?:to)?\s+(?:the\s+)?folder\s+["“]?([^"”,.!?\n]{1,40})["”]?/i)?.[1] || '';
  const tags = [...t.matchAll(/(?:^|\s)#([\p{L}][\p{L}\p{N}_/-]*)/gu)].map((m) => m[1]);
  const tagWords = t.match(/\btag(?:ged|s)?(?: it| them| the note)?(?: with| as)?\s+([\p{L}\p{N}, _/-]+?)(?=[.!?]|$|\s+and\s+(?:link|put|save))/iu)?.[1];
  if (tagWords) tags.push(...tagWords.split(/,|\band\b/).map((x) => x.trim().replace(/^#/, '')).filter(Boolean));
  const links = [...t.matchAll(/\[\[([^\]|\n]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim());
  const linkTo = t.match(/\blink(?:ed)?(?: it)? (?:to|with)\s+(?:my |the )?["“]?(.+?)["”]?(?: note)?(?=[.,!?]|$|\s+and\s)/i)?.[1];
  if (linkTo && !links.length) links.push(cleanNoteName(linkTo));
  return { title: title ? cleanNoteName(title) : '', folder: folder.trim(), tags, links };
}
const NOTE_FILLER = /\b(can|could|would|will|you|u|please|pls|plz|i|we|me|us|my|our|need|want|like|to|a|an|the|some|new|make|create|build|generate|write|draft|start|save|store|keep|put|jot|down|take|add|capture|document|give|do|get|for|about|on|of|in|into|as|with|and|it|this|that|one|obsidian|vault|notes?|quick|short|simple|nice|good|small|little|now|thanks?|thx|hey|hi|hello|ok|okay|called|named|titled|tagged|tags?|folder|link(ed)?|at|there|here)\b/gi;
// What a "make a note" request is about, with the request words, path, title, folder and tags taken out. '' = never said.
export function noteTopic(text, parts = {}) {
  let t = String(text || '').replace(PATH_RE, ' ').replace(/#[\p{L}][\p{L}\p{N}_/-]*/gu, ' ').replace(/\[\[[^\]]*\]\]/g, ' ');
  if (parts.folder) t = t.replace(new RegExp(parts.folder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  return t.replace(NOTE_FILLER, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// A plain request to make a note ("create a note about…", "take notes on…", "save this as a note", "note: …"), for
// when no vault is connected yet: that is what sends the harness looking for vaults on the PC. "Write a function and
// note the edge cases", "a note-taking app" or a note in a README are not one.
const NOTE_NOUN = /\b(?:a|an|new|my|some|quick|short|small|obsidian|daily)\s+(?:[\p{L}\p{N}'-]+\s+)?notes?\b(?![-\w])|\bnotes?\s+(?:about|on|for|of|called|named|titled)\b|^(?:new\s+)?note\s*:/iu;
const NOTE_VERB = /\b(make|create|write|start|take|save|jot|draft|add|turn|put|keep|store|capture|generate|build|need|want|new)\b/i;
const NOT_A_VAULT_NOTE = /\b(readme|changelog|code|function|comment|docstring|commit|pull request|ticket|slide|email|e-mail|spreadsheet|word|excel|powerpoint|pdf)\b|\.(md|txt|js|ts|py|json|html|css|docx?|pdf)\b/i;
export const asksForNote = (text) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (STRONG.test(t)) return true; if (OF_MEMORY.test(t)) return false;
  return NOTE_NOUN.test(t) && (NOTE_VERB.test(t) || /^(?:new\s+)?note\s*:/i.test(t)) && !NOT_A_VAULT_NOTE.test(t);
};
// A folder path written in the message ("…in my vault at C:\Users\me\Notes"), or ''.
export const messagePath = (text) => (String(text || '').match(PATH_RE)?.[1] || '').replace(/[.,!?;:)\]]+$/, '').trim();

// ------------------------------------------------------------------ what a local model is asked to write (JSON)
export function notePrompt(ctx) {
  return `You write notes for Obsidian. Reply with ONE JSON object and nothing else:
{"title": "...", "folder": "", "tags": ["..."], "links": [], "content": "..."}
- title: 2 to 6 words, specific, plain words only (no / \\ : # [ ] |).
- content: the body of the note in Markdown, NOT the title and NOT frontmatter. Use 3 to 5 ## headings for sections, each with a short paragraph or 2 to 4 - points. Add one callout for the most useful point: a line "> [!tip] Short title" followed by a line starting with "> ". Write it in full: real, specific, accurate information. Do not invent numbers, quotes or sources; keep it general where you are unsure.
- tags: 2 to 5 lowercase tags, no #, words joined with hyphens.
- folder: one of these folders if one clearly fits, else "": ${ctx.folders.length ? ctx.folders.map((f) => JSON.stringify(f)).join(', ') : '(the vault has no folders)'}
- links: names of notes from this list that are clearly related, else []: ${ctx.notes.length ? ctx.notes.map((n) => JSON.stringify(n)).join(', ') : '(no notes yet)'}
Example (shape only, write your own content) for "note about the Pomodoro technique":
{"title": "Pomodoro Technique", "folder": "", "tags": ["productivity", "focus"], "links": [], "content": "A way to work in short, timed blocks with breaks in between.\\n\\n## How it works\\n- Pick one task and set a timer for 25 minutes.\\n- Work only on that task until the timer rings.\\n- Take a 5 minute break, then start the next round.\\n\\n## Longer breaks\\n- After four rounds, take a 15 to 30 minute break.\\n\\n## Why it helps\\n- Short blocks make a big task easier to start.\\n- Breaks keep your attention fresh through the day.\\n\\n> [!tip] Interruptions\\n> Write down anything that pops up and deal with it in the next break."}`;
}
export function appendPrompt(note, current) {
  return `You add to an existing Obsidian note called "${note}". Reply with ONE JSON object and nothing else:
{"heading": "", "content": "..."}
- content: ONLY the new Markdown to add, written in full (not a summary of the request, not the whole note again, no frontmatter). If it is a new topic, start it with a "## Heading" line.
- heading: the exact name of an existing heading in the note to put it under, or "" to add it at the end.
- Match the note's style. Do not invent facts.
The note now:
${current}`;
}

// ------------------------------------------------------------------ cards and replies
const where = (st) => `${st.vaultName || 'vault'}${st.rel && st.rel.includes('/') ? ` / ${st.rel.replace(/\/[^/]*$/, '')}` : ''}`;
const acts = (p) => `<div class="made-acts"><button class="btn small primary" data-note-open="${esc(p)}">Open in Obsidian</button><button class="btn small" data-note-show="${esc(p)}">Show in Folder</button></div>`;
export function noteCard(st) {
  if (st.kind === 'note') {
    const linked = st.action === 'linked';
    const VERBS = { created: 'Created', appended: 'Added to', replaced: 'Replaced', linked: 'Linked', read: 'Read', changed: 'Changed', renamed: 'Renamed', moved: 'Moved', deleted: 'Deleted' };
    const verb = Object.hasOwn(VERBS, st.action) ? VERBS[st.action] : 'Saved';
    const extra = [st.words ? many(st.words, '1 word', '{0} words') : '', st.heading ? T('under “{0}”', st.heading) : ''].filter(Boolean).join(' · ');
    const more = [st.tags?.length ? `<div class="note-tags">${st.tags.map((x) => `<span>#${esc(x)}</span>`).join('')}</div>` : '', st.links?.length ? `<div class="note-links">${st.links.map((x) => `<span>[[${esc(x)}]]</span>`).join('')}</div>` : ''].join('');
    return `<div class="studio made note"><div class="made-row"><span class="made-ic">${ic('note')}<i>MD</i></span>
      <div class="made-text"><b class="notranslate">${esc(linked ? `${st.title} ↔ ${String(st.other || '').replace(/^.*\//, '').replace(/\.md$/i, '')}` : st.title)}</b><span>${esc(verb)} · ${esc(where(st))}${extra ? ` · ${esc(extra)}` : ''}</span><span class="made-path" data-tip="${esc(st.path)}">${esc(st.path)}</span></div>
      ${st.action === 'deleted' ? '' : acts(st.path)}</div>${more ? `<div class="note-more">${more}</div>` : ''}</div>`;
  }
  if (st.kind === 'note-exists') {
    return `<div class="studio made note"><div class="made-row"><span class="made-ic">${ic('note')}<i>MD</i></span>
      <div class="made-text"><b class="notranslate">${esc(st.title)}</b><span>Already in ${esc(where(st))} · nothing written yet</span><span class="made-path" data-tip="${esc(st.path)}">${esc(st.path)}</span></div>${acts(st.path)}</div></div>`;
  }
  if (st.kind === 'note-search') {
    return `<div class="studio note-list"><div class="studio-head">${ic('search')}<span>${esc(st.total ? many(st.total, 'Found 1 note', 'Found {0} notes') : T('No notes found'))}</span><span class="studio-sub notranslate">${esc(st.query)} · ${esc(st.vaultName)}</span></div>
      ${st.hits?.length ? `<div class="note-hits">${st.hits.map((h) => `<button class="note-hit" data-note-open="${esc(h.path)}" data-tip="Open in Obsidian"><b class="notranslate">${esc(h.name)}</b><span class="nh-path">${esc(h.rel)}</span>${h.snippet ? `<span class="nh-snip">${esc(h.snippet)}</span>` : ''}</button>`).join('')}</div>` : ''}</div>`;
  }
  if (st.kind === 'note-folders') {
    const folders = Array.isArray(st.folders) ? st.folders : [];
    return `<div class="studio note-list"><div class="studio-head">${ic('folder')}<span class="notranslate">${esc(st.vaultName)}</span><span class="studio-sub">${esc(`${many(st.total, '1 note', '{0} notes')} · ${many(Math.max(0, folders.length - 1), '1 folder', '{0} folders')}`)}</span></div>
      <div class="note-hits">${folders.map((f) => `<div class="note-folder">${f.rel ? `<span class="notranslate">${esc(f.rel)}</span>` : '<span>Top Level</span>'}<span class="nh-path">${esc(f.count)}</span></div>`).join('')}</div></div>`;
  }
  if (st.kind === 'vault-needed' && st.connected) {
    return `<div class="studio vault-needed"><div class="studio-head">${ic('note')}<span>Vault connected: ${esc(st.connected)}</span><span class="studio-sub">${st.auto ? 'the only vault in your Obsidian · ' : ''}change it in Settings → Obsidian</span></div>${st.unlinked
      ? '<div class="studio-body"><p>This folder isn’t in Obsidian’s vault list, so the notes won’t show in Obsidian until you open it there: <b>Open folder as vault</b> on Obsidian’s start screen.</p></div>' : ''}</div>`;
  }
  if (st.kind === 'vault-needed') {
    const found = st.found || st.known || []; // (cards saved before the search have "known": Obsidian's own list)
    const head = (title, sub, body, buttons) => `<div class="studio vault-needed"><div class="studio-head">${ic('note')}<span>${esc(title)}</span><span class="studio-sub">${esc(sub)}</span></div>
      <div class="studio-body"><p>${body}</p><div class="vault-acts">${buttons}</div></div></div>`;
    if (found.length) {
      return head(found.length === 1 ? 'Connect Your Obsidian Vault' : 'Pick Your Obsidian Vault', st.found ? `${found.length} in your Obsidian` : 'one time',
        `Notes are saved as Markdown files straight into your vault folder, the folder you opened in Obsidian. ${found.length > 1 ? 'These are the vaults your Obsidian app has: pick' : 'Pick'} the one notes go to and I’ll remember it (Settings → Obsidian).`,
        `${moreList(vaultLabels(found).map((v) => `<button class="btn small${found.length === 1 ? ' primary' : ''}" data-vault-use="${esc(v.path)}" data-tip="${esc(v.path)}">Use ${esc(v.label)}</button>`), 8)}<button class="btn small" data-vault-pick>${found.length ? 'Choose Another Folder…' : 'Choose Vault Folder…'}</button>`);
    }
    if (st.installed === false) { // no vault and no Obsidian: install it first (only with a yes: it is a download)
      const own = st.via === 'release'; const mb = /\d+/.exec(st.size || '')?.[0] || (own ? '' : '340'); const size = mb && T('about {0} MB', mb); // (a Mac, Linux: from its own release, lib/obsidian.js obsidianPlan)
      return head('Obsidian isn’t installed', 'no vault found on this PC',
        `I looked for Obsidian vaults on this PC and found none, and Obsidian itself isn’t installed. Notes are saved as Markdown files in an Obsidian vault, so install Obsidian first.${st.canInstall ? ` <b>Install Obsidian</b> ${own ? 'downloads it from Obsidian’s own GitHub page, checks it and installs it.' : `downloads its installer from obsidian.md (${esc(size)}) and installs it with winget.`}` : ''}`,
        `${st.canInstall ? `<button class="btn small primary" data-obsidian-install>${size ? `Install Obsidian (${esc(size)})` : 'Install Obsidian'}</button>` : ''}<button class="btn small${st.canInstall ? '' : ' primary'}" data-open-url="https://obsidian.md/download" data-tip="obsidian.md/download in your browser">Download Page</button><button class="btn small" data-vault-pick>Use a Folder Anyway…</button>`);
    }
    if (st.found) { // Obsidian is installed but has no vault (its list, and the emergency search with REA): make one first
      return head('Create a vault first', 'Obsidian has none yet',
        `Obsidian is installed, but its vault list is empty${st.usedRea ? ' (REA checked where this Obsidian keeps that list)' : ''}. Open Obsidian and choose <b>Create new vault</b>, then tell me it’s done. The vault is then linked to Obsidian, so your notes show up there.`,
        '<button class="btn small primary" data-obsidian-launch>Open Obsidian</button><button class="btn small" data-vault-pick>Use a Folder Anyway…</button>');
    }
    return head('Connect Your Obsidian Vault', 'one time', // (cards saved before the search)
      'Notes are saved as Markdown files straight into your vault folder, the folder you opened in Obsidian. Pick it once and I’ll remember it (Settings → Obsidian).',
      '<button class="btn small primary" data-vault-pick>Choose Vault Folder…</button>');
  }
  if (st.kind === 'note-installed') return `<div class="studio vault-needed"><div class="studio-head">${ic('note')}<span>${st.already ? 'Obsidian was already installed' : 'Obsidian installed'}</span><span class="studio-sub">${st.via === 'release' ? 'from Obsidian’s own GitHub page' : 'from obsidian.md, with winget'}</span></div></div>`;
  return '';
}
// Button labels for vaults: the folder's name, with the folder it is in when two have the same name.
export function vaultLabels(list) {
  const count = new Map(); for (const v of list) count.set(v.name.toLowerCase(), (count.get(v.name.toLowerCase()) || 0) + 1);
  return list.map((v) => ({ ...v, label: count.get(v.name.toLowerCase()) > 1 ? `${v.name}${inBrackets(String(v.path).split(/[\\/]/).filter(Boolean).slice(-2, -1)[0] || v.path)}` : v.name }));
}
function noteReplyIn(st, say) {
  const other = String(st.other || '').replace(/^.*\//, '').replace(/\.md$/i, ''); const all = (...x) => x.filter(Boolean).join(' ');
  const open = say('Use **Open in Obsidian** above to see it.');
  if (st.kind === 'note' && st.action === 'linked') return st.changed?.length ? all(say('Linked **{0}** and **{1}**.', st.title, other), st.both && say('Each now lists the other under “Related”.')) : say('**{0}** and **{1}** were already linked, so nothing changed.', st.title, other);
  if (st.kind === 'note' && st.action === 'appended') return all(say('Added to **{0}**.', st.title), st.heading && say('Under the heading “{0}”.', st.heading), open);
  if (st.kind === 'note') return all(say('Saved **{0}** in your vault **{1}**.', st.title, st.vaultName), st.rel?.includes('/') && say('Folder: {0}.', `\`${st.rel.replace(/\/[^/]*$/, '')}\``), st.tags?.length && say('Tags: {0}.', tagList(st.tags)), st.links?.length && say('Linked to: {0}.', st.links.map((l) => `**${l}**`).join(', ')), open);
  if (st.kind === 'note-search' && !st.total) return say('No notes in **{0}** match “{1}”', st.vaultName, st.query);
  if (st.kind === 'note-search') return `${all(st.total === 1 ? say('One note matches') : say('{0} notes match', st.total), st.total > st.hits.length && say('(showing {0})', st.hits.length))}:\n\n${st.hits.map((h) => `- **${h.name}** (\`${h.rel}\`)`).join('\n')}\n\n${say('Click one above to open it in Obsidian.')}`;
  if (st.kind === 'note-folders') return `${st.total === 1 ? say('**{0}** has 1 note:', st.vaultName) : say('**{0}** has {1} notes:', st.vaultName, st.total)}\n\n${st.folders.map((f) => `- ${f.rel ? `\`${f.rel}\`` : say('top level')}: ${f.count}`).join('\n')}`;
  return '';
}
const tagList = (tags) => tags.map((x) => `\`#${x}\``).join(' ');
// The harness's own short reply for a finished note step, so no model has to (mis)report it.
// say: tIn() of public/i18n.js in the language of the reply. Whole sentences then, so none comes out half translated.
export function noteReply(st, say = null) {
  if (!st) return '';
  if (say) return noteReplyIn(st, say);
  if (st.kind === 'note' && st.action === 'linked') return st.changed?.length ? `Linked **${st.title}** and **${String(st.other).replace(/^.*\//, '').replace(/\.md$/i, '')}**${st.both ? ': each now lists the other under “Related”' : ''}.` : `**${st.title}** and **${String(st.other).replace(/^.*\//, '').replace(/\.md$/i, '')}** were already linked, so nothing changed.`;
  if (st.kind === 'note' && st.action === 'appended') {
    const under = st.heading ? ` under “${st.heading}”` : '';
    return st.words ? `Added ${st.words} word${st.words === 1 ? '' : 's'} to **${st.title}**${under}. Use **Open in Obsidian** above to see it.` : `Added to **${st.title}**${under}. Use **Open in Obsidian** above to see it.`;
  }
  if (st.kind === 'note') return `Saved **${st.title}** in your vault **${st.vaultName}**${st.rel?.includes('/') ? `, in \`${st.rel.replace(/\/[^/]*$/, '')}\`` : ''}${st.tags?.length ? `, tagged ${tagList(st.tags)}` : ''}${st.links?.length ? `, linked to ${st.links.map((l) => `**${l}**`).join(', ')}` : ''}. Use **Open in Obsidian** above to see it, or tell me what to add.`;
  if (st.kind === 'note-search') return st.total ? `${st.total === 1 ? 'One note matches' : `${st.total} notes match`}${st.total > st.hits.length ? ` (showing ${st.hits.length})` : ''}:\n\n${st.hits.map((h) => `- **${h.name}** (\`${h.rel}\`)`).join('\n')}\n\nClick one above to open it in Obsidian.` : `No notes in **${st.vaultName}** match “${st.query}”`;
  if (st.kind === 'note-folders') return `**${st.vaultName}** has ${st.total} note${st.total === 1 ? '' : 's'}:\n\n${st.folders.map((f) => `- ${f.rel ? `\`${f.rel}\`` : 'top level'}: ${f.count}`).join('\n')}`;
  return '';
}
export const NOTE_WORKING = { note: ['Writing', 'the note'], 'note-append': ['Adding', 'to the note'], 'note-link': ['Linking', 'the notes'], 'note-search': ['Searching', 'your vault'], 'note-read': ['Reading', 'the note'], 'note-folders': ['Looking', 'through your vault'], 'vault-scan': ['Searching', 'for Obsidian vaults on this PC'], 'vault-hunt': ['Asking REA', 'where Obsidian keeps its vaults (it reads the installed app, nothing runs)'], 'obsidian-install': ['Installing', 'Obsidian with winget (this can take a few minutes)'] };
export const NOTE_ERRORS = { note: 'Couldn’t save the note', 'note-append': 'Couldn’t add to the note', 'note-link': 'Couldn’t link the notes', 'note-search': 'Couldn’t search the vault', 'note-read': 'Couldn’t read the note', 'note-folders': 'Couldn’t read the vault', 'vault-scan': 'Couldn’t look for vaults', 'vault-hunt': 'Couldn’t look for vaults', 'obsidian-install': 'Couldn’t install Obsidian' };
export const NOTE_ASK = {
  topic: 'What should the note be about? Tell me the topic, and anything it should include (a folder, tags, or a note to link it to).',
  exists: (title) => `There is already a note called **${title}**. Should I add this to it, save it as a new note next to it, or replace it?`,
};
export const EXISTS_CHOICES = ['Add to it', 'Save as a new note', 'Replace it'];
export const existsChoice = (text) => { const t = String(text || '').toLowerCase(); return /\b(replace|overwrite)\b/.test(t) ? 'replace' : /\b(new|separate|another|copy|second|both)\b/.test(t) ? 'new' : /\b(add|append|merge|combine|existing|it|that one|update)\b/.test(t) ? 'append' : ''; };
