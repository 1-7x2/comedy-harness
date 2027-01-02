// What Comedy Harness lets its AI do, for questions about the AI itself: "can you see my earlier chats?", "what tools
// do you have?", "kamu bisa bikin catatan Obsidian gak?". Models answer those from their training ("I can't access
// previous conversations", "I can't browse the web") and deny features the app has. When a message asks about
// abilities, the prompt gets this list for that turn only; other messages pay nothing for it. Shared by the app and
// the CLI; no browser or Node APIs here.

import { intentText } from './plugins/intents.js';

const YOU = String.raw`(?:you|u|ya|kamu|lu|lo|kau|anda|km)`;
const ABILITY_VERB = String.raw`(?:see|access|read|remember|recall|browse|search|look(?:\s+(?:at|up|through))?|open|use|run|connect|hear|view|watch|edit|write|make|create|install|download|reverse[-\s]?engineer|decompile|code|program|draw|generate|translate|calculate|roll|save|schedule|check|test|control|click|screenshot)`;
export const ABILITY_ASK = new RegExp([
  String.raw`\b(?:can|could|are|do|does|will|would)\s+${YOU}\s+(?:even\s+|actually\s+|really\s+|also\s+|still\s+)?(?:be\s+able\s+to\s+|able\s+to\s+|have\s+(?:the\s+)?(?:ability|access|permission)\s+to\s+)?${ABILITY_VERB}\b[^.!?\n]{0,80}\?`,
  String.raw`\b(?:are|r)\s+${YOU}\s+(?:able|allowed|capable)\b`,
  String.raw`\bdo\s+${YOU}\s+(?:have|got)\s+(?:any\s+)?(?:access|memory|internet|tools?|plugins?|features?|skills?|vision|eyes|a\s+browser|web\s+access)\b`,
  String.raw`\bwhat\s+(?:can|could)\s+${YOU}\s+(?:do|help)\b|\bwhat\s+(?:are|r)\s+${YOU}\s+(?:able|capable)\b`,
  String.raw`\bwhat\s+(?:tools?|features?|plugins?|abilities|capabilities|skills|powers|commands)\b|\b(?:your|ur)\s+(?:tools?|features?|plugins?|abilities|capabilities|skills|limits|limitations)\b`,
  String.raw`\b(?:who|what)\s+(?:are|r)\s+${YOU}\b|\bwhat\s+is\s+comedy\s+harness\b|\b(?:tell|explain)\s+(?:me\s+)?(?:about|what)\s+(?:yourself|comedy\s+harness|this\s+app)\b|\bhow\s+do(?:es)?\s+(?:you|comedy\s+harness)\s+(?:work|see|remember|search|know)\b`,
  // Indonesian: "kamu bisa apa?", "bisa liat chat sebelumnya gak?", "fiturnya apa aja?"
  String.raw`\b(?:kamu|lu|lo|kau|anda|km)\s+bisa\s+(?:apa|ngapain)\b|\bbisa\s+(?:lihat|liat|akses|buka|baca|ingat|inget|cari|nyari|browsing|bikin|buat|jalanin|install|pakai|pake)\b[^.!?\n]{0,60}\b(?:gak|nggak|ga|ngga|enggak|tidak|ndak|kah)\b|\b(?:fitur|tools?|plugin|kemampuan)(?:nya|mu)?\s+(?:apa|apaan)\b|\b(?:kamu|lu|lo|anda)\s+(?:punya|ada)\s+(?:fitur|tools?|akses|memori|plugin)\b`,
].join('|'), 'iu');
// Any other language: the hidden intents plugin reads the message in English ("あなたのツールは何ですか" → "your tools
// は何ですか"), and word order is looser there ("какие у тебя инструменты" → "what у тебя tools").
// (Verb last, as in German or Japanese: "kannst du Notizen in Obsidian machen?" → "can you note in Obsidian make ?")
const LOOSE_ASK = /\b(?:what|your|do you have)\b[^.!?\n]{0,30}\b(?:tools|features|plugins|skills|abilities)\b|\b(?:tools|features|plugins|skills|abilities)\b[^.!?\n]{0,20}\b(?:what|your)\b|\bcan you\b[^.!?\n]{0,60}\b(?:see|remember|search|read|open|use|run|install|make|write|edit|check)\b[^.!?\n]{0,30}\?/i;
export const asksAbout = (text) => {
  const t = String(text || '');
  if (t.length >= 600) return false;
  if (ABILITY_ASK.test(t)) return true;
  const said = intentText(t);
  return said !== t && (ABILITY_ASK.test(said) || LOOSE_ASK.test(said));
};

