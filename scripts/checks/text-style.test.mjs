// One set of rules for every text on screen (scripts/i18n/text-rules.md), in all ten languages: which words get a capital,
// where a full stop goes, one word for one thing, short times without a space.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { titleCase } from '../../public/textcase.js';
import { kindOf, isNote, guideProblems, problems, readKinds, readLine, wrongName, otherAddress, capitals, tabNames, ownSigns, otherWord, shouted, spacedTime, timeSpace, gluedSlot, gluedLatin, gluedSize, leftInBrackets, politeVerbs, familiar, readTexts } from '../i18n/style.mjs';
import { languages } from '../i18n/build.mjs';
import { addPack, usePack, tl, tr, shortTime, spanText } from '../../public/i18n.js';
import { NEW_CHAT, isUnnamed } from '../../public/chattitle.js';

test('every text in every language follows the rules', () => {
  const codes = languages(); assert.equal(codes.length, 9);
  assert.deepEqual(problems(codes).map((p) => `${p.lang}.txt #${p.n} "${p.text}": ${p.why}${p.want ? ` -> ${p.want}` : ''}`), [], 'node scripts/i18n/style.mjs lists them');
});

test('the guides name a button as it is written on it, in every language', () => {
  assert.deepEqual(guideProblems(languages()).map((p) => `${p.file}:${p.line} "${p.text}" -> "${p.want}"`), [], 'node scripts/i18n/style.mjs lists them');
});

test('a label: every word with a capital, small words and names as they are', () => {
  for (const [a, b] of [["Don’t ask", 'Don’t Ask'], ['Extensions & sidecars', 'Extensions & Sidecars'], ['built-in', 'Built-In'], ['Pin to the top', 'Pin to the Top'], ['Sign in to GitHub', 'Sign In to GitHub'], ['Turn on', 'Turn On'], ['Open in', 'Open In'],
    ['Project name (optional)', 'Project Name (optional)'], ['Live: on', 'Live: On'], ['Connect ntfy', 'Connect ntfy'], ['Keep details fresh from models.dev', 'Keep Details Fresh from models.dev'], ['{0} API key{1}', '{0} API Key{1}'], ['REA and MCP', 'REA and MCP']]) assert.equal(titleCase(a), b);
  for (const [lang, a, b] of [['id', 'Tambahkan ke obrolan', 'Tambahkan ke Obrolan'], ['id', 'Hubungkan vault-mu', 'Hubungkan Vault-mu'], ['fr', 'Ouvrir l’onglet dans le navigateur', 'Ouvrir l’Onglet dans le Navigateur'], ['fr', 'Annuler à partir D’Ici', 'Annuler à Partir d’Ici'], ['fr', 'L’IA et l’app', 'L’IA et l’App'], ['de', 'In Obsidian öffnen', 'In Obsidian Öffnen'], ['de', 'Leiste ein- oder ausblenden', 'Leiste Ein- oder Ausblenden'], ['de', 'Nur ein Modell', 'Nur ein Modell'], ['ru', 'Открыть в новом окне', 'Открыть в Новом Окне'], ['ja', '新しいチャット', '新しいチャット']]) assert.equal(titleCase(a, lang), b);
  for (const s of ['Extensions & Sidecars', 'Sign In to GitHub', 'Project Name (optional)']) assert.equal(titleCase(s), s, 'a label stays one');
});

test('what talks is told from what is a label', () => {
  const none = new Map();
  for (const s of ['Add Folder', 'Models & Keys', 'Don’t Ask']) assert.equal(kindOf(1, s, none), 'label', s);
  for (const s of ['No chats yet', 'What’s the plan, boss?', 'Couldn’t open the chat', 'Loading skills…', 'Every file read, search, edit and command waits']) assert.equal(kindOf(1, s, none), 'talk', s);
  for (const s of ['saved by you', '{0} models', '· {0} files']) assert.equal(kindOf(1, s, none), 'detail', s);
  assert.equal(isNote('No chats yet.'), true); assert.equal(isNote('Nothing is waiting for your OK.'), false, 'a full sentence keeps its full stop');
  assert.ok(readKinds().size > 100);
});

