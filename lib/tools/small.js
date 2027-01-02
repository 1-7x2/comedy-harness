// make_password and make_qr (roadmap item T75). Before, an AI made a password up in its answer: a guessable one, and it stood in the chat, in
// every copy of it and with the provider. Now the computer makes it, and only the user sees it: the AI hears that it is there, the window asks for
// it when Show or Copy is pressed, the terminal writes it under the call. It is never in a chat or a file. What a model reads: public/exactwords.js.
import crypto from 'node:crypto';
import { encodePng } from '../media/png.js';
import { qrMatrix, qrPixels, qrSvg } from '../qr.js';

const SETS = ['abcdefghijkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!#$%&*+-=?@_']; // (without l, I, 1, O and 0, which look alike)
const pick = (s) => s[crypto.randomInt(0, s.length)];
function mixed(list) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// Syllables instead of a word list: easy to read out and to type, in every language. There are 85, so five words of three have 96 bits. (A few
// that are rude somewhere are drawn again.)
const RUDE = /nig|puta|puto|kaka|caca|fuk|fika|nazi|pedo|rape|homo|kuku|memek|kuso|baka|pipi|popo|hure|sexe?|titi/;
function syllables(n) { for (;;) { let s = ''; for (let i = 0; i < n; i++) s += pick('bdfghjklmnprstvwz') + pick('aeiou'); if (!RUDE.test(s)) return s; } }
const KINDS = { password: { least: 8, most: 128, usual: 20, unit: 'characters' }, passphrase: { least: 3, most: 12, usual: 5, unit: 'words' }, pin: { least: 4, most: 12, usual: 6, unit: 'digits' } };
export function newPassword({ kind = 'password', length, symbols = true } = {}) {
  const k = KINDS[kind]; const n = length == null ? k.usual : length;
  if (kind === 'pin') { for (;;) { const s = Array.from({ length: n }, () => pick('0123456789')).join(''); if (new Set(s).size > 2 && !'01234567890123 98765432109876'.includes(s)) return s; } } // (not 111111 or 123456)
  if (kind === 'passphrase') return `${Array.from({ length: n }, () => syllables(3)).join('-').replace(/^./, (c) => c.toUpperCase())}${pick(SETS[2])}`;
  const sets = symbols ? SETS : SETS.slice(0, 3); const all = sets.join(''); return mixed([...sets.map(pick), ...Array.from({ length: n - sets.length }, () => pick(all))]).join('');
}
const kindOf = (v) => { const s = String(v || '').toLowerCase(); return /pin|code|digit|number/.test(s) ? 'pin' : /phrase|word[s ]|sentence|memor|easy/.test(s) ? 'passphrase' : 'password'; };
const whole = (v) => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : Math.round(n); };

// The passwords of this run of the app, for the one who asked: id -> { value, at }. They go after a day, and with the app.
const DAY = 24 * 3600000; const made = new Map();
const tidy = (now = Date.now()) => { for (const [id, m] of made) if (now - m.at > DAY || made.size > 200) made.delete(id); };
export const madePassword = (id) => { tidy(); return made.get(String(id || ''))?.value || ''; };

// What a phone's camera does with it: a web address as it stands, a Wi-Fi with its name and password.
const quoted = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');
export function wifiText({ name, ssid, password, hidden, security } = {}) {
  const net = String(name ?? ssid ?? ''); const pass = String(password ?? ''); if (!net) throw new Error('the Wi-Fi needs its name: wifi { name, password }.'); const open = !pass || /^(?:none|open|nopass)$/i.test(String(security || ''));
  return `WIFI:T:${open ? 'nopass' : /wep/i.test(String(security || '')) ? 'WEP' : 'WPA'};S:${quoted(net)};${open ? '' : `P:${quoted(pass)};`}${hidden === true || hidden === 'true' ? 'H:true;' : ''};`;
}
// The text of such a code, written by a model itself: qwen3.5:4b gave "wifi:T:home-guest;S:bread-and-butter;;", with the name where the kind of lock
// belongs and the password where the name belongs. -> { name, password, hidden, security }, or null when no phone could join with it
export function wifiParts(text) {
  const at = {}; for (const m of String(text).replace(/^wifi:/i, '').matchAll(/([A-Z]+):((?:\\.|[^;\\])*)(?:;|$)/gi)) at[m[1].toUpperCase()] ??= m[2].replace(/\\(.)/g, '$1'); const open = /^nopass$/i.test(at.T || '');
  return !at.S || !/^(?:|WPA[23]?(?:[-/ ]?(?:WPA[23]|PSK|SAE))?|SAE|WEP|nopass)$/i.test(at.T || '') || (!at.P && !open) || (at.P && open) ? null : { name: at.S, password: at.P, hidden: at.H, security: at.T };
}
const nameFor = (text, wifi) => `qr-${(wifi ? `wifi-${wifi}` : text.replace(/^(?:https?:\/\/(?:www\.)?|mailto:|tel:)/i, '')).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'code'}`;