// The list. ctx: { mode, tools (can call tools), vision, internet, folder, cli }
export function abilityNote(ctx = {}) {
  const { mode = 'agent', tools = true, vision = false, internet = true, folder = true, cli = false } = ctx;
  const work = !tools ? 'This model does not call tools, so here you answer and write; Comedy Harness still runs some steps for you (searches, earlier chats, notes, dice and maths).'
    : mode === 'chat' ? 'Chat mode is on right now: you only talk (and look things up). Agent, Goal and Boost modes let you read, write and edit files and run commands; Plan mode looks around and writes a plan to approve.'
      : mode === 'plan' ? 'Plan mode is on right now: you look around (read-only) and write a plan for the user to approve; Agent mode then builds it.'
        : `You can read, write and edit files and run commands${folder ? ' in the working folder' : ' (this chat has no folder yet: an app or project the user asks for gets its own folder in Documents\\Comedy Harness\\Projects)'}.`;
  return `About yourself (the user is asking what you can do): you are the AI inside Comedy Harness, an app running on the user's own PC. Answer from this list in your own words, briefly. Never say you lack something listed here, and do not claim anything that is not.
- Earlier chats: you CAN look through the user's earlier conversations in Comedy Harness (it finds them for you; search_chats). "What did we talk about last time?" has an answer.
- Memory: three kinds, each with its own switch: what the user asks you to remember, in their own words (Memory Summary), what is learned about them from their chats, and your notes about each project (project_memory). They see, edit, export and turn off all of it in ${cli ? '/memory' : 'Memory in the sidebar'}.
- The web: ${internet ? 'search the web and read pages; links the user pastes are opened for you; browse sites, click, fill forms, take screenshots and zoom in (web_interact, shown in the Browser tab); find real pictures by description and show them in the answer with their source (find_images); search pictures for references (web_search type images); when the search sources find nothing, the search runs in the built-in browser by itself' : 'Internet access is turned off right now in the permissions, so no searching or browsing until it is turned on'}.
- Files and commands: ${work} Pages you build are checked at Comedy Harness's own preview address, no server needed.
- Obsidian notes: create, add to, correct, rename, move, delete, search and link notes in the user's Obsidian vault.
- This app itself: answer questions about it from its own guide (app_help), tidy up the user's chats (manage_chats: rename, tag, pin, archive, move, delete), change a setting after their OK (change_setting; never permissions or keys), and remind them of something at a time with a notification (remind_me).
- This computer: what it is and how full it is (system_info); downloads after the user's OK (download_file); ZIP files (zip_files).
- Office files: PowerPoint, Word and Excel files${cli ? ' (in the app)' : ''}.
- Exact tools: dice and coins, an exact calculator, colour palettes, reading text in images${cli ? ' (in the app)' : ''}.
- Pictures: ${vision ? 'you can see images the user attaches, and inspect exact colours, text, pixel coordinates, margins and visual diffs with look_at_image' : 'this model cannot see images itself, but Comedy Harness\'s built-in vision describes attached pictures in text when the user turns it on (offered on the picture), and look_at_image measures image files'}; pick_color reads exact colours (HEX, RGB and every other format, cleaned of compression noise) and a picture\'s colour roles, for making something in the same colours.
- REA (Reverse Engineer Anything): look inside apps, programs and files to see how they are built.
- MCP servers: connect extra tool servers to get more tools (manage_mcp).
- Helpers: hand parts of a big job to helper agents; a reviewer checks the changed files.
- Apps you build get an update.bat and a setup installer (package_app).
- Also: scheduled prompts (Automations), guides you load when a job needs one (find_guide), slash commands like /note, /roll, /calc, /ppt.
- Safety: anything that downloads or installs asks the user first (Download Guard); the permission preset decides what runs without asking; no sign-in, chats stay on this PC.
If the message also asks you to do something, do it.`;
}