// 2026-12-23: "Search Tools by Name or by What They Do" stood in a search box, and no check saw it: it has more than six words, so it
// talks, and only labels were looked at for their capitals.
test('a sentence written like a name is found, and so is a button a sentence calls something else', () => {
  const at = (texts, code = 'en', set = {}) => { const all = new Map(texts.map((s, i) => [i + 1, s])); const kinds = new Map(); return capitals(all, code, (n) => kindOf(n, all.get(n), kinds), { typed: new Set(), theirs: new Set(), ...set }).map((p) => [p.text, p.want]); };
  const talk = ['What they do is up to you.', 'The name of a tool, and what tools it needs', 'Plan how long the model has to wait, by date or by name.'];
  assert.deepEqual(at([...talk, 'Search Tools by Name or by What They Do']), [['Search Tools by Name or by What They Do', 'Search tools by name or by what they do']]);
  assert.deepEqual(at([...talk, 'Search tools by name or by what they do']), [], 'written right');
  assert.deepEqual(at(['Local Models', 'Models & Keys', 'Settings', 'Keep the settings, keys and local models of this PC.', 'Open **Local Models** to get one, or add a key in Settings → Models & Keys.']), [], 'names of buttons keep their capitals');
  assert.deepEqual(at(['Check Again', 'Once it shows your account, click Check again below.']), [['Once it shows your account, click Check again below.', 'Check Again']], 'the button is called “Check Again”');
  assert.deepEqual(at(['Check Again', 'Once it shows your account, click Check again below.'], 'en', { theirs: new Set([2]) }), [], 'another program’s button, on a "theirs" line');
  assert.deepEqual(at(['Check Again', 'Did it work? Check again, or ask me to check again.']), [], 'a sentence that begins with the same words is no button');
  assert.deepEqual(at(['Agentes Ayudantes', 'Su agente no existe (Personalizaciones → Agentes ayudantes).'], 'es').map((p) => p[1]), ['Agentes Ayudantes']);
  assert.deepEqual(at(['Chat Löschen', 'Erneut Prüfen', 'Diesen Chat löschen?', 'Wenn es erneut fehlt, klicke unten auf Erneut prüfen.'], 'de').map((p) => p[1]), ['Erneut Prüfen'], 'a German noun has its capital anyway');
  assert.ok(readLine('theirs').size > 0, 'texts that name another program’s buttons are on a theirs line');
});

// 2026-12-23: "(Terms tab)" was "(Tab Terms)" in German and the like in eight more languages, where no tab is called that.
test('a text that names a tab calls it what stands on it, in every language', () => {
  const en = new Map([[1, 'Terms'], [2, 'Open a terminal in the working folder (Terms tab)'], [3, 'Browser'], [4, 'A picture in the Browser tab'], [5, 'Open it in a new tab. A Settings tab isn’t there.']]);
  const at = (...texts) => tabNames(en, new Map(texts)).map((p) => [p.n, p.want]);
  assert.deepEqual(at([1, 'Terminals'], [2, 'Ein Terminal im Arbeitsordner öffnen (Tab Terms)']), [[2, 'Terminals']]);
  assert.deepEqual(at([1, 'Terminals'], [2, 'Ein Terminal im Arbeitsordner öffnen (Tab „Terminals“)']), []);
  assert.deepEqual(at([3, 'ブラウザー'], [4, 'ブラウザタブの画像']), [[4, 'ブラウザー']]); assert.deepEqual(at([4, 'Gambar di tab Browser'], [5, 'Buka di tab baru.']), [], 'a name that is the same in both, and a tab that is no tab of the app');
});

