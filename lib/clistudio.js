// Direct studio slash commands for the terminal CLI (Step 30.2): /roll /flip /calc /palette /ocr /ppt /doc /sheet.
// The same instant harness answers the app gives (public/app.js studioSlash + autoStudioQuick / autoStudioOffice):
// dice, coins, exact math, palettes and image text run the built-in tools with no model pass; an Office file gets
// one model pass that writes the content JSON (public/studio.js specPrompt), then the harness builds the file.
// The caller (cli.js) supplies callTool / callModel so this module stays testable without a server or a model.
import { DICE_TYPES, CANCEL, diceAnswer, OFFICE_ASK, officeTopic, docLanguage, langName, specPrompt, extractJson, studioReply } from '../public/studio.js';
import { LAYOUT_GUIDE } from './office/pptx.js';
import { DOC_GUIDE } from './office/docx.js';
import { SHEET_GUIDE } from './office/xlsx.js';

export const STUDIO_GUIDES = { layouts: LAYOUT_GUIDE, doc: DOC_GUIDE, sheet: SHEET_GUIDE };
const OFFICE_TOOL = { pptx: ['create_presentation', 'deck'], docx: ['create_document', 'document'], xlsx: ['create_spreadsheet', 'workbook'] };
export const OFFICE_KINDS = ['pptx', 'docx', 'xlsx'];
const CMD_KIND = {
  roll: 'dice', dice: 'dice', flip: 'coin', coin: 'coin',
  calc: 'calc', calculate: 'calc', math: 'calc',
  palette: 'palette', colors: 'palette', colours: 'palette', ocr: 'ocr', readtext: 'ocr',
  ppt: 'pptx', pptx: 'pptx', slides: 'pptx', presentation: 'pptx',
  doc: 'docx', docx: 'docx', word: 'docx',
  sheet: 'xlsx', xlsx: 'xlsx', excel: 'xlsx',
};

// Is this line a studio slash command? { kind, arg, cmd } or null.
export function studioSlashParse(line) {
  const m = /^\/([\w-]+)(?:\s+([\s\S]*))?$/.exec(String(line || '').trim());
  if (!m) return null;
  const kind = CMD_KIND[m[1].toLowerCase()];
  return kind ? { kind, arg: (m[2] || '').trim(), cmd: m[1].toLowerCase() } : null;
}

// The app's reply texts mention its cards ("click a color above", "use Open above"); the terminal has neither.
const forTerminal = (s) => String(s || '')
  .replace(/ Click a color above to copy its code, or copy the whole palette as CSS, JSON or a GIMP palette\./, '')
  .replace(/; use \*\*Open\*\* above to look at it/, '');
const toolReply = (r) => forTerminal(studioReply(r?.meta?.studio) || r?.text || '');

async function roll(expr, ctx) {
  return toolReply(await ctx.callTool('roll_dice', { dice: expr }));
}
async function office(kind, request, ctx) {
  const lang = docLanguage(request, ctx.lang || 'en');
  const [tool, key] = OFFICE_TOOL[kind];
  let spec = null;
  for (let attempt = 0; attempt < 2 && !spec; attempt++) {
    const reply = await ctx.callModel([
      { role: 'system', content: specPrompt(kind, STUDIO_GUIDES, null, lang) },
      { role: 'user', content: `${request}\n\nWrite it in ${langName(lang)}.${attempt ? '\n\n(Your last reply was not valid JSON. Reply with the JSON object only.)' : ''}` },
    ]);
    spec = extractJson(reply);
  }
  if (!spec) throw new Error('The model did not return usable content. Try again, or pick a larger model for long files.');
  spec.language = lang;
  return toolReply(await ctx.callTool(tool, { [key]: spec }));
}

// The same command as a sentence, for a model to answer (Extra Response Mode, public/extraresponse.js). '' when something is
// missing, and for Office files, which a model writes anyway.
export function studioSentence({ kind, arg }) {
  if (kind === 'dice') { const a = arg.replace(/^(?:a |an |the )?(?:dice|die)\b\s*/i, ''); return a ? `Roll ${/^\d+$/.test(a) ? `d${a}` : a}` : ''; }
  if (kind === 'coin') { const n = Number(arg.match(/\d+/)?.[0] || 1); return n > 1 ? `Flip ${n} coins` : 'Flip a coin'; }
  if (!arg) return '';
  return { calc: `Calculate ${arg}`, palette: `Detect every color palette in the image ${arg}`, ocr: `Read the text in the image ${arg}` }[kind] || '';
}

// Run a parsed studio command. ctx: { workspace, model, lang, callTool(name, args), callModel(messages) }.
// Returns { reply, pending } — pending is the question the harness asked back (a die type, a file topic), answered
// by the next plain line through studioPendingAnswer.
export async function runStudioSlash({ kind, arg }, ctx) {
  if (kind === 'dice') {
    const a = arg.replace(/^(?:a |an |the )?(?:dice|die)\b\s*/i, '');
    if (!a) return { reply: `Which die should I roll? Pick one (${DICE_TYPES.join(', ')}), or type your own like \`2d6+3\`.`, pending: { kind: 'dice', count: 1 } };
    return { reply: await roll(/^\d+$/.test(a) ? `d${a}` : a, ctx), pending: null };
  }
  if (kind === 'coin') {
    const n = arg.match(/\d+/)?.[0];
    return { reply: toolReply(await ctx.callTool('flip_coin', { count: n && Number(n) > 1 ? Number(n) : 1 })), pending: null };
  }
  if (kind === 'calc') {
    if (!arg) return { reply: 'Add what to calculate, like /calc 15% of 240', pending: null };
    return { reply: toolReply(await ctx.callTool('calculate', { expression: arg })), pending: null };
  }
  if (kind === 'palette' || kind === 'ocr') {
    if (!arg && Array.isArray(ctx.images) && ctx.images.length) {
      return { reply: toolReply(await ctx.callTool(kind === 'ocr' ? 'read_image_text' : 'detect_palette', { images: ctx.images })), pending: null };
    }
    if (!arg) return { reply: `Give the image file path, like /${kind === 'ocr' ? 'ocr' : 'palette'} shot.png`, pending: null };
    return { reply: toolReply(await ctx.callTool(kind === 'ocr' ? 'read_image_text' : 'detect_palette', { image: arg })), pending: null };
  }
  // Office files: nothing to go on -> ask, don't invent a topic (as the app does).
  if (officeTopic(arg).length < 3) return { reply: OFFICE_ASK[kind], pending: { kind, request: arg } };
  return { reply: await office(kind, arg, ctx), pending: null };
}

// The next plain line after the harness asked something back. Returns { reply, pending }, or null when the line
// is not an answer (the caller sends it to the model as usual).
export async function studioPendingAnswer(text, pending, ctx) {
  const t = String(text || '').trim();
  if (!pending || !t) return null;
  if (CANCEL.test(t)) return { reply: 'Okay.', pending: null };
  if (pending.kind === 'dice') {
    const expr = diceAnswer(t, pending.count || 1);
    if (!expr) return null;
    return { reply: await roll(expr, ctx), pending: null };
  }
  if (OFFICE_KINDS.includes(pending.kind)) {
    if (officeTopic(t).length < 3) return { reply: OFFICE_ASK[pending.kind], pending };
    return { reply: await office(pending.kind, `${pending.request ? `${pending.request}\n` : ''}${t}`, ctx), pending: null };
  }
  return null;
}
