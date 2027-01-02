// The addresses of one web_fetch call: url, or urls for several pages at once (roadmap item T58). Everything that decides about an address
// (permission rules, the allowed websites, the question before a call) asks this, so the last page is held to it like the first.
import { wantsQr } from './exactwords.js';

export const MOST_PAGES = 6;
const split = (v) => (Array.isArray(v) ? v.flatMap(split) : v && typeof v === 'object' ? split(v.url ?? v.href ?? v.link ?? '') : listed(String(v ?? '')));
function listed(text) {
  const t = text.trim(); if (/^\[[\s\S]*\]$/.test(t)) { try { const l = JSON.parse(t); if (Array.isArray(l)) return l.flatMap(split); } catch { /* no list */ } }
  return t.split(/[\s,;|]+(?=https?:\/\/|www\.)/i); // (a comma can belong to an address)
}
export const allUrls = (args = {}) => [...new Set([...split(args?.url), ...split(args?.urls)].map((x) => x.trim()).filter(Boolean))];
export const urlsOf = (args) => allUrls(args).slice(0, MOST_PAGES);

// "Download https://…/manual.pdf": a link to a file that is wanted as a file isn't opened as a page first. It came whole, and then again.
const A_FILE = /\.(?!(?:x?html?|php|aspx?|jsp|md|org|com|net|io|dev)$)[a-z0-9]{2,7}$/i;
// "Make a QR code for https://…": the address goes into the picture, nobody asked what stands there.
export const linksToRead = (links, ...said) => (said.some((t) => wantsQr(t)) ? [] : said.some((t) => /\bdownload\b/i.test(String(t || ''))) ? links.filter((l) => { try { return !A_FILE.test(new URL(l.href).pathname); } catch { return true; } }) : links);

const ASKS = ['prompt', 'query', 'q', 'ask', 'objective', 'goal', 'instruction', 'instructions', 'extract', 'looking_for', 'search', 'find', 'question_text'];
// What a model gave, in one form: url is the first address (that is what the chat shows), urls all of them when there are several, question what
// it wants to know. Changes args.
export function oneOrMore(args) {
  for (const k of ['links', 'pages_to_fetch', 'addresses', 'urls_to_fetch']) if (args[k] !== undefined) { args.urls ??= args[k]; delete args[k]; }
  const list = allUrls(args); if (list.length) { args.url = list[0]; if (list.length > 1) args.urls = list; else delete args.urls; }
  for (const k of ASKS) if (typeof args[k] === 'string') { if (!args.question) args.question = args[k]; delete args[k]; } return args;
}