test('a word the code keeps small is a label on a badge, in the app\'s language', () => {
  assert.equal(tl('built-in'), 'Built-In'); assert.equal(tl('needs approval'), 'Needs Approval'); assert.equal(tl('exit {0}', 1), 'Exit 1');
  try { addPack('id', { 'needs approval': 'perlu persetujuan' }); usePack('id'); assert.equal(tl('needs approval'), 'Perlu Persetujuan'); } finally { usePack('en'); }
  const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
  assert.deepEqual([...app.matchAll(/class="(?:t-status|cust-badge|badge)[^"]*">([a-z][^<$]*)</g)].map((m) => m[1]), [], 'use Tl(\'…\')');
  assert.match(fs.readFileSync(new URL('../../server.js', import.meta.url), 'utf8'), /name: 'rea', title: 'REA'/, 'REA is a name: never "rea" on its card');
});

test('short times have no space in any language', () => {
  try {
    for (const c of languages()) { addPack(c, { a: 'b' }); usePack(c); for (const u of ['minute', 'hour', 'day', 'week', 'month', 'year']) assert.doesNotMatch(shortTime(3, u), /\s|\.$/, `${c} ${u}`); assert.doesNotMatch(spanText(840) + spanText(1234), /\s/, c); }
    usePack('id'); assert.deepEqual([shortTime(1, 'week'), shortTime(5, 'minute'), spanText(185000)], ['1mgg', '5mnt', '3mnt 5dtk']);
  } finally { usePack('en'); }
});

test('a sentence after a dot is translated whole, not by a pattern that fits a part of it', () => {
  try {
    addPack('id', { '{0} of {1}': '{0} dari {1}', 'Warning: may contain traces of sarcasm.': 'Awas: mungkin mengandung sarkasme.', '{0} models': '{0} model' }); usePack('id');
    assert.equal(tr('· Warning: may contain traces of sarcasm.'), '· Awas: mungkin mengandung sarkasme.');
    assert.equal(tr('2 of 5'), '2 dari 5'); assert.equal(tr('Ollama · 8 models'), 'Ollama · 8 model');
  } finally { usePack('en'); }
});

test('a chat saved without a name, also by an older version, is still one', () => {
  for (const t of [NEW_CHAT, 'New Conversation', 'New chat']) assert.equal(isUnnamed(t), true, t);
  assert.equal(isUnnamed('My trees'), false);
});

test('a name is written as its owner writes it, except where it is typed', () => {
  for (const [s, want] of [['codegraph isn’t installed', 'CodeGraph'], ['Open Github', 'GitHub'], ['Saved by ComedyAgent', 'Comedy Agent'], ['rea is missing', 'REA'], ['On MacOS', 'macOS'], ['Der Server mcp läuft', 'MCP']]) assert.equal(wrongName(s), want, s);
  for (const s of ['CodeGraph and GitHub', 'npm install -g @colbymchenry/codegraph', 'The .codegraph folder', 'Open github.com/signup', 'Run `codegraph index`', 'obsidian.md/download in your browser', 'rtk-ai.rtk']) assert.equal(wrongName(s), '', s);
  assert.ok(readLine('typed').size > 0, 'texts that show what to type are on a typed line');
});

test('every language speaks to the reader one way', () => {
  for (const [lang, s] of [['fr', 'Tu peux fermer cet onglet'], ['fr', '{0} discussions t’attendent'], ['ru', 'твой браузер ещё не настроен'], ['zh-CN', '登录您的 GitHub 账号'], ['id', '{0} disimpan ke unduhan Anda'], ['ko', '이 브라우저에는 알림이 없어요.'], ['es', 'Usted puede cerrarla'], ['pt', 'Abre a tua conta'], ['de', 'Hier können Sie suchen']]) assert.notEqual(otherAddress(s, lang, 'talk'), '', `${lang} ${s}`);
  for (const [lang, s] of [['fr', 'Vous pouvez fermer cet onglet'], ['fr', 'Traduire un texte en gardant le ton'], ['fr', 'En-têtes nécessaires'], ['ru', 'ваш браузер ещё не настроен'], ['zh-CN', '登录你的 GitHub 账号'], ['ko', '이 브라우저에는 알림이 없습니다.'], ['ko', '업데이트를 다운로드할까요?'], ['ko', '먼저 폴더를 고르세요.'], ['ko', '승인 필요'], ['de', 'Sie wird gelöscht.']]) assert.equal(otherAddress(s, lang, 'talk'), '', `${lang} ${s}`);
  assert.equal(otherAddress('Lass Sie die Checks Beobachten', 'de', 'label'), '', 'a capital in a label says nothing');
});

// 2026-12-24: 962 texts had another language's signs ("quotes" in German, a half-width bracket in Japanese, a space before one in Korean).
test('every language is written with its own signs', () => {
  for (const [lang, s, want] of [['de', 'Der Ordner "src" fehlt', 'Der Ordner „src“ fehlt'], ['es', 'La carpeta «src» falta', 'La carpeta “src” falta'], ['fr', 'Le dossier "src" manque', 'Le dossier « src » manque'], ['ru', 'Нет папки "src"', 'Нет папки «src»'],
    ['ja', 'モデル (無料): "src" を開く', 'モデル（無料）：「src」を開く'], ['zh-CN', '模型 (免费): 打开 "src"', '模型（免费）：打开“src”'], ['ko', '모델 (무료)', '모델(무료)']]) assert.equal(ownSigns(s, lang), want, lang);
  for (const [lang, s] of [['ja', '「src」を開く（無料）'], ['ja', 'TODO(user) と書かれた部分'], ['zh-CN', '运行 `f(x)` 即可'], ['ko', '모델(무료)'], ['de', '„src“ öffnen'], ['ja', 'ollama:qwen3:8b を使う'], ['id', 'Folder “src” (gratis)']]) assert.equal(ownSigns(s, lang), s, `${lang} is right already`);
  assert.equal(ownSigns('{ "py": { "disabled": true } }', 'de', '{ "py": { "disabled": true } }'), '{ "py": { "disabled": true } }', 'JSON is typed like this');
});

// 2026-12-24: French called an app "appli", "app" and "application", Spanish had "añadir" beside "agregar" and "borrar" beside "eliminar".
test('every language has one word for one thing', () => {
  for (const [lang, s, want] of [['es', 'Añadir Modelo', 'agregar'], ['es', 'Borrar Chat', 'eliminar'], ['es', 'Guardar los ajustes', 'configuración'], ['fr', 'Fermer l’appli', 'application'], ['pt', 'Apagar Conversa', 'excluir'], ['id', 'Berkas baru', 'file'], ['de', 'Neues Tool', 'Werkzeug'],
    ['de', 'Skills Prüfen', 'Fähigkeit'], ['ja', '記憶を削除', 'メモリー'], ['ko', '그림을 저장', '이미지'], ['ru', 'Новый ключ API', 'API-ключ'], ['zh-CN', '云服务商', '提供商']]) assert.equal(otherWord(s, lang), want, `${lang}: ${s}`);
  for (const [lang, s, en] of [['es', 'Borrar el Historial', 'Clear History'], ['es', 'Guardar el borrador', 'Save the draft'], ['ko', '사진', 'Photo'], ['de', '.agents/skills', ''], ['de', 'Entwicklertools', 'Developer tools'], ['pt', 'Aplicativos instalados', 'Installed apps'], ['id', '/branch nama', '/branch name'],
    ['ru', 'Отключить', 'Disconnect'], ['zh-CN', 'Windows 沙箱账户', 'The Windows Sandbox Accounts']]) assert.equal(otherWord(s, lang, en), '', `${lang}: ${s} is right`);
  assert.equal(shouted('Das ist NUR ein Test', 'This is only a test'), 'NUR'); assert.equal(shouted('Im WLAN, mit der ZIP-Datei und MCP', 'On Wi-Fi, with the .zip file and MCP'), '');
});

// 2026-12-24: "{0}с origin" in Russian. "с" is also "with" and "from"; the check took it for seconds and asked for no space there.
test('a short time is told from a word, and no word is glued to the name before it', () => {
  for (const [s, en] of [['Раз в {0} ч', 'Every {0} hours'], ['{0} с назад', '{0}s ago'], ['{0} с назад', '{0} seconds ago']]) assert.equal(spacedTime(s, 'ru', en), true, s);
  assert.equal(spacedTime('Последняя версия {0} с origin', 'ru', 'The latest {0} from origin'), false);
  assert.equal(gluedSlot('Последняя версия {0}с origin', 'ru', 'The latest {0} from origin'), '{0}с'); assert.equal(gluedSlot('la carpeta{0}', 'es', 'the folder {0}'), 'a{0}');
  for (const [lang, s, en] of [['ru', 'Раз в {0}ч', 'Every {0} hours'], ['de', '{0} und {1} verknüpft{2}.', 'Linked {0} and {1}{2}.'], ['ja', '{0}を開く', 'Open {0} now']]) assert.equal(gluedSlot(s, lang, en), '', s);
});

// French and Russian told the reader what to do in the familiar form in a dozen places, beside "vous" and "вы" everywhere else.
test('an instruction to the reader is in the polite form where the language has two', () => {
  for (const s of ['Définis d’abord un flux.', 'Modifie-le et enregistre.', 'Conflits de fusion : résous-les.', 'Aucune boucle. Lances-en une']) assert.notEqual(otherAddress(s, 'fr', 'talk'), '', s);
  for (const s of ['Définissez d’abord un flux.', 'Modifiez-le et enregistrez.', 'Faites-le maintenant.', 'Refaites-la pour la réparer.', 'Utilise l’API Messages d’Anthropic.', 'Peut-être plus tard']) assert.equal(otherAddress(s, 'fr', 'talk'), '', s);
  const polite = politeVerbs(['Нажмите Enter', 'Сначала откройте папку']); assert.equal(familiar('Сообщение остаётся в поле: нажми Enter ещё раз', polite), 'нажми'); assert.equal(familiar('Нажмите Enter, чтобы открыть', polite), '');
  assert.equal(otherAddress('아니요, 7은(는) 소수가 아닙니다', 'ko', 'talk'), '', '“no” is written like this in any style');
});

test('more words that had two forms, and the colon before a new line or a bold word', () => {
  for (const [lang, s, en, want] of [['es', 'Presiona una tecla', 'Press a key', 'pulsar'], ['es', 'Valores por defecto', 'Defaults', 'de forma predeterminada'], ['fr', 'une étiquette', 'a tag', 'tag'], ['id', 'Issue baru', 'New issue', 'isu'], ['ja', '新しい Issue', 'New issue', 'イシュー'], ['ko', '내려받기', 'Download', '다운로드'], ['pt', 'Clique na branch', 'Click the branch', 'o branch'], ['pt', 'à branch', 'the branch', 'o branch'], ['ru', 'Новый промпт', 'New prompt', 'запрос'], ['zh-CN', '沙盒', 'Sandbox', '沙箱']]) assert.equal(otherWord(s, lang, en), want, `${lang}: ${s}`);
  for (const [lang, s, en] of [['fr', 'Étiquettes', 'Labels'], ['es', '/pr issues|actions|repos', '/pr issues|actions|repos'], ['pt', 'git merge {0}', 'git merge {0}'], ['pt', 'Clique no branch', 'Click the branch'], ['id', 'Pull dulu (merge atau rebase).', 'Pull (merge or rebase) first.']]) assert.equal(otherWord(s, lang, en), '', `${lang}: ${s} is right`);
  assert.equal(ownSigns('その前:\\n{0}', 'ja'), 'その前：\\n{0}'); assert.equal(ownSigns('**このチャット:** {0}', 'ja'), '**このチャット：** {0}'); assert.equal(ownSigns('无法下载:{0}', 'zh-CN'), '无法下载：{0}'); assert.equal(ownSigns('プロバイダー:モデル', 'ja'), 'プロバイダー:モデル', 'typed like this');
});

// 2026-12-24: the shortcut list said "Dateiänderungen Rückgängig Machen (rewind)", in nine languages, and Korean had "60MB" beside "60 MB".
test('no English word is left in brackets, and a size keeps its space', () => {
  assert.equal(leftInBrackets('Undo File Changes (rewind)', ['Dateiänderungen Rückgängig Machen (rewind)', 'ファイルの変更を元に戻す（rewind）']), 'rewind');
  for (const [en, texts] of [['Project Name (optional)', ['Projektname (optional)', 'Nom du projet (facultatif)']], ['Custom (cron)', ['Eigener (cron)', '自定义（cron）']], ['New text (soon)', []]]) assert.equal(leftInBrackets(en, texts), '', en);
  for (const s of ['약 60MB', '약 {0}MB를 받습니다', '4Go de RAM', '10МБ']) assert.notEqual(gluedSize(s), '', s);
  for (const s of ['약 60 MB를', '{0} MB', 'gemma4:12B', '`64MB`', '5 Go de RAM', 'RAM {2} GB.{3}']) assert.equal(gluedSize(s), '', s);
  assert.equal(otherWord('Weitere Language Server', 'de'), 'Sprachserver'); assert.equal(otherWord('일시 중지됨', 'ko'), '일시 정지');
});

// 2026-12-24: the extension's popup is no part of the catalog: "Resume" was "Restart" in Korean, and French called the app "app".
test('the browser extension uses the words and the button names of the app', () => {
  const messages = (loc) => JSON.parse(fs.readFileSync(new URL(`../../extension/_locales/${loc}/messages.json`, import.meta.url), 'utf8'));
  const en = readTexts('en'); const english = messages('en'); const number = (text) => [...en].find(([, s]) => s === text)?.[0];
  for (const loc of fs.readdirSync(new URL('../../extension/_locales/', import.meta.url))) {
    const code = { pt_BR: 'pt', zh_CN: 'zh-CN' }[loc] || loc; const texts = readTexts(code); const m = messages(loc);
    for (const name of ['Settings', 'Your Browser…', 'Set Up']) assert.ok(m.notConnected.message.includes(texts.get(number(name)) || name), `${loc}: “${texts.get(number(name))}” in ${m.notConnected.message}`);
    for (const [k, { message }] of Object.entries(m)) {
      assert.equal(ownSigns(message, code, english[k].message), message, `${loc} ${k}`); assert.equal(wrongName(message), '', `${loc} ${k}`);
      if (code !== 'en') { assert.equal(otherWord(message, code, english[k].message), '', `${loc} ${k}: ${message}`); assert.equal(otherAddress(message, code, 'talk'), '', `${loc} ${k}: ${message}`); }
    }
  }
});

// 2026-12-25: 24 Japanese texts had "この PCで" beside "この PC で", and "5m" and "5 minutes" are one word there, so the English says which it is.
test('Japanese and Chinese: a space beside Latin letters, none in a short time, one where the time is written out', () => {
  for (const [lang, s] of [['ja', 'この PCで動作'], ['ja', '{0}\\n\\nAPIの請求額'], ['zh-CN', '打开Obsidian']]) assert.notEqual(gluedLatin(s, lang), '', s);
  for (const [lang, s] of [['ja', 'この PC で動作'], ['ja', '{0}\\n\\nこれは推定です'], ['ja', '40万トークン'], ['ja', '`npm`を実行'], ['zh-CN', '打开 Obsidian'], ['ko', '이 PC에서']]) assert.equal(gluedLatin(s, lang), '', s);
  for (const [lang, s, en] of [['ja', '{0} 秒', '{0}s'], ['ja', '{0}秒待っています', 'Waiting {0} seconds'], ['zh-CN', '{0}分钟', '{0} minutes']]) assert.notEqual(timeSpace(s, lang, en), '', `${en}: ${s}`);
  for (const [lang, s, en] of [['ja', '{0}秒', '{0}s'], ['ja', '{0} 秒待っています', 'Waiting {0} seconds'], ['zh-CN', '{0} 分钟', '{0} minutes'], ['ja', '{0}分の1', '1 in {0}'], ['de', '{0} Sek', '{0}s']]) assert.equal(timeSpace(s, lang, en), '', `${en}: ${s}`);
});
