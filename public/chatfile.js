// The last line of a chat saved as Markdown, so Import can read it back exactly: which word stands for you, which of the
// headings are the names of the models that answered, and which quotes are the app's own notes (a heading or a quote
// inside an answer looks the same). It is a comment: nobody sees it where the file is shown. Written by the app's own
// Markdown (public/app.js) and by the export's (lib/exporthtml.js), read by lib/chatimport.js.
export function markdownMark({ you = 'You', messages = [], at = '', text = String } = {}) {
  const shown = messages.filter((m) => !m.hidden); const each = (list) => [...new Set(list)];
  const models = each(shown.filter((m) => m.role === 'assistant').map((m) => text(m.model?.name || 'Assistant')));
  const notes = each(shown.filter((m) => m.role === 'event' && m.content && m.kind !== 'chess').map((m) => text(m.content).split('\n')[0]));
  return `<!-- comedy-harness ${JSON.stringify({ you, models, ...(notes.length ? { notes } : {}), ...(at ? { at } : {}) }).replace(/--/g, '\\u002d\\u002d')} -->`;
}
export function readMarkdownMark(text) {
  const last = [...String(text || '').matchAll(/^<!-- comedy-harness (\{.*\}) -->$/gm)].at(-1);
  try { const o = JSON.parse(last[1]); return typeof o.you === 'string' && Array.isArray(o.models) ? { ...o, models: o.models.map(String) } : null; } catch { return null; }
}
