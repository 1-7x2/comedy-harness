// When an AI in Comedy Harness doesn't know something, it looks it up instead of giving up.
//
// Two ways in: every AI with web_search is told to search before saying it doesn't know (LOOKUP_RULE), and when a
// reply still gives up for lack of knowledge ("MCP is not a tool or a defined concept within my current operational
// scope", "if you can provide more context on what MCP is…"), the harness searches the web itself and has the model
// answer again from the results. Shared by the app (agent and helpers) and the CLI. No browser or Node APIs here.
//
// Guardrails, because a search that runs on a hunch can feed a model junk it then repeats, or start a loop:
//   - only a reply that plainly says it doesn't know triggers it, not a hedge ("I think…") or a question about
//     what the user wants;
//   - only for words the USER wrote: the search term has to be in their message (a term the model brought up
//     itself, maybe made up, is never searched);
//   - never about the user's own things (their name, files, project, account): the web doesn't know those;
//   - once per turn (per helper task), never for something this turn already searched for, never with the internet
//     off, and the answer written after it is not checked again;
//   - results that don't mention the term count as nothing found: the model is then told to say it doesn't know.
import { appName } from './phone.js';

import { keyTerms } from './textrules.js';

export const LOOKUP_RULE = 'When you do not know something (a name, a term, an acronym, a tool, an error message, a recent event), search for it with web_search before you answer, instead of saying you do not know or asking the user to explain it. If the search finds nothing that answers it, say plainly that you could not find out; never guess.';
export const LOOKUP_RULE_LEAN = '- Don\'t know a name, term or error? Search it with web_search first; never ask the user to explain it, and never guess.';

