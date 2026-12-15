// The search engine of the Browser tab (2026-12-16): what words typed in its address field search with, and what the AI
// uses when it searches in the browser. DuckDuckGo by default, at its own address without AI answers
// (noai.duckduckgo.com), because Google puts an AI Overview above its results that cannot be turned off. Another one
// can be picked in the Browser tab's menu (settings.browserSearch).
// Pure: no browser or Node APIs, so the page, the terminal and the server share it.
const enc = encodeURIComponent;
export const BROWSER_SEARCH = [
  { id: 'duckduckgo', name: 'DuckDuckGo', url: (q) => `https://noai.duckduckgo.com/?q=${enc(q)}` },
  { id: 'google', name: 'Google', url: (q) => `https://www.google.com/search?q=${enc(q)}` },
  { id: 'bing', name: 'Bing', url: (q) => `https://www.bing.com/search?q=${enc(q)}` },
  { id: 'brave', name: 'Brave Search', url: (q) => `https://search.brave.com/search?q=${enc(q)}` },
];
export const searchEngine = (id) => BROWSER_SEARCH.find((e) => e.id === id) || BROWSER_SEARCH[0];
export const searchAddress = (q, id) => searchEngine(id).url(String(q || ''));
// For the AI (the prompt's web rules, the terminal's tool description).
export const searchRule = (id) => `To search in the browser itself, navigate to ${searchEngine(id).url('your words').replace(/%20/g, '+')} (${searchEngine(id).name}, the user's search engine); another one only when the user asks for it.`;
// Models open google.com/search out of habit: a plain web search there goes to the user's search engine instead. Google's
// own page, its pictures, maps and the rest open as asked. { url, name } or null when nothing changes.
export function toUserEngine(url, id) {
  const e = searchEngine(id); if (e.id === 'google') return null;
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(String(url)) ? String(url) : `https://${url}`); } catch { return null; }
  const q = u.searchParams.get('q');
  if (!/^(?:www\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/i.test(u.hostname) || u.pathname !== '/search' || !q) return null;
  if (u.searchParams.get('tbm') || u.searchParams.get('udm')) return null;
  return { url: e.url(q), name: e.name };
}
// The search engine wants to know that a person is asking (DuckDuckGo's ducks, Bing's and Brave's checks).
export const robotCheck = (text) => /bots use duckduckgo|squares containing a duck|confirm this search was made by a human|verify you are (?:a )?human|are you a robot|unusual traffic/i.test(String(text || ''));
