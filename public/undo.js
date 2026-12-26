// When the user's own words ask for the work to be undone (undo_changes), in every language the app speaks, and the
// short prompt rule for the tool. Pure: no imports, so the page, the CLI, the server and the checks share it.
//
// A trap ("add an undo button", "implement undo/redo", "explain git revert", "don't revert") is not a request to
// undo: the verb is a noun there, the words ask for an explanation, or the user said not to.

// "Don't revert", "jangan batalkan", "nicht rückgängig", "não desfaça", "не отменяй": the negative word comes before the verb.
const NEG = /(?:\b(?:don'?t|do not|doesn'?t|never|no need to|without|avoid)\b[^.!?\n]{0,40}\b(?:undo|revert|roll ?back|rewind|restore)\b|\b(?:jangan|nicht|kein\w*|não|nao)\b[^.!?\n]{0,40}\b(?:batalkan|urungkan|kembalikan|deshaz|deshacer|revertir|desfaça|desfazer|reverter|annule|annuler|revenir|rückgängig|zurücknehmen|wiederherstellen|undo|revert|rollback)\b|(?:^|[^а-я])(?:не|ни)(?![а-я])[^.!?\n]{0,40}(?:отмен|откат|верн|восстанов)|(?:しないで|하지\s*마|하지마|不要|别|甭))/i;
// "Explain git revert", "how do I undo", "jelaskan", "explica", "explique", "erkläre", "объясни", "説明", "설명",
// "解释": the user wants to know how, not to have it done.
const EXPLAIN = /\b(?:explain|how (?:do|can|would|should|to)|what (?:does|is|are)|tell me about|describe|teach me|documentation|tutorial)\b[^.!?\n]{0,60}\b(?:undo|revert|roll ?back|rewind|restore)\b|(?:jelaskan|explica|explique|erkläre|erklaere|объясни|объясните)[^.!?\n]{0,60}(?:undo|revert|deshacer|desfazer|annuler|rückgängig|отмен|откат|верн)|(?:説明|说明|說明|解释|解釋|설명)/i;

