// Generates docs/<code>/commands.md in all ten languages from public/commands.js and scripts/i18n/<code>.txt.
//   node scripts/docs/commands.mjs          write every language's commands.md
//   node scripts/docs/commands.mjs --check  write nothing; exit 1 when any page is missing or out of date
//
// Descriptions, argument hints and group titles are looked up by English text in scripts/i18n/<code>.txt (reusing
// readCatalog and readLanguage from scripts/i18n/build.mjs). Any string not translated there yet stays English and
// is counted in the summary line. Fixed page words live in COPY below; inline code stays identical across languages.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMANDS, COMMAND_GROUPS, groupCommands, namesOf } from '../../public/commands.js';
import { LANGS } from '../../public/i18n.js';
import { readCatalog, readLanguage } from '../i18n/build.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');

export const LANGUAGES = LANGS.map((l) => l.code);

// Fixed words for each language's page, matching the tone and terms of docs/<code>/.
// Inline code spans in intro (`/`, `/`, `/help`, `!command`) and savedBody (`/name`, `$ARGUMENTS`) must stay identical.
const COPY = {
  en: {
    allPages: 'All pages',
    title: 'Slash commands',
    intro: 'Every `/` command in Comedy Harness, from one shared list: its other names, what can follow it, and where it works (the app, the terminal CLI, or an IDE over ACP). Type `/` in the message box or press Tab in the terminal chat to search and pick one, or run `/help` inside a chat. See [Terminal CLI and commands](cli.md) for `!command`, shell flags and chat tools.',
    onThisPage: '**Contents:**',
    cols: ['Command', 'What it does', 'What can follow', 'App', 'Terminal', 'IDE'],
    need: (s) => `${s} (required)`,
    savedTitle: 'Saved Prompts',
    savedBody: 'Your own saved prompts (added under **Customizations → Skills**) run as `/name` too, in both the app and the terminal chat. Anything you type after the name is added to the end of the prompt, or placed where `$ARGUMENTS` stands in it.',
    prevTitle: 'Terminal CLI and commands',
    nextTitle: 'Hooks, extensions and storage',
  },
  'zh-CN': {
    allPages: '所有页面',
    title: '斜杠命令',
    intro: '这是 Comedy Harness 中所有 `/` 命令的完整列表，来自同一份共享清单：包括它们的其他名称、后面可以接什么，以及各自在哪里可用（应用、终端 CLI 或通过 ACP 连接的 IDE）。在消息框中输入 `/` 或在终端聊天中按 Tab 即可搜索并选择命令，也可以在聊天里运行 `/help`。关于 `!command`、shell 参数和聊天工具，请见[终端 CLI 与命令](cli.md)。',
    onThisPage: '**目录：**',
    cols: ['命令', '用途', '后面可接', '应用', '终端', 'IDE'],
    need: (s) => `${s}（必填）`,
    savedTitle: '已保存的提示',
    savedBody: '你自己保存的提示（在**自定义 → 技能**中添加）也可以用 `/name` 来运行，在应用和终端聊天中都一样。你在名称后面输入的任何内容都会追加到提示末尾，或者填入提示中 `$ARGUMENTS` 所在的位置。',
    prevTitle: '终端 CLI 与命令',
    nextTitle: '钩子、扩展与存储',
  },
  fr: {
    allPages: 'Toutes les pages',
    title: 'Commandes slash',
    intro: 'Toutes les commandes `/` de Comedy Harness, issues d’une seule liste partagée : leurs autres noms, ce qui peut les suivre et où chacune fonctionne (l’application, la CLI du terminal ou un IDE connecté via ACP). Tapez `/` dans la zone de message ou appuyez sur Tab dans la discussion du terminal pour en chercher et en choisir une, ou lancez `/help` dans une discussion. Voir [CLI du terminal et commandes](cli.md) pour `!command`, les options du shell et les outils de discussion.',
    onThisPage: '**Sommaire :**',
    cols: ['Commande', 'Ce qu’elle fait', 'Ce qui peut suivre', 'Application', 'Terminal', 'IDE'],
    need: (s) => `${s} (obligatoire)`,
    savedTitle: 'Prompts Enregistrés',
    savedBody: 'Vos propres prompts enregistrés (ajoutés dans **Personnalisations → Compétences**) se lancent aussi avec `/name`, dans l’application comme dans la discussion du terminal. Tout ce que vous tapez après le nom s’ajoute à la fin du prompt, ou prend la place de `$ARGUMENTS` s’il y figure.',
    prevTitle: 'CLI du terminal et commandes',
    nextTitle: 'Hooks, extensions et stockage',
  },
  de: {
    allPages: 'Alle Seiten',
    title: 'Slash-Befehle',
    intro: 'Jeder `/`-Befehl in Comedy Harness aus einer gemeinsamen Liste: seine weiteren Namen, was dahinter stehen kann und wo er funktioniert (in der App, in der Terminal-CLI oder in einer IDE über ACP). Tippe `/` ins Nachrichtenfeld oder drücke Tab im Terminal-Chat, um einen Befehl zu suchen und auszuwählen, oder führe `/help` im Chat aus. Siehe [Terminal-CLI und Befehle](cli.md) für `!command`, Shell-Optionen und Chat-Werkzeuge.',
    onThisPage: '**Inhalt:**',
    cols: ['Befehl', 'Was er tut', 'Was folgen kann', 'App', 'Terminal', 'IDE'],
    need: (s) => `${s} (erforderlich)`,
    savedTitle: 'Gespeicherte Prompts',
    savedBody: 'Deine eigenen gespeicherten Prompts (unter **Anpassungen → Fähigkeiten** angelegt) laufen in der App und im Terminal-Chat ebenfalls als `/name`. Alles, was du hinter dem Namen tippst, wird ans Ende des Prompts angehängt oder dort eingesetzt, wo `$ARGUMENTS` darin steht.',
    prevTitle: 'Terminal-CLI und Befehle',
    nextTitle: 'Hooks, Erweiterungen und Speicher',
  },
  id: {
    allPages: 'Semua halaman',
    title: 'Perintah slash',
    intro: 'Setiap perintah `/` di Comedy Harness, dari satu daftar bersama: nama lainnya, apa yang bisa mengikutinya, dan di mana masing-masing berfungsi (aplikasi, CLI terminal, atau IDE lewat ACP). Ketik `/` di kotak pesan atau tekan Tab di obrolan terminal untuk mencari dan memilihnya, atau jalankan `/help` di dalam obrolan. Lihat [CLI terminal dan perintah](cli.md) untuk `!command`, opsi shell, dan alat obrolan.',
    onThisPage: '**Daftar isi:**',
    cols: ['Perintah', 'Fungsinya', 'Yang bisa mengikuti', 'Aplikasi', 'Terminal', 'IDE'],
    need: (s) => `${s} (wajib)`,
    savedTitle: 'Prompt Tersimpan',
    savedBody: 'Prompt tersimpan buatanmu sendiri (ditambahkan di **Kustomisasi → Keahlian**) juga dijalankan sebagai `/name`, baik di aplikasi maupun di obrolan terminal. Apa pun yang kamu ketik setelah namanya akan ditambahkan ke akhir prompt, atau diletakkan di tempat `$ARGUMENTS` berada di dalamnya.',
    prevTitle: 'CLI terminal dan perintah',
    nextTitle: 'Hook, ekstensi, dan penyimpanan',
  },
  ja: {
    allPages: 'すべてのページ',
    title: 'スラッシュコマンド',
    intro: 'Comedy Harness のすべての `/` コマンドを、ひとつの共通リストからまとめています。別名、後ろに続けられる内容、それぞれが動く場所（アプリ、ターミナル CLI、ACP で接続した IDE）がわかります。メッセージ欄に `/` と入力するか、ターミナルチャットで Tab を押して検索・選択できるほか、チャット内で `/help` を実行して一覧を見ることもできます。`!command` やシェルのオプション、チャット用のツールについては[ターミナル CLI とコマンド](cli.md)をご覧ください。',
    onThisPage: '**目次：**',
    cols: ['コマンド', '内容', '後ろに続けられること', 'アプリ', 'ターミナル', 'IDE'],
    need: (s) => `${s}（必須）`,
    savedTitle: '保存したプロンプト',
    savedBody: '自分で保存したプロンプト（**カスタマイズ → スキル**で追加）も、アプリとターミナルチャットの両方で `/name` として実行できます。名前の後ろに入力した内容はプロンプトの末尾に付け加えられるか、プロンプト内の `$ARGUMENTS` の位置に入ります。',
    prevTitle: 'ターミナル CLI とコマンド',
    nextTitle: 'フック、拡張機能、ストレージ',
  },
  ko: {
    allPages: '전체 페이지',
    title: '슬래시 명령',
    intro: 'Comedy Harness의 모든 `/` 명령을 하나의 공통 목록에서 정리했습니다. 다른 이름, 뒤에 이어 쓸 수 있는 내용, 그리고 어디에서 작동하는지(앱, 터미널 CLI, ACP로 연결된 IDE)를 한눈에 볼 수 있습니다. 메시지 상자에 `/`를 입력하거나 터미널 채팅에서 Tab을 눌러 검색하고 고를 수 있으며, 채팅 안에서 `/help`를 실행해도 목록이 나옵니다. `!command`, 셸 옵션, 채팅 도구는 [터미널 CLI와 명령](cli.md)에서 볼 수 있습니다.',
    onThisPage: '**목차:**',
    cols: ['명령', '하는 일', '뒤에 쓸 내용', '앱', '터미널', 'IDE'],
    need: (s) => `${s} (필수)`,
    savedTitle: '저장한 프롬프트',
    savedBody: '직접 저장한 프롬프트(**사용자 지정 → 스킬**에서 추가)도 앱과 터미널 채팅 모두에서 `/name`처럼 실행합니다. 이름 뒤에 입력한 내용은 프롬프트 끝에 붙거나, 프롬프트 안에 `$ARGUMENTS`가 있는 자리에 들어갑니다.',
    prevTitle: '터미널 CLI와 명령',
    nextTitle: '훅, 확장, 저장 공간',
  },
  pt: {
    allPages: 'Todas as páginas',
    title: 'Comandos de barra',
    intro: 'Todos os comandos `/` do Comedy Harness, vindos de uma única lista compartilhada: seus outros nomes, o que pode vir depois e onde cada um funciona (no app, na CLI de terminal ou em uma IDE conectada via ACP). Digite `/` na caixa de mensagem ou pressione Tab no chat do terminal para procurar e escolher um, ou execute `/help` dentro de uma conversa. Veja [CLI de terminal e comandos](cli.md) para `!command`, opções do shell e ferramentas de conversa.',
    onThisPage: '**Conteúdo:**',
    cols: ['Comando', 'O que faz', 'O que pode vir depois', 'App', 'Terminal', 'IDE'],
    need: (s) => `${s} (obrigatório)`,
    savedTitle: 'Prompts Salvos',
    savedBody: 'Os seus próprios prompts salvos (adicionados em **Personalizações → Habilidades**) também rodam como `/name`, tanto no app quanto no chat do terminal. Tudo o que você digitar depois do nome vai para o final do prompt, ou para o lugar onde `$ARGUMENTS` aparece nele.',
    prevTitle: 'CLI de terminal e comandos',
    nextTitle: 'Hooks, extensões e armazenamento',
  },
  ru: {
    allPages: 'Все страницы',
    title: 'Слэш-команды',
    intro: 'Все команды `/` в Comedy Harness из одного общего списка: их другие имена, что можно написать после команды и где каждая работает (в приложении, терминальном CLI или IDE через ACP). Наберите `/` в поле сообщения или нажмите Tab в терминальном чате, чтобы найти и выбрать команду, либо выполните `/help` прямо в чате. Про `!command`, флаги оболочки и инструменты чата читайте на странице [Терминальный CLI и команды](cli.md).',
    onThisPage: '**Содержание:**',
    cols: ['Команда', 'Что делает', 'Что может следовать', 'Приложение', 'Терминал', 'IDE'],
    need: (s) => `${s} (обязательно)`,
    savedTitle: 'Сохранённые Запросы',
    savedBody: 'Ваши собственные сохранённые запросы (добавляются в разделе **Настройка → Навыки**) тоже запускаются как `/name` — и в приложении, и в терминальном чате. Всё, что вы напишете после имени, добавляется в конец запроса или подставляется туда, где в нём стоит `$ARGUMENTS`.',
    prevTitle: 'Терминальный CLI и команды',
    nextTitle: 'Хуки, расширения и хранилище',
  },
  es: {
    allPages: 'Todas las páginas',
    title: 'Comandos de barra',
    intro: 'Todos los comandos `/` de Comedy Harness, desde una sola lista compartida: sus otros nombres, qué puede ir después y dónde funciona cada uno (en la app, en la CLI de terminal o en un IDE por ACP). Escribe `/` en el cuadro de mensaje o pulsa Tab en el chat de terminal para buscar y elegir uno, o ejecuta `/help` dentro de un chat. Consulta [CLI de terminal y comandos](cli.md) para `!command`, las opciones del shell y las herramientas de chat.',
    onThisPage: '**Contenido:**',
    cols: ['Comando', 'Qué hace', 'Qué puede seguir', 'App', 'Terminal', 'IDE'],
    need: (s) => `${s} (obligatorio)`,
    savedTitle: 'Prompts Guardados',
    savedBody: 'Tus propios prompts guardados (añadidos en **Personalizaciones → Habilidades**) también se ejecutan como `/name`, tanto en la app como en el chat de terminal. Todo lo que escribas después del nombre se añade al final del prompt, o se coloca donde aparezca `$ARGUMENTS` en él.',
    prevTitle: 'CLI de terminal y comandos',
    nextTitle: 'Hooks, extensiones y almacenamiento',
  },
};

