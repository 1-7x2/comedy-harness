// The message box's quotes and queue, shared by the page (public/app.js) and the CLI (cli.js). No browser or Node APIs.
//
// Quotes ("Ask About This"): text selected in the chat, or a whole message (Quote under it), goes with the next
// message: shown above it like a reply (↪ the quoted words), and read by the AI right before the user's words, so
// "why this?" is about that exact part. { text, msg: the message it came from, role: 'assistant' | 'user', whole }.

export const MAX_QUOTES = 4;
export const QUOTE_MAX = 2000; // characters of one selected quote

// What was selected, as it is kept: whitespace tidied, at most QUOTE_MAX characters ('' when nothing is left).
export function cleanQuote(text, max = QUOTE_MAX) {
  const t = String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

// One line for the chip and for the ↪ line above a sent message.
export function quoteLabel(q, max = 140) {
  const t = String(q?.text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

// The note the AI reads before the user's words. A whole message is pointed at by how it starts (the model has the
// whole message in the chat already); a selected part is given word for word.
export function quotesNote(quotes = []) {
  const list = (Array.isArray(quotes) ? quotes : []).filter((q) => String(q?.text || '').trim());
  if (!list.length) return '';
  const whose = (q) => (q.role === 'user' ? 'their own earlier message' : 'your earlier answer');
  const block = (t) => String(t).split('\n').map((l) => `> ${l}`).join('\n');
  const parts = list.map((q) => {
    if (q.whole) {
      const start = quoteLabel(q, 240);
      return `The user is replying to ${whose(q)} that starts: "${start}"`;
    }
    return `The user quoted this part of ${whose(q)}:\n${block(cleanQuote(q.text))}`;
  });
  const about = list.length === 1 ? 'Their message below is about this part.' : 'Their message below is about these parts.';
  return `[${parts.join('\n\n')}\n${about}]`;
}

// ------------------------------------------------------------------ the queue
// Messages typed while the AI works wait in a list above the box. Each row: its text on one line, Send (now: the AI
// reads it at its next step while it works; otherwise it is sent), Edit (back into the box) and Remove.
// sent: the ones already on their way to the running job (read after the step it is on): their first button lets them
// wait until the reply is done instead.
export function queueRowsHtml(list = [], { running = false, sent = false, esc = (x) => String(x), ic = () => '', T = (x) => x } = {}) {
  if (!list.length) return '';
  if (sent) {
    return list.map((text, i) => `<div class="q-row sent" data-q="${i}" data-q-sent>`
      + `<span class="q-ico">${ic('up')}</span>`
      + `<span class="q-text notranslate" title="${esc(text)}" data-keep="title">${esc(String(text).replace(/\s+/g, ' ').trim())}</span>`
      + `<button class="icon-btn" data-q-act="wait" title="${esc(T('Wait until the reply is done'))}">${ic('clock')}</button>`
      + `<button class="icon-btn" data-q-act="edit" title="${esc(T('Edit'))}">${ic('pencil')}</button>`
      + `<button class="icon-btn" data-q-act="drop" title="${esc(T('Remove'))}">${ic('x')}</button>`
      + '</div>').join('');
  }
  const sendTip = running ? T('Send now: the AI reads it at its next step') : T('Send');
  return list.map((text, i) => `<div class="q-row" data-q="${i}">`
    + `<span class="q-ico">${ic('clock')}</span>`
    + `<span class="q-text notranslate" title="${esc(text)}" data-keep="title">${esc(String(text).replace(/\s+/g, ' ').trim())}</span>`
    + `<button class="icon-btn" data-q-act="send" title="${esc(sendTip)}">${ic(running ? 'compass' : 'up')}</button>`
    + `<button class="icon-btn" data-q-act="edit" title="${esc(T('Edit'))}">${ic('pencil')}</button>`
    + `<button class="icon-btn" data-q-act="drop" title="${esc(T('Remove'))}">${ic('x')}</button>`
    + '</div>').join('');
}
