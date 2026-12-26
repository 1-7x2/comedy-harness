// How many web results an answer may bring in (Settings → Models & Keys → Web Search; comedy settings web-min and web-max in the
// terminal), for every model. A search brings at least the minimum; all the searches of one answer together bring at most
// the maximum. The slider goes from 1 to 50; Custom takes any number up to 500 (more than that no search engine lists, and
// no model reads). Zero is no choice: whoever wants no web search turns it off. The page, the server and the terminal read
// it here.
export const SLIDER = { least: 1, most: 50 };
export const CUSTOM_MOST = 500;
export const WEB_RESULTS = { min: 5, max: 50, custom: false };

const whole = (v, or) => { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? n : or; };
// Whatever was saved or sent, as something that holds: whole numbers from 1 on, the minimum never above the maximum.
export function normalizeWebResults(v) {
  const x = v && typeof v === 'object' ? v : {}; const custom = x.custom === true; const top = custom ? CUSTOM_MOST : SLIDER.most;
  const within = (n) => Math.min(top, Math.max(SLIDER.least, n));
  const min = within(whole(x.min, WEB_RESULTS.min)); const max = within(whole(x.max, WEB_RESULTS.max));
  return { min: Math.min(min, max), max: Math.max(min, max), custom };
}
// How many results the next search brings. asked: what the model asked for; used: what this answer already has. 0: it has
// the most it may.
export function resultsToBring(limits, { asked = 0, used = 0 } = {}) {
  const { min, max } = normalizeWebResults(limits); const n = whole(asked, 0);
  return Math.max(0, Math.min(max - used, Math.max(min, n)));
}
