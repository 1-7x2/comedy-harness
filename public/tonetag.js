// The "joking" tone tags /j and /hj, wherever they stand in a message: at the start, in the middle of a sentence, at
// the end, in brackets, and written straight after a word, a mark, an emoji or Japanese/Chinese text ("lawyer/j",
// "lawyer!/j", "😂/j", "です/j"). Not in code, in a command line, in a path or an address, or in sums ("src/j", "C:/j",
// "i/j"). The page's marks, the notes the AI gets and the joke plugin (public/plugins/index.js) all ask here.

// A command line: on Windows its /j is a switch (robocopy a b /j), on macOS and Linux (and in Git Bash) a folder at the
// top of the disk (cd /j). Names that are also plain words ("where is my cat /j", "type me a joke /j", "find me one /j")
// count only with another switch (/s, -r), a path or a * in the line.
const COMMAND = /^\s*(?:[>$#]\s*)?(?:cmd|rd|rmdir|xcopy|robocopy|taskkill|tasklist|sfc|chkdsk|ipconfig|netsh|findstr|attrib|icacls|schtasks|wmic|bcdedit|dism|diskpart|msiexec|powershell|pwsh|setx|takeown|runas|gpupdate|certutil|cscript|wscript|cd|pushd|ls|ll|sudo|mkdir|rm|cp|mv|ln|chmod|chown|df|du|umount|rsync|grep|diskutil|hdiutil)(?:\.exe)?(?=\s|$)/i;
const MAYBE = /^\s*(?:[>$#]\s*)?(?:del|erase|dir|copy|move|shutdown|reg|format|start|choice|timeout|ping|tracert|net|sc|where|tree|type|ren|cipher|cat|find|open|mount|touch|head|tail|less|file|stat)(?=\s|$)/i;
const commandLine = (line) => COMMAND.test(line) || (MAYBE.test(line) && (/\s\/(?!h?j(?![\p{L}\p{N}]))[a-z?]{1,4}(?=\s|$)|\s--?[a-z][\w-]*(?=\s|=|$)|\s~?\/[\w.-]+\/|[*\\]|\s[a-z]:|\s\S+\.[a-z]{1,5}(?=\s|$)/iu.test(line)));
const TAG = /\/(h?j)(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}_\\-])/giu;
const AFTER = /^(?:$|[\s)\]}>,!?;:…”’"'*~。、！？」』）]|\.(?![\p{L}\p{N}])|\p{Extended_Pictographic}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]|\/(?:s|srs|nsrs|lh|gen|genq|g|pos|neg|nm|t|hyp|hj|j|p|r|li|ij|rh|q)(?![\p{L}\p{N}_/]))/iu;
const PICTURE = /(?:\p{Extended_Pictographic}[\u{FE0F}\u{1F3FB}-\u{1F3FF}]*)$/u;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}ー々]$/u;
const TAGS_ONLY = /^(?:\/(?:s|srs|nsrs|lh|gen|genq|g|pos|neg|nm|t|hyp|hj|j|p|r|li|ij|rh|q))+$/i;
// Folder names people write a one-letter path after.
const FOLDER = /^(?:src|lib|bin|usr|etc|tmp|var|home|opt|app|apps|dist|build|test|tests|docs|public|assets|node|root|www|mnt|dev|config|scripts?|folder|drive|disk|path)$/i;
const CODEY = /[=<>{}[\]$|\\]|https?:|\d\s*\//;
function before(line, at) {
  const head = line.slice(0, at);
  if (!head || /[\s(（[“”‘’"'*~_]$/.test(head)) return true;
  if (PICTURE.test(head) || CJK.test(head)) return true;
  const word = /[^\s]+$/.exec(head)[0]; // what it is written straight after, back to the last space
  if (TAGS_ONLY.test(word)) return true;
  if (/[\\/@#]/.test(word) || CODEY.test(line)) return false;
  if (/[.,!?;…)。、！？」』）]$/.test(word)) return /[\p{L}\p{N})]/u.test(word) && !/^\.+$/.test(word);
  return /^[\p{P}]*\p{L}[\p{L}’']{2,}$/u.test(word) && !FOLDER.test(word.replace(/^[\p{P}]+/u, ''));
}
// Every /j and /hj of a text, with its place: [{ start, end, tag }].
export function findJokeTags(text) {
  const t = String(text || ''); const out = [];
  if (!t.includes('/') || t.length > 20000) return out;
  let offset = 0; let fence = false;
  for (const line of t.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !commandLine(line)) {
      const plain = line.replace(/`[^`]*`/g, (x) => ' '.repeat(x.length));
      for (const m of plain.matchAll(TAG)) {
        const end = m.index + m[0].length;
        if (AFTER.test(plain.slice(end)) && before(plain, m.index)) out.push({ start: offset + m.index, end: offset + end, tag: m[1].toLowerCase() });
      }
    }
    offset += line.length + 1;
  }
  return out;
}
