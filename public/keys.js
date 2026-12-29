// The keys of the keyboard in front of you: a Mac has ⌘, also when Comedy Harness itself runs on another computer. A
// shortcut is kept the same way everywhere ("ctrl+n"): "ctrl" is the key programs use for shortcuts, so on a Mac it is ⌘,
// and "meta" is the other one (the Windows key, or the Mac's Control key).
const nav = globalThis.navigator;
export const isMac = (n = nav) => /^(Mac|iP(hone|ad|od))/i.test(n?.userAgentData?.platform || n?.platform || '');
export const MAC = isMac();

export const mainKey = (e, mac = MAC) => !!(mac ? e.metaKey : e.ctrlKey); // Ctrl, or ⌘ on a Mac
const otherKey = (e, mac) => !!(mac ? e.ctrlKey : e.metaKey);
// Option writes other letters on a Mac (Option+Z is Ω), so there the key itself counts.
const letter = (e, mac) => { const m = mac && e.altKey ? /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code || '') : null; return m ? m[1] || m[2] : e.key === ' ' ? 'space' : String(e.key || ''); };
export const heldKeys = (e, mac = MAC) => [mainKey(e, mac) && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', otherKey(e, mac) && 'meta'].filter(Boolean).join('+');
export const keyName = (e, mac = MAC) => [heldKeys(e, mac), letter(e, mac).toLowerCase()].filter(Boolean).join('+');

// A shortcut as the key caps it is drawn with: "ctrl+shift+f" → Ctrl Shift F (⌘ ⇧ F), "alt+arrowleft" → Alt ←, "ctrl++" → Ctrl +.
const CAPS = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: /Linux/i.test(nav?.platform || '') ? 'Super' : 'Win', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', escape: 'Esc', delete: 'Del', insert: 'Ins', pageup: 'PgUp', pagedown: 'PgDn' };
const MAC_CAPS = { ctrl: '⌘', alt: '⌥', shift: '⇧', meta: '⌃' };
// Some keyboards have words of their own on these keys. The app's texts use the same ones ("Strg+N", "Maj+Entrée"), so a
// tooltip, the search box and the shortcuts window never call one key two things.
const OWN_CAPS = {
  de: { ctrl: 'Strg', shift: 'Umschalt', delete: 'Entf', insert: 'Einfg', pageup: 'Bild ↑', pagedown: 'Bild ↓', home: 'Pos1', end: 'Ende', space: 'Leertaste' },
  es: { delete: 'Supr', home: 'Inicio', end: 'Fin', pageup: 'Re Pág', pagedown: 'Av Pág', space: 'Espacio' },
  fr: { shift: 'Maj', escape: 'Échap', enter: 'Entrée', delete: 'Suppr', insert: 'Inser', home: 'Début', end: 'Fin', pageup: 'Page ↑', pagedown: 'Page ↓', space: 'Espace' },
  id: { space: 'Spasi' }, ja: { space: 'スペース' }, pt: { space: 'Espaço' }, ru: { space: 'Пробел' }, zh: { space: '空格' },
};
export function keyCaps(k, mac = MAC, lang = globalThis.document?.documentElement?.lang) {
  const s = String(k || ''); if (!s) return [];
  const plus = s === '+' || s.endsWith('++');
  const parts = (plus ? s.slice(0, -1) : s).split('+').filter(Boolean);
  if (plus) parts.push('+');
  const code = String(lang || '').slice(0, 2);
  const own = Object.hasOwn(OWN_CAPS, code) ? OWN_CAPS[code] : {};
  const has = (o, key) => (Object.hasOwn(o, key) ? o[key] : '');
  return parts.map((p) => (mac && has(MAC_CAPS, p)) || has(own, p) || has(CAPS, p) || p.charAt(0).toUpperCase() + p.slice(1));
}

// A text of the app that names keys, for a Mac: "Reload (Ctrl+R)" → "Reload (⌘R)", "Strg+Pos1" → "⌘↑". Redo is ⇧⌘Z there.
// (Ctrl+Alt+… stays: those are keys of another system's guide.)
const FIRST = 'Home|Pos1|Début|Inicio|Início'; const LAST = 'Ende|End|Fin|Fim';
const SHIFT = '(?:Shift|Umschalt|Maj)\\+';
const KEYS = new RegExp(`(?:Ctrl|Strg)[+ ](${SHIFT})?(?:(${FIRST})|(${LAST})|(Ent(?:er|rée)|[A-Z](?![A-Za-z+])))`, 'gu');
const ALT_KEYS = new RegExp(`(?<![\\p{L}+])Alt\\+(${SHIFT})?([A-Z])(?![A-Za-z+])`, 'gu');
export const macKeys = (text) => (/Ctrl|Strg|Alt\+/.test(text) ? text.replace(KEYS, (_, shift, first, last, key) => (first ? '⌘↑' : last ? '⌘↓' : key === 'Y' ? '⇧⌘Z' : `${shift ? '⇧' : ''}⌘${key.length > 1 ? '↩' : key}`))
  .replace(ALT_KEYS, (_, shift, key) => `⌥${shift ? '⇧' : ''}${key}`) : text);