// saveMade: a file with a name of our own that never replaces one, in the folder for pictures (lib/media/index.js)
export function smallTools({ saveMade }) {
  return {
    make_password(args = {}) {
      const kind = kindOf(args.kind ?? args.type); const k = KINDS[kind]; const length = whole(args.length ?? args.words ?? args.digits ?? args.size);
      if (length !== null && (length < k.least || length > k.most)) throw new Error(`a ${kind === 'pin' ? 'PIN' : kind} has ${k.least} to ${k.most} ${k.unit}.`);
      const value = newPassword({ kind, length: length ?? undefined, symbols: !(args.symbols === false || args.symbols === 'false') }); const id = crypto.randomBytes(12).toString('hex'); tidy(); made.set(id, { value, at: Date.now() });
      const called = kind === 'pin' ? 'PIN' : kind; return { text: `A ${called} with ${length ?? k.usual} ${k.unit} was made. Only the user sees it, in this chat: you don't know it, so never write one yourself. Say in one sentence that it is there, and that they should save it now, in a password manager for example: Comedy Harness doesn't keep it.`, meta: { studio: { kind: 'password', type: kind, id, length: length ?? k.usual } } };
    },
    async make_qr(args = {}, ws, ctx) {
      let wifi = args.wifi && typeof args.wifi === 'object' ? args.wifi : args.ssid ? args : null; const own = String(args.text ?? args.url ?? args.content ?? args.data ?? (typeof args.wifi === 'string' ? args.wifi : '')).trim(); if (!wifi && /^wifi:/i.test(own)) { wifi = wifiParts(own); if (!wifi) throw new Error('no phone could join a Wi-Fi with this text. Leave text out and give wifi: { "name": "...", "password": "..." }, both exactly as the user wrote them.'); }
      const text = wifi ? wifiText(wifi) : own.replace(/^www\./i, 'https://www.');
      if (!text) throw new Error('text is required: the web address or the text for the QR code (or wifi: { name, password }).');
      const m = qrMatrix(text, { most: 40 }); const svg = /\.svg$/i.test(String(args.path || '')); const pixels = qrPixels(m); const { width, height } = pixels;
      const w = await saveMade({ path: args.path && !/\.(?:png|svg)$/i.test(String(args.path)) ? `${args.path}.png` : args.path, name: nameFor(text, wifi ? String(wifi.name ?? wifi.ssid) : ''), ext: svg ? 'svg' : 'png', width, height }, svg ? Buffer.from(qrSvg(text, { px: Math.round(width / (m.size + 8)), most: 40 })) : encodePng(pixels), ws, ctx);
      const about = wifi ? `the Wi-Fi "${String(wifi.name ?? wifi.ssid)}"` : text.length > 90 ? `${text.slice(0, 90)}…` : text; const dense = m.version > 15 ? ` It is a dense one (${text.length} characters): show or print it large, or make the text shorter.` : '';
      return { text: `QR code saved: ${w.path}\nIt holds ${about}.${dense}\nThe user sees it in this chat. Say in one or two sentences that it is ready, what it does when it is scanned, and where it is saved.`, meta: { media: [w], qr: text } };
    },
  };
}
