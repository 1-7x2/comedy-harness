// A report that reports nothing (2027-01-01). Every AI ends a job with a short report (public/report.js), and a small model
// ends a plain question with one, too: "why are trees green?" was answered well, and then came
//   **Report:** · **Changed:** None · **Added:** None · **Fixed:** None · **Verified:** Checked search results (web_search) …
// That is the app's own instruction showing through. The lines that say "None" go, and what is left goes with them when nothing was
// done: it only says that the web was searched. A report with something in it keeps exactly that.
// cleanLeaks (public/leaks.js) runs it, so it counts for the window, the phone, the terminal and an IDE, also while the answer is
// being written (hold: a report waits until there is something in it). An answer to a question, in a turn that changed and ran
// nothing (plainReplies, kept by public/turnloop.js), has no report at all: "Added: a comparison table" is no job either. Without the
// title it is known by "Verified" or "Not done or not verified": what is new in a version has Added and Fixed, never those two.
// Pure: no browser or Node APIs.
export const plainReplies = new WeakSet();
const HEADS = { // (as the models write them in the app's ten languages)
  changed: 'changed|changes|edited|modified|diubah|perubahan|geändert|änderungen|cambiado|cambios|modificado|modifié|modifications|alterado|alterações|изменено|изменения|変更(?:点)?|변경(?:됨)?|已?更改|变更',
  added: 'added|ditambahkan|tambahan|hinzugefügt|añadido|agregado|ajouté|adicionado|добавлено|追加|추가(?:됨)?|新增|已?添加',
  fixed: 'fixed(?: along the way)?|diperbaiki|behoben|corregido|arreglado|corrigé|corrigido|исправлено|修正|수정(?:됨)?|已?修复',
  verified: 'verified|verification|checked|diverifikasi|diperiksa|überprüft|verifiziert|geprüft|verificado|comprobado|vérifié|проверено|確認(?:済み)?|검증(?:됨)?|확인(?:됨)?|已?验证',
  todo: 'not done(?: (?:or|and|/) ?not verified)?|not verified|belum selesai|belum dikerjakan|nicht erledigt|no hecho|pendiente|non fait|não feito|не сделано|未完了|未対応|미완료|未完成',
};
const HEAD = new RegExp(`^[ \\t]*(?:[-*+•][ \\t]+)?(?:#{1,4}[ \\t]+)?(?:\\*\\*|__)?(?:${Object.entries(HEADS).map(([k, v]) => `(?<${k}>${v})`).join('|')})(?:\\*\\*|__)?[ \\t]*[:：]?(?:\\*\\*|__)?[ \\t]*[:：]?[ \\t]*(.*)$`, 'i');
const NONE = /^(?:0(?: \w+){0,2}|none|n\/?a|nothing(?: \w+){0,4}|nil|no (?:changes?|files?|bugs?|issues?|additions?|fixes)(?: [\w ]{1,40})?|not applicable|[-–\u2014/]|tidak ada(?: [\w ]{1,30})?|nihil|keine?r?(?: [\p{L} ]{1,20})?|nichts|ning[uú]n[oa]?(?: [\p{L} ]{1,20})?|nada|aucune?(?: [\p{L} ]{1,20})?|rien|nenhuma?(?: [\p{L} ]{1,20})?|нет|ничего|(?:特に)?なし|ありません|없음|없습니다|无|没有)$/iu;
const TITLE = /^[ \t]*(?:#{1,4}[ \t]+)?(?:\*\*|__)?[ \t]*(?:final |short |my )?(?:report|laporan|bericht|informe|rapport|relatório|отчёт|отчет|レポート|報告|보고서?|报告)[ \t]*(?:\*\*|__)?[ \t]*[:：]?(?:\*\*|__)?[ \t]*$/i;
const RULE = /^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const bare = (s) => s.replace(/^[ \t]*(?:[-*+•][ \t]+)?/, '').replace(/\*\*|__|`/g, '').replace(/[.。!]+[ \t]*$/, '').replace(/^\((.*)\)$/, '$1').trim();
const SEARCHED = /search|source|web|online|internet|knowledge|fact|article|pencarian|suche|búsqueda|buscar|recherche|pesquisa|поиск|検索|검색|搜索/i; const RAN = /`[^`\n]{2,}`|\b(?:ran|run|tests?|build|compiled|opened)\b/i;

// Could the line that is being written still become a heading, a title or the line above them? ("**Cha", "---", "Repo")
const WORDS = [...new Set([...Object.values(HEADS).join('|').replace(/\(\?:[^()]*(?:\([^()]*\)[^()]*)*\)\??/g, '').replace(/已\?/g, '').split('|'), 'not done or not verified', 'fixed along the way', '已更改', '已添加', '已修复', '已验证', 'report', 'final report', 'laporan', 'bericht', 'informe', 'rapport', 'relatório', 'отчёт', 'レポート', '報告', '보고서', '报告'])].filter(Boolean);
const starting = (line) => { if (/^[-*_#+•\s]*$/.test(line)) return /\S/.test(line); const s = line.replace(/^[ \t]*(?:[-*+•][ \t]+)?(?:#{1,4}[ \t]*)?(?:\*{1,2}|_{1,2})?[ \t]*/, '').replace(/[*_:： \t]+$/, '').toLowerCase(); return WORDS.some((w) => w.startsWith(s)); };
const keyOf = (h) => h && Object.keys(HEADS).find((k) => h.groups[k] !== undefined);

// The report at the end of these lines: where it starts (with its title and the line above it) and its headings.
function reportAt(lines) {
  const heads = []; let under = []; let from = lines.length;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]; const h = HEAD.exec(l); const key = keyOf(h);
    if (key) { const said = [h.at(-1), ...under].map(bare).filter(Boolean); heads.unshift({ key, at: i, to: i + 1 + under.length, said, none: said.length > 0 && said.every((s) => NONE.test(s)) }); under = []; from = i; continue; }
    if (!l.trim() || /^[ \t]*[-*+•][ \t]|^[ \t]{2,}\S/.test(l)) { under.unshift(l); continue; } // (an empty line, a point under a heading)
    break;
  }
  if (!heads.length) { from = lines.length; }
  const back = () => { while (from > 0 && !lines[from - 1].trim()) from--; }; const end = from; back(); let titled = false;
  if (from > 0 && TITLE.test(lines[from - 1])) { from--; titled = true; back(); }
  if (from > 0 && RULE.test(lines[from - 1])) { from--; back(); } else if (!titled && !heads.length) from = end;
  return { from, heads, titled };
}
const ours = (heads, titled) => heads.length > 0 && (titled || (heads.length > 1 && heads.some((x) => x.key === 'todo' || x.key === 'verified')));
const fenced = (lines) => lines.reduce((open, l) => (/^[ \t]*(?:`{3,}|~{3,})/.test(l) ? !open : open), false);
const onlySearched = (x) => { const s = x.said.join(' '); return x.key === 'verified' && SEARCHED.test(s) && !RAN.test(s); };
const without = (lines, heads) => { const gone = new Set(heads.flatMap((x) => Array.from({ length: x.to - x.at }, (_, i) => x.at + i))); return lines.filter((_, i) => !gone.has(i)).join('\n'); };

// Words as they come: is the end of this (maybe) part of a report, so that it has to be looked at as a whole?
export const maybeReport = (all, plain = false) => { const end = String(all).slice(-2000); return dropEmptyReport(end, { hold: true, plain }) !== end; };
// A heading at the very end with nothing under it ("**Summary:**", gemma4:e4b): it stopped there, so there is nothing to read.
const HANGING = /\n\s*\n[ \t]*(?:#{1,6}[ \t]+[^\n]{1,80}|(?:\*\*|__)[^*_\n]{1,60}(?:[:：](?:\*\*|__)|(?:\*\*|__)[ \t]*[:：]))\s*$/;
// The sentence about a kept copy (public/report.js) stands below the report: what is above it is whole, and looked at by itself.
const COPY_BELOW = /\n[ \t*_>]*A copy of the old files? (?:is|are|was) [^\n]*(?:\n[ \t*_>]*(?:A copy of the old files? (?:is|are|was) [^\n]*)?)*$/i;
// "***", and then "*Bug Notice: No bugs were found in the code or instructions.*", under an answer about the app's guide (gemma4:e4b). One that names a
// bug stays; while it is being written, it waits.
const BUG_LINE = /\n[ \t]*(?:(?:-{3,}|\*{3,}|_{3,})[ \t]*\n\s*)?[ \t>*_-]*(?:bug (?:notice|note|sweep)|bugs noticed)\b[^\n]*$/i; const NO_BUG = /[:：][*_ \t]*(?:none|nothing|no (?:bugs?|issues?|problems?)\b[^.\n]{0,70})[.*_ \t]*$/i;
export function dropEmptyReport(text, { hold = false, plain = false } = {}) {
  const bug = BUG_LINE.exec(String(text ?? '').trimEnd()); if (bug && (hold || NO_BUG.test(bug[0])) && !fenced(String(text).slice(0, bug.index).split('\n'))) return dropEmptyReport(String(text).slice(0, bug.index).trimEnd(), { hold, plain });
  const whole = String(text ?? ''); const at = whole.search(COPY_BELOW); if (at > 0) { const top = whole.slice(0, at); const kept = dropEmptyReport(top, { plain }); return kept === top ? whole : `${kept.trimEnd()}\n\n${whole.slice(at).trimStart()}`; }
  if (hold) { const cut = whole.lastIndexOf('\n'); const begun = whole.slice(cut + 1).replace(/^[ \t*_>]+/, ''); if (cut > 0 && begun && ['A copy of the old file is ', 'A copy of the old files are '].some((x) => x.startsWith(begun))) { const top = whole.slice(0, cut + 1); const kept = dropEmptyReport(top, { hold, plain }); if (kept !== top) return kept; } } // (its first words)
  const src = hold ? String(text ?? '') : String(text ?? '').replace(HANGING, (all, at, whole) => (fenced(whole.slice(0, at).split('\n')) ? all : '')); if (!hold && !/\n/.test(src)) return src;
  const lines = src.split('\n'); if (fenced(lines)) return src;
  if (!hold) {
    const { from, heads, titled } = reportAt(lines); if (plain && ours(heads, titled)) return lines.slice(0, from).join('\n').trimEnd();
    const empty = heads.filter((x) => x.none || (!x.said.length && ours(heads, titled))); if (heads.length < 2 || !empty.length) return src;
    const real = heads.filter((x) => !x.none && x.said.length && !onlySearched(x)); return (real.length ? without(lines, empty) : lines.slice(0, from).join('\n')).trimEnd();
  }
  // Being written: a line that may become part of a report waits until it is whole, and a report until something is in it.
  const last = lines.pop(); const waits = starting(last) || RULE.test(last) || keyOf(HEAD.exec(last)); const { from, heads, titled } = reportAt(lines); const after = !waits && last.trim() && !/^[ \t]*[-*+•][ \t]|^[ \t]{2,}\S/.test(last); // (after: the text goes on below it, so it was no report)
  if (after || (!heads.length && from === lines.length)) return waits ? lines.join('\n').trimEnd() : src;
  const real = plain && (titled || ours(heads, titled) || heads.every((x) => x.said.length < 4)) ? [] : heads.filter((x) => !x.none && x.said.length && !onlySearched(x)); if (!real.length) return lines.slice(0, from).join('\n').trimEnd();
  const open = heads.filter((x) => x.none || !x.said.length || onlySearched(x)); if (!open.length && !waits) return src; return without(lines, open).trimEnd();
}