// Keeps pipes, angle brackets and line breaks from breaking Markdown table cells or vanishing as HTML tags.
export function escapeCell(text) {
  return String(text || '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const normalizeEol = (s) => String(s || '').replace(/\r\n/g, '\n');

// Reads every non-English dictionary from scripts/i18n/<code>.txt, resolving #base if set.
export function loadDictionaries() {
  const en = readCatalog();
  const raw = new Map();
  for (const code of LANGUAGES) {
    if (code === 'en') continue;
    raw.set(code, readLanguage(code, en));
  }
  const dicts = new Map([['en', {}]]);
  for (const [code, lang] of raw) {
    const base = lang.base && raw.has(lang.base) ? raw.get(lang.base).strings : {};
    dicts.set(code, { ...base, ...lang.strings });
  }
  return dicts;
}

function languageBar(page) {
  const links = LANGS.map((l, i) => `  <a href="../${l.code}/${page}">${l.native}</a>${i < LANGS.length - 1 ? ' |' : ''}`);
  return ['<p align="center">', ...links, '</p>'].join('\n');
}

// Renders docs/<code>/commands.md as LF text and reports how many command texts were translated vs missing.
export function renderCommandsPage(code, dict = {}) {
  const copy = Object.hasOwn(COPY, code) ? COPY[code] : null;
  if (!copy) throw new Error(`No fixed docs copy for language "${code}"`);
  const translated = new Set();
  const missing = new Set();
  const tr = (text) => {
    if (!text) return '';
    if (code === 'en') { translated.add(text); return text; }
    const hit = Object.hasOwn(dict, text) ? dict[text] : '';
    if (hit) { translated.add(text); return hit; }
    missing.add(text);
    return text;
  };

  const groups = groupCommands(COMMANDS, COMMAND_GROUPS);
  const readmeLink = code === 'en' ? '../../README.md' : `../../README.${code}.md`;
  const toc = [
    ...groups.map((g) => `[${tr(g.title)}](#${g.id})`),
    `[${copy.savedTitle}](#saved-prompts)`,
  ].join(' · ');

  const lines = [
    languageBar('commands.md'),
    '',
    `[← Comedy Harness](${readmeLink}) · [${copy.allPages}](README.md)`,
    '',
    `# ${copy.title}`,
    '',
    copy.intro,
    '',
    `${copy.onThisPage} ${toc}`,
  ];

  const header = `| ${copy.cols.join(' | ')} |`;
  const divider = '|---|---|---|:---:|:---:|:---:|';
  for (const group of groups) {
    lines.push('', `<a id="${group.id}"></a>`, '', `## ${tr(group.title)}`, '', header, divider);
    for (const cmd of group.items) {
      const names = namesOf(cmd).map((n) => `\`${n}\``).join(', ');
      const desc = escapeCell(tr(cmd.d));
      // What follows it only in the terminal and IDEs is named after the terminal's column.
      const next = cmd.next ? (cmd.need ? copy.need(tr(cmd.next)) : tr(cmd.next)) : '';
      const hint = escapeCell([next, cmd.nextT && `${copy.cols[4]}: ${tr(cmd.nextT)}`].filter(Boolean).join(' · '));
      const places = ['a', 't', 'i'].map((p) => (cmd.in.includes(p) ? '✓' : ''));
      lines.push(`| ${names} | ${desc} | ${hint} | ${places.join(' | ')} |`);
    }
  }

  lines.push(
    '',
    '<a id="saved-prompts"></a>',
    '',
    `## ${copy.savedTitle}`,
    '',
    copy.savedBody,
    '',
    '---',
    '',
    `← [${copy.prevTitle}](cli.md) · [${copy.allPages}](README.md) · [${copy.nextTitle}](extend.md) →`,
    '',
  );

  return { text: lines.join('\n'), translated: translated.size, missing: [...missing] };
}

// Writes or checks docs/<code>/commands.md for all ten languages. Compares normalized LF so CRLF/LF match.
export function run({ check = false, root = ROOT, quiet = false } = {}) {
  const dicts = loadDictionaries();
  const problems = [];
  const summary = [];
  for (const code of LANGUAGES) {
    const { text, translated, missing } = renderCommandsPage(code, dicts.get(code));
    const rel = `docs/${code}/commands.md`;
    const file = path.join(root, 'docs', code, 'commands.md');
    const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    const upToDate = existing !== null && normalizeEol(existing) === normalizeEol(text);
    const total = translated + missing.length;
    summary.push({ code, rel, translated, total, missing: missing.length, upToDate });
    if (!quiet) {
      const counts = code === 'en' ? '' : ` (${translated}/${total} translated${missing.length ? `, ${missing.length} missing` : ''})`;
      console.log(`${code.padEnd(7)} ${rel}${counts}`);
    }
    if (check) {
      if (!upToDate) problems.push(`${rel}: ${existing === null ? 'missing' : 'out of date'} (run: node scripts/docs/commands.mjs)`);
    } else if (!upToDate) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Preserve CRLF if an existing checkout file uses it so Windows checkouts stay tidy.
      const out = existing !== null && existing.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
      fs.writeFileSync(file, out, 'utf8');
    }
  }
  return { ok: problems.length === 0, problems, summary };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const res = run({ check });
  if (!res.ok) {
    for (const p of res.problems) console.error(p);
    process.exit(1);
  }
}
