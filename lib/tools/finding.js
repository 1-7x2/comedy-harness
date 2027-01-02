// The tools that find things: files, code, guides, pictures and web pages. Moved out of server.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { rgPath } from '../workcheck.js';
import { probeMcpUrl } from '../mcpservers.js';
import { mcpLinkNote } from '../../public/lookup.js';
import { findHere } from '../findfiles.js';
import { searchHere } from '../searchfiles.js';
import { formatFoundImages } from '../webimages.js';
import { SEARCH_UA, searchFetch } from '../websearch.js';
import { ROBOT_NOTE, isRobotCheck, programDoor } from '../robotcheck.js';
import { openAddress, readAnswer } from '../webread.js';
import { pageDate } from '../pagedate.js';
import { partsAbout } from '../../public/attachedtext.js';
import { MOST_PAGES, allUrls } from '../../public/weburls.js';
import { htmlToMd, htmlToRichPage, wordsIn } from '../browserengine.js';
import { lspTool } from '../lsp.js';
import { repoMap, astGrep, astPatternToRegex } from '../repomap.js';

const JS_PAGE_RE = /<script\b|<noscript\b|id\s*=\s*["']?(?:root|app|__next|__nuxt|svelte|ember)["']?/i;
// Slice web page or plain-text content by 1-based line offset and limit while staying within a character budget,
// stopping at a whole line boundary and telling the caller the exact next offset when more remains (T57).
// Data from the web is often one single line, and it stopped after 38,000 letters without a word: nothing reached the rest (roadmap T57). A very
// long line counts as several, cut where a word or a value ends, always in the same places, so offset goes on from there.
const PIECE = 3000;
function shortLines(lines) {
  if (!lines.some((l) => l.length > PIECE * 2)) return { lines, cut: false }; const out = [];
  for (const l of lines) { if (l.length <= PIECE * 2) { out.push(l); continue; } let at = 0; while (l.length - at > PIECE * 1.5) { const end = Math.max(...[' ', ',', ';', '>', '}'].map((c) => l.lastIndexOf(c, at + PIECE))); const to = end > at + PIECE / 2 ? end + 1 : at + PIECE; out.push(l.slice(at, to)); at = to; } out.push(l.slice(at)); }
  return { lines: out, cut: true };
}
function slicePageText(body, { offset, limit, max = 38000 } = {}) {
  const hasRange = (offset != null && offset !== '') || (limit != null && limit !== '');
  const { lines, cut } = shortLines(String(body || '').split(/\r?\n/));
  const total = lines.length;
  const from = Math.max(1, Math.round(Number(offset)) || 1);
  if (hasRange && from > total) {
    return {
      text: `(The page has ${total.toLocaleString('en-US')} line${total === 1 ? '' : 's'}, so there is nothing at line ${from.toLocaleString('en-US')}.)`,
      from, to: from - 1, total, more: false,
    };
  }
  const want = limit != null && limit !== '' ? Math.max(1, Math.round(Number(limit)) || total) : total;
  const out = [];
  let size = 0;
  for (let i = from - 1; i < total && out.length < want; i++) {
    const line = lines[i];
    if (out.length && size + line.length + 1 > max) break;
    if (!out.length && line.length > max) {
      out.push(`${line.slice(0, max)}…`);
      size = max;
      break;
    }
    out.push(line);
    size += line.length + 1;
  }
  const to = from - 1 + out.length;
  const more = to < total;
  const note = more
    ? `\n\n…(${total.toLocaleString('en-US')} lines total; this ends at line ${to.toLocaleString('en-US')}, read on with web_fetch and offset ${to + 1})`
    : '';
  return { text: `${out.join('\n')}${cut ? '\n\n(A very long line is shown here as several.)' : ''}${note}`, from, to, total, more };
}

// With a question: only the parts of a long text that are about it, with their line numbers (roadmap item T58). A short text comes whole, and one in which
// nothing fits comes from its beginning. null: no question.
const SHORT = 7000;
export function aboutQuestion(body, { question, offset, limit } = {}, max = 38_000) {
  const ask = String(question || '').trim(); if (!ask || (offset != null && offset !== '') || (limit != null && limit !== '')) return null;
  const text = shortLines(String(body || '').split(/\r?\n/)).lines.join('\n'); const total = text.split('\n').length; if (text.length <= Math.min(SHORT, max)) return text;
  const parts = partsAbout(text, ask, Math.min(12_000, max)); const size = `${total.toLocaleString('en-US')} lines, ${text.length.toLocaleString('en-US')} letters`;
  if (!parts) return `(Nothing on this page has the words of "${ask.slice(0, 120)}". Its beginning, of ${size}:)\n\n${slicePageText(text, { max: Math.min(SHORT, max) }).text}`;
  return `(Only the parts about "${ask.slice(0, 120)}", of ${size}. More: web_fetch with offset and limit for the lines around a part, or with no question for the whole page.)\n\n${parts}`;
}

export function createFindingTools({
  blockedAddress, browserInteract, browserView, clip, DATA, findGuide, findImages, getBrowserState, keepWebFile,
  localWs, renderedPageText, resolveIn, showFetched, live,
}) {
  // pages, sheet, offset and limit: for a PDF or an Office file at that address, like read_file. question: only the parts about it.
  // room: how many letters it may bring; quiet: it isn't shown in the Browser tab (another page is).
  async function readPage({ url, pages, sheet, offset, limit, question, room = 39_500, quiet = false }, ctx) {
    const shown = (...a) => (quiet ? {} : { meta: { browserState: showFetched(...a) } });
    const part = (text, used) => aboutQuestion(text, { question, offset, limit }, room - used) ?? slicePageText(text, { offset, limit, max: Math.max(Math.min(4000, room), room - used) }).text;
    const rawUrl = String(url || '').trim();
    if (!rawUrl) throw new Error('url is required');
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    if (!/^https?:$/.test(u.protocol)) throw new Error('Only http(s) URLs are allowed.');
    const r = await openAddress(u.href, { blocked: blockedAddress, request: { headers: { 'user-agent': SEARCH_UA } }, signal: ctx?.signal }); // Secure DNS when the lookup was blocked
    const got = await readAnswer(r, { pages, sheet, offset, limit, ...(question ? { max: 2e6 } : {}) });
    const raw = got.kind === 'text' ? got.text : '';
    // An MCP server's address is not a web page: its GET answer is an error (405, 401…) or an event stream. Probe
    // it, and tell the model to connect it instead of reading it. No browserState: the Browser tab stays as it was.
    if (([400, 401, 405, 406].includes(r.status) || r.stream)
      && (/\/(mcp|sse)\/?$/i.test(new URL(r.url).pathname) || /"jsonrpc"\s*:\s*"2\.0"/.test(raw))) {
      const probe = await probeMcpUrl(r.url).catch(() => null);
      if (probe && probe.kind !== 'none') return { text: mcpLinkNote(r.url, probe) };
    }
    const top = `HTTP ${r.status} ${r.url}`;
    const cutNote = r.cut ? `\n\n…(the page is bigger than ${Math.round(r.buf.length / 1e6)} MB; only this much was downloaded)` : '';
    if (got.kind === 'document') return { text: `${top}\n${got.name}${got.head ? ` (${got.head})` : ''}\n\n${aboutQuestion(got.text, { question, offset, limit }, room - 300) ?? (got.text.length > room ? slicePageText(got.text, { max: room - 300 }).text : got.text)}` };
    if (got.kind === 'other') return { text: `${top}\n${got.note}${await keepWebFile(got, r, ctx)}` };
    if (r.type.includes('html') || /^\s*<!doctype|^\s*<html/i.test(raw)) {
      const parsed = htmlToRichPage(raw, r.url);
      const { meta } = shown(ctx?.sessionId, r.url, r.status, parsed);
      // Only a robot check (lib/robotcheck.js): through the site's door for programs, when it has one; else the AI is told that it read nothing.
      const robot = isRobotCheck({ title: parsed.title, text: parsed.mainText || parsed.text, html: raw });
      if (robot || parsed.captchaBlocked || [403, 429, 503].includes(r.status)) {
        const get = async (address, signal) => { const a = await searchFetch(address, { headers: { accept: 'application/json', 'user-agent': SEARCH_UA }, timeout: 12000, signal }); return a.status === 200 ? JSON.parse(a.text) : null; };
        const door = await programDoor(r.url, { get, toText: (h) => htmlToMd(h, r.url), signal: ctx?.signal }).catch(() => null);
        if (door) { const head = `${top}\nTitle: ${door.title}\n\n(The website asks visitors for a robot check, so this comes through ${door.from}, which it keeps open for programs.)\n\n`; return { text: head + part(door.text, head.length), meta }; }
      }
      const blocked = { text: `${top}\nTitle: ${parsed.title}\n\n[${ROBOT_NOTE}]`, meta };
      if (parsed.captchaBlocked) return blocked;
      // A page that builds its text with JavaScript (almost nothing in the download), or one that refused a plain
      // download (403, 429, 503): read it in the built-in browser instead, where showFetched is loading it already.
      const before = wordsIn(parsed.mainText || parsed.text);
      const browserReady = !!global.electronBrowser?.available?.();
      if ((before < 60 || [403, 429, 503].includes(r.status)) && browserReady && !quiet) {
        const rendered = await renderedPageText(ctx?.sessionId, r.url, ctx?.signal).catch(() => null);
        if (rendered && rendered.words > before + 20) {
          const st = getBrowserState(ctx?.sessionId || 'default');
          const head = `${top}\nTitle: ${rendered.title || parsed.title}\n\n(Read in the built-in browser: ${before < 60 ? 'the page builds its text with JavaScript' : `the site refused a plain download (HTTP ${r.status})`}.)\n\n`;
          return { text: head + part(rendered.text, head.length), meta: { browserState: { ...browserView(st, 'electron'), chatId: ctx?.sessionId || 'default' } } };
        }
      }
      if (robot) return blocked;
      const jsNote = before < 60 && JS_PAGE_RE.test(raw)
        ? (browserReady
          ? '\n\n(This page has almost no text in its HTML and appears to require JavaScript, and the built-in browser did not render readable text from it.)'
          : '\n\n(This page has almost no text in its HTML and appears to require JavaScript to render its content, and no browser is available here to run it.)')
        : '';
      const topLinks = parsed.links.slice(0, 15).map((l) => `[${l.index}] ${l.text} -> ${l.href}`).join('\n');
      const day = pageDate(raw); const head = `${top}\nTitle: ${parsed.title}\n${day ? `Date: ${day} (published or last changed)\n` : ''}\n`;
      const linksBlock = (!offset || Number(offset) <= 1) && !limit && !question && !quiet && topLinks ? `\n\n=== TOP LINKS ===\n${topLinks}` : '';
      return { text: `${head}${part(parsed.text, head.length + linksBlock.length + jsNote.length)}${jsNote}${linksBlock}${cutNote}`, meta };
    }
    const head = `${top}\n\n`;
    return { text: `${head}${part(raw, head.length)}${cutNote}`, ...shown(ctx?.sessionId, r.url, r.status, null, raw) };
  }
  return {
    // An outline of a project the AI has not seen (lib/repomap.js): the most-used files and what each defines.
    async repo_map({ path: p = '.', focus = '', budget } = {}, ws) {
      if (!ws || !localWs(ws)) throw new Error('repo_map works on a folder on this PC. On a remote folder, use list_dir (depth 3) and search_files instead.');
      const root = resolveIn(ws, p);
      if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`${p} is not a folder.`);
      const r = await repoMap(root, { focus: String(focus || ''), budget: Math.max(1500, Math.min(Number(budget) || 6000, 20000)) });
      return r.text;
    },
    // Code intelligence (lib/lsp.js): a language server answers about the project's code.
    async lsp(args, ws) {
      if (!ws) throw new Error('lsp needs a working folder.');
      return lspTool(DATA, resolveIn(ws, '.'), args || {}, { settingsLsp: live.settings.lspServers });
    },

    // A guide (SKILL.md playbook or saved prompt) by name or by what the task is about. use_skill is the older name.
    async find_guide({ query, name }, ws, ctx) {
      return findGuide(query ?? name ?? '', ws, ctx);
    },

    // Files by their name (lib/findfiles.js), and what is inside them (lib/searchfiles.js: ripgrep when this PC has it).
    async find_files(args, ws) {
      return clip(await findHere(resolveIn(ws, args?.path), args));
    },
    async search_files(args, ws) {
      const { pattern, path: p, glob, mode, lang } = args || {};
      if (!pattern) throw new Error('pattern is required');
      // Structural search (lib/repomap.js): ast-grep when it is on this PC, else the pattern as text (and the result says so).
      if (String(mode || '').toLowerCase() === 'ast') {
        const target = resolveIn(ws, p);
        const isFile = (await fsp.stat(target)).isFile();
        const hits = await astGrep(isFile ? path.dirname(target) : target, pattern, { lang, glob: isFile ? path.basename(target) : glob }).catch(() => null);
        if (hits?.error) throw new Error(`ast-grep could not use that pattern (${hits.error}). A pattern is code with $NAME for one node and $$$ for any number of them, like console.log($$$) or function $F($$$) { $$$ }; give lang when it is not clear from the files.`);
        if (hits) return hits.length ? clip(hits.map((h) => `${h.rel}:${h.line}: ${h.text}`).join('\n') + (hits.length >= 200 ? '\n…(stopped at 200 matches: narrow it with path or glob)' : '')) : `No structural matches for ${pattern} in ${target}`;
        const asText = await live.tools.search_files({ pattern: astPatternToRegex(pattern).source, path: p, glob }, ws);
        return `(ast-grep (sg) is not on this PC, so the pattern was matched as text, line by line: matches across lines are missed, and some in comments or strings may be listed. The user can install ast-grep for exact structural search.)\n${typeof asText === 'string' ? asText : asText?.text || ''}`;
      }
      return clip(await searchHere(resolveIn(ws, p), args, { rg: rgPath() }));
    },

    // Real pictures that fit a description, for the answer (lib/webimages.js). The page shows them by their names.
    async find_images(args = {}, _ws, ctx) {
      const r = await findImages(args, ctx);
      return { text: formatFoundImages(r), meta: { webImages: { query: r.query, count: r.count, images: r.images } } };
    },

    // One page, or several at once (urls), which then share the room of one answer. Only the first shows in the Browser tab.
    async web_fetch(args = {}, _ws, ctx) {
      const all = allUrls(args); const list = all.slice(0, MOST_PAGES); if (list.length < 2) return readPage({ ...args, url: list[0] || args.url }, ctx);
      const room = Math.floor(39_000 / list.length); const got = await Promise.all(list.map((url, i) => readPage({ ...args, url, room, quiet: i > 0 }, ctx).catch((e) => { if (e?.name === 'AbortError') throw e; return { text: `${url}\nNot read: ${e.message}`, failed: true }; })));
      if (got.every((g) => g.failed)) throw new Error(got.map((g) => g.text).join('\n'));
      return { text: `${got.map((g, i) => `=== Page ${i + 1} of ${list.length} ===\n${g.text}`).join('\n\n')}${all.length > list.length ? `\n\n(Only ${list.length} at once: not read ${all.slice(list.length).join(', ')})` : ''}`, ...(got.find((g) => g.meta) ? { meta: got.find((g) => g.meta).meta } : {}) };
    },
    async web_interact(args, _ws, ctx) {
      const res = await browserInteract(args || {}, ctx?.sessionId || 'default', ctx);
      return { text: res.text, meta: { browserState: res.state } };
    },
  };
}
