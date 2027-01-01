# Text rules

**Read this before you write or change a text that a person sees in Comedy Harness**: a button, a title, a message, a
notice, an error, a guide. It says what to write and **why**, so you can also decide about a text that is not in the examples.

`node scripts/i18n/style.mjs` checks every text in all ten languages and says how to write what doesn't fit
(`scripts/checks/text-style.test.mjs` runs it with the other checks). It knows letters and signs. It can't know whether a text
is clear or true: that part is yours (see [What the check can't see](#what-the-check-cant-see)).

## Why there are rules

The app has about 6,000 texts in ten languages, written by many hands. Before there were rules, the same thing was called
`Add folder`, `Add Folder` and `add folder`, and a chat was sometimes a "conversation". People notice that. It looks
unfinished, and they start to wonder whether two words mean two different things. With these rules, every text looks as if
one person wrote it.

## 1. The first question: is it a name, or does it talk?

Everything else follows from this one question.

- **A label is a name, like the sign on a door.** A button, a tab, a title, a menu item, a mode, a badge. People don't read
  it, they look for it. A capital on every word makes it easy to find and shows where the name starts and ends. This is
  **Title Case**: `Add Folder`.
- **Talk is the app telling you something.** What happened, what is happening, what a thing does, what you can do next.
  People read it like any sentence, and A Sentence With a Capital on Every Word Is Hard to Read. Only the first word gets
  one. This is **sentence case**: `No chats yet`.

### How to decide

Go down this list and stop at the first yes.

1. **Can you click it, or is it the name of what stands beside or under it?** It's a label: `Check for Updates` (a button),
   `Memory` (a page), `Not Installed` (a badge).
2. **Does it ask, answer, explain or report something?** It talks: `Delete this chat?`, `Thread resolved`,
   `Couldn’t open the CLI`.
3. **Does it have more than six words?** Then it explains, so it talks, even on something you can click. (The one exception is a
   long button in a row with short ones, like `Always Allow REA Outside the Folder in This Chat` beside `Allow Once`: one row is
   written one way. It's on a `label` line of `kinds.tsv`.)
4. **Still not sure?** Say it out loud. If it answers "What is this called?", it's a label. If it answers "What's going on?",
   it talks.

### Ones that are easy to get wrong

| Text | Is | Why |
|---|---|---|
| `Updating MCP servers, plugins and code intelligence…` | talk | It reports what is happening right now: it begins with an "-ing" word and ends with "…". `MCP` is a name, so it keeps its capitals. "plugins" and "code intelligence" stay small because the sentence is about those things, not about a page with that name (rule 3). |
| `Check for Updates` and `Updating in its own window…` | label, talk | The first one is a button you click. The second one tells you what the app does now. |
| `Not Installed` and `3 tools · not installed` | label, detail | Alone on a badge it's the name of a state. In a line of small gray details it's a piece of a sentence (rule 4). |
| `Delete this chat?` at the top of a window | talk | A question talks, also in the place where a title usually is. |
| `This page didn’t open`, in big letters | talk | A message stays a message, however big it is. |
| `Suggest my next message` beside a tick box | talk | It says what happens when you tick it. |
| `Download Guard` beside a tick box | label | This one is only the name of a feature. |
| `Search tools by name or by what they do` in an empty search box | talk | It explains what you can type there. |
| `Search Chats` in an empty search box | label | This one only says which box it is. |
| `Start Ollama first` when you point at a gray button | talk | It explains why you can't press it. The name on the button itself, `Download`, is the label. |
| `Tour this project` | talk | Words you say to the AI. Starters and quick answers talk. |

## 2. Title Case, word by word

- **The first and the last word always get a capital**, also when they are small words.
- **Small words in the middle stay small**: a, an, the, and, or, but, nor, of, in, on, at, to, for, by, from, with, into, as,
  vs, via, per. They only hold the name together; with a capital they would be as loud as the words that matter. `Pin to the
  Top`, `Ask AI to Fix`.
- **A small word that belongs to the verb gets its capital**, because the two are one word together: `Sign In to GitHub`,
  `Turn On`, `Set Up Again`.
- **Both halves of a word with a hyphen**: `Auto-Read`, `Built-In`, `Sign-In`.
- **What is in brackets explains the name.** It talks, so it stays small: `Project Name (optional)`, `Auto-Read (recommended)`.
- **"…" at the end of a button** means it asks you something first. `Save As…` opens a window; `Save` saves at once.

## 3. Names, and when a word is only a word

**A name keeps its own letters everywhere**, also in the middle of a sentence. People know GitHub and CodeGraph by how they
look, and a wrong letter makes the app look careless.

| Write | Not |
|---|---|
| CodeGraph, GitHub, GitLab, Gitea, Forgejo, Comedy Agent | codegraph, Github, gitlab, gitea, forgejo, ComedyAgent |
| REA, MCP, RTK | rea, Mcp, rtk |
| OpenRouter, OpenCode Go, OpenCode Zen, OpenAI, Anthropic, Gemini | openrouter, opencode-go, opencode, openai, anthropic, gemini |
| Ollama, LM Studio, llama.cpp, vLLM, Obsidian, Strata, VS Code, macOS | ollama, lmstudio, llamacpp, vllm, obsidian, strata, VSCode, MacOS |

Wrong ones come in because programs and providers also have a small ID for the computer: `codegraph` in `.mcp.json`, `rea`
in a list of servers, `openrouter` and `opencode-go` in `public/providers.js`, `github` in `lib/forge.js`, or `html` on an
artifact. Those IDs are for files, keys and commands. Where a person reads it (on a chip, a badge, a dropdown or a banner),
show the real name (`providerDisplayName` in `public/providers.js` does this for providers, `mcpLabel` in `server.js` for
MCP servers, and `Tl(…)` for lowercase states and types).

**In Comedy Chat, the Android app, the app’s own name changes by itself.** A text that says Comedy Harness says Comedy Chat there, in every
language (`phoneName` in `public/phone.js`). One that means the program on the PC says “PC”, too: `Comedy Harness on your PC`.

**What has to be typed stays as it is typed**: `codegraph index`, `/note`, `gh`, `npm`, `winget`, `.mcp.json`, `models.dev`,
`ntfy`, `ctx`, `@comedy-agent`. With a capital it wouldn't work.

**A key is called what stands on it in that country.** A German keyboard says `Strg`, `Umschalt` and `Entf`, a French one `Maj`,
`Entrée` and `Échap`. In the other languages Ctrl, Shift and Enter stay as they are. `keyCaps` in `public/keys.js` draws the
keys, and a text that names one uses the same word.

**Another program's button is written the way that program writes it**: Obsidian's "Create new vault". The person looks for
exactly those letters.

**A word of the app is a name only when you mean the place with that name.** Try to put "the page called", "the button called"
or "the mode called" in front of it.

- It fits: write it as on the button, in every language. "Open **Settings → Models & Keys**", "Switch to Plan Mode", "click
  Check Again below", not "click Check again below". A tab too: "the Terms tab" is „Terminals“ in German, because that is what
  stands on it there.
- It doesn't fit: it's an ordinary word and stays small. "1 plugin", "Saved servers start by themselves", "put new requests on
  its task list".

## 4. Small gray details

Counts and states in a line of pieces stay small, because together they are one sentence cut into parts: `3 models · signed
in`, `saved by you`. The same word alone on a badge is a label: `Signed In`. In the code, `Tl('running')` (`tl` in
`public/i18n.js`) turns such a word into its label in every language.

## 5. Full stops

A full stop says "this sentence is over".

- **A label has none.** A name isn't a sentence.
- **A short note has none.** It is over anyway: `No chats yet`, `Thread resolved`, `Couldn’t sign in`.
- **A full sentence has one**, above all when another one follows: `It didn’t answer.`, `Saved. Type to replace.`

### No em dashes

**The long dash (em dash, U+2014) is nowhere in Comedy Harness:** not on the screen, not in the guide, not in the terminal, not in
what an AI reads, and not in a comment. A text full of them looks as if a machine wrote it, and nobody has the key for it on the
keyboard. There is always something simpler:

| Instead of it | For example |
|---|---|
| a colon, when the explanation follows | `Minimum: 1` |
| a comma or brackets, when something stands in between | `On a badge (or a chip), write the real name.` |
| a full stop, when a new thought begins | `It is ready. Open it in the sidebar.` |
| a real verb, where a language leaves it out | Russian: `Эта папка не является репозиторием Git.` |

The short dash (–) is for ranges: `0–1000`. Code that has to recognize the long one writes its number, `\u2014`.
`scripts/checks/no-em-dashes.test.mjs` reads every file. What an AI writes into the chat gets a short dash instead (`plainDashes` in
`public/leaks.js`).

## 6. One word for one thing

Two words for one thing make people think there are two things. So there is one:

| Write | Not |
|---|---|
| chat | conversation |
| color, gray | colour, grey |
| couldn’t, didn’t, can’t, isn’t | could not, did not, cannot, is not |
| ’ “ ” | ' " (only in code and commands) |
| … | ... |
| OK | Okay, Ok |
| this PC | this computer, this machine |
| crash (it stopped) | error, failure (something didn't work, and it goes on) |

**“This PC” is a word for inside the app only.** The README, `docs/`, the guide on the web, releases, workflows and everything else on
GitHub are read by people who may not have the app yet, on a PC that has nothing to do with it. There it is “local”, “locally” or
“your PC”: `Keys are stored locally`. The same goes for `On this page`, `In this guide` and `New in this round`: `Contents`, and a name
that is still right next year. In all ten languages. What is about Comedy Agent says “the runner’s PC”, never “local”: its model can be a
provider’s, and a check looks for it.

Before you pick a word, look how the app already says it: search `en.txt` for it. Each language has one word for "chat" too:
`chat` (es), `Chat` (de), `obrolan` (id), `discussion` (fr), `conversa` (pt), `чат` (ru), `チャット` (ja), `채팅` (ko), `聊天` (zh-CN).
And one for "crash", another than the one for "error": `fallo` (es), `Absturz` (de), `crash` (id), `plantage` (fr), `travamento` (pt),
`сбой` (ru), `クラッシュ` (ja), `비정상 종료` (ko), `崩溃` (zh-CN).

- **One thing has one name wherever you meet it**: in the menu, in its window, in the shortcut list and in the guide. The shortcut
  list said `Undo File Changes (rewind)` for what the menu calls `Rewind…`.
- **Names and lines that stand in a row are made the same way.** One that is built differently looks as if it meant something else:
  `Every tool you have, and loading one` among lines that begin small, or a check called `obsidian git gh` beside `obsidian gh`.
  Counts outside the app too: the checks on GitHub, a pull request's title, a branch.
- **Every language has such a list of its own**: Spanish says `agregar`, never `añadir`; German `Werkzeug`, never `Tool`. It is
  `ONE_WORD` in `style.mjs`. You find a second word for something: make it one, and add it there.

## 7. Short times and sizes

- **No space** between a number and a short time, in every language: `1mo`, `1mgg`, `5mnt`, `1.2s`, `840ms`, `3m 5s`, `3日`.
  The two are read as one, and they stand in narrow places.
- Japanese and Chinese have one word for "second", so the English decides: `{0}s` is `{0}秒`, and `{0} seconds` is
  `{0} 秒`, like every other word there that stands next to a number.
- Sizes keep their space, in every language: `10 MB`, `약 60 MB`.
- In the code: `shortTime` and `spanText` in `public/i18n.js`. Don't build one by hand.

## 8. Say only what is true

One false notice, and people stop believing the right ones.

- **`Saved`, `Exported`, `Copied`, `Installed` only after it really happened.** Opening the save window is not saving.
- **You changed your mind: say nothing.** Closing the save window is no error and no success.
- **It didn't work: say so, and why.** `The picture couldn’t be saved: {0}`.
- **The app can't know: it doesn't claim it.** A browser doesn't tell a page whether a download was kept, so the page is quiet
  and the browser shows the download itself.
- **`Not Installed` only after looking everywhere it could be.**
- **More than one reason is possible: name them all**, not the likeliest one. The crash log says `it ended without closing … A hard
  crash, or it was stopped from outside (Task Manager, an update), or the PC went off`.
- **"Nothing there" is an answer too.** A button that finds nothing says so, and what that means: `Comedy Harness hasn’t crashed so
  far, so there is no crash log yet.` An empty folder, or nothing at all, looks like a bug.

In the code: `saveFile` (`public/savefile.js`) says what became of a file. Show the notice from its answer.

## 9. Easy to read

- **Say what it means for the person, not what the program does.** `Ollama isn’t running yet`, not
  `ECONNREFUSED 127.0.0.1:11434`. The technical line can go into the details.
- **An error says two things**: what happened, and what to do next.
- **A button says what it does**: a verb and a thing, one to three words. `Add Folder`, `View Log`.
- **Buttons stand on one line.** When they don't fit, use fewer words or fewer buttons: keep the two or three that are used
  most and put the rest under **More**, as in Memory. French needs about a third more room than English, Spanish a quarter,
  German a fifth: look at them too.
- **Two facts in one line stand apart with " · "**: `Ollama · On This PC`. No dash, and no bracket glued on in the code.
- **Short sentences, common words.** Many people read the app in their second language.

## 10. The other nine languages

- **The same kind as the English.** A label is Title Case where the English is, with that language's own small words:
  "Tambahkan ke Obrolan", "Ajouter à la Discussion", "In Obsidian Öffnen". Chinese, Japanese and Korean have no capitals. A
  full stop goes where the English has one.
- **Translate what it means, not word by word.** It should sound as if it had been written in that language.
- **Use the word that language's file already uses.** Find the English word in `en.txt`, then the same number in the other file.
- **No English word stays behind**, also not in brackets: "Dateiänderungen Rückgängig Machen (rewind)" was half a translation. Only
  names and what has to be typed stay English.
- **Every language is written with its own signs.** English ones in a German sentence look like a mistake:

  | Language | A name in quotes | And |
  |---|---|---|
  | German | „Name“ | |
  | French | « Nom » | a space before : ; ! ? |
  | Russian | «Имя» | |
  | Japanese | 「名前」 | （ ） ： 、 。 |
  | Chinese | “名称” | （ ） ： ， 。 |
  | Korean | “이름” | no space before a bracket: `모델(무료)` |
  | the others | “Name” | |

- **Japanese and Chinese keep a space between their own letters and Latin ones**: `この PC で`, `GitHub に接続`, `这台 PC 上`.

- **One for 1, one for more.** `Exported 1 chat` and `Exported {0} chats` are two texts: "{0} chat(s)" is wrong in most languages.
- **Speak to the person one way, everywhere:**

  | Language | Speaks to you as | Not |
  |---|---|---|
  | German, Spanish | du, tú | Sie, usted |
  | French, Russian | vous, вы | tu, ты |
  | Portuguese, Indonesian | você, kamu | tu, Anda |
  | Korean, Japanese | -습니다 / -세요, です・ます | -해요, だ |
  | Chinese | 你 | 您 |

  Jokes, the chess opponent's chatter and what you say to the AI may be looser: those numbers are on a `free` line of
  `kinds.tsv`.

## 11. The terminal

The terminal (`comedy`, `cli.js` and `lib/cli-ui.js`) stays in English: the user chose that (roadmap item 38). Everything
else here counts for it too, because a person reads it the same way: the apostrophe ’, couldn’t and not "could not",
“quotes” around a name, … and →, one word for one thing, no full stop after a short note, Title Case for a heading or a
label (`Next Step`, `Working Folder → …`), names as their owners write them.

Two things only the terminal has:

- **A question ends with `(y/N): `**, always the same way, so you know what to type. One that offers "always" ends with
  `(y/a/N): `.
- **What has to be typed stays as it is typed**: `comedy codegraph index`, `/mode plan`, `ollama:qwen3:8b`. Quote marks
  around a command may stay straight (`run "comedy trust"`); around a name they are “curly”.

`node scripts/i18n/terminal.mjs` finds the texts the terminal prints (what goes to `console.log`, `say`, an ask…) and
checks them; `scripts/checks/terminal-text.test.mjs` runs it. Text only the models read (tool descriptions, prompts, tool
results) is never given to those, so it is left alone.

## 12. Texts that come out of the code

- **A reason inside a sentence is translated too.** `Couldn’t import: {0:t}` in `en.txt` says that what comes in at `{0}` is a text of
  the app. In the code the key is written without `:t`. Without it, the end of the sentence stays English.
- **Write each case as a whole sentence**, never one with a choice or an ending built into it. `{0} file(s)` is wrong in every
  language, and what follows "to" needs another order of words in Japanese. For one and more there is `many` in `public/i18n.js`.
- **What the AI is doing and the state of a thing are two words in most languages.** "Running" over a command is `Führt Aus`, a
  running server is `läuft`. A state goes through `tl('running')` or `tl('waiting')`.
- **What the server answers is read by a person too**, in the corner of the window. An answer for a person begins with a capital and
  is in `en.txt`: `A commit needs a message.` One for a program begins small: `bad id` (`scripts/checks/server-words.test.mjs`).
- **A new tool needs two texts for people**: its line in `public/toolabout.js` (what it does, in the Tools window) and its words in
  `public/toolwords.js` (what the card asks you to allow). What the models read about it is a third one
  (`scripts/checks/tool-texts.test.mjs`).
- **The page translates by itself what it shows, but not in parts marked `notranslate`** (a chat, code, a name). A tooltip there goes
  through `T('…')` in the code. And never translate twice: what `T` gives back is not looked up again.

## Adding a text

1. Decide what it is (rule 1) and write it.
2. Add it at the end of `en.txt` with the next free number, and the same number in the nine other files (the top of `en.txt`
   says how).
3. Run `node scripts/i18n/build.mjs`, then `node scripts/i18n/style.mjs`.
4. If `style.mjs` takes a short text for a label and it talks, add its number to a `talk` line in `kinds.tsv`. Don't bend the
   text to please the check. A text that names another program's button goes on a `theirs` line.
5. Look at it on the screen, also in German: does it fit, and is it in the middle of its button? (`public/style.css`, "Exact
   centring on the screen-pixel grid")

`public/textcase.js` writes Title Case in every language; the app and the check use the same function. Text only the AI models
read (prompts, tool descriptions, tool results) has no rules here. The guides in `docs/` and the README write a button's name
as on the button, in every language: the German guide says what the German button says. Their own headings use sentence case.

## What the check finds

A label without its capitals, a sentence with a capital on most of its words, a full stop too many, a straight apostrophe, "could
not", "grey", "conversation", a space in a short time or none in a size, a name with wrong letters, a page or a button that is
called something else where you click it, a text that speaks to the reader another way than the rest, another language's signs,
a second word for one thing, an em dash, a word in capitals that shouts, a word in brackets that is English everywhere, a `{0}` that is
glued to the word beside it, and in Japanese and Chinese a Latin word without its space.

## What the check can't see

- **Whether it's true.** (rule 8)
- **Whether it's clear.** Read it as someone who sees the app for the first time.
- **Whether a short text talks.** It guesses from the shape; `kinds.tsv` is where you tell it.
- **Names that come from the code**, like the name of a server: the check only reads the texts in this folder.
- **Whether it fits its button**, in every language.