const ASK = [
  // English: the verb first, as an order ("undo", "undo that", "revert the changes", "roll back").
  /^(?:(?:ok|okay|now|so|then|and|please|pls|just|hey|hi|alright|can you|could you|would you|will you|can i|could i|i want to|i'?d like to|i would like to|i need to|we should|we need to|let'?s|help me)[\s,!.]*)*(?:undo|revert|roll ?back|rewind)\b(?!\s*(?:button|feature|option|shortcut|command|menu|support|functionality|tool)\b)/i,
  /\b(?:undo|revert|roll ?back)\s+(?:that|this|it|those|these|them|the|your|all|everything|what|my|changes?|edits?|work|commits?|files?|version|state)\b/i,
  /^(?:(?:ok|okay|now|so|then|and|please|pls|just|hey|hi|alright)[\s,!.]*)*rewind\s*$/i,
  /\brew(?:ind)?\s+(?:that|this|it|those|the\s+(?:changes?|edits?|work|code|files?))\b/i,
  // "put it back (the way it was)", "take that back", "go back to how it was", "restore the old version".
  /\bput\s+(?:it|that|this|them|things|the\s+(?:files?|code|changes?|project))\s+back\b/i,
  /\btake\s+(?:that|it|this|them)\s+back\b/i,
  /\b(?:go|come)\s+back\s+to\s+(?:how|the\s+way|what)\b/i,
  /\bgo\s+back\s+to\s+(?:the\s+)?(?:old|previous|original|earlier)\b/i,
  /\brestore\s+(?:the\s+)?(?:old|previous|original|earlier|last)\b/i,
  /\brestore\s+(?:it|that|this|them|the\s+(?:files?|code|changes?|project))\b/i,

  // Indonesian.
  /^(?:(?:tolong|mohon|silakan|coba|sekarang|oke|ok|jadi|dan|saya (?:mau|ingin)|aku (?:mau|ingin))[\s,]*)*(?:batalkan|urungkan|kembalikan|rollback)\b(?!\s*(?:tombol|fitur|opsi|pintasan|perintah|menu)\b)/i,
  /\b(?:batalkan|urungkan|kembalikan)\s+(?:itu|ini|perubahan(?:nya)?|semua|yang|ke\s+(?:versi|keadaan)\s+(?:sebelumnya|semula|awal))\b/i,
  /\bkembalikan\s+seperti\s+semula\b/i,

  // Spanish.
  /^(?:(?:por favor|puedes|podrías|podrias|me puedes|quiero|necesito|quisiera|oye|ahora|entonces|vale|ok)[\s,]*)*(?:deshaz|deshacer|reviértelo|revíertelo|revertir|revertí|reverti|vuelve atrás|volver atrás|restaura|restaurar|devuélvel[oa]|devuelvel[oa])\b/i,
  /\b(?:deshaz|deshacer|revierte|revertir|restaura|restaurar)\s+(?:eso|esto|lo|la|los|las|el|todos?|todo|mis|tus|cambios?|versión|version|archivos?)\b/i,
  /\b(?:vuelve|volver|regresa)\s+(?:a|al)\s+(?:como|lo que|cómo)\b/i,
  /\b(?:vuelve|volver)\s+atrás\b/i,
  /\brestaura\s+(?:la\s+)?(?:versión\s+|version\s+)?(?:anterior|original|de antes)\b/i,

  // Portuguese.
  /^(?:(?:por favor|pode|poderia|você pode|voce pode|quero|preciso|gostaria|agora|então|entao|ok|vale)[\s,]*)*(?:desfaça|desfaca|desfazer|desfaz|reverta|reverter|volte atrás|volte atras|voltar atrás|voltar atras|restaura|restaurar|devolve|coloque de volta)\b/i,
  /\b(?:desfaça|desfaca|desfazer|reverta|reverter|restaura|restaurar)\s+(?:isso|isto|o|a|os|as|tudo|todas?|minhas?|suas?|mudanças?|mudancas?|alterações?|alteracoes?|versão|versao|arquivos?)\b/i,
  /\b(?:volte|voltar)\s+(?:atrás|atras)\b/i,
  /\b(?:volte|voltar)\s+(?:a|ao)\s+(?:como|que)\b/i,
  /\brestaura\s+(?:a\s+)?(?:versão\s+|versao\s+)?(?:anterior|original|de antes)\b/i,

  // French.
  /^(?:(?:s'?il te plaît|s'?il vous plaît|stp|svp|peux-tu|pouvez-vous|tu peux|je veux|je voudrais|j'aimerais|maintenant|alors|ok|bon)[\s,]*)*(?:annule|annuler|reviens en arrière|reviens en arriere|revenir en arrière|revenir en arriere|rétablis|retablis|rétablir|retablir|remets|remettre|restaure|restaurer)\b/i,
  /\b(?:annule|annuler|rétablis|retablis|rétablir|retablir|restaure|restaurer)\s+(?:ça|ca|cela|le|la|les|l'|tout|tous|mes|tes|changements?|modifications?|version|fichiers?)\b/i,
  /\b(?:reviens|revenir|retourne|retourner)\s+(?:en\s+arrière|en\s+arriere|à\s+(?:l'|la\s+)?(?:état|etat|version)\s+(?:précédente?|precedente?|d'avant|originale?))\b/i,
  /\bremets\s+(?:-le|-la|-les|le|la|les|tout)\s+(?:comme|en\s+état|en\s+etat)\b/i,
  /\brestaure\s+(?:la\s+)?(?:version\s+)?(?:précédente?|precedente?|originale?|d'avant)\b/i,

  // German.
  /^(?:(?:bitte|kannst du|können sie|konnen sie|ich möchte|ich moechte|ich will|jetzt|dann|ok|also)[\s,]*)*(?:mach(?:e)?\s+(?:das|es|alles|die\s+\w+)?\s*rückgängig|mach(?:e)?\s+(?:das|es|alles|die\s+\w+)?\s*rueckgaengig|nimm\s+(?:das|es|alles)?\s*zurück|nimm\s+(?:das|es|alles)?\s*zurueck|rückgängig|rueckgaengig|wiederherstellen|stelle\s+(?:es|das|alles)?\s*wieder\s+her|zurücksetzen|zuruecksetzen)\b/i,
  /\b(?:mach|mache|nimm|nehme|setze|stelle)\b[^.!?\n]{0,60}\b(?:rückgängig|rueckgaengig|zurück|zurueck|wieder\s+her)\b/i,
  /\b(?:rückgängig|rueckgaengig|zurücknehmen|zuruecknehmen|wiederherstellen)\b[^.!?\n]{0,30}\b(?:machen|nehmen|herstellen)\b/i,
  /\b(?:die\s+)?(?:vorherige|alte|letzte|ursprüngliche|ursprungliche)\s+version\b[^.!?\n]{0,20}\b(?:wiederherstellen|zurück|zurueck)\b/i,

  // Russian. Cyrillic letters are not regex word characters, so \b cannot sit beside them: a lookahead ends the verb.
  /^(?:(?:пожалуйста|можешь|можете|хочу|нужно|теперь|тогда|ок|ладно)[\s,]*)*(?:отмени|отменить|откати|откатить|верни|вернуть|восстанови|восстановить)(?=\s|$|[,.!?])/i,
  /(?:отмени|отменить|откати|откатить|верни|вернуть|восстанови|восстановить)\s+(?:это|то|всё|все|изменения|правки|версию|файлы|как)(?=\s|$|[,.!?])/i,
  /(?:верни|вернуть)\s+(?:как\s+было|всё\s+как\s+было|все\s+как\s+было|назад)/i,
  /(?:откати(?:сь|ться)?|верни(?:сь)?)\s+(?:назад|к\s+(?:прошлой|предыдущей|старой)\s+версии)/i,
  /восстанови\s+(?:старую|предыдущую|прошлую|исходную)\s+версию/i,

  // Japanese.
  /(?:元に戻して|元に戻す|元へ戻して|取り消して|取り消す|アンドゥして|アンドゥする|巻き戻して|巻き戻す|ロールバックして|前のバージョンに戻して|変更を元に戻して)(?![^。\n]{0,8}(?:ボタン|機能|方法|やり方|説明|ショートカット))/,

  // Korean.
  /(?:되돌려|되돌리|되돌려줘|원래대로|이전\s*버전으로|롤백|실행\s*취소)(?![^.\n]{0,10}(?:버튼|기능|방법|설명|단축키))/,

  // Chinese.
  /(?:撤销|撤回|还原|恢复|回滚|退回|改回)(?![^。\n]{0,8}(?:按钮|按鈕|功能|方法|说明|說明|快捷键|快捷鍵))/,
];

// True when the user's own latest message asks for the work to be undone. Only the user's words are passed here.
export function undoAsked(text) {
  const t = String(text || '').replace(/\r\n/g, '\n');
  if (!t.trim()) return false;
  for (const part of t.split(/[.!?。！？\n;]+/)) {
    const clause = part.trim();
    if (!clause || NEG.test(clause) || EXPLAIN.test(clause)) continue;
    if (ASK.some((re) => re.test(clause))) return true;
  }
  return false;
}

// One line for the agent prompt (TOOL_GUIDE in public/toolload.js, cli.js's work rules): the tool is what undoes the work, not a
// retyped copy of the old text, and not Git's history rewriting.
export const UNDO_RULE = '- When the user says to undo or revert your work ("undo that", "put it back the way it was"), call undo_changes; do not retype the old text by hand, and never use git checkout, git reset or git stash to undo it.';
