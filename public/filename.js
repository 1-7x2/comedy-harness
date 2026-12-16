// A file name from a title, in any language: "売上レポート", "Идеи", "Idées" keep their letters. Only what Windows, macOS
// or Linux can't have in a name is taken out, and a name Windows keeps for itself (CON, NUL) gets an underscore.
export function fileTitle(title, fallback = 'file', max = 80) {
  const t = String(title ?? '').normalize('NFC').replace(/[\\/:*?"<>|]+/g, ' ').replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]+/g, '').replace(/\s+/g, ' ').trim();
  const cut = [...t].slice(0, max).join('').replace(/^[. ]+|[. ]+$/g, ''); // (by letter, so an emoji is never cut in two)
  if (!cut) return fallback;
  return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(cut) ? `_${cut}` : cut;
}
