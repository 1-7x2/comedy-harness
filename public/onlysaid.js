// "The chat has been renamed to Garden plans", and nothing was: now and then a small model only says that it did what was asked (gemma4:e4b in
// Chat Mode, three times in a row on 2027-01-02). For what nothing but the app's own tools can do (a chat's name, a setting, a reminder, a note)
// that can be told for sure: the message asks for it, and no tool was called that does anything. Then the model is asked once more, and if it
// only talks again, the app itself says under the answer that it isn't done. For the turn loop (public/turnloop.js), in the window and the terminal.
import { onlyReads } from './filetools.js';
import { intentText } from './plugins/intents.js';
import { READ_TOOLS } from './approval.js';
import { onPhone } from './phone.js';
import { TOOL_TRIGGERS } from './toolrepair.js';
import { CALC_CODE, manyTries } from './codebox.js';

const DOES = ['manage_chats', 'change_setting', 'remind_me', 'note_edit'];
const POLITE = '(?:\\W*(?:please|pls|can you|could you|would you|will you|hey|hi|hello|ok(?:ay)?|comedy|now|and|also|then|so|i (?:want|need|would like)(?: you)? to)\\b\\W*)*';
const BEGINS = new RegExp(`^${POLITE}(?:remind|set (?:me )?(?:a |an )?(?:reminder|alarm)|rename|re-?title|archive|unarchive|pin|unpin|tag|untag|delete|remove|move|change|set|turn|switch|enable|disable|raise|lower|increase|decrease|restore|use|from now on)\\b`, 'i');
const QUESTION = new RegExp(`^${POLITE}(?:how|what|which|who|whose|when|where|why|is|are|was|were|does|do|did|has|have|should|am|may)\\b`, 'i');
// Something else is to be made that only has these words in it: "write an email to remind us of the deadline", "a script that renames my chats"
const OTHER = /\b(?:writ(?:e|ing)|draft|compose|generate|code|build|program|translate|explain|summari[sz]e|draw|example|pretend|stor(?:y|ies)|poem|song|joke|script|function|regex|e-?mail|letter|essay|make (?:me )?(?:a|an) (?!reminder|alarm))\b/i;
// Work on the user's own project: "change the notifications component", "delete the conversation table". ("Rename this chat to API design" is ours.)
const CODE = /\b(?:components?|class(?:es)?|functions?|methods?|variables?|css|html|java ?script|type ?script|python|react|code(?:base)?|repo(?:sitory)?|endpoints?|apis?|databases?|tables?|schemas?|columns?|json|yaml|config(?:uration)?|modules?|packages?|tests?|bugs?|commits?|branch(?:es)?|pull requests?|icons?|buttons?|pages?|screens?|layout|(?:in|of) (?:the|my|our) (?:app|project|website|site|game|files?))\b|\.[a-z]{2,4}(?=\s|$)|[`{}<>]/i;
// The tool the message wants something done with, or ''
export function askedFor(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 300) return ''; const said = intentText(t); // (the same in English words)
  const order = BEGINS.test(t) || BEGINS.test(said); if (!order && (OTHER.test(said) || t.length > 200)) return '';
  if (/\bthink (?:harder|more|less|longer|deeper)\b/i.test(said)) return ''; // (it can be meant just like that, and a second request started an argument about it)
  if (QUESTION.test(said) || (/[?？]\s*$/.test(t) && !/\b(?:can|could|would|will) you\b|\bremind (?:me|us)\b/i.test(said))) return '';
  const name = DOES.find((d) => TOOL_TRIGGERS.some(([n, re]) => n === d && (re.test(t) || re.test(said)))) || ''; if ((name === 'change_setting' || (name === 'manage_chats' && !/\b(?:this|my|these) (?:[\w'-]+ ){0,2}(?:chats?|conversations?)\b/i.test(said))) && CODE.test(said)) return '';
  return name;
}
const LOOKS = new Set(['find_tool', 'find_guide', 'search_chats', 'read_chat', 'read_chat_notes', 'todo_write', 'app_help', 'calculate', 'memory_list', 'memory_read', 'note_search', 'note_read', 'note_folders']);
// "The sum of 12 is rolled 50,911 times out of 100,000 rolls", with the program for it in the answer, and nothing had run (gemma4:e4b, one try of three in
// the window, 2027-01-02). "About 2,778 times can be expected" is another matter: that claims no run.
const RAN = new Set([CALC_CODE, 'run_code', 'run_command', 'manage_task', 'benchmark', 'roll_dice', 'flip_coin']); const SIMULATES = /simul\p{L}*|симул\p{L}*|моделир\p{L}*|シミュ|시뮬|模拟/iu; const RANDOM_CODE = /```[\w+-]*\s*\n(?:(?!```)[\s\S])*?(?:Math\.random|\brandom\b|randint|rand\()/i;
export const wantsRun = (asked) => { const t = String(asked || ''); return t.length < 600 && !OTHER.test(intentText(t)) && (manyTries(t) || manyTries(intentText(t)) || (SIMULATES.test(t) && /\d{3,}/.test(t.replace(/(?<=\d)[.,\s](?=\d{3})/g, '')))); };
const onlyClaimed = (asked, reply, log, names) => names.includes(CALC_CODE) && wantsRun(asked) && !log.some((c) => RAN.has(c.name)) && (RANDOM_CODE.test(reply) || SIMULATES.test(String(reply).replace(/(?:not|n['’]t|never|without|instead of|no|keine?|sin|sans|tanpa|sem|без|не)\W+(?:\w+\W+){0,3}simul\w*/giu, '')));
// asked: the user's words. reply: the answer. log: what was called in this turn. names: the tools there are. -> the tool that wasn't used, or ''
export function onlySaid(asked, reply, log = [], names = []) {
  const name = askedFor(asked); if (!name && onlyClaimed(asked, reply || '', log, names)) return CALC_CODE; if (!name || !names.includes(name)) return '';
  if (/[?？]/.test(String(reply || '').slice(-240))) return ''; // (it asks back: which chat, at what time)
  return log.some((c) => !c.harness && !LOOKS.has(c.name) && !READ_TOOLS.has(c.name) && !onlyReads(c.name, c.args || {})) ? '' : name;
}
export const onlySaidNote = (name) => `[Comedy Harness checked your first draft: ${name} was not called, so nothing was done, whatever the draft said.${name === CALC_CODE ? ' No program ran, and the numbers in it are made up.' : ''} Call ${name} now. Only if something is missing for it, ask the user one short question. Do not mention this note.]`;
// Chat Mode without such a tool (Comedy Chat, a model without tools): the model is told before it answers, or it promises a reminder that never
// comes. names(): the tools there are. where: 'window', 'phone' or 'terminal'. (Not in the other modes, where it may be about the user's own project.)
const YOURSELF = {
  manage_chats: { window: 'with a right click on the chat in the list on the left', phone: 'by holding a finger on the chat in the list', terminal: 'with /rename, /tag, /archive or /delete' },
  change_setting: { window: 'in Settings', phone: 'in Settings', terminal: 'with comedy settings' },
  remind_me: { window: 'in Automations, with New Reminder', phone: 'in the phone’s clock or calendar', terminal: 'with comedy schedule remind "17:00" "call mom"' },
};
export function cantNote(asked, names, where = 'window') {
  const name = askedFor(asked); if (!YOURSELF[name] || names().includes(name)) return '';
  return `[From Comedy ${where === 'phone' ? 'Chat' : 'Harness'}, not typed by the user: you have no tool here that does this, so you can’t do it. Say so in one sentence, and never that it was done or will happen. The user does it themselves ${YOURSELF[name][where]}.]`;
}
// A model without any tools (an old vision model): it can't have been done, whatever the answer says ("Sure, let's rename this chat …"). Not on a
// phone, where no other model could do it either.
export const cantBeDone = (asked, names) => !names.length && !onPhone() && !!YOURSELF[askedFor(asked)];
export const NOT_DONE = 'This wasn’t done yet. Send it once more, or try another model.';