// Replies that give up for lack of knowledge (English, Indonesian and a few other languages).
const GAP = [
  /\bI (?:do not|don't|didn't|did not|really don't) (?:know|recogni[sz]e|have (?:any |enough |specific |reliable |up-to-date |current |much )?(?:information|info|details|data|knowledge|context))\b/i,
  /\bI(?:'m| am) (?:not (?:sure|certain|familiar|aware)|unfamiliar|unaware) (?:what|who|which|about|of|with|how)\b/i,
  /\b(?:I'm |I am )?not familiar with\b/i,
  /\b(?:is not|isn't|is no) (?:a |an )?(?:known |recogni[sz]ed |defined )?(?:tool|term|concept|thing|name|word|acronym)\b[^.\n]{0,60}\b(?:I know|I recogni[sz]e|in my|within my|defined|familiar)\b/i,
  /\b(?:could|can|would) you (?:please )?(?:provide|give|share|tell me|clarify|explain)\b[^.\n]{0,40}\b(?:context|details?|information|info|what)\b[^.\n]{0,25}\b(?:on|about|regarding|what|is|means?)\b/i,
  /\bif you (?:can|could) (?:provide|give|share|explain|tell me)\b[^.\n]{0,40}\b(?:context|details?|information|what)\b/i,
  /\bmy (?:knowledge|training)(?: data)? (?:cut-?off|only goes|ends|does not (?:include|cover)|doesn't (?:include|cover))\b/i,
  /\bas of my (?:last |latest )?(?:knowledge |training )?(?:update|cut-?off)\b/i,
  /\b(?:I )?(?:can(?:not|'t)|couldn't|could not|am unable to|was unable to|wasn't able to) (?:find|confirm|verify|determine|identify|recogni[sz]e) (?:any )?(?:information|info|what|who|which|whether|anything about)\b/i,
  /\bunknown to me\b|\bI have no (?:information|knowledge|data|details) (?:about|on|of|regarding)\b/i,
  /\b(?:don't|do not) have (?:access to )?(?:real-time|current|live|up-to-date|recent) (?:information|data|info)\b/i,
  /\b(?:saya|aku|gue|gw|sy)\s+(?:tidak|tdk|gak|ga|nggak|enggak|belum)\s+(?:tahu|tau|yakin|kenal|familiar|punya (?:informasi|info|data))\b/i,
  /\btidak (?:ada|punya|memiliki) informasi\b|\bbisa (?:jelaskan|kasih tahu|beri(?:kan)?) (?:apa itu|lebih banyak konteks|konteks)\b/i,
  /\bno (?:sé|conozco|tengo información)\b|\bje ne (?:sais|connais) pas\b|\bich (?:weiß|kenne) (?:es |das )?nicht\b|\bnão (?:sei|conheço|tenho informações)\b/i,
];
// ...but not when what it doesn't know is the user's own business, or a choice only they can make.
const PRIVATE = /\b(?:your|you(?:'ve| have)?)\s+(?:own\s+)?(?:name|age|birthday|password|passwords|account|accounts|email|address|location|files?|folders?|project|projects|code ?base|computer|pc|preferences?|plans?|schedule|family|friends?|pets?|job|boss|history|chats?|conversations?|notes?|screen)\b|\bwhat you (?:mean|want|prefer|like|did|ate|said|meant|are (?:asking|referring))\b|\bwhich (?:one|file|folder|option|version) you\b|\b(?:nama|file|folder|proyek|akun|kata sandi)\s+(?:kamu|anda|lu|lo)\b/i;
// Something only the user's files or PC can answer: the agent's own tools do that (the steering nudges see to it).
const LOCAL = /\b(?:in|inside|from) (?:the|this|your) (?:file|folder|project|repo|repository|code|workspace|directory)\b|\bwithout (?:reading|seeing|looking at) (?:the|your)\b/i;

// The quoted or named thing a reply says it doesn't know, kept only if the user wrote it too.
const QUOTED = /["'“”‘’`«»]([^"'“”‘’`«»\n]{1,60})["'“”‘’`«»]/g;
const NAMED = [
  /\bwhat (?:(?:a|an|the) )?([\w.+#/-]+(?: [\w.+#/-]+){0,3}) (?:is|are|means?|refers? to|stands for)\b/gi,
  /\bwhat is (?:(?:a|an|the) )?([\w.+#/-]+(?: [\w.+#/-]+){0,3}?)(?=[?,.;:!\n]|\s+(?:is|in|and|or|so|but)\b)/gi,
  /\b(?:familiar with|information (?:about|on)|info (?:about|on)|know (?:about|what)|heard of|recogni[sz]e) (?:(?:a|an|the) )?["'“]?([\w.+#/-]+(?: [\w.+#/-]+){0,3}?)["'”]?(?=[?,.;:!\n]|\s+(?:is|in|and|or|so|but|yet|right now|at all)\b|$)/gi,
  /\bapa itu ([\w.+#/-]+(?: [\w.+#/-]+){0,2})/gi,
];
const FILLER = /^(?:it|this|that|they|them|these|those|you|your|i|me|my|we|our|he|she|his|her|one|thing|something|anything|everything|what|which|who|how|more|context|details?|information|info|the user|a|an|the)$/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const said = (text, term) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(term).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu').test(text);

// What the reply gave up on, as a search term the user wrote, or '' (no lookup).
export function gapTerm(reply, userText) {
  const r = String(reply || '');
  const u = String(userText || '');
  const cands = [];
  for (const m of r.matchAll(QUOTED)) cands.push(m[1]);
  for (const re of NAMED) for (const m of r.matchAll(re)) cands.push(m[1]);
  // Acronyms and capitalized names the reply and the message share ("MCP", "Deltarune", "Bun").
  for (const m of u.matchAll(/(?<![\p{L}\p{N}])([A-Z][A-Za-z0-9.+#-]{1,30}(?: [A-Z][A-Za-z0-9.+#-]{1,30}){0,2})(?![\p{L}\p{N}])/gu)) if (said(r, m[1])) cands.push(m[1]);
  for (let c of cands) {
    c = c.trim().replace(/^(?:the|a|an)\s+/i, '').replace(/[?.!,:;]+$/, '');
    if (!c || c.length > 60 || FILLER.test(c) || /^\d+$/.test(c)) continue;
    // Shorten a phrase to the part the user wrote ("the MCP server" -> "MCP Server" or "MCP").
    const words = c.split(/\s+/);
    for (let n = words.length; n >= 1; n--) {
      for (let i = 0; i + n <= words.length; i++) {
        const part = words.slice(i, i + n).join(' ');
        if (part.length < 2 || FILLER.test(part) || /^(?:is|are|was|what|who|how|and|or|of|to|in|on|for|with)$/i.test(part)) continue;
        if (said(u, part)) return part;
      }
    }
  }
  return '';
}

// Is this reply giving up for lack of knowledge on something the web can answer? { term, query } or null.
export function knowledgeGap(reply, userText) {
  const r = String(reply || '');
  const u = String(userText || '');
  if (!r.trim() || !u.trim() || r.length > 6000 || u.length > 3000) return null;
  const hit = GAP.map((re) => re.exec(r)).find(Boolean);
  if (!hit) return null;
  // The sentence around the give-up is about the user's own things, or about files the agent can read: no web.
  const around = r.slice(Math.max(0, hit.index - 160), hit.index + hit[0].length + 200);
  if (PRIVATE.test(around) || LOCAL.test(around)) return null;
  const term = gapTerm(r, u);
  if (!term) return null;
  return { term, query: lookupQuery(term, u) };
}

// The term plus a few words from the user's sentence that place it ("MCP" + "connect", "github"), so an acronym
// finds what the user means and not five other things with the same letters.
export function lookupQuery(term, userText) {
  const u = String(userText || '');
  const sentence = u.split(/(?<=[.!?\n])\s+/).find((s) => said(s, term)) || u;
  const lower = term.toLowerCase();
  const extra = [...keyTerms(sentence)].filter((w) => !lower.includes(w) && w.length > 2 && !/^(?:can|you|yourself|through|though|this|that|time|think|sure|then|add|support|for|it|link|stuff|nah|just|testing|please|plz|thx|thanks)$/i.test(w)).slice(0, 2);
  return [term, ...extra].join(' ').slice(0, 120);
}

// Do the results talk about the term at all? (The search engines return something for nearly anything.)
export function resultsMention(results, term) {
  return (results || []).filter((x) => said(`${x.title || ''}\n${x.snippet || ''}`, term));
}

// The note for the model's second try, and the line for the reply when nothing useful was found.
export const lookupNote = (term) => `[Comedy Harness searched the web for "${term}" because your first reply said you did not know it. The results are attached above. Answer the user's message using them, and cite what you use. If they do not answer it, say plainly that you could not find out: do not guess, and do not ask the user to explain it. Do not mention this note.]`;
export const lookupEmpty = (term) => `${appName()} searched the web for “${term}” and found nothing that explains it.`;

// "MCP" for every AI in Comedy Harness, the way "REA" is: what it is, and what Comedy Harness does with it.
export const MCP_WORDS = /(?<![\p{L}\p{N}])(?:MCP|model context protocol)(?![\p{L}\p{N}])/iu;
// servers: [{ name, tools (count), prefix }] that are connected or ready in this chat's folder.
const serverList = (servers = []) => servers.filter((x) => x.tools > 0).map((x) => `${x.name} (${x.tools} tool${x.tools === 1 ? '' : 's'}, ${x.prefix || 'mcp_*'})`).join(', ');
// One line in every AI's prompt, so none of them has to guess what MCP is (gemma4:e4b called it "not a defined
// concept"). canManage: the chat has manage_mcp (the agent modes).
export function mcpLine({ canManage = false, servers = [] } = {}) {
  const on = serverList(servers);
  return `MCP = Model Context Protocol: the open standard (introduced by Anthropic in 2024) that connects AI apps to outside tools and data through "MCP servers". In Comedy Harness, REA's tools are rea_* and other servers' tools are mcp_<server>_<tool>${on ? ` (connected: ${on})` : ''}; ${canManage ? 'manage_mcp lists, adds and connects servers' : 'the user adds servers in Customizations → MCP'}.`;
}
// The longer note next to a message that mentions MCP.
export function mcpNote(servers = [], { canManage = true } = {}) {
  const on = serverList(servers);
  return `[MCP means Model Context Protocol: the open standard (introduced by Anthropic in 2024, now an open-source project under the Linux Foundation) that lets AI apps connect to outside tools and data through "MCP servers". Comedy Harness runs REA (Reverse Engineer Anything) as a built-in MCP server (its tools are rea_*), and connects other MCP servers: ones started with a command (stdio, like "npx -y <package>" or "node server.js") and ones reached by a URL (Streamable HTTP). Their tools are mcp_<server>_<tool>, found with find_tool or called by name. ${on ? `Connected or ready now: ${on}.` : 'No other server is set up yet.'} ${canManage ? 'You can set one up yourself with manage_mcp (action list, add with a name and the command line or URL from the server\'s README, connect, remove); the user approves before it starts, and anything that downloads asks first. Only stop and ask the user for what needs a person: an API key or sign-in, a CAPTCHA, or a choice.' : 'In this mode you cannot add servers: the user can add one in Customizations → MCP, or ask in Agent mode.'} The older HTTP+SSE transport is not supported.]`;
}
export const MCP_NOTE = mcpNote();
// What a link that is an MCP server's address gets instead of a fetched page: the model is told to connect it, not
// to read it (an MCP endpoint answers a browser's GET with an error, which is not a broken page). Shared by the app
// (autoOpenLinks), the CLI and web_fetch. probe: { kind, name } from probeMcpUrl.
export function mcpLinkNote(url, { kind = 'http', name = '' } = {}) {
  const n = name || 'mcp';
  return `This address is an MCP server (Model Context Protocol)${kind === 'auth' ? ', and it asks for a sign-in' : ''}, not a web page. Connect it with manage_mcp: {"action":"add","name":"${n}","url":"${url}"}. Its tools then become mcp_${n}_<tool>.`;
}
